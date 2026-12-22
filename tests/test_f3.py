"""0.20: Fickliste Format 3 (docs/FORMAT3.md) im Abgleich."""

import re
import time
import pytest

from homeassistant.core import HomeAssistant

from custom_components.swinger_companion import f3
from custom_components.swinger_companion.app_sync import SyncHub, f3_view

from .test_app_sync import API, _setup

NOW = int(time.time() * 1000)


def _put(hub: SyncHub, pid: str, *changes):
    return hub.put(pid, [{"unit": u, "ts": ts, **({"deleted": True} if v is DEL else {"value": v})} for u, v, ts in changes], "test")


DEL = object()


def test_parse_and_check() -> None:
    assert f3.parse("f3/eintrag/i:w/p:a/status") == ("eintrag", "i:w/p:a", "status")
    assert f3.parse("f3/konto/joyclub:123/medium/joyclub-9/personen") == ("konto", "joyclub:123", "medium/joyclub-9/personen")
    assert f3.parse("f3/bezug/p:a|p:b/art") == ("bezug", "p:a|p:b", "art")
    assert f3.parse("f3/person/x:1") is None and f3.parse("f3/konto/joyclub:1/quatsch") is None
    assert f3.check("f3/eintrag/i:w/p:a/status", "done") == "done"
    for unit, bad in (("f3/eintrag/i:w/p:a/status", "gef"), ("f3/bezug/p:a|p:b/art", "paar"),
                      ("f3/eintrag/i:w/p:a/medien/joyclub:1", "manche"), ("f3/konto/joyclub:1/url", "http://x"),
                      ("f3/konto/joyclub:1/medium/k1/personen", ["joyclub:1"])):
        try:
            f3.check(unit, bad)
            raise AssertionError(unit)
        except f3.F3Error:
            pass
    assert f3.check("f3/konto/joyclub:1/medium/k1/personen", ["p:a", "i:w", "p:a"]) == ["p:a", "i:w"]
    assert f3.check("f3/konto/joyclub:1/medium/k1/personen", []) == [], "zeigt niemanden"


def test_hub_view_shared_and_timestamps() -> None:
    hub = SyncHub(None)
    r = _put(hub, "entryW",
             ("f3/person/p:a", True, NOW - 5000), ("f3/person/p:b", True, NOW - 5000),
             ("f3/konto/joyclub:11", True, NOW - 5000), ("f3/konto/joyclub:11/nick", "AnnaUndBernd", NOW - 5000),
             ("f3/konto/joyclub:11/typ", "Paar", NOW - 5000),
             ("f3/konto/joyclub:11/person/p:a", True, NOW - 5000), ("f3/konto/joyclub:11/person/p:b", True, NOW - 4000),
             ("f3/konto/joyclub:11/medium/joyclub-1", {"art": "bild", "src": "https://x/1.jpg", "at": 1}, NOW - 4000),
             ("f3/konto/joyclub:11/medium/joyclub-1/personen", ["p:b"], NOW - 3000),
             ("f3/eintrag/i:w/p:a", True, NOW - 5000), ("f3/eintrag/i:w/p:a/status", "done", NOW - 2000),
             ("f3/eintrag/i:w/p:a/medien/joyclub:11", "person", NOW - 2000),
             ("f3/eintrag/i:w/p:a/verlauf/1000", "angelegt", NOW - 2000),
             ("f3/treffen/t:1", True, NOW - 1000), ("f3/treffen/t:1/ich", "i:w", NOW - 1000),
             ("f3/treffen/t:1/person/p:a", True, NOW - 1000), ("f3/treffen/t:1/konto", "joyclub:11", NOW - 1000),
             ("f3/bezug/p:a|p:b", True, NOW - 1000), ("f3/bezug/p:a|p:b/art", "stamm", NOW - 1000))
    assert all(x["accepted"] for x in r), [x for x in r if not x["accepted"]]
    assert "_f3" in hub.persons and "entryW" not in hub.persons, "gemeinsamer Bereich, nicht je Person"
    v = f3_view(hub)
    k = v["konto"]["joyclub:11"]
    assert sorted(k["personen"]) == ["p:a", "p:b"] and k["typ"] == "Paar"
    assert k["medien"][0] == {"k": "joyclub-1", "art": "bild", "src": "https://x/1.jpg", "at": 1, "personen": ["p:b"]}
    _put(hub, "entryW", ("f3/konto/joyclub:11/medium/joyclub-2", {"art": "bild", "src": "https://x/2.jpg"}, NOW - 4000),
         ("f3/konto/joyclub:11/medium/joyclub-2/personen", [], NOW - 3000))
    m2 = next(m for m in f3_view(hub)["konto"]["joyclub:11"]["medien"] if m["k"] == "joyclub-2")
    assert m2["personen"] == [], "„zeigt niemanden“ bleibt von „nicht angegeben“ unterscheidbar"
    k = f3_view(hub)["konto"]["joyclub:11"]
    assert k["medien"][0]["k"] == "joyclub-1"
    assert k["_ts"]["person/p:b"] == NOW - 4000 and k["_ts"]["medium/joyclub-1/personen"] == NOW - 3000
    e = v["eintrag"]["i:w/p:a"]
    assert e["status"] == "done" and e["medien"] == {"joyclub:11": "person"} and e["_ts"]["status"] == NOW - 2000
    assert e["verlauf"] == [{"at": 1000, "was": "angelegt"}]
    assert v["treffen"]["t:1"]["personen"] == ["p:a"] and v["bezug"]["p:a|p:b"]["art"] == "stamm"
    # jüngerer Stand gewinnt je Element, älterer wird abgelehnt
    r = _put(hub, "entryS", ("f3/eintrag/i:w/p:a/status", "want", NOW - 2500), ("f3/eintrag/i:w/p:a/status", "never", NOW - 100))
    assert [x["accepted"] for x in r] == [False, True]
    # Löschen eines Datensatzes: weg aus der Sicht, ältere Feldänderungen werden abgelehnt
    _put(hub, "entryS", ("f3/bezug/p:a|p:b", DEL, NOW - 50))
    assert "p:a|p:b" not in f3_view(hub)["bezug"]
    r = _put(hub, "entryW", ("f3/bezug/p:a|p:b/text", "x", NOW - 60))
    assert r[0]["accepted"] is False and r[0]["error"] == "Eintrag gelöscht"
    # unbekannte Einheit
    r = _put(hub, "entryW", ("f3/person/p:a/alias", "x", NOW), ("f3/irgendwas/1", True, NOW))
    assert [x["accepted"] for x in r] == [False, False]
    # since: Format 3 kommt für jede eigene Person mit
    items, _seq, _more = hub.since(0, {"entryS"}, ("f3/",))
    assert any(i["unit"] == "f3/konto/joyclub:11" for i in items)


