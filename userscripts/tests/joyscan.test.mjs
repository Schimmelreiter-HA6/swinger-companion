// node --test userscripts/tests: JOY+-Hintergrundscan (0.14) – Moppel-Vermessung über die Mitgliedersuche (Schnittstelle)
// und Profilaufrufe nur für neue oder veraltete Konten; Bedarf; Sperre des Sichtbar-Schalters
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const HOOK = 'window.__scJoyTest = (x) => { window.__joy = x; }; window.__scTest = (SC) => { window.__SC = SC; };';
const JOY_HTML = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
const waitFor = async (page, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(expr)) return true; await wait(100); } return false; };
const VM = { filter: { base_filter: { country: 'de', province: 'denw', area: 'de00x', zip: '', city: 'Teststadt', lat: null, lon: null, geo_option_id: null, distance: 0, seeking_for_m: true, seeking_for_w: true, seeking_for_p: true }, advanced_filter: { bmi: 0 } }, setup: { user_home: { country: 'de', province: 'denw', area: 'de00x', zip: '52000', city: 'Heimatstadt', lat: 50.7, lon: 6.1, geo_option_id: 'x-1' } } };
const sed = (g, alter, h, w) => `<div class="profile-sed-card"><div class="profile-sed-card__upper-info"><span>${alter} Jahre <j-gender-icon universal-gender="${g}"></j-gender-icon></span></div>
  <div class="profile-sed-card__property"><div class="profile-sed-card__headline">Größe</div><div class="profile-sed-card__content">${h} cm</div></div>
  <div class="profile-sed-card__property"><div class="profile-sed-card__headline">Gewicht</div><div class="profile-sed-card__content">${w} kg</div></div></div>`;

