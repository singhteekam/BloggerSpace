const jwt = require("jsonwebtoken");
const User = require("../models/User");
const isBadToken = require("./isBadToken");

const reviewerMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    try {
      const decoded = jwt.verify(token, process.env.CURRENT_JWT_SECRET);
      if (decoded.role === "Reviewer" || decoded.role === "reviewer") {
        // DB check — catches admin-initiated role removal or deactivation
        const user = await User.findById(decoded.userId).select("status role email").lean();
        if (!user || user.status === "INACTIVE" || user.role !== "reviewer") {
          return res.status(401).json({ message: "Access revoked. Please sign in again." });
        }
        // Identity always comes from the verified token, never from the query string.
        req.query.userId = decoded.userId?.toString();
        req.query.role = decoded.role;
        req.query.email = user.email; // assignments are matched by email
        return next();
      }
    } catch (err) {
      // Token invalid or expired
      if (!isBadToken(err)) return next(err);
    }
  }

  // No valid reviewer Bearer token: reject. Identity comes from the token only.
  res.status(401).json({ message: "Unauthorized" });
};

module.exports = reviewerMiddleware;