async def test_api(hass: HomeAssistant, hass_client_no_auth) -> None:
    entry, auth = await _setup(hass)
    client = await hass_client_no_auth()
    r = await client.post(f"{API}/sync", headers=auth, json={"person_id": entry.entry_id, "now": NOW, "changes": [
        {"unit": "f3/person/p:a", "ts": NOW - 10, "value": True},
        {"unit": "f3/eintrag/i:w/p:a", "ts": NOW - 10, "value": True},
        {"unit": "f3/eintrag/i:w/p:a/status", "ts": NOW - 10, "value": "want"}]})
    assert all(x["accepted"] for x in (await r.json())["results"])
    d = await (await client.get(f"{API}/f3", headers=auth)).json()
    assert d["format"] == 3 and d["eintrag"]["i:w/p:a"]["status"] == "want" and "p:a" in d["person"]
    assert (await client.get(f"{API}/f3")).status == 401
    info = await (await client.get(f"{API}/info", headers=auth)).json()
    assert "f3_v1" in info["capabilities"]
    # 0.22.2: Webhook-Adresse des Userscripts für JOY+ (nur gekoppelt)
    assert "skript_adresse_v1" in info["capabilities"]
    assert (await client.get(f"{API}/skript_adresse")).status == 401
    r = await client.get(f"{API}/skript_adresse", headers=auth)
    assert r.headers.get("Cache-Control") == "no-store"
    alle = (await r.json())["adressen"]
    assert [x["person_id"] for x in alle] == [entry.entry_id]
    assert re.fullmatch(r"https?://[^#\s]+/api/webhook/[A-Za-z0-9_-]+#[A-Za-z0-9_-]{43}", alle[0]["adresse"]), "Form wie im Skript"
    assert alle[0]["adresse"].endswith("#" + entry.data["key"])
    eine = await (await client.get(f"{API}/skript_adresse", headers=auth, params={"person_id": entry.entry_id})).json()
    assert eine["adresse"] == alle[0]["adresse"] and eine["person_label"] == entry.title
    assert (await client.get(f"{API}/skript_adresse", headers=auth, params={"person_id": "weg"})).status == 422