test('JOY+: Moppel-Kandidaten ohne Profilbesuch, vermessen nur Neue, Tatsache und Einstufung im Gedächtnis', async () => {
  const anfragen = [];
  const api = (path, req) => {
    if (path === '/webauth/access_token') return { json: { status_code: 200, content: { access_token: 'tok' } } };
    if (path === '/member/') return { contentType: 'text/html', body: `<html><body><div data-member-search-view-model='${JSON.stringify(VM)}'></div></body></html>` };
    if (req.url.startsWith('https://apiv2.joyclub.com/members')) {
      anfragen.push(req.query);
      const items = req.query.seeking_for_w ? [{ user_id: 101, user_name: 'Frau101', universal_gender: 2, age: 40 }, { user_id: 105, user_name: 'Trans105', universal_gender: 7, age: 30 }]
        : [{ user_id: 202, user_name: 'Paar202', universal_gender: 3, age: 45, age2: 47 }];
      return { json: { items, total_item_count: items.length, next_page: null } };
    }
    if (path === '/profile/get_urls') return { json: { status_code: 200, content: { profile_urls: [{ user_id: 101, profile_url: 'https://www.joyclub.de/profile/101.frau101.html' }, { user_id: 202, profile_url: 'https://www.joyclub.de/profile/202.paar202.html' }] } } };
    // 0.15: Steckbrief aus GraphQL (das HTML des Profils hat ihn nicht mehr)
    if (req.url.startsWith('https://apiv2.joyclub.com/graph') && req.body && req.body.operationName === 'scSedCard') {
      const id = req.body.variables.userId;
      const pp = id === 101 ? { individualProperties: { height: 165, weight: 130 }, individualPropertiesPartner: null } : { individualProperties: { height: 170, weight: 72 }, individualPropertiesPartner: { height: 180, weight: 120 } };
      return { json: { data: { profileDescription: { byUserId: { __typename: 'ProfileDescription', properties: Object.assign({ __typename: 'UserProperties' }, pp) } } } } };
    }
    if (path === '/profile/101.frau101.html') return { contentType: 'text/html', body: '<html><body>ohne Steckbrief</body></html>' };
    if (path === '/profile/202.paar202.html') return { contentType: 'text/html', body: `<html><body>${sed(2, 45, 170, 72)}${sed(1, 47, 180, 120)}</body></html>` };
    return null;
  };
  const jetzt = Date.now();
  // Konto 202 wurde vor zwei Tagen von einem anderen Exemplar vermessen → kein Profilaufruf
  const gm = {
    vaf2_settings: { 'moppel.on': { v: true, src: false } }, jaf_own_type: 'Mann',
    sc_f3_units: {
      'f3/ich/i:a': { ts: 1, by: 't', v: true }, 'f3/ich/i:a/konten': { ts: 1, by: 't', v: ['joyclub:9000'] },
      'f3/konto/joyclub:202': { ts: 1, by: 't', v: true }, 'f3/konto/joyclub:202/pf': { ts: 1, by: 't', v: 'joyclub' },
      'f3/konto/joyclub:202/fig': { ts: 1, by: 't', v: { at: jetzt - 2 * 864e5, p: [{ h: 170, w: 72, g: 'w' }, { h: 180, w: 120, g: 'm' }] } },
    },
    sc_f3_v: 1,
  };
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api, gm, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__joy && !!window.__SC), 'Testhaken');
  const r = await page.evaluate(async () => {
    const tief = [];
    const ctx = { ich: 'i:a', stop: () => false, tief: async (l, f) => { for (const x of l) { tief.push(x.uid); await f(x); } } };
    const bedarf = window.__joy.joyBedarf();
    const erg = await window.__joy.joyMoppelScan(ctx);
    const V = window.__SC.F3.view();
    return { bedarf, erg, tief, fig101: V.konto['joyclub:101'] && V.konto['joyclub:101'].fig.p, nick101: V.konto['joyclub:101'] && V.konto['joyclub:101'].nick,
      stufen: Object.fromEntries(Object.entries(V.ich['i:a'].moppel || {}).map(([k, v]) => [k, [v.s, v.bmi]])) };
  });
  assert.deepEqual(r.bedarf, ['Vermessen']);
  assert.deepEqual(await page.evaluate(() => window.__joy.comboOrder().slice(-2)), ['Suche', 'Moppel'], 'Moppel vermessen auch im sichtbaren Scan');
  assert.deepEqual(r.erg, { kandidaten: 2, vermessen: 1 }, 'nur Frau und Paar (Trans aussortiert)');
  assert.deepEqual(r.tief, ['101'], 'nur das neue Konto wird aufgerufen');
  assert.deepEqual(r.fig101, [{ h: 165, w: 130, g: 'w' }]);
  assert.equal(r.nick101, 'Frau101');
  assert.deepEqual(r.stufen, { 'joyclub:202': [0, 24.9], 'joyclub:101': [3, 47.8] }, 'als Mann zählt beim Paar die Frau');
  assert.equal(calls.filter((c) => c.path === '/profile/202.paar202.html').length, 0);
  assert.equal(calls.filter((c) => /^\/profile\/\d+\./.test(c.path)).length, 0, '0.15: kein Profilaufruf mehr – der Steckbrief kommt aus GraphQL');
  // Suche: 150 km, Figur „Eher etwas mehr“, nur das gesuchte Geschlecht, Ort aus der Mitgliedersuche
  assert.equal(anfragen.length, 2);
  // 0.15: Umkreis um den eigenen Wohnort (setup.user_home), nicht um den gespeicherten Suchfilter
  for (const q of anfragen) { assert.equal(q.distance, '150'); assert.equal(q.bmi, '3'); assert.equal(q.city, 'Heimatstadt'); assert.equal(q.zip, '52000'); assert.equal(q.geo_option_id, 'x-1'); assert.equal(q.age_min, '18'); }
  // 0.14.16: age_max höchstens 70; bei 70 und darüber weglassen
  for (const q of anfragen) assert.ok(!('age_max' in q) || Number(q.age_max) < 70, JSON.stringify(q));
  assert.ok(anfragen[0].seeking_for_w && !anfragen[0].seeking_for_m && !anfragen[0].seeking_for_p);
  assert.ok(anfragen[1].seeking_for_p);
  await ctx.close();
});

test('JOY+: während des Hintergrundscans ist der Sichtbar-Schalter gesperrt', async () => {
  const html = '<html><head></head><body data-session-user-id="9000"><main><form id="f_user_profile_online_save"><select name="user_online_type"><option value="1">sichtbar</option><option value="3" selected>unsichtbar</option></select><button type="submit">Speichern</button></form></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/edit/invisible/', html, api: () => null, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__joy && !!window.__SC));
  const r = await page.evaluate(async () => {
    window.__SC.Scans.sperre('joyclub', true);
    window.__joy.sichtSperreZeigen();
    const an = { sel: document.querySelector('select').disabled, hinweis: !!document.querySelector('.jaf-sicht-sperre') };
    window.__SC.Scans.sperre('joyclub', false);
    window.__joy.sichtSperreZeigen();
    return { an, aus: { sel: document.querySelector('select').disabled, hinweis: !!document.querySelector('.jaf-sicht-sperre') } };
  });
  assert.deepEqual(r.an, { sel: true, hinweis: true });
  assert.deepEqual(r.aus, { sel: false, hinweis: false });
  await ctx.close();
});

