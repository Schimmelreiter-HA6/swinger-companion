// node --test userscripts/tests: Poppen-Suchscan (Nutzer 12.12.): Poppen liefert keine Ignorierten – nach einem ersten
// vollständigen Lauf Jahr für Jahr genügen Zehnerspannen; nach gesenkter Grenze die neuen Jahre wieder einzeln
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser, page, ctx;
before(async () => {
  browser = await launch();
  const ok = (data) => ({ json: { code: 0, data, msg: '' } });
  const api = (path) => (path === '/v2-api/user/session/info' ? ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], membership: 'basic' } }) : path.startsWith('/v2-api/') ? ok({}) : null);
  ({ page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: '<html><head></head><body><main></main></body></html>', api,
    gm: { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 } }, init: 'window.__scPopTest = (x) => { window.__pop = x; }; window.__scTest = (SC) => { window.__SC = SC; };' }));
  for (let i = 0; i < 80 && !(await page.evaluate(() => !!(window.__pop && window.__SC))); i++) await wait(100);
});
after(async () => { await ctx.close(); await browser.close(); });

test('Erster Lauf Jahr für Jahr, danach Zehnerspannen, gesenkte Grenze einzeln nachholen', async () => {
  const r = await page.evaluate(() => {
    const f = window.__pop.suchSchritte;
    return { erst: f({ from: 97 }), spaeter: f({ from: 50 }, 50), gesenkt: f({ from: 47 }, 50), krumm: f({ from: 55 }, 50), adapter: window.__SC.Plattform.holen('poppen').suche };
  });
  assert.deepEqual(r.erst, [[99, 99], [98, 98], [97, 97]]);
  assert.deepEqual(r.spaeter, [[90, 99], [80, 89], [70, 79], [60, 69], [50, 59]]);
  assert.deepEqual(r.gesenkt, [[90, 99], [80, 89], [70, 79], [60, 69], [50, 59], [49, 49], [48, 48], [47, 47]]);
  assert.deepEqual(r.krumm, [[90, 99], [80, 89], [70, 79], [60, 69], [55, 59]]);
  assert.equal(r.adapter.zeigtIgnorierte, false);
});

test('Poppen-Warteliste über den Kern-Lauf: blockiert mit Notiz, überspringt Freunde und Junge, Fehler bleiben mit Versuch', async () => {
  const b2 = await launch();
  const calls = [];
  const ok = (data) => ({ json: { code: 0, data, msg: '' } });
  const api = (path, req) => {
    if (!path.startsWith('/v2-api/')) return null;
    const p = path.slice(8);
    if (p === 'user/session/info') return ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], membership: 'basic' } });
    if (p === 'messenger/p2p/profile/display') { const n = req.body.nickname; return ok(n === 'Freund' ? { friend_status: 'friend' } : { friend_status: 'none', age: n === 'Jung' ? [30] : [70] }); }
    if (p === 'ignore/add') { calls.push(['add', req.body.uid]); if (req.body.uid === '77') return { status: 500, json: { code: 1, msg: 'kaputt' } }; return ok({}); }
    if (p === 'ignore/comment/add') { calls.push(['note', req.body.igrid]); return ok({}); }
    return ok({});
  };
  const gm = { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 }, vaf2_settings: { 'groups.m.ignore': { v: true, src: false } } };
  const { page: pg, ctx: c2 } = await openPage(b2, { url: 'https://www.poppen.de/', html: '<html><head></head><body><main></main></body></html>', api, gm, init: 'window.__scPopTest = (x) => { window.__pop = x; };' });
  for (let i = 0; i < 80 && !(await pg.evaluate(() => !!window.__pop)); i++) await wait(100);
  const r = await pg.evaluate(async () => {
    const P = window.__pop;
    const S = P.S(); S.expert.pauseMin = 0; S.expert.pauseMax = 0;
    for (const [uid, nick, a] of [['11', 'Alt1', 70], ['12', 'Freund', 70], ['13', 'Jung', 30], ['77', 'Kaputt', 70]]) await P.Queue.add({ uid, nick, g: ['m'], ages: [a] }, 'Suche');
    const st = await P.Etappe.run('test', null, { manual: true });
    const rest = (await P.Queue.list()).map((q) => [q.uid, q.tries]);
    return { ok: st.ok, fail: st.fail, dropped: st.dropped, rest };
  });
  await c2.close(); await b2.close();
  assert.equal(r.ok, 1); assert.equal(r.fail, 1); assert.equal(r.dropped, 2);
  assert.deepEqual(r.rest, [['77', 1]], 'Fehlschlag bleibt mit einem Versuch stehen');
  assert.deepEqual(calls.filter((c) => c[1] === '11'), [['add', '11'], ['note', '11']]);
});

