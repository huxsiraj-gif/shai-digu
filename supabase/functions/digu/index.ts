// Digu online tables: friends play together with a 6-digit code.
// This server holds the deck and every hand; each phone is sent only its own cards.
// Players are guests: a name and a private seat key kept on their phone (only its SHA-256 is stored).
// The digu_tables table is locked (RLS on, no policies): only this function, with the service key, reads or writes it.
//   POST { a: "create", name, n: 2|3|4, rounds: 3|5|7|10|0, av? }   → { code, seat, key, view }
//   POST { a: "join", code, name, av? }                              → { code, seat, key, view }
//   POST { a: "state"|"ready"|"start"|"draw"|"throw"|"digu"|"next"|"again"|"relobby"|"leave", code, key, ... } → { view }
//   (relobby: the host takes a finished table back to the waiting room; bot seats open up for friends)
//   POST { a: "tell", code, key } → { view }   (tell the table you're one card from Digu; otherwise only you know)
//   POST { a: "chat", code, key, text } → { view }   (table chat: the last 40 messages travel in the view)
// Friends (a guest profile: an id, a private key kept on the phone, a name and a short friend code):
//   POST { a: "profile", name, pid?, pkey? } → { pid, pkey?, tag, name }
//   POST { a: "profile", ... , av? } also saves the picture the player picked
//   POST { a: "me"|"add"|"answer"|"unfriend"|"invite"|"dismiss", pid, pkey, people?, ... } → { me, friends, requests, sent, invites, people? }
//   (people: every player with a profile who isn't linked to you yet, most recently active first)
//   POST { a: "invites", pid, pkey } → { invites }   (the Android app's background check; doesn't mark you online)
//   POST { a: "history", pid, pkey } → { history }   (your saved matches, newest first)
//   POST { a: "hclear", pid, pkey } → { ok }
//   POST { a: "deleteme", pid, pkey } → { ok }   (deletes your own profile, with its friends, invites, history and photo)
//   Only games with real players (friends tables) are saved, by the server itself, for everyone at the table with a profile.
//   Owner only (friend codes or profile ids listed in the DIGU_OWNER secret, comma separated):
//   POST { a: "admin", pid, pkey, q? } → { stats, players, tables }
//   POST { a: "aplayer", pid, pkey, id, do: "rename"|"hide"|"unhide"|"ban"|"unban"|"delete"|"photo"|"nophoto", name?, img? } → { ok }
//   POST { a: "atable", pid, pkey, code, do: "close"|"clearchat" } → { ok }
//   POST { a: "push", pid, pkey, token } → { ok }   (the Android app's Firebase push address, for instant invite notifications)
//   POST { a: "photo", pid, pkey, img: "data:image/jpeg;base64,…" | null } → { photo }   (your profile photo, cropped on the phone; null removes it)
//   A photo is a small JPEG in the public digu-photos bucket; pictures travel as av: "ph:<file>" (a number is a drawn face).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const BONUS = 100, SUIT_WIN = 1000, QUIT_PTS = 100, NEXT_MS = 10000, BOT_MS = 1500, AWAY_MS = 25000, ONLINE_MS = 12000; // AWAY_MS: 25 seconds for each move
// 6.8: the phones show the deal (about 7 seconds); nobody's clock runs and no bot moves until it's over. Bondi bots move quicker.
const DEAL_MS = 7500, B_BOT_MS = 1100;
// 6.8: at friends tables nobody's turn is played for them while their phone is connected, however long they take.
// Only a phone that has been gone half a minute (app closed, no network) is played for, so the table doesn't stop for good.
const GONE_MS = 30000; // 7.8: 30 seconds with no word from the phone at all (app closed, screen locked, no network)
const goneFor = (s: S, p: number, now: number) => { const x = s.seats[p]; return x && !x.bot ? now - x.seen : 0; };
// the countdown every phone shows for whoever's turn it is: 25 seconds a move, for show only (nothing happens at 0 while they're connected)
const awayLeft = (s: S, p: number, now: number) => { const g = goneFor(s, p, now); return g >= ONLINE_MS ? Math.max(0, GONE_MS - g) : Math.min(AWAY_MS, Math.max(0, AWAY_MS - (now - s.last))); };
const BOT_NAMES = ["Maain", "Humaid", "Layaan", "Nanna", "Onbe", "Shai", "Sahaa"];
// 8.4: the bots are a list the owner manages (digu_bots): a name, and a drawn face (look) or a photo
type Bot = { id?: string; name: string; look: string | null; photo: string | null };
let botCache: { at: number; list: Bot[] } | null = null;
async function botList(fresh = false): Promise<Bot[]> {
  if (!fresh && botCache && Date.now() - botCache.at < 30000) return botCache.list;
  const { data, error } = await db.from("digu_bots").select("id,name,look,photo").order("sort").order("created_at");
  const list = !error && data && data.length ? data as Bot[] : BOT_NAMES.map(n => ({ name: n, look: n, photo: null }));
  botCache = { at: Date.now(), list }; return list;
}
const SUITS = ["♠", "♥", "♦", "♣"], RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

// ---------- Cards and groups (the same rules as the phone game) ----------
type Card = { id: number; s: number; r: number };
const card = (id: number): Card => ({ id, s: Math.floor(id / 13), r: id % 13 + 1 });
const cname = (id: number) => { const c = card(id); return RANKS[c.r] + SUITS[c.s]; };
const value = (id: number) => { const r = id % 13 + 1; return r === 1 ? 15 : r > 10 ? 10 : r; }; // Ace 15, J Q K 10, others face value
function melds(hand: number[]) {
  const out: number[][] = [], cs = hand.map(card);
  for (let r = 1; r <= 13; r++) {
    const g = cs.filter(c => c.r === r).map(c => c.id);
    if (g.length >= 3) { if (g.length === 4) { out.push(g); for (let k = 0; k < 4; k++) out.push(g.filter((_, j) => j !== k)); } else out.push(g); }
  }
  for (let s = 0; s < 4; s++) {
    const at = (r: number) => { const rr = r === 14 ? 1 : r; const c = cs.find(c => c.s === s && c.r === rr); return c ? c.id : null; };
    for (let L = 3; L <= 4; L++) for (let st = 1; st + L - 1 <= 14; st++) {
      const ids: number[] = []; for (let r = st; r < st + L; r++) { const id = at(r); if (id === null) break; ids.push(id); }
      if (ids.length === L) out.push(ids);
    }
  }
  return out;
}
// threes: only groups of three count (a loser's hand: a group of four doesn't save its cards)
function cover(hand: number[], byCards = false, threes = false) { // byCards: fewest cards left instead (how the computer players judge a hand)
  const ms = melds(hand).filter(m => !threes || m.length === 3); let best = { used: [] as number[][], left: hand.slice(), pts: hand.reduce((a, id) => a + value(id), 0) };
  (function go(i: number, used: number[][], taken: Set<number>) {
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
const isDigu = (hand: number[]) => hand.length === 10 && cover(hand).left.length === 0;
const oneSuit = (h: number[]) => h.length > 0 && h.every(id => Math.floor(id / 13) === Math.floor(h[0] / 13)); // a Digu all in one suit
// One card from Digu: some card still to come would complete groups of 3 · 3 · 4 (after throwing the spare)
function oneAway(hand: number[]) {
  if (hand.length !== 10) return false;
  const have = new Set(hand);
  for (let c = 0; c < 52; c++) if (!have.has(c) && cover([...hand, c], true).left.length === 1) return true;
  return false;
}
// 6.7: trained weights, the same as the phone's bots (late: 0 at the deal, 1 after about 28 throws)
function worth(hand: number[], late = 0) {
  const c = cover(hand, true); let near = 0; const left = c.left.map(card);
  for (let a = 0; a < left.length; a++) for (let b = a + 1; b < left.length; b++) {
    const x = left[a], y = left[b];
    if (x.r === y.r) near += 3;
    else if (x.s === y.s) { const d = Math.abs(x.r - y.r); if (d === 1 || d === 12) near += 2.14; else if (d === 2 || d === 11) near += 1.5; }
  }
  return (10 - c.left.length) * 10 + near - c.pts * (0.15 - 0.23 * late);
}
const helps = (id: number, avoid: number[]) => { const c = card(id); return avoid.some(a => { const x = card(a); return x.r === c.r || (x.s === c.s && Math.abs(x.r - c.r) <= 2); }); };
function bestThrow(hand11: number[], keep: number | null, avoid: number[], late = 0) {
  let best: { id: number; w?: number; digu?: boolean } | null = null;
  for (const id of hand11) {
    if (id === keep) continue;
    const rest = hand11.filter(x => x !== id);
    if (isDigu(rest)) return { id, digu: true };
    const w = worth(rest, late) - value(id) * 0.01 - (helps(id, avoid) ? 2 : 0);
    if (!best || w > (best.w as number)) best = { id, w };
  }
  return best!;
}

// ---------- Table state ----------
type Seat = { name: string; h: string; bot: boolean; ready: boolean; seen: number; left?: boolean; pid?: string; av?: number; ph?: string; lk?: string } | null;
type S = {
  n: number; rounds: number; round: number; status: "lobby" | "play" | "closed"; created: number;
  seats: Seat[]; score: number[]; hands: number[][]; disc: number[]; stock: number[];
  turn: number; phase: "draw" | "throw" | "over"; took: number | null; picked: number[][]; last: number;
  over: null | { w: number; rows: { p: number; left: number; plus?: number; groups: number[][]; rest: number[] }[]; delta: number[]; final: boolean; flush?: boolean };
  msg: string; ev: number; statsDone?: boolean; order?: number[]; near?: boolean[]; told?: boolean[];
  chat?: { i: number; p: number; name: string; t: string; at: number; to?: number; tn?: string }[]; chatN?: number;
  game?: "digu" | "bondi"; ranga?: boolean; b?: B; // a Bondi table
};
const side = (_s: S, p: number) => p;   // every player plays for themselves
const isLeft = (s: S, p: number) => !!s.seats[p]?.left;
const activeN = (s: S) => s.seats.filter(x => x && !x.left).length; // players still at the table (bots count)
const humansN = (s: S) => s.seats.filter(x => x && !x.bot && !x.left).length; // people still at the table
const nextOf = (s: S, p: number) => { // who plays after p this round; anyone who left the match is skipped
  let q = p;
  for (let k = 0; k < s.n; k++) { q = s.order && s.order.length === s.n ? s.order[(s.order.indexOf(q) + 1) % s.n] : (q + 1) % s.n; if (!isLeft(s, q)) return q; }
  return p;
};
const hostOf = (s: S) => Math.max(0, s.seats.findIndex(x => x && !x.bot && !x.left));
const sides = (s: S) => s.n;
const clean = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
// The picture a player picked on their phone (a number; the phones draw the faces)
const avOf = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n < 32 ? { av: n } : {}; };
const seatAv = (x: NonNullable<Seat>) => x.bot ? (x.ph ? "ph:" + x.ph : null) : x.ph ? "ph:" + x.ph : x.av ?? null; // 8.4: a bot can have a photo too // an uploaded photo, else the drawn face picked
const rowAv = (x: { av?: number | null; photo?: string | null }) => x.photo ? "ph:" + x.photo : x.av ?? null;
const rnd = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
async function sha(t: string) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join(""); }
const CHAT_MAX = 40, CHAT_LEN = 120;
// "<" and ">" are kept (as in "<3"): phones always show chat as plain text, never as HTML.
const chatText = (v: unknown) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, CHAT_LEN);
// 5.1: a private message travels only to the player it is for (and back to its sender)
const chatFor = (s: S, me: number) => (s.chat || []).filter(m => m.to == null || m.to === me || m.p === me).map(m => ({ i: m.i, p: m.p, name: m.name, t: m.t, ...(m.to != null ? { to: m.to, tn: m.tn } : {}) }));
const newKey = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, "0")).join("");

