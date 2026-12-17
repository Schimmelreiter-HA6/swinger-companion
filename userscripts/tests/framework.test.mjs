// node --test userscripts/tests: Framework 0.18 – Adapter-Register, Whitelist im Kern, aber je Plattform
// (Nutzer 12.12.: Peter75 auf A kann ein anderer Mensch sein als Peter75 auf B); JOYclub-Liste in den Kern übernommen
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser, page, ctx;
const HOOK = 'window.__scJoyTest = (x) => { window.__joy = x; }; window.__scTest = (SC) => { window.__SC = SC; };';
// gespeicherter Stand: JOYclub-Whitelist alt (jaf_settings), gemeinsame Whitelist mit einem Eintrag ohne Plattform,
// einem nur für Poppen und einem Präfix
const SRC = JSON.stringify({ 'Veranstalter': [], 'DJ': [], 'Party': [] });
const GM = {
  jaf_settings: { WHITELIST: { value: { 'Veranstalter': ['Club_Ost'], 'DJ': ['DJ_Nord'], 'Party': [] }, src: SRC } },
  vaf2_settings: {
    'whitelist.names': { v: [{ n: 'Ohne_Pf' }, { n: 'Nur_Poppen', pf: 'poppen' }, { n: 'DJ_Nord', pf: 'joyclub', g: 'DJ', note: 'alt' }, { n: 'Peter75', pf: 'eronity' }] },
    'whitelist.prefixes': { v: ['VIP-', { p: 'JC-', pf: 'joyclub' }], src: ['Pop-MOD-'] },
  },
};
before(async () => {
  browser = await launch();
  ({ page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head></head><body data-session-user-id="9000"><main></main></body></html>', gm: GM, init: HOOK }));
  for (let i = 0; i < 80 && !(await page.evaluate(() => !!(window.__joy && window.__joy.isWhiteMember && window.__SC))); i++) await wait(100);
});
after(async () => { await ctx.close(); await browser.close(); });

test('Adapter-Register: alles optional, unbekannte Plattform läuft mit', async () => {
  const r = await page.evaluate(() => {
    const P = window.__SC.Plattform, R = window.__SC.Regeln;
    P.setzen('testpf', {});   // minimaler Adapter: nichts
    return {
      rufe: P.rufe('testpf', 'gibtsnicht', 1), kann: P.kann('testpf', 'vermessen'),
      wl: R.whitelistGrund({ nick: 'Nur_Poppen' }, 'poppen'), nichtFremd: R.whitelistGrund({ nick: 'Nur_Poppen' }, 'testpf'), nichts: R.whitelistGrund({ nick: 'Fremder' }, 'testpf'),
      fehler: (P.setzen('testpf2', { whitelistAuto: () => { throw new Error('x'); } }), R.whitelistGrund({ nick: 'Fremder' }, 'testpf2')),
      kannF: (P.setzen('testpf3', { kann: { vermessen: true } }), P.kann('testpf3', 'vermessen')),
    };
  });
  assert.equal(r.rufe, undefined); assert.equal(r.kann, false);
  assert.ok(r.wl); assert.equal(r.nichtFremd, '', 'Whitelist gilt nur auf ihrer Plattform'); assert.equal(r.nichts, ''); assert.equal(r.fehler, '', 'Fehler im Adapter bricht nichts');
  assert.equal(r.kannF, true);
});

// 0.18 (test124): Massenprüfung – whitelistPruefer liefert dasselbe wie whitelistGrund
test('whitelistPruefer: gleiches Ergebnis wie whitelistGrund', async () => {
  const r = await page.evaluate(() => {
    const R = window.__SC.Regeln, out = [];
    const nicks = ['Nur_Poppen', 'Fremder', 'nur_poppen', '', 'Ich'].concat((R.load().whitelist.names || []).map((x) => (typeof x === 'string' ? x : x.n)).slice(0, 20));
    for (const pf of ['poppen', 'joyclub', 'xhamster', 'eronity', 'testpf']) {
      const f = R.whitelistPruefer(pf);
      for (const nick of nicks) for (const uid of ['', '123', '9000']) { const a = R.whitelistGrund({ nick, uid }, pf), b = f({ nick, uid }); if (a !== b) out.push([pf, nick, uid, a, b]); }
    }
    return out;
  });
  assert.deepEqual(r, []);
});

test('Whitelist je Plattform: JOYclub-Liste übernommen, fremde Einträge, Einträge ohne Plattform und Text-Präfixe gelten auf JOYclub nicht', async () => {
  const r = await page.evaluate(() => {
    const J = window.__joy, R = window.__SC.Regeln;
    const namen = R.load().whitelist.names;
    const w = (n) => J.isWhiteMember({ name: n, path: '' });
    return {
      kern: namen.filter((x) => x.pf === 'joyclub').map((x) => [x.n, x.g, x.note || '']).sort(),
      fremdBleibt: namen.some((x) => x.n === 'Nur_Poppen' && x.pf === 'poppen'),
      club: w('Club_Ost'), ohnePf: w('Ohne_Pf'), praefixText: w('VIP-Hans'), praefixJoy: w('JC-Anna'), poppen: w('Nur_Poppen'), peter: w('Peter75'), fremd: w('Irgendwer'),
      ohnePfAufPoppen: !!R.aufWhitelist('Ohne_Pf', 'poppen'), vipAufPoppen: !!R.aufWhitelist('VIP-Hans', 'poppen'),
      grund: J.whiteReason('Club_Ost'),
      sicht: J.cfgJetzt().WHITELIST,
    };
  });
  assert.deepEqual(r.kern, [['Club_Ost', 'Veranstalter', ''], ['DJ_Nord', 'DJ', 'alt']]);
  assert.ok(r.fremdBleibt);
  assert.ok(r.club && r.praefixJoy);
  assert.equal(r.ohnePf, false, 'ohne Plattform = alte Poppen-Liste, nicht JOYclub'); assert.equal(r.praefixText, false);
  assert.equal(r.poppen, false); assert.equal(r.peter, false, 'Peter75 von EroNity ist auf JOYclub nicht whitelisted'); assert.equal(r.fremd, false);
  assert.ok(r.ohnePfAufPoppen && r.vipAufPoppen);
  assert.equal(r.grund, 'Veranstalter');
  assert.deepEqual(r.sicht.DJ, ['DJ_Nord']); assert.deepEqual(r.sicht.Party, []);
});

test('JOYclub: Speichern der Whitelist schreibt in den Kern, fremde Einträge bleiben', async () => {
  const r = await page.evaluate(() => {
    const J = window.__joy, R = window.__SC.Regeln;
    J.saveSettings({ WHITELIST: { 'Veranstalter': [], 'DJ': ['DJ_Nord', 'DJ_Sued'], 'Party': [] } });
    const namen = R.load().whitelist.names;
    return { joy: namen.filter((x) => x.pf === 'joyclub').map((x) => x.n).sort(), andere: namen.filter((x) => x.pf !== 'joyclub').map((x) => x.n).sort() };
  });
  assert.deepEqual(r.joy, ['DJ_Nord', 'DJ_Sued']);
  assert.deepEqual(r.andere, ['Nur_Poppen', 'Ohne_Pf', 'Peter75']);
});

test('JOYclub: eigene Grenzen bleiben (Regeln.fuer liefert JOYclubs Einstellungen)', async () => {
  const r = await page.evaluate(() => {
    const R = window.__SC.Regeln;
    window.__SC.gs('jaf_own', true);
    const a = R.fuer('joyclub'), g = R.load();
    return { gleich: JSON.stringify(a.groups) === JSON.stringify(g.groups), hatGruppen: !!(a && a.groups && a.groups.m) };
  });
  assert.ok(r.hatGruppen);
});

test('Geburtszeiträume im Kern: Zeitraum, Eingrenzen, Widerspruch, Sternzeichen, Jahr', async () => {
  const r = await page.evaluate(() => {
    const G = window.__SC.Geburt;
    const t1 = new Date(2026, 5, 15), t2 = new Date(2026, 9, 1);
    const a = G.zeitraum(40, t1), b = G.zeitraum(40, t2);
    const e = G.einrechnen(a, b);
    return {
      a, e, widerspruch: G.einrechnen(a, G.zeitraum(30, t1)), schnittNull: G.schnitt(a, G.zeitraum(30, t1)),
      stern: G.sternzeichen(e, 'löwe'), falsch: G.sternzeichen(e, 'Steinbock'), jahr: G.jahrText(e), alter: G.alterHeute(e, new Date(2026, 11, 12)),
    };
  });
  assert.deepEqual(r.a, { lo: '1985-06-16', hi: '1986-06-15' });
  assert.deepEqual(r.e, { lo: '1985-10-02', hi: '1986-06-15' });
  assert.deepEqual(r.widerspruch, { lo: '1995-06-16', hi: '1996-06-15' }, 'widersprüchlich: neu beginnen');
  assert.equal(r.schnittNull, null);
  assert.deepEqual(r.stern, r.e, 'Löwe passt nicht in den Zeitraum: ignoriert');
  assert.deepEqual(r.falsch, { lo: '1985-12-21', hi: '1986-01-21', sign: 'Steinbock' });
  assert.equal(r.jahr, '1985/86'); assert.equal(r.alter, 40);
});

test('Vormerkliste im Kern: Warnalter, Gruppe ignoriert, JOYclub merkt auch Paare vor und nimmt sein Warnalter', async () => {
  const r = await page.evaluate(() => {
    const R = window.__SC.Regeln, J = window.__joy;
    const s = R.merge(R.DEFAULTS, {});
    s.groups.m.ignore = true; s.groups.m.src.global = [29, 48, 50]; s.expert.sharedLimits = true; s.warnYears = 2; s.watch = true;
    const e49 = R.einstufen({ gk: 'm', ages: [49] }, 'suche', s), e47 = R.einstufen({ gk: 'm', ages: [47] }, 'suche', s);
    const aus = JSON.parse(JSON.stringify(s)); aus.groups.m.ignore = false;
    const cfg = J.cfgJetzt();
    return {
      v49: R.vormerkbar(e49, s), v47: R.vormerkbar(e47, s), aus: R.vormerkbar(R.einstufen({ gk: 'm', ages: [49] }, 'suche', aus), aus),
      watchAus: R.vormerkbar(e49, Object.assign({}, s, { watch: false })),
      joyWarn: R.fuer('joyclub').warnYears, cfgWarn: cfg.WARN.years,
      heute: R.alterHeute([{ lo: '1975-06-01', hi: '1976-05-31' }], new Date(2026, 11, 12)),
    };
  });
  assert.equal(r.v49, true); assert.equal(r.v47, false); assert.equal(r.aus, false); assert.equal(r.watchAus, false);
  assert.equal(r.joyWarn, r.cfgWarn, 'JOYclub-Warnalter gilt');
  assert.deepEqual(r.heute, [50]);
});

test('Blockier-Lauf im Kern: einmal je Eintrag, Fehlerpause nach 5, Limit beendet, Hauptschalter, Vorrang wartet', async () => {
  const r = await page.evaluate(async () => {
    const B = window.__SC.Blockieren;
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'u' + i }));
    // 1) alles ok, Pause 0
    let liste = mk(3);
    const a = await B.lauf({ naechster: (e) => liste.find((x) => !e.has(x.id)), id: (q) => q.id, einer: async (q) => { liste = liste.filter((x) => x !== q); return { r: 'ok' }; }, pauseMs: () => [0, 0] });
    // 2) 6 Fehler: eine Fehlerpause; Fehler bleiben stehen, jeder nur einmal je Lauf
    let pausen = 0; const fl = mk(6);
    const b = await B.lauf({ naechster: (e) => fl.find((x) => !e.has(x.id)), id: (q) => q.id, einer: async () => ({ r: 'fail', msg: 'x' }), fehlerPause: async () => { pausen++; }, pauseMs: () => [0, 0] });
    // 3) Limit beendet
    const c = await B.lauf({ naechster: (e) => mk(5).find((x) => !e.has(x.id)), id: (q) => q.id, einer: async (q) => ({ r: q.id === 'u1' ? 'limit' : 'ok' }), pauseMs: () => [0, 0] });
    // 4) Hauptschalter aus
    const d = await B.lauf({ naechster: () => ({ id: 'x' }), id: (q) => q.id, an: () => false, einer: async () => ({ r: 'ok' }) });
    // 5) Vorrang: erst warten, dann weiter
    let w = 2;
    const e = await B.lauf({ naechster: (er) => mk(1).find((x) => !er.has(x.id)), id: (q) => q.id, warten: async () => (w-- > 0 ? 10 : 0), einer: async () => ({ r: 'ok' }), pauseMs: () => [0, 0] });
    // 6) Ausnahme im Eintrag zählt als Fehler, fatale bricht ab
    const f = await B.lauf({ naechster: (er) => mk(2).find((x) => !er.has(x.id)), id: (q) => q.id, einer: async (q) => { if (q.id === 'u0') throw new Error('kaputt'); throw Object.assign(new Error('weg'), { fatal: true }); }, pauseMs: () => [0, 0] });
    return { a, b, pausen, c, d, e, f };
  });
  assert.equal(r.a.ok, 3); assert.equal(r.a.grund, 'leer');
  assert.equal(r.b.fail, 6); assert.equal(r.pausen, 1); assert.equal(r.b.n, 6);
  assert.equal(r.c.ok, 1); assert.equal(r.c.grund, 'limit');
  assert.equal(r.d.n, 0); assert.equal(r.d.grund, 'aus');
  assert.equal(r.e.ok, 1);
  assert.equal(r.f.fail, 1); assert.equal(r.f.grund, 'abbruch');
});

test('Verdrängen im Kern: niedrigere Quelle zuerst, gleiche Quelle nur gleiche/niedrigere Art, lange nicht gesehen, kurz über der Grenze', async () => {
  const r = await page.evaluate(() => {
    const B = window.__SC.Blockieren;
    const k = (id, r, kk, gesehen, tage) => ({ id, r, k: kk, gesehen, tage });
    const heute = '2026-12-12';
    const l = () => [k('a', 1, 0, '2026-12-01', 10), k('b', 3, 2, '2026-12-12', 5), k('c', 3, 1, '2026-11-01', 50), k('d', 3, 1, '2026-10-01', 80), k('e', 2, 0, '2026-01-01', 1)];
    return {
      normal: B.opfer(l(), { r: 1, k: 1 }, heute).id,
      gleicheQuelle: (B.opfer([k('x', 1, 2, '2026-01-01', 1), k('y', 1, 0, '2026-01-01', 1)], { r: 1, k: 1 }, heute) || {}).id,
      keiner: B.opfer([k('x', 0, 0, '2026-01-01', 1)], { r: 1, k: 1 }, heute),
      manuell: B.opfer([k('x', 0, 5, '2026-01-01', 1)], { manuell: true }, heute).id,
    };
  });
  assert.equal(r.normal, 'd', 'niedrigste Quelle (3), dann niedrigste Art (1), dann am längsten nicht gesehen');
  assert.equal(r.gleicheQuelle, 'y');
  assert.equal(r.keiner, null);
  assert.equal(r.manuell, 'x');
});

test('Suchplanung im Kern: zeigt Ignorierte → Jahr für Jahr je Land; sonst nach vollem Lauf Zehnerspannen', async () => {
  const r = await page.evaluate(() => {
    const S = window.__SC.Suche;
    return {
      xh: S.schritte({ from: 98 }, { zeigtIgnorierte: true, voll: 50, laender: ['de', 'at'] }).map((x) => `${x.von}-${x.bis}${x.land}`),
      pop: S.schritte({ from: 50 }, { voll: 50 }).map((x) => `${x.von}-${x.bis}`),
      erst: S.schritte({ from: 98 }, {}).map((x) => `${x.von}-${x.bis}`),
    };
  });
  assert.deepEqual(r.xh, ['99-99de', '99-99at', '98-98de', '98-98at']);
  assert.deepEqual(r.pop, ['90-99', '80-89', '70-79', '60-69', '50-59']);
  assert.deepEqual(r.erst, ['99-99', '98-98']);
});

test('Suchplanung JOYclub: 70+ als ein Schritt, dann Jahr für Jahr, je Alter jeder Umkreis', async () => {
  const r = await page.evaluate(() => window.__SC.Suche.schritte({ from: 68 }, { zeigtIgnorierte: true, orte: ['A', 'B'], altersfilterBis: 70 }).map((x) => `${x.von}-${x.bis}${x.land}`));
  assert.deepEqual(r, ['70-99A', '70-99B', '69-69A', '69-69B', '68-68A', '68-68B']);
});

test('Partys synchronisieren im Kern: Optionen 1–4 wie bisher auf JOYclub', async () => {
  const r = await page.evaluate(() => {
    const P = window.__SC.Partys;
    const hier = [{ id: 1, status: 'A' }, { id: 2, status: 'M' }, { id: 3, status: 'A' }, { id: 4, status: 'M' }];
    const liste = [{ id: 1, status: 'Angemeldet' }, { id: 3, status: 'Vorgemerkt' }, { id: 5, status: 'Angemeldet' }, { id: 6, status: 'Vorgemerkt' }];
    const k = (o) => P.plan(o, hier, liste).map((a) => a.t + a.ev.id).join(' ');
    return { o1: k(1), o2: k(2), o3: k(3), o4: k(4) };
  });
  assert.equal(r.o1, 'bm5 bm6');
  assert.equal(r.o2, 'unbm2 unbm4 bm5 bm6');
  assert.equal(r.o3, 'bm6 reg5');
  assert.equal(r.o4, 'storno3 unbm2 unbm4 bm3 bm6 reg5');
});

test('Sichten im Kern: unklar, Whitelist, vormerken, schon gesperrt, einreihen, nur zählen', async () => {
  const r = await page.evaluate(async () => {
    const B = window.__SC.Blockieren;
    const vm = [], q = [];
    const liste = [{ id: 'u', c: { unclear: true } }, { id: 'w', c: { white: 'x' } }, { id: 'n', c: { near: true, vormerkbar: true } }, { id: 's', c: { ignore: true } }, { id: 'i', c: { ignore: true } }, { id: 'd', c: { ignore: true } }];
    const o = { einstufen: (x) => x.c, vormerken: (x) => vm.push(x.id), schonGesperrt: (x) => x.id === 's', einreihen: (x) => { q.push(x.id); return x.id !== 'd'; } };
    const a = await B.sichten(liste, o);
    const b = await B.sichten(liste, Object.assign({}, o, { einreihenAn: false }));
    return { a, b, vm, q };
  });
  assert.deepEqual([r.a.total, r.a.unclear, r.a.white, r.a.near, r.a.hits, r.a.known, r.a.queued, r.a.inQueue], [6, 1, 1, 1, 3, 1, 1, 1]);
  assert.equal(r.b.notQueued, 2);
  assert.deepEqual(r.vm, ['n', 'n']); assert.deepEqual(r.q, ['i', 'd']);
});

