// Bondi: a Maldivian shedding game, against bots. Rules from "Maldivian card games: rules, language and history"
// (The Playing-Card 37/3) and pagat.com: 2-7 players, all 52 cards dealt. Whoever holds the A♠ leads any card, and
// everyone must follow suit; Aces are high. If everyone follows, the trick is put aside (the highest card leads next).
// If someone can't follow, the trick stops and all its cards go to the player who played the highest card of the
// led suit, who leads next. Every player who gets out of cards wins the round; the others play on, and the cards of the
// last player left (the bondibui) are counted: Ace 15, J Q K 10, others their number, as penalty points.
// Ranga Bondi: a player who can't follow may give as many cards of one other suit as they like.
(() => {
  const BUILD = 1;
  const KEY = "ss-bondi", SET = "ss-bondi-set";
  const SUITS = ["♠", "♥", "♦", "♣"], RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const BOTS = ["Maain", "Humaid", "Layaan", "Nanna", "Onbe", "Shai", "Sahaa"];
  const card = id => ({ id, s: Math.floor(id / 13), r: id % 13 + 1 });
  const power = id => { const r = id % 13 + 1; return r === 1 ? 14 : r; }; // Aces high
  const value = id => { const r = id % 13 + 1; return r === 1 ? 15 : r > 10 ? 10 : r; };
  const suitOf = id => Math.floor(id / 13);
  const cname = id => RANKS[id % 13 + 1] + SUITS[suitOf(id)];
  const V = (S, p, he, you) => S.names[p] + " " + (p === 0 ? you : he); // "Maain leads" / "You lead"
  const NEXT_MS = 10000, BOT_MS = 900, TRICK_MS = 2000, CUT_MS = 3000, MIN_SEE = 1600; // 5.1 MIN_SEE: the finished trick always stays up this long // 3.100: the last cards stay up long enough to see who played what

  // ---------- Rules (pure: no screen, so they can be tested on their own) ----------
  function newMatch({ n = 4, rounds = 5, ranga = false, names } = {}) {
    const S = { v: 1, n, rounds, ranga, round: 0, names: names || ["You", ...(U?.botNames?.() || BOTS).slice(0, n - 1)], score: Array(n).fill(0), hist: [], bb: [], over: null };
    deal(S); return S;
  }
  function deal(S, rnd = Math.random) {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    S.round++; S.hands = Array.from({ length: S.n }, () => []);
    const start = Math.floor(rnd() * S.n); deck.forEach((id, k) => S.hands[(start + k) % S.n].push(id));
    S.starter = S.hands.findIndex(h => h.includes(0)); // whoever holds the A♠ starts, with any card
    S.leader = S.starter;
    S.first = false; S.trick = []; S.led = null; S.seq = []; S.out = []; S.gone = 0; S.last = null; S.over = null;
    S.msg = `${S.leader === 0 ? "You have" : S.names[S.leader] + " has"} the A♠ and start${S.leader === 0 ? "" : "s"} round ${S.round}`;
    startTrick(S, S.leader);
  }
  // The players in a trick: everyone still holding cards, in seat order from the leader
  function startTrick(S, leader) {
    S.trick = []; S.led = null;
    S.seq = []; for (let k = 0; k < S.n; k++) { const p = (leader + k) % S.n; if (S.hands[p].length) S.seq.push(p); }
    S.leader = leader; S.turn = leader;
  }
  // What p may play now: a list of single cards, or (Ranga, when cutting) any set of cards of one suit
  function legal(S, p) {
    const h = S.hands[p];
    if (S.turn !== p || S.over) return [];
    if (!S.trick.length) return S.first ? h.filter(id => id === 0) : h.slice();
    const follow = h.filter(id => suitOf(id) === S.led);
    return follow.length ? follow : h.slice();
  }
  const mustCut = (S, p) => S.trick.length > 0 && !S.hands[p].some(id => suitOf(id) === S.led);
  function canPlay(S, p, ids) {
    if (!ids.length || S.turn !== p || S.over) return false;
    const ok = legal(S, p); if (!ids.every(id => ok.includes(id))) return false;
    if (ids.length === 1) return true;
    // several cards: only Ranga Bondi, only when cutting, all of one suit
    return S.ranga && mustCut(S, p) && ids.every(id => suitOf(id) === suitOf(ids[0])) && new Set(ids).size === ids.length;
  }
  // Play cards; returns what happened ("play", "cut" or "away") with the trick, so the screen can show it
  function play(S, p, ids) {
    if (!canPlay(S, p, ids)) throw new Error("Not a legal play");
    S.hands[p] = S.hands[p].filter(id => !ids.includes(id));
    const cut = S.trick.length > 0 && suitOf(ids[0]) !== S.led, M = memOf(S); M.known[p] = M.known[p].filter(id => !ids.includes(id));
    if (!S.trick.length) S.led = suitOf(ids[0]);
    S.trick.push({ p, ids: ids.slice() }); S.first = false;
    if (!S.hands[p].length && !S.out.includes(p)) S.out.push(p); // out in the order they played
    const nm = S.names[p];
    if (cut) { // the trick stops: the highest card of the led suit picks the lot up
      let w = -1, best = -1;
      for (const t of S.trick) for (const id of t.ids) if (suitOf(id) === S.led && power(id) > best) { best = power(id); w = t.p; }
      const all = S.trick.flatMap(t => t.ids);
      S.hands[w].push(...all);
      M.void[p][S.led] = 1; M.known[w].push(...all); all.forEach(id => { M.void[w][suitOf(id)] = 0; }); // 6.7: what everyone at the table saw
      S.last = { kind: "cut", trick: S.trick, winner: w, by: p, count: all.length, led: S.led };
      S.msg = `${nm} cut with ${ids.length > 1 ? ids.length + " cards" : cname(ids[0])} — ${V(S, w, "picks", "pick")} up ${all.length} card${all.length === 1 ? "" : "s"}`;
      markOut(S); if (endCheck(S)) return "cut";
      startTrick(S, w); return "cut";
    }
    S.msg = `${nm} played ${cname(ids[0])}`;
    return advance(S);
  }
  // Next player in this trick, or, if everyone in it has played, put it away
  function advance(S) {
    const next = S.seq.find(q => !S.trick.some(t => t.p === q));
    if (next != null) { S.turn = next; markOut(S); return endCheck(S) ? "away" : "play"; }
    if (!S.trick.length) { markOut(S); if (endCheck(S)) return "away"; startTrick(S, holderFrom(S, S.leader)); return "play"; }
    let w = S.trick[0].p, best = -1;
    for (const t of S.trick) if (power(t.ids[0]) > best) { best = power(t.ids[0]); w = t.p; }
    S.gone += S.trick.flatMap(t => t.ids).length; memOf(S).gone.push(...S.trick.flatMap(t => t.ids));
    S.last = { kind: "away", trick: S.trick, winner: w, led: S.led };
    S.msg = `Everyone followed — trick set aside. ${S.hands[w].length ? V(S, w, "leads next", "lead next") : V(S, w, "is out", "are out")}`;
    markOut(S); if (endCheck(S)) return "away";
    const lead = holderFrom(S, w); // an empty-handed winner passes the lead on
    if (lead !== w) S.msg = `Everyone followed — trick set aside. ${V(S, w, "is out", "are out")}, ${V(S, lead, "leads", "lead")}`;
    startTrick(S, lead); return "away";
  }
  const holderFrom = (S, p) => { for (let k = 0; k < S.n; k++) { const q = (p + k) % S.n; if (S.hands[q].length) return q; } return p; };
  const holders = S => S.hands.map((h, p) => h.length ? p : -1).filter(p => p >= 0);
  function markOut(S) {
    S.out = S.out.filter(p => !S.hands[p].length); // picking cards up puts you back in
    for (let p = 0; p < S.n; p++) if (!S.hands[p].length && !S.out.includes(p)) S.out.push(p);
  }
  // 4.7 points: going out 1st 15, 2nd 10, 3rd 5 (up to 4 players); with more players, shared out by ratio
  // from 15 down; the bondibui gets 0. The match goes to the most rounds won, then points, then fewer bondibui.
  const bPts = (n, i) => n <= 4 ? ([15, 10, 5][i] ?? 0) : Math.round(15 * (n - 1 - i) / (n - 1));
  const outPts = (S, i) => bPts(S.n, i);
  // The round ends when one player (or nobody) still holds cards
  function endCheck(S, loserGiven) {
    const hs = holders(S);
    if (loserGiven == null && hs.length > 1) return false;
    const loser = loserGiven ?? (hs.length ? hs[0] : -1);
    const left = loser >= 0 ? S.hands[loser].length : 0, minus = Math.min(5, left);
    const delta = Array(S.n).fill(0);
    S.out.forEach((p, i) => { delta[p] = outPts(S, i); });
    if (loser >= 0) delta[loser] = 0;
    delta.forEach((d, p) => { S.score[p] += d; });
    S.hist[S.round - 1] = delta; (S.bb ||= [])[S.round - 1] = loser;
    S.over = { loser, pts: minus, delta, out: S.out.slice(), hand: loser >= 0 ? S.hands[loser].slice() : [], final: !!S.rounds && S.round >= S.rounds };
    S.msg = loser >= 0 ? `${V(S, loser, "is", "are")} the bondibui with ${left} card${left === 1 ? "" : "s"} left` : "Everyone went out together";
    if (S.trick.length && S.last?.trick !== S.trick) S.last = { kind: "end", trick: S.trick, winner: S.trick[S.trick.length - 1].p, led: S.led }; // 5.8: the round ended mid-trick: keep its last cards to show
    S.trick = []; S.turn = -1; S.offer = null;
    return true;
  }
  // ---------- Take my cards: on your turn, while 3 or more players hold cards ----------
  // Ask: the player who plays after you has 5 cards or fewer: offer to take them. Give: you have 5 or fewer: offer
  // them to the nearest player before you who still holds cards. Yes: the giver goes out in the next place and all
  // their cards go to the other. No: nothing changes, and those two can't ask or offer each other again this round.
  const pairKey = (a, b) => a < b ? a + "-" + b : b + "-" + a;
  function offers(S, p) {
    const out = [];
    if (S.over || S.turn !== p || S.offer || holders(S).length < 3) return out;
    const nx = holderFrom(S, (p + 1) % S.n), pv = (() => { for (let k = 1; k < S.n; k++) { const q = (p - k + S.n) % S.n; if (S.hands[q].length) return q; } return -1; })();
    const no = S.noOffer || [];
    if (nx !== p && S.hands[nx].length <= 5 && !no.includes(pairKey(p, nx))) out.push({ kind: "ask", from: p, to: nx }); // take their cards
    if (pv >= 0 && pv !== p && S.hands[p].length <= 5 && !no.includes(pairKey(p, pv))) out.push({ kind: "give", from: p, to: pv }); // give yours
    return out;
  }
  function makeOffer(S, o) { if (!offers(S, o.from).some(x => x.kind === o.kind && x.to === o.to)) throw new Error("Not an offer you can make"); S.offer = { ...o }; return S.offer; }
  // The other player answers; returns true if the cards moved
  function answer(S, yes) {
    const o = S.offer; if (!o) return false; S.offer = null;
    if (!yes) { (S.noOffer ||= []).push(pairKey(o.from, o.to)); S.msg = `${S.names[o.to]} said no`; return false; }
    const giver = o.kind === "ask" ? o.to : o.from, taker = o.kind === "ask" ? o.from : o.to, n = S.hands[giver].length;
    markOut(S); // anyone who played their last card earlier in this trick goes out first
    { const M = memOf(S); M.known[taker].push(...M.known[giver]); M.known[giver] = []; M.void[taker] = M.void[taker].map((v, x) => v && M.void[giver][x] ? 1 : 0); }
    S.hands[taker].push(...S.hands[giver]); S.hands[giver] = [];
    S.out.push(giver);
    S.seq = S.seq.filter(q => q !== giver || S.trick.some(t => t.p === q)); // they leave this trick unless they've played in it
    S.msg = `${S.names[taker]} took ${giver === 0 ? "your" : S.names[giver] + "'s"} ${n} card${n === 1 ? "" : "s"} — ${V(S, giver, "is", "are")} out`;
    if (endCheck(S)) return true;
    if (S.turn === giver) advance(S); // the giver was to play: the trick moves on
    return true;
  }
  // Give up: with 3 or more players, when only 2 still hold cards, either may become the bondibui
  const canGiveUp = (S, p) => !S.over && S.n >= 3 && holders(S).length === 2 && S.hands[p].length > 0;
  function giveUp(S, p) {
    if (!canGiveUp(S, p)) throw new Error("Can't give up now");
    const other = holders(S).find(q => q !== p); markOut(S); S.out.push(other);
    endCheck(S, p); S.msg = `${V(S, p, "gave up and is", "gave up and are")} the bondibui`; return true;
  }

  // ---------- Bots ----------
  // 6.7: trained by self-play (thousands of rounds against the old bots). A bot remembers only what everyone at the table saw:
  // the cards set aside, who couldn't follow which suit, and the cards each player picked up. From that it judges how likely a
  // trick is to be cut: when it's safe it sheds its high cards; when a cut is likely it slips under; and it leads where
  // someone else will have to pick up, never into a suit only it still holds.
  function memOf(S) {
    if (!S.mem || S.mem.round !== S.round || S.mem.n !== S.n) S.mem = { round: S.round, n: S.n, gone: [], void: Array.from({ length: S.n }, () => [0, 0, 0, 0]), known: Array.from({ length: S.n }, () => []) };
    return S.mem;
  }
  const BW = { oth: 1.01, slf: 2, shed: 1.5, len: -0.5, cutT: 0.33, rCount: 0.36, rPow: 1.7, voidMe: -0.05, noise: 0.02 }; // 7.0: retrained with seat-order leading
  function sight(S, p) {
    const M = memOf(S), mine = new Set(S.hands[p]), table = new Set(S.trick.flatMap(t => t.ids)), gone = new Set(M.gone);
    const kn = q => M.known[q].filter(id => S.hands[q].includes(id)), seen = new Set(); for (let q = 0; q < S.n; q++) if (q !== p) kn(q).forEach(id => seen.add(id));
    let U = 0; const ux = [0, 0, 0, 0]; for (let id = 0; id < 52; id++) if (!mine.has(id) && !table.has(id) && !gone.has(id) && !seen.has(id)) { U++; ux[suitOf(id)]++; }
    const pVoid = (q, x) => { const k = kn(q); if (k.some(id => suitOf(id) === x)) return 0; if (M.void[q][x]) return 1; let pr = 1; for (let i = 0; i < S.hands[q].length - k.length; i++) pr *= Math.max(0, U - ux[x] - i) / Math.max(1, U - i); return pr; };
    const higherOut = (x, c) => { let k = 0; for (let id = x * 13; id < x * 13 + 13; id++) if (power(id) > power(c) && !mine.has(id) && !gone.has(id) && !table.has(id)) k++; return k; };
    return { pVoid, higherOut };
  }
  const best = (arr, f) => arr.reduce((a, b) => f(b) > f(a) ? b : a);
  function botMove(S, p) {
    const h = S.hands[p], see = sight(S, p), w = BW, noise = () => (Math.random() - .5) * w.noise;
    if (!S.trick.length) {
      // 7.0: leading is judged in seat order: if someone out of the suit sits before anyone who could beat the bot's card,
      // the cut lands on the bot itself. And never lead a suit the very next player is known to be out of, if there's a choice.
      const M = memOf(S), others = S.seq.filter(q => q !== p), mine = new Set(h), gone = new Set(M.gone);
      const kn = q => M.known[q].filter(id => S.hands[q].includes(id)), seen = new Set(); for (let q = 0; q < S.n; q++) if (q !== p) kn(q).forEach(id => seen.add(id));
      let U = 0; for (let id = 0; id < 52; id++) if (!mine.has(id) && !gone.has(id) && !seen.has(id)) U++;
      const judge = c => { const x = suitOf(c); let top = 1, reach = 1, self = 0, other = 0, hiUnk = 0;
        for (let id = x * 13; id < x * 13 + 13; id++) if (power(id) > power(c) && !mine.has(id) && !gone.has(id) && !seen.has(id)) hiUnk++;
        for (const q of others) { const v = see.pVoid(q, x); self += reach * v * top; other += reach * v * (1 - top); reach *= 1 - v; if (reach <= 0) break;
          const k = kn(q); top *= k.some(id => suitOf(id) === x && power(id) > power(c)) ? 0 : Math.max(0, 1 - Math.min(1, hiUnk * (S.hands[q].length - k.length) / Math.max(1, U))); }
        return { self, other }; };
      const opts = [], nx = others[0], intoVoid = id => nx != null && M.void[nx][suitOf(id)] && !kn(nx).some(k => suitOf(k) === suitOf(id));
      for (let x = 0; x < 4; x++) { const f = h.filter(id => suitOf(id) === x); if (!f.length) continue;
        for (const c of [best(f, id => -power(id)), best(f, id => power(id))]) { const j = judge(c), safe = Math.max(0, 1 - j.self - j.other);
          opts.push({ id: c, s: w.oth * j.other - w.slf * j.self + w.shed * safe * power(c) / 14 + w.len * f.length / 13 + noise() }); } }
      const ok = opts.filter(o => !intoVoid(o.id));
      return [best(ok.length ? ok : opts, o => o.s).id];
    }
    const follow = h.filter(id => suitOf(id) === S.led);
    if (follow.length) {
      const rest = S.seq.filter(q => q !== p && !S.trick.some(t => t.p === q)), pc = 1 - rest.reduce((a, q) => a * (1 - see.pVoid(q, S.led)), 1);
      const high = Math.max(...S.trick.flatMap(t => t.ids).filter(id => suitOf(id) === S.led).map(power)), under = follow.filter(id => power(id) < high);
      if (pc > w.cutT) return [under.length ? best(under, id => power(id)) : best(follow, id => -power(id))]; // a cut is likely: stay under (or play low)
      return [best(follow, id => power(id))]; // safe: shed the highest
    }
    const cnt = x => h.filter(id => suitOf(id) === x).length;
    if (S.ranga) {
      const by = [0, 1, 2, 3].filter(x => x !== S.led).map(x => h.filter(id => suitOf(id) === x)).filter(g => g.length);
      return best(by, g => g.length * w.rCount + Math.max(...g.map(power)) * w.rPow / 14 + noise());
    }
    return [best(h, id => power(id) / 14 + w.voidMe * (cnt(suitOf(id)) === 1 ? 1 : 0) + noise() * .1)]; // cut with a high card, best one that empties a suit
  }

  // Bots and offers (6.7, from the same training): a bot with 5 cards or fewer always offers them away (it goes out);
  // asked for its cards it says yes; offered someone else's it says no.
  function botOffer(S, p) { return offers(S, p).find(o => o.kind === "give") || null; } // 6.7: giving your cards away always puts you out: always offer
  function botAnswer(S, o) { return o.kind === "ask"; } // asked for its cards, a bot goes out (yes); offered someone else's, it says no

  // ---------- Screen ----------
  let lastTrickKey = "", OL = null, lastN = null, promptKey = null; // OL: a friends table (Digu's connection to the server)
  let S = null, root = null, el = null, U = null, sel = [], timer = null, showLastAt = 0, seeT = null, showLast = null, nextAt = 0, nextTick = null, setupOpen = false;
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const save = () => { if (!S?.online) store(KEY, S && !(S.over && S.over.final) ? S : null); };
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const I = d => U.I(d);
  const face = (id, cls = "") => U.face(id, cls);
  const av = p => p === 0 ? U.youAv() : S.online && !S.bots[p] ? U.personAv(S.avs[p], S.names[p], S.absOf(p)) : U.botAv(S.names[p], S.online ? S.avs[p] : null, S.online ? S.lks?.[p] : null);
  const isRed = s => s === 1 || s === 2;
  const sortHand = h => h.slice().sort((a, b) => [0, 1, 3, 2].indexOf(suitOf(a)) - [0, 1, 3, 2].indexOf(suitOf(b)) || power(a) - power(b)); // ♠ ♥ ♣ ♦: colours alternate

  function build() {
    el = document.createElement("div"); el.className = "bd-screen hidden"; root.append(el);
    el.innerHTML = `<div class="sol-top bd-top">
        <button class="sb" data-bd="exit" aria-label="Back to the main page">${I('<path d="M15 18l-6-6 6-6"/>')}</button>
        <div class="sol-title"><b>Bondi</b><span class="sol-pills"><span class="sol-pill bd-round"></span><span class="sol-pill sd-clock notr" aria-label="Time"></span></span></div>
        <div class="sol-tools"><button class="sb bd-turn" data-bd="turn" aria-label="Sideways">${I('<rect x="3" y="7" width="18" height="11" rx="2"/><path d="M8 3h8"/>')}</button><button class="sb bd-chat hidden" data-bd="chat" aria-label="Table chat">${I('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/>')}<i class="bd-badge"></i></button>
          <button class="sb dg-quit" data-bd="quit" aria-label="Leave this game">${I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>Leave</span></button></div>
      </div>
      <div class="bd-area"><div class="bd-seats"></div><div class="bd-mid"><div class="bd-trick"></div><div class="bd-wait"></div><div class="bd-msg"></div></div>
        <div class="bd-hand"></div><div class="bd-ctrl"><button class="bd-chatb hidden" data-bd="chat" aria-label="Table chat">${I('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/>')}<i class="bd-badge"></i></button><button class="bd-emo hidden" data-bd="emo" aria-label="Send an emoji">${I('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2M9 9.5h.01M15 9.5h.01"/>')}</button><button class="dg-btn bd-gu hidden" data-bd="giveup">${I('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>')}<span>Give up</span></button><button class="dg-btn bd-play" data-bd="play">${I('<path d="M12 19V5M5 12l7-7 7 7"/>')}<span>Play</span></button></div></div>
      <div class="sol-win bd-over hidden"><div class="dg-howto"></div></div>
      <div class="sol-win bd-ask hidden"><div class="dg-howto"></div></div>
      <div class="sol-win bd-sheet hidden"><div class="dg-howto dh-box"></div></div>`;
    el.addEventListener("click", click);
  }
  function click(e) {
    if (dealing && e.target.closest(".bd-area") && skipDeal()) return; // 6.0: tap to skip the deal
    const c = e.target.closest(".bd-hand .dg-c");
    if (c) { tapCard(+c.dataset.id); return; }
    const b = e.target.closest("[data-bd]"); if (!b) return;
    const a = b.dataset.bd;
    if (a === "exit") { if (!setupOpen && S && !S.online && !S.over?.final) el.querySelector("[data-bd=quit]")?.click(); else exit(); } // 8.8: leaving a game with bots ends it (asked first)
    if (a === "chat" && OL) OL.chat();
    if (a === "emo" && OL) { OL.emoji?.(); return; }
    if (a === "turn") { U.turn?.(); setTimeout(turnBtn, 50); return; }
    if (a === "friends") { clearTimeout(timer); save(); setupOpen = false; el.querySelector(".bd-sheet").classList.add("hidden"); el.classList.add("hidden"); U.friends(); return; }
    if (a === "help") showHelp();
    if (a === "hclose" || a === "sclose") el.querySelector(".bd-sheet").classList.add("hidden");
    if (a === "quit" && OL) { OL.leave(); return; }
    if (a === "quit") U.confirm("End the game?", "You're playing with bots. If you end it now, this game is gone.", "End game", () => { S = null; save(); exit(); },
      { label: "End and start again", fn: () => { clearTimeout(timer); timer = null; showLast = null; dealKey = null; startMatch(); U.toast?.("New game"); } }); // 6.9
    if (a === "play") playSel();
    if (a === "ayes") reply(true);
    if (a === "ano") reply(false);
    if (a === "offer" && S && S.turn === 0 && !showLast) { const o = offers(S, 0).find(x => x.kind === b.dataset.k && x.to === +b.dataset.to); if (o && OL) { OL.act("boffer", { kind: o.kind, to: S.absOf(o.to) }); return; } if (o) { makeOffer(S, o); sel = []; S.msg = o.kind === "ask" ? `You asked to take ${S.names[o.to]}'s cards` : `You offered your cards to ${S.names[o.to]}`; save(); render(); kick(); } }
    if (a === "giveup" && S && canGiveUp(S, 0)) U.confirm("Give up this round?", "You become the bondibui with the cards you hold, and the other player goes out.", "Give up", () => { if (OL) { OL.act("bgiveup"); return; } giveUp(S, 0); save(); render(); kick(); });
    if (a === "next") nextRound();
    if (a === "again" && OL) { OL.act("again"); return; }
    if (a === "relobby" && OL) { OL.act("relobby"); return; }
    if (a === "again") { S = newMatch({ n: S.n, rounds: S.rounds, ranga: S.ranga, names: S.names }); sel = []; save(); hideOver(); render(); kick(); }
    if (a === "menu" && OL) { OL.leave(); return; }
    if (a === "menu") { S = null; save(); exit(); }
    if (a === "sn") { const s = load(SET, {}); s.n = +b.dataset.n; store(SET, s); setup(); }
    if (a === "sr") { const s = load(SET, {}); s.rounds = +b.dataset.n; store(SET, s); setup(); }
    if (a === "sg") { const s = load(SET, {}); s.ranga = !s.ranga; store(SET, s); setup(); }
    if (a === "start") startMatch();
    if (a === "resume") { el.querySelector(".bd-sheet").classList.add("hidden"); setupOpen = false; render(); kick(); }
  }
  let lastTap = { id: -1, t: 0 };
  function tapCard(id) {
    if (!S || S.turn !== 0 || S.offer) return;
    const ok = legal(S, 0); if (!ok.includes(id)) { U.toast(S.trick.length ? `Follow ${SUITS[S.led]} — you have one` : "You can't play that now"); return; }
    const multi = S.ranga && mustCut(S, 0);
    if (multi) { // Ranga: pick several of one suit, then Give
      if (sel.includes(id)) sel = sel.filter(x => x !== id);
      else { if (sel.length && suitOf(sel[0]) !== suitOf(id)) sel = []; sel.push(id); }
      render(); return;
    }
    // 4.6: double-tap plays; a slow second tap unpicks; tapping another card switches
    const now = Date.now(), quick = lastTap.id === id && now - lastTap.t < 450;
    lastTap = { id, t: now };
    if (quick) { lastTap = { id: -1, t: 0 }; sel = [id]; playSel(); return; }
    sel = sel[0] === id ? [] : [id]; render();
  }
  function playSel() {
    if (!S || S.turn !== 0 || !sel.length || S.offer) return;
    if (!canPlay(S, 0, sel)) { sel = []; render(); return; }
    const wait = showLast ? showLastAt + MIN_SEE - Date.now() : 0;
    if (wait > 0) { clearTimeout(seeT); seeT = setTimeout(playSel, wait + 20); sel.forEach(id => el.querySelector(`.bd-hand .sol-card[data-id="${id}"]`)?.classList.add("going")); return; } // 6.9: the card lifts at once, so the tap is seen // 5.1: the last card played stays in sight a moment; your card goes right after
    if (showLast) { clearTimeout(timer); timer = null; showLast = null; } // playing ends the look at the last cards
    if (OL) { const ids = sel.slice(); sel = []; OL.act("bplay", { ids }); return; }
    move(0, sel); sel = [];
  }
  function move(p, ids) {
    const r = play(S, p, ids); save();
    if (r !== "play") { showLast = S.last; showLastAt = Date.now(); render(); clearTimeout(timer); timer = setTimeout(() => { timer = null; showLast = null; render(); kick(); }, S.last?.kind === "cut" ? CUT_MS : TRICK_MS); return; }
    render(); kick();
  }
  function kick() {
    if (S?.online) return; // a friends table: the server moves the bots
    clearTimeout(timer); timer = null;
    if (!S || !el || el.classList.contains("hidden") || setupOpen) return;
    if (S.over) { hidePrompt(); showOver(); return; }
    if (showLast) return;
    if (S.offer) { // an offer is waiting for an answer
      if (S.offer.to === 0) { showPrompt(); return; }
      timer = setTimeout(() => { timer = null; if (!S?.offer) return; const o = S.offer, yes = botAnswer(S, o); answer(S, yes); save();
        if (o.from === 0) U.toast(yes ? (o.kind === "ask" ? `${S.names[o.to]} gave you their cards` : `${S.names[o.to]} took your cards — you're out!`) : `${S.names[o.to]} said no`); render(); kick(); }, 1300);
      return;
    }
    if (S.turn <= 0) return;
    timer = setTimeout(() => {
      timer = null;
      if (!S || S.over || S.turn <= 0 || showLast || S.offer) return;
      const o = botOffer(S, S.turn); if (o) { makeOffer(S, o); S.msg = o.kind === "give" ? `${S.names[o.from]} offers ${S.names[o.to] === "You" ? "you" : S.names[o.to]} their cards` : `${S.names[o.from]} asks to take ${o.to === 0 ? "your" : S.names[o.to] + "'s"} cards`; save(); render(); kick(); return; }
      move(S.turn, botMove(S, S.turn));
    }, Math.max(BOT_MS, dealUntil - Date.now())); // 6.0: not before the deal has been shown
  }
  // 4.9: a watchdog for games against the computer: if the bots ever stop, start them again
  setInterval(() => {
    if (dealing && dealUntil && Date.now() > dealUntil + 1500) endDeal(); // 6.9: a deal that never finished (both offline and online): show the hand
    try {
      if (!S || S.online || S.over || !el || el.classList.contains("hidden") || setupOpen || document.visibilityState === "hidden" || timer || S.offer?.to === 0) return;
      if (showLast) { showLast = null; render(); }
      if (S.turn > 0 || (S.offer && S.offer.to !== 0)) kick();
    } catch {}
  }, 2500);
  // You answer a bot's offer (10 seconds, then it's a no)
  let promptT = null;
  function showPrompt() {
    const o = S.offer, sh = el.querySelector(".bd-ask"), from = S.names[o.from], n = S.hands[o.kind === "ask" ? 0 : o.from].length;
    const q = o.kind === "give" ? `${esc(from)} offers you their ${n} card${n === 1 ? "" : "s"}` : `${esc(from)} asks to take your ${n} card${n === 1 ? "" : "s"}`;
    const sub = o.kind === "give" ? `If you take them, ${esc(from)} goes out in the next place.` : "If you say yes, you go out in the next place and score its points.";
    sh.firstElementChild.innerHTML = `<span class="bd-askav">${av(o.from)}</span><h3>${q}</h3><p class="dg-lead">${sub}</p>
      <div class="bd-askbtns"><button class="btn dg-mbtn" data-bd="ayes"><b>${o.kind === "give" ? "Take them" : "Give them"}</b></button><button class="btn dg-mbtn alt" data-bd="ano"><b>No</b><small class="bd-askt">10s</small></button></div>`;
    sh.classList.remove("hidden");
    const end = Date.now() + (o.left ?? 10000); clearInterval(promptT);
    promptT = setInterval(() => { const l = Math.ceil((end - Date.now()) / 1000), e = sh.querySelector(".bd-askt"); if (e) e.textContent = l + "s"; if (l <= 0) reply(false); }, 250);
  }
  function hidePrompt() { clearInterval(promptT); promptT = null; el?.querySelector(".bd-ask")?.classList.add("hidden"); }
  function reply(yes) { if (!S?.offer || S.offer.to !== 0) { hidePrompt(); return; } if (OL) { hidePrompt(); OL.act("banswer", { yes }); return; } hidePrompt(); answer(S, yes); save(); render(); kick(); }
  // Sideways / upright, the same choice as in Digu (the phone turns, or the table turns on the screen)
  function turnBtn() {
    const b = el?.querySelector(".bd-turn"); if (!b) return;
    b.classList.toggle("hidden", !U?.canTurn?.()); const on = !!U?.wantTurn?.();
    b.classList.toggle("on", on); b.setAttribute("aria-label", on ? "Upright" : "Sideways"); b.title = on ? "Upright" : "Sideways";
  }
  function render() {
    if (!S || !el) return;
    turnBtn();
    const my = S.turn === 0 && !S.over && !S.offer; // 4.2: your hand works while the last cards are still shown
    const offs = my ? offers(S, 0) : [];
    const offerBtn = p => offs.filter(o => o.to === p).map(o => `<button class="bd-offer ${o.kind}" data-bd="offer" data-k="${o.kind}" data-to="${p}">${o.kind === "ask" ? "Take cards" : "Give mine"}</button>`).join("")
      + (S.offer && S.offer.to === p && S.offer.from === 0 ? '<i class="bd-offer wait">Asking…</i>' : "");
    el.classList.toggle("bd-myturn", !!my); // your turn: the table glows gold
    if (!dealing && freshDeal()) { dealing = true; dealUntil = Date.now() + 20000; } // 6.4: a new deal starts now; no turn notice until it is done
    if (my && !dealing && !render.wasMy) U?.yourTurn?.(); render.wasMy = !!my && !dealing; // the moment your turn starts: the notification banner (6.4: after the deal)
    { const q = el.querySelector(".bd-top .dg-quit span"); if (q) q.textContent = S.online ? "Leave" : "End"; } // 6.9: against the computer you end the game
    fitTop(el.querySelector(".bd-top"), el.querySelector(".bd-round"), `Round ${S.round}${S.rounds ? ` of ${S.rounds}` : ""}${S.ranga ? " · Ranga" : ""}`, `R${S.round}${S.rounds ? "/" + S.rounds : ""}${S.ranga ? " · R" : ""}`);
    // players, in seat order: the face, penalty points, cards left
    el.querySelector(".bd-seats").classList.toggle("many", S.names.length >= 6);
    el.querySelector(".bd-seats").innerHTML = S.names.map((n, p) => {
      const gone = !!S.leftP?.[p]; // left the match: skipped from now on
      const out = !S.hands[p].length && !gone, on = S.turn === p && !S.over && (!showLast || S.trick.length > 0);
      if (gone) return `<div class="bd-seat left" data-r="${p}">${av(p)}<b>${esc(n)}</b><small class="dg-lefttag">Left</small></div>`;
      const got = showLast?.kind === "cut" && showLast.winner === p; // 4.0: who has to pick up the cards stands out
      return `<div class="bd-seat${on ? " on" : ""}${out ? " out" : ""}${p === 0 ? " me" : ""}${got ? " got" : ""}" data-r="${p}">${av(p)}${got ? `<em class="bd-gotn notr">+${showLast.count}</em>` : ""}
        <b>${esc(p === 0 ? "You" : n)}</b><small>${out ? "Out ✓" : cardsTxt(dealing ? (p ? dealt[p] || 0 : dealCount) : S.hands[p].length)}</small>${offerBtn(p)}</div>`;
    }).join("");
    // the trick on the table (or the one that just ended, for a moment)
    // 4.9: once the next trick has begun, it takes the table at once; the trick that just ended shows small above it
    const both = !!showLast && S.trick.length > 0 && Date.now() - showLastAt >= MIN_SEE, sl = both ? null : showLast;
    const t = sl ? sl.trick : S.trick, tk = t.map(x => x.p + ":" + x.ids.join(".")).join("|"), fresh = tk !== lastTrickKey ? t.length - 1 : -1; lastTrickKey = tk;
    el.querySelector(".bd-trick").innerHTML = t.length ? t.map((x, i) => `<div class="bd-pl${i === fresh ? " fresh" : ""}${sl && sl.kind !== "end" && sl.winner === x.p ? " win" : ""}${sl && i === t.length - 1 ? " lastc" : ""}${sl?.kind === "cut" && x.p === sl.by ? " cutter" : ""}"><div class="bd-cards">${x.ids.map(id => face(id)).join("")}</div><small>${esc(x.p === 0 ? "You" : S.names[x.p])}</small></div>`).join("")
      : `<div class="bd-empty">${esc(S.turn === 0 ? "You lead" : S.turn >= 0 ? S.names[S.turn] + " leads" : "")}</div>`;
    const led = sl ? sl.led : S.led;
    const mini = id => `<span class="bd-mc${isRed(suitOf(id)) ? " red" : ""}">${cname(id)}</span>`;
    const lastLine = both ? `<div class="bd-lastmini"><small>${esc(showLast.kind === "cut" ? (showLast.winner === 0 ? "You picked" : S.names[showLast.winner] + " picked") + " up " + showLast.count : "Last trick put away")}</small>${showLast.trick.map(x => `<span class="bd-lmp"><i>${esc(x.p === 0 ? "You" : S.names[x.p])}</i>${x.ids.map(mini).join("")}</span>`).join("")}</div>` : "";
    el.querySelector(".bd-wait").innerHTML = lastLine + (sl ? (showLast.kind === "cut" ? `<b class="bd-pick">${esc(showLast.winner === 0 ? "You pick" : S.names[showLast.winner] + " picks")} up ${showLast.count}</b>` : (showLast.kind === "end" ? `<b class="bd-away">Last cards of the round</b>` : `<b class="bd-away">Trick put away</b>`))
      : S.over ? "" : my ? (S.trick.length ? (mustCut(S, 0) ? `<b class="bd-you">No ${SUITS[led]} — cut with any card${S.ranga ? " (or several of one suit)" : ""}</b>` : `<b class="bd-you">Your turn — follow <em class="${isRed(led) ? "red" : ""}">${SUITS[led]}</em></b>`) : `<b class="bd-you">${S.trick.length === 0 && S.hands.every(h => h.length) && S.gone === 0 && S.hands[0].includes(0) ? "You have the A♠ — start with any card" : "Your turn — lead any card"}</b>`)
      : S.online && S.away?.[S.turn] ? `<span class="bd-awayln">${esc(S.names[S.turn])} isn't connected · played for them in ${Math.max(0, Math.ceil(((S.deadline || Date.now()) - Date.now()) / 1000))}s</span>` // 7.8: say why the table waits
      : `Waiting for ${esc(S.names[S.turn])}…${S.led != null ? ` <span class="bd-led ${isRed(S.led) ? "red" : ""}">${SUITS[S.led]}</span>` : ""}`);
    el.querySelector(".bd-msg").textContent = S.msg || "";
    if (dealing && S.trick.length) setTimeout(() => { if (dealing) skipDeal(); }, 0); // 6.8: someone has already played: finish the deal now, so no card is missed
    else if (dealing) { el.querySelector(".bd-trick").innerHTML = ""; el.querySelector(".bd-wait").innerHTML = ""; el.querySelector(".bd-msg").textContent = ""; } // 6.4: nothing under the pack while it is dealt
    // your hand, fanned; cards you can't play now are dimmed
    const ok = my ? legal(S, 0) : [], full = sortHand(S.hands[0]), h = dealing ? S.hands[0].slice(0, dealCount) : full, mid = (h.length - 1) / 2; // 6.2: while dealing, the cards dealt so far, in the order they came
    const W = el.querySelector(".bd-area").clientWidth || 360, H = el.querySelector(".bd-area").clientHeight || 600, wide = W > H * 1.25;
    // upright with more than 9 cards: two rows, so every card stays big enough to read
    const two = !wide && full.length > 9, brk = Math.ceil(full.length / 2); // the layout is the full hand's, so cards keep their size as they arrive
    const rows = two ? [h.slice(0, brk), h.slice(brk)] : [h];
    const per = two ? brk : full.length, st = two ? 0.62 : full.length > 12 ? 0.36 : 0.46;
    const cw = Math.max(34, Math.min(wide ? 92 : 112, (W - (wide ? 170 : 44)) / (1.25 + Math.max(0, per - 1) * st), H * (wide ? 0.3 : rows.length > 1 ? 0.175 : 0.24) / 1.4));
    const hand = el.querySelector(".bd-hand"); hand.style.setProperty("--hw", cw + "px"); hand.style.setProperty("--ov", (st - 1).toFixed(2));
    const area = el.querySelector(".bd-area"); area.classList.toggle("wide", wide); hand.classList.toggle("two", rows.length > 1);
    // sizes from the table's own space (when the table is turned on the screen, the screen's height is its width)
    area.classList.toggle("short", H < 440);
    el.querySelector(".bd-mid").style.setProperty("--tc", Math.round(Math.max(40, Math.min(wide ? 80 : 96, wide ? H * (H < 380 ? 0.15 : H < 440 ? 0.17 : 0.19) : W * 0.19))) + "px");
    const one = (id, k, n) => { const m = (n - 1) / 2, flat = rows.length > 1; return face(id, (sel.includes(id) ? " sel" : "") + (my && !ok.includes(id) ? " no" : "") + (my && ok.includes(id) ? " can" : ""))
      .replace('class="sol-card', `style="--r:${flat ? 0 : ((k - m) * Math.min(n > 12 ? 1.8 : 2.6, 28 / n)).toFixed(1)}deg;--y:${flat ? 0 : (((k - m) ** 2) * cw * Math.min(n > 12 ? 0.004 : 0.008, 0.22 / Math.max(1, m * m))).toFixed(1)}px" class="sol-card`); };
    hand.innerHTML = rows.map(r => `<div class="bd-row">${r.map((id, k) => one(id, k, r.length)).join("")}</div>`).join("");
    if (dealing && !h.length) hand.innerHTML = '<div class="bd-row"><div class="sol-card" style="visibility:hidden" aria-hidden="true"></div></div>'; // 6.5: the hand keeps its room while it is still empty, so nothing moves as the cards arrive
    dealAfterRender();
    el.querySelector(".bd-gu").classList.toggle("hidden", !(canGiveUp(S, 0) && !showLast && !S.offer));
    const pb = el.querySelector(".bd-ctrl [data-bd=play]"); pb.disabled = !(my && sel.length && canPlay(S, 0, sel));
    pb.querySelector("span").textContent = sel.length > 1 ? `Give ${sel.length}` : "Play";
    el.querySelector(".bd-area").classList.toggle("my", my);
  }

  // 3.94: whoever has to pick up the cards (someone cut) gets a "hehe" on the table, every time
  function popHehe(p, n) {
    const seat = el.querySelector(`.bd-seat[data-r="${p}"]`); if (!seat) return;
    el.querySelectorAll(".bd-hehepop").forEach(e => e.remove());
    // 3.99: never over the cards on the table: in the gap above them when there's room, else over the players row
    const box = n => { let y = 0; for (let e = n; e && e !== el; e = e.offsetParent) y += e.offsetTop; return [y, y + n.offsetHeight]; };
    const seats = el.querySelector(".bd-seats"), trick = el.querySelector(".bd-trick");
    const [, sb] = seats ? box(seats) : [0, 0], [tt] = trick ? box(trick) : [sb, sb], [st] = seats ? box(seats) : [0, 0];
    const y = tt - sb >= 54 ? (sb + tt) / 2 : (st + sb) / 2;
    const s = document.createElement("span"); s.className = "bd-hehepop notr"; s.setAttribute("aria-hidden", "true");
    const T = t => window.Lang?.t ? window.Lang.t(t) : t;
    const who = p === 0 ? (U.myName?.() || T("You")) : String(S.names[p] || "").replace(" (left)", "");
    s.innerHTML = `<b>Haha ${esc(who)} 😜</b><small>${esc(T(p === 0 ? `You pick up ${n} card${n === 1 ? "" : "s"}` : `${S.names[p]} picks up ${n} card${n === 1 ? "" : "s"}`))}</small>`;
    s.style.left = el.clientWidth / 2 + "px"; s.style.top = y + "px"; el.append(s);
    seat.classList.add("bd-hit"); setTimeout(() => { s.remove(); seat.classList.remove("bd-hit"); }, 2000);
    try { navigator.vibrate?.(p === 0 ? [40, 60, 40] : 25); } catch {}
  }

  // ---------- End of a round ----------
  let overKey = null;
  function showOver() {
    const o = S.over, box = el.querySelector(".bd-over"), key = S.round + ":" + S.score.join(",") + ":" + o.final + ":" + S.host;
    if (!box.classList.contains("hidden") && overKey === key) return; overKey = key;
    // rounds won (got out) and times the bondibui; ranked by rounds won, then points, then fewer bondibui
    const T = tally(S), cmp = (a, b) => T[b].w - T[a].w || S.score[b] - S.score[a] || T[a].b - T[b].b;
    const order = S.names.map((_, p) => p).sort((a, b) => cmp(a, b) || a - b);
    const top = order.filter(p => cmp(p, order[0]) === 0);
    if (o.final && !S.online && !S.counted) { S.counted = true; U.record?.(top.length === 1 && top[0] === 0); } // 5.1: counts once in Played and Won
    const sg = v => v > 0 ? "+" + v : v < 0 ? "−" + -v : "0";
    const rank = p => o.out.indexOf(p);
    const rows = order.map(p => `<div class="do-row${p === o.loser ? " bd-lose" : ""}${p === 0 ? " me" : ""}"><i class="do-rank${o.final && top.includes(p) ? " r1" : ""}">${order.indexOf(p) + 1}</i>${av(p)}
      <div class="do-who"><b${(p === 0 ? 3 : S.names[p].length) > 10 ? ' class="do-long"' : ""}>${esc(p === 0 ? "You" : S.names[p])}</b></div>
      <div class="bd-meta">${o.final && top.includes(p) ? '<em class="do-tag">Winner</em>' : ""}${p === o.loser ? `<span class="down">Bondibui · left with ${o.hand.length} card${o.hand.length === 1 ? "" : "s"} · 0</span>` : rank(p) >= 0 ? `<span class="up">Out ${["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"][rank(p)] || ""} · +${o.delta[p]}</span>` : ""}</div>
      ${p === o.loser && o.hand.length ? `<div class="do-cards"><span class="do-g dead"><i class="do-dl">Left</i>${o.hand.map(mc).join("")}</span></div>` : ""}
      <b class="do-total bd-won">${T[p].w}<small>Won</small></b><span class="do-delta bd-pts">${S.score[p]}<small>Points</small></span><span class="bd-bbn${T[p].b ? " down" : ""}">${T[p].b}<small>Bondibui</small></span></div>`).join(""); // 4.7: rounds won, points and times bondibui
    const head = o.final ? (top.length > 1 ? "The match is a draw" : top[0] === 0 ? "You win the match!" : `${esc(S.names[top[0]])} wins the match`) : o.loser === 0 ? "You're the bondibui" : o.out[0] === 0 ? "You're out first!" : o.out.length ? `${esc(S.names[o.out[0]])} is out first` : "Everyone went out together";
    box.firstElementChild.innerHTML = `<div class="do-hero"><small class="do-kick">${o.final ? `Match over · ${S.rounds} rounds` : `Round ${S.round}${S.rounds ? ` of ${S.rounds}` : ""} · Bondi`}</small><h3 class="do-head">${head}</h3></div>
      <div class="do-list">${rows}</div>
      <div class="do-btns">${S.online ? (o.final ? (S.host ? `<button class="btn dg-mbtn" data-bd="again"><b>Play again</b><small>Same table · points back to 0</small></button><button class="do-leave do-relobby" data-bd="relobby">${I('<circle cx="9" cy="8" r="4"/><path d="M2 21c.8-3.8 3.6-6 7-6s6.2 2.2 7 6M19 8v6M16 11h6"/>')}<span>Invite friends</span></button>` : `<p class="do-wait">Waiting for the host to start again…</p>`) + `<button class="do-leave" data-bd="quit">${I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>')}<span>Leave table</span></button>`
        : `<p class="do-wait">The next round starts on its own<em class="do-auto"></em></p>`) : o.final ? `<button class="btn dg-mbtn" data-bd="again"><b>New game</b><small>Same players · points back to 0</small></button><button class="do-leave" data-bd="menu">${I('<path d="M3 11l9-8 9 8M5 10v10h14V10"/>')}<span>Main menu</span></button>`
        : `<button class="btn dg-mbtn" data-bd="next"><b>${S.rounds && S.round + 1 === S.rounds ? "Last round" : "Next round"}</b><small>${S.rounds ? `Round ${S.round + 1} of ${S.rounds}` : ""}<em class="do-auto"></em></small></button>`}</div>`;
    box.classList.remove("hidden");
    clearInterval(nextTick); nextTick = null;
    if (!o.final) { nextAt = Date.now() + NEXT_MS; nextTick = setInterval(() => {
      if (!S || !S.over || el.classList.contains("hidden")) { clearInterval(nextTick); nextTick = null; return; }
      const left = Math.max(0, Math.ceil((nextAt - Date.now()) / 1000)); const e = box.querySelector(".do-auto"); if (e) e.textContent = left ? ` · starts in ${left}s` : " · starting…";
      if (!left) nextRound();
    }, 250); }
  }
  // Each player's rounds won (got out) and times left as the bondibui, from every round so far
  function tally(S) {
    const T = S.names.map(() => ({ w: 0, b: 0 }));
    (S.hist || []).forEach((row, k) => { if (!row) return; row.forEach((d, p) => { if (d > 0 && T[p]) T[p].w++; }); // 4.7: every player who gets out wins the round
      if (S.bb && S.bb[k] != null) { if (S.bb[k] >= 0 && T[S.bb[k]]) T[S.bb[k]].b++; } else row.forEach((d, p) => { if (d < 0 && T[p]) T[p].b++; }); }); // older matches: the bondibui had minus points
    return T;
  }
  const mc = id => { const c = card(id); return `<span class="do-mc${isRed(c.s) ? " red" : ""}">${RANKS[c.r]}<i>${SUITS[c.s]}</i></span>`; };
  function hideOver() { overKey = null; el.querySelector(".bd-over").classList.add("hidden"); clearInterval(nextTick); nextTick = null; }
  function nextRound() { if (!S?.over || S.over.final) return; if (OL) { OL.act("next"); return; } hideOver(); deal(S); sel = []; save(); render(); kick(); }

  // ---------- Setup and help ----------
  let botsOnly = false; // 7.2: opened from the main page's With bots: only the bots settings
  function setup() {
    const s = { n: 4, rounds: 5, ranga: false, ...load(SET, {}) }, saved = S && !S.over?.final;
    setupOpen = true; clearTimeout(timer);
    const seg = (a, list, cur, f = x => x) => `<div class="dg-rounds dm-seg" role="radiogroup">${list.map(n => `<button role="radio" aria-checked="${n === cur}" data-bd="${a}" data-n="${n}">${f(n)}</button>`).join("")}</div>`;
    const sh = el.querySelector(".bd-sheet");
    sh.firstElementChild.innerHTML = `<div class="dm-head"><span class="bd-logo" aria-hidden="true">${U.fan()}</span><div class="dm-brand"><b>${botsOnly ? "Bondi with bots" : "Bondi"}</b><small>Don't be the last one holding cards</small></div><button class="dh-x" data-bd="exit" aria-label="Back to the main page">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      ${botsOnly ? "" : `<button class="bd-fr" data-bd="friends"><span class="bd-fr-ic" aria-hidden="true">${I('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.6 3.3-5.6 6.5-5.6s5.8 2 6.5 5.6"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.5 2 5 5"/>')}</span><span class="bd-fr-t"><b>Play with friends</b><small>Make a table and invite them · 2 to 4 players</small></span><span class="bd-fr-go" aria-hidden="true">${I('<path d="M9 6l6 6-6 6"/>')}</span></button>
      <p class="bd-or2"><span>or play with bots</span></p>`}
      ${saved ? `<button class="btn dg-mbtn" data-bd="resume"><b>Continue</b><small>Round ${S.round}${S.rounds ? ` of ${S.rounds}` : ""} · you have ${S.score[0]} points</small></button>` : ""}
      <div class="bd-opts"><div class="bd-opt col"><span>Players</span>${seg("sn", [2, 3, 4, 5, 6, 7], s.n)}</div>
      <div class="bd-opt col"><span>Rounds</span>${seg("sr", [3, 5, 7, 10], s.rounds)}</div>
      <button class="bd-tog${s.ranga ? " on" : ""}" data-bd="sg" role="switch" aria-checked="${!!s.ranga}"><i></i><span><b>Ranga Bondi</b><small>Can't follow suit? Give several cards of one suit at once</small></span></button>
      <button class="btn dg-mbtn${botsOnly ? "" : " alt"} bd-solo" data-bd="start"><b>${saved ? "New game with bots" : "Play with bots"}</b><small>You and ${s.n - 1} bot${s.n === 2 ? "" : "s"} · ${s.rounds} rounds${s.ranga ? " · Ranga" : ""}</small></button></div>
      <button class="bd-link" data-bd="help">How to play Bondi</button>`;
    sh.classList.remove("hidden");
  }
  function showHelp() {
    const sh = el.querySelector(".bd-sheet");
    sh.firstElementChild.innerHTML = `<div class="dm-head"><span class="bd-logo" aria-hidden="true">${U.fan()}</span><div class="dm-brand"><b>How to play Bondi</b><small>A Maldivian card game</small></div><button class="dh-x" data-bd="${S && !setupOpen ? "hclose" : "back2setup"}" aria-label="Close">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>
      <ol class="bd-rules">
        <li><b>Get rid of your cards.</b> All 52 cards are dealt out. Every player who gets out wins the round; the others play on. The last player still holding cards is the <em>bondibui</em>.</li>
        <li><b>Lead and follow.</b> Whoever holds the A♠ starts each round, with any card. Everyone plays a card of that suit if they have one. Aces are high.</li>
        <li><b>Everyone followed?</b> The trick is put away, and the highest card leads next.</li>
        <li><b>Can't follow? Cut.</b> Play any other card and the trick stops: whoever played the highest card of the led suit picks up all the cards in it, and leads next.</li>
        <li><b>Out.</b> Play your last card and you're safe: you win the round.</li>
        <li><b>Take my cards.</b> On your turn, while 3 or more players hold cards: if the next player has 5 cards or fewer, tap <em>Take cards</em> under their face to offer to take them. If you have 5 or fewer, tap <em>Give mine</em> under the nearest player before you. If they say yes, the one giving goes out in the next place. If no, those two can't offer each other again this round.</li>
        <li><b>Bondibui.</b> The last player still holding cards is the bondibui and gets 0 points. Going out 1st scores 15, 2nd 10 and 3rd 5 (with more players, shared out from 15 down). After the rounds, whoever won the most rounds wins the match; a tie goes to more points, then fewer times bondibui.</li>
        <li><b>Give up.</b> With 3 or more players, when only 2 still hold cards, either may give up and be the bondibui.</li>
        <li><b>Ranga Bondi</b> (an option): when you cut, you may give as many cards of one suit as you like. Tap them, then Give.</li>
        <li><b>Words.</b> <em>Bondi</em> means cheating, or to make someone suffer (<em>bondi dihu</em>). <em>Bondibui</em> is the one who lost.</li>
      </ol>
      <button class="btn dg-mbtn" data-bd="${S && !setupOpen ? "hclose" : "back2setup"}"><b>Got it</b></button>`;
    sh.classList.remove("hidden");
    sh.querySelectorAll("[data-bd=back2setup]").forEach(b => b.onclick = e => { e.stopPropagation(); setup(); });
  }

  // ---------- Open and close (called by the Digu app) ----------
  function open(r, ui, mode) {
    U = ui; botsOnly = mode === "bots"; if (OL) closeOnline();
    if (root !== r || !el?.isConnected) { root = r; build(); }
    el.classList.remove("hidden");
    // 8.8: games with bots aren't kept between visits
    if (S) render();
    setup();
  }
  function exit() {
    clearTimeout(timer); timer = null; clearInterval(nextTick); nextTick = null; hidePrompt(); save(); setupOpen = false;
    el.querySelector(".bd-sheet").classList.add("hidden"); hideOver(); el.classList.add("hidden");
    if (OL) { OL.menu(); return; } // a friends table carries on; Back to the table returns to it
    U.home();
  }
  // ---------- 6.2 the deal, like a real one: your hand starts empty; card by card they fly from the middle of the table round the
  // players, each of yours landing at the end of your hand (the others make room); then your cards glide into order. It waits until
  // the table has finished turning. Tap the table to skip. ----------
  let dealKey = null, dealing = false, dealCount = 0, dealTicks = [], dealUntil = 0, flip = null, dealt = [];
  const DSTEP = 110, BFLY = 440; // 6.8: a little quicker than Digu's (Bondi deals all 52 cards): about 7 seconds in all
  const cardsTxt = k => `${k} card${k === 1 ? "" : "s"}`;
  const turnedNow = () => !!document.getElementById("game")?.classList.contains("turned");
  const toT = (dx, dy) => turnedNow() ? [dy, -dx] : [dx, dy]; // screen distances in the table's own directions
  const ctr = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const posIn = e => { let x = 0, y = 0; for (let n = e; n && n !== el; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return [x + e.offsetWidth / 2, y + e.offsetHeight / 2]; };
  const handPos = () => { const f = {}; el.querySelectorAll(".bd-hand .sol-card").forEach(x => { f[x.dataset.id] = posIn(x); }); return f; };
  // 6.5: the pack sits in the very middle of the table while it is dealt, sized to clear the players and your hand
  function putDeck(fw) {
    el.querySelector(".bd-deck")?.remove();
    const area = el.querySelector(".bd-area"), mid = el.querySelector(".bd-mid"); if (!area || !mid) return null;
    const rr = el.getBoundingClientRect(), loc = e => { const [cx, cy] = ctr(e); return toT(cx - (turnedNow() ? rr.right : rr.left), cy - rr.top); }; // the table's own coordinates
    const x = loc(area)[0], y = loc(mid)[1], d = document.createElement("i"); d.className = "dg-fly bd-deck"; d.setAttribute("aria-hidden", "true");
    d.style.cssText = `left:${x}px;top:${y}px;width:${fw}px;height:${fw * 1.4}px;transform:translate(-50%,-50%);z-index:1600;box-shadow:2px 2px 0 #123b28,4px 4px 0 #0e2f20,0 6px 14px rgba(0,0,0,.45)`;
    el.append(d); return d;
  }
  function flyTo(av, delay, fw, p) {
    const src = el.querySelector(".bd-deck"); if (!src) return;
    const [px, py] = ctr(src), lx = parseFloat(src.style.left), ly = parseFloat(src.style.top), [ax, ay] = ctr(av), [dx, dy] = toT(ax - px, ay - py);
    const f = document.createElement("i"); f.className = "dg-fly"; f.setAttribute("aria-hidden", "true"); f.style.cssText = `left:${lx}px;top:${ly}px;width:${fw}px;height:${fw * 1.4}px`; el.append(f);
    const tilt = (Math.random() * 16 - 8).toFixed(1), to = `translate(calc(-50% + ${dx.toFixed(0)}px), calc(-50% + ${dy.toFixed(0)}px)) scale(.5) rotate(${tilt}deg)`;
    const an = f.animate([{ transform: "translate(-50%,-50%) scale(1) rotate(0deg)", opacity: 1, offset: 0 }, { transform: to, opacity: 1, offset: .88 }, { transform: to, opacity: 0, offset: 1 }], { duration: BFLY, delay, easing: "cubic-bezier(.35,.6,.25,1)", fill: "both" });
    an.onfinish = () => { f.remove(); if (!dealing) return; dealt[p] = (dealt[p] || 0) + 1; const sm = el.querySelector(`.bd-seat[data-r="${p}"] > small`); if (sm) sm.textContent = cardsTxt(dealt[p]); }; // the count goes up as each card lands
  }
  function addMine() {
    if (!dealing || !S) return;
    flip = handPos(); dealCount++; render();
    const cards = el.querySelectorAll(".bd-hand .sol-card"), c = cards[cards.length - 1], src = el.querySelector(".bd-deck"); if (!c || !src) return;
    const [px, py] = ctr(src), [cx, cy] = ctr(c), [fx, fy] = toT(px - cx, py - cy);
    const bk = document.createElement("i"); bk.className = "dg-dback"; c.append(bk); setTimeout(() => bk.remove(), 640); // face down until it turns over
    const tilt = (Math.random() * 14 - 7).toFixed(1);
    try { c.animate([
      { transform: `translate(${fx.toFixed(0)}px,${fy.toFixed(0)}px) rotate(${tilt}deg) scaleX(1)`, offset: 0, easing: "cubic-bezier(.35,.6,.25,1)" },
      { transform: "translate(0,0) rotate(0deg) scaleX(1)", offset: .55 },        // lands face down at the end of the hand
      { transform: "translate(0,0) rotate(0deg) scaleX(1)", offset: .68 },        // a moment's rest
      { transform: "translate(0,-6px) rotate(0deg) scaleX(.04)", offset: .8 },    // turns over
      { transform: "translate(0,0) rotate(0deg) scaleX(1)", offset: 1 }], { duration: 800, composite: "add" }); } catch {}
  }
  function endDeal() { el.querySelector(".bd-deck")?.remove(); if (!dealing) return; flip = handPos(); dealing = false; dealUntil = 0; render(); if (S && !S.online) kick(); }
  function skipDeal() {
    if (!dealing && Date.now() > dealUntil) return false;
    dealTicks.forEach(clearTimeout); dealTicks = []; el.querySelectorAll(".dg-fly").forEach(f => f.remove()); endDeal(); return true;
  }
  async function startDeal() {
    if (!S || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    dealTicks.forEach(clearTimeout); dealTicks = []; el.querySelectorAll(".dg-fly").forEach(f => f.remove());
    dealing = true; dealCount = 0; dealt = []; dealUntil = Date.now() + 20000; render();
    await new Promise(r => setTimeout(r, 220));
    for (let i = 0; i < 25 && window.__turnSettled && !window.__turnSettled(); i++) await new Promise(r => setTimeout(r, 100)); // 6.4: wait for a sideways table to start turning
    try { await window.__turning; } catch {} await new Promise(r => requestAnimationFrame(r));
    if (!dealing || !S) return;
    const n = S.n, mine = S.hands[0].length, most = Math.max(...S.hands.map(x => x.length)), one = el.querySelector(".bd-hand .sol-card");
    const midH = el.querySelector(".bd-mid")?.offsetHeight || 120;
    const fw = Math.min(parseFloat(el.querySelector(".bd-hand")?.style.getPropertyValue("--hw")) * .85 || 48, midH * .78 / 1.4); // fits inside the middle, clear of your hand
    if (!putDeck(fw)) { endDeal(); return; } // 6.9: no table to deal on: show the hand at once
    for (let k = 0; k < most; k++) {
      if (k < mine) dealTicks.push(setTimeout(addMine, k * n * DSTEP));
      for (let p = 1; p < n; p++) { if (k >= S.hands[p].length) continue; const av = el.querySelector(`.bd-seat[data-r="${p}"] .dg-av`); if (av) flyTo(av, (k * n + p) * DSTEP, fw, p); }
    }
    const total = most * n * DSTEP + 820; dealUntil = Date.now() + total + 300;
    dealTicks.push(setTimeout(endDeal, total));
  }
  const dealKeyNow = () => S.round + ":" + S.hands[0].slice(0, 4).join(".");
  const freshDeal = () => !!S && !matchMedia("(prefers-reduced-motion: reduce)").matches && S.hands.reduce((a, h) => a + h.length, 0) === 52 && !S.trick.length && !S.gone && !S.over && !(S.out || []).length && dealKey !== dealKeyNow();
  // 6.6: a narrow phone: when the header's labels don't fit beside the buttons, Leave shows its icon only, then the round goes short
  function fitTop(top, rd, long, short) {
    if (!top || !rd) return; const pills = top.querySelector(".sol-pills"); if (!pills) return;
    top.classList.remove("tight", "tight2"); rd.textContent = long; rd.setAttribute("aria-label", long);
    const over = () => pills.scrollWidth > pills.clientWidth + 1;
    if (over()) top.classList.add("tight");
    if (over()) rd.textContent = short;
    if (over()) top.classList.add("tight2");
  }
  // after the hand is drawn: a fresh deal starts the show; cards glide to new places
  function dealAfterRender() {
    if (flip) { const f = flip; flip = null; el.querySelectorAll(".bd-hand .sol-card").forEach(x => { const o = f[x.dataset.id]; if (!o) return; const [nx, ny] = posIn(x), dx = o[0] - nx, dy = o[1] - ny; if (Math.abs(dx) + Math.abs(dy) < 1) return; try { x.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "translate(0,0)" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)", composite: "add" }); } catch {} }); }
    if (freshDeal()) { dealKey = dealKeyNow(); startDeal(); }
  }
  // ---------- A friends table (the server holds the cards; this phone gets only its own hand) ----------
  function youify(m, me) {
    if (!me || !m) return m;
    const re = new RegExp("(^|[^\\w])" + me.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "g");
    return m.replace(re, "$1You").replace(/You's/g, "your").replace(/(offers|take|took) You\b/g, "$1 you")
      .replace(/\bYou (has|is|starts|leads|picks|offers|asks)\b/g, (x, v) => "You " + ({ has: "have", is: "are", starts: "start", leads: "lead", picks: "pick", offers: "offer", asks: "ask" })[v])
      .replace(/You gave up and is/g, "You gave up and are").replace(/(You have the A♠ and) starts/, "$1 start");
  }
  function fromView(v) {
    const n = v.n, me = v.you, rel = a => (a - me + n) % n, abs = r => (r + me) % n, b = v.b || {}, seat = r => v.seats[abs(r)];
    const mapT = t => (t || []).map(x => ({ p: rel(x.p), ids: x.ids }));
    const relPair = k => { const [x, y] = k.split("-").map(Number), a = rel(x), c = rel(y); return a < c ? a + "-" + c : c + "-" + a; };
    const all = f => Array.from({ length: n }, (_, r) => f(r));
    return { v: 1, online: true, me, n, rounds: v.rounds, ranga: !!v.ranga, round: v.round, host: v.host === me, absOf: abs,
      names: all(r => r === 0 ? "You" : (seat(r)?.name || "").replace(" (left)", "")), bots: all(r => !!seat(r)?.bot && !seat(r)?.left), away: all(r => r !== 0 && !!seat(r) && !seat(r).bot && !seat(r).left && !seat(r).online), avs: all(r => seat(r)?.av ?? null), lks: all(r => seat(r)?.lk ?? null), leftP: all(r => !!seat(r)?.left),
      score: all(r => v.score[abs(r)] || 0), hist: (b.hist || []).map(row => row ? all(r => row[abs(r)] || 0) : null), bb: (b.bb || []).map(x => x == null || x < 0 ? x : rel(x)),
      hands: all(r => r === 0 ? (b.hand || []).slice() : Array(b.counts?.[abs(r)] || 0).fill(-1)),
      trick: mapT(b.trick), led: b.led ?? null, seq: (b.seq || []).map(rel), turn: b.turn >= 0 ? rel(b.turn) : -1, out: (b.out || []).map(rel), gone: b.gone || 0, first: false,
      last: b.last ? { ...b.last, trick: mapT(b.last.trick), winner: rel(b.last.winner), by: b.last.by != null ? rel(b.last.by) : undefined } : null,
      over: b.over ? { ...b.over, loser: b.over.loser >= 0 ? rel(b.over.loser) : -1, delta: all(r => b.over.delta[abs(r)] || 0), out: b.over.out.map(rel) } : null,
      offer: b.offer ? { kind: b.offer.kind, from: rel(b.offer.from), to: rel(b.offer.to), left: b.offer.left } : null,
      deadline: b.awayIn != null ? Date.now() + b.awayIn : 0, // 6.8: time to move, shown on the player's picture (nothing happens when it runs out)
      noOffer: (b.noOffer || []).map(relPair), msg: youify(b.msg || "", v.seats[me]?.name) };
  }
  // a new match against the computer, with the players and rounds last chosen
  function startMatch() {
    const s = { n: 4, rounds: 5, ranga: false, ...load(SET, {}) }, bots = (U?.botNames?.() || BOTS).slice().sort(() => Math.random() - .5);
    S = newMatch({ n: s.n, rounds: s.rounds, ranga: s.ranga, names: ["You", ...bots.slice(0, s.n - 1)] }); sel = []; save();
    el.querySelector(".bd-sheet").classList.add("hidden"); setupOpen = false; hideOver(); render(); kick();
  }
  // 6.8: at a friends table, a ring round the picture of whoever's turn it is runs down from 25 seconds, with the seconds left.
  // It only shows how long they're taking: when it runs out nothing is played for them.
  let bClockT = null;
  function bClock() {
    if (!el?.isConnected || el.classList.contains("hidden")) return;
    const on = !!(S?.online && S.deadline && !S.over && !dealing), t = on ? S.deadline - Date.now() : 0;
    el.querySelectorAll(".bd-seat .dg-av").forEach(a => {
      const mine = on && a.closest(".bd-seat.on");
      if (!mine) { if (a.classList.contains("tm")) { a.classList.remove("tm", "low"); a.querySelector(".dg-sweep")?.remove(); a.querySelector(".dg-secs")?.remove(); } return; }
      const sec = Math.max(0, Math.ceil(t / 1000)), low = sec <= 8;
      const aw = el.querySelector(".bd-awayln"); if (aw && S.away?.[S.turn]) { const s2 = `${S.names[S.turn]} isn't connected · played for them in ${sec}s`; if (aw.dataset.en !== s2) { aw.dataset.en = s2; aw.textContent = s2; } } // 7.8
      a.classList.add("tm"); a.style.setProperty("--t", Math.max(0, Math.min(1, t / 25000)).toFixed(3)); a.classList.toggle("low", low);
      if (!a.querySelector(".dg-sweep")) { const w = document.createElement("i"); w.className = "dg-sweep"; a.append(w); }
      let b = a.querySelector(".dg-secs"); if (!b) { b = document.createElement("i"); b.className = "dg-secs"; a.append(b); }
      b.textContent = sec;
    });
  }
  function online(r, ui, v, net) {
    if (!bClockT) bClockT = setInterval(bClock, 250);
    U = ui; OL = net;
    if (root !== r || !el?.isConnected) { root = r; build(); }
    el.classList.remove("hidden"); setupOpen = false; el.querySelector(".bd-sheet").classList.add("hidden");
    const was = S?.online ? S : null; S = fromView(v);
    if (!was || was.round !== S.round) { lastN = v.b?.last?.n ?? null; showLast = null; }
    const ln = v.b?.last?.n;
    const cutNow = ln != null && lastN != null && ln !== lastN && S.last?.kind === "cut";
    if (ln != null && lastN != null && ln !== lastN && S.last) { showLast = S.last; showLastAt = Date.now(); clearTimeout(timer); timer = setTimeout(() => { showLast = null; if (S?.online) { render(); if (S.over) { hidePrompt(); showOver(); } } }, S.last?.kind === "cut" ? CUT_MS : TRICK_MS); }
    if (ln != null) lastN = ln;
    if (showLast && S.trick.length) { clearTimeout(seeT); seeT = setTimeout(() => { if (S?.online) render(); }, Math.max(0, showLastAt + MIN_SEE - Date.now()) + 20); }
    sel = sel.filter(id => S.hands[0].includes(id));
    el.querySelector(".bd-emo")?.classList.remove("hidden");
    const u = OL.unread?.() || 0; el.querySelectorAll(".bd-chat, .bd-chatb").forEach(cb => { cb.classList.remove("hidden"); cb.querySelector(".bd-badge").textContent = u ? String(u > 9 ? "9+" : u) : ""; cb.classList.toggle("unread", !!u); }); // 5.1: a chat button by your cards too
    render();
    if (S.over) { hidePrompt(); if (!showLast) showOver(); } else hideOver(); // 5.8: the round's last cards stay in sight first; the results follow
    if (S.offer && S.offer.to === 0) { const k = S.round + ":" + S.offer.from + ":" + S.offer.kind; if (promptKey !== k || el.querySelector(".bd-ask").classList.contains("hidden")) { promptKey = k; showPrompt(); } }
    else { promptKey = null; hidePrompt(); }
  }
  function closeOnline() {
    clearTimeout(timer); timer = null; clearInterval(nextTick); nextTick = null; hidePrompt();
    OL = null; lastN = null; promptKey = null; showLast = null; if (S?.online) S = null;
    if (el) { el.classList.add("hidden"); el.querySelectorAll(".bd-chat, .bd-chatb").forEach(b => b.classList.add("hidden")); el.querySelector(".bd-emo")?.classList.add("hidden"); hideOver(); }
  }
  const isOpen = () => !!el && !el.classList.contains("hidden");
  // The phone's Back button
  function back() {
    if (!isOpen()) return false;
    const sh = el.querySelector(".bd-sheet");
    if (!sh.classList.contains("hidden")) { if (setupOpen) exit(); else sh.classList.add("hidden"); return true; }
    if (!el.querySelector(".bd-ask").classList.contains("hidden")) { reply(false); return true; }
    if (U.confirmOpen?.()) return false;
    if (S && !S.online && !S.over?.final && el.querySelector("[data-bd=quit]")) { el.querySelector("[data-bd=quit]").click(); return true; } // 8.8: leaving a game with bots ends it (asked first)
    exit(); return true; // a friends table: the main menu, with Back to the table
  }
  function hide() { clearTimeout(timer); timer = null; save(); }
  window.Bondi = { build: BUILD, open, back, hide, isOpen, online, closeOnline, isOnline: () => !!OL, saved: () => false, render: () => { if (isOpen() && S) render(); },
    _t: { newMatch, deal, legal, canPlay, play, botMove, mustCut, power, value, offers, makeOffer, answer, canGiveUp, giveUp, botOffer, botAnswer } };
})();
