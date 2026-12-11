// PostPilot web app — light mode only, English, phone + laptop.
// Spec: ~/workspace/postpilot-spec.md (Q1–Q30).
// Modes:
//  - DEMO (no firebaseConfig): simulated Google login, data in localStorage.
//  - CLOUD (firebaseConfig filled): real Google login + Firestore.
//  - SERVER (serverUrl set): posts are also sent to the scheduler server,
//    which is the source of truth for publishing (phone off = still posts).
// Media: kept as a data URL in demo mode; when a server is configured the
// file is uploaded to the server first and only its media id is stored.

const CFG = window.POSTPILOT_CONFIG;
const $ = (id) => document.getElementById(id);
const LS_POSTS = "postpilot.posts.v1";
const LS_NOTIF = "postpilot.notifications.v1";
const LS_USER = "postpilot.user.v1";
const LS_PAGE = "postpilot.page.v1";
const GAP_MIN = { 30: 30, 60: 60, 120: 120, 180: 180 };

// ---------- Auto caption / hashtags (Q16–Q17, keyword-based, post-based) ----------
const ANIMAL_KEYWORDS = [
  ["lion", "🦁", ["Lion", "Wildlife", "Animals", "BigCats"]],
  ["tiger", "🐯", ["Tiger", "Wildlife", "Animals", "BigCats"]],
  ["elephant", "🐘", ["Elephant", "Wildlife", "Animals", "SaveElephants"]],
  ["leopard", "🐆", ["Leopard", "Wildlife", "Animals"]],
  ["cheetah", "🐆", ["Cheetah", "Wildlife", "Animals"]],
  ["bear", "🐻", ["Bear", "Wildlife", "Animals"]],
  ["wolf", "🐺", ["Wolf", "Wildlife", "Animals"]],
  ["fox", "🦊", ["Fox", "Wildlife", "Animals"]],
  ["deer", "🦌", ["Deer", "Wildlife", "Animals"]],
  ["bird", "🦅", ["Birds", "Wildlife", "BirdWatching"]],
  ["eagle", "🦅", ["Eagle", "Birds", "Wildlife"]],
  ["owl", "🦉", ["Owl", "Birds", "Wildlife"]],
  ["monkey", "🐒", ["Monkey", "Wildlife", "Animals"]],
  ["snake", "🐍", ["Snake", "Wildlife", "Reptiles"]],
  ["crocodile", "🐊", ["Crocodile", "Wildlife", "Reptiles"]],
  ["panda", "🐼", ["Panda", "Wildlife", "Animals"]],
  ["giraffe", "🦒", ["Giraffe", "Wildlife", "Animals"]],
  ["zebra", "🦓", ["Zebra", "Wildlife", "Animals"]],
  ["rhino", "🦏", ["Rhino", "Wildlife", "Animals"]],
  ["whale", "🐋", ["Whale", "Ocean", "Wildlife"]],
  ["dolphin", "🐬", ["Dolphin", "Ocean", "Wildlife"]],
  ["penguin", "🐧", ["Penguin", "Wildlife", "Animals"]],
  ["forest", "🌳", ["Forest", "Nature", "Wildlife"]],
  ["jungle", "🌿", ["Jungle", "Nature", "Wildlife"]],
  ["safari", "🦁", ["Safari", "Wildlife", "Animals"]],
  ["sunset", "🌅", ["Sunset", "Nature", "Wildlife"]],
];
export function autoCaption(text, fileName, format) {
  const hay = `${text || ""} ${fileName || ""}`.toLowerCase();
  for (const [kw, emoji, tags] of ANIMAL_KEYWORDS) {
    if (hay.includes(kw)) {
      const name = kw[0].toUpperCase() + kw.slice(1);
      const caption = format === "text"
        ? `${emoji} ${text || name} — the wild, up close.`
        : `${emoji} ${name} in the wild — nature at its best.`;
      return { caption, hashtags: tags, auto: true, matched: kw };
    }
  }
  const generic = format === "reel" ? "Watch the wild come alive 🎬"
    : format === "video" ? "Wildlife, on film 🎥"
    : format === "photo" ? "A moment from the wild 📸"
    : "From the wild 🌿";
  return { caption: generic, hashtags: ["Wildlife", "Animals", "Nature"], auto: true, matched: null };
}

