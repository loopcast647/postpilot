// PostPilot server store — JSON file on disk (free, no database needed).
// On Railway free / ephemeral disk this file is lost on redeploy; the web
// app re-syncs its scheduled posts on load, so nothing is lost for long.
// (A Firestore-backed store is the upgrade path once the Firebase project
// exists — see README.md.)
"use strict";
const fs = require("fs");
const path = require("path");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const POSTS_FILE = path.join(DATA_DIR, "posts.json");
const NOTIF_FILE = path.join(DATA_DIR, "notifications.json");

function ensureDir() { fs.mkdirSync(DATA_DIR, { recursive: true }); }
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
function writeJson(file, data) {
  ensureDir();
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

function loadPosts() { return readJson(POSTS_FILE, []); }
function savePosts(posts) { writeJson(POSTS_FILE, posts); }
function loadNotifications() { return readJson(NOTIF_FILE, []); }
function saveNotifications(n) { writeJson(NOTIF_FILE, n.slice(0, 200)); }

function upsertPost(post) {
  const posts = loadPosts();
  const i = posts.findIndex((p) => p.id === post.id);
  if (i >= 0) posts[i] = { ...posts[i], ...post };
  else posts.unshift(post);
  savePosts(posts);
  return posts[i >= 0 ? i : 0];
}
function deletePost(id) {
  savePosts(loadPosts().filter((p) => p.id !== id));
}
function addNotification(kind, text, postId) {
  const n = loadNotifications();
  n.unshift({ id: "n" + Date.now() + Math.random().toString(36).slice(2, 6), kind, text, postId: postId || null, at: Date.now() });
  saveNotifications(n);
  return n[0];
}

module.exports = { loadPosts, savePosts, loadNotifications, saveNotifications, upsertPost, deletePost, addNotification };
