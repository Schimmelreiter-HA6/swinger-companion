"""0.28: poppen.de, xHamster and eroNity with the account's own session: unread counters and posts on the own wall.

The session comes from the login cookies the user exports from his browser (like the SSOAUTOID cookie of JOYclub). There is
no login with a password: poppen.de and xHamster protect theirs with a captcha, and this client does not try to pass one.
A post is sent exactly once; no answer is an error, never a reason to send again.
"""

from __future__ import annotations

import asyncio
import html
import json
import re
import uuid
from http.cookies import SimpleCookie
from typing import Any
from urllib.parse import unquote

import aiohttp
from yarl import URL

from .const import POST_ALL, POST_FRIENDS

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36"

Image = tuple[str, bytes, str]  # file name, content, type


class WebError(Exception):
    """Site not reachable or an unexpected answer."""


class WebAuthError(WebError):
    """The site no longer accepts the login cookies."""


class WebUnclearError(WebError):
    """The post was sent, but no usable answer came back: it may be online."""


def parse_cookies(text: str, site: str = "") -> dict[str, str]:
    """All cookies in what the user pastes, whatever it is: JSON export of a cookie editor, {"name": "value"}, cookies.txt,
    a Cookie header or the table copied from the developer tools. With site ("poppen.de") cookies of other sites are left
    out, so an export of the whole browser works too."""
    text = (text or "").strip().lstrip("\ufeff")
    out: dict[str, str] = {}

    def add(name: Any, value: Any, domain: Any = "") -> None:
        host = str(domain or "").removeprefix("#HttpOnly_").lstrip(".").lower()
        if site and host and host != site and not host.endswith("." + site):
            return
        if name and isinstance(value, str) and value:
            out[str(name)] = value

    try:
        data = json.loads(text)
    except ValueError:
        data = None
    if isinstance(data, dict):
        if isinstance(data.get("cookies"), list):
            data = data["cookies"]
        elif "name" in data and "value" in data:
            data = [data]
        else:
            for k, v in data.items():
                add(k, v)
            return out
    if isinstance(data, list):
        for c in data:
            if isinstance(c, dict):
                add(c.get("name"), c.get("value"), c.get("domain") or c.get("host"))
        return out
    for line in text.splitlines():
        parts = line.strip().split("\t")
        if len(parts) >= 7 and parts[1].upper() in ("TRUE", "FALSE"):  # cookies.txt: domain flag path secure expiry name value
            add(parts[5], parts[6], parts[0])
        elif len(parts) >= 3:  # developer tools: name value domain path …
            add(parts[0], parts[1], parts[2])
    if out:
        return out
    for part in re.sub(r"^cookie:\s*", "", text, flags=re.I).replace("\n", ";").split(";"):
        name, sep, value = part.strip().partition("=")
        if sep and re.fullmatch(r"[\w.\-]+", name):
            add(name, value.strip())
    return out


