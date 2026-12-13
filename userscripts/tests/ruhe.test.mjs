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
