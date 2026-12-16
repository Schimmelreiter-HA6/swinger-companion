// node --test userscripts/tests: gemeinsames Scan-Fenster je Plattform (eigene Datei, api.test ist nah an der Zeitgrenze je Datei)
// node --test userscripts/tests: Schnittstellen-Wege des großen Umbaus (0.9.0) gegen nachgebaute Antworten
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const ok = (data) => ({ json: { code: 0, data, msg: '' } });
const sessionInfo = (membership, second = false) => ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], geo_location: { city: 'Teststadt' }, membership, secondary_location_status: second } });
const POP_HTML = '<html><head></head><body><header><a href="/inbox">Post</a></header><main></main></body></html>';   // pageKind: „normal“
const POP_GM = { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 } };              // Kontobindung schon erledigt
const HOOK_POP = 'window.__scPopTest = (x) => { window.__pop = x; };';
const HOOK_JOY = 'window.__scJoyTest = (x) => { window.__joy = x; };';
const waitFor = async (page, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(expr)) return true; await wait(100); } return false; };

// ---------- poppen.de ----------
function poppenApi(over = {}) {
  return (path, req) => {
    const p = path.replace(/^\/v2-api\//, '');
    if (over[p]) return over[p](req);
    for (const [k, fn] of Object.entries(over)) if (k.endsWith('*') && p.startsWith(k.slice(0, -1))) return fn(req, p);
    if (path.startsWith('/v2-api/')) return ok({});
    return null;
  };
}


// 0.18 (Designvorgabe 14.12.): Poppens Scan-Fenster nutzt die gemeinsame Tabelle; gleiche Zeilen vorn, Poppens eigene hinten
test('poppen: Scan-Zahlen – gemeinsame Zeilen zuerst, Warteliste hinten; Fenster in Poppens Schrift', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__pop && window.__SC)), 'poppen-Modul gestartet');
  const r = await page.evaluate(() => {
    const z = window.__pop.scanZahlen({ total: 8, hits: 6, known: 1, queued: 5, inQueue: 0, white: 2, near: 0 });
    const l = window.__SC.ScanDialog.lauf({ pf: 'poppen', titel: 'T' });
    const font = getComputedStyle(document.querySelector('.sc-sd')).fontFamily;
    document.querySelector('.sc-sd-hg').remove();
    return { z, font };
  });
  assert.deepEqual(r.z, [['Mitglieder gelesen', 8], ['Über der Grenze', 6], ['Schon blockiert', 1], ['Neu zu blockieren', 5], ['Whitelist', 2],
    ['Vorgemerkt (knapp unter der Grenze)', 0], ['Neu auf der Warteliste', 5], ['Schon auf der Warteliste', 0]]);
  assert.match(r.font, /Source Sans 3/);
  await ctx.close();
});

