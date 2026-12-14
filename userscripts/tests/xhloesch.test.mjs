// node --test userscripts/tests: xHamster „Remove conversation“ / „Clear all messages“ (0.14.15) – eigene Rückfrage,
// danach xHamsters Dialog mit „hide“ bzw. „everyone“ unsichtbar bestätigt
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });
const waitFor = async (page, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(expr)) return true; await wait(100); } return false; };

const SEITE = `<html><head></head><body><main><ul class="menu"><li class="container-1b05e"><span class="link-1b05e"><div id="rm">Remove conversation</div></span></li><li class="container-1b05e"><span class="link-1b05e"><div id="cl">Clear all messages</div></span></li></ul></main>
<script>
  window.__erg = [];
  const dlg = (titel, werte) => {
    const d = document.createElement('div'); d.className = 'container-7d20f dialog-291a7';
    d.innerHTML = '<div class="header-7d20f"><h3 class="title-7d20f">' + titel + '</h3></div><div class="body-7d20f">' +
      werte.map((v, i) => '<div class="main-89673"><label class="label-89673"><input type="radio" name="delete-scope" value="' + v + '"' + (i === 0 ? ' checked' : '') + '><span>' + v + '</span></label></div>').join('') +
      '</div><div class="footer-7d20f"><button class="ghost">Cancel</button><button class="brand">Confirm</button></div>';
    d.querySelector('.brand').onclick = () => { window.__erg.push([titel, d.querySelector('input:checked').value]); d.remove(); };
    d.querySelector('.ghost').onclick = () => d.remove();
    setTimeout(() => document.body.appendChild(d), 100);
  };
  document.getElementById('rm').onclick = () => dlg('Remove conversation', ['self', 'everyone', 'hide']);
  document.getElementById('cl').onclick = () => dlg('Clear all messages', ['self', 'everyone']);
</script></body></html>`;

test('xHamster: Remove conversation → eigene Rückfrage, dann nur ausblenden (hide); Clear → für alle (everyone); Cancel → nichts', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/my/messages', html: SEITE, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  await wait(1500);
  const frage = async (sel) => { await page.click(sel); assert.ok(await waitFor(page, () => !!document.querySelector('.xhsc-loesch')), 'eigene Rückfrage'); return page.evaluate(() => [document.querySelector('.xhsc-loesch h3').textContent, document.querySelector('.xhsc-loesch p').textContent, (document.querySelector('.dialog-291a7') || {}).style?.opacity]); };
  // 0.18 (13.12.): xHamsters Dialog öffnet sich selbst (Klick-Empfänger am inneren Element) und bleibt unsichtbar dahinter
  assert.deepEqual(await frage('#rm'), ['Gespräch entfernen', 'Entfernt das Gespräch aus der Liste', '0']);   // deutsche Bedienung (Standard)
  await page.click('.xhsc-loesch button[data-a="0"]');
  await wait(400);
  assert.deepEqual(await page.evaluate(() => [window.__erg, !!document.querySelector('.dialog-291a7')]), [[], false], 'Cancel: xHamsters Dialog wird abgebrochen, nichts gelöscht');
  await frage('#rm');
  await page.click('.xhsc-loesch button[data-a="1"]');
  assert.ok(await waitFor(page, () => window.__erg.length === 1));
  assert.deepEqual(await frage('#cl'), ['Gespräch leeren', 'Für alle löschen', '0']);
  await page.click('.xhsc-loesch button[data-a="1"]');
  assert.ok(await waitFor(page, () => window.__erg.length === 2));
  assert.deepEqual(await page.evaluate(() => window.__erg), [['Remove conversation', 'hide'], ['Clear all messages', 'everyone']]);
  await ctx.close();
});

// 0.15: Profilmenü – Swinger-Companion-Block direkt unter „My Profile“, Creator-Einträge als eigener Abschnitt vor „Edit profile“
const li = (t, href = '#') => `<li class="user-dropdown-item with-icon"><a class="user-dropdown-link" href="${href}"><span class="xh-icon"><svg class="i"></svg></span>${t}</a></li>`;
const sep = '<li class="user-dropdown-item separator"></li>';
const MENU = `<html><head></head><body><div class="user-dropdown"><ul>
  <li class="user-dropdown-item"><a class="user-dropdown-link profile-link" href="/users/ich">My Profile</a></li>
  ${li('Creator Dashboard')}${li('Videos')}${li('Short videos')}${li('Galleries')}${sep}${li('Favorites')}${li('Posts')}${sep}
  ${li('Co-performers')}${li('Content protection')}${li('Referral program')}${sep}${li('Edit profile', '/my/edit/profile')}${li('Log out')}
</ul></div></body></html>`;