def test_manual_media_on_person() -> None:
    hub = SyncHub(None)
    r = _put(hub, "e", ("f3/person/p:a", True, NOW - 10),
             ("f3/person/p:a/medium/local-ab12", {"art": "bild", "src": ""}, NOW - 10),
             ("f3/person/p:a/medium/local-ab13/personen", [], NOW - 10))
    assert all(x["accepted"] for x in r)
    m = {x["k"]: x for x in f3_view(hub)["person"]["p:a"]["medien"]}
    assert m["local-ab12"]["art"] == "bild" and m["local-ab13"]["personen"] == []


def test_medium_fingerprints() -> None:
    v = f3.check("f3/konto/joyclub:1/medium/joyclub-5", {"art": "bild", "src": "", "sha": "a" * 64, "dhash": "0f" * 8, "px": 1200, "x": 1})
    assert v == {"art": "bild", "src": "", "sha": "a" * 64, "dhash": "0f" * 8, "px": 1200}
    assert "dhash" not in f3.check("f3/konto/joyclub:1/medium/joyclub-5", {"art": "bild", "dhash": "zz"})


async def test_import_service(hass: HomeAssistant, hass_client_no_auth, tmp_path) -> None:
    import json as _json

    from custom_components.swinger_companion.app_sync import sync_of
    from custom_components.swinger_companion.const import DOMAIN

    entry, _auth = await _setup(hass)
    f = __import__("pathlib").Path(hass.config.path("f3-test.json"))
    f.write_text(_json.dumps({"changes": [
        {"unit": "f3/person/p:a", "ts": NOW - 10, "value": True},
        {"unit": "f3/person/p:a/ich", "ts": NOW - 10, "value": "i:w"},
        {"unit": "f3/eintrag/i:w/p:a", "ts": NOW - 10, "value": True},
        {"unit": "f3/eintrag/i:w/p:a/status", "ts": NOW - 10, "value": "gef"},
        {"unit": "cfg/general/x", "ts": NOW, "value": 1}]}), "utf-8")
    dry = await hass.services.async_call(DOMAIN, "f3_import", {"file": "f3-test.json", "dry_run": True}, blocking=True, return_response=True)
    assert dry["changes"] == 4 and dry["accepted"] == 3 and dry["rejected"] == 1 and dry["dry_run"]
    assert "f3/person/p:a" not in (sync_of(hass).persons.get("_f3") or {})
    res = await hass.services.async_call(DOMAIN, "f3_import", {"file": "f3-test.json"}, blocking=True, return_response=True)
    assert res["accepted"] == 3 and res["errors"][0]["unit"] == "f3/eintrag/i:w/p:a/status"
    assert f3_view(sync_of(hass))["person"]["p:a"]["ich"] == "i:w"
    f.unlink()


