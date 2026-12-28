import pytest
"""0.7: Termine und Nachrichten je Konto (Push), Zusammenführen, poppen-Links, Einstellungen je Konto."""

from datetime import timedelta

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from custom_components.swinger_companion import sync
from custom_components.swinger_companion.const import CONF_KEY, CONF_WEBHOOK_ID, SUBENTRY_ACCOUNT
from custom_components.swinger_companion.data import decrypt, encrypt
from custom_components.swinger_companion.termine import Stand, Termin, termin_aus_push, zusammenfuehren

from .test_integration import _entry

pytestmark = pytest.mark.usefixtures("format2_open")  # 0.21: Format 2 der alten Fickliste (JOY+)



def _base(platform="joyclub", uid="123", nick="TestNick", **kw):
    p = {"format": "swinger-companion", "v": 1, "platform": platform, "account": {"uid": uid, "nick": nick}}
    p.update(kw)
    return p


def _ev(eid, days=5, **kw):
    start = (dt_util.now() + timedelta(days=days)).replace(hour=20, minute=0, second=0, microsecond=0)
    d = {"id": eid, "title": f"Party {eid}", "start": start.isoformat(), "status": "registered", "location": "Club X"}
    d.update(kw)
    return d


async def _post(client, entry, payload):
    key = entry.data[CONF_KEY]
    r = await client.post(f"/api/webhook/{entry.data[CONF_WEBHOOK_ID]}", json=encrypt(key, payload))
    assert r.status == 200
    return decrypt(key, await r.json())


async def _reconf(hass, entry, subentry_id):
    return await hass.config_entries.subentries.async_init(
        (entry.entry_id, SUBENTRY_ACCOUNT), context={"source": config_entries.SOURCE_RECONFIGURE, "subentry_id": subentry_id})


def _states(hass, ending):
    return [s for s in hass.states.async_all() if s.entity_id.endswith(ending)]


async def test_push_cal_msg(hass: HomeAssistant, hass_client_no_auth) -> None:
    entry = await _entry(hass)
    client = await hass_client_no_auth()

    # unbekanntes Konto: wird angelegt, Skript soll erneut schicken
    ans = await _post(client, entry, _base(kind="cal", complete=True, events=[_ev("1735481")]))
    assert ans == {"ok": False, "retry": True}
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    assert [s.title for s in entry.subentries.values() if s.subentry_type == SUBENTRY_ACCOUNT] == ["TestNick@JOYclub"]

    ans = await _post(client, entry, _base(kind="cal", complete=True,
                                           events=[_ev("1735481", description="Event-Zeit: 21.00 Uhr bis 04.00 Uhr"), _ev("2", days=9)]))
    assert ans == {"ok": True, "count": 2}
    await hass.async_block_till_done()
    cal = [s for s in hass.states.async_all("calendar")]
    assert len(cal) == 1
    assert cal[0].attributes["message"].startswith("Party 1735481")
    assert cal[0].attributes["url"] == "https://www.joyclub.de/event/1735481.html"
    assert cal[0].attributes["end_source"] == "description"

    # unvollständig: ergänzt nur, löscht nichts
    ans = await _post(client, entry, _base(kind="cal", complete=False, events=[_ev("3", days=1)]))
    assert ans["count"] == 1
    await hass.async_block_till_done()
    cal = hass.states.get(cal[0].entity_id)
    assert cal.attributes["message"].startswith("Party 3")
    # vollständig ohne 3 und 2: nur noch 1735481
    await _post(client, entry, _base(kind="cal", complete=True, events=[_ev("1735481")]))
    await hass.async_block_till_done()
    assert hass.states.get(cal.entity_id).attributes["event_id"] == "1735481"

    # Nachrichten
    ans = await _post(client, entry, _base(kind="msg", counts={"nachrichten": 4, "chat": 2, "x": "kein Wert", "b": True}))
    assert ans == {"ok": True}
    await hass.async_block_till_done()
    msg = [s for s in hass.states.async_all("sensor") if s.entity_id.endswith(("nachrichten", "messages"))]
    assert msg and msg[0].state == "4"


