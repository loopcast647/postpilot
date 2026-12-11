// PostPilot — configuration
// Fill in firebaseConfig when the Firebase project exists (see README.md).
// Until then the app runs in DEMO mode: Google login is simulated and
// data saves in the visitor's browser only (localStorage). The server
// (server/) is the source of truth once SERVER_URL is set — it checks
// due posts every minute and publishes them, even when this browser is off.
// Nothing here is paid. Firebase Spark plan is free, no card.
window.POSTPILOT_CONFIG = {
  appName: "PostPilot",
  // ---- Facebook Page (Q1) — start with this one Page, more later ----
  defaultPage: {
    id: "61596576424342",
    name: "Wildlife Animal",
    url: "https://www.facebook.com/profile.php?id=61596576424342"
  },
  // ---- Scheduler server (Q26) — set after the server is deployed ----
  // Live 2026-12-11: https://postpilot-production-e60cdee0.up.railway.app
  serverUrl: "https://postpilot-production-e60cdee0.up.railway.app",
  // ---- Facebook Developer App (BLOCKER — needs user action, no card) ----
  // Real Facebook posting needs a Facebook Developer App + a Page access
  // token. Create the app at developers.facebook.com, add Facebook Login
  // + Pages API, get a long-lived Page token and put it in the SERVER's
  // environment (FB_PAGE_ACCESS_TOKEN) — NEVER in this file or the repo.
  facebookAppId: "2330644227479875", // paste App ID here when the Developer App exists
  // ---- Firebase (free Spark plan) — paste your web-app config here ----
  // 1) console.firebase.google.com -> Create project (Spark, $0, no card)
  // 2) Build -> Authentication -> Sign-in method -> Google -> Enable
  // 3) Build -> Firestore Database -> Create (production mode, asia-south1)
  // 4) Project settings -> Your apps -> Web app -> copy firebaseConfig here
  firebaseConfig: {
    apiKey: "AIzaSyDo5Teul4d-lLP-YoL3oABWxMgmW2RMQSw",
    authDomain: "hrithik-postpilot.firebaseapp.com",
    projectId: "hrithik-postpilot",
    storageBucket: "hrithik-postpilot.firebasestorage.app",
    messagingSenderId: "1040985723435",
    appId: "1:1040985723435:web:f5483e3f77e48c15b7d06e"
  },
  demoMode: true
};
if (window.POSTPILOT_CONFIG.firebaseConfig && window.POSTPILOT_CONFIG.firebaseConfig.apiKey) {
  window.POSTPILOT_CONFIG.demoMode = false;
}