test('Moppel-Stufe im Kern: eine Rechnung, Grenzen aus den Regeln', async () => {
  const r = await page.evaluate(() => {
    const S = window.__SC.Scans, R = window.__SC.Regeln;
    const s = R.merge(R.DEFAULTS, { moppel: { bmi: [30, 35, 40] } });
    return [0, 29.9, 30, 35, 41].map((b) => S.moppelStufe(b, s));
  });
  assert.deepEqual(r, [-1, 0, 1, 2, 3]);
});

test('Quellen lesen im Kern: Folgelauf hört an der gelesenen Marke auf, erster Lauf an der Obergrenze', async () => {
  const r = await page.evaluate(async () => {
    const Q = window.__SC.Quelle;
    // drei Seiten à 3 Einträge, neueste zuerst (Marken 9 … 1); Einträge 5 und 8 ohne Person, 7 doppelt
    const seiten = { null: [[9, 'a'], [8, null], [7, 'b']], 2: [[6, 'b'], [5, null], [4, 'c']], 3: [[3, 'd'], [2, 'e'], [1, 'f']] };
    const weiter = { null: 2, 2: 3, 3: null };
    const lauf = async (stand, o = {}) => {
      let gespeichert = null; const pers = [];
      const res = await Q.lesen({ stand: { get: () => stand, set: (x) => { gespeichert = x; } },
        holen: async (c) => ({ eintraege: seiten[c].map(([t, u]) => ({ t, u })), weiter: weiter[c] }),
        marke: (e) => e.t, person: (e) => (e.u ? { uid: e.u } : null), verarbeite: async (l) => { pers.push(...l.map((x) => x.uid)); }, ...o });
      return { res, gespeichert, pers };
    };
    const erst = await lauf({ newest: 0, complete: false });
    const begrenzt = await lauf({ newest: 0, complete: false }, { ersterMax: 3 });
    const folge = await lauf({ newest: 6, complete: true });
    const abbruch = await lauf({ newest: 0, complete: false }, { stop: () => true });
    const grenze = await lauf(null, { grenze: 4, grenzeEinschliesslich: true, max: 100 });
    const max = await lauf(null, { max: 4 });
    return { erst, begrenzt, folge, abbruch, grenze, max };
  });
  assert.deepEqual(r.erst.pers, ['a', 'b', 'c', 'd', 'e', 'f'], 'je Lauf jede Person einmal');
  assert.deepEqual(r.erst.gespeichert, { newest: 9, complete: true });
  assert.deepEqual(r.begrenzt.pers, ['a', 'b'], 'erster Lauf endet nach ersterMax Einträgen');
  assert.deepEqual(r.folge.pers, ['a', 'b'], 'Folgelauf hört bei der schon gelesenen Marke auf');
  assert.equal(r.abbruch.gespeichert, null, 'abgebrochen → kein Stand');
  assert.deepEqual(r.grenze.pers, ['a', 'b', 'c'], 'feste Grenze einschließlich');
  assert.deepEqual(r.max.pers, ['a', 'b'], 'max zählt Einträge in jedem Lauf');
  assert.equal(r.max.res.gelesen, 4);
});

test('Blättern im Kern: bis keine Folgeseite, Schleifenschutz, false = aufhören, stop', async () => {
  const r = await page.evaluate(async () => {
    const Q = window.__SC.Quelle;
    const weiter = { 1: 2, 2: 3, 3: null };
    const lauf = async (o = {}) => { const seiten = []; const n = await Q.blaettern({ holen: async (c) => ({ weiter: o.kreis ? c : weiter[c] }), seite: (d, nr, c) => { seiten.push(c); if (o.bis && c === o.bis) return false; }, ...o }); return { n, seiten }; };
    return { voll: await lauf(), kreis: await lauf({ kreis: true }), bis: await lauf({ bis: 2 }), stop: await lauf({ stop: () => true }), max: await lauf({ maxSeiten: 2 }) };
  });
  assert.deepEqual(r.voll.seiten, [1, 2, 3]);
  assert.deepEqual(r.kreis.seiten, [1], 'gleiche Folgeseite → Schluss');
  assert.deepEqual(r.bis.seiten, [1, 2]);
  assert.equal(r.stop.n, 0);
  assert.deepEqual(r.max.seiten, [1, 2]);
});

test('Grenzen altern im Kern: eine Rechnung für globale Regeln und JOYclubs eigene Grenzen', async () => {
  const r = await page.evaluate(() => {
    const R = window.__SC.Regeln;
    return { beide: R.schiebe([50, 60, 70], 1, { visuell: true, ignorieren: true }), nurVis: R.schiebe([98, 99, 100], 1, { visuell: true }), ignAus: R.schiebe([40, 50, 100], 1, { ignorieren: true }), deckel: R.schiebe([97, 97, 99], 3, { visuell: true, ignorieren: true }) };
  });
  assert.deepEqual(r.beide, [51, 61, 71]);
  assert.deepEqual(r.nurVis, [98, 99, 100], 'Stufe 1 höchstens 98, Stufe 2 höchstens 99');
  assert.deepEqual(r.ignAus, [40, 50, 100], '„aus“ (100) bleibt aus');
  assert.deepEqual(r.deckel, [98, 99, 100]);
});

test('Typwechsel im Kern: nur Skript-Sperren, entsperren wenn die Regel nicht mehr trifft, Notiz bei anderer Bezeichnung', async () => {
  const r = await page.evaluate(() => {
    const B = window.__SC.Blockieren;
    return [B.typwechsel({ vomSkript: false, trifft: false }), B.typwechsel({ vomSkript: true, trifft: false }), B.typwechsel({ vomSkript: true, trifft: true, wortAlt: 'Opa', wortNeu: 'Geronto-Paar' }),
      B.typwechsel({ vomSkript: true, trifft: true, wortAlt: 'Opa', wortNeu: 'Opa' }), B.typwechselText('Mann', 'Paar')];
  });
  assert.deepEqual(r, ['nichts', 'entsperren', 'notiz', 'nichts', 'Typ geändert: Mann → Paar']);
});

test('Notizen im Kern: eine Vorlage-Rechnung ({art}/{bezeichnung}, Quelle wahlfrei) und Erkennen je Plattformwort', async () => {
  const r = await page.evaluate(() => {
    const N = window.__SC.Notiz;
    const t = new Date(2026, 11, 13, 8, 5).getTime();
    return {
      joy: N.text('{art} ({quelle}) ignoriert am {datum} um {uhrzeit}', { wort: 'Opa', quelle: 'Suche', zeit: t }),
      pop: N.text('{bezeichnung} ({quelle}) geblockt am {datum} um {uhrzeit}', { wort: 'Opa', zeit: t }),
      party: N.text('Whitelist: Party "{party}" am {datum}', { party: 'Fest', datum: '13.12.2026' }),
      lesen: N.lesen('Opa (Suche) geblockt am 13.12.2026 um 08:05'),
      fremd: N.lesen('Opa (Suche) ignoriert am 13.12.2026', { verben: ['geblockt'] }),
    };
  });
  assert.equal(r.joy, 'Opa (Suche) ignoriert am 13.12.2026 um 08:05');
  assert.equal(r.pop, 'Opa geblockt am 13.12.2026 um 08:05', 'ohne Quelle fällt „ ({quelle})“ weg');
  assert.equal(r.party, 'Whitelist: Party "Fest" am 13.12.2026');
  assert.equal(r.lesen.word, 'Opa'); assert.equal(r.lesen.src, 'Suche');
  assert.equal(r.fremd, null, 'Poppen erkennt nur „geblockt am“');
});

test('Tab-Sperre im Kern: nehmen, fremde Sperre blockiert, abgelaufen frei, freigeben', async () => {
  const r = await page.evaluate(async () => {
    const S = window.__SC.Sperre;
    const a = S('sc_test_sperre', { ttl: 1000 });
    const erst = await a.nehmen('A');
    const meine = a.meine();
    a.freigeben();
    window.__SC.gs('sc_test_sperre', { tab: 'anderer', ts: Date.now(), info: 'B' });
    const blockiert = await a.nehmen('A');
    const fremd = !!a.fremd();
    window.__SC.gs('sc_test_sperre', { tab: 'anderer', at: Date.now() - 5000 });   // altes Format, abgelaufen
    const frei = await a.nehmen('A');
    a.freigeben();
    return { erst, meine, blockiert, fremd, frei, leer: window.__SC.gm('sc_test_sperre', null) };
  });
  assert.deepEqual(r, { erst: true, meine: true, blockiert: false, fremd: true, frei: true, leer: null });
});

// 0.18 (Nutzer 14.12.): JOYclub-Sperre über den Kern – überdauert Seitenwechsel, altes JOYclub-Format gilt als fremd
test('Tab-Sperre ueberSeiten: bleibt beim Verlassen, erneuern nur eigene, setzen, altes Format fremd', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, S = SC.Sperre;
    const a = S('sc_test_sperre2', { ttl: 30000, ueberSeiten: true });
    const erst = await a.nehmen('Lauf', { url: 'u1' });
    window.dispatchEvent(new Event('pagehide'));
    const nachVerlassen = a.meine();
    const vor = SC.gm('sc_test_sperre2').ts; await new Promise((x) => setTimeout(x, 20)); a.erneuern({ url: 'u2' });
    const l = SC.gm('sc_test_sperre2');
    SC.gs('sc_test_sperre2', { owner: 'altertab', ts: Date.now(), what: 'Opa-Scan', url: '/x' });   // altes JOYclub-Format
    const altFremd = !!a.fremd(), altBlock = await a.nehmen('B');
    a.erneuern(); const altUnberuehrt = SC.gm('sc_test_sperre2').owner === 'altertab';
    a.setzen('Warteliste'); const gesetzt = a.meine();
    a.freigeben();
    return { erst, nachVerlassen, erneuert: l.ts > vor && l.url === 'u2' && l.info === 'Lauf', altFremd, altBlock, altUnberuehrt, gesetzt, leer: SC.gm('sc_test_sperre2', null) };
  });
  assert.deepEqual(r, { erst: true, nachVerlassen: true, erneuert: true, altFremd: true, altBlock: false, altUnberuehrt: true, gesetzt: true, leer: null });
});

// 0.18 (test80): eine verwaiste Sperre eines längst geschlossenen Tabs wird weggeräumt, eine frische bleibt
test('Tab-Sperre: verwaiste Einträge verschwinden', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, a = SC.Sperre('sc_test_sperre3', { ttl: 90000 });
    SC.gs('sc_test_sperre3', { tab: 'alt', ts: Date.now() - 27 * 3600000, info: 'Scan' });
    const alt = a.fremd(), weg = SC.gm('sc_test_sperre3', null);
    SC.gs('sc_test_sperre3', { tab: 'neu', ts: Date.now() - 60000, info: 'Scan' });
    const frisch = !!a.fremd(), bleibt = !!SC.gm('sc_test_sperre3', null);
    SC.gs('sc_test_sperre3', null);
    return { alt, weg, frisch, bleibt };
  });
  assert.deepEqual(r, { alt: null, weg: null, frisch: true, bleibt: true });
});

// 0.18 (Nutzer 14.12.): laufender Scan → rote Lupe am Fuß des Opa-Symbols, auf allen Plattformen gleich
test('SC.ScanLupe: an, aus, nur einmal', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, el = document.createElement('span'); document.body.appendChild(el);
    SC.ScanLupe(el, true, 'Scan läuft'); SC.ScanLupe(el, true, 'Scan läuft');
    const an = el.querySelectorAll('.sc-scan-lupe').length, pos = getComputedStyle(el).position;
    SC.ScanLupe(el, false);
    const aus = el.querySelectorAll('.sc-scan-lupe').length; el.remove();
    return { an, pos, aus };
  });
  assert.deepEqual(r, { an: 1, pos: 'relative', aus: 0 });
});

// 0.18 (Nutzer 14.12.): Stelle eines abgebrochenen Scans – schreiben, lesen, nach vollständigem Durchgang leer
test('SC.Fortsetzen: Stelle merken und leeren', async () => {
  const r = await page.evaluate(() => {
    const F = window.__SC.Fortsetzen;
    F.schreiben('xhamster', 'oscan', { si: 4, page: 2 });
    const a = F.lesen('xhamster', 'oscan'), b = F.lesen('poppen', 'suche');
    F.loeschen('xhamster', 'oscan');
    return { a, b, c: F.lesen('xhamster', 'oscan') };
  });
  assert.deepEqual(r, { a: { si: 4, page: 2 }, b: null, c: null });
});

// 0.18 (Nutzer 14.12.): Sperre über alle Geräte – läuft auf einem anderen Gerät ein Scan (Puls < 3 min), startet hier keiner;
//  das Scan-Fenster zeigt dessen Fortschritt und sperrt „Start“
test('Scan-Sperre über Geräte: fremdes Gerät sperrt, Fortschritt sichtbar, alter Puls nicht', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, S = SC.Scans, jetzt = Date.now();
    const alt = SC.gm('sc_scans_stand', {});
    const setz = (v) => SC.gs('sc_scans_stand', { xhamster: { '-': v } });
    setz({ beginn: jetzt - 60000, von: 'Handy', geraet: 'anderes', puls: jetzt - 5000, fortschritt: { text: 'male 64', anteil: 0.5, zahlen: [['Blockiert', 7]], at: jetzt - 5000, regung: jetzt - 20000 } });
    const f = S.fremdesGeraet('xhamster', null);
    const d = SC.ScanDialog.oeffnen({ pf: 'xhamster', titel: 'Test', onStart: () => {} });
    const gesperrt = d.knopf.disabled, text = d.hg.textContent;
    d.schliessen();
    setz({ beginn: jetzt - 600000, von: 'Handy', geraet: 'anderes', puls: jetzt - 3 * 60000 });
    const alterPuls = S.fremdesGeraet('xhamster', null);
    // Puls frisch, aber seit über 2 Minuten kein Fortschritt → hängt, darf übernommen werden
    setz({ beginn: jetzt - 600000, von: 'Handy', geraet: 'anderes', puls: jetzt - 5000, fortschritt: { text: 'x', regung: jetzt - 150000, at: jetzt - 5000 } });
    const haengt = S.fremdesGeraet('xhamster', null);
    setz({ beginn: jetzt - 60000, von: 'hier', geraet: S.geraet(), puls: jetzt });
    const eigenes = S.fremdesGeraet('xhamster', null);
    SC.gs('sc_scans_stand', alt);
    return { f: !!f, gesperrt, zeigt: /anderen Gerät/.test(text) && /male 64/.test(text) && /Blockiert/.test(text), alterPuls, haengt, eigenes };
  });
  assert.deepEqual(r, { f: true, gesperrt: true, zeigt: true, alterPuls: null, haengt: null, eigenes: null });
});

// 0.19.0-fix34 (Nutzer 17.12.): ein Scan von Hand hat Vorrang vor einem stillen Hintergrundscan auf einem anderen Gerät
test('Scan-Sperre über Geräte: Hintergrundscan anderswo sperrt nur Hintergrund, nicht von Hand', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, S = SC.Scans, jetzt = Date.now();
    const alt = SC.gm('sc_scans_stand', {});
    const setz = (v) => SC.gs('sc_scans_stand', { xhamster: { '-': v } });
    setz({ beginn: jetzt - 60000, von: 'Handy · Hintergrund', geraet: 'anderes', puls: jetzt - 5000, fortschritt: { text: 'x', regung: jetzt - 5000, at: jetzt - 5000 } });
    const still = !!S.fremdesGeraet('xhamster', null), hand = S.fremdesGeraet('xhamster', null, true);
    setz({ beginn: jetzt - 60000, von: 'Handy', geraet: 'anderes', puls: jetzt - 5000, fortschritt: { text: 'x', regung: jetzt - 5000, at: jetzt - 5000 } });
    const handGegenHand = !!S.fremdesGeraet('xhamster', null, true);
    SC.gs('sc_scans_stand', alt);
    return { still, hand, handGegenHand };
  });
  assert.deepEqual(r, { still: true, hand: null, handGegenHand: true });
});

// 0.18 (test86): nach Neuladen legt der Lauf sein Fenster unsichtbar an; der Menüeintrag holt genau dieses (mit Fortschritt)
test('Scan-Fenster: unsichtbar angelegtes Fenster wird mit Fortschritt nach vorn geholt', async () => {
  const r = await page.evaluate(() => {
    const D = window.__SC.ScanDialog;
    const a = D.lauf({ pf: 'xhamster', titel: 'T', versteckt: true });
    a.text('male 87 · Seite 3');
    const b = D.lauf({ pf: 'xhamster', titel: 'T' });
    const da = document.querySelector('.sc-sd [data-r="text"]');
    const out = { gleich: a === b, sichtbar: !!(da && da.isConnected), text: da && da.textContent };
    b.fertig('', 'x'); document.querySelector('.sc-sd-hg')?.remove();
    return out;
  });
  assert.deepEqual(r, { gleich: true, sichtbar: true, text: 'male 87 · Seite 3' });
});

// 0.18 (Framework): Event-Scan im Kern – Reihenfolge, „weiter“ ohne Pause, Stopp, Fortsetzen ab start
test('SC.Eventscan: Events nacheinander, weiter ohne Pause, Stopp', async () => {
  const r = await page.evaluate(async () => {
    const E = window.__SC.Eventscan, log = [];
    let pausen = 0, halt = false;
    const a = await E.lauf({ events: ['a', 'b', 'c', 'd'], pause: async () => { pausen++; }, stop: () => halt,
      ereignis: async (ev, i) => { log.push(ev + i); if (ev === 'b') return 'weiter'; if (ev === 'c') halt = true; return ''; } });
    const b = await E.lauf({ events: ['a', 'b', 'c'], start: 1, ereignis: async (ev) => { log.push('2' + ev); return ev === 'b' ? 'stop' : ''; } });
    return { a, b, log, pausen };
  });
  assert.deepEqual(r, { a: 'angehalten', b: 'angehalten', log: ['a0', 'b1', 'c2', '2b'], pausen: 1 });
});

