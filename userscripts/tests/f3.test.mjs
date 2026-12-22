// node --test userscripts/tests: Fickliste Format 3 im Skript (SC.F3, 0.13) – gleiche Sicht wie Home Assistant (f3.py)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, openPage, wait } from './harness.mjs';

const FIX = JSON.parse(readFileSync(new URL('./fixtures/f3.json', import.meta.url), 'utf8'));

let browser, page, ctx;
before(async () => {
  browser = await launch();
  ({ page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', gm: { sc_f3_units: FIX.units, sc_f3_v: 1 }, init: 'window.__scTest = (SC) => { window.__SC = SC; };' }));
  for (let i = 0; i < 50 && !(await page.evaluate(() => !!window.__SC)); i++) await wait(100);
});
after(async () => { await ctx.close(); await browser.close(); });

const ordne = (v) => JSON.parse(JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x)));

test('Sicht wie in Home Assistant (f3.view), mit Zeit und Urheber je Element', async () => {
  const v = await page.evaluate(() => window.__SC.F3.view());
  assert.deepEqual(ordne(v), ordne(FIX.view));
  assert.equal(v.person['p:weg'], undefined, 'gelöschter Datensatz fehlt, auch mit späterem Feld');
  assert.equal(v.eintrag['i:anna/p:x']._ts.status, 20);
  assert.deepEqual(v.eintrag['i:anna/p:x'].verlauf.map((x) => x.at), [12, 15]);
});

test('Abfragen: Fickliste je eigener Person, Name, Bezüge, Treffen', async () => {
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    return {
      anna: F.fickliste('i:anna').map((e) => [e.person, e.status]).sort(),
      bernd: F.fickliste('i:bernd').map((e) => [e.person, e.status]),
      name: F.anzeigename('i:anna', 'p:x'), nameY: F.anzeigename('i:anna', 'p:y'),
      bez: F.bezuegeVon('p:y'), tr: F.treffenVon('i:anna', 'p:x').map((t) => t.datum),
    };
  });
  assert.deepEqual(r.anna, [['p:x', 'done'], ['p:y', 'want']]);
  assert.deepEqual(r.bernd, [['p:x', 'never']]);
  assert.equal(r.name, 'Xsolo', 'Einzelkonto vor Paarkonto');
  assert.equal(r.nameY, 'PaarXY');
  assert.deepEqual(r.bez, [{ id: 'p:x|p:y', art: 'partner', text: '', mit: 'p:x' }]);
  assert.deepEqual(r.tr, ['2026-11-01']);
});

test('Medien: Auswahl je Konto, „zeigt niemanden“, fremde Medien, Duplikate', async () => {
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    const s = (m) => ({ ihre: m.ihre.map((x) => [x.k, x.auch]).sort(), verkn: m.verknuepft.map((x) => x.k).sort() });
    return { ax: s(F.medienFuer('i:anna', 'p:x')), ay: s(F.medienFuer('i:anna', 'p:y')), bx: s(F.medienFuer('i:bernd', 'p:x')) };
  });
  // p:x: a (getaggt) ist Duplikat von d (größer, Einzelkonto) → d mit „auch in PaarXY“; b ungetaggt → zeigt beide Personen des Paarkontos;
  // c zeigt niemanden; e aus einem fremden Konto zeigt auch p:x
  assert.deepEqual(r.ax, { ihre: [['b', []], ['d', ['PaarXY']], ['e', []]], verkn: [] });
  // p:y: Paarkonto auf „alle“ → auch a (für p:x getaggt), c bleibt verborgen
  assert.deepEqual(r.ay.ihre.map((x) => x[0]), ['a', 'b']);
  // Bernd: fremde Medien aus → e fehlt
  assert.deepEqual(r.bx.ihre.map((x) => x[0]), ['b', 'd']);
});

