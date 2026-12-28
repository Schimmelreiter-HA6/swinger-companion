"""0.28: the own wall of each account Home Assistant is logged in to, as a notify entity (notify.send_message)."""

from __future__ import annotations

from homeassistant.components.notify import NotifyEntity, NotifyEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import SCConfigEntry
from .const import DOMAIN, POST_ALL
from .entity import KontoEntity
from .pinnwand import async_pinnwand, pinnwand_erlaubt
from .seiten import limits


async def async_setup_entry(hass: HomeAssistant, entry: SCConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    for k in (entry.runtime_data.konten or {}).values():
        if k.eigene_anmeldung:
            async_add_entities([Pinnwand(entry, k)], config_subentry_id=k.entry_id)


class Pinnwand(KontoEntity, NotifyEntity):
    _attr_icon = "mdi:bulletin-board"

    def __init__(self, entry, konto) -> None:
        super().__init__(entry, konto, "pinnwand")
        if limits(konto.platform)[1]:
            self._attr_supported_features = NotifyEntityFeature.TITLE

    async def async_send_message(self, message: str, title: str | None = None) -> None:
        pinnwand_erlaubt(self.konto, message.strip(), (title or "").strip(), POST_ALL)
        r = (await async_pinnwand([self.konto], message.strip(), (title or "").strip(), POST_ALL))[0]
        if not r["ok"]:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="post_failed",
                                     translation_placeholders={"fehler": f"{r['account']}: {r['error']}", "ok": "–"})
