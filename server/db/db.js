const mongoose = require("mongoose");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A new connection is now and then dropped by the cluster. Ending the process for that turned
// every waiting request into a 503, so it tries again first. Queries wait until it is connected.
async function connectDB({ tries = 3, pause = 500 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(process.env.MONGODB_URI);
      console.log("Connected to MongoDB");
      return;
    } catch (error) {
      console.error(`MongoDB connection error (try ${attempt} of ${tries}):`, error);
      if (attempt >= tries) return process.exit(1);
      await wait(pause * attempt);
    }
  }
}

module.exports = connectDB;
