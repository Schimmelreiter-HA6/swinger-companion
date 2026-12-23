// node --test userscripts/tests: Schnittstellen-Wege des großen Umbaus (0.9.0) gegen nachgebaute Antworten
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { launch, openPage, wait } from './harness.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const ok = (data) => ({ json: { code: 0, data, msg: '' } });
const sessionInfo = (membership, second = false) => ok({ account: { uid: 1001, nickname: 'TestNick', gender: ['m'], age: [50], geo_location: { city: 'Teststadt' }, membership, secondary_location_status: second } });
const POP_HTML = '<html><head></head><body><header><a href="/inbox">Post</a></header><main></main></body></html>';   // pageKind: „normal“
const POP_GM = { vaf2_owner: { uid: '1001', nick: 'TestNick', seit: 1 } };              // Kontobindung schon erledigt
const HOOK_POP = 'window.__scPopTest = (x) => { window.__pop = x; };';
const HOOK_JOY = 'window.__scJoyTest = (x) => { window.__joy = x; };';
const HOOK_SC = 'window.__scTest = (SC) => { window.__SC = SC; };';
const waitFor = async (page, expr, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(expr)) return true; await wait(100); } return false; };

// ---------- poppen.de ----------
function poppenApi(over = {}) {
  return (path, req) => {
    const p = path.replace(/^\/v2-api\//, '');
    if (over[p]) return over[p](req);
    for (const [k, fn] of Object.entries(over)) if (k.endsWith('*') && p.startsWith(k.slice(0, -1))) return fn(req, p);
    if (path.startsWith('/v2-api/')) return ok({});
    return null;
  };
}

test('poppen mit Premium: user/info und sofort hidefootprint, ohne Umschalten', async () => {
  const api = poppenApi({
    'user/session/info': () => sessionInfo('premium'),
    'user/info/*': () => ok({ userInfo: { uid: 4242, nickname: 'Jemand', avatar: '' }, user_trait: { gender: ['m'], size: [180], weight: [80] }, hideFootprint: { timeLimit: '60', sessionId: 'hfp_test' } }),
  });
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop), 'poppen-Modul gestartet');
  assert.ok(await waitFor(page, () => window.__pop.Footprint.premium()), 'Premium erkannt');
  const n0 = calls.length;
  const r = await page.evaluate(() => window.__pop.grProbe('Jemand', { photos: 0 }));
  assert.equal(r.uid, '4242');
  const mine = calls.slice(n0).map((c) => `${c.method} ${c.path.replace('/v2-api/', '')}`);
  const iInfo = mine.indexOf('GET user/info/jemand'), iHide = mine.indexOf('POST profile/hidefootprint');
  assert.ok(iInfo >= 0 && iHide === iInfo + 1, 'hidefootprint direkt nach user/info: ' + mine.join(', '));
  assert.deepEqual(calls.slice(n0).find((c) => c.path.endsWith('profile/hidefootprint')).body, { sid: 'hfp_test' });
  assert.ok(!mine.some((x) => x.includes('wio/state') && x.startsWith('POST')), 'nicht unsichtbar geschaltet');
  await ctx.close();
});

test('poppen: Verbergen scheitert → protokolliert, danach wieder unsichtbar (kein Premium-Weg für einen Tag)', async () => {
  const api = poppenApi({
    'user/session/info': () => sessionInfo('premium'),
    'user/info/*': () => ok({ userInfo: { uid: 4243, nickname: 'Ohne' }, user_trait: {} }),          // kein hideFootprint
  });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Footprint.premium()));
  await page.evaluate(() => window.__pop.Footprint.userInfo('Ohne'));
  assert.equal(await page.evaluate(() => window.__pop.Footprint.premium()), false);
  await ctx.close();
});

test('poppen: Beitrittsanfrage per Schnittstelle annehmen, mit Gegenprobe', async () => {
  let open = true;
  const api = poppenApi({
    'user/session/info': () => sessionInfo('free'),
    'group/attendee/specific/pending/list': () => ok({ total: open ? 1 : 0, next_page: 0, users: open ? [{ uid: 777, nickname: 'Anfrager', note: '' }] : [] }),
    'group/attendee/approve': () => { open = false; return ok(null); },
  });
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop));
  const r = await page.evaluate(() => window.__pop.decideRequest('Anfrager', true, '55'));
  assert.equal(r, 'ok');
  const c = calls.find((x) => x.path.endsWith('group/attendee/approve'));
  assert.deepEqual(c.body, { cms_id: '55', nickname: 'Anfrager' });
  assert.equal(c.query._version, '2');
  const r2 = await page.evaluate(() => window.__pop.decideRequest('Anfrager', false, '55'));
  assert.match(r2, /nicht mehr in der Liste/);
  await ctx.close();
});

test('poppen: zweiter Wohnort aus dem eigenen user/info', async () => {
  const api = poppenApi({
    'user/session/info': () => sessionInfo('free', true),
    'user/info/testnick': () => ok({ userInfo: { uid: 1001, nickname: 'TestNick', secondary_location_status: 1, secondary_location: { city: 'Zweitstadt' } } }),
  });
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && (window.__pop.Me.get() || {}).cities && window.__pop.Me.get().cities[1] === 'Zweitstadt'));
  assert.ok(!calls.some((x) => x.path.includes('/setting/profile')), 'keine Einstellungsseite geladen');
  await ctx.close();
});

// ---------- JOYclub ----------
const JOY_HTML = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
function joyApi(graph) {
  return (path, req) => {
    if (path === '/webauth/access_token') return { json: { status_code: 200, content: { access_token: 'tok' } } };
    if (req.url.startsWith('https://apiv2.joyclub.com/graph/')) return { json: graph(req.body) };
    return null;
  };
}
const userList = (ids) => ({ data: { userBaseInfo: { byIdList: ids.map((id) => ({ __typename: 'PrivateUser', profile: { __typename: 'ProfileDescription', id, name: 'Nick' + id, age: 60, age2: id === 3 ? 58 : null, gender: id === 3 ? 'COUPLE' : 'MALE', onlineStatus: {} } })) } } });

test('JOYclub: Gästeliste über GraphQL, seitenweise, als Karten für parseGuest', async () => {
  const graph = (b) => {
    if (b.operationName !== 'GetEventGuestListQuery') return { data: null };
    const second = !!b.variables.pagination.after;
    const edges = second
      ? [{ node: { __typename: 'AnonymousEventGuestView', registrationGender: 'COUPLE', age: 57, agePartner: 55 } }]
      : [{ node: { __typename: 'RegularEventGuestView', guestId: 11, name: 'Gast<b>', registrationGender: 'MALE', age: 66 } },
        { node: { __typename: 'ExternalEventGuestView', registrationGender: 'FEMALE', age: 30 } }];
    return { data: { eventAttendeeAdministration: { getEventGuestsByRelevance: { __typename: 'GetEventGuestsByRelevanceResponse', guests: { edges, pageInfo: { hasNextPage: !second, endCursor: second ? 'c2' : 'c1' }, totalCount: 3 } } } } };
  };
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: joyApi(graph), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const g = await page.evaluate(async () => { const j = window.__joy; return j.htmlToItems(await j.apiGuests('123', 'alle')).map(j.parseGuest).map(({ id, name, ages, type, anon, extern }) => ({ id, name, ages, type, anon, extern })); });
  assert.equal(g.length, 3);
  assert.deepEqual(g[0], { id: '11', name: 'Gast<b>', ages: [66], type: 'Mann', anon: false, extern: false });
  assert.equal(g[1].extern, true); assert.equal(g[1].type, 'Frau');
  assert.equal(g[2].anon, true); assert.equal(g[2].type, 'Paar'); assert.deepEqual(g[2].ages, [57, 55]);
  const q = calls.filter((c) => c.url.startsWith('https://apiv2.joyclub.com/graph/'));
  assert.equal(q.length, 2); assert.equal(q[1].body.variables.pagination.after, 'c1');
  await ctx.close();
});

test('JOYclub: eigene Events für den Kalender über GraphQL (GetEventsOfUserQuery), sonst null', async () => {
  let antwort = { data: { eventAttendeeAdministration: { getProfileEvents: { __typename: 'ProfileEventList', list: [{ eventId: 111, title: 'A' }, { eventId: 222, title: 'B' }] } } } };
  const graph = (b) => (b.operationName === 'GetEventsOfUserQuery' ? antwort : { data: null });
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: joyApi(graph), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const a = await page.evaluate(async () => [...(await window.__joy.jcEigeneEvents('4711'))].sort());
  assert.deepEqual(a, ['111', '222']);
  const q = calls.filter((c) => c.url.startsWith('https://apiv2.joyclub.com/graph/') && c.body.operationName === 'GetEventsOfUserQuery');
  assert.deepEqual(q[0].body.variables, { userId: 4711, ageRestriction: 'FSK18', timezone: 'Europe/Berlin' });
  antwort = { errors: [{ message: 'nope' }] };
  assert.equal(await page.evaluate(() => window.__joy.jcEigeneEvents('4711')), null, 'unlesbar → null (dann wird nichts gesendet)');
  await ctx.close();
});