// ---------- State ----------
let user = null;            // {uid, email, displayName, photoURL}
let fb = null;              // firebase modules when in cloud mode
let posts = [];             // {id, pageId, pageName, format, text, caption, hashtags, captionAuto, mediaName, mediaType, mediaDataUrl, mediaId, scheduledAt, status, attempts, nextRetryAt, error, createdAt, updatedAt, postedAt}
let notifications = [];     // {id, kind: ok|fail|info, text, at}
let bulkQueue = [];         // draft posts waiting to be scheduled in slots
let currentFormat = "text";
let currentTab = "scheduled";
let editingId = null;

function loadLocal() {
  try { posts = JSON.parse(localStorage.getItem(LS_POSTS) || "[]"); } catch { posts = []; }
  try { notifications = JSON.parse(localStorage.getItem(LS_NOTIF) || "[]"); } catch { notifications = []; }
  try { user = JSON.parse(localStorage.getItem(LS_USER) || "null"); } catch { user = null; }
}
function saveLocal() {
  localStorage.setItem(LS_POSTS, JSON.stringify(posts));
  localStorage.setItem(LS_NOTIF, JSON.stringify(notifications));
  if (user) localStorage.setItem(LS_USER, JSON.stringify(user));
}
function notify(kind, text) {
  notifications.unshift({ id: "n" + Date.now() + Math.random().toString(36).slice(2, 6), kind, text, at: Date.now() });
  notifications = notifications.slice(0, 100);
  saveLocal(); renderAll();
}
function uid() { return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function fmtTime(ts) { return new Date(ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
function esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ---------- Firebase (cloud mode only) ----------
async function initFirebase() {
  if (CFG.demoMode || !CFG.firebaseConfig) return false;
  try {
    const appMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    const authMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
    const fsMod = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");
    const app = appMod.initializeApp(CFG.firebaseConfig);
    fb = { auth: authMod.getAuth(app), db: fsMod.getFirestore(app), ...authMod, ...fsMod };
    fb.onAuthStateChanged(fb.auth, (u) => {
      if (u) { user = { uid: u.uid, email: u.email, displayName: u.displayName, photoURL: u.photoURL }; saveLocal(); renderAuth(); loadPostsCloud(); }
    });
    return true;
  } catch (e) { console.warn("Firebase init failed, staying in demo mode:", e); return false; }
}
async function signInGoogle() {
  if (fb) {
    const res = await fb.signInWithPopup(fb.auth, new fb.GoogleAuthProvider());
    user = { uid: res.user.uid, email: res.user.email, displayName: res.user.displayName, photoURL: res.user.photoURL };
    saveLocal(); renderAuth(); loadPostsCloud();
  } else {
    user = { uid: "demo-user", email: "you@example.com", displayName: "Hrithik (demo)", photoURL: "" };
    saveLocal(); renderAuth();
  }
  renderAll();
}
async function signOut() {
  if (fb) { try { await fb.signOut(fb.auth); } catch {} }
  user = null; localStorage.removeItem(LS_USER); renderAuth();
}
async function loadPostsCloud() {
  if (!fb || !user) return;
  try {
    const q = fb.query(fb.collection(fb.db, "posts"), fb.where("ownerUid", "==", user.uid));
    const snap = await fb.getDocs(q);
    posts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    saveLocal(); renderAll();
  } catch (e) { console.warn("Cloud load failed:", e); }
}
async function savePostCloud(post) {
  if (!fb || !user) return;
  const { id, ...data } = post;
  await fb.setDoc(fb.doc(fb.db, "posts", id), { ...data, ownerUid: user.uid, ownerEmail: user.email });
}
async function deletePostCloud(id) {
  if (!fb || !user) return;
  await fb.deleteDoc(fb.doc(fb.db, "posts", id));
}

// ---------- Server sync (scheduler is source of truth when configured) ----------
async function syncPostToServer(post) {
  if (!CFG.serverUrl) return { ok: false, reason: "no-server" };
  try {
    const res = await fetch(CFG.serverUrl.replace(/\/$/, "") + "/api/posts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(post),
    });
    return { ok: res.ok, status: res.status };
  } catch (e) { return { ok: false, reason: String(e) }; }
}
async function syncDeleteToServer(id) {
  if (!CFG.serverUrl) return;
  try { await fetch(CFG.serverUrl.replace(/\/$/, "") + "/api/posts/" + encodeURIComponent(id), { method: "DELETE" }); } catch {}
}
async function pollServer() {
  if (!CFG.serverUrl) return;
  try {
    const base = CFG.serverUrl.replace(/\/$/, "");
    const [pRes, nRes] = await Promise.all([
      fetch(base + "/api/posts"), fetch(base + "/api/notifications"),
    ]);
    if (pRes.ok) {
      const serverPosts = await pRes.json();
      // Server wins for status/postedAt; keep local drafts that the server lacks.
      const byId = new Map(serverPosts.map((p) => [p.id, p]));
      posts = posts.map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id) } : p));
      for (const sp of serverPosts) if (!posts.some((p) => p.id === sp.id)) posts.push(sp);
      saveLocal();
    }
    if (nRes.ok) {
      const serverNotif = await nRes.json();
      for (const n of serverNotif) if (!notifications.some((x) => x.id === n.id)) notifications.unshift(n);
      notifications = notifications.slice(0, 100); saveLocal();
    }
    renderAll();
  } catch {}
}

