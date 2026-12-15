import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });
const ok = (data) => ({ json: { code: 0, data, msg: '' } });
const sessionInfo = () => ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], geo_location: { city: 'Teststadt' }, membership: 'free' } });
const POP_GM = { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 } };
const HOOK_POP = 'window.__scPopTest = (x) => { window.__pop = x; };';
const waitFor = async (page, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(expr)) return true; await wait(100); } return false; };
const api = (path) => path === '/v2-api/user/session/info' ? sessionInfo() : (path.startsWith('/v2-api/') ? ok({}) : null);
test('Poppen Profilbesucher: nach dem Aufbau keine Änderungen mehr (kein Blinken)', async () => {
  const k = (i, nick, txt) => `<div class="ant-list-item"><div class="ant-card" style="border-radius:8px"><div><img src="data:," style="width:150px;height:150px"></div><div><a href="/p/${nick.toLowerCase()}" title="${nick}">${nick}</a><div><span>${txt}</span><span>vor 5 Minuten</span></div></div></div></div>`;
  const items = [k(1, 'Opa_A', 'Mann · 70 Jahre · 5km'), k(2, 'Frau_B', 'Frau · 23 Jahre · 500 km'), k(3, 'Paar_C', 'Paar · 44/46 Jahre · 12km'), k(4, 'Mann_D', 'Mann · 43 Jahre · 8km'), k(5, 'Oma_E', 'Frau · 72 Jahre · 30km')].join('');
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-spin-container"><div class="ant-row">${items}</div></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { const P = window.__pop; const d = [['901','Opa_A',[70],['m']],['902','Frau_B',[23],['f']],['903','Paar_C',[44,46],['f','m']],['904','Mann_D',[43],['m']],['905','Oma_E',[72],['f']]];
    for (const [u, n, a, g] of d) await P.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = a; x.g = g; });
    document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => document.querySelectorAll('.sc-rahmen').length >= 3), 'markiert ' );
  await wait(3000);
  const r = await page.evaluate(async () => {
    const log = [];
    const mo = new MutationObserver((recs) => { for (const x of recs) log.push(x.type + ' ' + (x.target.className || x.target.tagName) + ' +' + x.addedNodes.length + ' -' + x.removedNodes.length + ' ' + [...x.addedNodes, ...x.removedNodes].map((n) => n.className || n.nodeName).join(',') + (x.attributeName ? ' @' + x.attributeName : '')); });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise((r) => setTimeout(r, 4000));
    mo.disconnect();
    return log;
  });
  assert.equal(r.length, 0, 'ruhig');
  await ctx.close();
});

test('Poppen: Karte in Element mit data-item-id – eigene Pillen werden kein Posteingangs-Eintrag, Ruhe', async () => {
  const k = (i, nick, txt) => `<div class="ant-list-item" data-item-id="${900 + i}"><div class="ant-card" style="border-radius:8px"><div><img src="data:," style="width:150px;height:150px"></div><div><a href="/p/${nick.toLowerCase()}" title="${nick}">${nick}</a><div><span>${txt}</span><span>vor 5 Minuten</span></div></div></div></div>`;
  const items = [k(1, 'Opa_A', 'Mann · 70 Jahre · 5km'), k(2, 'Frau_B', 'Frau · 23 Jahre · 500 km'), k(3, 'Paar_C', 'Paar · 44/46 Jahre · 12km'), k(4, 'Mann_D', 'Mann · 43 Jahre · 8km'), k(5, 'Oma_E', 'Frau · 72 Jahre · 30km')].join('');
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-spin-container"><div class="ant-row">${items}</div></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { const P = window.__pop; const d = [['901','Opa_A',[70],['m']],['902','Frau_B',[23],['f']],['903','Paar_C',[44,46],['f','m']],['904','Mann_D',[43],['m']],['905','Oma_E',[72],['f']]];
    for (const [u, n, a, g] of d) await P.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = a; x.g = g; });
    document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => document.querySelectorAll('.sc-rahmen').length >= 3), 'markiert ' );
  await wait(3000);
  const r = await page.evaluate(async () => {
    const log = [];
    const mo = new MutationObserver((recs) => { for (const x of recs) log.push(x.type + ' ' + (x.target.className || x.target.tagName) + ' +' + x.addedNodes.length + ' -' + x.removedNodes.length + ' ' + [...x.addedNodes, ...x.removedNodes].map((n) => n.className || n.nodeName).join(',') + (x.attributeName ? ' @' + x.attributeName : '')); });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise((r) => setTimeout(r, 4000));
    mo.disconnect();
    return log;
  });
  assert.equal(r.length, 0, 'ruhig');
  await ctx.close();
});