test('JOYclub: Club und Anschrift einer Party aus der Event-Seite, für den Kalender in Home Assistant (0.22.9)', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const ld = (o) => `<html><head><script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[]}</script>
    <script type="application/ld+json">${JSON.stringify(o)}</script></head><body></body></html>`;
  const ev = { '@context': 'https://schema.org', '@type': 'Event', name: 'Party  im Club', startDate: '2027-02-19T19:30:00+01:00', endDate: '2027-02-19T23:59:00+01:00',
    location: { '@type': 'Place', name: 'Club 12', address: { '@type': 'PostalAddress', streetAddress: 'Am Feld 4a', postalCode: '58454', addressRegion: 'de' }, geo: { latitude: '51.44', longitude: 7.33 } } };
  const r = await page.evaluate(([seite, ohne, kaputt]) => {
    const j = window.__joy, a = j.jcPartyAusSeite(seite), b = j.jcPartyAusSeite(ohne), c = j.jcPartyAusSeite(kaputt);
    return { a, ort: j.jcPartyOrt(Object.assign({ location: 'Witten' }, a)), b, ortB: j.jcPartyOrt(Object.assign({ location: 'Witten' }, b)), c,
      nurStadt: j.jcPartyOrt({ location: 'Witten' }), ohneStrasse: j.jcPartyOrt({ location: 'Witten', club: 'Club 12' }) };
  }, [ld(ev), ld({ '@graph': [Object.assign({}, ev, { location: { '@type': 'Place', name: 'Privat' } })] }),
    '<script type="application/ld+json">{"@type":"Event", kaputt</script> "@type": "Event", "name": "Nur Zeiten", "startDate": "2027-03-01T20:00:00+01:00"']);
  assert.deepEqual(r.a, { start: '2027-02-19T19:30:00+01:00', end: '2027-02-19T23:59:00+01:00', name: 'Party im Club', club: 'Club 12', strasse: 'Am Feld 4a', plz: '58454', ort: '', lat: 51.44, lon: 7.33 });
  // the page names no town: it comes from the list of registrations; the club is first, the way the club zones are found
  assert.deepEqual(r.ort, { location: 'Club 12', city: 'Witten', address: 'Club 12, Am Feld 4a, 58454 Witten', lat: 51.44, lon: 7.33 });
  assert.equal(r.b.club, 'Privat'); assert.equal(r.b.strasse, '');
  assert.deepEqual(r.ortB, { location: 'Privat', city: 'Witten' }, 'ohne Straße keine Anschrift');
  assert.deepEqual(r.c, { start: '2027-03-01T20:00:00+01:00', end: '', name: 'Nur Zeiten' }, 'Block nicht lesbar: Zeiten wie bisher');
  assert.deepEqual(r.nurStadt, { location: 'Witten' }, 'ohne Club wie bisher nur die Stadt');
  assert.deepEqual(r.ohneStrasse, { location: 'Club 12', city: 'Witten' });
  await ctx.close();
});

test('JOYclub: neu angemeldete Party geht mit Club und Anschrift an Home Assistant, nicht nur mit der Stadt (0.22.9)', { timeout: 60000 }, async () => {
  const tag = (n) => { const d = new Date(Date.now() + n * 864e5); d.setHours(19, 30, 0, 0); return d; };
  const seite = (club) => `<html><head><script type="application/ld+json">${JSON.stringify({ '@type': 'Event', name: 'Party', startDate: tag(9).toISOString(), endDate: tag(9).toISOString().replace(/T.*/, 'T22:59:00.000Z'),
    location: club ? { '@type': 'Place', name: club, address: { '@type': 'PostalAddress', streetAddress: 'Am Feld 4a', postalCode: '58454', addressRegion: 'de' } } : { '@type': 'Place', name: '' } })}</script></head><body></body></html>`;
  const liste = { data: { eventAttendeeAdministration: { getProfileEvents: { __typename: 'ProfileEventList', list: [{ eventId: 555 }, { eventId: 556 }, { eventId: 557 }] } } } };
  const graph = joyApi((b) => (b.operationName === 'GetEventsOfUserQuery' ? liste : { data: null }));
  const api = (path, req) => {
    const m = path.match(/^\/event\/(\d+)\./);
    if (m) return { contentType: 'text/html', body: seite(m[1] === '555' ? 'Club 12' : m[1] === '557' ? 'Club 9' : '') };
    return graph(path, req);
  };
  const gm = { sc_ha_url: 'https://ha.test/api/webhook/abc#' + 'A'.repeat(43),
    jaf_cal: { at: Date.now(), complete: true, ids: [{ id: '555', st: 'registered' }, { id: '556', st: 'bookmarked' }, { id: '557', st: 'registered' }] },
    jaf_events: {
      555: { url: 'https://www.joyclub.de/event/555.party.html', start: tag(9).toISOString(), name: 'Party', location: 'Witten' },             // start known: before 0.22.9 the page was not read again
      556: { url: 'https://www.joyclub.de/event/556.privat.html', start: tag(12).toISOString(), name: 'Privat', location: 'Essen' },            // no club on the page
      557: { url: 'https://www.joyclub.de/event/557.alt.html', start: tag(20).toISOString(), name: 'Alt', location: 'Herne', ortAt: Date.now() - 3600000, club: 'Club 9', strasse: 'Weg 1', plz: '44623' },   // read before
    } };
  const { page, ctx, calls, errors } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api, gm, init: HOOK_JOY + HOOK_SC });
  assert.ok(await waitFor(page, () => !!window.__joy && !!window.__SC));
  const p = await page.evaluate(async () => {
    const out = [];
    window.__SC.haMelden = async (url, platform, account, kind, payload) => { out.push({ kind, payload }); return { ok: true }; };
    await window.__joy.jcKalender();
    return out;
  });
  assert.equal(p.length, 1, errors.join('\n')); assert.equal(p[0].kind, 'cal');
  const ev = Object.fromEntries(p[0].payload.events.map((e) => [e.id, e]));
  assert.deepEqual([ev[555].location, ev[555].address, ev[555].city], ['Club 12', 'Club 12, Am Feld 4a, 58454 Witten', 'Witten']);
  assert.deepEqual([ev[556].location, ev[556].address, ev[556].city], ['Essen', undefined, undefined], 'Seite ohne Club: wie bisher die Stadt');
  assert.deepEqual([ev[557].location, ev[557].address], ['Club 9', 'Club 9, Weg 1, 44623 Herne']);
  const gelesen = calls.filter((c) => c.path.startsWith('/event/')).map((c) => c.path.match(/\d+/)[0]).sort();
  assert.deepEqual(gelesen, ['555', '556'], 'bekannte Orte werden nicht erneut gelesen');
  assert.equal(ev[555].start, new Date(gm.jaf_events[555].start).toISOString(), 'der bekannte Beginn bleibt');
  // second run: nothing is read again (the page without a club only after a day)
  const n0 = calls.length;
  await page.evaluate(() => window.__joy.jcKalender());
  assert.equal(calls.slice(n0).filter((c) => c.path.startsWith('/event/')).length, 0);
  await ctx.close();
});

test('JOYclub: Profilbesucher über GraphQL, Namen über getUserListByIdList, nichts als gelesen markiert', async () => {
  const graph = (b) => {
    if (b.operationName === 'GetMyJoyVisitors') return { data: { profileVisiting: { visitors: { list: { __typename: 'ProfileVisitorList', items: { edges: [
      { node: { visitTime: new Date().toISOString(), visitingUser: { __typename: 'ProfileVisitingUser', id: 3 } } },
      { node: { visitTime: new Date().toISOString(), visitingUser: { __typename: 'AnonymizedPrivateProfileVisitingUser' } } },
      { node: { visitTime: new Date().toISOString(), visitingUser: { __typename: 'ProfileVisitingUser', id: 4 } } }], pageInfo: { hasNextPage: false, endCursor: 'x' } } } } } } };
    if (b.operationName === 'getUserListByIdList') return userList(b.variables.idList);
    return { data: null };
  };
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: joyApi(graph), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const l = await page.evaluate(() => window.__joy.apiMyJoy('Besucher', 1000, ''));
  assert.deepEqual(l.map((x) => [x.id, x.name, x.gender, x.type, x.ages.join('+')]), [['3', 'Nick3', '3', 'Paar', '60+58'], ['4', 'Nick4', '1', 'Mann', '60']]);
  assert.ok(l.every((x) => /^\/profile\/\d+\.nick\d+\.html$/.test(x.path) && x.day));
  assert.ok(!calls.some((c) => c.body && /Perform|MarkLikesAsRead/.test(c.body.operationName || '')));
  await ctx.close();
});

test('JOYclub: Gruppenmitglieder über GroupMemberIds', async () => {
  const graph = (b) => {
    if (b.operationName === 'GroupMemberIds') return { data: { group: { result: { group_members: { result: { totalCount: 2, pageInfo: { hasNextPage: false, endCursor: 'e' }, edges: [{ node: { profile: { result: { identifier: 3 } } } }, { node: { profile: { result: { identifier: 4 } } } }] } } } } } };
    if (b.operationName === 'getUserListByIdList') return userList(b.variables.idList);
    return { data: null };
  };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: joyApi(graph), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(() => window.__joy.readGroupMembers({ gid: '77', name: 'Testgruppe' }, { stop: () => false, say: () => {}, prog: () => {}, beat: () => {} }));
  assert.equal(r.error, undefined);
  assert.deepEqual(r.members.map((m) => [m.name, m.type]).sort(), [['Nick3', 'Paar'], ['Nick4', 'Mann']]);
  const noGid = await page.evaluate(() => window.__joy.readGroupMembers({ name: 'X' }, { stop: () => false, say: () => {}, prog: () => {}, beat: () => {} }));
  assert.match(noGid.error, /Gruppen-ID/);
  await ctx.close();
});

test('JOYclub: Gästekarten mit Bild über guests_scroll_data, seitenweise bis nichts Neues kommt', async () => {
  const card = (id) => `<li class="date_card"><a class="card" href="https://www.joyclub.de/my/${id}.nick${id}.html"><img class="core-img" data-src="https://image-user.example/u${id}.jpg" src="/img/_.gif"><strong>Nick${id}</strong><div class="user_card_footer_line_one">5${id % 10} Jahre <j-gender-icon universal-gender="1"></j-gender-icon></div></a></li>`;
  const html = '<html><head></head><body data-session-user-id="9000"><div data-cache-killer="abcdef0123456789abcdef0123456789abcdef01"></div><main></main></body></html>';
  const api = (path, req) => {
    if (path !== '/event/guests_scroll_data') return null;
    const d = JSON.parse(new URLSearchParams(req.body).get('data'));
    const els = d.page === 1 ? [card(1), card(2)] : d.page === 2 ? [card(3)] : [card(3)];
    return { json: { status_code: 200, content: { elements: els, page: d.page } } };
  };
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/event/123.party.html', html, api, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(async () => { const it = window.__joy.htmlToItems(await window.__joy.scrollGuests('123')); return it.map((li) => [window.__joy.parseGuest(li).id, li.querySelector('img').getAttribute('data-src')]); });
  assert.deepEqual(r.map((x) => x[0]), ['1', '2', '3']);
  assert.match(r[0][1], /u1\.jpg/);
  const q = calls.filter((c) => c.path === '/event/guests_scroll_data');
  assert.equal(q.length, 4);   // 0.18: zwei Seiten ohne Neues hintereinander beenden das Laden
  assert.equal(new URLSearchParams(q[0].body).get('cache_killer'), 'abcdef0123456789abcdef0123456789abcdef01');
  await ctx.close();
});