test('0.18: Quallen-Seite auf Basis der Mitgliedersuche – Figur fest „eher etwas mehr“, Nachfilter, normale Suche unberührt', async () => {
  const anfragen = [];
  const api = (path, req) => {
    if (req.url.startsWith('https://apiv2.joyclub.com/members')) { anfragen.push(req.url); return { json: { items: [], next_page: null } }; }
    return null;
  };
  const karte = (id, a) => `<a class="member_search_result_link" href="https://www.joyclub.de/profile/${id}.n${id}.html"><j-member-card universal-gender="2" user-name="N${id}" age="${a}"></j-member-card></a>`;
  const html = '<html><head></head><body data-session-user-id="9000"><main><div class="member_search_header"><h1>Mitglieder</h1><div class="page_header_info"></div><div class="member_search_header_buttons"><div data-e2e="search-filter-button">F</div><j-control-button data-e2e="search-name-button">N</j-control-button></div></div><div><div class="member_search_list" style="display:grid">' + karte(401, 40) + karte(402, 41) + '</div></div></main></body></html>';
  // 402 ist vermessen und kein Moppel (s 0) → auf der Quallen-Seite ausgeblendet; 401 unbekannt → bleibt
  const gm = { sc_f3_v: 1, sc_f3_units: { 'f3/ich/i:a': { ts: 1, by: 't', v: true }, 'f3/ich/i:a/konten': { ts: 1, by: 't', v: ['joyclub:9000'] } }, jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/member/#sc-quallen', html, api, gm, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__joy && !!document.getElementById('sc-qu-kopf')), 'Überschrift der Quallen-Seite');
  const dbg = await page.evaluate(() => { const ich = window.__SC.FL.ichFuer('joyclub'); return { ich, m: ich && JSON.stringify(((window.__SC.F3.view().ich[ich] || {}).moppel || {})) }; });
  await page.evaluate((ich) => { window.__SC.F3.aendern([{ unit: `f3/ich/${ich}/moppel/joyclub:402`, value: { s: 0, bmi: 22, at: Date.now() } }], 'Test'); }, dbg.ich);
  const filt = await waitFor(page, () => getComputedStyle(document.querySelector('a[href*="402."]')).display === 'none');
  const dbg2 = await page.evaluate(() => ({ m: JSON.stringify(((window.__SC.F3.view().ich['i:a'] || {}).moppel || {})), hash: location.hash, kid: window.__SC.FL.kontoId('joyclub', '402') }));
  assert.ok(filt, 'vermessen, kein Moppel → ausgeblendet ' + JSON.stringify(dbg2));
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector('a[href*="401."]')).display), 'none', 'unbekannt bleibt');
  await page.evaluate(() => fetch('https://apiv2.joyclub.com/members?age_min=18&bmi=0').catch(() => {}));
  await page.waitForTimeout(300);
  assert.ok(anfragen.length && anfragen.every((u) => new URL(u).searchParams.get('bmi') === '3'), 'Figur fest „eher etwas mehr“: ' + anfragen.join(' '));
  // test10 L1: JOYclub setzt beim Nachladen „#infiniteScroll“ – die Quallen-Seite bleibt an
  await page.evaluate(() => history.replaceState(null, '', '/member/#infiniteScroll'));
  anfragen.length = 0;
  await page.evaluate(() => fetch('https://apiv2.joyclub.com/members?age_min=18&bmi=0').catch(() => {}));
  await page.waitForTimeout(300);
  assert.equal(new URL(anfragen[0]).searchParams.get('bmi'), '3', 'nach #infiniteScroll weiter „eher etwas mehr“');
  assert.ok(await page.evaluate(() => !!document.getElementById('sc-qu-kopf') && document.querySelectorAll('#sc-qu-sort button').length === 3), 'test10 L3: Kopf mit Sortierpillen');
  // Abnahme A3/A4 (13.12.): JOYclubs Überschrift wird zur Quallen-Liste, kein Scan-Knopf, keine zweite Überschrift, kein Erklärtext
  await page.waitForTimeout(1700);
  const kopf = await page.evaluate(() => ({ h1: document.querySelector('.member_search_header > h1').textContent, scan: !!document.querySelector('.jaf-ms-btn'), text: document.getElementById('sc-qu-kopf').textContent }));
  assert.match(kopf.h1, /-Liste$/, 'Überschrift ersetzt: ' + kopf.h1);
  assert.equal(kopf.scan, false, 'kein Scan-Knopf auf der Quallen-Seite');
  assert.equal(kopf.text, 'SucheBMIA–Z', 'nur Sortierpillen, kein Erklärtext');
  assert.ok(await waitFor(page, () => getComputedStyle(document.querySelector('.member_search_header > .page_header_info')).display === 'none'), 'Abnahme Runde 2 A5: keine Kopf-Angaben (blockierte Omas) neben der Überschrift');
  // normale Suche: frisch geladene Mitgliedersuche ohne Hash (JOYclubs Menü „Mitglieder“) → unberührt
  await page.goto('https://www.joyclub.de/member/');
  assert.ok(await waitFor(page, () => !!window.__joy), 'neu geladen');
  anfragen.length = 0;
  await page.evaluate(() => fetch('https://apiv2.joyclub.com/members?age_min=18&bmi=0').catch(() => {}));
  await page.waitForTimeout(300);
  assert.equal(new URL(anfragen[0]).searchParams.get('bmi'), '0', 'normale Suche unverändert');
  assert.equal(await page.evaluate(() => !!document.getElementById('sc-qu-kopf')), false);
  assert.equal(await page.evaluate(() => document.querySelector('.member_search_header > h1').textContent), 'Mitglieder', 'normale Suche: Überschrift bleibt');
  await ctx.close();
  // normale Suche frisch: Scan-Knopf neben Filter und Suche (nach einem Seitenwechsel im selben Testkontext laufen die
  //  Intervalle des Skripts nicht – Eigenheit des Prüfstands, im Browser kein Thema)
  const n = await openPage(browser, { url: 'https://www.joyclub.de/member/', html, api, gm, init: HOOK });
  assert.ok(await waitFor(n.page, () => !!document.querySelector('.jaf-ms-btn')), 'normale Suche: Scan-Knopf da');
  await n.ctx.close();

});