test('xHamster 0.15: Profilmenü umsortiert (PC)', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', html: MENU, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  // das Menü entsteht bei xHamster erst beim Öffnen: eine Änderung im DOM löst den Umbau aus
  assert.ok(await waitFor(page, () => { document.body.appendChild(document.createElement('i')); return !!document.querySelector('.user-dropdown .xhsc-dd'); }));
  await wait(300);
  const r = await page.evaluate(() => [...document.querySelectorAll('.user-dropdown > ul > li')].map((x) => x.matches('.separator') ? '—' : (x.textContent || '').trim()));
  const i = (t) => r.findIndex((x) => x === t || x.startsWith(t));
  assert.equal(r[0], 'My Profile');
  assert.equal(r[1], '—');
  assert.equal(r[2], 'Swinger Companion');
  assert.ok(i('Fickliste') > 2 && i('Fickliste') < i('Videos'), r.join(' | '));
  assert.ok(i('Creator Dashboard') > i('Posts') && i('Creator Dashboard') < i('Edit profile'), r.join(' | '));
  assert.ok(i('Referral program') < i('Edit profile') && r[i('Edit profile') - 1] === '—', r.join(' | '));
  assert.ok(!r.some((x, k) => x === '—' && r[k + 1] === '—'), 'keine doppelten Trennlinien: ' + r.join(' | '));
  await ctx.close();
});

// 0.15: mobiles Seitenmenü (Kästen statt Trennlinien, Aufbau nach dem Bild vom 09.12.2026)
const zeile = (t, href = '#') => `<a class="row-x" href="${href}"><span class="ic"><svg viewBox="0 0 20 20"><path d="M0 0"/></svg></span><span class="t">${t}</span></a>`;
const kasten = (...z) => `<div class="card-x">${z.join('')}</div>`;
const MOBIL = `<html><head></head><body><nav class="root-62b54 opened-62b54"><div class="kopf"><a href="/users/ich">Ich</a><span>My Profile</span></div>
  <div class="karten">${kasten(zeile('Requests'), zeile('Messages'), zeile('Notifications'))}${kasten(zeile('Upload'))}
  ${kasten(zeile('Creator Dashboard'), zeile('Videos'), zeile('Short videos'), zeile('Galleries'), zeile('GIFs'), zeile('Co-performers'))}
  ${kasten(zeile('Subscriptions'), zeile('Watch History'))}${kasten(zeile('Friends'), zeile('Favorites'))}${kasten(zeile('Edit profile', '/my/edit/profile'), zeile('Log out'))}</div></nav></body></html>`;

test('xHamster 0.15: mobiles Seitenmenü umsortiert', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', html: MOBIL, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  assert.ok(await waitFor(page, () => { document.body.appendChild(document.createElement('i')); return !!document.querySelector('nav .xhsc-mm'); }));
  const r = await page.evaluate(() => [...document.querySelectorAll('nav .karten > *')].filter((k) => k.style.display !== 'none').map((k) => [...k.querySelectorAll('a .t, a')].filter((x) => x.matches('.t') || !x.querySelector('.t')).map((x) => x.textContent.trim()).filter(Boolean).join(',')));
  // 0.17 (Nutzer 12.12.): Requests/Messages/Notifications oben, dann unser Kasten; Upload unter den Medien
  assert.equal(r[0], 'Requests,Messages,Notifications', r.join(' | '));
  assert.ok(/Fickliste/.test(r[1]), r.join(' | '));
  assert.ok(r.includes('Videos,Short videos,Galleries,GIFs') && r[r.indexOf('Videos,Short videos,Galleries,GIFs') + 1] === 'Upload', r.join(' | '));
  const c = r.indexOf('Creator Dashboard,Co-performers');
  assert.ok(c > 0 && r[c + 1] === 'Edit profile,Log out', r.join(' | '));
  await ctx.close();
});

