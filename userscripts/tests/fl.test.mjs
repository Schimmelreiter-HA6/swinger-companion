// node --test userscripts/tests: gemeinsame Fickliste (SC.FL, 0.13) – Statusmenü, „Bezug zu …“, Eintragsdialog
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
  await page.evaluate(() => {
    window.__prof = { uid: '77', nick: 'NeuesPaar', url: 'https://www.joyclub.de/profile/77.neuespaar.html', typ: 'Paar' };
    window.__SC.FL.plattform('testpf', { name: 'Test', aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => window.__prof, profilnotiz: () => 'Notiz der Plattform' });
  });
});
after(async () => { await ctx.close(); await browser.close(); });

test('Menü: aktueller Status fehlt, „Bezug zu …“ vor „zurücksetzen“', async () => {
  const r = await page.evaluate(() => [window.__SC.FL.menuEintraege('').map((e) => e.k), window.__SC.FL.menuEintraege('done').map((e) => e.k)]);
  assert.deepEqual(r[0], ['want', 'done', 'never', 'no', 'bezug']);
  assert.deepEqual(r[1], ['want', 'never', 'no', 'bezug', 'reset']);
});

test('eigene Person über das angemeldete Konto', async () => {
  const r = await page.evaluate(() => window.__SC.FL.ichFuer('testpf'));
  assert.equal(r, null, 'testpf:1 gehört keiner eigenen Person');
  const r2 = await page.evaluate(() => { window.__SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null }); return window.__SC.FL.ichFuer('joyclub'); });
  assert.equal(r2, 'i:anna');
});

test('Bezug zu …: neues Paarkonto zum Eintrag p:x, zweite Person als Partner/in', async () => {
  const r = await page.evaluate(() => {
    const FL = window.__SC.FL, F = window.__SC.F3;
    const l = { pf: 'testpf', ich: 'i:anna', prof: window.__prof, kid: 'testpf:77', ps: [] };
    FL.bezugSetzen(l, 'p:x', 'paar', '', true);
    const V = F.view(), k = V.konto['testpf:77'];
    const q = k.personen.find((x) => x !== 'p:x');
    return { ps: k.personen.length, hatX: k.personen.includes('p:x'), nick: k.nick, bez: F.bezuegeVon(q).map((b) => [b.mit, b.art]), verl: F.eintrag('i:anna', 'p:x').verlauf.at(-1).was };
  });
  assert.equal(r.ps, 2); assert.ok(r.hatX); assert.equal(r.nick, 'NeuesPaar');
  assert.deepEqual(r.bez, [['p:x', 'partner']]);
  assert.match(r.verl, /Paarkonto NeuesPaar/);
});

test('Bezug zu …: Stammstecher-Konto bekommt eine neue Person mit Bezug „stamm“', async () => {
  const r = await page.evaluate(() => {
    const FL = window.__SC.FL, F = window.__SC.F3;
    const prof = { uid: '88', nick: 'Stammi', typ: 'Mann' };
    FL.bezugSetzen({ pf: 'testpf', ich: 'i:anna', prof, kid: 'testpf:88', ps: [] }, 'p:y', 'stamm', '', false);
    const V = F.view(), q = V.konto['testpf:88'].personen[0];
    let fehler = '';
    try { FL.bezugSetzen({ pf: 'testpf', ich: 'i:anna', prof, kid: 'testpf:88', ps: [q] }, q, 'stamm', '', false); } catch (e) { fehler = e.message; }
    return { typ: V.person[q].typ, bez: F.bezuegeVon('p:y').map((b) => [b.mit === q, b.art]), fehler };
  });
  assert.equal(r.typ, 'Mann');
  assert.ok(r.bez.some(([m, a]) => m && a === 'stamm'));
  assert.match(r.fehler, /dieselbe Person/);
});

