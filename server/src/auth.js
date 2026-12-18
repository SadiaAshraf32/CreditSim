const jwt = require("jsonwebtoken");
const crypto = require("crypto");

// JWT secret comes from .env. If missing we generate a random one per run (sessions reset on restart).
let SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  SECRET = crypto.randomBytes(32).toString("hex");
  console.warn("[auth] JWT_SECRET not set; using a random one for this run. Set JWT_SECRET in .env.");
}

function sign(user) {
  return jwt.sign({ sub: user.id }, SECRET, { expiresIn: "2h" });
}

// Middleware: requires "Authorization: Bearer <token>"; sets req.userId
function requireAuth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Login required" });
  try {
    req.userId = jwt.verify(token, SECRET).sub;
    next();
  } catch {
    res.status(401).json({ error: "Session expired or invalid. Please log in again." });
  }
}

module.exports = { sign, requireAuth };