test('JOYclub: Veranstaltungen eines Clubs – AWO und Verteilung nur für bekannte Partys, ohne Abruf', async () => {
  const card = (id) => `<a class="organiser-event-card" href="https://www.joyclub.de/event/${id}.party.html"><j-card><div class="organiser-event-card__header"><span class="organiser-event-card__title">P${id}</span></div>
    <div class="organiser-event-card__info"></div><div class="organiser-event-card__guest-count"><span class="organiser-event-card__text">300 Gäste</span></div></j-card></a>`;
  const html = `<html><head></head><body data-session-user-id="9000"><main><div class="profile_content_main"><div class="organiser-event-list">${card(111)}${card(222)}${card(333)}</div></div></main></body></html>`;
  const gm = { jaf_events: { 111: { awo: 12.5, awoTs: 1, gv: { f: 10, p: 20, m: 70, n: 100, ts: 1 } }, 222: { name: 'bekannt ohne Werte' } } };
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/club/veranstaltungen/2030474-archive.club.html', html, gm, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!document.querySelector('.jaf-awo-badge')));
  const r = await page.evaluate(() => [...document.querySelectorAll('a.organiser-event-card')].map((a) => [a.querySelector('.jaf-awo-badge')?.textContent || '', a.querySelector('.jaf-gv-line')?.textContent || '']));
  assert.deepEqual(r[0], ['AWO 13 %', '♀ 10 % · ⚤ 20 % · ♂ 70 %']);
  assert.deepEqual(r[1], ['', ''], 'bekannt, aber ohne Werte'); assert.deepEqual(r[2], ['', ''], 'unbekannte Party');
  assert.equal(calls.filter((c) => /\/event\/|graph/.test(c.url)).length, 0, 'kein Abruf von Partys');
  await ctx.close();
});

test('JOYclub: Geschlechterverteilung als Kreise wie in der JOYCE-App (Größe, Überlappung, Stapel, Farben)', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(() => {
    const box = document.createElement('div'); document.body.append(box);
    box.innerHTML = window.__joy.gvKreiseHtml({ f: 10, p: 40, m: 50, n: 100 });
    const k = [...box.querySelectorAll('.jaf-gv-kreise > div')].map((d) => { const b = d.getBoundingClientRect(); const cs = getComputedStyle(d); return { w: +b.width.toFixed(1), x: +b.left.toFixed(1), z: +cs.zIndex, bg: cs.backgroundColor, t: d.textContent }; });
    const svg = [...box.querySelectorAll('.jaf-gv-kreise svg')].map((x) => [+x.getAttribute('width').replace('px', ''), +x.getAttribute('height').replace('px', '')]);
    box.innerHTML = window.__joy.gvKreiseHtml({ f: 10, p: 40, m: 50, n: 100 }, 0, 'https://www.joyclub.de/event/5.x.html');
    const links = [...box.querySelectorAll('.jaf-gv-kreise > a')].map((x) => x.href);
    box.innerHTML = window.__joy.gvKreiseHtml({ f: 0, p: 0, m: 100, n: 1 });
    const eins = box.querySelectorAll('.jaf-gv-kreise > div').length;
    box.innerHTML = window.__joy.gvKreiseHtml({ f: 10, p: 40, m: 50, n: 100 }, 150);
    const ks = [...box.querySelectorAll('.jaf-gv-kreise > div')].map((d) => d.getBoundingClientRect());
    const klein = ks[ks.length - 1].right - ks[0].left;
    return { k, svg, links, eins, leer: window.__joy.gvKreiseHtml({ f: 0, p: 0, m: 0, n: 0 }), klein };
  });
  assert.deepEqual(r.k.map((x) => x.w), [78.5, 119, 132.5], '65 + 1,35 je Prozentpunkt');
  assert.equal(+(r.k[1].x - (r.k[0].x + r.k[0].w)).toFixed(1), -20, '20 px Überlappung');
  assert.ok(r.k[0].z > r.k[1].z && r.k[1].z > r.k[2].z, 'kleinster Wert oben');
  assert.deepEqual(r.k.map((x) => x.bg), ['rgba(161, 26, 23, 0.64)', 'rgba(197, 26, 27, 0.64)', 'rgba(255, 133, 51, 0.64)']);
  assert.deepEqual(r.k.map((x) => x.t), ['10%', '40%', '50%']);
  assert.deepEqual(r.svg, [[9.1, 14], [16, 16], [14, 14]], 'Symbole der App in ihren Maßen (auf 0,1 px)');
  assert.deepEqual(r.links, ['https://www.joyclub.de/event/5.x.html#jaf-gaeste=w', 'https://www.joyclub.de/event/5.x.html#jaf-gaeste=p', 'https://www.joyclub.de/event/5.x.html#jaf-gaeste=m']);
  assert.equal(r.eins, 1, '0 % = kein Kreis'); assert.equal(r.leer, '');
  assert.ok(Math.abs(r.klein - 150) < 1, 'auf verfügbare Breite verkleinert');
  await page.evaluate(() => { document.body.style.background = '#1b1c1f'; document.body.innerHTML = '<div id="b" style="padding:20px;display:inline-block"></div>'; document.getElementById('b').innerHTML = window.__joy.gvKreiseHtml({ f: 10, p: 40, m: 50, n: 100 }); });
  await page.locator('#b').screenshot({ path: process.env.GV_SHOT || '/tmp/gv.png' });
  await ctx.close();
});

test('JOYclub: Party-Seite mit #jaf-gaeste=p öffnet den Reiter „Paare“ der Gästeliste', async () => {
  const html = '<html><head></head><body data-session-user-id="9000"><main><div id="guest_list"><ul class="nav-pills"><li><a href="#guest_alle">Alle (3)</a></li><li><a href="#guest_p" onclick="window.__geklickt=this.getAttribute(\'href\');return false">Paare (1)</a></li></ul></div></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/event/5.x.html#jaf-gaeste=p', html, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => window.__geklickt === '#guest_p'), 'Reiter angeklickt');
  assert.equal(await page.evaluate(() => location.hash), '');
  await ctx.close();
});

// test67/14.12.: JOYclub lädt nicht alle Gäste („Alle Gäste (666)“, geladen 554) – die fehlenden zählen als Stufe 3
test('JOYclub: AWO zählt nicht ladbare Gäste als Stufe 3', async () => {
  const html = '<html><head></head><body data-session-user-id="9000"><main><div id="guest_list"><ul class="nav-pills"><li><a href="#guest_alle">Alle Gäste (1.204)</a></li></ul></div></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/event/5.x.html', html, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(() => {
    const J = window.__joy, g = [{ type: '', num: '1', ages: [25], path: '/profile/1.a.html' }, { type: '', num: '1', ages: [26], path: '/profile/2.b.html' }];
    const ohne = J.computeAwo(g), mit = J.computeAwo(g, undefined, 4);
    return { gesamt: J.gaesteGesamt(), ohne: ohne.value, mit: mit.value, fehlen: mit.fehlen };
  });
  assert.equal(r.gesamt, 1204);
  assert.equal(r.fehlen, 2);
  assert.ok(r.mit > (r.ohne || 0), JSON.stringify(r));
  await ctx.close();
});

// 0.18 (Nutzer 14.12., Punkt 6): JOYclub erkennt Gruppen, in denen das eigene Konto Moderator ist („Verwaltete Gruppen“)
test('JOYclub: Gruppen-Startseite – eigenes Konto unter Moderation', async () => {
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/groups/', html, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(() => {
    const doc = (h) => new DOMParser().parseFromString(`<div data-group-name="G"></div><div class="group_info"><span class="group_info_label">Moderation</span><span class="group_info_text">${h}</span></div>`, 'text/html');
    const a = window.__joy.parseGroupStart(doc('<a href="/profile/9000.ich.html">Ich</a><a href="/profile/12.x.html">X</a>'), { name: 'G' });
    const b = window.__joy.parseGroupStart(doc('<a href="/my/">Ich</a>'), { name: 'G' });
    const c = window.__joy.parseGroupStart(doc('<a href="/profile/12.x.html">X</a>'), { name: 'G' });
    return [a.ichMod, b.ichMod, c.ichMod, a.mods.length];
  });
  assert.deepEqual(r, [true, true, false, 2]);
  await ctx.close();
});

// 0.18 (Framework 55): JOYclub-Import mischt über den Übersetzer des Kerns (vorher eigene Tabellen) – Verhalten wie bisher
test('JOYclub: Textvorlagen-Import mischt Poppen-Text ein (Smileys übersetzt, Links unberührt)', async () => {
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/clubmail/', html, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(() => { const J = window.__joy, u = new Set();
    return [J.tplMerge('Hallo du', 'Hallo du :heart_eyes:', 'poppen', u), J.tplMerge('Hallo du *g*', 'Hallo du :) \n\nZweiter Absatz 🙏', 'poppen', u), J.tplMerge('', 'Neu 👍', 'poppen', u), J.smToJoy('Link https://x.de/:heart: und :heart:', 'poppen')]; });
  assert.deepEqual(r, [{ text: 'Hallo du', how: 'unverändert' }, { text: 'Hallo du *g*\n\nZweiter Absatz *danke*', how: 'ergänzt' }, { text: 'Neu *top*', how: 'übernommen' }, 'Link https://x.de/:heart: und *herz*']);
  await ctx.close();
});