async def test_poppen_cal(hass: HomeAssistant, hass_client_no_auth) -> None:
    entry = await _entry(hass)
    client = await hass_client_no_auth()
    ev = _ev("777", url="https://www.poppen.de/events/club-x/party/777")
    ev["end"] = (dt_util.parse_datetime(ev["start"]) + timedelta(hours=8)).isoformat()
    pl = _base("poppen", "55", "PNick", kind="cal", complete=True, events=[ev])
    assert (await _post(client, entry, pl))["retry"]
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    assert (await _post(client, entry, pl))["count"] == 1
    await hass.async_block_till_done()
    cal = hass.states.async_all("calendar")[0]
    assert cal.attributes["event_id"] == "poppen:777" and cal.attributes["end_source"] == "platform"


def test_zusammenfuehren() -> None:
    now = dt_util.utcnow()

    def t(eid):
        return termin_aus_push("joyclub", _ev(eid), 6, None, False, {})

    assert zusammenfuehren([]) is None
    alt = Stand(now - timedelta(hours=2), True, {"1": t("1"), "2": t("2")})
    teil_vorher = Stand(now - timedelta(hours=3), False, {"9": t("9")})
    teil_nachher = Stand(now - timedelta(hours=1), False, {"3": t("3")})
    neu = Stand(now, True, {"1": t("1")})
    assert set(zusammenfuehren([alt, teil_vorher, teil_nachher])) == {"1", "2", "3"}
    assert set(zusammenfuehren([alt, teil_nachher, neu])) == {"1"}
    assert set(zusammenfuehren([teil_vorher, teil_nachher])) == {"9", "3"}


def test_zusammenfuehren_fuellt_luecken() -> None:
    """0.24.2: Das Skript schickt nur die Stadt und kein Ende – Club, Anschrift und Ende kommen aus dem Abruf."""
    from dataclasses import replace

    from custom_components.swinger_companion.termine import END_CLUB, END_DEFAULT

    now = dt_util.utcnow()
    push = termin_aus_push("joyclub", _ev("5"), 6, None, False, {})
    push = replace(push, location="Bochum", address="", city="", end_source=END_DEFAULT, status="bookmarked")
    pull = replace(push, location="Club X", address="Club X, Weg 1, 44866 Bochum", city="Bochum",
                   end=push.start + timedelta(hours=9), end_source=END_CLUB, status="registered", latitude=51.4, longitude=7.2)
    out = zusammenfuehren([Stand(now - timedelta(hours=1), True, {"5": pull}), Stand(now, True, {"5": push})])["5"]
    assert (out.location, out.address, out.city) == ("Club X", "Club X, Weg 1, 44866 Bochum", "Bochum")
    assert (out.end, out.end_source) == (pull.end, END_CLUB)
    assert out.status == "bookmarked" and (out.latitude, out.longitude) == (51.4, 7.2)   # Status von der neuesten Quelle
    # anderer Beginn: das Ende bleibt, der Ort wird trotzdem ergänzt
    spaet = replace(push, start=push.start + timedelta(hours=1), end=push.end + timedelta(hours=1))
    out2 = zusammenfuehren([Stand(now - timedelta(hours=1), True, {"5": pull}), Stand(now, True, {"5": spaet})])["5"]
    assert out2.end_source == END_DEFAULT and out2.address == pull.address


def test_termin_aus_push() -> None:
    assert termin_aus_push("joyclub", {"id": "1"}, 6, None, False, {}) is None
    assert termin_aus_push("joyclub", {"start": dt_util.now().isoformat()}, 6, None, False, {}) is None
    t = termin_aus_push("poppen", _ev("5", status="quatsch", lat="51.5", lon=""), 6, None, False, {})
    assert t.event_id == "poppen:5" and t.status == "registered" and t.latitude == 51.5 and t.longitude is None
    assert t.end - t.start == timedelta(hours=6) and t.end_source == "default"
    t = termin_aus_push("joyclub", _ev("6", location="Faro"), 6, None, False, {"party 6|faro": "03:00"})
    assert t.end_source in ("rule", "default")
    assert Termin.from_dict(t.as_dict()) == t


def test_poppen_links() -> None:
    url = "https://www.poppen.de/events/club-x/swinger-party/12345"
    assert sync.termin_url_in(f"Text\n\n{url}\nmehr") == url
    assert sync.CalendarSync._eid_of_url(url) == "poppen:12345"
    assert sync.termin_url_in("https://www.poppen.de/p/nick") == ""
    assert sync.CalendarSync._eid_of_url("https://www.joyclub.de/event/1735481.party.html") == "1735481"