// 0.18 (13.12.): JOYclubs Sperrseite „Ungewöhnlicher Zugriff erkannt“ – alle Abrufe pausieren (für alle Tabs gemerkt)
test('0.18: Sperrseite „Ungewöhnlicher Zugriff“ setzt eine Pause von etwa einer Stunde, auch angemeldet', async () => {
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><main><h1>Ungewöhnlicher Zugriff erkannt</h1><h2>Diese Seite ist temporär gesperrt</h2><p>Diese Seite ist im Moment nicht verfügbar. Der Zugriff wurde vorübergehend eingeschränkt.</p></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/member/', html, api: () => null, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } }, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__SC && !!window.__SC.gm('jaf_gate', null)), 'Pause gespeichert');
  const g = await page.evaluate(() => window.__SC.gm('jaf_gate', null));
  assert.equal(g.sperre, true);
  const min = (g.until - Date.now()) / 60000;
  assert.ok(min > 50 && min <= 61, 'etwa eine Stunde: ' + min);
  await ctx.close();
});

// 0.18 (Framework 37): Der alte Gruppen-Opa-Scan ist entfallen; der Knopf auf /groups/ öffnet den JOY+-Scan,
// ein gemerkter alter Lauf wird beendet und nichts navigiert.
test('JOYclub /groups/: Knopf öffnet den JOY+-Scan, alter Opa-Lauf wird beendet', async () => {
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><main><div class="leiste" style="display:flex;width:300px"><j-control-button class="group-filter-button" style="display:block;width:140px;flex-shrink:0">Kategorien</j-control-button><j-control-button class="group-filter-button" style="display:block;width:140px;flex-shrink:0">Regionen</j-control-button></div></main></body></html>';
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_opa: { running: true, phase: 'members', ts: Date.now(), groups: [{ key: 'g1', name: 'G' }], gi: 0 } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/groups/', html, api: () => null, gm, init: HOOK });
  assert.ok(await waitFor(page, () => !!document.querySelector('.jaf-opa-btn')), 'Knopf fehlt');
  await wait(500);
  assert.equal(page.url(), 'https://www.joyclub.de/groups/');
  assert.equal(await page.evaluate(() => document.querySelector('.jaf-opa-btn').previousElementSibling.textContent), 'Regionen');
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.leiste'); return r.scrollWidth <= r.clientWidth; }), 'Filterzeile zu breit');
  await page.evaluate(() => document.querySelector('.jaf-opa-btn').click());
  assert.ok(await waitFor(page, () => /JOY\S*-Scan starten/.test(document.body.innerText)), 'Scan-Dialog fehlt');
  assert.ok(await page.evaluate(() => /Gruppen/.test(document.body.innerText)));
  await ctx.close();
});