// 0.18 (Framework 20): verschlüsselte Datenbank im Kern (SC.Tresor) – bis 0.17 Poppens eigene. Einträge einzeln,
// Schlüssel und Suchindex nur als HMAC, Inhalt nur als Chiffrat; Schlüssel im Tampermonkey-Speicher
test('Framework 20: SC.Tresor – speichern, lesen, Suchindex, nichts im Klartext', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-tresor', schluessel: 'sc_test_tresor_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' }, kv: { phys: 'd', keyPath: 'k' } } });
    await T.DB.putMany('members', [{ uid: '7', nick: 'Testfrau', nl: 'testfrau', ages: [44] }, { uid: '8', nick: 'Testmann', nl: 'testmann' }]);
    await T.DB.put('kv', { k: 'x', v: 1 });
    const eins = await T.DB.get('members', '7'), suche = await T.DB.byIndex('members', 'nl', 'testmann');
    const roh = await new Promise((res) => { const rq = indexedDB.open('sc-test-tresor'); rq.onsuccess = () => { const t = rq.result.transaction('a').objectStore('a').getAll(); t.onsuccess = () => res(t.result); }; });
    const klartext = JSON.stringify(roh.map((x) => ({ i: x.i, n: x.n, d: Array.from(new Uint8Array(x.d.buffer || x.d)).length })));
    let n = 0; await T.DB.each('members', () => { n++; });
    await T.DB.del('members', '8');
    return { eins, suche: suche.map((m) => m.uid), schl: !!SC.gm('sc_test_tresor_k', null), roh: roh.length, frei: /Testfrau|testfrau|"7"/.test(klartext), n, danach: await T.DB.count('members') };
  });
  assert.deepEqual(r.eins, { uid: '7', nick: 'Testfrau', nl: 'testfrau', ages: [44] });
  assert.deepEqual(r.suche, ['8']);
  assert.ok(r.schl, 'Schlüssel im Tampermonkey-Speicher');
  assert.equal(r.roh, 2);
  assert.equal(r.frei, false, 'kein Klartext in der Datenbank');
  assert.equal(r.n, 2);
  assert.equal(r.danach, 1);
});

// 0.18 (Framework 21): Gedächtnis aller Mitglieder im Kern (SC.Gedaechtnis) – ändern, gebündelt schreiben, Nick-Suche,
// anderer Tab erfährt es über den Kanal
test('Framework 21: SC.Gedaechtnis – update, flush, byNick, Kanal', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-ged', schluessel: 'sc_test_ged_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' } } });
    const h = new Set(), kanal = { post: (m) => h.forEach((f) => f(m)), on: (f) => h.add(f) };
    const geaendert = [];
    const G1 = SC.Gedaechtnis({ tresor: T, kanal, geaendert: (u) => geaendert.push(u) });
    const G2 = SC.Gedaechtnis({ tresor: T, kanal });
    await G1.update('5', (m) => { m.nick = 'Neue Frau'; m.ages = [33]; });
    const vorFlush = await T.DB.get('members', '5');
    await G2.get('5');   // G2 hat noch nichts
    await G1.flush();
    const g2 = await G2.get('5'), nick = await G2.byNick('neue frau');
    await G1.update('5', (m) => { m.ages = [34]; }); await G1.flush();
    return { vorFlush: vorFlush || null, g2: g2 && g2.ages, nl: g2 && g2.nl, nick: nick && nick.uid, neu: (await G2.get('5')).ages, geaendert, n: await G1.count() };
  });
  assert.equal(r.vorFlush, null, 'erst beim Bündeln geschrieben');
  assert.deepEqual(r.g2, [33]);
  assert.equal(r.nl, 'neue frau');
  assert.equal(r.nick, '5');
  assert.deepEqual(r.neu, [34], 'anderer Tab liest nach der Meldung neu');
  assert.deepEqual(r.geaendert, ['5', '5']);
  assert.equal(r.n, 1);
});

// 0.19 (dev4): SC.Gedaechtnis mit Schreib-Journal und Tab-Sperre – Absturz vor dem Schreiben verliert nichts
test('0.19 dev4: SC.Gedaechtnis – Journal überlebt einen Absturz vor dem Schreiben', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-journal', schluessel: 'sc_test_journal_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' } } });
    const speicher = new Map();
    const journal = { praefix: 'jt|', get: (k, d) => (speicher.has(k) ? JSON.parse(speicher.get(k)) : d), set: (k, v) => speicher.set(k, JSON.stringify(v)), del: (k) => speicher.delete(k), list: () => [...speicher.keys()] };
    const G1 = SC.Gedaechtnis({ tresor: T, journal, sperre: 'sc-test-journal-w' });
    await G1.update('1', (m) => { m.nick = 'Eins'; });
    await G1.update('2', (m) => { m.nick = 'Zwei'; });
    const imJournal = [...speicher.keys()].sort();
    const vorher = await T.DB.count('members');          // „Absturz“: G1 schreibt nie
    const G2 = SC.Gedaechtnis({ tresor: T, journal, sperre: 'sc-test-journal-w' });
    const n = await G2.wiederherstellen();
    const nachher = await T.DB.count('members');
    const rest = [...speicher.keys()];
    await G2.update('3', (m) => { m.nick = 'Drei'; }); await G2.flush();
    return { imJournal, vorher, n, nachher, rest, journalLeer: speicher.size, drei: (await T.DB.get('members', '3')).nick };
  });
  assert.deepEqual(r.imJournal, ['jt|1', 'jt|2']);
  assert.equal(r.vorher, 0);
  assert.equal(r.n, 2);
  assert.equal(r.nachher, 2);
  assert.deepEqual(r.rest, [], 'Journal nach dem Schreiben leer');
  assert.equal(r.journalLeer, 0);
  assert.equal(r.drei, 'Drei');
});

// 0.19.0-fix16: SC.Gedaechtnis.verwerfen – behält nur, was behalten(m) hält
test('0.19.0-fix16: SC.Gedaechtnis.verwerfen', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-verw', schluessel: 'sc_test_verw_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' } } });
    const G1 = SC.Gedaechtnis({ tresor: T });
    for (let i = 1; i <= 1200; i++) await G1.update(String(i), (m) => { m.nick = 'n' + i; if (i % 100 === 0) m.blk = { opa: 1 }; });
    await G1.flush();
    const weg = await G1.verwerfen((m) => !!m.blk, 300);
    return { weg, n: await G1.count(), eins: await G1.get('1'), hundert: !!(await G1.get('100')) };
  });
  assert.equal(r.weg, 1188);
  assert.equal(r.n, 12);
  assert.equal(r.eins, null);
  assert.ok(r.hundert);
});

// 0.19 (dev6, C3/2): Listen eines Blockspeichers zusätzlich im gemeinsamen Gedächtnis (je Mitglied ein Eintrag)
test('0.19 dev6: SC.ListenSpiegel – übernimmt, spiegelt Änderungen, erkennt Abweichungen', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-spiegel', schluessel: 'sc_test_spiegel_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' } } });
    const G = SC.Gedaechtnis({ tresor: T });
    const gmv = {};
    const idVon = (k) => (/^\d+$/.test(k) ? k : (String(k).match(/\/profile\/(\d+)\./) || [])[1] || '');
    const S = SC.ListenSpiegel({ mem: G, idVon, merker: 'm', gm: (k, d) => (k in gmv ? gmv[k] : d), gs: (k, v) => { gmv[k] = v; }, felder: { L: 'log', C: 'chk' } });
    const L = new Map([['/profile/1.a.html', JSON.stringify({ n: 1 })], ['/profile/2.b.html', JSON.stringify({ n: 2 })], ['xyz', JSON.stringify({ n: 9 })]]);
    const C = new Map([['1', JSON.stringify({ t: 5 })]]);
    const q = () => [['L', L], ['C', C]];
    const r1 = await S.start(q());
    const eins = await T.DB.get('members', '1');
    const ohne = await T.DB.get('members', '_ohne');
    // Änderung über den Spiegel
    L.set('/profile/3.c.html', JSON.stringify({ n: 3 })); S.aenderung('L', '/profile/3.c.html', { n: 3 });
    L.delete('/profile/2.b.html'); S.aenderung('L', '/profile/2.b.html', undefined);
    await S.fertig(); await G.flush();
    const r2a = await S.start(q());   // 0.19 dev9: gerade übernommen → Vergleich erst morgen
    gmv.m = Object.assign({}, gmv.m, { ts: 1, geprueft: 1 });
    const r2 = await S.start(q());
    // Änderung an der Quelle ohne Spiegel → Abweichung
    C.set('7', JSON.stringify({ t: 1 }));
    const abw = await S.pruefen(q());
    gmv.m = Object.assign({}, gmv.m, { ts: 1, geprueft: 1 });
    const r3 = await S.start(q());
    const sieben = await T.DB.get('members', '7');
    const zwei = await T.DB.get('members', '2');
    return { r1, eins, ohne, r2a, r2, abw, r3, sieben, zwei, merker: !!gmv.m };
  });
  assert.equal(r.r1.voll, 3);
  assert.deepEqual(r.eins, { uid: '1', log: { '/profile/1.a.html': { n: 1 } }, chk: { 1: { t: 5 } } });
  assert.deepEqual(r.ohne.log, { xyz: { n: 9 } });
  assert.deepEqual(r.r2a, { ok: true, spaeter: true }, 'höchstens einmal am Tag vergleichen');
  assert.deepEqual(r.r2, { ok: true }, 'nach dem Spiegeln keine Abweichung');
  assert.deepEqual(r.abw, ['C']);
  assert.deepEqual(r.r3.abw, ['C']);
  assert.deepEqual(r.sieben.chk, { 7: { t: 1 } });
  assert.equal(r.zwei.log, undefined, 'gelöschter Eintrag ist aus dem Spiegel weg');
  assert.equal(r.merker, true);
});

// 0.18 (Framework 22): JOYclubs Gedächtnis-Speicher aus dem Kern (SC.Blockspeicher) – lädt auf www.joyclub.de in die
// verschlüsselte Datenbank, schreibt über das Journal und liest nach dem Neuladen dasselbe
test('Framework 22: SC.Blockspeicher – JOYclub-Gedächtnis schreiben, verschlüsselt ablegen, nach Neuladen lesen', async () => {
  const b = await launch();
  const c = await b.newContext();
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { openPageIn } = await import('./harness.mjs').then((m) => ({ openPageIn: m.openPage }));
  const { page: p, ctx: k } = await openPageIn(b, { url: 'https://www.joyclub.de/', html, gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 } }, init: HOOK });
  const bereit = async (pg) => { for (let i = 0; i < 80; i++) { if (await pg.evaluate(() => !!(window.__joy && window.__joy.BS && window.__joy.BS.MEM.ready))) return true; await wait(100); } return false; };
  assert.ok(await bereit(p), 'Gedächtnis geladen');
  const r1 = await p.evaluate(async () => {
    const BS = window.__joy.BS;
    BS.bigSet1('jaf_mem', '/profile/123.testfrau.html', { name: 'Testfrau', status: 'blocked', ts: 1 });
    await BS.memFlush();
    const roh = await new Promise((res) => { const rq = indexedDB.open('keyval-cache'); rq.onsuccess = () => { const t = rq.result.transaction('kv').objectStore('kv').getAll(); t.onsuccess = () => res(t.result); }; });
    return { mode: BS.MEM.mode, n: roh.length, klar: JSON.stringify(roh.map((x) => Object.keys(x))).includes('Testfrau'), total: BS.memTotal() };
  });
  assert.equal(r1.mode, 'idb');
  assert.ok(r1.n >= 1, 'Block in der Datenbank');
  assert.equal(r1.klar, false);
  assert.equal(r1.total, 1);
  // zweites Exemplar (wie ein neuer Tab): liest denselben Block aus der Datenbank
  const r2 = await p.evaluate(async () => {
    const g = { get: (k, d) => GM_getValue(k, d), set: (k, v) => GM_setValue(k, v), del: (k) => GM_deleteValue(k), list: () => GM_listValues() };
    const BS2 = window.__SC.Blockspeicher({ namen: ['jaf_log', 'jaf_ignored', 'jaf_accounts', 'jaf_checked', 'jaf_watch', 'jaf_mem'], bin: { name: 'jaf_flbin', re: /^jaf_fl[pait]_/ },
      idb: true, imRahmen: true, gesperrt: () => false, gm: g, roh: { get: g.get, del: g.del, list: g.list },
      fragen: async () => 'later', titel: (t) => t, melden: () => {}, zeit: String, binBereit: () => {} });
    await BS2.memInit();
    return BS2.bigGet1('jaf_mem', '/profile/123.testfrau.html');
  });
  assert.deepEqual(r2, { name: 'Testfrau', status: 'blocked', ts: 1 });
  // 0.19 (dev8, C3/2b): mit spiegelLesen kommt der Stand aus dem Spiegel, die Blöcke bleiben unberührt
  const r3 = await p.evaluate(async () => {
    const g = { get: (k, d) => GM_getValue(k, d), set: (k, v) => GM_setValue(k, v), del: (k) => GM_deleteValue(k), list: () => GM_listValues() };
    const BS3 = window.__SC.Blockspeicher({ namen: ['jaf_log', 'jaf_ignored', 'jaf_accounts', 'jaf_checked', 'jaf_watch', 'jaf_mem'], bin: { name: 'jaf_flbin', re: /^jaf_fl[pait]_/ },
      idb: true, imRahmen: true, gesperrt: () => false, gm: g, roh: { get: g.get, del: g.del, list: g.list },
      fragen: async () => 'later', titel: (t) => t, melden: () => {}, zeit: String, binBereit: () => {} });
    BS3.spiegelLesenSetzen(async () => new Map([['jaf_mem', new Map([['/profile/123.testfrau.html', JSON.stringify({ name: 'Testfrau', status: 'spiegel', ts: 2 })]])], ['jaf_log', new Map([['/profile/7.x.html', JSON.stringify({ n: 7 })]])]]));
    await BS3.memInit();
    const BS4 = window.__SC.Blockspeicher({ namen: ['jaf_log', 'jaf_ignored', 'jaf_accounts', 'jaf_checked', 'jaf_watch', 'jaf_mem'], bin: { name: 'jaf_flbin', re: /^jaf_fl[pait]_/ },
      idb: true, imRahmen: true, gesperrt: () => false, gm: g, roh: { get: g.get, del: g.del, list: g.list },
      fragen: async () => 'later', titel: (t) => t, melden: () => {}, zeit: String, binBereit: () => {} });
    BS4.spiegelLesenSetzen(async () => null);
    await BS4.memInit();
    return { spiegel: BS3.bigGet1('jaf_mem', '/profile/123.testfrau.html'), log: BS3.bigGet('jaf_log', {}), aus: !!BS3.MEM.ausSpiegel, bloecke: BS4.bigGet1('jaf_mem', '/profile/123.testfrau.html'), aus4: !!BS4.MEM.ausSpiegel };
  });
  assert.deepEqual(r3.spiegel, { name: 'Testfrau', status: 'spiegel', ts: 2 });
  assert.deepEqual(r3.log, { '/profile/7.x.html': { n: 7 } });
  assert.equal(r3.aus, true);
  assert.deepEqual(r3.bloecke, { name: 'Testfrau', status: 'blocked', ts: 1 }, 'ohne Schalter weiter aus den Blöcken');
  assert.equal(r3.aus4, false);
  await k.close(); await c.close(); await b.close();
});

// 0.18 (Framework 23): Rettungsanker im Kern (SC.Anker) – gepackte Kopie im Tampermonkey-Speicher, nur die gewählten
// Felder, Zusätze; nach dem Löschen der Datenbank zurückholen
test('Framework 23: SC.Anker – schreiben, Datenbank leeren, wiederherstellen', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-anker', schluessel: 'sc_test_anker_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' }, queue: { phys: 'c', keyPath: 'uid' } } });
    await T.DB.putMany('members', [{ uid: '1', nick: 'Eins', nl: 'eins', last: 5, avatar: 'x' }, { uid: '2', nick: 'Zwei', nl: 'zwei', last: 6 }]);
    await T.DB.put('queue', { uid: '9', ts: 1 });
    const G = { get: (k, d) => SC.gm('sc_test_' + k, d), set: (k, v) => SC.gs('sc_test_' + k, v) };
    const Lock = { take: async () => true, release: () => {} };
    const A = SC.Anker({ G, DB: T.DB, Lock, ablage: 'members', felder: ['uid', 'nick', 'last'], v: 2, bloecke: 4, norm: (t) => String(t).toLowerCase(), now: () => Date.now(), sleep: (ms) => new Promise((x) => setTimeout(x, ms)),
      zusatz: [{ k: 'mir_q', lesen: () => T.DB.all('queue'), zurueck: async (l) => { for (const it of l) await T.DB.put('queue', it); } }],
      frage: async () => true, meldung: () => ({ text: () => {}, weg: () => {} }), hinweis: () => {} });
    const meta = await A.schreiben(true);
    await T.DB.clear('members'); await T.DB.clear('queue');
    const ok = await A.wiederherstellen(true);
    const m1 = await T.DB.get('members', '1');
    return { n: meta.n, gepackt: /^H4sI/.test(SC.gm('sc_test_mir_m_' + A.block('1'), '')), ok, m1, q: (await T.DB.get('queue', '9')) || null, zahl: await T.DB.count('members') };
  });
  assert.equal(r.n, 2);
  assert.ok(r.gepackt, 'gzip im Tampermonkey-Speicher');
  assert.equal(r.ok, true);
  assert.deepEqual(r.m1, { uid: '1', nick: 'Eins', last: 5, nl: 'eins' }, 'nur gewählte Felder, Suchindex neu berechnet');
  assert.deepEqual(r.q, { uid: '9', ts: 1 });
  assert.equal(r.zahl, 2);
});