// Fehlerkatalog (0.15): xHamster-Seitenmenü – alte Einzeleinträge (Fickliste, Einstellungen) standen doppelt neben dem Kasten
test('xHamster: mobiles Seitenmenü ohne doppelte Einträge (auch nach vielen Durchläufen)', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/', html: MOBIL, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  assert.ok(await waitFor(page, () => { document.body.appendChild(document.createElement('i')); return !!document.querySelector('nav .xhsc-mm'); }));
  await wait(4500);   // mehrere Takte (alle 2 s)
  const r = await page.evaluate(() => ({ kaesten: document.querySelectorAll('nav .xhsc-mm').length, einzeln: document.querySelectorAll('nav .xhsc-side').length,
    fl: [...document.querySelectorAll('nav a')].filter((a) => a.textContent.trim() === 'Fickliste').length }));
  assert.deepEqual(r, { kaesten: 1, einzeln: 0, fl: 1 });
  await ctx.close();
});

// 0.18 (Nutzer 13.12.): „Favorite“ – nach dem Hinzufügen öffnet sich sofort die Playlist-Auswahl (statt ungefragt die letzte)
const FAV = `<html><head></head><body><button id="fav" class="root-42775 secondary-f2fd2"><span class="root-c3aa6 primary-c3aa6 icon-42775"><svg viewBox="0 0 20 20"><use href="/icons.svg#heart"></use></svg></span><span class="text-42775">Favorite</span></button>
<script>
  window.__fav = []; const b = document.getElementById('fav'), ic = b.querySelector('span');
  b.addEventListener('click', () => {
    if (ic.className.includes('primary-')) { window.__fav.push('add'); b.classList.add('disabled-42775'); setTimeout(() => { ic.className = 'root-c3aa6 brand-c3aa6 icon-42775'; b.classList.remove('disabled-42775'); }, 300); }
    else { window.__fav.push('choose'); const d = document.createElement('div'); d.className = 'dialog-cb32d'; d.textContent = 'Choose playlist'; document.body.append(d); }
  });
</script></body></html>`;

test('xHamster 0.18: Favorite öffnet nach dem Hinzufügen gleich „Choose playlist“; ist es schon drin, nur einmal', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/videos/beispiel-1', html: FAV, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  await wait(1500);
  await page.click('#fav');
  assert.ok(await waitFor(page, () => !!document.querySelector('.dialog-cb32d'), 4000), 'Auswahl offen');
  assert.deepEqual(await page.evaluate(() => window.__fav), ['add', 'choose']);
  await page.evaluate(() => document.querySelector('.dialog-cb32d').remove());
  await page.click('#fav');
  await wait(800);
  assert.deepEqual(await page.evaluate(() => window.__fav), ['add', 'choose', 'choose'], 'schon in den Favoriten: kein zusätzlicher Klick');
  await ctx.close();
});

