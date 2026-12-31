// The store behind express-session. connect-mongo creates its expiry index without handling a
// failure: a connection dropped at that moment ended the process, and the store stayed stuck in
// "connecting". So the store is told to create nothing, and the same index is created here.
// Upgrading would not help (checked with 6.0.0). Expired sessions are never returned either way,
// because the store's read filters on the expiry date.
module.exports = function createSessionStore(session, connection) {
  const MongoStore = require("connect-mongo")(session);
  const store = new MongoStore({ mongooseConnection: connection, autoRemove: "disabled" });
  const indexExpiry = () =>
    connection.db
      .collection("sessions")
      .createIndex({ expires: 1 }, { expireAfterSeconds: 0 })
      .catch((error) => console.error("Session expiry index failed:", error.message));
  if (connection.readyState === 1) indexExpiry();
  else connection.once("connected", indexExpiry);
  return store;
};