// 0.18 (Framework 24): „Ich“ in der gemeinsamen Ablage im Kern (SC.Ich) – gleiche Einträge wie bisher je Modul
test('Framework 24: SC.Ich – eintragen und lesen, ohne Ablage die Ersatzliste', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, alt = SC.SH.call, aufrufe = [];
    SC.SH.call = async (op, a) => { aufrufe.push([op, a.s, a.v && a.v.id, a.v && a.v.url]); if (op === 'all') return [{ id: 'poppen:5' }]; return { ok: true }; };
    await SC.Ich.eintragen({ pf: 'joyclub', uid: 9000, nick: 'Ich', url: 'https://www.joyclub.de/profile/9000.ich.html' });
    const l = await SC.Ich.liste([]);
    SC.SH.call = async () => { throw new Error('offline'); };
    const ersatz = await SC.Ich.liste([{ id: 'x' }]);
    SC.SH.call = alt;
    return { aufrufe, l, ersatz };
  });
  assert.deepEqual(r.aufrufe[0], ['put', 'ich', 'joyclub:9000', 'https://www.joyclub.de/profile/9000.ich.html']);
  assert.deepEqual(r.l, [{ id: 'poppen:5' }]);
  assert.deepEqual(r.ersatz, [{ id: 'x' }]);
});

// 0.18 (Framework 25): Kontobindung im Kern (SC.Kontobindung) – gleicher Ablauf für JOYclub und Poppen
test('Framework 25: SC.Kontobindung – binden, fremdes Konto, Übergabe, Zuordnen, App, Schnellweg', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const mk = (o) => {
      const st = { owner: o.owner || null, fragen: [], abgelehnt: [] };
      const kb = SC.Kontobindung(Object.assign({
        lesen: () => st.owner, schreiben: (x) => { st.owner = x; },
        ich: async () => o.me, erlaubt: () => o.erlaubt !== false, hatDaten: () => !!o.daten,
        abgelehnt: { lesen: (uid) => (o.abgelehnt || []).includes(uid), merken: (me) => st.abgelehnt.push(me.uid) },
        frage: async (art) => { st.fragen.push(art); return o.antwort === undefined ? 'yes' : o.antwort; },
        now: () => 1e12,
      }, o.extra || {}));
      return { kb, st };
    };
    const out = {};
    let t = mk({ me: { uid: '1', nick: 'A' } }); out.leer = [await t.kb.pruefen(), t.st.owner.uid, t.st.fragen.length];
    t = mk({ me: { uid: '1', nick: 'A2' }, owner: { uid: '1', nick: 'A', seit: 1 } }); out.gleich = [await t.kb.pruefen(), t.st.owner.nick];
    t = mk({ me: { uid: '2', nick: 'B' }, owner: { uid: '1', nick: 'A', seit: 1 } }); out.fremd = [await t.kb.pruefen(), t.kb.why, t.kb.gegen.nick, t.st.fragen.length];
    t = mk({ me: { uid: '2', nick: 'B' }, owner: { uid: '1', nick: 'A', seit: 1, handover: 1e12 - 1000 } }); out.uebergabe = [await t.kb.pruefen(), t.st.owner.uid, t.st.owner.prev.nick];
    t = mk({ me: { uid: '2', nick: 'B' }, owner: { uid: '1', nick: 'A', handover: 1e12 - 8 * 864e5 } }); out.abgelaufen = [await t.kb.pruefen(), t.st.fragen.length];
    t = mk({ me: { uid: '3', nick: 'C' }, daten: true, antwort: 'no' }); out.nein = [await t.kb.pruefen(), t.kb.why, t.st.abgelehnt];
    t = mk({ me: { uid: '3', nick: 'C' }, daten: true, antwort: null }); out.weg = [await t.kb.pruefen(), t.kb.why, t.st.abgelehnt.length, t.st.owner];
    t = mk({ me: { uid: '3', nick: 'C' }, daten: true, abgelehnt: ['3'] }); out.gemerkt = [await t.kb.pruefen(), t.kb.why, t.st.fragen.length];
    t = mk({ me: { uid: '4', nick: 'D' }, extra: { gedaechtnisBesitzer: () => ({ uid: '9', nick: 'Z' }) } }); out.gedaechtnis = [await t.kb.pruefen(), t.kb.gegen.nick];
    t = mk({ me: { uid: '2', nick: 'B' }, owner: { uid: '1', nick: 'A', handover: 5 }, erlaubt: false }); out.app = [await t.kb.pruefen(), t.st.owner.uid, t.st.owner.prev.uid];
    t = mk({ me: null }); out.ohne = [await t.kb.pruefen(), t.kb.why];
    let gemeldet = null;
    t = mk({ me: { uid: '2', nick: 'B' }, owner: { uid: '1', nick: 'A' }, extra: { ichSchnell: () => ({ uid: '1' }), nachSchnell: (me) => { gemeldet = me.uid; } } });
    out.schnell = [await t.kb.pruefen()]; await new Promise((res) => setTimeout(res, 20)); out.schnell.push(t.kb.state, gemeldet);
    t.kb.uebergeben(true); out.ueb = !!t.st.owner.handover; t.kb.uebergeben(false); out.ueb2 = !!t.st.owner.handover;
    return out;
  });
  assert.deepEqual(r.leer, [true, '1', 0]);
  assert.deepEqual(r.gleich, [true, 'A2']);
  assert.deepEqual(r.fremd, [false, 'other', 'A', 0]);
  assert.deepEqual(r.uebergabe, [true, '2', 'A']);
  assert.deepEqual(r.abgelaufen, [false, 0]);
  assert.deepEqual(r.nein, [false, 'refused', ['3']]);
  assert.deepEqual(r.weg, [false, 'offen', 0, null]);
  assert.deepEqual(r.gemerkt, [false, 'refused', 0]);
  assert.deepEqual(r.gedaechtnis, [false, 'Z']);
  assert.deepEqual(r.app, [true, '2', '1']);
  assert.deepEqual(r.ohne, [null, 'nologin']);
  assert.deepEqual(r.schnell, [true, 'off', '2']);
  assert.equal(r.ueb, true); assert.equal(r.ueb2, false);
});

// 0.18 (Framework 26): Rekorder der Testkonten im Kern (SC.Rekorder) – JOYclub, Poppen, xHamster
test('Framework 26: SC.Rekorder – Testkonto, Senden (25 Minuten, nur bei Änderung), Scan-Lauf', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, alt = { u: SC.haUrl, f: SC.haFrage };
    const gesendet = [];
    SC.haUrl = () => 'https://ha.test/api/webhook/abc#' + 'A'.repeat(43);
    SC.haFrage = async (u, p) => { if (p && p.platform === 'test') gesendet.push(p); return { ok: true, file: 'x.json', size: 2048 }; };   // nur eigene Aufrufe zählen (Seite meldet nebenher)
    const merk = {}, m = { get: (k) => merk[k], set: (k, v) => { merk[k] = v; } };
    let daten = { n: 1 }; const oks = [];
    const send = (manuell) => SC.Rekorder.senden({ pf: 'test', version: '9', konto: { uid: '1', nick: 'A' }, manuell, merk: m, daten: () => daten, signatur: (d) => String(d.n), ok: (a) => oks.push(a.file) });
    const a1 = await send(false), a2 = await send(false);
    merk.at = 0; const a3 = await send(false);
    daten = { n: 2 }; merk.at = 0; const a4 = await send(false);
    const a5 = await send(true);
    let gate = false; const on = await SC.Rekorder.testkonto({ konten: [await SC.sha16('test')], nick: 'Test', gate: { get: () => gate, set: (v) => { gate = v; } } });
    // Scan-Lauf: Schritt 1 laden, dann sammeln; @x überspringen
    let st = null; const geladen = []; let fertig = 0, hier = '';
    const L = SC.Rekorder.scanLauf({ lesen: () => st, schreiben: (x) => { st = x ? JSON.parse(JSON.stringify(x)) : null; }, log: { get: () => [], set: () => {} },
      schritte: () => ['/a', '', '@x'], aufloesen: () => '', istHier: (s) => s === hier, laden: (s) => { geladen.push(s); }, toast: () => {}, fertig: () => { fertig++; },
      sleep: async () => {}, scroll: () => {}, hoehe: () => 0 });
    await L.start(); const nachStart = [geladen.slice(), st.i];
    hier = '/a'; await L.tick(); const nachSammeln = st.i;
    await new Promise((res) => setTimeout(res, 1500));
    SC.haUrl = alt.u; SC.haFrage = alt.f;
    return { s: [a1, a2, a3, a4, a5], n: gesendet.length, p: gesendet[0], oks, on, gate, nachStart, nachSammeln, fertig, st };
  });
  assert.deepEqual(r.s, [true, false, false, true, true]);
  assert.equal(r.n, 3);
  assert.equal(r.p.kind, 'rec'); assert.equal(r.p.platform, 'test'); assert.deepEqual(r.p.account, { uid: '1', nick: 'A' });
  assert.deepEqual(r.oks, ['x.json']);
  assert.equal(r.on, true); assert.equal(r.gate, true);
  assert.deepEqual(r.nachStart, [['/a'], 0]);
  assert.equal(r.nachSammeln, 1);
  assert.equal(r.fertig, 1); assert.equal(r.st, null);
});

// 0.18 (Framework 27): Haushalt nie blockieren – ein Freigeben im Kern für JOYclub, Poppen, xHamster und EroNity
test('Framework 27: SC.Blockieren.haushaltFreigeben – nur Haushalt, Fehlschlag still, aus der Liste genommen', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, alt = SC.Regeln.imHaushalt;
    SC.Regeln.imHaushalt = (nick, pf, id) => nick === 'Haus' || (pf === 'poppen' && id === '7');
    const liste = new Set(['a', 'b', 'c', 'd']), info = { a: 'Haus', b: 'Fremd', c: '', d: 'Haus' }, vermerkt = [];
    const n = await SC.Blockieren.haushaltFreigeben([...liste], { pf: 'poppen', nick: (x) => info[x], id: (x) => (x === 'c' ? '7' : x),
      entsperren: async (x) => { if (x === 'd') throw new Error('weg'); return true; }, weg: (x) => liste.delete(x), vermerk: (x) => vermerkt.push(x) });
    SC.Regeln.imHaushalt = alt;
    return { n, rest: [...liste], vermerkt };
  });
  assert.equal(r.n, 2);
  assert.deepEqual(r.rest, ['b', 'd']);
  assert.deepEqual(r.vermerkt, ['a', 'c']);
});

// 0.18 (Framework 28): Textvorlagen-Abgleich im Kern (SC.Textvorlagen) – JOYclub mit Vorrang, Poppen ohne
test('Framework 28: SC.Textvorlagen – Übernahme, Konflikt mit JOYclub-Vorrang, Löschen, Zusammenführen, keine Doppel', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
    const t = {}; let n = 0;
    const call = async (op, a) => {
      if (op === 'all') return Object.values(t).map(clone);
      const key = op === 'del' ? a.k : a.v.id, cur = t[key], curRev = (cur && cur.rev) || 0;
      if (a.expect !== null && a.expect !== undefined && a.expect !== curRev) return { conflict: clone(cur) };
      if (a.expect === null && cur && !cur.deleted) return { conflict: clone(cur) };
      const v = op === 'del' ? Object.assign({}, cur || { id: key }, { deleted: true }) : Object.assign({}, a.v);
      if (op !== 'del') delete v.deleted;
      v.rev = curRev + 1; v.updatedAt = ++n; v.updatedBy = a.by; t[key] = v;
      return { ok: true, rev: v.rev, v: clone(v) };
    };
    const mk = (pf, vorrang) => {
      const P = { lokal: [], basis: {}, trash: [], seq: 0 };
      P.sync = () => SC.Textvorlagen.abgleich({ pf, vorrang, namensVergleich: vorrang, call, owner: pf + ':1', by: { pf }, max: 100,
        hash: (nm, tx) => String(nm).toLowerCase() + '|' + String(tx).replace(/\s+/g, ''),
        verweis: vorrang ? undefined : (x) => x.id,
        lokal: () => P.lokal.map((x) => Object.assign({}, x)),
        basis: { alle: () => clone(P.basis), setzen: (sid, b) => { P.basis[sid] = clone(b); } },
        sid: (L) => (vorrang ? 'j:' + L.lid : L.lid),
        anlegen: (x) => { const lid = vorrang ? 'n' + (++P.seq) : x.id; P.lokal.push({ lid, name: x.name, text: x.text, at: 0 }); return lid; },
        aendern: (lid, nm, tx) => { const x = P.lokal.find((y) => y.lid === lid); x.name = nm; x.text = tx; },
        loeschen: (lid) => { P.lokal = P.lokal.filter((y) => y.lid !== lid); },
        papierkorb: (x) => P.trash.push(x.why + ':' + x.text) });
      P.text = (nm) => (P.lokal.find((x) => x.name === nm) || {}).text;
      return P;
    };
    const J = mk('joyclub', true), Pp = mk('poppen', false), out = {};
    // 1) JOYclub legt an → Poppen bekommt sie
    J.lokal.push({ lid: '11', name: 'Gruß', text: 'Hallo', at: 1 });
    await J.sync(); await Pp.sync();
    out.a = [Object.keys(t).length, Pp.lokal.length, Pp.text('Gruß')];
    // 2) Poppen ändert → JOYclub übernimmt
    Pp.lokal[0].text = 'Hallo du'; Pp.lokal[0].at = 1e9;
    await Pp.sync(); await J.sync();
    out.b = J.text('Gruß');
    // 3) beide ändern: Poppen schreibt zuerst, JOYclub gewinnt trotzdem, Poppen übernimmt
    Pp.lokal[0].text = 'Hallo P'; Pp.lokal[0].at = 2e9; J.lokal[0].text = 'Hallo J';
    await Pp.sync(); await J.sync(); await Pp.sync();
    out.c = [J.text('Gruß'), Pp.text('Gruß'), J.trash.slice(-1)[0]];
    // 4) zweite Vorlage gleichen Inhalts auf beiden Seiten vor dem ersten Abgleich → kein Doppel
    J.lokal.push({ lid: '12', name: 'Tschüss', text: 'Bis bald', at: 1 }); Pp.lokal.push({ lid: 'p-x', name: 'Tschüss', text: 'Bis bald', at: 1 });
    await J.sync(); await Pp.sync(); await J.sync();
    out.d = [J.lokal.filter((x) => x.name === 'Tschüss').length, Pp.lokal.filter((x) => x.name === 'Tschüss').length, Object.values(t).filter((x) => !x.deleted && x.name === 'Tschüss').length];
    // 5) Poppen löscht → Löschmarke, JOYclub (unverändert) löscht auch
    Pp.lokal = Pp.lokal.filter((x) => x.name !== 'Gruß');
    await Pp.sync(); await J.sync();
    out.e = [J.lokal.some((x) => x.name === 'Gruß'), Object.values(t).some((x) => x.name === 'Gruß' && x.deleted)];
    // 6) Zusammenführen reiner Ergänzungen
    out.f = SC.Textvorlagen.zusammenfuehren('A\n\nB', 'A\n\nX\n\nB', 'A\n\nB\n\nY');
    // 7) JOYclub löscht, Poppen hat inzwischen geändert → JOYclub gewinnt (Löschmarke), Poppens Fassung im Papierkorb
    J.lokal = J.lokal.filter((x) => x.name !== 'Tschüss');
    const pt = Pp.lokal.find((x) => x.name === 'Tschüss'); pt.text = 'Bis bald!'; pt.at = 3e9;
    await Pp.sync(); await J.sync(); await Pp.sync();
    out.g = [J.lokal.some((x) => x.name === 'Tschüss'), Pp.lokal.some((x) => x.name === 'Tschüss'), J.trash.some((x) => /Bis bald!/.test(x))];
    // 8) zwei Poppen-Geräte (ohne JOYclub) ergänzen dieselbe Vorlage → zusammengeführt
    const P2 = mk('poppen', false);
    Pp.lokal.push({ lid: 'p-m', name: 'Liste', text: 'A\n\nB', at: 1 }); await Pp.sync(); await P2.sync();
    Pp.lokal.find((x) => x.lid === 'p-m').text = 'A\n\nX\n\nB'; Pp.lokal.find((x) => x.lid === 'p-m').at = 4e9;
    P2.lokal.find((x) => x.lid === 'p-m').text = 'A\n\nB\n\nY'; P2.lokal.find((x) => x.lid === 'p-m').at = 5e9;
    await Pp.sync(); await P2.sync(); await Pp.sync();
    out.h = [Pp.text('Liste'), P2.text('Liste')];
    return out;
  });
  assert.deepEqual(r.a, [1, 1, 'Hallo']);
  assert.equal(r.b, 'Hallo du');
  assert.deepEqual(r.c.slice(0, 2), ['Hallo J', 'Hallo J']);
  assert.match(r.c[2], /Hallo P/);
  assert.deepEqual(r.d, [1, 1, 1]);
  assert.deepEqual(r.e, [false, true]);
  assert.equal(r.f, 'A\n\nX\n\nB\n\nY');
  assert.deepEqual(r.g, [false, false, true]);
  assert.deepEqual(r.h, ['A\n\nX\n\nB\n\nY', 'A\n\nX\n\nB\n\nY']);
});

// 0.18 (Framework 29): Dateien speichern im Kern (SC.Datei)
test('Framework 29: SC.Datei – speichern (Text und Objekt), Zeitstempel', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, klicks = [], blobs = [];
    const altK = HTMLAnchorElement.prototype.click, altU = URL.createObjectURL;
    HTMLAnchorElement.prototype.click = function () { klicks.push(this.download); };
    URL.createObjectURL = (b) => { blobs.push(b); return 'blob:x'; };
    SC.Datei.speichern('a.json', { x: 1 }); SC.Datei.speichern('b.txt', 'hallo', 'text/plain');
    HTMLAnchorElement.prototype.click = altK; URL.createObjectURL = altU;
    return { klicks, texte: await Promise.all(blobs.map((b) => b.text())), typ: blobs[1].type, st: SC.Datei.stempel(new Date(2026, 11, 3, 9, 5)), tag: SC.Datei.stempel(new Date(2026, 0, 2), false) };
  });
  assert.deepEqual(r.klicks, ['a.json', 'b.txt']);
  assert.deepEqual(r.texte, ['{"x":1}', 'hallo']);
  assert.match(r.typ, /^text\/plain/);
  assert.equal(r.st, '2026-12-03_0905'); assert.equal(r.tag, '2026-01-02');
});