// 0.18 (Nutzer 13.12.): „Paid“-Videos ausblenden, die freien rücken nach (auch nachgeladene)
const th = (n, paid) => `<div class="thumbContainer-3d71a thumb-list__item video-thumb" id="v${n}"><div class="thumb-e7d59"><a class="link-e7d59">${paid ? '<div class="badge-2b359 left-2b359"><div class="caption-bold-f1647 badgeText-2b359">Paid</div></div>' : ''}<img></a></div><a>Video ${n}</a></div>`;
test('xHamster 0.18: Videos mit „Paid“ ausgeblendet, freie bleiben, nachgeladene auch', async () => {
  const html = `<html><head></head><body><div class="thumb-list" style="display:grid;grid-template-columns:repeat(5,1fr)">${th(1)}${th(2, true)}${th(3)}${th(4, true)}</div></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/videos/beispiel-2', html, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  const sicht = () => page.evaluate(() => [...document.querySelectorAll('.thumb-list__item')].filter((t) => getComputedStyle(t).display !== 'none').map((t) => t.id));
  assert.ok(await waitFor(page, () => getComputedStyle(document.getElementById('v2')).display === 'none'));
  assert.deepEqual(await sicht(), ['v1', 'v3']);
  await page.evaluate((h) => document.querySelector('.thumb-list').insertAdjacentHTML('beforeend', h), th(5, true) + th(6));
  assert.ok(await waitFor(page, () => getComputedStyle(document.getElementById('v5')).display === 'none'));
  assert.deepEqual(await sicht(), ['v1', 'v3', 'v6']);
  await ctx.close();
});

// 0.18 (test17 X5): Handy-Liste – Werbezellen (FapHouse „Paid“, Lade-Skelett, Flirt-Link, leerer Platzhalter) weg,
// Videos und nachladende Video-Platzhalter bleiben
test('xHamster 0.18: Handy-Liste ohne Lücken durch Paid- und Werbezellen', async () => {
  const v = (n) => `<li class="thumb-list-mobile-item thumb-list-mobile-item--type-video page-1" id="m${n}"><div class="mobile-video-thumb role-pop"><a href="/videos/x-${n}"><img></a><a href="/videos/x-${n}">Video ${n}</a></div></li>`;
  const html = `<html><head></head><body><ul class="thumb-list-mobile thumb-list" style="display:flex;flex-wrap:wrap">
    ${v(1)}
    <li class="thumbContainer-3d71a thumb-list-mobile-item page-1" id="skel"><div class="root-a2073 skeleton-3d71a" data-testid="fh-thumb-widget-skeleton"></div></li>
    ${v(2)}
    <li class="thumb-list-mobile-item thumb-list-mobile-item--type-video page-1" id="leer"><div class="default-4d453"><div class="root-a2073 renderPlaceholder-88a92"></div></div></li>
    <li class="thumbContainer-3d71a thumb-list-mobile-item page-1" id="fh"><div class="thumb-e7d59 native-e7d59"><a href="/fh/out?url=%2Fvideos%2Fy"><div class="badgeText-2b359">Paid</div><img></a></div></li>
    <li class="thumb-list-mobile-item page-2" id="ff"><div class="mobile-video-thumb"><a href="/ff/out?path=%2Fshorts%2Fz"><img></a></div></li>
    <li class="thumb-list-mobile-item role-pop thumb-placeholder page-3" id="lazy"><div class="root-a2073 renderPlaceholder-88a92"></div></li>
    ${v(3)}</ul></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/videos/beispiel-3', html, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!window.__SC));
  assert.ok(await waitFor(page, () => getComputedStyle(document.getElementById('fh')).display === 'none'));
  const sicht = await page.evaluate(() => [...document.querySelectorAll('.thumb-list-mobile-item')].filter((t) => getComputedStyle(t).display !== 'none').map((t) => t.id));
  assert.deepEqual(sicht, ['m1', 'm2', 'lazy', 'm3']);
  await ctx.close();
});

