"""0.28: own login on poppen.de, xHamster and eroNity: unread counters and posts on the own wall."""

import json
from unittest.mock import AsyncMock, patch

import aiohttp
import pytest
from homeassistant import config_entries
from homeassistant.config_entries import ConfigSubentry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr

from custom_components.swinger_companion import seiten as web
from custom_components.swinger_companion.const import DOMAIN, SUBENTRY_ACCOUNT
from custom_components.swinger_companion.joy.api import JoyclubClient, JoyclubError

from .test_integration import _entry

POP, XH, ERO = "https://www.poppen.de", "https://xhamster.com", "https://www.eronity.com"
SESSION = POP + "/v2-api/user/session/info?_version=2"
COUNTER = POP + "/v2-api/global/counter?_version=2"
ADD = POP + "/v2-api/statusupdate/add?_version=2"
COOKIES = {"poppen": {"session_id": "s1", "remember_me": "r1"}, "xhamster": {"_id": "a", "UID": "9"},
           "eronity": {"coo_srnm": "TestNick", "coo_srpss19": "h"}}
ERO_PAGE = ('<div class="head1"><div class="infobox_message"><a href="messages.php">3 neue Nachrichten</a></div></div>'
            '<form name="twitter" id="twitter" method="post" action="doing.php"><input name="job" value="newtwitter">'
            '<input name="csrf_token" type="hidden" value="tok" /></form>')


def _xh_page(ini):
    return "<script>window.initials=" + json.dumps(ini) + ";</script>"


XH_PAGE = _xh_page({"userId": 123, "pagesPostComponent": {"breadCrumbs": [{"name": "TestNick"}]}})


def _pop_ok(m, uid=123, inbox=4):
    m.get(SESSION, json={"code": 0, "data": {"account": {"uid": uid, "nickname": "TestNick"}}})
    m.get(COUNTER, json={"code": 0, "data": {"inbox": inbox, "chat": 1, "friend_request": 2, "zendesk": 7}})


def _device(hass, entry, sub):
    ident = (DOMAIN, f"{entry.entry_id}_{sub.subentry_id}")
    return next(d for d in dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id) if ident in d.identifiers)


async def _konto(hass, platform, cookies=True, extra=None):
    entry = await _entry(hass)
    data = {"platform": platform, "nick": "TestNick", "uid": "123" if platform != "eronity" else ""} | (extra or {})
    if cookies and platform in COOKIES:
        data["web_cookies"] = COOKIES[platform]
    hass.config_entries.async_add_subentry(entry, ConfigSubentry(data=data, subentry_type=SUBENTRY_ACCOUNT,
                                                                 title=f"TestNick@{platform}", unique_id=f"{platform}:123"))
    await hass.async_block_till_done(wait_background_tasks=True)
    entry = hass.config_entries.async_get_entry(entry.entry_id)
    sub = next(s for s in entry.subentries.values() if s.unique_id == f"{platform}:123")
    dev = _device(hass, entry, sub)
    return entry, sub, dev


def _bodies(mock, url):
    return [c[2] for c in mock.mock_calls if c[0] == "POST" and str(c[1]) == url]


def test_parse_cookies() -> None:
    want = {"session_id": "s=1", "remember_me": "r"}
    assert web.parse_cookies(json.dumps([{"name": k, "value": v} for k, v in want.items()])) == want
    assert web.parse_cookies(json.dumps(want)) == want
    assert web.parse_cookies("Cookie: session_id=s=1; remember_me=r") == want
    assert web.parse_cookies("# Netscape\n#HttpOnly_.poppen.de\tTRUE\t/\tTRUE\t0\tsession_id\ts=1\n.poppen.de\tTRUE\t/\tTRUE\t0\tremember_me\tr") == want
    assert web.parse_cookies("") == {}


def test_everything_can_be_pasted() -> None:
    own = {"session_id": "s", "remember_me": "r"}
    rows = [("session_id", "s", ".poppen.de"), ("_ga", "x", ".poppen.de"), ("remember_me", "r", "www.poppen.de"),
            ("session_id", "foreign", ".example.com"), ("remember_me", "foreign", "notpoppen.de")]
    for text in (json.dumps([{"name": n, "value": v, "domain": d, "httpOnly": True} for n, v, d in rows]),
                 "\n".join(f"{n}\t{v}\t{d}\t/\tSession\t10" for n, v, d in rows),
                 "\n".join(f"{d}\tTRUE\t/\tTRUE\t0\t{n}\t{v}" for n, v, d in rows),
                 "Cookie: _ga=x; session_id=s; remember_me=r"):
        assert web.PoppenClient.from_text(text) == own
    assert not web.EronityClient.complete(web.EronityClient.from_text(json.dumps(own)))