async def test_reconfigure(hass: HomeAssistant, hass_client_no_auth) -> None:
    entry = await _entry(hass)
    client = await hass_client_no_auth()
    for pf, uid, nick in (("poppen", "55", "PNick"), ("xhamster", "9", "XNick")):
        await _post(client, entry, _base(pf, uid, nick, kind="msg", counts={}))
        await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    subs = {s.data["platform"]: s for s in entry.subentries.values() if s.subentry_type == SUBENTRY_ACCOUNT}

    res = await _reconf(hass, entry, subs["xhamster"].subentry_id)
    # 0.28: xHamster has a login, but no events
    assert res["type"] == "form" and {str(k) for k in res["data_schema"].schema} == {"cookies", "clubmail_minutes"}

    res = await _reconf(hass, entry, subs["poppen"].subentry_id)
    assert res["type"] == "form" and "mode" not in {str(k) for k in res["data_schema"].schema}
    res = await hass.config_entries.subentries.async_configure(res["flow_id"], {"sync": True})
    assert res["type"] == "form" and res["errors"] == {"target_calendar": "target_needed"}
    res = await hass.config_entries.subentries.async_configure(res["flow_id"], {"sync": True, "target_calendar": "calendar.ziel"})
    assert res["type"] == "abort" and res["reason"] == "reconfigure_successful"
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    assert entry.subentries[subs["poppen"].subentry_id].data["target_calendar"] == "calendar.ziel"


async def test_joy_pull_needs_cookie(hass: HomeAssistant, hass_client_no_auth) -> None:
    entry = await _entry(hass)
    client = await hass_client_no_auth()
    await _post(client, entry, _base(kind="msg", counts={}))
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    sub = next(s for s in entry.subentries.values() if s.subentry_type == SUBENTRY_ACCOUNT)
    res = await _reconf(hass, entry, sub.subentry_id)
    res = await hass.config_entries.subentries.async_configure(res["flow_id"], {"mode": "pull"})
    assert res["type"] == "form" and res["errors"].get("cookies") == "cookie_needed"
    res = await hass.config_entries.subentries.async_configure(res["flow_id"], {"mode": "push"})
    assert res["type"] == "abort"


async def test_fickliste_subentry(hass: HomeAssistant, hass_client_no_auth) -> None:
    """0.7: person device and the persons of the list belong to the fixed subentry "Fickliste"."""
    from homeassistant.helpers import device_registry as dr, entity_registry as er

    from .test_integration import _payload

    entry = await _entry(hass)
    client = await hass_client_no_auth()
    await _post(client, entry, _payload())
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    fl = [s for s in entry.subentries.values() if s.subentry_type == "fickliste"]
    assert len(fl) == 1 and fl[0].title == "Fickliste"
    devs = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    person = next(d for d in devs if d.model == "Person")
    for d in devs:
        assert d.config_subentry_id is not None, d.name
        assert (d.config_subentry_id == fl[0].subentry_id) == (d.model in ("Person", "Fickliste")), d.name
        # Fickliste-Personen und Konten hängen unter dem Gerät der Person (via_device_id statt via_device)
        assert (d.via_device_id == person.id) == (d.model != "Person"), d.name
    ents = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    assert all(e.config_subentry_id is not None for e in ents)
    # a reload keeps exactly one
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    assert len([s for s in entry.subentries.values() if s.subentry_type == "fickliste"]) == 1


