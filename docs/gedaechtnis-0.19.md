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
| C | JOYclub | SC.Blockspeicher (64 verschlüsselte Blöcke, auf www.joyclub.de schon in IndexedDB; Tampermonkey nur als Rückfall) | Plan siehe unten |
| D | gemeinsamer Eintragsaufbau (Poppens Members als Vorlage) | – | – |
| E | Aufräumen der alten Stände (nach Freigabe 0.19) | – | – |

## Stand dev2 (App-Chat 15.12. 15:35)
- dev1 EroNity: Zahl „Mitglieder mit bekanntem Alter“ unverändert (Note9 25.764, Note10 5.990).
- dev2 xHamster: „xh-cache“ Note9 642 Einträge (Vereinigung aus 439 Nicks + 275 Blockierlisten-Angaben), Note10 2.327.

## Plan Schritt C (JOYclub)
JOYclubs Listen (jaf_log, jaf_ignored, jaf_accounts, jaf_checked, jaf_watch, jaf_mem) liegen auf www.joyclub.de schon in IndexedDB
(SC.Blockspeicher). Der Umzug auf SC.Gedaechtnis bringt dort keinen Speichergewinn, nur Einheitlichkeit – und betrifft das
größte, am meisten genutzte Gedächtnis. Deshalb zuerst, was wirklich auf das Tampermonkey-Limit (64 MB) drückt (Stand 13.12.):
1. `sc_f3_units` (gemeinsames F3-Gedächtnis, ≈22,6 MB): **schon in 0.18 erledigt** (test25: gzip „z1:“ + Journal, ≈5 MB). Poppens Rettungsanker ist ebenfalls gepackt.
2. JOYclub-Profil-Zwischenspeicher `jaf_pi_<id>` (≈4,7 MB, bis 20.000 Einzelschlüssel) – **dev3**: IndexedDB „jaf-pi“ (Schlüssel `jaf_pi_dbk`), Lesen synchron aus dem Zwischenspeicher, einmal übernommen (`jaf_pi_v2`), alte Schlüssel bleiben; Index `jaf_pi_idx`/`jaf_pi_nick` bleiben im Tampermonkey-Speicher (klein).
3. Danach erst die Listen des Blockspeichers auf SC.Gedaechtnis (Format der Einträge wie Poppens Members).

## Offene Frage an den Nutzer (blockiert nichts)
- Schritt C3 (JOYclub-Listen von SC.Blockspeicher auf SC.Gedaechtnis) bringt keinen Speicherplatz – sie liegen schon in
  IndexedDB – nur einheitlichen Code; es ist das meistgenutzte Gedächtnis (Risiko). Bis zur Antwort: zurückgestellt,
  weiter mit den anderen offenen Punkten (Vormerkliste/„Lauf zurücksetzen“ für EroNity und xHamster, Textvorlagen-Papierkorb).
