// Kaadu: open job vacancies from the Maldives Government Gazette (gazette.gov.mv).
// The gazette's public list of job announcements is read at most every 3 hours (newest first, until the pages hold no open jobs)
// and kept in digu_config (k = "jobs"); phones get only the jobs whose deadline hasn't passed, each linking to its page on the gazette.
//   POST { fresh? } → { at, checked, pending, jobs: [{ t: title, o: office, u: link, dl: deadline ms | null, at: posted ms | null, a: [[file name, file link]] }] }
// Only jobs in the Malé area are sent (Malé, Hulhumalé, Villimalé, Hulhulé, Thilafushi, Gulhifalhu): each notice is read once for its
// place of work ("ވަޒީފާ އަދާކުރަން ޖެހޭ ތަން", or the notice's own words) and its attachments; pending counts notices not read yet.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "apikey, authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Job = { t: string; o: string; u: string; dl: number | null; at: number | null };
const GZ_LIST = "https://www.gazette.gov.mv/iulaan?type=vazeefaa", GZ_EVERY = 3 * 3600000, MV = 5 * 3600000; // Maldives time: UTC+5
const GZ_MON: Record<string, number> = { "ޖަނ": 0, "ފެބ": 1, "މާރ": 2, "މާޗ": 2, "އެޕ": 3, "އޭޕ": 3, "މެއ": 4, "ޖޫނ": 5, "ޖުލ": 6, "އޮގ": 7, "ސެޕ": 8, "އޮކ": 9, "ނޮވ": 10, "ޑިސ": 11 };
function gzDate(s: string | undefined) { // "07 ޖަނަވަރީ 2027 14:00" (Maldives time) → ms, or null
  const m = /(\d{1,2})\s+(\S+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s || ""); if (!m) return null;
  const mon = GZ_MON[m[2].slice(0, 3)]; if (mon == null) return null;
  return Date.UTC(+m[3], mon, +m[1], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59) - MV;
}
const unEnt = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
function gzParse(html: string): Job[] {
  return html.split('class="col-md-12 bordered items').slice(1).map(it => {
    const t = /class="iulaan-title" href="(https:\/\/www\.gazette\.gov\.mv\/iulaan\/\d+)"[^>]*>([^<]+)</.exec(it);
    const o = /class="iulaan-office"[^>]*>\s*([^<]+?)\s*<\/a>/.exec(it);
    const dl = /ސުންގަޑި:\s*([^<]+?)\s*<\/div>/.exec(it), at = /ތާރީޚު:\s*([^<]+?)\s*<\/div>/.exec(it);
    return t ? { t: unEnt(t[2]).slice(0, 200), o: o ? unEnt(o[1]).slice(0, 120) : "", u: t[1], dl: gzDate(dl?.[1]), at: gzDate(at?.[1]) } : null;
  }).filter(Boolean) as Job[];
}
// ---- each notice: its place of work and its attachments (read once, kept in digu_config k = "jobd") ----
type Det = { v?: number; m: 0 | 1; a: [string, string][]; at: number; d?: string; s?: number }; // d: the post (designation), s: basic salary a month (MVR)
const MALE_DV = /(ހުޅުމާލެ|ހުޅުމާލޭ|ވިލިމާލެ|ވިލިމާލޭ|ވިލިނގިލި|ހުޅުލެ|ހުޅުލޭ|ތިލަފުށި|ގުޅީފަޅު|މާލެ|މާލޭ)(?!\s*(އަތޮޅު|އަތޮޅ))/;
const MALE_EN = /\b(Mal[eé]|Hulhumal[eé]|Villimal[eé]|Villingili|Hulhul[eé]|Thilafushi|Gulhifalhu)\b(?!\s*Atoll)/i;
const NOT_MALE = /(ރިސޯޓ|ރިޒޯޓ|resort|ކައުންސިލްގެ އިދާރާ|ރަށު ކައުންސިލ)/i;
const isMale = (s: string) => MALE_DV.test(s) || MALE_EN.test(s);
// an island, atoll or city other than Malé: "ތ. ބުރުނި", "ކ. ކާށިދޫ", "...އަތޮޅު", "...މަޑުލު", "އައްޑޫ ސިޓީ", an island council, a resort
const ISLAND = /((^|[\s(،,/])[\u0780-\u07A5]{1,2}\s?\.\s*[\u0780-\u07A5])|އަތޮޅު|މަޑުލު|(?<!މާލޭ\s?)(?<!މާލެ\s?)ސިޓީ|ކައުންސިލްގެ އިދާރާ|ރަށު|ރިސޯޓ|ރިޒޯޓ|resort|Atoll/i;
// a post as written, without a post number or the next label stuck on; a label caught instead of a post gives nothing
const cleanPost = (p: string) => { const x = p.split(/\s[^\s:]+\s*:/)[0].split(/\s(?:މަޤާމު\s*ނަ[ންމް]+ބަރ|ނަ[ންމް]+ބަރު?\s*:|Post\s*No|J-\d)/)[0].replace(/[:\-–]+$/, "").trim().slice(0, 90);
  return /^(ސްޕެޝަލައިޒޭޝަން|މަޤާމު|ނަ[ންމް]+ބަރ|ރޭންކު|ބޭނުންވާ|އަދަދު|ޢަދަދު)/.test(x) || x.length < 2 ? "" : x; };
const txt = (h: string) => unEnt(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " "));
function gzDetail(html: string, office: string): Det {
  const a = html.indexOf('class="col-md-12 details"'), b = html.indexOf('class="col-md-3 related-stuff"', a);
  const body = a >= 0 ? html.slice(a, b > a ? b : a + 200000) : html, text = txt(body);
  const k = text.search(/ވަޒީފާ\s*އަދާ\s*ކުރަން\s*ޖެހޭ\s*ތަން|Duty\s*Station|Place\s*of\s*work|Work\s*location/i);
  // the place of work as written (up to the next label); no island named there: an office in Malé
  const place = k >= 0 ? text.slice(k, k + 260).replace(/^[^:]*:\s*/, "").split(/\s(?:ވަޒީފާގެ|މުސާރަ|އުޖޫރަ|ޝަރުޠު|މަސްއޫލިއްޔަތު|ބޭނުންވާ|މަޤާމުގެ)/)[0] : "";
  const m = k >= 0 ? isMale(place) || !ISLAND.test(place) : !NOT_MALE.test(office + " " + text) && isMale(office + " " + text);
  // the post: after "މަޤާމު:" (up to the next label); the basic salary: the first amount in ރުފިޔާ after "އަސާސީ މުސާރަ" or "މުސާރަ:"
  let d = "";
  const dm = /(?:^|\s)(?:އިޢުލާނު\s*)?(?:މަޤާމު|މަޤާމް|މަގާމު|މަގާމް)\s*:\s*(.{2,90}?)(?=\s+(?:ބޭނުންވާ|މަޤާމުގެ|ސްޕެޝަލައިޒޭޝަން|ރޭންކު|މުއްދަތު|ޢަދަދު|އަދަދު|ވަޒީފާ|ގިންތި|ޖުމުލަ)|$)/.exec(text) || /(?:Designation|Position|Job\s*Title)\s*:\s*(.{2,80}?)(?=\s+[A-Z][a-z]+\s*:|$)/.exec(text);
  if (dm) d = cleanPost(dm[1]);
  let sal: number | undefined;
  // the salary may follow its label closely ("އަސާސީ މުސާރަ: 7,875.00 ރުފިޔާ", "މުސާރަ މަހަކު -/7585 ރުފިޔާ") or sit in a table after it
  // ("މުސާރަ އާއި އެލަވަންސްތައް … ރޭންކު 1 9214.00ރުފިޔާ"): the first amount in ރުފިޔާ after the label (basic salary first, then any salary label)
  const amount = /(?:-\/\s*)?(\d[\d,،]*(?:\.\d+)?)\s*(?:\/-\s*)?(?:ރުފިޔާ|Rf|MVR|Rufiyaa)|(?:MVR|Rf\.?)\s*(\d[\d,،]*(?:\.\d+)?)/i;
  for (const lab of [/އަސާސީ\s*މުސާރަ|Basic\s*Salary/gi, /މުސާރަ(?!ދެވޭ)|Salary/gi]) {
    for (const x of text.matchAll(lab)) { const n = amount.exec(text.slice(x.index!, x.index! + 380)); if (!n) continue;
      const v = Math.round(parseFloat((n[1] || n[2]).replace(/[,،]/g, ""))); if (v >= 500 && v < 500000) { sal = v; break; } }
    if (sal) break;
  }
  const files: [string, string][] = [], seen = new Set<string>();
  const ul = html.indexOf('class="attachment-list"'), side = ul >= 0 ? html.slice(ul, html.indexOf("</ul>", ul) + 5) : "";
  for (const x of (side + body).matchAll(/<a[^>]+href="(https?:\/\/[^"]+?\.(?:pdf|docx?|xlsx?|pptx?|zip|jpe?g|png))"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const u = x[1].replace(/&amp;/g, "&"); if (seen.has(u) || !/^https:\/\//.test(u)) continue; seen.add(u);
    let n = txt(x[2]); if (!n || /^https?:|\.(pdf|docx?|xlsx?)$/i.test(n)) { try { n = decodeURIComponent(u.split("/").pop() || "file"); } catch { n = "file"; } }
    files.push([n.slice(0, 80), u]);
    if (files.length >= 8) break;
  }
  return { v: DET_V, m: m ? 1 : 0, a: files, at: Date.now(), ...(d ? { d } : {}), ...(sal ? { s: sal } : {}) };
}
async function gzDetails(list: Job[], old: Record<string, Det>, until: number) {
  const ids = new Set(list.map(j => jobId(j.u))), det: Record<string, Det> = {};
  for (const id in old) if (ids.has(id) && old[id].v === DET_V) det[id] = old[id]; // keep only notices still listed (read with today's rules)
  const todo = list.filter(j => !det[jobId(j.u)]);
  for (let i = 0; i < todo.length && Date.now() < until; i += 6) {
    if (i && i % 30 === 0) await db.from("digu_config").upsert({ k: "jobd", v: det }); // saved as it goes: a server can stop at any time
    await Promise.all(todo.slice(i, i + 6).map(async j => {
      try { const r = await fetch(j.u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; KaaduApp/1.0; +https://huxsiraj-gif.github.io/shai-digu/)", "Accept-Language": "dv,en" }, signal: AbortSignal.timeout(15000) });
        if (r.ok) det[jobId(j.u)] = gzDetail(await r.text(), j.o); } catch { /* next time */ }
    }));
  }
  await db.from("digu_config").upsert({ k: "jobd", v: det });
  return det;
}
const DET_V = 3; // raise to read every notice again with new rules
const jobId = (u: string) => (u.match(/(\d+)$/) || [])[1] || u;
const gzOpen = (j: Job, now: number) => j.dl != null ? j.dl > now : j.at != null && now - j.at < 14 * 86400000; // no deadline shown: 2 weeks from posting
async function gzFetch(p: number) {
  const r = await fetch(GZ_LIST + (p > 1 ? "&page=" + p : ""), { headers: { "User-Agent": "Mozilla/5.0 (compatible; KaaduApp/1.0; +https://huxsiraj-gif.github.io/shai-digu/)", "Accept-Language": "dv,en" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("gazette " + r.status); return gzParse(await r.text());
}
async function gzRefresh() {
  const now = Date.now(), all: Job[] = []; let dry = 0;
  for (let p = 1; p <= 60 && dry < 3; p += 4) { // four pages at a time; stop after 3 pages in a row with no open job
    const pages = await Promise.all([p, p + 1, p + 2, p + 3].map(q => gzFetch(q).catch(() => null)));
    for (const l of pages) { if (!l) continue; if (!l.length) { dry = 3; break; } const open = l.filter(j => gzOpen(j, now)); all.push(...open); dry = open.length ? 0 : dry + 1; }
  }
  const seen = new Set<string>(), list = all.filter(j => !seen.has(j.u) && !!seen.add(j.u));
  if (list.length) await db.from("digu_config").upsert({ k: "jobs", v: { at: now, list } });
  const { data } = await db.from("digu_config").select("v").eq("k", "jobd").maybeSingle();
  det = await gzDetails(list, (data?.v || {}) as Record<string, Det>, now + 45000); detAt = Date.now();
  return list;
}
let det: Record<string, Det> = {}, detAt = 0;
let mem: { at: number; list: Job[] } | null = null, memAt = 0, busy = false;
let quickAt = 0;
async function jobs(fresh = false) {
  if (!mem || Date.now() - memAt > (fresh ? 60000 : 300000)) {
    const [{ data }, { data: dd }] = await Promise.all([db.from("digu_config").select("v").eq("k", "jobs").maybeSingle(), db.from("digu_config").select("v").eq("k", "jobd").maybeSingle()]);
    if (data?.v) { mem = data.v as { at: number; list: Job[] }; memAt = Date.now(); } if (dd?.v) det = dd.v as Record<string, Det>;
  }
  // notices not read yet (a refresh that ran out of time): read more of them, a few minutes apart
  const ok = (id: string) => det[id]?.v === DET_V;
  const unread = (mem?.list || []).filter(j => !ok(jobId(j.u))).length;
  if (unread && !busy && mem && Date.now() - detAt > 60000) {
    const none = !Object.values(det).some(x => x.m === 1 && x.v === DET_V); // nothing to show yet: read some now (12 s), the rest in the background
    busy = true; detAt = Date.now(); const run = gzDetails(mem.list, det, Date.now() + (none ? 12000 : 45000)).then(d => { det = d; detAt = Date.now(); }).catch(() => {}).finally(() => { busy = false; });
    if (none) await run; else (globalThis as any).EdgeRuntime?.waitUntil?.(run);
  }
  // 11.7: the card was just opened: look at the gazette's first pages for posts that are new since the last look (at most every 2 minutes)
  if (fresh && mem?.list.length && !busy && Date.now() - quickAt > 120000) {
    quickAt = Date.now();
    try {
      const now = Date.now(), known = new Set(mem.list.map(j => j.u));
      const add = (await Promise.all([1, 2].map(p => gzFetch(p).catch(() => [] as Job[])))).flat().filter(j => !known.has(j.u) && gzOpen(j, now));
      if (add.length) {
        const seen = new Set<string>(); mem = { at: mem.at, list: [...add, ...mem.list].filter(j => !seen.has(j.u) && !!seen.add(j.u)) }; memAt = Date.now();
        await db.from("digu_config").upsert({ k: "jobs", v: mem });
        busy = true; try { det = await gzDetails(mem.list, det, Date.now() + 10000); detAt = Date.now(); } finally { busy = false; }
      }
    } catch { /* the 3-hourly refresh still runs */ }
  }
  if ((!mem || Date.now() - mem.at > GZ_EVERY) && !busy) {
    busy = true;
    if (mem?.list.length) await db.from("digu_config").upsert({ k: "jobs", v: { at: Date.now() - GZ_EVERY + 300000, list: mem.list } }); // other servers wait 5 minutes meanwhile
    const run = gzRefresh().then(list => { if (list.length) { mem = { at: Date.now(), list }; memAt = Date.now(); } }).catch(() => {}).finally(() => { busy = false; });
    if (!mem?.list.length) await run; else (globalThis as any).EdgeRuntime?.waitUntil?.(run);
  }
  const now = Date.now();
  const open = (mem?.list || []).filter(j => gzOpen(j, now));
  return { at: mem?.at || now, checked: Math.max(quickAt, mem?.at || 0), pending: open.filter(j => !ok(jobId(j.u))).length,
    jobs: open.filter(j => ok(jobId(j.u)) && det[jobId(j.u)].m === 1).map(j => { const x = det[jobId(j.u)]; const d = x.d ? cleanPost(x.d) : ""; return { ...j, a: x.a, ...(d ? { d } : {}), ...(x.s ? { s: x.s } : {}) }; }).sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || +jobId(b.u) - +jobId(a.u)) }; // newest posts first
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  let fresh = false; try { fresh = !!(await req.json())?.fresh; } catch { /* no body */ }
  try { return json(await jobs(fresh)); } catch (e) { return json({ error: e instanceof Error ? e.message : "Something went wrong" }, 500); }
});
