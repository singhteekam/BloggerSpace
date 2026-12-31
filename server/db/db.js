const mongoose = require("mongoose");

// One connection pool per instance, for its whole life. The driver opens at most two connections
// at a time, and after a first successful connect it reconnects by itself, so mongoose.connect()
// is never called again after that. A database outage never ends the process: requests that need
// the database get 503 until it is back. Nothing here runs on a timer of its own.
const OPTIONS = { serverSelectionTimeoutMS: 10_000, maxPoolSize: 20 };
const RETRY_AFTER_SECONDS = "5";

// "The database cannot be reached right now", as opposed to a mistake in the code or the data.
const UNREACHABLE = /^(Mongo|Mongoose)(Network|NetworkTimeout|ServerSelection|NotConnected|TopologyClosed|PoolCleared|PoolClosed|WaitQueueTimeout)Error$/;
const FAILOVER_CODES = new Set([91, 189, 10107, 11600, 11602, 13435, 13436]); // the primary is changing

function isUnavailable(error) {
  if (!error) return false;
  if (UNREACHABLE.test(error.name)) return true;
  if (error.name === "MongoServerError") return FAILOVER_CODES.has(error.code);
  return error.name === "MongooseError" && /buffering timed out/.test(error.message);
}

let opened = false; // a first connect has succeeded
let round = null; // the connection attempt every caller shares
let probe = null; // the reachability check every caller shares
let failures = 0;
let pausedUntil = 0; // after a failure, callers are answered at once until this time

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function failed() {
  failures += 1;
  pausedUntil = Date.now() + Math.min(15_000, 2000 * 2 ** (failures - 1));
}
function recovered() {
  failures = 0;
  pausedUntil = 0;
}

// A few tries, further apart each time, with a random part so instances do not retry together.
async function connect({ tries = 3, pause = 500, maxPause = 4000 }) {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(process.env.MONGODB_URI, OPTIONS);
      opened = true;
      recovered();
      console.log("Connected to MongoDB");
      return true;
    } catch (error) {
      // A wrong password or address does not get better by trying again at once.
      if (!isUnavailable(error) || attempt >= tries) {
        failed();
        console.error(`MongoDB connection failed (try ${attempt} of ${tries}):`, error);
        return false;
      }
      console.warn(`MongoDB connection try ${attempt} of ${tries} failed: ${error.name}: ${error.message}`);
      const step = Math.min(maxPause, pause * 2 ** (attempt - 1));
      await wait(step / 2 + Math.random() * (step / 2));
    }
  }
}

// Resolves true or false and never rejects. Callers that arrive together share one attempt.
function connectDB(options = {}) {
  if (opened || Date.now() < pausedUntil) return Promise.resolve(opened);
  round ??= connect(options).finally(() => { round = null; });
  return round;
}

async function ping() {
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    recovered();
    return true;
  } catch (error) {
    failed();
    console.error(`MongoDB unreachable: ${error.name}: ${error.message}`);
    return false;
  }
}

// True when queries can be served. Waits at most waitMs.
async function ready({ waitMs = 10_000 } = {}) {
  if (mongoose.connection.readyState === 1) return true;
  if (Date.now() < pausedUntil) return false;
  const work = opened ? (probe ??= ping().finally(() => { probe = null; })) : connectDB();
  let timer;
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, waitMs, false); });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

function unavailable(res) {
  res.set({ "Retry-After": RETRY_AFTER_SECONDS, "Cache-Control": "no-store" });
  return res.status(503).json({
    error: "Service temporarily unavailable",
    message: "We could not reach our database. Please try again in a moment.",
  });
}

// Goes in front of every route that needs the database, the session store included.
async function requireDatabase(req, res, next) {
  if (!(await ready())) return unavailable(res);
  // A handler that fails because the connection has just dropped answers 503, not 500.
  const status = res.status;
  res.status = function (code) {
    if (code !== 500 || mongoose.connection.readyState === 1) return status.call(this, code);
    this.set("Retry-After", RETRY_AFTER_SECONDS);
    return status.call(this, 503);
  };
  return next();
}

module.exports = Object.assign(connectDB, { ready, isUnavailable, unavailable, requireDatabase });