test('Ändern: jede Einheit mit eigener Zeit, wartet auf den Abgleich; jüngerer Stand gewinnt', async () => {
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    const ts = F.aendern([{ unit: 'f3/eintrag/i:bernd/p:x/status', value: 'want' }, { unit: 'f3/eintrag/i:bernd/p:x/fremdMedien', deleted: true }], 'Test');
    const nachher = F.view().eintrag['i:bernd/p:x'];
    const offen = F.ausstehend().map((x) => x.unit).sort();
    let fehler = '';
    try { F.aendern([{ unit: 'fick/j:1/status', value: 'want' }]); } catch (e) { fehler = e.message; }
    // älterer Stand aus HA wird ignoriert, jüngerer übernommen und quittiert die eigene Änderung
    const n1 = F.empfangen([{ unit: 'f3/eintrag/i:bernd/p:x/status', ts: 5, value: 'no' }]);
    const n2 = F.empfangen([{ unit: 'f3/eintrag/i:bernd/p:x/status', ts: ts + 10, by: 'JOY+', value: 'no' }]);
    return { st: nachher.status, fm: nachher.fremdMedien, by: nachher._by.status, offen, fehler, n1, n2, jetzt: F.view().eintrag['i:bernd/p:x'].status, offen2: F.ausstehend().map((x) => x.unit) };
  });
  assert.equal(r.st, 'want'); assert.equal(r.fm, undefined); assert.equal(r.by, 'Test');
  assert.deepEqual(r.offen, ['f3/eintrag/i:bernd/p:x/fremdMedien', 'f3/eintrag/i:bernd/p:x/status']);
  assert.match(r.fehler, /unbekannte Einheit/, 'Format 2 wird nicht geschrieben');
  assert.equal(r.n1, 0); assert.equal(r.n2, 1); assert.equal(r.jetzt, 'no');
  assert.deepEqual(r.offen2, ['f3/eintrag/i:bernd/p:x/fremdMedien']);
});

test('Markieren gilt für alle Kopien eines Duplikats', async () => {
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    F.markieren({ col: 'konto', id: 'xhamster:20' }, 'd', ['p:x', 'p:y'], 'Test');
    const v = F.view();
    return [v.konto['xhamster:20'].medien[0].personen, v.konto['joyclub:10'].medien.find((m) => m.k === 'a').personen, v.konto['joyclub:10'].medien.find((m) => m.k === 'b').personen];
  });
  assert.deepEqual(r, [['p:x', 'p:y'], ['p:x', 'p:y'], undefined]);
});

test('Angaben einer Person: Paarprofil verseucht kein Einzelprofil, liefert nur die eigene Hälfte', async () => {
  const r = await page.evaluate(() => {
    const A = window.__SC.FL.personAngaben;
    const frau = { id: 'joyclub:1', pf: 'joyclub', personen: ['p:s'], staende: [{ typ: 'Frau', alter: [48] }] };
    const frauOhne = { id: 'joyclub:1', pf: 'joyclub', personen: ['p:s'], staende: [{ typ: 'Frau', alter: [] }] };
    const paar = { id: 'joyclub:2', pf: 'joyclub', personen: ['p:s', 'p:t'], staende: [{ typ: 'Paar', alter: [55, 50], daten: { sed: [{ g: '1', age: 55 }, { g: '2', age: 50 }] } }] };
    const paarFF = { id: 'joyclub:3', pf: 'joyclub', personen: ['p:s', 'p:u'], staende: [{ typ: 'Paar', alter: [40, 50], daten: { sed: [{ g: '2', age: 40 }, { g: '2', age: 50 }] } }] };
    const k = (x) => ({ typ: x.typ, alt: x.alterText });
    return {
      vorn: k(A([paar, frau], 'poppen')), hinten: k(A([frau, paar], 'poppen')),
      popPaar: k(A([{ id: 'poppen:9', pf: 'poppen', personen: ['p:s', 'p:t'], staende: [{ typ: 'Paar', alter: [50] }] }, frauOhne], 'poppen')),
      haelfte: k(A([paar, frauOhne], 'poppen')), gleich: k(A([paarFF, frauOhne], 'poppen')), nurPaar: k(A([paar], 'poppen')),
    };
  });
  assert.equal(r.vorn.typ, 'Frau'); assert.match(r.vorn.alt, /^48\b/);
  assert.deepEqual(r.hinten, r.vorn);
  assert.equal(r.haelfte.typ, 'Frau'); assert.match(r.haelfte.alt, /^50\b/, 'nur ihre Hälfte');
  assert.equal(r.popPaar.alt, '', 'Poppen-Paar mit einem Alter: unklar, wessen');
  assert.equal(r.gleich.alt, '', 'zwei Frauen im Paar: unklar, kein Alter');
  assert.equal(r.nurPaar.typ, ''); assert.equal(r.nurPaar.alt, '');
});

