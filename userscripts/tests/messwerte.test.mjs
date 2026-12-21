// node --test userscripts/tests: 0.21 measured accounts in their own store (this website's database, journal and packed copy
//  in the Tampermonkey store); the list keeps the Fickliste only
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

const u = (v, ts = 10) => ({ ts, by: 't', v });
const UNITS = {
  'f3/ich/i:a': u(true), 'f3/ich/i:a/konten': u(['joyclub:9000']),
  'f3/ich/i:a/moppel/joyclub:m1': u({ s: 2, at: 5, bmi: 41 }),
  'f3/person/p:x': u(true),
  'f3/konto/joyclub:9000': u(true), 'f3/konto/joyclub:9000/nick': u('Ich'),
  'f3/konto/joyclub:fl': u(true), 'f3/konto/joyclub:fl/nick': u('Liste'), 'f3/konto/joyclub:fl/person/p:x': u(true), 'f3/konto/joyclub:fl/fig': u({ at: 1, p: [{ h: 170, w: 90 }] }),
  'f3/eintrag/i:a/p:x': u(true), 'f3/eintrag/i:a/p:x/status': u('want'),
  'f3/konto/joyclub:m1': u(true), 'f3/konto/joyclub:m1/nick': u('Gemessen'), 'f3/konto/joyclub:m1/pf': u('joyclub'), 'f3/konto/joyclub:m1/fig': u({ at: 2, p: [{ h: 160, w: 110 }] }),
  'f3/konto/joyclub:m2': u(true), 'f3/konto/joyclub:m2/nick': u('Auch'), 'f3/konto/joyclub:m2/aktiv': u({ at: 3, inaktiv: true }),
};
const MESS = ['f3/ich/i:a/moppel/joyclub:m1', 'f3/konto/joyclub:m1', 'f3/konto/joyclub:m1/nick', 'f3/konto/joyclub:m1/pf', 'f3/konto/joyclub:m1/fig', 'f3/konto/joyclub:m2', 'f3/konto/joyclub:m2/nick', 'f3/konto/joyclub:m2/aktiv'];
const INIT = 'window.__scTest = (SC) => { window.__SC = SC; };';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

async function auf(gm) {
  const r = await openPage(browser, { url: 'https://xhamster.com/', gm, init: INIT });
  for (let i = 0; i < 50 && !(await r.page.evaluate(() => !!window.__SC)); i++) await wait(100);
  for (let i = 0; i < 50 && !(await r.page.evaluate(() => window.__SC.F3.messBereit())); i++) await wait(100);
  return r;
}

test('0.21: the list is split once – measurements leave sc_f3_units, a copy of the former list is kept', async () => {
  const { page, ctx, store } = await auf({ sc_f3_units: UNITS, sc_f3_v: 1 });
  const liste = typeof store.sc_f3_units === 'object' ? store.sc_f3_units : null;
  assert.ok(liste, 'list unpacked as given');
  for (const x of MESS) assert.equal(liste[x], undefined, `${x} not in the list`);
  for (const x of ['f3/konto/joyclub:fl/fig', 'f3/konto/joyclub:9000/nick', 'f3/eintrag/i:a/p:x/status']) assert.ok(liste[x], `${x} stays`);
  assert.ok(store.sc_f3_mess_um, 'split noted');
  assert.equal(store.sc_f3_units_vor_teilung, undefined, 'former list not in the Tampermonkey store');
  for (let i = 0; i < 30 && !(await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('sc-f3-mess'); r.onsuccess = () => { try { const q = r.result.transaction('f').objectStore('f').get('vor_teilung'); q.onsuccess = () => res(!!q.result); q.onerror = () => res(false); } catch (e) { res(false); } }; r.onerror = () => res(false); }))); i++) await wait(100);
  assert.deepEqual(await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('sc-f3-mess'); r.onsuccess = () => { const q = r.result.transaction('f').objectStore('f').get('vor_teilung'); q.onsuccess = () => res(q.result && q.result.roh); }; })), UNITS, 'former list kept unchanged in the website database');
  assert.ok((store.sc_f3_mess_v || 0) >= 1, 'copy written');
  const r = await page.evaluate(() => {
    const V = window.__SC.F3.view();
    return { keys: Object.keys(V.konto).sort(), m1: V.konto['joyclub:m1'] && V.konto['joyclub:m1'].fig, m1nick: (V.konto['joyclub:m1'] || {}).nick, inM1: 'joyclub:m1' in V.konto,
      m2: (V.konto['joyclub:m2'] || {}).aktiv, mop: ((V.ich['i:a'] || {}).moppel || {})['joyclub:m1'], fehlt: V.konto['joyclub:nix'] === undefined,
      alle: Object.keys(window.__SC.F3.alle()).length, mk: window.__SC.F3.messKonten().map((k) => k.id).sort() };
  });
  assert.deepEqual(r.keys, ['joyclub:9000', 'joyclub:fl'], 'only list accounts are listed');
  assert.deepEqual(r.m1, { at: 2, p: [{ h: 160, w: 110 }] }, 'measured account by id');
  assert.equal(r.m1nick, 'Gemessen'); assert.equal(r.inM1, true);
  assert.deepEqual(r.m2, { at: 3, inaktiv: true });
  assert.deepEqual(r.mop, { s: 2, at: 5, bmi: 41 }, 'grading of the ich');
  assert.equal(r.fehlt, true);
  assert.equal(r.alle, Object.keys(UNITS).length, 'export has everything');
  assert.deepEqual(r.mk, ['joyclub:m1', 'joyclub:m2']);
  await ctx.close();
});