// 0.18 (Framework 56): Datei der Textvorlagen – JOYclub liest Poppens Datei und umgekehrt (gemeinsamer Kern)
test('Textvorlagen-Datei: JOYclub und Poppen lesen die Datei der jeweils anderen Seite', async () => {
  const mk = (pf) => `(async () => { const f = await window.__SC.Vorlagen.dateiSchreiben({ format: 'fickliste', version: 1, platform: '${pf}', exported: 1, templates: [{ name: 'Gruß', text: 'Hallo :)' }] }, 'Wildschwein_AC'); return JSON.stringify(f); })()`;
  const html = '<html><head></head><body data-session-user-id="9000"><main></main></body></html>';
  const j = await openPage(browser, { url: 'https://www.joyclub.de/clubmail/', html, api: joyApi(() => ({ data: null })), init: HOOK_JOY + ' ' + HOOK_SC });
  assert.ok(await waitFor(j.page, () => !!window.__joy && !!window.__SC));
  const ausPoppen = await j.page.evaluate(mk('poppen'));
  const p = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api: poppenApi({ 'user/session/info': () => sessionInfo('premium') }), init: HOOK_POP + ' ' + HOOK_SC });
  assert.ok(await waitFor(p.page, () => !!window.__pop && !!window.__SC));
  const ausJoy = await p.page.evaluate(mk('joyclub'));
  const rj = await j.page.evaluate((t) => window.__joy.tplParse(t, async () => ''), ausPoppen);
  const rp = await p.page.evaluate((t) => window.__pop.readExportFile(t), ausJoy);
  assert.deepEqual(rj, { platform: 'poppen', account: 'Wildschwein_AC', templates: [{ name: 'Gruß', text: 'Hallo :)' }] });
  assert.deepEqual(rp, { platform: 'joyclub', account: 'Wildschwein_AC', templates: [{ name: 'Gruß', text: 'Hallo :)' }] });
  await j.ctx.close(); await p.ctx.close();
});

test('poppen in der App (kontobindung: false): fremder Besitzer wird still ersetzt, keine Sperre', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const gm = { vaf2_owner: { uid: '999', nick: 'Alt', seit: 1 } };
  const host = "window.__scHost = { name: 'JOY+', massenScans: false, kontobindung: false };";
  const { page, ctx, store } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm, api, init: host + HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state !== 'unknown'), 'Kontobindung geprüft');
  assert.equal(await page.evaluate(() => window.__pop.Owner.state), 'ok');
  assert.ok(await waitFor(page, () => true) && store.vaf2_owner && store.vaf2_owner.uid === '1001' && store.vaf2_owner.nick === 'TestNick', JSON.stringify(store.vaf2_owner));
  assert.equal(await page.evaluate(() => !!document.getElementById('vaf-owner-off')), false, 'kein roter Hinweis');
  await ctx.close();
});

test('poppen im Browser (ohne Schalter): fremder Besitzer sperrt wie bisher', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const { page, ctx, store } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: { vaf2_owner: { uid: '999', nick: 'Alt', seit: 1 } }, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!document.getElementById('vaf-owner-off')), 'roter Hinweis');
  assert.equal(await page.evaluate(() => !!window.__pop), false, 'Skript bleibt aus');
  assert.equal(store.vaf2_owner.uid, '999');
  await ctx.close();
});

test('JOYclub: von GraphQL gesperrte Party → Gästeliste über die Webseite (guests_scroll_data)', async () => {
  const graph = (b) => (b.operationName === 'GetEventGuestListQuery'
    ? { data: { eventAttendeeAdministration: { getEventGuestsByRelevance: { __typename: 'EventAccessRestrictedByAge', message: 'gesperrt' } } } } : { data: null });
  const karte = (id, name, alter, g) => `<li class="date_card"><a class="card normal" href="https://www.joyclub.de/my/${id}.${name.toLowerCase()}.html"><strong>${name}</strong><div class="user_card_footer_line_one"><span>${alter} Jahre <j-gender-icon universal-gender="${g}"></j-gender-icon></span></div></a></li>`;
  const seiten = { 1: [karte(11, 'Anna', 40, 2), karte(12, 'Bert', 50, 1)], 2: [karte(13, 'Cara', 30, 2)], 3: [] };
  const base = joyApi(graph);
  const api = (path, req) => {
    if (path === '/event/guests_scroll_data') {
      const d = JSON.parse(new URLSearchParams(req.body).get('data'));
      return { json: { status_code: 200, content: { elements: seiten[d.page] || [], page: d.page } } };
    }
    return base(path, req);
  };
  const html = JOY_HTML.replace('<main>', '<main><div data-cache-killer="ck1"></div>');
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.joyclub.de/', html, api, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const g = await page.evaluate(async () => { const j = window.__joy; return j.htmlToItems(await j.apiGuests('123', 'alle')).map(j.parseGuest).map(({ id, name, ages, type }) => ({ id, name, ages, type })); });
  assert.deepEqual(g.map((x) => x.name), ['Anna', 'Bert', 'Cara']);
  assert.deepEqual(g[0], { id: '11', name: 'Anna', ages: [40], type: 'Frau' });
  assert.ok(calls.some((c) => c.path === '/event/guests_scroll_data'));
  await ctx.close();
});

test('poppen mobil: Nick in richtiger Schreibweise, Typ und Alter aus der Überschrift (nicht aus der eigenen Kopfzeile)', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const html = '<html><head></head><body><header><a href="/inbox">Post</a><div><span>TestNick</span><div>Mann &middot; 51 Jahre &middot; 1 km</div></div></header>'
    + '<main><h1><div class="S9U2mZ"><span>SizeQueenAC</span><span class="l1a5kH"><svg></svg></span><div class="wP3kQ4"><span class="ggpmlG">Frau &middot; 48 Jahre &middot; Teststadt, 1 km</span></div></div></h1><div class="MUCgIb"><div>Suche nach …</div><button>Nachricht senden</button></div></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/p/sizequeenac', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop));
  const pi = await page.evaluate(() => { const x = window.__pop.profileHeaderInfo(); return { nick: x.nick, desc: x.desc }; });
  assert.equal(pi.nick, 'SizeQueenAC');
  assert.match(pi.desc, /Frau · 48 Jahre/);
  await ctx.close();
});

test('poppen mobil (/me): Fickliste, Scan und Einstellungen in der Liste um „Profil bearbeiten“', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const html = '<html><head></head><body><main><ul class="ant-list-items">'
    + '<li class="ant-list-item"><a class="df-link-inherit" href="/setting/profile"><div class="ant-list-item-meta"><h4 class="ant-list-item-meta-title">Profil bearbeiten</h4></div></a></li>'
    + '<li class="ant-list-item"><a class="df-link-inherit" href="/setting/account"><div class="ant-list-item-meta"><h4 class="ant-list-item-meta-title">Konto</h4></div></a></li>'
    + '</ul></main></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/me', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!document.getElementById('vaf-pm-fick') && !!document.getElementById('vaf-pm-conf')), 'Einträge auf /me');
  const texte = await page.evaluate(() => [...document.querySelectorAll('ul.ant-list-items > *')].map((x) => x.textContent.trim()));
  assert.ok(texte.indexOf('Fickliste') < texte.indexOf('Profil bearbeiten') && texte.indexOf('Poppen+-Einstellungen') === texte.indexOf('Profil bearbeiten') + 1, texte.join(' | '));
  await ctx.close();
});

test('JOYclub „Meine Events“ mobil: AWO auf der sichtbaren Karte, eigene Zeile unter Teilnehmern und Verteilung', async () => {
  // 0.18.0-fix2: private Partys haben „private-card-ui“ statt „event-card-ui“ (fehlten ganz: kein AWO, keine Verteilung)
  const karte = (id, art = 'event') => `<div class="card-list-ui-list-item ${art}-card-ui" data-element-id="${id}"><a class="card-ui-link" href="https://www.joyclub.de/event/${id}.party.html"></a>
    <div class="card-ui-information"><div class="line-one ellipsis"><div class="event-card-clubname ellipsis">Club</div><span title="Personen">59 Teilnehmer</span></div><div class="line-two"></div></div></div>
    <div class="card-list-ui-list-item ${art}-card-ui card-ui-detail-container" data-element-id="${id}" style="display:none"><a class="guest_list_link" href="https://www.joyclub.de/event/${id}.party.html"><span class="mivi_attending_persons">59 Personen angemeldet.</span></a></div>`;
  const html = `<html><head></head><body data-session-user-id="9000"><main><div><div class="btn-group"><button class="button_past_events">Vergangene</button></div></div><section data-date="20.12.2026">${karte(111)}${karte(222, 'private')}</section></main></body></html>`;
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_events: { 111: { awo: 12.3, awoTs: Date.UTC(2026, 11, 7, 12), gv: { f: 10, p: 20, m: 70, n: 100, ts: 1 } }, 222: { awo: 35, awoTs: 1, gv: { f: 30, p: 15, m: 55, n: 100, ts: Date.now() } } } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/dates_partys/events/registrations/', html, gm, api: joyApi(() => ({ data: null })), init: HOOK_JOY });
  assert.ok(await waitFor(page, () => document.querySelectorAll('.jaf-reg-awo-zeile').length === 2));
  const r = await page.evaluate(() => [...document.querySelectorAll(':is(.event-card-ui, .private-card-ui):not(.card-ui-detail-container)')].map((it) => {
    const info = it.querySelector('.card-ui-information');
    return [[...info.children].map((c) => c.className.split(' ')[0]), it.querySelector('.jaf-reg-awo-zeile .jaf-reg-awo').textContent];
  }));
  assert.deepEqual(r[0][0], ['line-one', 'jaf-gv-line', 'jaf-reg-awo-zeile', 'line-two']);
  assert.equal(r[0][1], 'AWO 12 %', '0.14.12: ohne Zeitpunkt');
  assert.deepEqual(r[1], [['line-one', 'jaf-gv-line', 'jaf-reg-awo-zeile', 'line-two'], 'AWO 35 %'], 'private Party');
  assert.equal(await page.evaluate(() => document.querySelector('.line-one').textContent.includes('59 Teilnehmer') && !document.querySelector('.line-one .jaf-reg-awo')), true, 'Teilnehmerzeile unverändert');
  await ctx.close();
});