test('Eintragsdialog: neues Profil „Gefickt“ mit Treffen, Kontakt, eigener Name', async () => {
  const r = await page.evaluate(() => {
    const FL = window.__SC.FL, F = window.__SC.F3;
    window.__prof = { uid: '99', nick: 'Neu', typ: 'Frau' };
    const l = FL.lage('testpf');
    l.ich = 'i:bernd';
    const d = FL.eintragDialog(Object.assign(l, { neuerStatus: 'done' }));
    const inputs = d.box.querySelectorAll('input, textarea');
    const by = (ph) => [...inputs].find((i) => (i.placeholder || '').startsWith(ph));
    by('Party').value = 'Party X'; by('Club').value = 'Club Y';
    d.box.querySelector('.tr .zeit input').value = '01.12.2026';   // 0.20.18: text, day, month or year
    by('Ficknotiz').value = 'schön';
    by('z. B. Vorname').value = 'Nina';
    const pn = d.box.querySelector('.ro').textContent;
    d.speichern();
    const V = F.view(), p = V.konto['testpf:99'].personen[0];
    const t = F.treffenVon('i:bernd', p)[0];
    return { pn, st: F.eintrag('i:bernd', p).status, name: F.anzeigename('i:bernd', p), t: [t.wo, t.club, t.datum, t.notiz, t.konto], typ: V.person[p].typ, offen: F.ausstehend().length > 0 };
  });
  assert.equal(r.pn, 'Notiz der Plattform');
  assert.equal(r.st, 'done'); assert.equal(r.name, 'Nina'); assert.equal(r.typ, 'Frau');
  assert.deepEqual(r.t, ['Party X', 'Club Y', '2026-12-01', 'schön', 'testpf:99']);
  assert.ok(r.offen, 'wartet auf den Abgleich mit HA');
});

test('Eintragsdialog: Treffen entfernen, Telefon und Bezug ergänzen, „Auch als …“', async () => {
  const r = await page.evaluate(async () => {
    const FL = window.__SC.FL, F = window.__SC.F3;
    const d = FL.eintragDialog({ ich: 'i:anna', p: 'p:x' });
    d.box.querySelector('.tr .x').click();          // Treffen vom 01.11. entfernen
    [...d.box.querySelectorAll('button')].find((b) => b.textContent === '+ Nummer').click();
    const tel = d.box.querySelector('.tel input'); tel.value = '0171 555';
    const auch = [...d.box.querySelectorAll('input')].find((i) => i.placeholder.startsWith('Link zu'));
    auch.value = 'https://www.joyclub.de/profile/4242.zweit.html';
    [...d.box.querySelectorAll('button')].find((b) => b.textContent === 'Auch als …').click();
    await new Promise((res) => setTimeout(res, 50));
    d.speichern();
    const V = F.view();
    return { tr: F.treffenVon('i:anna', 'p:x').length, tel: V.person['p:x'].tel, konto: V.konto['joyclub:4242'] && V.konto['joyclub:4242'].personen };
  });
  assert.equal(r.tr, 0);
  assert.deepEqual(r.tel, [{ nr: '0171 555', art: '' }]);
  assert.deepEqual(r.konto, ['p:x']);
});

test('Konto aus Eingabe: Telefon, JOYclub, eroNity, unbekannte Seite', async () => {
  const r = await page.evaluate(async () => {
    const k = window.__SC.FL.kontoAusEingabe;
    return [await k('0171 / 123 45 67'), await k('https://www.joyclub.de/profile/123.abc.html'), await k('https://www.eronity.com/profil.php?n=Hase'), (await k('https://example.org/u/x')).pf];
  });
  assert.equal(r[0].pf, 'tel'); assert.equal(r[0].uid, '01711234567');
  assert.deepEqual([r[1].pf, r[1].uid, r[1].nick], ['joyclub', '123', 'abc']);
  assert.deepEqual([r[2].pf, r[2].uid], ['eronity', 'hase']);
  assert.equal(r[3], 'example');
});

