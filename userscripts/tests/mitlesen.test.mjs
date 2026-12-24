// 0.23.0 (Nutzer 24.12.): Mitlesen – Mitglieder aus Antworten, die die Seite ohnehin lädt (Startseite, Benachrichtigung,
//  Like-Liste, Freundschaftsanfragen): ins Gedächtnis und als Quelle für den Opa-Schutz. Aufbau der Antworten wie aufgezeichnet.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const ok = (data) => ({ json: { code: 0, data, msg: '' } });
const ICH = { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], membership: 'basic' };
const U = (uid, nickname, alter, g = 'm') => ({ uid: String(uid), nickname, gender: [g], gender_string: g, age: [alter], avatar: '', geo_location: { city: 'Teststadt' }, is_blurry: false, membership: 'normal' });
const HOOK = 'window.__scPopTest = (x) => { window.__pop = x; };';
const HTML = '<html><head><meta charset="utf-8"></head><body><header><a href="/inbox">Post</a></header><main></main></body></html>';
const GM = { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 }, vaf2_settings: { 'groups.m.ignore': { v: true, src: false }, 'groups.m.visual': { v: true, src: false } } };
const waitFor = async (page, expr, arg, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(expr, arg)) return true; await wait(100); } return false; };
const seite = async (url, antworten) => {
  const api = (path) => { const p = path.replace(/^\/v2-api\//, ''); return p === 'user/session/info' ? ok({ account: ICH }) : antworten[p] ? ok(antworten[p]) : path.startsWith('/v2-api/') ? ok({}) : null; };
  const o = await openPage(browser, { url, html: HTML, gm: GM, api, init: HOOK });
  assert.ok(await waitFor(o.page, () => !!window.__pop && window.__pop.Owner.state === 'ok' && !!(window.__pop.Me.get() || {}).uid), null, 20000);
  // own limits per source: interactions from 60, groups (and with them the start page) from 70, search never
  await o.page.evaluate(() => { const P = window.__pop, s = P.S(); s.expert.sharedLimits = false; s.groups.m.ignore = true;
    for (const k of Object.keys(s.groups.m.src)) s.groups.m.src[k] = [29, 48, 99];
    s.groups.m.src.interaktionen = [29, 48, 60]; s.groups.m.src.gruppen = [29, 48, 70]; P.saveSettings(s); });
  return o;
};
const holen = (page, pfad, body) => page.evaluate(async ([p, b]) => { const r = await fetch('/v2-api/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }); return (await r.json()).code; }, [pfad, body]);
const stand = (page, uids) => page.evaluate(async (ids) => {
  const P = window.__pop, out = {};
  for (const id of ids) { const m = await P.Members.get(id); out[id] = m ? [(m.ages || []).join('/'), Object.keys(m.seen || {}).sort().join(',')] : null; }
  const q = (await P.Queue.list()).map((x) => [x.uid, x.src]).sort((a, b) => a[0].localeCompare(b[0]));
  return { m: out, q };
}, uids);
const gemerkt = (page, uid) => waitFor(page, async (id) => !!(await window.__pop.Members.get(id)), uid);

test('Startseite: wer dort erscheint, wird gemerkt und zählt als Quelle (Grenzen der Gruppen); Opa-Schutz aus: nur merken', async () => {
  const feed = { next: 5, exid: 'x', page: 1, feed_list: [
    { feed_id: 1, feed_type: 'image', creator: U(5001, 'Opa_Alt', 75), likes: { item_type: 25, item_id: 900 }, images: [{ owner: U(5001, 'Opa_Alt', 75), likes: { item_type: 25, item_id: 901 } }] },
    { feed_id: 2, feed_type: 'group', creator: U(5002, 'Mann_65', 65), likes: { item_type: 16, item_id: 902 }, cms_data: { cms_id: 7, creator: U(5003, 'Gruppenopa', 80), preview_image: { owner: U(5003, 'Gruppenopa', 80) } } },
    { feed_id: 3, feed_type: 'image', creator: ICH, likes: { item_type: 25, item_id: 777 }, images: [{ owner: ICH, likes: { item_type: 25, item_id: 778 } }] },
    { feed_id: 4, feed_type: 'feed_box', feed_data: { feed_sub_type: 'riseup', list: { users: [U(5004, 'Kasten_Opa', 78), U(5005, 'Freund_Alt', 79)], remain_count: 0 } } },
    { feed_id: 5, feed_type: 'feed_box', feed_data: { feed_sub_type: 'forum', list: [{ feed_type: 'forum', creator: { nickname: 'anonym' } }] } },
    { feed_id: 6, feed_type: 'image', creator: { uid: 'a1b2c3d4', nickname: 'p******', is_blurry: true, gender: ['m'], age: [80] } },
    { feed_id: 7, feed_type: 'image', creator: U(5007, 'Junge_Frau', 80, 'w') },
  ] };
  const { page, ctx } = await seite('https://www.poppen.de/', { 'feed/homepage': feed });
  await page.evaluate(async () => { await window.__pop.Members.update('5005', (x) => { x.uid = '5005'; x.nick = 'Freund_Alt'; x.g = ['m']; x.ages = [79]; x.auto = { friend: Date.now() }; }); });
  assert.equal(await holen(page, 'feed/homepage?_version=2', { genders: ['m'] }), 0);
  assert.ok(await waitFor(page, async () => (await window.__pop.Queue.list()).length >= 2 && !!(await window.__pop.Members.get('5007'))), 'Mitlesen fertig');
  await wait(400);
  const r = await stand(page, ['5001', '5002', '5003', '5004', '5005', '5007', '1001', 'a1b2c3d4']);
  assert.deepEqual(r.q, [['5001', 'Startseite'], ['5004', 'Startseite']], '75 und 78 liegen über der Gruppen-Grenze 70; 65 nicht; Freund, Frau und der Gruppenbesitzer nicht');
  assert.deepEqual(r.m['5001'], ['75', 'Startseite']); assert.deepEqual(r.m['5002'], ['65', 'Startseite']); assert.deepEqual(r.m['5004'], ['78', 'Startseite']);
  assert.deepEqual(r.m['5003'], ['80', ''], 'Gruppenbesitzer: gemerkt, aber keine Quelle');
  assert.deepEqual(r.m['5007'], ['80', 'Startseite']);
  assert.equal(r.m['a1b2c3d4'], null, 'verschleierte Mitglieder nicht');
  assert.ok(!r.m['1001'] || !/Startseite/.test(r.m['1001'][1]), 'das eigene Konto ist keine Quelle');
  assert.deepEqual(await page.evaluate(() => [...window.__pop.ML_EIGEN].sort()), ['25:777', '25:778'], 'Like-Listen der eigenen Beiträge');
  // Opa-Schutz aus: gemerkt wird weiter, auf die Warteliste kommt niemand
  await page.evaluate(() => { const P = window.__pop, s = P.S(); s.on = false; P.saveSettings(s); });
  await page.evaluate(() => { window.__neu = true; });
  const api2 = await page.evaluate(async () => { const r = await window.__pop.mitlesen('Startseite', [{ uid: '5010', nickname: 'Noch_ein_Opa', gender: ['m'], age: [90] }]); return r; });
  assert.equal(api2, null);
  const r2 = await stand(page, ['5010']);
  assert.deepEqual(r2.m['5010'], ['90', 'Startseite']); assert.equal(r2.q.length, 2);
  await ctx.close();
});

test('Benachrichtigung, Like-Liste, Freundschaftsanfragen: Quelle für den Opa-Schutz mit den Grenzen der Interaktionen', async () => {
  const vorschau = { comment: { comment_id: 9, creator: U(6001, 'Kommentator_65', 65), likes: { item_type: 2, item_id: 9 }, item_type: 'video', item_id: 55, level: 1 },
    item: { media_id: 55, owner: ICH, likes: { item_type: 26, item_id: 55 }, comments: { count: 3, item_id: 55, item_type: 2 } }, creator: ICH, likes: { item_type: 26, item_id: 55 }, actor_usernames: ['Kommentator_65', 'Anderer'], item_type: 'video' };
  const likeVorschau = { comment: { comment_id: 10, creator: U(6002, 'Schreiber_66', 66), likes: { item_type: 2, item_id: 10 }, sub_comment: { creator: ICH, likes: { item_type: 2, item_id: 11 } } },
    item: { owner: U(6003, 'Fremder_Besitzer', 67), likes: { item_type: 26, item_id: 56 } }, creator: U(6003, 'Fremder_Besitzer', 67), actor_usernames: ['Irgendwer'], item_type: 'comment_Video' };
  const { page, ctx } = await seite('https://www.poppen.de/notifications/detail?item_type=video&item_id=55&comment_id=9&type=comment', { 'v2/comment/preview': vorschau, 'v2/like/preview': likeVorschau,
    'v2/like/list': { users: [U(6004, 'Liker_62', 62), U(6005, 'Liker_40', 40)], next: 0, total: 2 }, 'friends/requests/pending/in': { users: [U(6006, 'Anfrage_65', 65), U(6007, 'Anfrage_30', 30)], next_page: 0, total_count: 2 } });
  // comment notification: the commenter is the actor
  await holen(page, 'v2/comment/preview', { item_type: 'video', item_id: 55, comment_id: 9, msg_id: '1:2026', type: 'comment' });
  assert.ok(await gemerkt(page, '6001')); await wait(300);
  // like notification: nobody is the actor (poppen names the likers by name only)
  await holen(page, 'v2/like/preview', { item_type: '2', item_id: 56, comment_id: 10, msg_id: '2:2026', type: 'like' });
  assert.ok(await gemerkt(page, '6003')); await wait(300);
  let r = await stand(page, ['6001', '6002', '6003']);
  assert.deepEqual(r.q, [['6001', 'Benachrichtigungen']], '65 liegt über der Interaktions-Grenze 60');
  assert.deepEqual(r.m['6001'], ['65', 'Benachrichtigungen']); assert.deepEqual(r.m['6002'], ['66', '']); assert.deepEqual(r.m['6003'], ['67', '']);
  assert.deepEqual(await page.evaluate(() => [...window.__pop.ML_EIGEN].sort()), ['26:55', '2:11'].sort(), 'eigener Beitrag und eigener Kommentar');
  // like list of the own video: likes to oneself; of a foreign post: remembered only
  await holen(page, 'v2/like/list', { item_id: 55, item_type: 26, page: 1 });
  assert.ok(await gemerkt(page, '6005')); await wait(300);
  r = await stand(page, ['6004', '6005']);
  assert.deepEqual(r.q, [['6001', 'Benachrichtigungen'], ['6004', 'Likes']]);
  assert.deepEqual(r.m['6004'], ['62', 'Likes']); assert.deepEqual(r.m['6005'], ['40', 'Likes']);
  await page.evaluate(async () => { for (const id of ['6004', '6005']) await window.__pop.Members.update(id, (x) => { delete x.seen; }); const q = await window.__pop.Queue.list(); for (const x of q) if (x.uid === '6004') await window.__pop.Queue.remove('6004'); });
  await holen(page, 'v2/like/list', { item_id: 56, item_type: 26, page: 1 });
  await wait(700);
  r = await stand(page, ['6004']);
  assert.deepEqual(r.q, [['6001', 'Benachrichtigungen']], 'fremder Beitrag: niemand auf die Warteliste'); assert.deepEqual(r.m['6004'], ['62', '']);
  // friend requests
  await holen(page, 'friends/requests/pending/in', { page: 1 });
  assert.ok(await gemerkt(page, '6007')); await wait(300);
  r = await stand(page, ['6006', '6007']);
  assert.deepEqual(r.q, [['6001', 'Benachrichtigungen'], ['6006', 'Freundschaftsanfragen']]);
  assert.deepEqual(r.m['6006'], ['65', 'Freundschaftsanfragen']); assert.deepEqual(r.m['6007'], ['30', 'Freundschaftsanfragen']);
  // the note of a block names the source, and the limits of that source apply when it is read again
  const n = await page.evaluate(() => { const P = window.__pop; const x = { uid: '6006', nick: 'Anfrage_65', g: ['m'], ages: [65] };
    return [P.classify(x, 'Freundschaftsanfragen').ignore, P.classify(x, 'Startseite').ignore, P.classify(Object.assign({}, x, { ages: [75] }), 'Startseite').ignore, P.classify(x, 'Suche').ignore]; });
  assert.deepEqual(n, [true, false, true, false]);
  await ctx.close();
});

test('Benachrichtigung: ein unbekannter Kommentator bekommt Pille und Ring, sobald die Seite seine Daten geladen hat', async () => {
  const NL = 'class="ant-typography ant-typography-link"';
  const vorschau = { comment: { comment_id: 9, creator: U(6101, 'Neu_Hier', 45), likes: { item_type: 2, item_id: 9 } }, item: { owner: ICH, likes: { item_type: 26, item_id: 55 } }, creator: ICH, item_type: 'video' };
  const { page, ctx } = await seite('https://www.poppen.de/notifications/detail?item_type=video&item_id=55&comment_id=9&type=comment', { 'v2/comment/preview': vorschau });
  await page.evaluate((nl) => { document.querySelector('main').innerHTML = `<div><div><h2>Neu_Hier hat einen Kommentar geschrieben</h2></div>
    <div id="kom"><a ${nl} href="/p/neu_hier"><img src="data:," style="width:36px;height:36px;border-radius:50%"></a><div><div><div class="blase"><a ${nl} href="/p/neu_hier"><span class="ant-typography">Neu_Hier</span></a><div><div><div class="ant-typography">Wow</div></div></div></div></div></div></div></div>`; }, NL);
  // drawn first without a known member
  assert.ok(await waitFor(page, () => !!document.querySelector('#kom .blase a[data-sc-ohne]')), 'zuerst ohne Pille');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#kom .sc-notif-pillen, #kom .sc-ring').length), 0);
  await holen(page, 'v2/comment/preview', { item_type: 'video', item_id: 55, comment_id: 9, type: 'comment' });
  assert.ok(await waitFor(page, () => !!document.querySelector('#kom .blase .sc-notif-pillen')), 'Pille nach dem Mitlesen');
  const r = await page.evaluate(() => ({ pille: document.querySelector('#kom .blase .sc-notif-pillen .sc-pille').textContent.trim(), ring: !!document.querySelector('#kom > a.sc-ring, #kom > a .sc-ring'), ohne: document.querySelectorAll('[data-sc-ohne]').length, gruppen: document.querySelectorAll('#kom .sc-notif-pillen').length }));
  assert.deepEqual(r, { pille: '45', ring: true, ohne: 0, gruppen: 1 });
  await ctx.close();
});
