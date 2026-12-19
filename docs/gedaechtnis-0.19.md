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

## Antworten Nutzer 15.12. 20:09: 13 ja, 14 ja

### Schritt C3 (JOYclub-Listen) – Entwurf
Bestand: `SC.Blockspeicher` (≈500 Zeilen) – je Liste 64 verschlüsselte Blöcke in IndexedDB „keyval-cache“, Schreib-Journal im
Tampermonkey-Speicher, Browser-Sperre über Tabs, BroadcastChannel, Rettungsanker (gepackte Blöcke), Bilder-Ablage (BIN), Besitzer-
Sperre (Kontobindung). `SC.Gedaechtnis` (Poppen, EroNity, xHamster, JOYclub-Profilinfos) – ein verschlüsselter Datensatz je
Mitglied in IndexedDB, Zwischenspeicher, gesammeltes Schreiben; **ohne** Journal, Tab-Sperre und Kanal.
Richtung: nicht JOYclub auf das einfachere Gedächtnis zurückstufen, sondern das Gedächtnis um das erweitern, was JOYclub braucht,
und dann beide Wege auf eine Schnittstelle bringen:
1. SC.Gedaechtnis bekommt optional Journal (Absturzsicherheit), Tab-Sperre beim Schreiben und Kanal (andere Tabs aktualisieren) –
   davon profitieren Poppen/EroNity/xHamster gleich mit (dort heute „letzter Tab gewinnt“).
2. JOYclubs Listen (jaf_log, jaf_ignored, jaf_accounts, jaf_checked, jaf_watch, jaf_mem) als Felder eines Eintrags je Profil
   (Schlüssel = Profil-ID; Einträge ohne ID bleiben in einer Restliste) – wie xHamster mit SC.GmUmzug, aber über BS-Schnittstelle
   (bigGet/bigSet bleiben, darunter das Gedächtnis).
3. Rettungsanker und Kontobindung (Besitzer) als Kern-Funktionen des Gedächtnisses für alle Plattformen.
4. Altbestand „keyval-cache“ bleibt bis zur Freigabe von 0.19 liegen (Rückweg 0.18).
Reihenfolge: 1 → 3 → 2; jeder Teil als eigene dev-Fassung mit Tests (Mehrere Tabs, Absturz mitten im Schreiben, Rückweg).

### Frage 14 (Einstellungen aus einem gemeinsamen Bauplan)
Nach C3. Ein Bauplan im Kern (Abschnitte, Zeilen, Art der Bedienelemente, Werte-Pfade) – die Plattform zeichnet nur noch
(Look'n'Feel), wie vom Nutzer am 14.12. beschrieben (BuildSettings/DrawSettings).

## Stand 15.12. 21:00
- dev4: SC.Gedaechtnis mit Schreib-Journal (`journal`, SC.gmJournal) und Tab-Sperre (`sperre`) – Poppen, EroNity, xHamster, JOYclub-Profilinfos.
- dev5: JOYclub-Sicherung („Alle Daten“) nimmt die Profilinfos aus dem Gedächtnis (seit dev3 standen dort nur noch die alten Schlüssel).
- C3/3: Rettungsanker (SC.Anker) und Kontobindung (SC.Kontobindung) sind für JOYclub und Poppen schon im Kern. xHamster
  (`xh_owner` mit mehreren eigenen Konten) und EroNity (`ern_owner`, synchron beim Start) behalten vorerst ihre eigene, an das
  0.18-Format gebundene Fassung; Umstellung nur mit Anpassern an das alte Format (Rückweg 0.18).
- C3/2 (JOYclub-Listen) Plan: a) Anpasser „BigStore auf dem Gedächtnis“ mit bigGet/bigSet/bigGet1/bigSet1/bigLoad (synchron aus dem
  Zwischenspeicher), ein Eintrag je Profil-ID mit Feldern log/ignored/accounts/checked/watch/mem, Rest ohne ID in einem Sammeleintrag;
  Journal, Sperre, Kanal; Rettungsanker über SC.Anker; Bilder-Ablage (BIN) bleibt vorerst im Blockspeicher.
  b) einmalige Übernahme aus „keyval-cache“, alter Bestand bleibt (Rückweg 0.18); umschaltbar über einen Merker.