// 0.18 (Framework 30): Termin-Zeilen im Kern (SC.Termine) – ein Leser für JOYclub, Poppen, xHamster
test('Framework 30: SC.Termine – Zeitraum, laufend, zweistelliges Jahr, Link, Reihenfolge, max', async () => {
  const r = await page.evaluate(() => {
    const T = window.__SC.Termine, heute = new Date(2026, 11, 13);
    const text = ['10.12.2026 - Alt - vorbei', '12.-15.12.2026 - Club A - läuft noch', '20.12.26 - Club B - Party - www.joyclub.de/event/1.x.html',
      'Quatsch', '18.12.2026 - Club C', '01.01.2027 - Club D - Neujahr', '02.01.2027 - E', '03.01.2027 - F', '04.01.2027 - G'].join('\n');
    const k = T.kommende(text, { heute });
    const z = T.zeile('28.12.2026 - 02.01.2027 - Urlaub');
    return { n: k.list.length, bad: k.bad, wo: k.list.map((t) => t.wo), link: k.list.find((t) => t.wo === 'Club B').link, z: [z.day, z.end.getFullYear(), z.wo] };
  });
  assert.equal(r.n, 5);
  assert.equal(r.bad, 1);
  assert.deepEqual(r.wo, ['Club A', 'Club C', 'Club B', 'Club D', 'E']);
  assert.equal(r.link, 'https://www.joyclub.de/event/1.x.html');
  assert.deepEqual(r.z, ['2026-12-28', 2027, 'Urlaub']);
});

// 0.18 (Framework 31): gemeinsame Zeilen des Prüflaufs im Kern (SC.Prueflauf)
test('Framework 31: SC.Prueflauf.gemeinsam – Konto, Kontobindung, Ablage, Vorlagen, Termine; zählen', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC, rows = [];
    await SC.Prueflauf.gemeinsam('poppen', (grp, name, st, info) => rows.push({ grp, name, st, info }), { ich: { uid: '1', nick: 'A' }, besitzer: { uid: '2', nick: 'B' } });
    const rows2 = [];
    await SC.Prueflauf.gemeinsam('poppen', (grp, name, st) => rows2.push({ name, st }), { ich: { uid: '1', nick: 'A' }, besitzer: { uid: '1', nick: 'A' } });
    return { namen: rows.map((x) => x.name), bindung: rows.find((x) => x.name === 'Kontobindung').st, bindung2: rows2.find((x) => x.name === 'Kontobindung').st, z: SC.Prueflauf.zaehlen([{ st: 'ok' }, { st: 'warn' }, { st: 'err' }, { st: 'ok' }]) };
  });
  for (const n of ['Angemeldet', 'Kontobindung', 'Gemeinsame Ablage erreichbar', 'Fickliste (Format 3)', 'Textvorlagen lesbar', 'Termin-Datei']) assert.ok(r.namen.includes(n), n);
  assert.equal(r.bindung, 'err'); assert.equal(r.bindung2, 'ok');
  assert.deepEqual(r.z, { err: 1, warn: 1, ok: 2 });
});

// 0.18 (Speicher): Rettungsanker zugeschnitten – Notiz in blk nicht im Anker; beim Zurückholen bleibt sie in einem vorhandenen Eintrag
test('Speicher: SC.Anker mit zuschnitt – blk ohne Notiz, Zusammenführen eine Ebene tief', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-anker2', schluessel: 'sc_test_anker2_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' } } });
    await T.DB.putMany('members', [{ uid: '1', nick: 'Eins', nl: 'eins', last: 5, blk: { at: 3, src: 'Suche', note: 'lang' } }, { uid: '2', nick: 'Zwei', nl: 'zwei', last: 6, blk: { at: 4, note: 'x' } }]);
    const G = { get: (k, d) => SC.gm('sc_test2_' + k, d), set: (k, v) => SC.gs('sc_test2_' + k, v) };
    const A = SC.Anker({ G, DB: T.DB, Lock: { take: async () => true, release: () => {} }, ablage: 'members', felder: ['uid', 'nick', 'last', 'blk'], v: 3, bloecke: 2,
      norm: (t) => String(t).toLowerCase(), now: () => Date.now(), sleep: (ms) => new Promise((x) => setTimeout(x, ms)),
      zuschnitt: (x) => { if (x.blk && x.blk.note != null) { const { note, ...b } = x.blk; x.blk = b; } return x; },
      frage: async () => true, meldung: () => ({ text: () => {}, weg: () => {} }), hinweis: () => {} });
    await A.schreiben(true);
    const roh = JSON.parse(await new Response(new Blob([SC.unb64(SC.gm('sc_test2_mir_m_' + A.block('1'), ''))]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    // Eintrag 1 bleibt (älter), Eintrag 2 fehlt → zurückholen
    await T.DB.put('members', { uid: '1', nick: 'Eins', nl: 'eins', last: 1, blk: { at: 3, src: 'Suche', note: 'lang' } });
    await T.DB.del('members', '2');
    await A.wiederherstellen(false);
    return { notizImAnker: roh.some((x) => x.blk && 'note' in x.blk), m1: await T.DB.get('members', '1'), m2: await T.DB.get('members', '2') };
  });
  assert.equal(r.notizImAnker, false);
  assert.equal(r.m1.blk.note, 'lang', 'vorhandene Notiz bleibt');
  assert.equal(r.m1.last, 5);
  assert.deepEqual(r.m2.blk, { at: 4 });
});

// 0.18 (Framework 32): Abgleich der Sperrliste planen (SC.Sperrliste.plan) – von Hand Gesperrte bleiben unberührt
test('Framework 32: SC.Sperrliste.plan – Plattform- und Script-Vorrang, von Hand, Whitelist, bestätigt fehlend', async () => {
  const r = await page.evaluate(() => {
    const P = window.__SC.Sperrliste.plan;
    const liste = [{ id: 'a', eigen: { at: 1 } }, { id: 'b', eigen: null }, { id: 'c', eigen: { at: 2 } }, { id: 'd', eigen: { at: 3 } }, { id: 'e', eigen: null }];
    const gd = new Map([['c', { gesperrt: true }], ['d', { entsperrt: true }], ['e', { gesperrt: true, white: true }], ['x', { gesperrt: true }], ['y', { gesperrt: true, white: true }], ['z', { gesperrt: true }]]);
    const fehlt = (id) => id !== 'z';   // z fehlt beim Blättern, steht aber in der Nummernliste
    return { pf: P({ modus: 'plattform', liste, gedaechtnis: gd, bestaetigtFehlt: fehlt }), sc: P({ modus: 'script', liste, gedaechtnis: gd, bestaetigtFehlt: fehlt, notizen: true, notizPasst: (id) => id !== 'c' }) };
  });
  assert.deepEqual(r.pf.uebernehmen, ['a', 'd']);
  assert.deepEqual(r.pf.vermerken, ['b']);
  assert.deepEqual(r.pf.entsperrtVermerken, ['x', 'y']);
  assert.deepEqual(r.pf.entsperren, []);
  assert.deepEqual(r.sc.entsperren, ['d', 'e'], 'nur Skript-Sperren; b (von Hand) bleibt');
  assert.deepEqual(r.sc.notizen, ['c']);
  assert.deepEqual(r.sc.nachsperren, ['x']);
  assert.deepEqual(r.sc.entsperrtVermerken, ['y']);
});

// 0.18 (Framework 33): Moppel-Stufe im Kern (SC.Scans.moppelVon) – BMI entscheidet, ohne BMI höchstens Stufe 1,
//  Plattformen ohne Vermessung (xHamster) nur über den Körpertyp
test('Framework 33: SC.Scans.moppelVon – BMI, Figur, Körpertyp, Plattform ohne Vermessung', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC, s = SC.Regeln.load();
    s.moppel = Object.assign({}, s.moppel, { bmi: [25, 40, 45] });
    SC.Plattform.setzen('t_mess', { kann: { vermessen: true } });
    SC.Plattform.setzen('t_ohne', { kann: { vermessen: false } });
    const m = (pf, a, sonst) => SC.Scans.moppelVon(pf, a, s, sonst);
    return [m('t_mess', { bmi: 26 }), m('t_mess', { bmi: 41 }), m('t_mess', { bmi: 50 }), m('t_mess', { bmi: 22, plus: true }),
      m('t_mess', { fig: { p: [{ h: 160, w: 120, g: 'w' }] } }), m('t_mess', { plus: true }), m('t_mess', {}), m('t_mess', {}, -1),
      m('t_ohne', { bmi: 50, plus: true }), m('t_ohne', { bmi: 50 }), m('unbekannt', { bmi: 41 }),
      // Klarstellung Nutzer 13.12.: Stufe laut Plattform (EroNity Übergewichtig = 2) gilt ohne Vermessung; BMI gewinnt immer
      m('t_mess', { figur: 2 }), m('t_mess', { figur: 2, bmi: 26 }), m('t_mess', { figur: 1, bmi: 46 }), m('t_ohne', { figur: 2, bmi: 26 })];
  });
  assert.deepEqual(r, [1, 2, 3, 0, 3, 1, 0, -1, 1, 0, 2, 2, 1, 3, 2]);
});

test('Framework 33: SC.Scans.vermessenMerken – Tatsache und Stufe je Ich, ohne Größe nur die Stufe', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC;
        const a = SC.Scans.vermessenMerken('poppen', { uid: '90001', nick: 'N1', typ: 'Frau' }, { at: Date.now(), p: [{ h: 160, w: 120, g: 'w' }] }, { ich: 'i:ich1' });
    const b = SC.Scans.vermessenMerken('poppen', { uid: '90002', nick: 'N2', typ: 'Frau' }, null, { ich: 'i:ich1', plus: true });
    const c = SC.Scans.vermessenMerken('poppen', { uid: '90003', nick: 'N3', typ: 'Frau' }, null, { ich: 'i:ich1', stufe: 2, bmi: 41 });
    const d = SC.Scans.vermessenMerken('poppen', { uid: '90004', nick: 'N4', typ: 'Frau' }, { at: Date.now(), p: [{}] }, { ich: 'i:ich1', immer: true, sonst: 0 });
    SC.Scans.pufferLeeren && SC.Scans.pufferLeeren(true);
    return { a, b, c, d, f4: !!SC.F3.view().konto[SC.FL.kontoId('poppen', '90004')], f1: !!SC.Scans.fakt('poppen', '90001'), f2: !!SC.Scans.fakt('poppen', '90002') };
  });
  assert.deepEqual(r.a, { stufe: 3, bmi: 46.9 });
  assert.deepEqual(r.b, { stufe: 1, bmi: null });
  assert.deepEqual(r.c, { stufe: 2, bmi: 41 });
  assert.equal(r.f1, true, 'Tatsache abgelegt');
  assert.equal(r.f2, false, 'ohne Größe keine Tatsache');
  assert.deepEqual(r.d, { stufe: 0, bmi: null }, 'EroNity: ohne Angaben „kein Moppel“ merken');
  assert.equal(r.f4, true, 'immer: Tatsache auch ohne Größe');
});

// 0.18 (Framework 34): Gruppen-Scan im Kern (SC.Gruppen.lauf) – Reihenfolge nach „zuletzt erledigt“, Abschalten, Fehler, Abbruch
test('Framework 34: SC.Gruppen.lauf – Reihenfolge, nur vollständige als erledigt, Fehler zählen, Abbruch', async () => {
  const r = await page.evaluate(async () => {
    const G = window.__SC.Gruppen;
    const gruppen = [{ key: 'a', name: 'A' }, { key: 'b', name: 'B' }, { key: 'c', name: 'C' }, { key: 'd', name: 'D' }];
    const erl = { b: { ts: 5 }, a: { ts: 9 } };
    const reihe = G.reihenfolge(gruppen, (g) => g.key !== 'd', erl).map((g) => g.key);
    const besucht = [], gemerkt = [];
    const st = await G.lauf({ gruppen, an: (g) => g.key !== 'd', erledigt: { lesen: () => erl, merken: (g) => gemerkt.push(g.key) },
      bearbeiten: async (g) => { besucht.push(g.key); if (g.key === 'b') throw new Error('kaputt'); return { komplett: g.key !== 'a' }; } });
    let stopp = false; const besucht2 = [];
    const st2 = await G.lauf({ gruppen, stop: () => stopp, bearbeiten: async (g) => { besucht2.push(g.key); stopp = true; return { komplett: true }; } });
    let fatal = null; try { await G.lauf({ gruppen, bearbeiten: async () => { const e = new Error('Sperre'); e.fatal = true; throw e; } }); } catch (e) { fatal = e.message; }
    return { reihe, besucht, gemerkt, st, besucht2, st2, fatal };
  });
  assert.deepEqual(r.reihe, ['c', 'b', 'a'], 'nie erledigte zuerst, dann die älteste, d abgeschaltet');
  assert.deepEqual(r.besucht, ['c', 'b', 'a']);
  assert.deepEqual(r.gemerkt, ['c'], 'a nicht vollständig, b fehlerhaft');
  assert.deepEqual(r.st, { gruppen: 3, bearbeitet: 2, komplett: 1, fehler: 1, abgebrochen: false });
  assert.deepEqual(r.besucht2, ['a']);
  assert.equal(r.st2.abgebrochen, true);
  assert.equal(r.fatal, 'Sperre', 'schwere Fehler brechen ab');
});

// 0.18 (test44): Testlauf aus dem Speicher gilt immer (auch ohne passenden Werkswert) – Poppen und JOYclub sehen dasselbe
test('Regeln: gespeicherter Testlauf gilt auch ohne src', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC; const K = SC.Regeln.K; const alt = SC.gm(K, {});
    SC.gs(K, Object.assign({}, alt, { 'expert.dryRun': { v: true } }));
    const an = SC.Regeln.load().expert.dryRun;
    SC.gs(K, Object.assign({}, alt, { 'expert.dryRun': { v: false } }));
    const aus = SC.Regeln.load().expert.dryRun;
    SC.gs(K, alt);
    return { an, aus };
  });
  assert.deepEqual(r, { an: true, aus: false });
});

// 0.18 (Framework 35): Leitung einer Gruppe abgleichen (SC.Gruppen.leitung)
test('Framework 35: SC.Gruppen.leitung – neu, weiter, entsperren, ehemalig, eigenes Konto übergangen', async () => {
  const r = await page.evaluate(async () => {
    const G = window.__SC.Gruppen;
    const vermerkt = new Set(['2', '9']); const gesperrt = new Set(['3']); const log = [];
    const res = await G.leitung({
      gruppe: { key: 'g1', name: 'Gruppe Eins' }, ich: '1',
      aktuelle: [{ id: '1', name: 'Ich' }, { id: '2', name: 'B', rolle: 'moderator' }, { id: '3', name: 'C', rolle: 'owner' }],
      bekannt: ['2', '9'],
      setzen: async (p) => { const neu = !vermerkt.has(p.id); vermerkt.add(p.id); return neu; },
      gesperrt: (p) => gesperrt.has(p.id),
      entsperren: async (p, grund) => { log.push(grund); gesperrt.delete(p.id); return true; },
      entfernen: async (id) => { vermerkt.delete(id); return { id }; },
    });
    return { res, vermerkt: [...vermerkt].sort(), log };
  });
  assert.deepEqual(r.res, { neu: 1, weiter: 1, ehemalig: [{ id: '9' }], entsperrt: 1 });
  assert.deepEqual(r.vermerkt, ['2', '3']);
  assert.deepEqual(r.log, ['weil Besitzer von Gruppe Eins']);
});

// 0.18 (Framework 36): Name der Quallen-Liste im Kern
test('Framework 36: SC.Karte.quallenName – Mehrzahl der höchsten Stufe, sonst „Quallen“', async () => {
  const r = await page.evaluate(() => {
    const K = window.__SC.Karte;
    return [K.quallenName({ moppel: { labels: ['Mollig', 'Mollige', 'Mastschwein', 'Mastschweine', 'Qualle', 'Quallen'] } }),
      K.quallenName({ moppel: { labels: ['a', 'b', 'c', 'd', 'XXL', ''] } }), K.quallenName({}), K.quallenName({ moppel: { labels: ['', '', '', '', '', '  Wale '] } })];
  });
  assert.deepEqual(r, ['Quallen', 'Quallen', 'Quallen', 'Wale']);
});

// 0.18 (Framework 38): Notiz-Teile im Kern (JOYclub Zeilen, Poppen „ / “)
test('Framework 38: SC.Notiz.setzen/teile – Zeilen und Abschnitte', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const N = window.__SC.Notiz, weg = (l) => /ignoriert am/.test(l);
    return {
      a: N.setzen('Hand\n\nOpa ignoriert am 1.1.2026\n', { weg, zeile: 'WL' }),
      b: N.setzen('Hand\nWL', { weg, zeile: 'WL' }).wert,
      c: N.setzen('Hand', { weg }).entfernt.length,
      d: N.setzen('Abgelehnt in "G" am 1.1.2026 / Hand', { weg: (x) => /^Abgelehnt in/.test(x), zeile: 'Angenommen in "G" am 2.1.2026', vorn: true, trenner: ' / ' }).wert,
      e: N.teile(' a /  b / ', ' / '),
      f: N.setzen('A\n\n', { zeile: 'L' }).wert,
    };
  });
  assert.deepEqual(r.a, { wert: 'Hand\nWL', entfernt: ['Opa ignoriert am 1.1.2026'] });
  assert.equal(r.b, 'Hand\nWL');
  assert.equal(r.c, 0);
  assert.equal(r.d, 'Angenommen in "G" am 2.1.2026 / Hand');
  assert.deepEqual(r.e, ['a', 'b']);
  assert.equal(r.f, 'A\nL');
  await ctx.close();
});

// 0.18 Rückfall-Runde 1: Fickliste zeigte „Elisa Dreams · female“ (englisches Wort eines xHamster-Kontos)
test('Fickliste: Typwort fremder Plattformen nie roh (female → Frau)', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => ['female', 'male', 'couple', 'Paar', 'w'].map((typ) => window.__SC.FL.kontoAngaben({ pf: 'xhamster', id: 'xhamster:x', staende: [{ typ }] }).typWort));
  assert.deepEqual(r, ['Frau', 'Mann', 'Paar', 'Paar', 'Frau']);
  await ctx.close();
});