// ---------- Create / schedule ----------
function readFormPost() {
  const text = $("postText").value.trim();
  const captionRaw = $("captionInput").value.trim();
  const file = $("mediaInput").files[0];
  let caption = captionRaw, hashtags = [], captionAuto = false;
  if (!captionRaw) {
    const auto = autoCaption(text, file ? file.name : "", currentFormat);
    caption = auto.caption; hashtags = auto.hashtags; captionAuto = true;
  } else {
    hashtags = (captionRaw.match(/#[\w]+/g) || []).map((h) => h.slice(1));
  }
  return { format: currentFormat, text, caption, hashtags, captionAuto, file };
}
function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file);
  });
}
async function buildPostFromForm(scheduledAt) {
  const f = readFormPost();
  const post = {
    id: uid(), pageId: $("pageSelect").value, pageName: $("pageSelect").selectedOptions[0]?.textContent || CFG.defaultPage.name,
    format: f.format, text: f.text, caption: f.caption, hashtags: f.hashtags, captionAuto: f.captionAuto,
    mediaName: f.file ? f.file.name : "", mediaType: f.file ? f.file.type : "", mediaDataUrl: "", mediaId: "",
    scheduledAt, status: "scheduled", attempts: 0, nextRetryAt: null, error: "",
    createdAt: Date.now(), updatedAt: Date.now(), postedAt: null,
  };
  if (f.file) {
    if (CFG.serverUrl) {
      // Upload bytes to the server; store only the media id (never the token).
      const fd = new FormData(); fd.append("media", f.file);
      try {
        const res = await fetch(CFG.serverUrl.replace(/\/$/, "") + "/api/media", { method: "POST", body: fd });
        if (res.ok) { const j = await res.json(); post.mediaId = j.mediaId || ""; }
      } catch (e) { console.warn("Media upload to server failed, keeping local preview:", e); }
    }
    if (!post.mediaId) {
      try { post.mediaDataUrl = await fileToDataUrl(f.file); } catch {}
    }
  }
  return post;
}
function slotTimes(count) {
  const date = $("slotDate").value;
  const time = $("slotTime").value || "09:00";
  const gap = GAP_MIN[$("gapSelect").value] || 60;
  if (!date) return null;
  const first = new Date(`${date}T${time}:00`).getTime();
  return Array.from({ length: count }, (_, i) => first + i * gap * 60 * 1000);
}
async function schedulePosts(list) {
  const times = slotTimes(list.length);
  if (!times) { $("scheduleMsg").textContent = "Pick the day for the 1st slot first."; return; }
  const made = [];
  for (let i = 0; i < list.length; i++) {
    const post = list[i].id ? list[i] : await buildPostFromForm(times[i]);
    if (list[i].id) { post.scheduledAt = times[i]; post.status = "scheduled"; post.updatedAt = Date.now(); }
    posts.unshift(post); made.push(post);
    await savePostCloud(post);
    await syncPostToServer(post);
  }
  saveLocal();
  notify("info", `${made.length} post${made.length > 1 ? "s" : ""} scheduled — first at ${fmtTime(times[0])}, gap ${$("gapSelect").selectedOptions[0].textContent}.`);
  $("scheduleMsg").textContent = `${made.length} scheduled ✓ — first at ${fmtTime(times[0])}.`;
  bulkQueue = []; renderBulk(); renderAll();
}

