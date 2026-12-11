// PostPilot server tests — run with `npm test` (node --test, no deps).
// Covers: store upsert/delete, publisher gate (no token => waiting, never
// a fake success), retry delay in the 3–7 min window, and the scheduler
// tick marking a due post "retrying" when Facebook is not connected.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "postpilot-test-"));
process.env.DATA_DIR = tmp;
delete process.env.FB_PAGE_ACCESS_TOKEN;

const store = require("./store");
const publisher = require("./publisher");
const { retryDelayMs, tick } = require("./server");

test("store: upsert then delete", () => {
  const post = { id: "t1", pageId: "61596576424342", format: "text", text: "hello", scheduledAt: Date.now(), status: "scheduled" };
  store.upsertPost(post);
  assert.equal(store.loadPosts().length, 1);
  store.upsertPost({ ...post, text: "updated" });
  assert.equal(store.loadPosts()[0].text, "updated");
  assert.equal(store.loadPosts().length, 1);
  store.deletePost("t1");
  assert.equal(store.loadPosts().length, 0);
});

test("publisher: without a token it reports NOT_CONNECTED, never success", async () => {
  assert.equal(publisher.isConfigured(), false);
  const r = await publisher.publish({ format: "text", text: "hi" }, null);
  assert.equal(r.ok, false);
  assert.equal(r.code, "FACEBOOK_NOT_CONNECTED");
});

test("retry delay is within 3–7 minutes", () => {
  for (let i = 0; i < 50; i++) {
    const d = retryDelayMs();
    assert.ok(d >= 3 * 60 * 1000 && d <= 7 * 60 * 1000, `delay ${d} out of range`);
  }
});

test("tick: a due post with no Facebook token becomes retrying, not posted", async () => {
  const post = { id: "t2", pageId: "61596576424342", pageName: "Wildlife Animal", format: "text", text: "due now", scheduledAt: Date.now() - 1000, status: "scheduled", attempts: 0, createdAt: Date.now() };
  store.upsertPost(post);
  const out = await tick();
  assert.equal(out.due, 1);
  const after = store.loadPosts().find((p) => p.id === "t2");
  assert.equal(after.status, "retrying");
  assert.equal(after.attempts, 1);
  assert.ok(after.nextRetryAt > Date.now());
  const notes = store.loadNotifications();
  assert.ok(notes.some((n) => n.kind === "fail" && n.text.includes("waiting for Facebook")));
  store.deletePost("t2");
});

test("tick: a future post is left alone", async () => {
  const post = { id: "t3", pageId: "61596576424342", format: "text", text: "later", scheduledAt: Date.now() + 3600 * 1000, status: "scheduled", attempts: 0, createdAt: Date.now() };
  store.upsertPost(post);
  const out = await tick();
  assert.equal(out.due, 0);
  assert.equal(store.loadPosts().find((p) => p.id === "t3").status, "scheduled");
  store.deletePost("t3");
});