// 0.18 (Nutzer 14.12., „DoMemberScan“): Poppens Mitgliedersuche über den Mitglieder-Scan des Kerns
test('poppen: Mitgliedersuche über den Kern – Schritte alt → jung, Seiten, Zählung, Warteliste', async () => {
  const u = (uid, age) => ({ uid, nickname: 'N' + uid, gender: ['m'], age: [age] });
  const api = poppenApi({
    'user/session/info': () => sessionInfo('premium'),
    'user/search': (req) => {
      const b = req.body || {};
      if (b.limit === 1) return ok({ users: [], total: 0 });
      if (b.age_min === 99) return ok({ users: b.page === 1 ? [u('901', 99), u('902', 99)] : [u('903', 99)], total: 3, next_page: b.page === 1 ? 2 : 0 });
      if (b.age_min === 98) return ok({ users: [u('904', 98)], total: 1, next_page: 0 });
      return ok({ users: [], total: 0, next_page: 0 });
    },
  });
  const gm = { ...POP_GM, vaf2_settings: { 'groups.m.ignore': { v: true, src: false } } };
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop), 'poppen-Modul gestartet');
  const r = await page.evaluate(async () => {
    const steps = [];
    const res = await window.__pop.scanSearch({ stop: () => false, outer: (i, n) => steps.push(`${i}/${n}`), phase: () => {}, step: () => {}, hinweis: () => {} });
    return { total: res.total, hits: res.hits, queued: res.queued, steps };
  });
  const such = calls.filter((c) => c.path === '/v2-api/user/search' && c.body && c.body.limit === 20).map((c) => `${c.body.age_min}-${c.body.age_max}:${c.body.page}`);
  // Grenze aus den Werkswerten (Opa ab 50): Jahr für Jahr 99 … 50, bei 99 zwei Seiten
  assert.deepEqual(such.slice(0, 4), ['99-99:1', '99-99:2', '98-98:1', '97-97:1']);
  assert.equal(such.length, 51); assert.equal(such[such.length - 1], '50-50:1');
  assert.equal(r.steps.length, 51); assert.equal(r.steps[0], '0/50'); assert.equal(r.steps[50], '50/50');
  assert.equal(r.total, 4);
  assert.equal(r.hits, 4);
  assert.equal(r.queued, 4);
  // 0.18 (test80): abgebrochen im vierten Schritt (60–69) → der nächste Lauf beginnt dort, nicht wieder oben; nach „fertig“ wieder bei 99
  const vor = calls.length;
  await page.evaluate(async () => { let halt = false; await window.__pop.scanSearch({ stop: () => halt, outer: (i) => { if (i >= 3) halt = true; }, phase: () => {}, step: () => {}, hinweis: () => {} }); });
  const zweit = calls.slice(vor).filter((c) => c.path === '/v2-api/user/search' && c.body && c.body.limit === 20).map((c) => c.body.age_min);
  assert.deepEqual(zweit.slice(0, 3), [90, 80, 70], 'nach „fertig“ beginnt der Lauf wieder oben (jetzt in Zehnerspannen)');
  const vor2 = calls.length;
  await page.evaluate(async () => { await window.__pop.scanSearch({ stop: () => false, outer: () => {}, phase: () => {}, step: () => {}, hinweis: () => {} }); });
  const dritt = calls.slice(vor2).filter((c) => c.path === '/v2-api/user/search' && c.body && c.body.limit === 20).map((c) => c.body.age_min);
  assert.equal(dritt[0], 60, 'setzt an der Abbruchstelle fort: ' + dritt.slice(0, 3).join(','));
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): Einstellungen in der gemeinsamen Reihenfolge des Kerns
test('poppen: Einstellungen in der gemeinsamen Reihenfolge', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__pop && window.__SC)), 'poppen-Modul gestartet');
  const r = await page.evaluate(() => {
    const d = document.createElement('div'); document.body.appendChild(d);
    window.__pop.renderSettings(d);
    const titel = [...d.querySelectorAll('#vaf-set-body > h2')].map((h) => (h.childNodes[0] ? h.childNodes[0].textContent : h.textContent).trim());
    const R = window.__SC.Einstellungen.REIHENFOLGE.map(([, t]) => t);
    const h = [...d.querySelectorAll('#vaf-set-body > h2')].find((x) => x.textContent.trim() === 'Scans & Whitelist');
    const sw = h ? [...h.nextElementSibling.children].map((r) => ({ l: (r.querySelector('.vaf-l') || r).textContent.trim(), d: !!r.querySelector('.vaf-d') })) : null;
    const inAbschnitt = (l) => { const r = [...d.querySelectorAll('.vaf-r')].find((x) => (x.querySelector('.vaf-l') || x).textContent.trim() === l); if (!r) return null; let h = r.parentElement.previousElementSibling; return h && h.tagName === 'H2' ? h.textContent.trim() : '?'; };
    const ex = Object.fromEntries(['Debug-Ausgaben', 'Testlauf', 'Erster Scan', 'Lauf zurücksetzen', 'API-Rekorder', 'Grenzen je Quelle'].map((l) => [l, inAbschnitt(l)]));
    const betrieb = (() => { const h = [...d.querySelectorAll('#vaf-set-body > h2')].find((x) => x.textContent.trim() === 'Betrieb'); return h ? [...h.nextElementSibling.children].map((r) => (r.querySelector('.vaf-l') || r).textContent.trim()) : []; })();
    const kb = (() => { const h = [...d.querySelectorAll('#vaf-set-body > h2')].find((x) => x.textContent.trim() === 'Kontobindung'); return h ? [...h.nextElementSibling.children].map((r) => r.innerText.replace(/\s+/g, ' ').trim()) : []; })();
    return { titel, R, sw, ex, betrieb, kb };
  });
  // Framework 57: Betrieb und Kontobindung aus dem Kern
  assert.deepEqual(r.betrieb, ['Lauf zurücksetzen']);
  assert.equal(r.kb.length, 2, JSON.stringify(r.kb));
  assert.match(r.kb[0], /^Daten gehören zu ?TestNick, seit /); assert.match(r.kb[1], /^Daten an anderes Konto übergeben ?Übergeben …$/);
  // Nutzer 14.12. 18:53: Experten wie auf JOYclub in Abschnitten
  // Nutzer 14.12. 18:58/18:59: Debug-Ausgaben, Testlauf, Prüflauf, API-Rekorder und Erster Scan nicht mehr in den Einstellungen
  assert.deepEqual(r.ex, { 'Debug-Ausgaben': null, Testlauf: null, 'Erster Scan': null, 'Lauf zurücksetzen': 'Betrieb', 'API-Rekorder': null, 'Grenzen je Quelle': 'Grenzen und Blockieren' });   // 0.19 (dev16): umbenannt und umgekehrt
  assert.ok(!r.titel.includes('Prüflauf') && !r.titel.includes('API-Rekorder'), r.titel.join(' | '));
  const rang = (t) => { const i = r.R.indexOf(t === 'Blockierliste' ? 'Ignorierliste' : t); return i < 0 ? -1 : i; };
  const haupt = r.titel.filter((t) => !['Männer', 'Frauen', 'Paare'].includes(t));
  assert.equal(haupt[0], 'Moppel-Liebhaber', haupt.join(' | '));
  const EX = ['Home Assistant', 'Anzeige', 'Abgleich mit den anderen Seiten', 'Kontobindung', 'Prüflauf', 'Betrieb', 'API-Rekorder'];
  const raenge = haupt.filter((t) => !EX.includes(t)).map(rang);
  const exR = haupt.filter((t) => EX.includes(t)).map(rang);
  assert.deepEqual(exR, [...exR].sort((a, b) => a - b), 'Experten unter sich geordnet');
  if (exR.length) assert.ok(haupt.indexOf(haupt.find((t) => EX.includes(t))) > haupt.indexOf(haupt.filter((t) => !EX.includes(t)).pop()), 'Experten am Ende');
  assert.ok(raenge.every((x) => x >= 0), haupt.join(' | '));
  assert.deepEqual(raenge, [...raenge].sort((a, b) => a - b), haupt.join(' | '));
  assert.ok(r.titel.indexOf('Männer') > r.titel.indexOf('Grenzen und Blockieren'), 'Gruppen unter „Grenzen und Blockieren“');
  assert.ok(r.sw, 'Abschnitt „Scans & Whitelist“');
  assert.ok(!haupt.includes('Scans') && !haupt.includes('Whitelist'), haupt.join(' | '));
  // Nutzer 14.12. 16:47: Whitelist(en), Warteliste, Scan-Einstellungen
  { const L = r.sw.map((x) => x.l), wi = L.findIndex((l) => /Whitelist/.test(l)), wa = L.findIndex((l) => /^Warteliste/.test(l)), hs = L.findIndex((l) => /^Hintergrundscan/.test(l));
    assert.ok(wi === 0 && wa > wi && hs > wa, JSON.stringify(L)); }
  assert.ok(r.sw.some((x) => /^Automatische Whitelist/.test(x.l)), JSON.stringify(r.sw));
  assert.ok(r.sw.every((x) => /^Hintergrundscan/.test(x.l) || !x.d), JSON.stringify(r.sw));
  // test93 (Handy): in „Sicherung“ ragt bei 360 px nichts über den Rand
  await page.setViewportSize({ width: 360, height: 800 });
  const raus = await page.evaluate(() => { const h = [...document.querySelectorAll('#vaf-set-body > h2')].find((x) => x.textContent.trim() === 'Sicherung'); const c = h.nextElementSibling, cr = c.getBoundingClientRect();
    const zeile = c.querySelector('.vaf-r'), lab = zeile.querySelector('.vaf-lab').getBoundingClientRect().width / zeile.getBoundingClientRect().width;
    return { raus: [...c.querySelectorAll('button, .vaf-mini')].filter((b) => b.getBoundingClientRect().right > cr.right + 1).map((b) => b.textContent.trim()), lab: Math.round(lab * 100) }; });
  assert.deepEqual(raus.raus, []);
  assert.ok(raus.lab >= 25 && raus.lab <= 36, 'Beschriftung etwa 1/3: ' + raus.lab + ' %');
  // test104 (Note10): AWO-Raster und Gewichtung ragten rechts über den Rand
  const awo = await page.evaluate(() => { const h = [...document.querySelectorAll('#vaf-set-body > h2')].find((x) => x.textContent.trim() === 'AWO-Faktor'); const c = h.nextElementSibling, cr = c.getBoundingClientRect();
    return [...c.querySelectorAll('input, b, span')].filter((b) => b.getBoundingClientRect().width && b.getBoundingClientRect().right > cr.right + 1).map((b) => b.textContent.trim() || b.tagName); });
  assert.deepEqual(awo, []);
  // test131 (Note10): Anwesenheitsquote am Handy über die volle Breite, Zahlenfelder zeigen ganze Zahlen
  const q = await page.evaluate(() => { const r = [...document.querySelectorAll('.vaf-r')].find((x) => /^Anwesenheitsquote/.test(x.textContent.trim()));
    const lab = r.querySelector('.vaf-lab').getBoundingClientRect(), ctl = r.querySelector('.vaf-ctl').getBoundingClientRect(), rr = r.getBoundingClientRect();
    const ins = [...r.querySelectorAll('input')].map((i) => i.getBoundingClientRect().width);
    return { ueber: lab.bottom <= ctl.top + 1, breit: Math.round(ctl.width / rr.width * 100), minIn: Math.round(Math.min(...ins)), n: ins.length }; });
  // test132: Automatische Whitelist zählen liest die Fickliste nur einmal und merkt sich die Zahl
  const aw = await page.evaluate(async () => { const SC = window.__SC, P = window.__pop; for (let i = 1; i <= 30; i++) P.Members.put({ uid: 'u' + i, nick: 'n' + i, auto: i % 3 ? {} : { friend: 1 } }); await P.Members.flush(); let k = 0; const alt = SC.FL.uidsMitStatus; SC.FL.uidsMitStatus = (...a) => { k++; return alt.apply(SC.FL, a); };
    const n = await window.__pop.autoWhitelistCount(); SC.FL.uidsMitStatus = alt; return { n, k, gemerkt: window.__pop.G.get('autowl_n', null) }; });
  // test133: Hochrechnung „Mit neuen Einstellungen“ liest Fickliste/Whitelist nur einmal, Ergebnis wie je Mitglied gerechnet
  const pj = await page.evaluate(async () => { const SC = window.__SC, P = window.__pop;
    for (let i = 100; i < 700; i++) P.Members.put({ uid: 'p' + i, nick: 'q' + i, g: ['m'], ages: [20 + (i % 70)], seen: { suche: 1 }, blk: i % 4 ? null : { opa: 1, src: 'suche' } });
    await P.Members.flush();
    const alt = P.S(), neu = JSON.parse(JSON.stringify(alt)); neu.groups.m.ignore = Object.fromEntries(Object.entries(neu.groups.m.ignore).map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => Math.max(18, x - 10)) : v]));
    let k = 0; const f = SC.FL.uidsMitStatus; SC.FL.uidsMitStatus = (...a) => { k++; return f.apply(SC.FL, a); };
    const t0 = performance.now(); const r = await P.projection(alt, neu); const ms = performance.now() - t0; SC.FL.uidsMitStatus = f;
    // Gegenprobe ohne Vorab: dieselbe Rechnung je Mitglied über classify
    let add = 0; await P.Members.each((m) => { if (!m.ages || !m.ages.length) return; const b = m.blk && m.blk.opa && !m.unblk; if (!b && P.classify(m, 'suche', neu).ignore && !(m.blk && !m.unblk)) add++; });
    return { k, ms: Math.round(ms), add: r.add, add2: add, keep: r.keep }; });
  assert.ok(pj.k <= 2, JSON.stringify(pj)); assert.ok(pj.add > 0, JSON.stringify(pj)); assert.equal(pj.add, pj.add2, JSON.stringify(pj));
  assert.ok(aw.k <= 1, JSON.stringify(aw)); assert.ok(aw.n >= 10, JSON.stringify(aw)); assert.equal(aw.gemerkt, aw.n);
  assert.ok(q.ueber, JSON.stringify(q)); assert.ok(q.breit >= 95, JSON.stringify(q)); assert.equal(q.n, 9); assert.ok(q.minIn >= 48, JSON.stringify(q));
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): Poppen-Startseite – Beitrag gerahmt, Ring nicht angeschnitten (innen, wenn die Zeile ihn abschneidet),
//  Alter aus „<span>vor 4 Minuten</span> · Mann · 61 Jahre“ wird Pille, eigenes Bild bleibt unmarkiert
test('poppen: Startseite – Rahmen, Ring innen, Alter aus der Kopfzeile, eigenes Bild ohne Ring', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const html = `<html><head><meta charset="utf-8"></head><body><header><a href="/inbox">Post</a></header><main>
    <div class="eigen"><a href="/p/testnick"><img src="data:," style="width:56px;height:56px;border-radius:50%"></a></div>
    <div data-index="0"><div class="post" style="border-radius:16px;position:relative;padding:16px 0">
      <div class="zeile" style="display:flex;height:40px;overflow:hidden">
        <div class="av" style="width:40px;height:40px;overflow:hidden;border-radius:50%"><a href="/p/kontakt_opa"><img src="data:," style="width:40px;height:40px"></a></div>
        <div><a href="/p/kontakt_opa">Kontakt_Opa</a> hat eine Kontaktanzeige erstellt
          <span class="ant-typography ant-typography-secondary"><span title="15:09">vor 4 Minuten</span> &middot; Mann &middot; 61 Jahre &middot; 38 km</span></div>
      </div></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html, gm: { ...POP_GM, vaf2_settings: { 'groups.m.visual': { v: true, src: false } } }, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(() => document.body.appendChild(document.createElement('i')));
  assert.ok(await waitFor(page, () => !!document.querySelector('.post > .sc-rahmen') && !!document.querySelector('.sc-alter-txt')), 'Rahmen und Alterspille');
  const r = await page.evaluate(() => {
    const av = document.querySelector('.av');
    return { offset: av.style.outlineOffset, eigen: document.querySelector('.eigen img').closest('.sc-ring') || document.querySelector('.eigen .sc-ring, .eigen .sc-ring2') ? 'markiert' : 'frei',
      alter: document.querySelector('.sc-alter-txt').textContent, wort: document.querySelector('.ant-typography-secondary').textContent };
  });
  assert.equal(r.offset, '-3px', 'Ring innen (Zeile schneidet sonst ab)');
  assert.equal(r.eigen, 'frei');
  assert.match(r.alter, /61/);
  assert.doesNotMatch(r.wort, /\bMann\b/, 'Geschlechtswort durch Stufenwort ersetzt');
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): Profil mit Titelbild – der Ring gehört ans runde Profilbild, nicht ans größere Titelbild
test('poppen: Profilseite – Ring am runden Profilbild, nicht am Titelbild', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const html = `<html><head><meta charset="utf-8"></head><body><main>
    <div class="banner" style="width:900px;height:300px;border-radius:16px;overflow:hidden"><img src="data:," style="width:900px;height:300px"></div>
    <div class="av" style="width:160px;height:160px;border-radius:50%;overflow:hidden"><img src="data:," style="width:160px;height:160px"></div>
    <h1><span>Fremd_Opa</span></h1><div><span>Mann &middot; 61 Jahre &middot; 31 km</span></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/p/fremd_opa', html, gm: { ...POP_GM, vaf2_settings: { 'groups.m.visual': { v: true, src: false } } }, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && !!window.__pop.profilDeko));
  const r = await page.evaluate(() => {
    window.__pop.profilDeko({ nick: 'Fremd_Opa', desc: 'Mann · 61 Jahre · 31 km' }, null, '');
    const m = (sel) => { const e = document.querySelector(sel); return !!(e.classList.contains('sc-ring') || e.querySelector('.sc-ring, .sc-ring2') || e.style.outline || e.style.boxShadow); };
    const r1 = m('.av'); if (m('.banner')) return { banner: true, av: r1, banner2: true };
    // Profilbild noch nicht geladen (0 px, nur alt = Nick): Titelbild darf trotzdem keinen Ring bekommen
    const av2 = document.createElement('div'); av2.className = 'av2'; av2.style.cssText = 'border-radius:50%;overflow:hidden';
    const im = document.createElement('img'); im.alt = 'Fremd_Opa2'; im.style.cssText = 'width:0;height:0'; av2.appendChild(im);
    document.querySelector('.av').replaceWith(av2);
    document.querySelectorAll('.sc-ring, .sc-ring2').forEach((x) => x.remove()); const bn = document.querySelector('.banner'); bn.style.outline = ''; bn.style.boxShadow = ''; bn.classList.remove('sc-ring');
    window.__pop.profilDeko({ nick: 'Fremd_Opa2', desc: 'Mann · 61 Jahre · 31 km' }, null, '');
    return { banner: m('.banner'), av: r1, banner2: m('.banner') };
  });
  assert.deepEqual(r, { banner: false, av: true, banner2: false });
  await ctx.close();
});

