require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const bcrypt = require("bcryptjs");
const path = require("path");
const db = require("./src/database");
const { requireAuth, attachUser } = require("./src/middleware/auth");

const app = express();
const PORT = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "src", "views"));
app.use(express.static(path.join(__dirname, "public")));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: path.join(__dirname, "data") }),
  secret: process.env.SESSION_SECRET || "local-development-secret-change-me",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(attachUser);
app.use((req, res, next) => { res.locals.notice = req.session.notice; delete req.session.notice; next(); });

app.get("/", (req, res) => res.redirect(req.user ? "/feed" : "/login"));
app.get("/register", (req, res) => res.render("auth", { mode: "register", error: null }));
app.post("/register", async (req, res, next) => {
  try {
    const username = (req.body.username || "").trim().toLowerCase();
    const email = (req.body.email || "").trim().toLowerCase();
    const password = req.body.password || "";
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return res.status(400).render("auth", { mode: "register", error: "Username must be 3â€“20 letters, numbers, or underscores." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).render("auth", { mode: "register", error: "Enter a valid email address." });
    if (password.length < 8) return res.status(400).render("auth", { mode: "register", error: "Password must be at least 8 characters." });
    if (db.prepare("SELECT id FROM users WHERE username = ? OR email = ?").get(username, email)) {
      return res.status(400).render("auth", { mode: "register", error: "That username or email is already in use." });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare("INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)").run(username, email, hash);
    db.prepare("INSERT INTO profiles (user_id) VALUES (?)").run(result.lastInsertRowid);
    req.session.userId = Number(result.lastInsertRowid);
    res.redirect("/feed");
  } catch (err) { next(err); }
});
app.get("/login", (req, res) => res.render("auth", { mode: "login", error: null }));
app.post("/login", async (req, res, next) => {
  try {
    const account = db.prepare("SELECT * FROM users WHERE username = ? OR email = ?").get((req.body.identity || "").trim().toLowerCase(), (req.body.identity || "").trim().toLowerCase());
    if (!account || !(await bcrypt.compare(req.body.password || "", account.password_hash))) {
      return res.status(401).render("auth", { mode: "login", error: "Username/email or password is incorrect." });
    }
    req.session.userId = account.id;
    res.redirect("/feed");
  } catch (err) { next(err); }
});
app.post("/logout", requireAuth, (req, res) => req.session.destroy(() => res.redirect("/login")));

function hydratePost(post, viewerId) {
  post.liked = viewerId ? !!db.prepare("SELECT 1 FROM likes WHERE user_id = ? AND post_id = ?").get(viewerId, post.id) : false;
  post.comments = db.prepare("SELECT c.*, u.username FROM comments c JOIN users u ON u.id=c.user_id WHERE post_id=? ORDER BY c.created_at LIMIT 4").all(post.id);
  return post;
}
app.get("/feed", requireAuth, (req, res) => {
  const posts = db.prepare(`SELECT p.*, u.username, pr.avatar_url, COUNT(DISTINCT l.id) AS like_count,
      COUNT(DISTINCT c.id) AS comment_count
    FROM posts p JOIN users u ON u.id=p.user_id JOIN profiles pr ON pr.user_id=u.id
    LEFT JOIN likes l ON l.post_id=p.id LEFT JOIN comments c ON c.post_id=p.id
    WHERE p.user_id=? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id=?)
    GROUP BY p.id ORDER BY p.created_at DESC LIMIT 50`).all(req.user.id, req.user.id).map(p => hydratePost(p, req.user.id));
  const suggestions = db.prepare("SELECT u.id, u.username, pr.avatar_url FROM users u JOIN profiles pr ON pr.user_id=u.id WHERE u.id != ? AND u.id NOT IN (SELECT following_id FROM follows WHERE follower_id=?) ORDER BY RANDOM() LIMIT 5").all(req.user.id, req.user.id);
  res.render("feed", { posts, suggestions });
});
app.post("/posts", requireAuth, (req, res) => {
  const body = (req.body.body || "").trim();
  const imageUrl = (req.body.image_url || "").trim();
  if (!body || body.length > 500) {
    req.session.notice = "Posts need 1â€“500 characters.";
    return res.redirect("/feed");
  }
  db.prepare("INSERT INTO posts (user_id, body, image_url) VALUES (?, ?, ?)").run(req.user.id, body, imageUrl);
  res.redirect("/feed");
});
app.post("/posts/:id/like", requireAuth, (req, res) => {
  const postId = Number(req.params.id);
  if (!db.prepare("SELECT id FROM posts WHERE id=?").get(postId)) return res.sendStatus(404);
  const existing = db.prepare("SELECT id FROM likes WHERE user_id=? AND post_id=?").get(req.user.id, postId);
  if (existing) db.prepare("DELETE FROM likes WHERE id=?").run(existing.id);
  else db.prepare("INSERT INTO likes (user_id, post_id) VALUES (?, ?)").run(req.user.id, postId);
  res.redirect(req.get("referer") || "/feed");
});
app.post("/posts/:id/comments", requireAuth, (req, res) => {
  const body = (req.body.body || "").trim();
  const postId = Number(req.params.id);
  if (body && body.length <= 300 && db.prepare("SELECT id FROM posts WHERE id=?").get(postId)) {
    db.prepare("INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, ?)").run(postId, req.user.id, body);
  }
  res.redirect(req.get("referer") || "/feed");
});
app.get("/users/:username", (req, res) => {
  const profile = db.prepare(`SELECT u.id, u.username, pr.bio, pr.avatar_url,
    (SELECT COUNT(*) FROM follows WHERE following_id=u.id) AS followers,
    (SELECT COUNT(*) FROM follows WHERE follower_id=u.id) AS following
    FROM users u JOIN profiles pr ON pr.user_id=u.id WHERE u.username=?`).get(req.params.username.toLowerCase());
  if (!profile) return res.status(404).render("not-found");
  profile.isFollowing = req.user && !!db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(req.user.id, profile.id);
  const posts = db.prepare(`SELECT p.*, u.username, pr.avatar_url, COUNT(DISTINCT l.id) AS like_count,
    COUNT(DISTINCT c.id) AS comment_count FROM posts p JOIN users u ON u.id=p.user_id
    JOIN profiles pr ON pr.user_id=u.id LEFT JOIN likes l ON l.post_id=p.id
    LEFT JOIN comments c ON c.post_id=p.id WHERE p.user_id=? GROUP BY p.id ORDER BY p.created_at DESC`).all(profile.id).map(p => hydratePost(p, req.user?.id));
  res.render("profile", { profile, posts });
});
app.post("/users/:username/follow", requireAuth, (req, res) => {
  const target = db.prepare("SELECT id FROM users WHERE username=?").get(req.params.username.toLowerCase());
  if (!target || target.id === req.user.id) return res.redirect(req.get("referer") || "/feed");
  const existing = db.prepare("SELECT id FROM follows WHERE follower_id=? AND following_id=?").get(req.user.id, target.id);
  if (existing) db.prepare("DELETE FROM follows WHERE id=?").run(existing.id);
  else db.prepare("INSERT INTO follows (follower_id, following_id) VALUES (?, ?)").run(req.user.id, target.id);
  res.redirect(`/users/${encodeURIComponent(req.params.username)}`);
});
app.get("/settings", requireAuth, (req, res) => {
  const profile = db.prepare("SELECT bio, avatar_url FROM profiles WHERE user_id=?").get(req.user.id);
  res.render("settings", { error: null, profile });
});
app.post("/settings", requireAuth, (req, res) => {
  const bio = (req.body.bio || "").trim();
  const avatarUrl = (req.body.avatar_url || "").trim();
  if (bio.length > 180) return res.status(400).render("settings", {
    error: "Bio must be 180 characters or fewer.", profile: { bio, avatar_url: avatarUrl }
  });
  db.prepare("UPDATE profiles SET bio=?, avatar_url=? WHERE user_id=?").run(bio, avatarUrl, req.user.id);
  req.session.notice = "Profile updated.";
  res.redirect(`/users/${req.user.username}`);
});
app.use((req, res) => res.status(404).render("not-found"));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).send("Something went wrong. Please try again.");
});

app.listen(PORT, () => console.log(`Socially is running at http://localhost:${PORT}`));
