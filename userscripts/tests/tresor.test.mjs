// node --test userscripts/tests: 0.22 the backup copies live in the second script (<site>/sc-sicherung in a hidden frame);
//  without it everything stays in the main store
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { wait, openPage } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const HAUPT = fs.readFileSync(new URL('../swinger-companion.user.js', import.meta.url), 'utf8');
const SICH = fs.readFileSync(new URL('../swinger-companion-sicherung.user.js', import.meta.url), 'utf8');

const shim = (seed, write, tm) => `
  const store = ${JSON.stringify(seed)};
  const w = window;
  w.GM_getValue = (k, d) => (k in store ? JSON.parse(JSON.stringify(store[k])) : d);
  w.GM_setValue = (k, v) => { store[k] = JSON.parse(JSON.stringify(v ?? null)); try { w.${write}(k, store[k]); } catch {} };
  w.GM_deleteValue = (k) => { delete store[k]; try { w.${write}(k, undefined); } catch {} };
  w.GM_listValues = () => Object.keys(store);
  w.GM_addValueChangeListener = () => 1; w.GM_removeValueChangeListener = () => {};
  w.GM_registerMenuCommand = () => 1; w.GM_unregisterMenuCommand = () => {}; w.GM_setClipboard = () => {};
  w.GM_xmlhttpRequest = (o) => { setTimeout(() => o.onerror && o.onerror({ status: 0 }), 0); return { abort() {} }; };
  w.GM_info = { script: { version: 'test' }, scriptHandler: ${tm ? "'Tampermonkey'" : "'Test'"} };
  w.unsafeWindow = w;`;

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

async function auf({ a = {}, b = {}, mitSicherung = true, tm = true }) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const A = { ...a }, B = { ...b }, errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.stack || e)));
  await page.exposeFunction('__gmA', (k, v) => { if (v === undefined) delete A[k]; else A[k] = v; });
  await page.exposeFunction('__gmB', (k, v) => { if (v === undefined) delete B[k]; else B[k] = v; });
  await page.addInitScript(`
    if (location.pathname.startsWith('/sc-sicherung')) {
      ${mitSicherung ? `{ ${shim(b, '__gmB', tm)}\n${SICH}\n }` : ''}
    } else {
      { ${shim(a, '__gmA', tm)} }
      window.__scTest = (SC) => { window.__SC = SC; };
      ${HAUPT}
    }`);
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/sc-sicherung')) return route.fulfill({ status: 404, contentType: 'text/html', body: '<html><body>nicht gefunden</body></html>' });
    if (route.request().isNavigationRequest()) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><head></head><body><main></main></body></html>' });
    return route.fulfill({ status: 404, contentType: 'text/plain', body: '' });
  });
  await page.goto('https://xhamster.com/');
  for (let i = 0; i < 50 && !(await page.evaluate(() => !!window.__SC)); i++) await wait(100);
  return { page, ctx, A, B, errors };
}

test('backup copies move to the second script, are read back from it and written there', async () => {
  const r = await auf({ a: { sc_f3_mess: 'z1:ALT', 'jaf_anc|jaf_log|3': 'H4sIabc', vaf2_mir_m_5: 'H4sIxyz', jaf_whitelist: { x: 1 } } });
  try {
    const n = await r.page.evaluate(() => window.__SC.Ablage.umziehen());
    assert.equal(n, 3);
    assert.equal(r.A.sc_f3_mess, undefined); assert.equal(r.A['jaf_anc|jaf_log|3'], undefined); assert.equal(r.A.vaf2_mir_m_5, undefined);
    assert.deepEqual(r.A.jaf_whitelist, { x: 1 }, 'other values stay');
    assert.equal(r.B.sc_f3_mess, 'z1:ALT'); assert.equal(r.B['jaf_anc|jaf_log|3'], 'H4sIabc'); assert.equal(r.B.vaf2_mir_m_5, 'H4sIxyz');
    assert.equal(await r.page.evaluate(() => window.__SC.Ablage.holen('sc_f3_mess', null)), 'z1:ALT');
    await r.page.evaluate(() => window.__SC.Ablage.setzen({ sc_f3_mess: 'z1:NEU' }));
    assert.equal(r.B.sc_f3_mess, 'z1:NEU'); assert.equal(r.A.sc_f3_mess, undefined);
    await r.page.evaluate(() => window.__SC.Ablage.loeschen(['vaf2_mir_m_5']));
    assert.equal(r.B.vaf2_mir_m_5, undefined);
    assert.equal(r.A.sc_tresor_st.ok, true);
    // the second script refuses other keys
    const w = await r.page.evaluate(() => window.__SC.Nebenspeicher.setzen({ jaf_whitelist: { y: 2 } }));
    assert.deepEqual(w.gesetzt, []); assert.equal(r.B.jaf_whitelist, undefined);
    assert.deepEqual(r.errors, []);
  } finally { await r.ctx.close(); }
});

test('without the second script the copies stay in the main store', async () => {
  const r = await auf({ a: { sc_f3_mess: 'z1:ALT' }, mitSicherung: false });
  try {
    const t0 = Date.now();
    await r.page.evaluate(() => window.__SC.Ablage.setzen({ sc_f3_mess: 'z1:NEU' }));
    assert.ok(Date.now() - t0 < 40000);
    assert.equal(r.A.sc_f3_mess, 'z1:NEU');
    assert.equal(r.A.sc_tresor_st.ok, false);
    // afterwards no new attempt for hours: at once
    const t1 = Date.now();
    await r.page.evaluate(() => window.__SC.Ablage.setzen({ sc_f3_mess: 'z1:NEU2' }));
    assert.ok(Date.now() - t1 < 2000); assert.equal(r.A.sc_f3_mess, 'z1:NEU2');
    assert.equal(await r.page.evaluate(() => window.__SC.Ablage.holen('sc_f3_mess', null)), 'z1:NEU2');
  } finally { await r.ctx.close(); }
});