// ---------- Edit / delete ----------
async function deletePost(id) {
  posts = posts.filter((p) => p.id !== id);
  saveLocal(); await deletePostCloud(id); await syncDeleteToServer(id);
  notify("info", "Scheduled post deleted.");
}
function startEdit(id) {
  const p = posts.find((x) => x.id === id);
  if (!p || p.status !== "scheduled") return;
  editingId = id;
  currentFormat = p.format; syncFormatUI();
  $("postText").value = p.text || "";
  $("captionInput").value = p.caption || "";
  const d = new Date(p.scheduledAt);
  $("slotDate").value = d.toISOString().slice(0, 10);
  $("slotTime").value = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  $("scheduleBtn").textContent = "Save changes";
  $("scheduleMsg").textContent = "Editing — change the text/caption/time, then Save changes.";
  window.scrollTo({ top: 0, behavior: "smooth" });
}
async function saveEdit() {
  const p = posts.find((x) => x.id === editingId);
  if (!p) return;
  const f = readFormPost();
  Object.assign(p, { format: f.format, text: f.text, caption: f.caption, hashtags: f.hashtags, captionAuto: f.captionAuto, updatedAt: Date.now() });
  const times = slotTimes(1);
  if (times) p.scheduledAt = times[0];
  saveLocal(); await savePostCloud(p); await syncPostToServer(p);
  editingId = null; $("scheduleBtn").textContent = "Schedule post";
  $("scheduleMsg").textContent = "Changes saved ✓";
  $("postText").value = ""; $("captionInput").value = ""; $("mediaInput").value = ""; $("mediaPreview").innerHTML = "";
  renderAll();
}

