// True when the token itself is at fault. Anything else, such as the database being unreachable,
// must not be answered as "signed out": the browser would throw away a good session.
const TOKEN_FAULTS = new Set(["JsonWebTokenError", "TokenExpiredError", "NotBeforeError", "CastError"]);

module.exports = (error) => TOKEN_FAULTS.has(error?.name);
