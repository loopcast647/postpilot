// PostPilot scheduler server — Node + Express.
// Checks due posts EVERY MINUTE and publishes them to the Facebook Page,
// even when the user's phone/laptop is off (Q26, like LoopCast).
//
// Endpoints (all JSON unless noted):
//   GET  /health                  — { ok, facebookConfigured, scheduled, posted, failed }
//   GET  /api/posts               — all posts (newest first)
//   POST /api/posts               — create/update a scheduled post {…post}
//   DELETE /api/posts/:id         — delete a scheduled post
//   POST /api/media               — multipart upload, returns { mediaId }
//   GET  /api/media/:id           — download a stored media file
//   GET  /api/notifications       — in-app notifications (newest first)
//   POST /api/tick                — run one scheduler pass now (also used by tests)
//
// Failure handling (Q21): on a failed publish, notify the user in-app and
// retry within 3–7 minutes (random). Real Facebook errors: after 3 failed
// attempts the post is marked "failed" and the user is notified. If
// Facebook is not connected at all (no token yet), the post stays
// "retrying" — it must NOT be marked failed just because setup is pending;
// the user is notified once, then again only if it is still unconnected
// after 10 attempts.
//
// Secrets: FB_PAGE_ACCESS_TOKEN / FB_PAGE_ID come ONLY from environment
// variables — never from the repo or the web app. No card, no paid service.
"use strict";
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const store = require("./store");
const publisher = require("./publisher");

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const MEDIA_DIR = path.join(DATA_DIR, "media");
fs.mkdirSync(MEDIA_DIR, { recursive: true });

// Serve the web app from ./public when present (Railway single-service
// deploy copies web/ there — see README.md). Locally it does not exist.
const PUBLIC_DIR = path.join(__dirname, "public");
if (fs.existsSync(path.join(PUBLIC_DIR, "index.html"))) {
  app.use(express.static(PUBLIC_DIR));
  app.get("/", (_req, res) => res.sendFile(path.join(PUBLIC_DIR, "index.html")));
}

const MAX_ATTEMPTS = 3;
// Q21: retry within 3–7 minutes, randomised so retries don't bunch up.
function retryDelayMs() { return (3 + Math.random() * 4) * 60 * 1000; }

function mediaPathFor(post) {
  if (!post.mediaId) return null;
  const p = path.join(MEDIA_DIR, post.mediaId);
  return fs.existsSync(p) ? p : null;
}

async function attemptPost(post) {
  const result = await publisher.publish(post, mediaPathFor(post));
  const posts = store.loadPosts();
  const cur = posts.find((p) => p.id === post.id);
  if (!cur) return { skipped: true };
  if (result.ok) {
    cur.status = "posted";
    cur.postedAt = Date.now();
    cur.updatedAt = Date.now();
    cur.error = "";
    cur.nextRetryAt = null;
    store.savePosts(posts);
    store.addNotification("ok", `Posted to ${cur.pageName || "Facebook Page"}: “${(cur.text || cur.caption || cur.mediaName || "post").slice(0, 80)}”`, cur.id);
    return { ok: true, post: cur };
  }
  // Failure — Q21: notify + retry in 3–7 min.
  cur.attempts = (cur.attempts || 0) + 1;
  cur.error = result.error || "Publish failed";
  cur.updatedAt = Date.now();
  const notConnected = result.code === "FACEBOOK_NOT_CONNECTED";
  if (notConnected) {
    // Setup is pending, not a real failure: keep retrying, notify sparingly.
    cur.status = "retrying";
    cur.nextRetryAt = Date.now() + retryDelayMs();
    store.savePosts(posts);
    if (cur.attempts === 1 || cur.attempts % 10 === 0) {
      store.addNotification("fail", `Post is waiting for Facebook: ${cur.error}`, cur.id);
    }
    return { ok: false, post: cur, reason: "waiting-for-facebook" };
  }
  if (cur.attempts >= MAX_ATTEMPTS) {
    cur.status = "failed";
    cur.nextRetryAt = null;
    store.savePosts(posts);
    store.addNotification("fail", `Post failed after ${cur.attempts} attempts: ${cur.error}`, cur.id);
    return { ok: false, post: cur, reason: "failed" };
  }
  cur.status = "retrying";
  cur.nextRetryAt = Date.now() + retryDelayMs();
  store.savePosts(posts);
  store.addNotification("fail", `Post failed (attempt ${cur.attempts}), retrying in 3–7 min: ${cur.error}`, cur.id);
  return { ok: false, post: cur, reason: "retrying" };
}

