// node --test userscripts/tests: JOYclub Party-Scan über zwei Tabs (eigene Datei: der Test lädt die Anmeldungsliste wie die Seite und dauert)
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


// 0.18 (Nutzer 14.12.): lief im anderen Tab der Party-Scan im Hintergrund, läuft er hier selbst weiter, sobald der Tab weg ist
// (lädt die Anmeldungsliste wie die Seite: drei leere Nachlade-Runden à 5 s – daher länger)
// 0.20: Party ist angemeldet (nur angemeldete Partys werden gescannt)
test('JOYclub: unterbrochener Party-Scan (Hintergrund) läuft im wartenden Tab selbst weiter', { timeout: 120000 }, async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_lock: { tab: 'andererTab', ts: Date.now(), info: 'Opa-Scan Partys (Hintergrund)' } };
  const karte = '<section data-date="20.12.2026"><div class="card-list-ui-list-item event-card-ui" data-element-id="555"><a class="card-ui-link" href="/event/555.testparty.html">x</a><div class="card-ui-detail-btn-container"><j-button>Angemeldet</j-button></div><div class="card-ui-information-headline">Testparty</div></div></section>';
  const html = `<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><button class="button_past_events">x</button>${karte}</body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/dates_partys/events/registrations/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC)), 'JOYclub-Modul gestartet');
  await page.evaluate(() => window.__joy.bgEvStart());
  await page.evaluate(() => window.__SC.gs('jaf_lock', { tab: 'andererTab', ts: Date.now() - 60000, info: 'alt' }));
  assert.ok(await waitFor(page, () => { const l = window.__SC.gm('jaf_lock', null); return !!(l && l.tab === window.__SC.TAB_ID && /Partys \(Hintergrund\)/.test(l.info || '')); }, 60000), 'Scan läuft hier weiter');
  await ctx.close();
});

// 0.19.0-fix3 (Nutzer 16.12.): gescannt werden nur Partys, auf denen ein eigenes Konto angemeldet ist – nicht gemerkte, nicht Altlasten
test('JOYclub: Party-Scan ignoriert nur auf angemeldeten Partys', { timeout: 60000 }, async () => {
  const karte = (id, knopf) => `<section data-date="20.12.2026"><div class="card-list-ui-list-item event-card-ui" data-element-id="${id}"><a class="card-ui-link" href="/event/${id}.p${id}.html">x</a><div class="card-ui-detail-btn-container">${knopf}</div></div></section>`;
  const html = `<html><head><meta charset="utf-8"></head><body data-session-user-id="9000">${karte(601, '<j-button>Angemeldet</j-button>')}${karte(602, '<span class="event_bookmark_btn">Gemerkt</span>')}${karte(603, '<j-button>Warteliste</j-button>')}</body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/dates_partys/events/registrations/', html, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } }, api: () => null, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__joy.nurAngemeldet)), 'JOYclub-Modul gestartet');
  const l = await page.evaluate(async () => (await window.__joy.nurAngemeldet(window.__joy.readRegistrations())).map((e) => [e.id, e.ang]));
  // 0.19.0-fix5: alle Partys bleiben (gelesen für AWO), ignoriert wird nur, wo ang
  assert.deepEqual(l.sort(), [['601', true], ['602', false], ['603', true]]);
  // Partygast-Verfall: 6 Monate ohne physische Party; ohne bekanntes Datum kein Verfall
  const v = await page.evaluate(() => { const f = window.__joy.partyVerfallen; return [
    f({ partyPhys: '2026-05-01' }, null, '2026-12-16'), f({ partyPhys: '2026-07-01' }, null, '2026-12-16'),
    f({ srcs: { Party: '2026-01-10' } }, null, '2026-12-16'), f(null, { source: 'Party', seen: '2026-11-01' }, '2026-12-16'), f({}, {}, '2026-12-16')]; });
  assert.deepEqual(v, [true, false, true, false, false]);
  await ctx.close();
});

// 0.19.0-fix4: einmalige Bereinigung – Sichtungen als Partygast vergessen, andere Quellen bleiben, nichts wird Altbestand
test('JOYclub: Partygast-Sichtungen werden einmal vergessen', { timeout: 60000 }, async () => {
  const P1 = '/profile/101.a.html', P2 = '/profile/102.b.html', P3 = '/profile/103.c.html';
  const daten = {
    jaf_accounts: { [P1]: { name: 'A', type: 'Paar', srcs: { Party: '2026-11-01' }, seenSrc: 'Party', seen: '2026-11-01' },
      [P2]: { name: 'B', type: 'Mann', srcs: { Party: '2026-11-01', Besucher: '2026-10-01' }, seenSrc: 'Party', seen: '2026-11-01' } },
    jaf_log: { [P1]: { name: 'A', type: 'Paar', source: 'Party', seen: '2026-11-01', method: 'Skript', unblocked: { ts: 1 } },
      [P3]: { name: 'C', type: 'Mann', source: 'Gruppen', method: 'Skript' } },
    jaf_events: { 7: { name: 'x', doneTs: 5 } },
  };
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_party_bereinigt: 1 };
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC && window.__joy.memBereit())), 'JOYclub-Modul und Gedächtnis bereit');
  await page.evaluate((d) => { for (const [k, v] of Object.entries(d)) window.__joy.jafSetze(k, v); window.__SC.gs('jaf_party_bereinigt', 0); window.__joy.partyBereinigen(); }, daten);
  assert.ok(await page.evaluate(() => !!window.__SC.gm('jaf_party_bereinigt', 0)), 'Bereinigung gelaufen');
  const r = await page.evaluate(() => ({ acc: window.__joy.jafAcc(), log: window.__joy.jafLog(), ev: window.__joy.jafEv() }));
  assert.ok(r.acc['/profile/101.a.html'], JSON.stringify(Object.keys(r.acc)) + ' / ' + JSON.stringify(Object.keys(r.log)));
  assert.deepEqual(r.acc['/profile/101.a.html'].srcs, {});
  assert.equal(r.acc['/profile/101.a.html'].partyVergessen, 1);
  assert.deepEqual(r.acc['/profile/102.b.html'].srcs, { Besucher: '2026-10-01' });
  assert.equal(r.acc['/profile/102.b.html'].seenSrc, 'Besucher');
  assert.equal(r.acc['/profile/102.b.html'].partyVergessen, undefined);
  assert.equal(r.log['/profile/101.a.html'].source, '');
  assert.equal(r.log['/profile/103.c.html'].source, 'Gruppen');
  assert.equal(r.ev['7'].doneTs, undefined);
  await ctx.close();
});

