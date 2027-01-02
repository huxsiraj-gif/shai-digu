/* Digu: the Maldivian rummy card game, against three computer players.
   Each player holds 10 cards. On your turn take one card (from the pack or the discard pile), then throw one away.
   Call Digu when your 10 cards make three groups: 3 · 3 · 4. A group is three or four cards of the same number,
   or a run of one suit in order (A-2-3 … Q-K-A). Every player plays for themselves: whoever calls Digu takes
   the round bonus (100) plus the points of their ten cards. Each other player scores their hand: cards in groups
   of three count plus, the cards left over count minus (Ace 15, J Q K 10, others face value; a group of four counts three).
   The game in progress is kept on this device. */
(function () {
  const SUITS = ["♠", "♥", "♦", "♣"], RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const NAMES = ["You", "Humaid", "Layaan", "Shai"];
  const QUICK = ["Hi 👋", "Good luck!", "Nice one!", "So close!", "Hurry up 😄", "Well played", "Good game", "Thanks!"]; // chat quick phrases
  // computer players: three are picked for each new game. 8.4: the owner manages the list (admin, Bots); each phone keeps the latest copy
  const BOT_DEF = ["Maain", "Humaid", "Layaan", "Nanna", "Onbe", "Shai", "Sahaa"].map(n => ({ name: n, look: n, photo: null }));
  let BOTINFO = (() => { try { const l = JSON.parse(localStorage.getItem("ss-digu-bots") || "null"); return Array.isArray(l) && l.length >= 3 ? l : BOT_DEF; } catch { return BOT_DEF; } })();
  let BOTS = BOTINFO.map(x => x.name);
  const setBots = l => { if (!Array.isArray(l) || l.length < 3) return; BOTINFO = l.map(x => ({ name: String(x.name), look: x.look || null, photo: x.photo || null })); BOTS = BOTINFO.map(x => x.name); try { localStorage.setItem("ss-digu-bots", JSON.stringify(BOTINFO)); } catch {} };
  const pickBots = () => BOTS.slice().sort(() => Math.random() - .5).slice(0, 3);
  // Turn alert: a buzz and a soft chime when it becomes your turn (saved per phone).
  let alertOn = (() => { try { return localStorage.getItem("ss-digu-alert") !== "0"; } catch { return true; } })();
  let actx = null;
  function wakeSound() { // audio can only start after a tap
    if (actx) { if (actx.state === "suspended") actx.resume().catch(() => {}); return; }
    try { const A = window.AudioContext || window.webkitAudioContext; if (A) actx = new A(); } catch {}
  }
  function chime() {
    if (!actx || actx.state !== "running") return;
    const t0 = actx.currentTime;
    [[784, 0], [1175, 0.13]].forEach(([f, d]) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.18, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.32);
      o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.35);
    });
  }
  // The Android app's bridge (vibrate, full screen).
  const phone = () => window.ShaiDiguApp;
  function buzz() {
    // three firm pulses: easy to feel when it is your turn
    try { const A = phone(); if (A?.vibrate) { A.vibrate(120); setTimeout(() => A.vibrate(120), 220); setTimeout(() => A.vibrate(160), 440); return; } } catch {}
    try { navigator.vibrate?.([120, 100, 120, 100, 160]); } catch {}
  }
  // Your turn: a gold banner slides down like a notification, the table flashes, and (with the turn alert on) a buzz and chime
  function turnBanner() {
    if (!root) return;
    root.querySelector(".dg-turnban")?.remove();
    const b = document.createElement("div"); b.className = "dg-turnban narrow"; b.setAttribute("role", "status"); // 5.5 narrow: beside the back button, clear of the buttons on the right
    b.innerHTML = `<span class="tb-bell">${I('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>')}</span><span><b>Your turn</b><small>It's your move</small></span>`;
    root.append(b); setTimeout(() => b.classList.add("out"), 2300); setTimeout(() => b.remove(), 2800);
  }
  function yourTurn() {
    const area = root?.querySelector(".dg-area");
    if (area) { area.classList.remove("yt"); void area.offsetWidth; area.classList.add("yt"); clearTimeout(yourTurn.t); yourTurn.t = setTimeout(() => area.classList.remove("yt"), 1700); }
    if (!alertOn) return;
    buzz(); chime();
  }
  // Simple drawn faces for each player (our own artwork).
  const FACE = (() => {
    const eyes = '<circle cx="17" cy="18.2" r=".95" fill="#2b1d12"/><circle cx="23" cy="18.2" r=".95" fill="#2b1d12"/><path d="M17.6 21.6c1.4 1.2 3.4 1.2 4.8 0" fill="none" stroke="#7a3b26" stroke-width="1.1" stroke-linecap="round"/>';
    const body = (shirt, skin) => `<path d="M5 41c1-8.5 7.2-12.5 15-12.5S34 32.5 35 41z" fill="${shirt}"/><path d="M17 23h6v6.2c-1 1-2 1.5-3 1.5s-2-.5-3-1.5z" fill="${skin}" opacity=".85"/>`;
    const head = skin => `<ellipse cx="20" cy="17.6" rx="7.4" ry="8" fill="${skin}"/><ellipse cx="12.7" cy="18.4" rx="1.3" ry="1.9" fill="${skin}"/><ellipse cx="27.3" cy="18.4" rx="1.3" ry="1.9" fill="${skin}"/>`;
    const wrap = x => `<svg class="dg-face" viewBox="4 3.5 32 32" aria-hidden="true">${x}</svg>`;
    const eyesLow = eyes.replace(/18\.2/g, "19").replace("21.6c1.4 1.2 3.4 1.2 4.8 0", "22.2c1.4 1.2 3.4 1.2 4.8 0");
    const man = (shirt, skin, top) => wrap(body(shirt, skin) + head(skin) + top + eyes);
    const hijab = (dress, scarf, inner, skin, extra = "") => wrap(`<path d="M4.5 41c1.2-8.2 6.6-12.6 15.5-12.6S34.3 32.8 35.5 41z" fill="${dress}"/><path d="M10 19.5C10 12 14.4 7 20 7s10 5 10 12.5v5.5c-1.8 4.6-5.6 7-10 7s-8.2-2.4-10-7z" fill="${scarf}"/><ellipse cx="20" cy="18.6" rx="6.6" ry="7.4" fill="${skin}"/><path d="M12.8 17.2c.8-5 3.6-7.4 7.2-7.4s6.4 2.4 7.2 7.4c-1.8-2-4.2-3-7.2-3s-5.4 1-7.2 3z" fill="${inner}"/>` + extra + eyesLow);
    const you = wrap(body("#1f7a8c", "#c58b62") + head("#d39a6e") + '<path d="M12.4 17c-.4-6 3.1-9.6 7.6-9.6 4.8 0 8.2 3.4 7.6 9.4-1-2.6-2.4-4.3-4.6-4.9-2.2 1.6-6.4 2.1-9.2 1.4-.8 1-1.2 2.2-1.4 3.7z" fill="#1b1410"/>' + eyes);
    // One look per computer player: [face, ring colour]
    const looks = {
      // Maain: short hair and a beard
      Maain: [man("#2f6fb3", "#c4875c", '<path d="M12.6 16.4c-.2-5.8 3.2-9 7.4-9s7.6 3.2 7.4 9c-.9-2.4-2.6-3.6-7.4-3.6s-6.5 1.2-7.4 3.6z" fill="#17110d"/><path d="M12.8 18.6c.6 5.6 3.8 8.6 7.2 8.6s6.6-3 7.2-8.6c-.8 1.8-2 2.4-3 2.4-1 1.2-2.6 1.6-4.2 1.6s-3.2-.4-4.2-1.6c-1 0-2.2-.6-3-2.4z" fill="#241a14"/>'), "#3b82c4"],
      // Humaid: a cap
      Humaid: [man("#2b5b78", "#b5784e", '<path d="M12.4 15.6c0-5.2 3.4-8.4 7.6-8.4s7.6 3.2 7.6 8.4z" fill="#2d3a4a"/><path d="M11.2 15.2h17.6c1.4 0 1.4 2.2 0 2.2H11.2c-1.4 0-1.4-2.2 0-2.2z" fill="#1f2935"/><circle cx="20" cy="7.6" r="1" fill="#f3c95c"/>'), "#c27a2c"],
      // Layaan: curly hair and glasses
      Layaan: [man("#3f8a4f", "#d09466", '<g fill="#1a1310"><circle cx="13.4" cy="13.4" r="2.6"/><circle cx="16.4" cy="10.6" r="2.9"/><circle cx="20" cy="9.5" r="3.1"/><circle cx="23.6" cy="10.6" r="2.9"/><circle cx="26.6" cy="13.4" r="2.6"/></g><g fill="none" stroke="#2a2a2a" stroke-width=".9"><circle cx="17" cy="18.2" r="2.2"/><circle cx="23" cy="18.2" r="2.2"/><path d="M19.2 18.2h1.6"/></g>'), "#4a9a5a"],
      // Onbe: side-parted hair and a moustache
      Onbe: [man("#a8433a", "#a96a44", '<path d="M12.4 16.6c-.3-5.6 3-9.2 7.8-9.2 4.4 0 7.6 3 7.4 8.6-1.2-2.8-3.4-4.6-6.4-4.8-1.6 1.8-5.6 2.6-8.8 5.4z" fill="#14100c"/><path d="M16.6 20.7c1.3-1 2.4-1 3.4-.2 1-.8 2.1-.8 3.4.2-1 1-2.3 1.1-3.4.4-1.1.7-2.4.6-3.4-.4z" fill="#1c1410"/>'), "#b5473c"],
      // Nanna: a rose headscarf
      Nanna: [hijab("#9c3f78", "#c2569a", "#a8427f", "#dca37a"), "#3a9a78"],
      // Sahaa: a teal headscarf with a gold pin
      Sahaa: [hijab("#1f6f66", "#2a9d8f", "#23867a", "#c98d62", '<circle cx="27.6" cy="25.4" r="1.2" fill="#f3c95c"/><circle cx="27.6" cy="25.4" r=".5" fill="#fff6d8"/>'), "#8a5cc2"],
      // Shai: a navy headscarf with a cream trim
      Shai: [hijab("#263b5c", "#34507a", "#2c4468", "#e0ac84", '<path d="M12.6 19.4c.5-6.2 3.5-9.8 7.4-9.8s6.9 3.6 7.4 9.8" fill="none" stroke="#eadcb4" stroke-width=".9"/><circle cx="16" cy="21.6" r="1.1" fill="#e48a7a" opacity=".45"/><circle cx="24" cy="21.6" r="1.1" fill="#e48a7a" opacity=".45"/>'), "#c9a23a"],
    };
    // Faces a player can pick for themselves (on the name screen, or in their profile): [face, ring colour]
    const mine = [
      [you, "#1e5e7a"],
      [man("#7a4fb3", "#c4875c", '<path d="M12.6 16.4c-.2-5.8 3.2-9 7.4-9s7.6 3.2 7.4 9c-.9-2.4-2.6-3.6-7.4-3.6s-6.5 1.2-7.4 3.6z" fill="#3b2a1e"/><path d="M12.8 18.6c.6 5.6 3.8 8.6 7.2 8.6s6.6-3 7.2-8.6c-.8 1.8-2 2.4-3 2.4-1 1.2-2.6 1.6-4.2 1.6s-3.2-.4-4.2-1.6c-1 0-2.2-.6-3-2.4z" fill="#4a3424"/>'), "#7a4fb3"],
      [man("#c0632e", "#a96a44", '<path d="M12.4 15.6c0-5.2 3.4-8.4 7.6-8.4s7.6 3.2 7.6 8.4z" fill="#b23a3a"/><path d="M11.2 15.2h17.6c1.4 0 1.4 2.2 0 2.2H11.2c-1.4 0-1.4-2.2 0-2.2z" fill="#8a2c2c"/>'), "#c0632e"],
      [man("#2f8f7a", "#e0ac84", '<path d="M12.2 17.4c-.6-6.6 3.2-10.4 7.8-10.4s8.4 3.8 7.8 10.4c-.6-3-2-4.8-3.6-5.4-1.8 1.4-6.6 1.8-8.6.2-1.8.8-3 2.4-3.4 5.2z" fill="#6b4226"/>'), "#2f8f7a"],
      [hijab("#5a2a6e", "#7d3f99", "#6a3484", "#d39a6e"), "#9b5fc0"],
      [hijab("#7a2f2f", "#b0413e", "#963636", "#c98d62", '<circle cx="27.6" cy="25.4" r="1.2" fill="#f3c95c"/>'), "#b0413e"],
      [hijab("#2e5a2a", "#4f8a3c", "#3f7432", "#e0ac84"), "#4f8a3c"],
      [hijab("#1d4f73", "#3b86b8", "#2f6f9c", "#a96a44", '<path d="M12.6 19.4c.5-6.2 3.5-9.8 7.4-9.8s6.9 3.6 7.4 9.8" fill="none" stroke="#f3c95c" stroke-width=".9"/>'), "#3b86b8"],
    ];
    return { you, looks, mine };
  })();
  // The face this player picked (saved on this phone; also sent with your seat at friends tables).
  const myAv = () => { const n = +load("ss-digu-av", 0); return n >= 0 && n < FACE.mine.length ? n : 0; };
  const avFace = n => FACE.mine[n] || FACE.mine[0];
  // Android apps before 2.5 can't open the phone's photo picker: they're asked to update instead
  const photoAppOld = () => { const A = window.ShaiDiguApp; if (!A) return false; let v = "1.1"; try { v = A.version?.() || "1.1"; } catch {}
    const [a, b2] = String(v).split(".").map(Number); return a < 2 || (a === 2 && (b2 || 0) < 5); };
  const isPh = av => typeof av === "string" && av.startsWith("ph:");
  // Your own photo is kept on this phone too, so it shows at once with no network; other players' photos load once and stay cached
  const phUrl = av => { const own = load("ss-digu-photo-data", null); if (own && av.slice(3) === load("ss-digu-photo", null)) return own;
    return (opts.sb ? opts.sb.url + "/storage/v1/object/public/digu-photos/" : "") + encodeURIComponent(av.slice(3)) + ".jpg"; };
  const okAv = av => av != null && av !== false && (isPh(av) || !!FACE.mine[av]); // a picture to show (a drawn face or an uploaded photo)
  const avSpan = (n, cls = "", extra = "") => { if (isPh(n)) return `<span class="dg-av dg-ph ${cls}"><img src="${phUrl(n)}" alt="" loading="lazy" decoding="async">${extra}</span>`; const f = avFace(n); return `<span class="dg-av ${cls}" style="--c:${f[1]}">${f[0]}${extra}</span>`; };
  // Your own picture: your uploaded photo if you have one, else the face you picked
  const myPic = () => { const ph = load("ss-digu-photo", null); return ph ? "ph:" + ph : myAv(); };
  const avPicker = () => `<div class="dg-avpick" role="radiogroup" aria-label="Your picture">${FACE.mine.map((f, i) =>
    `<button type="button" role="radio" aria-checked="${i === myAv()}" aria-label="Picture ${i + 1}" data-dg="oav" data-n="${i}"><span class="dg-av" style="--c:${f[1]}">${f[0]}</span></button>`).join("")}</div>`;
  const isRed = s => s === 1 || s === 2;
  const KEY = "ss-digu";
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const card = id => ({ id, s: Math.floor(id / 13), r: id % 13 + 1 });
  const name = id => { const c = card(id); return RANKS[c.r] + SUITS[c.s]; };
  const BONUS = 100;
  const signed = n => n > 0 ? "+" + n : n < 0 ? "−" + -n : "0";
  // One card from Digu: one more card would let you call Digu. Private: shown only to you, on your seat, with an alert when it first happens.
  // Online the server tells each phone about its own hand only (nearMe); against the computer the phone works it out. A hand of 11 (mid-turn) keeps the last answer.
  let nearMemo = {}, nearSaid = {};
  function nearOf(p) {
    if (p !== 0) return false; // private: only you are told about your own hand
    if (D.online) return !!D.nearMe;
    const h = D.hands[p]; if (!h || h.length !== 10 || h[0] < 0) return !!nearMemo[p];
    const k = h.slice().sort((a, b) => a - b).join(",");
    if (nearMemo["k" + p] !== k) { nearMemo["k" + p] = k; nearMemo[p] = oneAway(h); }
    return nearMemo[p];
  }
  // Telling the table is the player's choice: tap your own tag and everyone sees it on your seat.
  const toldOf = p => D.online ? !!D.told?.[p] : p === 0 && !!D.told0 && nearOf(0);
  function nearAlerts() {
    if (!D || D.over) return;
    const me = "me:" + D.round, on = nearOf(0);
    if (on && !nearSaid[me]) { nearSaid[me] = 1; opts.toast?.("One card from Digu! Only you can see this. Tap 🔒 to tell everyone."); }
    if (!on) { delete nearSaid[me]; if (!D.online && D.told0 && D.hands[0].length === 10) D.told0 = false; } // a new chance to be one away is private again
    for (let p = 1; p < nP(); p++) {
      const key = D.round + ":" + p, t = toldOf(p);
      if (t && !nearSaid[key]) { nearSaid[key] = 1; opts.toast?.(`${nm(p)} says: one card away from Digu!`); }
      if (!t) delete nearSaid[key];
    }
  }
  const nearTag = p => D.over ? "" : p === 0
    ? (false ? `<button class="dg-near${toldOf(0) ? " told" : ""}" data-dg="tellnear" aria-label="${toldOf(0) ? "Everyone can see you're one card from Digu" : "Only you can see this. Tap to tell everyone you're one card from Digu"}">${toldOf(0) ? "📣" : "🔒"} 1 card to Digu</button>` : "")
    : (toldOf(p) ? '<i class="dg-near told">📣 1 card to Digu</i>' : "");
  const value = id => { const r = id % 13 + 1; return r === 1 ? 15 : r > 10 ? 10 : r; }; // Ace 15, J Q K 10, others face value

  let D = null, root = null, opts = {}, sel = null, sortMode = "group", timer = null, newArm = 0, popId = null, paused = false, fresh = false, roundsPick = 5;
  let ON = null, localD = null, pollT = null, queued = null, takingAt = 0, busy = false, busyAt = 0, polling = false, lastPoll = 0, pollFails = 0, onScreen = null, joinCode = "", playersPick = 4; // online friends table
  let gamePick = load("ss-digu-game", "digu") === "bondi" ? "bondi" : "digu", rangaPick = !!load("ss-bondi-ranga", false); // which game a new friends table plays
  const ROUND_OPTS = [3, 5, 7, 10, 0]; // 0 = no limit

  // ---------- Groups ----------
  // Every group of 3 or 4 cards that can be made from these cards (as arrays of card ids).
  function melds(hand) {
    const out = [], cs = hand.map(card);
    for (let r = 1; r <= 13; r++) {
      const g = cs.filter(c => c.r === r).map(c => c.id);
      if (g.length >= 3) { if (g.length === 4) { out.push(g); for (let k = 0; k < 4; k++) out.push(g.filter((_, j) => j !== k)); } else out.push(g); }
    }
    for (let s = 0; s < 4; s++) {
      const at = r => { const rr = r === 14 ? 1 : r; const c = cs.find(c => c.s === s && c.r === rr); return c ? c.id : null; };
      for (let L = 3; L <= 4; L++) for (let st = 1; st + L - 1 <= 14; st++) {
        const ids = []; for (let r = st; r < st + L; r++) { const id = at(r); if (id === null) break; ids.push(id); }
        if (ids.length === L) out.push(ids);
      }
    }
    return out;
  }
  // The groups that leave the fewest points in the hand (what a player loses when someone else calls Digu).
  // threes: only groups of three count (a loser's hand: a group of four doesn't save its cards)
  function cover(hand, byCards, threes) { // byCards: fewest cards left instead (how the computer players judge a hand)
    const ms = melds(hand).filter(m => !threes || m.length === 3); let best = { used: [], left: hand.slice(), pts: hand.reduce((a, id) => a + value(id), 0) };
    (function go(i, used, taken) {
      const left = hand.filter(id => !taken.has(id)), pts = left.reduce((a, id) => a + value(id), 0);
      if (byCards ? left.length < best.left.length || (left.length === best.left.length && pts < best.pts) : pts < best.pts || (pts === best.pts && left.length < best.left.length)) best = { used: used.slice(), left, pts };
      if (used.length >= 3) return;
      for (let k = i; k < ms.length; k++) {
        if (ms[k].some(id => taken.has(id))) continue;
        ms[k].forEach(id => taken.add(id)); used.push(ms[k]);
        go(k + 1, used, taken);
        used.pop(); ms[k].forEach(id => taken.delete(id));
      }
    })(0, [], new Set());
    return best;
  }
  const isDigu = hand => hand.length === 10 && cover(hand).left.length === 0;
  const SUIT_WIN = 1000, oneSuit = h => h.length > 0 && h.every(id => Math.floor(id / 13) === Math.floor(h[0] / 13)); // a Digu all in one suit
  // One card from Digu: some card still to come would complete groups of 3 · 3 · 4 (after throwing the spare)
  function oneAway(h) {
    if (h.length !== 10) return false;
    const have = new Set(h);
    for (let c = 0; c < 52; c++) if (!have.has(c) && cover([...h, c], true).left.length === 1) return true;
    return false;
  }
  // How good a 10-card hand is (for the computer players).
  // 6.7: weights trained by self-play (20,000 rounds: 28% of rounds won against the old bots' 25%). late: how far the round
  // has gone (0 at the deal, 1 after about 28 throws): late in a round the bots stop rushing to shed high cards.
  function worth(hand, late = 0) {
    const c = cover(hand, true); let near = 0;
    const left = c.left.map(card);
    for (let a = 0; a < left.length; a++) for (let b = a + 1; b < left.length; b++) {
      const x = left[a], y = left[b];
      if (x.r === y.r) near += 3;
      else if (x.s === y.s) { const d = Math.abs(x.r - y.r); if (d === 1 || d === 12) near += 2.14; else if (d === 2 || d === 11) near += 1.5; }
    }
    return (10 - c.left.length) * 10 + near - c.pts * (0.15 - 0.23 * late);
  }
  // From 11 cards: the card to throw, and whether the 10 left make Digu.
  // avoid: cards the next player (always an opponent) took from the discard pile, seen by everyone.
  // A card near those would likely help them, so it is kept back when there is a choice.
  function helps(id, avoid) {
    const c = card(id);
    return (avoid || []).some(a => { const x = card(a); return x.r === c.r || (x.s === c.s && Math.abs(x.r - c.r) <= 2); });
  }
  function bestThrow(hand11, keep, avoid, late = 0) {
    let best = null;
    for (const id of hand11) {
      if (id === keep) continue;
      const rest = hand11.filter(x => x !== id);
      if (isDigu(rest)) return { id, digu: true };
      const w = worth(rest, late) - value(id) * 0.01 - (helps(id, avoid) ? 2 : 0);
      if (!best || w > best.w) best = { id, w };
    }
    return best;
  }
  function diguThrow(hand11, keep) {
    for (const id of hand11) if (id !== keep && isDigu(hand11.filter(x => x !== id))) return id;
    return null;
  }

  // ---------- Rounds ----------
  // first: who starts round 1, picked at random for each game; after that each round has a new random playing order
  function newGame(n = roundsPick, bn = pickBots(), first = Math.floor(Math.random() * 4)) { D = { v: 4, ind: [0, 0, 0, 0], round: 0, wins: [0, 0, 0, 0], rounds: n, bn, first }; deal(); }
  let soloBots = null, soloFirst = 0; // Play's waiting room: the three computer players, and who starts
  // A random playing order for the round (start: who must come first, if anyone)
  function seatOrder(n, start) {
    const o = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    if (start != null) { o.splice(o.indexOf(start), 1); o.unshift(start); }
    return o;
  }
  // Who plays after p this round
  const nextOf = p => { const o = D.order, n = nP(); return o && o.length === n ? o[(o.indexOf(p) + 1) % n] : (p + 1) % n; };
  function deal() {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    D.round++;
    D.hands = [0, 1, 2, 3].map(() => deck.splice(0, 10));
    D.disc = []; D.stock = deck;
    // The player who starts gets an 11th card and begins by throwing one away: that starts the discard pile
    // Each round the players are seated in a new random order: the first in that order starts, and play goes along it
    D.order = seatOrder(4, D.round === 1 ? D.first || 0 : null);
    D.turn = D.order[0]; D.hands[D.turn].push(D.stock.pop());
    D.phase = "throw"; D.took = null; D.over = null; D.picked = [[], [], [], []]; D.shuffles = 0; D.tn = 0;
    D.msg = D.turn === 0 ? "You start with 11 cards: throw one away to begin" : `${nm(D.turn)} starts this round with 11 cards`;
    sel = null; popId = null; nearMemo = {}; D.told0 = false; dealFx = true; save();
  }
  // When the last card is taken from the pack: once that player has thrown, the discard pile is shuffled into a new pack,
  // all except the card just thrown, which stays on the discard pile: the next player may take it or a card from the new pack.
  // After 10 reshuffles a round is a draw.
  const MAX_SHUFFLES = 10;
  function reshuffle() {
    if (D.stock.length || D.disc.length < 2 || (D.shuffles || 0) >= MAX_SHUFFLES) return false;
    D.shuffles = (D.shuffles || 0) + 1;
    const last = D.disc.pop(); D.stock = D.disc; D.disc = [last];
    for (let i = D.stock.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [D.stock[i], D.stock[j]] = [D.stock[j], D.stock[i]]; }
    opts.toast?.("The pack ran out: the discard pile was shuffled into a new pack (the last card stays on the discard pile)");
    return true;
  }
  function refill() { return !!D.stock.length || reshuffle(); }
  function draw(p, fromDisc) {
    let id;
    if (fromDisc) { id = D.disc.pop(); D.took = id; (D.picked ||= [[], [], [], []])[p].push(id); }
    else { if (!refill()) { endRound(-1); return null; } id = D.stock.pop(); D.took = null; }
    D.hands[p].push(id); D.phase = "throw";
    return id;
  }
  function throwCard(p, id) {
    const h = D.hands[p]; h.splice(h.indexOf(id), 1); D.disc.push(id); D.tn = (D.tn || 0) + 1; // tn: throws this round (the bots' sense of time)
    D.took = null; D.phase = "draw"; D.turn = nextOf(p);
    if (!D.stock.length) reshuffle(); // the pack ran out: the discard pile becomes the new pack
  }
  function endRound(w, thrown) {
    if (w >= 0 && thrown != null) { const h = D.hands[w]; h.splice(h.indexOf(thrown), 1); D.disc.push(thrown); }
    const rows = D.hands.map((h, p) => { const c = cover(h, false, p !== w); return { p, left: p === w ? 0 : c.pts, plus: p === w ? 0 : c.used.flat().reduce((a, id) => a + value(id), 0), groups: c.used, rest: c.left }; });
    // The winner takes the round bonus plus the points of their own Digu hand; everyone else: their groups of three count plus, the cards left over minus.
    // the winner gets 100 plus the points of their own ten cards (the Digu hand)
    const won = w >= 0 ? D.hands[w].reduce((a, id) => a + value(id), 0) : 0;
    // A Digu in one suit (all 10 cards the same suit) is worth 1000 and ends the whole game at once
    const flush = w >= 0 && oneSuit(D.hands[w]);
    const delta = rows.map(r => w < 0 ? 0 : r.p === w ? (flush ? SUIT_WIN : BONUS + won) : r.plus - r.left);
    if (w >= 0) D.wins[w]++;
    if (w === 0 && !ON) localDigu();
    delta.forEach((d, p) => D.ind[p] += d);
    (D.hist ||= [])[D.round - 1] = delta.slice(); // each round's points, for the scorecard
    D.over = { w, rows, deltaRel: delta, flush, final: flush || (!!D.rounds && D.round >= D.rounds) }; D.phase = "over"; save();
    if (D.over.final) localRecord(D.ind[0] > Math.max(...D.ind.slice(1)));
  }

  // ---------- Computer players ----------
  // Paced so you can follow each move: a moment to take a card, a moment more to throw one (about 5 seconds a turn)
  const BOT_TAKE_MS = 2000, BOT_THROW_MS = 2500;
  function botStep() {
    if (paused || ON) { timer = null; return; }
    clearTimeout(timer); timer = null;
    if (Date.now() < dealUntil) { timer = setTimeout(botStep, dealUntil - Date.now()); return; } // the deal is still being shown
    if (!D || D.over || D.turn === 0 || !root?.isConnected) return;
    const p = D.turn, h = D.hands[p];
    if (D.phase === "draw") {
      const top = D.disc[D.disc.length - 1];
      let take = false;
      const late = Math.min(1, (D.tn || 0) / 28.36);
      if (top != null) { const b = bestThrow([...h, top], top, [], late); take = b.digu || (b.w ?? 0) > worth(h, late) + 2; }
      const id = draw(p, take); if (id === null) { render(); return; }
      D.msg = take ? `${nm(p)} took ${name(id)} from the discard pile` : `${nm(p)} took a card from the pack`;
      save(); render(); timer = setTimeout(botStep, BOT_THROW_MS); return;
    }
    const b = bestThrow(h, D.took, D.picked?.[nextOf(p)], Math.min(1, (D.tn || 0) / 28.36));
    if (b.digu) { D.msg = `${nm(p)} called Digu!`; endRound(p, b.id); render(); return; }
    throwCard(p, b.id); popId = b.id;
    D.msg = D.turn === 0 ? `${nm(p)} threw ${name(b.id)} — your turn: take a card` : `${nm(p)} threw ${name(b.id)}`;
    save(); render();
    if (D.turn !== 0) timer = setTimeout(botStep, BOT_TAKE_MS); else yourTurn();
  }
  // ---------- 25 seconds a turn ----------
  // Run out of time and your turn is missed: a card you took goes straight back to the discard pile, and play moves on.
  // At friends tables the server keeps the time (for everyone); against the computer, the phone does (for you).
  const TURN_MS = 25000;
  let turnEnd = 0, turnTick = null;
  const timeLeft = () => ON ? (D?.deadline ? D.deadline - Date.now() : null) : (turnEnd ? turnEnd - Date.now() : null);
  // The clock runs on the bar (your turn) and on the avatar of whoever's turn it is: a ring running down, and the seconds left
  const timedNow = () => D && !D.over && root?.isConnected && !dealing && Date.now() >= dealUntil && (ON ? !!D.deadline : D.turn === 0 && !paused); // 6.8: the clock starts when the deal is over
  function showTime() {
    const t = timeLeft(); if (t == null) return;
    const sec = Math.max(0, Math.ceil(t / 1000)), frac = Math.max(0, Math.min(1, t / TURN_MS)).toFixed(3), low = sec <= 8;
    const el = root.querySelector(".dg-tl");
    if (el) { el.querySelector("b").textContent = sec; el.style.setProperty("--t", frac); el.classList.toggle("low", low); }
    root.querySelectorAll(".dg-seat.on .dg-av").forEach(a => {
      a.classList.add("tm"); a.style.setProperty("--t", frac); a.classList.toggle("low", low);
      if (!a.querySelector(".dg-sweep")) { const w = document.createElement("i"); w.className = "dg-sweep"; a.append(w); } // the time used, shaded in like a loading circle
      let b = a.querySelector(".dg-secs"); if (!b) { b = document.createElement("i"); b.className = "dg-secs"; a.append(b); }
      b.textContent = sec;
    });
  }
  function syncTurnTimer() {
    if (!timedNow()) { if (!ON) turnEnd = 0; clearInterval(turnTick); turnTick = null; return; }
    if (!ON && !turnEnd) turnEnd = Date.now() + TURN_MS;
    if (!turnTick) turnTick = setInterval(() => {
      if (!timedNow()) { syncTurnTimer(); return; }
      if (!ON && Date.now() >= turnEnd) { missYou(); return; }
      showTime();
    }, 100);
    showTime();
  }
  function missYou() {
    if (ON || !D || D.over || D.turn !== 0) return;
    clearInterval(turnTick); turnTick = null; turnEnd = 0;
    const h = D.hands[0];
    if (D.phase === "throw") throwCard(0, bestThrow(h, D.took, [], Math.min(1, (D.tn || 0) / 28.36)).id); // 11.3: out of time: another card is thrown for you, never the one you took from the discard pile
    else { D.took = null; D.phase = "draw"; D.turn = nextOf(0); }
    D.msg = "Time's up: you missed your turn"; sel = null; save(); render(); kick();
    opts.toast?.("Time's up: your turn passed to the next player");
  }
  function kick() { if (!ON && !paused && !timer && D && !D.over && D.turn !== 0) timer = setTimeout(botStep, BOT_TAKE_MS); }

  // ---------- You ----------
  function youDraw(fromDisc) {
    if (D.turn !== 0 || D.phase !== "draw" || D.over) return;
    if (fromDisc && !D.disc.length) { opts.toast?.("The discard pile is empty — take a card from the pack"); return; }
    if (ON) { // 11.6: shown at once; the server's answer follows a moment later
      sel = null; act("draw", { from: fromDisc ? "disc" : "stock" });
      if (fromDisc) { const id = D.disc[D.disc.length - 1]; D.hands[0].push(id); D.disc = []; D.discN = Math.max(0, (D.discN ?? 1) - 1); D.took = id; D.phase = "throw"; fresh1 = id; popId = id; D.msg = ""; }
      else takingAt = Date.now();
      render(); return;
    }
    const id = draw(0, fromDisc); if (id === null) { render(); return; }
    turnEnd = 0; // a fresh 25 seconds to throw
    popId = id; sel = null; fresh1 = id;
    if (!fromDisc) opts.toast?.(`You took ${name(id)} from the pack`);
    D.msg = diguThrow(D.hands[0], D.took) != null ? "You can call Digu! Pick the card to throw, then tap Digu" : "Throw a card: tap it twice, or push it up";
    save(); render();
  }
  function youThrow(id) {
    if (D.turn !== 0 || D.phase !== "throw" || D.over) return;
    if (id == null) { opts.toast?.("Tap a card in your hand first"); return; }
    if (id === D.took) { putBack(); return; } // 11.3: took it from the discard pile by mistake: it goes back, and you take again
    if (ON) { // 11.6: the card goes at once; the server's answer follows a moment later
      sel = null; act("throw", { card: id });
      const h = D.hands[0]; if (h.includes(id)) { h.splice(h.indexOf(id), 1); D.disc = [id]; D.discN = (D.discN || 0) + 1; D.took = null; D.phase = "draw"; D.turn = nextOf(0); D.msg = ""; popId = id; fresh1 = null; }
      render(); return;
    }
    throwCard(0, id); popId = id; sel = null; D.msg = ""; save(); render(); kick();
  }
  function putBack() {
    if (ON) { const id = D.took, h = D.hands[0]; sel = null; fresh1 = null; act("throw", { card: id }); if (h.includes(id)) { h.splice(h.indexOf(id), 1); D.disc = [id]; D.discN = (D.discN || 0) + 1; D.took = null; D.phase = "draw"; popId = id; } opts.toast?.("Put back — now take a card from the pack"); render(); return; }
    const id = D.took, h = D.hands[0]; h.splice(h.indexOf(id), 1); D.disc.push(id); D.picked?.[0]?.pop();
    D.took = null; D.phase = "draw"; sel = null; fresh1 = null; popId = id; D.msg = "You put the card back — take a card from the pack or the discard pile";
    opts.toast?.("Put back — now take a card from the pack"); save(); render();
  }
  function youDigu() {
    if (D.turn !== 0 || D.phase !== "throw" || D.over) return;
    let id = sel != null && sel !== D.took && isDigu(D.hands[0].filter(x => x !== sel)) ? sel : diguThrow(D.hands[0], D.took);
    if (id == null) { opts.toast?.("Not yet — your 10 cards must make groups of 3 · 3 · 4"); return; }
    if (ON) { sel = null; act("digu", { card: id }); return; }
    D.msg = "You called Digu!"; endRound(0, id); render();
  }

  // ---------- Who sits where (the phone game, or an online table seen from your seat) ----------
  const nP = () => D?.n || 4;
  const nm = p => p === 0 ? "You" : D?.names ? D.names[p] : D?.bn?.[p - 1] || NAMES[p];
  const SEAT_C = ["#1e5e7a", "#3b82c4", "#3a9a78", "#c27a2c", "#8a5cc2"];
  const initial = s => (String(s || "?").trim()[0] || "?").toUpperCase();
  // Your face, each computer player's own drawn face, or a person's initial at an online table
  // 8.4: a bot's picture: its photo, else its drawn face, else its initial
  function botFace(name, extra = "", lk = null, av = null) {
    const info = BOTINFO.find(x => x.name === name), ph = isPh(av) ? av : info?.photo ? "ph:" + info.photo : null;
    if (ph) return avSpan(ph, "", extra);
    const L = FACE.looks[lk || info?.look || name];
    if (L) return `<span class="dg-av" style="--c:${L[1]}">${L[0]}${extra}</span>`;
    return `<span class="dg-av dg-ini" style="--c:${SEAT_C[String(name).length % 5]}"><em>${initial(name)}</em>${extra}</span>`;
  }
  function avatar(p, extra = "") {
    if (p === 0) return avSpan(myPic(), "", extra);
    const bot = !D?.names || (D.bot[p] && !/\(left\)/.test(D.names[p]));
    if (bot) return botFace(nm(p), extra, D?.lks?.[p], D?.avs?.[p]);
    const av = !bot && D?.avs?.[p]; if (okAv(av)) return avSpan(av, "", extra);
    return `<span class="dg-av dg-ini" style="--c:${SEAT_C[((D?.abs?.[p] ?? p) % 5)]}"><em>${initial(nm(p))}</em>${extra}</span>`;
  }
  const scoreLine = () => `You <b>${signed(D.ind[0])}</b> · Best other <b>${signed(Math.max(...D.ind.slice(1)))}</b>`;

  // ---------- Screen ----------
  const I = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  function face(id, cls = "") {
    const c = card(id), corner = `${RANKS[c.r]}<i>${SUITS[c.s]}</i>`;
    const mid = `<span class="cs${c.r === 1 ? " ace" : ""}">${SUITS[c.s]}</span>`;
    return `<div class="sol-card dg-c${isRed(c.s) ? " red" : ""}${c.r > 10 ? " pic" : ""}${cls}" data-id="${id}"><span class="cr">${corner}</span>${mid}<span class="cr br">${corner}</span></div>`;
  }
  // Your own order (after you drag cards): cards you haven't placed yet go on the right
  let myOrder = load("ss-digu-order", []), drag = null, dragJust = 0, tapDone = 0, digTap = { id: -1, t: 0 }, newPlaced = null;
  let dealFx = false, dealUntil = 0, flipFrom = null, handHeld = false; // 5.9: the deal animation, and cards gliding to their new places after a drag
  const posIn = e => { let x = 0, y = 0; for (let n = e; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return [x + e.offsetWidth / 2, y + e.offsetHeight / 2]; }; // table coordinates (also when the table is turned)
  let fresh1 = null; // the card you just took (from the pack or the discard pile), marked New until you throw
  function ordered() { return orderedBase(); } // 11.6: the card you just took goes where it fits (marked New), not always to the far right // 6.0: once you drag the new card somewhere, it stays there // the card you just took sits on the right
  // 11.6: cards that could go together: the same number, or the same suit one or two apart (A sits next to K and to 2)
  const gap13 = (a, b) => { const d = Math.abs(a % 13 - b % 13); return Math.min(d, 13 - d); };
  const nearTo = (a, b) => a % 13 === b % 13 || (Math.floor(a / 13) === Math.floor(b / 13) && gap13(a, b) <= 2);
  const fitScore = (a, b) => Math.floor(a / 13) === Math.floor(b / 13) && gap13(a, b) === 1 ? 3 : a % 13 === b % 13 ? 2 : nearTo(a, b) ? 1 : 0;
  function orderedBase() {
    const h = D.hands[0].slice();
    if (sortMode === "mine") { // your own order; a card that's new to it goes beside the cards it fits with (the app follows your pattern)
      const out = myOrder.filter(id => h.includes(id));
      for (const id of h.filter(x => !out.includes(x))) {
        let bi = -1, bs = 0; out.forEach((x, i) => { const sc = fitScore(id, x); if (sc > bs) { bs = sc; bi = i; } });
        if (bi < 0) out.push(id); else { const x = out[bi], before = Math.floor(x / 13) === Math.floor(id / 13) && id % 13 < x % 13 && gap13(id, x) === x % 13 - id % 13; let at = before ? bi : bi + 1; if (!before || bs < 3) { at = bi + 1; while (at < out.length && nearTo(out[at - 1], out[at]) && fitScore(id, out[at - 1]) < 3) at++; } out.splice(at, 0, id); } // never splits a group you've made
      }
      return out;
    }
    if (sortMode === "suit") return h.sort((a, b) => a - b);
    if (sortMode === "rank") return h.sort((a, b) => (a % 13) - (b % 13) || a - b);
    const c = cover(h), out = [];
    c.used.forEach(g => out.push(...g.slice().sort((a, b) => (a % 13) - (b % 13) || a - b)));
    // 11.6: then the groups you're building (pairs and near runs), then the loose cards
    const rest = c.left.slice().sort((a, b) => a - b), parts = [];
    while (rest.length) { const g = [rest.shift()]; for (let i = 0; i < rest.length;) { if (g.length < 3 && g.some(x => nearTo(x, rest[i]))) g.push(rest.splice(i, 1)[0]); else i++; } parts.push(g); }
    parts.filter(g => g.length > 1).forEach(g => out.push(...g.sort((a, b) => (a % 13) - (b % 13) || a - b)));
    return out.concat(parts.filter(g => g.length === 1).flat());
  }
  function build() {
    root.innerHTML = `<div class="sol-top">
        <button class="sb" data-dg="back" aria-label="Back to the main page">${I('<path d="M15 18l-6-6 6-6"/>')}</button>
        <div class="sol-title"><b${opts.refresh ? ' data-dg="refresh" role="button" tabindex="0" aria-label="Digu: tap to refresh"' : ""}>Digu</b><span class="sol-pills"><span class="sol-pill dg-round"></span><span class="sol-pill sd-clock notr" aria-label="Time"></span><span class="sol-pill dg-score"></span></span></div>
        <div class="sol-tools">
          <button class="sb dg-bell" data-dg="alert"></button>
          <button class="sb" data-dg="help" aria-label="How to play">${I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>')}</button>
          <button class="sb" data-dg="turn">${I('<rect x="3" y="7" width="18" height="11" rx="2"/><path d="M8 3h8"/>')}<span></span></button>
          <button class="sb" data-dg="full">${I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}<span></span></button>
          <button class="sb dg-quit hidden" data-dg="quit" aria-label="Leave this game">${I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>Leave</span></button>
        </div>
      </div>
      <div class="dg-area">
        <div class="dg-table"><div class="dg-yt" aria-live="polite">Your turn</div><div class="dg-opps"></div><div class="dg-mid"></div><div class="dg-info"><button class="dg-onecard up hidden" data-dg="tellnear"></button><div class="dg-ytbar hidden" role="status"><span class="dg-tl"><b class="dg-tleft">25</b></span><span><b>Your turn</b><small class="dg-tmsg"></small></span></div><div class="dg-steps"></div><div class="dg-wait"></div><div class="dg-msg"></div><div class="dg-htot up" aria-live="off"></div></div></div>
        <div class="dg-htot" aria-live="off"></div>
        <div class="dg-me"></div>
        <div class="dg-hand"></div>
        <div class="dg-ctrl">
          <span class="dg-chatslot"></span>
          <button class="dg-btn" data-dg="sort">${I('<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>')}<span></span></button>
          <button class="dg-btn" data-dg="throw">${I('<path d="M12 19V5M5 12l7-7 7 7"/>')}<span>Throw</span></button>
          <button class="dg-onecard hidden" data-dg="tellnear"></button>
          <button class="dg-digu" data-dg="digu"><b>DIGU!</b><small>Declare 3·3·4</small></button>
        </div>
      </div>
      <div class="sol-win dg-over hidden"><div></div></div>
      <div class="sol-win dg-menu hidden"><div class="dg-howto dg-menubox"></div></div>
      <div class="sol-win dg-online hidden"><div></div></div>
      <div class="dg-chat hidden" data-dg="chatx"><div class="dg-cpanel" role="dialog" aria-label="Table chat">
        <i class="dc-grab" aria-hidden="true"></i><div class="dg-chead"><span class="dc-faces"></span><div class="dc-title"><b>Table chat</b><small class="dg-csub"></small></div><button class="dg-x" data-dg="chatx" aria-label="Close chat">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
        <div class="dg-clist" aria-live="polite"></div>
        <div class="dg-quick">${EMOJI.slice(0, 8).map(t => `<button class="dq-emo" data-dg="cq" data-t="${t}">${t}</button>`).join("")}${QUICK.map(t => `<button data-dg="cq" data-t="${t}">${t}</button>`).join("")}</div>
        <div class="dg-cform"><input class="dg-cin" maxlength="120" placeholder="Message the table" enterkeyhint="send" autocomplete="off" dir="auto" inputmode="none" aria-label="Message"><button class="btn" data-dg="csend" aria-label="Send">${I('<path d="M4 12 20 4l-4 16-4-7z"/><path d="M12 13 20 4"/>')}</button></div>
        <div class="dg-kb notr" role="group" aria-label="Keyboard"></div>
      </div></div>
      <div class="dg-emotray hidden" role="dialog" aria-label="Send an emoji">${EMOJI.map(e => `<button data-dg="emosend" data-e="${e}">${e}</button>`).join("")}</div>
      <div class="sol-win dg-confirm hidden"><div class="dg-howto dg-cbox"></div></div>
      <div class="sol-win dg-adminpg hidden"><div class="dg-howto dh-box dg-adminbox"></div></div>
      <div class="sol-win dg-share hidden"><div class="dg-howto dh-box dg-sharebox"></div></div>
      <div class="sol-win dg-aboutpg hidden"><div class="dg-howto dh-box dg-aboutbox"></div></div>
      <div class="sol-win dg-hist hidden"><div class="dg-howto dh-box dg-histbox"></div></div>
      <div class="sol-win dg-jobs hidden"><div class="dg-howto dh-box dg-jobsbox"></div></div>
      <div class="sol-win dg-help hidden"><div class="dg-howto dh-box">
        <div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>How to play</b><small>The Maldivian card game</small></div><button class="dh-x" data-dg="helpok" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
        <section class="dm-card dh-goal">
          <b class="dh-big">Make <em>3 · 3 · 4</em> and call Digu first</b>
          <span>Ten cards each, no jokers. Every player plays for themselves.</span>
          <div class="dg-ex"><figure><div class="dg-grp">${[15,16,17].map(id => face(id)).join("")}</div><figcaption>Run of 3</figcaption></figure><figure><div class="dg-grp">${[8,21,47].map(id => face(id)).join("")}</div><figcaption>Set of 3</figcaption></figure><figure><div class="dg-grp">${[10,11,12,0].map(id => face(id)).join("")}</div><figcaption>Run of 4</figcaption></figure></div>
        </section>
        <ol class="dh-steps">
          <li><i>1</i><div><b>Take &amp; throw</b><span>The player who starts gets 11 cards and begins by throwing one away. After that, take a card from the pack or the discard pile, then throw one. You have 25 seconds each turn.</span></div></li>
          <li><i>2</i><div><b>Build 3 · 3 · 4</b><span>A run is one suit in order (A-2-3 … Q-K-A). A set is the same number. Green dots show cards already in a group.</span></div></li>
          <li><i>3</i><div><b>Call Digu!</b><span>When all 10 cards are in groups, tap the gold DIGU! button.</span></div></li>
        </ol>
        <section class="dm-card dh-score">
          <div class="dh-pts"><b>+${BONUS}</b><span>for calling Digu, plus the points of your own 10 cards</span></div>
          <div class="dh-pts minus"><b>±</b><span>everyone else: cards in groups of three count plus, the cards left over count minus</span></div>
          <div class="dh-pts"><b>${SUIT_WIN}</b><span>for a Digu with all 10 cards in one suit. The game ends at once, and a new game starts</span></div>
          <div class="dh-vals"><span><b>A</b> 15</span><span><b>2–10</b> face value</span><span><b>J Q K</b> 10</span></div>
        </section>
        <section class="dh-bots"><small>The bot players</small><div>${BOTS.map(n => `<span>${botFace(n)}<em>${esc(n)}</em></span>`).join("")}</div></section>
        <button class="btn dg-mbtn" data-dg="helpok"><b>Let's play</b></button></div></div>`;
    root.addEventListener("pointerdown", wakeSound, { passive: true });
    root.addEventListener("change", e => { if (e.target.classList?.contains("dg-photoin")) { const f = e.target.files && e.target.files[0], forId = e.target.dataset.for || null, forName = e.target.dataset.name || ""; e.target.value = ""; if (f) openCrop(f, forId, forName); } });
    root.addEventListener("input", e => { if (e.target.classList?.contains("dg-psearch")) { frQuery = e.target.value; filterPlayers(); } });
    root.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("[data-dg=refresh]")) { e.preventDefault(); e.target.click(); return; } if (e.key === "Enter" && onScreen === "welcome" && e.target.classList?.contains("dg-name")) { e.preventDefault(); root.querySelector("[data-dg=owelcome]")?.click(); return; } if (e.key === "Enter" && e.target.classList?.contains("dg-cin")) { e.preventDefault(); chatSend(e.target.value, e.target); } if (e.key === "Enter" && e.target.classList?.contains("da-q")) { e.preventDefault(); root.querySelector("[data-dg=asearch]")?.click(); } if (e.key === "Enter" && e.target.classList?.contains("da-ren")) { e.preventDefault(); root.querySelector("[data-dg=arensave]")?.click(); } });
    root.addEventListener("click", e => {
      if (dealing && e.target.closest(".dg-area") && skipDeal()) return; // 5.9: tap to skip the deal
      const b = e.target.closest("[data-dg]");
      if (b?.dataset.dg === "lang") { window.Lang?.set(window.Lang.get() === "dv" ? "en" : "dv"); return; }
      if (b?.dataset.dg === "alert") {
        alertOn = !alertOn; try { localStorage.setItem("ss-digu-alert", alertOn ? "1" : "0"); } catch {}
        opts.toast?.(alertOn ? "Turn alert on — buzz and sound when it's your turn" : "Turn alert off"); if (alertOn) { wakeSound(); buzz(); setTimeout(chime, 30); }
        render(); return;
      }
      if (b) {
        const a = b.dataset.dg;
        if (a === "chatx") { if (e.target === b || b.tagName === "BUTTON") chatOpen(false); return; }
        if (a === "chat") { chatOpen(true); return; }
        if (a === "emo") { emoTray(); return; }
        if (a === "emosend") { emoTray(false); chatSend(b.dataset.e); return; }
        if (a === "cq") { chatSend(b.dataset.t); return; }
        if (a === "ck") { kbKey(b.dataset.k); return; }
        if (a === "csend") { const inp = root.querySelector(".dg-cin"); chatSend(inp.value, inp); return; }
        if (a === "cno" || a === "cyes" || a === "calt") { root.querySelector(".dg-confirm").classList.add("hidden"); const f = a === "calt" ? confirmAlt : confirmOk; confirmOk = null; confirmAlt = null; if (a !== "cno") f?.(); return; }
        if (/^(o|players$|key$|share$)/.test(a)) { onlineClick(a, b); return; }
        if (ON && (a === "next" || a === "again" || a === "relobby")) { act(a); return; }
        if (ON && a === "resume") { toTable(); return; }
        if (ON && a === "leave") { closeMenu(true); opts.close?.(); return; }
        if (a === "back") { if (ON) openMenu(); else if (live()) quitGame(); else openMenu(); } // 8.8: leaving a game with bots ends it (asked first)
        if (a === "refresh") { if (D) save(); opts.refresh?.(); }
        if (a === "turn") opts.turn?.();
        if (a === "full") { opts.full?.(); setTimeout(render, 300); }
        if (a === "help") { root.querySelector(".dg-aboutpg").classList.add("hidden"); root.querySelector(".dg-help").classList.remove("hidden"); }
        if (a === "helpok") root.querySelector(".dg-help").classList.add("hidden");
        if (a === "history") showHistory();
        if (a === "about") showAbout();
        if (a === "bondi") openBondi();
        if (a === "bondibots") openBondi("bots");
        if (a === "iosinstall") askConfirm("Install on iPhone", `<span class="dg-steps"><span>1. Tap the Share button (the square with an arrow) in Safari</span><span>2. Tap Add to Home Screen</span><span>3. Tap Add</span></span><span>Opened inside WhatsApp, Viber or Facebook? First tap ••• and Open in Safari.</span><span>Kaadu then opens from its own icon, full screen, and updates by itself.</span>`, "Got it", () => {}, "Close", "dg-go", { label: "Don't show again", fn: () => { opts.iosInstallDone?.(); openMenu(); } });
        if (a === "wpushon") wpSub(true).then(ok => { opts.toast?.(ok ? "Invite notifications are on" : "Notifications are off — turn them on in Settings"); openMenu(); }).catch(e => { opts.toast?.(e.message || "Couldn't turn on notifications"); openMenu(); });
        if (a === "score") openScore();
        if (a === "jobs") showJobs();
        if (a === "jclose") root.querySelector(".dg-jobs").classList.add("hidden");
        if (a === "jopen") jobRead(b.dataset.u); // the link itself opens the notice on the gazette
        if (a === "jpin") jobPin(b.dataset.u);
        if (a === "jsugg") { const i = root.querySelector(".dj-q"); jobsQ = b.dataset.t; if (i) i.value = jobsQ; jobsShown = 60; drawJobs("list"); return; } // 12.5: a suggested job title
        if (a === "jmark") { jobMark(b.dataset.u); return; }
        if (a === "jview") { jobsView = ["read", "all"].includes(b.dataset.v) ? b.dataset.v : "unread"; store("ss-jobs-view", jobsView); jobsShown = 60; drawJobs(); return; }
        if (a === "jsort") { jobsSort = ["soon", "post"].includes(b.dataset.v) ? b.dataset.v : "new"; drawJobs(); }
        if (a === "jmore") { jobsShown += 60; drawJobs("list"); }
        if (a === "jretry") { JOBS = null; showJobs(); }
        if (a === "admin") showAdmin();
        if (a === "aclose2") root.querySelector(".dg-adminpg").classList.add("hidden");
        if (a === "asearch") { ADM.q = root.querySelector(".da-q")?.value || ""; showAdmin(); }
        if (a === "atab") { ADM.tab = b.dataset.t; drawAdmin(); }
        if (a === "aact") adminAct(b.dataset.id, b.dataset.do);
        if (a === "abot") botAct(b.dataset.id, b.dataset.do);
        if (a === "abren") { ADM.brenaming = b.dataset.id; drawAdmin(); root.querySelector(".da-bren")?.focus(); }
        if (a === "abrensave") { const v = clean(root.querySelector(".da-bren")?.value || ""), e = nameErr(v); if (e) opts.toast?.(e); else botAct(ADM.brenaming, "rename", v); }
        if (a === "abadd") { const v = clean(root.querySelector(".da-bnew")?.value || ""), e = v ? nameErr(v) : "Type the new bot's name"; if (e) opts.toast?.(e); else botAct(null, "add", v); }
        if (a === "aren") { ADM.renaming = b.dataset.id; drawAdmin(); root.querySelector(".da-ren")?.focus(); }
        if (a === "arensave") { const v = clean(root.querySelector(".da-ren")?.value || ""), e = nameErr(v); if (e) opts.toast?.(e); else adminAct(ADM.renaming, "rename", v); }
        if (a === "atbl") adminTable(b.dataset.code, b.dataset.do);
        if (a === "aclose") root.querySelector(".dg-aboutpg").classList.add("hidden");
        if (a === "shareapp") shareSheet("Share Kaadu", "Play Kaadu with me", "Let's play Kaadu: Digu and Bondi, the Maldivian card games! Play with friends or with bots.\n\n" + appText());
        if (a === "sclose") root.querySelector(".dg-share").classList.add("hidden");
        if (a === "sviber") { const t = shareNow?.full || ""; navigator.clipboard?.writeText(t).then(() => opts.toast?.("Full message copied too, if you want to paste it"), () => {}); } // 9.7: Viber cuts long messages short
        if (a === "sfor" && shareNow) { shareFor = b.dataset.v === "ios" ? "ios" : "all"; shareSheet(shareNow.title, shareNow.subject, shareNow.text, true); }
        if (a === "scopy") { const t = shareNow?.full || ""; navigator.clipboard?.writeText(t).then(() => opts.toast?.("Copied — paste it anywhere"), () => opts.toast?.("Couldn't copy")); }
        if (a === "smore") { navigator.share?.({ title: "Kaadu", text: shareNow?.full || "" }).catch(() => {}); }
        if (a === "hclose") root.querySelector(".dg-hist").classList.add("hidden");
        if (a === "hitem") showHistory(+b.dataset.i);
        if (a === "hlist") showHistory(-1);
        if (a === "hclear") askConfirm("Clear match history?", "All matches saved in your profile are deleted. This can't be undone.", "Clear", async () => { try { await api("hclear", meArgs()); HIST = []; showHistory(); } catch (e) { opts.toast?.(e.message || "Couldn't clear it, try again"); } }, "Keep");
        if (a === "tellnear") {
          if (!D || D.over || !nearOf(0) || toldOf(0)) return;
          if (ON) act("tell"); else { D.told0 = true; D.msg = "You told everyone: one card away from Digu"; save(); render(); }
          opts.toast?.("Everyone can now see you're one card away from Digu"); return;
        }
        if (a === "mv") { moveSel(+b.dataset.d); return; }
        if (a === "sort") { sortMode = { group: "suit", suit: "rank", rank: "group", mine: "group" }[sortMode]; store("ss-digu-sort", sortMode); render(); }
        if (a === "throw") youThrow(sel);
        if (a === "digu") youDigu();
        if (a === "stock") youDraw(false);
        if (a === "disc") { if (D.phase === "throw" && D.turn === 0) youThrow(sel); else youDraw(true); }
        if (a === "next" && !D.over?.final) { deal(); render(); kick(); }
        if (a === "again") { newGame(D.rounds || 0); save(); render(); kick(); }
        if (a === "rounds") { roundsPick = +b.dataset.n; store("ss-digu-rounds", roundsPick); root.querySelectorAll(".dg-rounds button").forEach(x => x.setAttribute("aria-checked", String(+x.dataset.n === roundsPick))); }
        if (a === "menu") { if (!ON && live()) quitGame(); else openMenu(); } // 8.8: leaving a game with bots ends it (asked first)
        if (a === "quit") quitGame();
        if (a === "resume") closeMenu();
        if (a === "new") { soloBots = null; soloFirst = Math.floor(Math.random() * 4); showOnline("solo"); if (ME) refreshFriends(); }
        if (a === "soloshuffle") { soloBots = pickBots(); soloFirst = Math.floor(Math.random() * 4); showOnline("solo"); }
        if (a === "solostart") {
          if (live() && played() && !b.dataset.sure) { askConfirm("Start a new game?", `This game's scores go back to 0. The new game has ${roundsPick ? roundsPick + " rounds" : "no round limit"}.`, "New game", () => { b.dataset.sure = "1"; b.click(); }); return; }
          newArm = 0; fresh = false; clearTimeout(timer); timer = null; newGame(roundsPick, soloBots || pickBots(), soloFirst); soloBots = null; hideOnline(); save(); closeMenu(); render();
          if (!load("ss-digu-help", 0)) { store("ss-digu-help", 1); root.querySelector(".dg-help").classList.remove("hidden"); }
        }
        if (a === "leave") { if (D) save(); closeMenu(true); opts.close?.(); }
        return;
      }
      const c = e.target.closest(".dg-hand .dg-c");
      if (c) {
        if (Date.now() - dragJust < 400 || drag?.moving) return; // the click a drag ends with is not a tap (slow phones send it late)
        if (Date.now() - tapDone < 700) return; // 11.6: this tap was already taken when the finger lifted
        cardTap(+c.dataset.id);
      }
    });
    // 11.6: the arrows on a picked card move it one place left or right (easier than dragging on a small screen)
    function moveSel(d) {
      if (sel == null || !D.hands[0].includes(sel)) return;
      const ord = ordered(), i = ord.indexOf(sel), j = i + d; if (i < 0 || j < 0 || j >= ord.length) return;
      [ord[i], ord[j]] = [ord[j], ord[i]];
      flipFrom = {}; root.querySelectorAll(".dg-hand .dg-c").forEach(x => { flipFrom[x.dataset.id] = posIn(x); });
      newPlaced = sel; myOrder = ord; sortMode = "mine"; store("ss-digu-order", myOrder); store("ss-digu-sort", sortMode); render();
    }
    // 11.6: a tap on a card is taken the moment the finger lifts (the table redraws often online, and a click could get lost)
    function cardTap(id) {
        // Cards are picked only when it's time to throw (a pick made earlier would just get in the way)
        if (D.over) return;
        if (!(D.turn === 0 && D.phase === "throw")) { sel = sel === id ? null : id; render(); return; } // 11.6: pick a card any time to move it with the arrows
        // 5.9 the same as Bondi: a quick double-tap throws the card; a slow second tap puts it back; another card switches
        const now = Date.now(), quick = digTap.id === id && now - digTap.t < 450; digTap = { id, t: now };
        if (quick) { digTap = { id: -1, t: 0 }; sel = id; youThrow(id); return; }
        sel = sel === id ? null : id; render();
    }
    // Drag a card left or right to put it where you like (your order is kept: the sort button shows "Mine")
    root.addEventListener("pointerdown", e => {
      const c = e.target.closest(".dg-hand .dg-c"); if (!c || e.button > 0) return;
      // 5.9: the hand's own direction on the screen (left to right upright; top to bottom when the table is turned)
      const all = [...root.querySelectorAll(".dg-hand .dg-c")], mid = x => { const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      let ax = [1, 0];
      if (all.length > 1) { const [x1, y1] = mid(all[0]), [x2, y2] = mid(all[all.length - 1]), L = Math.hypot(x2 - x1, y2 - y1); if (L > 4) ax = [(x2 - x1) / L, (y2 - y1) / L]; }
      const [c0x, c0y] = mid(c); // 11.3: where the card itself is, not the finger: it lands where you see it
      drag = { c, id: +c.dataset.id, x: e.clientX, y: e.clientY, c0: c0x * ax[0] + c0y * ax[1], pid: e.pointerId, moving: false, ax, t0: Date.now(), tm: Date.now() };
    });
    root.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.pid) return;
      drag.tm = Date.now();
      const [ux, uy] = drag.ax, mx = e.clientX - drag.x, my = e.clientY - drag.y;
      const dx = mx * ux + my * uy, across = -mx * uy + my * ux; // along the hand, and across it
      if (!drag.moving) {
        const up = across < -16 && -across > Math.abs(dx) * 1.2; // 11.6: pushed up, towards the table: throw it
        if (!up && (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(across) * 0.5)) return; /* 5.9: starts after a short, roughly sideways move */
        drag.moving = true; drag.lift = up; drag.c.classList.add("drag"); drag.c.parentElement?.classList.add("dragging"); try { drag.c.setPointerCapture(e.pointerId); } catch {} }
      if (drag.lift) { drag.up = across; drag.c.style.setProperty("--dx", (dx * 0.35) + "px"); drag.c.style.setProperty("--dy", Math.max(-220, Math.min(24, across)) + "px"); drag.c.classList.toggle("throwgo", across < -55); e.preventDefault(); return; }
      drag.c.style.setProperty("--dx", dx + "px"); drag.c.style.setProperty("--dy", Math.max(-60, Math.min(24, across)) + "px"); drag.dx = dx; drag.dy = Math.max(-60, Math.min(24, across));
      // show where it will land: compare positions along the hand
      const along = (x, y) => x * ux + y * uy, here = drag.c0 + dx, mid0 = x => { const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }; // the dragged card's centre
      const cards = [...root.querySelectorAll(".dg-hand .dg-c")].filter(x => x !== drag.c);
      const at = (drag.slots ||= cards.map(x => { const [mx, my] = mid0(x); return along(mx, my); })).filter(v => v < here).length; // measured once, before any gap opens
      drag.at = at; cards.forEach((x, k) => x.classList.toggle("gap", k === at));
      e.preventDefault();
    }, { passive: false });
    const endDrag = e => {
      if (!drag || (e && e.pointerId !== drag.pid)) return;
      const d = drag; drag = null;
      if (d.moving) { const h = root.querySelector(".dg-hand"); if (h) h._h = null; } // a moved card: the hand is drawn afresh
      if (!d.moving) {
        const tap = e?.type === "pointerup" && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 14 && Date.now() - d.t0 < 700;
        if (tap) { tapDone = Date.now(); handHeld = false; cardTap(d.id); return; } // 11.6: the tap counts as soon as the finger lifts
        if (handHeld) { handHeld = false; setTimeout(() => { if (!drag) render(); }, 0); } return; }
      handHeld = false;
      if (d.lift) { // 11.6: a card pushed up far enough is thrown; otherwise it drops back into the hand
        dragJust = Date.now(); d.c.parentElement?.classList.remove("dragging"); d.c.classList.remove("drag", "throwgo"); d.c.style.removeProperty("--dx"); d.c.style.removeProperty("--dy");
        if ((d.up || 0) < -55) { if (D.turn === 0 && D.phase === "throw" && !D.over) { sel = d.id; youThrow(d.id); return; } cardTap(d.id); }
        render(); return;
      }
      dragJust = Date.now(); newPlaced = d.id;
      const ord = ordered().filter(x => x !== d.id); ord.splice(d.at ?? ord.length, 0, d.id);
      flipFrom = {}; root.querySelectorAll(".dg-hand .dg-c").forEach(x => { const [px, py] = posIn(x); flipFrom[x.dataset.id] = x === d.c ? [px + (d.dx || 0), py - 24 + (d.dy || 0)] : [px, py]; });
      d.c.parentElement?.classList.remove("dragging");
      myOrder = ord; sortMode = "mine"; store("ss-digu-order", myOrder); store("ss-digu-sort", sortMode); render();
    };
    addEventListener("keydown", e => { // 4.8: a computer's keyboard types into the chat too
      if (!chatIsOpen || phoneKb() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const k = e.key === "Enter" ? "send" : e.key === "Backspace" ? "back" : e.key === " " ? "space" : e.key.length === 1 || /^\p{Extended_Pictographic}$/u.test(e.key) ? e.key : null;
      if (e.key === "Escape") { e.preventDefault(); chatOpen(false); return; }
      if (!k) return; e.preventDefault(); kbKey(k);
    });
    const kbHold = e => { if (e.target.closest?.(".dg-kb")) e.preventDefault(); }; // tapping a key keeps the message box as it is
    root.addEventListener("pointerdown", kbHold); root.addEventListener("mousedown", kbHold);
    root.addEventListener("pointerup", endDrag); root.addEventListener("pointercancel", endDrag);
    addEventListener("pointerup", endDrag); addEventListener("pointercancel", endDrag); addEventListener("blur", () => endDrag()); // 6.9: a touch that ends anywhere still ends the drag
    document.addEventListener("visibilitychange", () => { if (document.hidden) endDrag(); });
    addEventListener("resize", () => { if (root?.isConnected && root.offsetParent !== null) setTimeout(render, 60); });
    addEventListener("resize", () => setTimeout(fitMenu, 80)); document.fonts?.ready?.then(() => fitMenu());
  }
  // 11.6: a part of the table is rebuilt only when it changed: a tap that lands while the table redraws (every second at friends tables) is never lost
  function setHTML(el, h) { if (el._h !== h || !el.firstChild) { el._h = h; el.innerHTML = h; } }
  function render() {
    if (!root || !D) return;
    const area = root.querySelector(".dg-area"), handEl = root.querySelector(".dg-hand");
    const W = area.clientWidth, H = area.clientHeight, wide = W > H * 1.25;
    area.classList.toggle("wide", wide);
    const n = D.hands[0].length, step = 0.56, cs = getComputedStyle(area), inner = W - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      HW = wide ? Math.max(200, inner - 236) : inner, st = wide ? step : 0.47; // the hand never sets the width: it is fitted to the screen
    const hw = Math.max(34, Math.min(wide ? 96 : 100, (HW - 24) / (1.35 + (n - 1) * st), (H * (wide ? 0.4 : 0.22)) / 1.4)); // sideways: big cards, the lower part tucked below the screen
    const pw = Math.max(40, Math.min(108, W * (wide ? 0.11 : 0.26), (H * (wide ? 0.3 : 0.2)) / 1.4));
    area.style.setProperty("--hw", hw + "px"); area.style.setProperty("--ov", (st - 1).toFixed(2)); area.style.setProperty("--pw", pw + "px");
    const my = D.turn === 0 && !D.over;
    if (!(my && D.phase === "throw")) fresh1 = null;
    // Other players, round the top of the table
    const order = D.order && D.order.length === nP() ? D.order : Array.from({ length: nP() }, (_, i) => i); // the playing order: the first one starts
    const chip = p => `<span class="dg-chip${D.ind[p] > 0 ? " up" : D.ind[p] < 0 ? " down" : ""}" title="Points">${signed(D.ind[p])}</span>`;
    const mine = `<div class="dg-seat mine${my ? " on" : ""}" data-r="0">${avatar(0, `<span class="dg-n" title="Cards in hand">${D.hands[0].length}</span>`)}${ON ? bubble(0) : ""}<b>You</b>${chip(0)}${my ? '<i class="dg-play">Your turn</i>' : ""}${nearTag(0)}</div>`;
    // someone who left the match: skipped from now on, shown greyed with a red Left tag
    const gone = p => !!(D.names && / \(left\)$/.test(D.names[p] || ""));
    root.querySelector(".dg-opps").innerHTML = order.map(p => p === 0 ? mine : gone(p) ? `<div class="dg-seat left" data-r="${p}">${avatar(p, "")}<b>${esc(nm(p).replace(" (left)", ""))}</b>${chip(p)}<small class="dg-lefttag">Left</small></div>` : `<div class="dg-seat${D.turn === p && !D.over ? " on" : ""}${D.away?.[p] ? " away" : ""}" data-r="${p}">
      ${avatar(p, `<span class="dg-n" title="Cards in hand">${D.hands[p].length}</span>`)}
      ${ON ? bubble(p) : ""}<b>${esc(nm(p))}</b>${chip(p)}${D.away?.[p] ? "<small>Offline</small>" : D.names && D.bot[p] ? "<small>Bot</small>" : ""}${D.turn === p && !D.over ? '<i class="dg-play">Playing</i>' : ""}${nearTag(p)}</div>`).join("");
    root.classList.toggle("dg-myturn", !!my && !D.over); // your turn: the table glows gold
    // the banner shows when your turn starts on a table you can see (not hidden under the menu or another screen)
    const seen = !!my && !D.over && root.querySelector(".dg-menu").classList.contains("hidden") && root.querySelector(".dg-online")?.classList.contains("hidden") !== false;
    if (seen && !render.myShown) turnBanner(); render.myShown = seen;
    nearAlerts();
    // Pack and discard pile
    const top = D.disc[D.disc.length - 1];
    setHTML(root.querySelector(".dg-mid"), `
      <div class="dg-pile"><button class="dg-slot${my && D.phase === "draw" ? " can" : ""}" data-dg="stock" aria-label="Take a card from the pack">
        ${D.stock.length ? `${D.stock.length > 2 ? '<div class="sol-card down dg-under2"></div>' : ""}${D.stock.length > 1 ? '<div class="sol-card down dg-under"></div>' : ""}<div class="sol-card down"></div>` : ""}</button><small>Pack<em> · </em><b>${D.stock.length}</b></small><span class="dg-cnt">${D.stock.length} card${D.stock.length === 1 ? "" : "s"}</span></div>
      <div class="dg-pile"><button class="dg-slot${my ? " can" : ""}" data-dg="disc" aria-label="Discard pile">
        ${top != null ? face(top, popId === top ? " pop" : "") : ""}</button><small>Discard<em> · </em><b>${D.discN ?? D.disc.length}</b></small><span class="dg-cnt">${D.discN ?? D.disc.length} card${(D.discN ?? D.disc.length) === 1 ? "" : "s"}</span></div>`);
    root.querySelector("[data-dg=stock]")?.classList.toggle("taking", !!ON && my && D.phase === "draw" && Date.now() - takingAt < 5000);
    root.querySelector(".dg-steps").innerHTML = `<span class="${my && D.phase === "draw" ? "on" : ""}">1 · Take</span><i>→</i><span class="${my && D.phase === "throw" ? "on" : ""}">2 · Throw</span>`;
    root.querySelector(".dg-wait").textContent = D.over || my ? "" : D.online && D.away?.[D.turn] && !D.bot?.[D.turn] ? `${nm(D.turn)} isn't connected · played for them in ${awaySecs(D.deadline)}s` : `Waiting for ${nm(D.turn)}…`; // 7.8: say why the table waits // on your turn the gold Your turn bar says it
    const left = (dealing ? D.hands[0].slice(0, dealCount) : cover(D.hands[0]).left).reduce((a, id) => a + value(id), 0); // 6.3: counts up as the cards are dealt
    root.querySelectorAll(".dg-htot").forEach(e => e.innerHTML = `<small>Points in hand</small><b>${left}</b><em>pts</em>`); // one floats in the corner sideways, one sits under the status upright
    root.querySelector(".dg-msg").textContent = D.msg || (my ? (D.phase === "draw" ? "Your turn — take a card from the pack or the discard pile" : "Throw a card away") : `${nm(D.turn)} is playing…`);
    // You
    root.querySelector(".dg-me").innerHTML = `<div class="dg-seat me${my ? " on" : ""}" data-r="0">${D.names ? avatar(0, '<span class="dg-you">You</span>') : `${avatar(0, '<span class="dg-you">You</span>')}`}
      <span class="dg-who"><small class="dg-st">${my ? "Your turn" : "Waiting"}</small><b>You <em>${signed(D.ind[0])}</em></b></span>${ON ? bubble(0) : ""}</div>${ON ? `<button class="dg-chatb dg-emob" data-dg="emo" aria-label="Send an emoji">${I('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2M9 9.5h.01M15 9.5h.01"/>')}</button>` + chatBtn("dg-chatb") : ""}`;
    root.querySelector(".dg-chatslot").innerHTML = ON ? chatBtn("dg-btn dg-chatr") : ""; // sideways: chat sits with the action buttons
    // Your hand, fanned
    const used = cover(D.hands[0]).used, inG = new Set(used.flat()), ord = dealing ? D.hands[0].slice(0, dealCount) : ordered(), mid = (ord.length - 1) / 2;
    const grpOf = id => used.findIndex(g => g.includes(id)); // which group a card is in (0, 1, 2), for its colour
    if (drag && Date.now() - drag.tm > 4000) { drag.c?.parentElement?.classList.remove("dragging"); drag = null; } // 6.9: a finger that never lifted (the phone lost the touch): let go, so the hand never freezes
    if (drag) handHeld = true; // 6.6: a finger is on a card: leave the hand alone until it lifts (others' moves redraw the table often)
    else setHTML(handEl, ord.map((id, k) => face(id, (sel === id ? " sel" : "") + (inG.has(id) ? ` in g${grpOf(id)}` : "") + (popId === id && D.hands[0].includes(id) ? " pop" : "") + (D.took === id ? " took" : "") + (fresh1 === id || D.took === id ? " fresh" : ""))
      .replace('class="sol-card', `style="--r:${((k - mid) * 2.6).toFixed(1)}deg;--y:${(((k - mid) ** 2) * hw * 0.008).toFixed(1)}px" class="sol-card`)
      .replace(/<\/div>$/, D.took === id || fresh1 === id ? '<i class="dg-new">New</i></div>' : "</div>")).join(""));
    handEl.querySelector(":scope > .dg-mvbar")?.remove();
    if (!drag && sel != null && !dealing) { const c = handEl.querySelector(`.dg-c[data-id="${sel}"]`); if (c) { const ord2 = [...handEl.querySelectorAll(".dg-c")], k = ord2.indexOf(c), bar = document.createElement("div"); bar.className = "dg-mvbar";
      bar.innerHTML = `<button data-dg="mv" data-d="-1" aria-label="Move this card left"${k === 0 ? " disabled" : ""}>${I('<path d="M15 5l-7 7 7 7"/>')}</button><button data-dg="mv" data-d="1" aria-label="Move this card right"${k === ord2.length - 1 ? " disabled" : ""}>${I('<path d="M9 5l7 7-7 7"/>')}</button>`;
      bar.style.left = (c.offsetLeft + c.offsetWidth / 2) + "px"; bar.style.top = c.offsetTop + "px"; handEl.append(bar); } } // 11.6: arrows on the picked card
    if (!drag?.moving && flipFrom) { const f = flipFrom; flipFrom = null; handEl.querySelectorAll(".dg-c").forEach(x => { const o = f[x.dataset.id]; if (!o) return; const [nx, ny] = posIn(x), dx = o[0] - nx, dy = o[1] - ny; if (Math.abs(dx) + Math.abs(dy) < 1) return; try { x.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "translate(0,0)" }], { duration: 230, easing: "cubic-bezier(.2,.8,.2,1)", composite: "add" }); } catch {} }); }
    const behind = !!root.querySelector(".bd-screen:not(.hidden)"); // 6.4: never deal Digu behind the Bondi table, the menu or the load screen
    if (behind) { dealFx = false; if (dealing || Date.now() < dealUntil) skipDeal(); }
    if (dealFx && !drag?.moving && !root.querySelector(".dg-menu:not(.hidden)") && document.getElementById("splash")?.classList.contains("out") !== false) { dealFx = false; startDeal(); }
    // Buttons
    root.querySelector(".dg-quit")?.classList.toggle("hidden", !(D && !D.over && (!ON || ON.view?.status === "play")));
    { const q = root.querySelector(":scope > .sol-top .dg-quit span"); if (q) q.textContent = ON ? "Leave" : "End"; } // 6.9: against the computer you end the game; at friends tables you leave it
    fitTop(root.querySelector(":scope > .sol-top"), root.querySelector(".dg-round"), `Round ${D.round}${D.rounds ? ` of ${D.rounds}` : ""}`, `R${D.round}${D.rounds ? "/" + D.rounds : ""}`); // the table code shows in chat and the menu
    const bell = root.querySelector("[data-dg=alert]");
    bell.innerHTML = alertOn ? I('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>') : I('<path d="M8.7 3A6 6 0 0 1 18 8c0 3.1.6 5.2 1.3 6.6M17 17H3s3-2 3-9c0-.9.2-1.8.6-2.6"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20"/>');
    bell.setAttribute("aria-label", alertOn ? "Turn alert is on. Tap to turn it off" : "Turn alert is off. Tap to turn it on");
    bell.classList.toggle("off", !alertOn);
    root.querySelector(".dg-score").innerHTML = scoreLine();
    root.querySelector("[data-dg=sort] span").textContent = { group: "Groups", suit: "Suit", rank: "Number", mine: "Mine" }[sortMode];
    root.querySelector("[data-dg=throw]").disabled = !(my && D.phase === "throw" && sel != null);
    { const ts = root.querySelector("[data-dg=throw] span"), pb = my && D.phase === "throw" && sel != null && sel === D.took, want = pb ? "Put back" : "Throw"; if (ts.dataset.k !== want) { ts.dataset.k = want; ts.textContent = want; } } // 11.3: the card just taken from the discard pile goes back
    const can = my && D.phase === "throw" && diguThrow(D.hands[0], D.took) != null;
    const dg = root.querySelector("[data-dg=digu]"); dg.disabled = !can; dg.classList.toggle("ready", can); area.classList.toggle("diguok", can);
    dg.querySelector("small").textContent = can ? "Ready · tap to win" : "Declare 3·3·4";
    // One card from Digu: a big red button, private until you press it to tell the others
    const near = !D.over && nearOf(0), told = near && toldOf(0);
    root.querySelectorAll(".dg-onecard").forEach(e => { e.classList.toggle("hidden", !near); e.classList.toggle("told", told);
      const ico = told ? I('<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/>') : I('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>');
      e.innerHTML = `<i class="oc-ico">${ico}</i><b>1</b><span>Card</span><small>${told ? "Everyone knows" : "Only you · press to tell"}</small>`;
      e.setAttribute("aria-label", told ? "Everyone can see you're one card from Digu" : "Only you can see you're one card from Digu. Press to tell the others"); });
    root.querySelector("[data-dg=turn] span").textContent = opts.wantTurn?.() ? "Upright" : "Sideways";
    root.querySelector("[data-dg=turn]").classList.toggle("on", !!opts.wantTurn?.());
    const fb = root.querySelector("[data-dg=full]"); fb.classList.toggle("hidden", !opts.canFull?.());
    fb.querySelector("span").textContent = opts.isFull?.() ? "Exit full" : "Full screen";
    // Shrink the piles (and then the hand) until the table fits above your cards, whatever the screen or text size.
    const tbl = root.querySelector(".dg-table");
    let p2 = pw, h2 = hw;
    for (let k = 0; k < 10 && tbl.scrollHeight > tbl.clientHeight + 1; k++) {
      if (p2 > 44) { p2 *= 0.88; area.style.setProperty("--pw", p2 + "px"); }
      else if (h2 > 40) { h2 *= 0.9; area.style.setProperty("--hw", h2 + "px"); }
      else break;
    }
    // End of round
    const ov = root.querySelector(".dg-over");
    ov.classList.toggle("hidden", !D.over);
    if (D.over) ov.firstElementChild.innerHTML = overHTML();
    autoNext();
    // Online: a ring round the player whose turn it is runs down until the computer moves for them
    if (D.names && D.awayIn != null && !D.over) root.querySelectorAll(".dg-seat.on .dg-av").forEach(e => { e.classList.add("tm"); e.style.setProperty("--t", Math.max(0, Math.min(1, D.awayIn / TURN_MS)).toFixed(3)); e.classList.toggle("low", D.awayIn < 8000); });
    area.classList.toggle("my", my);
    const yb = root.querySelector(".dg-ytbar"); yb.classList.toggle("hidden", !my);
    root.querySelector(".dg-tmsg").textContent = can ? "All groups ready — tap DIGU! to win" : D.phase === "throw" ? "Throw a card: tap it twice, or push it up" : D.disc.length ? "Take a card from the pack or the discard pile" : "Take a card from the pack";
    syncTurnTimer();
    fitOpps(); fitRail(area);
    popId = null;
  }
  // 11.3: sideways, the buttons down the right (1 card, Digu, Chat, Groups, Throw) always fit above the points: on a short screen they get smaller, step by step
  function fitRail(area) {
    const ctrl = area.querySelector(".dg-ctrl"); area.classList.remove("rt1", "rt2", "rt3");
    if (!ctrl || !area.classList.contains("wide")) return;
    const room = () => { const ht = [...area.querySelectorAll(".dg-htot")].find(e => e.offsetParent), ab = area.getBoundingClientRect().bottom, lim = ht ? Math.min(ab, ht.getBoundingClientRect().top) : ab;
      return [...ctrl.children].filter(e => e.offsetParent).every(e => e.getBoundingClientRect().bottom <= lim - 3); };
    for (const k of ["rt1", "rt2", "rt3"]) { if (room()) return; area.classList.add(k); }
  }
  // 6.2 the deal, like a real one: your hand starts empty; card by card they fly from the pack round the table, each of yours landing
  // at the end of your hand (the others make room); when all are dealt, your cards glide into your order. It waits until the table has
  // finished turning. Tap the table to skip. Distances are measured on the screen and turned into the table's own directions.
  let dealing = false, dealCount = 0, dealTicks = [];
  const STEP = 150, FLY = 460; // 6.3: the pace of a real deal (about a card every 0.15 s; each flight about half a second)
  const gameTurnedNow = () => !!document.getElementById("game")?.classList.contains("turned");
  const toTableXY = (dx, dy) => gameTurnedNow() ? [dy, -dx] : [dx, dy];
  const ctr = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const handPos = () => { const f = {}; root.querySelectorAll(".dg-hand .dg-c").forEach(x => { f[x.dataset.id] = posIn(x); }); return f; };
  function flyFromPack(to, small, delay) { // a card back from the pack to a player's picture
    const pack = root.querySelector("[data-dg=stock]"); if (!pack) return;
    const [px, py] = ctr(pack), rr = root.getBoundingClientRect(), [lx, ly] = toTableXY(px - (gameTurnedNow() ? rr.right : rr.left), py - rr.top), [ax, ay] = ctr(to), [dx, dy] = toTableXY(ax - px, ay - py);
    const f = document.createElement("i"); f.className = "dg-fly"; f.setAttribute("aria-hidden", "true"); f.style.cssText = `left:${lx}px;top:${ly}px;width:${pack.offsetWidth}px;height:${pack.offsetHeight}px`; root.append(f);
    const tilt = (Math.random() * 16 - 8).toFixed(1);
    const an = f.animate([{ transform: "translate(-50%,-50%) scale(1) rotate(0deg)", opacity: 1, offset: 0 }, { transform: `translate(calc(-50% + ${dx.toFixed(0)}px), calc(-50% + ${dy.toFixed(0)}px)) scale(${small}) rotate(${tilt}deg)`, opacity: 1, offset: .88 }, { transform: `translate(calc(-50% + ${dx.toFixed(0)}px), calc(-50% + ${dy.toFixed(0)}px)) scale(${small}) rotate(${tilt}deg)`, opacity: 0, offset: 1 }], { duration: FLY, delay, easing: "cubic-bezier(.35,.6,.25,1)", fill: "both" });
    an.onfinish = () => f.remove();
  }
  function addMine() { // the next of your cards lands at the end of your hand
    if (!dealing) return;
    flipFrom = handPos(); dealCount++; render();
    const cards = root.querySelectorAll(".dg-hand .dg-c"), c = cards[cards.length - 1], pack = root.querySelector("[data-dg=stock]"); if (!c || !pack) return;
    const [px, py] = ctr(pack), [cx, cy] = ctr(c), [fx, fy] = toTableXY(px - cx, py - cy);
    const bk = document.createElement("i"); bk.className = "dg-dback"; c.append(bk); setTimeout(() => bk.remove(), 640); // face down until it turns over
    const tilt = (Math.random() * 14 - 7).toFixed(1);
    try { c.animate([
      { transform: `translate(${fx.toFixed(0)}px,${fy.toFixed(0)}px) rotate(${tilt}deg) scaleX(1)`, offset: 0, easing: "cubic-bezier(.35,.6,.25,1)" },
      { transform: "translate(0,0) rotate(0deg) scaleX(1)", offset: .55 },        // lands face down at the end of the hand
      { transform: "translate(0,0) rotate(0deg) scaleX(1)", offset: .68 },        // a moment's rest
      { transform: "translate(0,-6px) rotate(0deg) scaleX(.04)", offset: .8 },    // turns over
      { transform: "translate(0,0) rotate(0deg) scaleX(1)", offset: 1 }], { duration: 800, composite: "add" }); } catch {}
  }
  function endDeal() { if (!dealing) return; flipFrom = handPos(); dealing = false; dealUntil = 0; render(); if (!ON) kick(); }
  function skipDeal() { // tap the table while dealing: everything lands at once
    if (!dealing && Date.now() > dealUntil) return false;
    dealTicks.forEach(clearTimeout); dealTicks = []; root.querySelectorAll(":scope > .dg-fly").forEach(f => f.remove()); endDeal(); return true;
  }
  async function startDeal() {
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    dealTicks.forEach(clearTimeout); dealTicks = []; root.querySelectorAll(":scope > .dg-fly").forEach(f => f.remove());
    dealing = true; dealCount = 0; dealUntil = Date.now() + 15000; render(); // the hand empties while the table settles
    await new Promise(r => setTimeout(r, 220));
    for (let i = 0; i < 25 && window.__turnSettled && !window.__turnSettled(); i++) await new Promise(r => setTimeout(r, 100)); // 6.4: wait for a sideways table to start turning
    try { await window.__turning; } catch {} await new Promise(r => requestAnimationFrame(r));
    if (!dealing) return;
    const opp = [...root.querySelectorAll(".dg-opps .dg-seat:not(.me) .dg-av")], n = opp.length + 1, mine = D.hands[0].length, rounds = Math.max(10, mine);
    for (let k = 0; k < rounds; k++) {
      if (k < mine) dealTicks.push(setTimeout(addMine, k * n * STEP));
      if (k < 10) opp.forEach((a, j) => flyFromPack(a, .5, (k * n + j + 1) * STEP));
    }
    const total = rounds * n * STEP + 820; dealUntil = Date.now() + total + 300;
    dealTicks.push(setTimeout(endDeal, total));
  }
  // 5.6 sideways the players share the top bar's row: keep them in the free space between the round/clock pills and the buttons,
  // never under them (a little smaller only if they don't fit). Offsets, not screen boxes, so it also works when the table is turned.
  // 6.6: a narrow phone: when the header's labels don't fit beside the buttons, Leave shows its icon only, then the round goes short
  function fitTop(top, rd, long, short) {
    if (!top || !rd) return; const pills = top.querySelector(".sol-pills"); if (!pills) return;
    top.classList.remove("tight", "tight2"); rd.textContent = long; rd.setAttribute("aria-label", long);
    const over = () => pills.scrollWidth > pills.clientWidth + 1;
    if (over()) top.classList.add("tight");
    if (over()) rd.textContent = short;
    if (over()) top.classList.add("tight2");
  }
  function fitOpps() {
    const o = root?.querySelector(".dg-opps"); if (!o) return;
    o.style.transform = "";
    const top = root.querySelector(":scope > .sol-top"), pills = top?.querySelector(".sol-pills"), tools = top?.querySelector(".sol-tools");
    if (!root.querySelector(".dg-area.wide") || !pills || !tools) return;
    const X = e => { let x = 0; for (let n = e; n && n !== root; n = n.offsetParent) x += n.offsetLeft; return x; };
    const Y = e => { let y = 0; for (let n = e; n && n !== root; n = n.offsetParent) y += n.offsetTop; return y; };
    if (Y(o) > Y(top) + top.offsetHeight) return; // below the top bar: nothing to dodge
    const L = X(pills) + pills.offsetWidth + 10, R = X(tools) - 10, ox = X(o), ow = o.offsetWidth;
    if (ox >= L && ox + ow <= R) return;
    const sc = Math.min(1, (R - L) / ow), dx = (L + R) / 2 - (ox + ow / 2);
    o.style.transformOrigin = "50% 0"; o.style.transform = `translateX(${dx.toFixed(1)}px) scale(${sc.toFixed(3)})`;
  }
  function save() { if (!ON) store(KEY, D); }
  // The end-of-round sheet: every player on their own.
  // After a round's scores, the next round starts on its own (the last round of a match waits for New game / Play again).
  // Against bot the phone deals it; at friends tables the server does, so it never waits for the host's phone.
  const NEXT_MS = 10000;
  let nextKey = null, nextAt = 0, nextTick = null;
  function autoNext() {
    const on = !!(D && D.over && !D.over.final);
    if (!on) { clearInterval(nextTick); nextTick = null; nextKey = null; return; }
    const key = (ON ? ON.code : "bot") + ":" + D.round;
    if (nextKey !== key) { nextKey = key; nextAt = Date.now() + NEXT_MS; }
    const tick = () => {
      if (!D || !D.over || D.over.final || nextKey !== key) { clearInterval(nextTick); nextTick = null; return; }
      if (!ON && paused) nextAt = Math.max(nextAt, Date.now() + 3000); // the menu is open: wait until the table is back
      const left = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000));
      root.querySelectorAll(".dg-over .do-auto").forEach(e => e.textContent = left ? ` · starts in ${left}s` : " · starting…");
      if (left) return;
      clearInterval(nextTick); nextTick = null;
      if (!ON) { deal(); render(); kick(); } else poll(); // online the server deals it; look now
    };
    if (!nextTick) nextTick = setInterval(tick, 250);
    tick();
  }
  function overHTML() {
    const o = D.over, w = o.w, fin = o.final, host = !ON || ON.view.host === ON.view.you;
    const best = Math.max(...D.ind), top = D.ind.map((v, p) => v === best ? p : -1).filter(p => p >= 0);
    const lead = top.length > 1 ? 0 : top[0] === 0 ? 1 : -1;
    const head = w === 0 ? "Digu! You win the round" : w > 0 ? `${esc(nm(w))} called Digu` : "No more cards — a draw";
    const finHead = top.length > 1 ? "The match is a draw" : top[0] === 0 ? "You win the match!" : `${esc(nm(top[0]))} wins the match`;
    const trophy = fin ? (lead > 0 ? "🏆" : lead < 0 ? "🃏" : "🤝") : w === 0 ? "🏆" : w > 0 ? "🃏" : "🤝";
    // Standings, best total first
    const order = D.ind.map((v, p) => p).sort((a, b) => D.ind[b] - D.ind[a] || a - b);
    let place = 0, prev = null;
    const rows = order.map((p, i) => {
      if (D.ind[p] !== prev) { place = i + 1; prev = D.ind[p]; }
      const dl = o.deltaRel?.[p] ?? 0, rw = o.rows.find(r => r.p === p), left = rw?.left ?? 0, plus = rw ? rw.plus ?? (rw.groups || []).flat().reduce((a, id) => a + value(id), 0) : 0;
      const info = w === p ? (o.flush ? `<em class="up">One suit +${SUIT_WIN}</em>` : `<em class="up">Digu +${BONUS}</em><em class="up">Cards +${dl - BONUS}</em>`) : w >= 0 ? `${plus ? `<em class="up">Groups +${plus}</em>` : ""}${left ? `<em class="down">Dead −${left}</em>` : `<em class="up">All in groups</em>`}` : "";
      // everyone's cards: their groups (plus), then the cards left over (minus)
      const row = o.rows.find(r => r.p === p), mc = id => { const c = card(id); return `<span class="do-mc${isRed(c.s) ? " red" : ""}">${RANKS[c.r]}<i>${SUITS[c.s]}</i></span>`; };
      const cards = row && (row.groups?.length || row.rest?.length) ? `<div class="do-cards">${(row.groups || []).map(g => `<span class="do-g">${g.map(mc).join("")}</span>`).join("")}${row.rest?.length ? `<span class="do-g dead"><i class="do-dl">Dead</i>${row.rest.map(mc).join("")}</span>` : ""}</div>` : "";
      return `<div class="do-row${w === p ? " w" : ""}${p === 0 ? " me" : ""}"><i class="do-rank r${fin ? place : 0}">${place}</i>${avatar(p)}<div class="do-who"><b>${esc(nm(p))}${w === p ? '<em class="do-tag">Winner</em>' : ""}</b>${info ? `<small>${info}</small>` : ""}</div>${cards}<span class="do-delta ${dl > 0 ? "up" : dl < 0 ? "down" : ""}">${signed(dl)}<small>Round</small></span><b class="do-total">${signed(D.ind[p])}<small>${fin ? "Match" : "Total"}</small></b></div>`;
    }).join("");
    const leave = ON ? `<button class="do-leave" data-dg="oleave">${I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>Leave table</span></button>`
      : `<button class="do-leave" data-dg="menu">${I('<path d="M3 11l9-8 9 8M5 10v10h14V10"/>')}<span>Main menu</span></button>`;
    const btns = fin
      ? (host ? `<button class="btn dg-mbtn" data-dg="again"><b>${ON ? "Play again" : "New game"}</b><small>Same players · scores back to 0</small></button>${ON ? `<button class="do-leave do-relobby" data-dg="relobby">${I('<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6M19 8v6M16 11h6"/>')}<span>Invite friends</span></button>` : ""}${leave}` : `<p class="do-wait">Waiting for the host to start again…</p>${leave}`)
      : (host ? `<button class="btn dg-mbtn" data-dg="next"><b>${D.rounds && D.round + 1 === D.rounds ? "Last round" : "Next round"}</b><small>${D.rounds ? `Round ${D.round + 1} of ${D.rounds}` : ""}<em class="do-auto"></em></small></button>` : `<p class="do-wait">The next round starts on its own<em class="do-auto"></em></p>`);
    return `<div class="do-hero${fin ? " fin" : ""}"><span class="do-trophy">${trophy}</span>
        <small class="do-kick">${fin ? (o.flush ? `Game over · round ${D.round}` : `Match over · ${D.rounds} rounds`) : `Round ${D.round}${D.rounds ? ` of ${D.rounds}` : ""}`}</small>
        <h3 class="do-head">${fin ? finHead : head}</h3>
        ${o.flush ? `<span class="do-sub">${w === 0 ? "You" : esc(nm(w))} called Digu with all 10 cards in one suit: ${SUIT_WIN} points, and the game ends here</span>`
          : fin ? `<span class="do-sub">Last round: ${w === 0 ? "you called Digu" : w > 0 ? `${esc(nm(w))} called Digu` : "no more cards, a draw"}</span>` : ""}</div>
      <div class="do-list">${rows}</div>
      ${scorecard(order)}
      <div class="do-btns">${btns}</div>`;
  }
  // Scorecard: every round's points for each player, and the total of all rounds
  function scorecard(order) {
    const n = D.round; if (n < 1) return "";
    const cell = (v, cls = "") => `<td class="${cls}${v > 0 ? " up" : v < 0 ? " down" : ""}">${v == null ? "–" : signed(v)}</td>`;
    const pen = D.pen && D.pen.some(Boolean) ? D.pen : null; // points lost for leaving a game
    const head = Array.from({ length: n }, (_, i) => `<th>R${i + 1}</th>`).join("") + (pen ? "<th>Left</th>" : "");
    const top = Math.max(...order.map(p => D.ind[p])); // order is best total first; the leader (or leaders, if tied) is highlighted
    const body = order.map(p => `<tr class="${p === 0 ? "me" : ""}${D.ind[p] === top ? " top" : ""}"><th>${D.ind[p] === top ? "👑 " : ""}${esc(p === 0 ? "You" : nm(p))}</th>${Array.from({ length: n }, (_, i) => cell(D.hist?.[i]?.[p] ?? null)).join("")}${pen ? cell(pen[p] || null) : ""}${cell(D.ind[p], "tot")}</tr>`).join("");
    return `<div class="do-card"><small class="do-ck">Scorecard · points each round</small><div class="do-scroll"><table><thead><tr><th></th>${head}<th class="tot">Total</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
  }
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  // A game worth carrying on: anything played beyond a fresh deal.
  function inProgress() { return !!D && !fresh && played(); } // a deal nobody has touched yet isn't a game to continue
  // A game still being played (a finished match is over: nothing to continue)
  function live() { return inProgress() && !D.over?.final; }
  function played() { return !!D && (D.round > 1 || D.ind.some(Boolean) || D.hands[0].length !== 10 || D.disc.length > 1 || !!D.over); }
  function openMenu() {
    paused = true; clearTimeout(timer); timer = null; newArm = 0;
    if (JOBS_CARD && !JOBS) setTimeout(() => loadJobs().then(() => { const c = root?.querySelector(".gx-jobs small"); if (c) c.textContent = `${JOBS.jobs.length} jobs in Malé` + (JOBS.jobs.some(jobTop) ? ` · ${JOBS.jobs.filter(jobTop).length} top matches` : Object.keys(JPIN).length ? ` · ${Object.keys(JPIN).length} pinned` : " · gazette.gov.mv"); }).catch(() => {}), 1500); // 10.8: the count on the jobs card
    const box = root.querySelector(".dg-menubox"), go = live();
    const who = p => avatar(p);
    const saved = load(OKEY, null);
    if (ON) {
      const waiting = ON.view?.status === "lobby";
      box.innerHTML = `<small class="dg-kick">Friends table #${ON.code}</small><h3>${waiting ? "Waiting for players" : "Paused? Not quite"}</h3>
        <p class="dg-lead">${waiting ? "Your seat is kept. Go back to the waiting room to get ready or start the match." : "The table plays on while this menu is open. Each turn has 25 seconds: if time runs out, your turn is missed."}</p>
        <button class="btn dg-mbtn" data-dg="resume"><b>${waiting ? "Back to the waiting room" : "Back to the table"}</b></button>
        <div class="dg-mrow"><button class="dg-btn" data-dg="help">${I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>')}<span>How to play</span></button>
        <button class="dg-btn" data-dg="oleave">${I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>Leave table</span></button></div>${about()}`;
      root.querySelector(".dg-menu").classList.remove("hidden"); return;
    }
    const R = opts.refresh ? ' data-dg="refresh" role="button" tabindex="0" aria-label="Digu: tap to refresh"' : "";
    const on = FR ? FR.friends.filter(x => x.online).length : 0; // friends online, shown on the Friends card
    // Your record: friends tables (from your profile) and games against the computer (on this phone)
    const st = FR?.me?.stats || {}, lr = load(LSTAT, { matches: 0, wins: 0 });
    const games = (st.matches || 0) + lr.matches, wins = (st.wins || 0) + lr.wins, digus = (st.digus || 0) + (lr.digus || 0);
    const ic = p => I(p);
    // 7.3: each game's own record (Bondi is counted on its own since 5.1 on the server, and since 7.3 on this phone)
    const bG = (st.bmatches || 0) + (lr.bmatches || 0), bW = (st.bwins || 0) + (lr.bwins || 0), dG = Math.max(0, games - bG), dW = Math.max(0, wins - bW);
    const rec = (g, w, extra = "") => `<div class="gx-rec" aria-label="Your record"><span><b>${g}</b><small>played</small></span><span><b>${w}</b><small>won</small></span><span><b>${g ? Math.round(100 * w / g) + "%" : "–"}</b><small>win rate</small></span>${extra}</div>`;
    const bSaved = !!(window.Bondi?.saved?.() || load("ss-bondi", null));
    const suit = (s, red) => `<em class="sx-suit${red ? " red" : ""}">${s}</em>`;
    // A friends action drawn as a playing card: suit in the corners, icon in the middle
    const pcard = (a, s, red, icon, t, sub, extra = "") => `<button class="sx-card" data-dg="${a}"><span class="sx-ix">${suit(s, red)}</span>${ic(icon)}<b>${t}</b><small>${sub}</small><span class="sx-ix bot">${suit(s, red)}</span>${extra}</button>`;
    box.innerHTML = `<div class="sx-top">
        <div class="sx-brand"><span class="dm-logo" aria-hidden="true">${LOGO}</span><b${R}>Kaadu</b></div>
        <button class="sx-me"${ME ? ' data-dg="oprofile"' : ' data-dg="ofriends"'} aria-label="${ME ? "Your profile" : "Set up your profile"}">${avSpan(myPic())}</button>
      </div>
      ${(FR?.invites || []).slice(0, 2).map(x => `<div class="dg-inv">${ic('<path d="M4 4h16v16H4z"/><path d="M4 7l8 6 8-6"/>')}<span><b>${esc(x.from)}</b> invited you to a table</span><button class="dg-sbtn go" data-dg="ojoininv" data-code="${x.code}">Join</button></div>`).join("")}
      ${saved ? `<button class="gx-back" data-dg="oresume">${ic('<path d="M8 5l11 7-11 7z"/>')}<span><b>Back to your friends table</b><small>Table ${saved.code}</small></span></button>` : ""}
      <p class="gx-lbl">Choose a game</p>
      <section class="gx-game">
        <div class="gx-head"><span class="gx-fan" aria-hidden="true"><i>${suit("♠")}</i><i>${suit("♥", 1)}</i><i>${suit("♦", 1)}</i></span>
          <span class="gx-t"><b>Digu</b><small>${go ? `Game with bots · round ${D.round}${D.rounds ? ` of ${D.rounds}` : ""}` : "Ten cards each · make 3 · 3 · 4 to win"}</small></span></div>
        <div class="gx-btns"><button class="gx-b fr" data-dg="ofr" data-g="digu">${ic('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.6 6.5-5.6s5.8 2 6.5 5.6"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.5 2 5 5"/>')}<span>With friends</span></button>
          <button class="gx-b bt" data-dg="${go ? "resume" : "new"}">${ic('<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 17h5"/>')}<span>${go ? "Continue with bots" : "With bots"}</span></button></div>
        ${go ? `<button class="gx-new" data-dg="new">New game with bots</button>` : ""}
        ${rec(dG, dW, `<span><b>${digus}</b><small>Digus</small></span>`)}
      </section>
      <section class="gx-game bondi">
        <div class="gx-head"><span class="gx-fan" aria-hidden="true"><i>${suit("♣")}</i><i>${suit("♦", 1)}</i><i>${suit("♠")}</i></span>
          <span class="gx-t"><b>Bondi</b><small>${bSaved ? "Game with bots in progress" : "Follow suit · don't be the last with cards"}</small></span></div>
        <div class="gx-btns"><button class="gx-b fr" data-dg="ofr" data-g="bondi">${ic('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.6 6.5-5.6s5.8 2 6.5 5.6"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.5 2 5 5"/>')}<span>With friends</span></button>
          <button class="gx-b bt" data-dg="bondibots">${ic('<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 17h5"/>')}<span>${bSaved ? "Continue with bots" : "With bots"}</span></button></div>
        ${rec(bG, bW)}
      </section>
      <p class="gx-lbl">Friends</p>
      <div class="gx-links">
        <button class="gx-link" data-dg="ojoin-open"><span class="gx-li">${ic(KEYI)}</span><span class="gx-lt"><b>Have a table code?</b><small>Type the 6 numbers a friend sent you</small></span><span class="gx-lgo" aria-hidden="true">${ic('<path d="M9 6l6 6-6 6"/>')}</span></button>
        <button class="gx-link" data-dg="ofriends"><span class="gx-li">${ic('<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6M16 4.5a4 4 0 0 1 0 7M22 21c-.5-2.6-2-4.4-4-5.3"/>')}</span><span class="gx-lt"><b>My friends</b><small>${ME && FR ? (on ? `<i class="sx-on"></i>${on} online now · ` : "") + "add friends and invite them" : "Add friends and invite them"}</small></span>${badge() ? `<i class="dg-badge">${badge()}</i>` : ""}<span class="gx-lgo" aria-hidden="true">${ic('<path d="M9 6l6 6-6 6"/>')}</span></button>
      </div>
      ${onlineStrip()}
      ${wpAsk() ? `<button class="gx-link gx-ios" data-dg="wpushon"><span class="gx-li">${ic('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0"/>')}</span><span class="gx-lt"><b>Get invite notifications</b><small>Know when a friend invites you to a table</small></span><span class="gx-lgo" aria-hidden="true">${ic('<path d="M9 6l6 6-6 6"/>')}</span></button>` : ""}
      ${opts.iosInstall?.() ? `<button class="gx-link gx-ios" data-dg="iosinstall"><span class="gx-li">${ic('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 6v8M9 9l3-3 3 3M10 18h4"/>')}</span><span class="gx-lt"><b>Install on iPhone</b><small>Put Kaadu on your Home Screen, like an app</small></span><span class="gx-lgo" aria-hidden="true">${ic('<path d="M9 6l6 6-6 6"/>')}</span></button>` : ""}
      <button class="sx-tally" data-dg="score" aria-label="Digu score sheet">
        <span class="sx-tic" aria-hidden="true">${ic('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>')}</span>
        <span class="sx-ttxt"><b>Digu score sheet</b><em>Fill in by hand · real cards</em></span>
        <span class="sx-bgo" aria-hidden="true">${ic('<path d="M9 6l6 6-6 6"/>')}</span>
      </button>
      ${JOBS_CARD ? `<button class="gx-link gx-jobs" data-dg="jobs"><span class="gx-li">${ic('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>')}</span><span class="gx-lt"><b>Dhonthi Job Seeker</b><small>${JOBS?.jobs ? `${JOBS.jobs.length} jobs in Malé` : "Open jobs in Malé"}${JOBS?.jobs?.some(jobTop) ? ` · ${JOBS.jobs.filter(jobTop).length} top matches` : Object.keys(JPIN).length ? ` · ${Object.keys(JPIN).length} pinned` : " · gazette.gov.mv"}</small></span><span class="gx-lgo" aria-hidden="true">${ic('<path d="M9 6l6 6-6 6"/>')}</span></button>` : ""}
      <div class="dm-foot"><button data-dg="lang" class="notr" aria-label="Language">${ic('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>')}<span>${langName()}</span></button><button data-dg="about">${ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>')}<span>About</span></button><button data-dg="leave">${ic('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>Leave</span></button></div>${about()}`;
    root.querySelector(".dg-menu").classList.remove("hidden");
    fitMenuSoon();
  }
  // 3.91: the main page shrinks a little to fit the screen instead of being cut off at the bottom
  // 3.92: the friends table's waiting room too
  function fitMenu() {
    const ob = root?.querySelector(".dg-online>div"); if (ob && !ob.classList.contains("dg-o-lobby")) { ob.style.zoom = ""; ob.style.maxHeight = ""; }
    for (const m of [root?.querySelector(".dg-menu:not(.hidden)>.dg-menubox.dg-howto"), root?.querySelector(".dg-online:not(.hidden)>.dg-o-lobby")]) {
      if (!m || (m.classList.contains("dg-menubox") && !m.querySelector(".dm-foot"))) continue;
      m.style.zoom = ""; m.style.maxHeight = "";
      if (m.querySelector(".gx-game")) { // 8.8: the main page fits the screen: a little smaller if needed, but always the full width (it scrolls only below 80%)
        m.style.removeProperty("max-width"); m.style.width = "";
        if (innerWidth > innerHeight || document.getElementById("game")?.classList.contains("turned")) continue;
        const avail = m.parentElement.clientHeight - 16, need = m.scrollHeight, wide = Math.min(m.getBoundingClientRect().width, m.parentElement.clientWidth - 24);
        if (avail > 0 && need > avail + 1) { const z = Math.max(0.8, Math.floor(avail / need * 1000) / 1000); m.style.zoom = z; m.style.setProperty("max-width", (wide / z) + "px", "important"); m.style.width = (wide / z) + "px"; }
        continue;
      }
      if (innerWidth > innerHeight || document.getElementById("game")?.classList.contains("turned")) continue; // sideways keeps its two columns and scrolls
      const avail = m.parentElement.clientHeight - 16, need = m.scrollHeight;
      if (avail > 0 && need > avail + 1) { const z = Math.max(0.72, Math.floor(avail / need * 1000) / 1000); m.style.zoom = z; if (z > 0.72) m.style.maxHeight = "none"; }
    }
  }
  function fitMenuSoon() { requestAnimationFrame(fitMenu); setTimeout(fitMenu, 250); setTimeout(fitMenu, 900); }
  // The language button shows the other language: ދިވެހި while in English, English while in Dhivehi
  const langName = () => window.Lang?.get() === "dv" ? "English" : "ދިވެހި";
  const LOGO = `<svg viewBox="0 0 48 40"><g transform="translate(24 24)"><g transform="translate(-7 0) rotate(-20)"><rect x="-8" y="-12" width="16" height="23" rx="2.2" fill="#fbf6ea"/><path d="M-4.4-8.4l1.6 2-1.6 2-1.6-2z" fill="#1c2430"/></g><g transform="translate(7 0) rotate(20)"><rect x="-8" y="-12" width="16" height="23" rx="2.2" fill="#fbf6ea"/><path d="M4.4-8.4l1.6 2-1.6 2-1.6-2z" fill="#d02e2e"/></g><g transform="translate(0 -2)"><rect x="-8" y="-12" width="16" height="23" rx="2.2" fill="#fff"/><rect x="-6" y="-10" width="12" height="19" rx="1.2" fill="none" stroke="#e3b24c" stroke-width=".9"/><path d="M0 4.2C-4.6.9-4.4-3.4-2-3.6c1-.1 1.7.6 2 1.4.3-.8 1-1.5 2-1.4 2.4.2 2.6 4.5-2 7.8z" fill="#d02e2e"/></g></g></svg>`;
  // Version details at the foot of the menu (given by the app around the game). Tapping the name "Digu" refreshes.
  const about = () => opts.about ? `<div class="dg-about">${opts.credit ? `<span class="dg-credit">${opts.credit.map(c => c.href ? `<a href="${esc(c.href)}">${esc(c.text)}</a>` : `<b>${esc(c.text)}</b>`).join('<i aria-hidden="true">|</i>')}</span>` : ""}<span>${esc(opts.about())}</span></div>` : ""; // 9.0: the name first, the version under it
  // People online now (friends first), shown in the menu; tap one to see Friends.
  function onlineNow() {
    if (!FR) return [];
    const f = FR.friends.filter(x => x.online).map(x => ({ ...x, friend: true })), p = (FR.people || []).filter(x => x.online);
    return [...f, ...p];
  }
  // Players online now who aren't your friends yet (friends online show inside Friends); tap one to add them
  const onlinePeople = () => FR ? (FR.people || []).filter(x => x.online) : [];
  function onlineStrip() {
    if (!ME || !FR) return "";
    const on = onlinePeople();
    if (!on.length) return "";
    const pic = x => okAv(x.av) ? avSpan(x.av) : `<span class="dg-av dg-ini" style="--c:${SEAT_C[(x.tag || x.name).charCodeAt(0) % 5]}"><em>${initial(x.name)}</em></span>`;
    return `<div class="dg-onl">${on.slice(0, 6).map(x => `<button class="dg-oc" data-dg="oplayers" aria-label="${esc(x.name)}: add as a friend">${pic(x)}<small>${esc(x.name)}</small><i class="dg-inv1">Add</i></button>`).join("")}
      <button class="dg-onn" data-dg="oplayers"><i></i>${on.length} online</button></div>`;
  }
  // Back to the friends table: its waiting room if the match hasn't started
  function toTable() { closeMenu(true); if (ON?.view?.status === "lobby") showOnline("lobby"); else if (ON?.view?.game === "bondi") { bondiShown = true; showBondiTable(ON.view); } }
  function closeMenu(stay) { root.querySelector(".dg-menu").classList.add("hidden"); if (!stay) { paused = false; kick(); syncTurnTimer(); } }


  // ---------- Your photo: pick, crop to a circle, upload ----------
  const PH_OUT = 192; // the saved photo: 192 × 192 pixels
  let crop = null;
  function pickPhoto() {
    if (!ME) { opts.toast?.("Set up your profile first"); return; }
    root.querySelector(".dg-photoin")?.remove();
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.className = "dg-photoin"; inp.hidden = true;
    inp.addEventListener("change", () => { const f = inp.files && inp.files[0]; inp.remove(); if (f) openCrop(f); });
    root.append(inp); inp.click();
  }
  function openCrop(file, forId = null, forName = "") {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      cropClose();
      const box = document.createElement("div"); box.className = "dg-crop"; box.setAttribute("role", "dialog");
      box.innerHTML = `<div class="dc-box"><b class="dc-t">${forId ? `Photo for ${esc(forName)}` : "Move and zoom your photo"}</b>
        <div class="dc-view"><canvas width="560" height="560"></canvas><i class="dc-ring" aria-hidden="true"></i></div>
        <input class="dc-zoom" type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom">
        <div class="dc-acts"><button class="dg-sbtn" data-dg="ocropx">Cancel</button><button class="btn dg-mbtn" data-dg="ocropsave"><b>Save photo</b></button></div></div>`;
      root.append(box);
      const cv = box.querySelector("canvas"), V = cv.width, base = Math.max(V / img.width, V / img.height);
      crop = { img, url, cv, box, z: 1, x: 0, y: 0, base, ptrs: new Map(), pinch: null, forId, forName };
      const draw = () => {
        const c = cv.getContext("2d"), s = crop.base * crop.z, w = img.width * s, h = img.height * s;
        const mx = Math.max(0, (w - V) / 2), my = Math.max(0, (h - V) / 2);
        crop.x = Math.max(-mx, Math.min(mx, crop.x)); crop.y = Math.max(-my, Math.min(my, crop.y)); // the photo always fills the circle
        c.fillStyle = "#1b1d20"; c.fillRect(0, 0, V, V);
        c.drawImage(img, (V - w) / 2 + crop.x, (V - h) / 2 + crop.y, w, h);
      };
      crop.draw = draw; draw();
      const zoom = box.querySelector(".dc-zoom"); zoom.oninput = () => { crop.z = +zoom.value; draw(); };
      const k = () => V / cv.getBoundingClientRect().width; // screen pixels to canvas pixels
      cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); crop.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
      cv.addEventListener("pointermove", e => {
        const was = crop.ptrs.get(e.pointerId); if (!was) return;
        const now = { x: e.clientX, y: e.clientY }; crop.ptrs.set(e.pointerId, now);
        if (crop.ptrs.size === 2) { // pinch to zoom
          const [a, b2] = [...crop.ptrs.values()], d = Math.hypot(a.x - b2.x, a.y - b2.y);
          if (crop.pinch) { crop.z = Math.max(1, Math.min(4, crop.z * d / crop.pinch)); zoom.value = String(crop.z); }
          crop.pinch = d; draw(); return;
        }
        crop.x += (now.x - was.x) * k(); crop.y += (now.y - was.y) * k(); draw();
      });
      const up = e => { crop?.ptrs.delete(e.pointerId); if (crop && crop.ptrs.size < 2) crop.pinch = null; };
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("wheel", e => { e.preventDefault(); crop.z = Math.max(1, Math.min(4, crop.z * (e.deltaY < 0 ? 1.08 : 0.92))); zoom.value = String(crop.z); draw(); }, { passive: false });
    };
    img.onerror = () => { URL.revokeObjectURL(url); opts.toast?.("That picture couldn't be opened"); };
    img.src = url;
  }
  function cropClose() { if (!crop) return; URL.revokeObjectURL(crop.url); crop.box.remove(); crop = null; }
  async function cropSave(btn) {
    if (!crop) return;
    const out = document.createElement("canvas"); out.width = out.height = PH_OUT;
    out.getContext("2d").drawImage(crop.cv, 0, 0, PH_OUT, PH_OUT);
    let q = 0.86, img = out.toDataURL("image/jpeg", q);
    while (img.length > 70000 && q > 0.4) { q -= 0.12; img = out.toDataURL("image/jpeg", q); }
    btn.disabled = true;
    if (crop.forId && crop.forId.startsWith("bot:")) { // 8.4: the owner sets a bot's photo
      try { const j = await api("abot", { ...meArgs(), id: crop.forId.slice(4), do: "photo", img }); setBots(j.bots); ADM.bots = j.bots; opts.toast?.(`Photo saved for ${crop.forName}`); cropClose(); drawAdmin(); }
      catch (e) { opts.toast?.(e.message); btn.disabled = false; }
      return;
    }
    if (crop.forId) { // the owner sets another player's photo
      try { await api("aplayer", { ...meArgs(), id: crop.forId, do: "photo", img }); opts.toast?.(`Photo saved for ${crop.forName}`); cropClose(); showAdmin(); }
      catch (e) { opts.toast?.(e.message); btn.disabled = false; }
      return;
    }
    try { const j = await api("photo", { img, ...meArgs() }); store("ss-digu-photo", j.photo); store("ss-digu-photo-data", img); cropClose(); opts.toast?.("Photo saved"); showOnline("profile"); refreshFriends(); }
    catch (e) { opts.toast?.(e.message); btn.disabled = false; }
  }

  // ---------- Profile and friends ----------
  // A guest profile: id + private key on this phone, a name and a friend code others type to add you.
  const MKEY = "ss-digu-me", LSTAT = "ss-digu-local";
  let fillBots = false; // host's choice: the computer plays empty seats. 3.92: off at every new table, so friends get the seats
  let ME = load(MKEY, null), FR = null, frT = null, backTo = "menu", s_after = "";
  const meArgs = () => ME ? { pid: ME.pid, pkey: ME.pkey } : {};
  // 9.9: Web Push invite notifications (the iPhone Home Screen app, browsers); the Android app has its own
  const wpOK = () => !opts.noWebPush && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const wpAsk = () => { try { return wpOK() && !!ME && Notification.permission === "default"; } catch { return false; } };
  let wpSent = false;
  async function wpSub(ask) {
    if (!wpOK() || !ME) return false;
    if (ask && Notification.permission === "default") await Notification.requestPermission();
    if (Notification.permission !== "granted") return false;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await api("vapid"), raw = atob(key.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((key.length + 3) % 4));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
    }
    await api("wpush", { ...meArgs(), sub: sub.toJSON() }); wpSent = true;
    return true;
  }
  async function ensureProfile(name) {
    name = clean(name); if (!name) return null;
    if (ME && ME.name === name) return ME;
    try {
      const j = await api("profile", { name, av: myAv(), ...meArgs() });
      ME = { pid: j.pid, pkey: j.pkey || ME?.pkey, tag: j.tag, name: j.name }; store(MKEY, ME); store(NKEY, name);
    } catch (e) { if (/profile wasn't found/.test(e.message)) { ME = null; store(MKEY, null); return ensureProfile(name); } throw e; }
    return ME;
  }
  async function refreshFriends(a = "me", extra = {}) {
    if (!ME) return null;
    try { FR = await api(a, { ...meArgs(), people: 1, ...extra }); ME.name = FR.me.name; ME.tag = FR.me.tag; store(MKEY, ME); if ("photo" in FR.me) store("ss-digu-photo", FR.me.photo || null);
      const here = ON?.code || load(OKEY, null)?.code; if (here) FR.invites = FR.invites.filter(x => x.code !== here); } // no invite to the table you're already at
    catch (e) { if (/profile wasn't found/.test(e.message)) { ME = null; store(MKEY, null); } if (a !== "me") opts.toast?.(e.message); return null; }
    const typing = root?.querySelector(".dg-online input:focus");
    if (onScreen === "friends" && !typing) showOnline("friends");
    if (root && !root.querySelector(".dg-menu").classList.contains("hidden") && !onScreen) openMenu(); // the main page shows the new record
    if (onScreen === "profile" && !typing) showOnline("profile");
    if (onScreen === "solo") showOnline("solo");
    inviteAlert();
    const m = root?.querySelector(".dg-menu"); if (m && !m.classList.contains("hidden") && !ON) openMenu();
    return FR;
  }
  // Every 10 s while the app is open (25 s in the background): fresh friends and invites. A name typed while the phone was offline
  // (or when the server didn't answer) has no profile yet: keep trying to make it, so friends can find you.
  function friendsTick() {
    clearTimeout(frT); frT = null; if (!root?.isConnected || root.offsetParent === null) return;
    if (!ME) {
      const n = load(NKEY, ""); if (!n || !opts.sb) return;
      ensureProfile(n).then(m => { if (m) refreshFriends(); }).catch(() => {});
      frT = setTimeout(friendsTick, 25000); return;
    }
    if (!wpSent) { wpSent = true; try { if (wpOK() && Notification.permission === "granted") wpSub(false).catch(() => { wpSent = false; }); } catch {} }
    refreshFriends(); frT = setTimeout(friendsTick, document.hidden ? 25000 : 10000); } // 3.92: invites show up within about 10 s
  const ago = t => { const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 60 ? `Seen ${Math.max(1, m)} min ago` : m < 1440 ? `Seen ${Math.round(m / 60)} h ago` : `Seen ${Math.round(m / 1440)} d ago`; };
  const badge = () => FR ? FR.requests.length + FR.invites.length : 0;
  // Games against bot on this phone: a match counts when it ends or when you leave it part-way (as not won); Digu calls count as they happen
  function localRecord(win, bondi) { const r = load(LSTAT, { matches: 0, wins: 0 }); r.matches++; if (win) r.wins++; if (bondi) { r.bmatches = (r.bmatches || 0) + 1; if (win) r.bwins = (r.bwins || 0) + 1; } store(LSTAT, r); } // 7.3: Bondi also counted on its own
  function localDigu() { const r = load(LSTAT, { matches: 0, wins: 0 }); r.digus = (r.digus || 0) + 1; store(LSTAT, r); }
  let frTab = "", frQuery = "";
  function filterPlayers() {
    const q = frQuery.trim().toLowerCase();
    root.querySelectorAll(".df-pane .dg-frow[data-name]").forEach(r => r.classList.toggle("hidden", !!q && !r.dataset.name.includes(q)));
  }
  function personRow(f, btns, sub) {
    const dot = f.online ? '<span class="dg-on"></span>' : "";
    const pic = okAv(f.av) ? avSpan(f.av).replace(/<\/span>$/, dot + "</span>") : `<span class="dg-av dg-ini" style="--c:${SEAT_C[(f.tag || f.name).charCodeAt(0) % 5]}"><em>${initial(f.name)}</em>${dot}</span>`;
    return `<div class="dg-frow">${pic}
      <span class="dg-fwho"><b>${esc(f.name)}</b><small class="${f.online ? "on" : ""}">${sub ?? (f.online ? "Online now" : f.seen ? ago(f.seen) : "")}</small></span>${btns}</div>`;
  }
  // ---------- Online friends table ----------
  // The table lives on the Digu server (Supabase function "digu"); this phone keeps only its seat key.
  const OKEY = "ss-digu-online", NKEY = "ss-digu-name";
  async function api(a, extra = {}, ms = 12000) {
    const sb = opts.sb; if (!sb) throw new Error("Online play isn't available here");
    let r;
    // never wait forever: a request that hangs on a weak connection would block every move after it
    const ac = typeof AbortController === "function" ? new AbortController() : null, tm = ac && setTimeout(() => ac.abort(), ms);
    try { r = await fetch(sb.url + "/functions/v1/digu", { method: "POST", headers: { "content-type": "application/json", apikey: sb.key }, body: JSON.stringify({ a, ...extra }), signal: ac?.signal }); }
    catch { clearTimeout(tm); const e = new Error(ac?.signal.aborted ? "The server didn't answer, try again" : "No internet — check your connection"); e.net = true; throw e; } // 5.7 net: the request never got an answer (the connection, not the server)
    const j = await r.json().catch(() => ({ error: "The server didn't answer, try again", net: true })); // 4.9: the time limit covers the answer arriving too
    clearTimeout(tm);
    if (j.net) { const e = new Error(j.error); e.net = true; throw e; }
    if (!r.ok || j.error) { const e = new Error(j.error || "Something went wrong"); e.srv = true; e.gone = /closed|not at this table|No table/.test(j.error || ""); throw e; }
    return j;
  }
  const seatArgs = () => ({ code: ON.code, key: ON.key });
  // 5.7: mobile connections drop for a few seconds now and then. A move that got no answer is tried again quietly
  // (twice), with a small "Reconnecting…" note, instead of an error. If the first try did reach the server, the retry is
  // refused ("not your turn" and so on): then the table just catches up, with no error shown.
  async function act(a, extra = {}) {
    if (!ON) return;
    if (busy) { if (["draw", "throw", "digu"].includes(a)) queued = { a, extra }; return; } // 11.6: a move tapped while the last one is still on its way is made right after it
    busy = true; busyAt = Date.now();
    let tries = 0;
    try {
      for (;;) {
        try { const j = await api(a, { ...seatArgs(), ...extra }, tries ? 7000 : 12000); netNote(false); if (j.view) applyView(j.view); return; }
        catch (e) {
          if (e.gone) { dropTable(e.message); return; }
          if (e.net && tries < 2 && ON) { tries++; netNote(true); busyAt = Date.now(); await new Promise(r => setTimeout(r, 900 * tries)); continue; }
          if (tries && !e.net) { netNote(false); setTimeout(poll, 50); return; } // the first try went through after all
          if (e.net) { netNote(true); setTimeout(poll, 50); return; } // still no connection: the watchdog and polling carry on when it's back
          opts.toast?.(e.message); setTimeout(poll, 50); return; // out of step (say the turn timed out): catch up at once
        }
      }
    } finally {
      busy = false;
      const q = queued; queued = null;
      if (q && ON && D && !D.over && D.turn === 0 && (q.a === "draw" ? D.phase === "draw" : D.phase === "throw" && D.hands[0].includes(q.extra.card))) act(q.a, q.extra);
    }
  }
  // A small note while the connection is down; it goes when the server answers again
  let netBad = 0;
  function netNote(on) {
    const el = root?.querySelector(".dg-netnote");
    if (!on) { netBad = 0; el?.remove(); return; }
    netBad = Date.now(); if (el || !root) return;
    const n = document.createElement("div"); n.className = "dg-netnote"; n.setAttribute("role", "status");
    n.innerHTML = `<i></i><span>Weak connection — reconnecting…</span>`; root.append(n);
  }
  // ---------- Table chat ----------
  // Messages travel in every view; a bubble shows over whoever just spoke, and the chat button counts what you haven't read.
  const BUB_MS = 4500;
  let bubbles = {}, bubT = null, chatIsOpen = false;
  const chatList = () => ON?.view?.chat || [];
  const unread = () => chatList().filter(m => m.i > (ON?.seen ?? 0) && m.p !== ON.view.you).length;
  const chatBtn = cls => { const u = unread(); return `<button class="${cls}${u ? " unread" : ""}" data-dg="chat" aria-label="Table chat${u ? `, ${u} new` : ""}">${I('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/>')}<span>Chat</span>${u ? `<i class="dg-badge">${u > 9 ? "9+" : u}</i>` : ""}</button>`; };
  function markRead() {
    const l = chatList(); if (!ON || !l.length) return;
    ON.seen = l[l.length - 1].i; const t = load(OKEY, null); if (t && t.code === ON.code) store(OKEY, { ...t, seen: ON.seen });
  }
  // Emoji: tap the smiley at a friends table, pick one, and it pops up over your seat on everyone's screen
  const EMOJI = ["👍", "😄", "😂", "😮", "😢", "😡", "👏", "🔥", "🙏", "💛", "😎", "🤔"]; // 4.8: the same emoji on the table button, in the chat and on its keyboard
  function emoTray(on) {
    const tr = root.querySelector(".dg-emotray"); if (!tr) return;
    const show = on == null ? tr.classList.contains("hidden") : on;
    tr.classList.toggle("hidden", !show || !ON);
  }
  // A message bubble under a player's seat on the Bondi table (the Digu table draws its own)
  function popSay(r, m) {
    const bd = root.querySelector(".bd-screen:not(.hidden)"); if (!bd) return;
    const a = [...bd.querySelectorAll(`[data-r="${r}"]`)].filter(x => x.offsetParent)[0]; if (!a) return;
    const pic = a.querySelector(".dg-av") || a; // 5.1: beside the sender's picture, never over the cards on the table
    let x = 0, y = pic.offsetHeight / 2;
    for (let n = pic; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    root.querySelectorAll(`.dg-say[data-r="${r}"]`).forEach(e => e.remove());
    const s = document.createElement("span"); s.className = "dg-say side"; s.dataset.r = r; s.setAttribute("aria-hidden", "true");
    const b = document.createElement("b"); b.textContent = String(m.name || "").replace(" (left)", "") + (m.to != null ? " · 🔒 private" : ""); s.append(b, document.createTextNode(m.t));
    const W = root.clientWidth, right = x + pic.offsetWidth / 2 < W / 2;
    s.classList.add(right ? "r" : "l"); s.style.top = y + "px";
    if (right) { s.style.left = x + pic.offsetWidth + 8 + "px"; s.style.maxWidth = Math.max(120, Math.min(200, W - x - pic.offsetWidth - 16)) + "px"; }
    else { s.style.right = W - x + 8 + "px"; s.style.left = "auto"; s.style.maxWidth = Math.max(120, Math.min(200, x - 16)) + "px"; }
    root.append(s);
    setTimeout(() => s.remove(), BUB_MS);
  }
  function popEmoji(r, e) {
    const bd = root.querySelector(".bd-screen:not(.hidden)");
    const seats = [...(bd || root.querySelector(".dg-table") || root).querySelectorAll(`[data-r="${r}"]`)].filter(x => x.offsetParent);
    const a = seats[0]; if (!a) return;
    let x = a.offsetWidth / 2, y = 0;
    for (let n = a; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    const s = document.createElement("span"); s.className = "dg-emo"; s.textContent = e; s.setAttribute("aria-hidden", "true");
    s.style.left = x + "px"; s.style.top = y + "px"; root.append(s);
    setTimeout(() => s.remove(), 2600);
  }
  function chatIn(v) {
    const l = v.chat || [], last = l.length ? l[l.length - 1].i : 0;
    if (ON.lastI == null) { ON.lastI = last; if (ON.seen == null) ON.seen = last; return; } // what was said before you arrived counts as read
    const fresh = l.filter(m => m.i > ON.lastI); ON.lastI = Math.max(ON.lastI, last);
    if (!fresh.length) return;
    const now = Date.now();
    fresh.forEach(m => { const r = (m.p - v.you + v.n) % v.n; if (EMOJI.includes(m.t)) setTimeout(() => popEmoji(r, m.t), 30); else { bubbles[r] = { t: m.t, until: now + BUB_MS }; if (r && !chatIsOpen && root.querySelector(".bd-screen:not(.hidden)")) setTimeout(() => popSay(r, m), 30); } }); // 3.92: Bondi shows messages on the table too
    clearTimeout(bubT); bubT = setTimeout(() => { bubbles = {}; if (ON?.view?.status === "play") render(); }, BUB_MS + 50);
    if (chatIsOpen) { markRead(); drawChat(); }
    else if (fresh.some(m => m.p !== v.you)) buzzSoft();
  }
  function buzzSoft() { if (!alertOn) return; try { const A = phone(); if (A?.vibrate) A.vibrate(25); else navigator.vibrate?.(25); } catch {} }
  const bubble = r => { const b = bubbles[r]; return b && b.until > Date.now() ? `<span class="dg-bub${r === 0 ? " me" : ""}"><b>${r === 0 ? "You" : esc(nm(r).replace(" (left)", ""))}</b><span class="notr">${esc(b.t)}</span></span>` : ""; };
  function drawChat() {
    const box = root.querySelector(".dg-clist"); if (!box || !ON?.view) return;
    const v = ON.view, l = chatList();
    const pic = p => { const x = v.seats[p]; return x && okAv(x.av) ? avSpan(x.av) : `<span class="dg-av dg-ini" style="--c:${SEAT_C[p % 5]}"><em>${initial(x?.name || "?")}</em></span>`; };
    const people = v.seats.map((x, p) => x && !x.bot ? p : -1).filter(p => p >= 0);
    root.querySelector(".dc-faces").innerHTML = people.slice(0, 4).map(pic).join("");
    root.querySelector(".dg-csub").textContent = `Table ${ON.code} · ${people.length} ${people.length === 1 ? "person" : "people"}`;
    let prev = null;
    box.innerHTML = l.length ? l.map(m => {
      const mine = m.p === v.you, same = prev && prev.p === m.p && prev.name === m.name; prev = m;
      const pv = m.to != null, tag = pv ? `<small class="dc-pv">🔒 ${mine ? "To " + esc(m.tn || nm((m.to - v.you + v.n) % v.n)) : esc(m.name) + " · private"}</small>` : "";
      return `<div class="dg-cm${mine ? " me" : ""}${same && !pv ? " same" : ""}${pv ? " pv" : ""}">${mine ? "" : same && !pv ? '<i class="dc-sp"></i>' : pic(m.p)}<div class="dc-b">${pv ? tag : mine || same ? "" : `<small>${esc(m.name)}</small>`}<span class="notr">${esc(m.t)}</span></div></div>`;
    }).join("") : `<div class="dg-cempty"><b>Say hi to the table 👋</b><small>Only people at this table see these messages.</small></div>`;
    box.scrollTop = box.scrollHeight;
  }
  // 3.97: the chat's own keyboard (English and Dhivehi), so the phone's keyboard never opens over the game
  const KB = {
    en: ["qwertyuiop", "asdfghjkl", "⇧zxcvbnm⌫"],
    EN: ["QWERTYUIOP", "ASDFGHJKL", "⇧ZXCVBNM⌫"],
    dv: ["ްއެރތޔުިޮޕ", "ަސދފގހޖކލ", "⇧ޒޗވބނމ⌫"],
    DV: ["ޤޢޭޜޓޠޫީޯ", "ާށޑޣޙޛޚޅ", "⇧ޡޘޝޥޞޏޟ⌫"],
    num: ["1234567890", "-/:;()&@\"", "#+=.,?!'⌫"],

    emo: (l => [l.slice(0, 8), l.slice(8, 16), [...l.slice(16, 23), "⌫"]])([...EMOJI, "🤣", "😅", "😍", "😜", "🥳", "😭", "💪", "👌", "👎", "💯", "😊"]),
  };
  let kbMode = load("ss-digu-kb", null) || (document.documentElement.classList.contains("lang-dv") ? "dv" : "en"), kbShift = false, kbNum = false, kbEmo = false;
  const phoneKb = () => load("ss-digu-phonekb", false);
  function drawKb() {
    const box = root.querySelector(".dg-kb"), inp = root.querySelector(".dg-cin"); if (!box || !inp) return;
    inp.inputMode = phoneKb() ? "text" : "none";
    inp.readOnly = !phoneKb(); // 4.8: the phone's own keyboard can never pop up over the game (some phones open it even with inputmode none)
    inp.placeholder = phoneKb() ? "Message the table" : "Type with the keys below";
    box.classList.toggle("hidden", phoneKb());
    if (phoneKb()) return;
    const set = kbEmo ? KB.emo : kbNum ? KB.num : KB[kbShift ? kbMode.toUpperCase() : kbMode];
    const key = (k, cls = "", label = k) => `<button type="button" tabindex="-1" class="dk-k${cls}" data-dg="ck" data-k="${esc(k)}">${label}</button>`;
    const rows = set.map(r => `<div class="dk-row${kbEmo ? " dk-emo" : ""}">${(Array.isArray(r) ? r : [...r]).map(ch => ch === "⇧" ? key("shift", " dk-wide" + (kbShift ? " on" : ""), "⇧") : ch === "⌫" ? key("back", " dk-wide", "⌫") : key(ch, /[\u0780-\u07BF]/.test(ch) ? " dk-dv" : "", /[\u07A6-\u07B0]/.test(ch) ? "◌" + ch : esc(ch))).join("")}</div>`);
    rows.push(`<div class="dk-row">${key("num", " dk-wide dk-sm", kbNum || kbEmo ? "ABC" : "123")}${key("emo", " dk-wide dk-sm dk-emok", "😊")}${key("lang", " dk-wide dk-sm", kbMode === "dv" ? "EN" : "ދިވެހި")}${key("space", " dk-space", kbMode === "dv" ? "ޖާގަ" : "space")}${key("phone", " dk-wide dk-sm", "⌨")}${key("send", " dk-wide dk-send", "↵")}</div>`);
    box.innerHTML = rows.join("");
    box.dir = "ltr";
  }
  function kbKey(k) {
    const inp = root.querySelector(".dg-cin"); if (!inp) return;
    const put = t => {
      const v = inp.value, on = document.activeElement === inp, a = on ? inp.selectionStart ?? v.length : v.length, z = on ? inp.selectionEnd ?? a : a;
      if (t === null) { if (a === z && a === 0) return; const from = a === z ? a - [...v.slice(0, a)].pop().length : a; inp.value = v.slice(0, from) + v.slice(z); if (on) inp.setSelectionRange(from, from); return; }
      if ((v.length - (z - a)) + t.length > 120) return;
      inp.value = v.slice(0, a) + t + v.slice(z); const at = a + t.length; if (on) inp.setSelectionRange(at, at);
    };
    if (k === "shift") { kbShift = !kbShift; drawKb(); return; }
    if (k === "num") { kbNum = kbEmo ? false : !kbNum; kbEmo = false; kbShift = false; drawKb(); return; }
    if (k === "emo") { kbEmo = !kbEmo; kbNum = false; kbShift = false; drawKb(); return; }
    if (k === "lang") { kbMode = kbMode === "dv" ? "en" : "dv"; kbShift = false; kbNum = false; kbEmo = false; store("ss-digu-kb", kbMode); drawKb(); return; }
    if (k === "phone") { store("ss-digu-phonekb", true); drawKb(); inp.focus(); opts.toast?.("Phone keyboard on. Close and open the chat again to get this keyboard back"); return; }
    if (k === "send") { chatSend(inp.value, inp); return; }
    if (k === "back") { put(null); return; }
    if (k === "space") { put(" "); return; }
    put(k); if (kbShift) { kbShift = false; drawKb(); }
  }
  function chatOpen(on) {
    chatIsOpen = !!on && !!ON;
    if (chatIsOpen) { if (phoneKb()) store("ss-digu-phonekb", false); drawKb(); }
    root.querySelector(".dg-chat").classList.toggle("hidden", !chatIsOpen);
    if (chatIsOpen) { markRead(); drawChat(); }
    if (!ON) return;
    if (ON.view?.status === "lobby") { if (onScreen === "lobby") showOnline("lobby"); } else render();
  }
  async function chatSend(text, inp) {
    text = String(text || "").trim(); if (!text || !ON) return;
    if (inp) inp.value = "";
    try { const j = await api("chat", { ...seatArgs(), text }); if (j.view && ON) applyView(j.view); }
    catch (e) { if (inp && !inp.value) inp.value = text; opts.toast?.(e.message); }
  }
  // Turn the server's view (seats numbered round the table) into the same shape the phone game draws, with you at seat 0.
  function fromView(v) {
    const n = v.n, me = v.you, abs = r => (r + me) % n, rel = a => (a - me + n) % n;
    const seats = Array.from({ length: n }, (_, r) => v.seats[abs(r)]);
    const d = { online: true, n, round: v.round, rounds: v.rounds, abs: seats.map((_, r) => abs(r)),
      names: seats.map(x => x?.name || ""), avs: seats.map(x => x?.av ?? null), lks: seats.map(x => x?.lk ?? null), bot: seats.map(x => !!x?.bot), away: seats.map(x => !!x && !x.online),
      hands: seats.map((x, r) => r === 0 ? v.hand.slice() : Array(x?.count || 0).fill(-1)),
      disc: v.top != null ? [v.top] : [], discN: v.discN ?? (v.top != null ? 1 : 0), stock: Array(v.stock).fill(-1), turn: rel(v.turn), order: Array.isArray(v.order) && v.order.length === n ? v.order.map(rel) : null, nearMe: !!v.nearMe, pen: Array.isArray(v.pen) ? seats.map((_, r) => v.pen[abs(r)] ?? 0) : null, hist: Array.isArray(v.hist) ? v.hist.map(row => row ? seats.map((_, r) => row[abs(r)] ?? 0) : null) : null, told: Array.isArray(v.told) ? seats.map((_, r) => !!v.told[abs(r)]) : null, phase: v.phase, took: v.took,
      ind: seats.map((_, r) => v.score[abs(r)] ?? 0), awayIn: v.awayIn, deadline: v.awayIn != null ? Date.now() + v.awayIn : 0, over: null, msg: "" };
    if (v.over) {
      const o = v.over, rows = Array.from({ length: n }, (_, r) => o.rows.find(x => x.p === abs(r))).map((x, r) => ({ ...x, p: r }));
      d.over = { w: o.w >= 0 ? rel(o.w) : -1, rows, final: o.final, flush: !!o.flush, deltaRel: rows.map((_, r) => o.delta[abs(r)] ?? 0) };
    }
    // What happened, said from your side of the table
    const myName = v.seats[me]?.name || "";
    let m = v.msg || "";
    if (myName && m.startsWith(myName + " ")) m = "You " + m.slice(myName.length + 1).replace(/^starts/, "start").replace(/^is away/, "were away").replace(/^is one card/, "are one card").replace(/^ran out/, "ran out").replace(/^has /, "have ");
    if (d.turn === 0 && v.phase === "draw" && !v.over) m = (m && !/^You /.test(m) ? m + " — " : "") + "your turn: take a card";
    if (d.turn === 0 && v.phase === "throw") m = d.hands[0].length && diguThrow(d.hands[0], d.took) != null ? "You can call Digu! Pick the card to throw, then tap Digu" : "Throw a card: tap it twice, or push it up";
    d.msg = m;
    return d;
  }
  function applyView(v) {
    if (ON.view && v.v < ON.v) return; // an older answer arriving late
    const prev = ON.view; ON.view = v; ON.v = v.v;
    if (prev && v.status === "play" && prev.round === v.round && !prev.over && v.turn === v.you && v.phase === "throw" && prev.hand?.length === v.hand.length - 1) {
      const got = v.hand.find(c => !prev.hand.includes(c));
      if (got != null && got !== fresh1) { fresh1 = got; popId = got; if (v.took !== got) opts.toast?.(`You took ${name(got)} from the pack`); }
    }
    chatIn(v);
    if (chatIsOpen) drawChat();
    if (v.status === "lobby") {
      if (prev && prev.status !== "lobby") { if (window.Bondi?.isOnline?.()) window.Bondi.closeOnline(); bondiShown = false; root.querySelector(".dg-over")?.classList.add("hidden"); invited.clear(); fillBots = false; } // the host took the table back to the waiting room
      if (!/^(friends|profile|setup)$/.test(onScreen)) showOnline("lobby"); return;
    }
    if (/^(lobby|wait|friends|profile|setup)$/.test(onScreen || "")) hideOnline();
    if (v.game === "bondi") { if (v.b?.over?.final && !(prev?.b?.over?.final && prev.round === v.round)) setTimeout(() => refreshFriends(), 2500); showBondiTable(v); return; } // 5.1: the server has just counted the match
    const wasMine = prev && prev.status === "play" && prev.turn === prev.you && prev.phase !== "over";
    const top0 = prev?.top;
    D = fromView(v);
    if (v.status === "play" && v.round && (!prev || prev.round !== v.round || prev.status !== "play")) dealFx = true; // 5.9: show the deal
    if (v.over?.final && !(prev?.over?.final && prev.round === v.round)) setTimeout(() => refreshFriends(), 2500); // the server has just counted the match
    if (v.top != null && v.top !== top0) popId = v.top;
    if (sel != null && !D.hands[0].includes(sel)) sel = null;
    render();
    if (v.status === "play" && v.turn === v.you && v.phase !== "over" && !wasMine && !v.over) yourTurn();
  }
  async function poll() {
    clearTimeout(pollT); pollT = null; lastPoll = Date.now();
    if (!ON || !root?.isConnected || root.offsetParent === null) return;
    if (!busy && document.visibilityState !== "hidden") {
      polling = true;
      try { const j = await api("state", seatArgs(), 6000); /* the next look tries again soon */ pollFails = 0; if (netBad) netNote(false); if (ON && !busy && j.view && (j.view.v > ON.v || !ON.view || j.view.awayIn != null)) applyView(j.view); }
      catch (e) { if (e.gone) { polling = false; dropTable(e.message); return; } if (e.net && ++pollFails >= 2) netNote(true); if (!e.net && !e.srv) opts.report?.(e, "table update"); } // 10.5: a bug drawing the table is reported
      finally { polling = false; }
    }
    if (ON && !pollT) pollT = setTimeout(poll, onScreen === "lobby" ? 1500 : 1100);
  }
  // 8.4: the latest bots from the server (names, faces, photos), for games against bots
  setTimeout(() => { api("bots", {}, 8000).then(j => setBots(j.bots)).catch(() => {}); }, 1500);
  // 4.9: a watchdog. If the table stopped updating (a request that never finished, the screen hidden for a moment)
  // or the computer players stopped, start them again. Nothing waits forever.
  // 7.8: the "isn't connected" line counts down every second, like the ring
  const awaySecs = dl => Math.max(0, Math.ceil(((dl || Date.now()) - Date.now()) / 1000));
  let awayLast = ""; setInterval(() => { const w = root?.querySelector(".dg-wait"); if (ON && D?.online && w && D.away?.[D.turn] && !D.over && D.turn !== 0) { const t = `${D.names[D.turn]} isn't connected · played for them in ${awaySecs(D.deadline)}s`; if (t !== awayLast) { awayLast = t; w.textContent = t; } } else awayLast = ""; }, 500);
  setInterval(() => {
    try {
      const now = Date.now();
      if (busy && busyAt && now - busyAt > 20000) busy = false;
      if (dealing && dealUntil && now > dealUntil + 1500) endDeal(); // 6.9: a deal that never finished: show the hand
      if (drag && now - drag.tm > 4000 && !drag.moving) { drag = null; if (handHeld) { handHeld = false; render(); } } // a touch the phone lost
      if (!root?.isConnected || root.offsetParent === null || document.visibilityState === "hidden") return;
      if (ON) { if (!pollT && !polling && now - lastPoll > 4000) poll(); return; }
      if (D && !paused && !timer && !D.over && D.turn !== 0 && !root.querySelector(".bd-screen:not(.hidden)") && root.querySelector(".dg-menu")?.classList.contains("hidden")) kick();
    } catch {}
  }, 2500);
  function enterTable(j) {
    ON = { code: j.code, seat: j.seat, key: j.key, v: -1, view: null, seen: j.seen ?? null, lastI: null };
    store(OKEY, { code: j.code, seat: j.seat, key: j.key, ...(j.seen != null ? { seen: j.seen } : {}) });
    bubbles = {};
    if (!localD && D && !D.online) localD = D;
    paused = true; clearTimeout(timer); timer = null;
    root.querySelector(".dg-menu").classList.add("hidden");
    applyView(j.view); poll();
  }
  function dropTable(why) {
    if (window.Bondi?.isOnline?.()) window.Bondi.closeOnline(); bondiShown = false;
    clearTimeout(pollT); pollT = null; chatOpen(false); netNote(false); ON = null; store(OKEY, null); hideOnline(); bubbles = {};
    D = localD || D; if (D?.online) { D = null; newGame(); fresh = true; } localD = null;
    if (why) opts.toast?.(why);
    render(); openMenu();
  }
  async function resumeTable() {
    const t = load(OKEY, null); if (!t) return;
    showOnline("wait");
    // a passing hiccup (slow connection, a busy moment) must not lose your seat: try a few times, and forget the table only if it has closed
    for (let i = 0; i < 3; i++) {
      try { const j = await api("state", { code: t.code, key: t.key }); enterTable({ ...t, view: j.view }); return; }
      catch (e) {
        if (e.gone) { hideOnline(); store(OKEY, null); opts.toast?.("That table has closed"); openMenu(); return; }
        if (i === 2) { hideOnline(); opts.toast?.("Couldn't reach your table — tap Back to table to try again"); openMenu(); return; }
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }
  // Sheets: create a table, join with a code, the lobby
  const KEYI = '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 21 2M16 7l3 3M19 4l2 2"/>';
  function showOnline(kind) {
    onScreen = kind; fitMenuSoon();
    const el = root.querySelector(".dg-online"), box = el.firstElementChild;
    el.classList.remove("hidden"); box.className = "dg-howto dg-obox dg-o-" + kind + (kind === "solo" ? " dg-o-lobby" : "");
    const name = esc(ME?.name || load(NKEY, ""));
    const nameField = `<label class="dg-field"><span>Your name</span><input class="dg-name" maxlength="12" autocomplete="nickname" placeholder="Name your friends will see" value="${name}"></label>`;
    // Create and Join use the saved name: "Playing as …" with a Change link, not a box to fill in again
    const asName = name ? `<p class="dg-as">Playing as <b>${name}</b><button class="dg-link" data-dg="oprofile">Change</button></p>` : nameField;
    if (kind === "wait") { box.innerHTML = `<small class="dg-kick">Friends table</small><h3>Connecting…</h3>`; return; }
    const backBtn = `<button class="dg-x" data-dg="oback" aria-label="Back">${I('<path d="M15 18l-6-6 6-6"/>')}</button>`;
    if (kind === "welcome") { // first open: ask for a name before anything else
      box.innerHTML = `<small class="dg-kick">Welcome to Kaadu</small><h3>Pick your picture and name</h3>
        ${avPicker()}${nameField.replace('placeholder="Name your friends will see"', 'placeholder="Your name" enterkeyhint="go"')}<p class="dg-note">${I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>')}<span>Friends you play with see this name. Your profile stays on this phone: no email or password.</span></p>
        <button class="btn dg-mbtn" data-dg="owelcome"><b>Let's play</b></button>`;
      setTimeout(() => root.querySelector(".dg-name")?.focus(), 300);
      return;
    }
    if (kind === "setup") {
      box.innerHTML = `${backBtn}<small class="dg-kick">Your profile</small><h3>What should friends call you?</h3>
        ${nameField}<p class="dg-note">${I('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>')}<span>You get a friend code. Share it so friends can add you, and see when they're online. Your profile stays on this phone: no email or password.</span></p>
        <button class="btn dg-mbtn" data-dg="osetup"><b>Continue</b></button>`;
      return;
    }
    if (kind === "profile") {
      const st = FR?.me?.stats || {}, lr = load(LSTAT, { matches: 0, wins: 0 });
      const rate = st.matches ? Math.round(100 * st.wins / st.matches) + "%" : "–";
      const lrate = lr.matches ? Math.round(100 * lr.wins / lr.matches) + "%" : "–";
      const tile = (v, l, c = "") => `<div class="dg-tile ${c}"><b>${v}</b><small>${l}</small></div>`;
      box.innerHTML = `<div class="df-head">${backBtn}<h3>Your profile</h3></div>
        <div class="dp-hero">
          <div class="dp-pic">${avSpan(myPic(), "big")}</div>
          <b class="dp-name">${esc(ME.name)}</b>
          <button class="dp-code" data-dg="oshareme" aria-label="Share your friend code">${I('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>')}<span>Friend code</span><b>${ME.tag}</b></button>
        </div>
        <section class="dm-card dp-sec dp-pick"><div class="dm-sec"><span>Picture</span></div>
          <div class="dp-photo">${photoAppOld() ? `<a class="btn dg-mbtn dp-upload" href="${APK}" target="_blank" rel="noopener">${I('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}<b>Update the app to upload a photo</b></a>` : `<label class="btn dg-mbtn dp-upload">${I('<path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/>')}<b>${load("ss-digu-photo", null) ? "Change photo" : "Upload a photo"}</b><input class="dg-photoin" type="file" accept="image/*" aria-label="Upload a photo"></label>`}${load("ss-digu-photo", null) ? `<button class="dg-sbtn" data-dg="ophotox">Remove photo</button>` : ""}</div>
          <small class="dp-or">${load("ss-digu-photo", null) ? "Or pick a face instead:" : "Or pick a face:"}</small>${avPicker()}</section>
        <section class="dm-card dp-sec dp-namesec"><div class="dm-sec"><span>Name</span><em>Friends see this</em></div>
          <div class="dg-addf df-add dp-namebox"><input class="dg-name" maxlength="12" autocomplete="nickname" value="${esc(ME.name)}" aria-label="Your name"><button class="btn" data-dg="osavename">Save</button></div></section>
        <section class="dm-card dp-sec dp-stats">
          <div class="dm-sec"><span>With friends</span></div>
          <div class="dg-tiles">${tile(st.matches || 0, "Matches")}${tile(st.wins || 0, "Wins")}${tile(rate, "Win rate", "g")}${tile(st.digus || 0, "Digus")}</div>
          <div class="dp-links"><button class="dg-btn" data-dg="oshareme">${I('<path d="M4 4h16v16H4z"/><path d="M4 7l8 6 8-6"/>')}<span>Invite friends</span></button><button class="dg-btn" data-dg="about">${I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>')}<span>About Digu</span></button><button class="dg-btn notr" data-dg="lang">${I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>')}<span>${langName()}</span></button></div>
          ${FR?.me?.admin ? `<button class="btn dg-mbtn dp-admin" data-dg="admin">${I('<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>')}<b>Owner admin</b><small>Players, tables and numbers</small></button>` : ""}
          <button class="btn dg-mbtn dp-hist" data-dg="history">${I('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>')}<b>Match history</b><small>Every game with friends, round by round</small></button>
          <div class="dm-sec"><span>Against bot</span></div>
          <div class="dg-tiles three">${tile(lr.matches, "Matches")}${tile(lr.wins, "Wins")}${tile(lrate, "Win rate", "g")}</div></section>
        ${FR?.me?.admin ? "" : `<button class="dp-delete" data-dg="odeleteme">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}<span>Delete my profile</span></button>`}`; // 6.9: the owner's profile can't be deleted
      return;
    }
    if (kind === "friends") {
      const f = FR || { friends: [], requests: [], sent: [], invites: [], people: [] };
      const canInvite = ON?.view?.status === "lobby";
      const nReq = f.invites.length + f.requests.length;
      if (!frTab) frTab = nReq ? "requests" : "friends";
      const list = rows => `<div class="dg-flist">${rows.join("")}</div>`;
      const empty = (t, s2) => `<div class="df-empty"><b>${t}</b><span>${s2}</span></div>`;
      const friendsSorted = [...f.friends].sort((x, y) => Number(y.online) - Number(x.online));
      const people = [...(f.people || [])].sort((x, y) => Number(y.online) - Number(x.online));
      let pane = "";
      if (frTab === "friends") {
        pane = (friendsSorted.length ? list(friendsSorted.map(x => personRow(x, `${canInvite || !ON ? `<button class="dg-sbtn go" data-dg="oinvite" data-id="${x.id}">Invite</button>` : ""}<button class="dg-sbtn ic" data-dg="ounfriend" data-id="${x.id}" data-name="${esc(x.name)}" aria-label="Remove ${esc(x.name)}">${I('<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6M16 11h6"/>')}</button>`)))
          : empty("No friends yet", "Add a friend with their code above, or find them under Players."))
          + (onlineNow().length ? "" : `<div class="dg-solo"><p>No one else is online right now.</p><button class="btn dg-mbtn" data-dg="obots"><b>Play against bot</b><small>Maain, Humaid, Layaan and the others are ready</small></button></div>`);
      } else if (frTab === "players") {
        pane = `<label class="df-search">${I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>')}<input class="dg-psearch" type="search" placeholder="Search players" autocomplete="off" spellcheck="false" value="${esc(frQuery)}"></label>`
          + (people.length ? list(people.map(x => personRow(x, `<button class="dg-sbtn go" data-dg="oaddtag" data-tag="${x.tag}">Add</button>`).replace('<div class="dg-frow">', `<div class="dg-frow" data-name="${esc(x.name.toLowerCase())}">`))) : empty("No players yet", "People who play Digu show up here."));
      } else {
        const rows = [
          ...f.invites.map(x => personRow({ name: x.from, tag: x.code }, `<button class="dg-sbtn ic" data-dg="odismiss" data-id="${x.id}" aria-label="Dismiss">✕</button><button class="dg-sbtn go" data-dg="ojoininv" data-code="${x.code}">Join</button>`, `Table invite · ${x.n} players`)),
          ...f.requests.map(x => personRow(x, `<button class="dg-sbtn" data-dg="oanswer" data-id="${x.id}" data-ok="">Decline</button><button class="dg-sbtn go" data-dg="oanswer" data-id="${x.id}" data-ok="1">Accept</button>`, "Friend request")),
          ...f.sent.map(x => personRow(x, `<button class="dg-sbtn" data-dg="oanswer" data-id="${x.id}" data-ok="">Cancel</button>`, "Request sent · waiting"))];
        pane = rows.length ? list(rows) : empty("Nothing new", "Friend requests and table invites show up here.");
      }
      const tab = (t, label, n, red) => `<button role="tab" aria-selected="${frTab === t}" data-dg="otab" data-t="${t}">${label}${n ? `<i class="${red ? "red" : ""}">${n}</i>` : ""}</button>`;
      box.innerHTML = `<div class="df-head">${backBtn}<h3>Friends</h3>${avSpan(myPic())}</div>
        <div class="df-code"><div><small>Your friend code</small><b>${ME.tag}</b></div><button class="dg-sbtn go" data-dg="oshareme">${I('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>')}Share</button></div>
        <div class="dg-addf df-add"><input class="dg-ftag" maxlength="6" placeholder="Add by code" autocapitalize="characters" autocomplete="off" spellcheck="false"><button class="btn" data-dg="oadd">Add</button></div>
        <div class="df-tabs" role="tablist">${tab("friends", "Friends", f.friends.filter(x => x.online).length ? '<b class="df-dot"></b>' + f.friends.filter(x => x.online).length : "")}${tab("players", "Players", "")}${tab("requests", "Requests", nReq, true)}</div>
        <div class="df-pane">${pane}</div>`;
      if (frTab === "players") filterPlayers();
      return;
    }
    if (kind === "create") {
      const rl = n => n ? n + " rounds" : "no round limit";
      const gname = gamePick === "bondi" ? `Bondi${rangaPick ? " · Ranga" : ""}` : "Digu";
      box.innerHTML = `<div class="df-head">${backBtn}<h3>${gamePick === "bondi" ? "Bondi" : "Digu"} with friends</h3></div>${pendInv ? `<p class="dc-inv">${I('<path d="M4 4h16v16H4z"/><path d="M4 7l8 6 8-6"/>')}<span>Inviting <b>${esc(pendInv.name)}</b>: pick the game, players and rounds</span></p>` : ""}
        ${name ? `<div class="dc-me">${avSpan(myPic())}<div><small>Playing as</small><b>${name}</b></div><button class="dg-sbtn" data-dg="oprofile">Change</button></div>` : `<section class="dm-card">${nameField}</section>`}
        <section class="dm-card dc-opts">
          <div class="dm-sec"><span>Game</span></div>
          <div class="dc-game dm-seg" role="radiogroup" aria-label="Game">${[["digu", "Digu"], ["bondi", "Bondi"]].map(([k, t]) => `<button role="radio" aria-checked="${gamePick === k}" data-dg="ogame" data-g="${k}">${t}</button>`).join("")}</div>
          ${gamePick === "bondi" ? `<button class="dc-ranga${rangaPick ? " on" : ""}" data-dg="oranga" role="switch" aria-checked="${rangaPick}"><i></i><span><b>Ranga Bondi</b><small>Can't follow suit? Give several cards of one suit</small></span></button>` : ""}
          <div class="dm-sec"><span>Players</span><em>Empty seats: bot</em></div>
          <div class="dc-players" role="radiogroup" aria-label="Players">${[2, 3, 4].map(n => `<button role="radio" aria-checked="${n === playersPick}" data-dg="players" data-n="${n}"><span class="dc-dots">${"<i></i>".repeat(n)}</span><b>${n}</b><small>players</small></button>`).join("")}</div>
          <div class="dm-line"><span>Rounds</span><div class="dg-rounds dm-seg" role="radiogroup" aria-label="Rounds">${ROUND_OPTS.map(n => `<button role="radio" aria-checked="${n === roundsPick}" data-dg="orounds" data-n="${n}">${n || "∞"}</button>`).join("")}</div></div>
        </section>
        <p class="dc-note">${I(KEYI)}<span>You'll get a 6-digit code to share. Everyone plays for themselves.</span></p>
        <button class="btn dg-mbtn" data-dg="ocreate"><b>${pendInv ? "Create and invite" : "Create table"}</b><small>${gname} · ${playersPick} players · ${rl(roundsPick)}</small></button>`;
      return;
    }
    if (kind === "join") {
      const me = name ? `<div class="dc-me">${avSpan(myPic())}<div><small>Playing as</small><b>${name}</b></div><button class="dg-sbtn" data-dg="oprofile">Change</button></div>` : `<section class="dm-card">${nameField}</section>`;
      const cell = i => `<span class="${i === joinCode.length ? "at" : ""}${joinCode[i] ? " in" : ""}">${joinCode[i] || ""}</span>`;
      box.innerHTML = `<div class="df-head">${backBtn}<h3>Join a table</h3></div>
        <div class="dg-jl">${me}
          <div class="dj-codebox"><div class="dm-sec"><span>Table code</span><button class="dj-paste" data-dg="key" data-k="paste">${I('<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>')}Paste</button></div>
            <div class="dg-code dj-code" aria-label="Table code: ${joinCode.length} of 6 numbers">${[0, 1, 2].map(cell).join("")}<i></i>${[3, 4, 5].map(cell).join("")}</div>
            <small class="dj-hint">Ask the host for their 6-digit code</small></div>
          <button class="btn dg-mbtn" data-dg="ojoin" ${joinCode.length === 6 ? "" : "disabled"}><b>Join table</b>${joinCode.length === 6 ? "" : `<small>${6 - joinCode.length} more number${6 - joinCode.length === 1 ? "" : "s"}</small>`}</button></div>
        <div class="dg-pad dj-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(k => `<button data-dg="key" data-k="${k}">${k}</button>`).join("")}<span></span><button data-dg="key" data-k="0">0</button><button class="dj-del" data-dg="key" data-k="del" aria-label="Delete">${I('<path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><path d="M18 9l-6 6M12 9l6 6"/>')}</button></div>`;
      return;
    }
    // Friends online right now, to invite instead of the computer (only with a profile)
    const soloFriends = () => {
      if (!ME) return "";
      const on = (FR?.friends || []).filter(x => x.online);
      // no friends online: other players who are online now, to send a play request
      const others = !on.length ? (FR?.people || []).filter(x => x.online).slice(0, 8) : [];
      if (!on.length && others.length) return `<section class="dl-fr"><div class="dm-sec"><span>No friends online · players online now</span><em class="on"><i></i>${others.length} online</em></div>
        <div class="dg-flist">${others.map(x => personRow(x, `<button class="dg-sbtn go" data-dg="oinvite" data-id="${x.id}">Invite</button>`, "Online now")).join("")}</div>
        <small class="dl-frh">Invite sends a play request and starts a friends table. Seats nobody takes are played by bot.</small></section>
        <div class="dl-or"><span>or play against bot</span></div>`;
      if (!on.length) return `<p class="dl-none">${I('<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>')}<span>${FR ? "No friends online right now, so you'll play against bot." : "Checking for friends online…"}</span></p>`;
      return `<section class="dl-fr"><div class="dm-sec"><span>Friends online</span><em class="on"><i></i>${on.length} online</em></div>
        <div class="dg-flist">${on.map(x => personRow(x, `<button class="dg-sbtn go" data-dg="oinvite" data-id="${x.id}">Invite</button>`, "Online now")).join("")}</div>
        <small class="dl-frh">Invite starts a friends table. Seats nobody takes are played by bot.</small></section>
        <div class="dl-or"><span>or play against bot</span></div>`;
    };
    if (kind === "solo") { // Play's waiting room: you and three computer players
      const bots = soloBots ||= pickBots(), rl = roundsPick ? roundsPick + " rounds" : "No round limit";
      const botSeat = nm => { return `<div class="dg-lseat">${botFace(nm)}<b>${esc(nm)}</b><small class="dl-tag ok">${bots.indexOf(nm) + 1 === soloFirst ? "Starts first" : "Bot · ready"}</small></div>`; };
      box.innerHTML = `<div class="dl-head">${backBtn}<div><b>Digu with bots</b><small>${rl}</small></div></div>
        ${soloFriends()}
        <div class="dg-lseats n4"><div class="dg-lseat me">${avSpan(myPic())}<b>${esc(ME?.name || load(NKEY, "") || "You")}</b><small class="dl-tag host">${soloFirst ? "You" : "You · start first"}</small></div>${bots.map(botSeat).join("")}</div>
        <button class="dl-shuffle" data-dg="soloshuffle">${I('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>')}<span>Other opponents</span></button>
        <div class="dm-line dl-rounds"><span>Rounds</span><div class="dg-rounds dm-seg" role="radiogroup" aria-label="Rounds">${ROUND_OPTS.map(n => `<button role="radio" aria-checked="${n === roundsPick}" data-dg="orounds" data-n="${n}">${n || "∞"}</button>`).join("")}</div></div>
        ${live() ? `<p class="dl-warn">${I('<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>')}<span>Your game in progress (round ${D.round}) ends when this one starts.</span></p>` : ""}
        <button class="btn dg-mbtn" data-dg="solostart"><b>Start game</b><small>Ten cards each · ${soloFirst ? `${esc(bots[soloFirst - 1])} starts` : "you start"} with 11</small></button>
        <button class="dl-leave" data-dg="ocreate-open">${I('<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6M19 8v6M16 11h6"/>')}<span>Invite friends instead</span></button>`;
      return;
    }
    // lobby
    const v = ON.view, n = v.n, isHost = v.host === v.you, joined = v.seats.filter(Boolean).length;
    if (invitedAt !== ON.code) { invited.clear(); invitedAt = ON.code; fillBots = false; } // a new table: nobody invited to it yet
    const notReady = v.seats.some((x, i) => x && !x.bot && !x.ready);
    const pic = (x, i) => (okAv(x.av) ? avSpan(x.av) : `<span class="dg-av dg-ini" style="--c:${SEAT_C[i % 5]}"><em>${initial(x.name)}</em></span>`).replace(/<\/span>$/, x.online ? "</span>" : '<span class="dg-off" title="Offline"></span></span>');
    const seatCard = (x, i) => x ? `<div class="dg-lseat${i === v.you ? " me" : ""}">
        ${pic(x, i)}
        <b>${esc(x.name)}</b>
        <small class="dl-tag ${i === v.host ? "host" : x.ready ? "ok" : ""}">${i === v.you && i !== v.host ? "You · " : ""}${i === v.host ? (i === v.you ? "You · Host" : "Host") : x.ready ? "Ready" : "Not ready"}</small>
      </div>`
      : (ME ? `<button class="dg-lseat empty" data-dg="ofriends"><span class="dg-av dg-ini"><em>+</em></span><b>Invite</b><small class="dl-tag">${isHost && fillBots ? "Bot plays" : "Empty seat"}</small></button>`
        : `<div class="dg-lseat empty"><span class="dg-av dg-ini"><em>···</em></span><b>Waiting…</b><small class="dl-tag">Empty seat</small></div>`);
    const empty = n - joined;
    // Your friends who aren't at this table, online first: invite them straight from here
    const seated = new Set(v.seats.filter(Boolean).map(x => x.name));
    const fl = ME && empty ? (FR?.friends || []).filter(x => !seated.has(x.name)).sort((x, y) => Number(y.online) - Number(x.online)).slice(0, 6) : [];
    const fpic = x => okAv(x.av) ? avSpan(x.av) : `<span class="dg-av dg-ini" style="--c:${SEAT_C[(x.tag || x.name).charCodeAt(0) % 5]}"><em>${initial(x.name)}</em></span>`;
    const friendsBox = !ME || !empty ? "" : `<section class="dl-friends"><div class="dl-fh"><span>${fl.some(x => x.online) ? '<i class="sx-on"></i>' : ""}Invite friends</span><button class="dg-link" data-dg="ofriends">All friends</button></div>
      ${fl.length ? fl.map(x => `<div class="dl-frow${x.online ? "" : " off"}">${fpic(x)}<span><b>${esc(x.name)}</b><small>${x.online ? "Online now" : ago(x.seen)}</small></span>${invited.has(x.id) ? `<span class="dl-again"><em class="dl-sent">Invited ✓</em><button class="dg-sbtn" data-dg="oinvite" data-id="${x.id}">Invite again</button></span>` : `<button class="dg-sbtn go" data-dg="oinvite" data-id="${x.id}">Invite</button>`}</div>`).join("")
        : `<p class="dl-none">No friends yet. Share the code, or add friends with their friend code.</p>`}</section>`;
    box.innerHTML = `<div class="dl-head"><div><b>${v.game === "bondi" ? `Bondi table${v.ranga ? " · Ranga" : ""}` : "Friends table"}</b><small>${v.rounds ? v.rounds + " rounds" : "No round limit"} · ${n} players</small></div>${chatBtn("dl-chat")}</div>
      <div class="dl-code"><div><small>Table code</small><b>${ON.code.slice(0, 3)} ${ON.code.slice(3)}</b></div><button class="dg-sbtn go" data-dg="share">${I('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>')}Share</button></div>
      <div class="dg-lseats n${n}">${v.seats.map(seatCard).join("")}</div>
      <div class="dl-prog"><div class="dl-bar"><i style="width:${Math.round(100 * joined / n)}%"></i></div><span>${joined} of ${n} at the table${empty ? ` · ${isHost && fillBots ? "bot plays empty seats" : "waiting for more players"}` : " · full"}</span></div>
      ${friendsBox}
      ${isHost && empty ? `<button class="dl-fill" role="switch" aria-checked="${fillBots}" data-dg="ofill"><span><b>Fill empty seats with bot</b><small>${fillBots ? "Start now: bot takes the empty seats" : "Start once the table is full"}</small></span><i aria-hidden="true"></i></button>` : ""}
      ${isHost ? `<button class="btn dg-mbtn" data-dg="ostart" ${notReady || (empty && !fillBots) ? "disabled" : ""}><b>${notReady ? "Waiting for everyone to be ready…" : empty && !fillBots ? "Waiting for the table to fill…" : "Start match"}</b></button>`
        : `<button class="btn dg-mbtn alt" disabled><b>You're in ✓</b><small>The game starts by itself when everyone has joined</small></button>`}
      <button class="dl-leave" data-dg="oleave">${I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>${isHost ? "Close table" : "Leave table"}</span></button>`;
  }
  function hideOnline() { onScreen = null; root?.querySelector(".dg-online")?.classList.add("hidden"); }
  // 10.7: a name is 2 to 12 letters or numbers (English or Dhivehi), with spaces and . - ' _ allowed
  const NAME_MAX = 12;
  const nameErr = v => { const n = [...(v || "")].length; if (!n) return "Type your name first"; if (n < 2) return "Your name needs at least 2 letters";
    if (n > NAME_MAX) return `Names can have up to ${NAME_MAX} letters`; if (!/^[\p{L}\p{M}\p{N} .'_-]+$/u.test(v) || !/\p{L}/u.test(v)) return "Use letters and numbers only"; return null; };
  // the box if shown (checked), else the saved name (a name saved before 10.7 may be longer: it keeps working)
  const readName = () => { const box = root.querySelector(".dg-name"); const v = clean(box ? box.value : ME?.name || load(NKEY, "")); if (v && (!box || !nameErr(v))) store(NKEY, v); return v; };
  const nameBad = name => { const box = root.querySelector(".dg-name"), e = box ? nameErr(name) : name ? null : "Type your name first"; if (e) { opts.toast?.(e); box?.focus(); } return !!e; };
  const clean = v => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
  async function onlineClick(a, b) {
    if (a === "oback") { if (onScreen === "create") pendInv = null; if (backTo === "lobby" && ON?.view?.status === "lobby") { backTo = "menu"; showOnline("lobby"); } else { hideOnline(); openMenu(); } return true; }
    if (a === "oplayers") { if (!ME) return false; backTo = "menu"; frTab = "players"; showOnline("friends"); refreshFriends(); return true; }
    if (a === "ofriends" || a === "oprofile") {
      backTo = onScreen === "lobby" ? "lobby" : "menu";
      if (!ME) { showOnline("setup"); s_after = a; return true; }
      if (a === "ofriends") frTab = ""; showOnline(a === "ofriends" ? "friends" : "profile"); refreshFriends(); return true;
    }
    if (a === "oav") {
      store("ss-digu-av", +b.dataset.n);
      if (ME && onScreen !== "welcome") api("profile", { name: ME.name, av: myAv(), ...meArgs() }).catch(() => {});
      if (ME && load("ss-digu-photo", null)) { api("photo", { img: null, ...meArgs() }).then(() => { store("ss-digu-photo", null); store("ss-digu-photo-data", null); if (onScreen === "profile") showOnline("profile"); }).catch(() => {}); }
      root.querySelectorAll(".dg-avpick button").forEach(x => x.setAttribute("aria-checked", String(x === b)));
      const big = root.querySelector(".dp-pic .dg-av"); if (big) big.outerHTML = avSpan(myPic(), "big");
      render(); return true;
    }
    if (a === "owelcome") {
      const name = readName(); if (nameBad(name)) return true;
      b.disabled = true;
      try { await ensureProfile(name); } catch {} // offline: the name is kept, and the profile is made when it's next needed
      hideOnline(); openMenu(); friendsTick(); return true;
    }
    if (a === "osetup") {
      const name = readName(); if (nameBad(name)) return true;
      b.disabled = true;
      try { await ensureProfile(name); await refreshFriends(); showOnline(s_after === "oprofile" ? "profile" : "friends"); friendsTick(); } catch (e) { opts.toast?.(e.message); b.disabled = false; }
      return true;
    }
    if (a === "odeleteme" && FR?.me?.admin) { opts.toast?.("The owner's profile can't be deleted"); return true; }
    if (a === "odeleteme") { // 3.98: delete your own profile from the server (and this phone)
      askConfirm("Delete your profile?", "Your name, picture, friend code, friends, invites and match history are deleted from Digu's server for good. Games against bot on this phone are kept.", "Delete", async () => {
        try { await api("deleteme", meArgs()); } catch (e) { opts.toast?.(e.message); return; }
        if (ON) dropTable();
        ME = null; FR = null; HIST = null; ["ss-digu-photo", "ss-digu-photo-data", "ss-digu-invseen"].forEach(k => store(k, null)); store(MKEY, null); store(NKEY, null);
        clearTimeout(frT); frT = null; hideOnline(); openMenu(); opts.toast?.("Your profile was deleted");
      }, "Cancel");
      return true;
    }
    if (a === "osavename") { const name = readName(); if (nameBad(name)) return true; try { await ensureProfile(name); opts.toast?.("Saved"); const n = root.querySelector(".dp-name"); if (n) n.textContent = name; await refreshFriends(); } catch (e) { opts.toast?.(e.message); } return true; }
    if (a === "ophoto") { pickPhoto(); return true; }
    if (a === "ophotox") { askConfirm("Remove your photo?", "Friends will see the face you picked instead.", "Remove", async () => { try { await api("photo", { img: null, ...meArgs() }); store("ss-digu-photo", null); store("ss-digu-photo-data", null); opts.toast?.("Photo removed"); showOnline("profile"); } catch (e) { opts.toast?.(e.message); } }); return true; }
    if (a === "ocropsave") { cropSave(b); return true; }
    if (a === "ocropx") { cropClose(); return true; }
    if (a === "oshareme") {
      shareSheet("Invite friends", "Play Kaadu with me", `Let's play Kaadu: Digu and Bondi, the Maldivian card games! Add me as a friend with my friend code: ${ME.tag}\n\n` + appText());
      return true;
    }
    if (a === "otab") { frTab = b.dataset.t; showOnline("friends"); return true; }
    if (a === "oaddtag") { b.disabled = true; const r = await refreshFriends("add", { tag: b.dataset.tag }); if (r) opts.toast?.("Friend request sent"); else b.disabled = false; return true; }
    if (a === "obots") { hideOnline(); openMenu(); const go = root.querySelector(live() ? ".dg-menu [data-dg=resume]" : ".dg-menu [data-dg=new]"); go?.click(); return true; }
    if (a === "oadd") {
      const tag = (root.querySelector(".dg-ftag")?.value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (tag.length !== 6) { opts.toast?.("A friend code has 6 letters and numbers"); return true; }
      const r = await refreshFriends("add", { tag }); if (r) opts.toast?.("Friend request sent"); return true;
    }
    if (a === "oanswer") { await refreshFriends("answer", { id: b.dataset.id, ok: !!b.dataset.ok }); return true; }
    if (a === "odismiss") { await refreshFriends("dismiss", { id: b.dataset.id }); return true; }
    if (a === "ounfriend") { askConfirm(`Remove ${esc(b.dataset.name)}?`, "You'll need each other's friend code to be friends again.", "Remove", () => { if (FR) { FR.friends = FR.friends.filter(x => x.id !== b.dataset.id); showOnline("friends"); } refreshFriends("unfriend", { id: b.dataset.id }); }, "Cancel"); return true; }
    if (a === "oinvite") { await quickInvite(b.dataset.id, b); return true; }
    if (a === "ojoininv") {
      const code = b.dataset.code;
      if (ON && ON.code === code) { showOnline("lobby"); return true; }
      const join = async () => {
        const name = ME?.name || load(NKEY, ""); if (busy) return; busy = true; busyAt = Date.now();
        try { const j = await api("join", { name, code, av: myAv(), ...meArgs() }); busy = false; hideOnline(); enterTable(j); }
        catch (e) { opts.toast?.(e.message); refreshFriends(); } finally { busy = false; }
      };
      if (ON) { // 3.92: still at another table: leave it and join (a game in play asks first)
        const leaveAnd = async () => { const t = seatArgs(); await api("leave", t).catch(() => {}); dropTable(); await join(); };
        if (atRest()) await leaveAnd();
        else askConfirm("Leave this game?", `To join, you leave the game you're playing${ON.view?.game !== "bondi" ? ` (−${QUIT_PTS} points)` : ""}.`, "Leave and join", leaveAnd, "Stay");
        return true;
      }
      await join(); return true;
    }
    if (a === "ofr") { gamePick = b.dataset.g === "bondi" ? "bondi" : "digu"; store("ss-digu-game", gamePick); if (gamePick === "bondi" && !roundsPick) roundsPick = 5; joinCode = ""; pendInv = null; showOnline("create"); return true; } // 7.2: each game's own With friends
    if (a === "ocreate-open") { joinCode = ""; pendInv = null; showOnline("create"); return true; }
    if (a === "ojoin-open") { joinCode = ""; showOnline("join"); return true; }
    if (a === "oresume") { resumeTable(); return true; }
    if (a === "ogame") { readName(); gamePick = b.dataset.g === "bondi" ? "bondi" : "digu"; store("ss-digu-game", gamePick); if (gamePick === "bondi" && !roundsPick) { roundsPick = 5; } showOnline("create"); return true; }
    if (a === "oranga") { readName(); rangaPick = !rangaPick; store("ss-bondi-ranga", rangaPick); showOnline("create"); return true; }
    if (a === "players") { readName(); playersPick = +b.dataset.n; store("ss-digu-players", playersPick); showOnline("create"); return true; }
    if (a === "orounds") { readName(); roundsPick = +b.dataset.n; store("ss-digu-rounds", roundsPick); showOnline(onScreen === "solo" ? "solo" : "create"); return true; }
    if (a === "key") {
      readName(); const k = b.dataset.k;
      if (k === "del") joinCode = joinCode.slice(0, -1);
      else if (k === "paste") { try { const t = (await navigator.clipboard.readText()).replace(/\D/g, ""); if (t.length >= 6) joinCode = t.slice(0, 6); else opts.toast?.("No 6-digit code to paste"); } catch { opts.toast?.("Type the code with the numbers"); } }
      else if (joinCode.length < 6) joinCode += k;
      showOnline("join"); return true;
    }
    if (a === "ocreate" || a === "ojoin") {
      const name = readName(); if (nameBad(name)) return true;
      if (busy) return true; busy = true; busyAt = Date.now(); b.disabled = true;
      try { await ensureProfile(name).catch(() => null); const inv = a === "ocreate" ? pendInv : null; if (a === "ocreate") pendInv = null; const j = await api(a === "ocreate" ? "create" : "join", a === "ocreate" ? { name, n: playersPick, rounds: roundsPick, av: myAv(), game: gamePick, ranga: rangaPick, ...meArgs() } : { name, code: joinCode, av: myAv(), ...meArgs() }); busy = false; enterTable(j); friendsTick();
        if (inv) setTimeout(async () => { const r = await refreshFriends("invite", { id: inv.id, code: ON?.code }); if (r) { invited.add(inv.id); opts.toast?.(`Invite sent to ${inv.name}`); if (onScreen === "lobby") showOnline("lobby"); } }, 400); }
      catch (e) { opts.toast?.(e.message); b.disabled = false; }
      finally { busy = false; }
      return true;
    }
    if (a === "share") {
      shareSheet("Invite to your table", `Join my Kaadu table: ${ON.code}`, `Join my table in Kaadu! Open Kaadu, tap Have a table code? and type: ${ON.code}\n\n` + appText());
      return true;
    }
    if (a === "oready") { act("ready", { ready: !ON.view.seats[ON.view.you]?.ready }); return true; }
    if (a === "ostart") { act("start", { bots: fillBots }); return true; }
    if (a === "ofill") { fillBots = !fillBots; showOnline("lobby"); return true; }
    if (a === "oleave") {
      if (!ON) return true;
      const go = () => { const t = seatArgs(); api("leave", t).catch(() => {}); root.querySelector(".dg-over").classList.add("hidden"); dropTable("You left the table"); };
      const v = ON.view;
      if (v?.status === "lobby") askConfirm("Leave the table?", v.host === v.you ? "The table closes for everyone, and its code stops working." : "Your seat is freed for someone else. You can join again with the code.", "Leave", go);
      else if (v?.over?.final) go();
      else if (v?.game === "bondi") askConfirm("Leave the game?", "A bot plays your seat for the rest of the match, and you can't come back to this table.", "Leave", go);
      else askConfirm("Leave the game?", `You get −${QUIT_PTS} points and can't come back to this table. A bot plays your seat for the rest of the match. To play again, start a new game.`, `Leave · −${QUIT_PTS}`, go);
      return true;
    }
    return false;
  }
  // Invite a friend: at your table's lobby, or first make a table (your usual players and rounds) and then invite.
  let pendInv = null; // a friend to invite once the table being set up is made
  let invitedAt = null; // the table code the Invited ✓ marks belong to
  const invited = new Set(); // friends invited to the table you're at (shown as Invited ✓ in the waiting room)
  async function quickInvite(id, b) {
    if (ON && ON.view?.status !== "lobby") { opts.toast?.("Finish this match first"); return; }
    if (busy) return; busy = true; busyAt = Date.now(); if (b) b.disabled = true;
    try {
      if (!ON) { // no table yet: pick the game, players and rounds first; Create then makes the table and sends the invite
        const f = FR?.friends.find(x => x.id === id) || FR?.people?.find(x => x.id === id);
        busy = false; if (b) b.disabled = false;
        pendInv = { id, name: f?.name || "your friend" }; backTo = "menu"; closeMenu(true); showOnline("create"); return;
      }
      const r = await refreshFriends("invite", { id, code: ON?.code });
      const again = invited.has(id);
      if (r) { invited.add(id); if (onScreen === "lobby") showOnline("lobby"); }
      if (r) { const f = FR?.friends.find(x => x.id === id) || FR?.people?.find(x => x.id === id); opts.toast?.(again ? `Invite sent again to ${f?.name || "your friend"}` : f && !f.online ? `Invite sent to ${f.name}: they'll see it when they open Digu (in the next 20 minutes)` : `Invite sent to ${f?.name || "your friend"}`); }
    } catch (e) { opts.toast?.(e.message); }
    finally { busy = false; if (b) b.disabled = false; }
  }
  // Not in the middle of a game: no table, a waiting room, or a finished match (3.92: invites reach you there too)
  const atRest = () => !ON || !ON.view || ON.view.status === "lobby" || !!ON.view.over?.final || !!ON.view.b?.over?.final;
  // A new invite pops up (once each) unless you're in the middle of a game.
  const invSeen = new Set(load("ss-digu-invseen", []));
  function inviteAlert() {
    const x = (FR?.invites || []).find(v => !invSeen.has(v.id)); if (!x) return;
    invSeen.add(x.id); store("ss-digu-invseen", [...invSeen].slice(-40));
    if (ON && x.code === ON.code) return;
    if (ON && !atRest()) { opts.toast?.(`${x.from} invited you to a table: find it in Friends when this game ends`); return; }
    if (onScreen === "welcome" || !root.querySelector(".dg-confirm")?.classList.contains("hidden")) return;
    buzz(); chime();
    askConfirm(`${esc(x.from)} invited you`, `Join their table? ${x.n} players · ${x.rounds ? x.rounds + " rounds" : "no round limit"}.${ON ? " You leave your current table." : ""}`, "Join", () => onlineClick("ojoininv", { dataset: { code: x.code } }), "Not now", "dg-go");
  }
  // A small "are you sure?" sheet
  let confirmOk = null, confirmAlt = null;
  // Leave: the game ends for you, and to play again you start a new game (no "Continue").
  // With real players (a friends table) leaving a game in play costs 100 points; against the computer it costs nothing.
  const QUIT_PTS = 100;
  function quitGame() {
    if (!D || (ON ? D.over : D.over?.final)) return; // 8.8: against bots also between rounds
    if (!ON) {
      const stop = () => { clearTimeout(timer); timer = null; clearInterval(turnTick); turnTick = null; turnEnd = 0; clearInterval(nextTick); nextTick = null; root.querySelector(".dg-over")?.classList.add("hidden"); if (D.round > 1 || played()) localRecord(false); };
      askConfirm("End the game?", "You're playing with bots. If you end it now, this game is gone.", "End game", () => {
        stop(); newGame(); fresh = true; save(); render(); openMenu(); opts.toast?.("You left the game");
      }, undefined, undefined, { label: "End and start again", fn: () => { // 6.9: a fresh game against the same computer players, straight away
        const bn = D.bn; stop(); newGame(roundsPick, bn); fresh = false; save(); render(); kick(); opts.toast?.("New game");
      } });
      return;
    }
    // the server takes the points, and the computer plays your seat for the rest of the match
    askConfirm("Leave the game?", `You get −${QUIT_PTS} points and can't come back to this table. A bot plays your seat for the rest of the match. To play again, start a new game.`, `Leave · −${QUIT_PTS}`, () => {
      const t = seatArgs(); api("leave", t).catch(() => {}).finally(() => refreshFriends()); root.querySelector(".dg-over").classList.add("hidden"); dropTable(`You left the game: −${QUIT_PTS} points`);
    });
  }
  // ---------- Match history (in your profile, kept on the server) ----------
  // Only games with real players (friends tables) are saved: the server writes them when a match ends or someone leaves.
  try { localStorage.removeItem("ss-digu-history"); } catch {} // the old copy on the phone (3.43) is no longer used
  let HIST = null; // the list last loaded from the server
  const RES = { won: ["Won", "w"], lost: ["Lost", "l"], draw: ["Draw", "d"], left: ["Left", "x"] };
  const when = t => { const d = new Date(t); return d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) + ", " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); };
  // 3.92: a Bondi match is ranked by rounds won, then fewer times the bondibui, then points
  const hcmp = h => h.kind === "bondi" && h.players[0]?.won != null ? (x, y) => y.won - x.won || y.total - x.total || x.bb - y.bb : (x, y) => y.total - x.total;
  const place = (h, i) => { const c = hcmp(h); return 1 + h.players.filter(x => c(x, h.players[i]) < 0).length; };
  const ord = n => n + (["th", "st", "nd", "rd"][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || "th");
  async function showHistory(i = null) {
    const box = root.querySelector(".dg-histbox");
    if (i == null) { // the list: load it from your profile
      if (!ME) { opts.toast?.("Set up your profile first"); return; }
      box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Match history</b><small>Loading…</small></div></div>`;
      root.querySelector(".dg-hist").classList.remove("hidden");
      try { HIST = (await api("history", meArgs())).history || []; }
      catch (e) { box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Match history</b><small>Couldn't load it</small></div><button class="dh-x" data-dg="hclose" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div><p class="dg-nobody">${esc(e.message || "No connection")} — try again in a moment.</p>`; return; }
      if (root.querySelector(".dg-hist").classList.contains("hidden")) return; // closed while loading
    }
    const list = HIST || [], X = `<button class="dh-x" data-dg="hclose" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
    if (i != null && list[i]) { // one match in full
      const h = list[i], hc = hcmp(h), order = h.players.map((_, k) => k).sort((a, b) => hc(h.players[a], h.players[b]));
      const isTop = p => hc(h.players[p], h.players[order[0]]) === 0, n = h.hist.length, wb = h.kind === "bondi" && h.players[0]?.won != null;
      const cell = (v, cls = "") => `<td class="${cls}${v > 0 ? " up" : v < 0 ? " down" : ""}">${v == null ? "–" : signed(v)}</td>`;
      // 4.3: a Bondi round shows each player's place (1st, 2nd…) or B for the bondibui, not points
      // the place: from the order of the round's points (4.7: the bondibui scores 0 and is named in losers)
      const placeCell = (row, p, r) => { if (!row) return "<td>–</td>"; const v = row[p]; const isB = h.losers ? h.losers[r] === p : v < 0;
        if (isB) return '<td class="down"><b>B</b></td>'; if (v <= 0) return "<td>–</td>"; const k = 1 + row.filter(x => x > v).length;
        return `<td class="${k === 1 ? "up" : ""}">${k === 1 ? "1st" : k === 2 ? "2nd" : k === 3 ? "3rd" : k + "th"}</td>`; };
      box.innerHTML = `<div class="dm-head"><button class="dh-x" data-dg="hlist" aria-label="Back to the list">${I('<path d="M15 18l-6-6 6-6"/>')}</button><div class="dm-brand"><b>${h.kind === "bondi" ? `Bondi${h.ranga ? " · Ranga" : ""} #${esc(h.code || "")}` : h.kind === "friends" ? `Friends table #${esc(h.code || "")}` : "Against bot"}</b><small>${when(h.at)} · ${h.played}${h.rounds ? ` of ${h.rounds}` : ""} round${h.played === 1 ? "" : "s"}</small></div>${X}</div>
        <div class="dh-res ${RES[h.result][1]}"><b>${RES[h.result][0]}</b><span>${h.result === "left" ? (h.kind === "friends" ? "You left the game: −100 points" : "You left the game") : h.flush ? "Ended by a one-suit Digu (1000 points)" : `You finished ${ord(place(h, 0))} of ${h.players.length}`}</span><em>${h.kind === "bondi" && h.players[0]?.won != null ? `${h.players[0].won} won` : signed(h.players[0].total)}</em></div>
        <div class="do-card"><small class="do-ck">${wb ? "Scorecard · place each round · B = bondibui" : "Scorecard · points each round"}</small><div class="do-scroll"><table><thead><tr><th></th>${h.hist.map((_, r) => `<th>R${r + 1}</th>`).join("")}${h.pen ? "<th>Left</th>" : ""}${wb ? '<th class="tot">Won</th><th class="tot">Points</th><th class="tot">Bondibui</th>' : '<th class="tot">Total</th>'}</tr></thead><tbody>
        ${order.map(p => `<tr class="${h.players[p].me ? "me" : ""}${isTop(p) ? " top" : ""}"><th>${isTop(p) ? "👑 " : ""}${esc(h.players[p].name)}</th>${Array.from({ length: n }, (_, r) => wb ? placeCell(h.hist[r], p, r) : cell(h.hist[r]?.[p] ?? null)).join("")}${h.pen ? cell(h.pen[p] || null) : ""}${wb ? `<td class="tot up">${h.players[p].won}</td><td class="tot">${h.players[p].total}</td><td class="tot${h.players[p].bb ? " down" : ""}">${h.players[p].bb}</td>` : cell(h.players[p].total, "tot")}</tr>`).join("")}</tbody></table></div></div>`;
    } else {
      const mine = list.map(h => h.players[0].total), won = list.filter(h => h.result === "won").length;
      box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Match history</b><small>Your Digu and Bondi games with friends · saved in your profile</small></div>${X}</div>
        <div class="dh-stats"><span><b>${list.length}</b><small>matches</small></span><span><b>${won}</b><small>won</small></span><span><b>${list.length ? Math.round(100 * won / list.length) + "%" : "–"}</b><small>win rate</small></span><span><b>${list.length ? signed(Math.max(...mine)) : "–"}</b><small>best</small></span><span><b>${list.length ? signed(mine.reduce((a, b) => a + b, 0)) : "–"}</b><small>all points</small></span></div>
        ${list.length ? `<div class="dh-list">${list.map((h, k) => `<button class="dh-row" data-dg="hitem" data-i="${k}"><i class="dh-badge ${RES[h.result][1]}">${RES[h.result][0]}</i><span><b>${h.kind === "bondi" ? `<em class="dh-game">Bondi</em>#${esc(h.code || "")}` : h.kind === "friends" ? `Friends #${esc(h.code || "")}` : "Vs bot"}${h.flush ? " · one suit" : ""}</b><small>${when(h.at)} · ${h.result === "left" ? "left" : ord(place(h, 0)) + " of " + h.players.length} · ${h.played} rd</small></span>${h.kind === "bondi" && h.players[0]?.won != null ? `<em class="up">${h.players[0].won} won</em>` : `<em class="${h.players[0].total > 0 ? "up" : h.players[0].total < 0 ? "down" : ""}">${signed(h.players[0].total)}</em>`}</button>`).join("")}</div>
          <button class="dh-clear" data-dg="hclear">Clear history</button>`
        : `<p class="dg-nobody">No matches yet. When you finish a Digu or Bondi game with friends, it's saved here with every round's points. Games against bot aren't saved.</p>`}`;
    }
    root.querySelector(".dg-hist").classList.remove("hidden"); box.scrollTop = 0;
  }
  // ---------- 10.8: New jobs (a temporary card): open job vacancies from the Maldives Government Gazette ----------
  // The Kaadu server reads gazette.gov.mv every few hours and sends only the jobs whose deadline hasn't passed.
  // To take the card away, set JOBS_CARD to false.
  const JOBS_CARD = true;
  let JOBS = null, jobsAt = 0, jobsSync = false, jobsBusy = null, jobsSort = "new", jobsShown = 60, jobsQ = "";
  // pinned jobs (kept whole, so they stay even after the gazette drops them) and jobs already opened, on this phone
  let JPIN = load("ss-jobs-pin", {}) || {}, JREAD = new Set(load("ss-jobs-read", []) || []);
  const jobId = u => (/gazette\.gov\.mv\/iulaan\/(\d+)$/.exec(u) || [])[1] || u; // 11.8: other sites: the whole link (their links don't end in a unique number)
  // 11.1: jobs shown first, under "Top matches": reservation and ticketing agents, HR assistants, and jobs at the airport
  // 11.9: top matches, in this order: 1 ticketing and reservation agents; 2 airport jobs in that field (check-in, passenger service, counters, ground
  // staff, customer service) at Velana International Airport (the airport company, or based at Hulhulé, the airport island); 3 administrative jobs
  // in government offices; 4 HR assistants
  const TOP_TICKET = /ރިޒަރވޭޝަން|ރިޒަވޭޝަން|ރިޒާވޭޝަން|ރިޒާރވޭޝަން|reservation|ޓިކެޓިން|ޓިކެޓް\s*އޭޖަން|ticketing|tickets?\s*(?:agent|officer|executive|counter)|booking\s*agent/i;
  const TOP_AIR = /އެއަރޕޯޓ|އެއާޕޯޓ|އެއަޕޯޓ|އެއާރޕޯޓ|airport|ވެލާނާ|velana|ހުޅުލެ|ހުޅުލޭ|hulhul[eé]\b|\bMACL\b|Maldives\s*Airports?\s*Co/i;
  const AIR_FIELD = /ticket|check[\s-]*in|passenger|counter|customer\s*(?:service|care)|ground\s*(?:staff|handling|service|operation)|booking|traffic\s*(?:assistant|officer|agent)|front\s*(?:desk|office)|ޓިކެޓ|ޗެކް\s*އިން|ޕެސެންޖަރ|ޕެސިންޖަރ|ކައުންޓަރ|ކަސްޓަމަރ\s*ސަރވިސ|ގްރައުންޑް/i;
  const ADMIN = /administrat|\badmin\b|clerk|ޑްމިނިސްޓްރޭޓިވ|ޑްމިނިސްޓްރޭޓަރ|އެޑްމިން|ކްލާކ|ކްލާރކ/i;
  const GOV = /ministry|government|\boffice\b|council|authority|commission|court|police|customs|immigration|parliament|majlis|hospital|school|މިނިސްޓްރީ|ވުޒާރާ|އޮފީސް|އިދާރާ|ކައުންސިލ|އޮތޯރިޓީ|ކޮމިޝަން|ކޯޓ|ފުލުހުން|ކަސްޓަމްސ|އިމިގްރޭޝަން|މަޖިލީސ|ހޮސްޕިޓަލ|ސްކޫލ|ރައީސުލްޖުމްހޫރިއްޔާ/i;
  const TOP_HR = /(?:ހިއުމަން\s*ރިސޯސ\S*|އެޗް\.?\s*އާރް|\bHR\b|Human\s*Resources?)\s*(?:އެސިސްޓެން|އެސިސްޓަން|Assistant)/i;
  const jobRank = j => { const post = (j.d || "") + " " + j.t, s = post + " " + j.o;
    if (TOP_TICKET.test(post)) return 1;
    if ((TOP_AIR.test(s) || /hulhul/i.test(j.pl || "")) && AIR_FIELD.test(post)) return 2;
    if (ADMIN.test(post) && (!j.src || GOV.test(j.o))) return 3; // the gazette's jobs are all government posts
    if (TOP_HR.test(post)) return 4;
    return 0; };
  // 11.2: search in Dhivehi, or in English letters: job text is also spelt in Latin letters, and both sides are compared by sound
  // (consonants only, similar sounds made one: "teacher" finds ޓީޗަރ, "officer" finds އޮފިސަރ, "nurse" finds ނަރސް)
  const sound = s => String(s).toLowerCase().replace(/sch/g, "sk").replace(/ph/g, "f").replace(/ck/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c(?!h)/g, "k").replace(/q/g, "k").replace(/x/g, "ks")
    .replace(/w/g, "v").replace(/z/g, "s").replace(/([dts])h/g, "$1").replace(/[^a-z0-9]+/g, " ").replace(/([aeiouy])r/g, "$1").replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1").trim();
  const jobKeys = new WeakMap(), JOB_ALIAS = { hr: ["ހިއުމަން ރިސޯސ", "އެޗްއާރ", "އެޗް.އާރް", "އެޗް އާރް", "human resource"], it: ["އައިޓީ", "އައި.ޓީ", "ޓެކްނޮލޮޖީ"], admin: ["އެޑްމިނިސްޓްރޭޓިވް", "އެޑްމިން"] };
  // 12.5: titleOnly: the job title (post) alone, so title matches come first
  function jobMatch(j, q, titleOnly) {
    const kk = titleOnly ? "t" : "a"; let k = jobKeys.get(j)?.[kk];
    if (!k) { const raw = ((j.d || "") + " " + j.t + (titleOnly ? "" : " " + j.o)).toLowerCase(); k = { raw, snd: " " + sound(window.Lang?.latin ? window.Lang.latin(raw) : raw).replace(/\s+/g, " ") + " " }; jobKeys.set(j, { ...(jobKeys.get(j) || {}), [kk]: k }); }
    if (k.raw.includes(q)) return true;
    if (/[\u0780-\u07BF]/.test(q)) return false; // Dhivehi letters: as written
    if (JOB_ALIAS[q] && JOB_ALIAS[q].some(a => k.raw.includes(a))) return true;
    const words = k.snd.trim().split(" ");
    return q.split(/\s+/).filter(Boolean).every(w => { const s = sound(w).replace(/\s+/g, ""); return s.length >= 3 ? words.some(t => t.startsWith(s) || (s.length >= 4 && t.includes(s))) : k.raw.includes(w) || (w.length >= 4 && s.length > 0 && words.some(t => t === s)); }); // 12.5: a short sound: as typed, or (a longer word) a whole word that sounds the same
  }
  const jobTop = j => jobRank(j) > 0;
  function jobRead(u) { const id = jobId(u); if (JREAD.has(id)) return; JREAD.add(id); store("ss-jobs-read", [...JREAD].slice(-1500)); const r = root.querySelector(`.dj-row[data-id="${id}"]`); r?.classList.add("read"); setTimeout(() => drawJobs(true), 700); } // 11.7: it moves to Read
  function jobMark(u) { const id = jobId(u); if (JREAD.has(id)) JREAD.delete(id); else JREAD.add(id); store("ss-jobs-read", [...JREAD].slice(-1500)); drawJobs(true); }
  let jobsView = load("ss-jobs-view", "unread"); // 11.7: To read, Read, or All
  function jobPin(u) { const id = jobId(u); if (JPIN[id]) delete JPIN[id]; else { const j = (JOBS?.jobs || []).find(x => jobId(x.u) === id); if (j) JPIN[id] = j; } store("ss-jobs-pin", JPIN); opts.toast?.(JPIN[id] ? "Pinned to the top" : "Unpinned"); drawJobs("list"); }
  function loadJobs(force) {
    if (jobsBusy) return jobsBusy;
    if (!force && JOBS && Date.now() - jobsAt < 20 * 60000) return Promise.resolve(JOBS);
    const sb = opts.sb; if (!sb) return Promise.reject(new Error("Not available here"));
    const ac = typeof AbortController === "function" ? new AbortController() : null, tm = ac && setTimeout(() => ac.abort(), 60000);
    jobsBusy = fetch(sb.url + "/functions/v1/jobs", { method: "POST", headers: { "content-type": "application/json", apikey: sb.key }, body: force ? '{"fresh":true}' : "{}", signal: ac?.signal })
      .then(r => r.json()).then(j => { if (!j || !Array.isArray(j.jobs)) throw new Error(j?.error || "Couldn't load the jobs"); JOBS = j; jobsAt = Date.now(); return j; })
      .finally(() => { clearTimeout(tm); jobsBusy = null; });
    return jobsBusy;
  }
  const dvLang = () => window.Lang?.get?.() === "dv";
  const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], MON_DV = ["ޖަނަވަރީ", "ފެބުރުއަރީ", "މާރިޗު", "އެޕްރީލް", "މެއި", "ޖޫން", "ޖުލައި", "އޮގަސްޓު", "ސެޕްޓެންބަރު", "އޮކްޓޫބަރު", "ނޮވެންބަރު", "ޑިސެންބަރު"];
  function jobWhen(j) { // the deadline in Maldives time, and how long is left
    if (j.dl == null) return dvLang() ? "ސުންގަޑި ބަލާލައްވާ ގެޒެޓުން" : "See the gazette for the deadline";
    const d = new Date(j.dl + 5 * 3600000), dd = String(d.getUTCDate()).padStart(2, "0"), hm = String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0");
    const left = j.dl - Date.now(), days = Math.floor(left / 86400000), hrs = Math.max(1, Math.round(left / 3600000));
    const when = days >= 1 ? (dvLang() ? `${days} ދުވަސް` : `${days} day${days === 1 ? "" : "s"} left`) : (dvLang() ? `${hrs} ގަޑިއިރު` : `${hrs} hour${hrs === 1 ? "" : "s"} left`);
    return dvLang() ? `ސުންގަޑި: ${dd} ${MON_DV[d.getUTCMonth()]} ${hm} · ${when}` : `Closes ${dd} ${MON_EN[d.getUTCMonth()]} · ${hm} · ${when}`;
  }
  async function showJobs() {
    const pg = root.querySelector(".dg-jobs"), box = root.querySelector(".dg-jobsbox"); pg.classList.remove("hidden");
    jobsQ = ""; const q0 = box.querySelector(".dj-q"); if (q0) q0.value = ""; // 12.6: each time the card opens, the search starts empty
    const X = `<button class="dh-x" data-dg="jclose" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
    if (!JOBS) box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Dhonthi Job Seeker</b><small>Loading jobs…</small></div>${X}</div>`;
    // 11.7: opening the card always looks for new posts on the gazette; the list you had shows meanwhile
    // 12.7: a sync with the job sites at most every 2 hours; opening the card in between shows the list you have
    const due = Date.now() - (+load("ss-jobs-sync", 0) || 0) > 2 * 3600000;
    const had = JOBS; if (had) { jobsShown = 60; jobsSync = due; drawJobs(); if (!due) return; }
    try { await loadJobs(due); if (due) store("ss-jobs-sync", Date.now()); } catch (e) {
      jobsSync = false; if (had && !pg.classList.contains("hidden")) drawJobs(true);
      if (!JOBS) { box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Dhonthi Job Seeker</b><small>Couldn't load the jobs</small></div>${X}</div><button class="btn dg-mbtn" data-dg="jretry"><b>Try again</b></button>`; return; }
    }
    jobsSync = false;
    if (pg.classList.contains("hidden")) return; // closed while loading
    if (had) { const n = JOBS.jobs.filter(j => !had.jobs.some(x => x.u === j.u)).length; drawJobs(true); if (n) opts.toast?.(`${n} new job${n === 1 ? "" : "s"} from the gazette`); return; }
    jobsShown = 60; drawJobs();
  }
  const agoText = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  function drawJobs(keep) {
    const box = root.querySelector(".dg-jobsbox"), top = box.scrollTop, q = jobsQ.trim().toLowerCase();
    const X = `<button class="dh-x" data-dg="jclose" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button>`;
    const now0 = Date.now(), isOpen = j => j.dl == null || j.dl > now0; // 11.7: a post whose deadline has passed is taken off the list (pins too)
    const listed = new Set((JOBS?.jobs || []).map(j => jobId(j.u)));
    for (const id of Object.keys(JPIN)) { const j = JPIN[id]; if (!j || (j.dl != null && j.dl <= now0) || (JOBS && !JOBS.pending && !listed.has(id))) delete JPIN[id]; } // gone from the gazette's open jobs: closed
    store("ss-jobs-pin", JPIN);
    let list = (JOBS?.jobs || []).filter(isOpen);
    if (jobsSort === "new") list.sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || b.u.localeCompare(a.u));
    else if (jobsSort === "post") { const k = j => (j.d || j.t || "").trim(); list.sort((a, b) => k(a).localeCompare(k(b), "dv") || (b.at ?? 0) - (a.at ?? 0)); } // 10.10: by post, A to Z (Thaana order)
    else list.sort((a, b) => (a.dl ?? 9e15) - (b.dl ?? 9e15));
    const readN = list.filter(j => JREAD.has(jobId(j.u))).length, unreadN = list.length - readN;
    const inView = j => jobsView === "all" || (jobsView === "read") === JREAD.has(jobId(j.u));
    const hitT = q ? new Set(list.filter(j => jobMatch(j, q, true))) : null; // 12.5: job titles first, then offices
    const found = (q ? [...list.filter(j => hitT.has(j)), ...list.filter(j => !hitT.has(j) && jobMatch(j, q))] : list).filter(inView);
    const sugg = q.length >= 2 ? [...new Set([...hitT].map(j => (j.d || j.t).trim()))].filter(t => t.toLowerCase() !== q).slice(0, 8) : [];
    const hl = t => { const e = esc(t); if (!q) return e; const i = t.toLowerCase().indexOf(q); return i < 0 ? e : esc(t.slice(0, i)) + "<mark>" + esc(t.slice(i, i + q.length)) + "</mark>" + esc(t.slice(i + q.length)); };
    const now = Date.now(), live = new Map((JOBS?.jobs || []).map(j => [jobId(j.u), j]));
    const pins = Object.keys(JPIN).map(id => live.get(id) || JPIN[id]).filter(j => !q || (j.t + " " + j.o).toLowerCase().includes(q)).sort((a, b) => (a.dl ?? 9e15) - (b.dl ?? 9e15));
    const tops = found.filter(j => !JPIN[jobId(j.u)] && jobTop(j)).sort((a, b) => jobRank(a) - jobRank(b)), rest = found.filter(j => !JPIN[jobId(j.u)] && !jobTop(j));
    const row = j => { const id = jobId(j.u), pinned = !!JPIN[id], closed = j.dl != null && j.dl <= now;
      return `<div class="dj-row${JREAD.has(id) ? " read" : ""}${pinned ? " pin" : ""}${jobTop(j) ? " top" : ""}" data-id="${id}" dir="${/[\u0780-\u07BF]/.test(j.d || j.t) ? "rtl" : "ltr"}"><a class="dj-main" href="${esc(j.u)}" target="_blank" rel="noopener" data-dg="jopen" data-u="${esc(j.u)}"><b class="notr" dir="auto">${hl(j.d || j.t)}</b>${j.d && j.d !== j.t ? `<i class="notr dj-t" dir="auto">${esc(j.t)}</i>` : ""}<small class="notr dj-o" dir="auto">${esc(j.o)}</small>
          <span class="dj-facts"><span class="dj-src-tag">${(dvLang() ? "ސޯސް: " : "Source: ") + (j.src === "mycareer" ? "MyCareer" : j.src === "jobsicle" ? "Jobsicle" : (dvLang() ? "ގެޒެޓު" : "Gazette"))}</span>${!j.s && j.st ? `<span class="dj-sal notr">${esc(/salary|negotiable/i.test(j.st) ? j.st : (dvLang() ? "މުސާރަ " : "Salary ") + j.st)}</span>` : ""}${j.s ? `<span class="dj-sal notr">${dvLang() ? `އަސާސީ މުސާރަ ${j.s.toLocaleString("en")} ރ.` : `Basic salary MVR ${j.s.toLocaleString("en")}`}</span>` : ""}<em class="notr${closed ? " closed" : j.dl != null && j.dl - now < 86400000 ? " soon" : ""}">${closed ? (dvLang() ? "ސުންގަޑި ހަމަވެއްޖެ" : "Closed") : esc(jobWhen(j))}</em></span></a>
        ${(j.a || []).length ? `<div class="dj-att">${j.a.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener" class="notr">${I('<path d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>')}<span>${esc(n)}</span><i>${esc((u.split("?")[0].match(/\.(\w+)$/) || [, ""])[1].toUpperCase())}</i></a>`).join("")}</div>` : ""}
        <div class="dj-acts"><a class="dj-read" href="${esc(j.u)}" target="_blank" rel="noopener" data-dg="jopen" data-u="${esc(j.u)}">${I('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')}<span>Read</span></a><button class="dj-pin" data-dg="jpin" data-u="${esc(j.u)}" aria-pressed="${pinned}">${I('<path d="M9 3h6l-1 6 4 3v2H6v-2l4-3z"/><path d="M12 14v7"/>')}<span>${pinned ? "Unpin" : "Pin"}</span></button><button class="dj-mark${JREAD.has(id) ? " on" : ""}" data-dg="jmark" data-u="${esc(j.u)}" aria-pressed="${JREAD.has(id)}">${I(JREAD.has(id) ? '<path d="M3 12h18"/>' : '<path d="M4 12l5 5L20 6"/>')}<span>${JREAD.has(id) ? "Unread" : "Done"}</span></button></div></div>`; };
    const rows = () => (sugg.length ? `<div class="dj-sugg">${sugg.map(t => `<button class="notr" dir="auto" data-dg="jsugg" data-t="${esc(t)}">${hl(t)}</button>`).join("")}</div>` : "") + (q ? `<p class="dj-progt">${found.length} job${found.length === 1 ? "" : "s"} found</p>` : "") + (pins.length ? `<h4 class="dj-h">Pinned</h4>${pins.map(row).join("")}` : "")
      + (tops.length ? `<h4 class="dj-h dj-ht">Top matches</h4>${tops.map(row).join("")}` : "")
      + (pins.length || tops.length ? `<h4 class="dj-h">All open jobs</h4>` : "")
      + (rest.length ? rest.slice(0, jobsShown).map(row).join("") : `<p class="dg-nobody">${q ? "No jobs match" : jobsView === "unread" ? "All read — nothing new to read" : jobsView === "read" ? "Nothing read yet" : "No jobs match"}</p>`)
      + (rest.length > jobsShown ? `<button class="dh-clear dj-more" data-dg="jmore">Show more</button>` : "");
    if (keep === "list") { const l = box.querySelector(".dj-list"); if (l) { l.innerHTML = rows(); return; } }
    // 12.3: the search box is kept as it is when the card redraws (new posts arriving), so typing, the keyboard and its suggestions are never lost
    const headHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Dhonthi Job Seeker</b><small>${list.length} jobs in Malé</small><small class="dj-sync">${jobsSync ? "Checking the gazette for new posts…" : JOBS?.checked ? "Updated " + agoText(JOBS.checked) : ""}</small></div>${X}</div>`, restHTML = `      <div class="dg-seg dj-sort" role="radiogroup" aria-label="Order"><button role="radio" data-dg="jsort" data-v="new" aria-checked="${jobsSort === "new"}">Newest</button><button role="radio" data-dg="jsort" data-v="soon" aria-checked="${jobsSort === "soon"}">Closing soon</button><button role="radio" data-dg="jsort" data-v="post" aria-checked="${jobsSort === "post"}">Title A–Z</button></div>
      <div class="dg-seg dj-view" role="radiogroup" aria-label="Show"><button role="radio" data-dg="jview" data-v="unread" aria-checked="${jobsView === "unread"}">To read <i>${unreadN}</i></button><button role="radio" data-dg="jview" data-v="read" aria-checked="${jobsView === "read"}">Read <i>${readN}</i></button><button role="radio" data-dg="jview" data-v="all" aria-checked="${jobsView === "all"}">All <i>${list.length}</i></button></div>
      <div class="dj-prog" aria-hidden="true"><i style="width:${list.length ? (100 * readN / list.length).toFixed(1) : 0}%"></i></div><p class="dj-progt">${readN} of ${list.length} read</p>
      ${JOBS?.pending ? `<p class="dj-pend">Checking ${JOBS.pending} more notices for Malé jobs…</p>` : ""}
      <div class="dj-list th-keep">${rows()}</div>
      <p class="dj-src">Jobs in the Malé area (Malé, Hulhumalé, Villimalé) from the Maldives Government Gazette (gazette.gov.mv), MyCareer (mycareer.gov.mv) and Jobsicle (jobsicle.mv). Tap Read to see the full post and apply there. A job you read moves to Read; Done moves it there without opening it.</p>`, old = box.querySelector(":scope > .dj-q");
    if (old) { [...box.children].forEach(e => { if (e !== old) e.remove(); }); old.insertAdjacentHTML("beforebegin", headHTML); old.insertAdjacentHTML("afterend", restHTML); }
    else {
      box.innerHTML = headHTML + `<input class="dj-q" type="search" dir="auto" placeholder="Search job titles or offices" value="${esc(jobsQ)}" aria-label="Search job titles or offices" autocomplete="off">` + restHTML;
      const inp = box.querySelector(".dj-q"); inp.addEventListener("input", () => { jobsQ = inp.value; jobsShown = 60; drawJobs("list"); });
    }
    box.scrollTop = keep ? top : 0;
  }
  // ---------- Sharing: invite by email, WhatsApp, Viber or SMS, and the app's download links ----------
  // The Google Play app (its user agent says ShaiDiguPlay) points to its Play Store page, never to the APK file
  const PLAYAPP = /ShaiDiguPlay/.test(navigator.userAgent), STORE = "https://play.google.com/store/apps/details?id=mv.shaidigu.app";
  const SITE = "https://huxsiraj-gif.github.io/shai-digu/", APK = PLAYAPP ? STORE : SITE + "get/"; // 10.0: one page that downloads on Android and shows the install steps on iPhone
  // 9.6: iPhone too (Safari → Share → Add to Home Screen) until the App Store app is out
  const appText = () => `Get Kaadu (Digu and Bondi):\n• Android app: ${APK}\n• iPhone: ${SITE}get/ (open in Safari, tap Share, then Add to Home Screen)\n• Or play in your browser: ${SITE}`;
  // 10.1: a message just for iPhone users, with the steps to put Kaadu on the Home Screen
  const iosText = () => `Install Kaadu on iPhone:\n1. Open this link in Safari: ${SITE}get/\n   (If it opens inside WhatsApp or Viber, tap ••• and Open in Safari)\n2. Tap the Share button (the square with an arrow)\n3. Tap Add to Home Screen, then Add\nKaadu then opens from its own icon, like an app.`;
  let shareNow = null, shareFor = "all";
  function shareSheet(title, subject, text, keep) {
    if (!keep) shareFor = "all";
    const intro = text.split("\n\n")[0]; shareNow = { title, subject, text, intro };
    text = shareFor === "ios" ? intro + "\n\n" + iosText() : text; shareNow.full = text;
    const enc = encodeURIComponent, box = root.querySelector(".dg-sharebox");
    const opt = (href, cls, icon, label) => `<a class="ds-opt ${cls}" href="${href}" target="_blank" rel="noopener"${cls === "vb" ? ' data-dg="sviber"' : ""}>${icon}<span>${label}</span></a>`;
    box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>${esc(title)}</b><small>Send it by email, chat or social media</small></div><button class="dh-x" data-dg="sclose" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      <div class="dg-seg ds-for" role="radiogroup" aria-label="Who is it for"><button role="radio" data-dg="sfor" data-v="all" aria-checked="${shareFor === "all"}">All phones</button><button role="radio" data-dg="sfor" data-v="ios" aria-checked="${shareFor === "ios"}">iPhone users</button></div>
      <pre class="ds-text notr" dir="ltr">${esc(text)}</pre>
      <div class="ds-grid">
        ${opt(`mailto:?subject=${enc(subject)}&body=${enc(text)}`, "mail", I('<path d="M4 5h16v14H4z"/><path d="M4 7l8 6 8-6"/>'), "Email")}
        ${opt(`https://wa.me/?text=${enc(text)}`, "wa", I('<path d="M20 12a8 8 0 0 1-11.8 7L4 20l1.1-4.1A8 8 0 1 1 20 12z"/><path d="M9 9.5c.3 1.8 2.6 4.3 4.6 4.8l1-1.1 1.6.8c-.2 1-1.1 1.6-2 1.5-2.9-.4-6-3.4-6.5-6.3-.1-.9.5-1.8 1.5-2l.8 1.6z"/>'), "WhatsApp")}
        ${opt(`viber://forward?text=${enc(shareFor === "ios" ? intro + ` iPhone: open ${SITE}get/ in Safari, tap Share, then Add to Home Screen` : intro + ` Android & iPhone: ${SITE}get/ · Web: ${SITE}`)}`, "vb", I('<path d="M7 4h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-5l-4 3v-3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z"/>'), "Viber")}
        ${opt(`https://www.facebook.com/sharer/sharer.php?u=${enc(SITE)}&quote=${enc(text)}`, "fb", I('<path d="M14 8h2.5V4.5H14A4 4 0 0 0 10 8.5V11H7.5v3.5H10V21h3.5v-6.5H16l.5-3.5h-3v-2a1 1 0 0 1 1-1z"/>'), "Facebook")}
        ${opt(`https://t.me/share/url?url=${enc(SITE)}&text=${enc(text)}`, "tg", I('<path d="M21 4 3 11l6 2 2 6 3-4 5 4z"/><path d="M9 13l9-7"/>'), "Telegram")}
        ${opt(`https://twitter.com/intent/tweet?text=${enc(text)}`, "x", I('<path d="M4 4l16 16M20 4 4 20"/>'), "X")}
        ${opt(`sms:?body=${enc(text)}`, "sms", I('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>'), "SMS")}
        <button class="ds-opt cp" data-dg="scopy">${I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>')}<span>Copy</span></button>
        ${navigator.share ? `<button class="ds-opt more" data-dg="smore">${I('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>')}<span>More apps</span></button>` : ""}
      </div>`;
    root.querySelector(".dg-share").classList.remove("hidden");
  }
  // ---------- About Digu: what the app is, the game, the rules, and who to contact ----------
  function showAbout() {
    const box = root.querySelector(".dg-aboutbox");
    box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>About Kaadu</b><small>Digu and Bondi · Maldivian card games</small></div><button class="dh-x" data-dg="aclose" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      <div class="da-row da-top"><button class="dg-btn" data-dg="help">${I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>')}<span>How to play</span></button><button class="dg-btn" data-dg="shareapp">${I('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>')}<span>Share app</span></button></div>
      <section class="dm-card da-sec"><h4>Welcome</h4><p>Digu is the much-loved Maldivian rummy card game, now on your phone. Play against bot players any time, even offline, or play with friends on their own phones: make a table, share its 6-digit code, and play together with chat.</p></section>
      <section class="dm-card da-sec da-ded"><span class="da-heart" aria-hidden="true">${I('<path d="M12 20.5C6 16.4 2.5 12.9 2.5 8.8 2.5 6 4.7 4 7.3 4c2 0 3.6 1.1 4.7 2.7C13.1 5.1 14.7 4 16.7 4c2.6 0 4.8 2 4.8 4.8 0 4.1-3.5 7.6-9.5 11.7z"/>')}</span><h4>With love</h4><p>This app is dedicated to my loving daughters <b>Sahaa</b> and <b>Shaikha</b>.</p></section>
      <section class="dm-card da-sec"><h4>The game</h4><ul>
        <li>One pack of 52 cards, 2 to 4 players. Everyone gets 10 cards; the rest is the pack.</li>
        <li>The player who starts gets 11 cards and throws one away first. Each round the playing order is shuffled.</li>
        <li>On your turn take a card from the pack or the discard pile, then throw one away. You have 25 seconds.</li>
        <li>Build your 10 cards into groups of 3 · 3 · 4: runs (one suit in order) or sets (the same number). Then call <b>Digu!</b></li></ul></section>
      <section class="dm-card da-sec"><h4>Points</h4><ul>
        <li>The winner gets <b>+100</b> plus the points of their own 10 cards. Everyone else: their cards in groups of three count plus, and the cards left over count minus.</li>
        <li>Ace 15 · J Q K 10 · other cards their number.</li>
        <li>A Digu with all 10 cards in <b>one suit</b> wins <b>1000</b> points and ends the game.</li>
        <li>Leaving a game with real players costs <b>−100</b> points.</li>
        <li>When you're one card from Digu, a private 🔒 tag shows on your seat; tap it if you want to tell everyone.</li></ul>
        <button class="dg-btn da-how" data-dg="help">${I('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>')}<span>How to play, step by step</span></button></section>
      <section class="dm-card da-sec"><h4>Get the app</h4><p>Digu runs in any browser, and there's an Android app with notifications for invites.</p>
        <div class="da-row"><a class="dg-btn${window.ShaiDiguApp && !PLAYAPP ? " hidden" : ""}" href="${APK}" target="_blank" rel="noopener">${I('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}<span>Android app</span></a><button class="dg-btn" data-dg="shareapp">${I('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>')}<span>Share app</span></button></div></section>
      <section class="dm-card da-sec da-owner"><h4>Contact</h4><p>Made by <b>Hussain Siraj</b>. For any questions, ideas or problems, get in touch:</p>
        <div class="da-row"><a class="dg-btn" href="mailto:huxsiraj@gmail.com?subject=${encodeURIComponent("About Digu")}">${I('<path d="M4 5h16v14H4z"/><path d="M4 7l8 6 8-6"/>')}<span>huxsiraj@gmail.com</span></a><a class="dg-btn" href="tel:7652298">${I('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>')}<span>7652298</span></a></div></section>
      <p class="da-legal"><a href="${SITE}privacy.html" target="_blank" rel="noopener">Privacy policy</a> · <a href="${SITE}delete-account.html" target="_blank" rel="noopener">Delete your data</a></p>
      ${opts.about ? `<p class="da-ver">${esc(opts.about())}</p>` : ""}`;
    root.querySelector(".dg-aboutpg").classList.remove("hidden"); box.scrollTop = 0;
  }
  // ---------- Owner admin (only shown, and only answered by the server, for the app's owner profile) ----------
  const ADM = { tab: "players", q: "", data: null, renaming: null, bots: null, brenaming: null };
  const admAgo = t => { const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 2 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
  async function showAdmin() {
    const box = root.querySelector(".dg-adminbox");
    root.querySelector(".dg-adminpg").classList.remove("hidden");
    if (!ADM.data) box.innerHTML = `<div class="dm-head"><div class="dm-brand"><b>Owner admin</b><small>Loading…</small></div></div>`;
    try { ADM.data = await api("admin", { ...meArgs(), q: ADM.q }); drawAdmin(); }
    catch (e) { box.innerHTML = `<div class="dm-head"><div class="dm-brand"><b>Owner admin</b><small>${esc(e.message)}</small></div><button class="dh-x" data-dg="aclose2" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>`; }
  }
  function drawAdmin() {
    const d = ADM.data, box = root.querySelector(".dg-adminbox"); if (!d) return;
    const st = d.stats, tile = (v, l) => `<span><b>${v}</b><small>${l}</small></span>`;
    const tab = (t, l) => `<button role="tab" aria-selected="${ADM.tab === t}" data-dg="atab" data-t="${t}">${l}</button>`;
    const act = (x, d2, label, cls = "") => `<button class="dg-sbtn ${cls}" data-dg="aact" data-id="${x.id}" data-do="${d2}">${label}</button>`;
    const players = d.players.map(x => `<div class="da-p${x.banned ? " ban" : ""}">
        ${okAv(x.av) ? avSpan(x.av) : ""}<div class="da-pi"><b>${esc(x.name)}${x.owner ? ' <em class="da-own">owner</em>' : ""}${x.banned ? ' <em class="da-bad">banned</em>' : ""}${x.hidden ? ' <em class="da-hid">hidden</em>' : ""}</b>
        <small>Code ${esc(x.tag)} · ${admAgo(x.seen)} · ${x.matches} match${x.matches === 1 ? "" : "es"}</small></div>
        ${ADM.renaming === x.id ? `<div class="da-rrow"><input class="da-ren" maxlength="12" value="${esc(x.name)}" aria-label="New name"><button class="dg-sbtn go" data-dg="arensave">Save</button></div>`
          : `<div class="da-acts"><button class="dg-sbtn" data-dg="aren" data-id="${x.id}">Rename</button><label class="dg-sbtn da-setph">${x.photo ? "Change photo" : "Set photo"}<input class="dg-photoin" type="file" accept="image/*" data-for="${x.id}" data-name="${esc(x.name)}" aria-label="Set ${esc(x.name)}'s photo"></label>${x.photo ? act(x, "nophoto", "Remove photo", "warn") : ""}${x.owner ? "" : act(x, x.hidden ? "unhide" : "hide", x.hidden ? "Unhide" : "Hide") + act(x, x.banned ? "unban" : "ban", x.banned ? "Unban" : "Ban", x.banned ? "" : "warn") + act(x, "delete", "Delete", "warn")}</div>`}
      </div>`).join("") || `<p class="dg-nobody">No players match.</p>`;
    const tables = d.tables.map(t => `<div class="da-p"><div class="da-pi"><b>Table #${esc(t.code)} <em class="da-own">${t.status === "play" ? `playing · round ${t.round}${t.rounds ? "/" + t.rounds : ""}` : "waiting"}</em></b>
        <small>${t.players.map(x => esc(x.name) + (x.bot ? " (bot)" : "")).join(", ")} · ${t.chat} chat · ${admAgo(t.at)}</small></div>
        <div class="da-acts">${t.chat ? `<button class="dg-sbtn" data-dg="atbl" data-code="${t.code}" data-do="clearchat">Clear chat</button>` : ""}<button class="dg-sbtn warn" data-dg="atbl" data-code="${t.code}" data-do="close">Close table</button></div></div>`).join("") || `<p class="dg-nobody">No open tables right now.</p>`;
    box.innerHTML = `<div class="dm-head"><span class="dm-logo" aria-hidden="true">${LOGO}</span><div class="dm-brand"><b>Owner admin</b><small>Only you can see this</small></div><button class="dh-x" data-dg="aclose2" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      <div class="dh-stats">${tile(st.players, "players")}${tile(st.today, "today")}${tile(st.week, "this week")}${tile(st.tables, "tables")}${tile(st.banned, "banned")}</div>
      <div class="df-tabs" role="tablist">${tab("players", "Players")}${tab("bots", "Bots")}${tab("tables", `Tables${st.playing ? ` · ${st.playing} playing` : ""}`)}</div>
      ${ADM.tab === "players" ? `<div class="da-srch"><input class="da-q" maxlength="16" enterkeyhint="search" placeholder="Search name or friend code" value="${esc(ADM.q)}" aria-label="Search players"><button class="dg-sbtn go" data-dg="asearch">Search</button></div><div class="da-list">${players}</div>`
        : ADM.tab === "bots" ? botsAdmin() : `<div class="da-list">${tables}</div>`}`;
  }
  // 8.4: the owner manages the bots: add, rename, photo, delete
  function botsAdmin() {
    if (!ADM.bots) { api("abots", meArgs()).then(j => { ADM.bots = j.bots; setBots(j.bots); if (ADM.tab === "bots") drawAdmin(); }).catch(e => opts.toast?.(e.message)); return `<p class="dg-nobody">Loading bots…</p>`; }
    const rows = ADM.bots.map(x => `<div class="da-p">${botFace(x.name, "", x.look, x.photo ? "ph:" + x.photo : null)}<div class="da-pi"><b>${esc(x.name)}</b><small>${x.photo ? "Photo" : x.look ? "Drawn face" : "Letter"} · plays in games with bots</small></div>
      ${ADM.brenaming === x.id ? `<div class="da-rrow"><input class="da-bren" maxlength="12" value="${esc(x.name)}" aria-label="New name"><button class="dg-sbtn go" data-dg="abrensave">Save</button></div>`
        : `<div class="da-acts"><button class="dg-sbtn" data-dg="abren" data-id="${x.id}">Rename</button><label class="dg-sbtn da-setph">${x.photo ? "Change photo" : "Set photo"}<input class="dg-photoin" type="file" accept="image/*" data-for="bot:${x.id}" data-name="${esc(x.name)}" aria-label="Set ${esc(x.name)}'s photo"></label>${x.photo ? `<button class="dg-sbtn" data-dg="abot" data-id="${x.id}" data-do="nophoto">Remove photo</button>` : ""}<button class="dg-sbtn warn" data-dg="abot" data-id="${x.id}" data-do="delete">Delete</button></div>`}</div>`).join("");
    return `<div class="da-srch"><input class="da-bnew" maxlength="12" enterkeyhint="done" placeholder="New bot's name" aria-label="New bot's name"><button class="dg-sbtn go" data-dg="abadd">Add bot</button></div>
      <p class="da-note">${ADM.bots.length} bots. Games pick bots from this list at random; a table can need up to 6, so at least 6 stay.</p><div class="da-list">${rows}</div>`;
  }
  function botAct(id, what, name) {
    const x = ADM.bots?.find(b => b.id === id);
    const go = async () => { try { const j = await api("abot", { ...meArgs(), id, do: what, name }); ADM.bots = j.bots; ADM.brenaming = null; setBots(j.bots);
      opts.toast?.({ add: `${name} added`, rename: "Renamed", delete: `${x?.name} deleted`, nophoto: "Photo removed" }[what] || "Done"); drawAdmin(); } catch (e) { opts.toast?.(e.message); } };
    if (what === "delete") askConfirm(`Delete ${esc(x?.name || "this bot")}?`, "This bot stops playing in new games. Games already going keep it until they end.", "Delete", go, "Cancel"); else go();
  }
  function adminAct(id, what, name) {
    const x = ADM.data?.players.find(p => p.id === id); if (!x) return;
    const go = async () => { try { await api("aplayer", { ...meArgs(), id, do: what, name }); ADM.renaming = null; opts.toast?.({ rename: "Renamed", hide: `${x.name} is hidden from the players list`, unhide: `${x.name} is shown again`, ban: `${x.name} is banned`, unban: `${x.name} can play again`, delete: `${x.name} was deleted`, nophoto: `${x.name}'s photo was removed` }[what]); showAdmin(); } catch (e) { opts.toast?.(e.message); } };
    if (what === "ban") askConfirm(`Ban ${esc(x.name)}?`, "They can't use their profile for online play, friends or invites, and they disappear from the players list. You can unban them later.", "Ban", go, "Cancel");
    else if (what === "delete") askConfirm(`Delete ${esc(x.name)}?`, "Their profile, friends, invites and match history are deleted for good. This can't be undone.", "Delete", go, "Cancel");
    else go();
  }
  function adminTable(code, what) {
    const go = async () => { try { await api("atable", { ...meArgs(), code, do: what }); opts.toast?.(what === "close" ? `Table #${code} closed` : "Chat cleared"); showAdmin(); } catch (e) { opts.toast?.(e.message); } };
    if (what === "close") askConfirm(`Close table #${code}?`, "Everyone at the table is sent back to the main page and the game ends.", "Close table", go, "Cancel"); else go();
  }
  // ---------- Bondi (lib/bondi.js): a second game, against bots, using Digu's faces, cards and sheets ----------
  const BONDI_UI = {
    record: win => localRecord(win, true), // 5.1: a Bondi match against the computer counts in Played and Won
    I, face: (id, cls) => face(id, cls), youAv: () => avSpan(myPic()), myName: () => ME?.name || load(NKEY, "") || "",
    botAv: (name, av, lk) => botFace(name, "", lk, av), botNames: () => BOTS,
    toast: m => opts.toast?.(m), confirm: (t, b, ok, fn, alt) => askConfirm(t, b, ok, fn, undefined, undefined, alt), confirmOpen: () => !root.querySelector(".dg-confirm").classList.contains("hidden"),
    home: () => openMenu(), fan: () => LOGO,
    yourTurn: () => { turnBanner(); if (alertOn) { buzz(); chime(); } },
    turn: () => opts.turn?.(), wantTurn: () => !!opts.wantTurn?.(), canTurn: () => !!opts.turn,
    friends: () => { gamePick = "bondi"; store("ss-digu-game", gamePick); if (!roundsPick) roundsPick = 5; paused = true; root.querySelector(".dg-menu").classList.add("hidden"); showOnline("create"); },
    personAv: (av, name, i) => okAv(av) ? avSpan(av) : `<span class="dg-av dg-ini" style="--c:${SEAT_C[i % 5]}"><em>${initial(name)}</em></span>`,
  };
  let bondiLoading = null;
  // A friends table playing Bondi: Digu keeps the table (polling, chat, leaving); the Bondi screen draws it and sends moves
  const BONDI_NET = {
    act: (a, extra) => act(a, extra), leave: () => onlineClick("oleave"), menu: () => { bondiShown = false; openMenu(); }, chat: () => chatOpen(true),
    unread: () => unread(), code: () => ON?.code, emoji: () => emoTray(),
  };
  function showBondiTable(v) {
    if (root.querySelector(".dg-menu").classList.contains("hidden")) bondiShown = true; // not while the main menu is open over the table
    const go = () => { if (bondiShown && ON?.view?.game === "bondi" && ON.view.status !== "lobby") window.Bondi.online(root, BONDI_UI, ON.view, BONDI_NET); };
    if (window.Bondi) { go(); return; }
    bondiLoading ||= new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "lib/bondi.js?v=" + window.Digu.build; sc.onload = ok; sc.onerror = () => { bondiLoading = null; no(); }; document.head.append(sc); });
    bondiLoading.then(go, () => opts.toast?.("Couldn't load Bondi. Check your internet and try again."));
  }
  let bondiShown = false;
  function openBondi(mode) {
    const go = () => { root.querySelector(".dg-menu").classList.add("hidden"); window.Bondi.open(root, BONDI_UI, mode); };
    if (window.Bondi) { go(); return; }
    bondiLoading ||= new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "lib/bondi.js?v=" + window.Digu.build; sc.onload = ok; sc.onerror = () => { bondiLoading = null; no(); }; document.head.append(sc); });
    bondiLoading.then(go, () => opts.toast?.("Couldn't load Bondi. Check your internet and try again."));
  }
  // Score sheet: points of a game played with real cards (lib/score.js, loaded when first opened)
  let scoreLoading = null;
  const SCORE_UI = { I, toast: m => opts.toast?.(m), home: () => openMenu(), myName: () => ME?.name || load("ss-digu-name", "") || "",
    confirm: (t, b, ok, fn) => askConfirm(t, b, ok, fn, "Cancel"), confirmOpen: () => !root.querySelector(".dg-confirm").classList.contains("hidden") };
  function openScore() {
    const go = () => { root.querySelector(".dg-menu").classList.add("hidden"); window.Score.open(root, SCORE_UI); };
    if (window.Score) { go(); return; }
    scoreLoading ||= new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "lib/score.js?v=" + window.Digu.build; sc.onload = ok; sc.onerror = () => { scoreLoading = null; no(); }; document.head.append(sc); });
    scoreLoading.then(go, () => opts.toast?.("Couldn't load the score sheet. Check your internet and try again."));
  }
  function askConfirm(title, body, ok, fn, no = "Keep playing", okCls = "dg-danger", alt = null) { // alt: a third choice { label, fn } (6.9: New game)
    confirmOk = fn; confirmAlt = alt?.fn || null;
    const el = root.querySelector(".dg-confirm");
    // A round icon that matches the question: a door to leave, a person to remove, arrows for a new game, a letter for an invite
    const ic = okCls === "dg-go" ? '<path d="M4 6h16v12H4z"/><path d="M4 7l8 6 8-6"/>'
      : /^Remove/.test(title) ? '<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6M16 11h6"/>'
      : /new game/i.test(title) ? '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>'
      : '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>';
    el.firstElementChild.innerHTML = `<span class="dk-ic ${okCls === "dg-go" ? "go" : "warn"}">${I(ic)}</span><h3>${title}</h3><p class="dg-lead">${body}</p><button class="btn ${okCls} dk-ok" data-dg="cyes">${ok}</button>${alt ? `<button class="btn dk-ok dk-alt" data-dg="calt">${alt.label}</button>` : ""}<button class="dk-no" data-dg="cno">${no}</button>`;
    el.classList.remove("hidden");
  }
  function show(el, o = {}) {
    opts = o;
    sortMode = load("ss-digu-sort", "group");
    roundsPick = +load("ss-digu-rounds", 5); if (!ROUND_OPTS.includes(roundsPick)) roundsPick = 5;
    if (root !== el) { root = el; build(); }
    if (!D) { newGame(); fresh = true; } // 8.8: games with bots aren't kept: opening the app starts fresh
    playersPick = +load("ss-digu-players", 4); if (![2, 3, 4].includes(playersPick)) playersPick = 4;
    render();
    if (ON) { poll(); friendsTick(); if (ON.view?.status === "lobby") showOnline("lobby"); return; } // back to the friends table
    if (!ME && !load(NKEY, "")) { paused = true; clearTimeout(timer); timer = null; showOnline("welcome"); return; } // first open: your name first
    if (load(OKEY, null)) { resumeTable(); friendsTick(); return; } // you were at a friends table: go straight back to it
    openMenu(); // every visit opens on the menu: carry on, or start a new game
    friendsTick();
  }
  function hide() { window.Bondi?.hide(); clearTimeout(timer); timer = null; clearTimeout(pollT); pollT = null; clearTimeout(frT); frT = null; if (D) save(); }
  // build: must match GAME_BUILD in app.js; the app refetches a copy that doesn't.
  // The phone's Back button (Android app): close what's on top, step back to the main menu; false at the menu itself.
  function back() {
    if (!root || !root.isConnected || root.offsetParent === null) return false;
    const vis = s => { const el = root.querySelector(s); return el && !el.classList.contains("hidden"); };
    if (vis(".dg-confirm")) { root.querySelector(".dg-confirm [data-dg=cno]")?.click() || root.querySelector(".dg-confirm").classList.add("hidden"); return true; }
    if (window.Bondi?.isOpen()) return window.Bondi.back();
    if (window.Score?.isOpen()) return window.Score.back();
    if (vis(".dg-help")) { root.querySelector(".dg-help").classList.add("hidden"); return true; }
    if (vis(".dg-adminpg")) { root.querySelector(".dg-adminpg").classList.add("hidden"); return true; }
    if (vis(".dg-share")) { root.querySelector(".dg-share").classList.add("hidden"); return true; }
    if (vis(".dg-aboutpg")) { root.querySelector(".dg-aboutpg").classList.add("hidden"); return true; }
    if (vis(".dg-jobs")) { root.querySelector(".dg-jobs").classList.add("hidden"); return true; }
    if (vis(".dg-hist")) { if (root.querySelector(".dg-histbox [data-dg=hlist]")) showHistory(-1); else root.querySelector(".dg-hist").classList.add("hidden"); return true; }
    if (chatIsOpen) { chatOpen(false); return true; }
    if (vis(".dg-online")) { if (onScreen === "welcome") return false; onlineClick("oback"); return true; }
    if (vis(".dg-menu")) { if (ON) { toTable(); return true; } return false; }
    if (!ON && live()) { quitGame(); return true; } // 8.8: leaving a game with bots ends it (asked first)
    openMenu(); return true;
  }
  window.Digu = { build: 211, show, hide, back, render: () => { if (root && D) render(); window.Bondi?.render(); }, _t: { melds, cover, isDigu, oneAway, worth, bestThrow } };
})();