def title_from(message: str, limit: int) -> str:
    """First line of the text, cut at a word."""
    line = next((x.strip() for x in message.splitlines() if x.strip()), "")
    if len(line) <= limit:
        return line
    cut = line[: limit - 1]
    return (cut.rsplit(" ", 1)[0] if " " in cut[limit // 2:] else cut).rstrip(" ,;:-–") + "…"


def without_emoji(text: str) -> str:
    """Leave out characters beyond U+FFFF (emoji) and what joins them; xHamster stores a question mark for each."""
    text = re.sub("[\U00010000-\U0010ffff\ufe0e\ufe0f\u200d\u20e3]+", "", text)
    return "\n".join(re.sub(r"[ \t]{2,}", " ", line).strip() for line in text.split("\n")).strip()


class WebClient:
    """One account of one site."""

    base = ""
    keep: tuple[str, ...] = ()       # cookies that are stored and sent
    needed: tuple[tuple[str, ...], ...] = ()  # of each group at least one has to be there
    max_text: int | None = None
    max_title: int | None = None     # None: the site knows no titles
    visibilities: tuple[str, ...] = (POST_ALL,)
    images = False

    def __init__(self, session: aiohttp.ClientSession, cookies: dict[str, str]) -> None:
        self._session = session
        self._lock = asyncio.Lock()
        self.uid = ""
        self.nick = ""
        # With the domain of the site: a cookie the site renews replaces the entered one. Without it both would stay in the
        # jar and the old one would be sent.
        entered = SimpleCookie()
        for name, value in self.pick(cookies).items():
            entered[name] = value
            entered[name]["domain"] = self.site()
            entered[name]["path"] = "/"
        session.cookie_jar.update_cookies(entered, URL(self.base + "/"))

    @classmethod
    def site(cls) -> str:
        return cls.base.split("//")[1].removeprefix("www.")

    @classmethod
    def from_text(cls, text: str) -> dict[str, str]:
        """The cookies of this site that matter, out of everything that was pasted."""
        return cls.pick(parse_cookies(text, cls.site()))

    @classmethod
    def pick(cls, cookies: dict[str, str]) -> dict[str, str]:
        return {k: v for k, v in cookies.items() if k in cls.keep}

    @classmethod
    def complete(cls, cookies: dict[str, str]) -> bool:
        return all(any(cookies.get(n) for n in group) for group in cls.needed)

    def cookies(self) -> dict[str, str]:
        """The cookies as they are now (sites renew them)."""
        found = self._session.cookie_jar.filter_cookies(URL(self.base + "/"))
        return {k: m.value for k, m in found.items() if k in self.keep and m.value}

    async def _request(self, method: str, path: str, headers: dict[str, str] | None = None, **kw: Any) -> tuple[int, str, str]:
        try:
            async with self._session.request(
                method, self.base + path, timeout=aiohttp.ClientTimeout(total=40),
                headers={"User-Agent": USER_AGENT, "Accept-Language": "de-DE,de;q=0.9", **(headers or {})}, **kw,
            ) as r:
                return r.status, str(r.url), await r.text(errors="replace")
        except (aiohttp.ClientError, TimeoutError) as err:
            raise WebError(f"{path.split('?')[0]}: {type(err).__name__}") from err

    async def _send(self, path: str, **kw: Any) -> tuple[int, str, str]:
        """Send a post. If the connection breaks it is unknown whether it arrived."""
        try:
            status, url, text = await self._request("POST", path, **kw)
        except WebError as err:
            raise WebUnclearError(str(err)) from err
        if status >= 500:
            raise WebUnclearError(f"HTTP {status}")
        return status, url, text

    @staticmethod
    def _json(status: int, text: str) -> Any:
        try:
            return json.loads(text)
        except ValueError as err:
            raise WebError(f"no JSON (HTTP {status})") from err

    async def login(self) -> None:
        """Check the session; sets uid and nick."""
        raise NotImplementedError

    async def counts(self) -> dict[str, int]:
        raise NotImplementedError

    async def _post(self, message: str, title: str, visibility: str, image: Image | None) -> None:
        raise NotImplementedError

    async def post(self, message: str, title: str = "", visibility: str = POST_ALL, image: Image | None = None) -> None:
        async with self._lock:
            await self._post(message, title, visibility, image)


class PoppenClient(WebClient):
    base = "https://www.poppen.de"
    keep = ("session_id", "remember_me")
    needed = (("remember_me", "session_id"),)
    images = True
    COUNTS = ("inbox", "chat", "system", "visitor", "rate", "poke", "friend_request", "event_attended", "event_bookmarked")

    async def _api(self, method: str, path: str, body: dict | aiohttp.FormData | None = None) -> Any:
        kw: dict[str, Any] = {"headers": {"Accept": "application/json", "Origin": self.base, "Referer": self.base + "/"}}
        if body is not None:
            kw["data" if isinstance(body, aiohttp.FormData) else "json"] = body
        call = self._send(f"/v2-api/{path}?_version=2", **kw) if body is not None else self._request(method, f"/v2-api/{path}?_version=2", **kw)
        status, _, text = await call
        if status in (401, 403):
            raise WebAuthError(f"HTTP {status}")
        try:
            answer = self._json(status, text)
        except WebError as err:
            raise (WebUnclearError if body is not None else WebError)(str(err)) from err
        if status != 200 or not isinstance(answer, dict) or answer.get("code") != 0:
            code = answer.get("code") if isinstance(answer, dict) else None
            msg = str((answer.get("message") or answer.get("msg") or "") if isinstance(answer, dict) else "")[:200]
            raise WebError(f"Code {code} (HTTP {status}) {msg}".strip())
        return answer.get("data")

    async def login(self) -> None:
        data = await self._api("GET", "user/session/info")
        acc = data.get("account") if isinstance(data, dict) else None
        if not isinstance(acc, dict) or not acc.get("uid"):
            raise WebAuthError("not logged in")
        self.uid, self.nick = str(acc["uid"]), str(acc.get("nickname") or "")

    async def counts(self) -> dict[str, int]:
        if not self.uid:
            await self.login()
        data = await self._api("GET", "global/counter")
        if not isinstance(data, dict) or not isinstance(data.get("inbox"), int):
            self.uid = ""
            await self.login()  # raises when the session has ended
            raise WebError("counter not found")
        return {k: data[k] for k in self.COUNTS if isinstance(data.get(k), int)}

    async def _post(self, message: str, title: str, visibility: str, image: Image | None) -> None:
        await self.login()
        if image is None:
            await self._api("POST", "statusupdate/add", {"content": message})
            return
        # a status message takes no picture; a photo in the gallery is a post of its own and can carry a text
        form = aiohttp.FormData()
        form.add_field("private", "0")
        form.add_field("image", image[1], filename=image[0], content_type=image[2])
        data = await self._api("POST", "upload/user/image", form)
        photo = data.get("id") if isinstance(data, dict) else None
        try:
            if not photo:
                raise WebError("no number of the photo")
            await self._api("POST", "user/image/settings", {"id": photo, "operate": "edit_comment", "comment": message})
        except WebError as err:
            raise WebError(f"Das Foto ist online, aber ohne den Text ({err})") from err


class XhamsterClient(WebClient):
    base = "https://xhamster.com"
    keep = ("_id", "UID", "stick_uid", "lang")
    needed = (("_id",), ("UID",))
    max_title = 50

    def __init__(self, session: aiohttp.ClientSession, cookies: dict[str, str]) -> None:
        super().__init__(session, cookies)
        # double-submit value: the site itself sets "1" when the cookie is missing
        session.cookie_jar.update_cookies({"x_csrf_token": "1"}, URL(self.base + "/"))

    async def login(self) -> None:
        status, url, text = await self._request("GET", "/upload/post")
        m = re.search(r"window\.initials\s*=\s*(\{.*?\});?\s*</script>", text, re.S)
        try:
            ini = json.loads(m.group(1)) if m else {}
        except ValueError:
            ini = {}
        page = ini.get("pagesPostComponent")
        if not isinstance(page, dict):
            if status == 200 or status in (401, 403):
                raise WebAuthError(f"not logged in ({URL(url).path})")
            raise WebError(f"HTTP {status}")
        crumbs = page.get("breadCrumbs") or [{}]
        self.uid, self.nick = str(ini.get("userId") or ""), str(crumbs[0].get("name") or "")

    async def counts(self) -> dict[str, int]:
        status, _, text = await self._request("GET", "/api/front/notifications/get-counters", headers={
            "Accept": "application/json", "X-Requested-With": "XMLHttpRequest", "x-csrf-token": "1"})
        if status in (401, 403):
            raise WebAuthError(f"HTTP {status}")
        data = self._json(status, text)
        if not isinstance(data, dict) or not isinstance(data.get("messages"), int):
            await self.login()
            raise WebError("counter not found")
        names = {"messages": "nachrichten", "notifications": "notifications", "friends": "friends", "gifts": "gifts"}
        return {new: data[old] for old, new in names.items() if isinstance(data.get(old), int)}

    async def _post(self, message: str, title: str, visibility: str, image: Image | None) -> None:
        message, title = without_emoji(message), without_emoji(title)
        if not message:
            raise WebError("xHamster kann keine Emojis, und der Text besteht nur daraus")
        await self.login()
        # plain text with line breaks: the site shows markup as it is
        model = {"id": None, "$id": str(uuid.uuid4()), "modelName": "blogpostModel", "itemState": "created",
                 "title": title or title_from(message, self.max_title or 50), "fullText": message, "categories": None,
                 "commentsEnabled": True, "visibility": 3, "language": "en"}
        status, _, raw = await self._send("/x-api", data=json.dumps([{"name": "blogpostModelSync", "requestData": {"model": model}}]),
                                          headers={"Content-Type": "text/plain", "X-Requested-With": "XMLHttpRequest",
                                                   "Origin": self.base, "Referer": self.base + "/upload/post"})
        if status in (401, 403):
            raise WebAuthError(f"HTTP {status}")
        try:
            answer = self._json(status, raw)
        except WebError as err:
            raise WebUnclearError(str(err)) from err
        extras = (answer[0].get("extras") if isinstance(answer, list) and answer and isinstance(answer[0], dict) else None) or {}
        if status == 200 and extras.get("result"):
            return
        errors = [str(e.get("message") or "") for e in extras.get("error") or [] if isinstance(e, dict)] \
            if isinstance(extras.get("error"), list) else []
        if re.search("captcha", raw, re.I):
            raise WebError("xHamster verlangt ein Captcha – diesen Beitrag bitte im Browser schreiben")
        what = "; ".join(x for x in [str(extras.get("errorMessage") or ""), *errors] if x)[:200]
        if status == 200 and not what:
            raise WebUnclearError("answer without a result")
        raise WebError(what or f"HTTP {status}")


class EronityClient(WebClient):
    base = "https://www.eronity.com"
    keep = ("coo_srnm", "coo_srpss19", "accs2", "acont", "coo_ckaccptd", "coo_scrnsz", "coo_ccnts", "coo_tlg")
    needed = (("coo_srnm",), ("coo_srpss19",))
    max_text = 160

    def __init__(self, session: aiohttp.ClientSession, cookies: dict[str, str]) -> None:
        super().__init__(session, cookies)
        self._cookie_nick = unquote(cookies.get("coo_srnm") or "")

    async def _start(self) -> str:
        """The start page of the member area; its status form is only there when logged in."""
        status, _, page = await self._request("GET", "/start.php")
        if status != 200:
            raise WebError(f"HTTP {status}")
        if not self._token(page):
            if 'name="password"' in page:
                raise WebAuthError("not logged in")
            raise WebError("start page without the status form")
        self.nick = self._cookie_nick
        return page

    @staticmethod
    def _token(page: str) -> str | None:
        form = re.search(r'<form[^>]*\bid="twitter".*?</form>', page, re.S)
        tag = re.search(r'<input[^>]*name="csrf_token"[^>]*>', form.group(0)) if form else None
        value = re.search(r'value="([^"]+)"', tag.group(0)) if tag else None
        return html.unescape(value.group(1)) if value else None

    async def login(self) -> None:
        await self._start()

    async def counts(self) -> dict[str, int]:
        page = await self._start()
        box = re.search(r'class="[^"]*\binfobox_message\b[^"]*"[^>]*>(.*?)</div>', page, re.S)
        n = re.search(r"\d+", re.sub(r"<[^>]+>", " ", box.group(1))) if box else None
        return {"nachrichten": int(n.group(0)) if n else 0}

    async def _post(self, message: str, title: str, visibility: str, image: Image | None) -> None:
        token = self._token(await self._start())
        status, _, page = await self._send("/doing.php", data={"job": "newtwitter", "csrf_token": token, "twitter": message},
                                        headers={"Origin": self.base, "Referer": self.base + "/start.php"})
        if status != 200:
            raise WebError(f"HTTP {status}")
        # the site says nothing about success: the text has to be on the page now
        if not self._shows(page, message):
            try:
                page = await self._start()
            except WebError as err:
                raise WebUnclearError(str(err)) from err
            if not self._shows(page, message):
                raise WebUnclearError("text not found on the page")

    @staticmethod
    def _shows(page: str, message: str) -> bool:
        def flat(s: str) -> str:
            return re.sub(r"\W+", "", html.unescape(s)).lower()
        return flat(message) in flat(re.sub(r"<[^>]+>", " ", page))


CLIENTS: dict[str, type[WebClient]] = {"poppen": PoppenClient, "xhamster": XhamsterClient, "eronity": EronityClient}
JOYCLUB_MAX_TEXT = 10000


def limits(platform: str) -> tuple[int | None, int | None, tuple[str, ...]]:
    """(longest text, longest title or None if the site has no titles, visibilities) of a site."""
    if platform == "joyclub":
        return JOYCLUB_MAX_TEXT, None, (POST_ALL, POST_FRIENDS)
    c = CLIENTS[platform]
    return c.max_text, c.max_title, c.visibilities
