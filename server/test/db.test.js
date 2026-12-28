const test = require("node:test");
const assert = require("node:assert");
const mongoose = require("mongoose");
const connectDB = require("../db/db");

test("a dropped first connection is tried again instead of ending the server", async (t) => {
  let calls = 0;
  t.mock.method(console, "error", () => {});
  t.mock.method(console, "log", () => {});
  const exit = t.mock.method(process, "exit", () => {});
  const connect = t.mock.method(mongoose, "connect", async () => { if (++calls === 1) throw new Error("closed"); });
  await connectDB({ pause: 1 });
  assert.equal(calls, 2);
  assert.equal(exit.mock.callCount(), 0);

  connect.mock.mockImplementation(async () => { calls++; throw new Error("down"); });
  calls = 0;
  await connectDB({ pause: 1 });
  assert.equal(calls, 3);
  assert.equal(exit.mock.callCount(), 1);
});