// 0.18 (test118, App-Chat 15.12.): Aufbau der Einstellungen blockierte bei 105.000 Gedächtnis-Einträgen 4–6 Minuten –
//  jede Frage an die automatische Whitelist las sie ganz neu und durchsuchte sie. Jetzt: einmal je Task, nach Kennung geordnet.
test('JOYclub: Einstellungen mit großem Gedächtnis und langer automatischer Whitelist bauen zügig auf', async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_whitelist: {}, vaf2_settings: { 'groups.m.ignore': { v: true, src: false } } };
  for (let i = 0; i < 3000; i++) gm.jaf_whitelist['wl' + i] = { name: 'WL' + i, url: `https://www.joyclub.de/profile/${500000 + i}.wl${i}.html`, id: String(500000 + i), reasons: ['Freund'], modGroups: [] };
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><div class="navigation_title_bar_title"></div><div id="c"></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/edit/account/#opa-schutz', html, gm, api: () => null,
    init: 'window.__scTest = (SC) => { window.__SC = SC; }; window.__scJoyTest = (x) => { window.__joy = x; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__joy.memReady() && document.querySelectorAll('#c > .h2').length > 3)), 'Einstellungen da');
  await page.evaluate(() => { const m = {}; for (let i = 0; i < 20000; i++) m[`/profile/${100000 + i}.m${i}.html`] = { name: 'M' + i, type: 'Mann', ages: [40 + (i % 50)], src: 'Suche' };
    window.__joy.bigSet('jaf_mem', m, true); });
  const ms = await page.evaluate(() => { const t0 = performance.now(); window.__joy.renderSettingsSicher(); return performance.now() - t0; });
  const t = await page.evaluate(() => (document.querySelector('.jaf-i-new') || {}).title);
  assert.match(t, /kommen dazu: [1-9]/, 'Vorschau aus dem Gedächtnis berechnet: ' + t);
  assert.ok(ms < 8000, 'Aufbau dauerte ' + Math.round(ms) + ' ms');
  await ctx.close();
});