// 0.18 Framework 39: vom Skript geöffnete Fenster bekommen eine eigene Tab-Kennung (sonst gelten fremde Sperren als eigene)
test('Framework 39: SC.TAB_ID neu in einem „jaf-fresh“-Fenster, sonst beständig', async () => {
  const init = "try { if (!sessionStorage.getItem('t_init')) { sessionStorage.setItem('t_init', '1'); sessionStorage.setItem('sc_tab_id', 'vomOeffner'); window.name = 'jaf-fresh-1'; } } catch (e) {} window.__scTest = (SC) => { window.__SC = SC; };";
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init });
  await wait(1500);
  const a = await page.evaluate(() => window.__SC.TAB_ID);
  assert.notEqual(a, 'vomOeffner');
  await page.reload(); await wait(1500);
  const b = await page.evaluate(() => window.__SC.TAB_ID);
  assert.equal(b, a, 'nach dem Neuladen im selben Fenster gleich');
  await ctx.close();
});

// 0.18 Framework 40: automatische Whitelist aus Listen – Wegfall mit Schonfrist (JOYclub 30 Tage) oder sofort (Poppen)
test('Framework 40: SC.AutoWhite.abgleich', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const A = window.__SC.AutoWhite, T = 1e12, TAG = 864e5;
    const bisher = new Map([['a', T - 40 * TAG], ['b', T - 5 * TAG], ['c', T - 40 * TAG]]);
    return { joy: A.abgleich({ bisher, vorhanden: ['c', 'd'], jetzt: T, schonfrist: 30 * TAG }), pop: A.abgleich({ bisher, vorhanden: new Set(['c']), jetzt: T }) };
  });
  assert.deepEqual(r.joy, { setzen: ['c', 'd'], weg: ['a'] });
  assert.deepEqual(r.pop, { setzen: ['c'], weg: ['a', 'b'] });
  await ctx.close();
});

// 0.18 Framework 42: Datum/Uhrzeit im Kern
test('Framework 42: SC.datum, SC.uhrzeit, SC.isoTag', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => { const d = new Date(2026, 0, 5, 7, 3); const S = window.__SC; return [S.datum(d), S.uhrzeit(d.getTime()), S.isoTag(d), S.Geburt ? 'g' : '']; });
  assert.deepEqual(r, ['05.01.2026', '07:03', '2026-01-05', 'g']);
  await ctx.close();
});

// 0.18 Framework 43: Opa/Oma und Ruhrgebiet im Kern
test('Framework 43: SC.OpaText', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body><div id="jaf-x" title="Opa-Scan starten">Opa-Schutz: 3 blockierte Opas</div><div id="fremd">Opa-Schutz</div></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const O = window.__SC.OpaText;
    const a = [O.wort({}), O.wort({ mann: true }), O.wort({ ruhr: true }), O.wort({ mann: true, ruhr: true }),
      O.text('Opa-Scan · 2 blockierte Opas', { mann: true }), O.text('Opa-Scan · Opas', { ruhr: true }), O.text('Opa-Liste', {})];
    O.nachziehen('#jaf-x', (t) => O.text(t, { mann: true }), '__t');
    return { a, x: document.getElementById('jaf-x').textContent, ti: document.getElementById('jaf-x').title, f: document.getElementById('fremd').textContent };
  });
  assert.deepEqual(r.a, ['Opa', 'Oma', 'Oppa', 'Omma', 'Oma-Scan · 2 blockierte Omas', 'Oppa-Scan · Oppas', 'Opa-Liste']);
  assert.equal(r.x, 'Oma-Schutz: 3 blockierte Omas');
  assert.equal(r.ti, 'Oma-Scan starten');
  assert.equal(r.f, 'Opa-Schutz');
  await ctx.close();
});

// 0.18 Framework 44: Grenzen je Quelle im Kern (eine Ausweich-Reihenfolge)
test('Framework 44: SC.Regeln.grenzen/grenzenAus', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const R = window.__SC.Regeln;
    const set = { interaktionen: [40, 50, 60], suche: [41, 51, 61], global: [42, 52, 62] };
    return [R.grenzenAus(set, 'suche', { expert: {} }), R.grenzenAus(set, 'suche', { expert: { sharedLimits: true } }), R.grenzenAus({ interaktionen: [1, 2, 3] }, 'party', { expert: {} }),
      R.grenzenAus({ global: [7, 8, 9] }, 'suche', { expert: {} }), R.grenzenAus(null, 'suche', { expert: {} })];
  });
  assert.deepEqual(r.slice(0, 4), [[41, 51, 61], [42, 52, 62], [1, 2, 3], [7, 8, 9]]);
  assert.equal(r[4].length, 3);
  await ctx.close();
});

// 0.18 Framework 45: Bedarf des Hintergrundscans und Scroll-Kasten im Kern
test('Framework 45: SC.Scans.bedarf, SC.scrollKasten', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body><div id="k" style="height:100px;overflow-y:auto"><div style="height:500px"><i id="in">x</i></div></div></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const S = window.__SC, g = (ig, vis) => ({ m: { ignore: ig, visual: vis }, w: { ignore: false, visual: false }, p: { ignore: false, visual: false } });
    S.Plattform.setzen('testpf', { kann: { vermessen: true } });
    return [
      S.Scans.bedarf('testpf', { s: { on: true, groups: g(true, true) }, moppel: true, nachrichten: 'markieren' }),
      S.Scans.bedarf('xhamster', { s: { on: true, groups: g(false, true) }, moppel: true, nachrichten: 'aus' }),
      S.Scans.bedarf('testpf', { s: { on: false, groups: g(true, true) }, nachrichten: 'loeschen', vorne: ['Anfragen'] }),
      S.Scans.bedarf('testpf', { s: { on: true, groups: g(false, true) }, nachrichten: 'ausblenden', aufraeumenAuch: true }),
      S.scrollKasten(document.getElementById('in')).id,
    ];
  });
  assert.deepEqual(r, [['Blockieren', 'Vermessen', 'Aufräumen'], [], ['Anfragen'], ['Aufräumen'], 'k']);
  await ctx.close();
});

// 0.18 Framework 46: Eingabefelder der Seite beschreiben im Kern
test('Framework 46: SC.eingabeSetzen/eingabeEinfuegen', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body><input id="i"><textarea id="t">A\nB</textarea></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const S = window.__SC, i = document.getElementById('i'), t = document.getElementById('t'); const ev = [];
    i.addEventListener('input', () => ev.push('in')); i.addEventListener('change', () => ev.push('ch')); t.addEventListener('change', () => ev.push('tch'));
    S.eingabeSetzen(i, 'hallo');
    t.setSelectionRange(1, 1); S.eingabeEinfuegen(t, 'X');
    return { i: i.value, t: t.value, ev, pos: t.selectionStart };
  });
  assert.deepEqual(r, { i: 'hallo', t: 'A\nX\nB', ev: ['in', 'ch'], pos: 3 });
  await ctx.close();
});

// 0.18 Framework 47: AWO-Rechnung im Kern (vorher JOYclub, Poppen, EroNity je eigen)
test('Framework 47: SC.Awo.rechnen', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body></body></html>', api: () => null, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await wait(1500);
  const r = await page.evaluate(() => {
    const A = window.__SC.Awo, quota = { m: [33, 66, 95], w: [95, 95, 95], p: [90, 90, 90] }, gewicht = [67, 0, 33];
    const e = [{ gk: 'm', st: 1 }, { gk: 'm', st: 3 }, { gk: 'w', st: 3 }, { gk: 'p', st: 2 }, { gk: 'p', st: 3 }];
    const a = A.rechnen(e, { quota, gewicht });
    const b = A.rechnen(e, { quota, gewicht, unsichtbar: 5 });
    return { a: a.wert, aAnteil: Math.round(a.anteil * 1e6), mShare: Math.round(a.gruppen.m.share * 1e6), mCnt: a.gruppen.m.cnt, b: b.wert, leer: A.rechnen([], { quota, gewicht }).wert };
  });
  // m: exp .33+.95=1.28, exp3 .95 → .7421875; p: exp .9+.9=1.8, exp3 .9 → .5; AWO = (67·.7421875+33·.5)/100 = .66226…
  assert.equal(r.mShare, 742188);
  assert.equal(r.a, 66.2);
  assert.deepEqual(r.mCnt, [1, 0, 1]);
  assert.ok(r.b > r.a, 'Unsichtbare erhöhen den Anteil');
  assert.equal(r.leer, null);
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): eine Fortschrittszeile für alle Scans – Treffer inkl. schon blockierter, Rest „neu zu blockieren“
test('SC.Scans.zeile: Treffer, schon blockiert, neu, blockiert; Probelauf', async () => {
  const r = await page.evaluate(() => {
    const z = window.__SC.Scans.zeile;
    return [
      z({ was: 'Blockieren: male 78', seite: 5, gesehen: 120, treffer: 40, schon: 37, blockiert: 2 }),
      z({ seite: 140, seiten: 500, gesehen: 5815, treffer: 270, probe: true }),
      z({ gesehen: 0, treffer: 0 }),
    ];
  });
  assert.deepEqual(r, [
    'Blockieren: male 78: Seite 5 · 120 gesehen · 40 Treffer (37 schon blockiert) · 3 neu zu blockieren · 2 blockiert',
    'Seite 140 von 500 · 5.815 gesehen · 270 Treffer · 270 würden blockiert',
    '0 gesehen · 0 Treffer · 0 neu zu blockieren',
  ]);
});

test('Scan-Fenster: Zahlen-Tabelle wie bei Poppen (SC.Scans.zahlen + lauf.zahlen)', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC;
    const z = SC.Scans.zahlen({ gesehen: 120, treffer: 40, schon: 37, blockiert: 2, weiss: 4 });
    const l = SC.ScanDialog.lauf({ pf: 'xhamster', titel: 'Test' });
    l.zahlen(z);
    const t = [...document.querySelectorAll('.sc-sd-zahlen span')].map((x, i) => x.textContent + '=' + document.querySelectorAll('.sc-sd-zahlen b')[i].textContent);
    document.querySelector('.sc-sd-hg').remove();
    return { z, t, probe: SC.Scans.zahlen({ gesehen: 5, treffer: 2, probe: true }).map((x) => x[0]), kurz: SC.Scans.zeile({ was: 'X', seite: 3, seiten: 9, gesehen: 1, treffer: 1, kurz: true }) };
  });
  assert.deepEqual(r.t, ['Mitglieder gelesen=120', 'Über der Grenze=40', 'Schon blockiert=37', 'Neu zu blockieren=3', 'Blockiert=2', 'Whitelist=4']);
  assert.deepEqual(r.probe, ['Mitglieder gelesen', 'Über der Grenze', 'Schon blockiert', 'Würden blockiert']);
  assert.equal(r.kurz, 'X · Seite 3 von 9');
});

// 0.18 (Nutzer 14.12., „DoMemberScan“): Mitglieder-Scan im Kern mit einem Spiel-Adapter
test('SC.Mitgliederscan: Schritte, Seiten, Bewertung, schon blockiert, Blockieren, Höchstzahl, Abbruch nach Fehlern', async () => {
  const r = await page.evaluate(async () => {
    const MS = window.__SC.Mitgliederscan;
    const seiten = { '1:1': { liste: [{ id: 1, a: 70 }, { id: 2, a: 30 }, { id: 3, a: 80 }, { id: 4, a: 75, weg: 1 }], weiter: 'x' }, '1:2': { liste: [{ id: 5, a: 90 }], weiter: '' }, '2:1': { liste: [{ id: 6, a: 66 }], weiter: '' } };
    const mk = (o = {}) => {
      let st = { mode: 'block', max: 99, schritt: 1, seite: 1, ...o.st };
      const blockiert = [];
      const A = {
        lesen: () => st, schreiben: (x) => { st = x; },
        schritt: (x) => x.schritt <= 2,
        holen: async (x) => seiten[`${x.schritt}:${x.seite}`] || { liste: [] },
        person: (u) => ({ id: u.id, alter: u.a, weg: u.weg }),
        pruefen: (p) => (p.weg ? 'gelöscht' : ''),
        urteil: (p) => ({ ignore: p.alter >= 50, grund: 'unter der Grenze' }),
        gesperrt: (p) => p.id === 3,
        blockieren: async (p) => (o.kaputt ? { ok: false, msg: 'nein' } : (blockiert.push(p.id), { ok: true })),
        nachBlock: (p, u, res, x) => { x.verified = true; return ''; },
        weiter: (x, n) => { if (n) x.seite++; else { x.schritt++; x.seite = 1; } },
        pause: async () => {},
      };
      return { A, get st() { return st; }, blockiert };
    };
    const a = mk(); const wa = await MS.lauf(a.A);
    const b = mk({ st: { max: 1 } }); const wb = await MS.lauf(b.A);
    const c = mk({ kaputt: true }); const wc = await MS.lauf(c.A);
    const d = mk({ st: { mode: 'dry' } }); const wd = await MS.lauf(d.A);
    return { wa, a: { seen: a.st.seen, hits: a.st.hits, schon: a.st.schon, done: a.st.done, skip: a.st.skip, bl: a.blockiert },
      wb, b: b.blockiert, wc, c: c.st.fail, wd, d: { hits: d.st.hits, done: d.st.done || 0, bl: d.blockiert.length } };
  });
  assert.equal(r.wa, 'fertig');
  assert.deepEqual(r.a, { seen: 6, hits: 3, schon: 1, done: 3, skip: { 'unter der Grenze': 1, 'schon blockiert': 1, gelöscht: 1 }, bl: [1, 5, 6] });
  assert.equal(r.wb, 'Höchstzahl 1 erreicht'); assert.deepEqual(r.b, [1]);
  assert.match(r.wc, /^abgebrochen: Blockieren klappt nicht \(nein\)/); assert.equal(r.c, 1);
  assert.equal(r.wd, 'fertig'); assert.deepEqual(r.d, { hits: 3, done: 0, bl: 0 });
});

// 0.18 (Nutzer 14.12.): „Sicherung“ und Altersregler-Farben kommen aus dem Kern – gleich auf allen Plattformen
test('SC.Einstellungen.sicherung und REGLER_FARBEN', async () => {
  const r = await page.evaluate(() => {
    const E = window.__SC.Einstellungen, f = () => {};
    const voll = E.sicherung({ alle: { sichern: f, wiederherstellen: f }, anker: { stand: 'S', aktualisieren: f, wiederherstellen: f }, gedaechtnis: { exportieren: f, importieren: f, mehr: [{ text: 'X', fn: f }] } });
    const nurAlle = E.sicherung({ alle: { sichern: f } });
    return { titel: voll.map((z) => z.titel), knoepfe: voll.map((z) => z.knoepfe.map((k) => k.text)), stand: voll[1].stand,
      nurAlle: nurAlle.map((z) => [z.titel, z.knoepfe.length]), gesperrt: nurAlle.flatMap((z) => z.knoepfe.filter((k) => k.aus).map((k) => k.text)), farben: E.REGLER_FARBEN };
  });
  assert.deepEqual(r.titel, ['Alle Daten', 'Rettungsanker', 'Gedächtnis']);
  assert.deepEqual(r.knoepfe, [['Alle Daten sichern', 'Alle Daten wiederherstellen'], ['Jetzt aktualisieren', 'Aus Rettungsanker wiederherstellen'], ['Gedächtnis exportieren', 'Importieren (mischen)', 'Fickliste-Bilder einlesen', 'X']]);
  assert.equal(r.stand, 'S');
  assert.deepEqual(r.nurAlle, [['Alle Daten', 2], ['Rettungsanker', 2], ['Gedächtnis', 3]], 'immer drei Zeilen, fehlendes gesperrt (Nutzer 14.12. 19:29)');
  assert.deepEqual(r.gesperrt, ['Alle Daten wiederherstellen', 'Jetzt aktualisieren', 'Aus Rettungsanker wiederherstellen', 'Gedächtnis exportieren', 'Importieren (mischen)', 'Fickliste-Bilder einlesen']);
  assert.deepEqual(r.farben.vis, ['#43a047', '#ffb74d', '#e53935']);
});

// 0.18 (Nutzer 14.12.): Sperrliste überall wie xHamster, Moppel-Regler wie Poppen
test('SC.Einstellungen.sperrStand und moppelRegler', async () => {
  const r = await page.evaluate(() => {
    const E = window.__SC.Einstellungen;
    const j = E.sperrStand('joyclub', { anzahl: 1200, vomSkript: 3, at: 0, vorgemerkt: 2 });
    const e = E.sperrStand('eronity', { anzahl: 5, vorgemerkt: null });
    const reg = E.moppelRegler('eronity', { bmi: [30, 35, 40], labels: ['A', 'As', 'B', 'Bs', 'C', 'Cs'] });
    document.body.appendChild(reg);
    const leg = [...reg.firstChild.children].map((x) => x.textContent);
    reg.setLabels(['X', 'Xs', 'B', 'Bs', 'C', 'Cs']);
    return { j, e, leg, leg2: [...reg.firstChild.children].map((x) => x.textContent), werte: reg.werte() };
  });
  assert.deepEqual(r.j.zeilen.map((z) => z[0]), ['Ignoriert', 'Vorgemerkt']);
  assert.ok(/1\.200 · davon 3 vom Skript · abgeglichen noch nie/.test(r.j.zeilen[0][1]), r.j.zeilen[0][1]);
  assert.equal(r.j.knopf, 'Ignorierliste abgleichen');
  assert.equal(r.e.zeilen[0][0], 'Ignoriert'); assert.equal(r.e.zeilen[1][1], 'noch nicht verfügbar'); assert.equal(r.e.knopf, 'Ignorierliste abgleichen');   // 0.19 (dev16): einheitlich
  assert.deepEqual(r.leg, ['A', 'B', 'C'], 'ohne Plattform-Unterstufe drei Bezeichnungen');
  assert.deepEqual(r.leg2, ['X', 'B', 'C']);
  assert.deepEqual(r.werte, [30, 35, 40]);
});