def test_scan_fig_einstufung() -> None:
    """0.24: Scan-Zeiten je eigener Person und Plattform, Größe/Gewicht am Konto, Einstufung je eigener Person."""
    assert f3.check("f3/ich/i:w/scan/joyclub", {"beginn": 5, "ende": 9, "von": "Browser", "x": 1}) == {"beginn": 5, "ende": 9, "von": "Browser"}
    assert f3.check("f3/ich/i:w/scan/poppen", {"beginn": 5}) == {"beginn": 5}
    assert f3.check("f3/ich/i:w/scan/poppen", {"beginn": 5, "ende": 6, "stat": {"ignoriert": 3, "vermessen": 2, "inaktiv": True, "x": 1}}) == {
        "beginn": 5, "ende": 6, "stat": {"ignoriert": 3, "whitelist": 0, "vermessen": 2, "inaktiv": True}}
    for bad_stat in ({"ignoriert": -1}, {"whitelist": True}, {"vermessen": "2"}, []):
        with pytest.raises(f3.F3Error):
            f3.check("f3/ich/i:w/scan/poppen", {"beginn": 5, "stat": bad_stat})
    assert f3.check("f3/konto/joyclub:1/fig", {"at": 1, "p": [{"h": 170, "w": 95.25, "g": "w"}, {}], "kb": "Mollig"}) == \
        {"at": 1, "p": [{"h": 170.0, "w": 95.2, "g": "w"}, {}], "kb": "Mollig"}
    assert f3.check("f3/konto/poppen:1/fig", {"at": 1, "p": [{"h": 170, "w": 90, "wmax": 99}]}) == {"at": 1, "p": [{"h": 170.0, "w": 90.0, "wmax": 99.0}]}
    assert f3.check("f3/ich/i:w/moppel/joyclub:1", {"s": 3, "bmi": 46.04, "at": 2}) == {"s": 3, "bmi": 46.0, "at": 2}
    for unit, bad in (("f3/ich/i:w/scan/joyclub", {"ende": 1}), ("f3/ich/i:w/scan/JOY", {"beginn": 1}),
                      ("f3/konto/joyclub:1/fig", {"at": 1, "p": [{"h": 20}]}), ("f3/konto/joyclub:1/fig", {"p": []}),
                      ("f3/ich/i:w/moppel/joyclub:1", {"s": 4, "at": 1}), ("f3/ich/i:w/moppel/joyclub:1", {"s": True, "at": 1})):
        try:
            f3.check(unit, bad)
            raise AssertionError((unit, bad))
        except f3.F3Error:
            pass
    hub = SyncHub(None)
    r = _put(hub, "entryW",
             ("f3/ich/i:w", True, NOW - 5000), ("f3/ich/i:w/scan/joyclub", {"beginn": NOW - 4000, "ende": NOW - 3000}, NOW - 3000),
             ("f3/ich/i:w/moppel/joyclub:7", {"s": 2, "bmi": 41.0, "at": NOW - 3000}, NOW - 3000),
             ("f3/konto/joyclub:7", True, NOW - 5000), ("f3/konto/joyclub:7/fig", {"at": NOW - 3000, "p": [{"h": 165, "w": 112}]}, NOW - 3000))
    assert all(x["accepted"] for x in r), r
    v = f3_view(hub)
    assert v["ich"]["i:w"]["scan"]["joyclub"]["ende"] == NOW - 3000
    assert v["ich"]["i:w"]["moppel"]["joyclub:7"]["s"] == 2
    assert v["konto"]["joyclub:7"]["fig"]["p"][0]["w"] == 112.0


def test_fortsetzen() -> None:
    """0.26.2: Stelle eines abgebrochenen Scans je eigener Person, Plattform und Lauf (alle Geräte)."""
    w = {"at": 5, "s": {"sig": "[]", "si": 3, "page": 2}}
    assert f3.check("f3/ich/i:w/fortsetzen/xhamster/oscan", w) == w
    assert f3.check("f3/ich/i:w/fortsetzen/poppen/suche", None) is None
    for bad in ({"s": {}}, {"at": 5}, {"at": 5, "s": "x"}, {"at": 5, "s": {"x": "y" * 5000}}):
        with pytest.raises(f3.F3Error):
            f3.check("f3/ich/i:w/fortsetzen/poppen/suche", bad)
    with pytest.raises(f3.F3Error):
        f3.check("f3/ich/i:w/fortsetzen/poppen/Suche1", w)
    v = f3.view({"f3/ich/i:w": {"v": True, "ts": 1}, "f3/ich/i:w/fortsetzen/xhamster/oscan": {"v": w, "ts": 2}})
    assert v["ich"]["i:w"]["fortsetzen"] == {"xhamster": {"oscan": w}}


def test_scan_geraet_puls() -> None:
    """0.26.2: Sperre über alle Geräte – Gerät und Puls im Scan-Stand."""
    assert f3.check("f3/ich/i:w/scan/xhamster", {"beginn": 5, "von": "Browser", "geraet": "abc123", "puls": 9}) == {"beginn": 5, "von": "Browser", "geraet": "abc123", "puls": 9}
    with pytest.raises(f3.F3Error):
        f3.check("f3/ich/i:w/scan/xhamster", {"beginn": 5, "puls": "x"})


def test_scan_fortschritt() -> None:
    """0.26.2: Fortschritt des laufenden Scans für andere Geräte."""
    fs = {"text": "Blockieren: male 64", "anteil": 0.25, "zahlen": [["Mitglieder gelesen", 120], ["Blockiert", 7]], "at": 9}
    assert f3.check("f3/ich/i:w/scan/xhamster", {"beginn": 5, "fortschritt": fs})["fortschritt"] == fs
    for bad in ({"anteil": 2}, {"zahlen": [["x", -1]]}, {"zahlen": [["x", 1]] * 13}, {"text": "y" * 201}):
        with pytest.raises(f3.F3Error):
            f3.check("f3/ich/i:w/scan/xhamster", {"beginn": 5, "fortschritt": bad})