// 0.18 (test118, App-Chat 15.12.): JOYclubs Handy-Ansicht machte aus den Zellen Kacheln in Inhaltsbreite (nachgestellt)
test('JOYclub: Einstellungen am Handy – Beschriftung und Wert über die volle Breite, Gruppen-Raster passt in die Breite', async () => {
  const html = '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>table th, table td{display:inline-block;width:auto;word-break:break-all} table, tbody, tr{display:block}</style></head><body data-session-user-id="9000"><div class="navigation_title_bar_title"></div><div id="c"></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/edit/account/#opa-schutz', html, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, vaf2_settings: { 'groups.m.visual': { v: true, src: false } } }, api: () => null });
  await page.setViewportSize({ width: 411, height: 900 });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && !(await page.evaluate(() => document.querySelectorAll('#c > .h2').length > 3))) await wait(200);
  const r = await page.evaluate(() => { const c = document.getElementById('c').getBoundingClientRect().width;
    const th = [...document.querySelectorAll('#c table.table_row_xs > tbody > tr > th.td_fh')].filter((x) => x.offsetParent).map((x) => Math.round(x.getBoundingClientRect().width / c * 100));
    const cr = document.getElementById('c').getBoundingClientRect().right;
    const tabs = [...document.querySelectorAll('#c table.jaf-src')].filter((x) => x.offsetParent);
    const src = tabs.map((x) => Math.round(x.getBoundingClientRect().width / c * 100));
    const raus = tabs.flatMap((x) => [...x.querySelectorAll('td, th, .jaf-tg, input')]).filter((e) => e.offsetParent && e.getBoundingClientRect().right > cr + 1).length;
    const ueber = [...document.querySelectorAll('#c table.jaf-src .jaf-tg')].filter((t) => t.offsetParent).filter((t) => { const i = t.querySelector('i').getBoundingClientRect(), sp = t.querySelector('span').getBoundingClientRect(); return i.width < 30 || (sp.left < i.right - 1 && sp.top < i.bottom - 1); }).length;
    return { th: Math.min(...th), src, raus, ueber }; });
  assert.ok(r.th >= 90, 'Beschriftung ' + r.th + ' % breit');
  assert.ok(r.src.length && r.src.every((w) => w >= 90), JSON.stringify(r.src));
  assert.equal(r.raus, 0, 'nichts ragt rechts heraus');
  assert.equal(r.ueber, 0, 'Schaltertext liegt nicht über dem Schalter');
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): Einstellungen in der gemeinsamen Reihenfolge des Kerns
test('JOYclub: Einstellungen in der gemeinsamen Reihenfolge', async () => {
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><div class="navigation_title_bar_title"></div><div id="c"></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/edit/account/#opa-schutz', html, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } }, api: () => null,
    init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && !(await page.evaluate(() => document.querySelectorAll('#c > .h2').length > 3))) await wait(200);
  const r = await page.evaluate(() => ({ titel: [...document.querySelectorAll('#c > .h2')].map((h) => (h.querySelector('h2') || h).textContent.trim()), R: window.__SC.Einstellungen.REIHENFOLGE.map(([, t]) => t) }));
  const haupt = r.titel.filter((t) => !['Männer', 'Frauen', 'Paare'].includes(t));
  const rang = (t) => r.R.indexOf(t);
  const EX = ['Home Assistant', 'Anzeige', 'Abgleich mit den anderen Seiten', 'Kontobindung', 'Prüflauf', 'Betrieb', 'API-Rekorder'];
  const raenge = haupt.filter((t) => !EX.includes(t)).map(rang);
  const exR = haupt.filter((t) => EX.includes(t)).map(rang);
  assert.deepEqual(exR, [...exR].sort((a, b) => a - b), 'Experten unter sich geordnet');
  if (exR.length) assert.ok(haupt.indexOf(haupt.find((t) => EX.includes(t))) > haupt.indexOf(haupt.filter((t) => !EX.includes(t)).pop()), 'Experten am Ende');
  assert.ok(raenge.length > 5 && raenge.every((x) => x >= 0), haupt.join(' | '));
  assert.deepEqual(raenge, [...raenge].sort((a, b) => a - b), haupt.join(' | '));
  assert.ok(!haupt.includes('Allgemein'), haupt.join(' | '));
  // Nutzer 14.12.: Scans und Whitelist in einem Abschnitt, ohne Erklärtexte (außer Stand des Hintergrundscans)
  assert.ok(haupt.includes('Scans & Whitelist') && !haupt.includes('Scans') && !haupt.includes('Whitelist'), haupt.join(' | '));
  const sw = await page.evaluate(() => { const h = [...document.querySelectorAll('#c > .h2')].find((x) => x.textContent.trim() === 'Scans & Whitelist'); const tb = h.nextElementSibling;
    return [...tb.querySelectorAll('tr')].map((tr) => ({ l: tr.querySelector('th').firstChild.textContent.trim(), d: !!tr.querySelector('.jaf-desc') })); });
  // Nutzer 14.12. 16:47: Whitelist(en), Warteliste, Scan-Einstellungen
  { const L = sw.map((x) => x.l), wi = L.findIndex((l) => /Whitelist/.test(l)), wa = L.findIndex((l) => /^Warteliste/.test(l)), hs = L.findIndex((l) => /^Hintergrundscan/.test(l));
    assert.ok(wi === 0 && wa > wi && hs > wa, JSON.stringify(L)); }
  assert.ok(sw.some((x) => x.l === 'Automatische Whitelist') && sw.some((x) => x.l === 'Whitelist'), JSON.stringify(sw));
  assert.ok(sw.every((x) => ['Hintergrundscan', 'Rangfolge der Quellen', 'Limit'].includes(x.l) || !x.d), JSON.stringify(sw));
  // Nutzer 14.12. 17:35: Rangfolge der Quellen und Limit (nur JOYclub) am Ende von „Scans & Whitelist“, keine eigene Ignorierliste-Überschrift
  { const L = sw.map((x) => x.l); assert.deepEqual(L.slice(-2), ['Rangfolge der Quellen', 'Limit'], JSON.stringify(L)); }
  // Framework 57: Kontobindung und Betrieb aus dem Kern; Übergeben fragt nach und zeichnet „Übergabe“ mit „Zurücknehmen“
  { const zeilen = (t) => page.evaluate((t) => { const h = [...document.querySelectorAll('#c > .h2')].find((x) => x.textContent.trim() === t); return h ? [...h.nextElementSibling.querySelectorAll('tr')].map((tr) => tr.querySelector('th').firstChild.textContent.trim() + ': ' + tr.querySelector('td').innerText.replace(/\s+/g, ' ').trim()) : null; }, t);
    assert.deepEqual(await zeilen('Betrieb'), ['Lauf zurücksetzen: Zurücksetzen']);
    const kb = await zeilen('Kontobindung');
    assert.match(kb[0], /^Daten gehören zu: Ich, seit /); assert.equal(kb[1], 'Daten an anderes Konto übergeben: Übergeben …');
    page.once('dialog', (d) => d.accept());
    await page.evaluate(() => { const b = [...document.querySelectorAll('#c j-button, #c button')].find((x) => x.textContent.trim() === 'Übergeben …'); b.click(); });
    const t1 = Date.now(); let kb2 = null;
    while (Date.now() - t1 < 5000) { kb2 = await zeilen('Kontobindung'); if (kb2 && /^Übergabe: läuft bis .*Zurücknehmen$/.test(kb2[1] || '')) break; await wait(100); }
    assert.match(kb2[1], /^Übergabe: läuft bis .*Zurücknehmen$/); }
  // Nutzer 14.12. 19:5x: Ignorierliste wie auf xHamster (Ignoriert, Vorgemerkt, „Ignorierliste abgleichen“)
  assert.ok(haupt.includes('Ignorierliste'), haupt.join(' | '));
  { const ig = await page.evaluate(() => { const h = [...document.querySelectorAll('#c > .h2')].find((x) => x.textContent.trim() === 'Ignorierliste'); return h.nextElementSibling.innerText; });
    assert.ok(/Ignoriert/.test(ig) && /Vorgemerkt/.test(ig) && /Ignorierliste abgleichen/.test(ig), ig); }
  // Erklärtexte weg
  const txt = await page.evaluate(() => document.getElementById('c').innerText);
  for (const t of ['1000er-Grenze', 'nichts wird automatisch gesperrt', 'einzeln eingeklappt', 'erledigt der Hintergrundscan', 'Blendet die höchste Altersstufe aus']) assert.ok(!txt.includes(t), t);
  await ctx.close();
});

