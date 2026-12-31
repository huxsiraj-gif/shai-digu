// Score sheet: count the points of a Digu game played with real cards at a real table.
// Set the players and rounds, then add each round: who called Digu, the points of their ten cards
// (they get 100 plus those points, or 1000 for one suit); every other player's cards in groups of three
// count plus and the cards left over count minus. The real cards can be picked (no card in two hands),
// and the game's own rules group and count them; or the points can be typed. Totals are at the foot
// of the sheet, and the standings put the top player first. Any player's total can be set by hand.
// Kept on this phone only (localStorage "ss-digu-sheet").
(() => {
  const KEY = "ss-digu-sheet", COLORS = ["#e8b645", "#5fb3d9", "#e0564a", "#6cc28a", "#b78cf0", "#f08cc0"];
  const ROUND_OPTS = [3, 5, 7, 10, 0];
  const MAXC = 10, MAXP = 120; // a hand is 10 cards: at most 4 Aces (60) and 6 tens or picture cards (60)
  let U, root, el, box, S = null, view = "setup", draft = null, edit = null, setup = null;
  const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.v === 1 && Array.isArray(s.players) ? s : null; } catch { return null; } };
  const save = () => { try { S ? localStorage.setItem(KEY, JSON.stringify(S)) : localStorage.removeItem(KEY); } catch {} };
  // 9.3: earlier sheets, newest first (kept on this phone, the last 50)
  const HKEY = "ss-digu-sheets";
  const hist = () => { try { const h = JSON.parse(localStorage.getItem(HKEY)); return Array.isArray(h) ? h.filter(s => s && s.v === 1 && Array.isArray(s.players)) : []; } catch { return []; } };
  const saveHist = h => { try { localStorage.setItem(HKEY, JSON.stringify(h.slice(0, 50))); } catch {} };
  const archive = s => { if (!s || !s.rows?.length) return; const h = hist().filter(x => x.created !== s.created); h.unshift({ ...s, saved: Date.now() }); saveHist(h); };
  const two = n => String(n).padStart(2, "0");
  const when = t => { const d = new Date(t); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()} · ${two(d.getHours())}:${two(d.getMinutes())}`; };
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const signed = n => n > 0 ? "+" + n : n < 0 ? "−" + -n : "0";
  const ini = n => (String(n).trim()[0] || "?").toUpperCase();
  const chip = (p, i) => `<span class="sc-dot notr" style="--c:${COLORS[i % COLORS.length]}">${esc(ini(p.name))}</span>`;
  const num = v => { const n = parseInt(String(v).replace(/[^\d]/g, ""), 10); return Number.isFinite(n) ? Math.min(n, 9999) : 0; };
  const back = `<button class="sc-back" data-sc="back" aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>`;
  const ic = d => U.I(d);
  const tr = t => window.Lang?.t(t) ?? t;

  // ---------- Points ----------
  function delta(r, n) {
    const d = Array(n).fill(0); if (r.w < 0 || r.w >= n) return d;
    for (let i = 0; i < n; i++) d[i] = i === r.w ? (r.flush ? 1000 : 100 + (r.pts[i] || 0)) : (r.plus?.[i] || 0) - (r.pts[i] || 0); // others: groups of three plus, cards left over minus
    return d;
  }
  const sums = () => S.players.map((p, i) => S.rows.reduce((a, r) => a + (r.d[i] || 0), 0));
  const totals = () => sums().map((t, i) => t + (S.players[i].adj || 0));
  const done = () => !!S && ((S.rounds && S.rows.length >= S.rounds) || S.rows.some(r => r.flush));
  const ranking = () => { const t = totals(); return S.players.map((_, i) => i).sort((a, b) => t[b] - t[a] || a - b); };

  // ---------- The page ----------
  function build() {
    el = document.createElement("div"); el.className = "sol-win sc-pg hidden";
    el.innerHTML = `<div class="dg-howto dh-box sc-box"></div>`; root.append(el); box = el.firstChild;
    el.addEventListener("click", click);
    el.addEventListener("input", input);
    el.addEventListener("keydown", e => { // Enter: on to the next box (the next name, the next player's points), else close the keyboard
      if (e.key !== "Enter" || !e.target.matches("input")) return;
      e.preventDefault();
      const all = [...box.querySelectorAll(".sc-name input, .sc-num")], nx = all[all.indexOf(e.target) + 1];
      if (nx) nx.focus(); else e.target.blur();
    });
    // The phone's keyboard: keep the box being typed in where it can be seen
    el.addEventListener("focusin", e => {
      let f = e.target;
      if (view === "round" && draft && f.matches(".sc-num") && +f.dataset.i !== draft.sel) { // the card buttons move under the player being typed in
        const i = +f.dataset.i, k = f.dataset.k; draft.sel = i; drawRound(); f = box.querySelector(`.sc-num[data-i="${i}"][data-k="${k}"]`); f?.focus();
      }
      if (f?.matches("input:not([type=checkbox])")) setTimeout(() => f.scrollIntoView({ block: "center", behavior: "smooth" }), 320);
    });
  }
  function open(r, ui) {
    U = ui;
    if (root !== r || !el?.isConnected) { root = r; build(); }
    archive(load()); S = null; save(); view = "setup"; newSetup(); // 9.3: a clean sheet each time; the last one is in the history
    el.classList.remove("hidden"); draw();
  }
  function close() { el?.classList.add("hidden"); draft = edit = null; U.home(); }
  const isOpen = () => !!el && !el.classList.contains("hidden");
  function goBack() {
    if (!isOpen()) return false;
    if (U.confirmOpen?.()) return false;
    if (view === "round" || view === "player") { view = "sheet"; draft = edit = null; draw(); return true; }
    if (view === "hist") { view = "setup"; draw(); return true; }
    if (view === "setup" && setup?.step === 2) { readNames(); setup.step = 1; draw(); return true; }
    if (view === "setup" && S) { view = "sheet"; draw(); return true; }
    close(); return true;
  }
  function newSetup(same) {
    const names = same && S ? S.players.map(p => p.name) : ["", "", "", ""]; // 9.2: every name box starts empty
    setup = { names, rounds: same && S ? S.rounds : 5, step: 1 }; // 9.1: step 1 players and rounds, step 2 names
  }
  function draw() {
    box.className = "dg-howto dh-box sc-box sc-" + view;
    if (view === "setup") return drawSetup();
    if (view === "round") return drawRound();
    if (view === "player") return drawPlayer();
    if (view === "hist") return drawHist();
    drawSheet();
  }

  // ---------- Set up: players and rounds ----------
  function drawSetup() {
    const n = setup.names.length;
    if (setup.step !== 2) { // 9.1: first how many players and how many rounds
      box.innerHTML = `<div class="sc-head">${back}<div class="sc-ttl"><b>Digu score sheet</b><small>Fill in by hand · real cards</small></div></div>
        <section class="dm-card sc-sec">
          <b class="sc-h sc-step">How many players?</b>
          <div class="dg-rounds dm-seg sc-seg sc-big notr" role="radiogroup" aria-label="Players">${[2, 3, 4, 5, 6].map(k => `<button role="radio" aria-checked="${k === n}" data-sc="count" data-n="${k}">${k}</button>`).join("")}</div>
        </section>
        <section class="dm-card sc-sec">
          <b class="sc-h sc-step">How many rounds?</b>
          <div class="dg-rounds dm-seg sc-seg sc-big notr" role="radiogroup" aria-label="Rounds">${ROUND_OPTS.map(k => `<button role="radio" aria-checked="${k === setup.rounds}" data-sc="rounds" data-n="${k}">${k || "∞"}</button>`).join("")}</div>
          <small class="sc-note">${setup.rounds ? "The game ends after the last round, or when someone calls Digu with one suit." : "No limit: add rounds until you stop."}</small>
        </section>
        <button class="btn dg-mbtn sc-go" data-sc="next"><b>Next: players' names</b></button>
        ${hist().length ? `<button class="sc-histbtn" data-sc="hist">${ic('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}<span>Earlier sheets</span><em>${hist().length}</em></button>` : ""}`;
      return;
    }
    box.innerHTML = `<div class="sc-head">${back}<div class="sc-ttl"><b>Players' names</b><small>${n} players · ${setup.rounds ? setup.rounds + " rounds" : "No round limit"}</small></div></div>
      <section class="dm-card sc-sec">
        <div class="sc-names">${setup.names.map((nm, i) => `<label class="sc-name">${chip({ name: nm || String(i + 1) }, i)}<input class="sc-in" data-i="${i}" maxlength="12" value="${esc(nm)}" placeholder="Player ${i + 1}" autocomplete="off" enterkeyhint="${i === n - 1 ? "done" : "next"}"></label>`).join("")}</div>
      </section>
      <button class="btn dg-mbtn sc-go" data-sc="start">${ic('<path d="M8 5l11 7-11 7z"/>')}<b>Start the score sheet</b></button>`;
    setTimeout(() => { const f = [...box.querySelectorAll(".sc-name input")].find(x => !x.value); f?.focus(); }, 60);
  }
  // 9.3: earlier sheets: when, who, totals; tap one to see it or carry on with it
  function drawHist() {
    const h = hist();
    box.innerHTML = `<div class="sc-head">${back}<div class="sc-ttl"><b>Earlier sheets</b><small>Tap a sheet to open it</small></div></div>
      <div class="sc-hlist">${h.map((s, k) => { const t = s.players.map((p, i) => s.rows.reduce((a, r) => a + (r.d[i] || 0), 0) + (p.adj || 0)), best = Math.max(...t);
        const over = (s.rounds && s.rows.length >= s.rounds) || s.rows.some(r => r.flush);
        return `<div class="sc-hrow"><button class="sc-hopen" data-sc="hopen" data-k="${k}"><span class="sc-hwhen notr">${when(s.created)}</span>
          <span class="sc-hinfo">${over ? "Game over" : s.rounds ? `${s.rows.length} of ${s.rounds} rounds` : `${s.rows.length} rounds`}</span>
          <span class="sc-hppl">${s.players.map((p, i) => `<span class="${t[i] === best ? "top" : ""}"><b class="notr">${esc(p.name)}</b> <i class="notr">${signed(t[i])}</i></span>`).join("")}</span></button>
          <button class="sc-hdel" data-sc="hdel" data-k="${k}" aria-label="Delete this sheet">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>`; }).join("") || `<p class="sc-note">No earlier sheets yet.</p>`}</div>`;
  }
  function startSheet() {
    const names = setup.names.map((x, i) => (x || "").replace(/\s+/g, " ").trim().slice(0, 16) || tr(`Player ${i + 1}`));
    S = { v: 1, created: Date.now(), rounds: setup.rounds, players: names.map(name => ({ name, adj: 0 })), rows: [] };
    save(); view = "sheet"; draw();
  }

  // ---------- The sheet: rounds, totals, standings ----------
  function drawSheet() {
    const n = S.players.length, tot = totals(), rk = ranking(), fin = done(), next = S.rows.length + 1;
    const top = tot[rk[0]], leaders = rk.filter(i => tot[i] === top);
    const head = `<div class="sc-head">${back}<div class="sc-ttl"><b>Digu score sheet</b><small>${fin ? "Game over" : S.rounds ? `Round ${Math.min(next, S.rounds)} of ${S.rounds}` : `Round ${next}`}</small></div>
      <button class="dg-sbtn sc-new" data-sc="new">${ic('<path d="M12 5v14M5 12h14"/>')}<span>New</span></button></div>`;
    const win = fin ? `<div class="sc-win">${ic('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>')}<div><b class="notr">${leaders.map(i => esc(S.players[i].name)).join(" · ")}</b><small>${leaders.length > 1 ? "Draw at the top" : "Winner"} · ${signed(top)}</small></div></div>` : "";
    // 9.4: a scoreboard of player tiles on top, then the rounds as a grid that always fits the screen
    const place = i => { let p = 1; for (const j of rk) { if (tot[j] > tot[i]) p++; } return p; };
    const played = S.rows.length, pct = S.rounds ? Math.min(100, Math.round(100 * played / S.rounds)) : 0;
    const prog = S.rounds ? `<div class="sc-prog" aria-hidden="true"><i style="width:${pct}%"></i></div>` : "";
    const board = `<section class="sc-board n${n}">${rk.map(i => { const p = S.players[i], pl = place(i), t = tot[i];
        return `<button class="sc-tile${played && pl === 1 ? " lead" : ""}" data-sc="player" data-i="${i}" style="--c:${COLORS[i % COLORS.length]}" aria-label="Change ${esc(p.name)}">
          <span class="sc-tpl notr">${played ? pl : ""}</span>${chip(p, i)}<b class="sc-tnm notr">${esc(p.name)}</b>
          <em class="sc-ttot notr ${t > 0 ? "up" : t < 0 ? "down" : ""}">${signed(t)}</em>${p.adj ? `<small class="sc-tadj">Changed by hand</small>` : ""}</button>`; }).join("")}</section>`;
    const add = fin ? `<div class="sc-acts"><button class="btn dg-mbtn sc-go" data-sc="again">${ic('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>')}<b>Play again</b></button><button class="dg-sbtn sc-alt" data-sc="new">New players</button></div>`
      : `<button class="btn dg-mbtn sc-go" data-sc="add">${ic('<path d="M12 5v14M5 12h14"/>')}<b>Add round ${next}</b></button>`;
    const cell = (v, cls = "") => `<span class="sc-gv notr ${v > 0 ? "up" : v < 0 ? "down" : ""} ${cls}">${signed(v)}</span>`;
    const grid = `<section class="dm-card sc-sec sc-rounds">
        <div class="sc-row"><b class="sc-h">Rounds</b><small class="sc-note">${played ? "Tap a round to change it" : "No rounds yet"}</small></div>
        <div class="sc-grid" style="--n:${n}">
          <div class="sc-gh"><span class="sc-gk">#</span>${S.players.map((p, i) => `<span>${chip(p, i)}</span>`).join("")}</div>
          ${S.rows.map((r, k) => `<div class="sc-gr" data-sc="round" data-k="${k}"><span class="sc-gk notr">${k + 1}</span>${r.d.map((v, i) => i === r.w ? `<span class="sc-gv notr win ${v > 0 ? "up" : ""}"><i>${r.flush ? "♠" : "★"}</i>${signed(v)}</span>` : cell(v)).join("")}</div>`).join("")
            || `<div class="sc-gr sc-gempty"><span class="sc-gk notr">1</span>${S.players.map(() => `<span class="sc-gv">–</span>`).join("")}</div>`}
          ${S.players.some(p => p.adj) ? `<div class="sc-gr sc-gadj"><span class="sc-gk">✎</span>${S.players.map(p => `<span class="sc-gv notr">${p.adj ? signed(p.adj) : ""}</span>`).join("")}</div>` : ""}
          <div class="sc-gf"><span class="sc-gk">Total</span>${tot.map((t, i) => cell(t, tot[i] === top && played ? "lead" : "")).join("")}</div>
        </div>
      </section>`;
    box.innerHTML = head + prog + win + board + add + grid;
  }

  // ---------- One round ----------
  // Cards are numbered as in the game: id = suit × 13 + rank − 1 (♠ ♥ ♦ ♣; A 2 … K). The counting uses the game's own rules.
  const SUITS = ["♠\uFE0E", "♥\uFE0E", "♦\uFE0E", "♣\uFE0E"], RK = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const cval = id => { const r = id % 13 + 1; return r === 1 ? 15 : r > 10 ? 10 : r; };
  const cname = id => RK[id % 13] + SUITS[Math.floor(id / 13)];
  const red = id => { const s = Math.floor(id / 13); return s === 1 || s === 2; };
  const rules = () => window.Digu?._t;
  const oneSuit = h => h.length > 0 && h.every(id => Math.floor(id / 13) === Math.floor(h[0] / 13));
  // What a player's picked cards come to: the winner adds up all 10 (a Digu must be groups of 3 · 3 · 4);
  // anyone else: cards in groups of three (three of a kind, or three in a row of one suit) count plus, the rest minus
  function count(i, d) {
    const cs = d.cards[i] || [];
    if (!cs.length) return null;
    if (i === d.w) { const ok = !!rules()?.isDigu(cs); return { pts: cs.reduce((a, id) => a + cval(id), 0), ok, flush: ok && oneSuit(cs), groups: ok ? rules().cover(cs).used : [], left: ok ? [] : cs.slice() }; }
    const c = rules()?.cover(cs, false, true) || { used: [], left: cs, pts: cs.reduce((a, id) => a + cval(id), 0) };
    return { pts: c.pts, plus: c.used.flat().reduce((a, id) => a + cval(id), 0), ok: true, groups: c.used, left: c.left };
  }
  function recount(d) { // the points follow the cards picked
    d.cards.forEach((cs, i) => { const c = count(i, d); if (c) { d.pts[i] = c.pts; d.plus[i] = i === d.w ? 0 : c.plus; if (i === d.w) d.flush = c.flush; } });
  }
  const owner = (d, id) => d.cards.findIndex(cs => cs.includes(id));
  function openRound(k) {
    const n = S.players.length, r = k != null ? S.rows[k] : null;
    const cards = Array.from({ length: n }, (_, i) => (r?.cards?.[i] || []).filter(x => typeof x === "number")); // older sheets kept card names only: those are left out
    draft = { k, w: r ? r.w : -2, flush: !!r?.flush, pts: r ? r.pts.slice() : Array(n).fill(0), plus: r?.plus ? r.plus.slice() : Array(n).fill(0), cards, sel: 0, suit: 0 };
    if (draft.w >= 0) draft.sel = draft.w;
    view = "round"; draw();
  }
  const calc = (i, d) => d.w >= 0 && i === d.w ? (d.flush ? tr("One suit: 1000") : `100 + ${d.pts[i] || 0}`) : "";
  const mini = (id, cls = "") => `<span class="sc-c${red(id) ? " r" : ""}${cls}">${cname(id)}</span>`;
  function drawRound() {
    const n = S.players.length, d = draft, k = d.k != null ? d.k : S.rows.length;
    const res = i => d.w < 0 ? 0 : delta({ w: d.w, flush: d.flush, pts: d.pts, plus: d.plus }, n)[i];
    const step = (no, t) => `<b class="sc-h sc-step"><i class="notr">${no}</i><span>${t}</span></b>`;
    const who = `<section class="dm-card sc-sec">
        ${step(1, "Who called Digu?")}
        <div class="sc-who">${S.players.map((p, i) => `<button class="sc-pick${d.w === i ? " on" : ""}" data-sc="win" data-i="${i}">${chip(p, i)}<span class="notr">${esc(p.name)}</span></button>`).join("")}
          <button class="sc-pick sc-none${d.w === -1 ? " on" : ""}" data-sc="win" data-i="-1">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}<span>Nobody (draw)</span></button></div>
      </section>`;
    // The card picker for the player being counted: a suit, then the cards of that suit. A card in someone else's hand can't be picked.
    const keys = i => { const cs = d.cards[i]; return `<div class="sc-keys">
        <small class="sc-note">${i === d.w ? "Pick the 10 cards of their Digu" : "Pick the cards left in their hand"}</small>
        <div class="sc-suits notr">${SUITS.map((t, s) => `<button class="${s === d.suit ? "on" : ""}${s === 1 || s === 2 ? " r" : ""}" data-sc="suit" data-s="${s}" aria-label="${t}">${t}<i>${cs.filter(id => Math.floor(id / 13) === s).length || ""}</i></button>`).join("")}</div>
        <div class="sc-kp notr">${RK.map((t, r) => { const id = d.suit * 13 + r, o = owner(d, id), mine = o === i, other = o >= 0 && !mine; return `<button class="${mine ? "on" : ""}${other ? " gone" : ""}${red(id) ? " r" : ""}" data-sc="card" data-id="${id}"${other || (!mine && cs.length >= MAXC) ? " disabled" : ""}>${t}<small>${SUITS[d.suit]}</small>${other ? `<em>${esc(ini(S.players[o].name))}</em>` : ""}</button>`; }).join("")}</div>
        <div class="sc-kpf"><small class="sc-cnt notr">${cs.length}/${MAXC}</small><small class="sc-note">Tap a picked card again to take it out</small>${cs.length ? `<button class="dg-sbtn" data-sc="clear">Clear</button>` : ""}</div>
      </div>`; };
    // Under each name: the cards picked, groups boxed (they don't count against a loser), or the points typed
    const shown = i => {
      const c = count(i, d), w = i === d.w;
      const box1 = (k, v) => `<input class="sc-num notr" data-i="${i}" data-k="${k}" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" enterkeyhint="next" value="${v || ""}" placeholder="0" aria-label="${esc(S.players[i].name)}">`;
      if (!c) return w ? `<div class="sc-prb"><span class="sc-lbl">Their 10 cards</span>${box1("pts", d.pts[i])}<span class="sc-lbl">points</span></div>`
        : `<div class="sc-prb sc-two"><label class="sc-f"><span class="sc-lbl up">In groups +</span>${box1("plus", d.plus[i])}</label><label class="sc-f"><span class="sc-lbl down">Left over −</span>${box1("pts", d.pts[i])}</label></div>`;
      const g = c.groups.map(m => `<span class="sc-grp">${m.map(id => mini(id)).join("")}</span>`).join(""), l = c.left.map(id => mini(id)).join("");
      const note = w ? (c.ok ? `<small class="sc-ok">✓ Digu: 3 · 3 · 4${c.flush ? " · one suit" : ""}</small>` : `<small class="sc-bad">${d.cards[i].length < 10 ? `${d.cards[i].length}/10 cards picked` : "Not a Digu: 10 cards must make groups of 3 · 3 · 4"}</small>`)
        : `<small class="sc-note sc-pm"><span class="up">Groups</span> <span class="notr up">+${c.plus}</span> · <span class="down">Left over</span> <span class="notr down">−${c.pts}</span></small>`;
      return `<div class="sc-hand notr">${g}${l}</div>${note}`;
    };
    let body = "";
    if (d.w === -2) body = `<p class="sc-hint">Pick who called Digu to count the points.</p>`;
    else if (d.w === -1) body = `<p class="sc-hint">A draw: nobody gets or loses points this round.</p>`;
    else body = `<section class="dm-card sc-sec">
        ${step(2, "Count the cards")}
        <small class="sc-note sc-rule">The winner gets 100 plus the points of their 10 cards (1000 if all one suit). Everyone else: cards in a group of three (three of a kind, or three in a row of one suit) count plus, the cards left over count minus. A 15 · J Q K 10 · others their number.</small>
        <div class="sc-pts">${S.players.map((p, i) => { const w = i === d.w, on = d.sel === i, r = res(i); return `<div class="sc-pr${on ? " sel" : ""}${w ? " w" : ""}" data-sc="sel" data-i="${i}">
          <div class="sc-prt">${chip(p, i)}<span class="sc-nm"><b class="notr">${esc(p.name)}</b>${w ? `<small class="sc-tag">★ Called Digu</small>` : ""}</span>
            <span class="sc-rcol"><em class="sc-res ${r > 0 ? "up" : r < 0 ? "down" : ""}" data-r="${i}">${signed(r)}</em><small class="sc-calc notr" data-c="${i}">${esc(calc(i, d))}</small></span></div>
          ${shown(i)}
          ${on ? keys(i) : `<button class="sc-pickc" data-sc="sel" data-i="${i}">${d.cards[i].length ? "Change cards" : "Pick cards"}</button>`}</div>`; }).join("")}</div>
        ${count(d.w, d) ? "" : `<label class="sc-flush"><input type="checkbox" data-sc="flush"${d.flush ? " checked" : ""}><span>Winner had all 10 cards in one suit (1000 points, ends the game)</span></label>`}
      </section>`;
    box.innerHTML = `<div class="sc-head">${back}<div class="sc-ttl"><b>Round ${k + 1}</b><small>${d.k != null ? "Change this round" : "Count this round"}</small></div>${d.k != null ? `<button class="dg-sbtn sc-del" data-sc="delround">Delete</button>` : ""}</div>
      ${who}${body}
      <button class="btn dg-mbtn sc-go" data-sc="saveround"${d.w === -2 ? " disabled" : ""}>${ic('<path d="M5 12l5 5L20 7"/>')}<b>Save round ${k + 1}</b></button>`;
  }
  function saveRound() {
    const d = draft, n = S.players.length; if (d.w === -2) return;
    if (d.w >= 0) { const c = count(d.w, d); if (c && !c.ok) { d.sel = d.w; drawRound(); U.toast?.(tr("Not a Digu: the winner's 10 cards must make groups of 3 · 3 · 4")); return; } }
    const row = { w: d.w, flush: d.w >= 0 && d.flush, pts: d.pts.map(x => x || 0), plus: d.plus.map((x, i) => i === d.w ? 0 : x || 0), cards: d.cards };
    row.d = delta(row, n);
    if (d.k != null) S.rows[d.k] = row; else S.rows.push(row);
    save(); draft = null; view = "sheet"; draw();
    U.toast?.(tr("Round saved"));
  }

  // ---------- A player: name and total by hand ----------
  function drawPlayer() {
    const i = edit, p = S.players[i], base = sums()[i];
    box.innerHTML = `<div class="sc-head">${back}<div class="sc-ttl"><b>Change player</b><small class="notr">${esc(p.name)}</small></div></div>
      <section class="dm-card sc-sec">
        <b class="sc-h">Name</b>
        <input class="sc-in sc-pname notr" maxlength="12" value="${esc(p.name)}" autocomplete="off">
      </section>
      <section class="dm-card sc-sec">
        <div class="sc-row"><b class="sc-h">Total</b><small class="sc-note">From the rounds: <span class="notr">${signed(base)}</span></small></div>
        <div class="sc-tot"><button class="dg-sbtn sc-sign notr" data-sc="sign" aria-label="Plus or minus">±</button><input class="sc-in sc-ptotal notr" type="text" inputmode="numeric" maxlength="6" value="${base + (p.adj || 0)}"></div>
        <small class="sc-note">Type the total this player should have. The sheet keeps the difference as a change by hand.</small>
        ${p.adj ? `<button class="dg-sbtn sc-alt" data-sc="reset">Use the total from the rounds</button>` : ""}
      </section>
      <button class="btn dg-mbtn sc-go" data-sc="saveplayer">${ic('<path d="M5 12l5 5L20 7"/>')}<b>Save</b></button>`;
  }
  function savePlayer() {
    const i = edit, p = S.players[i], nm = box.querySelector(".sc-pname").value.replace(/\s+/g, " ").trim().slice(0, 16);
    const raw = box.querySelector(".sc-ptotal").value.replace(/[−–]/g, "-").replace(/[^\d-]/g, ""), t = parseInt(raw, 10);
    if (nm) p.name = nm;
    if (Number.isFinite(t)) p.adj = Math.max(-99999, Math.min(99999, t)) - sums()[i];
    save(); edit = null; view = "sheet"; draw();
  }

  // ---------- Taps and typing ----------
  function click(e) {
    const b = e.target.closest("[data-sc]"); if (!b) return;
    const a = b.dataset.sc;
    if (a === "sel" && e.target.closest("input")) { const i = +b.dataset.i, k = e.target.dataset.k; if (draft.sel !== i) { draft.sel = i; drawRound(); box.querySelector(`.sc-num[data-i="${i}"][data-k="${k}"]`)?.focus(); } return; }
    if (a === "sel" && e.target.closest(".sc-keys")) return;
    if (a === "back") { goBack(); return; }
    if (a === "count") { readNames(); const k = +b.dataset.n; while (setup.names.length < k) setup.names.push(""); setup.names.length = k; drawSetup(); return; }
    if (a === "rounds") { readNames(); setup.rounds = +b.dataset.n; drawSetup(); return; }
    if (a === "next") { setup.step = 2; drawSetup(); return; }
    if (a === "start") { readNames(); startSheet(); return; }
    if (a === "new") { U.confirm("Start a new score sheet?", "This sheet is kept in Earlier sheets.", "New sheet", () => { archive(S); newSetup(); S = null; save(); view = "setup"; draw(); }); return; }
    if (a === "again") { U.confirm("Play again?", "The same players start again from 0. This sheet is kept in Earlier sheets.", "Play again", () => { archive(S); newSetup(true); startSheet(); }); return; }
    if (a === "hist") { readNames(); view = "hist"; draw(); return; }
    if (a === "hopen") { const h = hist(), s = h[+b.dataset.k]; if (!s) return; h.splice(+b.dataset.k, 1); saveHist(h); delete s.saved; S = s; save(); view = "sheet"; draw(); return; }
    if (a === "hdel") { const k = +b.dataset.k; U.confirm("Delete this sheet?", "It's removed from Earlier sheets for good.", "Delete", () => { const h = hist(); h.splice(k, 1); saveHist(h); draw(); }); return; }
    if (a === "add") { openRound(null); return; }
    if (a === "round") { openRound(+b.dataset.k); return; }
    if (a === "player") { edit = +b.dataset.i; view = "player"; draw(); return; }
    if (a === "win") { const i = +b.dataset.i; draft.w = i; if (i >= 0) draft.sel = i; else draft.flush = false; if (!draft.cards[i]?.length) draft.flush = false; recount(draft); drawRound(); return; }
    if (a === "flush") { draft.flush = b.checked; drawRound(); return; }
    if (a === "sel") { const i = +b.dataset.i; if (draft.sel === i) return; draft.sel = i; drawRound(); box.querySelector(".sc-pr.sel")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); return; }
    if (a === "suit") { draft.suit = +b.dataset.s; drawRound(); return; }
    if (a === "card") {
      const i = draft.sel, cs = draft.cards[i], id = +b.dataset.id, o = owner(draft, id);
      if (o === i) cs.splice(cs.indexOf(id), 1);
      else if (o >= 0) { U.toast?.(tr("That card is in another player's hand")); return; }
      else if (cs.length >= MAXC) { U.toast?.(tr("That's 10 cards: a hand has no more")); return; }
      else cs.push(id);
      if (!cs.length) { draft.pts[i] = 0; draft.plus[i] = 0; }
      recount(draft); drawRound(); return;
    }
    if (a === "clear") { const i = draft.sel; draft.cards[i] = []; draft.pts[i] = 0; draft.plus[i] = 0; if (i === draft.w) draft.flush = false; drawRound(); return; }
    if (a === "saveround") { saveRound(); return; }
    if (a === "delround") { U.confirm(`Delete round ${draft.k + 1}?`, "Its points come off the totals.", "Delete", () => { S.rows.splice(draft.k, 1); save(); draft = null; view = "sheet"; draw(); }); return; }
    if (a === "sign") { const f = box.querySelector(".sc-ptotal"); const v = f.value.replace(/[−–]/g, "-").trim(); f.value = v.startsWith("-") ? v.slice(1) : "-" + v; return; }
    if (a === "reset") { S.players[edit].adj = 0; save(); edit = null; view = "sheet"; draw(); return; }
    if (a === "saveplayer") { savePlayer(); return; }
  }
  function readNames() { if (view !== "setup") return; box.querySelectorAll(".sc-name input").forEach(f => { setup.names[+f.dataset.i] = f.value; }); }
  function input(e) {
    const f = e.target;
    if (f.matches(".sc-name input")) { setup.names[+f.dataset.i] = f.value; const d = f.parentNode.querySelector(".sc-dot"); if (d) d.textContent = ini(f.value || String(+f.dataset.i + 1)); return; }
    if (f.matches(".sc-num")) {
      const i = +f.dataset.i; f.value = f.value.replace(/[^\d]/g, "").slice(0, 3);
      if (num(f.value) > MAXP) { f.value = String(MAXP); U.toast?.(tr("Ten cards make at most 120 points")); }
      (f.dataset.k === "plus" ? draft.plus : draft.pts)[i] = num(f.value);
      const d = delta({ w: draft.w, flush: draft.flush, pts: draft.pts, plus: draft.plus }, S.players.length);
      box.querySelectorAll(".sc-res").forEach(r => { const x = d[+r.dataset.r]; r.textContent = signed(x); r.className = "sc-res " + (x > 0 ? "up" : x < 0 ? "down" : ""); });
      box.querySelectorAll(".sc-calc").forEach(c => { c.textContent = calc(+c.dataset.c, draft); });
    }
  }
  window.Score = { open, back: goBack, isOpen };
})();