// 0.18 (Nutzer 14.12., mobil): Nick nur in der klebenden Kopfzeile, Profilbild ein großes Rechteck → kein Ring, Kreis hinter
//  dem Nick (neben Poppens Online-Punkt), Stufenwort und Alterspille in der Infozeile
test('poppen: Profilseite mobil – Kreis hinter dem Nick, Stufenwort, Alterspille', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const html = `<html><head><meta charset="utf-8"></head><body><main>
    <div class="kopf" style="position:sticky;top:0"><h1><div class="S9U2mZ"><span>Fremd_Opa</span><span class="l1a5kH"><span class="ant-badge"><span class="ant-badge-status-dot"></span></span><svg></svg></span>
      <div class="wP3kQ4"><span class="ggpmlG">Mann &middot; 61 Jahre &middot; <a>Ort</a></span></div></div></h1></div>
    <div class="foto" style="border-radius:12px;overflow:hidden;width:375px;height:480px"><img alt="Fremd_Opa" src="data:," style="width:375px;height:480px"></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/p/fremd_opa', html, gm: { ...POP_GM, vaf2_settings: { 'groups.m.visual': { v: true, src: false } } }, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && !!window.__pop.profilDeko));
  const r = await page.evaluate(() => {
    window.__pop.profilDeko({ nick: 'Fremd_Opa', desc: 'Mann · 61 Jahre · Ort' }, null, '');
    const f = document.querySelector('.foto');
    return { ring: !!(f.style.outline || f.style.boxShadow || f.querySelector('.sc-ring, .sc-ring2')), punkt: !!document.querySelector('.l1a5kH > .sc-prof-punkt'),
      alter: !!document.querySelector('.ggpmlG .sc-alter-txt'), mann: /\bMann\b/.test(document.querySelector('.ggpmlG').textContent) };
  });
  assert.deepEqual(r, { ring: false, punkt: true, alter: true, mann: false });
  await ctx.close();
});

// test98 (Nutzer, Note10): echter mobiler Aufbau – Nick zweimal (klebende h1 und Block unter dem Foto), Infozeile mit Link
test('poppen: Profilseite mobil, echter Aufbau – Stufenwort, Alterspille, Kreis im Block unter dem Foto', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const kopf = '<div class="HTrYQK" style="position:sticky;top:0"><div class="SBQSmO"><div class="MVIYYF"><h1><div class="S9U2mZ"><span>Fremd_Opa</span><span class="l1a5kH"><span class="ant-badge"><span class="ant-badge-status-dot"></span></span><svg></svg></span><div class="wP3kQ4"><span class="ggpmlG">Mann · 44 Jahre · <a href="/ort">Ort</a>, 1 km</span></div></div></h1></div></div></div>';
  const block = '<div class="qMAxt-"><div class="foto" style="border-radius:12px;overflow:hidden;width:375px;height:480px"><img alt="Fremd_Opa" src="data:," style="width:375px;height:480px"></div><div class="NiqsOP"><div class="ostdn0"><div class="f4OiQL"><div class="PlSW-x"><span class="FTOyWh"><span>Fremd_Opa</span>&nbsp;</span><span class="l1a5kH"><span class="ant-badge ant-badge-status ant-badge-not-a-wrapper ant-theme"><span class="ant-badge-status-dot ant-badge-status-error"></span></span><svg></svg></span></div></div><div class="wP3kQ4"><span class="ggpmlG">Mann · 44 Jahre · <a href="/ort" class="ant-typography ant-typography-link">Ort</a>, 1 km</span></div></div><br><div class="_8TJii3"><a href="/inbox/p/Fremd_Opa" class="df-link-inherit"><span data-type="icon"><svg></svg></span><span data-type="label">Nachricht</span></a></div></div></div>';
  const html = `<html><head><meta charset="utf-8"></head><body><main>${kopf}${block}</main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/p/fremd_opa', html, gm: { ...POP_GM, vaf2_settings: { 'groups.m.visual': { v: true, src: false } } }, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && !!window.__pop.profilDeko));
  const r = await page.evaluate(() => {
    const pi = window.__pop.profileHeaderInfo();
    window.__pop.profilDeko(pi, null, '');
    const b = document.querySelector('.NiqsOP');
    return { nick: pi.nick, send: !!pi.send, punkt: !!b.querySelector('.l1a5kH > .sc-prof-punkt'), alter: !!b.querySelector('.ggpmlG .sc-alter-txt'), wort: !!b.querySelector('.ggpmlG .sc-wort'), diag: !!window.__scProfilDiag };
  });
  assert.deepEqual(r, { nick: 'Fremd_Opa', send: true, punkt: true, alter: true, wort: true, diag: true });
  await ctx.close();
});