// 0.19.0-fix16: einmal das Gedächtnis aus den Scans verwerfen – Ignorierliste, Fickliste, aktuelle Sperren bleiben
test('JOYclub: Gedächtnis wird einmal verworfen', { timeout: 60000 }, async () => {
  const P = (n) => `/profile/${n}.x${n}.html`;
  const daten = {
    jaf_accounts: { [P(1)]: { name: 'A', type: 'Paar' }, [P(2)]: { name: 'B', type: 'Mann' }, [P(3)]: { name: 'C', type: 'Paar' } },
    jaf_mem: { [P(1)]: { name: 'A', type: 'Paar' }, [P(4)]: { name: 'D', type: 'Paar' } },
    jaf_log: { [P(1)]: { name: 'A', type: 'Paar', source: 'Gruppen', method: 'Skript' },
      [P(5)]: { name: 'E', type: 'Paar', source: 'Gruppen', method: 'Skript', unblocked: { ts: 1 } },
      [P(6)]: { name: 'F', type: 'Paar', source: 'Suche', method: 'Skript' } },
    jaf_ignored: { [P(1)]: { name: 'A', id: '1' }, [P(3)]: { name: 'C', id: '3' } },
  };
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_party_bereinigt: 1, jaf_gedaechtnis_verworfen_1: 1 };
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC && window.__joy.memBereit())), 'JOYclub-Modul und Gedächtnis bereit');
  await page.evaluate((d) => { for (const [k, v] of Object.entries(d)) window.__joy.jafSetze(k, v); window.__SC.gs('jaf_gedaechtnis_verworfen_1', 0); window.__joy.gedaechtnisVerwerfen(); }, daten);
  assert.ok(await page.evaluate(() => !!window.__SC.gm('jaf_gedaechtnis_verworfen_1', 0)), 'Verwerfen gelaufen');
  const r = await page.evaluate(() => ({ acc: Object.keys(window.__joy.jafAcc()).sort(), mem: Object.keys(window.__joy.jafMem()).sort(), log: Object.keys(window.__joy.jafLog()).sort() }));
  assert.deepEqual(r.acc, [P(1), P(3)]);
  assert.deepEqual(r.mem, [P(1)]);
  assert.deepEqual(r.log, [P(1), P(6)]);
  await ctx.close();
});

// 0.19.0-fix18 (Nutzer 17.12.): aufeinanderliegende Griffe lassen sich wieder trennen – die Zugrichtung entscheidet
test('JOYclub: Regler mit aufeinanderliegenden Griffen', { timeout: 60000 }, async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_party_bereinigt: 1, jaf_gedaechtnis_verworfen_1: 1 };
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html, gm, api: () => null, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__joy.mkSlider)), 'JOYclub-Modul gestartet');
  const box = await page.evaluate(() => {
    window.__werte = null;
    const s = window.__joy.mkSlider('vis', [99, 100], (v) => { window.__werte = v; }, () => {});
    s.el.style.cssText = 'position:fixed;left:50px;top:100px;width:400px;height:30px';
    document.body.appendChild(s.el); window.__sl = s;
    const k = s.el.querySelectorAll('.kn')[1].getBoundingClientRect();
    return { x: k.left + k.width / 2, y: k.top + k.height / 2 };
  });
  await page.mouse.move(box.x, box.y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(box.x - i * 15, box.y);
  await page.mouse.up();
  const v = await page.evaluate(() => window.__sl.get());
  assert.ok(v[0] < 90, 'unterer Griff nach links gezogen: ' + JSON.stringify(v));
  assert.equal(v[1], 100);
  await ctx.close();
});

// 0.19.0-fix19 (App-Chat 17.12.): nach dem Verwerfen keine Frage „Daten gelöscht?“, der Rettungsanker wird neu geschrieben
test('JOYclub: nach dem Verwerfen keine Rettungsanker-Frage', { timeout: 60000 }, async () => {
  const alt = Date.now() - 864e5;
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_party_bereinigt: 1, jaf_gedaechtnis_verworfen_1: Date.now() - 1000,
    jaf_anc: { h: {}, n: { jaf_accounts: 90000 }, total: 90000, size: 1, ts: alt } };
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC && window.__joy.memBereit())), 'JOYclub-Modul und Gedächtnis bereit');
  assert.ok(await waitFor(page, () => ((window.__SC.gm('jaf_anc', null) || {}).ts || 0) > Date.now() - 60000, 20000), 'Rettungsanker neu geschrieben');
  assert.equal(await page.evaluate(() => !!document.querySelector('.jaf-ask-body')), false, 'keine Frage');
  await ctx.close();
});
