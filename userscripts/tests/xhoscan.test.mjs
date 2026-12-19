// node --test userscripts/tests: xHamster-Opa-Scan systematisch (Nutzer 12.12.): je Gruppe von alt nach jung ein Alter
// nach dem anderen und je Land einzeln, damit jede Einzelsuche unter rund 1200 Treffern bleibt
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser, page, ctx;
before(async () => {
  browser = await launch();
  ({ page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', init: 'window.__scXhTest = (x) => { window.__xh = x; };' }));
  for (let i = 0; i < 80 && !(await page.evaluate(() => !!window.__xh)); i++) await wait(100);
});
after(async () => { await ctx.close(); await browser.close(); });

test('Reihenfolge: Alter 99 → Grenze, je Alter alle Länder einzeln, dann nächste Gruppe; Seiten zuerst', async () => {
  const r = await page.evaluate(() => {
    const X = window.__xh;
    const st = { plan: [{ gender: 'male', minAge: 97 }, { gender: 'couple', minAge: 98 }], countries: ['de', 'at', 'ch'], pi: 0, ci: 0, page: 1, url: '' };
    const schritte = [];
    const url0 = new URL(X.oscanUrl(st));
    schritte.push(`${st.plan[st.pi].gender} ${url0.searchParams.get('minAge')}-${url0.searchParams.get('maxAge')} ${url0.pathname}`);
    X.oscanWeiter(st, 'https://xhamster.com/dating/de/2?x=1');
    schritte.push(`seite ${st.page}`);
    let n = 0;
    while (st.pi < st.plan.length && n++ < 50) {
      X.oscanWeiter(st, '');
      if (st.pi >= st.plan.length) break;
      const u = new URL(X.oscanUrl(st));
      schritte.push(`${st.plan[st.pi].gender} ${u.searchParams.get('minAge')}-${u.searchParams.get('maxAge')} ${u.pathname}`);
    }
    return schritte;
  });
  assert.deepEqual(r, [
    'male 99-99 /dating/de', 'seite 2',
    'male 99-99 /dating/at', 'male 99-99 /dating/ch',
    'male 98-98 /dating/de', 'male 98-98 /dating/at', 'male 98-98 /dating/ch',
    'male 97-97 /dating/de', 'male 97-97 /dating/at', 'male 97-97 /dating/ch',
    'couple 99-99 /dating/de', 'couple 99-99 /dating/at', 'couple 99-99 /dating/ch',
    'couple 98-98 /dating/de', 'couple 98-98 /dating/at', 'couple 98-98 /dating/ch',
  ]);
});

// 0.18 (test31): Nutzerlisten der Listenseiten – Desktop <art>UsersCollection/-Paging, mobil list/pagination; nicht gefunden ≠ leer
test('xHamster: Seitenliste Desktop, mobil und nicht gefunden', async () => {
  const r = await page.evaluate(() => {
    const L = window.__xh.xhSeitenListe;
    const d = L({ blockedUsersCollection: [{ id: 1 }], blockedUsersPaging: { maxPage: 3 } }, 'blocked');
    const m = L({ list: [{ id: 2 }, { id: 3 }], pagination: { active: 1, maxPage: 2 } }, 'blocked');
    const leer = L({ blockedUsersCollection: [], blockedUsersPaging: { maxPage: 1 } }, 'blocked');
    const weg = L({ pk: 1, urls: {} }, 'blocked');
    return { d: [d.list.length, d.max], m: [m.list.length, m.max], leer: [leer.list.length, leer.max], weg: [weg.list, weg.keys] };
  });
  assert.deepEqual(r.d, [1, 3]);
  assert.deepEqual(r.m, [2, 2]);
  assert.deepEqual(r.leer, [0, 1]);
  assert.deepEqual(r.weg, [null, ['pk', 'urls']]);
});

// 0.18 (Nutzer 14.12.): Einstellungen in der gemeinsamen Reihenfolge des Kerns
test('xHamster: Einstellungen in der gemeinsamen Reihenfolge', async () => {
  const r = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = window.__xh.setPanelHtml(); return { alle: [...d.querySelectorAll('section > h3')].map((h) => h.textContent), ex: [...d.querySelectorAll('details.xs-exp section > h3')].map((h) => h.textContent), zu: !d.querySelector('details.xs-exp').open }; });
  assert.deepEqual(r.alle, ['Moppel-Liebhaber', 'Grenzen und Blockieren', 'Scans & Whitelist', 'Ignorierliste', 'Sicherung', 'Home Assistant', 'Anzeige', 'Kontobindung', 'Betrieb']);
  assert.deepEqual(r.ex, ['Home Assistant', 'Anzeige', 'Kontobindung', 'Betrieb'], 'unter „Experten-Einstellungen“ (Home Assistant zuoberst, Nutzer 14.12.; Betrieb wie JOYclub)');
  assert.equal(r.zu, true, 'zugeklappt');
});

