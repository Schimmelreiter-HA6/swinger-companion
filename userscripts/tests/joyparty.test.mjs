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
test('JOYclub: unterbrochener Party-Scan (Hintergrund) läuft im wartenden Tab selbst weiter', { timeout: 120000 }, async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_lock: { tab: 'andererTab', ts: Date.now(), info: 'Opa-Scan Partys (Hintergrund)' } };
  const karte = '<section data-date="20.12.2026"><div class="card-list-ui-list-item event-card-ui" data-element-id="555"><a class="card-ui-link" href="/event/555.testparty.html">x</a><div class="card-ui-information-headline">Testparty</div></div></section>';
  const html = `<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><button class="button_past_events">x</button>${karte}</body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/dates_partys/events/registrations/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC)), 'JOYclub-Modul gestartet');
  await page.evaluate(() => window.__joy.bgEvStart());
  await page.evaluate(() => window.__SC.gs('jaf_lock', { tab: 'andererTab', ts: Date.now() - 60000, info: 'alt' }));
  assert.ok(await waitFor(page, () => { const l = window.__SC.gm('jaf_lock', null); return !!(l && l.tab === window.__SC.TAB_ID && /Partys \(Hintergrund\)/.test(l.info || '')); }, 60000), 'Scan läuft hier weiter');
  await ctx.close();
});
