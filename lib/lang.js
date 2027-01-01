/* Language: English (as written in the app) or Dhivehi (ދިވެހި, Thaana script).
   The app is written in English. When Dhivehi is picked, every piece of text that appears on screen is
   swapped for its Dhivehi words from the table in lib/lang-dv.js (loaded just before this file).
   Player names and anything not in the table stay as they are. */
(function () {
  const KEY = "ss-lang";
  let lang = "en";
  try { lang = localStorage.getItem(KEY) === "dv" ? "dv" : "en"; } catch {}
  const THAANA = /[\u0780-\u07BF]/, LATIN = /[A-Za-z]/;
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, svg: 1, SVG: 1 };
  const INLINE = { B: 1, EM: 1, I: 1, STRONG: 1, SMALL: 1, A: 1, SPAN: 1, LABEL: 1, U: 1 };
  const ATTRS = ["placeholder", "aria-label", "title"];
  let D = {}, H = {}, P = [], missed = null;
  const DONE = new Set(); // 10.4: text this file wrote itself: never translated again

  function tr(s) {
    let k = s.trim();
    if (!k || !LATIN.test(k) || DONE.has(k)) return null;
    // 10.4: a name typed in Thaana inside English text ("Waiting for ސަފާ…"): translate the words around it, then put the name back
    let names = null;
    if (THAANA.test(k)) {
      names = []; k = k.replace(/[\u0780-\u07BF]+(?:[ \u200c\u200d]+[\u0780-\u07BF]+)*/g, m => { names.push(m); return "\uE000" + (names.length - 1) + "\uE001"; });
      if (!/[A-Za-z]{2,}/.test(k.replace(/\uE000\d+\uE001/g, ""))) return null;
    }
    let v = one(k);
    // "Digu · 4 players · 5 rounds": each piece on its own
    if (v == null && k.includes("· ")) {
      const lead = k.startsWith("· ") ? "· " : "", parts = k.slice(lead.length).split(" · ");
      let any = false;
      const out = parts.map(x => { const y = one(x); if (y != null) { any = true; return y; } return x; });
      if (any) v = lead + out.join(" · ");
    }
    if (v == null) { if (missed && !names) missed.add(k); return null; }
    if (names) v = String(v).replace(/\uE000(\d+)\uE001/g, (x, i) => names[+i]);
    // Card names (A♠, 10♥), "1 / 5" and "+100" keep their left-to-right order inside Dhivehi text
    v = String(v).replace(/(A-2-3 … Q-K-A|\d+ ?· ?\d+ ?· ?\d+|\d+ \/ \d+|(?:10|[2-9AJQK])[♠♥♦♣]|[+−-]\d+)/g, "\u2066$1\u2069");
    // 8.2: the Thaana font's spaces are very narrow: a wider space either side of "·" so the parts don't run together (not inside "3 · 3 · 4" and the like)
    v = v.split(/(\u2066[^\u2069]*\u2069)/).map((x, i) => i % 2 ? x : x.replace(/ \u200f?·\u200f? /g, "\u2002\u200f·\u200f\u2002")).join("");
    const out = s.replace(s.trim(), v); if (DONE.size > 3000) DONE.clear(); DONE.add(String(v).trim()); return out;
  }
  function one(k) {
    if (D[k] != null) return D[k];
    // 10.3: a pattern written for one piece doesn't swallow "a · b · c" (each piece is translated on its own below)
    for (const [re, f] of P) { const m = k.match(re); if (m && (re.source.includes("·") || !m.slice(1).some(g => g && g.includes(" · ")))) return f(...m); }
    return null;
  }
  // Thaana reads right to left: the block holding the words (not just a bold word inside it) turns
  function rtl(e) {
    while (e && INLINE[e.nodeName] && e.parentElement && e.parentElement.childNodes.length > 1 && getComputedStyle(e).display === "inline") e = e.parentElement;
    if (e && !e.hasAttribute("dir")) e.setAttribute("dir", "rtl");
  }
  function textNode(n) {
    const v = tr(n.nodeValue);
    if (v == null || v === n.nodeValue) return; // 10.2: a word that stays the same (WhatsApp, Viber) must not be set again: that would loop forever
    n.nodeValue = v;
    if (n.parentElement) rtl(n.parentElement);
  }
  // A sentence made of plain and bold pieces is swapped whole
  function mixed(e) {
    let txt = false, kid = false;
    for (let c = e.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3 && c.nodeValue.trim()) txt = true; else if (c.nodeType === 1) kid = true; }
    if (!txt || !kid) return false;
    const k = e.textContent.replace(/\s+/g, " ").trim(), v = H[k];
    if (v == null) { // a sentence with a name in bold: its pattern, as plain text
      const pv = LATIN.test(k) && !THAANA.test(k) ? one(k) : null; if (pv == null || pv === k) return false;
      e.textContent = pv; e.setAttribute("dir", "rtl"); return true;
    }
    e.innerHTML = v; e.setAttribute("dir", "rtl"); return true;
  }
  function el(e) {
    if (e.nodeName === "INPUT" || e.nodeName === "TEXTAREA") { attrs(e); return; }
    if (SKIP[e.nodeName] || e.classList?.contains("notr")) return;
    attrs(e);
    if (mixed(e)) return;
    for (let c = e.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) textNode(c); else if (c.nodeType === 1) el(c);
    }
  }
  function attrs(e) {
    for (const a of ATTRS) { const s = e.getAttribute && e.getAttribute(a); if (s) { const v = tr(s); if (v != null && v !== s) e.setAttribute(a, v); } }
  }
  const skipped = n => !n || n.closest(".notr,script,style,textarea,svg");
  function start() {
    document.documentElement.lang = "dv";
    document.documentElement.classList.add("lang-dv");
    el(document.body);
    new MutationObserver(list => {
      for (const m of list) {
        if (m.type === "characterData") { if (!skipped(m.target.parentElement)) { const p = m.target.parentElement; if (!mixed(p)) textNode(m.target); } }
        else if (m.type === "attributes") attrs(m.target);
        else for (const n of m.addedNodes) {
          if (n.nodeType === 3) { const p = n.parentElement; if (!skipped(p) && !mixed(p)) textNode(n); }
          else if (n.nodeType === 1 && !skipped(n.parentElement)) { if (!(n.parentElement && mixed(n.parentElement))) el(n); }
        }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  // 9.5: in English, names typed in Thaana are spelt in Latin letters (ސިރާޖް → Siraaj, ސައު → Sau).
  // Chat, the on-screen Dhivehi keyboard and the language button are left as they are.
  const TC = { "ހ": "h", "ށ": "sh", "ނ": "n", "ރ": "r", "ބ": "b", "ޅ": "lh", "ކ": "k", "އ": "", "ވ": "v", "މ": "m", "ފ": "f", "ދ": "dh", "ތ": "th", "ލ": "l", "ގ": "g", "ޏ": "gn", "ސ": "s", "ޑ": "d", "ޒ": "z", "ޓ": "t", "ޔ": "y", "ޕ": "p", "ޖ": "j", "ޗ": "ch",
    "ޘ": "th", "ޙ": "h", "ޚ": "kh", "ޛ": "dh", "ޜ": "z", "ޝ": "sh", "ޞ": "s", "ޟ": "dh", "ޠ": "t", "ޡ": "z", "ޢ": "", "ޣ": "gh", "ޤ": "q", "ޥ": "w", "ޱ": "n" };
  const TV = { "ަ": "a", "ާ": "aa", "ި": "i", "ީ": "ee", "ު": "u", "ޫ": "oo", "ެ": "e", "ޭ": "ey", "ޮ": "o", "ޯ": "oa", "ް": "" };
  function toLatin(t) {
    let out = "";
    for (let i = 0; i < t.length; i++) {
      const c = t[i], n = t[i + 1];
      if (c === "އ" && n === "ް") { // alif with sukun: the next consonant is doubled; at the end of a word, an "h"
        const nx = t[i + 2]; if (nx && TC[nx] != null && TC[nx]) out += TC[nx][0]; else out += "h"; i++; continue;
      }
      if (TC[c] != null) { out += TC[c]; continue; }
      if (TV[c] != null) { out += TV[c]; continue; }
      if (c === "،") { out += ","; continue; }
      out += c;
    }
    out = out.replace(/ee\b/g, "i").replace(/(dh|th)u\b/g, "$1"); // as names are usually written in English: Ali, Muhammadh, Faathimath
    return out.replace(/(^|[\s\-'(])([a-z])/g, (m, a, b) => a + b.toUpperCase()); // Capitals at the start of each word
  }
  const keepTh = e => !e || !!e.closest?.(".dg-cm,.dg-say,.dg-bub,.dg-clist,.dg-cpanel,[data-dg=lang],.dk-k,.dk-row,.th-keep");
  function latinNode(n) { if (!THAANA.test(n.nodeValue) || keepTh(n.parentElement) || n.parentElement?.closest?.("script,style,textarea")) return; const v = n.nodeValue.replace(/[\u0780-\u07BF]+(?:[ \u200c\u200d]+[\u0780-\u07BF]+)*/g, toLatin); if (v !== n.nodeValue) n.nodeValue = v; } // 10.5: only the Thaana words change, never the English around them
  function latinTree(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) latinNode(n); }
  function latinNames() {
    const go = () => {
      latinTree(document.body);
      new MutationObserver(list => { for (const m of list) { if (m.type === "characterData") latinNode(m.target); else for (const n of m.addedNodes) { if (n.nodeType === 3) latinNode(n); else if (n.nodeType === 1) latinTree(n); } } })
        .observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
  }

  window.Lang = {
    get: () => lang,
    // Change the language: the app restarts in it (games in progress are kept)
    set(l) { try { l === "dv" ? localStorage.setItem(KEY, "dv") : localStorage.removeItem(KEY); } catch {} location.reload(); },
    // Words for a piece of text in the language shown now (for text that is drawn, not placed on screen)
    t: s => (lang === "dv" ? (tr(String(s)) ?? s) : s),
    // For checking the table: text that appeared on screen with no Dhivehi words
    missing: () => (missed ? [...missed] : null),
    // 11.2: Thaana written in Latin letters (ޓީޗަރ → Teechar), for searching in English letters
    latin: s => String(s || "").replace(/[\u0780-\u07BF]+(?:[ \u200c\u200d]+[\u0780-\u07BF]+)*/g, toLatin)
  };
  if (lang !== "dv") { latinNames(); return; }
  try { if (localStorage.getItem("ss-lang-check")) missed = new Set(); } catch {}
  D = window.LANG_DV?.words || {}; H = window.LANG_DV?.html || {}; P = window.LANG_DV?.patterns || [];
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