def test_scan_uebernommen() -> None:
    """0.26.2: hat ein anderes Gerät den Scan übernommen (jüngerer Beginn), lehnt HA den Stand des alten Geräts ab."""
    alt = {"beginn": 100, "geraet": "a", "puls": 200}
    neu = {"beginn": 300, "geraet": "b", "puls": 300}
    assert f3.scan_uebernommen("f3/ich/i:w/scan/xhamster", alt, neu)
    assert not f3.scan_uebernommen("f3/ich/i:w/scan/xhamster", neu, alt)
    assert not f3.scan_uebernommen("f3/ich/i:w/scan/xhamster", {"beginn": 100, "geraet": "b", "puls": 400}, neu)
    assert not f3.scan_uebernommen("f3/ich/i:w/scan/xhamster", {"beginn": 100}, neu)
    assert not f3.scan_uebernommen("f3/ich/i:w/fortsetzen/xhamster/oscan", alt, neu)


def test_konto_aktiv() -> None:
    """0.26.4: zuletzt gesehen und erstes Bild eines Kontos (EroNity-Quallen auf allen Geräten)."""
    assert f3.check("f3/konto/eronity:1/aktiv", {"at": 5, "inaktiv": True, "ll": "vor über zwei Monaten zuletzt gesehen.", "bild": "/content/a/b.jpg", "x": 1}) == \
        {"at": 5, "inaktiv": True, "ll": "vor über zwei Monaten zuletzt gesehen.", "bild": "/content/a/b.jpg"}
    assert f3.check("f3/konto/eronity:1/aktiv", {"at": 5, "inaktiv": False}) == {"at": 5, "inaktiv": False}
    for bad in ({"inaktiv": True}, {"at": 5}, {"at": 5, "inaktiv": 1}, {"at": 5, "inaktiv": False, "bild": "javascript:x"}):
        with pytest.raises(f3.F3Error):
            f3.check("f3/konto/eronity:1/aktiv", bad)


def test_person_angaben() -> None:
    """0.26.4: von Hand nachgetragene Angaben je eigenem Ich (Quelle „Swinger Companion“)."""
    assert f3.check("f3/eintrag/i:w/p:a/angaben", {"at": 5, "geb": 1978, "h": 165, "w": 98.25, "kb": "mollig", "g": "w", "ort": "Aachen", "x": 1}) == \
        {"at": 5, "geb": 1978, "h": 165.0, "w": 98.2, "kb": "mollig", "g": "w", "ort": "Aachen"}
    assert f3.check("f3/eintrag/i:w/p:a/angaben", {"at": 5, "w": None, "g": ""}) == {"at": 5}
    for bad in ({"geb": 1978}, {"at": 5, "h": 20}, {"at": 5, "geb": True}, {"at": 5, "g": "x"}):
        with pytest.raises(f3.F3Error):
            f3.check("f3/eintrag/i:w/p:a/angaben", bad)


def test_view_cached_per_seq() -> None:
    """0.27.1: die Ansicht wird je Stand einmal gebaut (vorher bei jedem Aufruf – Hauptprozess bei 100 % CPU)."""
    hub = SyncHub(None)
    _put(hub, "entryC", ("f3/person/p:c", True, NOW - 5000), ("f3/person/p:c/ext", {"kurz": "C"}, NOW - 5000))
    a = f3_view(hub)
    assert f3_view(hub) is a, "gleicher Stand → dieselbe Ansicht"
    _put(hub, "entryC", ("f3/person/p:d", True, NOW - 4000))
    b = f3_view(hub)
    assert b is not a and "p:d" in b["person"], "neuer Stand → neu gebaut"