// 0.18 (Framework 50/51): Helfer im Kern – Vormerkliste, Alter seit, AWO-Farbe, gesuchtes Geschlecht, warten
test('SC.Vormerkliste, alterSeit, Awo.farbe, moppelGesucht, warten', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const V = SC.Vormerkliste('test_vorm');
    const a1 = V.add('x', { n: 'A', a: '48' }), a2 = V.add('x', { n: 'A2' });
    V.add('y', { n: 'B' }); V.add('z', { n: 'C' });
    const f = V.faellig((id) => (id === 'x' ? 'faellig' : id === 'y' ? 'weg' : ''));
    const zweiJahre = Date.now() - 2.1 * 365.25 * 864e5;
    let n = 0; const w = await SC.warten(() => (++n >= 3 ? 'da' : null), 2000, 10);
    return { a1, a2, f: f.map((e) => e.id + e.n), rest: Object.keys(V.alle()).sort(), anzahl: V.anzahl(), seit: SC.alterSeit(48, zweiJahre), seit0: SC.alterSeit(48, Date.now()),
      farbe: [SC.Awo.farbe(null).bg, SC.Awo.farbe(5).bg, SC.Awo.farbe(30).fg, SC.Awo.farbe(50).bg, SC.Awo.farbe(null, { leer: '#3a3d44' }).bg],
      g: [SC.moppelGesucht({ g: ['m'] }), SC.moppelGesucht({ g: ['w'] }), SC.moppelGesucht({ g: ['m'], sextype: [1] }), SC.moppelGesucht({ g: ['w', 'm'] }), SC.moppelGesucht({ g: ['tv'], types: ['pw'] })],
      w, xxl: /^<svg[^>]+width="20"/.test(SC.xxlSvg('m', '20')) && SC.xxlSvg('w') !== SC.xxlSvg('w') };
  });
  assert.deepEqual([r.a1, r.a2], [true, false]);
  assert.deepEqual(r.f, ['xA']);
  assert.deepEqual(r.rest, ['x', 'z']); assert.equal(r.anzahl, 2);
  assert.equal(r.seit, 50); assert.equal(r.seit0, 48);
  assert.deepEqual(r.farbe, ['rgba(0,0,0,.75)', '#9ccc65', '#000', '#e53935', '#3a3d44']);
  assert.deepEqual(r.g, ['w', 'm', 'm', 'w', 'w']);
  assert.equal(r.w, 'da'); assert.equal(r.xxl, true);
});

// Nutzer 15.12.: auf EroNity keine Smileys einfügen – Kürzel und Emoji raus, Text-Smileys wie „:-)“ bleiben
test('SC.Smileys.ohne', async () => {
  const r = await page.evaluate(() => window.__SC.Smileys.ohne('Hallo *g* du 😘 :-) ;) :D schöne :heart: Grüße *kuss*\nBis bald 👍🏽 ok'));
  assert.equal(r, 'Hallo du :-) ;) :D schöne Grüße\nBis bald ok');
});

// 0.18 (Framework 55): Smileys übersetzen im Kern (vorher Poppen; JOYclub hatte eigene Tabellen und einen eigenen Übersetzer)
test('SC.Smileys.uebersetzen und zuUnicode', async () => {
  const r = await page.evaluate(() => { const S = window.__SC.Smileys;
    return { p2j: S.uebersetzen('Hi :heart_eyes: und 🙏 www.x.de/:heart_eyes: :gibtsnicht:', 'poppen', 'joyclub'), j2p: S.uebersetzen('Danke *danke* *g*', 'joyclub', 'poppen').text,
      u2j: S.uebersetzen('Super 👍', 'unicode', 'joyclub').text, uni: S.zuUnicode('um 12:30 *danke* :smiley:'), lang: S.nachLaenge(['a', 'abc', 'ab']) }; });
  assert.equal(r.p2j.text, 'Hi *love5* und *danke* www.x.de/:heart_eyes: :gibtsnicht:');
  assert.ok(Array.isArray(r.p2j.missing));
  assert.equal(r.j2p, 'Danke :pray: :)');
  assert.equal(r.u2j, 'Super *top*');
  assert.equal(r.uni, 'um 12:30 🙏 😄');
  assert.deepEqual(r.lang, ['abc', 'ab', 'a']);
});

// 0.18 (test118): Messung langer Arbeiten (Hänger nach dem Laden finden)
test('SC.Langsam misst nur lange synchrone Arbeit und gibt das Ergebnis durch', async () => {
  const r = await page.evaluate(() => { const L = window.__SC.Langsam, vor = L.liste().length;
    const a = L.mess('kurz', () => 1);
    const b = L.mess('lang', () => { const t = performance.now(); while (performance.now() - t < 70); return 2; });
    let f = ''; try { L.mess('wirft', () => { throw new Error('x'); }); } catch (e) { f = e.message; }
    const neu = L.liste().slice(vor).map((x) => x.name);
    return { a, b, f, neu, global: Array.isArray(window.__scLangsam) };
  });
  assert.deepEqual(r, { a: 1, b: 2, f: 'x', neu: ['lang'], global: true });
});

// 0.18 (Framework 57): Zeilen „Kontobindung“ und „Betrieb“ im Kern (vier Plattformen zeichnen sie nur)
test('SC.Einstellungen.kontobindung und betrieb', async () => {
  const r = await page.evaluate(() => { const E = window.__SC.Einstellungen, an = [];
    const leer = E.kontobindung(null, {});
    const o = { uid: '1', nick: 'Ich', seit: new Date(2026, 11, 1, 9, 5).getTime(), also: [{ nick: 'Zwei' }] };
    const frei = E.kontobindung(o, { uebergeben: (x) => an.push(x) }); frei[1].knoepfe[0].fn();
    const lauf = E.kontobindung({ ...o, handover: Date.now() - 1000 }, { uebergeben: (x) => an.push(x) }); lauf[1].knoepfe[0].fn();
    const alt = E.kontobindung({ ...o, handover: Date.now() - 8 * 864e5 }, {});
    const b = E.betrieb({ zuruecksetzen: () => 1 }), b0 = E.betrieb({});
    return { leer: leer.map((z) => [z.titel, z.stand]), frei: frei.map((z) => [z.titel, z.stand, z.knoepfe.map((k) => [k.text, !!k.frage])]), lauf: lauf.map((z) => z.titel), laufStand: lauf[1].stand, an, alt: alt[1].titel,
      b: [b[0].titel, b[0].knoepfe[0].text, !!b[0].knoepfe[0].frage, b[0].knoepfe[0].aus], b0: b0[0].knoepfe[0].aus };
  });
  assert.deepEqual(r.leer, [['Daten gehören zu', 'noch nicht gebunden']]);
  assert.deepEqual(r.frei, [['Daten gehören zu', 'Ich, seit 01.12.2026, 09:05 · auch: Zwei', []], ['Daten an anderes Konto übergeben', '', [['Übergeben …', true]]]]);
  assert.deepEqual(r.lauf, ['Daten gehören zu', 'Übergabe']);
  assert.match(r.laufStand, /^läuft bis \d\d\.\d\d\.\d{4}, \d\d:\d\d$/);
  assert.deepEqual(r.an, [true, false]);
  assert.equal(r.alt, 'Daten an anderes Konto übergeben', 'abgelaufene Übergabe zählt nicht');
  assert.deepEqual(r.b, ['Lauf zurücksetzen', 'Zurücksetzen', true, false]);
  assert.equal(r.b0, true, 'ohne Funktion gesperrt');
});

// 0.18 (Framework 56): Datei der Textvorlagen und Kennwort-Verschlüsselung im Kern (vorher je eine Kopie in JOYclub und Poppen)
test('SC.Vorlagen.dateiSchreiben/dateiLesen und SC.Kennwort', async () => {
  const r = await page.evaluate(async () => { const SC = window.__SC;
    const inner = { format: 'fickliste', version: 1, platform: 'poppen', exported: 1, templates: [{ name: 'A', text: 'Hallo' }] };
    const f = await SC.Vorlagen.dateiSchreiben(inner, 'Mein Nick');
    const t = JSON.stringify(f);
    const ok = await SC.Vorlagen.dateiLesen(t);                                     // Nick aus der Datei (account)
    const fremd = JSON.stringify({ ...f, account: '' });
    const gefragt = []; const mitFrage = await SC.Vorlagen.dateiLesen(fremd, { nicks: ['falsch'], frage: async (a) => { gefragt.push(a); return gefragt.length < 2 ? 'auch falsch' : 'mein nick'; } });
    let abbruch = ''; try { await SC.Vorlagen.dateiLesen(fremd, { frage: async () => '' }); } catch (e) { abbruch = e.message; }
    const offen = await SC.Vorlagen.dateiLesen(JSON.stringify(inner));
    let kaputt = ''; try { await SC.Vorlagen.dateiLesen('{nein'); } catch (e) { kaputt = e.message; }
    let leer = ''; try { await SC.Vorlagen.dateiLesen('{"a":1}'); } catch (e) { leer = e.message; }
    const falsch = await SC.Kennwort.entschluesseln({ salt: f.salt, iv: f.iv, data: f.data }, 'anders');
    return { kopf: [f.format, f.platform, f.account, f.alg, !!f.salt, !!f.iv, !!f.data, 'templates' in f], ok, gefragt: gefragt.length, mitFrage: mitFrage.templates, abbruch, offen, kaputt, leer, falsch };
  });
  assert.deepEqual(r.kopf, ['fickliste-enc', 'poppen', 'Mein Nick', 'AES-GCM/PBKDF2', true, true, true, false]);
  assert.deepEqual(r.ok, { platform: 'poppen', account: 'Mein Nick', templates: [{ name: 'A', text: 'Hallo' }] });
  assert.equal(r.gefragt, 2);                                                         // Groß-/Kleinschreibung egal
  assert.deepEqual(r.mitFrage, [{ name: 'A', text: 'Hallo' }]);
  assert.equal(r.abbruch, 'Entschlüsseln abgebrochen.');
  assert.deepEqual(r.offen, { platform: 'poppen', account: '', templates: [{ name: 'A', text: 'Hallo' }] });
  assert.equal(r.kaputt, 'Keine gültige Datei (JSON).');
  assert.equal(r.leer, 'Keine Textvorlagen in dieser Datei.');
  assert.equal(r.falsch, null);
});

// 0.18 (test88): Party-Scan nach Abbruch/Neuladen ab dem nächsten Event (geräteübergreifend über SC.Fortsetzen)
test('SC.Eventscan: fortsetzen nach Abbruch', async () => {
  const r = await page.evaluate(async () => {
    const E = window.__SC.Eventscan, log = [], ev = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const a = await E.lauf({ pf: 'joyclub', events: ev, fortsetzen: 'probe', ereignis: async (e) => { log.push('1' + e.id); return e.id === 'b' ? 'stop' : ''; } });
    let b0 = -1;
    const b = await E.lauf({ pf: 'joyclub', events: ev, fortsetzen: 'probe', beginn: (i) => { b0 = i; }, ereignis: async (e) => { log.push('2' + e.id); return 'weiter'; } });
    let c0 = -1;
    const c = await E.lauf({ pf: 'joyclub', events: ev, fortsetzen: 'probe', beginn: (i) => { c0 = i; }, ereignis: async () => 'weiter' });
    return { a, b, c, log, b0, c0 };
  });
  assert.deepEqual(r, { a: 'angehalten', b: 'fertig', c: 'fertig', log: ['1a', '1b', '2b', '2c'], b0: 1, c0: 0 });
});

// 0.18 (test90): Diagnose, warum kein Hintergrundscan startet – liefert alle Gründe, ändert nichts
test('SC.Scans.diagnose', async () => {
  const r = await page.evaluate(() => { const d = window.__SC.Scans.diagnose('poppen'); return { keys: Object.keys(d).sort(), plan: typeof d.plan.faellig }; });
  assert.ok(['plan', 'lockFrei', 'fremdesGeraet', 'erlaubt', 'bedarf', 'letzter'].every((k) => r.keys.includes(k)), r.keys.join());
  assert.equal(r.plan, 'boolean');
});

// 0.18 (finaler Schritt Textvorlagen): Einlesen einer Datei im Kern – gleiche Regeln für JOYclub und Poppen
test('SC.Vorlagen.importieren: neu, übernommen, gelöscht, nicht wieder angelegt, Konflikt, ersetzen', async () => {
  const r = await page.evaluate(async () => {
    const V = window.__SC.Vorlagen;
    const lauf = async (lokalIn, vorlagen, { basis = {}, korb = [], modus = 'merge', antwort = 'mine' } = {}) => {
      const lokal = lokalIn.map((t) => ({ ref: { ...t }, uid: t.id, name: t.name, text: t.text, hash: 'h:' + t.text, at: t.at || 0 }));
      const liste = lokal.map((L) => L.ref), fragen = [];
      const res = await V.importieren({ vorlagen, modus, lokal, basis, max: 100, textMax: 8000,
        papierkorb: (uid) => korb.find((x) => x.id === uid) || null, hash: async (t) => 'h:' + t, zuText: (t) => t, mischen: () => null, freierName: (n) => n + ' (2)',
        anlegen: async (name, text, T, uid) => { liste.push({ id: uid || 'neu-' + name, name, text }); return true; },
        loeschen: async (L) => { liste.splice(liste.indexOf(L.ref), 1); },
        aendern: async (L, name, text) => { Object.assign(L.ref, { name, text }); basis[L.uid] = 'h:' + text; },
        uidSetzen: (L, uid) => { L.ref.id = uid; }, fragen: async (art) => { fragen.push(art); return antwort; } });
      return { liste: liste.map((t) => `${t.id}|${t.name}|${t.text}`).sort(), bericht: res.bericht.map(([n, w]) => `${n}: ${w}`), fragen, basis };
    };
    return {
      neu: await lauf([], [{ id: 'a', name: 'Gruß', text: 'Hallo' }]),
      uebernommen: await lauf([{ id: 'a', name: 'Gruß', text: 'Hallo' }], [{ id: 'a', name: 'Gruß', text: 'Hallo du', updatedAt: 5 }], { basis: { a: 'h:Hallo' } }),
      hierNeuer: await lauf([{ id: 'a', name: 'Gruß', text: 'Hallo du' }], [{ id: 'a', name: 'Gruß', text: 'Hallo' }], { basis: { a: 'h:Hallo' } }),
      geloescht: await lauf([{ id: 'a', name: 'Gruß', text: 'Hallo' }], [{ id: 'a', name: 'Gruß', text: '', deletedAt: 9 }], { basis: { a: 'h:Hallo' } }),
      geloeschtGeaendert: await lauf([{ id: 'a', name: 'Gruß', text: 'Hallo du' }], [{ id: 'a', name: 'Gruß', text: '', deletedAt: 9 }], { basis: { a: 'h:Hallo' }, antwort: 'keep' }),
      nichtWieder: await lauf([], [{ id: 'a', name: 'Gruß', text: 'Hallo', updatedAt: 3 }], { korb: [{ id: 'a', deletedAt: 5 }] }),
      konflikt: await lauf([{ id: 'a', name: 'Gruß', text: 'Eins' }], [{ id: 'a', name: 'Gruß', text: 'Zwei' }], { basis: { a: 'h:Null' }, antwort: 'mine' }),
      beide: await lauf([{ id: 'a', name: 'Gruß', text: 'Eins' }], [{ id: 'a', name: 'Gruß', text: 'Zwei' }], { basis: { a: 'h:Null' }, antwort: 'both' }),
      ersetzen: await lauf([{ id: 'a', name: 'Gruß', text: 'Hallo' }, { id: 'b', name: 'Alt', text: 'weg' }], [{ id: 'a', name: 'Gruß', text: 'Hallo' }], { modus: 'replace' }),
      kennung: await lauf([{ id: 'z', name: 'Gruß', text: 'Hallo' }], [{ id: 'b', name: 'Gruß', text: 'Hallo' }]),
    };
  });
  assert.deepEqual(r.neu.liste, ['a|Gruß|Hallo']);
  assert.deepEqual(r.uebernommen.liste, ['a|Gruß|Hallo du']); assert.deepEqual(r.uebernommen.bericht, ['Gruß: übernommen']);
  assert.deepEqual(r.hierNeuer.liste, ['a|Gruß|Hallo du']);
  assert.deepEqual(r.geloescht.liste, []); assert.deepEqual(r.geloescht.fragen, []);
  assert.deepEqual(r.geloeschtGeaendert.liste, ['a|Gruß|Hallo du']); assert.deepEqual(r.geloeschtGeaendert.fragen, ['delete']);
  assert.deepEqual(r.nichtWieder.liste, []); assert.deepEqual(r.nichtWieder.bericht, ['Gruß: hier gelöscht, nicht wieder angelegt']);
  assert.deepEqual(r.konflikt.liste, ['a|Gruß|Eins']); assert.equal(r.konflikt.basis.a, 'h:Zwei', 'Stand der anderen Seite gesehen');
  assert.deepEqual(r.beide.liste, ['a|Gruß|Eins', 'neu-Gruß (2)|Gruß (2)|Zwei']);
  assert.deepEqual(r.ersetzen.liste, ['a|Gruß|Hallo']); assert.ok(r.ersetzen.bericht.includes('Alt: in den Papierkorb'));
  assert.deepEqual(r.kennung.liste, ['b|Gruß|Hallo'], 'die kleinere Kennung gewinnt');
});