## dev6 (C3/2a): JOYclub-Listen gespiegelt
- Neu im Kern: `SC.ListenSpiegel({ mem, felder, idVon, merker })`. Jede Änderung, die der Blockspeicher schreibt
  (`memDirty`, auch Journal-Nachträge beendeter Tabs), geht zusätzlich in ein `SC.Gedaechtnis`: je Mitglied ein Eintrag
  (Kennung = Profil-ID, Schlüssel ohne ID im Sammeleintrag `_ohne`), je Liste ein Feld:
  jaf_log→log, jaf_ignored→ign, jaf_accounts→acc, jaf_checked→chk, jaf_watch→watch, jaf_mem→mem.
- JOYclub: Tresor `jaf-mit` (Schlüssel `jaf_mit_dbk`), Journal `jaf_mit_j|`, Sperre `jaf-mit-w`, Merker `jaf_mit_v1`.
- 60 s nach dem Laden (nur Haupttab): beim ersten Mal alles übernehmen, danach Prüfsumme je Liste vergleichen und bei
  Abweichung neu übernehmen. Alles läuft in einer Kette, damit zwischen Lesen und Schreiben nichts verloren geht.
- Der Blockspeicher bleibt die Quelle und schreibt weiter im Format von 0.18. Ein Rückweg auf 0.18 verliert also nichts.
  Umschalten des Lesewegs auf den Spiegel erst, wenn alle Geräte auf 0.19 sind (C3/2b).

## dev7: Übernahme schonender
- `SC.Gedaechtnis.schreibeViele(liste)`: Blöcke zu 500, direkt in die Datenbank, ohne Journal und Zwischenspeicher, 15 ms Pause je Block. `ListenSpiegel` nutzt das für die Übernahme (App-Chat dev6: bis 102.842 Journal-Schlüssel gleichzeitig, Seite hing).
- Merker `jaf_mit_v1` ist jetzt ein Objekt `{ ts, n, geprueft, abw?, abwTs? }`, damit die Übernahme ohne Konsole nachprüfbar ist.

## dev8 (C3/2b vorbereitet): Lesen aus dem Spiegel, abschaltbar
- `Blockspeicher.spiegelLesenSetzen(fn)`: liefert fn eine Map (Liste → Map(Schlüssel → JSON)), lädt memInit den Stand daraus statt aus den Blöcken (`MEM.ausSpiegel`). Die Blöcke werden weiter geschrieben (Rückweg 0.18).
- JOYclub: nur mit Schalter `jaf_mit_lesen` (Standard aus) und nur, wenn `jaf_mit_v1` eine vollständige Übernahme ohne offene Abweichung zeigt. Einschalten erst, wenn alle Geräte auf 0.19 sind.

## dev9: Lehre aus dev8
- Lesen aus dem Spiegel beim Start ist mit einem Eintrag je Mitglied zu langsam (Note10: ~100.000 Einzel-Entschlüsselungen, Skript zeigte minutenlang nichts). Schalter `jaf_mit_lesen` vorerst ohne Wirkung. Für C3/2b braucht der Spiegel Blöcke oder bedarfsweises Laden – offene Frage an den Nutzer.
- `Tresor.DB.each`: Blöcke zu 500 und nach jedem Block kurz die Seite bedienen (vorher 2000, je ~0,8 s langer Task).
- `ListenSpiegel.start`: Vergleich höchstens einmal am Tag.

## dev11: Ursache der langen Tasks (App-Chat dev10)
- 235 von 266 langen Bildern auf JOYclub: ein 1,5-s-Intervall, je ~0,5 s. Die Kartenansichten (u. a. decorateMyJoy) bauten bei jeder Runde die ganze Kontenliste (Note10: 3,8 Mio. Zeichen) und die Sperrkarte aus Ignorierliste + Protokoll neu.
- Konten nur noch einzeln nachschlagen (`accLookup()`), Sperrkarte nur bei geändertem Speicher (`MEM.gen`) neu bauen.
- Jede Runde der JOYclub-Intervalle wird mit Namen gemessen (`SC.Langsam.mess`).