test('0.21: new measurements go to the journal, not to the list; HA still gets them', async () => {
  const { page, ctx, store } = await auf({ sc_f3_units: UNITS, sc_f3_v: 1 });
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    F.aendern([{ unit: 'f3/konto/joyclub:m3', value: true }, { unit: 'f3/konto/joyclub:m3/fig', value: { at: 7, p: [{ h: 180, w: 120 }] } }, { unit: 'f3/ich/i:a/moppel/joyclub:m3', value: { s: 3, at: 7 } }], 'test');
    const V = F.view();
    return { fig: (V.konto['joyclub:m3'] || {}).fig, mop: V.ich['i:a'].moppel['joyclub:m3'], aus: F.ausstehend(400).map((x) => x.unit).sort(), keys: Object.keys(V.konto).length };
  });
  assert.deepEqual(r.fig, { at: 7, p: [{ h: 180, w: 120 }] });
  assert.deepEqual(r.mop, { s: 3, at: 7 });
  assert.equal(r.keys, 2);
  assert.deepEqual(r.aus, ['f3/ich/i:a/moppel/joyclub:m3', 'f3/konto/joyclub:m3', 'f3/konto/joyclub:m3/fig'], 'pending for Home Assistant');
  const j = store.sc_f3_mess_j || {};
  assert.ok(j['f3/konto/joyclub:m3/fig'] && j['f3/ich/i:a/moppel/joyclub:m3'], 'in the measurement journal');
  assert.equal((store.sc_f3_journal || {})['f3/konto/joyclub:m3/fig'], undefined, 'not in the list journal');
  // from Home Assistant
  await page.evaluate(() => window.__SC.F3.empfangen([{ unit: 'f3/konto/joyclub:m2/fig', ts: Date.now() + 9, by: 'HA', value: { at: 9, p: [{ h: 150, w: 100 }] } }]));
  assert.deepEqual(await page.evaluate(() => window.__SC.F3.view().konto['joyclub:m2'].fig), { at: 9, p: [{ h: 150, w: 100 }] });
  assert.equal(Object.keys(await page.evaluate(() => window.__SC.F3.view().konto)).includes('joyclub:m2'), false);
  await ctx.close();
});

test('0.21: an account put on the list takes its measurements along', async () => {
  const { page, ctx } = await auf({ sc_f3_units: UNITS, sc_f3_v: 1 });
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    F.aendern([{ unit: 'f3/konto/joyclub:m1/person/p:x', value: true }], 'test');
    const V = F.view();
    return { keys: Object.keys(V.konto).sort(), fig: V.konto['joyclub:m1'].fig, nick: V.konto['joyclub:m1'].nick, personen: V.konto['joyclub:m1'].personen, von: F.kontenVon('p:x').map((k) => k.id).sort() };
  });
  assert.deepEqual(r.keys, ['joyclub:9000', 'joyclub:fl', 'joyclub:m1']);
  assert.deepEqual(r.fig, { at: 2, p: [{ h: 160, w: 110 }] });
  assert.equal(r.nick, 'Gemessen');
  assert.deepEqual(r.personen, ['p:x']);
  assert.deepEqual(r.von, ['joyclub:fl', 'joyclub:m1']);
  await ctx.close();
});