// 0.18 (Nutzer 13.12., Speicher 62 von 64 MB): sc_f3_units gepackt; Änderungen zuerst ins Journal, gepackt wird gebündelt.
// Nach dem Neuladen (gepackter Bestand) dieselbe Sicht; Änderungen vor dem Entpacken gehen nicht verloren.
test('0.18: Bestand gepackt, Journal, gleiche Sicht nach dem Neuladen', async () => {
  const b = await launch();
  const { page: p, ctx: c, store } = await openPage(b, { url: 'https://xhamster.com/', gm: { sc_f3_units: FIX.units, sc_f3_v: 1 }, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  for (let i = 0; i < 50 && !(await p.evaluate(() => !!window.__SC)); i++) await wait(100);
  const vorher = await p.evaluate(() => JSON.stringify(window.__SC.F3.view()));
  assert.equal(await p.evaluate(() => window.__SC.F3.packJetzt()), true, 'gepackt');
  assert.match(String(store.sc_f3_units), /^z1:/);
  assert.ok(String(store.sc_f3_units).length < JSON.stringify(FIX.units).length, 'kleiner als vorher');
  assert.equal(await p.evaluate(() => JSON.stringify(window.__SC.F3.view())), vorher, 'Sicht unverändert');
  // Änderung: sofort im Journal und in der Sicht, gepackt erst später
  await p.evaluate(() => window.__SC.F3.aendern([{ unit: 'f3/person/p:neu', value: true }, { unit: 'f3/person/p:neu/typ', value: 'Frau' }], 'test'));
  assert.ok(store.sc_f3_journal && store.sc_f3_journal['f3/person/p:neu/typ'], 'im Journal');
  assert.equal(await p.evaluate(() => window.__SC.F3.view().person['p:neu'].typ), 'Frau');
  assert.equal(await p.evaluate(() => window.__SC.F3.packJetzt()), true);
  assert.deepEqual(Object.keys(store.sc_f3_journal || {}), [], 'Journal nach dem Packen leer');
  // neue Seite mit dem gepackten Bestand und einer noch ungepackten Änderung im Journal
  const gm2 = { sc_f3_units: store.sc_f3_units, sc_f3_v: 2, sc_f3_journal: { 'f3/person/p:neu/typ': { ts: 9e12, by: 't', v: 'Paar' } } };
  const { page: p2, ctx: c2 } = await openPage(b, { url: 'https://xhamster.com/', gm: gm2, init: 'window.__scTest = (SC) => { window.__SC = SC; window.__gemeldet = 0; window.__frueh = Object.keys(SC.F3.view().ich).length; SC.F3.beiAenderung(() => { window.__gemeldet++; }); };' });
  for (let i = 0; i < 50 && !(await p2.evaluate(() => !!window.__SC)); i++) await wait(100);
  for (let i = 0; i < 50 && !(await p2.evaluate(() => { const V = window.__SC.F3.view(); return window.__SC.F3.bereit() && !!V.person['p:neu'] && Object.keys(V.konto).length > 0; })); i++) await wait(100);
  const r = await p2.evaluate(() => { const V = window.__SC.F3.view(); return [V.person['p:neu'].typ, Object.keys(V.konto).length]; });
  assert.equal(r[0], 'Paar', 'Journal gewinnt mit jüngerer Zeit');
  // test25 (schwer): wer vor dem Entpacken las, bekam nichts – nach dem Entpacken melden, damit neu gezeichnet wird
  const m = await p2.evaluate(() => [window.__frueh, window.__gemeldet, Object.keys(window.__SC.F3.view().ich).length]);
  assert.ok(m[1] >= 1, 'nach dem Entpacken gemeldet');
  assert.ok(m[2] > 0, 'danach eigene Personen sichtbar');
  assert.equal(r[1], JSON.parse(vorher).konto ? Object.keys(JSON.parse(vorher).konto).length : 0, 'alle Konten wieder da');
  await c2.close(); await c.close(); await b.close();
});

// 0.18 (test124): nach einer Änderung werden nur die betroffenen Datensätze nachgeführt – Ergebnis gleich dem Neubau
test('Ansicht nachführen statt neu bauen: gleich wie der vollständige Neubau, neues Objekt', async () => {
  const r = await page.evaluate(() => {
    const F = window.__SC.F3;
    const v0 = F.view();
    const z0 = F.ansichtZaehler();
    F.aendern([{ unit: 'f3/person/p:nf', value: true }, { unit: 'f3/person/p:nf/typ', value: 'Mann' }, { unit: 'f3/eintrag/i:anna/p:x/verlauf/99', value: 'nachgeführt' }], 'test');
    const vZw = F.view(); const zw = !!(vZw.person['p:nf'] && vZw.person['p:nf'].typ === 'Mann');
    F.empfangen([{ unit: 'f3/eintrag/i:anna/p:x/notiz', ts: Date.now() + 5, by: 'HA', value: 'von HA' }, { unit: 'f3/person/p:nf', ts: Date.now() + 9, by: 'HA', deleted: true }]);
    const v1 = F.view();
    const z1 = F.ansichtZaehler();
    const teil = JSON.stringify(v1);
    GM_setValue('sc_f3_aend', null); GM_setValue('sc_f3_v', Date.now() + Math.random());   // Kette unterbrochen → Neubau
    const voll = JSON.stringify(F.view());
    return { neu: v0 !== v1, gleich: teil === voll, notiz: v1.eintrag['i:anna/p:x'].notiz, verlauf: v1.eintrag['i:anna/p:x'].verlauf.map((x) => x.at), weg: v1.person['p:nf'] === undefined,
      zw, teilZahl: z1.teil - z0.teil, vollZahl: z1.voll - z0.voll };
  });
  assert.equal(r.neu, true, 'neues Objekt nach der Änderung');
  assert.equal(r.gleich, true, 'nachgeführt = neu gebaut');
  assert.equal(r.notiz, 'von HA');
  assert.ok(r.verlauf.includes(99));
  assert.equal(r.weg, true, 'gelöschte Person fehlt');
  assert.equal(r.zw, true, 'Zwischenstand nach der lokalen Änderung');
  assert.deepEqual([r.teilZahl, r.vollZahl], [2, 0], 'beide Male nachgeführt, nicht neu gebaut');
});

// 0.19.0-fix20 (Nutzer 17.12.): ein anderer Tab überschreibt das Journal – die eigene Änderung bleibt sichtbar, wird
//  wieder eingetragen und nie als „null“ an Home Assistant geschickt
test('0.19.0-fix20: Journal von einem anderen Tab überschrieben', async () => {
  const b = await launch();
  const { page: p, ctx: c, store } = await openPage(b, { url: 'https://xhamster.com/', gm: { sc_f3_units: FIX.units, sc_f3_v: 1 }, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  for (let i = 0; i < 50 && !(await p.evaluate(() => !!window.__SC)); i++) await wait(100);
  await p.evaluate(() => window.__SC.F3.packJetzt());
  const r = await p.evaluate(() => {
    const F = window.__SC.F3;
    F.aendern([{ unit: 'f3/person/p:neu', value: true }, { unit: 'f3/person/p:neu/typ', value: 'Frau' }], 'test');
    window.GM_setValue('sc_f3_journal', {});   // „anderer Tab“ schreibt ein Journal ohne diese Einträge
    const aus = F.ausstehend(400).filter((x) => x.unit.startsWith('f3/person/p:neu'));
    return { typ: (F.view().person['p:neu'] || {}).typ, aus, nulls: F.ausstehend(400).filter((x) => !x.deleted && x.value === null).length };
  });
  assert.equal(r.typ, 'Frau', 'eigene Änderung bleibt sichtbar');
  assert.equal(r.aus.length, 2);
  assert.ok(r.aus.every((x) => x.value !== null), 'kein null');
  assert.equal(r.nulls, 0);
  await c.close(); await b.close();
});

// 0.19.0-fix22: ein Medium mit „null“ zählt nicht als vorhanden (sonst wurde das Profilbild nie wieder gesammelt)
test('0.19.0-fix22: Medium ohne Inhalt fehlt in der Sicht', async () => {
  const b = await launch();
  const { page: p, ctx: c } = await openPage(b, { url: 'https://xhamster.com/', gm: { sc_f3_units: FIX.units, sc_f3_v: 1 }, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  for (let i = 0; i < 50 && !(await p.evaluate(() => !!window.__SC)); i++) await wait(100);
  const r = await p.evaluate(() => {
    const F = window.__SC.F3;
    F.aendern([{ unit: 'f3/konto/joyclub:777', value: true }, { unit: 'f3/konto/joyclub:777/medium/joyclub-1', value: null }, { unit: 'f3/konto/joyclub:777/medium/joyclub-2', value: { art: 'bild', src: 'https://x.test/a.jpg' } }], 'test');
    return (F.view().konto['joyclub:777'].medien || []).map((m) => m.k);
  });
  assert.deepEqual(r, ['joyclub-2']);
  await c.close(); await b.close();
});

// 0.22.7: what waits for Home Assistant is no longer one value that every tab rewrites
test('0.22.7: pending changes – one value per change, other tabs\' values are sent, a change during the request keeps waiting', async () => {
  const b = await launch();
  const U = 'f3/eintrag/i:anna/p:x/status', N = 'f3/eintrag/i:anna/p:x/notiz', Y = 'f3/eintrag/i:anna/p:y/status';
  const gm = { sc_f3_units: FIX.units, sc_f3_v: 1,
    sc_f3_pend: { [U]: 20 },                               // written by a tab with an older script
    sc_f3_pend_anderertab_3: { [N]: 10 },                  // another tab's change
    sc_f3_pend_anderertab_4: { [Y]: Date.now() } };        // a change this page does not know yet (its state is older)
  const { page: p, ctx: c, store } = await openPage(b, { url: 'https://xhamster.com/', gm, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  for (let i = 0; i < 50 && !(await p.evaluate(() => !!window.__SC)); i++) await wait(100);
  const r = await p.evaluate(([U, N, Y]) => {
    const F = window.__SC.F3, keys = () => window.GM_listValues().filter((k) => k.startsWith('sc_f3_pend')).sort();
    const a0 = F.ausstehend();
    F.quittiert(a0.map((x) => x.unit), Object.fromEntries(a0.map((x) => [x.unit, x.ts])));
    const k1 = keys();
    const t1 = F.aendern([{ unit: U, value: 'want' }], 'test');
    const gesendet = F.ausstehend().filter((x) => x.unit === U);
    const t2 = F.aendern([{ unit: U, value: 'no' }], 'test');          // changed again while the request is on its way
    F.quittiert([U], { [U]: t1 });
    const rest = F.ausstehend().filter((x) => x.unit === U);
    F.quittiert([U], { [U]: rest[0] && rest[0].ts });
    const k2 = keys();
    for (let i = 0; i < 80; i++) F.aendern([{ unit: 'f3/person/p:b' + i, value: true }], 'test');
    const viele = F.ausstehend(400).filter((x) => /^f3\/person\/p:b\d+$/.test(x.unit)).length;
    return { a0: a0.map((x) => x.unit).sort(), k1, t1, t2, gesendet, rest, k2, viele, k3: keys().length, offen: F.stand ? F.stand().offen : null };
  }, [U, N, Y]);
  assert.deepEqual(r.a0, [N, U], 'the shared value and the other tab\'s value are sent; the unknown change waits');
  assert.deepEqual(r.k1, ['sc_f3_pend_anderertab_4'], 'confirmed values are deleted, the waiting one stays');
  assert.equal(r.gesendet[0].ts, r.t1);
  assert.ok(r.t2 > r.t1);
  assert.equal(r.rest.length, 1, 'the second change still waits after the first was confirmed');
  assert.equal(r.rest[0].ts, r.t2); assert.equal(r.rest[0].value, 'no');
  assert.deepEqual(r.k2, ['sc_f3_pend_anderertab_4']);
  assert.equal(r.viele, 80, 'nothing is lost when small values are put together');
  assert.ok(r.k3 <= 30, `small values are put together (${r.k3})`);
  await wait(300);
  assert.equal(store.sc_f3_pend, undefined, 'the shared value is gone once confirmed');
  await c.close(); await b.close();
});