## dev12: Whitelist-Prüfung je Karte
- App-Chat dev11: Note10 gut (myJoyTick Median 74 ms), Note9 weiter ~364 ms. Je Karte liefen whiteIds() und SC.Regeln.whitelistGrund() einzeln. `isWhiteMember` nutzt jetzt einen vorab gebauten Prüfer (höchstens 2 s alt, neu bei jeder Änderung der JOYclub-Whitelist).

## dev13: Zeitbudget der JOYclub-Kartenansicht
- App-Chat dev12: Note9 halbiert (myJoyTick Median 265 ms), läuft aber >= 4 min. decorateMyJoy prüft jetzt neue Karten sofort, schon gezeichnete reihum mit ~40 ms je Runde.

## fix3
Die Kartenansicht-Fixe aus dev11–dev13 (ohne Messwrapper) sind als 0.18.0-fix3 auf v0.18/main; dev enthält sie schon.

## Schritt D – Vorgaben des Nutzers (16.12. 18:24)
- **Vorlage ist das Superset aller Plattformen:** ein Eintragsaufbau, der jede Angabe aufnehmen kann, die irgendeine Plattform liefert (Maximum an Information). Was eine Plattform nicht kennt, bleibt leer.
- **Jede Plattform speichert für sich.** Keine Zusammenführung von Gedächtnissen über Plattformen hinweg, insbesondere **nie** aufgrund gleicher Nicks oder anderer schwacher Mutmaßungen.
- **Einzige Ausnahme – Fickliste:** Hat der Nutzer Einträge über die Fickliste eindeutig als dieselbe Person verknüpft, fügt die HA-Seite die Einzelangaben der verknüpften Profile **zusätzlich** in das Gedächtnis der anderen Plattformen ein, jeweils **mit Herkunft gekennzeichnet** (z. B. JOYclub-Profil mit Gewicht „von Poppen“). Die eigenen Angaben der Plattform bleiben unverändert und haben Vorrang in der Anzeige ihrer Plattform; Fremdangaben stehen daneben, nie an ihrer Stelle.
- Folgen für den Entwurf: Feld `fremd: { <pf>: { <angabe>: wert, at } }` je Eintrag; befüllt nur aus der Fickliste-Verknüpfung (HA), nie lokal erraten. Sync mit HA nur additiv (0.18 darf nicht hängen).
- dev25 bestätigt (App-Chat 16.12. 19:18): jaf-mit (N9 116.919 / N10 102.842 Einträge) gelöscht, jaf_mit_weg gesetzt, Einstellungen unverändert. Start N10 grob +2,5 s gemessen, im Code kein Grund (Streuung vermutet).

## Schritt D/1 – Bestandsaufnahme (16.12. abends, Stand 0.19.0)
Was je Mitglied heute gespeichert wird (Gedächtnis des Kerns, `SC.Gedaechtnis`, Schlüssel `uid`, Index `nl`):

