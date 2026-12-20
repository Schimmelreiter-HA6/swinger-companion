// node --test userscripts/tests: 0.20.18 a party link in a meeting becomes the party behind it (history, else the event page)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

const URL1 = 'https://www.joyclub.de/event/1466845.die_unanstaendige_drecksau_party_moenchengladbach.html';
const SEITE = `<html><head><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Event', name: 'Die unanständige Drecksau Party', startDate: '2024-03-29T20:00:00+01:00',
  location: { '@type': 'Place', name: 'Biggi´s Swinger Lounge', address: { '@type': 'PostalAddress', postalCode: '41236' } } })}</script></head><body><h1>Die unanständige Drecksau Party</h1></body></html>`;
const u = (v) => ({ ts: 10, by: 't', v });
let browser, page, ctx;
before(async () => {
  browser = await launch();
  ({ page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', gm: { sc_f3_v: 1, sc_f3_units: { 'f3/ich/i:a': u(true),
    'f3/party/joyclub:999': u(true), 'f3/party/joyclub:999/name': u('Aus der Historie'), 'f3/party/joyclub:999/start': u('2023-04-30T18:00:00+02:00'), 'f3/party/joyclub:999/club': u('Steinenhaus'), 'f3/party/joyclub:999/link': u('https://www.joyclub.de/event/999.x.html') } },
  init: 'window.__scTest = (SC) => { window.__SC = SC; };', ha: async (url) => (url.split('?')[0] === URL1 ? { status: 200, text: SEITE } : null) }));
  for (let i = 0; i < 50 && !(await page.evaluate(() => !!window.__SC)); i++) await wait(100);
});
after(async () => { await ctx.close(); await browser.close(); });

test('0.20.18: party from the event page (name, place, date, time)', async () => {
  const x = await page.evaluate((url) => window.__SC.FL.partyAusLink(url), URL1);
  assert.equal(x.wo, 'Die unanständige Drecksau Party');
  assert.equal(x.club, 'Biggi´s Swinger Lounge');
  assert.equal(x.datum, '2024-03-29');
  assert.equal(x.link, URL1);
});

test('0.20.18: party from the history when the link is known there', async () => {
  const x = await page.evaluate(() => window.__SC.FL.partyAusLink('https://www.joyclub.de/event/999.x.html?ref=1'));
  assert.equal(x.wo, 'Aus der Historie'); assert.equal(x.club, 'Steinenhaus'); assert.equal(x.datum, '2023-04-30');
});

test('0.20.18: no link, no party', async () => {
  assert.equal(await page.evaluate(() => window.__SC.FL.partyAusLink('Drecksau Party')), null);
});

test('0.20.18: date of a meeting as day, month or year; „Party wählen“ shows exactly those parties', async () => {
  const r = await page.evaluate(() => {
    const L = window.__SC.FL.datumLesen;
    const ps = [{ wo: 'A', datum: '2024-03-29' }, { wo: 'B', datum: '2024-03-02' }, { wo: 'C', datum: '2024-04-01' }, { wo: 'D', datum: '' }];
    const U = (d) => window.__SC.FL.umDatum(ps, L(d)).map((x) => x.wo).join('');
    return { tag: L('29.03.2024'), kurz: L('1.4.24'), monat: L('03.2024'), name: L('März 2024'), jahr: L('2024'), iso: L('2024-03-29'), falsch: L('31.02.2024'), leer: L(''), unsinn: L('irgendwann'),
      uTag: U('29.03.2024'), uMonat: U('3.2024'), uJahr: U('2024'), uKein: U('25.03.2024'), uOhne: U('') };
  });
  assert.equal(r.tag, '2024-03-29'); assert.equal(r.kurz, '2024-04-01'); assert.equal(r.monat, '2024-03'); assert.equal(r.name, '2024-03');
  assert.equal(r.jahr, '2024'); assert.equal(r.iso, '2024-03-29'); assert.equal(r.falsch, null); assert.equal(r.leer, ''); assert.equal(r.unsinn, null);
  assert.equal(r.uTag, 'A', 'exactly that day'); assert.equal(r.uMonat, 'AB', 'that month'); assert.equal(r.uJahr, 'ABC'); assert.equal(r.uKein, '', 'no party that day'); assert.equal(r.uOhne, 'ABCD');
});