test('Liste öffnen: direkt unter einer sichtbaren festen Kopfleiste, ohne Kopfleiste ganz oben (JOY+)', async () => {
  const lage = async (mitKopf) => page.evaluate(async (mitKopf) => {
    document.body.innerHTML = '';
    if (mitKopf) document.body.insertAdjacentHTML('beforeend', '<header style="position:fixed;top:0;left:0;right:0;height:60px;background:#000"></header>');
    else document.body.insertAdjacentHTML('beforeend', '<header style="position:fixed;top:0;left:0;right:0;height:60px;display:none"></header>');
    document.body.insertAdjacentHTML('beforeend', '<div style="height:400px"></div><main><p>Inhalt</p></main><footer style="height:3000px"></footer>');
    window.__SC.FL.liste('testpf', null);
    await new Promise((r) => setTimeout(r, 50));
    const top = Math.round(document.getElementById('sc-fl-liste').getBoundingClientRect().top);
    history.back(); await new Promise((r) => setTimeout(r, 50));
    return top;
  }, mitKopf);
  const mit = await lage(true), ohne = await lage(false);
  assert.ok(mit >= 60 && mit <= 72, 'unter der Kopfleiste: ' + mit);
  assert.ok(ohne >= 0 && ohne <= 12, 'kein leerer Streifen: ' + ohne);
});

test('Liste öffnen: unter gestapelten Leisten (feste Kopfleiste + klebende Reiter darunter)', async () => {
  const top = await page.evaluate(async () => {
    document.body.innerHTML = '<header style="position:fixed;top:0;left:0;right:0;height:50px;background:#000"></header>'
      + '<div style="height:200px"></div><nav style="position:sticky;top:50px;height:40px;background:#333"></nav>'
      + '<div style="height:200px"></div><main><p>Inhalt</p></main><footer style="height:3000px"></footer>';
    window.__SC.FL.liste('testpf', null);
    await new Promise((r) => setTimeout(r, 50));
    const t = Math.round(document.getElementById('sc-fl-liste').getBoundingClientRect().top);
    history.back(); await new Promise((r) => setTimeout(r, 50));
    return t;
  });
  assert.ok(top >= 90 && top <= 102, 'unter beiden Leisten: ' + top);
});

test('Liste öffnen: ganz oben unter einem hohen festen Block (scrollY 0) → rückt nach unten', async () => {
  const top = await page.evaluate(async () => {
    document.body.innerHTML = '<div id="main_navigation" style="position:fixed;top:0;left:0;right:0;height:202px;background:#000"></div>'
      + '<main style="padding-top:20px"><p>Inhalt</p></main><footer style="height:3000px"></footer>';
    window.__SC.FL.liste('testpf', null);
    await new Promise((r) => setTimeout(r, 50));
    const t = [Math.round(document.getElementById('sc-fl-liste').getBoundingClientRect().top), scrollY];
    history.back(); await new Promise((r) => setTimeout(r, 50));
    return t;
  });
  assert.ok(top[0] >= 202 && top[0] <= 216 && top[1] === 0, 'unter dem festen Block: ' + top);
});