test('Poppen Profilbesucher (echter Kartenaufbau, Platzhalterbild, unbekannte Besucher): Ruhe', async () => {
  const k = (i, nick, txt) => `<div class="ant-list-item"><div class="ant-card e7Ge9S" style="border-radius:8px;width:256px"><div class="ant-card-cover"><a class="ant-typography" href="/p/${nick.toLowerCase()}"><img class="ioYaGd" src="${i % 2 ? '/v2-static/client/image/avatar-man.svg' : 'data:,'}" style="width:256px;height:256px;display:block"></a></div><div class="ant-card-body"><div class="ant-card-meta"><div class="ant-card-meta-section"><div class="ant-card-meta-title"><a class="ant-typography" href="/p/${nick.toLowerCase()}">${nick}</a></div><div class="ant-card-meta-description"><span class="ant-typography ant-typography-secondary">${txt}</span><div><span>vor 5 Minuten</span></div></div></div></div></div></div></div>`;
  const items = [k(1, 'Opa_A', 'Mann · 70 Jahre · 5km'), k(2, 'Frau_B', 'Frau · 23 Jahre · 500 km'), k(3, 'Paar_C', 'Paar · 44/46 Jahre · 12km'), k(4, 'Mann_D', 'Mann · 43 Jahre · 8km'), k(5, 'Oma_E', 'Frau · 72 Jahre · 30km')].join('');
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-spin-container"><div class="ant-row">${items}</div></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { const P = window.__pop; const d = [['901','Opa_A',[70],['m']],['902','Frau_B',[23],['f']],['904','Mann_D',[43],['m']]];
    for (const [u, n, a, g] of d) await P.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = a; x.g = g; });
    document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => document.querySelectorAll('.sc-rahmen').length >= 2), 'markiert ' );
  await wait(3000);
  const r = await page.evaluate(async () => {
    const log = [];
    const mo = new MutationObserver((recs) => { for (const x of recs) log.push(x.type + ' ' + (x.target.className || x.target.tagName) + ' +' + x.addedNodes.length + ' -' + x.removedNodes.length + ' ' + [...x.addedNodes, ...x.removedNodes].map((n) => n.className || n.nodeName).join(',') + (x.attributeName ? ' @' + x.attributeName : '')); });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise((r) => setTimeout(r, 4000));
    mo.disconnect();
    return log;
  });
  assert.equal(r.length, 0, 'ruhig');
  await ctx.close();
});