test('poppen: böse Popsters – fehlende Nicks ersetzen eine Nick-Liste nicht durch IDs', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const gm = { ...POP_GM, vaf2_evil_ids: ['11', '22'], vaf2_evil_names: {} };
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop));
  const r = await page.evaluate(() => {
    const p = window.__pop, s = JSON.parse(JSON.stringify(p.S()));
    s.expert.evil = ['Anna', 'Bert']; p.saveSettings(s);
    p.buildEvilList();
    const blieb = p.S().expert.evil.slice();
    p.G.set('evil_names', { 11: 'Anna', 22: 'Bert' }); p.buildEvilList();
    const mitNamen = p.S().expert.evil.slice();
    const t = JSON.parse(JSON.stringify(p.S())); t.expert.evil = []; p.saveSettings(t);
    p.G.set('evil_names', {}); p.buildEvilList();
    return { blieb, mitNamen, leer: p.S().expert.evil.slice() };
  });
  assert.deepEqual(r.blieb, ['Anna', 'Bert'], 'Nick-Liste bleibt ohne bekannte Nicks');
  assert.deepEqual(r.mitNamen, ['Anna', 'Bert']);
  assert.deepEqual(r.leer, ['11', '22'], 'leere Liste darf mit IDs gefüllt werden');
  await ctx.close();
});

test('JOYclub: ClubMail-Liste über den gemeinsamen Leser – nur Einzelgespräche, Stopptag, erste Seite kaputt → null', async () => {
  const html = '<html><head></head><body data-session-user-id="9000"><div data-cache-killer="abcdef0123456789abcdef0123456789abcdef01"></div><main></main></body></html>';
  const tag = (d) => Math.floor(Date.parse(d + 'T12:00:00Z') / 1000);
  const conv = (id, d, typ = 'P') => ({ conversation_type: typ, sort_time: tag(d), user_list: [{ id: 9000 }, { id, name: 'Nick' + id, age: 61, profile_url: `https://www.joyclub.de/profile/${id}.nick${id}.html`, gender: { universal_gender: 1 } }] });
  let kaputt = false;
  const api = (path, req) => {
    if (path !== '/clubmailv3/get_conversation_list') return null;
    if (kaputt) return { json: { status_code: 500, error: { code: 1, message: 'x' } } };
    const d = JSON.parse(new URLSearchParams(req.body).get('data'));
    if (!d.offset) return { json: { status_code: 200, content: { conversation_list: [conv(1, '2026-12-10'), conv(2, '2026-12-09', 'G'), conv(3, '2026-12-08')], page_down_parameter: { offset: 3, owner_id: 9000 } } } };
    return { json: { status_code: 200, content: { conversation_list: [conv(4, '2026-12-05'), conv(1, '2026-12-01')], page_down_parameter: null } } };
  };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html, api, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy && !!window.__joy.apiClubMail));
  const alle = await page.evaluate(async () => (await window.__joy.apiClubMail(1000, '')).map((x) => [x.id, x.day]));
  assert.deepEqual(alle, [['1', '2026-12-10'], ['3', '2026-12-08'], ['4', '2026-12-05']], 'Gruppengespräch weg, doppelte Person einmal');
  const neu = await page.evaluate(async () => (await window.__joy.apiClubMail(1000, '2026-12-08')).map((x) => x.id));
  assert.deepEqual(neu, ['1', '3'], 'Stopptag einschließlich');
  kaputt = true;
  assert.equal(await page.evaluate(() => window.__joy.apiClubMail(1000, '')), null);
  await ctx.close();
});

// 0.18 (Framework 28): Textvorlagen-Abgleich über den Kern – JOYclub (Notizen-Schnittstelle) und Poppen (Tampermonkey-Speicher)
test('Textvorlagen: JOYclub legt eigene in die Ablage und holt fremde als Notiz', async () => {
  const notes = [{ id: 1, name: 'Gruß', text: 'Hallo' }];
  const shared = { p1: { id: 'p1', name: 'Neu', text: 'Von Poppen', rev: 1, updatedAt: 5, updatedBy: { pf: 'poppen' }, owner: 'joyclub:9000' } };
  const api = (path, req) => {
    if (path === '/webauth/access_token') return { json: { status_code: 200, content: { access_token: 'tok' } } };
    if (req.url.startsWith('https://apiv2.joyclub.com/users/9000/notes')) {
      if (req.method === 'GET') return { json: notes };
      if (req.method === 'POST') { const n = { id: 2, name: req.body.name, text: req.body.text }; notes.push(n); return { json: n }; }
    }
    return null;
  };
  const { page, ctx, store } = await openPage(browser, { url: 'https://www.joyclub.de/', html: JOY_HTML, api, init: HOOK_JOY, gm: { sc_db_tpl: shared } });
  assert.ok(await waitFor(page, () => !!window.__joy));
  await page.evaluate(async () => { await window.__joy.shCheckOwner([]); await window.__joy.shTplSync(); });
  await wait(300); const t = Object.values(store.sc_db_tpl || {});
  const mine = t.find((x) => x.id === 'j:1');
  assert.ok(mine && mine.text === 'Hallo' && String(mine.pfIds.joyclub) === '1', JSON.stringify(t));
  assert.equal(notes.length, 2); assert.equal(notes[1].name, 'Neu');
  assert.equal(String(t.find((x) => x.id === 'p1').pfIds.joyclub), '2');
  await ctx.close();
});

test('Textvorlagen: Poppen legt eigene in die Ablage und holt JOYclubs', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const gm = Object.assign({}, POP_GM, {
    vaf2_templates: [{ id: 't1', name: 'Gruß', text: 'Hallo', updatedAt: 1 }],
    sc_db_tpl: { 'j:5': { id: 'j:5', name: 'Joy', text: 'Von JOY', rev: 1, updatedAt: 5, updatedBy: { pf: 'joyclub' }, owner: 'poppen:1001', pfIds: { joyclub: 5 } } },
  });
  const { page, ctx, store } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(() => window.__pop.TplSync.pull());
  await wait(300); const t = Object.values(store.sc_db_tpl || {});
  assert.ok(t.find((x) => x.id === 't1' && x.text === 'Hallo'), JSON.stringify(t));
  const loc = await page.evaluate(() => window.__pop.getTpls());
  assert.ok(loc.find((x) => x.id === 'j:5' && x.text === 'Von JOY'), JSON.stringify(loc));
  await ctx.close();
});

// 0.18 (test29): Textvorlagen auf dem Handy verwalten – Eintrag im Einfüge-Popup öffnet die Verwaltung
test('Poppen: Einfüge-Popup der Textvorlagen hat „Textvorlagen verwalten …“', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const html = '<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="sNIvTu"><button type="button">GIF</button></div></main></body></html>';
  const gm = Object.assign({}, POP_GM, { vaf2_templates: [{ id: 't1', name: 'Gruß', text: 'Hallo', updatedAt: 1 }] });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/inbox/p/jemand', html, gm, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!document.querySelector('#vaf-tpl-btn')), 'Vorlagen-Knopf eingebaut');
  await page.click('#vaf-tpl-btn');
  assert.ok(await waitFor(page, () => !!document.querySelector('#vaf-tpl-verw')));
  await page.click('#vaf-tpl-verw');
  assert.ok(await waitFor(page, () => !!document.querySelector('#vaf-tpl-ov')), 'Verwaltung offen');
  await ctx.close();
});

// 0.18 (test33): Poppen-Synchronisieren – ein beim Blättern fehlender Eintrag gilt nicht als entsperrt, solange die Nummernliste ihn hat
test('Poppen: Synchronisieren entsperrt nur, wer auch in der Nummernliste fehlt', async () => {
  const note = (t) => `Opa (Suche) geblockt am 01.12.2026 um ${t}`;
  const A = { user: { uid: 501, nickname: 'Alpha' }, note: note('10:00') }, B = { user: { uid: 502, nickname: 'Beta' }, note: note('11:00') };
  let seite = [A, B], uids = ['501', '502'];
  const api = poppenApi({
    'user/session/info': () => sessionInfo('free'),
    'v2/ignore/list': () => ok({ list: seite, next_page: 0 }),
    'ignore/uid/list': () => ok({ list: uids }),
  });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  const lauf = () => page.evaluate(async () => { await window.__pop.runIgnoreJob('sync-poppen', {}); return window.__pop.G.get('il_last', null).text; });
  const t1 = await lauf();
  seite = [A];                       // Beta fehlt beim Blättern, steht aber in der Nummernliste
  const t2 = await lauf();
  uids = ['501'];                    // jetzt wirklich entsperrt
  const t3 = await lauf();
  assert.match(t1, /2 übernommen, 0 als entsperrt/);
  assert.match(t2, /0 übernommen, 0 als entsperrt/);
  assert.match(t3, /0 übernommen, 1 als entsperrt/);
  await ctx.close();
});

// 0.18 (Nutzer 13.12.): Gruppen-Newsfeed – ein Rahmen als Auflage (nicht vom Foto unterbrochen, nicht doppelt), Alter nur einmal
test('Poppen /groups/feed: ein Rahmen über dem Foto, Alter nur als Pille', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div data-index="0"><div class="post" style="border-radius:16px">
    <div class="kopf"><img src="data:," style="width:40px;height:40px"><span class="ant-typography ant-typography-secondary" style="display:block;width:120px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">vor 1 Stunde · <a href="/p/Opa_Test">Opa_Test</a> · · 500 km · <a href="/groups/123">Erotik</a></span></div>
    <div style="position:relative"><img src="data:," style="width:300px;height:200px;position:relative"></div></div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/groups/feed', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { await window.__pop.Members.update('777', (x) => { x.uid = '777'; x.nick = 'Opa_Test'; x.ages = [70]; x.g = ['m']; }); document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => document.querySelectorAll('.post > .sc-rahmen').length === 1 && !!document.querySelector('.sc-feed-pillen')), 'Rahmen und Pillen');
  const r = await page.evaluate(() => ({ outline: document.querySelector('.post').style.outline, tags: document.querySelectorAll('.vaf-feedtag').length,
    rahmen: document.querySelectorAll('.sc-rahmen').length, wo: [...document.querySelectorAll('.sc-rahmen')].map((r) => r.parentElement.className + '/' + r.parentElement.tagName), alter: [...document.querySelectorAll('.sc-feed-pillen')].map((g) => g.textContent).join('|'), umbruch: getComputedStyle(document.querySelector('.sc-feed-pillen').parentElement).whiteSpace, km: document.querySelector('.sc-feed-pillen').parentElement.textContent.includes('500\u00a0km') }));
  assert.equal(r.outline, ''); assert.equal(r.tags, 0); assert.equal(r.rahmen, 1, JSON.stringify(r.wo));
  assert.match(r.alter, /70\sJ\./);
  assert.equal(r.umbruch, 'normal', 'abgeschnittene Unterzeile darf umbrechen');
  assert.ok(r.km, 'Zahl und Einheit nicht getrennt');
  await ctx.close();
});

