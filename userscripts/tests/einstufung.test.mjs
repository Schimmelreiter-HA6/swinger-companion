// node --test userscripts/tests: gemeinsame Einstufung im Kern (SC.Regeln.einstufen)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser, page, ctx;
before(async () => {
  browser = await launch();
  ({ page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', init: 'window.__scTest = (SC) => { window.__SC = SC; };' }));
  for (let i = 0; i < 50 && !(await page.evaluate(() => !!window.__SC)); i++) await wait(100);
});
after(async () => { await ctx.close(); await browser.close(); });

const E = (x, src, patch) => page.evaluate(([x, src, patch]) => {
  const R = window.__SC.Regeln; const s = R.merge(R.DEFAULTS, patch || {});
  const r = R.einstufen(x, src, s); return { stage: r.stage, over: r.over, ignore: r.ignore, near: r.near, sugar: r.sugar, lim: r.lim };
}, [x, src, patch]);

test('Einzelperson: Stufen und Grenze (Werkswerte 29/48/50)', async () => {
  assert.deepEqual(await E({ gk: 'm', ages: [25] }, 'suche'), { stage: 1, over: false, ignore: false, near: false, sugar: '', lim: [29, 48, 50] });
  assert.equal((await E({ gk: 'm', ages: [40] }, 'suche')).stage, 2);
  const r = await E({ gk: 'm', ages: [49] }, 'suche');
  assert.equal(r.stage, 3); assert.equal(r.near, true); assert.equal(r.over, false);
  const o = await E({ gk: 'm', ages: [55] }, 'suche', { groups: { m: { ignore: true } } });
  assert.equal(o.over, true); assert.equal(o.ignore, true);
  assert.equal((await E({ gk: 'm', ages: [55] }, 'suche')).ignore, false, 'Ignorieren aus');
});

test('99 = offenes Ende, 100 = aus', async () => {
  const p = { groups: { m: { ignore: true, src: { global: [99, 99, 100] } } } };
  const r = await E({ gk: 'm', ages: [99] }, 'suche', p);
  assert.equal(r.stage, 1); assert.equal(r.over, false);
  // 0.17: unsinnige Alter (über 99, unter 18) zählen als unbekannt
  const u = await E({ gk: 'm', ages: [104] }, 'suche', p);
  assert.equal(u.stage, 0);
});

test('Paare: einer/beide, Sugar Daddy, getrennte Grenzen, ein Alter (xHamster)', async () => {
  const any = await E({ gk: 'p', ages: [30, 55], g: ['w', 'm'] }, 'suche', { groups: { p: { ignore: true } } });
  assert.equal(any.stage, 3); assert.equal(any.over, true); assert.equal(any.sugar, 'Sugar Daddy');
  const all = await E({ gk: 'p', ages: [30, 55], g: ['w', 'm'] }, 'suche', { groups: { p: { coupleMode: 'all', sugarDaddy: { on: false } } } });
  assert.equal(all.stage, 2); assert.equal(all.over, false); assert.equal(all.sugar, '');   // beide: die niedrigere Stufe (30 → Stufe 2)
  const sep = { groups: { p: { separate: true, srcW: { global: [20, 30, 40] }, srcM: { global: [40, 50, 60] } } } };
  assert.equal((await E({ gk: 'p', ages: [45] }, 'suche', sep)).lim.join(), [29, 48, 50].join(), 'ein Alter ohne einAlter: gemeinsame Grenzen');
  assert.equal((await E({ gk: 'p', ages: [45], einAlter: true }, 'suche', sep)).lim.join(), [20, 30, 40].join(), 'einer darüber: die niedrigere');
  assert.equal((await E({ gk: 'p', ages: [45], einAlter: true }, 'suche', { groups: { p: { ...sep.groups.p, coupleMode: 'all' } } })).lim.join(), [40, 50, 60].join());
});

test('Quellen: getrennte Grenzen je Quelle', async () => {
  const p = { expert: { sharedLimits: false }, groups: { m: { src: { besucher: [20, 30, 40] } } } };
  assert.equal((await E({ gk: 'm', ages: [35] }, 'besucher', p)).stage, 3);
  assert.equal((await E({ gk: 'm', ages: [35] }, 'suche', p)).stage, 2);
});

test('Whitelist je Plattform (Nutzer 12.12.): ohne Zuordnung = alte Poppen-Liste, mit Zuordnung nur dort, Text-Präfixe nur Poppen', async () => {
  const r = await page.evaluate(() => {
    const R = window.__SC.Regeln;
    const s = R.merge(R.DEFAULTS, { whitelist: { names: [{ n: 'Alt' }, 'Text', { n: 'NurPop', pf: 'poppen' }, { n: 'NurXh', pf: 'xhamster' }], prefixes: ['MOD-', { p: 'XH-', pf: 'xhamster' }] } });
    return ['xhamster', 'poppen'].map((pf) => ['alt', 'text', 'nurpop', 'nurxh', 'MOD-x', 'XH-y', 'fremd'].map((n) => R.aufWhitelist(n, pf, s)));
  });
  assert.deepEqual(r, [['', '', '', 'Whitelist', '', 'Whitelist (Präfix)', ''], ['Whitelist', 'Whitelist', 'Whitelist', '', 'Whitelist (Präfix)', '', '']]);
});

// 0.19.0-fix17 (Nutzer 17.12.): Sugar Daddy/Mom sperrt nur, wo für mindestens einen Teil des Paares „Ignorieren ab“ < 100 ist
test('Sugar Daddy sperrt nur in Kategorien mit Ignorier-Grenze unter 100', async () => {
  const K = (x, src, patch) => page.evaluate(([x, src, patch]) => {
    const R = window.__SC.Regeln; const s = R.merge(R.DEFAULTS, patch || {});
    const r = R.einstufen(x, src, s); return { ignore: r.ignore, sugar: r.sugar, kind: r.kind };
  }, [x, src, patch]);
  const sd = { gk: 'p', ages: [25, 45], g: ['w', 'm'] };
  const aus = { groups: { p: { ignore: true, src: { global: [29, 48, 100], suche: [29, 48, 100] } } } };
  const an = { groups: { p: { ignore: true, src: { global: [29, 48, 70], suche: [29, 48, 70] } } } };
  assert.deepEqual(await K(sd, 'suche', aus), { ignore: false, sugar: 'Sugar Daddy', kind: null }, 'Grenze aus: nur Anzeige');
  assert.deepEqual(await K(sd, 'suche', an), { ignore: true, sugar: 'Sugar Daddy', kind: 'sd' });
  const getrennt = { groups: { p: { ignore: true, separate: true, srcW: { global: [29, 48, 100], suche: [29, 48, 100] }, srcM: { global: [29, 48, 60], suche: [29, 48, 60] } } } };
  assert.equal((await K(sd, 'suche', getrennt)).ignore, true, 'einer der beiden reicht');
  const beideAus = { groups: { p: { ignore: true, separate: true, srcW: { global: [29, 48, 100], suche: [29, 48, 100] }, srcM: { global: [29, 48, 100], suche: [29, 48, 100] } } } };
  assert.equal((await K(sd, 'suche', beideAus)).ignore, false);
  const mm = await K({ gk: 'p', ages: [25, 50], paar: 'mm' }, 'suche', aus);
  assert.equal(mm.ignore, false); assert.equal(mm.kind, null);
});