async def test_gedaechtnis(hass: HomeAssistant, hass_client_no_auth) -> None:
    """0.7: shared memory: newer wins, deltas by seq, own changes are not echoed, readable SQLite."""
    import os
    import sqlite3

    path = hass.config.path("swinger_companion", "gedaechtnis.db")
    for f in (path, path + "-wal", path + "-shm"):
        if os.path.exists(f):
            os.remove(f)
    entry = await _entry(hass)
    client = await hass_client_no_auth()
    mem = lambda since, ch: _base(kind="mem", since=since, changes=ch)  # noqa: E731
    a = await _post(client, entry, mem(0, [{"s": "fick", "id": "j:1", "t": 100, "data": {"id": "j:1", "status": "want"}},
                                         {"s": "meta", "id": "x", "t": 5, "data": {"k": "x"}},
                                         {"s": "boese", "id": "y", "t": 1, "data": {}}]))
    assert a["ok"] and a["angenommen"] == 2 and a["items"] == [] and a["seq"] == 2
    # another browser: gets both, sends an older and a newer state
    b = await _post(client, entry, mem(0, [{"s": "fick", "id": "j:1", "t": 50, "data": {"id": "j:1", "status": "old"}}]))
    assert b["angenommen"] == 0 and {i["id"] for i in b["items"]} == {"x"}  # j:1 was sent by it: not echoed
    c = await _post(client, entry, mem(0, []))
    assert [i["data"]["status"] for i in c["items"] if i["id"] == "j:1"] == ["want"]
    d = await _post(client, entry, mem(c["seq"], [{"s": "fick", "id": "j:1", "t": 200, "data": {"id": "j:1", "status": "done"}}]))
    assert d["angenommen"] == 1 and d["items"] == []
    e = await _post(client, entry, mem(a["seq"], []))
    assert [(i["id"], i["data"]["status"]) for i in e["items"]] == [("j:1", "done")]
    rows = await hass.async_add_executor_job(lambda: sqlite3.connect(path).execute("select ablage, id, daten from eintrag order by ablage").fetchall())
    assert rows[0][0] == "fick" and '"status":"done"' in rows[0][2]
    await hass.async_add_executor_job(hass.data["swinger_companion"]["gedaechtnis"].schliessen)
    for f in (path, path + "-wal", path + "-shm"):
        if os.path.exists(f):
            os.remove(f)


async def test_push_with_unknown_event_queries_details(hass: HomeAssistant, hass_client_no_auth) -> None:
    """0.27.6: a pushed event that the own query does not know yet triggers the query (once per event in six hours)."""
    from unittest.mock import AsyncMock

    from custom_components.swinger_companion.konto import DETAILS_NACHFRAGE

    entry = await _entry(hass)
    client = await hass_client_no_auth()
    await _post(client, entry, _base(kind="cal", complete=True, events=[_ev("10")]))
    await hass.async_block_till_done()
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    konto = next(iter(entry.runtime_data.konten.values()))
    now = dt_util.utcnow()
    known = termin_aus_push("joyclub", _ev("10"), 7, {}, True, {})
    konto.pull = Stand(now, True, {"10": known})

    class Abruf:
        async_request_refresh = AsyncMock()

    konto.events = Abruf()
    # known to the query: nothing to ask
    konto.push_termine([_ev("10")], True, now)
    await hass.async_block_till_done()
    assert Abruf.async_request_refresh.await_count == 0
    # new: ask once, not again with the next push
    konto.push_termine([_ev("10"), _ev("11", days=9)], True, now)
    konto.push_termine([_ev("10"), _ev("11", days=9)], True, now + timedelta(minutes=5))
    await hass.async_block_till_done()
    assert Abruf.async_request_refresh.await_count == 1
    # still unknown after six hours: once more
    konto.push_termine([_ev("10"), _ev("11", days=9)], True, now + DETAILS_NACHFRAGE + timedelta(minutes=1))
    await hass.async_block_till_done()
    assert Abruf.async_request_refresh.await_count == 2
    # no query while the login is refused
    konto.login_problem = True
    konto.push_termine([_ev("10"), _ev("12", days=3)], True, now)
    await hass.async_block_till_done()
    assert Abruf.async_request_refresh.await_count == 2
    konto.events = None


def test_joyclub_placeholder_end_is_no_end() -> None:
    """0.27.6: JOYclub names 23:59 of the first day when the organiser gave no end – the better end must still win."""
    from dataclasses import replace

    from custom_components.swinger_companion.termine import END_CLUB, END_DEFAULT, END_PLATFORM, platzhalter_ende

    raw = _ev("7")
    start = dt_util.parse_datetime(raw["start"])
    raw["end"] = start.replace(hour=23, minute=59).isoformat()
    push = termin_aus_push("joyclub", raw, 7, None, False, {})
    assert (push.end, push.end_source) == (start + timedelta(hours=7), END_DEFAULT)
    assert platzhalter_ende("joyclub", start, start.replace(hour=23, minute=59))
    assert not platzhalter_ende("joyclub", start, start.replace(hour=23, minute=30))
    assert not platzhalter_ende("joyclub", start, start.replace(hour=23, minute=59) + timedelta(days=1))
    # a real end of the page stays, and so does 23:59 on a platform that names its ends itself
    assert termin_aus_push("joyclub", dict(raw, end=(start + timedelta(hours=5)).isoformat()), 7, None, False, {}).end_source == END_PLATFORM
    assert termin_aus_push("poppen", raw, 7, None, False, {}).end_source == END_PLATFORM
    # with the query's end known, that one is used although the script reported last
    now = dt_util.utcnow()
    pull = replace(push, end=start + timedelta(hours=6, minutes=30), end_source=END_CLUB)
    out = zusammenfuehren([Stand(now - timedelta(hours=1), True, {"7": pull}), Stand(now, True, {"7": push})])["7"]
    assert (out.end, out.end_source) == (pull.end, END_CLUB)