// 0.18 (Nutzer 13.12.): Seite bleibt Englisch, die Bedienung erscheint auf Deutsch – Grundlage xHamsters Sprachdateien
test('xHamster 0.18: Bedienung auf Deutsch, Videotitel und Namen bleiben, Erkennungen lesen weiter Englisch', async () => {
  const LOC = 'https://static-ah.xhcdn.com/xh-shared/js/locales/';
  const EN = '!function(){var e={a:"Edit profile",b:"Favorite",c:"Show more",d:"%s likes",f:"Cancel",g:"About video",h:"Free Porn Videos",i:"%sy",j:"%sd",k:"All conversations",l:"English"};}()';
  const DE = '!function(){var e={a:"Profil bearbeiten",b:"Zu Favoriten",c:"Mehr anzeigen",d:"%s Likes",f:"Abbrechen",g:"Über Video",h:"Kostenlose Porno Videos",i:"%sJ",j:"%sT",k:"Alle Unterhaltungen",l:"Englisch"};}()';
  const html = `<html><head><meta charset="utf-8"><script src="${LOC}v111.en.js"></script></head><body>
    <a id="ed" href="/my/edit/profile">Edit profile</a><button id="mehr">Show more</button><span id="lk">12 likes</span>
    <div class="details-row"><b id="tage">881 days</b><span id="auf"> on xHamster </span></div>
    <div class="thumb-list__item"><a id="titel" href="/videos/x-1">Show more</a></div>
    <div class="list-68ebe"><li class="container-1b05e subItem-69233"><a id="deutsch" href="https://ge.xhamster.com/users/beispiel"><div>Deutsch</div></a></li></div>
    <button id="fav" class="root-42775"><span class="root-c3aa6 brand-c3aa6 icon-42775"><svg><use href="/i.svg#heart"></use></svg></span><span>Favorite</span></button>
    <button id="about">About video</button><span id="free">Free Porn Videos</span><span id="zahl">2.8K</span><span id="views">1.2M views</span><span id="dat">Dec 12</span><span id="dat2">Aug 1, 2025</span><span id="anz">227,855</span><span id="land">Germany</span><span id="fund">Page not found</span><span id="jahre">5y</span><span id="alle">All conversations</span><span id="engl">English</span>
    <div class="last-message" id="nachricht">Cancel</div><div class="message-57624 their-57624"><div class="root-a5a04"><span class="content-a5a04" id="trenner">Dec 8</span></div><div class="wrapper-57624 text-57624"><span id="blase">Confirm</span></div></div><div id="sprachzeile" class="headerContent-f477f"><span class="root-c3aa6 xh-icon" id="kugel"><svg viewBox="0 0 20 20" width="20"><use xlink:href="/icons/earth.53bfea3b.svg#earth"></use></svg></span> <span id="sz">English</span></div><div id="eng" style="width:60px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Page not found</div><span id="abo">subscribers</span><div class="caption-f1647 infoMetric" id="metrik"><!--[-->72.3K
                                subscribers<!--]--></div><span id="ueber">About me:</span><span id="heute">Today</span>
    <nav class="root-62b54 opened-62b54"><div class="block-50b87"><div class="root-f477f"><div class="content-f477f"><a id="en-handy" class="link-0322f" href="https://xhamster.com/users/beispiel"><div class="text-1"><span class="label-1">English</span></div></a></div></div></div></nav>
  </body></html>`;
  const ha = async (u) => {
    if (u.startsWith('https://ge.xhamster.com/')) return { status: 200, text: `<html><script src="${LOC}v222.de.js"></script></html>` };
    if (u === LOC + 'v111.en.js') return { status: 200, text: EN };
    if (u === LOC + 'v222.de.js') return { status: 200, text: DE };
    return null;
  };
  const { page, ctx, store } = await openPage(browser, { url: 'https://xhamster.com/users/beispiel', html, ha, init: 'window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => document.getElementById('ed').textContent === 'Profil bearbeiten'), 'übersetzt');
  const r = await page.evaluate(() => ['mehr', 'lk', 'tage', 'auf', 'titel', 'fav', 'about', 'free', 'zahl', 'views', 'dat', 'dat2', 'anz', 'land', 'fund', 'jahre', 'alle', 'engl', 'abo', 'nachricht', 'blase', 'metrik', 'ueber', 'heute', 'trenner', 'sz', 'en-handy'].map((id) => document.getElementById(id).textContent.trim()));
  assert.deepEqual(r, ['Mehr anzeigen', '12 Likes', '881 Tage', 'auf xHamster', 'Show more', 'Favorit', 'Über das Video', 'Kostenlose Pornovideos', '2,8K', '1,2M Aufrufe', '12. Dez.', '1. Aug. 2025', '227.855', 'Germany', 'Seite nicht gefunden', '5J', 'Alle Gespräche', 'Deutsch', 'Abonnenten', 'Cancel', 'Confirm', '72,3K Abonnenten', 'Über mich:', 'Heute', '8. Dez.', 'Deutsch', 'English']);
  assert.ok(await waitFor(page, () => getComputedStyle(document.getElementById('eng')).whiteSpace === 'normal'), 'gekürzter Text darf umbrechen statt „…“');
  // Sprachzeile: deutsche Flagge statt Weltkugel – Kopie der Länderflagge (gleiche Form, Größe, Klasse). Die Länderzeile
  // erscheint erst später (Menü wird nachgebaut): vorher keine eigene Flagge, danach die Kopie
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sprachzeile .xhsc-flagge').length), 0, 'ohne Vorbild keine eigene Flagge');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<div class="headerContent-f477f"><svg class="root-a4dab" viewBox="0 0 20 20" width="20"><use id="ru" xlink:href="/flags.base.efbbe335.svg#ru"></use></svg> <div>Russia</div></div>'));
  assert.ok(await waitFor(page, () => !!document.querySelector('#sprachzeile .xhsc-flagge')), 'Flagge nachgereicht');
  const fl = await page.evaluate(() => { const g = document.querySelector('#sprachzeile .xhsc-flagge'); const u = g.querySelector('use'); return [u.getAttribute('xlink:href'), g.classList.contains('root-a4dab'), g.getAttribute('width'), getComputedStyle(document.getElementById('kugel')).display, g.nextElementSibling.id]; });
  assert.deepEqual(fl, ['/flags.base.efbbe335.svg#de', true, '20', 'none', 'sz']);   // Nachrichten bleiben, wie sie sind
  // xHamsters Sprach-Umschalter: „Deutsch“ wechselt nicht auf ge.<Seite>, sondern schaltet die deutsche Bedienung (bleibt Englisch)
  await page.click('#deutsch');
  await page.waitForTimeout(1500);
  assert.equal(new URL(page.url()).hostname, 'xhamster.com', 'kein Wechsel auf ge.');
  assert.equal(store.xh_de, true, 'deutsche Bedienung gemerkt');
  // Handy-Menü (test18 S1): Link ohne Listen-Hülle – „English“ schaltet die deutsche Bedienung aus
  await page.click('#en-handy');
  await page.waitForTimeout(1500);
  assert.equal(new URL(page.url()).hostname, 'xhamster.com');
  assert.equal(store.xh_de, false, 'deutsche Bedienung aus');
  await ctx.close();
});

