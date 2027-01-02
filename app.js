/* Digu: a small host around the game (lib/digu.js).
   It gives the game a toast, full screen (Android app), sideways play, updates and offline use. */
const APP_VER = "12.1";
const GAME = { g: "Digu", src: "lib/digu.js", build: 205 }; // g is the game's global name (window.Digu); build must match lib/digu.js
// The Digu server (Supabase edge function "digu"). The address and publishable key are public by design:
// the tables are only read and written by the function itself.
const SB_URL = "https://kxwuhibzlhdfaytufksu.supabase.co", SB_KEY = "sb_publishable_ac1NB_PiDL6bAqJlCjlyyg_A-ijh2SL";

const $ = s => document.querySelector(s);
const pref = (k, d) => { try { const v = localStorage.getItem("sd-" + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const setPref = (k, v) => { try { v == null ? localStorage.removeItem("sd-" + k) : localStorage.setItem("sd-" + k, JSON.stringify(v)); } catch {} };
let toastT; function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }

// Someone who played before this version kept no "seenVer" yet: a saved name, profile or game shows they did.
// (Read now, before the game saves a fresh deal.)
const playedBefore = (() => { try { return !!(localStorage.getItem("ss-digu") || localStorage.getItem("ss-digu-me") || localStorage.getItem("ss-digu-name")); } catch { return false; } })();
const inAndroidApp = / ShaiDiguApp\//.test(navigator.userAgent);
// 9.6: iPhone: the App Store app says so in its user agent; Safari can put the website on the Home Screen
const inIOSApp = (/ KaaduiOS\/([\d.]+)/.exec(navigator.userAgent) || [])[1] || "";
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const onHomeScreen = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const appBridge = window.ShaiDiguApp;

/* ----- Full screen ----- */
// Only the Android app goes full screen (it hides the phone's bars itself). A browser would show its own
// notice with the website's address, so the website doesn't ask.
let fsOn = false;
function setFullscreen(on){ fsOn = on; if (appBridge?.setFullscreen) { try { appBridge.setFullscreen(on); } catch {} } }
const canFullscreen = () => !!appBridge;

/* ----- Sideways play ----- */
// The phone's screen is turned where it allows that; otherwise the table is turned on the screen.
// The menu and the screens over the table (name, friends, tables, updates, Bondi's setup and results) always stay upright:
// sideways only applies while you play.
const game = $("#game"), root = $("#diguRoot");
let gameTurnLocked = false, turnOn = false, canLock = true;
const gameWantTurn = () => pref("turn", "") === "1";
const gameTurned = () => game.classList.contains("turned");
const uprightNow = () => !!root.querySelector(".dg-menu:not(.hidden), .dg-online:not(.hidden), .sc-pg:not(.hidden), .dg-adminpg:not(.hidden), .bd-screen:not(.hidden) .bd-sheet:not(.hidden), .bd-screen:not(.hidden) .bd-over:not(.hidden)") || !$("#splash")?.classList.contains("out") || !$("#pop").classList.contains("hidden");
// 4.8: while a text box has the phone's own keyboard open, the screen gets short and wide; that is not the phone turning
const typingNow = () => { const a = document.activeElement; return !!a && ((a.tagName === "INPUT" && !a.readOnly && a.inputMode !== "none") || a.tagName === "TEXTAREA"); };
let turnSize = null;
function applyGameTurn(){
  if (typingNow() && turnSize && game.classList.contains("turned")) return; // keep the table as it is until the keyboard closes
  const on = turnOn && !gameTurnLocked && innerHeight > innerWidth; turnSize = [innerWidth, innerHeight];
  game.classList.toggle("turned", on); document.body.classList.toggle("turned", on);
  game.style.setProperty("--tw", innerHeight + "px"); game.style.setProperty("--th", innerWidth + "px");
}
let turning = Promise.resolve();
function turnTo(on, hint){
  turning = turning.then(async () => {
    if (on === turnOn) return;
    turnOn = on;
    const nat = window.ShaiDiguApp && typeof window.ShaiDiguApp.setOrientation === "function" ? window.ShaiDiguApp : null;
    if (nat) { // 6.1: the Android app (3.2+) turns the phone itself, so its own status bar (time, battery) stays across the top
      try { nat.setOrientation(on ? "landscape" : "auto"); } catch {}
      if (on) { for (let i = 0; i < 12 && innerWidth <= innerHeight; i++) await new Promise(r => setTimeout(r, 100)); gameTurnLocked = innerWidth > innerHeight; }
      else gameTurnLocked = false;
    } else if (on && canLock && screen.orientation?.lock) {
      try {
        await Promise.race([screen.orientation.lock("landscape"), new Promise((_, no) => setTimeout(no, 900))]);
        await new Promise(r => setTimeout(r, 500));
        gameTurnLocked = innerWidth > innerHeight;
        if (!gameTurnLocked) try { screen.orientation.unlock(); } catch {}
      } catch { gameTurnLocked = false; }
      if (!gameTurnLocked) canLock = false; // this phone can't turn its screen: turn the table from now on, at once
    } else if (!on && gameTurnLocked) { try { screen.orientation.unlock(); } catch {} gameTurnLocked = false; }
    applyGameTurn(); window.Digu?.render();
    if (on && hint && gameTurned()) toast("Turn your phone sideways to play");
  });
  window.__turning = turning; // 6.2: the deal waits for the table to finish turning
  return turning;
}
const syncTurn = () => turnTo(gameWantTurn() && !uprightNow());
window.__turnSettled = () => (gameWantTurn() && !uprightNow()) === turnOn; // 6.4: false while a turn is still to come
async function setGameTurn(want){ setPref("turn", want ? "1" : ""); await turnTo(want && !uprightNow(), true); }
// Follow the menu and other screens opening and closing.
let syncT; new MutationObserver(() => { clearTimeout(syncT); syncT = setTimeout(syncTurn, 60); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });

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
  report: (e, where) => ELOG?.((where ? where + ": " : "") + (e?.stack || e?.message || e)),
  credit: [{ text: "Hussain Siraj" }, { text: "huxsiraj@gmail.com", href: "mailto:huxsiraj@gmail.com" }, { text: "7652298", href: "tel:7652298" }], // the footer under the version
  about: () => `Version ${APP_VER}` + (inAndroidApp ? ` · Android app ${apkVer() || "1.0"}` : inIOSApp ? ` · iPhone app ${inIOSApp}` : isIOS && onHomeScreen ? " · iPhone" : " · website"),
  iosInstall: () => isIOS && !onHomeScreen && !inIOSApp && localStorage.getItem("ss-ios-tip") !== "0", // 9.6: show "Install on iPhone"
  noWebPush: inAndroidApp || !!inIOSApp, // 9.9: the Android app has its own notifications; the App Store app has none yet
  iosInstallDone: () => { try { localStorage.setItem("ss-ios-tip", "0"); } catch {} },
  refresh,
};
// The Android app's version (its bridge says, or the app name in its user agent).
function apkVer(){ try { if (appBridge?.version) return appBridge.version(); } catch {} return appBridge?.exit ? "1.1" : "1.0"; }
// Refresh (tap the name "Digu"): look for a newer version now and reload. The Android app downloads it first (Updater.java).
async function refresh(){
  toast("Checking for updates…");
  upAt = 0;
  if (appBridge?.refresh) { try { appBridge.refresh(); return; } catch {} }
  try {
    const j = await (await fetch("version.json?t=" + Date.now(), { cache: "no-store" })).json();
    if (!inAndroidApp && newerVer(j.version, APP_VER)) { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); }
  } catch {}
  location.reload();
}
// The load screen stays at least a moment, so its cards can fan out, then fades into the game.
const shownAt = performance.now();
{ const v = $("#splash .sp-ver"); if (v) v.textContent = "Version " + APP_VER; }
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
  applyGameTurn(); // upright to start: the load screen and the menu come first
  try { await loadGame(); }
  catch {
    $("#splash .dots")?.remove();
    $("#splash")?.insertAdjacentHTML("beforeend", `<p class="err">Couldn't load the game. Check your internet and try again.</p>`);
    return;
  }
  window.Digu.show(root, opts);
  hideSplash();
  setTimeout(async () => { if (!(await showWhatsNew())) checkUpdate(true); else setTimeout(() => checkUpdate(true), 20000); }, 3200); // after the load screen (12.1: after What's new too)
}
// Remember full screen as the player leaves it.
root.addEventListener("click", e => { if (e.target.closest("[data-dg=full]")) setTimeout(() => setPref("full", fsOn ? "on" : "off"), 0); }, true);
addEventListener("resize", () => { applyGameTurn(); setTimeout(() => window.Digu?.render(), 80); });
// Leaving the page saves the game; coming back to a page the browser kept opens the menu again.
addEventListener("pagehide", () => window.Digu?.hide());
addEventListener("pageshow", e => { if (e.persisted && window.Digu?.build === GAME.build) window.Digu.show(root, opts); });