def test_zusammenfuehren_place_of_the_query_wins() -> None:
    """0.27.6: the scripts send club and address too; where the own query knows the address, that one is used."""
    from dataclasses import replace

    now = dt_util.utcnow()
    push = termin_aus_push("joyclub", _ev("8", location="Club X", address="Club X, Weg 1, 44866 Bochum", city="Bochum"), 7, None, False, {})
    assert (push.location, push.address, push.city) == ("Club X", "Club X, Weg 1, 44866 Bochum", "Bochum")
    pull = replace(push, address="Club X, Weg 1, 44866 Bochum-Wattenscheid", latitude=51.4, longitude=7.2)
    alt, neu = Stand(now - timedelta(hours=1), True, {"8": pull}), Stand(now, True, {"8": push})
    # without the query the script's place stands
    assert zusammenfuehren([neu])["8"].address == push.address
    # script last, query last: the same place both times
    a = zusammenfuehren([alt, neu], alt)["8"]
    b = zusammenfuehren([Stand(now - timedelta(hours=2), True, {"8": push}), alt], alt)["8"]
    assert a.address == b.address == pull.address and (a.latitude, a.longitude) == (51.4, 7.2)
    # the query does not know the event yet (newly registered): the script's place bridges the gap
    leer = Stand(now - timedelta(hours=1), True, {})
    assert zusammenfuehren([leer, neu], leer)["8"].address == push.address


async def test_calendar_entry_with_placeholder_end_is_corrected(hass: HomeAssistant) -> None:
    """0.27.6: an entry made from the script's data alone (town, 23:59) gets club, address and the real end later."""
    from dataclasses import replace

    from homeassistant.components.calendar import CalendarEvent

    from custom_components.swinger_companion.sync import CalendarSync
    from custom_components.swinger_companion.termine import END_CLUB, END_PLATFORM

    raw = _ev("9", location="Witten")
    start = dt_util.parse_datetime(raw["start"])
    ende = start.replace(hour=23, minute=59)
    ev = replace(termin_aus_push("joyclub", raw, 7, None, False, {}), location="Treff X", city="Witten",
                 address="Treff X, Feld 4, 58454 Witten", end=start + timedelta(hours=6, minutes=30), end_source=END_CLUB)
    item = CalendarEvent(start=start, end=ende, summary="Party 9", location="Witten", uid="u9")
    record = {"start": start.isoformat(), "end": ende.isoformat(), "end_source": END_PLATFORM, "location": "Witten"}
    acts = []

    def act(kind, eid, title, begin, **extra):
        acts.append({"action": kind, **extra})
        return acts[-1]

    await CalendarSync._nachbessern(None, None, None, item, ev, record, act, "9", True)
    assert acts == [{"action": "update", "changes": ["end", "location"]}]
    # an end the user set himself stays (the entry no longer shows what was written)
    acts.clear()
    item2 = CalendarEvent(start=start, end=start + timedelta(hours=3), summary="Party 9", location="Witten", uid="u9")
    await CalendarSync._nachbessern(None, None, None, item2, ev, record, act, "9", True)
    assert acts == [{"action": "update", "changes": ["location"]}]
    # a real end from a page (not 23:59) is not replaced
    acts.clear()
    echt = start + timedelta(hours=5)
    item3 = CalendarEvent(start=start, end=echt, summary="Party 9", location="Treff X, Feld 4, 58454 Witten", uid="u9")
    await CalendarSync._nachbessern(None, None, None, item3, ev, dict(record, end=echt.isoformat()), act, "9", True)
    assert acts == []