def test_title() -> None:
    assert web.title_from("\n Hallo \nWelt", 50) == "Hallo"
    t = web.title_from("wort " * 30, 50)
    assert len(t) <= 50 and t.endswith("wort…")


async def test_poppen_counts_and_post(hass: HomeAssistant, aioclient_mock) -> None:
    _pop_ok(aioclient_mock)
    aioclient_mock.post(ADD, json={"code": 0, "data": {"feed_id": 1}})
    _, _, dev = await _konto(hass, "poppen")
    st = next(s for s in hass.states.async_all("sensor") if s.attributes.get("quelle") == "pull")
    assert st.state == "5" and st.attributes["friend_request"] == 2
    wall = hass.states.async_all("notify")
    assert len(wall) == 1
    r = await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": " Hallo\nWelt "}, blocking=True, return_response=True)
    assert r == {"results": [{"account": "TestNick@poppen", "ok": True, "error": None, "image": False}]}
    assert _bodies(aioclient_mock, ADD) == [{"content": "Hallo\nWelt"}]
    await hass.services.async_call("notify", "send_message", {"entity_id": wall[0].entity_id, "message": "Zwei"}, blocking=True)
    assert _bodies(aioclient_mock, ADD)[1:] == [{"content": "Zwei"}]


async def test_poppen_rejected_is_an_error_and_not_repeated(hass: HomeAssistant, aioclient_mock) -> None:
    _pop_ok(aioclient_mock)
    aioclient_mock.post(ADD, json={"code": 21505, "message": "Zu oft"})
    _, _, dev = await _konto(hass, "poppen")
    with pytest.raises(HomeAssistantError, match="Zu oft"):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "x"}, blocking=True)
    assert len(_bodies(aioclient_mock, ADD)) == 1


async def test_lost_connection_is_unclear_and_not_repeated(hass: HomeAssistant, aioclient_mock) -> None:
    _pop_ok(aioclient_mock)
    aioclient_mock.post(ADD, exc=aiohttp.ServerDisconnectedError())
    _, _, dev = await _konto(hass, "poppen")
    r = await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "x"}, blocking=True, return_response=True)
    assert not r["results"][0]["ok"] and "kann trotzdem online sein" in r["results"][0]["error"]
    assert len(_bodies(aioclient_mock, ADD)) == 1


async def test_foreign_session_posts_nothing(hass: HomeAssistant, aioclient_mock) -> None:
    _pop_ok(aioclient_mock, uid=999)
    aioclient_mock.post(ADD, json={"code": 0, "data": {}})
    _, _, dev = await _konto(hass, "poppen")
    with pytest.raises(HomeAssistantError, match="anderen Konto"):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "x"}, blocking=True)
    assert _bodies(aioclient_mock, ADD) == []


async def test_ended_session_is_a_login_problem(hass: HomeAssistant, aioclient_mock) -> None:
    aioclient_mock.get(SESSION, json={"code": 0, "data": {"account": None}})
    await _konto(hass, "poppen")
    assert [s.state for s in hass.states.async_all("binary_sensor")] == ["on"]


async def test_xhamster(hass: HomeAssistant, aioclient_mock) -> None:
    aioclient_mock.get(XH + "/api/front/notifications/get-counters", json={"messages": 6, "friends": 1})
    aioclient_mock.get(XH + "/upload/post", text=XH_PAGE)
    aioclient_mock.post(XH + "/x-api", json=[{"responseData": {}, "extras": {"result": True}}])
    _, _, dev = await _konto(hass, "xhamster")
    assert next(s for s in hass.states.async_all("sensor") if s.attributes.get("quelle") == "pull").state == "6"
    await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Erste <Zeile>\nzwei\n\nAbsatz"}, blocking=True)
    op = json.loads(_bodies(aioclient_mock, XH + "/x-api")[0])[0]
    assert op["name"] == "blogpostModelSync"
    model = op["requestData"]["model"]
    assert model["title"] == "Erste <Zeile>" and model["fullText"] == "Erste <Zeile>\nzwei\n\nAbsatz" and model["visibility"] == 3
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "x", "title": "ab"}, blocking=True)