function deal(s: S) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) { const j = rnd(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  s.round++;
  s.hands = s.seats.map(x => x?.left ? [] : deck.splice(0, 10)); // nobody deals to a seat whose player left
  s.disc = []; s.stock = deck;
  // the player who starts gets an 11th card and begins by throwing one away: that starts the discard pile
  // each round the players are put in a new random playing order; the first in it starts, and play goes along it
  const o = Array.from({ length: s.n }, (_, i) => i); for (let i = s.n - 1; i > 0; i--) { const j = rnd(i + 1); [o[i], o[j]] = [o[j], o[i]]; }
  if (s.round === 1) { const f = (s as any).first || 0; o.splice(o.indexOf(f), 1); o.unshift(f); }
  s.order = o; s.turn = o.find(p => !isLeft(s, p)) ?? o[0]; s.hands[s.turn].push(s.stock.pop()!); s.phase = "throw"; s.took = null; s.over = null; s.picked = s.seats.map(() => []); (s as any).shuffles = 0; (s as any).tn = 0; // who starts round 1 is random
  s.near = s.hands.map(oneAway); s.told = s.hands.map(() => false); // told: players who chose to tell the table they're one card from Digu
  s.msg = `${s.seats[s.turn]!.name} starts round ${s.round} with 11 cards`; s.last = Date.now() + DEAL_MS; s.ev++;
}
// When the last card is taken from the pack: once that player has thrown, the discard pile is shuffled into a new pack,
// all except the card just thrown, which stays on the discard pile: the next player may take it or a card from the new pack.
// After 10 reshuffles a round is a draw.
function reshuffle(s: S) {
  if (s.stock.length || s.disc.length < 2 || ((s as any).shuffles || 0) >= 10) return false;
  (s as any).shuffles = ((s as any).shuffles || 0) + 1;
  const last = s.disc.pop()!; s.stock = s.disc; s.disc = [last];
  for (let i = s.stock.length - 1; i > 0; i--) { const j = rnd(i + 1); [s.stock[i], s.stock[j]] = [s.stock[j], s.stock[i]]; }
  return true;
}
const refill = (s: S) => !!s.stock.length || reshuffle(s);
function endRound(s: S, w: number, thrown?: number) {
  if (w >= 0 && thrown != null) { const h = s.hands[w]; h.splice(h.indexOf(thrown), 1); s.disc.push(thrown); }
  const rows = s.hands.map((h, p) => { const c = cover(h, false, p !== w); return { p, left: p === w ? 0 : c.pts, plus: p === w ? 0 : c.used.flat().reduce((a, id) => a + value(id), 0), groups: c.used, rest: c.left }; });
  const delta = Array(sides(s)).fill(0);
  const flush = w >= 0 && oneSuit(s.hands[w]); // all 10 in one suit: 1000 points, and the game ends here
  if (w >= 0) {
    const ws = side(s, w); delta[ws] = flush ? SUIT_WIN : BONUS + s.hands[w].reduce((a, id) => a + value(id), 0); // the winner gets 100 plus the points of their own ten cards
    rows.forEach(r => { const sd = side(s, r.p); if (sd !== ws && !isLeft(s, r.p)) delta[sd] += r.plus - r.left; }); // groups of three count plus, cards left over minus; someone who left scores nothing more
  }
  delta.forEach((d, i) => s.score[i] = (s.score[i] || 0) + d);
  ((s as any).hist ||= [])[s.round - 1] = delta.slice(); // each round's points, for the scorecard
  if (w >= 0) { const d = ((s as any).digus ||= Array(s.n).fill(0)); d[w]++; }
  s.over = { w, rows, delta, flush, final: flush || (!!s.rounds && s.round >= s.rounds) }; s.phase = "over"; s.last = Date.now(); s.ev++;
  s.msg = w >= 0 ? `${s.seats[w]!.name} called Digu${flush ? " with one suit — 1000 points, game over" : ""}!` : "No more cards — a draw";
}
function draw(s: S, p: number, fromDisc: boolean) {
  let id: number;
  if (fromDisc && s.disc.length) { id = s.disc.pop()!; s.took = id; s.picked[p].push(id); s.msg = `${s.seats[p]!.name} took ${cname(id)} from the discard pile`; }
  else { if (!refill(s)) { endRound(s, -1); return null; } id = s.stock.pop()!; s.took = null; s.msg = `${s.seats[p]!.name} took a card from the pack`; }
  s.hands[p].push(id); s.phase = "throw"; s.last = Date.now(); s.ev++;
  return id;
}
function throwCard(s: S, p: number, id: number) {
  const h = s.hands[p]; h.splice(h.indexOf(id), 1); s.disc.push(id); (s as any).tn = ((s as any).tn || 0) + 1; // throws this round (the bots' sense of time)
  (s.near ||= s.hands.map(() => false))[p] = oneAway(h);
  if (!s.near[p] && s.told) s.told[p] = false; // no longer one away: anything they said no longer stands
  s.took = null; s.phase = "draw"; s.turn = nextOf(s, p); s.last = Date.now(); s.ev++;
  s.msg = `${s.seats[p]!.name} threw ${cname(id)}`;
  if (!s.stock.length && reshuffle(s)) s.msg += " — the pack ran out, so the discard pile was shuffled into a new pack (the last card stays on the discard pile)";
}
// One move for a computer player, or for a person who has been away too long.
function autoStep(s: S, p: number, away: boolean) {
  const h = s.hands[p], nm = s.seats[p]!.name;
  if (s.phase === "draw") {
    const top = s.disc[s.disc.length - 1]; let take = false; const late = Math.min(1, ((s as any).tn || 0) / 28.36);
    if (top != null) { const b = bestThrow([...h, top], top, [], late); take = !!b.digu || (b.w ?? 0) > worth(h, late) + 2; }
    draw(s, p, take); if (away && s.phase === "throw") s.msg = `${nm} is away — played for them: ` + s.msg.replace(nm + " ", "");
    return;
  }
  const nx = nextOf(s, p), avoid = side(s, nx) !== side(s, p) ? s.picked[nx] : [];
  const b = bestThrow(h, s.took, avoid, Math.min(1, ((s as any).tn || 0) / 28.36));
  if (b.digu) { endRound(s, p, b.id); return; }
  throwCard(s, p, b.id); if (away) s.msg = `${nm} is away — played for them`;
}
// Out of time: the turn is missed. If they had taken a card, another card is thrown for them (never the one they took), and play moves on.
function missTurn(s: S, p: number) {
  const nm = s.seats[p]!.name;
  // 11.3: a card taken from the discard pile is never thrown straight back: the best other card is thrown for them
  if (s.phase === "throw") { const h = s.hands[p]; throwCard(s, p, bestThrow(h, s.took, [], Math.min(1, ((s as any).tn || 0) / 28.36)).id); }
  else { s.took = null; s.phase = "draw"; s.turn = nextOf(s, p); s.last = Date.now(); s.ev++; }
  s.msg = `${nm} ran out of time — turn missed`;
}
// Moves that happen on their own: computer players (one move per call, so phones can show each), players out of time.
function advance(s: S) {
  // after a round's scores the next round starts on its own (not after the last round of a match)
  if (s.status === "play" && s.phase === "over" && s.over && !s.over.final && Date.now() - s.last >= NEXT_MS) { deal(s); return true; }
  if (s.status !== "play" || s.phase === "over") return false;
  const p = s.turn, st = s.seats[p]!, now = Date.now();
  if (st.bot && now - s.last >= BOT_MS) { autoStep(s, p, false); return true; }
  if (!st.bot && now - s.last >= AWAY_MS && goneFor(s, p, now) >= GONE_MS) { missTurn(s, p); return true; }
  return false;
}


// ---------- Bondi (the same tables, a second game: the same rules as the phone's lib/bondi.js) ----------
// All 52 cards dealt; whoever holds the A♠ leads any card; follow suit (Aces high). Everyone followed: the trick is set
// aside and the highest card leads. Can't follow: play any card (Ranga: several of one suit); the trick stops and the
// highest card of the led suit picks it all up and leads. Going out scores 1st 15, 2nd 10, 3rd 5 (more players: by ratio);
// the last player holding cards (the bondibui) scores 0. Take my cards: on your turn, while 3 or
// more hold cards, offer to take the next player's cards (5 or fewer) or give yours (5 or fewer) to the nearest player
// before you; yes: the giver goes out; no: those two can't offer each other again this round. Give up: with 3 or more
// players, when only 2 hold cards, either may become the bondibui.
type BPlay = { p: number; ids: number[] };
type B = { hands: number[][]; leader: number; trick: BPlay[]; led: number | null; seq: number[]; out: number[]; gone: number;
  turn: number; last: null | { kind: string; trick: BPlay[]; winner: number; by?: number; count?: number; led: number | null; n: number };
  lastN: number; over: null | { loser: number; pts: number; delta: number[]; out: number[]; hand: number[]; final: boolean };
  offer: null | { kind: string; from: number; to: number; at: number }; noOffer: string[]; msg: string; hist: number[][]; bb?: number[];
  mem?: BMem }; // 6.7: what everyone at the table has seen this round (for the bots)
type BMem = { gone: number[]; void: number[][]; known: number[][] };
const bMem = (s: S): BMem => { const b = s.b!; if (!b.mem || b.mem.void.length !== s.n) b.mem = { gone: [], void: Array.from({ length: s.n }, () => [0, 0, 0, 0]), known: Array.from({ length: s.n }, () => []) }; return b.mem; };
// 4.7 points: going out 1st 15, 2nd 10, 3rd 5 (up to 4 players); with more players, shared out by ratio from 15 down; the bondibui gets 0
const bPts = (n: number, i: number) => n <= 4 ? ([15, 10, 5][i] ?? 0) : Math.round(15 * (n - 1 - i) / (n - 1));
const bPower = (id: number) => { const r = id % 13 + 1; return r === 1 ? 14 : r; };
const bSuit = (id: number) => Math.floor(id / 13);
const bName = (s: S, p: number) => s.seats[p]!.name.replace(" (left)", "");
function bDeal(s: S) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = rnd(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  s.round++; const hands: number[][] = Array.from({ length: s.n }, () => []);
  const act = Array.from({ length: s.n }, (_, p) => p).filter(p => !isLeft(s, p)); // only players still at the table
  const start = rnd(act.length); deck.forEach((id, k) => hands[act[(start + k) % act.length]].push(id));
  const lead = hands.findIndex(h => h.includes(0));
  s.b = { hands, leader: lead, trick: [], led: null, seq: [], out: [], gone: 0, turn: lead, last: null, lastN: (s.b?.lastN || 0) + 1, over: null, offer: null, noOffer: [], msg: `${bName(s, lead)} has the A♠ and starts round ${s.round}`, hist: s.b?.hist || [], bb: s.b?.bb || [] };
  bStart(s, lead); s.last = Date.now() + DEAL_MS; s.ev++;
}
function bStart(s: S, leader: number) {
  const b = s.b!; b.trick = []; b.led = null; b.seq = [];
  for (let k = 0; k < s.n; k++) { const p = (leader + k) % s.n; if (b.hands[p].length) b.seq.push(p); }
  b.leader = leader; b.turn = leader;
}
const bHolders = (b: B) => b.hands.map((h, p) => h.length ? p : -1).filter(p => p >= 0);
const bFrom = (s: S, p: number) => { const b = s.b!; for (let k = 0; k < s.n; k++) { const q = (p + k) % s.n; if (b.hands[q].length) return q; } return p; };
function bLegal(s: S, p: number) {
  const b = s.b!, h = b.hands[p]; if (b.turn !== p || b.over || b.offer) return [];
  if (!b.trick.length) return h.slice();
  const f = h.filter(id => bSuit(id) === b.led); return f.length ? f : h.slice();
}
const bMustCut = (s: S, p: number) => { const b = s.b!; return b.trick.length > 0 && !b.hands[p].some(id => bSuit(id) === b.led); };
function bCanPlay(s: S, p: number, ids: number[]) {
  if (!Array.isArray(ids) || !ids.length || ids.some(x => !Number.isInteger(x))) return false;
  const ok = bLegal(s, p); if (!ids.every(id => ok.includes(id)) || new Set(ids).size !== ids.length) return false;
  if (ids.length === 1) return true;
  return !!s.ranga && bMustCut(s, p) && ids.every(id => bSuit(id) === bSuit(ids[0]));
}
function bMarkOut(s: S) { const b = s.b!; b.out = b.out.filter(p => !b.hands[p].length && !isLeft(s, p)); for (let p = 0; p < s.n; p++) if (!b.hands[p].length && !b.out.includes(p) && !isLeft(s, p)) b.out.push(p); } // someone who left is not "out": no points
function bEnd(s: S, loserGiven?: number) {
  const b = s.b!, hs = bHolders(b);
  if (loserGiven == null && hs.length > 1) return false;
  const loser = loserGiven ?? (hs.length ? hs[0] : -1), left = loser >= 0 ? b.hands[loser].length : 0, minus = Math.min(5, left);
  const na = activeN(s), delta = Array(s.n).fill(0); b.out.forEach((p, i) => { delta[p] = bPts(na, i); }); if (loser >= 0) delta[loser] = 0;
  delta.forEach((d, p) => { s.score[p] = (s.score[p] || 0) + d; }); b.hist[s.round - 1] = delta; (b.bb ||= [])[s.round - 1] = loser;
  b.over = { loser, pts: minus, delta, out: b.out.slice(), hand: loser >= 0 ? b.hands[loser].slice() : [], final: !!s.rounds && s.round >= s.rounds };
  b.msg = loser >= 0 ? `${bName(s, loser)} is the bondibui with ${left} card${left === 1 ? "" : "s"} left` : "Everyone went out together";
  if (b.trick.length && b.last?.trick !== b.trick) b.last = { kind: "end", trick: b.trick, winner: b.trick[b.trick.length - 1].p, led: b.led, n: ++b.lastN }; // 5.8: the round ended mid-trick: its last cards travel to every phone
  b.trick = []; b.turn = -1; b.offer = null; s.last = Date.now(); s.ev++;
  return true;
}
function bNext(s: S) { // next player in the trick, or set it aside
  const b = s.b!, next = b.seq.find(q => !b.trick.some(t => t.p === q));
  if (next != null) { b.turn = next; bMarkOut(s); bEnd(s); return; }
  let w = b.trick[0].p, best = -1; for (const t of b.trick) if (bPower(t.ids[0]) > best) { best = bPower(t.ids[0]); w = t.p; }
  b.gone += b.trick.flatMap(t => t.ids).length; bMem(s).gone.push(...b.trick.flatMap(t => t.ids));
  b.last = { kind: "away", trick: b.trick, winner: w, led: b.led, n: ++b.lastN };
  b.msg = `Everyone followed — trick set aside. ${bName(s, w)} ${b.hands[w].length ? "leads next" : "is out"}`;
  bMarkOut(s); if (bEnd(s)) return;
  const lead = bFrom(s, w); if (lead !== w) b.msg = `Everyone followed — trick set aside. ${bName(s, w)} is out, ${bName(s, lead)} leads`;
  bStart(s, lead);
}
function bPlay(s: S, p: number, ids: number[]) {
  if (!bCanPlay(s, p, ids)) throw new Oops("You can't play that now");
  const b = s.b!; b.hands[p] = b.hands[p].filter(id => !ids.includes(id));
  const cut = b.trick.length > 0 && bSuit(ids[0]) !== b.led, M = bMem(s); M.known[p] = M.known[p].filter(id => !ids.includes(id));
  if (!b.trick.length) b.led = bSuit(ids[0]);
  b.trick.push({ p, ids: ids.slice() });
  if (!b.hands[p].length && !b.out.includes(p)) b.out.push(p);
  s.last = Date.now(); s.ev++;
  if (cut) {
    let w = -1, best = -1; for (const t of b.trick) for (const id of t.ids) if (bSuit(id) === b.led && bPower(id) > best) { best = bPower(id); w = t.p; }
    const all = b.trick.flatMap(t => t.ids); b.hands[w].push(...all);
    M.void[p][b.led!] = 1; M.known[w].push(...all); all.forEach(id => { M.void[w][bSuit(id)] = 0; });
    b.last = { kind: "cut", trick: b.trick, winner: w, by: p, count: all.length, led: b.led, n: ++b.lastN };
    b.msg = `${bName(s, p)} cut with ${ids.length > 1 ? ids.length + " cards" : cname(ids[0])} — ${bName(s, w)} picks up ${all.length} card${all.length === 1 ? "" : "s"}`;
    bMarkOut(s); if (bEnd(s)) return; bStart(s, w); return;
  }
  b.msg = `${bName(s, p)} played ${cname(ids[0])}`;
  bNext(s);
}
const bPair = (a: number, c: number) => a < c ? a + "-" + c : c + "-" + a;
function bOffers(s: S, p: number) {
  const b = s.b!, out: { kind: string; from: number; to: number }[] = [];
  if (b.over || b.turn !== p || b.offer || bHolders(b).length < 3) return out;
  const nx = bFrom(s, (p + 1) % s.n); let pv = -1; for (let k = 1; k < s.n; k++) { const q = (p - k + s.n) % s.n; if (b.hands[q].length) { pv = q; break; } }
  if (nx !== p && b.hands[nx].length <= 5 && !b.noOffer.includes(bPair(p, nx))) out.push({ kind: "ask", from: p, to: nx });
  if (pv >= 0 && pv !== p && b.hands[p].length <= 5 && !b.noOffer.includes(bPair(p, pv))) out.push({ kind: "give", from: p, to: pv });
  return out;
}
function bAnswer(s: S, yes: boolean) {
  const b = s.b!, o = b.offer; if (!o) return; b.offer = null; s.last = Date.now(); s.ev++;
  if (!yes) { b.noOffer.push(bPair(o.from, o.to)); b.msg = `${bName(s, o.to)} said no`; return; }
  const giver = o.kind === "ask" ? o.to : o.from, taker = o.kind === "ask" ? o.from : o.to, n = b.hands[giver].length;
  { const M = bMem(s); M.known[taker].push(...M.known[giver]); M.known[giver] = []; M.void[taker] = M.void[taker].map((v, x) => v && M.void[giver][x] ? 1 : 0); }
  bMarkOut(s); b.hands[taker].push(...b.hands[giver]); b.hands[giver] = []; b.out.push(giver);
  b.seq = b.seq.filter(q => q !== giver || b.trick.some(t => t.p === q));
  b.msg = `${bName(s, taker)} took ${bName(s, giver)}'s ${n} card${n === 1 ? "" : "s"} — ${bName(s, giver)} is out`;
  if (bEnd(s)) return;
  if (b.turn === giver) bNext(s);
}
const bCanGiveUp = (s: S, p: number) => { const b = s.b!; return !b.over && activeN(s) >= 3 && bHolders(b).length === 2 && b.hands[p].length > 0; };
function bGiveUp(s: S, p: number) {
  const b = s.b!; if (!bCanGiveUp(s, p)) throw new Oops("You can't give up now");
  const other = bHolders(b).find(q => q !== p)!; bMarkOut(s); b.out.push(other); bEnd(s, p); b.msg = `${bName(s, p)} gave up and is the bondibui`;
}
// 6.7: the same trained bot as the phone's (lib/bondi.js): it remembers what the table saw and judges how likely a cut is
const BW = { oth: 1.01, slf: 2, shed: 1.5, len: -0.5, cutT: 0.33, rCount: 0.36, rPow: 1.7, voidMe: -0.05, noise: 0.02 }; // 7.0: retrained with seat-order leading
function bBot(s: S, p: number): number[] {
  const b = s.b!, h = b.hands[p], M = bMem(s), w = BW, noise = () => (Math.random() - .5) * w.noise;
  const mine = new Set(h), table = new Set(b.trick.flatMap(t => t.ids)), gone = new Set(M.gone);
  const kn = (q: number) => M.known[q].filter(id => b.hands[q].includes(id)), seen = new Set<number>(); for (let q = 0; q < s.n; q++) if (q !== p) kn(q).forEach(id => seen.add(id));
  let U = 0; const ux = [0, 0, 0, 0]; for (let id = 0; id < 52; id++) if (!mine.has(id) && !table.has(id) && !gone.has(id) && !seen.has(id)) { U++; ux[bSuit(id)]++; }
  const pVoid = (q: number, x: number) => { const k = kn(q); if (k.some(id => bSuit(id) === x)) return 0; if (M.void[q][x]) return 1; let pr = 1; for (let i = 0; i < b.hands[q].length - k.length; i++) pr *= Math.max(0, U - ux[x] - i) / Math.max(1, U - i); return pr; };
  const higherOut = (x: number, c: number) => { let k = 0; for (let id = x * 13; id < x * 13 + 13; id++) if (bPower(id) > bPower(c) && !mine.has(id) && !gone.has(id) && !table.has(id)) k++; return k; };
  const best = <T,>(arr: T[], f: (x: T) => number) => arr.reduce((a, c) => f(c) > f(a) ? c : a);
  if (!b.trick.length) {
    // 7.0: leading is judged in seat order: if someone out of the suit sits before anyone who could beat the bot's card,
    // the cut lands on the bot itself. And never lead a suit the very next player is known to be out of, if there's a choice.
    const others = b.seq.filter(q => q !== p), mine2 = new Set(h), gone2 = new Set(M.gone);
    const kn2 = (q: number) => M.known[q].filter(id => b.hands[q].includes(id)), seen2 = new Set<number>(); for (let q = 0; q < s.n; q++) if (q !== p) kn2(q).forEach(id => seen2.add(id));
    let U2 = 0; for (let id = 0; id < 52; id++) if (!mine2.has(id) && !gone2.has(id) && !seen2.has(id)) U2++;
    const judge = (c: number) => { const x = bSuit(c); let top = 1, reach = 1, self = 0, other = 0, hiUnk = 0;
      for (let id = x * 13; id < x * 13 + 13; id++) if (bPower(id) > bPower(c) && !mine2.has(id) && !gone2.has(id) && !seen2.has(id)) hiUnk++;
      for (const q of others) { const v = pVoid(q, x); self += reach * v * top; other += reach * v * (1 - top); reach *= 1 - v; if (reach <= 0) break;
        const k = kn2(q); top *= k.some(id => bSuit(id) === x && bPower(id) > bPower(c)) ? 0 : Math.max(0, 1 - Math.min(1, hiUnk * (b.hands[q].length - k.length) / Math.max(1, U2))); }
      return { self, other }; };
    const opts: { id: number; s: number }[] = [], nx = others[0], intoVoid = (id: number) => nx != null && M.void[nx][bSuit(id)] && !kn2(nx!).some(k => bSuit(k) === bSuit(id));
    for (let x = 0; x < 4; x++) { const f = h.filter(id => bSuit(id) === x); if (!f.length) continue;
      for (const c of [best(f, id => -bPower(id)), best(f, id => bPower(id))]) { const j = judge(c), safe = Math.max(0, 1 - j.self - j.other);
        opts.push({ id: c, s: w.oth * j.other - w.slf * j.self + w.shed * safe * bPower(c) / 14 + w.len * f.length / 13 + noise() }); } }
    const ok = opts.filter(o => !intoVoid(o.id));
    return [best(ok.length ? ok : opts, o => o.s).id];
  }
  const f = h.filter(id => bSuit(id) === b.led);
  if (f.length) {
    const rest = b.seq.filter(q => q !== p && !b.trick.some(t => t.p === q)), pc = 1 - rest.reduce((a, q) => a * (1 - pVoid(q, b.led!)), 1);
    const high = Math.max(...b.trick.flatMap(t => t.ids).filter(id => bSuit(id) === b.led).map(bPower)), under = f.filter(id => bPower(id) < high);
    if (pc > w.cutT) return [under.length ? best(under, id => bPower(id)) : best(f, id => -bPower(id))];
    return [best(f, id => bPower(id))];
  }
  const cnt = (x: number) => h.filter(id => bSuit(id) === x).length;
  if (s.ranga) { const by = [0, 1, 2, 3].filter(x => x !== b.led).map(x => h.filter(id => bSuit(id) === x)).filter(g => g.length); return best(by, g => g.length * w.rCount + Math.max(...g.map(bPower)) * w.rPow / 14 + noise()); }
  return [best(h, id => bPower(id) / 14 + w.voidMe * (cnt(bSuit(id)) === 1 ? 1 : 0) + noise() * .1)];
}
const B_NEXT_MS = 10000, B_OFFER_MS = 10000;
// Someone left a match in play: their turns are skipped from now on (no bot takes over). With fewer than 2 players left, the match ends.
function skipLeaver(s: S, p: number) {
  // 7.1: when the other people have left and only one person is left with bots, the match ends
  const nm = s.seats[p]!.name.replace(" (left)", ""), alone = activeN(s) < 2 || humansN(s) < 2;
  if (s.game === "bondi") {
    const b = s.b; if (!b) return;
    if (b.over) { if (alone) b.over.final = true; return; }
    const had = b.trick.length;
    b.hands[p] = []; b.trick = b.trick.filter(t => t.p !== p); b.out = b.out.filter(q => q !== p); b.seq = b.seq.filter(q => q !== p); // their cards leave the game, the ones on the trick too
    if (had && !b.trick.length) b.led = null; // they had led this trick: whoever's turn it is now leads afresh
    if (b.offer && (b.offer.from === p || b.offer.to === p)) b.offer = null;
    if (alone) {
      const delta = Array(s.n).fill(0); b.hist[s.round - 1] = delta;
      b.over = { loser: -1, pts: 0, delta, out: [], hand: [], final: true }; b.trick = []; b.turn = -1; b.msg = `${nm} left — the match is over`; return;
    }
    bMarkOut(s); if (bEnd(s)) return;
    if (!b.trick.length) bStart(s, b.turn === p ? bFrom(s, p) : b.turn);
    else if (b.turn === p) bNext(s);
    return;
  }
  if (s.phase === "over") { if (alone && s.over) s.over.final = true; return; }
  if (alone) { endRound(s, -1); s.over!.final = true; s.msg = `${nm} left — the match is over`; return; }
  if (s.turn === p) {
    if (s.phase === "throw") { const h = s.hands[p], id = s.took ?? h[h.length - 1]; h.splice(h.indexOf(id), 1); s.disc.push(id); }
    s.took = null; s.phase = "draw"; s.turn = nextOf(s, p); s.last = Date.now();
  }
}
function bAdvance(s: S) { // moves that happen on their own
  const b = s.b; if (!b || s.status !== "play") return false;
  const now = Date.now();
  if (b.over) { if (!b.over.final && now - s.last >= B_NEXT_MS) { bDeal(s); return true; } return false; }
  if (b.offer) {
    const to = s.seats[b.offer.to]!;
    if (to.bot && now - s.last >= 1300) { bAnswer(s, b.offer.kind === "ask"); return true; } // 6.7: a bot goes out when asked; it doesn't take others' cards
    if (!to.bot && now - b.offer.at >= B_OFFER_MS) { bAnswer(s, false); return true; }
    return false;
  }
  const p = b.turn, st = s.seats[p]!;
  if (st.bot && now - s.last >= B_BOT_MS) {
    const g = bOffers(s, p).find(o => o.kind === "give");
    if (g) { b.offer = { ...g, at: now }; b.msg = `${bName(s, p)} offers ${bName(s, g.to)} their cards`; s.last = now; s.ev++; return true; }
    bPlay(s, p, bBot(s, p)); return true;
  }
  if (!st.bot && now - s.last >= AWAY_MS && goneFor(s, p, now) >= GONE_MS) { const nm = bName(s, p); bPlay(s, p, bBot(s, p)); b.msg = `${nm} is away — played for them`; return true; }
  return false;
}
function bView(s: S, code: string, v: number, me: number) {
  const now = Date.now(), b = s.b;
  return { game: "bondi", code, v, n: s.n, rounds: s.rounds, round: s.round, status: s.status, you: me, host: hostOf(s), ranga: !!s.ranga,
    seats: s.seats.map((x, i) => x ? { name: x.name, av: seatAv(x), ...(x.bot && x.lk ? { lk: x.lk } : {}), bot: x.bot, ready: x.bot || x.ready || i === hostOf(s), online: x.bot || now - x.seen < ONLINE_MS, left: !!x.left } : null),
    score: s.score, chat: chatFor(s, me), ev: s.ev,
    b: b ? { hand: b.hands[me] ?? [], counts: b.hands.map(h => h.length), trick: b.trick, led: b.led, seq: b.seq, turn: b.turn, out: b.out, gone: b.gone,
      last: b.last, offer: b.offer ? { kind: b.offer.kind, from: b.offer.from, to: b.offer.to, left: Math.max(0, B_OFFER_MS - (now - b.offer.at)) } : null,
      noOffer: b.noOffer, msg: b.msg, over: b.over, hist: b.hist, bb: b.bb || [],
      awayIn: s.status === "play" && !b.over && !b.offer && b.turn >= 0 && !s.seats[b.turn]?.bot ? awayLeft(s, b.turn, now) : null } : null };
}

function view(s: S, code: string, v: number, me: number) {
  if (s.game === "bondi") return bView(s, code, v, me);
  const now = Date.now();
  // nearMe is private: each phone is told only whether its own hand is one card from Digu
  return {
    code, v, n: s.n, rounds: s.rounds, round: s.round, status: s.status, you: me, host: hostOf(s),
    seats: s.seats.map((x, i) => x ? { name: x.name, av: seatAv(x), ...(x.bot && x.lk ? { lk: x.lk } : {}), bot: x.bot, ready: x.bot || x.ready || i === hostOf(s), online: x.bot || now - x.seen < ONLINE_MS, left: !!x.left, count: s.hands[i]?.length ?? 0, side: side(s, i) } : null),
    score: s.score, hist: (s as any).hist ?? [], pen: (s as any).pen ?? null, hand: s.hands[me] ?? [], top: s.disc.length ? s.disc[s.disc.length - 1] : null, discN: s.disc.length, stock: s.stock.length,
    turn: s.turn, order: s.order ?? null, nearMe: s.status === "play" && !!s.near?.[me], told: s.status === "play" ? s.told ?? null : null, phase: s.phase, took: s.turn === me ? s.took : null, msg: s.msg, ev: s.ev, over: s.over,
    chat: chatFor(s, me),
    nextPicked: s.status === "play" ? s.picked[nextOf(s, me)] ?? [] : [], awayIn: s.status === "play" && s.phase !== "over" && !s.seats[s.turn]?.bot ? awayLeft(s, s.turn, now) : null,
  };
}

async function read(code: string) {
  const { data, error } = await db.from("digu_tables").select("v,state").eq("code", code).maybeSingle();
  if (error) throw new Error("Server busy, try again");
  return data as { v: number; state: S } | null;
}
async function write(code: string, v: number, s: S) {
  const { data, error } = await db.from("digu_tables").update({ state: s, v: v + 1, updated_at: new Date().toISOString() }).eq("code", code).eq("v", v).select("v");
  if (error) throw new Error("Server busy, try again");
  return data && data.length ? v + 1 : null;
}
class Oops extends Error {}

// ---------- Instant invite notifications (Firebase Cloud Messaging, HTTP v1) ----------
// The Firebase service account key is the FCM_SERVICE_ACCOUNT secret of this function (never in the repository).
let fcmAuth: { token: string; exp: number } | null = null;
const b64u = (b: Uint8Array | string) => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
async function fcmToken(sa: { client_email: string; private_key: string }) {
  if (fcmAuth && fcmAuth.exp > Date.now() + 60000) return fcmAuth.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claim)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + head + "." + claim + "." + b64u(sig) });
  const j = await r.json(); if (!j.access_token) throw new Error("FCM auth failed");
  fcmAuth = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return fcmAuth.token;
}
// ---------- 9.9: Web Push (the iPhone Home Screen app and browsers): the server's own VAPID key, kept in digu_config ----------
const b64d = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a: Uint8Array[]): Uint8Array<ArrayBuffer> => { const o = new Uint8Array(new ArrayBuffer(a.reduce((n, x) => n + x.length, 0))); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
let vapid: { pub: string; key: CryptoKey } | null = null;
async function vapidKeys() {
  if (vapid) return vapid;
  const { data } = await db.from("digu_config").select("v").eq("k", "vapid").maybeSingle();
  let jwk = data?.v as JsonWebKey | undefined;
  if (!jwk) { // the first time: make the key here; it never leaves the server
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const { error } = await db.from("digu_config").insert({ k: "vapid", v: jwk });
    if (error) { const r = await db.from("digu_config").select("v").eq("k", "vapid").maybeSingle(); jwk = r.data?.v as JsonWebKey; } // another request made it first
  }
  const key = await crypto.subtle.importKey("jwk", { kty: jwk!.kty, crv: jwk!.crv, x: jwk!.x, y: jwk!.y, d: jwk!.d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapid = { pub: b64u(cat(new Uint8Array([4]), b64d(jwk!.x!), b64d(jwk!.y!))), key };
  return vapid;
}
type WSub = { endpoint: string; keys: { p256dh: string; auth: string } };
async function webPush(sub: WSub, payload: string) { // RFC 8291 (aes128gcm) and RFC 8292 (VAPID)
  const { pub, key } = await vapidKeys(), enc = new TextEncoder(), now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const claim = b64u(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: now + 12 * 3600, sub: "https://huxsiraj-gif.github.io/shai-digu/" }));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claim)));
  const uaPub = b64d(sub.keys.p256dh), auth = b64d(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const hkdf = async (salt: BufferSource, ikm: BufferSource, info: BufferSource, len: number) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), len * 8));
  const prk = await hkdf(auth, shared, cat(enc.encode("WebPush: info\u0000"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, prk, enc.encode("Content-Encoding: aes128gcm\u0000"), 16), nonce = await hkdf(salt, prk, enc.encode("Content-Encoding: nonce\u0000"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, cat(enc.encode(payload), new Uint8Array([2]))));
  const body = cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, ct);
  return fetch(sub.endpoint, { method: "POST", body, headers: { TTL: "1200", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: `vapid t=${head}.${claim}.${b64u(sig)}, k=${pub}` } });
}
async function pushInvite(toId: string, data: Record<string, string>) {
  const { data: p } = await db.from("digu_players").select("push,wpush").eq("id", toId).maybeSingle();
  if (p?.wpush?.endpoint) { // 9.9: the iPhone Home Screen app (and browsers)
    try { const r = await webPush(p.wpush as WSub, JSON.stringify(data)); if (r.status === 404 || r.status === 410) await db.from("digu_players").update({ wpush: null }).eq("id", toId); } catch { /* the next invite tries again */ }
  }
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT"); if (!raw) return;
  if (!p?.push) return;
  const sa = JSON.parse(raw);
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST", headers: { Authorization: "Bearer " + await fcmToken(sa), "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token: p.push, data, android: { priority: "HIGH", ttl: "1200s" } } }) });
  if (r.status === 404 || r.status === 400) { const t = await r.text(); if (/UNREGISTERED|INVALID_ARGUMENT|not a valid FCM/.test(t)) await db.from("digu_players").update({ push: null }).eq("id", toId); }
}

