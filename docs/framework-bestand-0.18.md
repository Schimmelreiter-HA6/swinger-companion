# Bestandsaufnahme JOYclub ↔ Poppen (0.18, Stand 12.12.2026)

Zeilen beziehen sich auf `swinger-companion.user.js` nach 0.17.0. „Kern“ = schon gemeinsam.
Drift = Abweichung zwischen den früher getrennten Skripten; Maßstab sind die Grundsatzentscheidungen.

| Funktion | Kern | JOYclub | Poppen | Drift / Anmerkung |
|---|---|---|---|---|
| Regeln, Grenzen, Bezeichnungen | SC.Regeln (290) | globalToJoy, eigene Grenzen `jaf_own` (5186) | limitsOf (19492) | JOYclub-Eigenständigkeit bleibt (Grundsatz) |
| Einstufung | SC.Regeln.einstufen (477) | judge → Kern (5853) | classify → Kern (19534) | schon gemeinsam |
| Typ → Gruppe | – | groupOfType/unLabelType (5786) | groupOf | Adapter: Typ-Codes |
| Whitelist manuell | s.whitelist (Namen mit pf, Präfixe, Gruppen) | CONFIG.WHITELIST nach Begründung (`jaf_settings`) | Kern + Editor (23406) | **0.18 Schritt 1:** Speicher und Prüfung im Kern, Liste **je Plattform** (Nutzer 12.12.). Einträge ohne Plattform und Text-Präfixe = alte Poppen-Liste; vorher galten sie überall (Fehler). JOYclub-Liste mit Plattform joyclub übernommen |
| Whitelist automatisch | Haushalt, Fickliste | Freunde/„persönlich bekannt“, Moderatoren, VIP/Party (5421, 11225) | Mitarbeiter, Freunde, Favoriten, Gruppen-Leitung, verwaltete Gruppen mit Schonfrist, Events (19503) | **0.18 Schritt 1:** `SC.Regeln.whitelistGrund` + Adapter `whitelistAuto` (JOYclub, Poppen) |
| Gedächtnis aller Kandidaten | – | 5642 | Mitglieder-Gesamtliste (18948) | |
| Geburtszeiträume, Sternzeichen | **0.18 Schritt 2:** SC.Geburt | Speicher `jaf_accounts` | Mitglieder-Datenbank | gleich gerechnet |
| Typwechsel | – | 6664 | – | gehört in den Kern |
| Vormerkliste (knapp unter Grenze) | **0.18 Schritt 3:** `vormerkbar`, `alterHeute` | Speicher `jaf_watch` | Speicher KV `watch` | **Drift behoben:** JOYclub merkte nur Einzelpersonen vor und nahm das Warnalter nicht aus den eigenen Einstellungen; Poppen merkte auch vor, wenn die Gruppe gar nicht ignoriert wird |
| Grenzen altern mit mir | SC.Regeln.altern | 14650 | 19845 | |
| Warteliste, Hintergrundblockieren | SC.Warteliste, **0.18 Schritt 4:** SC.Blockieren.lauf | Speicher, Sperren je Eintrag | Speicher, Sperren je Eintrag | **Drift behoben:** JOYclub warf fehlgeschlagene Einträge sofort weg und kannte keine Fehlerpause; jetzt wie Poppen drei Versuche und 5 Minuten Pause nach 5 Fehlern |
| Ignorierliste: Abgleich, Limit, Verdrängung | – | 6463, 11598, 12658 | Schnittstellen der Blockierliste (20010) | JOYclub-Limit 1000 als Fähigkeit |
| Sichtung der Treffer (alle Quellen) | **0.18 Schritt 8:** SC.Blockieren.sichten | autoQueue | judge | Zähler wie Poppen; JOYclub zählt jetzt auch Unklare/Whitelist/schon Gesperrte |
| Scans: Interaktionen | SC.Scans | „Mögen mich“ 12961, 10894 | Likes/Sticker/Nachrichten/Feed (20264–20405) | |
| Scans: Besucher | SC.Scans | 12961 | 20405 | |
| Scans: Party/Event | – | Event-Seite 7887, Hintergrund 10159 | Event-Knopf 29142 | Partys synchronisieren (9260) in den Kern |
| Scans: Gruppen | – | Opa-Scan 7227 | 20523–20806 | |
| Scans: Suche | **0.18 Schritt 6:** SC.Suche.schritte (xHamster, Poppen) | systematisch je Umkreis und Alter, 70+ als ein Schritt (JOYclub-Filter endet bei 70) | 20806 | JOYclub noch eigene Planung (Umkreise statt Länder) – Umstellung offen |
| Moppel-Vermessung | (teils) | – | 24413–24734 | JOYclub: Figur-Zusatzwerte; Fähigkeit „Vermessen über Suchfilter“ |
| Karten, Markierung | SC.Karte | Karten/Gäste | 21144, 21584 | schon großteils gemeinsam |
| Fickliste | SC.FL | 15889 | 22692 | schon gemeinsam |
| Notizen | – | 6140, 7845 | 19558 | |
| Menüs, Einstellungsseite | – | 14367–15889 | 22639–23406 | Bedienelemente im Stil der Plattform |
| Textvorlagen, Termine | – | 17165 | 25286–26220 | |
| Kontobindung, Tab-Sperre | – | 17834, 5390 | 19763, 19007 | |
| Gedächtnis verschlüsselt, Rettungsanker | – | 4325 | 18785, 28965 | |
| Rekorder | SC.Dbg | 3958, 11011 | 19220, 19337 | |
| Sicherung, Import | – | 6922, 6994, 7071 | 25983 | |
| Sonderseiten (Wartung, Abmeldung, Login) | – | 4820, 10165, 11190 | 24831 | |
| Prüflauf, Selbsttest | SC.pruefung | 17038 | 28045 | |
| Unsichtbar-Modus | – | 11416 | (Premium „Besuch verbergen“ 21945) | Fähigkeit |
| Beitrittsanfragen | – | – | 23891–27806 | Fähigkeit „Gruppen verwalten“ |
| Wer ignoriert mich | – | 16975 | – | |
| Freigaben privater Alben | – | 16618 | – | |