| Angabe | Poppen (`Members`, Tresor poppen) | JOYclub (`jaf-pi`) | xHamster (`xh-cache` + GM) | EroNity (`ern-cache` + GM) |
|---|---|---|---|---|
| Kennung | `uid` (Poppen-ID) | `uid` (JOY-ID) | `uid` (xH-ID) | `uid` = Nick klein (keine ID) |
| Nick, frühere Nicks | `nick`, `nicks[]` | `nick`, `nicks[]` | `xnick{n,t}`; `xh_pinfo` nach Nick | `nick` |
| Profiltyp / Geschlechter | `g[]` (je Person), `typeHist[]`, `typeChanged` | `type` (Text), `typeHist[]` | `typ` (Typwechsel), `byme.g`/`binfo.g`, pinfo `gender` | `typ` |
| Alter | `ages[]`, `ageAt`, `birth[]` (Geburtszeiträume), `by[]` (Jahre) | `ages[]`, `agesTs` | `byme.bday`/`binfo.bday`, pinfo `birthday` | `alter` (Text), `tag` |
| Körper | `body[]` je Person `{h, wlo, whi, bmi, at, src, fig}`, `bodyS` (Paar, Zuordnung unklar), `bodyUnk`, `figc[]` | – (nur in Listen/Quallen) | `body` (Körpertyp-Wort, z. B. „Large“) | `ern_quallen` (GM, nach Nick): `kb`, `bmi`, `vm`, `paar` |
| Ort / Entfernung | `city`, `dist{km,at}` | – | pinfo `geo.city` | `ern_quallen.ort` |
| Bild | `avatar`, `avatarPh`, `avatarNew`, `img` (Zeit), `avTry` | `img`, `imgKey` | pinfo `thumbURL` | `ern_quallen.img`, `ern_avatar` (eigenes) |
| Sperre / Listen | `blk{at,src,note,opa}`, `unblk`, `del`, `friend`, `kicked{}`, `auto{}` | (Listen in eigenen Blöcken, nicht je Eintrag) | `byme{nick,bday,g,at}`, `binfo{…,retired}` | `ern_ignoriert`, `ern_block_queue` (GM) |
| Profil sonst | `pay`, `fake`, `secret`, `lastLogin`, `signup`, `rel{single,cats}`, `tr{smoker,sex,zodiac,eth}`, `zod`, `lf[]`, `interested[]`, `msg{}`, `pstate` | – | pinfo `retired`, `pageURL` | – |
| Verlauf | `first`, `last`, `seen{quelle:zeit}` | `ts` | `xnick.t`, pinfo `at` | `tag` |

Befund: Die vier Einträge haben dieselbe Hülle (`uid`, `nick`, `nl`), sonst eigene Feldnamen. Körperdaten liegen auf EroNity und
xHamster teils noch außerhalb des Gedächtnisses (GM, nach Nick).

## Schritt D/2 – Entwurf des gemeinsamen Eintrags (Superset)
Gespeichert wird weiter je Plattform; neu ist ein **gemeinsamer Aufbau**, den jede Plattform schreibt und den der Kern versteht.
Felder (alle wahlweise, `pf` = Plattform des Eintrags):

```
{ uid, pf, nick, nl, nicks[],
  personen: [ { g: 'm'|'w'|'d', alter, geburt: {von, bis}, jahr,
                koerper: { h, wlo, whi, bmi, wort, figur, quelle, at } } ],   // je Person; Paare: zwei
  typ, typVerlauf[], koerperPaar,                                             // Paar-Werte ohne Zuordnung
  ort, entfernung: {km, at}, bild: {url, platzhalter, at, schluessel},
  sperre: {at, quelle, notiz, opa}, entsperrt, durchMich: {at},              // durchMich: vom Skript gesperrt
  status: { freund, geloescht, rausgeworfen{}, bezahlt, echt, geheim, letzterLogin, angemeldet, single, sucht[], interessiert[] },
  merkmale: { raucher, sex, sternzeichen, ethnie },
  verlauf: { erst, zuletzt, gesehen: {quelle: zeit} },
  roh: { … plattformeigene Felder, die nicht ins Schema passen },
  fremd: { <pf>: { <angabe>: wert, at, uid } } }                            // nur aus der Fickliste-Verknüpfung (HA)
```

Umsetzung in Schritten, jeder für 0.18 und ältere Stände unschädlich:
1. **D/3 Übersetzer im Kern** (`SC.Eintrag.aus(pf, alt)` / `SC.Eintrag.nach(pf, neu)`): liest jeden heutigen Eintrag als
   gemeinsamen Aufbau und schreibt ihn zurück, ohne die gespeicherte Form zu ändern. Tests mit je einem Beispiel je Plattform.
