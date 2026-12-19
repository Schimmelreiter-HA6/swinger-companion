// node --test userscripts/tests: eroNity – Ignorierliste lesen (Aufbau der Seite vom 06.12.2026, Namen erfunden)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const eintrag = (nick, id) => `<div class="UniversialBox UniversialBox_ty"><a href="profil.php?n=${nick}"><img src="x.jpg"></a><a href="profil.php?n=${nick}">${nick}</a><a href="city.php?cn=k">Ort</a></div>
  <div class="space"></div><div class="userbox"><div class="right buttonbox"><a href="ignore.php?job=igdel&ignored_user=${id}">x</a></div><div class="space"></div><strong>Grund:</strong></div>`;
const LISTE = `<div class="content_box container-fluid"><h1>Ignorierte Mitglieder</h1>${eintrag('Erster', 111)}${eintrag('Zweiter', 222)}${eintrag('Dritter', 333)}</div>`;

test('eroNity: jeder Eintrag der Ignorierliste mit seinem eigenen Namen', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/', init: 'window.__scEroTest = (x) => { window.__ero = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const r = await page.evaluate((html) => window.__ero.ignoreEintraege(new DOMParser().parseFromString(html, 'text/html')).map(({ nick, id }) => [nick, id]), LISTE);
  assert.deepEqual(r, [['Erster', '111'], ['Zweiter', '222'], ['Dritter', '333']]);
  await ctx.close();
});

// 0.10.1: lange Ignorierliste (10 je Seite, ?start=10,20,…) und eigener Nick im mobilen Layout
const seite = (start, gesamt) => {
  const n = Math.min(10, gesamt - start);
  const rows = Array.from({ length: n }, (_, i) => eintrag('Name' + (start + i), 1000 + start + i)).join('');
  const nav = Array.from({ length: Math.ceil(gesamt / 10) }, (_, i) => i * 10).filter((x) => Math.abs(x - start) <= 30)
    .map((x) => `<a href="ignore.php?start=${x}">${x / 10 + 1}</a>`).join(' ');
  return `<html><body><div class="content_box container-fluid"><h1>Ignorierte Mitglieder</h1>${rows}<div>${nav}</div></div></body></html>`;
};

test('eroNity: alle Seiten der Ignorierliste, Suche hält beim Treffer an', async () => {
  const { page, ctx, calls } = await openPage(browser, {
    url: 'https://www.eronity.com/start.php',
    init: 'window.__scEroTest = (x) => { window.__ero = x; };',
    api: (path, { query }) => (path === '/ignore.php' ? { contentType: 'text/html', body: seite(+(query.start || 0), 621) } : null),
  });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const alle = await page.evaluate(async () => (await window.__ero.ignoreAlle()).liste.length);
  assert.equal(alle, 621);
  const n0 = calls.filter((c) => c.path === '/ignore.php').length;
  const r = await page.evaluate(async () => { const x = await window.__ero.ignoreAlle((e) => e.nick === 'Name512'); return [x.treffer && x.treffer.id, x.start]; });
  assert.deepEqual(r, ['1512', 510]);
  assert.equal(calls.filter((c) => c.path === '/ignore.php').length - n0, 52);
  await ctx.close();
});

// 0.16 (test6): eine Seite, die zweimal scheitert, wird wiederholt; eine, die immer scheitert, ausgelassen (Lücke)
test('eroNity: Ignorierliste – Wiederholung und ausgelassene Seite', async () => {
  const versuche = {};
  const { page, ctx } = await openPage(browser, {
    url: 'https://www.eronity.com/start.php',
    init: 'window.__scEroTest = (x) => { window.__ero = x; };',
    api: (path, { query }) => {
      if (path !== '/ignore.php') return null;
      const st = +(query.start || 0);
      versuche[st] = (versuche[st] || 0) + 1;
      if (st === 30 && versuche[st] <= 2) return { status: 500, contentType: 'text/html', body: 'kaputt' };
      if (st === 60) return { status: 503, contentType: 'text/html', body: 'kaputt' };
      return { contentType: 'text/html', body: seite(st, 95) };
    },
  });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const r = await page.evaluate(async () => { const x = await window.__ero.ignoreAlle(); return [x.liste.length, x.luecken]; });
  assert.deepEqual(r, [85, 1]);
  assert.equal(versuche[30], 3);
  assert.equal(versuche[60], 3);
  await ctx.close();
});

test('eroNity: eigener Nick aus dem mobilen Menü', async () => {
  const html = '<html><body><nav class="mobmenu"><a href="profil.php?n=Mein%20Name">Mein Profil</a><a href="mails.php">Post</a><a href="logout.php">Logout</a></nav>' +
    '<div class="content_box"><a href="profil.php?n=Fremd">Fremd</a></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', html, init: 'window.__scEroTest = (x) => { window.__ero = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  assert.equal(await page.evaluate(() => window.__ero.ernIchNick()), 'Mein Name');
  await ctx.close();
});

// 0.15: Absender im Posteingang – das erste <a> der Titelzeile ist ein leerer Anker; Opa-Nachrichten werden erkannt
const PN = (id, nick, kl) => `<div id="jq_pndiv_${id}" class="container_fluid single_pn_box"><div class="messages_checkboxdiv"><input name="msgid[]" type="checkbox" value="${id}"></div>` +
  `<div class="jq_msg_link pn_title" id="${id}"><a name="anc${id}" id="anc${id}"></a><div style="float: right"><span class="small">Gestern</span></div> <a class="${kl} " data-ttip="x"><i class="glyphicons glyphicons-nameplate"></i>${nick}</a></div></div>`;

test('eroNity 0.15: Absender einer Nachricht, Opa erkannt, Push-Prüfung, Event-Gäste und AWO', async () => {
  const gm = { vaf2_settings: { on: { v: true, src: false }, 'groups.m.visual': { v: true, src: false }, 'groups.m.ignore': { v: true, src: false } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', gm, init: 'window.__scEroTest = (x) => { window.__ero = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero && !!window.__SC))) await wait(100);
  const r = await page.evaluate(async (html) => {
    const e = window.__ero;
    const d = new DOMParser().parseFromString(html, 'text/html');
    const boxes = [...d.querySelectorAll('.single_pn_box')];
    e.merken('AlterMann', 'm', '72'); e.merken('JungerMann', 'm', '25');
    const push = await window.__SC.Push.pruefen('eronity', 'nachrichten', { nick: 'AlterMann' });
    const push2 = await window.__SC.Push.pruefen('eronity', 'nachrichten', { nick: 'Unbekannt' });
    const gaeste = e.nicksAus(new DOMParser().parseFromString('<div><a class="mann jq_tt_trigger" href="profil.php?n=AlterMann">AlterMann</a><a class="paar" href="profil.php?n=Zwei">Zwei</a><a href="profil.php?n=AlterMann">AlterMann</a></div>', 'text/html'));
    return {
      nicks: boxes.map((b) => e.pnNick(b)), weg: boxes.map((b) => !!e.ernWeg(e.pnNick(b), 'interaktionen')),
      push: [push.unterdruecken, push2.grund], gaeste,
      awo: e.ernAwo([{ typ: 'm', alter: [72] }, { typ: 'm', alter: [25] }]),
      // 0.18 (Nutzer 14.12.): ohne Alter = Stufe 3 wie auf JOYclub
      awoOhne: [e.ernAwo([{ typ: 'm', alter: [30] }], window.__SC.Regeln.load()), e.ernAwo([{ typ: 'm', alter: [30] }, { typ: 'm', alter: [] }], window.__SC.Regeln.load())],
    };
  }, PN(1, 'AlterMann', 'mann') + PN(2, 'JungerMann', 'mann'));
  assert.deepEqual(r.nicks, ['AlterMann', 'JungerMann']);
  assert.deepEqual(r.weg, [true, false]);
  assert.deepEqual(r.push, [true, 'Alter unbekannt']);
  assert.deepEqual(r.gaeste, [{ nick: 'AlterMann', typ: 'm' }, { nick: 'Zwei', typ: 'p' }]);
  assert.ok(r.awo > 0 && r.awo <= 100, String(r.awo));
  assert.ok(r.awoOhne[1] > (r.awoOhne[0] || 0), 'Gast ohne Alter erhöht den Anteil: ' + JSON.stringify(r.awoOhne));
  await ctx.close();
});

// 0.15: Ansicht „Phone“ ohne Banner und Desktop-Navigation – runder Knopf unten rechts mit dem Menü des Skripts;
//  Hinweise (#ttttip) und Cookie-Balken deckend; rechte Spalten getauscht
test('eroNity 0.15/0.17: Phone-Ansicht bekommt die Leiste unten, Hinweise deckend, Spalten getauscht', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav>' +
    '<div id="leftblock"><div class="content_box"><p>Inhalt</p></div></div><div id="widescreen0">Erotikbilder</div><div id="widescreen1">Video Clips</div>' +
    '<div id="ttttip" class="jq_tt" style="display:block">Medien</div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', html, init: 'window.__scEroTest = (x) => { window.__ero = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!document.querySelector('#sc-ern-leiste')))) await wait(100);
  const r = await page.evaluate(() => {
    const nav = document.querySelector('#sc-ern-leiste');
    const cs = (sel, p) => getComputedStyle(document.querySelector(sel))[p];
    return { da: !!nav, fixiert: nav && getComputedStyle(nav).position, tipBg: cs('#ttttip', 'backgroundColor'), o0: cs('#widescreen0', 'order'), o1: cs('#widescreen1', 'order') };
  });
  // die Fläche öffnet über der Leiste und liegt ganz im Bild; „Ich“ hat die Einstellungen
  await page.evaluate(() => document.querySelector('#sc-ern-leiste').children[4].click());
  await wait(200);
  const lage = await page.evaluate(() => { const f = document.getElementById('sc-ern-flaeche'); const r = f.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height, ih: innerHeight, texte: [...f.querySelectorAll('a')].map((a) => a.textContent.trim()) }; });
  assert.ok(lage.h > 60 && lage.top >= 0 && lage.bottom <= lage.ih - 60, JSON.stringify(lage));
  assert.ok(r.da, 'Leiste vorhanden');
  assert.equal(r.fixiert, 'fixed');
  assert.ok(lage.texte.some((t) => /Einstellungen/.test(t)), lage.texte.join('|'));
  assert.notEqual(r.tipBg, 'rgba(0, 0, 0, 0)', 'Hinweis nicht durchsichtig');
  assert.ok(+r.o1 < +r.o0, 'Video Clips vor den Erotikbildern');
  await ctx.close();
});

test('eroNity 0.15.1: Blockieren von Hand reiht vorn ein, statt die Warteliste zu ersetzen', async () => {
  const gm = {
    vaf2_settings: { on: { v: true, src: false } },
    ern_block_queue: [{ n: 'A1', t: 'm', a: '70' }, { n: 'A2', t: 'm', a: '71' }, { n: 'Neu', t: 'm', a: '72' }],
    // läuft in einem anderen Tab (frischer Puls): hier wird nichts abgerufen
    ern_block_stand: { running: true, done: 349, fail: 12, start: 1, tab: 'anderer', puls: Date.now() + 600000, why: '', gesamt: 364 },
  };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', gm, init: 'window.__scEroTest = (x) => { window.__ero = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero && !!window.__SC))) await wait(100);
  const r = await page.evaluate(() => {
    window.__ero.einreihen([{ n: 'Neu', t: 'm', a: '72', e: 1 }], { vorne: true });
    return { q: window.__SC.gm('ern_block_queue', []).map((x) => x.n), st: window.__SC.gm('ern_block_stand', null) };
  });
  assert.deepEqual(r.q, ['Neu', 'A1', 'A2'], 'vorn, ohne Doppelte, die alte Warteliste bleibt');
  assert.equal(r.st.done, 349, 'Zähler bleiben');
  assert.equal(r.st.fail, 12);
  assert.equal(r.st.gesamt, 349 + 12 + 3);
  await ctx.close();
});

test('eroNity 0.15.2: veralteter Scan gilt als unterbrochen, unterbrochenes Blockieren behält seine Zähler', async () => {
  const gm = { vaf2_settings: { on: { v: false, src: false } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', gm, init: 'window.__scEroTest = (x) => { window.__ero = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero && !!window.__SC))) await wait(100);
  const r = await page.evaluate(() => {
    const SC = window.__SC, E = window.__ero, h = 3600000, jetzt = Date.now();
    const out = {};
    SC.gs('ern_oscan', { running: true, phase: 'alle', alle: true, start: 500, at: jetzt - 20 * h, puls: jetzt - 7 * h, tab: 'weg' });
    const a = E.scanStand(); out.alt = [a.running, a.why];
    SC.gs('ern_oscan', { running: true, phase: 'alle', alle: true, start: 500, at: jetzt - 20 * h, puls: jetzt - 60000, tab: 'anderer' });
    const b = E.scanStand(); out.frisch = [b.running, b.why || ''];
    SC.gs('ern_block_stand', { running: false, why: 'angehalten nach Fehler: Formular nicht gefunden', done: 584, fail: 3, start: 42, ende: jetzt - h });
    const c = E.bstNeu({ still: true, man: null }, 10); out.weiter = [c.done, c.fail, c.start, c.gesamt, !!c.fortgesetzt, c.running];
    SC.gs('ern_block_stand', { running: false, why: 'fertig', done: 584, fail: 3, start: 42, ende: jetzt - h });
    const d = E.bstNeu({ still: true, man: null }, 10); out.fertig = [d.done, d.fail, d.gesamt];
    SC.gs('ern_block_stand', { running: false, why: 'angehalten', done: 584, fail: 3, start: 42, ende: jetzt - 30 * h });
    const e = E.bstNeu({ still: true, man: null }, 10); out.alt2 = [e.done, e.gesamt];
    return out;
  });
  assert.deepEqual(r.alt, [false, 'unterbrochen'], 'Puls 7 h alt: unterbrochen');
  assert.deepEqual(r.frisch, [true, ''], 'Puls frisch: läuft weiter');
  assert.deepEqual(r.weiter, [584, 3, 42, 597, true, true], 'unterbrochen, 1 h alt: Zähler bleiben');
  assert.deepEqual(r.fertig, [0, 0, 10], 'fertig: neuer Lauf');
  assert.deepEqual(r.alt2, [0, 10], 'älter als 24 h: neuer Lauf');
  await ctx.close();
});

test('eroNity 0.15.2: Scan-Fenster deckend (die Regel für durchsichtige Seitenblöcke trifft es nicht)', async () => {
  const html = '<html><head></head><body id="thebody"><div class="content_box">Inhalt</div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', html, gm: {}, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__SC))) await wait(100);
  await wait(1500);
  const r = await page.evaluate(async () => {
    window.__SC.ScanDialog.lauf({ pf: 'eronity', titel: 'Test', abbrechen: () => {} });
    await new Promise((res) => setTimeout(res, 300));
    const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : null; };
    const p = document.createElement('div'); p.className = 'ern-pop-hg'; p.innerHTML = '<div class="ern-pop">x</div>'; document.body.append(p);
    return { hg: bg('.sc-sd-hg'), box: bg('.sc-sd'), bahn: bg('.sc-sd-bahn'), seite: bg('#thebody .content_box'), ernHg: bg('.ern-pop-hg'), ernPop: bg('.ern-pop') };
  });
  assert.equal(r.seite, 'rgba(0, 0, 0, 0)', 'die Regel greift auf der Seite');
  assert.equal(r.box, 'rgb(31, 32, 35)');
  assert.equal(r.hg, 'rgba(0, 0, 0, 0.6)');
  assert.equal(r.bahn, 'rgb(58, 59, 62)');
  assert.equal(r.ernPop, 'rgb(36, 38, 43)', 'EroNity-eigenes Auswahlfenster bleibt deckend (0.15.2-test1)');
  assert.equal(r.ernHg, 'rgba(0, 0, 0, 0.6)');
  await ctx.close();
});

// 0.17: Ansicht „Phone“ – Leiste unten statt rundem Knopf, Menüs als Fläche, Erkennungszeichen für die App
test('eroNity Phone: Leiste unten mit fünf Einträgen, Menü „Mitglieder“ mit Fickliste, Marke für die App', async () => {
  const html = '<html><head><meta charset="utf-8"></head><body><div id="thebody"><nav class="mobmenu"><a href="profil.php?n=Mein%20Name">Mein Profil</a><a href="start.php?job=logout">abmelden</a></nav>' +
    '<div id="horizontalbuttons">≡</div><div class="content_box">Inhalt</div></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/activity.php', html });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!document.getElementById('sc-ern-leiste')))) await wait(150);
  const r = await page.evaluate(async () => {
    const nav = document.getElementById('sc-ern-leiste');
    const texte = [...nav.children].map((a) => a.textContent.trim());
    const aktiv = nav.querySelector('a.sc-aktiv')?.textContent.trim();
    nav.children[3].click();
    await new Promise((r) => setTimeout(r, 50));
    const fl = document.getElementById('sc-ern-flaeche');
    const auf = fl.classList.contains('sc-auf'), eintraege = [...fl.querySelectorAll('a')].map((a) => a.textContent.trim());
    // test140: im Scan-Symbol bleibt die Lupe klein (die Figur bleibt sichtbar)
    const sym = fl.querySelector('.sc-scan-symbol'), svgs = sym ? [...sym.querySelectorAll(':scope > svg')].map((x) => Math.round(x.getBoundingClientRect().width)) : [];
    nav.children[4].click();
    await new Promise((r) => setTimeout(r, 50));
    const ich = [...fl.querySelectorAll('a')].map((a) => a.textContent.trim());
    return { svgs, texte, aktiv, auf, eintraege, ich, slot: !!document.getElementById('sc-ern-ich-app'), marke: document.documentElement.dataset.scErnLeiste,
      hamburger: getComputedStyle(document.getElementById('horizontalbuttons')).display, alterKnopf: !!document.querySelector('#ern-me:not(.ern-leiste-marke)') };
  });
  assert.deepEqual(r.texte.slice(0, 4), ['Start', 'Medien', 'Postfach', 'Mitglieder']);
  assert.match(r.texte[4], /Ich$/);   // Initiale + „Ich“
  assert.equal(r.aktiv, 'Start');
  assert.equal(r.auf, true);
  assert.equal(r.svgs.length, 2, JSON.stringify(r.svgs)); assert.ok(r.svgs[1] < r.svgs[0], 'Lupe kleiner als die Figur: ' + JSON.stringify(r.svgs));
  assert.ok(r.eintraege.includes('Fickliste') && r.eintraege.includes('Mitglieder-Suche (Amateure)') && r.eintraege.includes('Chat'));
  assert.ok(r.ich.includes('Mein Profil ansehen') && r.ich.includes('Kontakte') && r.ich.at(-1) === 'abmelden');
  assert.equal(r.slot, true);
  assert.equal(r.marke, '1');
  assert.equal(r.hamburger, 'none');
  assert.equal(r.alterKnopf, false);
  await ctx.close();
});

// 0.18 (test11 Nachtrag E1–E5): Quallen-Liste als Karten im gemeinsamen Aufbau, Kopf wie Poppen (Namen erfunden)
test('eroNity 0.18: Quallen-Liste mit Karten, Stufe statt Geschlechtswort, ohne Erklärtext und Scan-Knopf', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav><div class="content_box"><div class="navi_intern"><div class="navi_intern_active">Amateur suchen</div><a class="navi_intern_link" href="halloffame.php">Hall of Fame</a></div><form>Suche</form></div></body></html>';
  const jetzt = Date.now();
  const gm = { vaf2_settings: { on: { v: true, src: false }, 'moppel.on': { v: true, src: false }, 'groups.w.visual': { v: true, src: false },
    'moppel.types': { v: ['w', 'pw'], src: ['m', 'w'] }, 'moppel.labels': { v: ['Mollig', 'Mollige', 'Mastschwein', 'Mastschweine', 'Qualle', 'Quallen'], src: ['Kurvig', 'Kurvige', 'Üppig', 'Üppige', 'XXL', 'XXL'] } }, ern_design_on: true,
    ern_quallen: { testfrau: { n: 'TestFrau', t: 'w', a: '41', ort: 'Teststadt', kb: 11, bmi: 55.8, first: jetzt - 86400000, at: jetzt, llAt: jetzt },
      testpaar: { n: 'TestPaar', t: 'p', a: '38/40', ort: 'Musterdorf', kb: 10, first: jetzt, at: jetzt, llAt: jetzt } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/search.php#quallen', html, gm });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!document.querySelector('.ern-qu .ern-qu-karte')))) await wait(200);
  await wait(500);
  const r = await page.evaluate(() => {
    const s = document.querySelector('.ern-qu');
    const k = [...s.querySelectorAll('a.ern-qu-karte')];
    return {
      karten: k.length, zeilen: s.querySelectorAll('.ern-fl-zeile').length, intro: !!s.querySelector('.ern-s-intro'),
      knoepfe: [...s.querySelectorAll('button')].map((b) => b.textContent), fd: !!s.querySelector('details.ern-qu-fd'), offen: s.querySelector('details.ern-qu-fd').open,
      sorts: [...s.querySelectorAll('.ern-qu-sort .chip')].map((c) => c.textContent), cnt: s.querySelector('.ern-qu-sort .cnt').textContent,
      erste: k[0] && k[0].querySelector('b').textContent, info: k[0] && k[0].querySelector('.info').textContent,
      alterPille: !!(k[0] && k[0].querySelector('.info .sc-pille')), wort: k[0] && k[0].querySelector('.info .wort').textContent,
      moppel: !!(k[0] && k[0].querySelector('.sc-st-moppel .sc-pille')), moppelPaar: k[1] ? (k[1].querySelector('.sc-st-moppel .sc-pille') || {}).textContent || null : 'keine Karte', stand: /^Stand: /.test(s.querySelector('.ern-qu-stand').textContent),
      ort: k[0] && k[0].querySelector('.tx > .ort') && k[0].querySelector('.tx > .ort').textContent,
      h: [getComputedStyle(s.querySelector('h1')).fontSize, !!s.querySelector('h1 svg mask')],
      breit: s.classList.contains('ern-breit') && getComputedStyle(s).maxWidth === 'none',
      navi: getComputedStyle(document.querySelector('.navi_intern')).flexWrap + ' ' + getComputedStyle(document.querySelector('.navi_intern')).overflowX,
    };
  });
  assert.equal(r.karten, 2);
  assert.ok(r.breit, "Quallen-Liste über die ganze Breite (Nutzer 15.12.)");
  assert.equal(r.zeilen, 0, 'keine Zeilen mehr (E1)');
  assert.equal(r.intro, false, 'kein Erklärtext (E5)');
  assert.deepEqual(r.knoepfe, [], 'kein Scan-Knopf und kein Knopf auf den Karten (E3/E5)');
  assert.ok(r.fd && !r.offen, 'Suchfilter aufklappbar, anfangs zu');
  assert.deepEqual(r.sorts, ['BMI', 'Zuletzt gefunden', 'A–Z']);
  assert.equal(r.cnt, '2 Treffer');
  assert.ok(r.stand);
  assert.equal(r.erste, 'TestFrau', 'BMI-Sortierung: höchste Stufe zuerst');
  assert.ok(!/BMI|→|Profil:/.test(r.info), 'keine BMI-Rechnung auf der Karte (E4): ' + r.info);
  assert.ok(r.alterPille, 'Alter als Pille in Stufenfarbe');
  assert.equal(r.wort, 'Frau', 'Stufenwort aus der Einstufung (Standardbezeichnung der Stufe 2 bei Frauen)');
  assert.ok(r.moppel, 'Moppel-Pille unten rechts');
  assert.ok(r.moppelPaar, 'test45: Paar mit Körperbau Mollig ohne BMI zeigt die erste Moppel-Stufe: ' + r.moppelPaar);
  assert.equal(r.ort, 'Teststadt', 'test12 R1: Ort in eigener Zeile, nicht in der Infozeile');
  assert.ok(!/Teststadt/.test(r.info));
  assert.deepEqual(r.h, ['21px', true], 'Q1/Q2: Überschrift kleiner, Symbol dicke Person');
  assert.equal(r.navi, 'nowrap auto', 'test12 R2: Reiterleiste bricht nicht um, sondern scrollt');
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): „Alle Mitglieder“ über den Mitglieder-Scan des Kerns – Zählung wie bisher
test('eroNity 0.18: Opa-Scan „Alle Mitglieder“ über den Kern – gesehen, Treffer, Trefferliste', async () => {
  const zeile = (nick, txt) => `<div class="row"><a href="profil.php?n=${nick}">${nick}</a> ${txt}</div>`;
  const AM = `<html><body><div class="content_box">${zeile('AltA', 'Mann, 70')}${zeile('JungB', 'Mann, 30')}${zeile('AltC', 'Mann, 81')}</div></body></html>`;
  const api = (path, req) => (path === '/amateure.php' ? { contentType: 'text/html', body: req.query.start === '0' ? AM : '<html><body><div class="content_box"></div></body></html>' } : null);
  const gm = { vaf2_settings: { 'groups.m.ignore': { v: true, src: false } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/', api, gm, init: 'window.__scEroTest = (x) => { window.__ero = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  await page.evaluate(() => { window.__ero.opaScanStarten('probe', { alle: true }, true); });
  let st = null;
  for (let i = 0; i < 100; i++) { st = await page.evaluate(() => window.__ero.scanStand()); if (st && !st.running) break; await wait(200); }
  assert.ok(st && !st.running, 'Scan beendet');
  assert.equal(st.gesehen, 3);
  assert.equal(st.treffer, 2);
  const tr = await page.evaluate(() => GM_getValue('ern_oscan_treffer', []).map((t) => t.n));
  assert.deepEqual(tr, ['AltA', 'AltC']);
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): Einstellungen in der gemeinsamen Reihenfolge des Kerns (SC.Einstellungen)
test('eroNity 0.18: Einstellungsseite in der gemeinsamen Reihenfolge', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/', init: 'window.__scEroTest = (x) => { window.__ero = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const r = await page.evaluate(() => { const s = window.__ero.seiteOpaEcht(); const k = (x) => x.querySelector(':scope > .ern-s-kopf > span').textContent;
    return { alle: [...s.querySelectorAll(':scope > .ern-s-sec')].map(k), ex: [...s.querySelectorAll(':scope > .ern-s-sec[data-sc-experte]')].map(k), schalter: !!s.querySelector('.ern-s-exp') }; });
  assert.deepEqual(r.alle, ['Moppel-Liebhaber', 'Grenzen und Blockieren', 'AWO-Faktor', 'Scans & Whitelist', 'Gruppen', 'Ignorierliste', 'Sicherung', 'Home Assistant', 'Anzeige', 'Kontobindung', 'Betrieb']);
  assert.deepEqual(r.ex, ['Home Assistant', 'Anzeige', 'Kontobindung', 'Betrieb'], 'Home Assistant zuoberst unter „Experten-Einstellungen“ (Nutzer 14.12.; Betrieb wie JOYclub)');
  assert.ok(r.schalter);
  // Framework 57: Kontobindung aus dem Kern (ohne Besitzer nur „Daten gehören zu“, mit Besitzer dazu „Übergeben …“)
  { const kb = await page.evaluate(() => { GM_setValue('ern_owner', { uid: '5', nick: 'Ich', seit: 1 }); const s = window.__ero.seiteOpaEcht();
      const sec = [...s.querySelectorAll(':scope > .ern-s-sec')].find((x) => x.querySelector(':scope > .ern-s-kopf > span').textContent === 'Kontobindung');
      return [...sec.querySelectorAll('.ern-s-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()); });
    assert.equal(kb.length, 2, JSON.stringify(kb)); assert.match(kb[0], /^Daten gehören zu ?Ich, seit /); assert.match(kb[1], /Daten an anderes Konto übergeben ?Übergeben …$/); }
  // Framework 51: Ignore-Liste wie xHamster, Vorgemerkt mit Zahl aus der Vormerkliste (Alter zählt seit dem Vormerken weiter)
  const ig = await page.evaluate(() => {
    GM_setValue('ern_vorm', { opa1: { n: 'Opa1', t: 'm', a: '40', at: Date.now() - 40 * 365.25 * 864e5 }, jung: { n: 'Jung', t: 'm', a: '30', at: Date.now() } });
    const s = window.__ero.seiteOpaEcht(); const sec = [...s.querySelectorAll(':scope > .ern-s-sec')].find((x) => x.querySelector(':scope > .ern-s-kopf > span').textContent === 'Ignorierliste');
    return sec.innerText; });
  assert.match(ig, /Vorgemerkt/); assert.match(ig, /2 kurz vor der Grenze · \d+ inzwischen drüber/); assert.match(ig, /Ignorierliste abgleichen/);   // 0.19 (dev16): einheitlich; „Älteste ausblenden“ ohne visuelle Einstufung nicht gezeigt
  await ctx.close();
});

// 0.18 (Nutzer 14.12., Einstellungen Punkt 6): Gruppen wie auf Poppen – Leitung auf der Whitelist, verwaltete Gruppen ganz
test('eroNity 0.18: Gruppen-Leitung und verwaltete Gruppen', async () => {
  const karte = (grid, name, besitzer) => `<div class="UniversialBox UniversialBox_type_group"><div class="UniversialBox_title"><span><a href="group.php?grid=${grid}">${name}</a></span></div><div class="UniversialBox_footer">Gruppe verlassen Besitzer <a href="profil.php?n=${besitzer}">${besitzer}</a></div></div>`;
  const mitgl = (mods, leute) => `<html><head><title>Mitglieder</title></head><body><div class="content_box container-fluid"><h6>${mods.length} Moderatoren</h6><div class="h6box">${mods.map((n) => `<a href="profil.php?n=${n}" class="mann">${n}</a>`).join('')}</div><div class="spacer"></div><h6>${leute.length} Mitglieder der Gruppe</h6><div class="h6box">${leute.map((n) => `<a href="profil.php?n=${n}" class="frau">${n}</a>`).join('')}</div></div></body></html>`;
  const { page, ctx } = await openPage(browser, {
    url: 'https://www.eronity.com/start.php',
    init: 'window.__scEroTest = (x) => { window.__ero = x; };',
    api: (path, { query }) => {
      if (path === '/mygroups.php') return { contentType: 'text/html', body: `<html><head><title>Gruppen Verwaltung</title></head><body><div class="content_box">${karte(1, 'Fremd', 'Chef1')}${karte(2, 'Meine', 'Ich')}</div></body></html>` };
      if (path === '/groupmember.php' && query.grid === '1') return { contentType: 'text/html', body: mitgl(['Mod1'], ['A1', 'A2']) };
      if (path === '/groupmember.php' && query.grid === '2') return { contentType: 'text/html', body: query.start ? mitgl([], []) : mitgl(['Ich'], ['B1', 'B2']) };
      return null;
    },
  });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const r = await page.evaluate(async () => {
    const d = document.createElement('div'); d.id = 'idlogin'; d.innerHTML = '<span class="logincheck"><a href="profil.php?n=Ich">Ich</a></span>'; document.body.appendChild(d);
    await window.__ero.gruppenMerken();
    const g = GM_getValue('ern_gruppen', {});
    return { ich: [g[1].ich, g[2].ich], gruende: ['Chef1', 'Mod1', 'A1', 'B1', 'Ich'].map((n) => window.__ero.schutzGrund(n)) };
  });
  assert.deepEqual(r.ich, ['', 'besitzer']);
  assert.deepEqual(r.gruende, ['Gruppen-Leitung', 'Gruppen-Leitung', '', 'Verwaltete Gruppe', 'Du selbst']);
  await ctx.close();
});

// 0.18 (Framework 53): Textvorlagen und Termine im EroNity-Nachrichtenfeld – fügt ein, sendet nicht
test('eroNity 0.18: Textvorlage im Nachrichtenfeld einfügen', async () => {
  const html = '<html><head></head><body><form action="pn.php" method="post"><div class="h6box"><textarea required name="ckinputtext" id="ckinputtext"></textarea></div></form></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/pn.php?id=x&answ=1', html,
    init: 'window.__scTest = (SC) => { window.__SC = SC; }; window.CKEDITOR = { instances: { ckinputtext: { focus() {}, insertText(t) { window.__eingefuegt = (window.__eingefuegt || []).concat(t); } } } };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!document.getElementById('sc-ern-tpl')))) await wait(100);
  const r = await page.evaluate(async () => {
    window.__SC.SH.call = async (op, a) => (op === 'all' ? [{ name: 'Hallo', text: 'Hallo du *g*' }, { name: 'Weg', text: 'x', deleted: true }] : { text: '31.12.2099 - Club - Silvester - https://beispiel.de' });
    document.querySelector('#sc-ern-tpl button').click();
    for (let i = 0; i < 40 && !document.querySelector('#sc-ern-tpl-dd [style*="cursor"]'); i++) await new Promise((x) => setTimeout(x, 100));
    const zeilen = [...document.querySelectorAll('#sc-ern-tpl-dd [style*="cursor"]')];
    const titel = zeilen.map((z) => z.firstChild.textContent);
    zeilen[zeilen.length - 1].click();
    zeilen[0].click();
    return { titel, eingefuegt: window.__eingefuegt, gesendet: false, dd: !!document.getElementById('sc-ern-tpl-dd') };
  });
  assert.equal(r.titel.length, 2, JSON.stringify(r));
  assert.equal(r.titel[1], 'Hallo');
  assert.deepEqual(r.eingefuegt[0], 'Hallo du', 'Nutzer 15.12.: ohne Smileys');
  assert.match(r.eingefuegt[1] || '', /Silvester/);
  await ctx.close();
});

// 0.18 (Nutzer 15.12. 10:49): Zeilen im Nachrichteneditor (CKEditor-iframe) nicht schwarz auf weiß
test('eroNity 0.18: Nachrichteneditor dunkel, auch Zeilen mit Text', async () => {
  const html = '<html><head></head><body id="thebody"><form action="pn.php" method="post"><div class="h6box"><textarea id="ckinputtext"></textarea><iframe id="ckf"></iframe></div></form></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/pn.php?id=x&answ=1', html,
    init: 'window.__scTest = (SC) => { window.__SC = SC; }; document.addEventListener("DOMContentLoaded", () => { const d = document.getElementById("ckf").contentDocument; d.open(); d.write("<html><head><style>body{background:#fff;color:#333} p{background:#fff;color:#000}</style></head><body><p>Hallo</p><p><br></p></body></html>"); d.close(); window.__h = []; window.CKEDITOR = { instances: { ckinputtext: { document: { $: d }, on(n, f) { window.__h.push([n, f]); }, focus() {}, insertText() {} } } }; });' });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => { const f = document.getElementById('ckf'); return !!(f && f.contentDocument.getElementById('sc-ern-ck')); }))) await wait(150);
  const r = await page.evaluate(() => { const d = document.getElementById('ckf').contentDocument, w = d.defaultView;
    return { body: w.getComputedStyle(d.body).backgroundColor, p: [...d.querySelectorAll('p')].map((x) => [w.getComputedStyle(x).backgroundColor, w.getComputedStyle(x).color]), ereignisse: window.__h.map(([n]) => n) }; });
  assert.equal(r.body, 'rgb(38, 40, 45)', JSON.stringify(r));
  for (const [bg, fg] of r.p) { assert.equal(bg, 'rgba(0, 0, 0, 0)', JSON.stringify(r)); assert.equal(fg, 'rgb(228, 228, 231)', JSON.stringify(r)); }
  assert.ok(r.ereignisse.includes('contentDom'), JSON.stringify(r));
  await ctx.close();
});

// 0.18 (Nutzer 15.12. 11:49/11:55): auch Gruppenbeiträge und Kommentare (Editor kommt später, z. B. im Popup)
test('eroNity 0.18: später erzeugter Editor (Gruppe, Kommentar) wird dunkel', async () => {
  const html = '<html><head></head><body id="thebody"><iframe id="ckf"></iframe></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/group.php?grid=1', html,
    init: 'window.__scTest = (SC) => { window.__SC = SC; }; window.__g = []; window.CKEDITOR = { instances: {}, on(n, f) { window.__g.push([n, f]); } };' });
  await wait(1500);
  const r = await page.evaluate(async () => { const d = document.getElementById('ckf').contentDocument; d.open(); d.write('<html><head><style>p{background:#fff;color:#000}</style></head><body><p>x</p></body></html>'); d.close();
    const ed = { document: { $: d }, on() {} }; window.CKEDITOR.instances.k1 = ed;
    for (const [n, f] of window.__g) if (n === 'instanceReady') f({ editor: ed });
    await new Promise((x) => setTimeout(x, 200)); const w = d.defaultView, p = d.querySelector('p');
    return { st: !!d.getElementById('sc-ern-ck'), bg: w.getComputedStyle(p).backgroundColor, fg: w.getComputedStyle(p).color }; });
  assert.ok(r.st, JSON.stringify(r)); assert.equal(r.bg, 'rgba(0, 0, 0, 0)'); assert.equal(r.fg, 'rgb(228, 228, 231)');
  await ctx.close();
});

// 0.18 (Nutzer 15.12. 12:14): Fickliste über die ganze Breite des Hauptbereichs (mehr Karten je Zeile)
test('eroNity 0.18: Fickliste nutzt die ganze Breite', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav><div class="content_box" style="width:1800px"><p>Einstellungen</p></div></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/settings.php#fickliste', html, gm: { ern_design_on: true }, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  await page.setViewportSize({ width: 1900, height: 900 });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!document.querySelector('.content_box > .ern-seite')))) await wait(150);
  const w = await page.evaluate(() => Math.round(document.querySelector('.content_box > .ern-seite').getBoundingClientRect().width));
  assert.ok(w > 1500, 'Breite ' + w);
  await ctx.close();
});

// 0.19 (dev1): EroNity-Mitglieder im Gedächtnis des Kerns (IndexedDB) statt im Tampermonkey-Speicher; alter Stand wird übernommen und bleibt
test('eroNity 0.19: Mitglieder-Gedächtnis übernimmt ern_mitglieder, merkt Neues in IndexedDB', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav><div class="content_box"></div></body></html>';
  const tag = Math.floor(Date.now() / 864e5) - 10;
  const gm = { ern_design_on: true, ern_mitglieder: { anna: ['w', '40', tag, 'Anna'], paarx: ['p', '50/48', tag, 'PaarX'] } };
  const { page, ctx, gmDump } = await openPage(browser, { url: 'https://www.eronity.com/start.php', html, gm, init: 'window.__scEroTest = (E) => { window.__ero = E; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!window.__ero))) await wait(150);
  const r = await page.evaluate(async () => { const E = window.__ero; await E.memLaden;
    E.merken('Neu1', 'm', '33'); await E.ErnMem.flush();
    let n = 0; const ids = []; await E.ErnMem.each((x) => { n++; ids.push(x.uid + ':' + x.alter); });
    return { n, ids: ids.sort(), anna: E.wissen('Anna'), neu: E.wissen('neu1') }; });
  const g = await page.evaluate(() => (window.__gmDump ? window.__gmDump() : null));
  assert.equal(r.n, 3, JSON.stringify(r)); assert.deepEqual(r.ids, ['anna:40', 'neu1:33', 'paarx:50/48']);
  assert.equal(r.anna.typ, 'w'); assert.equal(r.neu.typ, 'm');
  await ctx.close();
});

// 0.18 (Nutzer 15.12. 01:51): Gruppen-Scan auf EroNity – Besitzer und Moderatoren zuverlässig auf die Whitelist; einfache
//  Mitglieder erfasst „Alle Mitglieder“ (keine Profilaufrufe, keine Mitgliederseiten über die erste hinaus)
test('eroNity 0.18: Gruppen als Scan-Quelle liest die Leitung', async () => {
  const karte = (grid, name, besitzer) => `<div class="UniversialBox UniversialBox_type_group"><div class="UniversialBox_title"><span><a href="group.php?grid=${grid}">${name}</a></span></div><div class="UniversialBox_footer">Besitzer <a href="profil.php?n=${besitzer}">${besitzer}</a></div></div>`;
  const mitgl = (mods, leute) => `<html><body><div class="content_box"><h6>${mods.length} Moderatoren</h6><div class="h6box">${mods.map((n) => `<a href="profil.php?n=${n}">${n}</a>`).join('')}</div><h6>${leute.length} Mitglieder der Gruppe</h6><div class="h6box">${leute.map((n) => `<a href="profil.php?n=${n}" class="mann">${n}</a>`).join('')}</div></div></body></html>`;
  const { page, ctx, calls } = await openPage(browser, {
    url: 'https://www.eronity.com/start.php',
    init: 'window.__scEroTest = (x) => { window.__ero = x; };',
    api: (path, { query }) => {
      if (path === '/mygroups.php') return { contentType: 'text/html', body: `<html><head><title>Gruppen Verwaltung</title></head><body><div class="content_box">${karte(7, 'G7', 'Chef')}</div></body></html>` };
      if (path === '/groupmember.php') return { contentType: 'text/html', body: mitgl(['Moddy'], ['Opa80', 'Jung25']) };
      return null;
    },
  });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const r = await page.evaluate(async () => {
    await window.__ero.opaScanStarten('dry', { alle: false, gruppen: true }, true);
    for (let i = 0; i < 150 && (window.__ero.scanStand() || {}).running; i++) await new Promise((x) => setTimeout(x, 200));
    return { gruende: ['Chef', 'Moddy', 'Opa80'].map((n) => window.__ero.schutzGrund(n)), qn: window.__ero.scanStand().qn };
  });
  assert.deepEqual(r.gruende, ['Gruppen-Leitung', 'Gruppen-Leitung', '']);
  assert.equal(r.qn.leitung, 2);
  assert.equal(calls.filter((c) => c.path === '/profil.php').length, 0, 'keine Profilaufrufe');
  assert.equal(calls.filter((c) => c.path === '/groupmember.php').length, 1, 'nur die erste Mitgliederseite je Gruppe');
  await ctx.close();
});


// 0.18 (test118, App-Chat 15.12.): schmal stand die Wertespalte neben einer festen 230-px-Beschriftung – jetzt untereinander
test('eroNity 0.18: Einstellungen am Handy – Beschriftung über dem Wert, Wert über die volle Breite', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/', html: '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body id="thebody"><div class="content_box"></div></body></html>', init: 'window.__scEroTest = (x) => { window.__ero = x; };' });
  await page.setViewportSize({ width: 411, height: 900 });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero))) await wait(100);
  const r = await page.evaluate(() => { document.querySelector('.content_box').appendChild(window.__ero.seiteOpaEcht());
    const z = [...document.querySelectorAll('.ern-s-row')].find((x) => x.querySelector('.ern-s-th') && /Warteliste/.test(x.querySelector('.ern-s-th').textContent));
    const th = z.querySelector('.ern-s-th').getBoundingClientRect(), td = z.querySelector('.ern-s-td').getBoundingClientRect(), zr = z.getBoundingClientRect();
    return { untereinander: td.top >= th.bottom - 1, breit: Math.round(td.width / zr.width * 100) }; });
  assert.equal(r.untereinander, true); assert.ok(r.breit >= 95, 'Wert ' + r.breit + ' % breit');
  await ctx.close();
});

// 0.18 (Framework 58): Warteliste über den Kern-Lauf – blockiert, verwirft Nicht-mehr-Treffer, hält bei fehlendem Formular sofort an
test('eroNity 0.18: Warteliste abarbeiten über SC.Blockieren.lauf', async () => {
  const posts = [];
  let formular = true;
  const form = () => `<html><body><div class="content_box">${formular ? '<form action="ignore.php"><input name="job" value="ignoreuser"><input name="csrf_token" value="x"></form>' : ''}</div></body></html>`;
  const api = (path, req) => {
    if (!/ignore\.php$/.test(path)) return null;
    if (req.method === 'POST') { const n = String(req.body || '').match(/name="username"\r?\n\r?\n([^\r\n]+)/); posts.push(n && n[1]); return { status: 200, body: '<html><body><div class="content_box"><div class="tellok">Mitglied wurde geblockt</div></div></body></html>', contentType: 'text/html' }; }
    return { status: 200, body: form(), contentType: 'text/html' };
  };
  const gm = { vaf2_settings: { on: { v: true, src: false }, 'groups.m.ignore': { v: true, src: false } },
    ern_block_queue: [{ n: 'Alt1', t: 'm', a: '80', e: 1 }, { n: 'Alt2', t: 'm', a: '85', e: 1 }],
    ern_block_stand: { running: true, done: 0, fail: 0, start: 1, tab: '', puls: 0, why: '', gesamt: 2 } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', gm, api, init: 'window.__scEroTest = (x) => { window.__ero = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero && !!window.__SC))) await wait(100);
  await page.evaluate(() => window.__ero.blockLauf());
  for (let i = 0; i < 150 && !(await page.evaluate(() => !(window.__SC.gm('ern_block_stand', {}) || {}).running)); i++) await wait(100);
  const r = await page.evaluate(() => ({ q: window.__SC.gm('ern_block_queue', []).length, st: window.__SC.gm('ern_block_stand', null) }));
  assert.equal(r.q, 0); assert.equal(r.st.done, 2, JSON.stringify(r.st)); assert.equal(r.st.why, 'fertig');
  // fehlendes Formular (abgemeldet): sofort anhalten, Warteliste bleibt
  formular = false;
  await page.evaluate(() => { window.__SC.gs('ern_block_queue', [{ n: 'Alt3', t: 'm', a: '90', e: 1 }, { n: 'Alt4', t: 'm', a: '91', e: 1 }]); window.__SC.gs('ern_block_stand', { running: true, done: 0, fail: 0, start: 1, tab: '', puls: 0, why: '', gesamt: 2 }); });
  await page.evaluate(() => window.__ero.blockLauf());
  for (let i = 0; i < 100 && !(await page.evaluate(() => !(window.__SC.gm('ern_block_stand', {}) || {}).running)); i++) await wait(100);
  const r2 = await page.evaluate(() => ({ q: window.__SC.gm('ern_block_queue', []).map((x) => x.n), st: window.__SC.gm('ern_block_stand', null) }));
  assert.match(r2.st.why, /^angehalten nach Fehler: Formular/); assert.equal(r2.st.fail, 1); assert.deepEqual(r2.q, ['Alt4']);
  await ctx.close();
});

// 0.18 (test122, Nutzer 15.12.): Zeitmarken für das Aufblitzen der Originalseite
test('eroNity 0.18: Zeitmarken Skriptstart, unsichtbar, eingeblendet', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!(window.__scZeiten && window.__scZeiten.ernEingeblendet)))) await wait(100);
  const z = await page.evaluate(() => window.__scZeiten);
  for (const k of ['skriptStart', 'ernStart', 'ernUnsichtbar', 'ernEingeblendet']) assert.ok(z[k] != null, k + ': ' + JSON.stringify(z));
  assert.ok(parseInt(z.ernUnsichtbar, 10) <= parseInt(z.ernEingeblendet, 10));
  await ctx.close();
});

// 0.18 (test123, Nutzer 15.12.): Vorskript hält EroNity dunkel, bis das Hauptskript fertig ist; ausgeschaltetes Modul gibt sofort frei
test('eroNity 0.18: Vorlauf – unsichtbar bis zum Umbau, ausgeschaltet sofort sichtbar', async () => {
  const { readFileSync } = await import('node:fs');
  const vorlauf = readFileSync(new URL('../swinger-companion-vorlauf.user.js', import.meta.url), 'utf8');
  const a = await openPage(browser, { url: 'https://www.eronity.com/start.php', init: vorlauf });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await a.page.evaluate(() => document.documentElement.classList.contains('ern-bereit')))) await wait(50);
  const r = await a.page.evaluate(() => ({ z: window.__scZeiten, op: getComputedStyle(document.body).opacity }));
  assert.ok(r.z.vorlauf != null && parseInt(r.z.vorlauf, 10) <= parseInt(r.z.ernEingeblendet, 10), JSON.stringify(r.z));
  await a.ctx.close();
  const b = await openPage(browser, { url: 'https://www.eronity.com/start.php', init: vorlauf, gm: { sc_seiten_aus: { eronity: true } } });
  await wait(600);
  const sichtbar = await b.page.evaluate(() => document.documentElement.classList.contains('ern-bereit'));
  assert.equal(sichtbar, true, 'ausgeschaltet: nicht 3 s dunkel');
  await b.ctx.close();
});

// 0.19 (Nutzer 16.12.): Kommentare – Opa-Kommentar ausblenden; unter eigener Galerie (Formular mit cjob) bei „Löschen“ löschen,
//  unter Videos ohne Löschformular nur ausblenden; Kontakte nie, Profil-/Videoseiten = „Gruppen“
test('eroNity 0.19: Kommentare ausblenden/löschen, Kontakte nie, sonst Gruppen', async () => {
  const gm = { vaf2_settings: { on: { v: true, src: false }, 'groups.m.visual': { v: true, src: false }, 'ausblenden.eronity.kommentare': { v: 'loeschen', src: 'ausblenden' } } };
  const zeile = (nick, form) => `<div class="changebg row"><div class="row comment"><div class="col-xs-2"><a class="commentrclink" href="profil.php?n=${nick}"><img></a></div>
    <div class="col-xs-10"><div class="comments_right">${form ? '<div class="showedit_trigger"><div class="showedit_menu"><form action="gallery.php" method="post"><input name="id" type="hidden" value="5"><input name="cid" type="hidden" value="9"><input name="cjob" type="hidden" value="k"><input name="csrf_token" type="hidden" value="t"><button type="submit" class="linkb glyphicons-bin">entfernen</button></form></div></div>' : ''}<div><span class="userinputcomment">x</span></div></div></div></div></div>`;
  const html = `<html><body><div class="container-fluid">${zeile('AlterMann', true)}${zeile('JungerMann', true)}${zeile('AlterMann', false)}</div></body></html>`;
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.eronity.com/gallery.php?id=5', html, gm, api: (p, r) => (p === '/gallery.php' && r.method === 'POST' ? { contentType: 'text/html', body: 'ok' } : null),
    init: 'window.__scEroTest = (x) => { window.__ero = x; }; window.__scTest = (SC) => { window.__SC = SC; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero && !!window.__SC))) await wait(100);
  await page.evaluate(() => { window.__ero.merken('AlterMann', 'm', '72'); window.__ero.merken('JungerMann', 'm', '25'); window.__ero.ernKommentare(); });
  await wait(600);
  const r = await page.evaluate(() => ({
    rest: [...document.querySelectorAll('.changebg')].map((e) => e.style.display === 'none' ? 'weg' : 'da'),
    leiste: !!document.getElementById('sc-ab-kommentare'),
    kat: window.__ero.ernKat(),
  }));
  assert.deepEqual(r.rest, ['da', 'weg'], JSON.stringify(r) + JSON.stringify(calls.filter((c) => c.method === 'POST').map((c) => c.path)));   // gelöschte Zeile entfernt, Video-artige Zeile ohne Formular ausgeblendet
  assert.ok(r.leiste);
  assert.equal(r.kat, 'gruppen');
  const post = calls.filter((c) => c.method === 'POST' && c.path === '/gallery.php');
  assert.equal(post.length, 1);
  assert.match(typeof post[0].body === 'string' ? post[0].body : JSON.stringify(post[0].body), /cjob/);
  await ctx.close();
});

// 0.20 (dev25, Nutzer 17.12.): „nur aktive“ blendet Karteileichen aus (Haken an); Bild = Profilbild oder erstes Galeriebild
test('eroNity 0.20: Quallen-Liste „nur aktive“', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav><div class="content_box"><div class="navi_intern"><div class="navi_intern_active">Amateur suchen</div></div></div></body></html>';
  const jetzt = Date.now();
  const gm = { vaf2_settings: { on: { v: true, src: false }, 'moppel.on': { v: true, src: false }, 'groups.w.visual': { v: true, src: false }, 'moppel.types': { v: ['w', 'pw'], src: ['m', 'w'] } }, ern_design_on: true,
    ern_quallen: { aktiv: { n: 'Aktiv', t: 'w', a: '41', kb: 11, bmi: 55, first: jetzt, at: jetzt, llAt: jetzt, inaktiv: false },
      leiche: { n: 'Leiche', t: 'w', a: '42', kb: 11, bmi: 50, first: jetzt, at: jetzt, llAt: jetzt, inaktiv: true },
      unbekannt: { n: 'Unbekannt', t: 'w', a: '43', kb: 11, bmi: 45, first: jetzt, at: jetzt } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/search.php#quallen', html, gm, init: 'window.__scErnTest = (x) => { window.__ern = x; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!document.querySelector('.ern-qu .ern-qu-karte')))) await wait(200);
  const namen = () => page.evaluate(() => [...document.querySelectorAll('.ern-qu a.ern-qu-karte b')].map((b) => b.textContent).sort());
  assert.deepEqual(await namen(), ['Aktiv']);   // fix47: ohne Angabe ebenfalls ausgeblendet
  await page.evaluate(() => { const c = document.querySelector('.ern-qu-aktiv input'); c.click(); });
  assert.deepEqual(await namen(), ['Aktiv', 'Leiche', 'Unbekannt']);
  await ctx.close();
});

// 0.19.0-fix36 (Nutzer 17.12.): Aktivität und Bild kommen über Home Assistant auch auf Geräte, die selbst nicht gescannt haben
test('eroNity fix36: Aktivität und Bild in Format 3 merken und in der Quallen-Liste übernehmen', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav><div class="content_box"><div class="navi_intern"><div class="navi_intern_active">Amateur suchen</div></div></div></body></html>';
  const jetzt = Date.now();
  const basis = { vaf2_settings: { on: { v: true, src: false }, 'moppel.on': { v: true, src: false }, 'groups.w.visual': { v: true, src: false }, 'moppel.types': { v: ['w', 'pw'], src: ['m', 'w'] } }, ern_design_on: true,
    ern_quallen: { u1: { n: 'Eins', t: 'w', a: '41', kb: 11, bmi: 55, first: jetzt, at: jetzt }, u2: { n: 'Zwei', t: 'w', a: '42', kb: 11, bmi: 50, first: jetzt, at: jetzt } } };
  {
    const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', gm: basis, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
    const t0 = Date.now();
    while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__SC))) await wait(100);
    const r = await page.evaluate(() => {
      const SC = window.__SC, S = SC.Scans, jetzt = Date.now();
      SC.F3.aendern([{ unit: 'f3/konto/eronity:u1', value: true }, { unit: 'f3/konto/eronity:u2', value: true }], 'test');
      const a = S.aktivMerken('eronity', 'u1', { at: jetzt, inaktiv: true, ll: 'vor über zwei Monaten zuletzt gesehen.', bild: '/content/x/1.jpg' });
      const b = S.aktivMerken('eronity', 'u2', { at: jetzt, inaktiv: false, bild: 'javascript:alert(1)' });
      const fremd = S.aktivMerken('eronity', 'gibtsnicht', { at: jetzt, inaktiv: false });
      return { a, b, fremd, v1: S.aktivVon('eronity', 'u1'), v2: S.aktivVon('eronity', 'u2') };
    });
    await ctx.close();
    assert.equal(r.a, true); assert.equal(r.b, true); assert.equal(r.fremd, false);
    assert.equal(r.v1.inaktiv, true); assert.equal(r.v1.bild, '/content/x/1.jpg');
    assert.equal(r.v2.inaktiv, false); assert.equal(r.v2.bild, undefined);
  }
  const u = (v) => ({ ts: jetzt, by: 'test', v });
  const gm = Object.assign({}, basis, { sc_f3_units: { 'f3/konto/eronity:u1': u(true), 'f3/konto/eronity:u1/aktiv': u({ at: jetzt, inaktiv: true, bild: '/content/x/1.jpg' }),
    'f3/konto/eronity:u2': u(true), 'f3/konto/eronity:u2/aktiv': u({ at: jetzt, inaktiv: false, bild: '/content/x/2.jpg' }) } });
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/search.php#quallen', html, gm });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!document.querySelector('.ern-qu .ern-qu-karte')))) await wait(200);
  const r2 = await page.evaluate(() => [...document.querySelectorAll('.ern-qu a.ern-qu-karte')].map((a) => [a.querySelector('b').textContent, /\/content\/x\/2\.jpg/.test(a.innerHTML + (a.querySelector('[style]') || {}).getAttribute?.('style'))]));
  assert.deepEqual(r2, [['Zwei', true]]);
  await ctx.close();
});

// 0.19.0-fix39 (Nutzer 17.12.): vor der Suche bekannte Quallen ohne „zuletzt gesehen“ aufrufen – Aktivität/Bild sofort nach HA
test('eroNity fix39: Quallen-Scan holt Aktivität und Bild vor der Suche nach', async () => {
  const jetzt = Date.now();
  const profil = (inaktiv) => `<html><body><div class="content_box"><div class="lastlogin">Treues Mitglied, ${inaktiv ? 'vor über zwei Monaten' : 'heute'} zuletzt gesehen.</div><img class="gallerythumbnail" src="/content/a/${inaktiv ? 1 : 2}.jpg"><div class="row"><div class="col-xs-4 labelfont">Grösse</div><div class="col-xs-4">165 cm</div></div><div class="row"><div class="col-xs-4 labelfont">Gewicht</div><div class="col-xs-4">120 kg</div></div></div></body></html>`;
  const gm = { ern_oscan: { running: true, tab: 'x' }, ern_quallen: { alt: { n: 'Alt', t: 'w', a: '44', first: jetzt }, neu: { n: 'Neu', t: 'w', a: '45', first: jetzt }, fertig: { n: 'Fertig', t: 'w', a: '46', first: jetzt, llAt: jetzt, vm: jetzt } } };
  let aufrufe = 0;
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', gm,
    init: 'window.__scEroTest = (x) => { window.__ero = x; }; window.__scTest = (SC) => { window.__SC = SC; };',
    api: (path, { query }) => { if (path === '/profil.php') { aufrufe++; return { contentType: 'text/html', body: profil(query.n === 'Alt') }; } return null; } });
  const t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(await page.evaluate(() => !!window.__ero && !!window.__SC))) await wait(100);
  const r = await page.evaluate(async () => {
    const SC = window.__SC, db = SC.gm('ern_quallen', {});
    SC.Scans.pufferAn = SC.Scans.pufferAn || (() => {});
    const st = { running: true, tab: SC.TAB_ID, puls: Date.now(), qu: {} };
    SC.gs('ern_oscan', st);
    const ok = await window.__ero.quVorab(st, db);
    return { why: st.why, scan: SC.gm('ern_oscan', null), ok, fertig: st.qu.vorFertig, alt: [db.alt.inaktiv, db.alt.img], neu: [db.neu.inaktiv, db.neu.img], a1: SC.Scans.aktivVon('eronity', 'alt'), a2: SC.Scans.aktivVon('eronity', 'neu') };
  });
  assert.equal(r.ok, true, JSON.stringify([r.why, r.scan])); assert.equal(r.fertig, true);
  assert.deepEqual(r.alt, [true, '/content/a/1.jpg']);
  assert.deepEqual(r.neu, [false, '/content/a/2.jpg']);
  assert.equal(r.a1.inaktiv, true); assert.equal(r.a2.bild, '/content/a/2.jpg');
  assert.equal(aufrufe, 2, 'nur die beiden ohne „zuletzt gesehen“');
  await ctx.close();
});

// 0.21 (step E, user 19.12.: all devices on 0.20): the old 0.18 copy is removed once it is in the new store
test('eroNity 0.21: ern_mitglieder removed after takeover, members still known', async () => {
  const html = '<html><head></head><body id="thebody"><nav class="mobmenu"><a href="profil.php?n=Ich">Mein Profil</a><a href="logout.php?job=logout">Logout</a></nav><div class="content_box"></div></body></html>';
  const tag = Math.floor(Date.now() / 864e5) - 10;
  const gm = { ern_design_on: true, ern_mitglieder: { anna: ['w', '40', tag, 'Anna'] }, ern_quallen: { berta: { n: 'Berta', t: 1, bmi: 41 } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.eronity.com/start.php', html, gm, init: 'window.__scEroTest = (E) => { window.__ero = E; };' });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000 && !(await page.evaluate(() => !!window.__ero))) await wait(150);
  const r = await page.evaluate(async () => { const E = window.__ero; await E.memLaden;
    for (let i = 0; i < 40 && GM_listValues().includes('ern_quallen'); i++) await new Promise((res) => setTimeout(res, 100));
    return { keys: GM_listValues().filter((k) => k === 'ern_mitglieder' || k === 'ern_quallen'), v2: GM_getValue('ern_mit_v2', false), anna: E.wissen('Anna') }; });
  await ctx.close();
  assert.equal(r.v2, true);
  assert.deepEqual(r.keys, [], 'old 0.18 keys gone');
  assert.equal(r.anna && r.anna.typ, 'w', 'still known from the new store');
});