// One scheduler pass: publish every due post. Due = scheduled and
// scheduledAt <= now, or retrying and nextRetryAt <= now.
async function tick() {
  const now = Date.now();
  const due = store.loadPosts().filter((p) =>
    (p.status === "scheduled" && p.scheduledAt && p.scheduledAt <= now) ||
    (p.status === "retrying" && p.nextRetryAt && p.nextRetryAt <= now));
  const results = [];
  for (const post of due) results.push(await attemptPost(post));
  return { checkedAt: now, due: due.length, results };
}

// ---------- API ----------
app.get("/health", (_req, res) => {
  const posts = store.loadPosts();
  res.json({
    ok: true,
    app: "PostPilot scheduler",
    facebookConfigured: publisher.isConfigured(),
    pageId: publisher.PAGE_ID,
    scheduled: posts.filter((p) => p.status === "scheduled").length,
    retrying: posts.filter((p) => p.status === "retrying").length,
    posted: posts.filter((p) => p.status === "posted").length,
    failed: posts.filter((p) => p.status === "failed").length,
    now: Date.now(),
  });
});

app.get("/api/posts", (_req, res) => {
  const posts = store.loadPosts().sort((a, b) => (b.scheduledAt || 0) - (a.scheduledAt || 0));
  res.json(posts);
});

app.post("/api/posts", (req, res) => {
  const post = req.body || {};
  if (!post.id) post.id = "p" + Date.now().toString(36) + crypto.randomBytes(3).toString("hex");
  if (!post.pageId) post.pageId = publisher.PAGE_ID;
  if (!post.status) post.status = "scheduled";
  if (!post.createdAt) post.createdAt = Date.now();
  post.updatedAt = Date.now();
  store.upsertPost(post);
  res.status(201).json(post);
});

app.delete("/api/posts/:id", (req, res) => {
  store.deletePost(req.params.id);
  res.json({ ok: true });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
    filename: (_req, file, cb) => cb(null, Date.now().toString(36) + "-" + crypto.randomBytes(4).toString("hex") + path.extname(file.originalname || "")),
  }),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200 MB — a video/reel can be large
});
app.post("/api/media", upload.single("media"), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, error: "No file uploaded" });
  res.status(201).json({ ok: true, mediaId: req.file.filename, name: req.file.originalname, size: req.file.size });
});
app.get("/api/media/:id", (req, res) => {
  const p = path.join(MEDIA_DIR, path.basename(req.params.id));
  if (!fs.existsSync(p)) return res.status(404).json({ ok: false, error: "Not found" });
  res.sendFile(p);
});

app.get("/api/notifications", (_req, res) => res.json(store.loadNotifications()));
app.post("/api/tick", async (_req, res) => res.json(await tick()));

// ---------- Scheduler loop (only when run as the server, not on import) ----------
const TICK_MS = 60 * 1000; // every minute
if (require.main === module) {
  setInterval(() => { tick().catch((e) => console.error("tick error:", e)); }, TICK_MS);
}

const PORT = Number(process.env.PORT || 3000);
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`PostPilot scheduler listening on :${PORT} — Facebook configured: ${publisher.isConfigured()}`);
    tick().catch((e) => console.error("first tick error:", e));
  });
}
module.exports = { app, tick, attemptPost, retryDelayMs };