2. **D/4 Lesen über den Übersetzer:** Einstufung, Karten, Fickliste lesen nur noch den gemeinsamen Aufbau.
3. **D/5 Speichern im gemeinsamen Aufbau** je Plattform, alte Form wird beim Lesen weiter verstanden; die GM-Reste
   (xH `xh_pinfo`/`xh_body`, ERN `ern_quallen`) ziehen ins Gedächtnis (kopiert, nicht gelöscht).
4. **D/6 `fremd`:** HA liefert für verknüpfte Fickliste-Personen die Angaben der anderen Plattform; Anzeige mit Herkunft.

Offene Frage (blockiert nichts, Standard gesetzt): Soll eine Fremdangabe auch die **Einstufung** beeinflussen (z. B. Gewicht von
Poppen → Moppel-Stufe auf JOYclub), oder nur angezeigt werden? Standard bis zur Antwort: nur anzeigen.

## dev1–dev3 (0.20)
- dev1: `SC.Eintrag.aus(pf, eintrag)` (D/3), Test Framework 30.
- dev2: Party-Scan nur auf Partys mit eigener Anmeldung (auch als 0.19.0-fix3 auf main), Partygast-Verfall nach 6 Monaten
  ohne physische Party (nur dev); fix4 (einmaliges Vergessen der Partygast-Sichtungen) aus main übernommen.
- dev3 (D/4, erster Teil): Die Fickliste liest Alter und Typ eines Kontos über den gemeinsamen Eintrag. Jede Plattform liefert
  nur `eintrag(uid)` (Poppen `Members`, JOYclub Profilinfos, xHamster `XH_MEM`, EroNity `ErnMem`), der Kern rechnet daraus
  `{ ages, gk }` (`SC.FL.kontoDatenVon`). Poppens bisheriges `kontoDaten` entfällt. Neu: JOYclub, xHamster und EroNity liefern
  damit überhaupt Angaben aus ihrem Gedächtnis. Test Framework 31. Nächster Teil: Einstufung und Karten.
- dev4–dev7: fix5–fix8 aus main übernommen (Party-Scan liest alle Partys, ignoriert nur auf angemeldeten; Abgleich mit
  Leerzeichen; EroNity-Übernahme in Blöcken).
- dev8 (D/4, Teil 2): `SC.Eintrag.gruppe(e)` und `SC.Eintrag.einstufung(e)` (Eingabe für `SC.Regeln.einstufen`, bei Paaren mit
  Geschlecht je Person). Die Fickliste stuft Paarkonten damit je Person ein (vorher ohne Zuordnung). Test Framework 32.
  **Entscheidung:** Die Einstufung auf der eigenen Plattform (Poppen `classify`, JOYclub `judge`, …) liest weiter ihre eigenen
  Einträge direkt – das *sind* die Einträge der Plattform, ein Umweg über den gemeinsamen Aufbau brächte dort nichts und
  hätte jede Einstufung neu geprüft. Der gemeinsame Aufbau ist das Austauschformat für alles, was plattformübergreifend
  liest: Fickliste, HA-Abgleich und die Fremdangaben (D/6).
- dev9 (D/6, erster Teil, ohne Änderung an HA): Fremdangaben kommen aus dem Format 3 der Fickliste, das HA schon zwischen
  allen Geräten abgleicht: verknüpfte Konten einer Person (`konto/<id>/person/<p>`), dort Typ, Größe/Gewicht (`fig`) und die
  Moppel-Einstufung des eigenen Ichs. `SC.Eintrag.fremd(pf, uid, ich)` liefert sie, ohne die eigene Plattform und nur aus
  Konten, die allein dieser Person gehören. Anzeige: hat ein Konto auf seiner Plattform keine eigene Moppel-Einstufung, zeigt
  die Karte die des verknüpften Kontos – mit gestricheltem Rand und „laut <Plattform>“ im Titel (`SC.Karte.wissen` →
  `moppelVon`). Beeinflusst nur die Anzeige, nicht Einstufung oder Ignorieren (Frage 16, Standard).
  Testnamen Framework 40–43 (30–32 waren doppelt vergeben).