// ---------- Render ----------
function statusBadge(p) {
  const map = { scheduled: ["badge-scheduled", "Scheduled"], posted: ["badge-posted", "Posted"], failed: ["badge-failed", "Failed"], retrying: ["badge-retrying", "Retrying"] };
  const [cls, label] = map[p.status] || ["badge-scheduled", p.status];
  return `<span class="badge ${cls}">${label}</span>`;
}
function postCard(p) {
  const media = p.mediaDataUrl
    ? (p.mediaType && p.mediaType.startsWith("video") ? `<video class="media-thumb" controls src="${p.mediaDataUrl}"></video>` : `<img class="media-thumb" src="${p.mediaDataUrl}" alt="">`)
    : (p.mediaName ? `<div class="muted">📎 ${esc(p.mediaName)}${p.mediaId ? " (on server)" : ""}</div>` : "");
  const when = p.status === "posted" ? `Posted ${p.postedAt ? fmtTime(p.postedAt) : ""}` : `Scheduled ${fmtTime(p.scheduledAt)}`;
  const actions = p.status === "scheduled" || p.status === "failed" || p.status === "retrying"
    ? `<div class="actions"><button class="btn btn-small" data-edit="${p.id}">Edit</button><button class="btn btn-small btn-danger" data-del="${p.id}">Delete</button></div>` : "";
  const err = p.error ? `<div class="notice notice-red" style="margin:8px 0 0">${esc(p.error)}</div>` : "";
  const retry = p.nextRetryAt ? `<div class="muted">Retrying at ${fmtTime(p.nextRetryAt)} (attempt ${p.attempts})</div>` : "";
  return `<div class="post-item">
    <div class="meta">${statusBadge(p)} <span class="badge badge-format">${esc(p.format)}</span> <span>${esc(p.pageName)}</span> · <span>${when}</span>${p.captionAuto ? ' <span class="badge badge-auto">Auto caption</span>' : ""}</div>
    ${p.text ? `<div class="text">${esc(p.text)}</div>` : ""}
    ${p.caption ? `<div class="text" style="margin-top:4px">${esc(p.caption)}</div>` : ""}
    ${p.hashtags && p.hashtags.length ? `<div class="tags">${p.hashtags.map((h) => "#" + esc(h)).join(" ")}</div>` : ""}
    ${media}${err}${retry}${actions}</div>`;
}
function renderLists() {
  const sched = posts.filter((p) => p.status === "scheduled" || p.status === "retrying").sort((a, b) => a.scheduledAt - b.scheduledAt);
  const posted = posts.filter((p) => p.status === "posted" || p.status === "failed").sort((a, b) => (b.postedAt || b.updatedAt) - (a.postedAt || a.updatedAt));
  $("countScheduled").textContent = sched.length ? `(${sched.length})` : "";
  $("countPosted").textContent = posted.length ? `(${posted.length})` : "";
  $("countNotif").textContent = notifications.length ? `(${notifications.length})` : "";
  $("tab-scheduled").innerHTML = sched.length ? sched.map(postCard).join("") : `<div class="empty">No posts scheduled yet. Add one on the left.</div>`;
  $("tab-posted").innerHTML = posted.length ? posted.map(postCard).join("") : `<div class="empty">Nothing posted yet. Posted (and failed) posts will show here.</div>`;
  $("tab-notifications").innerHTML = notifications.length
    ? notifications.map((n) => `<div class="notif ${n.kind}">${esc(n.text)}<div class="time">${fmtTime(n.at)}</div></div>`).join("")
    : `<div class="empty">No notifications yet.</div>`;
  document.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => { if (confirm("Delete this scheduled post?")) deletePost(b.dataset.del); });
  document.querySelectorAll("[data-edit]").forEach((b) => b.onclick = () => startEdit(b.dataset.edit));
}
function renderPreview() {
  const box = $("previewBox");
  if (!$("previewToggle").checked) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  box.classList.remove("hidden");
  const f = readFormPost();
  const file = $("mediaInput").files[0];
  const mediaHtml = file ? `<div class="muted" style="padding:0 12px 12px">📎 ${esc(file.name)} — preview of the file</div>` : "";
  box.innerHTML = `<div class="preview">
    <div class="preview-head"><div class="avatar">W</div><div><div class="name">${esc($("pageSelect").selectedOptions[0]?.textContent || CFG.defaultPage.name)}</div><div class="time">Scheduled · ${fmtTime(slotTimes(1)?.[0] || Date.now())}</div></div></div>
    <div class="preview-body">${esc(f.text || f.caption || "(no text)")} <span class="tags">${(f.hashtags || []).map((h) => "#" + esc(h)).join(" ")}</span></div>
    ${mediaHtml}
    <div class="preview-foot"><span>👍 Like</span><span>💬 Comment</span><span>↗ Share</span></div></div>`;
}
function renderBulk() {
  $("bulkList").innerHTML = bulkQueue.map((p, i) => `<div class="bulk-item"><b>#${i + 1}</b> <span class="badge badge-format">${esc(p.format)}</span> ${esc((p.text || p.caption || p.mediaName || "(empty)").slice(0, 80))}<button class="btn btn-small btn-danger" style="float:right" data-bulk-del="${i}">Remove</button></div>`).join("");
  document.querySelectorAll("[data-bulk-del]").forEach((b) => b.onclick = () => { bulkQueue.splice(Number(b.dataset.bulkDel), 1); renderBulk(); });
}
function renderAuth() {
  const loggedIn = !!user;
  $("loginHero").classList.toggle("hidden", loggedIn);
  $("app").classList.toggle("hidden", !loggedIn);
  $("userChip").classList.toggle("hidden", !loggedIn);
  $("signInBtn").classList.toggle("hidden", loggedIn);
  if (loggedIn) {
    $("userName").textContent = user.displayName || user.email;
    if (user.photoURL) $("userPhoto").src = user.photoURL; else $("userPhoto").style.display = "none";
  }
  const demo = $("demoNotice");
  if (loggedIn && CFG.demoMode) {
    demo.classList.remove("hidden");
    demo.textContent = "DEMO MODE — Firebase is not set up yet, so login is simulated and posts are saved in this browser only. Set firebaseConfig in config.js + serverUrl to go live (see README).";
  } else demo.classList.add("hidden");
  const fbN = $("fbNotice");
  if (loggedIn && !CFG.facebookAppId) {
    fbN.classList.remove("hidden");
    fbN.textContent = "Facebook is NOT connected yet — posts are scheduled but nothing is posted to Facebook until a Facebook Developer App + Page token is set up on the server (see README — free, no card).";
  } else fbN.classList.add("hidden");
}
function renderAll() { renderLists(); renderBulk(); renderPreview(); }
function syncFormatUI() {
  document.querySelectorAll("#formatPills .pill").forEach((b) => b.classList.toggle("active", b.dataset.format === currentFormat));
  const isText = currentFormat === "text";
  $("mediaBox").classList.toggle("hidden", isText);
  if (!isText) {
    $("mediaLabel").textContent = currentFormat === "photo" ? "Upload photo" : currentFormat === "reel" ? "Upload reel video" : "Upload video";
    $("mediaInput").accept = currentFormat === "photo" ? "image/*" : "video/*";
  }
  renderPreview();
}