// 0.22.11 (Nutzer 23.12.): „A und B hat einen Kommentar geschrieben“ – Alter und Bezeichnung des Kommentators hingen am Verfasser
for (const eigen of [true, false]) test(`Poppen Startseite: Kommentator in der Überschrift verändert den Verfasser nicht (${eigen ? 'eigener' : 'fremder'} Beitrag)`, async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const autor = eigen ? 'TestNick' : 'Autorin';
  const bild = (n) => `<a href="/p/${n}"><img src="data:," style="width:45px;height:45px;border-radius:50%"></a>`, name = (n) => `<a href="/p/${n}"><span>${n}</span></a>`;
  const html = `<html><head><meta charset="utf-8"></head><body><header><a href="/inbox">Post</a></header><main><div data-index="0"><div class="post" style="border-radius:16px">
    <h3 id="titel">${name('Alt_Eins')} und ${name('Opa_Zwei')} hat einen Kommentar geschrieben</h3>
    <div id="kopf"><div id="kb">${bild(autor)}</div><div><div>${name(autor)}</div><span id="info">Frau · 48 Jahre · 1 km</span></div></div>
    <div><img src="data:," style="width:300px;height:200px"></div>
    <div id="kom"><div id="cb">${bild('Opa_Zwei')}</div><div><div id="blase"><div>${name('Opa_Zwei')}</div><span>Wow <img id="emo" src="data:," style="width:27px;height:27px"></span></div></div></div>
  </div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => {
    for (const [u, n, alt] of [['771', 'Alt_Eins', 71], ['772', 'Opa_Zwei', 72]]) await window.__pop.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = [alt]; x.g = ['m']; });
    document.querySelectorAll('main a').forEach((a) => { delete a.dataset.scFeed; }); document.querySelectorAll('.sc-feed-pillen').forEach((e) => e.remove());
    document.body.appendChild(document.createElement('i'));
  });
  assert.ok(await waitFor(page, () => document.querySelectorAll('#titel .sc-feed-pillen').length === 2 && !!document.querySelector('#blase .sc-feed-pillen')), 'Pillen an Überschrift und Kommentar');
  await wait(600);
  const r = await page.evaluate(() => ({ titel: [...document.querySelectorAll('#titel .sc-feed-pillen')].map((e) => e.textContent.replace(/\s/g, ' ')), kom: document.querySelector('#blase .sc-feed-pillen').textContent.replace(/\s/g, ' '),
    info: document.querySelector('#info').textContent.replace(/\s/g, ' '), kopfRing: !!document.querySelector('#kopf .sc-ring'), komRing: !!document.querySelector('#cb .sc-ring, #cb.sc-ring'), emoRing: !!document.querySelector('#emo').closest('.sc-ring'), rahmen: document.querySelectorAll('.post > .sc-rahmen').length }));
  assert.deepEqual(r.titel, ['71 J.', '72 J.']); assert.equal(r.kom, '72 J.');
  if (eigen) { assert.equal(r.info, 'Frau · 48 Jahre · 1 km', 'eigene Zeile unverändert'); assert.equal(r.kopfRing, false); assert.equal(r.rahmen, 0); }
  else assert.match(r.info, /48/);
  assert.doesNotMatch(r.info, /7[12]/);
  assert.equal(r.komRing, true, 'Ring am Bild des Kommentators'); assert.equal(r.emoRing, false, 'nicht am Emoji');
  await ctx.close();
});

// 0.22.12 (Nutzer 23.12.): /notifications/detail – Kommentar unter einem Beitrag. Aufbau wie auf der echten Seite (am Note 10 gelesen):
//  Überschrift als reiner Text, Kopf mit Bild-Link, Kommentar mit eigenem Bild-Link, „Alle ansehen“ öffnet eine Schublade außerhalb von <main>
const NL = 'class="ant-typography ant-typography-link"';
const ndKopf = (slug, name, info) => `<div id="kopf"><div><div id="kb" style="border-radius:50%;width:45px;height:45px"><a ${NL} href="/p/${slug}"><img src="data:," style="width:45px;height:45px"></a></div><div><div><a ${NL} href="/p/${slug}"><span class="ant-typography">${name}</span></a></div><span class="ant-typography ant-typography-secondary" id="info">${info}</span></div></div></div>`;
const ndKomm = (id, slug, name, text) => `<div id="${id}"><a ${NL} href="/p/${slug}"><img class="bild" src="data:," style="width:36px;height:36px;border-radius:50%"></a><div><div><div class="blase"><a ${NL} href="/p/${slug}"><span class="ant-typography">${name}</span></a><div><div><div class="ant-typography">${text}</div></div></div></div></div><div><div><span>vor etwa 9 Stunden</span><button><span>Antworten</span></button></div></div></div></div>`;
const ndSeite = (autor, info) => `<div><div><h2>Alt_Eins und Opa_Zwei hat einen Kommentar geschrieben</h2></div>${ndKopf(autor.toLowerCase(), autor, info)}
  <div><div><img src="data:," style="width:393px;height:200px"></div></div><div><button><span>224 Likes</span></button></div><span class="ant-typography">Kommentare</span>
  ${ndKomm('kom2', 'fremd_drei', 'Fremd_Drei', 'Wow')}${ndKomm('kom', 'opa_zwei', 'Opa_Zwei', 'Was für eine Frau <img class="emo" src="data:," style="width:20px;height:20px">')}<button><span>Alle ansehen</span></button></div>`;
const ND_LADE = `<div><div class="ant-drawer ant-drawer-bottom ant-drawer-open"><div class="ant-drawer-content-wrapper"><div class="ant-drawer-section"><div class="ant-drawer-body"><div><div><div><div><div>
  ${ndKomm('d1', 'alt_eins', 'Alt_Eins', 'Sehr schön')}<div>${ndKomm('d2', 'opa_zwei', 'Opa_Zwei', 'Wow')}</div><div>${ndKomm('d3', 'fremd_drei', 'Fremd_Drei', 'Wow')}</div></div></div></div></div><form><img id="formbild" src="data:," style="width:45px;height:45px;border-radius:50%"></form></div></div></div></div></div></div>`;
const ndLesen = () => { const t = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : null), q = (x) => document.querySelector(x), ring = (id) => !!q(`#${id} > a.sc-ring, #${id} > a .sc-ring`);
  const pillen = (id) => [...document.querySelectorAll(`#${id} .sc-notif-pillen .sc-pille`)].map((p) => t(p)).join(',');
  return { info: t(q('#info')), wort: q('#info .sc-wort') ? q('#info .sc-wort').dataset.alt : null, kopfRing: !!q('#kopf .sc-ring'), kopfPillen: [...document.querySelectorAll('#kopf .sc-notif-pillen .sc-pille')].map((p) => t(p)).join(','),
    kom: [pillen('kom'), ring('kom')], kom2: [pillen('kom2'), ring('kom2'), document.querySelectorAll('#kom2 .vaf-notif-mark').length], text: t(q('#kom .blase .ant-typography:not(a):not(span)')), emo: !!q('.emo').closest('.sc-ring'),
    d1: [pillen('d1'), ring('d1')], d2: [pillen('d2'), ring('d2')], d3: [pillen('d3'), ring('d3'), document.querySelectorAll('#d3 .vaf-notif-mark').length], form: !!q('#formbild').closest('.sc-ring'), ringe: document.querySelectorAll('.sc-ring').length }; };
for (const eigen of [true, false]) test(`Poppen /notifications/detail: Kommentator verändert den Kopf des Beitrags nicht (${eigen ? 'eigener' : 'fremder'} Beitrag)`, async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/notifications/detail?item_type=video&item_id=1&comment_id=2&type=comment', html: POP_HTML.replace('<head>', '<head><meta charset="utf-8">'), gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok' && !!(window.__pop.Me.get() || {}).nick));
  await page.evaluate(async ([seite, lade]) => {
    for (const [u, n, alt] of [['771', 'Alt_Eins', 71], ['772', 'Opa_Zwei', 72], ['773', 'Autor_X', 30]]) await window.__pop.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = [alt]; x.g = ['m']; });
    document.querySelector('main').innerHTML = seite; document.body.insertAdjacentHTML('beforeend', lade);
  }, [ndSeite(eigen ? 'TestNick' : 'Autor_X', eigen ? 'Frau · 48 Jahre · 1 km' : 'Mann · 30 Jahre · 1 km'), ND_LADE]);
  assert.ok(await waitFor(page, () => document.querySelectorAll('.sc-notif-pillen').length >= 3 && document.querySelectorAll('[data-vaf-notif]').length >= 6), 'Pillen gesetzt');
  await wait(500);
  const r = await page.evaluate(ndLesen);
  // the commenter: age behind the own name, ring at the own picture – and nothing else on the page
  assert.deepEqual(r.kom, ['72', true]); assert.equal(r.emo, false, 'kein Ring am Emoji');
  assert.equal(r.text, 'Was für eine Frau', 'Text des Kommentars bleibt');
  // unknown commenter: nothing, above all not the author's line read as his
  assert.deepEqual(r.kom2, ['', false, 0]);
  if (eigen) {
    assert.equal(r.info, 'Frau · 48 Jahre · 1 km', 'eigene Zeile unverändert'); assert.equal(r.wort, null); assert.equal(r.kopfRing, false); assert.equal(r.kopfPillen, '');
  } else {
    assert.equal(r.kopfPillen, '30', 'Alter des Verfassers'); assert.equal(r.kopfRing, true, 'Ring am Bild des Verfassers'); assert.ok(r.wort === null || r.wort === 'Mann'); assert.match(r.info, /30 Jahre · 1 km$/);
  }
  // drawer „Alle ansehen“: every comment for itself
  assert.deepEqual(r.d1, ['71', true]); assert.deepEqual(r.d2, ['72', true]); assert.deepEqual(r.d3, ['', false, 0]); assert.equal(r.form, false);
  assert.equal(r.ringe, eigen ? 3 : 4);
  await ctx.close();
});