// 0.18 (test39): Poppen zeichnet die Liste neu, sobald sich an der Reiterleiste etwas ändert (aria-selected, Unterstrich).
//  Schrieb das Skript dort bei jedem Durchlauf dieselben Werte neu, entstand ein Kreislauf (Karte blinkte im 0,3-s-Takt).
test('Poppen Profilbesucher mit Reiterleiste: Neuzeichnen der Seite bei Reiter-Änderungen führt nicht zum Kreislauf', async () => {
  const tab = (href, lab, aktiv) => `<div class="ant-tabs-tab${aktiv ? ' ant-tabs-tab-active' : ''}"><div class="ant-tabs-tab-btn" role="tab" aria-selected="${aktiv}"><a href="${href}"><span data-type="icon"></span><span data-type="label">${lab}</span></a></div></div>`;
  const karte = `<div class="ant-card e7Ge9S" style="border-radius:8px;width:256px"><div class="ant-card-cover"><a class="ant-typography" href="/p/oma_e"><img src="/v2-static/client/image/avatar-woman.svg" style="width:256px;height:256px;display:block"></a></div><div class="ant-card-body"><div class="ant-card-meta"><div class="ant-card-meta-section"><div class="ant-card-meta-title"><a class="ant-typography" href="/p/oma_e">Oma_E</a></div><div class="ant-card-meta-description"><span class="ant-typography ant-typography-secondary">Frau · 48 Jahre · 30km</span></div></div></div></div></div>`;
  const nav = `<div class="ant-tabs"><div class="ant-tabs-nav"><div class="ant-tabs-nav-wrap"><div class="ant-tabs-nav-list">${tab('/friends', 'Freunde', false)}${tab('/favourite', 'Favoriten', false)}${tab('/connection/visitors', 'Besucher', true)}<div class="ant-tabs-ink-bar" style="left:0px;width:10px"></div></div></div></div></div>`;
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main>${nav}<div class="ant-list"><div class="ant-row"><div class="ant-list-item" id="k1">${karte}</div></div></div></main>
    <script>window.__neu = 0; new MutationObserver((recs) => { if (recs.some((r) => r.type === 'attributes' && r.target.closest && r.target.closest('.ant-tabs'))) { window.__neu++; document.getElementById('k1').innerHTML = ${JSON.stringify(karte)}; } })
      .observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['aria-selected', 'style', 'class'] });</script></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { await window.__pop.Members.update('905', (x) => { x.uid = '905'; x.nick = 'Oma_E'; x.ages = [48]; x.g = ['w']; }); document.body.appendChild(document.createElement('i')); });
  const da = await waitFor(page, () => !!document.querySelector('#k1 .sc-rahmen') && !!document.getElementById('vaf-fick-nav'));
  if (!da) console.log(await page.evaluate(() => ({ html: [...document.querySelectorAll('#k1 [class*=sc-]')].map((e) => e.className).join(' '), rahmen: !!document.querySelector('#k1 .sc-rahmen'), nav: !!document.getElementById('vaf-fick-nav'), neu: window.__neu })));
  assert.ok(da, 'markiert, Reiter Fickliste da');
  await wait(3000);
  const r = await page.evaluate(async () => { const n0 = window.__neu; await new Promise((x) => setTimeout(x, 4000)); return { neu: window.__neu - n0, markiert: !!document.querySelector('#k1 .sc-rahmen') }; });
  assert.equal(r.neu, 0, 'Seite muss nicht mehr neu zeichnen');
  assert.equal(r.markiert, true);
  await ctx.close();
});
// test106 (Nutzer 21:08): das Skript holte die Poppen-Reiterleiste jede Sekunde zum aktiven Reiter zurück, auch beim Wischen
test('Poppen-Reiterleiste: einmal gewischt bleibt sie stehen (test106, Nutzer 21:08)', async () => {
  const tab = (href, lab, aktiv) => `<div class="ant-tabs-tab${aktiv ? ' ant-tabs-tab-active' : ''}"><div class="ant-tabs-tab-btn" role="tab" aria-selected="${aktiv}"><a href="${href}"><span data-type="icon"></span><span data-type="label">${lab}</span></a></div></div>`;
  const karte = `<div class="ant-card e7Ge9S" style="border-radius:8px;width:256px"><div class="ant-card-cover"><a class="ant-typography" href="/p/oma_e"><img src="/v2-static/client/image/avatar-woman.svg" style="width:256px;height:256px;display:block"></a></div><div class="ant-card-body"><div class="ant-card-meta"><div class="ant-card-meta-section"><div class="ant-card-meta-title"><a class="ant-typography" href="/p/oma_e">Oma_E</a></div><div class="ant-card-meta-description"><span class="ant-typography ant-typography-secondary">Frau · 48 Jahre · 30km</span></div></div></div></div></div>`;
  const nav = `<div class="ant-tabs"><div class="ant-tabs-nav"><div class="ant-tabs-nav-wrap"><div class="ant-tabs-nav-list">${tab('/friends', 'Freunde', false)}${tab('/favourite', 'Favoriten', false)}${tab('/connection/visitors', 'Besucher', true)}<div class="ant-tabs-ink-bar" style="left:0px;width:10px"></div></div></div></div></div>`;
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main>${nav}<div class="ant-list"><div class="ant-row"><div class="ant-list-item" id="k1">${karte}</div></div></div></main>
    <script>window.__neu = 0; new MutationObserver((recs) => { if (recs.some((r) => r.type === 'attributes' && r.target.closest && r.target.closest('.ant-tabs'))) { window.__neu++; document.getElementById('k1').innerHTML = ${JSON.stringify(karte)}; } })
      .observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['aria-selected', 'style', 'class'] });</script></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { await window.__pop.Members.update('905', (x) => { x.uid = '905'; x.nick = 'Oma_E'; x.ages = [48]; x.g = ['w']; }); document.body.appendChild(document.createElement('i')); });
  const da = await waitFor(page, () => !!document.querySelector('#k1 .sc-rahmen') && !!document.getElementById('vaf-fick-nav'));
  if (!da) console.log(await page.evaluate(() => ({ html: [...document.querySelectorAll('#k1 [class*=sc-]')].map((e) => e.className).join(' '), rahmen: !!document.querySelector('#k1 .sc-rahmen'), nav: !!document.getElementById('vaf-fick-nav'), neu: window.__neu })));
  assert.ok(da, 'markiert, Reiter Fickliste da');
  // test119: sobald man die Leiste selbst berührt, gehört sie dem Wischenden (vorher: nach 4 s)
  const r = await page.evaluate(async () => {
    const l = document.querySelector('.ant-tabs-nav-list'); l.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); l.style.transform = 'translate(-120px, 0px)';
    await new Promise((x) => setTimeout(x, 2500));
    return l.style.transform;
  });
  assert.equal(r, 'translate(-120px, 0px)');
  await ctx.close();
});


