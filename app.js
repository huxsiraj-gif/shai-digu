/* Shai Digu: a small host around the game (lib/digu.js).
   It gives the game a toast, full screen (Android app), sideways play, updates and offline use. */
const APP_VER = "1.4";
const GAME = { g: "Digu", src: "lib/digu.js", build: 22 }; // g is the game's global name (window.Digu); build must match lib/digu.js
// The Digu server (Supabase edge function "digu"). The address and publishable key are public by design:
// the tables are only read and written by the function itself.
const SB_URL = "https://kxwuhibzlhdfaytufksu.supabase.co", SB_KEY = "sb_publishable_ac1NB_PiDL6bAqJlCjlyyg_A-ijh2SL";

const $ = s => document.querySelector(s);
const pref = (k, d) => { try { const v = localStorage.getItem("sd-" + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const setPref = (k, v) => { try { v == null ? localStorage.removeItem("sd-" + k) : localStorage.setItem("sd-" + k, JSON.stringify(v)); } catch {} };
let toastT; function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }

const inAndroidApp = / ShaiDiguApp\//.test(navigator.userAgent);
const appBridge = window.ShaiDiguApp;

/* ----- Full screen ----- */
// Only the Android app goes full screen (it hides the phone's bars itself). A browser would show its own
// notice with the website's address, so the website doesn't ask.
let fsOn = false;
function setFullscreen(on){ fsOn = on; if (appBridge?.setFullscreen) { try { appBridge.setFullscreen(on); } catch {} } }
const canFullscreen = () => !!appBridge;

/* ----- Sideways play ----- */
// The phone's screen is turned where it allows that; otherwise the table is turned on the screen.
const game = $("#game"), root = $("#diguRoot");
let gameTurnLocked = false;
const gameWantTurn = () => pref("turn", "") === "1";
const gameTurned = () => game.classList.contains("turned");
function applyGameTurn(){
  const on = gameWantTurn() && !gameTurnLocked && innerHeight > innerWidth;
  game.classList.toggle("turned", on); document.body.classList.toggle("turned", on);
  game.style.setProperty("--tw", innerHeight + "px"); game.style.setProperty("--th", innerWidth + "px");
}
async function setGameTurn(want){
  setPref("turn", want ? "1" : "");
  if (want && screen.orientation?.lock) {
    try {
      await Promise.race([screen.orientation.lock("landscape"), new Promise((_, no) => setTimeout(no, 900))]);
      await new Promise(r => setTimeout(r, 500));
      gameTurnLocked = innerWidth > innerHeight;
      if (!gameTurnLocked) try { screen.orientation.unlock(); } catch {}
    } catch { gameTurnLocked = false; }
  } else if (!want && gameTurnLocked) { try { screen.orientation.unlock(); } catch {} gameTurnLocked = false; }
  applyGameTurn(); window.Digu?.render();
  if (want && gameTurned()) toast("Turn your phone sideways to play");
}

/* ----- The game ----- */
// The app version goes on the address, so a browser never mixes a new page with an old cached script.
const loadScript = (src, fresh) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src + "?v=" + APP_VER + (fresh ? "&t=" + Date.now() : ""); s.onload = ok; s.onerror = no; document.head.append(s); });
// The game's code must be the version this app was made with. A stale copy is fetched again from the server.
async function loadGame(){
  const { g, src, build } = GAME;
  if (window[g]?.build === build) return;
  window[g] = undefined; await loadScript(src);
  if (window[g]?.build === build) return;
  window[g] = undefined; await loadScript(src, true);
  if (window[g]?.build !== build) throw new Error("old game code");
}
const opts = {
  toast,
  close: leave, // "Leave": the game is saved, then the Android app closes (the website shows a "saved" screen)
  turn: () => setGameTurn(!gameWantTurn()), wantTurn: gameWantTurn, turned: gameTurned,
  canFull: canFullscreen, isFull: () => fsOn, full: () => setFullscreen(!fsOn),
  sb: { url: SB_URL, key: SB_KEY },
  about: () => `Version ${APP_VER}` + (inAndroidApp ? ` · Android app ${apkVer() || "1.0"}` : " · website"),
  refresh,
};
// The Android app's version (its bridge says, or the app name in its user agent).
function apkVer(){ try { if (appBridge?.version) return appBridge.version(); } catch {} return appBridge?.exit ? "1.1" : "1.0"; }
// Refresh (tap the name "Shai Digu"): look for a newer version now and reload. The Android app downloads it first (Updater.java).
async function refresh(){
  toast("Checking for updates…");
  if (appBridge?.refresh) { try { appBridge.refresh(); return; } catch {} }
  try {
    const j = await (await fetch("version.json?t=" + Date.now(), { cache: "no-store" })).json();
    if (!inAndroidApp && newerVer(j.version, APP_VER)) { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); }
  } catch {}
  location.reload();
}
// The load screen stays at least a moment, so its cards can fan out, then fades into the game.
const shownAt = performance.now();
function hideSplash(){
  const sp = $("#splash"); if (!sp) return;
  setTimeout(() => sp.classList.add("out"), Math.max(0, 2800 - (performance.now() - shownAt)));
}
// Leave: save the game; the Android app closes, the website shows the logo with "Your game is saved" and Play.
function leave(){
  window.Digu?.hide();
  if (appBridge?.exit) { try { appBridge.exit(); return; } catch {} }
  const sp = $("#splash"); sp.classList.add("bye"); sp.classList.remove("out");
  sp.querySelector(".play").focus();
}
$("#splash .play").onclick = () => { $("#splash").classList.add("out"); setTimeout(() => $("#splash").classList.remove("bye"), 500); window.Digu.show(root, opts); };
async function start(){
  if (canFullscreen() && pref("full", "on") === "on") setFullscreen(true);
  if (gameWantTurn()) await setGameTurn(true); else applyGameTurn();
  try { await loadGame(); }
  catch {
    $("#splash .dots")?.remove();
    $("#splash")?.insertAdjacentHTML("beforeend", `<p class="err">Couldn't load the game. Check your internet and try again.</p>`);
    return;
  }
  window.Digu.show(root, opts);
  hideSplash();
}
// Remember full screen as the player leaves it.
root.addEventListener("click", e => { if (e.target.closest("[data-dg=full]")) setTimeout(() => setPref("full", fsOn ? "on" : "off"), 0); }, true);
addEventListener("resize", () => { applyGameTurn(); setTimeout(() => window.Digu?.render(), 80); });
// Leaving the page saves the game; coming back to a page the browser kept opens the menu again.
addEventListener("pagehide", () => window.Digu?.hide());
addEventListener("pageshow", e => { if (e.persisted && window.Digu?.build === GAME.build) window.Digu.show(root, opts); });

