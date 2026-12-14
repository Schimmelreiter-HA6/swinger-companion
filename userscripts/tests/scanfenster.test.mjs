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