## Frage 16 beantwortet (Nutzer 17.12. 06:46)
Fremdangaben aus der Fickliste-Verknüpfung sollen auch die **Einstufung** beeinflussen, nicht nur die Anzeige
(z. B. Gewicht von Poppen → Moppel-Stufe auf JOYclub). Umsetzung als nächster Schritt auf dev (D/7):
fehlt der Plattform eine eigene Angabe (Alter, Größe/Gewicht, Moppel-Stufe), gilt die des verknüpften Kontos –
mit Herkunft gekennzeichnet; eigene Angaben haben weiter Vorrang. Ficklisten-Konten bleiben vom Ignorieren
ausgenommen, die Fremdangabe wirkt also auf Stufe, Farbe, Moppel und Quallen-Liste, nicht auf Sperren.

## dev30–dev34
- dev30 (D/5): EroNity-Quallen-Liste zieht über SC.GmUmzug ins Gedächtnis (Feld qu), alte Kopie bleibt; SC.Eintrag.aus
  liest daraus Körper, Ort, Bild, „zuletzt gesehen“. GmUmzug schreibt den ersten Umzug in Blöcken.
- dev31–dev34: main fix23–fix26 (xHamster-Scan: Filter ab Seite 2, gemerkte Seite ohne Filter, Hinweis statt Fenster,
  Fortschritt beim Abgleich).


## dev45–dev54 (17.12.)
- dev45–dev50: eigene Angaben je eigenes Ich (Stift auf allen vier Plattformen, Format 3 `eintrag/<i>/<p>/angaben`,
  HA 0.26.4). Herkunftssymbol je Feld (Stift = von Hand, sonst Plattform). Von Hand eingetragene Größe/Gewicht bestimmen
  die Moppel-Stufe. Paarprofile vorerst ohne Stift.
- dev51–dev53: main fix39–fix41 (Quallen-Aktivität vor der Suche, Fickliste-Bilder ohne Blinken, Vorschaubild ans Konto).
- dev54 (D/7, erster Teil): `SC.Angaben.alterFuer(pf, uid, ages)` – Alter für die Einstufung: von Hand > Seite >
  verknüpftes Konto. Eingehängt auf dem JOYclub-Profil (Bezeichnung der Stufe), Poppen-Profil, xHamster-Profil und in
  EroNitys `wissen()` (alle EroNity-Karten).
- dev55 (D/7, zweiter Teil): auch JOYclub `judge()` und Kartenbezeichnung (Suche, Gästelisten), Poppen und xHamster `classify()` – alle Karten, Listen und Scans.
- dev56–dev61: main fix42–fix47 (Rettungsanker „Aktuellen Stand behalten“, Anker nach Verwerfen nur bei sichtbarer Seite
  und mit Zeitgrenze fürs Packen, „nur aktive“ auch ohne Aktivitätsangabe ausblenden); dev56 Fickliste-Karte mit Alter von Hand.
- dev62 (D/7, Körper): `SC.Karte.wissen` – Reihenfolge der Moppel-Stufe: von Hand (Größe/Gewicht) > eigene Messung (BMI) >
  Größe/Gewicht eines verknüpften Kontos (beide Werte vom selben Konto) > eigene Stufe ohne Messwert > Stufe eines verknüpften
  Kontos. Rechnung über `SC.Scans.moppelStufe`, damit es auch auf xHamster (nicht vermessbar) greift. Herkunft in `moppelVon`.
  Offen: Typ/Geschlecht und Ort aus verknüpften Konten für die Einstufung, Stift auf Paarprofilen.