/* ----- Updates ----- */
// Every time the game opens or comes back to the screen it looks for a newer version.json on the website.
// A newer version pops up with what's new and "Update now". After an update, "What's new" shows once.
// The Android app also downloads new versions by itself (Updater.java) and then calls __appUpdated.
// A new Android app (APK) is only needed when a release changes the Android code; the popup says so.
const SITE = inAndroidApp ? "https://huxsiraj-gif.github.io/shai-digu/" : "";
const newerVer = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; } return false; };
{ const t = pref("updTry", null); if (t && !newerVer(t.v, APP_VER)) setPref("updTry", null); } // that update worked
const escT = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// The notes for every version after `from` up to `to`, newest first.
const notesBetween = (all, from, to) => Object.keys(all || {}).filter(v => newerVer(v, from) && !newerVer(v, to)).sort((x, y) => newerVer(x, y) ? -1 : 1)
  .flatMap(v => (all[v].items || []));
function popup({ kick, title, items = [], go, goText, later = "Later" }){
  const el = $("#pop");
  // A round gold icon: a gift for what's new, a phone for a new Android app, a download arrow for an update
  const ic = /^Updated/.test(kick) ? '<path d="M20 12v9H4v-9M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/>'
    : /Android/.test(kick) ? '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>'
    : '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>';
  el.querySelector(".pic").innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ic}</svg>`;
  el.querySelector(".pk").textContent = kick; el.querySelector("h3").textContent = title;
  el.querySelector("ul").innerHTML = items.slice(0, 6).map(t => `<li>${escT(t)}</li>`).join("");
  el.querySelector("ul").classList.toggle("hidden", !items.length);
  const g = el.querySelector(".pgo"), l = el.querySelector(".plater");
  g.textContent = goText; g.onclick = () => { close(); go?.(); };
  l.textContent = later; l.classList.toggle("hidden", !later); l.onclick = close;
  function close(){ el.classList.add("hidden"); }
  el.classList.remove("hidden"); g.focus();
}
function updateNow(target){
  toast("Updating…");
  if (target) setPref("updTry", { v: target, at: Date.now() });
  if (appBridge?.refresh) { try { appBridge.refresh(); return; } catch {} }
  navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}).finally(() => setTimeout(() => location.reload(), 400));
}
let upAt = 0, upShown = "", autoUpd = "";
// 12.1: the player is at the menu (or the load screen), not playing or at a table: a safe moment to update
const atMenu = () => !!root.querySelector(".dg-menu:not(.hidden)") && !root.querySelector(".dg-online:not(.hidden), .bd-screen:not(.hidden)") && !window.Digu?.busy?.();
setInterval(() => { if (autoUpd && atMenu() && document.visibilityState === "visible" && $("#pop").classList.contains("hidden")) { const v = autoUpd; autoUpd = ""; toast(`Updating to ${v}…`); updateNow(v); } }, 4000);
async function checkUpdate(force){
  if (!navigator.onLine || (!force && Date.now() - upAt < 2 * 60 * 1000)) return;
  upAt = Date.now();
  try {
    const [j, w] = await Promise.all([
      fetch(SITE + "version.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.json()),
      fetch(SITE + "whatsnew.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.json()).catch(() => ({}))]);
    if (!newerVer(j.version, APP_VER) || upShown === j.version) return;
    // Just tried this update and it didn't take (usually the website was still publishing): say so, and ask again later.
    const tried = pref("updTry", null);
    if (tried?.v === j.version && Date.now() - tried.at < 3 * 60 * 1000) { upShown = j.version; setPref("updTry", null); toast("The update isn't ready yet. Try again in a few minutes."); setTimeout(() => { upShown = ""; }, 3 * 60 * 1000); return; }
    upShown = j.version;
    const items = notesBetween(w, APP_VER, j.version);
    // 12.1: at the menu (not in a game), the update installs by itself; in a game it waits for the menu
    if (!(inAndroidApp && j.minApk > apkCode())) { autoUpd = j.version; if (atMenu()) { toast(`Updating to ${j.version}…`); updateNow(j.version); return; } }
    // An app older than this release's minApk can't run it: only a new Android app helps.
    const needApk = inAndroidApp && j.minApk > apkCode();
    popup(needApk
      ? { kick: "Update available", title: `Digu ${j.version} needs the new Android app`, items, goText: "Download", go: () => downloadApk(j.apkUrl) }
      : { kick: "Update available", title: `Digu ${j.version} is ready`, items, goText: "Update now", go: () => updateNow(j.version) });
  } catch {}
}
// The installed Android app's versionCode (1.0 → 1, 1.1 → 2, 1.2 → 3, …)
function apkCode(){ const v = apkVer(); return { "1.0": 1, "1.1": 2, "1.2": 3 }[v] || (v ? 3 + Math.round((parseFloat(v) - 1.2) * 10) : 0); }
function downloadApk(url){ const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); }
// Called by the Android app once it has downloaded a new version by itself.
window.__appUpdated = v => { upShown = v; if (atMenu()) { toast(`Updating to ${v}…`); setTimeout(() => location.reload(), 600); return; } autoUpd = v; // 12.1: at the menu it restarts by itself
 fetch("whatsnew.json?t=" + Date.now()).then(r => r.json()).catch(() => ({})).then(w =>
  popup({ kick: "Update ready", title: `Digu ${v} is ready`, items: notesBetween(w, APP_VER, v), goText: "Restart now", go: () => location.reload() })); };
// Called by the Android app when a newer APK exists: shown once per APK, and only if a release since this app needs it.
window.__apkUpdate = async (url, v) => {
  if (pref("apkNotice", "") === v) return;
  let w = {}; try { w = await (await fetch(SITE + "whatsnew.json?t=" + Date.now(), { cache: "no-store" })).json(); } catch {}
  const since = Object.keys(w).filter(x => newerVer(x, apkVer() || "1.0") && w[x].apk);
  if (!since.length) return; // nothing in the Android app itself has changed for this phone
  setPref("apkNotice", v);
  popup({ kick: "New Android app", title: "Install the new Android app", items: since.sort((x, y) => newerVer(x, y) ? -1 : 1).flatMap(x => w[x].items).slice(0, 4),
    goText: "Download", go: () => downloadApk(url) });
};
// After an update: what's new, once.
async function showWhatsNew(){
  let seen = pref("seenVer", null);
  // Players from before 1.5 have no record yet: a saved game or profile means they've played an older version.
  if (!seen && playedBefore) seen = "1.4";
  setPref("seenVer", APP_VER);
  if (!seen || !newerVer(APP_VER, seen)) return false;
  let w = {}; try { w = await (await fetch("whatsnew.json?v=" + APP_VER)).json(); } catch {}
  const items = notesBetween(w, seen, APP_VER); if (!items.length) return false;
  popup({ kick: "Updated", title: `What's new in Kaadu ${APP_VER}`, items, goText: "Let's play", later: "" });
  return true;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkUpdate(); });