@pytest.mark.parametrize(("answer", "text"), [
    ([{"extras": {"error": [{"field": "title", "message": "Bad word"}]}}], "Bad word"),
    ([{"extras": {"code": "400", "errorMessage": "captcha required"}}], "Captcha"),
    ([{"extras": {}}], "kann trotzdem online sein"),
])
async def test_xhamster_errors(hass: HomeAssistant, aioclient_mock, answer, text) -> None:
    aioclient_mock.get(XH + "/api/front/notifications/get-counters", json={"messages": 0})
    aioclient_mock.get(XH + "/upload/post", text=XH_PAGE)
    aioclient_mock.post(XH + "/x-api", json=answer)
    _, _, dev = await _konto(hass, "xhamster")
    with pytest.raises(HomeAssistantError, match=text):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Hallo"}, blocking=True)
    assert len(_bodies(aioclient_mock, XH + "/x-api")) == 1


async def test_eronity(hass: HomeAssistant, aioclient_mock) -> None:
    aioclient_mock.get(ERO + "/start.php", text=ERO_PAGE)
    aioclient_mock.post(ERO + "/doing.php", text="<div>Hallo &amp; Welt</div>")
    _, _, dev = await _konto(hass, "eronity")
    assert next(s for s in hass.states.async_all("sensor") if s.attributes.get("quelle") == "pull").state == "3"
    await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Hallo & Welt"}, blocking=True)
    assert _bodies(aioclient_mock, ERO + "/doing.php") == [{"job": "newtwitter", "csrf_token": "tok", "twitter": "Hallo & Welt"}]
    with pytest.raises(HomeAssistantError, match="kann trotzdem online sein"):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Etwas anderes"}, blocking=True)
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "x" * 161}, blocking=True)


async def test_joyclub_push_account_logs_in_for_the_post(hass: HomeAssistant) -> None:
    _, _, dev = await _konto(hass, "joyclub", extra={"ssoautoid": "x"})
    graph = AsyncMock(return_value={"statusMessage": {"create": {"__typename": "StatusMessageCreateResult"}}})
    with patch.object(JoyclubClient, "login", AsyncMock()) as login, patch.object(JoyclubClient, "graph", graph):
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Hi", "visibility": "friends"}, blocking=True)
        assert login.await_count == 1
        assert graph.await_args.args[2]["input"] == {"visibility": "FRIENDS", "content": "Hi", "upload": None, "directUpload": None}
        graph.return_value = {"statusMessage": {"create": {"__typename": "StatusMessageDuplicateContentError"}}}
        with pytest.raises(HomeAssistantError, match="schon gepostet"):
            await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Hi"}, blocking=True)
        graph.side_effect = JoyclubError("POST https://apiv2: gone")
        with pytest.raises(HomeAssistantError, match="kann trotzdem online sein"):
            await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "Hi"}, blocking=True)


async def test_nothing_is_posted_when_one_account_cannot(hass: HomeAssistant, aioclient_mock) -> None:
    _pop_ok(aioclient_mock)
    aioclient_mock.post(ADD, json={"code": 0, "data": {}})
    _, _, dev = await _konto(hass, "poppen")
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    hass.config_entries.async_add_subentry(entry, ConfigSubentry(data={"platform": "xhamster", "nick": "B", "uid": "5"},
                                                                 subentry_type=SUBENTRY_ACCOUNT, title="B@xHamster", unique_id="xhamster:5"))
    await hass.async_block_till_done(wait_background_tasks=True)
    b = next(s for s in entry.subentries.values() if s.unique_id == "xhamster:5")
    dev_b = _device(hass, entry, b)
    with pytest.raises(ServiceValidationError):  # B has no login
        await hass.services.async_call(DOMAIN, "post", {"device_id": [dev.id, dev_b.id], "message": "x"}, blocking=True)
    with pytest.raises(ServiceValidationError):  # poppen has no "friends only"
        await hass.services.async_call(DOMAIN, "post", {"device_id": dev.id, "message": "x", "visibility": "friends"}, blocking=True)
    assert _bodies(aioclient_mock, ADD) == []