test('Liste mit Karten (Plattform mit listeKarten): Sortierknöpfe, Statusknöpfe mit Farbe', async () => {
  const r = await page.evaluate(async () => {
    document.body.innerHTML = '<main><p>Inhalt</p></main>';
    window.__SC.FL.plattform('testkarten', { name: 'T', listeKarten: true, aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    window.__SC.FL.liste('testkarten', null);
    await new Promise((res) => setTimeout(res, 50));
    const host = document.getElementById('sc-fl-liste'), sr = host.shadowRoot;
    const out = { karten: host.classList.contains('karten'), sort: [...sr.querySelectorAll('.sort button')].map((b) => b.textContent), st: [...sr.querySelectorAll('.chips > button')].map((b) => b.style.getPropertyValue('--st')), titel: sr.querySelector('h2').textContent.trim() };
    sr.querySelectorAll('.sort button')[1].click();
    out.az = sr.querySelector('.sort button.an').textContent;
    history.back(); await new Promise((res) => setTimeout(res, 50));
    return out;
  });
  assert.equal(r.karten, true);
  assert.deepEqual(r.sort, ['Letzter Fick', 'A–Z']);
  assert.equal(r.az, 'A–Z');
  assert.equal(r.titel, 'Fickliste');
  assert.ok(r.st.every((x) => /^#/.test(x)), r.st.join(','));   // ohne eigenes Ich gibt es keine Statusknöpfe
});

// 0.20 (Nutzer 17.12.): eigene Angaben je eigenes Ich – von Hand vor Profil vor verknüpften Konten, Herkunft je Feld
test('Angaben: von Hand > Profil > verknüpftes Konto, je eigenes Ich', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, F = SC.F3, A = SC.Angaben;
    SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    const now = Date.now();
    F.aendern([
      { unit: 'f3/person/p:ang', value: true },
      { unit: 'f3/eintrag/i:anna/p:ang', value: true }, { unit: 'f3/eintrag/i:anna/p:ang/status', value: 'want' },
      { unit: 'f3/konto/joyclub:5001', value: true }, { unit: 'f3/konto/joyclub:5001/pf', value: 'joyclub' }, { unit: 'f3/konto/joyclub:5001/uid', value: '5001' }, { unit: 'f3/konto/joyclub:5001/person/p:ang', value: true },
      { unit: 'f3/konto/poppen:9001', value: true }, { unit: 'f3/konto/poppen:9001/pf', value: 'poppen' }, { unit: 'f3/konto/poppen:9001/uid', value: '9001' }, { unit: 'f3/konto/poppen:9001/person/p:ang', value: true },
      { unit: 'f3/konto/poppen:9001/fig', value: { at: now, p: [{ h: 165, w: 120, g: 'w' }], kb: 'mollig' } },
    ], 'test');
    const ohne = A.fuer('joyclub', '5001', { h: 170 });
    A.setzen('i:anna', 'p:ang', { w: '130,5', ort: 'Aachen', g: 'x' });
    const mit = A.fuer('joyclub', '5001', { h: 170 });
    const fremd = A.fuer('joyclub', '5001', {}, 'i:gibtsnicht');
    const kein = A.fuer('joyclub', '424242', {});
    const w = SC.Karte.wissen('joyclub', '5001');
    return { ohne: [ohne.h, ohne.w, ohne.kb], mit: [mit.h, mit.w, mit.ort, mit.g, mit.kb], hand: mit.hand, fremd, kein, moppelVon: w.moppelVon, sym: /sc-quelle-sc/.test(A.quelleSymbol('sc')) && /sc-quelle-poppen/.test(A.quelleSymbol('poppen')) };
  });
  assert.deepEqual(r.ohne, [{ v: 170, von: '' }, { v: 120, von: 'poppen' }, { v: 'mollig', von: 'poppen' }]);
  assert.deepEqual(r.mit, [{ v: 170, von: '' }, { v: 130.5, von: 'sc' }, { v: 'Aachen', von: 'sc' }, undefined, { v: 'mollig', von: 'poppen' }]);
  assert.equal(r.hand.g, undefined);
  assert.equal(r.fremd, null); assert.equal(r.kein, null);
  assert.equal(r.moppelVon, 'sc');
  assert.equal(r.sym, true);
});

// D/7 (Körper): Größe/Gewicht eines verknüpften Kontos bestimmen die Moppel-Stufe, wenn die eigene Stufe keinen Messwert hat
test('Karte.wissen: Moppel-Stufe aus Größe/Gewicht eines verknüpften Kontos, eigene Messung bleibt vorn', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, F = SC.F3, now = Date.now();
    SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    const ich = SC.FL.ichFuer('joyclub');
    const konto = (pf, uid, p) => [{ unit: `f3/konto/${pf}:${uid}`, value: true }, { unit: `f3/konto/${pf}:${uid}/pf`, value: pf }, { unit: `f3/konto/${pf}:${uid}/uid`, value: uid }, { unit: `f3/konto/${pf}:${uid}/person/${p}`, value: true }];
    const person = (p) => [{ unit: `f3/person/${p}`, value: true }, { unit: `f3/eintrag/${ich}/${p}`, value: true }, { unit: `f3/eintrag/${ich}/${p}/status`, value: 'want' }];
    F.aendern([...person('p:koe1'), ...person('p:koe2'),
      ...konto('joyclub', '5101', 'p:koe1'), ...konto('poppen', '9101', 'p:koe1'),
      ...konto('joyclub', '5102', 'p:koe2'), ...konto('poppen', '9102', 'p:koe2'),
      { unit: 'f3/konto/poppen:9101/fig', value: { at: now, p: [{ h: 165, w: 120, g: 'w' }] } },
      { unit: 'f3/konto/poppen:9102/fig', value: { at: now, p: [{ h: 165, w: 120, g: 'w' }] } },
      { unit: `f3/ich/${ich}/moppel/joyclub:5101`, value: { s: 1, at: now } },
      { unit: `f3/ich/${ich}/moppel/joyclub:5102`, value: { s: 1, bmi: 31, at: now } }], 'test');
    const a = SC.Karte.wissen('joyclub', '5101'), b = SC.Karte.wissen('joyclub', '5102');
    return { ich: !!ich, a: [a.moppel, a.moppelVon], b: [b.moppel, b.moppelVon || ''], stufe: SC.Scans.moppelStufe(44.1) };
  });
  assert.equal(r.ich, true);
  assert.ok(r.stufe >= 2, String(r.stufe));
  assert.deepEqual(r.a, [r.stufe, 'poppen']);
  assert.deepEqual(r.b, [1, '']);
});