// test119 (App-Chat 15.12.): auf /connection/visitors blieb der aktive Reiter „Besucher“ rechts abgeschnitten – Poppen setzte
//  die Verschiebung nach den ersten 4 s zurück. Solange man die Leiste nicht selbst berührt, bleibt der aktive Reiter sichtbar.
test('Poppen-Reiterleiste: aktiver Reiter bleibt sichtbar, auch wenn Poppen die Leiste später zurückschiebt', async () => {
  const tab = (href, lab, aktiv) => `<div class="ant-tabs-tab${aktiv ? ' ant-tabs-tab-active' : ''}" style="width:110px;flex:none"><div class="ant-tabs-tab-btn" role="tab" aria-selected="${aktiv}"><a href="${href}"><span data-type="icon"></span><span data-type="label">${lab}</span></a></div></div>`;
  const nav = `<div class="ant-tabs"><div class="ant-tabs-nav"><div class="ant-tabs-nav-wrap" style="width:300px;overflow:hidden"><div class="ant-tabs-nav-list" style="display:flex">${tab('/friends', 'Freunde', false)}${tab('/favourite', 'Favoriten', false)}${tab('/connection/flirts', 'Sparks', false)}${tab('/connection/likes', 'Likes', false)}${tab('/connection/visitors', 'Besucher', true)}</div></div></div></div>`;
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main>${nav}</main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && !!document.getElementById('vaf-fick-nav')));
  await wait(5000);
  await page.evaluate(() => { document.querySelector('.ant-tabs-nav-list').style.transform = 'translate(0px, 0px)'; });   // Poppen zeichnet neu
  await wait(2500);
  const r = await page.evaluate(() => { const a = document.querySelector('.ant-tabs-tab-active').getBoundingClientRect(), w = document.querySelector('.ant-tabs-nav-wrap').getBoundingClientRect(); return { innen: a.left >= w.left - 1 && a.right <= w.right + 1, tf: document.querySelector('.ant-tabs-nav-list').style.transform }; });
  assert.equal(r.innen, true, JSON.stringify(r));
  // Nutzer 15.12. 03:2x: Poppens Reihenfolge bleibt, die Fickliste steht nach „Freunde“
  const folge = await page.evaluate(() => [...document.querySelectorAll('.ant-tabs-nav-list > *')].map((x) => [x.getBoundingClientRect().left, (x.querySelector('[data-type="label"]') || {}).textContent]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
  assert.deepEqual(folge, ['Freunde', 'Fickliste', 'Favoriten', 'Sparks', 'Likes', 'Besucher']);
  await ctx.close();
});