// Nutzer 14.12.: die Häkchen „Profiltypen“ einer Gruppe ließen sich nicht ändern
test('JOYclub: Profiltypen-Häkchen lassen sich umschalten', async () => {
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><div class="navigation_title_bar_title"></div><div id="c"></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/edit/account/#opa-schutz', html, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } }, api: () => null });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && !(await page.evaluate(() => document.querySelectorAll('#c > .h2').length > 3))) await wait(200);
  // jedes Häkchen jeder Gruppe (Männer, Frauen, Paare): Klick schaltet um, zweiter Klick zurück
  const alle = await page.evaluate(() => [...document.querySelectorAll('label.jaf-cb')].filter((l) => !l.querySelector('input').disabled && /Paar|Trans|Non-binary|Mehrere/.test(l.textContent)).length);
  assert.ok(alle >= 6, 'Häkchen gefunden: ' + alle);
  const fehler = [];
  for (let i = 0; i < alle; i++) {
    const r = await page.evaluate(async (i) => {
      const l = () => [...document.querySelectorAll('label.jaf-cb')].filter((x) => !x.querySelector('input').disabled && /Paar|Trans|Non-binary|Mehrere/.test(x.textContent))[i];
      const name = l().textContent.trim(), grp = (l().closest('table') && l().closest('table').previousElementSibling ? l().closest('table').previousElementSibling.textContent.trim() : '?');
      const vor = l().querySelector('input').checked;
      l().click(); await new Promise((r) => setTimeout(r, 300));
      const nach = l().querySelector('input').checked;
      return { name, grp, vor, nach };
    }, i);
    if (r.nach === r.vor) fehler.push(`${r.grp}/${r.name}`);
  }
  assert.deepEqual(fehler, [], 'nicht umschaltbar');
  await ctx.close();
});