// 0.20.3 (user 19.12.): only the weight or only a figure word by hand – the card shows the Moppel stage
test('Karte.wissen: weight by hand plus own measured size, figure word by hand', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, F = SC.F3, A = SC.Angaben, now = Date.now();
    SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    const ich = SC.FL.ichFuer('joyclub');
    const konto = (uid, p) => [{ unit: `f3/konto/joyclub:${uid}`, value: true }, { unit: `f3/konto/joyclub:${uid}/pf`, value: 'joyclub' }, { unit: `f3/konto/joyclub:${uid}/uid`, value: uid }, { unit: `f3/konto/joyclub:${uid}/person/${p}`, value: true }];
    const person = (p) => [{ unit: `f3/person/${p}`, value: true }, { unit: `f3/eintrag/${ich}/${p}`, value: true }, { unit: `f3/eintrag/${ich}/${p}/status`, value: 'done' }];
    F.aendern([...person('p:hw1'), ...person('p:kb1'), ...konto('5201', 'p:hw1'), ...konto('5202', 'p:kb1'),
      { unit: 'f3/konto/joyclub:5201/fig', value: { at: now - 400 * 864e5, p: [{ h: 160, g: 'w' }] } }], 'test');
    const vor = SC.Karte.wissen('joyclub', '5201').moppel;
    A.setzen(ich, 'p:hw1', { w: '110' });
    A.setzen(ich, 'p:kb1', { kb: 'Mollig' });
    const a = SC.Karte.wissen('joyclub', '5201'), b = SC.Karte.wissen('joyclub', '5202');
    return { vor, a: [a.moppel, a.moppelVon], b: [b.moppel, b.moppelVon], erw: SC.Scans.moppelStufe(43) , mast: SC.Karte.figurStufe('mastschwein'), nichts: SC.Karte.figurStufe('schlank'), eigen: SC.Karte.figurStufe('Üppig') };
  });
  assert.equal(r.vor, 0);
  assert.deepEqual(r.a, [r.erw, 'sc'], 'BMI from weight by hand and measured size');
  assert.deepEqual(r.b, [1, 'sc']);
  assert.equal(r.mast, 2, 'default word'); assert.equal(r.eigen, 2, 'own label'); assert.equal(r.nichts, 0);
});

// D/7 (Frage 16): Alter für die Einstufung – von Hand > Seite > verknüpftes Konto
test('Angaben: alterFuer – von Hand vor der Seite, verknüpftes Konto nur ohne Alter der Seite', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, F = SC.F3, A = SC.Angaben, j = new Date().getFullYear();
    SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    F.aendern([
      { unit: 'f3/person/p:alt7', value: true }, { unit: 'f3/eintrag/i:anna/p:alt7', value: true }, { unit: 'f3/eintrag/i:anna/p:alt7/status', value: 'done' },
      { unit: 'f3/konto/joyclub:7007', value: true }, { unit: 'f3/konto/joyclub:7007/pf', value: 'joyclub' }, { unit: 'f3/konto/joyclub:7007/uid', value: '7007' }, { unit: 'f3/konto/joyclub:7007/person/p:alt7', value: true },
    ], 'test');
    const ohne = A.alterFuer('joyclub', '7007', [40]);
    const leer = A.alterFuer('joyclub', '7007', []);
    A.setzen('i:anna', 'p:alt7', { geb: j - 52 });
    const hand = A.alterFuer('joyclub', '7007', [40]);
    const fremd = A.alterFuer('joyclub', '99999', [33]);
    return { ohne, leer, hand, fremd };
  });
  assert.deepEqual(r.ohne, { ages: [40], von: '' });
  assert.deepEqual(r.leer, { ages: [], von: '' });
  assert.deepEqual(r.hand, { ages: [52], von: 'sc' });
  assert.deepEqual(r.fremd, { ages: [33], von: '' });
});

