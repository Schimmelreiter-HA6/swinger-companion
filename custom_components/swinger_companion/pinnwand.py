"""0.28: posts on the own walls (action ``post`` and the notify entities)."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError

from .const import DOMAIN
from .konto import Konto, PostError, pinnwand_pruefen
from .seiten import CLIENTS, limits

_LOGGER = logging.getLogger(__name__)


MAX_IMAGE = 20 * 1024 * 1024
IMAGE_PLATFORMS = ("joyclub", *(pf for pf, c in CLIENTS.items() if c.images))


def _read_image(path: str) -> tuple[str, bytes, str] | None:
    p = Path(path)
    if not p.is_file() or p.stat().st_size > MAX_IMAGE:
        return None
    raw = p.read_bytes()
    if raw[:3] == b"\xff\xd8\xff":
        kind = "jpeg"
    elif raw[:8] == b"\x89PNG\r\n\x1a\n":
        kind = "png"
    elif raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        kind = "webp"
    else:
        return None
    return p.name, raw, f"image/{kind}"


async def async_image(hass: HomeAssistant, value: Any) -> tuple[str, bytes, str]:
    """The picture of a post: a choice of the media browser or a path Home Assistant may read."""
    ref = value.get("media_content_id") if isinstance(value, dict) else value
    ref = str(ref or "")
    if ref.startswith("media-source://"):
        from homeassistant.components.media_source import Unresolvable, async_resolve_media  # noqa: PLC0415
        try:
            found = await async_resolve_media(hass, ref, None)
        except Unresolvable:
            ref = ""
        else:
            ref = str(getattr(found, "path", None) or "")
    elif ref and not hass.config.is_allowed_path(ref):
        ref = ""
    image = await hass.async_add_executor_job(_read_image, ref) if ref else None
    if image is None:
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="post_image")
    return image


def pinnwand_erlaubt(k: Konto, message: str, title: str, visibility: str) -> None:
    """Raises before anything is sent."""
    if not k.eigene_anmeldung:
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="post_no_login", translation_placeholders={"konto": k.title})
    if key := pinnwand_pruefen(k.platform, message, title, visibility):
        max_text, max_title, _ = limits(k.platform)
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key=key, translation_placeholders={
            "konto": k.title, "laenge": str(len(message)), "max": str((max_title if key == "post_title_length" else max_text) or "")})


async def async_pinnwand(konten: list[Konto], message: str, title: str, visibility: str,
                         image: tuple[str, bytes, str] | None = None, fsk18: bool = False) -> list[dict[str, Any]]:
    async def one(k: Konto) -> dict[str, Any]:
        try:
            with_image = image if k.platform in IMAGE_PLATFORMS else None
            await k.async_pinnwand(message, title, visibility, with_image, fsk18)
        except PostError as err:
            _LOGGER.warning("Post on the wall of %s failed: %s", k.title, err)
            return {"account": k.title, "ok": False, "error": str(err), "image": False}
        return {"account": k.title, "ok": True, "error": None, "image": with_image is not None}

    return list(await asyncio.gather(*(one(k) for k in konten)))