// 0.22.12: Liste der Benachrichtigungen (Aufbau wie auf der echten Seite): Name als <strong>, Bild als Profil-Link
test('Poppen /notifications: Pillen hinter dem Namen, Ring nur am Bild derselben Person', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const zeile = (i, bild, inhalt) => `<div data-index="${i}" id="z${i}"><div><div><a ${NL} href="/p/${bild}"><img src="data:," style="width:45px;height:45px;border-radius:50%"></a></div><div><div><div><div><p>${inhalt}</p></div></div><div class="ant-typography ant-typography-secondary"><span>vor 3 Monaten</span></div></div></div></div></div>`;
  const liste = `<div><div><div><div>${zeile(0, 'alt_eins', 'Neuigkeiten von Poppen')}${zeile(1, 'opa_zwei', '<strong>Opa_Zwei</strong> hat dein Bild kommentiert')}${zeile(2, 'alt_eins', '<strong>Alt_Eins</strong> gefällt dein Bild')}${zeile(3, 'alt_eins', '<strong>Opa_Zwei</strong> hat auch kommentiert')}</div></div></div></div>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/notifications', html: POP_HTML.replace('<head>', '<head><meta charset="utf-8">'), gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok' && !!(window.__pop.Me.get() || {}).nick));
  await page.evaluate(async (l) => {
    for (const [u, n, alt] of [['771', 'Alt_Eins', 71], ['772', 'Opa_Zwei', 72]]) await window.__pop.Members.update(u, (x) => { x.uid = u; x.nick = n; x.ages = [alt]; x.g = ['m']; });
    document.querySelector('main').innerHTML = l;
  }, liste);
  assert.ok(await waitFor(page, () => document.querySelectorAll('.sc-notif-pillen').length === 3), 'Pillen gesetzt');
  await wait(400);
  const r = await page.evaluate(() => [0, 1, 2, 3].map((i) => [[...document.querySelectorAll(`#z${i} .sc-notif-pillen .sc-pille`)].map((p) => p.textContent.trim()).join(','), document.querySelectorAll(`#z${i} .sc-ring`).length]));
  assert.deepEqual(r, [['', 0], ['72', 1], ['71', 1], ['72', 0]], 'Zeile 3 zeigt das Bild eines anderen: kein Ring');
  await ctx.close();
});

// 0.18 (Grundsatz 13.12.): von Hand Blockierte werden beim Abgleich nur im Gedächtnis vermerkt
test('Poppen: Synchronisieren vermerkt von Hand Blockierte, ohne sie als Skript-Sperre zu zählen', async () => {
  const A = { user: { uid: 601, nickname: 'Alpha' }, note: 'Opa (Suche) geblockt am 01.12.2026 um 10:00' }, H = { user: { uid: 603, nickname: 'Hand' }, note: 'privat' };
  const api = poppenApi({
    'user/session/info': () => sessionInfo('free'),
    'v2/ignore/list': () => ok({ list: [A, H], next_page: 0 }),
    'ignore/uid/list': () => ok({ list: ['601', '603'] }),
  });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  const r = await page.evaluate(async () => {
    await window.__pop.runIgnoreJob('sync-poppen', {});
    const h = await window.__pop.Members.get('603'), a = await window.__pop.Members.get('601');
    return { text: window.__pop.G.get('il_last', null).text, h: h && h.blk, a: a && a.blk && a.blk.opa };
  });
  assert.match(r.text, /1 übernommen, 0 als entsperrt/);
  assert.equal(r.a, true);
  assert.equal(r.h.opa, false); assert.equal(r.h.note, 'privat');
  await ctx.close();
});

// 0.18 (Nutzer 13.12.): Profilbesucher blinkten – Poppen zeichnet Karten neu; bekannte Karten werden sofort wieder aufgebaut
test('Poppen: neu gezeichnete Karte ist vor dem nächsten Bild wieder markiert', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('free') });
  const karte = '<div class="ant-card" style="border-radius:8px"><img src="data:," style="width:150px;height:150px"><a href="/p/opa_x" title="Opa_X">Opa_X</a><div><span>Mann · 70 Jahre · 5km</span></div></div>';
  const html = `<html><head></head><body><header><a href="/inbox">Post</a></header><main><div class="ant-list"><div class="ant-list-item" id="k1">${karte}</div></div></main></body></html>`;
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/connection/visitors', html, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop && window.__pop.Owner.state === 'ok'));
  await page.evaluate(async () => { await window.__pop.Members.update('888', (x) => { x.uid = '888'; x.nick = 'Opa_X'; x.ages = [70]; x.g = ['m']; }); document.body.appendChild(document.createElement('i')); });
  assert.ok(await waitFor(page, () => !!document.querySelector('#k1 .sc-rahmen')), 'zuerst markiert');
  const r = await page.evaluate(async (k) => {
    const li = document.getElementById('k1');
    li.innerHTML = k;                                   // wie ein Neuzeichnen der Seite
    const sofort = !!li.querySelector('.sc-rahmen');
    await Promise.resolve(); await Promise.resolve();  // MutationObserver läuft als Mikroaufgabe – vor dem nächsten Bild
    return { sofort, danach: !!li.querySelector('.sc-rahmen') };
  }, karte);
  assert.equal(r.sofort, false);
  assert.equal(r.danach, true, 'ohne Aufschub wieder markiert');
  await ctx.close();
});

// 0.18 test52 (Rückfall aus Framework 27): Haushalt ist ein Set – die Blockierliste brach bei jedem Seitenaufruf ab
test('poppen: Blockierliste einlesen mit Haushaltskonto – kein Abbruch, Haushaltskonto wird entsperrt', async () => {
  const api = poppenApi({
    'user/session/info': () => sessionInfo('premium'),
    'ignore/uid/list': () => ok({ list: ['5555', '777'] }),
    'v2/ignore/list': () => ok({ list: [], next_page: 0 }),
  });
  const gm = Object.assign({}, POP_GM, { sc_f3_v: 1, sc_f3_units: {
    'f3/ich/i:a': { ts: 1, by: 't', v: true }, 'f3/ich/i:a/konten': { ts: 1, by: 't', v: ['poppen:1001', 'poppen:5555'] },
    'f3/konto/poppen:5555': { ts: 1, by: 't', v: true }, 'f3/konto/poppen:5555/nick': { ts: 1, by: 't', v: 'Partnerin' } } });
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm, api, init: HOOK_POP });
  const fehler = []; page.on('console', (m) => { if (/Blockierliste einlesen/.test(m.text())) fehler.push(m.text()); });
  assert.ok(await waitFor(page, () => !!window.__pop), 'poppen-Modul gestartet');
  assert.ok(await waitFor(page, () => true, 100));
  const t0 = Date.now(); while (Date.now() - t0 < 12000 && !calls.some((c) => /ignore\/delete/.test(c.path))) await wait(200);
  const del = calls.filter((c) => /ignore\/delete/.test(c.path));
  assert.deepEqual(fehler, []);
  assert.equal(del.length, 1, 'Haushaltskonto entsperrt');
  assert.equal(String(del[0].body.uid), '5555');
  await ctx.close();
});

// 0.18 Framework 40: Wegfall der automatischen Whitelist über den Kern – Poppen sofort, JOYclub erst nach 30 Tagen
test('poppen: Freund nicht mehr in der vollständigen Liste verliert den Grund sofort', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop), 'poppen-Modul gestartet');
  const r = await page.evaluate(async () => {
    const P = window.__pop;
    await P.Members.update('501', (x) => { x.uid = '501'; x.nick = 'Alt'; x.auto = { friend: Date.now() - 1000 }; x.friend = 1; });
    await P.Members.update('502', (x) => { x.uid = '502'; x.nick = 'Bleibt'; x.auto = { friend: Date.now() - 1000 }; });
    await P.markFF('friend', [{ uid: '502', nickname: 'Bleibt' }], { complete: true });
    const a = await P.Members.get('501'), b = await P.Members.get('502');
    return { alt: !!(a && a.auto && a.auto.friend), bleibt: !!(b && b.auto && b.auto.friend) };
  });
  assert.deepEqual(r, { alt: false, bleibt: true });
  await ctx.close();
});

test('JOYclub: Kontakt fehlt – automatische Whitelist erst nach 30 Tagen weg', async () => {
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"></body></html>', gm: { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_whitelist: {
    frisch: { name: 'Frisch', url: '/profile/11.frisch.html', id: '11', reasons: ['Freund'], auto: { Freund: Date.now() - 5 * 864e5 } },
    alt: { name: 'Alt', url: '/profile/12.alt.html', id: '12', reasons: ['Freund'], auto: { Freund: Date.now() - 40 * 864e5 } } } }, api: () => null, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy), 'JOYclub-Modul gestartet');
  const r = await page.evaluate(() => { window.__joy.autoWhiteApply([], []); const w = window.__joy.getDynWhite(); return Object.keys(w).sort(); });
  assert.deepEqual(r, ['frisch']);
  await ctx.close();
});