// D/7 (Typ): Geschlecht für die Einstufung – von Hand vor der Seite, sonst die Seite
test('Angaben: geschlechtFuer – von Hand vor der Seite, sonst unverändert', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, F = SC.F3, A = SC.Angaben;
    SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    const ich = SC.FL.ichFuer('joyclub');
    F.aendern([
      { unit: 'f3/person/p:gs8', value: true }, { unit: `f3/eintrag/${ich}/p:gs8`, value: true }, { unit: `f3/eintrag/${ich}/p:gs8/status`, value: 'done' },
      { unit: 'f3/konto/joyclub:8008', value: true }, { unit: 'f3/konto/joyclub:8008/pf', value: 'joyclub' }, { unit: 'f3/konto/joyclub:8008/uid', value: '8008' }, { unit: 'f3/konto/joyclub:8008/person/p:gs8', value: true },
    ], 'test');
    const ohne = A.geschlechtFuer('joyclub', '8008', 'm');
    const leer = A.geschlechtFuer('joyclub', '8008', '');
    A.setzen(ich, 'p:gs8', { g: 'w' });
    const hand = A.geschlechtFuer('joyclub', '8008', 'm');
    const fremd = A.geschlechtFuer('joyclub', '99998', 'm');
    return { ohne, leer, hand, fremd };
  });
  assert.deepEqual(r.ohne, { g: 'm', von: '' });
  assert.deepEqual(r.leer, { g: '', von: '' });
  assert.deepEqual(r.hand, { g: 'w', von: 'sc' });
  assert.deepEqual(r.fremd, { g: 'm', von: '' });
});

test('Angaben: Paarprofil – je Person von Hand, Zuordnung über das Geschlecht (dev68)', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, F = SC.F3, A = SC.Angaben;
    SC.FL.plattform('joyclub', { aktiv: () => false, ich: () => ({ uid: '1' }), profil: () => null });
    const ich = SC.FL.ichFuer('joyclub');
    const yr = new Date().getFullYear();
    F.aendern([
      { unit: 'f3/person/p:pa1', value: true }, { unit: `f3/eintrag/${ich}/p:pa1`, value: true }, { unit: `f3/eintrag/${ich}/p:pa1/status`, value: 'done' },
      { unit: 'f3/person/p:pa2', value: true }, { unit: `f3/eintrag/${ich}/p:pa2`, value: true }, { unit: `f3/eintrag/${ich}/p:pa2/status`, value: 'done' },
      { unit: 'f3/konto/joyclub:7117', value: true }, { unit: 'f3/konto/joyclub:7117/pf', value: 'joyclub' }, { unit: 'f3/konto/joyclub:7117/uid', value: '7117' },
      { unit: 'f3/konto/joyclub:7117/person/p:pa1', value: true }, { unit: 'f3/konto/joyclub:7117/person/p:pa2', value: true },
    ], 'test');
    const personen = A.personenFuer('joyclub', '7117').map((x) => x.p).sort();
    const ohne = A.alterFuer('joyclub', '7117', [40, 45], ['w', 'm']);
    // p:pa1 ist der Mann (erste Person im Konto, auf der Seite aber an zweiter Stelle)
    A.setzen(ich, 'p:pa1', { g: 'm', geb: yr - 50 });
    const paar = A.fuerPaar('joyclub', '7117', [{ g: 'w', alter: 40 }, { g: 'm', alter: 45 }]);
    const alter = A.alterFuer('joyclub', '7117', [40, 45], ['w', 'm']);
    const ohneG = A.alterFuer('joyclub', '7117', [40, 45]);
    const einzeln = A.alterFuer('joyclub', '7117', [40]);
    return { personen, ohne, slots: paar.personen.map((x) => [x.p, x.slot, x.geb && x.geb.von]), alter, ohneG, einzeln };
  });
  assert.deepEqual(r.personen, ['p:pa1', 'p:pa2']);
  assert.deepEqual(r.ohne, { ages: [40, 45], von: '' });
  assert.deepEqual(r.slots.find((x) => x[0] === 'p:pa1').slice(1), [1, 'sc']);
  assert.deepEqual(r.alter, { ages: [40, 50], von: 'sc' });
  assert.equal(r.ohneG.von, 'sc');
  assert.equal(r.ohneG.ages.length, 2);
});

