const mongoose = require("mongoose");

// A small, versioned catalogue. Metrics have their own document so public reads
// never load the private ledger. Only validated plain records reach these arrays.
const schema = new mongoose.Schema({
  _id: String, revision: { type: Number, default: 0 }, enabled: Boolean,
  products: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  reports: { type: [mongoose.Schema.Types.Mixed], default: undefined },
}, { versionKey: false });

module.exports = mongoose.model("AffiliateCatalogue", schema);