/* ----- Updates ----- */
// Website: a page left open notices a newer version.json and offers to restart into it.
// Android app: it downloads new versions itself (Updater.java) and calls __appUpdated / __apkUpdate.
const newerVer = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
function showUpdate(text, label, action){
  const bar = $("#updBar"); bar.querySelector("span").textContent = text;
  $("#updGo").textContent = label; $("#updGo").onclick = action;
  bar.classList.remove("hidden");
}
$("#updClose").onclick = () => $("#updBar").classList.add("hidden");
window.__appUpdated = v => showUpdate(`Shai Digu v${v} is ready.`, "Restart", () => location.reload());
window.__apkUpdate = (url, v) => {
  if (pref("apkNotice", "") === v) return; // shown once per version
  setPref("apkNotice", v);
  showUpdate("A new Android app is available.", "Download", () => { const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); $("#updBar").classList.add("hidden"); });
};
let webCheckAt = 0;
async function checkWebUpdate(){
  if (inAndroidApp || !navigator.onLine || Date.now() - webCheckAt < 10 * 60 * 1000) return;
  webCheckAt = Date.now();
  try {
    const j = await (await fetch("version.json?t=" + Date.now(), { cache: "no-store" })).json();
    if (newerVer(j.version, APP_VER)) showUpdate(`Shai Digu v${j.version} is available.`, "Update", () => location.reload());
  } catch {}
}
checkWebUpdate();
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkWebUpdate(); });

start();
// The Android app carries its own files, so only the website needs the offline service worker.
if ("serviceWorker" in navigator && !inAndroidApp) navigator.serviceWorker.register("sw.js").catch(() => {});