// 0.18 (test18 S2): angemeldet merkt xHamster die Sprache im Konto – auf ge.<Seite> erst die Kontosprache auf Englisch
// (POST settings/preferred-locale wie xHamsters Sprachmenü), dann zurück auf die englische Seite mit deutscher Bedienung
test('xHamster 0.18: von ge.<Seite> zurück – Kontosprache vorher auf Englisch', async () => {
  const { page, ctx, calls, store } = await openPage(browser, {
    url: 'https://ge.xhamster.com/videos/beispiel-4',
    init: "document.cookie = 'x_csrf_token=testwert; path=/';",
    api: (path, { method }) => (method === 'POST' && path === '/api/front/settings/preferred-locale' ? { status: 200, json: {} } : null),
  });
  await page.waitForURL((u) => u.hostname === 'xhamster.com', { timeout: 8000 });   // zurück auf xhamster.com
  const post = calls.find((c) => c.method === 'POST' && c.path === '/api/front/settings/preferred-locale');
  assert.ok(post, 'Kontosprache gesetzt');
  assert.deepEqual(post.body, { locale: 'en' });
  assert.ok(calls.indexOf(post) < calls.findIndex((c) => c.url.startsWith('https://xhamster.com/videos/beispiel-4')), 'erst Konto, dann Seite');
  assert.equal(store.xh_de, true);
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): Creator mit FapHouse-Fanclub sind anschreibbar, solange xHamster das Antworten erlaubt
test('xHamster: FapHouse-Fanclub allein heißt nicht „nicht anschreibbar“ – nur canAnswer false bzw. messagesBlocked', async () => {
  const cc = [
    { id: 'k1', messagesBlocked: false, partner: { id: 11, name: 'Offen', isCreator: true, hasFapHouseFanClub: true, canAnswer: true } },
    { id: 'k2', messagesBlocked: false, partner: { id: 12, name: 'Zu', isCreator: true, hasFapHouseFanClub: true, canAnswer: false } },
  ];
  const html = '<html><head></head><body><main><div class="conversation-list-item"><div class="row"><span class="username">Offen</span></div></div>' +
    '<div class="conversation-list-item"><div class="row"><span class="username">Zu</span></div></div><div class="message-input-container"><textarea></textarea></div></main></body></html>';
  const init = `window.initials = ${JSON.stringify({ conversationCollection: cc })}; window.__scTest = (SC) => { window.__SC = SC; };`;
  const { page, ctx } = await openPage(browser, { url: 'https://xhamster.com/my/messages/k1/Offen', html, gm: { xh_msgok: { 11: { ok: false, fh: true, why: 'alt', at: 1 } } }, init });
  assert.ok(await waitFor(page, () => !!window.__SC));
  assert.ok(await waitFor(page, () => document.querySelectorAll('.xhsc-fh').length === 1, 8000), 'Abzeichen nur bei „Zu“');
  const r = await page.evaluate(() => ({ chat: !!document.getElementById('xhsc-chat-fh'), abz: [...document.querySelectorAll('.xhsc-fh')].map((b) => b.previousElementSibling.textContent), mo: window.__SC.gm('xh_msgok', {}) }));
  assert.equal(r.chat, false, 'offener Chat mit „Offen“: kein Hinweis');
  assert.deepEqual(r.abz, ['Zu']);
  assert.equal(r.mo[11], undefined, 'alter Vermerk gelöscht');
  assert.equal(r.mo[12].ok, false);
  await ctx.close();
});
