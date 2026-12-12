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