def test_index_matches_view() -> None:
    """0.27.4: the view kept up to date per changed record equals the view built from scratch, after every change."""
    import random

    rnd = random.Random(7)
    pool = ["f3/ich/i:a", "f3/ich/i:a/konten", "f3/ich/i:a/scan/joyclub", "f3/treffen/t:1", "f3/treffen/t:1/person/p:a",
            "f3/treffen/t:1/datum", "f3/treffen/t:1/ich", "f3/bezug/p:a|p:b", "f3/bezug/p:a|p:b/art", "f3/party/joyclub:9",
            "f3/party/joyclub:9/konto/joyclub:1", "quatsch"]
    for p in "abc":
        pool += [f"f3/person/p:{p}", f"f3/person/p:{p}/ext", f"f3/person/p:{p}/medium/m1", f"f3/person/p:{p}/medium/m1/personen",
                 f"f3/eintrag/i:a/p:{p}", f"f3/eintrag/i:a/p:{p}/status", f"f3/eintrag/i:a/p:{p}/verlauf/100",
                 f"f3/eintrag/i:a/p:{p}/verlauf/50"]
    for k in range(4):
        pool += [f"f3/konto/joyclub:{k}", f"f3/konto/joyclub:{k}/nick", f"f3/konto/joyclub:{k}/person/p:a",
                 f"f3/konto/joyclub:{k}/stand/200", f"f3/konto/joyclub:{k}/stand/100", f"f3/konto/joyclub:{k}/medium/m2"]

    def val(u: str):
        p = f3.parse(u)
        if p and not p[2]:
            return rnd.choice([True, True, False])
        if u.endswith("/konten"):
            return rnd.choice([["joyclub:0"], ["joyclub:1", "joyclub:2"], []])
        return rnd.choice([{"a": rnd.randint(0, 3)}, "x", ["p:a"], None])

    units: dict = {}
    idx = f3.Index(units)
    for step in range(1500):
        dirty = set()
        for _ in range(rnd.randint(0, 4)):
            u = rnd.choice(pool)
            r = rnd.random()
            if r < 0.1:
                units.pop(u, None)
            elif r < 0.25:
                units[u] = {"ts": step, "by": "t", "del": True}
            else:
                units[u] = {"ts": step, "by": "t", "v": val(u)}
            dirty.add(u)
        assert idx.anwenden(dirty)
        assert idx.out == f3.view(units), step
    units["f3/person/p:zz"] = {"ts": 1, "by": "t", "v": True}   # changed without a mark: must be noticed
    assert not idx.anwenden(set())


def test_fickliste_rev_ignores_foreign_accounts() -> None:
    """0.27.4: readings of accounts that belong to nobody do not rebuild the lists; a list entry does."""
    from custom_components.swinger_companion.app_sync import f3_rev

    hub = SyncHub(None)
    _put(hub, "entryC", ("f3/konto/joyclub:777", True, NOW - 5000), ("f3/konto/joyclub:777/nick", "X", NOW - 5000))
    a = f3_rev(hub)
    _put(hub, "entryC", ("f3/konto/joyclub:777/stand/1", {"at": 1}, NOW - 4000))
    assert f3_rev(hub) == a
    _put(hub, "entryC", ("f3/person/p:q", True, NOW - 3000))
    assert f3_rev(hub) != a


def test_since_from_log_equals_full_pass(monkeypatch) -> None:
    """0.27.5: answers taken from the log of the last changes are the same as those from a pass over all units."""
    import random

    import custom_components.swinger_companion.app_sync as sy

    monkeypatch.setattr(sy, "SINCE_LOG", 40)   # small, so the log runs over and the full pass is used as well
    rnd = random.Random(3)
    hub = SyncHub(None)
    units = [f"f3/person/p:s{i}" for i in range(12)] + [f"f3/person/p:s{i}/kommentar" for i in range(12)]

    def full(seq, pids, prefixes):
        ref = SyncHub(None)
        ref.persons, ref.seq = hub.persons, hub.seq
        try:
            return ref.since(seq, pids, prefixes, limit=7)
        finally:
            ref.persons = {}

    t = NOW - 500000
    used = {"log": 0, "full": 0}
    for step in range(600):
        for _ in range(rnd.randint(0, 3)):
            u = rnd.choice(units)
            t += 1
            ch = {"unit": u, "ts": t, "deleted": True} if rnd.random() < 0.15 else {"unit": u, "ts": t, "value": True if u.count("/") == 2 else f"k{step}"}
            hub.put(rnd.choice(["entryA", "entryB"]), [ch], "t")
        if rnd.random() < 0.02:
            hub.persons.get(f3.F3_PID, {}).pop(rnd.choice(units), None)   # a unit removed (clean-up)
        seq = max(0, hub.seq - rnd.choice([0, 0, 1, 2, 5, 30, 100, 10 ** 6]))
        pids = rnd.choice([None, {"entryA"}, {"entryB"}])
        prefixes = rnd.choice([(), ("f3/",), ("f3/person/p:s1",), ("cfg/",)])
        used["log" if hub._log_for is hub.persons and seq >= hub._log_from else "full"] += 1
        assert hub.since(seq, pids, prefixes, limit=7) == full(seq, pids, prefixes), step
    assert used["log"] > 100 and used["full"] > 20, used
    assert hub.since(hub.seq) == ([], hub.seq, False)
    assert hub.since(hub.seq + 5) == ([], hub.seq + 5, False)
