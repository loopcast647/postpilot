# PostPilot — scheduler server

Node + Express. Checks due posts **every minute** and publishes them to the
Facebook Page, even when the user's phone/laptop is off (Q26, like LoopCast).

## Run locally

```bash
cd server
npm install
npm start          # listens on :3000, first tick runs immediately
npm test           # node --test, no extra deps
```

## Environment (server only — never in the repo)

| Variable | What it is |
|---|---|
| `PORT` | Port (Railway sets this itself) |
| `FB_PAGE_ID` | Default: `61596576424342` (Wildlife Animal Page) |
| `FB_PAGE_ACCESS_TOKEN` | **Required for real posting.** Long-lived Page token. Without it the publisher returns `FACEBOOK_NOT_CONNECTED`, posts stay `retrying`, and the user is notified — nothing is faked. |
| `DATA_DIR` | Where posts/notifications/media live on disk (default `./data`) |

## How the Facebook token is made (owner, once — free, no card)

1. https://developers.facebook.com → Create App → Business type.
2. Add products: **Facebook Login** + **Pages API**.
3. Permissions needed: `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`.
4. Get a long-lived Page access token for the Wildlife Animal Page
   (Graph API Explorer → get User token → extend → get Page token, or the
   app's own OAuth flow in the web app once `facebookAppId` is set).
5. Put it in the server environment as `FB_PAGE_ACCESS_TOKEN` (Railway:
   Variables tab). Never paste it into the web app, config.js, or git.

Facebook's own scheduler only allows 10 min – 29 days ahead — PostPilot
does NOT use it. The server stores far-future posts and publishes them
when due (Q28: no schedule limit).

## Failure handling (Q21)

Failed publish → in-app notification + retry in **3–7 minutes** (random).
Real Facebook errors: after 3 attempts the post is marked `failed`.
`FACEBOOK_NOT_CONNECTED`: the post stays `retrying` (setup pending is not
a failure) and the user is notified once, then every 10th attempt.

## Deploy — Railway (same pattern as LoopCast, free trial, no card)

1. Push this repo to GitHub (`loopcast647/postpilot`).
2. Railway → New Project → Deploy from GitHub repo → pick the repo,
   root directory `server`.
3. Set `FB_PAGE_ACCESS_TOKEN` in Variables (after the Developer App exists).
4. Copy the Railway URL into `web/config.js` as `serverUrl`, then deploy
   the web app to Firebase Hosting (see root README).
5. Check `https://<railway-url>/health` — `facebookConfigured` should be
   `true` once the token is set.

Railway free trial limits (same as LoopCast): trial credit / days — watch
usage. The server is small (no FFmpeg), so it sips resources.

## Deploy — single service (frontend + server together)

The server serves `server/public/` when it exists. Copy the web app in:

```bash
cp -r ../web server/public
# then deploy server/ — the dashboard is served at / and the API at /api/*
```

## API

- `GET /health` — status + counts + `facebookConfigured`
- `GET /api/posts` · `POST /api/posts` · `DELETE /api/posts/:id`
- `POST /api/media` (multipart `media`) → `{ mediaId }` · `GET /api/media/:id`
- `GET /api/notifications` · `POST /api/tick` (run one pass now)