async def test_reconfigure_checks_the_cookies(hass: HomeAssistant, aioclient_mock) -> None:
    entry, sub, _ = await _konto(hass, "xhamster", cookies=False)

    async def start():
        return await hass.config_entries.subentries.async_init((entry.entry_id, SUBENTRY_ACCOUNT), context={
            "source": config_entries.SOURCE_RECONFIGURE, "subentry_id": sub.subentry_id})

    r = await start()
    assert r["type"] == "form"
    conf = hass.config_entries.subentries.async_configure
    r = await conf(r["flow_id"], {"cookies": "_id=a", "clubmail_minutes": 20})
    assert r["errors"] == {"cookies": "no_web_cookie"} and r["step_id"] == "web"
    assert r["description_placeholders"]["gefunden"] == "_id" and r["description_placeholders"]["seite"] == "xHamster"
    aioclient_mock.get(XH + "/upload/post", text="<html>login</html>")
    r = await conf(r["flow_id"], {"cookies": "_id=a; UID=9", "clubmail_minutes": 20})
    assert r["errors"] == {"base": "invalid_auth"}
    aioclient_mock.clear_requests()
    aioclient_mock.get(XH + "/upload/post", text=XH_PAGE.replace("123", "777"))
    r = await conf(r["flow_id"], {"cookies": "_id=a; UID=9", "clubmail_minutes": 20})
    assert r["errors"] == {"base": "wrong_account"}
    aioclient_mock.clear_requests()
    aioclient_mock.get(XH + "/upload/post", text=XH_PAGE)
    aioclient_mock.get(XH + "/api/front/notifications/get-counters", json={"messages": 1})
    r = await conf(r["flow_id"], {"cookies": "_id=a; UID=9; other=1", "clubmail_minutes": 20})
    assert r["type"] == "abort" and r["reason"] == "reconfigure_successful"
    await hass.async_block_till_done(wait_background_tasks=True)
    saved = hass.config_entries.async_get_entry(entry.entry_id).subentries[sub.subentry_id].data
    assert set(saved["web_cookies"]) == {"_id", "UID"} and saved["clubmail_minutes"] == 20
    assert len(hass.states.async_all("notify")) == 1
    r = await start()
    await conf(r["flow_id"], {"clubmail_minutes": 20, "remove_cookies": True})
    await hass.async_block_till_done(wait_background_tasks=True)
    assert "web_cookies" not in hass.config_entries.async_get_entry(entry.entry_id).subentries[sub.subentry_id].data


async def test_joyclub_picture(hass: HomeAssistant, aioclient_mock, tmp_path) -> None:
    from custom_components.swinger_companion.joy import api
    _, _, dev = await _konto(hass, "joyclub", extra={"ssoautoid": "x"})
    pic = tmp_path / "karte.jpg"
    pic.write_bytes(b"\xff\xd8\xff" + b"0" * 20)
    hass.config.allowlist_external_dirs = {str(tmp_path)}
    store = "https://images.example/slot?sig=a%2Fb"
    aioclient_mock.post(api.GRAPH, json={"data": {
        "statusMessage": {"create": {"__typename": "StatusMessageCreateResult"}},
        "imageRegistry": {"initialUploadSlot": {"createForList": {"__typename": "X", "imageUploadSlotList": [
            {"imageId": "i1", "fileName": "karte.jpg", "presignedUploadUrl": store}]}}}}})
    aioclient_mock.put(store, text="")
    call = {"device_id": dev.id, "message": "Hi", "image": str(pic)}
    with patch.object(JoyclubClient, "login", AsyncMock()), patch.object(JoyclubClient, "_api_token", AsyncMock(return_value="t")):
        r = await hass.services.async_call(DOMAIN, "post", call, blocking=True, return_response=True)
        assert r["results"][0]["ok"] and r["results"][0]["image"]
        slot, post = (json.loads(b)["variables"]["input"] for b in _bodies(aioclient_mock, api.GRAPH))
        assert slot == ["karte.jpg"]
        assert post == {"visibility": "ALL", "content": "Hi", "upload": None, "directUpload": {"uploadedImageId": "i1", "isFsk18": False}}
        puts = [c for c in aioclient_mock.mock_calls if c[0] == "PUT"]
        assert len(puts) == 1 and puts[0][2] == pic.read_bytes() and puts[0][3]["Content-Type"] == "image/jpeg"
        assert "Authorization" not in puts[0][3]
        # friends only: the file goes along with the post
        await hass.services.async_call(DOMAIN, "post", {**call, "visibility": "friends"}, blocking=True)
        fields = {f[0]["name"]: f[2] for f in _bodies(aioclient_mock, api.GRAPH)[2]._fields}
        assert json.loads(fields["operations"])["variables"]["input"]["upload"] == {"image": None, "isFsk18": False}
        assert json.loads(fields["map"]) == {"1": ["variables.input.upload.image"]} and fields["1"] == pic.read_bytes()
        for bad in (str(tmp_path / "fehlt.jpg"), "/etc/passwd"):
            with pytest.raises(ServiceValidationError):
                await hass.services.async_call(DOMAIN, "post", {**call, "image": bad}, blocking=True)
        # a picture that does not arrive: no post
        aioclient_mock.clear_requests()
        aioclient_mock.post(api.GRAPH, json={"data": {"imageRegistry": {"initialUploadSlot": {"createForList": {"__typename": "TooMany"}}}}})
        with pytest.raises(HomeAssistantError, match="TooMany"):
            await hass.services.async_call(DOMAIN, "post", call, blocking=True)
    assert len(_bodies(aioclient_mock, api.GRAPH)) == 1