// 0.18 (test40): Karte ohne Foto (Poppens Platzhalter, keine ID) und ohne Gedächtnis-Eintrag – das Geschlecht steht nur im
//  Text („Frau“). Nach dem Aufbau stand dort „Fotze“; der nächste Durchlauf fand kein Geschlecht mehr, baute zurück,
//  der übernächste markierte wieder.
test('Poppen: Karte ohne Foto und unbekannt bleibt markiert (Geschlecht aus dem Originaltext)', async () => {
  const karte = `<div class="ant-card e7Ge9S" style="border-radius:8px;width:256px"><div class="ant-card-cover"><a class="ant-typography" href="/p/unbekannt48"><img src="/v2-static/client/image/avatar-woman.1fd077ef.svg" style="width:256px;height:256px;display:block"></a></div><div class="ant-card-body"><div class="ant-card-meta"><div class="ant-card-meta-section"><div class="ant-card-meta-title"><a class="ant-typography" href="/p/unbekannt48">unbekannt48</a></div><div class="ant-card-meta-description"><span class="ant-typography ant-typography-secondary">Frau · 48 Jahre · 19km</span><div><span>vor 5 Minuten</span></div></div></div></div></div></div>`;
  const html = `<html><head><meta charset="utf-8"></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-row"><div class="ant-list-item" id="k1">${karte}</div></div></div></main></body></html>`;
  const gm = Object.assign({}, POP_GM, { vaf2_settings: { 'groups.w.visual': { v: true, src: false }, 'groups.m.visual': { v: true, src: false },
    'groups.w.labels': { v: ['Jungfotze', 'Jungfotzen', 'Fotze', 'Fotzen', 'Oma', 'Omas'], src: false } } });   // eigene Bezeichnungen wie bei Nutzer
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  // im Gedächtnis nur Nick und Alter, ohne Geschlecht (so kam es zum Blinken)
  await page.evaluate(async () => { const st = window.__pop.S(); st.groups.w.labels = ['Jungfotze', 'Jungfotzen', 'Fotze', 'Fotzen', 'Oma', 'Omas']; st.groups.w.visual = true; st.groups.m.visual = true; await window.__pop.saveSettings(st); });   // eigene Bezeichnungen wie bei Nutzer
  await page.evaluate(async () => { await window.__pop.Members.update('7748', (x) => { x.uid = '7748'; x.nick = 'unbekannt48'; x.ages = [48]; x.g = []; }); document.body.appendChild(document.createElement('i')); });
  const da = await waitFor(page, () => !!document.querySelector('#k1 .sc-rahmen'));
  if (!da) console.log(await page.evaluate(() => ({ teile: [...document.querySelectorAll('#k1 [class*=sc-], #k1 [data-sc-abstand]')].map((e) => e.className || 'abst').join(' '), text: document.querySelector('#k1 .ant-typography-secondary').textContent, settings: JSON.stringify(window.__pop.S ? window.__pop.S().groups.w.visual : '?'), karten: JSON.stringify(window.__pop.cardsOn(document).map((x) => ({ n: x.nick, uid: x.uid, ages: x.ages, g: x.g, info: (() => { const i = window.__pop.markInfo(x, 'besucher', null); return i && i.c ? { st: i.c.stage, gk: i.c.gk } : i; })() }))) })));
  assert.ok(da, 'markiert');
  await wait(2000);
  const r = await page.evaluate(async () => {
    let weg = 0; const mo = new MutationObserver((recs) => { for (const x of recs) for (const n of x.removedNodes) if (n.classList && /sc-/.test(n.className)) weg++; });
    mo.observe(document.body, { childList: true, subtree: true });
    // die Seite ändert laufend etwas anderes (z. B. „vor x Minuten“) – jeder Durchlauf muss zum selben Ergebnis kommen
    const tick = setInterval(() => document.body.appendChild(document.createElement('i')), 400);
    await new Promise((x) => setTimeout(x, 4000)); clearInterval(tick); mo.disconnect();
    return { weg, markiert: !!document.querySelector('#k1 .sc-rahmen'), lab: JSON.stringify(window.__pop.S().groups.w.labels), text: document.querySelector('#k1 .ant-typography-secondary').textContent, karten: JSON.stringify(window.__pop.cardsOn(document).map((x) => ({ uid: x.uid, ages: x.ages, g: x.g }))) };
  });
  console.log(JSON.stringify(r));
  assert.equal(r.weg, 0, 'keine entfernten Skript-Teile');
  assert.equal(r.markiert, true);
  await ctx.close();
});