test('outside Tampermonkey nothing changes', async () => {
  const r = await auf({ a: { sc_f3_mess: 'z1:ALT' }, tm: false });
  try {
    assert.equal(await r.page.evaluate(() => window.__SC.Ablage.umziehen()), 0);
    await r.page.evaluate(() => window.__SC.Ablage.setzen({ sc_f3_mess: 'z1:NEU' }));
    assert.equal(r.A.sc_f3_mess, 'z1:NEU'); assert.equal(r.B.sc_f3_mess, undefined);
  } finally { await r.ctx.close(); }
});

test('an anchor with praefix writes its blocks to the second script and restores from there', async () => {
  const r = await auf({ a: {} });
  try {
    const x = await r.page.evaluate(async () => {
      const SC = window.__SC;
      const T = SC.Tresor({ name: 'sc-test-anker2', schluessel: 'sc_test_anker2_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' }, queue: { phys: 'c', keyPath: 'uid' } } });
      await T.DB.putMany('members', [{ uid: '1', nick: 'Eins', nl: 'eins', last: 5 }, { uid: '2', nick: 'Zwei', nl: 'zwei', last: 6 }]);
      const G = { get: (k, d) => SC.gm('vaf2_' + k, d), set: (k, v) => SC.gs('vaf2_' + k, v) };
      const A = SC.Anker({ G, praefix: 'vaf2_', DB: T.DB, Lock: { take: async () => true, release: () => {} }, ablage: 'members', felder: ['uid', 'nick', 'last'], v: 2, bloecke: 4,
        norm: (t) => String(t).toLowerCase(), now: () => Date.now(), sleep: (ms) => new Promise((z) => setTimeout(z, ms)),
        zusatz: [{ k: 'mir_q', lesen: async () => [{ uid: '9' }], zurueck: async () => {} }], frage: async () => true, meldung: () => ({ text: () => {}, weg: () => {} }), hinweis: () => {} });
      const meta = await A.schreiben(true);
      await T.DB.clear('members');
      const ok = await A.wiederherstellen(true);
      return { n: meta.n, size: meta.size, ok, zahl: await T.DB.count('members') };
    });
    assert.equal(x.n, 2); assert.ok(x.size > 0); assert.equal(x.ok, true); assert.equal(x.zahl, 2);
    assert.ok(Object.keys(r.B).some((k) => /^vaf2_mir_m_\d$/.test(k)), 'blocks in the second script');
    assert.ok(r.B.vaf2_mir_q, 'extra in the second script');
    assert.ok(!Object.keys(r.A).some((k) => /^vaf2_mir_(m_\d|q)$/.test(k)), 'not in the main store');
    assert.ok(r.A.vaf2_mir_meta, 'meta stays in the main store');
  } finally { await r.ctx.close(); }
});

test('0.22.3: file type from the first bytes when a server answers application/octet-stream', async () => {
  const r = await auf({ a: {}, tm: false });
  try {
    const t = await r.page.evaluate(async () => {
      const M = window.__SC.M, b = (arr, type) => new Blob([new Uint8Array(arr)], { type });
      return [await M.typAus(b([0xff, 0xd8, 0xff, 0xe0, 0, 0], 'application/octet-stream')),
        await M.typAus(b([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32], 'application/octet-stream')),
        await M.typAus(b([0x89, 80, 78, 71, 13, 10], '')),
        await M.typAus(b([0, 0, 0, 32, 102, 116, 121, 112, 105, 115, 111, 109], 'binary/octet-stream')),
        await M.typAus(b([1, 2, 3], 'image/jpeg'))];
    });
    assert.deepEqual(t, ['image/jpeg', 'image/webp', 'image/png', 'video/mp4', 'image/jpeg']);
  } finally { await r.ctx.close(); }
});

// 0.22.7: two tabs starting for the first time at the same moment must end up with one key
test('0.22.7: a key is made once – a second tab starting at the same moment takes the first one\'s', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', gm: {}, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  for (let i = 0; i < 50 && !(await page.evaluate(() => !!window.__SC)); i++) await wait(100);
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    // two tabs: each has its own copy of the store and sees the other one's write 300 ms late (as with Tampermonkey)
    const kopie = { a: null, b: null }; let gemacht = 0;
    const tab = (ich, anderer) => SC.einmalAnlegen('sc-key-test', () => kopie[ich], () => { gemacht++; const k = 'key-' + ich; kopie[ich] = k; setTimeout(() => { kopie[anderer] = k; }, 300); return k; });
    const t0 = performance.now();
    const pa = tab('a', 'b').then((k) => ({ k, ms: performance.now() - t0 }));
    const pb = tab('b', 'a').then((k) => ({ k, ms: performance.now() - t0 }));
    const [a, b] = await Promise.all([pa, pb]);
    const allein0 = performance.now();
    const c = await SC.einmalAnlegen('sc-key-test2', () => null, () => 'solo');
    return { a, b, gemacht, c, alleinMs: performance.now() - allein0 };
  });
  assert.equal(r.gemacht, 1, 'made once');
  assert.equal(r.a.k, r.b.k, 'both tabs use the same key');
  assert.ok(Math.min(r.a.ms, r.b.ms) < 300, 'the first tab does not wait');
  assert.equal(r.c, 'solo'); assert.ok(r.alleinMs < 300, 'a tab on its own does not wait');
  await ctx.close();
});
