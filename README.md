# PostPilot — Facebook auto-post web app

A **free** web app that posts on your Facebook Page in your place, on a
schedule you set. Server runs in the cloud, so posts go even when your
phone and laptop are off (like LoopCast).

- **Page:** Wildlife Animal — https://www.facebook.com/profile.php?id=61596576424342 (1 follower, professional account). More Pages later.
- **Spec:** `~/workspace/postpilot-spec.md` — Q1–Q30, approved 2026-12-11.
- **Goal:** `goal_4d5578e2a07f`
- **Cost:** fully free, no card, no paid option. Google login only. Light mode only. English UI. Phone + laptop.

## What v1 does

| Spec | Built |
|---|---|
| All formats — photo, video, reel, text (Q2) | ✅ format pills; reel = one-video Page post |
| No fixed count/day (Q3) | ✅ add as many as you like |
| User provides content (Q4–Q5) | ✅ text + photo/video upload |
| Scheduled, never instant (Q6) | ✅ date + 1st slot time; no "post now" button |
| Only the user for now (Q7) | ✅ single-user, Google login |
| Google login (Q8) | ✅ Firebase Auth (cloud mode) / simulated (demo mode) |
| Fully free (Q9) | ✅ Spark + Railway trial, no card anywhere |
| Name PostPilot (Q10) | ✅ |
| English, light only (Q11, Q13) | ✅ |
| Web app, phone + laptop (Q12) | ✅ responsive, no native app |
| Dashboard: scheduled list + posted history (Q14) | ✅ tabs; no stats (not asked) |
| Edit/delete scheduled posts (Q15) | ✅ |
| Caption/hashtag: user or auto (Q16) | ✅ auto-fill button + auto when blank |
| Auto caption according to the post (Q17) | ✅ keyword-based (lion/tiger/elephant/bird/forest/…) — simple v1, see below |
| Preview optional (Q18) | ✅ toggle, Facebook-style preview card |
| Notification on success/fail (Q19–Q20) | ✅ in-app notifications list, server + web |
| Fail → notify + retry in 3–7 min (Q21) | ✅ server: random 3–7 min, max 3 attempts, then `failed` |
| Bulk schedule in slots (Q22–Q24) | ✅ 1st slot time + gap dropdown (30 min / 1 hr / 2 hr / 3 hr) |
| Connect Facebook flow (Q25) | ✅ button + approved flow; real OAuth needs the Developer App (blocker) |
| Cloud server (Q26) | ✅ Node scheduler, ticks every minute |
| One post = one Page (Q27) | ✅ enforced in UI + server |
| No schedule limit (Q28) | ✅ server-side due-check, not Facebook's 29-day window |
| No Facebook link after posting (Q29) | ✅ history shows status only |

## Layout

```
postpilot/
├── web/            # Firebase Hosting frontend (index.html, app.js, styles.css, config.js)
│   ├── config.js       # <-- fill firebaseConfig + serverUrl + facebookAppId here
│   ├── firebase.json   # hosting config
│   └── firestore.rules # owner-only reads/writes
├── server/         # Node scheduler (server.js, publisher.js, store.js)
│   ├── README.md       # deploy + token setup
│   ├── Dockerfile      # Railway / any container host
│   └── railway.json
└── README.md       # this file
```

## Quick start (local demo — no accounts needed)

```bash
# 1. Server
cd server && npm install && npm test && npm start   # :3000

# 2. Web app — open web/index.html in a browser, OR serve it:
cd ../web && python3 -m http.server 8000
# Sign in (demo mode), schedule a post for 1 minute ahead, watch
# the server mark it retrying (Facebook not connected yet) — that is
# the honest v1 behaviour until the token exists.
```

## Going live — the 3 steps (in order)

### Step 1 — Firebase project (owner, ~10 min, free Spark, no card)
1. https://console.firebase.google.com → Create project, e.g. `postpilot-free`
   (Spark $0). Sign in as pathtodivinity2812@gmail.com, add
   hrithikumarz@gmail.com as Owner like LoopCast.
2. Authentication → Sign-in method → **Google → Enable**.
3. Firestore Database → Create (production mode, **asia-south1** Mumbai).
4. Project settings → Your apps → Web app → copy the config into
   `web/config.js` (`firebaseConfig`). `demoMode` then turns itself off.
5. Deploy hosting:
   ```bash
   npm i -g firebase-tools && firebase login
   cd web && firebase deploy --only hosting,firestore:rules
   ```
   Live URL will be `https://<project-id>.web.app`.

### Step 2 — Scheduler server on Railway (free trial, no card)
Same pattern as LoopCast (`loopcast-server-production.up.railway.app`):
1. Railway → New Project → Deploy from GitHub → repo `loopcast647/postpilot`,
   root directory `server`.
2. Copy the Railway URL into `web/config.js` as `serverUrl`, redeploy web.
3. Check `https://<railway-url>/health`.

### Step 3 — Facebook Developer App + Page token (BLOCKER — owner action)
Real Facebook posting cannot work without this, and it cannot be done by
an agent — the Page owner must do it (free, no card):
1. https://developers.facebook.com → Create App → Business.
2. Add **Facebook Login** + **Pages API**; permissions
   `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`.
3. Get a long-lived Page access token for the Wildlife Animal Page.
4. Set it on the Railway server as `FB_PAGE_ACCESS_TOKEN` (Variables tab).
   Never paste it into the web app, config.js, or git.
5. Paste the App ID into `web/config.js` (`facebookAppId`) — the
   "Connect Facebook" button then opens the real Facebook login.
6. Verify: schedule a test post, check `/health` (`facebookConfigured:
   true`), and confirm the post appears on the Wildlife Animal Page.

**Until Step 3 is done, the app is fully working except the final Facebook
API call** — posts schedule, tick, and are reported as "waiting for
Facebook" with a retry loop. That is deliberate: v1 never claims a live
Facebook post it did not make.

## Auto caption (v1, keyword-based)

If the caption box is left blank, the app matches the post text / file
name against a wildlife keyword list (lion, tiger, elephant, bird,
forest, safari…) and builds a caption + hashtags from the match; if
nothing matches it uses a generic wildlife caption. A smarter
(image-understanding) version is a future upgrade, not v1.

## Verification (2026-12-11, this build)

- ✅ Server tests pass (`npm test`): store, publisher gate, 3–7 min retry
  window, due-post tick, future post untouched.
- ✅ Server runs locally; `/health`, `/api/posts`, `/api/tick` exercised
  with curl (see `server/README.md` for the commands).
- ✅ Web app loads in demo mode; all Q1–Q30 behaviours are in the code.
- ❌ **NOT verified:** a real post on the Wildlife Animal Page — blocked
  on Step 3 (Facebook Developer App + Page token, owner action).
- ❌ **NOT deployed:** Firebase project does not exist yet and Firebase
  login needs the owner's browser session; Railway deploy likewise needs
  the owner to connect the GitHub repo in Railway. Both are documented
  above with exact steps.

## Free-tier watch-outs

- Firebase Spark: Auth + Firestore free; **do NOT enable Storage** (new
  projects need Blaze for it) — media lives on the server disk instead.
- Railway trial: 30 days / $5 credit like LoopCast — watch usage; the
  server is tiny (no FFmpeg), so it sips resources.
- Facebook Graph API: free for posting to your own Page; the Page token
  is long-lived but expires — re-issue it when posts start failing with
  an auth error (the app will notify you in-app).