// Poppen liest mit dem Kern: Kennungen und Löschmarken aus einer JOYclub-Datei, Export mit Kennung und Löschmarken
test('Poppen: Textvorlagen-Import über den Kern, Export mit Kennung und Papierkorb', async () => {
  const { openPage: op } = await import('./harness.mjs');
  const ok = (data) => ({ json: { code: 0, data, msg: '' } });
  const api = (path) => path === '/v2-api/user/session/info' ? ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], geo_location: { city: 'Teststadt' }, membership: 'free' } }) : (path.startsWith('/v2-api/') ? ok({}) : null);
  const { page: p, ctx: k } = await op(browser, { url: 'https://www.poppen.de/', html: '<html><head></head><body><main></main></body></html>', gm: { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 } }, api, init: 'window.__scPopTest = (x) => { window.__pop = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  for (let i = 0; i < 100 && !(await p.evaluate(() => !!window.__pop && !!window.__SC && window.__pop.Owner.state === 'ok')); i++) await wait(100);
  const r = await p.evaluate(async () => {
    const P = window.__pop;
    P.setTpls([{ id: 'a', name: 'Gruß', text: 'Hallo', updatedAt: 1 }, { id: 'b', name: 'Alt', text: 'weg damit', updatedAt: 1 }]);
    window.confirm = () => true; window.alert = () => {};
    const datei = JSON.stringify({ format: 'fickliste', version: 1, platform: 'joyclub', templates: [
      { id: 'a', name: 'Gruß', text: 'Hallo', updatedAt: 2 }, { id: 'b', name: 'Alt', text: '', deletedAt: 5 }, { id: 'c', name: 'Neu', text: 'Neu *g*', updatedAt: 3 }] });
    const lauf = P.tplImport(datei, null);
    for (let i = 0; i < 50 && !document.querySelector('.vaf-ov, .vaf-modal'); i++) await new Promise((res) => setTimeout(res, 100));
    const knopf = [...document.querySelectorAll('button')].find((b) => /^OK$/.test(b.textContent.trim())); if (knopf) knopf.click();
    await lauf;
    const exp = await P.tplExportPayload();
    return { liste: P.getTpls().map((t) => `${t.id}|${t.name}`).sort(), export: exp.payload.templates.map((t) => `${t.id}|${t.deletedAt ? 'weg' : 'da'}`).sort() };
  });
  assert.deepEqual(r.liste, ['a|Gruß', 'c|Neu'], 'gelöscht übernommen, neue mit Kennung');
  assert.deepEqual(r.export, ['a|da', 'b|weg', 'c|da'], 'Export mit Kennung und Löschmarke');
  await k.close();
});

// 0.18 (Framework 59): Sonderseiten im Kern
test('SC.Sonderseite: Uhrzeit aus dem Wartungstext, Neuladen, nicht gefunden', async () => {
  const r = await page.evaluate(() => {
    const S = window.__SC.Sonderseite, P = window.__SC.Plattform;
    const j = new Date(2026, 11, 15, 10, 0).getTime();
    const hm = (t) => { const d = new Date(t); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
    P.setzen('testw', {}); P.setzen('testw2', { wartungMin: 15 });
    const leiter = [1, 2, 3, 4, 5, 6, 7].map(() => Math.round((S.wartung('testw', 'Wartung', { jetzt: j }).at - j) / 60000));
    return {
      bis: [S.bis('Wir sind bis voraussichtlich 17 Uhr zurück', j), S.bis('bis 11:30 Uhr', j), S.bis('until approximately 5 pm', j), S.bis('bis 8 Uhr', j), S.bis('ohne Zeit', j)].map((t) => (t ? hm(t) : null)),
      mitZeit: hm(S.wartung('testw', 'bis 12 Uhr', { jetzt: j, zufall: () => 0 }).at),
      leiter, fest: Math.round((S.wartung('testw2', 'Wartung', { jetzt: j }).at - j) / 60000),
      nf: [S.nichtGefunden('testw', '/x'), S.nichtGefunden('testw', '/x'), S.nichtGefunden('testw', '/y')],
      wert: [P.wert('joyclub', 'ersterScanMax', 5), typeof P.wert('joyclub', 'haMeldungen', {}), P.wert('testw', 'gibtsnicht', 7)],
    };
  });
  assert.deepEqual(r.bis, ['17:00', '11:30', '17:00', null, null]);
  assert.equal(r.mitZeit, '12:00');
  assert.deepEqual(r.leiter, [5, 10, 15, 20, 25, 30, 30]);
  assert.equal(r.fest, 15);
  assert.deepEqual(r.nf, ['neu', 'halt', 'neu']);
  assert.deepEqual(r.wert, [1000, 'object', 7], 'Merkmalswerte als Wert, nicht als ja/nein');
});

// 0.19 (dev14, Frage 14): Bauplan der Zeilen im Kern; die App kann ihn mit eigenem Aufbau ersetzen
test('0.19 dev14: SC.Einstellungen – Zeilen-Bauplan, Erklärtexte, Ersatz durch die App', async () => {
  const r = await page.evaluate(() => {
    const E = window.__SC.Einstellungen;
    const box = document.createElement('div');
    for (const t of ['Hintergrundscan', 'Limit', 'Warteliste', 'Whitelist bearbeiten', 'Tiefenscans']) { const d = document.createElement('div'); d.textContent = t; box.appendChild(d); }
    E.zeilenOrdnen('scanwl', box, (el) => el.textContent);
    const vorher = [...box.children].map((x) => x.textContent);
    const hilfe = ['Hintergrundscan', 'Warteliste', 'Limit'].map((l) => E.hilfe('scanwl', l));
    const rf0 = E.REIHENFOLGE.map((x) => x.slice()), ex0 = [...E.EXPERTEN];
    E.bauplanSetzen({ reihenfolge: [['anzeige', 'Anzeige'], ['moppel', 'Moppel']], experten: ['anzeige'], zeilen: { scanwl: ['^Tiefenscans', null] }, hilfe: { scanwl: null } });
    E.zeilenOrdnen('scanwl', box, (el) => el.textContent);
    const nachher = [...box.children].map((x) => x.textContent);
    const app = { rf: E.REIHENFOLGE.map(([k]) => k), exp: E.istExperte('anzeige'), hilfe: E.hilfe('scanwl', 'Warteliste') };
    // zurück auf den Kern (andere Tests)
    E.bauplanSetzen({ reihenfolge: rf0, experten: ex0, zeilen: { scanwl: ['Whitelist', '^Warteliste', null, '^Rangfolge der Quellen|^Limit'] }, hilfe: { scanwl: '^Hintergrundscan|^Rangfolge der Quellen|^Limit' } });
    return { vorher, hilfe, nachher, app };
  });
  assert.deepEqual(r.vorher, ['Whitelist bearbeiten', 'Warteliste', 'Hintergrundscan', 'Tiefenscans', 'Limit']);
  assert.deepEqual(r.hilfe, [true, false, true]);
  assert.deepEqual(r.nachher.slice(0, 1), ['Tiefenscans']);
  assert.deepEqual(r.app.rf.slice(0, 2), ['anzeige', 'moppel']);
  assert.ok(r.app.rf.includes('grenzen') && r.app.rf.includes('sicherung'), 'nicht genannte Abschnitte bleiben dahinter (dev15)');
  assert.equal(r.app.rf.indexOf('grenzen') < r.app.rf.indexOf('sicherung'), true, 'in Kern-Reihenfolge');
  assert.equal(r.app.rf.includes('werIgnoriert'), false, 'Wer ignoriert mich? ist kein Abschnitt mehr (dev15)');
  assert.equal(r.app.exp, true); assert.equal(r.app.hilfe, true);
});

// 0.19 (dev15): „Wer ignoriert mich?“ neben dem Aufruf der Ignorierliste der Plattform
test('0.19 dev15: SC.WerIgnoriert hängt sich neben den Link zur Ignorierliste', async () => {
  const r = await page.evaluate(async () => {
    const box = document.createElement('div');
    box.innerHTML = '<ul><li><a class="x" href="/ignore">Ignorierliste</a></li><li><a href="/andere">Andere</a></li></ul><p><a class="y" href="/ignore/">Ignoriert</a> <a href="/z">z</a></p>';
    document.body.appendChild(box);
    let auf = 0;
    const lauf = window.__SC.WerIgnoriert.einhaengen('joyclub', { muster: /^\/ignore\/?$/, oeffnen: () => { auf++; } });
    const n2 = lauf();   // zweiter Durchgang hängt nichts doppelt an
    lauf.stop();
    const links = [...box.querySelectorAll('[data-sc-wim-link]')];
    links[0].click();
    const lis = [...box.querySelectorAll('li')].map((l) => l.textContent);
    box.remove();
    return { n: links.length, n2, auf, lis, cls: links.map((a) => a.className), txt: links[0].textContent };
  });
  assert.equal(r.n, 2);
  assert.equal(r.n2, 0);
  assert.equal(r.auf, 1);
  assert.deepEqual(r.lis, ['Ignorierliste', 'Wer ignoriert mich?', 'Andere']);
  assert.deepEqual(r.cls, ['x', 'y']);
  assert.equal(r.txt, 'Wer ignoriert mich?');
});

// 0.20 (Schritt D/3): gemeinsamer Eintrag – jeder heutige Eintrag einer Plattform als Superset lesbar, nichts geht verloren
test('Framework 40: SC.Eintrag.aus – vier Plattformen im gemeinsamen Aufbau', async () => {
  const r = await page.evaluate(() => {
    const E = window.__SC.Eintrag;
    const pop = E.aus('poppen', { uid: '77', nl: 'paar_x', nick: 'Paar_X', nicks: ['Alt_X'], g: ['w', 'm'], ages: [44, 47], by: [1982, 0],
      body: [{ h: 165, wlo: 90, whi: 90, bmi: 33.1, at: 5, src: 'Profil', fig: 6 }, null], bodyS: null, city: 'Ort', blk: { at: 1, src: 'Scan', note: 'n', opa: true },
      rel: { single: false }, tr: { smoker: ['nein'] }, first: 1, last: 9, seen: { Suche: 9 }, pstate: 'x', fremd: { joyclub: { gewicht: 80, at: 3 } } });
    const joy = E.aus('joyclub', { uid: '5', nick: 'Anna', type: 'Frau', ages: ['31'], img: 4, ts: 6 });
    const xh = E.aus('xhamster', { uid: '9', xnick: { n: 'Hx', t: 7 }, byme: { nick: 'Hx', bday: '1960-01-02', g: 'male', at: 8 }, body: 'Large' });
    const ern = E.aus('eronity', { uid: 'bea', nl: 'bea', nick: 'Bea', typ: 'Frau', alter: '52', tag: 20261216 });
    const ernQu = E.aus('eronity', { uid: 'ola', qu: { n: 'Ola', t: 'w', a: '41', ort: 'Ulm', kb: 11, bmi: 55.8, vm: 7, img: '/content/x.jpg', ll: 'vor über zwei Monaten zuletzt gesehen.', inaktiv: true, first: 3 } });
    return { pop, joy, xh, ern, ernQu, unbekannt: E.aus('xyz', { uid: 1 }) };
  });
  assert.equal(r.pop.pf, 'poppen');
  assert.equal(r.pop.personen.length, 2);
  assert.deepEqual(r.pop.personen[0], { g: 'w', alter: 44, jahr: 1982, koerper: { h: 165, wlo: 90, whi: 90, bmi: 33.1, figur: 6, quelle: 'Profil', at: 5 } });
  assert.deepEqual(r.pop.personen[1], { g: 'm', alter: 47 });
  assert.deepEqual(r.pop.sperre, { at: 1, quelle: 'Scan', notiz: 'n', opa: true });
  assert.equal(r.pop.status.single, false);
  assert.deepEqual(r.pop.roh, { pstate: 'x' }, 'nicht abgebildete Felder bleiben unter roh');
  assert.deepEqual(r.pop.fremd, { joyclub: { gewicht: 80, at: 3 } });
  assert.equal(r.joy.typ, 'Frau');
  assert.deepEqual(r.joy.personen, [{ alter: 31 }]);
  assert.equal(r.xh.nick, 'Hx');
  assert.deepEqual(r.xh.personen[0], { g: 'male', geburt: { von: '1960-01-02', bis: '1960-01-02' }, koerper: { wort: 'Large' } });
  assert.deepEqual(r.xh.durchMich, { at: 8 });
  assert.deepEqual(r.ern.personen, [{ alter: 52 }]);
  // 0.20 (D/5): Angaben der Quallen-Suche aus dem Gedächtnis-Feld qu
  assert.equal(r.ernQu.nick, 'Ola'); assert.equal(r.ernQu.typ, 'Frau');
  assert.deepEqual(r.ernQu.personen, [{ alter: 41, koerper: { bmi: 55.8, figur: 11, at: 7 } }]);
  assert.equal(r.ernQu.ort, 'Ulm'); assert.deepEqual(r.ernQu.bild, { url: '/content/x.jpg' });
  assert.equal(r.ernQu.status.inaktiv, true);
  assert.equal(r.ernQu.roh && r.ernQu.roh.qu, undefined, 'qu nicht unter roh');
  assert.equal(r.unbekannt, null);
});

// 0.20 (Schritt D/4): Fickliste liest Alter und Typ eines Kontos über den gemeinsamen Eintrag (eintrag(uid) der Plattform)
test('Framework 41: SC.FL.kontoDatenVon – Angaben aus dem gemeinsamen Eintrag', async () => {
  const r = await page.evaluate(async () => {
    const FL = window.__SC.FL;
    FL.plattform('eronity', { eintrag: () => ({ uid: 'bea', nick: 'Bea', typ: 'Frau', alter: '52' }) });
    FL.plattform('poppen', { eintrag: async () => ({ uid: '7', g: ['w', 'm'], ages: [44, 47] }) });
    FL.plattform('xhamster', { eintrag: async () => null });
    const a = await FL.kontoDatenVon('eronity', 'bea'), b = await FL.kontoDatenVon('poppen', '7'), c = await FL.kontoDatenVon('xhamster', '9');
    return { a: { ages: a.ages, gk: a.gk }, b: { ages: b.ages, gk: b.gk }, c };
  });
  assert.deepEqual(r.a, { ages: [52], gk: 'w' });
  assert.deepEqual(r.b, { ages: [44, 47], gk: 'p' });
  assert.equal(r.c, null);
});

// 0.20 (D/4 Teil 2): Einstufungs-Eingabe aus dem gemeinsamen Eintrag (Paare mit Geschlecht je Person)
test('Framework 42: SC.Eintrag.einstufung – Gruppe, Alter, Paarhälften', async () => {
  const r = await page.evaluate(() => {
    const E = window.__SC.Eintrag;
    return {
      paar: E.einstufung(E.aus('poppen', { uid: '1', g: ['w', 'm'], ages: [44, 47] })),
      frau: E.einstufung(E.aus('eronity', { uid: 'b', typ: 'Frau', alter: '52' })),
      joyPaar: E.einstufung(E.aus('joyclub', { uid: '5', type: 'Paar', ages: ['40', '45'] })),
      xh: E.einstufung(E.aus('xhamster', { uid: '9', byme: { g: 'male' } })),
      leer: E.einstufung(null),
    };
  });
  assert.deepEqual(r.paar, { gk: 'p', ages: [44, 47], g: ['w', 'm'] });
  assert.deepEqual(r.frau, { gk: 'w', ages: [52] });
  assert.deepEqual(r.joyPaar, { gk: 'p', ages: [40, 45] });
  assert.deepEqual(r.xh, { gk: 'm', ages: [] });
  assert.deepEqual(r.leer, { gk: null, ages: [] });
});

// 0.20 (Schritt D/6): Angaben verknüpfter Konten derselben Person (nur ausdrücklich verknüpft, eigene Plattform ausgenommen)
test('Framework 43: SC.Eintrag.fremd und Moppel-Pille mit Herkunft', async () => {
  const r = await page.evaluate(() => {
    const SC = window.__SC;
    const V = { konto: {
      'joyclub:5': { pf: 'joyclub', uid: '5', person: { 'p:a': true } },
      'poppen:7': { pf: 'poppen', uid: '7', typ: 'Frau', person: { 'p:a': true }, fig: { at: 1, p: [{ h: 160, w: 95, g: 'w' }] } },
      'eronity:bea': { pf: 'eronity', uid: 'bea', person: { 'p:a': true, 'p:b': true } },   // Paarkonto: zählt nicht
      'xhamster:9': { pf: 'xhamster', uid: '9', person: { 'p:z': true }, fig: { at: 1, p: [{ h: 170, w: 120 }] } },   // andere Person
    }, ich: { 'i:x': { moppel: { 'poppen:7': { s: 2, at: 1 } } } } };
    return { mitIch: SC.Eintrag.fremd('joyclub', '5', 'i:x', V), ohneIch: SC.Eintrag.fremd('joyclub', '5', null, V), fremdePerson: SC.Eintrag.fremd('xhamster', '9', null, V),
      pille: (() => { const p = SC.Karte.moppelPille(2, undefined, 'poppen'); return { text: p.textContent, herkunft: p.dataset.herkunft, titel: p.title }; })() };
  });
  assert.deepEqual(r.mitIch, { poppen: { uid: '7', typ: 'Frau', fig: { at: 1, p: [{ h: 160, w: 95, g: 'w' }] }, moppel: 2 } });
  assert.equal(r.ohneIch.poppen.moppel, undefined);
  assert.deepEqual(r.fremdePerson, {});
  assert.equal(r.pille.herkunft, 'poppen');
  assert.match(r.pille.titel, /laut Poppen/);
});

// 0.20 (D/5): SC.GmUmzug – viele Einträge (erster Umzug) in Blöcken ins Gedächtnis, GM-Kopie bleibt
test('0.20 D/5: SC.GmUmzug mit vielen Einträgen', async () => {
  const r = await page.evaluate(async () => {
    const SC = window.__SC;
    const T = SC.Tresor({ name: 'sc-test-umzug', schluessel: 'sc_test_umzug_k', stores: { members: { phys: 'a', keyPath: 'uid', idx: 'nl' } } });
    const mem = SC.Gedaechtnis({ tresor: T });
    const speicher = { qu_test: {} };
    for (let i = 0; i < 450; i++) speicher.qu_test['n' + i] = { n: 'N' + i, bmi: 30 + (i % 20) };
    const U = SC.GmUmzug({ mem, merker: 'qu_test_v', felder: { qu_test: 'qu' }, gm: (k, d) => (k in speicher ? speicher[k] : d), gs: (k, v) => { speicher[k] = v; } });
    await U.fertig;
    const n = await mem.count(), e = await mem.get('n7'), bmi0 = e && e.qu && e.qu.bmi;
    const db = U.gm('qu_test', {}); db.n7.bmi = 99; U.gs('qu_test', db);
    await new Promise((res) => setTimeout(res, 1800));
    return { n, bmi: bmi0, neu: ((await mem.get('n7')) || {}).qu.bmi, merker: speicher.qu_test_v, kopie: Object.keys(speicher.qu_test).length };
  });
  assert.equal(r.n, 450);
  assert.equal(r.bmi, 37);
  assert.equal(r.neu, 99, 'spätere Änderung erreicht das Gedächtnis');
  assert.equal(r.merker, true);
  assert.equal(r.kopie, 450);
});
