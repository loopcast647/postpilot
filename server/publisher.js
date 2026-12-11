// PostPilot Facebook publisher.
//
// REAL implementation against the Facebook Graph API (v21.0) — it is NOT
// a fake: when FB_PAGE_ACCESS_TOKEN is set in the server environment it
// really posts. When it is NOT set (v1 default), publish() returns
// { ok:false, code:"FACEBOOK_NOT_CONNECTED" } and the scheduler marks the
// post "retrying" and notifies the user — nothing is silently pretended.
//
// Token setup (owner, once — free, no card):
//   1. developers.facebook.com → Create App (Business) → add Facebook
//      Login + Pages API.
//   2. Get a long-lived Page access token for the Page (permissions:
//      pages_manage_posts, pages_read_engagement, pages_show_list).
//   3. Set it on the server ONLY as env var FB_PAGE_ACCESS_TOKEN.
//      Never put it in the repo, the web app, or config.js.
//   4. FB_PAGE_ID defaults to the Wildlife Animal Page (61596576424342).
//
// Graph API notes (from the spec):
//   - Text post:   POST /{page-id}/feed { message }
//   - Photo post:  POST /{page-id}/photos { url or source, caption }
//   - Video/Reel:  POST /{page-id}/videos { file_url or source, description }
//     (a Page Reel is a Page post with one video)
//   - Facebook's own scheduler only allows 10 min – 29 days ahead, so
//     PostPilot does NOT use it: the server stores far-future posts and
//     publishes them when due (Q28: no limit).
//   - Media files are sent as multipart uploads from the server disk
//     (media stored under DATA_DIR/media/<mediaId> by /api/media).
"use strict";
const fs = require("fs");
const path = require("path");

const GRAPH = "https://graph.facebook.com/v21.0";
const PAGE_ID = process.env.FB_PAGE_ID || "61596576424342";

function token() { return process.env.FB_PAGE_ACCESS_TOKEN || ""; }
function isConfigured() { return !!token(); }

function fullMessage(post) {
  const parts = [];
  if (post.text) parts.push(post.text);
  if (post.caption) parts.push(post.caption);
  if (post.hashtags && post.hashtags.length) parts.push(post.hashtags.map((h) => "#" + h).join(" "));
  return parts.join("\n\n");
}

async function graphPost(endpoint, form) {
  const res = await fetch(`${GRAPH}${endpoint}?access_token=${encodeURIComponent(token())}`, {
    method: "POST", body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (body && body.error && body.error.message) || `Facebook API HTTP ${res.status}`;
    const err = new Error(msg);
    err.code = (body && body.error && body.error.code) || res.status;
    throw err;
  }
  return body; // { id: "<page-post-id>" }
}

async function publish(post, mediaPath) {
  if (!isConfigured()) {
    return { ok: false, code: "FACEBOOK_NOT_CONNECTED", error: "Facebook is not connected yet — set FB_PAGE_ACCESS_TOKEN on the server (see server README). Post kept scheduled for retry." };
  }
  const message = fullMessage(post);
  try {
    if (post.format === "text" || !post.format) {
      const r = await graphPost(`/${PAGE_ID}/feed`, (() => { const f = new FormData(); f.append("message", message); return f; })());
      return { ok: true, facebookPostId: r.id };
    }
    if (post.format === "photo") {
      if (!mediaPath || !fs.existsSync(mediaPath)) return { ok: false, code: "MEDIA_MISSING", error: "Photo file not found on the server." };
      const f = new FormData();
      f.append("caption", message);
      f.append("source", new Blob([fs.readFileSync(mediaPath)]), path.basename(mediaPath));
      const r = await graphPost(`/${PAGE_ID}/photos`, f);
      return { ok: true, facebookPostId: r.id || r.post_id };
    }
    // video + reel: same endpoint; a Page Reel is a Page post with one video.
    if (post.format === "video" || post.format === "reel") {
      if (!mediaPath || !fs.existsSync(mediaPath)) return { ok: false, code: "MEDIA_MISSING", error: "Video file not found on the server." };
      const f = new FormData();
      f.append("description", message);
      f.append("source", new Blob([fs.readFileSync(mediaPath)]), path.basename(mediaPath));
      const r = await graphPost(`/${PAGE_ID}/videos`, f);
      return { ok: true, facebookPostId: r.id || r.post_id };
    }
    return { ok: false, code: "UNKNOWN_FORMAT", error: "Unknown format: " + post.format };
  } catch (e) {
    return { ok: false, code: e.code || "FACEBOOK_ERROR", error: String(e.message || e) };
  }
}

module.exports = { publish, isConfigured, fullMessage, PAGE_ID };