test('Angaben: Paarprofil – Block mit Stift, Formular für beide Personen (dev68)', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, A = SC.Angaben;
    const ziel = document.createElement('div'); document.body.appendChild(ziel);
    let neu = 0;
    const a = A.paarEinbauen(ziel, 'joyclub', '7117', [{ g: 'w', alter: 40 }, { g: 'm', alter: 45 }], () => { neu++; });
    const zeilen = ziel.querySelectorAll('.sc-angaben-paar-person').length;
    const nochmal = A.paarEinbauen(ziel, 'joyclub', '7117', [{ g: 'w', alter: 40 }, { g: 'm', alter: 45 }], () => {});
    const bloecke = ziel.querySelectorAll('.sc-angaben-paar').length;
    ziel.querySelector('.sc-angaben-paar-stift').click();
    const form = document.getElementById('sc-angaben-form');
    const geb = [...form.querySelectorAll('input[data-k="geb"]')];
    geb[0].value = String(new Date().getFullYear() - 38);
    form.querySelector('[data-a="ok"]').click();
    await new Promise((res) => setTimeout(res, 120));
    const frau = a.personen.find((x) => x.slot === 0).p;
    const hand = A.lesen(SC.FL.ichFuer('joyclub'), frau);
    ziel.remove();
    return { zeilen, bloecke, felder: geb.length, neu, alter: hand && A.alterAus(hand.geb), gleich: !!nochmal };
  });
  assert.equal(r.zeilen, 2);
  assert.equal(r.bloecke, 1);
  assert.equal(r.felder, 2);
  assert.equal(r.neu, 1);
  assert.equal(r.alter, 38);
});

test('Kern: SC.Papierkorb – ablegen, doppelt, frisch, herausnehmen (dev72)', async () => {
  const r = await page.evaluate(() => {
    const P = window.__SC.Papierkorb, jetzt = Date.now();
    const l = [];
    P.ablegen(l, { uid: 'a', name: 'A', text: '1' });
    P.ablegen(l, { uid: 'a', name: 'A', text: '1' }, { doppelt: 'schluessel' });
    P.ablegen(l, { uid: 'a', name: 'A', text: '1' }, { doppelt: 'gleich' });
    P.ablegen(l, { uid: 'a', name: 'A', text: '2' }, { doppelt: 'gleich' });
    P.ablegen(l, { uid: 'b', name: 'B', text: 'x', deletedAt: jetzt - 31 * 864e5 });
    const frisch = P.frisch(l, jetzt).map((t) => t.uid + t.text);
    const { liste, eintrag } = P.herausnehmen(l, 'b');
    const p = []; P.ablegen(p, { id: 'z', name: 'Z', text: '' }, { schluessel: 'id', doppelt: 'schluessel' }); P.ablegen(p, { id: 'z' }, { schluessel: 'id', doppelt: 'schluessel' });
    return { n: l.length, frisch, rest: liste.length, raus: eintrag && eintrag.uid, gefunden: !!P.finden(p, 'z', 'id'), pn: p.length, hatZeit: l.every((t) => t.deletedAt > 0) };
  });
  assert.equal(r.n, 3);
  assert.deepEqual(r.frisch, ['a1', 'a2']);
  assert.equal(r.rest, 2); assert.equal(r.raus, 'b');
  assert.ok(r.gefunden); assert.equal(r.pn, 1); assert.ok(r.hatZeit);
});