// 0.18 test66: JOYclub sortiert beim Blättern um – eine Seite nur mit Bekannten ist noch kein Ende
test('JOYclub: Gästeliste lädt weiter, wenn eine Zwischenseite nur Bekannte enthält', async () => {
  const card = (id) => `<li class="date_card"><a class="card" href="https://www.joyclub.de/my/${id}.nick${id}.html"><strong>Nick${id}</strong></a></li>`;
  const html = '<html><head></head><body data-session-user-id="9000"><div data-cache-killer="abcdef0123456789abcdef0123456789abcdef01"></div><main></main></body></html>';
  const api = (path, req) => {
    if (path !== '/event/guests_scroll_data') return null;
    const d = JSON.parse(new URLSearchParams(req.body).get('data'));
    const els = { 1: [card(1), card(2)], 2: [card(2), card(1)], 3: [card(3)], 4: [card(3)], 5: [card(1)] }[d.page] || [];
    return { json: { status_code: 200, content: { elements: els, page: d.page } } };
  };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/event/123.party.html', html, api, init: HOOK_JOY });
  assert.ok(await waitFor(page, () => !!window.__joy));
  const r = await page.evaluate(async () => window.__joy.htmlToItems(await window.__joy.scrollGuests('123')).map((li) => window.__joy.parseGuest(li).id));
  assert.deepEqual(r, ['1', '2', '3']);
  await ctx.close();
});

// 0.18 (Auftrag Paaralter 14.12.): Poppen-Paar mit Platzhalter 126 für eine Person – Grenzen der Person mit gültigem Alter; mit
// zwei gültigen Altern wird Sugar Daddy erkannt
test('poppen: Paar mit Platzhalter-Alter 126 nutzt die Grenzen der anderen Person; zwei Alter → Sugar Daddy', async () => {
  const api = poppenApi({ 'user/session/info': () => sessionInfo('premium') });
  const { page, ctx } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop), 'poppen-Modul gestartet');
  const r = await page.evaluate(() => {
    const P = window.__pop, s = JSON.parse(JSON.stringify(P.S()));
    const p = s.groups.p; p.ignore = true; p.separate = true; p.sugarDaddy = { on: true, gap: 18 };
    const lim = (a) => ({ interaktionen: a, besucher: a, party: a, gruppen: a, suche: a, global: a });
    p.srcW = lim([30, 40, 45]); p.srcM = lim([60, 70, 80]); p.src = lim([60, 70, 80]);
    const a = P.classify({ uid: '1', nick: 'x', g: ['m', 'w'], ages: [126, 50] }, 'Suche', s);
    const b = P.classify({ uid: '2', nick: 'y', g: ['w', 'm'], ages: [25, 62] }, 'Suche', s);
    const c = P.classify({ uid: '3', nick: 'z', g: ['m'], ages: [2011] }, 'Suche', s);
    return { aIgnore: a.ignore, bSugar: b.sugar, cIgnore: c.ignore, cStage: c.stage };
  });
  assert.equal(r.cIgnore, false, 'Platzhalter 2011 ist kein Alter'); assert.equal(r.cStage, 0);
  assert.equal(r.aIgnore, true, 'Frau 50 ≥ 45 (ihre Grenze), Mann ohne Angabe');
  assert.equal(r.bSugar, 'Sugar Daddy');
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): alte Skript-Sperre erscheint trotz Sperre in der Suche → kurz entsperren, neu sperren, Notiz neu
test('poppen: Sperre auffrischen – Skript-Sperre neu gesetzt, von Hand Gesperrte und veraltete Vermerke richtig behandelt', async () => {
  const liste = { Alt57: { ignore_id: '1', note: 'Oppa (Suche) geblockt am 12.12.2026 um 00:30', user: { uid: '601', nickname: 'Alt57' } },
    Hand: { ignore_id: '2', note: 'mag ich nicht', user: { uid: '602', nickname: 'Hand' } } };
  const api = poppenApi({
    'user/session/info': () => sessionInfo('premium'),
    'v2/ignore/list': (req) => { const b = (req && req.body) || req || {}; return ok({ list: b.nickname && liste[b.nickname] ? [liste[b.nickname]] : [], next_page: 0 }); },
    'ignore/delete': () => ok({}), 'ignore/add': () => ok({}), 'ignore/comment/add': () => ok(null),
  });
  const { page, ctx, calls } = await openPage(browser, { url: 'https://www.poppen.de/', html: POP_HTML, gm: POP_GM, api, init: HOOK_POP });
  assert.ok(await waitFor(page, () => !!window.__pop), 'poppen-Modul gestartet');
  const r = await page.evaluate(async () => {
    const P = window.__pop;
    await P.Members.update('601', (x) => { x.uid = '601'; x.nick = 'Alt57'; x.blk = { at: 1, src: 'Suche', note: 'Oppa (Suche) geblockt am 12.12.2026 um 00:30', opa: true }; });
    await P.Members.update('602', (x) => { x.uid = '602'; x.nick = 'Hand'; x.blk = { at: 1, src: '', note: 'mag ich nicht', opa: false }; });
    await P.Members.update('603', (x) => { x.uid = '603'; x.nick = 'Weg'; x.blk = { at: 1, src: 'Suche', note: 'Oppa', opa: true }; });
    const n = await P.sperreAuffrischen([{ uid: '601', nickname: 'Alt57' }, { uid: '602', nickname: 'Hand' }, { uid: '603', nickname: 'Weg' }, { uid: '601', nickname: 'Alt57' }]);
    const w = await P.Members.get('603');
    return { n, wegBlk: !!(w && w.blk) };
  });
  const pfade = calls.map((c) => c.path).filter((x) => /ignore\/(delete|add|comment)/.test(x));
  assert.deepEqual(r, { n: 1, wegBlk: false });
  assert.deepEqual(pfade.map((x) => x.replace(/^.*ignore\//, '')), ['delete', 'add', 'comment/add'], 'nur die Skript-Sperre, einmal');
  const note = calls.find((c) => /comment\/add/.test(c.path));
  assert.equal(String(note.body.igrid), '601');
  assert.match(note.body.comment, /^Oppa/);
  await ctx.close();
});

// 0.18 (Nutzer 14.12.): JOYclub-Sperre über den Kern – fremder Tab blockiert (auch im alten Format), eigene bleibt über Seiten
test('JOYclub: Tab-Sperre über den Kern – fremde Sperre (altes Format) blockiert, abgelaufen frei', async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_lock: { owner: 'andererTab', ts: Date.now(), what: 'Opa-Scan (alle)', url: '/x' } };
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/', html: '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"></body></html>', gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC)), 'JOYclub-Modul gestartet');
  const r = await page.evaluate(async () => {
    const J = window.__joy;
    const fremd = J.lockedByOther(), blockiert = await J.acquireLock('Test');
    window.__SC.gs('jaf_lock', { owner: 'andererTab', ts: Date.now() - 60000, what: 'alt' });
    const frei = await J.acquireLock('Test'), meine = J.ownsLock(), sicht = J.getLock();
    J.releaseLock();
    return { fremdWhat: fremd && fremd.what, blockiert, frei, meine, sichtWhat: sicht.what, leer: window.__SC.gm('jaf_lock', null) };
  });
  assert.deepEqual(r, { fremdWhat: 'Opa-Scan (alle)', blockiert: false, frei: true, meine: true, sichtWhat: 'Test', leer: null });
  await ctx.close();
});

// 0.18 (Nutzer 14.12., Zwei-Tab-Test): Party-Scan-Tab A geschlossen → Tab B übernimmt nach Ablauf der Sperre selbst
test('JOYclub: Opa-Scan Partys – wartender Tab übernimmt, sobald die fremde Sperre abläuft', async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 },
    jaf_evscan: { running: true, phase: 'event', events: [], ei: 0, ts: Date.now(), ownerTab: 'andererTab', returnUrl: '/', stats: { events: 0, vip: 0, guests: 0, hits: 0 }, log: [] },
    jaf_lock: { tab: 'andererTab', ts: Date.now(), info: 'Opa-Scan Partys' } };
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><button class="button_past_events">x</button></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/dates_partys/events/registrations/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC)), 'JOYclub-Modul gestartet');
  assert.ok(await waitFor(page, () => /arbeitet gerade/.test(document.body.innerText), 15000), 'Hinweis auf den anderen Tab');
  await page.evaluate(() => window.__SC.gs('jaf_lock', { tab: 'andererTab', ts: Date.now() - 60000, info: 'Opa-Scan Partys' }));
  assert.ok(await waitFor(page, () => window.__joy.getEv().ownerTab === window.__SC.TAB_ID || window.__joy.getEv().running === false, 20000), 'Lauf übernommen');
  await ctx.close();
});

// 0.18 (Nutzer 14.12., Zwei-Tab-Test): „Scan zurzeit nicht möglich“ wegen eines anderen Tabs – Fenster baut sich neu auf, sobald frei
test('JOYclub: Opa-Scan-Partys-Fenster wird frei, sobald die fremde Sperre abläuft', async () => {
  const gm = { jaf_owner: { uid: '9000', nick: 'Ich', seit: 1 }, jaf_lock: { tab: 'andererTab', ts: Date.now(), info: 'Opa-Scan Partys (Hintergrund)' } };
  const html = '<html><head><meta charset="utf-8"></head><body data-session-user-id="9000"><button class="button_past_events">x</button></body></html>';
  const { page, ctx } = await openPage(browser, { url: 'https://www.joyclub.de/dates_partys/events/registrations/', html, gm, api: () => null, init: HOOK_JOY + ' window.__scTest = (SC) => { window.__SC = SC; };' });
  assert.ok(await waitFor(page, () => !!(window.__joy && window.__SC)), 'JOYclub-Modul gestartet');
  await page.evaluate(() => window.__joy.bgEvStart());
  const txt = () => page.evaluate(() => (document.getElementById('jaf-bg-popup') || {}).innerText || '');
  assert.match(await txt(), /anderer Tab arbeitet gerade/);
  await page.evaluate(() => window.__SC.gs('jaf_lock', { tab: 'andererTab', ts: Date.now() - 60000, info: 'alt' }));
  assert.ok(await waitFor(page, () => { const p = document.getElementById('jaf-bg-popup'); return p && !/anderer Tab arbeitet gerade/.test(p.innerText); }, 20000), 'Fenster neu aufgebaut');
  await ctx.close();
});