- dev63: Moppel-Pille mit Herkunft zeigt zusätzlich das Herkunftssymbol (SC.Angaben.quelleSymbol), App-Chat dev62.
- dev64 (D/7, Typ): SC.Angaben.geschlechtFuer(pf, uid, gSeite) – von Hand > Seite > verknüpftes Konto, nur Einzelpersonen der Fickliste; eingehängt in JOY judge/stageLabel (typFuerJoy), Poppen und xHamster classify, EroNity wissen. Ort bleibt Anzeige (keine Einstufung nach Ort).
- dev65: Fickliste-Karte nimmt Geschlecht von Hand (kontoAngaben extra.g); JOY-Profil holt ohne Bezeichnung den Originaltyp zurück, Prüfwert data-sc-typ an line-2.
- dev66: Fickliste-Karte richtet sich nach „Markierung aus“ (kontoAngaben: e = null bei nicht markierter Gruppe oder Regeln aus).
- dev67: main fix48 (xHamster-Scanfenster: Endstand in der Tabelle, Sperren der Warteliste, Platzhalter-Alter = ohne Alter).
- dev68 (Nutzer 18.12.: „beides, ich will voran kommen“): Stift auf Paarprofilen – `SC.Angaben.personenFuer/fuerPaar/paarAlter/
  paarEinbauen`; Block „Angaben (Paar)“ mit einer Zeile je Person der Fickliste, Formular für beide Personen. Zuordnung Seite ↔
  Person über das Geschlecht, sonst Reihenfolge des Kontos. `alterFuer` mit zwei Altern → je Person (JOY judge/stageLabel, Poppen
  classify/Profil, EroNity wissen). xHamster-Profil ohne Alter fragt einmal je Sitzung im Hintergrund die Dating-Suche
  (`xhProfilAlterSuchen`, Ergebnis wie dev24 gemerkt), Pille mit „(Suche)“.
- dev69 (App-Chat 080/081): JOYclub mobil hat je Person eine eigene `.profile-sed-card` – Paar auch über mehrere Steckbriefe oder
  das Paar-Symbol (universal-gender 3) in `.profile-base-info__line-1`, Werte je Karte. xHamster-Alter über die Suche: Fehlertext
  in `dataset.scAlterSucheFehler` (ohne Suchbegriff), `initialsOf` liest auch `window.initials = {…};weiterer Code`.
- dev70 (App-Chat 082/083): fix48-Scanfenster bestätigt (N9, 157/157/0, davon blockiert 157). JOYclub-Paar mobil bestätigt.
  Fickliste-Karte eines Paares: Alter von Hand ersetzt nur die Hälfte der Person (über `alterFuer` des Paarkontos), statt beide.
  xHamster-Dating-Suche antwortet ohne Treffer mit 404 → `getHtml(…, { leer404 })`, in `alterSuchen` = nicht in diesem Bereich.
- dev71 (App-Chat 084): Paar-Karte (76/37, erste Zahl = Frau) und xHamster-Suche (4× kein, 1× 30 nach ~21 s) bestätigt.
  xHamster-Profil: Geburtsdatum aus `displayUserModel.personalInfo` geht vor der Suche (dasselbe wie Listen/Abzeichen;
  Abzeichen zeigte 34 neben „30 (Suche)“); Prüfwert `dataset.scAlterQuelle` = xhamster | suche.
- 18.12. Bestandsaufnahme „zurückgestellte Punkte“: Vormerkliste (EroNity: SC.Vormerkliste, Framework 50/51) und „Lauf zurücksetzen“
  (xHamster `xhLaufZuruecksetzen`, EroNity Betrieb-Zeile) sind längst eingebaut – die Notiz oben war veraltet. Textvorlagen-
  Papierkorb gibt es auf JOYclub und Poppen (je eigener Speicher, Import über SC.Vorlagen.importieren); xHamster und EroNity
  fügen Vorlagen nur ein. Offen bleibt nur Vereinheitlichung (Papierkorb im Kern, C3) – reiner Umbau ohne neue Funktion.
- dev72 (Nutzer 18.12.): Papierkorb der Textvorlagen im Kern – `SC.Papierkorb` (frisch, ablegen mit doppelt nie/schluessel/gleich,
  finden, herausnehmen). JOYclub (s.trash, „uid“) und Poppen (tpl_trash, „id“) nutzen ihn; Speicher und Format unverändert.
  Loshall-Karte: Nutzer 18.12. „zu alt, Müll“ – nicht weiter verfolgen.