test('0.21: empty website database (browser data cleared) – measurements come back from the copy and the journal', async () => {
  const a = await auf({ sc_f3_units: UNITS, sc_f3_v: 1 });
  await a.page.evaluate(() => window.__SC.F3.aendern([{ unit: 'f3/konto/joyclub:m2/fig', value: { at: 8, p: [{ h: 175, w: 130 }] } }], 'test'));
  const gm = Object.assign({}, a.store);
  await a.ctx.close();
  // new context = empty IndexedDB
  const b = await auf(gm);
  const r = await b.page.evaluate(() => { const V = window.__SC.F3.view(); return { m1: V.konto['joyclub:m1'].fig, m2: V.konto['joyclub:m2'].fig, mop: V.ich['i:a'].moppel['joyclub:m1'] }; });
  assert.deepEqual(r.m1, { at: 2, p: [{ h: 160, w: 110 }] }, 'from the copy');
  assert.deepEqual(r.m2, { at: 8, p: [{ h: 175, w: 130 }] }, 'from the journal');
  assert.deepEqual(r.mop, { s: 2, at: 5, bmi: 41 });
  // the copy is written and the journal shortened
  assert.equal(await b.page.evaluate(() => window.__SC.F3.messSichern()), false, 'nothing due yet');
  await b.page.evaluate(() => { GM_setValue('sc_f3_mess_at', 0); });
  assert.equal(await b.page.evaluate(() => window.__SC.F3.messSichern()), true, 'saved');
  assert.deepEqual(Object.keys(b.store.sc_f3_mess_j || {}), [], 'journal empty after the copy');
  const gm2 = Object.assign({}, b.store);
  await b.ctx.close();
  const c = await auf(gm2);
  assert.deepEqual(await c.page.evaluate(() => window.__SC.F3.view().konto['joyclub:m2'].fig), { at: 8, p: [{ h: 175, w: 130 }] }, 'from the new copy');
  await c.ctx.close();
});

test('0.21: the packed list is split too (after unpacking)', async () => {
  const a = await auf({ sc_f3_v: 1 });
  const gepackt = await a.page.evaluate(async (us) => {
    const strom = new Blob([JSON.stringify(us)]).stream().pipeThrough(new CompressionStream('gzip'));
    const u8 = new Uint8Array(await new Response(strom).arrayBuffer());
    let x = ''; for (let i = 0; i < u8.length; i += 0x8000) x += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return 'z1:' + btoa(x);
  }, UNITS);
  await a.ctx.close();
  const b = await auf({ sc_f3_units: gepackt, sc_f3_v: 1 });
  for (let i = 0; i < 50 && !b.store.sc_f3_mess_um; i++) await wait(100);
  const r = await b.page.evaluate(async () => {
    for (let i = 0; i < 50 && !window.__SC.F3.bereit(); i++) await new Promise((res) => setTimeout(res, 100));
    const V = window.__SC.F3.view();
    return { keys: Object.keys(V.konto).sort(), fig: (V.konto['joyclub:m1'] || {}).fig, mop: ((V.ich['i:a'] || {}).moppel || {})['joyclub:m1'], status: (V.eintrag['i:a/p:x'] || {}).status };
  });
  assert.deepEqual(r.keys, ['joyclub:9000', 'joyclub:fl']);
  assert.deepEqual(r.fig, { at: 2, p: [{ h: 160, w: 110 }] });
  assert.deepEqual(r.mop, { s: 2, at: 5, bmi: 41 });
  assert.equal(r.status, 'want');
  assert.equal(b.store.sc_f3_units_vor_teilung, undefined, 'not in the Tampermonkey store');
  assert.match(String(b.store.sc_f3_units), /^z1:/);
  assert.ok(String(b.store.sc_f3_units).length < gepackt.length, 'list smaller');
  await b.ctx.close();
});

test('0.22.2: a list account whose root stayed among the measurements is fetched back (no second person)', async () => {
  const a = await auf({ sc_f3_units: UNITS, sc_f3_v: 1 });
  const gm = Object.assign({}, a.store);
  await a.ctx.close();
  // the link to a person reached the list while the account itself stayed in the measurement store
  const t = Date.now();
  gm.sc_f3_journal = Object.assign({}, gm.sc_f3_journal || {}, {
    'f3/konto/joyclub:m1/person/p:y': { ts: t, by: 'HA', v: true }, 'f3/person/p:y': { ts: t, by: 'HA', v: true },
    'f3/eintrag/i:a/p:y': { ts: t, by: 'HA', v: true }, 'f3/eintrag/i:a/p:y/status': { ts: t, by: 'HA', v: 'done' } });
  const b = await auf(gm);
  for (let i = 0; i < 50 && !(await b.page.evaluate(() => window.__SC.F3.messBereit())); i++) await wait(100);
  const r = await b.page.evaluate(() => { const F = window.__SC.F3, V = F.view(), k = V.konto['joyclub:m1'] || {};
    return { personen: k.personen, nick: k.nick, fig: k.fig, gelistet: Object.keys(V.konto).includes('joyclub:m1'), mess: F.messKonten().map((x) => x.id) }; });
  assert.deepEqual(r.personen, ['p:y']);
  assert.equal(r.nick, 'Gemessen');
  assert.deepEqual(r.fig, { at: 2, p: [{ h: 160, w: 110 }] });
  assert.equal(r.gelistet, true);
  assert.ok(!r.mess.includes('joyclub:m1'), 'no longer among the measurements');
  await b.ctx.close();
});
