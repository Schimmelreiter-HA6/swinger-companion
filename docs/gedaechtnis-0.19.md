# 0.19 (Zweig dev): gemeinsames Mitglieder-Gedächtnis

Ziel: alle vier Plattformen führen ihr Mitglieder-Gedächtnis über denselben Kern (SC.Tresor + SC.Gedaechtnis, IndexedDB je
Seite, verschlüsselt) statt über eigene Speicher. Lokal je Herkunft (IndexedDB ist je Seite getrennt) – „gemeinsam“ heißt:
gleicher Kern, gleiche Schnittstelle, gleicher Eintragsaufbau, wo sinnvoll.

Regeln (Nutzer 15.12.): nur Note9/Note10 testen; Sync-Daten (HA, F3) nicht so ändern, dass 0.18 hängt – das Gedächtnis ist
lokal, berührt HA nicht. Alte Stände werden übernommen, aber nicht gelöscht (Rückweg zu 0.18 auf demselben Gerät);
Aufräumen erst nach Freigabe von 0.19.

| Schritt | Plattform | bisher | Stand |
|---|---|---|---|
| A | EroNity | `ern_mitglieder` (ein Objekt im Tampermonkey-Speicher, bei jeder Änderung ganz neu geschrieben) | dev1: IndexedDB „ern-cache“ (Schlüssel `ern_dbk`), einmal übernommen (`ern_mit_v2`), Lesen synchron aus dem Zwischenspeicher |
| B | xHamster | Kennungs-Tabellen im Tampermonkey-Speicher: xh_nicks, xh_body (bis 20.000), xh_blockinfo, xh_byme, xh_type_hist | dev2: IndexedDB „xh-cache“ (Schlüssel `xh_dbk`), Felder xnick/body/binfo/byme/typ je Eintrag; Kern `SC.GmUmzug` (gm/gs bleiben, einmal übernommen, Merker `xh_mem_v2`). xh_pinfo bleibt (nach Nick, höchstens 400) |
| C | JOYclub | SC.Blockspeicher (64 verschlüsselte Blöcke) | – |
| D | gemeinsamer Eintragsaufbau (Poppens Members als Vorlage) | – | – |
| E | Aufräumen der alten Stände (nach Freigabe 0.19) | – | – |
