// node --test userscripts/tests: eigene Angaben zu Personen der Fickliste (0.20, Nutzer 17.12.) – Stift am JOYclub-Steckbrief
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, openPage, wait } from './harness.mjs';

const FIX = JSON.parse(readFileSync(new URL('./fixtures/f3.json', import.meta.url), 'utf8'));
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const u = (v) => ({ ts: 20, by: 't', v });
const SED = `<div class="profile-sed-card"><div class="profile-sed-card__expandable-content"><div class="profile-sed-card__upper-info">
  <div class="profile-sed-card__property profile-sed-card__property--filled"><j-gender-icon class="profile-sed-card__gender-icon" universal-gender="2"></j-gender-icon> <span>44 Jahre</span></div>
  <div class="profile-sed-card__property"><div class="profile-sed-card__headline">Größe</div><div class="profile-sed-card__content">165 cm</div></div>
  <div class="profile-sed-card__property"><div class="profile-sed-card__headline">Haarfarbe</div><div class="profile-sed-card__content">Braun</div></div>
</div></div></div>`;
const html = (sed) => `<html><head><meta charset="utf-8"></head><body data-session-user-id="1"><a class="profile-link" href="/profile/1.ich.html"></a><div class="profile-base-info"><div class="profile-base-info__line-2"><span>Frau</span></div></div>${sed}</body></html>`;

function units(mitEintrag) {
  const x = Object.assign({}, FIX.units, {
    'f3/person/p:ang': u(true),
    'f3/konto/joyclub:5001': u(true), 'f3/konto/joyclub:5001/pf': u('joyclub'), 'f3/konto/joyclub:5001/uid': u('5001'), 'f3/konto/joyclub:5001/person/p:ang': u(true),
    'f3/konto/poppen:9001': u(true), 'f3/konto/poppen:9001/pf': u('poppen'), 'f3/konto/poppen:9001/uid': u('9001'), 'f3/konto/poppen:9001/person/p:ang': u(true),
    'f3/konto/poppen:9001/fig': u({ at: Date.now(), p: [{ h: 160, w: 118, g: 'w' }] }),
  });
  if (mitEintrag) Object.assign(x, { 'f3/eintrag/i:anna/p:ang': u(true), 'f3/eintrag/i:anna/p:ang/status': u('want'), 'f3/eintrag/i:anna/p:ang/angaben': u({ at: 5, geb: 1970, ort: 'Aachen' }) });
  return x;
}

test('JOYclub-Profil auf der Fickliste: Stift, ergänzte Angaben mit Herkunft; ohne Eintrag nichts', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/profile/5001.frau.html', html: html(SED), gm: { sc_f3_units: units(true), sc_f3_v: 1 } });
  const t0 = Date.now();
  while (Date.now() - t0 < 12000 && !(await page.evaluate(() => !!document.querySelector('.sc-angaben-stift')))) await wait(200);
  const r = await page.evaluate(() => {
    const ohneQ = (e) => { if (!e) return ''; const c = e.cloneNode(true); c.querySelectorAll('.sc-quelle').forEach((q) => q.remove()); return c.textContent.trim(); };
    const up = document.querySelector('.profile-sed-card__upper-info');
    const zeilen = [...up.querySelectorAll('.profile-sed-card__property')].map((p) => [((p.querySelector('.profile-sed-card__headline') || {}).textContent || '').trim(), ohneQ(p.querySelector('.profile-sed-card__content, span')), (p.querySelector('.sc-quelle') || {}).className || '']);
    return { stift: !!up.querySelector('j-control-button.sc-angaben-stift j-icon[type="j-ico-pen"]'), zeilen };
  });
  assert.equal(r.stift, true);
  const alter = new Date().getFullYear() - 1970;
  assert.deepEqual(r.zeilen, [
    ['', `${alter} Jahre`, 'sc-quelle sc-quelle-sc'],
    ['Größe', '165 cm', ''],
    ['Haarfarbe', 'Braun', ''],
    ['Gewicht', '118 kg', 'sc-quelle sc-quelle-poppen'],
    ['Wohnort', 'Aachen', 'sc-quelle sc-quelle-sc'],
  ]);
  // Speichern über das Formular: Gewicht von Hand, Wohnort leer → aus dem Profil/kein Wert
  await page.evaluate(() => document.querySelector('.sc-angaben-stift').click());
  await page.evaluate(() => {
    const f = document.getElementById('sc-angaben-form');
    f.querySelector('[data-k="w"]').value = '125';
    f.querySelector('[data-k="ort"]').value = '';
    f.querySelector('[data-a="ok"]').click();
  });
  const t1 = Date.now();
  let z2 = null;
  while (Date.now() - t1 < 8000) {
    z2 = await page.evaluate(() => [...document.querySelectorAll('.profile-sed-card__upper-info .profile-sed-card__property')].map((p) => ((p.querySelector('.profile-sed-card__headline') || {}).textContent || '').trim() + '=' + ((e) => { const c = e.cloneNode(true); c.querySelectorAll('.sc-quelle').forEach((q) => q.remove()); return c.textContent.trim(); })(p.querySelector('.profile-sed-card__content, span'))));
    if (z2.includes('Gewicht=125 kg')) break;
    await wait(200);
  }
  assert.ok(z2.includes('Gewicht=125 kg'), z2.join(' | '));
  assert.ok(!z2.some((x) => x.startsWith('Wohnort')), z2.join(' | '));
  await ctx.close();

  const b = await openPage(browser, { url: 'https://www.joyclub.de/profile/5001.frau.html', html: html(SED), gm: { sc_f3_units: units(false), sc_f3_v: 1 } });
  const t2 = Date.now();
  while (Date.now() - t2 < 8000 && !(await b.page.evaluate(() => !!document.documentElement.dataset.scAngaben))) await wait(200);
  const r3 = await b.page.evaluate(() => ({ an: document.documentElement.dataset.scAngaben, stift: !!document.querySelector('.sc-angaben-stift'), zeilen: document.querySelectorAll('.profile-sed-card__property').length }));
  assert.deepEqual(r3, { an: 'nein', stift: false, zeilen: 3 });
  await b.ctx.close();
});

test('JOYclub: cards rendered twice, first set hidden (wide screen) – the pen goes into the visible card (0.20.9)', async () => {
  const doppelt = `<div style="display:none">${SED}</div><div class="sichtbar">${SED}</div>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/profile/5001.frau.html', html: html(doppelt), gm: { sc_f3_units: units(true), sc_f3_v: 1 } });
  const t0 = Date.now();
  while (Date.now() - t0 < 12000 && !(await page.evaluate(() => !!document.querySelector('.sc-angaben-stift')))) await wait(200);
  const r = await page.evaluate(() => ({ sichtbar: !!document.querySelector('.sichtbar .sc-angaben-stift'), versteckt: !!document.querySelector('[style="display:none"] .sc-angaben-stift') }));
  await ctx.close();
  assert.ok(r.sichtbar, 'pen in the visible card'); assert.equal(r.versteckt, false);
});