- dev73 (Nutzer 18.12.): C3 abgeschlossen – `SC.ListenSpiegel` entfernt (seit dev25 ungenutzt; „jaf-mit“ wurde damals gelöscht).
  EroNity-Quallen-Liste: Sortierung „BMI“ und Stufenfilter nach der Stufe, die die Karte zeigt (`SC.Karte.wissen`, sonst `quStufe`);
  ein Mastschwein stand hinter den Molligen. Gleicher Fix auf main als fix49.
- dev74 (App-Chat 086/087): Papierkorb JOYclub bestätigt. Poppen mobil: Paar hat ein Label „Geschlecht“ mit „FrauMann“ und einen
  Umschalter je Person – `popDetailsKarte` erkennt das, Geschlecht je Person aus der Reihenfolge des Werts.
- dev75: main fix50 (AWO-Hinweis „Partys nur gelesen“ entfernt, lag in der App über dem Eingabefeld). App-Chat 088/089: Poppen-Paar
  mobil, Quallen-Sortierung (38/112/570) und fix50 bestätigt.
- dev76 (App-Chat 090): EroNity-Paar mobil mit nur einem Alter – Paar auch über „Paar sucht“ oder gemerkten Typ „p“.
- dev77: main fix51 (xHamster-Profil mobil: Angaben aus `xh-profile-info-field`, Paare an „We are:“). App-Chat 091–093: EroNity-Paar
  und Poppen-Papierkorb bestätigt; xHamster-Paar war mobil gar nicht erkannt (profilePerson las nur .info-row).
- dev78: main fix52 (Nutzer 19.12.). Versuch mit Wildschwein_AC (Geburtsdatum 5 Jahre jünger gesetzt): Profiltext und Geburtsdatum
  der Seite zeigen 46, die Dating-Suche filtert noch nach dem alten Alter (51) – die Suche hinkt nach. Daher: das Alter der
  Profilseite gilt und gleicht ältere Werte in People/Abzeichen an. profilePerson liest auch die deutsche Seite
  („Ich bin“/„Wir sind“, „Jahre alt“, männlich/weiblich/Paar). App-Chat 094: Paar-Stift xHamster bestätigt.
- dev79 / main fix53 (Nutzer 19.12.: „die 46 sind falsch, Profil und Geburtsdatum kann jeder verstellen – Dating-Suche als
  ausschlaggebend“): fix52s Angleichen an das Profilalter zurückgenommen (main). dev: ein gemerktes Suchergebnis gilt vor Profiltext
  und Geburtsdatum (personOf und Profil); ohne gemerktes Ergebnis fragt das Profil einmal im Hintergrund (auch wenn es ein Alter
  zeigt). Von Hand Eingetragenes geht vor, Paare ausgenommen. Zwischenspeicher der Suchergebnisse höchstens 5 s alt.
- dev80 (Nutzer 19.12. 02:23): dev79 zurückgenommen. App-Chat 096: die Dating-Suche zeigte für das testweise verjüngte Profil nach
  einigen Stunden ebenfalls 46 – sie übernimmt das Geburtsdatum nur verzögert und ist kein geprüftes Alter. Wieder wie dev71:
  Profiltext/Geburtsdatum gilt, die Suche nur ohne jedes Alter.
- dev81 (App-Chat 099): JOYclub-Regler mit 9 px Abstand zum Kartenrand (Griff/„aus“ lagen bündig am Rand). Kosmetik 3 (xHamster) bestätigt; 2/4/5 warten auf Note10.
- dev82 (App-Chat 100/101, Nebenbefunde Poppen): Überschriften der Einstellungen mit Innenabstand; Farbvariablen der Poppen-Auswahlfelder auch am Feld selbst (eine verschobene Zeile „Freundschaftsanfragen“ stand außerhalb von .vaf-pk und verlor Hintergrund und Pfeil). Kosmetik 1–5 bestätigt.
- dev83 (App-Chat 102): Poppen-Einstellungen bei 411 px ohne Überlauf – Regler-Raster minmax(0,1fr), Regler ohne Mindestbreite und mit 9 px Rand, Auswahlfelder max-width:100%/min-width:0, Ausblenden-Zeilen umbrechen (flex-wrap).
