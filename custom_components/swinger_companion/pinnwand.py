"""0.28: posts on the own walls (action ``post`` and the notify entities)."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from homeassistant.exceptions import ServiceValidationError

from .const import DOMAIN
from .konto import Konto, PostError, pinnwand_pruefen
from .seiten import limits

_LOGGER = logging.getLogger(__name__)


def pinnwand_erlaubt(k: Konto, message: str, title: str, visibility: str) -> None:
    """Raises before anything is sent."""
    if not k.eigene_anmeldung:
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key="post_no_login", translation_placeholders={"konto": k.title})
    if key := pinnwand_pruefen(k.platform, message, title, visibility):
        max_text, max_title, _ = limits(k.platform)
        raise ServiceValidationError(translation_domain=DOMAIN, translation_key=key, translation_placeholders={
            "konto": k.title, "laenge": str(len(message)), "max": str((max_title if key == "post_title_length" else max_text) or "")})


async def async_pinnwand(konten: list[Konto], message: str, title: str, visibility: str) -> list[dict[str, Any]]:
    async def one(k: Konto) -> dict[str, Any]:
        try:
            await k.async_pinnwand(message, title, visibility)
        except PostError as err:
            _LOGGER.warning("Post on the wall of %s failed: %s", k.title, err)
            return {"account": k.title, "ok": False, "error": str(err)}
        return {"account": k.title, "ok": True, "error": None}

    return list(await asyncio.gather(*(one(k) for k in konten)))