// 0.18 (test41, mobil): Poppen navigiert ohne Neuladen auf /favourite/1#sc-fickliste – die Fickliste muss trotzdem aufgehen
test('Poppen: Fickliste öffnet auch nach Navigation ohne Neuladen (Hash #sc-fickliste)', async () => {
  const tab = (href, lab, aktiv) => `<div class="ant-tabs-tab${aktiv ? ' ant-tabs-tab-active' : ''}"><div class="ant-tabs-tab-btn" role="tab" aria-selected="${aktiv}"><a href="${href}"><span data-type="icon"></span><span data-type="label">${lab}</span></a></div></div>`;
  const nav = `<div class="ant-tabs"><div class="ant-tabs-nav"><div class="ant-tabs-nav-wrap"><div class="ant-tabs-nav-list">${tab('/friends', 'Freunde', false)}${tab('/favourite/1', 'Favoriten', true)}<div class="ant-tabs-ink-bar"></div></div></div></div></div>`;
  const html = `<html><head><meta charset="utf-8"></head><body><header><a href="/inbox">Post</a></header><main class="ant-layout-content">${nav}<div class="ant-list"><div class="ant-row"></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/favourite/1', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok' && !!document.getElementById('vaf-fick-nav')));
  assert.equal(await page.evaluate(() => !!document.getElementById('sc-fl-liste')), false, 'ohne Hash keine Liste');
  await page.evaluate(() => history.pushState(null, '', '/favourite/1#sc-fickliste'));
  assert.ok(await waitFor(page, () => !!document.getElementById('sc-fl-liste'), 5000), 'Liste geht auf');
  await ctx.close();
});

// Fehlerkatalog (0.17 test15): Fickliste öffnete nach direktem Aufruf doppelt (Poppen) – genau eine, und sie bleibt offen
test('Poppen: direkter Aufruf /favourite/1#sc-fickliste öffnet die Fickliste genau einmal', async () => {
  const tab = (href, lab, aktiv) => `<div class="ant-tabs-tab${aktiv ? ' ant-tabs-tab-active' : ''}"><div class="ant-tabs-tab-btn" role="tab" aria-selected="${aktiv}"><a href="${href}"><span data-type="icon"></span><span data-type="label">${lab}</span></a></div></div>`;
  const nav = `<div class="ant-tabs"><div class="ant-tabs-nav"><div class="ant-tabs-nav-wrap"><div class="ant-tabs-nav-list">${tab('/friends', 'Freunde', false)}${tab('/favourite/1', 'Favoriten', true)}<div class="ant-tabs-ink-bar"></div></div></div></div></div>`;
  const html = `<html><head><meta charset="utf-8"></head><body><header><a href="/inbox">Post</a></header><main class="ant-layout-content">${nav}<div class="ant-list"><div class="ant-row"></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/favourite/1#sc-fickliste', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!document.getElementById('sc-fl-liste'), 8000), 'Liste geht auf');
  await wait(4000);
  const n = await page.evaluate(() => document.querySelectorAll('[id="sc-fl-liste"]').length);
  assert.equal(n, 1);
  await ctx.close();
});