// ---------- Facebook connect (approved flow, Q25) ----------
function openFbModal() {
  const body = $("fbModalBody"), go = $("fbModalGo");
  if (!CFG.facebookAppId) {
    body.innerHTML = `<p><b>Not ready yet — needs a Facebook Developer App (free, no card).</b></p>
      <p class="muted">Steps for the owner (once, ~10 min):<br>
      1. Go to <a href="https://developers.facebook.com" target="_blank" rel="noopener">developers.facebook.com</a> → Create App → type "Business".<br>
      2. Add products: <b>Facebook Login</b> and <b>Pages API</b>.<br>
      3. In App Settings, add this app's URL as the OAuth redirect.<br>
      4. Get a long-lived Page access token for the Wildlife Animal Page and put it in the <b>server</b> as <code>FB_PAGE_ACCESS_TOKEN</code> (never in the repo).<br>
      5. Paste the App ID into <code>web/config.js</code> (<code>facebookAppId</code>) — then this button opens the real Facebook login.</p>
      <p class="muted">Until then, scheduling works, but the server reports posts as “waiting for Facebook”.</p>`;
    go.classList.add("hidden");
  } else {
    body.innerHTML = `<p>You will log in with Facebook, allow PostPilot to post to Pages, then pick your Page from the list.</p>`;
    go.classList.remove("hidden");
    go.onclick = () => {
      const url = "https://www.facebook.com/v21.0/dialog/oauth?client_id=" + encodeURIComponent(CFG.facebookAppId)
        + "&redirect_uri=" + encodeURIComponent(location.origin + location.pathname)
        + "&scope=pages_manage_posts,pages_read_engagement,pages_show_list&response_type=code";
      location.href = url;
    };
  }
  $("fbModal").classList.remove("hidden");
}