test('Archive state on its platform: carrier URL, page as if the profile existed, steps, clicks caught (0.20.4)', async () => {
  const r = await page.evaluate(async () => {
    const FL = window.__SC.FL, F = window.__SC.F3;
    const kid = 'xhamster:geloescht1', t1 = Date.now() - 864e6, t2 = Date.now() - 864e5;
    F.aendern([{ unit: `f3/konto/${kid}`, value: true }, { unit: `f3/konto/${kid}/nick`, value: 'Weg1' }, { unit: `f3/konto/${kid}/tot`, value: Date.now() - 1000 },
      { unit: `f3/konto/${kid}/stand/${t1}`, value: { nick: 'Weg1', typ: 'Frau', ort: 'Bonn', alter: [40], warum: 'Profilaufruf', daten: { about: 'alter Text' } } },
      { unit: `f3/konto/${kid}/stand/${t2}`, value: { nick: 'Weg1', typ: 'Frau', ort: 'Bonn', alter: [41], warum: 'von Hand', daten: { about: 'neuer Text' } } }], 'test');
    const k = F.view().konto[kid];
    const url = FL.archivUrl(k);
    location.hash = url.split('#')[1];
    let fr;
    for (let i = 0; i < 60 && !((fr = document.querySelector('#sc-archiv iframe')) && fr.contentDocument && /neuer Text/.test(fr.contentDocument.body.textContent)); i++) await new Promise((ok) => setTimeout(ok, 100));
    const neu = fr.contentDocument.body.textContent;
    const tot = !!document.getElementById('sc-archiv-tot');
    document.querySelector('#sc-archiv button[title="älterer Stand"]').click();
    for (let i = 0; i < 60 && !/alter Text/.test((document.querySelector('#sc-archiv iframe').contentDocument || {}).body?.textContent || ''); i++) await new Promise((ok) => setTimeout(ok, 100));
    const alt = document.querySelector('#sc-archiv iframe').contentDocument.body.textContent;
    document.getElementById('sc-archiv-tot')?.remove();
    const d = document.querySelector('#sc-archiv iframe').contentDocument, a = d.createElement('a'); a.href = '/foo'; a.textContent = 'x'; d.body.append(a); a.click();
    const hinweis = !!document.getElementById('sc-archiv-tot');
    location.hash = '';
    await new Promise((ok) => setTimeout(ok, 300));
    return { url, neu: /Weg1/.test(neu) && /41/.test(neu), tot, alt: /alter Text/.test(alt), hinweis, zu: !document.getElementById('sc-archiv'), pfad: location.pathname };
  });
  assert.match(r.url, /^https:\/\/xhamster\.com\/#sc-archiv=xhamster%3Ageloescht1@\d+$/);
  assert.ok(r.neu, 'latest state shown'); assert.ok(r.tot, 'note: deleted'); assert.ok(r.alt, 'older state');
  assert.ok(r.hinweis, 'click inside caught'); assert.ok(r.zu, 'closed without hash'); assert.equal(r.pfad, '/');
});

test('Archive tidy-up: unchanged states go, kept ones lose their page copy and take a picture (0.20.8)', async () => {
  const r = await page.evaluate(() => {
    const FL = window.__SC.FL, F = window.__SC.F3, kid = 'xhamster:aufr1', t = Date.now() - 1e8, u = (i) => `f3/konto/${kid}/stand/${t + i}`;
    F.aendern([{ unit: `f3/konto/${kid}`, value: true },
      { unit: u(1), value: { nick: 'A', daten: { about: 'x', zahlen: { v: 1 } }, seite: 'a'.repeat(64) } },
      { unit: u(2), value: { nick: 'A', daten: { about: 'x', zahlen: { v: 2 } }, bild: 'b'.repeat(64) } },
      { unit: u(3), value: { nick: 'A', daten: { about: 'y' } } },
      { unit: u(4), value: { nick: 'A', daten: {} } }], 'test');
    const n = FL.archivAufraeumen();
    const st = F.view().konto[kid].staende;
    return { n, zahl: st.length, seite: st.some((x) => x.seite), bild: st[0].bild === 'b'.repeat(64), about: st.map((x) => x.daten.about), wieder: FL.archivAufraeumen() };
  });
  assert.equal(r.zahl, 2); assert.equal(r.seite, false); assert.ok(r.bild); assert.deepEqual(r.about, ['x', 'y']); assert.equal(r.wieder, 0);
});

