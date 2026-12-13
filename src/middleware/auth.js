const db = require("../database");

function attachUser(req, res, next) {
  req.user = req.session.userId
    ? db.prepare("SELECT id, username, email FROM users WHERE id=?").get(req.session.userId)
    : null;
  res.locals.currentUser = req.user;
  next();
}
function requireAuth(req, res, next) {
  if (!req.user) return res.redirect("/login");
  next();
}
module.exports = { attachUser, requireAuth };