async def test_poppen_picture(hass: HomeAssistant, aioclient_mock, tmp_path) -> None:
    _pop_ok(aioclient_mock)
    up, note = POP + "/v2-api/upload/user/image?_version=2", POP + "/v2-api/user/image/settings?_version=2"
    aioclient_mock.post(up, json={"code": 0, "data": {"id": 77}})
    aioclient_mock.post(note, json={"code": 0, "data": {}})
    _, _, dev = await _konto(hass, "poppen")
    pic = tmp_path / "karte.jpg"
    pic.write_bytes(b"\xff\xd8\xff" + b"0" * 20)
    hass.config.allowlist_external_dirs = {str(tmp_path)}
    call = {"device_id": dev.id, "message": "Hi", "image": str(pic)}
    r = await hass.services.async_call(DOMAIN, "post", call, blocking=True, return_response=True)
    assert r["results"][0]["ok"] and r["results"][0]["image"]
    assert {f[0]["name"]: f[2] for f in _bodies(aioclient_mock, up)[0]._fields} == {"private": "0", "image": pic.read_bytes()}
    assert _bodies(aioclient_mock, note) == [{"id": 77, "operate": "edit_comment", "comment": "Hi"}]
    assert _bodies(aioclient_mock, ADD) == []
    aioclient_mock.clear_requests()
    _pop_ok(aioclient_mock)
    aioclient_mock.post(up, json={"code": 0, "data": {"id": 78}})
    aioclient_mock.post(note, json={"code": 1, "message": "nein"})
    with pytest.raises(HomeAssistantError, match="Foto ist online, aber ohne den Text"):
        await hass.services.async_call(DOMAIN, "post", call, blocking=True)


@pytest.mark.parametrize("domain", ["; Domain=.poppen.de", ""])
async def test_renewed_cookies_are_used_and_kept(hass: HomeAssistant, domain) -> None:
    """Against a real cookie jar: the site renews its cookie, the new one is sent and survives a restart."""
    from http.cookies import SimpleCookie

    from yarl import URL

    from custom_components.swinger_companion.konto import Konto

    async with aiohttp.ClientSession(cookie_jar=aiohttp.CookieJar()) as session:
        client = web.PoppenClient(session, COOKIES["poppen"])
        assert client.cookies() == COOKIES["poppen"]
        renewed = SimpleCookie()
        renewed.load(f"remember_me=neu; Path=/; Max-Age=999{domain}")
        session.cookie_jar.update_cookies(renewed, URL(POP + "/v2-api/global/counter"))
        assert client.cookies() == {"session_id": "s1", "remember_me": "neu"}

        entry = await _entry(hass)
        sub = ConfigSubentry(data={"platform": "poppen", "nick": "TestNick", "uid": "123", "web_cookies": COOKIES["poppen"]},
                             subentry_type=SUBENTRY_ACCOUNT, title="T", unique_id="x")
        k = Konto(hass, entry, sub, None, dict)
        k.web = client
        k._web_cookies_merken()
        stored = json.loads(json.dumps(k.as_dict()))

    async def started(options):
        again = Konto(hass, entry, ConfigSubentry(data={**sub.data, **options}, subentry_type=SUBENTRY_ACCOUNT, title="T", unique_id="x"), stored, dict)
        with patch.object(web.PoppenClient, "counts", AsyncMock(return_value={"inbox": 0})):
            await again.async_pull_start()
        found = again.web.cookies()
        await again.async_pull_stop()
        return found

    assert (await started({}))["remember_me"] == "neu"
    # newly entered cookies win over renewed old ones
    assert (await started({"web_cookies": {"session_id": "s2", "remember_me": "r2"}})) == {"session_id": "s2", "remember_me": "r2"}


def test_xhamster_without_emoji() -> None:
    assert web.without_emoji("Frohes Fest. 🎄\n\nBis 2027! 🥂🎆") == "Frohes Fest.\n\nBis 2027!"
    assert web.without_emoji("Wir ❤️ Euch 👩‍❤️‍👨 sehr – schön für 5 €") == "Wir ❤ Euch ❤ sehr – schön für 5 €"
    assert web.without_emoji("🎆🎆") == ""