// Nutzer 14.12.: „Experten-Einstellungen“ klappen auf JOYclub nicht auf
test('JOYclub: Experten-Einstellungen klappen auf und zu', async () => {
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><div class="navigation_title_bar_title"></div><div id="c"></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/edit/account/#opa-schutz', html, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } }, api: () => null });
  const t0 = Date.now();
  while (Date.now() - t0 < 15000 && !(await page.evaluate(() => !!document.querySelector('.jaf-exp-toggle')))) await wait(200);
  const sichtbar = () => page.evaluate(() => [...document.querySelectorAll('#c > [data-sc-experte]')].filter((n) => n.style.display !== 'none' && n.classList.contains('h2')).map((n) => n.textContent.trim()));
  const zu = await sichtbar();
  await page.evaluate(() => document.querySelector('.jaf-exp-toggle').click());
  await wait(800);
  const auf = await sichtbar();
  const pfeil = await page.evaluate(() => document.querySelector('.jaf-exp-toggle').textContent.trim()[0]);
  assert.deepEqual(zu, []);
  assert.deepEqual(auf, ['Home Assistant', 'Anzeige', 'Kontobindung', 'Betrieb'], 'aufgeklappt');
  assert.equal(pfeil, '▾');
  await ctx.close();
});

// 0.19 (dev3): JOYclub-Profilinfos (jaf_pi_<id>) im Gedächtnis des Kerns; alter Stand übernommen und liegen gelassen
test('JOY+ 0.19: Profilinfos ziehen ins Gedächtnis um, Neues landet dort', async () => {
  const gm = { jaf_pi_111: { nick: 'Alt1', nicks: [], type: 'Mann', ages: [70], ts: 5 }, jaf_pi_222: { nick: 'Alt2', nicks: [], type: 'Frau', ages: [30], ts: 6 } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: () => null, gm, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__joy), 'gestartet');
  const r = await page.evaluate(async () => { const J = window.__joy; await J.piLaden;
    const vorher = [J.piGet('111') && J.piGet('111').nick, J.piGet('222') && J.piGet('222').ages[0]];
    J.piNote([{ id: '333', name: 'Neu3', type: 'Paar', ages: [40, 41] }], false, false); await J.PI_MEM.flush();
    const ids = []; await J.PI_MEM.each((x) => ids.push(x.uid + ':' + x.nick));
    const b = J.fullBackup ? J.fullBackup() : null;
    return { vorher, ids: ids.sort(), neu: J.piGet('333') && J.piGet('333').nick, sicherung: b ? Object.keys(b.data).filter((k) => /^jaf_pi_\d+$/.test(k)).sort() : null };
  });
  await ctx.close();
  assert.deepEqual(r.vorher, ['Alt1', 30]);
  assert.deepEqual(r.ids, ['111:Alt1', '222:Alt2', '333:Neu3']);
  assert.equal(r.neu, 'Neu3');
  assert.deepEqual(r.sicherung, ['jaf_pi_111', 'jaf_pi_222', 'jaf_pi_333'], 'Sicherung enthält den aktuellen Stand aus dem Gedächtnis');
});

// 0.19 (dev25, offene Frage 15): kein Spiegel der Listen mehr; was dev6–dev24 geschrieben haben, wird einmal gelöscht
test('JOY+ 0.19: Listen-Spiegel entfernt, Altbestand aufgeräumt', async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_mit_v1: { n: 5, ts: 1 }, jaf_mit_dbk: 'x', 'jaf_mit_j|1': 'y', jaf_log: 'bleibt' };
  const { page, ctx, store } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: () => null, gm, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__joy), 'JOY+ gestartet');
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !store.jaf_mit_weg) await wait(100);
  const r = await page.evaluate(() => ({ spiegel: window.__joy.LISTEN_SPIEGEL, mem: window.__joy.LISTEN_MEM, start: window.__joy.spiegelStart() }));
  await ctx.close();
  assert.deepEqual(r, { spiegel: null, mem: null, start: null });
  assert.ok(store.jaf_mit_weg, 'aufgeräumt vermerkt');
  assert.deepEqual(Object.keys(store).filter((k) => /^jaf_mit_(?!weg)/.test(k)), [], 'Merker gelöscht');
});

// 0.21 (step E): single jaf_pi_<id> keys removed once jaf-pi holds them
test('JOY+ 0.21: old jaf_pi_<id> keys removed after takeover', async () => {
  const gm = { jaf_pi_111: { nick: 'Alt1', nicks: [], type: 'Mann', ages: [70], ts: 5 } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: () => null, gm, init: HOOK });
  assert.ok(await waitFor(page, () => !!window.__joy), 'gestartet');
  const r = await page.evaluate(async () => { const J = window.__joy; await J.piLaden;
    return { keys: GM_listValues().filter((k) => /^jaf_pi_\d+$/.test(k)), nick: J.piGet('111') && J.piGet('111').nick }; });
  await ctx.close();
  assert.deepEqual(r.keys, []);
  assert.equal(r.nick, 'Alt1');
});