// 0.18 (Framework 57): Kontobindung aus dem Kern – Übergeben fragt nach und setzt die Übergabe, Zurücknehmen nimmt sie zurück
test('xHamster: Kontobindung über die Zeilen des Kerns', async () => {
  const r = await page.evaluate(async () => {
    window.GM_setValue('xh_owner', { uid: '7', nick: 'Ich', seit: 1 });
    const box = document.createElement('div'); document.body.appendChild(box); window.__xh.setFill(box);
    const knopf = (t) => [...box.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
    const vorher = !!knopf('Übergeben …'); window.confirm = () => true; knopf('Übergeben …').click(); await new Promise((r) => setTimeout(r, 50));
    const ho = !!(window.GM_getValue('xh_owner') || {}).handover, zurueck = !!knopf('Zurücknehmen');
    knopf('Zurücknehmen').click(); await new Promise((r) => setTimeout(r, 50));
    const danach = !!(window.GM_getValue('xh_owner') || {}).handover; box.remove();
    return { vorher, ho, zurueck, danach };
  });
  assert.deepEqual(r, { vorher: true, ho: true, zurueck: true, danach: false });
});

// Nutzer 14.12.: der Opa-Scan zeigt kein zweites Kästchen („Swinger Companion · xHamster“ mit Abbrechen), nur das Scan-Fenster
test('xHamster: Opa-Scan ohne zusätzliches Kästchen', async () => {
  await page.evaluate(() => { document.getElementById('xhsc-box')?.remove(); window.GM_setValue('xh_oscan', { mode: 'block', page: 1, plan: [], countries: ['de'] }); window.__xh.uiStatus('Probe'); });
  const mitScan = await page.evaluate(() => window.__xh.uiBoxDa());
  await page.evaluate(() => { window.GM_setValue('xh_oscan', null); window.__xh.uiStatus('Probe 2'); });
  const ohne = await page.evaluate(() => window.__xh.uiBoxDa());
  assert.equal(mitScan, false, 'während des Opa-Scans kein Kästchen');
  assert.equal(ohne, true, 'andere Läufe zeigen es weiter');
});

// Nutzer 14.12.: der Scan merkt sich die Stelle – nach Abbruch oder Höchstzahl geht er dort weiter, nach „fertig“ wieder bei 99
test('xHamster: Opa-Scan setzt an der Abbruchstelle fort', async () => {
  const r = await page.evaluate(() => {
    const X = window.__xh;
    const neu = () => ({ mode: 'block', plan: [{ gender: 'male', minAge: 50 }], countries: ['de', 'at'], pi: 0, ci: 0, page: 1, url: '', seen: 0, hits: 0, done: 0, fail: 0, skip: {}, list: [], max: 200 });
    window.GM_setValue('xh_oscan_resume', null);
    const a = neu(); X.oscanUrl(a); for (let i = 0; i < 7; i++) X.oscanWeiter(a, ''); a.page = 3; a.url = 'https://xhamster.com/dating/de?page=3';
    const stelle = { si: a.si, age: a.age, ci: a.ci };
    X.oscanDone(a, 'Höchstzahl 200 erreicht');
    const b = X.oscanFortsetzen(neu());
    const nachHoechst = { si: b.si, age: b.age, ci: b.ci, page: b.page, url: b.url, fort: !!b.fortgesetzt };
    const anders = neu(); anders.countries = ['de']; X.oscanFortsetzen(anders);
    X.oscanDone(b, 'fertig');
    const c = X.oscanFortsetzen(neu()); X.oscanUrl(c);
    return { stelle, nachHoechst, andersFort: !!anders.fortgesetzt, nachFertig: { age: c.age, fort: !!c.fortgesetzt } };
  });
  assert.deepEqual({ si: r.nachHoechst.si, age: r.nachHoechst.age, ci: r.nachHoechst.ci }, r.stelle);
  assert.equal(r.nachHoechst.page, 3); assert.equal(r.nachHoechst.fort, true);
  assert.equal(r.andersFort, false, 'andere Länder → neu');
  assert.deepEqual(r.nachFertig, { age: 99, fort: false });
});

// 0.18 (test118, App-Chat 15.12.): mobil erschien der xHamster+-Bereich nicht – die Ebene wird erst nach dem Füllen
//  eingehängt, und das Füllen brach seit test103 ab (Hilfsfunktion vor ihrer Definition). Reiter antippen → Ebene mit Inhalt.
test('xHamster mobil: Reiter „xHamster+-Einstellungen“ öffnet die Einstellungsebene', async () => {
  const html = '<html><head></head><body><div class="user-edit-tabs"><a class="user-edit-tabs__item user-edit-tabs__item--active" href="/my/edit/profile">Profile</a><a class="user-edit-tabs__item" href="/my/edit/privacy">Privacy</a></div><main></main></body></html>';
  const m = await openPage(browser, { url: 'https://xhamster.com/my/edit/profile', html, init: 'window.__scXhTest = (x) => { window.__xh = x; };' });
  for (let i = 0; i < 80 && !(await m.page.evaluate(() => !!document.querySelector('.xhsc-set-tab'))); i++) await wait(100);
  assert.ok(await m.page.evaluate(() => !!document.querySelector('.xhsc-set-tab')), 'Reiter da');
  await m.page.evaluate(() => document.querySelector('.xhsc-set-tab').click());
  for (let i = 0; i < 40 && !(await m.page.evaluate(() => !!document.querySelector('#xhsc-set-mobil .xhsc-set section'))); i++) await wait(100);
  const r = await m.page.evaluate(() => ({ ebene: !!document.getElementById('xhsc-set-mobil'), abschnitte: document.querySelectorAll('#xhsc-set-mobil .xhsc-set section').length, hash: location.hash }));
  assert.equal(r.ebene, true); assert.ok(r.abschnitte > 3, JSON.stringify(r)); assert.equal(r.hash, '#opa-schutz');
  await m.ctx.close();
});

// 0.18 (Framework 58): Warteliste über den Kern-Lauf – blockiert Treffer, verwirft, was nicht mehr trifft, Fehler halten nicht an
test('xHamster: Warteliste abarbeiten über SC.Blockieren.lauf', async () => {
  const posts = [];
  const api = (path, req) => {
    if (path !== '/x-api') return null;
    const id = req && req.body && JSON.stringify(req.body).match(/"entityID":(\d+)/); posts.push(id && id[1]);
    return id && id[1] === '3' ? { status: 500, json: [{ extras: { result: false, message: 'kaputt' } }] } : { status: 200, json: [{ extras: { result: true, currentUserRelation: 'blocked' } }] };
  };
  const m = await openPage(browser, { url: 'https://xhamster.com/', api, init: 'window.__scXhTest = (x) => { window.__xh = x; };',
    gm: { xh_queue: [{ id: '1', nick: 'Alt', age: 80, gender: 'male', source: 'suche' }, { id: '2', nick: 'Jung', age: 25, gender: 'male', source: 'suche' }, { id: '3', nick: 'Fehler', age: 85, gender: 'male', source: 'suche' }],
      vaf2_settings: { 'groups.m.ignore': { v: true, src: false } } } });
  for (let i = 0; i < 80 && !(await m.page.evaluate(() => !!window.__xh)); i++) await wait(100);
  const n = await m.page.evaluate(() => window.__xh.xhQueueRun(true));
  const rest = await m.page.evaluate(() => (GM_getValue('xh_queue') || []).length);
  assert.equal(n, 1, 'einer blockiert'); assert.equal(rest, 0, 'Warteliste leer (Treffer, Nicht-mehr-Treffer und Fehler raus)');
  assert.ok(posts.includes('1') && posts.includes('3') && !posts.includes('2'), JSON.stringify(posts));
  await m.ctx.close();
});

// 0.19 (dev2): Kennungs-Tabellen (xh_nicks, xh_body, xh_blockinfo, xh_byme, xh_type_hist) im Gedächtnis des Kerns;
//  der alte Stand wird übernommen und bleibt liegen, gm/gs funktionieren wie vorher, Löschen kommt an
test('xHamster 0.19: Kennungs-Tabellen ziehen ins Gedächtnis um', async () => {
  const gm = { xh_body: { 11: 'Large', 12: 'Slim' }, xh_byme: { 11: { nick: 'Alter', bday: '1950-01-01', g: 'male', at: 1 } }, xh_nicks: { 11: { n: 'Alter', t: 1 } } };
  const m = await openPage(browser, { url: 'https://xhamster.com/', gm, init: 'window.__scXhTest = (x) => { window.__xh = x; };' });
  for (let i = 0; i < 80 && !(await m.page.evaluate(() => !!window.__xh)); i++) await wait(100);
  const r = await m.page.evaluate(async () => { const X = window.__xh; await X.XH_UMZUG.fertig;
    const vorher = { body: { ...X.XH_UMZUG.gm('xh_body', {}) }, byme: Object.keys(X.XH_UMZUG.gm('xh_byme', {})), merker: window.__SC ? null : null };
    const b = X.XH_UMZUG.gm('xh_body', {}); b[13] = 'BBW'; delete b[12]; X.XH_UMZUG.gs('xh_body', b);
    await new Promise((res) => setTimeout(res, 2200));
    const rec = {}; await X.XH_MEM.each((x) => { rec[x.uid] = { body: x.body, byme: !!x.byme, xnick: x.xnick && x.xnick.n }; });
    return { vorher, rec, andere: X.XH_UMZUG.gm('xh_aufr', 'nichts') };
  });
  await m.ctx.close();
  assert.deepEqual(r.vorher.body, { 11: 'Large', 12: 'Slim' });
  assert.deepEqual(r.vorher.byme, ['11']);
  assert.deepEqual(r.rec['11'], { body: 'Large', byme: true, xnick: 'Alter' });
  assert.equal(r.rec['12'] && r.rec['12'].body, undefined, 'gelöscht');
  assert.equal(r.rec['13'].body, 'BBW');
  assert.equal(r.andere, 'nichts', 'andere Schlüssel unverändert über den Tampermonkey-Speicher');
});

// 0.20 (dev24, Nutzer 17.12.): verborgenes Alter über die Dating-Suche (Name als Suchbegriff, Bereich halbieren)
test('xHamster: verborgenes Alter aus der Suche', async () => {
  const r = await page.evaluate(async () => {
    const X = window.__xh;
    const echt = { '7': 23 }, fetchAlt = window.fetch;
    let n = 0;
    window.fetch = async (url) => {
      const u = new URL(url, location.origin);
      if (!/\/dating/.test(u.pathname)) return fetchAlt(url);
      n++;
      const von = +u.searchParams.get('minAge'), bis = +u.searchParams.get('maxAge'), q = u.searchParams.get('q');
      const users = q === 'versteckt' && echt['7'] >= von && echt['7'] <= bis ? [{ id: 7, name: 'versteckt', personalInfo: { birthday: null } }] : [];
      const html = `<script>window.initials=${JSON.stringify({ datingListComponent: { users } })};</script>`;
      return new Response(html, { status: 200 });
    };
    try {
      window.GM_setValue('xh_alter_suche', {});
      const a = await X.alterSuchen({ id: '7', nick: 'versteckt' }, { pause: async () => {} });
      const anfragen = n;
      const p = X.personOf({ id: 7, name: 'versteckt', personalInfo: {} });
      const kein = await X.alterSuchen({ id: '8', nick: 'niemand' }, { pause: async () => {} });
      const nochmal = n; await X.alterSuchen({ id: '8', nick: 'niemand' }, { pause: async () => {} });
      return { a, anfragen, pAlter: p.age, pAus: !!p.alterAusSuche, kein, gemerkt: n === nochmal };
    } finally { window.fetch = fetchAlt; }
  });
  assert.equal(r.a, 23);
  assert.ok(r.anfragen <= 9, 'höchstens 9 Abfragen: ' + r.anfragen);
  assert.equal(r.pAlter, 23); assert.equal(r.pAus, true);
  assert.equal(r.kein, null);
  assert.ok(r.gemerkt, '„kein Alter“ wird gemerkt');
});

// 0.19.0-fix24 (Nutzer 17.12.): xHamster schreibt „=“ in den Blätter-Links als &#x3D; – die Filter müssen erhalten bleiben
test('xHamster: nächste Seite behält die Filter (&#x3D;)', async () => {
  const r = await page.evaluate(() => window.__xh.nextPageUrl('<a href="https://xhamster.com/dating/de/2?gender&#x3D;male&amp;maxAge&#x3D;59&amp;minAge&#x3D;59&amp;sort&#x3D;activity#result-block">2</a>', 1));
  const u = new URL(r);
  assert.equal(u.pathname, '/dating/de/2');
  assert.equal(u.searchParams.get('minAge'), '59');
  assert.equal(u.searchParams.get('maxAge'), '59');
  assert.equal(u.searchParams.get('gender'), 'male');
});

// 0.19.0-fix25: eine vor fix24 gemerkte Seite ohne Filter wird mit den Filtern des Schritts neu gebaut
test('xHamster: gemerkte Seite ohne Filter wird ersetzt', async () => {
  const r = await page.evaluate(() => {
    const X = window.__xh;
    const st = { mode: 'block', plan: [{ gender: 'male', minAge: 50 }], countries: ['de'], pi: 0, ci: 0, page: 10, url: '', seen: 0, hits: 0, done: 0, fail: 0, skip: {}, list: [], max: 200 };
    X.oscanUrl(st);
    st.url = 'https://xhamster.com/dating/de/10?gender&#x3D;male';
    return X.oscanUrl(st);
  });
  const u = new URL(r);
  assert.match(u.pathname, /\/dating\/de\/10$/);
  assert.ok(u.searchParams.get('minAge'), r);
  assert.equal(u.searchParams.get('gender'), 'male');
});

// 0.19.0-fix31 (Nutzer 17.12.): der Scan blockiert nicht selbst – Treffer kommen auf die Warteliste (Blockieren im Hintergrund)
test('xHamster: Scan setzt Treffer auf die Warteliste statt selbst zu blockieren', async () => {
  const r = await page.evaluate(async () => {
    const X = window.__xh, fetchAlt = window.fetch;
    let xapi = 0;
    const jahr = Math.floor(Date.now() / 1000) - Math.round(59.5 * 31557600);
    window.fetch = async (url, o) => {
      const u = String(url);
      if (/x-api/.test(u)) { xapi++; return new Response('[]', { status: 200 }); }
      if (/\/dating/.test(u)) {
        const users = [{ id: 501, name: 'A', personalInfo: { gender: { name: 'male' }, birthday: jahr } }, { id: 502, name: 'B', personalInfo: { gender: { name: 'male' }, birthday: jahr } }];
        return new Response(`<script>window.initials=${JSON.stringify({ datingListComponent: { users } })};</script>`, { status: 200 });
      }
      return fetchAlt(url, o);
    };
    try {
      window.GM_setValue('vaf2_settings', { on: { v: false, src: false }, 'groups.m.ignore': { v: true, src: false } });   // Hauptschalter aus: Warteliste bleibt stehen
      window.GM_setValue('xh_blocksync_at', Date.now());
      window.GM_setValue('xh_oscan', { mode: 'block', plan: [{ gk: 'm', gender: 'male', minAge: 50 }], countries: ['de'], pi: 0, ci: 0, page: 1, url: '', seen: 0, hits: 0, done: 0, fail: 0, skip: {}, verified: false, max: 200, started: Date.now(), list: [], sch: [{ gi: 0, von: 59, bis: 59, land: 'de' }], si: 0 });
      await X.oscanRun();
      const st = window.GM_getValue('xh_oscan', null); return { warteliste: X.warteliste().map((q) => q.id).sort(), xapi, st: st && { seen: st.seen, skip: st.skip, hits: st.hits, list: (st.list || []).length }, alt: window.GM_getValue('xh_oscan_last', null) };
    } finally { window.fetch = fetchAlt; }
  });
  // der Scan selbst blockiert nicht (done 0); die beiden Treffer gehen über die Warteliste, die im Hintergrund blockiert
  assert.equal(r.alt.hits, 2, JSON.stringify(r));
  assert.equal(r.alt.done, 0, 'Scan blockiert nicht selbst');
  assert.ok(r.warteliste.length === 2 || r.xapi > 0, 'auf der Warteliste oder schon von ihr blockiert');
});

// D/7 (Frage 16): eigene Altersangabe zu einer Person der Fickliste wirkt auf die Einstufung
test('xHamster D/7: classify nimmt das von Hand eingetragene Alter einer Person der Fickliste', async () => {
  const FIX = JSON.parse((await import('node:fs')).readFileSync(new URL('./fixtures/f3.json', import.meta.url), 'utf8'));
  const u = (v) => ({ ts: 20, by: 't', v });
  const j = new Date().getFullYear();
  const units = Object.assign({}, FIX.units, {
    'f3/ich/i:xh': u(true), 'f3/ich/i:xh/konten': u(['xhamster:5']),
    'f3/person/p:q': u(true), 'f3/eintrag/i:xh/p:q': u(true), 'f3/eintrag/i:xh/p:q/status': u('done'),
    'f3/eintrag/i:xh/p:q/angaben': u({ at: 5, geb: j - 70 }),
    'f3/konto/xhamster:77': u(true), 'f3/konto/xhamster:77/pf': u('xhamster'), 'f3/konto/xhamster:77/uid': u('77'), 'f3/konto/xhamster:77/person/p:q': u(true),
  });
  const m = await openPage(browser, { url: 'https://xhamster.com/', gm: { sc_f3_units: units, sc_f3_v: 1, xh_me: { id: '5', nick: 'ich' } },
    init: 'window.__scXhTest = (x) => { window.__xh = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await m.page.evaluate(() => !!window.__xh))) await wait(100);
  const r = await m.page.evaluate(() => {
    const a = window.__xh.classify({ id: '77', nick: 'q', gender: 'female', age: 30 }, 'suche');
    const b = window.__xh.classify({ id: '78', nick: 'r', gender: 'female', age: 30 }, 'suche');
    return [a.stage, b.stage];
  });
  assert.ok(r[0] > r[1], JSON.stringify(r));
  await m.ctx.close();
});

// dev69 (App-Chat: Alter über die Suche nur „fehler“): initials auch mit Leerzeichen und mit Code dahinter lesen
test('xHamster: initialsOf – Leerzeichen und weiterer Code im Skript', async () => {
  const r = await page.evaluate(() => {
    const X = window.__xh;
    return [
      X.initialsOf('<script>window.initials={"datingListComponent":{"users":[]}};</script>'),
      X.initialsOf('<script>window.initials = {"a":"}\\"","datingListComponent":{"users":[1]}};window.x=1;</script>'),
      X.initialsOf('<html>nichts</html>'),
    ].map((x) => (x && x.datingListComponent ? x.datingListComponent.users.length : null));
  });
  assert.deepEqual(r, [0, 1, null]);
});

// dev70 (App-Chat 082): die Dating-Suche antwortet ohne Treffer mit 404 – das ist „nicht in diesem Bereich“, kein Fehler
test('xHamster: Alter aus der Suche – 404 heißt kein Treffer', async () => {
  const r = await page.evaluate(async () => {
    const X = window.__xh, fetchAlt = window.fetch;
    window.fetch = async (url) => {
      const u = new URL(url, location.origin);
      if (!/\/dating/.test(u.pathname)) return fetchAlt(url);
      const von = +u.searchParams.get('minAge'), bis = +u.searchParams.get('maxAge'), q = u.searchParams.get('q');
      const drin = q === 'vier04' && 41 >= von && 41 <= bis;
      if (!drin) return new Response('<html>404</html>', { status: 404 });
      return new Response(`<script>window.initials=${JSON.stringify({ datingListComponent: { users: [{ id: 404, name: 'vier04', personalInfo: {} }] } })};</script>`, { status: 200 });
    };
    try {
      window.GM_setValue('xh_alter_suche', {});
      const a = await X.alterSuchen({ id: '404', nick: 'vier04' }, { pause: async () => {} });
      const kein = await X.alterSuchen({ id: '405', nick: 'weg05' }, { pause: async () => {} });
      return { a, kein };
    } finally { window.fetch = fetchAlt; }
  });
  assert.equal(r.a, 41);
  assert.equal(r.kein, null);
});

// 0.19.0-fix51 (App-Chat 092): mobile Profilseite – Felder xh-profile-info-field, Paare als „We are:“
test('xHamster: profilePerson liest die mobile Seite (I am / We are)', async () => {
  const r = await page.evaluate(() => {
    const X = window.__xh;
    const mk = (html) => { const d = document.implementation.createHTMLDocument(''); d.body.innerHTML = html; return d; };
    const f = (k, v) => `<div class="xh-profile-info-field xh-profile-info-field--x"><span class="xh-profile-info-field__label">${k}:</span><span class="xh-profile-info-field__value">${v}</span></div>`;
    const ini = { displayUserModel: { id: 5, name: 'x' } };
    const paar = X.profilePerson(ini, mk(f('Signed up', 'gestern') + f('We are', 'Anna & Ben, 37 years old') + f('From', 'Köln')));
    const frau = X.profilePerson(ini, mk(f('I am', 'Nick, 44 years old, female, heterosexual')));
    return { pg: paar.gender, pa: paar.age, pc: paar.city, fg: frau.gender, fa: frau.age };
  });
  assert.deepEqual(r, { pg: 'couple', pa: 37, pc: 'Köln', fg: 'female', fa: 44 });
});

// 0.19.0-fix52 (Nutzer 19.12.): deutsche Seite – „Ich bin: …, 46 Jahre alt, männlich“, „Wir sind: …“
test('xHamster: profilePerson liest die deutsche Seite', async () => {
  const r = await page.evaluate(() => {
    const X = window.__xh;
    const mk = (html) => { const d = document.implementation.createHTMLDocument(''); d.body.innerHTML = html; return d; };
    const row = (k, v) => `<div class="info-row"><div class="label">${k}:</div><div class="value">${v}</div></div>`;
    const ini = { displayUserModel: { id: 6, name: 'y' } };
    const mann = X.profilePerson(ini, mk(row('Ich bin', 'Nick, 46 Jahre alt, männlich, heterosexuell')));
    const frau = X.profilePerson(ini, mk(row('Ich bin', 'Nick, 30 Jahre alt, weiblich, bisexuell')));
    const paar = X.profilePerson(ini, mk(row('Wir sind', 'Anna & Ben, 37 Jahre alt')));
    return [mann.gender, mann.age, frau.gender, frau.age, paar.gender, paar.age];
  });
  assert.deepEqual(r, ['male', 46, 'female', 30, 'couple', 37]);
});

// dev80 (Nutzer 19.12.): ein gemerktes Suchalter gilt nur ohne Geburtsdatum in den Seitendaten
test('xHamster: Suchalter nur ohne Geburtsdatum', async () => {
  const r = await page.evaluate(async () => {
    const X = window.__xh;
    const bd = Math.round((Date.now() - 46.5 * 31557600000) / 1000);
    window.GM_setValue('xh_alter_suche', { 77: { a: 51, at: Date.now() }, 79: { a: 40, at: Date.now() } });
    await new Promise((res) => setTimeout(res, 5200));   // Zwischenspeicher höchstens 5 s
    const mitBd = X.personOf({ id: 77, name: 'jung', personalInfo: { birthday: bd } });
    const ohneBd = X.personOf({ id: 79, name: 'versteckt', personalInfo: {} });
    return { mitBd: [mitBd.age, !!mitBd.alterAusSuche], ohneBd: [ohneBd.age, !!ohneBd.alterAusSuche] };
  });
  assert.deepEqual(r, { mitBd: [46, false], ohneBd: [40, true] });
});

// 0.21 (step E): old 0.18 tables removed once they are in the new store
test('xHamster 0.21: old identifier tables removed after takeover', async () => {
  const gm = { xh_body: { 21: 'Large' }, xh_nicks: { 21: { n: 'Alt', t: 1 } }, xh_aufr: 'bleibt' };
  const m = await openPage(browser, { url: 'https://xhamster.com/', gm, init: 'window.__scXhTest = (x) => { window.__xh = x; };' });
  for (let i = 0; i < 80 && !(await m.page.evaluate(() => !!window.__xh)); i++) await wait(100);
  const r = await m.page.evaluate(async () => { const X = window.__xh; await X.XH_UMZUG.fertig;
    return { keys: GM_listValues().filter((k) => /^xh_(nicks|body|blockinfo|byme|type_hist)$/.test(k)), body: X.XH_UMZUG.gm('xh_body', {})[21], andere: GM_getValue('xh_aufr', null) }; });
  await m.ctx.close();
  assert.deepEqual(r.keys, [], 'old keys gone');
  assert.equal(r.body, 'Large', 'value still there');
  assert.equal(r.andere, 'bleibt');
});