// 0.18 (test43): JOYclub baute sein Hauptmenü alle 1,5 s neu – unser Takt schrieb jedes Mal etwas in die Kopfleiste.
//  Nach dem Aufbau darf das Skript in Kopfleiste und Menü nichts mehr ändern.
test('JOYclub: Kopfleiste und Hauptmenü bleiben nach dem Aufbau ruhig', async () => {
  const joyApi = (path, req) => {
    if (path === '/webauth/access_token') return { json: { status_code: 200, content: { access_token: 'tok' } } };
    if (req.url.startsWith('https://apiv2.joyclub.com/graph/')) return { json: { data: {} } };
    return null;
  };
  const html = `<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><header><ul class="top_area_links"><li id="cl-toggler"><a href="#">Kontakte</a></li></ul>
    <ul class="main_navigation_settings_menu"><li class="menu_title">Einstellungen</li><li><a href="/edit">Profil verwalten</a></li><li><a href="/edit/invisible">Unsichtbar</a></li><li><a href="/hilfe">Hilfe</a></li></ul></header><main></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/my_joy/visitors/', html, api: joyApi, init: 'window.__scJoyTest = (x) => { window.__joy = x; };' });
  assert.ok(await waitFor(page, () => !!document.getElementById('jaf-top-opa') && !!document.querySelector('.jaf-menu-fl')), 'Einträge da');
  await wait(3500);
  const r = await page.evaluate(async () => {
    const log = []; const mo = new MutationObserver((recs) => { for (const x of recs) log.push(x.type + ' ' + (x.target.id || x.target.className || x.target.nodeName) + (x.attributeName ? ' @' + x.attributeName : '')); });
    for (const el of document.querySelectorAll('header')) mo.observe(el, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise((x) => setTimeout(x, 4000)); mo.disconnect(); return log;
  });
  assert.deepEqual(r, [], 'keine Änderungen');
  await ctx.close();
});

// 0.18 test58: ausgeblendete Karte ließ ihre Rasterzelle stehen (leere schwarze Kachel mit Stift)
test('Poppen Profilbesucher: ausgeblendet wird die ganze Rasterzelle', async () => {
  const k = (nick, txt) => `<div class="ant-list-item"><div class="ant-card" style="border-radius:8px"><div><img src="data:," style="width:150px;height:150px"></div><div><a href="/p/${nick.toLowerCase()}" title="${nick}">${nick}</a><div><span>${txt}</span></div></div></div><button class="stift">✎</button></div>`;
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-spin-container"><div class="ant-row">${k('Opa_A', 'Mann · 80 Jahre · 5km')}${k('Frau_B', 'Frau · 23 Jahre · 500 km')}</div></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { const P = window.__pop; const s = P.S(); for (const g of Object.keys(s.groups)) s.groups[g].visual = true; P.saveSettings(s);
    await P.Members.update('901', (x) => { x.uid = '901'; x.nick = 'Opa_A'; x.ages = [80]; x.g = ['m']; });
    await P.Members.update('902', (x) => { x.uid = '902'; x.nick = 'Frau_B'; x.ages = [23]; x.g = ['f']; });
    document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => [...document.querySelectorAll('.ant-list-item')].some((z) => z.style.display === 'none' || z.dataset.scWeg)), 'Zelle ausgeblendet');
  const r = await page.evaluate(() => [...document.querySelectorAll('.ant-list-item')].map((z) => ({ nick: z.querySelector('a').title, weg: getComputedStyle(z).display === 'none' })));
  assert.deepEqual(r, [{ nick: 'Opa_A', weg: true }, { nick: 'Frau_B', weg: false }]);
  await ctx.close();
});

// 0.18 test59: virtuelle Liste (Zellen mit data-index) – ausgeblendete Zelle darf nie Höhe 0 haben, sonst rendert Poppen nichts mehr
test('Poppen Profilbesucher (virtuelle Liste): ausgeblendete Zelle bleibt unsichtbar stehen und rückt ans Ende', async () => {
  const k = (i, nick, txt) => `<div class="ant-list-item" data-index="${i}" style="width:160px"><div class="ant-card" style="border-radius:8px"><div><img src="data:," style="width:150px;height:150px"></div><div><a href="/p/${nick.toLowerCase()}" title="${nick}">${nick}</a><div><span>${txt}</span></div></div></div></div>`;
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-list-items" style="display:flex;flex-wrap:wrap">${k(0, 'Opa_A', 'Mann · 80 Jahre · 5km')}${k(1, 'Frau_B', 'Frau · 23 Jahre · 500 km')}</div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { const P = window.__pop; const s = P.S(); for (const g of Object.keys(s.groups)) s.groups[g].visual = true; P.saveSettings(s);
    await P.Members.update('901', (x) => { x.uid = '901'; x.nick = 'Opa_A'; x.ages = [80]; x.g = ['m']; });
    await P.Members.update('902', (x) => { x.uid = '902'; x.nick = 'Frau_B'; x.ages = [23]; x.g = ['f']; });
    document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => document.querySelector('[data-index="0"]').style.opacity === '0'), 'unsichtbar');
  const r = await page.evaluate(() => { const z = document.querySelector('[data-index="0"]'); const b = document.querySelector('[data-index="1"]'); return { h: z.getBoundingClientRect().height, disp: getComputedStyle(z).display, order: z.style.order, vorne: b.getBoundingClientRect().left < z.getBoundingClientRect().left, leiste: !!document.querySelector('.sc-ab-leiste'), vis: getComputedStyle(z).visibility, pe: getComputedStyle(z).pointerEvents }; });
  assert.equal(r.vis, 'visible', 'visibility bleibt (gemeinsame clipPaths der Seite)');
  assert.equal(r.pe, 'none');
  assert.ok(r.h > 0, 'Höhe > 0');
  assert.notEqual(r.disp, 'none');
  assert.equal(r.order, '9999');
  assert.ok(r.vorne, 'sichtbare Karte rückt nach vorn');
  assert.ok(r.leiste);
  await ctx.close();
});

// 0.18 Rückfall-Runde 2: Neuladen mit #sc-fickliste auf einer fremden Poppen-Seite → Fickliste in „Favoriten & Freunde“
test('Poppen: #sc-fickliste auf Profilbesucher führt zur Fickliste in Favoriten & Freunde', async () => {
  const html = '<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"></div></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors#sc-fickliste', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop));
  const t0 = Date.now(); while (Date.now() - t0 < 8000 && !/\/favourite\/1/.test(page.url())) await wait(200);
  assert.match(page.url(), /\/favourite\/1#sc-fickliste$/);
  await ctx.close();
});

// 0.18 (Nutzer 15.12.): Sparks-Karten (/speed-dating/play) – Alter als Pille, Geschlechtswort ersetzt, dritte Zeile nur mit Inhalt
test('Poppen Sparks-Karten: Alterspille, Stufenwort, keine leere dritte Zeile, Ruhe', async () => {
  const k = (nick, txt) => `<div class="swiper-slide"><div class="kk" style="position:relative;border-radius:12px;width:300px;height:400px"><img src="data:," style="width:300px;height:340px"><div class="ib"><div class="nl"><a href="/p/${nick.toLowerCase()}">${nick}</a></div><span class="z2">${txt}</span></div></div></div>`;
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="swiper swiper-tinder"><div class="swiper-wrapper">${k('Opa_A', 'Mann · 70 Jahre · 5 km')}${k('Frau_B', 'Frau · 23 Jahre · 50 km')}</div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/speed-dating/play', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { const P = window.__pop; for (const [u, n, a, g] of [['901', 'Opa_A', [70], ['m']], ['902', 'Frau_B', [23], ['f']]]) await P.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = a; x.g = g; }); document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => !!document.querySelector('.kk .sc-rahmen')), 'Rahmen');
  await wait(2500);
  const r = await page.evaluate(() => [...document.querySelectorAll('.kk')].slice(0, 1).map((c) => ({ pille: !!c.querySelector('.z2 .sc-alter-txt, .z2 .sc-pille'), wortErsetzt: !/\b(Mann|Frau)\b/.test(c.querySelector('.z2').textContent), zeile3: !!c.querySelector('.sc-zeile3') })));
  for (const x of r) { assert.ok(x.pille, 'Alterspille'); assert.ok(x.wortErsetzt, 'Stufenwort'); assert.equal(x.zeile3, false, 'keine leere dritte Zeile'); }
  const log = await page.evaluate(async () => { const l = []; const mo = new MutationObserver((rs) => l.push(...rs.map((x) => x.type))); mo.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true }); await new Promise((res) => setTimeout(res, 3000)); mo.disconnect(); return l; });
  assert.equal(log.length, 0, 'ruhig');
  await ctx.close();
});