// ---------- Players and friends ----------
const TAGC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I
const newTag = () => Array.from({ length: 6 }, () => TAGC[rnd(TAGC.length)]).join("");
const ONLINE_P = 70000, PHOTOS = "digu-photos";
async function player(pid: unknown, pkey: unknown) {
  const id = String(pid || ""); if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await db.from("digu_players").select("id,h,name,tag,stats,seen,banned,photo").eq("id", id).maybeSingle();
  if (!data || data.h !== await sha(String(pkey || ""))) return null;
  if (data.banned) throw new Oops("This profile was removed by the app's owner. Contact huxsiraj@gmail.com if you think this is a mistake.");
  return data as { id: string; h: string; name: string; tag: string; stats: Record<string, number>; seen: string; photo: string | null };
}
// Saves a player's photo (img: a JPEG data address, or nothing to remove it), and deletes the one it replaces
async function savePhoto(id: string, old: string | null | undefined, img: unknown) {
  let name: string | null = null;
  if (img) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(img)); if (!m) throw new Oops("That picture couldn't be used");
    const bytes = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0));
    if (bytes.length > 60000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Oops("That picture couldn't be used");
    name = newKey().slice(0, 24);
    const { error } = await db.storage.from(PHOTOS).upload(name + ".jpg", bytes, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    if (error) throw new Error("Couldn't save the photo, try again");
  }
  await db.from("digu_players").update({ photo: name }).eq("id", id);
  if (old) await db.storage.from(PHOTOS).remove([old + ".jpg"]).catch(() => {});
  return name;
}
async function needPlayer(b: Record<string, unknown>) { const p = await player(b.pid, b.pkey); if (!p) throw new Oops("Your profile wasn't found — set your name again"); return p; }
// The app's owner: friend codes (or profile ids) in the DIGU_OWNER secret
const isAdmin = (p: { id: string; tag?: string } | null | undefined) => {
  if (!p) return false;
  const l = (Deno.env.get("DIGU_OWNER") || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
  return l.includes(p.id.toUpperCase()) || (!!p.tag && l.includes(p.tag.toUpperCase()));
};
const pair = (x: string, y: string) => x < y ? { a: x, b: y } : { a: y, b: x };
async function friendsOf(me: { id: string; name: string; tag: string; stats: Record<string, number>; photo?: string | null }, withPeople = false) {
  const [{ data: fa }, { data: fb }] = await Promise.all([
    db.from("digu_friends").select("a,b,status,by_id").eq("a", me.id),
    db.from("digu_friends").select("a,b,status,by_id").eq("b", me.id)]);
  const links = [...(fa || []), ...(fb || [])] as { a: string; b: string; status: string; by_id: string }[];
  const ids = links.map(l => l.a === me.id ? l.b : l.a);
  const people: Record<string, { id: string; name: string; tag: string; seen: string; av: number | null; photo?: string | null }> = {};
  if (ids.length) { const { data } = await db.from("digu_players").select("id,name,tag,seen,av,photo").in("id", ids); (data || []).forEach((x: any) => people[x.id] = x); }
  const now = Date.now(), out = { friends: [] as unknown[], requests: [] as unknown[], sent: [] as unknown[] };
  for (const l of links) {
    const o = people[l.a === me.id ? l.b : l.a]; if (!o) continue;
    const row = { id: o.id, name: o.name, tag: o.tag, av: rowAv(o), online: now - Date.parse(o.seen) < ONLINE_P, seen: o.seen };
    if (l.status === "accepted") out.friends.push(row); else if (l.by_id === me.id) out.sent.push(row); else out.requests.push(row);
  }
  (out.friends as { online: boolean; name: string }[]).sort((x, y) => Number(y.online) - Number(x.online) || x.name.localeCompare(y.name));
  const { data: inv } = await db.from("digu_invites").select("id,from_id,code,created_at").eq("to_id", me.id);
  const fresh = (inv || []).filter((x: any) => now - Date.parse(x.created_at) < 20 * 60000);
  const invites = [];
  for (const x of fresh as any[]) {
    const t = await read(x.code);
    if (!t || t.state.status !== "lobby" || !t.state.seats.some(z => !z)) { await db.from("digu_invites").delete().eq("id", x.id); continue; }
    let from = people[x.from_id]?.name; // a play request can come from someone who isn't a friend yet
    if (!from) { const { data: f } = await db.from("digu_players").select("name").eq("id", x.from_id).maybeSingle(); from = f?.name; }
    invites.push({ id: x.id, code: x.code, from: from || "A player", n: t.state.n, rounds: t.state.rounds, at: x.created_at });
  }
  let all: unknown[] | undefined;
  if (withPeople) {
    const linked = new Set(ids);
    const { data } = await db.from("digu_players").select("id,name,tag,seen,av,photo").neq("id", me.id).eq("banned", false).eq("hidden", false)
      .order("seen", { ascending: false }).limit(500); // every player with a profile, most recently active first
    all = (data || []).filter((x: any) => !linked.has(x.id)).slice(0, 400)
      .map((x: any) => ({ id: x.id, name: x.name, tag: x.tag, av: rowAv(x), online: now - Date.parse(x.seen) < ONLINE_P, seen: x.seen }));
  }
  return { me: { pid: me.id, name: me.name, tag: me.tag, stats: me.stats || {}, photo: me.photo ?? null, ...(isAdmin(me) ? { admin: true } : {}) }, ...out, invites, ...(all ? { people: all } : {}) };
}
async function friendAction(a: string, b: Record<string, unknown>) {
  if (a === "profile") {
    const name = clean(b.name); if (!name) throw new Oops("Type your name first");
    const p = b.pid ? await player(b.pid, b.pkey) : null;
    if (p) { await db.from("digu_players").update({ name, seen: new Date().toISOString(), ...avOf(b.av) }).eq("id", p.id); return { pid: p.id, tag: p.tag, name }; }
    const key = newKey(), id = crypto.randomUUID();
    for (let i = 0; i < 8; i++) {
      const tag = newTag();
      const { error } = await db.from("digu_players").insert({ id, h: await sha(key), name, tag, stats: {}, ...avOf(b.av) });
      if (!error) return { pid: id, pkey: key, tag, name };
    }
    throw new Error("Couldn't make your profile, try again");
  }
  const me = await needPlayer(b);
  if (a === "push") { // the Android app's Firebase push address for this player
    const token = String(b.token || "").slice(0, 400); if (!/^[\w:.\-]{20,}$/.test(token)) throw new Oops("Bad push token");
    await db.from("digu_players").update({ push: null }).eq("push", token).neq("id", me.id); // one phone, one player
    await db.from("digu_players").update({ push: token }).eq("id", me.id);
    return { ok: true };
  }
  if (a === "wpush") { // 9.9: this phone's Web Push address (iPhone Home Screen app, browsers), or null to stop
    const sb = b.sub as WSub | null;
    if (sb == null) { await db.from("digu_players").update({ wpush: null }).eq("id", me.id); return { ok: true }; }
    const ok = sb && typeof sb.endpoint === "string" && /^https:\/\/[^\s]{10,900}$/.test(sb.endpoint) && typeof sb.keys?.p256dh === "string" && typeof sb.keys?.auth === "string" && sb.keys.p256dh.length < 200 && sb.keys.auth.length < 60;
    if (!ok) throw new Oops("Bad push address");
    const clean = { endpoint: sb.endpoint, keys: { p256dh: sb.keys.p256dh, auth: sb.keys.auth } };
    await db.from("digu_players").update({ wpush: null }).eq("wpush->>endpoint", clean.endpoint).neq("id", me.id); // one phone, one player
    await db.from("digu_players").update({ wpush: clean }).eq("id", me.id);
    return { ok: true };
  }
  if (a === "photo") { // a profile photo, cropped and made small on the phone (a fresh image: no location or other hidden data)
    const name = await savePhoto(me.id, me.photo, b.img);
    await db.from("digu_players").update({ seen: new Date().toISOString() }).eq("id", me.id);
    return { photo: name };
  }
  if (a === "history") {
    const { data } = await db.from("digu_history").select("uid,at,entry").eq("pid", me.id).order("at", { ascending: false }).limit(100);
    return { history: (data || []).map((r: any) => ({ ...r.entry, uid: r.uid, at: Date.parse(r.at) })) };
  }
  if (a === "hclear") { await db.from("digu_history").delete().eq("pid", me.id); return { ok: true }; }
  if (a === "deleteme") { // 3.98: a player deletes their own profile: friends, invites and match history go with it
    if (isAdmin(me)) throw new Oops("The owner's profile can't be deleted"); // 6.9
    await db.from("digu_players").delete().eq("id", me.id);
    if (me.photo) await db.storage.from(PHOTOS).remove([me.photo + ".jpg"]).catch(() => {});
    return { ok: true };
  }
  if (a === "admin" || a === "aplayer" || a === "atable" || a === "abots" || a === "abot") {
    if (!isAdmin(me)) throw new Oops("Only the app's owner can do that");
    if (a === "abots") return { bots: await botList(true) };
    if (a === "abot") { // 8.4: the owner manages the bots: add, rename, delete, photo
      const act = String(b.do || ""), id = String(b.id || "");
      if (act === "add") {
        const name = clean(b.name); if (!name) throw new Oops("Type a name");
        const all = await botList(true); if (all.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Oops("There's already a bot called " + name);
        const { error } = await db.from("digu_bots").insert({ name, sort: all.length + 1 }); if (error) throw new Oops("Couldn't add the bot");
      } else {
        if (!/^[0-9a-f-]{36}$/.test(id)) throw new Oops("Unknown bot");
        const { data: bt } = await db.from("digu_bots").select("id,name,photo").eq("id", id).maybeSingle(); if (!bt) throw new Oops("That bot wasn't found");
        if (act === "rename") { const name = clean(b.name); if (!name) throw new Oops("Type a name"); const { error } = await db.from("digu_bots").update({ name }).eq("id", id); if (error) throw new Oops("There's already a bot with that name"); }
        else if (act === "delete") { const all = await botList(true); if (all.length <= 6) throw new Oops("Keep at least 6 bots: a table can need up to 6"); await db.from("digu_bots").delete().eq("id", id); if (bt.photo) await db.storage.from(PHOTOS).remove([bt.photo + ".jpg"]).catch(() => {}); }
        else if (act === "photo" || act === "nophoto") {
          let name: string | null = null;
          if (act === "photo") {
            const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.img || "")); if (!m) throw new Oops("That picture couldn't be used");
            const bytes = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)); if (bytes.length > 60000 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Oops("That picture couldn't be used");
            name = "bot-" + newKey().slice(0, 20);
            const { error } = await db.storage.from(PHOTOS).upload(name + ".jpg", bytes, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false }); if (error) throw new Error("Couldn't save the photo, try again");
          }
          await db.from("digu_bots").update({ photo: name }).eq("id", id);
          if (bt.photo) await db.storage.from(PHOTOS).remove([bt.photo + ".jpg"]).catch(() => {});
        } else throw new Oops("Unknown action");
      }
      return { bots: await botList(true) };
    }
    if (a === "admin") {
      const now = Date.now(), day = new Date(now - 86400000).toISOString(), week = new Date(now - 7 * 86400000).toISOString();
      const cnt = async (f: (q: any) => any) => (await f(db.from("digu_players").select("id", { count: "exact", head: true }))).count || 0;
      const [all, today, wk, banned] = await Promise.all([cnt(q => q), cnt(q => q.gt("seen", day)), cnt(q => q.gt("seen", week)), cnt(q => q.eq("banned", true))]);
      const q = clean(b.q).toLowerCase();
      let pq = db.from("digu_players").select("id,name,tag,seen,created_at,av,photo,stats,banned,hidden").order("seen", { ascending: false }).limit(200);
      if (q) pq = pq.or(`name.ilike.*${q.replace(/[%*,().]/g, "")}*,tag.ilike.*${q.replace(/[%*,().]/g, "")}*`);
      const { data: ps } = await pq;
      const { data: ts } = await db.from("digu_tables").select("code,state,updated_at").gt("updated_at", day).order("updated_at", { ascending: false }).limit(60);
      const tables = (ts || []).filter((t: any) => t.state?.status !== "closed").map((t: any) => ({ code: t.code, status: t.state.status, round: t.state.round, rounds: t.state.rounds,
        players: (t.state.seats || []).filter(Boolean).map((x: any) => ({ name: x.name, bot: !!x.bot })), chat: (t.state.chat || []).length, at: t.updated_at }));
      return { stats: { players: all, today, week: wk, banned, tables: tables.length, playing: tables.filter((t: any) => t.status === "play").length },
        players: (ps || []).map((x: any) => ({ id: x.id, name: x.name, tag: x.tag, seen: x.seen, created: x.created_at, av: rowAv(x), photo: !!x.photo, matches: x.stats?.matches || 0, banned: !!x.banned, hidden: !!x.hidden, owner: isAdmin(x) })), tables };
    }
    if (a === "aplayer") {
      const id = String(b.id || ""), act = String(b.do || "");
      if (!/^[0-9a-f-]{36}$/.test(id)) throw new Oops("Unknown player");
      const { data: tp } = await db.from("digu_players").select("id,tag,photo").eq("id", id).maybeSingle();
      if (!tp) throw new Oops("That player wasn't found");
      if (isAdmin(tp) && act !== "rename" && act !== "nophoto" && act !== "photo") throw new Oops("That's an owner profile");
      if (act === "rename") { const name = clean(b.name); if (!name) throw new Oops("Type a name"); await db.from("digu_players").update({ name }).eq("id", id); }
      else if (act === "hide" || act === "unhide") await db.from("digu_players").update({ hidden: act === "hide" }).eq("id", id);
      else if (act === "ban" || act === "unban") await db.from("digu_players").update({ banned: act === "ban", push: null }).eq("id", id);
      else if (act === "nophoto") await savePhoto(id, tp.photo, null);
      else if (act === "photo") await savePhoto(id, tp.photo, b.img); // the owner sets a player's photo
      else if (act === "delete") { await db.from("digu_players").delete().eq("id", id); if (tp.photo) await db.storage.from(PHOTOS).remove([tp.photo + ".jpg"]).catch(() => {}); } // their friends, invites and history go with them
      else throw new Oops("Unknown action");
      return { ok: true };
    }
    const code = String(b.code || "").replace(/\D/g, "").slice(0, 6), act = String(b.do || "");
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await read(code); if (!row) throw new Oops("No table with that code");
      const s = row.state;
      if (act === "close") { s.status = "closed"; s.msg = "The table was closed by the app's owner"; }
      else if (act === "clearchat") s.chat = [];
      else throw new Oops("Unknown action");
      s.ev++; if (await write(code, row.v, s) != null) return { ok: true };
    }
    throw new Error("Busy table, try again");
  }
  if (a === "invites") { // the Android app's background check while the game is closed: fresh invites only, and it doesn't mark you as online
    const now = Date.now(), out = [];
    const { data: inv } = await db.from("digu_invites").select("id,from_id,code,created_at").eq("to_id", me.id);
    for (const x of (inv || []) as any[]) {
      if (now - Date.parse(x.created_at) >= 20 * 60000) continue;
      const t = await read(x.code); if (!t || t.state.status !== "lobby" || !t.state.seats.some(z => !z)) continue;
      const { data: f } = await db.from("digu_players").select("name").eq("id", x.from_id).maybeSingle();
      out.push({ id: x.id, code: x.code, from: f?.name || "A friend" });
    }
    return { invites: out };
  }
  await db.from("digu_players").update({ seen: new Date().toISOString() }).eq("id", me.id);
  if (a === "add") {
    const tag = String(b.tag || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const { data: o } = await db.from("digu_players").select("id,name").eq("tag", tag).maybeSingle();
    if (!o) throw new Oops("No player with that friend code");
    if (o.id === me.id) throw new Oops("That's your own friend code");
    const k = pair(me.id, o.id);
    const { data: ex } = await db.from("digu_friends").select("status,by_id").eq("a", k.a).eq("b", k.b).maybeSingle();
    if (ex?.status === "accepted") throw new Oops(`${o.name} is already your friend`);
    if (ex && ex.by_id === me.id) throw new Oops(`You already asked ${o.name}`);
    if (ex) await db.from("digu_friends").update({ status: "accepted" }).eq("a", k.a).eq("b", k.b); // they asked you first
    else await db.from("digu_friends").insert({ ...k, status: "pending", by_id: me.id });
  }
  else if (a === "answer") {
    const k = pair(me.id, String(b.id || ""));
    if (b.ok) await db.from("digu_friends").update({ status: "accepted" }).eq("a", k.a).eq("b", k.b).eq("status", "pending").neq("by_id", me.id);
    else await db.from("digu_friends").delete().eq("a", k.a).eq("b", k.b);
  }
  else if (a === "unfriend") { const k = pair(me.id, String(b.id || "")); await db.from("digu_friends").delete().eq("a", k.a).eq("b", k.b); }
  else if (a === "invite") {
    const fid = String(b.id || ""), code = String(b.code || "");
    const k = pair(me.id, fid);
    const { data: ex } = await db.from("digu_friends").select("status").eq("a", k.a).eq("b", k.b).maybeSingle();
    if (ex?.status !== "accepted") { // not a friend: a play request, only while that player is online
      const { data: o } = await db.from("digu_players").select("seen").eq("id", fid).maybeSingle();
      if (!o) throw new Oops("That player wasn't found");
      if (Date.now() - Date.parse(o.seen) >= ONLINE_P) throw new Oops("You can invite players who aren't your friends only while they're online");
    }
    const t = await read(code);
    if (!t || t.state.status !== "lobby" || !t.state.seats.some(x => x?.pid === me.id)) throw new Oops("Invite from your table's lobby");
    const { data: last } = await db.from("digu_invites").select("created_at").eq("to_id", fid).eq("from_id", me.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (last && Date.now() - Date.parse(last.created_at) < 8000) throw new Oops("Wait a few seconds before inviting again"); // 3.93: no notification floods
    await db.from("digu_invites").delete().eq("to_id", fid).eq("from_id", me.id);
    const iid = crypto.randomUUID();
    await db.from("digu_invites").insert({ id: iid, to_id: fid, from_id: me.id, code });
    await pushInvite(fid, { type: "invite", id: iid, code, from: me.name }).catch(() => {}); // instant notification, if their phone has one
  }
  else if (a === "dismiss") await db.from("digu_invites").delete().eq("id", String(b.id || "")).eq("to_id", me.id);
  else if (a !== "me") throw new Oops("Unknown request");
  return friendsOf(me, !!b.people);
}
// ---------- Match history (digu_history: one row per player and match, locked like the other tables) ----------
const HIST_MAX = 300;
async function addHistory(pid: string, uid: string, at: number, entry: Record<string, unknown>) {
  await db.from("digu_history").upsert({ pid, uid, at: new Date(at).toISOString(), entry }, { onConflict: "pid,uid", ignoreDuplicates: true });
  const { data } = await db.from("digu_history").select("uid").eq("pid", pid).order("at", { ascending: false }).range(HIST_MAX, HIST_MAX + 200);
  if (data?.length) await db.from("digu_history").delete().eq("pid", pid).in("uid", data.map((x: any) => x.uid)); // keep the newest 300
}
// One player's view of a friends match: their seat first, then the others in seat order
function tableEntry(s: S, code: string, me: number, left: boolean) {
  const n = s.n, rot = Array.from({ length: n }, (_, r) => (me + r) % n), pen = (s as any).pen as number[] | null;
  const players = rot.map((p, r) => ({ name: r === 0 ? "You" : s.seats[p]!.name.replace(" (left)", ""), me: r === 0, bot: !!s.seats[p]?.bot && !s.seats[p]?.left, total: s.score[p] || 0 }));
  const best = Math.max(...players.map(x => x.total)), tops = players.filter(x => x.total === best);
  return { kind: "friends", code, rounds: s.rounds, played: s.round, players,
    hist: (((s as any).hist || []) as (number[] | null)[]).slice(0, s.round).map(row => row ? rot.map(p => row[p] ?? 0) : null),
    pen: pen && pen.some(Boolean) ? rot.map(p => pen[p] || 0) : null,
    result: left ? "left" : tops.length > 1 && tops.some(x => x.me) ? "draw" : players[0].total === best ? "won" : "lost", flush: !!s.over?.flush };
}
// One player's view of a Bondi match (the same shape as a Digu one, with kind "bondi")
function bondiEntry(s: S, code: string, me: number, left: boolean) {
  const n = s.n, rot = Array.from({ length: n }, (_, r) => (me + r) % n);
  // ranked by rounds won (got out), then points, then fewer times the bondibui (4.7)
  const T = s.seats.map(() => ({ w: 0, b: 0 })), bb = s.b?.bb || [];
  ((s.b?.hist || []) as (number[] | null)[]).forEach((row, k) => { if (!row) return; row.forEach((d, p) => { if (d > 0 && T[p]) T[p].w++; }); // every player who gets out wins the round
    if (bb[k] != null) { if (bb[k] >= 0 && T[bb[k]]) T[bb[k]].b++; } else row.forEach((d, p) => { if (d < 0 && T[p]) T[p].b++; }); });
  const players = rot.map((p, r) => ({ name: r === 0 ? "You" : s.seats[p]!.name.replace(" (left)", ""), me: r === 0, bot: !!s.seats[p]?.bot && !s.seats[p]?.left, total: s.score[p] || 0, won: T[p].w, bb: T[p].b }));
  const cmp = (x: typeof players[0], y: typeof players[0]) => y.won - x.won || y.total - x.total || x.bb - y.bb;
  const sorted = players.slice().sort(cmp), tops = players.filter(x => cmp(x, sorted[0]) === 0), best = sorted[0];
  return { kind: "bondi", code, rounds: s.rounds, played: s.round, ranga: !!s.ranga, players,
    hist: ((s.b?.hist || []) as (number[] | null)[]).slice(0, s.round).map(row => row ? rot.map(p => row[p] ?? 0) : null),
    losers: bb.length ? bb.slice(0, s.round).map(l => l == null || l < 0 ? null : (l - me + n) % n) : undefined,
    result: left ? "left" : tops.length > 1 && tops.some(x => x.me) ? "draw" : cmp(players[0], best) === 0 ? "won" : "lost" };
}
async function recordBondi(s: S, code: string) { // the end of a Bondi match: saved for everyone at the table with a profile
  for (let p = 0; p < s.n; p++) {
    const seat = s.seats[p]; if (!seat?.pid || seat.left) continue;
    const e = bondiEntry(s, code, p, false);
    await addHistory(seat.pid, matchUid(s, code), Date.now(), e).catch(() => {});
    // 5.1: a finished Bondi match counts in Played and Won (bmatches/bwins keep Bondi's own count)
    const { data } = await db.from("digu_players").select("stats").eq("id", seat.pid).maybeSingle();
    const st = { matches: 0, wins: 0, rounds: 0, digus: 0, ...(data?.stats || {}) } as Record<string, number>;
    st.matches++; st.bmatches = (st.bmatches || 0) + 1; st.rounds += s.round;
    if (e.result === "won") { st.wins++; st.bwins = (st.bwins || 0) + 1; }
    await db.from("digu_players").update({ stats: st }).eq("id", seat.pid);
  }
}
const matchUid = (s: S, code: string) => `t:${code}:${s.created}:${(s as any).games || 0}`;
// When a match ends: matches, wins and Digu calls for each person at the table who has a profile
async function recordMatch(s: S, code: string) {
  const lead = Math.max(...s.score);
  const winners = s.score.map((v, i) => v === lead ? i : -1).filter(i => i >= 0);
  for (let p = 0; p < s.n; p++) {
    const seat = s.seats[p]; if (!seat?.pid) continue;
    const { data } = await db.from("digu_players").select("stats").eq("id", seat.pid).maybeSingle();
    const st = { matches: 0, wins: 0, rounds: 0, digus: 0, ...(data?.stats || {}) } as Record<string, number>;
    st.matches++; if (winners.length === 1 && winners[0] === side(s, p)) st.wins++;
    st.rounds += s.round; st.digus += (s as any).digus?.[p] || 0;
    await db.from("digu_players").update({ stats: st }).eq("id", seat.pid);
    if (!seat.left) await addHistory(seat.pid, matchUid(s, code), Date.now(), tableEntry(s, code, p, false)).catch(() => {}); // someone who left was saved when they left
  }
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const a = String(b.a || "");
  try {
    if (a === "vapid") return json({ key: (await vapidKeys()).pub }); // 9.9: the public key phones subscribe with
    if (a === "elog") { // 10.5: an app error or freeze, reported by a phone: no names or ids, only what went wrong (kept for 14 days)
      const t = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);
      const list = (Array.isArray(b.e) ? b.e : []).slice(0, 5).map((x: any) => ({ ver: t(x?.ver, 12), app: t(x?.app, 40), screen: t(x?.screen, 40), msg: t(x?.msg, 400) })).filter(x => x.msg);
      const { count } = await db.from("digu_errors").select("id", { count: "exact", head: true }).gt("at", new Date(Date.now() - 3600000).toISOString());
      if (list.length && (count || 0) < 2000) await db.from("digu_errors").insert(list);
      if (Math.random() < 0.02) await db.from("digu_errors").delete().lt("at", new Date(Date.now() - 14 * 86400000).toISOString());
      return json({ ok: true });
    }
    if (a === "bots") return json({ bots: (await botList()).map(x => ({ name: x.name, look: x.look, photo: x.photo })) }); // 8.4: the phones' bots (games against bots)
    if (["profile", "me", "add", "answer", "unfriend", "invite", "dismiss", "invites", "push", "photo", "history", "hclear", "deleteme", "admin", "aplayer", "atable", "abots", "abot", "wpush"].includes(a)) return json(await friendAction(a, b));
    if (a === "create") {
      const name = clean(b.name); if (!name) throw new Oops("Type your name first");
      const n = [2, 3, 4].includes(Number(b.n)) ? Number(b.n) : 4, rounds = [3, 5, 7, 10, 0].includes(Number(b.rounds)) ? Number(b.rounds) : 5;
      await db.from("digu_tables").delete().lt("updated_at", new Date(Date.now() - 86400000).toISOString()); // tidy up old tables
      const key = newKey(), h = await sha(key), now = Date.now();
      const game = b.game === "bondi" ? "bondi" : "digu";
      const s: S = { game, ranga: game === "bondi" && !!b.ranga, n, rounds, round: 0, status: "lobby", created: now, seats: Array(n).fill(null), score: Array(n).fill(0), hands: [], disc: [], stock: [], turn: 0, phase: "draw", took: null, picked: [], last: now, over: null, msg: "", ev: 0 };
      const pr = await player(b.pid, b.pkey);
      // 5.3: a limit on new tables, so nobody can flood the server: per profile, and (looser, as phones on one mobile network share an address) per network address
      const ip = (req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "").split(",")[0].trim();
      const ih = ip ? (await sha("digu-ip:" + ip)).slice(0, 24) : null; // only a scrambled form of the address is kept, with the table, for a day at most
      const since = (ms: number) => String(now - ms);
      const made = async (col: string, val: string, ms: number) => (await db.from("digu_tables").select("code", { count: "exact", head: true }).eq(col, val).gt("state->>created", since(ms))).count || 0;
      if (pr && (await made("state->seats->0->>pid", pr.id, 60000) >= 3 || await made("state->seats->0->>pid", pr.id, 3600000) >= 20)) throw new Oops("You've made a lot of tables just now. Wait a little, then try again.");
      if (ih && (await made("state->>ih", ih, 60000) >= 10 || await made("state->>ih", ih, 3600000) >= 60)) throw new Oops("Too many new tables from this network just now. Wait a little, then try again.");
      if (ih) (s as any).ih = ih;
      s.seats[0] = { name, h, bot: false, ready: true, seen: now, ...avOf(b.av), ...(pr ? { pid: pr.id } : {}), ...(pr?.photo ? { ph: pr.photo } : {}) };
      for (let i = 0; i < 8; i++) {
        const code = String(100000 + rnd(900000));
        const { error } = await db.from("digu_tables").insert({ code, v: 0, state: s });
        if (!error) return json({ code, seat: 0, key, view: view(s, code, 0, 0) });
      }
      throw new Error("Couldn't make a table, try again");
    }
    const code = String(b.code || "").replace(/\D/g, "").slice(0, 6);
    if (code.length !== 6) throw new Oops("The code has 6 numbers");
    for (let attempt = 0; attempt < 5; attempt++) {
      const row = await read(code);
      if (!row || row.state.status === "closed") throw new Oops(a === "join" ? "No table with that code" : "This table has closed");
      const s = row.state, now = Date.now();
      if (a === "join") {
        const name = clean(b.name); if (!name) throw new Oops("Type your name first");
        if (s.status !== "lobby") throw new Oops("That game has already started");
        const free = s.seats.findIndex(x => !x); if (free < 0) throw new Oops("That table is full");
        const key = newKey();
        const pr = await player(b.pid, b.pkey);
        if (pr && s.seats.some(x => x?.pid === pr.id)) throw new Oops("You're already at this table");
        s.seats[free] = { name, h: await sha(key), bot: false, ready: true, seen: now, ...avOf(b.av), ...(pr ? { pid: pr.id } : {}), ...(pr?.photo ? { ph: pr.photo } : {}) };
        // 6.9: joining is being ready; when the last seat is taken, the match starts by itself (nobody is asked)
        if (s.seats.every(Boolean)) { s.status = "play"; (s as any).first = rnd(s.n); if (s.game === "bondi") bDeal(s); else deal(s); }
        const nv = await write(code, row.v, s); if (nv == null) continue;
        return json({ code, seat: free, key, view: view(s, code, nv, free) });
      }
      const h = await sha(String(b.key || "")), me = s.seats.findIndex(x => x && !x.bot && !x.left && x.h === h); // someone who left can no longer act here
      if (me < 0) throw new Oops("You're not at this table");
      const seat = s.seats[me]!; let changed = now - seat.seen > 4000; seat.seen = now;
      const host = me === hostOf(s);
      if (a === "state") { if (s.game === "bondi" ? bAdvance(s) : advance(s)) changed = true; }
      else if (a === "bplay" || a === "boffer" || a === "banswer" || a === "bgiveup") {
        if (s.game !== "bondi" || s.status !== "play" || !s.b) throw new Oops("Not a Bondi game");
        const bb = s.b;
        if (a === "bplay") { if (bb.turn !== me) throw new Oops("Not your turn"); bPlay(s, me, (b.ids as number[]) || []); }
        else if (a === "boffer") { const o = bOffers(s, me).find(x => x.kind === b.kind && x.to === Number(b.to)); if (!o) throw new Oops("You can't offer that now"); bb.offer = { ...o, at: now }; bb.msg = `${bName(s, me)} ${o.kind === "ask" ? `asks to take ${bName(s, o.to)}'s cards` : `offers ${bName(s, o.to)} their cards`}`; s.last = now; s.ev++; }
        else if (a === "banswer") { if (!bb.offer || bb.offer.to !== me) throw new Oops("No offer to answer"); bAnswer(s, !!b.yes); }
        else bGiveUp(s, me);
        changed = true;
      }
      else if (a === "ready") { if (s.status === "lobby") { seat.ready = !!b.ready; changed = true; } }
      else if (a === "start") {
        if (!host) throw new Oops("Only the table's host can start");
        if (s.status !== "lobby") throw new Oops("Already started");
        if (s.seats.some((x, i) => x && !x.bot && i && !x.ready)) throw new Oops("Wait until everyone is ready");
        const used = new Set(s.seats.filter(Boolean).map(x => x!.name)); let k = 0; const pool = (await botList()).slice().sort(() => Math.random() - .5);
        s.seats = s.seats.map(x => { if (x) return x; while (pool[k] && used.has(pool[k].name)) k++; const bt = pool[k++]; const nm = bt?.name || "Bot " + (used.size + 1); used.add(nm);
          return { name: nm, h: "", bot: true, ready: true, seen: now, ...(bt?.look ? { lk: bt.look } : {}), ...(bt?.photo ? { ph: bt.photo } : {}) }; });
        s.status = "play"; (s as any).first = rnd(s.n); if (s.game === "bondi") bDeal(s); else deal(s); changed = true;
      }
      else if (a === "chat") {
        const t = chatText(b.text); if (!t) throw new Oops("Type a message first");
        const chat = s.chat ||= [], mine = chat.filter(m => m.p === me);
        if (mine.length && now - mine[mine.length - 1].at < 700) throw new Oops("Slow down a little");
        if (mine.filter(m => now - m.at < 15000).length >= 8) throw new Oops("Too many messages — wait a moment");
        const to = null as number | null, ts = null as Seat; // 5.2: every message is for the whole table (private messages were taken out)
        s.chatN = (s.chatN || 0) + 1;
        chat.push({ i: s.chatN, p: me, name: seat.name.replace(" (left)", ""), t, at: now, ...(to != null ? { to, tn: ts!.name.replace(" (left)", "") } : {}) });
        if (chat.length > CHAT_MAX) chat.splice(0, chat.length - CHAT_MAX);
        changed = true;
      }
      else if (a === "tell") { // the player chooses to tell everyone they're one card from Digu
        if (s.status !== "play" || s.phase === "over" || !s.near?.[me]) throw new Oops("You're not one card from Digu right now");
        (s.told ||= s.seats.map(() => false))[me] = true; s.msg = `${seat.name} is one card away from Digu!`; s.ev++; changed = true;
      }
      else if (a === "draw") {
        if (s.status !== "play" || s.turn !== me || s.phase !== "draw") throw new Oops("Not your turn to take a card");
        draw(s, me, b.from === "disc"); changed = true;
      }
      else if (a === "throw" || a === "digu") {
        const id = Number(b.card);
        if (s.status !== "play" || s.turn !== me || s.phase !== "throw") throw new Oops("Not your turn to throw");
        if (!s.hands[me].includes(id)) throw new Oops("That card isn't in your hand");
        if (id === s.took) { // 11.3: taken from the discard pile by mistake: it goes back, and they take again (the turn's clock keeps running)
          if (a === "digu") throw new Oops("You can't throw away the card you just took");
          s.hands[me].splice(s.hands[me].indexOf(id), 1); s.disc.push(id); s.picked?.[me]?.pop(); s.took = null; s.phase = "draw"; s.ev++;
          s.msg = `${seat.name} put ${cname(id)} back on the discard pile`; changed = true;
        } else {
        if (a === "digu") { if (!isDigu(s.hands[me].filter(x => x !== id))) throw new Oops("Not yet — your 10 cards must make groups of 3 · 3 · 4"); endRound(s, me, id); }
        else throwCard(s, me, id);
        changed = true;
        }
      }
      else if (a === "next") {
        if (s.game === "bondi") { if (s.b?.over && !s.b.over.final) { bDeal(s); changed = true; } }
        else {
        if (!host) throw new Oops("Waiting for the host to start the next round");
        if (s.phase !== "over" || s.over?.final) throw new Oops("Not now");
        deal(s); changed = true;
        }
      }
      else if (a === "again" && s.game === "bondi") {
        if (!host) throw new Oops("Waiting for the host");
        if (!s.b?.over?.final) throw new Oops("Not now");
        s.round = 0; s.score = s.score.map(() => 0); s.b.hist = []; s.b.bb = []; (s as any).games = ((s as any).games || 0) + 1; (s as any).bSaved = false; bDeal(s); changed = true;
      }
      else if (a === "relobby") { // 3.92: after a match, back to the waiting room: bot seats open up so friends can be invited
        if (!host) throw new Oops("Waiting for the host");
        if (!(s.game === "bondi" ? s.b?.over?.final : s.over?.final)) throw new Oops("Not now");
        s.seats = s.seats.map(x => !x || x.bot || x.left ? null : { ...x, ready: true });
        s.status = "lobby"; s.round = 0; s.score = s.score.map(() => 0); s.hands = []; s.disc = []; s.stock = []; s.over = null; s.picked = []; s.took = null; s.phase = "draw"; s.turn = 0;
        delete (s as any).b; (s as any).hist = []; (s as any).pen = null; s.statsDone = false; (s as any).bSaved = false; s.near = undefined; s.told = undefined;
        (s as any).games = ((s as any).games || 0) + 1; (s as any).digus = Array(s.n).fill(0); // the next match is saved as a new one
        s.msg = "Back in the waiting room"; s.ev++; changed = true;
      }
      else if (a === "again") {
        if (!host) throw new Oops("Waiting for the host");
        if (!s.over?.final) throw new Oops("Not now");
        s.round = 0; s.score = s.score.map(() => 0); (s as any).hist = []; (s as any).pen = null; (s as any).games = ((s as any).games || 0) + 1; (s as any).digus = Array(s.n).fill(0); s.statsDone = false; (s as any).first = rnd(s.n); deal(s); changed = true;
      }
      else if (a === "leave") {
        const quit = s.game !== "bondi" && s.status === "play" && !s.over?.final; // leaving a Digu game in play costs 100 points
        if (quit) { s.score[me] = (s.score[me] || 0) - QUIT_PTS; ((s as any).pen ||= Array(s.n).fill(0))[me] -= QUIT_PTS; }
        if (s.status === "lobby") { if (host) s.status = "closed"; else s.seats[me] = null; }
        else if (s.seats.every((x, i) => i === me || !x || x.bot || x.left)) s.status = "closed"; // the last person to leave closes it
        else { seat.left = true; seat.name = seat.name + " (left)"; if (s.status === "play") skipLeaver(s, me); } // their turns are skipped from now on; the next person becomes host
        const ended = !!(s.over?.final || s.b?.over?.final) && (activeN(s) < 2 || humansN(s) < 2);
        s.ev++; if (!ended) { s.msg = `${seat.name.replace(" (left)", "")} left the ${quit ? `game (−${QUIT_PTS} points)` : "table"}`; if (s.b) s.b.msg = s.msg; } else if (s.b) s.msg = s.b.msg;
        let lrec = false, lbrec = false; // the match ended because too few are left: save it like any finished match
        if (s.status === "play" && s.game !== "bondi" && s.over?.final && !s.statsDone) { s.statsDone = true; lrec = true; }
        if (s.status === "play" && s.game === "bondi" && s.b?.over?.final && !(s as any).bSaved) { (s as any).bSaved = true; lbrec = true; }
        const nv = await write(code, row.v, s); if (nv == null) continue;
        if (quit && seat.pid) await addHistory(seat.pid, matchUid(s, code), now, tableEntry(s, code, me, true)).catch(() => {}); // saved as Left, with the 100 points
        if (s.game === "bondi" && seat.pid && s.b && s.round > 0 && (!s.b.over?.final || lbrec)) await addHistory(seat.pid, matchUid(s, code), now, bondiEntry(s, code, me, true)).catch(() => {}); // a Bondi match left before the end
        if (lrec) await recordMatch(s, code).catch(() => {});
        if (lbrec) await recordBondi(s, code).catch(() => {});
        return json({ ok: true });
      }
      else throw new Oops("Unknown request");
      let v = row.v, record = false, bRecord = false;
      if (s.over?.final && !s.statsDone) { s.statsDone = true; record = changed = true; }
      if (s.game === "bondi" && s.b?.over?.final && !(s as any).bSaved) { (s as any).bSaved = true; bRecord = changed = true; }
      if (changed) { const nv = await write(code, row.v, s); if (nv == null) continue; v = nv; }
      if (record) await recordMatch(s, code).catch(() => {});
      if (bRecord) await recordBondi(s, code).catch(() => {});
      return json({ view: view(s, code, v, me) });
    }
    throw new Error("Busy table, try again");
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Something went wrong" }, e instanceof Oops ? 400 : 500);
  }
});