setInterval(() => { if (!document.hidden) checkUpdate(true); }, 10 * 60 * 1000); // 12.1: an app left open for hours still finds new versions

// Android app 1.3+: give it your friends profile so it can check for invites while the game is closed.
let profSent = null;
function syncProfile(){
  if (!appBridge?.setProfile) return;
  let me = null; try { me = JSON.parse(localStorage.getItem("ss-digu-me") || "null"); } catch {}
  const k = me?.pid && me?.pkey ? me.pid + " " + me.pkey : "";
  if (k === profSent) return; profSent = k;
  try { appBridge.setProfile(me?.pid || "", me?.pkey || ""); } catch {}
}
setInterval(syncProfile, 5000);
document.addEventListener("visibilitychange", syncProfile);

start();
// The Android app carries its own files, so only the website needs the offline service worker.
if ("serviceWorker" in navigator && !inAndroidApp) navigator.serviceWorker.register("sw.js").catch(() => {});

// The Android app asks this when the phone's Back button is pressed: true = handled here, false = leave the app.
window.shaiBack = () => {
  const p = $("#pop"); if (p && !p.classList.contains("hidden")) { p.classList.add("hidden"); return true; }
  try { return !!window.Digu?.back?.(); } catch { return false; }
};
// 4.1: the phone's (or computer's) clock on the game tables, for when the table is turned or full screen and the phone's own clock is hidden
function tickClock(){ const t = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[AaPp]\.?\s?[Mm]\.?$/, "").replace(/^[AaPp]\.?[Mm]\.?\s?/, ""); /* short: no AM/PM */ document.querySelectorAll(".sd-clock").forEach(e => { if (e.textContent !== t) e.textContent = t; }); }
// 10.5: problem reports. An error, a frozen screen, or a session that ended while frozen is sent to the server
// (the version, the kind of app, the screen and what went wrong: no names, no ids), so it can be found and fixed.
const ELOG = (() => {
  const q = [], app = inAndroidApp ? "android " + (apkVer() || "") : inIOSApp ? "iphone app" : isIOS ? (onHomeScreen ? "iphone home" : "iphone web") : "web";
  const screen = () => { try { const v = s => { const e = document.querySelector(s); return e && !e.classList.contains("hidden") && e.offsetParent !== null; };
    return (v(".bd-screen") ? "bondi" : v(".dg-online") ? "online" : v(".dg-menu") ? "menu" : v(".sc-pg") ? "sheet" : "digu") + (localStorage.getItem("ss-lang") === "dv" ? " dv" : ""); } catch { return "?"; } };
  let sent = 0, t = null;
  const flush = () => { t = null; if (!q.length || sent >= 12) return; const e = q.splice(0, 5); sent += e.length;
    fetch(SB_URL + "/functions/v1/digu", { method: "POST", headers: { "content-type": "application/json", apikey: SB_KEY }, body: JSON.stringify({ a: "elog", e }), keepalive: true }).catch(() => {}); };
  const add = (msg, scr) => { msg = String(msg || "").slice(0, 400); if (!msg || q.some(x => x.msg === msg)) return; q.push({ ver: APP_VER, app, screen: scr || screen(), msg }); if (!t) t = setTimeout(flush, 3000); };
  window.addEventListener("error", e => add((e.message || "error") + (e.filename ? " @ " + e.filename.split("/").pop() + ":" + e.lineno : "")));
  window.addEventListener("unhandledrejection", e => add("promise: " + (e.reason?.message || e.reason)));
  // a frozen screen: the clock below stops while the app is on screen
  let last = Date.now(), vis = document.visibilityState === "visible";
  document.addEventListener("visibilitychange", () => { vis = document.visibilityState === "visible"; last = Date.now(); try { localStorage.setItem("ss-hb", JSON.stringify({ s: vis ? "on" : "off", at: Date.now(), sc: screen() })); } catch {} });
  setInterval(() => { const now = Date.now(), gap = now - last; last = now;
    if (vis && document.visibilityState === "visible" && gap > 6000) add(`froze ${Math.round(gap / 1000)}s`);
    try { if (vis) localStorage.setItem("ss-hb", JSON.stringify({ s: "on", at: now, sc: screen() })); } catch {} }, 1000);
  // the last session ended while it was on screen and its clock had stopped: it was most likely frozen (closing the app normally sends it to the background first)
  try { const h = JSON.parse(localStorage.getItem("ss-hb") || "null"); if (h && h.s === "on" && Date.now() - h.at > 4000) add(`last session ended frozen (${Math.round((Date.now() - h.at) / 1000)}s ago)`, h.sc); } catch {}
  return add;
})();
setInterval(tickClock, 5000); new MutationObserver(() => { if (document.querySelector(".sd-clock:empty")) tickClock(); }).observe(document.body, { childList: true, subtree: true });
// 11.5: while you play, the phone's screen stays on (it used to go dark and lock mid-game). The screen wake lock where the phone
// has it; otherwise (the Android app, older iPhones) a tiny silent video plays out of sight, which also keeps the screen on.
(() => {
  let lock = null, vid = null, asking = false;
  const want = () => document.visibilityState === "visible" && !uprightNow();
  const video = () => { if (vid) return vid; vid = document.createElement("video"); vid.src = "lib/awake.mp4"; vid.muted = true; vid.loop = true; vid.playsInline = true;
    vid.setAttribute("playsinline", ""); vid.setAttribute("aria-hidden", "true"); vid.style.cssText = "position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;pointer-events:none"; document.body.append(vid); return vid; };
  async function sync() {
    if (want()) {
      if (lock || asking) return;
      if (navigator.wakeLock?.request) { asking = true; try { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); asking = false; return; } catch { asking = false; } }
      const v = video(); if (v.paused) v.play().catch(() => {});
    } else {
      if (lock) { const l = lock; lock = null; l.release().catch(() => {}); }
      if (vid && !vid.paused) vid.pause();
    }
  }
  document.addEventListener("visibilitychange", sync);
  addEventListener("pointerdown", () => setTimeout(sync, 0), true); // a tap lets the video start where it needs one
  setInterval(sync, 3000);
})();