// ---------- Wire up ----------
function init() {
  loadLocal();
  // Page select: default Page now; more Pages are added after Facebook connect.
  const sel = $("pageSelect");
  sel.innerHTML = `<option value="${CFG.defaultPage.id}">${esc(CFG.defaultPage.name)}</option>`;
  try {
    const saved = JSON.parse(localStorage.getItem(LS_PAGE) || "null");
    if (saved && saved.id !== CFG.defaultPage.id) {
      const o = document.createElement("option"); o.value = saved.id; o.textContent = saved.name; sel.appendChild(o);
    }
  } catch {}
  $("fbStatus").textContent = CFG.facebookAppId ? "Facebook app configured" : "Not connected";

  const today = new Date(); $("slotDate").value = today.toISOString().slice(0, 10);

  document.querySelectorAll("#formatPills .pill").forEach((b) => b.onclick = () => { currentFormat = b.dataset.format; syncFormatUI(); });
  $("mediaInput").addEventListener("change", () => {
    const f = $("mediaInput").files[0];
    if (!f) { $("mediaPreview").innerHTML = ""; return; }
    if (f.type.startsWith("image")) {
      const r = new FileReader(); r.onload = () => { $("mediaPreview").innerHTML = `<img src="${r.result}" style="max-width:100%;max-height:180px;border-radius:10px;margin-top:8px">`; }; r.readAsDataURL(f);
    } else $("mediaPreview").innerHTML = `<div class="muted">📎 ${esc(f.name)}</div>`;
    renderPreview();
  });
  $("postText").addEventListener("input", renderPreview);
  $("captionInput").addEventListener("input", renderPreview);
  $("previewToggle").addEventListener("change", renderPreview);
  $("autoCaptionBtn").onclick = () => {
    const f = readFormPost();
    const auto = autoCaption(f.text, f.file ? f.file.name : "", currentFormat);
    $("captionInput").value = auto.caption + (auto.hashtags.length ? "\n" + auto.hashtags.map((h) => "#" + h).join(" ") : "");
    $("autoCaptionNote").textContent = "Auto-filled from the post ✓ — edit it if you like.";
    renderPreview();
  };
  $("addToBulkBtn").onclick = async () => {
    const post = await buildPostFromForm(0);
    bulkQueue.push(post);
    $("postText").value = ""; $("captionInput").value = ""; $("mediaInput").value = ""; $("mediaPreview").innerHTML = "";
    renderBulk(); $("scheduleMsg").textContent = `${bulkQueue.length} post(s) in the queue — set the 1st slot + gap, then Schedule.`;
  };
  $("scheduleBtn").onclick = async () => {
    if (editingId) { await saveEdit(); return; }
    if (bulkQueue.length) { await schedulePosts([...bulkQueue]); return; }
    const post = await buildPostFromForm(0);
    if (!post.text && !post.mediaName) { $("scheduleMsg").textContent = "Add some text or a photo/video first."; return; }
    await schedulePosts([post]);
    $("postText").value = ""; $("captionInput").value = ""; $("mediaInput").value = ""; $("mediaPreview").innerHTML = "";
  };
  document.querySelectorAll(".tab").forEach((t) => t.onclick = () => {
    currentTab = t.dataset.tab;
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    ["scheduled", "posted", "notifications"].forEach((k) => $("tab-" + k).classList.toggle("hidden", k !== currentTab));
  });
  $("signInBtn").onclick = signInGoogle;
  $("signInBtn2").onclick = signInGoogle;
  $("signOutBtn").onclick = signOut;
  $("connectFbBtn").onclick = openFbModal;
  $("fbModalClose").onclick = () => $("fbModal").classList.add("hidden");
  $("fbModal").addEventListener("click", (e) => { if (e.target === $("fbModal") ) $("fbModal").classList.add("hidden"); });

  renderAuth(); renderAll(); syncFormatUI();
  initFirebase().then((ok) => { if (ok) renderAuth(); });
  if (CFG.serverUrl) { pollServer(); setInterval(pollServer, 60000); }
}
document.addEventListener("DOMContentLoaded", init);