test('0.22.5: Lebendprüfung wertet poppens Codes aus – gelöscht, umbenannt, ignoriert, gesperrt', async () => {
  const b2 = await launch();
  const ok = (data) => ({ json: { code: 0, data, msg: '' } });
  const err = (code, message = '') => ({ json: { code, message, errors: [], extra: [] } });
  const INFO = { weg: err(21505), altername: err(21505), unklar: err(21505), ignoriertmich: err(21524), ignoriert: err(21525), gesperrt: err(21526, { friend: 0, favourite: 0 }), fakecheck: err(21527, { friend: 0, favourite: 0 }) };
  const api = (path, req) => {
    if (!path.startsWith('/v2-api/')) return null;
    const p = path.slice(8);
    if (p === 'user/session/info') return ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], membership: 'basic' } });
    if (p.startsWith('user/info/')) return INFO[p.slice(10)] || ok({ userInfo: { uid: 9, nickname: 'Da', gender: 'Mann', age: [50] } });
    if (p === 'messenger/group/item/p2p') {
      const u = String(req.body.group_id);
      if (u === '12') return ok({ group_data: { uid: 12, nickname: 'NeuerName', user_status: 1 } });
      if (u === '13') return { status: 500, json: { code: 1, msg: 'kaputt' } };
      return ok(null);
    }
    return ok({});
  };
  const { page: p2, ctx: c2 } = await openPage(b2, { url: 'https://www.poppen.de/', html: '<html><head></head><body><main></main></body></html>', api,
    gm: { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 }, vaf2_idres_test: { ok: true, at: Date.now() } }, init: 'window.__scPopTest = (x) => { window.__pop = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  try {
    for (let i = 0; i < 80 && !(await p2.evaluate(() => !!(window.__pop && window.__SC))); i++) await wait(100);
    const r = await p2.evaluate(async () => {
      const f = window.__pop.popPruefen, k = (nick, uid) => ({ id: 'poppen:' + uid, uid: String(uid), nick });
      const out = {}, F = window.__SC.F3;
      F.aendern([['f3/person/p:x', true], ['f3/konto/poppen:12', true], ['f3/konto/poppen:12/nick', 'AlterName'], ['f3/konto/poppen:12/person/p:x', true]].map(([unit, value]) => ({ unit, value })), 'Test');
      for (const [n, u] of [['Weg', 11], ['AlterName', 12], ['Unklar', 13], ['IgnoriertMich', 14], ['Ignoriert', 15], ['Gesperrt', 16], ['Fakecheck', 17]]) out[n] = await f(k(n, u));
      const da = await f(k('Da', 9));
      let text = ''; try { await window.__pop.Footprint.userInfo('Gesperrt'); } catch (e) { text = e.message; }
      const kt = F.view().konto['poppen:12'] || {};
      return { out, da: da && da.st, text, nick: kt.nick, url: kt.url };
    });
    assert.deepEqual(r.out, { Weg: 'dead', AlterName: '', Unklar: '', IgnoriertMich: '', Ignoriert: '', Gesperrt: '', Fakecheck: '' });
    assert.equal(r.da, 'ok');
    assert.equal(r.text, 'von poppen gesperrt');
    assert.equal(r.nick, 'NeuerName');
    assert.equal(r.url, 'https://www.poppen.de/p/NeuerName');
  } finally { await c2.close(); await b2.close(); }
});
