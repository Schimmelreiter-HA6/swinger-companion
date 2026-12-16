# Framework JOYclub + Poppen (Plan 0.18, Nutzer 12.12.2026)

## Ziel

JOYclub (14.619 Zeilen, 39 %) und Poppen (11.171 Zeilen, 30 %) decken zusammen praktisch alle Funktionen ab, die eine
Plattform haben kann. Beide laufen künftig über **ein gemeinsames Framework** mit dem vollen Funktionsumfang
(Superset). Je Plattform übersetzt ein **Adapter** (platform abstraction layer) zwischen Framework und Plattform, im
Rahmen dessen, was die Plattform kann. xHamster und EroNity bekommen später denselben Adapter-Zuschnitt.

## Schichten

1. **Framework (Kern):** Regeln, Einstufung, Whitelist, Gedächtnis aller Kandidaten, Geburtszeiträume/Sternzeichen,
   Typwechsel, Vormerkliste, „Grenzen altern mit mir“, Warteliste und Hintergrundblockieren, Scans (Quellen:
   Interaktionen, Besucher, Party/Event, Gruppen, Suche), Ignorierliste (Füllstand, Limit, Verdrängung, Abgleich),
   Fickliste, Moppel-Vermessung, Kartenaufbau und Markierung, Menüs und Einstellungsseite, Textvorlagen, Termine,
   Rekorder, Prüflauf/Selbsttest, Sicherung/Import, Kontobindung, Tab-Sperre, Sonderseiten (Wartung, Abmeldung, Login).
2. **Adapter je Plattform** (nur Übersetzen, keine Regeln):
   - Fähigkeiten (`kann`): z. B. Vermessen über Suchfilter (Poppen ja), Ignorierlimit (JOYclub 1000), Gruppen-Leitung,
     Beitrittsanfragen, Unsichtbar-Modus, Premium-Funktionen, Sternzeichen.
   - Lesen: eigenes Profil/Region, Profilangaben (user/info bzw. getUserListBy…), Listen (Besucher, Likes, Freunde,
     Favoriten, Gruppen, Event-Gäste, Suche, Posteingang, Benachrichtigungen), Ignorierliste.
   - Schreiben: ignorieren/entsperren, Notiz, Gruppenanfragen annehmen/ablehnen.
   - Seiten: Erkennen der Seitenart, Anker für Menü, Karten, Profilkopf; Bedienelemente im Stil der Plattform.
   - Suche (Nutzer 12.12.2026): `suche.zeigtIgnorierte` (liefert die Suche auch schon Ignorierte/Blockierte? xHamster
     und JOYclub: ja), `suche.trefferMax` (Obergrenze der Treffer je Suche; xHamster rund 1200), `suche.schritte`
     (wie sich eine Suche verkleinern lässt: Alter, Land …). Der Suchscan des Frameworks teilt eine Suche damit selbst
     in kleinere Schritte, bis jede unter der Obergrenze bleibt. Liefert die Suche keine Ignorierten (Poppen), genügen
     nach einem ersten vollständigen Lauf Jahr für Jahr größere Spannen (90–99, 80–89, …).
   - Typen und Geschlechter: Codes der Plattform → Gruppen m/w/p (inkl. Trans-Typen nach Nutzers Zuordnung).
3. **Plattformeigenes ohne Gegenstück gibt es im Grundsatz nicht.** Auch scheinbar eigene Funktionen gehören ins
   Framework, wenn andere Plattformen sie haben könnten. Beispiel: „Partys synchronisieren“ (bisher nur JOYclub) kommt
   in den Kern, weil auch SpicyMatch, SDC und eingeschränkt Poppen Events und Partys haben; diese Plattformen werden
   jetzt aber nicht eingebaut.

## Erweiterbarkeit (Nutzer, 12.12.2026)

- Framework-Funktionen nehmen Optionen als Objekt mit Vorgaben (`{ ...vorgaben, ...optionen }`), nie lange
  Positionslisten. Neue Parameter haben immer einen Vorgabewert, der das bisherige Verhalten ergibt.
- Was eine Plattform kann, meldet ihr Adapter über `kann`-Angaben; fehlt eine Angabe, gilt „kann nicht“. Neue
  Fähigkeiten brechen so keinen bestehenden Adapter.
- Adapter-Methoden sind optional: Das Framework prüft, ob eine Methode da ist, und fällt sonst auf ein Verhalten ohne
  sie zurück (Funktion aus, Hinweis im Rekorder). Ein neuer Adapter muss nur liefern, was seine Plattform kann.
- Daten zwischen Framework und Adapter sind Objekte mit benannten Feldern; unbekannte Felder werden ignoriert und
  durchgereicht, fehlende sind leer.
- Ziel: Eine neue Plattform kommt mit einem neuen Adapter hinzu, ohne dass alte Adapter geändert werden müssen.
  Ein Test baut dafür einen minimalen Adapter (nur Pflichtteile) und prüft, dass das Framework damit läuft.

## Feste Vorgaben

- **Eigene Einstellungen für JOYclub bleiben:** Ist „Eigene Grenzen und Blockiereinstellungen“ (`jaf_own`) an, liefert
  der JOYclub-Adapter genau diese Grenzen und Blockiereinstellungen, nicht die gemeinsamen (Grund: JOYclub behält nur
  1000 Sperren). Ein eigener Test sichert das.
- Alle Grundsatzentscheidungen gelten weiter (Einstufung nach den Regeln der Plattform, kein Hauptkonto, Paarkonten,
  Darstellung, Haushalt).

## Vorgehen

Schrittweise, je Funktion ein Schritt, jeder Schritt einzeln testbar:

1. Bestandsaufnahme: Funktionsliste beider Module nebeneinander (Funktion, JOYclub-Stelle, Poppen-Stelle, Unterschiede).
2. Je Funktion: Framework-Routine mit dem Superset beider Verhalten, Adapter-Methoden für beide, alte Stellen ersetzen.
   Reihenfolge nach Nutzen und Risiko: Einstufung/Whitelist/Regeln → Gedächtnis und Geburtszeiträume → Warteliste und
   Blockieren → Ignorierliste → Scans je Quelle → Moppel → Menüs/Einstellungen → Textvorlagen/Termine → Rest.
3. Nach jedem Schritt: alle Tests, Anzeige-Modus im eingebauten Browser, Fehlerkatalog; erst dann Testfassung an JOY+.

## Testen beim Zusammenlegen

- **Vorher/nachher je Plattform** mit denselben Eingaben (Testseiten, Fixtures aus dem Rekorder).
- **Code Drift:** Weichen JOYclub und Poppen vor dem Umbau voneinander ab, ist nicht automatisch das alte Verhalten
  richtig. Jede Abweichung wird gegen die Grundsatzentscheidungen geprüft: offenkundig falsches Altverhalten wird
  korrigiert und im Fehlerkatalog vermerkt; nur echte Zweifelsfälle gehen an Nutzer (gesammelt, ohne die übrige Arbeit
  aufzuhalten).
- Jede gefundene Abweichung bekommt einen Test, der das gewollte Verhalten für beide Plattformen festhält.

## Zeilenstatistik vorher (Stand 0.17.0, 12.12.2026, für den Vorher/Nachher-Vergleich)

Gezählt in `swinger-companion.user.js` nach den Abschnitten der Plattform-Module (Kommentare und Leerzeilen inklusive).

| Teil | Zeilen | Anteil |
|---|---:|---:|
| JOYclub | 14.619 | 39,1 % |
| Poppen | 11.171 | 29,9 % |
| xHamster | 3.987 | 10,7 % |
| EroNity | 3.407 | 9,1 % |
| Allgemeiner Teil (Kern vorn 3.930 + Start/Fehlersuche hinten 304) | 4.234 | 11,3 % |
| **Gesamt** | **37.418** | 100 % |

Zählweise: Kern = Zeile 1 bis vor `SC.seite('joyclub', …)`; Module je von ihrem `SC.seite(…)`-Kommentarkopf bis vor den
nächsten; Ende = ab „Kern: Debug-Version“.

## Erledigte Schritte

1. SC.Plattform (Adapter-Register), Whitelist im Kern, strikt je Plattform
2. SC.Geburt
3. Vormerkliste (SC.Regeln.vormerkbar, alterHeute)
4. Blockier-Lauf (SC.Blockieren.lauf)
5. Verdrängen (SC.Blockieren.opfer)
6. Suchplanung (SC.Suche.schritte; xHamster je Jahr und Land, Poppen Zehnerspannen, JOYclub Umkreise)
7. Partys synchronisieren (SC.Partys.plan)
8. Sichten (SC.Blockieren.sichten)
9. Moppel-Stufe (SC.Scans.moppelStufe)
10. Quellen lesen (SC.Quelle.lesen): Poppen Likes, Sticker, Nachrichten, Benachrichtigungen, Profilbesucher und
    JOYclub Profilbesucher/„Mögen mich“ über einen Leser. Drift: Poppen-Likes/-Sticker hören jetzt auch auf, wenn die
    Folgeseite gleich der aktuellen ist (Schleifenschutz wie bei den Besuchern); JOYclub zählt einen doppelten Eintrag
    nur einmal und hört innerhalb der Seite am ersten zu alten Eintrag auf (vorher erst nach der Seite, dann
    weggefiltert – gleiches Ergebnis).
11. JOYclub ClubMail-Liste über SC.Quelle.lesen (maxPersonen, Stopptag einschließlich). Drift: dieselbe Person aus
    zwei Gesprächen nur einmal; am ersten zu alten Gespräch Schluss statt Seite zu Ende lesen und danach filtern.
12. Blättern im Kern (SC.Quelle.blaettern): Poppen eigene Gruppen, Gruppenmitglieder (Liste und Verwaltung),
    Freunde/Favoriten, offene Beitrittsanfragen, Ignorierliste, Event-Teilnehmer, Event-Suche, Event-Gäste;
    JOYclub Gästeliste (GraphQL). Kein Verhaltensunterschied gewollt; Schleifenschutz überall gleich.
13. Weitere Listen auf SC.Quelle.blaettern: JOYclub Gruppenmitglieder (GroupMemberIds), Poppen Mitgliedersuche
    (user/search mit SearchGuard), Poppen Ignorierliste schrittweise (Schluss bei einer Seite ohne Neues).
14. Grenzen altern mit mir: eine Rechnung im Kern (SC.Regeln.schiebe) für die globalen Regeln und JOYclubs eigene Grenzen;
    Poppens tote Kopie (shiftLimits) entfernt.
15. Typwechsel: Entscheidung im Kern (SC.Blockieren.typwechsel, ein Wortlaut „Typ geändert: A → B“). Drift behoben: Poppen
    passte die Notiz bei geänderter Bezeichnung nicht an (JOYclub schon); Poppens Fickliste-Vermerk hatte ein eigenes Format.
16. Notizen im Kern (SC.Notiz.text/lesen): JOYclubs und Poppens Sperr-Notizen aus einer Vorlage-Rechnung; Erkennen je
    Plattformwort (Poppen nur „geblockt am“, wie bisher).
17. xHamster-Listen auf SC.Quelle.blaettern: Kontolisten (xhListeAlle), Video-/Short-/Fotolisten eines Profils (listPages),
    Galeriefotos (galleryPhotos), Abgleich der Blockierliste (blockSync, mit Abkürzung beim kurzen Abgleich).
18. Tab-Sperre im Kern (SC.Sperre: nehmen mit Gegenprobe, Lebenszeichen alle 5 s, freigeben, fremd): Poppens Lock,
    Video-Wächter und Lebendprüfung der Fickliste. Drift behoben: Video-Wächter und Lebendprüfung nahmen die Sperre
    ohne Gegenprobe (zwei Tabs konnten gleichzeitig laden). Dazu EroNitys Abgleich der Ignorierliste (ern_ign_lock).
    JOYclubs Hauptsperre (jaf_lock) bleibt vorerst: viele Stellen lesen und schreiben ihr Format direkt (owner/what/url),
    u. a. das Lebenszeichen der Warteliste – Umstellung nur mit Gerätetest.
19. Scan-Sperre der Hintergrundscans (sc_scans_lock) auf SC.Sperre: je Plattform ein Schlüssel `sc_scans_lock:<pf>`,
    90 s Gültigkeit, Lebenszeichen und Freigabe beim Verlassen der Seite aus dem Kern (vorher eigene Puls-Liste alle 20 s,
    ohne Gegenprobe beim Nehmen). Test: lebender fremder Tab sperrt, verwaister nicht, nach dem Lauf frei.
20. Verschlüsselte Datenbank im Kern (SC.Tresor: ein Datensatz je Eintrag, Schlüssel/Suchindex als HMAC, Inhalt AES-GCM,
    Schlüssel im Tampermonkey-Speicher). Herausgelöst aus Poppens „Lokaler Datenbank“, Format auf der Platte unverändert
    (Poppen: keyval-cache, Ablagen a–e, vaf2_dbk). Grundlage für das gemeinsame Gedächtnis (nächster Schritt), auf das
    danach JOYclubs 64-Block-Gedächtnis umzieht.
21. Gedächtnis aller Mitglieder im Kern (SC.Gedaechtnis: Zwischenspeicher, gebündeltes Schreiben nach 2 s und beim
    Verlassen, Kanal zu anderen Tabs, Nick-Suche über den Index). Poppens „Members“ nutzt es unverändert.
22. JOYclubs Gedächtnis-Speicher im Kern (SC.Blockspeicher: Listen in 64 verschlüsselten Blöcken, Schreib-Journal,
    Sperre und Kanal über Tabs, Rettungsanker, Ablage für Bilder/Archiv). Format unverändert; was nur JOYclub hat
    (Kontobindung, Rückfragen, Meldungen) kommt über Optionen.
23. Rettungsanker im Kern (SC.Anker: gepackte Blöcke im Tampermonkey-Speicher, nur gewählte Felder, Zusätze wie Warteliste
    und Archiv, Wiederherstellen mit Rückfrage). Poppens Spiegel nutzt es mit denselben Schlüsseln (vaf2_mir_…).
    Damit liegen beide Rettungsanker (JOYclub im Blockspeicher, Poppen hier) im Kern – Ausgangspunkt für die Speicherarbeit.
24. „Ich“ in der gemeinsamen Ablage im Kern (SC.Ich.eintragen/liste); JOYclub und Poppen trugen sich bisher je mit eigener
    Kopie ein. Textvorlagen-Abgleich bleibt vorerst je Plattform: JOYclub ist dort Server-maßgeblich (Regelwerk 3.2/3.3),
    Poppen führt drei Wege zusammen. Nutzer 13.12.: beide sollen künftig gleich abgleichen – als finaler Schritt des Umbaus.

## Schritt 25: Kontobindung (SC.Kontobindung)

Der Ablauf (gleiches Konto, fremdes Konto, Übergabe binnen 7 Tagen, Neuinstallation über den Besitzer im Gedächtnis,
Zuordnen-Frage, App still nachführen, Schnellweg mit Hintergrundprüfung) liegt im Kern. JOYclub (`ownerGate`) und
Poppen (`Owner.check`) liefern nur Speicher (`jaf_owner` / `vaf2_owner`, unverändert), Fragen und Hinweis.
Angeglichen (Code Drift): Weggeklickt heißt auf beiden Plattformen „später wieder fragen“ (Poppen wertete das als „Nein“);
die App entfernt eine liegengebliebene Übergabe auch auf JOYclub. Test: framework.test „Framework 25“.

## Schritt 26: Rekorder der Testkonten (SC.Rekorder)

Testkonto-Erkennung (`testkonto`), Senden an Home Assistant (`senden`: höchstens alle 25 Minuten, nur bei Änderungen,
von Hand immer) und der Scan-Lauf (`scanLauf`) liegen im Kern; vorher je eine Kopie in JOYclub, Poppen und xHamster.
Die Plattformen liefern Speicher (Schlüssel unverändert), Schritte und Meldungen. Angeglichen: alle drei werten jetzt die
verschlüsselte Antwort von Home Assistant aus (vorher nur xHamster) und melden eine Ablehnung als Fehler.
Test: framework.test „Framework 26“.

## Schritt 27: Haushalt freigeben (SC.Blockieren.haushaltFreigeben)

Steht ein Konto des Haushalts in der Sperrliste der Plattform, wird es entsperrt – vorher je eine Kopie in JOYclub,
Poppen, xHamster und EroNity. Angeglichen: jede Freigabe steht jetzt auf allen Plattformen gleich im Fehlerprotokoll.
Test: framework.test „Framework 27“.

## Textvorlagen (letzter Schritt, Vorgabe Nutzer 13.12.)

JOYclub hat beim Abgleich der Textvorlagen weiter Vorrang: Änderungen in JOYCE oder in einem Browser ohne Skript erfährt
weder HA noch die App. Konflikt → die JOYclub-Fassung gewinnt, die andere geht in den Papierkorb. Poppens Zusammenführen
reiner Ergänzungen darf nur greifen, wo keine JOYclub-Fassung verloren geht.

## Vorgabe Nutzer 13.12. 10:34/10:35

Ohne Rückfragen weiter: Umbauen → eigene Tests → Testübergabe an den App-Chat → Ergebnis selbst abholen → weiter.
Rein kosmetische Änderungen gehen wir am Schluss gemeinsam durch.

## Schritt 28: Textvorlagen-Abgleich (SC.Textvorlagen)

Ein Ablauf im Kern für JOYclub (`shTplSync`) und Poppen (`TplSync`); gespeicherte Formate unverändert (JOYclub
`jaf_sh_tpl` { sid: { rev, h, note } }, Poppen `vaf2_tpl_remote`, Poppen-Einträge ggf. mit `_lid`). Regeln:
nur eine Seite geändert → übernehmen; beide geändert → JOYclub hat Vorrang (Konflikte, auch beim Schreiben), ohne
JOYclub-Beteiligung reine Ergänzungen zusammenführen, sonst die neuere Fassung; Verlierer → Papierkorb.
Angeglichen (Code Drift): Poppen verknüpft gleiche Vorlagen beim ersten Abgleich statt ein Doppel anzulegen; Poppen
übernimmt eine JOYclub-Fassung bei einem Konflikt (vorher gewann die neuere); push und pull laufen als ein Abgleich.
Tests: framework.test „Framework 28“ (zwei Plattformen gegen eine nachgebaute Ablage), api.test „Textvorlagen“.

## Für den Schluss gesammelt (kosmetisch, Nutzer 13.12.: am Ende gemeinsam durchgehen)

- Rekorder-Menüs einheitlich (test28): gleiche Einträge und Namen auf JOYclub, Poppen, xHamster (Scan-Lauf starten/anhalten,
  jetzt an HA senden, exportieren, leeren, HA-Adresse), gleiche Rückmeldung (Einblendung mit Dateiname und Größe statt alert).
- Poppen „Sync“: Gesamtzahl bzw. Fortschritt in Prozent beim Lesen (test28-Nachtrag).
- EroNity „Ignore-Liste jetzt abgleichen“: eigene Fertig-Meldung (test28-Nachtrag).

## Schritt 29: Dateien (SC.Datei)

Speichern (`speichern(name, inhalt, typ)`), Text-Datei wählen (`waehlenText`) und Zeitstempel im Kern; ersetzt sieben eigene
Kopien (Altdaten, Fickliste-Export, JOYclub-Sicherung und Fickliste, Poppen download/pickFile, xHamster Rekorder und Sicherung).
Dateinamen und Inhalte unverändert. Test: framework.test „Framework 29“.

## Schritt 30: Termin-Zeilen (SC.Termine)

Ein Leser für die gemeinsame Termin-Datei („wann - wo - was - Link“) statt drei Fassungen (JOYclub, Poppen, xHamster).
Drift behoben: JOYclub kannte keine Zeiträume und ließ laufende Termine weg; zweistellige Jahre jetzt überall;
xHamster sortiert wie die anderen nach Beginn; JOYclub-Links überall vereinheitlicht. Test: framework.test „Framework 30“.

## Schritt 31: Prüflauf, gemeinsame Zeilen (SC.Prueflauf)

Konto, Kontobindung, gemeinsame Ablage, Fickliste, Textvorlagen, Termin-Datei und Home Assistant prüft der Kern für
JOYclub, Poppen und xHamster gleich; die Plattformen hängen ihre eigenen Prüfungen an. Drift behoben: JOYclub prüft jetzt
auch Termin-Datei und Home Assistant, Poppen Textvorlagen und Termin-Datei, xHamster die Fickliste gleich wie die anderen.
Test: framework.test „Framework 31“.

## Speicher 1: Rettungsanker zugeschnitten (Poppen, Format 3)

Im Anker nur noch, was nach einem Datenverlust zählt (ohne Sichtungen, letzten Login, Anmeldedatum, Stadt, Mitgliedschaft,
Entfernung, auto und die Notiz in blk – die steht in Poppens Ignorierliste). Gemessen an der Sicherung von SizeQueenAC
(200.608 Mitglieder): etwa 44 % der Rohdaten fallen weg. Zurückholen führt Objekte eine Ebene tief zusammen, damit
vorhandene Notizen bleiben. Test: framework.test „Speicher: SC.Anker mit zuschnitt“.

## Schritt 32: Abgleich der Sperrliste planen (SC.Sperrliste.plan)

JOYclub (runSync) und Poppen (runIgnoreJob sync-poppen/sync-script) planen den Abgleich im Kern; ausgeführt wird je Plattform.
Grundsatz Nutzer 13.12.: von Hand Gesperrte fasst der Abgleich nie an (nur vermerken). Drift behoben: JOYclub entsperrte bei
„Script hat Vorrang“ alle Unbekannten und sperrte von Hand Ignorierte nach; Poppen vermerkte von Hand Blockierte nicht.
„Fehlt auf der Plattform“ nur bestätigt (Poppen: Nummernliste). Tests: framework „Framework 32“, api „von Hand Blockierte“.

## Schritt 33: Moppel-Stufe und Vermessung im Kern (SC.Scans.moppelVon / vermessenMerken)

Eine Regel für alle Plattformen (Klarstellung Nutzer 13.12.): unsere drei Stufen benennen die Figur-Stufen der Plattform
um, soweit sie sich decken – xHamster „Large“, JOYclub „eher etwas mehr“, Poppen „Plus-size“ = Stufe 1; EroNity
Mollig = 1, Übergewichtig = 2 (`figur`). Eine eigene Vermessung (BMI) gewinnt immer; ohne Vermessung bleibt die Stufe
laut Profil. Drift behoben: EroNity „Übergewichtig“ zählte seit 0.15 nur als Stufe 1. Ob eine Plattform vermessen
kann, meldet ihr Adapter (`kann.vermessen`: JOYclub, Poppen, EroNity ja; xHamster nein – dort nur der Körpertyp).
`vermessenMerken` legt das Ergebnis einer Vermessung ab (Tatsache ins gemeinsame Gedächtnis, Stufe je eigenem Ich);
JOYclub, Poppen und EroNity nutzen es (EroNity merkt ohne Angaben „kein Moppel“, Stufe 0, wie bisher). Kleine Angleichung: Poppen merkt bei vorhandener Größe den BMI aus der Figur, wenn die
Gewichtsspanne keinen lieferte (vorher leer).

## Schritt 34: Gruppen-Scan im Kern (SC.Gruppen.lauf)

Eine Schleife für JOYclub und Poppen: zuerst die am längsten nicht vollständig geprüften Gruppen (bei gleichem Stand die
Reihenfolge der Plattform), abgeschaltete fallen weg, „erledigt“ nur nach vollständigem Durchgang (nicht im Testlauf),
Pause zwischen Gruppen, Abbruch und schwere Fehler wie bisher. Was je Gruppe geschieht (JOYclub: Moderatoren, ehemalige
Moderatoren, Prüfen und Ignorieren; Poppen: Mitglieder blättern und einstufen), bleibt im Adapter.
Drift behoben: Poppen prüfte immer in Listenreihenfolge (ein abgebrochener Lauf begann wieder vorn) und brach bei einem
Fehler in einer Gruppe den ganzen Scan ab; jetzt wie JOYclub zuerst die ältesten, und eine fehlerhafte Gruppe wird übersprungen.

## Schritt 35: Leitung einer Gruppe im Kern (SC.Gruppen.leitung)

Ein Abgleich für JOYclub (Moderatoren) und Poppen (Besitzer und Moderatoren): wer die Gruppe leitet, steht auf der
automatischen Whitelist und wird entsperrt, wenn das Skript ihn gesperrt hatte; wer sie nicht mehr leitet, verliert diesen
Grund. Das eigene Konto wird übergangen. Plattform-eigen bleiben: wie vermerkt wird (JOYclub: dynamische Whitelist mit
Gruppenliste und erneuter Prüfung ehemaliger Moderatoren; Poppen: `auto.lead` je Mitglied), Entsperren und Notiz.
Kleine Angleichung: Poppen entfernt „nicht mehr in der Leitung“ jetzt je Gruppe sofort (vorher am Ende über alle Gruppen
nach Zeitstempel – gleiches Ergebnis, ohne zweiten Durchgang über das ganze Gedächtnis).

## Schritt 36: Name der Quallen-Liste im Kern (SC.Karte.quallenName)

Menüeinträge, Überschriften und Einstellungen aller Plattformen nennen die Liste gleich: Mehrzahl der höchsten
Moppel-Stufe aus den Einstellungen, sonst „Quallen“. Drift behoben: Poppen und xHamster fielen auf „XXL“ zurück,
JOYclub und EroNity auf „Quallen“.

### Schritt 37: alter JOYclub-Gruppen-Opa-Scan entfällt (test49)

Der Knopf „Opa-Scan starten“ auf /groups/ ging bisher in einen eigenen, seitenweise navigierenden Gruppen-Scan
(opaStart/opaStep/Entblocken auf /ignore/, Moderatoren-Notiz auf dem Profil). Das doppelte genau den JOY+-Scan
mit der Quelle „Gruppen“ (SC.Gruppen.lauf, SC.Gruppen.leitung). Der Knopf öffnet jetzt den JOY+-Scan; ein noch
gemerkter alter Lauf (jaf_opa.running) wird beim Laden nur beendet. Gruppen-Abzeichen (Datum „komplett geprüft“)
bleiben. Rund 220 Zeilen weniger.

- Kosmetik (für den Schluss): xHamster Konto-Menü „Requests“/„Messages“ englisch (xHamster-eigene Texte, test49).

### Schritt 38: Notiz-Teile im Kern (test52)

SC.Notiz.teile/fuegen/setzen: JOYclub (Zeilen) und Poppen (Abschnitte „ / “) entfernen eigene Teile und fügen einen neuen
an derselben Stelle ein (writeWhitelistNote, cleanOwnNote, noteWhitelisted, noteCleaned; grDecisionNoteText, gaSegs,
gaRemovedNote, Entscheidung zurücknehmen). Neu: „Entfernt aus …“ wird nicht doppelt angehängt, wenn es schon da steht.

- Kosmetik (für den Schluss): /groups/ „Opa-Scan“ in Zeile 2 ca. 8 px weiter eingerückt als „Kategorien“ (test51).

Prüfung nach dem Rückfall in test52 (13.12. abends): Aufrufer der Kern-Schritte 25–38 auf Typ-Fehler durchgesehen
(Sperrliste.plan erhält Maps, Termine.kommende/alle Formen wie vorher, Gruppen.lauf/leitung Rückgaben) – keine weiteren.

### Schritt 39: Tab-Kennung im Kern für vom Skript geöffnete Fenster (test54)

Fenster, die das Skript mit window.open öffnet (JOYclub „jaf-fresh-…“ beim Entsperren und Whitelisten), erben die
sessionStorage des Öffners. JOYclub vergab dort schon eine neue eigene Kennung, der Kern (SC.TAB_ID, Grundlage von
SC.Sperre für Scan-Sperre, Video-Wächter, Lebendprüfung) nicht: Das neue Fenster hielt fremde Sperren für eigene.
Drift behoben; „sc-fresh-…“ ist der Name für künftige Fenster aller Plattformen.

### Schritt 40: automatische Whitelist aus Listen im Kern (test55)

SC.AutoWhite.abgleich entscheidet, wann ein Listengrund (Freund, Favorit, Kontakt) wegfällt. Die Schonfrist ist eine
Eigenschaft der Plattform: JOYclub 30 Tage (die Kontakte-Seite zeigt Unsichtbare nicht), Poppen 0 (die Schnittstelle
liefert die ganze Liste). Verhalten unverändert; neue Tests für beide Plattformen.

### Schritt 41: kleine Helfer im Kern (test56)

SC.pad2, SC.rand, SC.norm (dazu SC.sleep): JOYclub, Poppen, xHamster und die Fickliste führten je eigene Kopien. Drift:
JOYclubs rand schloss die Obergrenze aus (Poppen ein); betrifft nur Wartezeiten (eine Millisekunde mehr möglich).
xHamsters norm (ohne Zusammenfassen von Leerzeichen) und die URL-Normierung der Fickliste bleiben eigen.

### Schritt 42: Datum und Uhrzeit im Kern (test57)

SC.datum (TT.MM.JJJJ), SC.uhrzeit (hh:mm), SC.isoTag (JJJJ-MM-TT): JOYclub (fmtTs, fmtDay, Gruppen-Abzeichen, Party-
Termine), Poppen (deDate/deTime/isoDay, Event-Termine, ddmmyyyy), Fickliste, Notiz-Vorlage, Geburtszeiträume und
Termine nutzen eine Rechnung. Formate unverändert.

### Schritt 43: Opa/Oma-Wörter im Kern (test58)

SC.OpaText (wort, text, ruhr, nachziehen): Ein eigenes Männerprofil schützt sich vor „Omas“, im Ruhrgebiet „Oppa“/„Omma“.
Vorher je Modul eigen: JOYclub (opaT, ruhrText, ruhrifyUi), Poppen (word), xHamster (OW), EroNity (omaT, omaTexte).
EroNity hat keine Ruhrgebiets-Erkennung (kein Wohnort), daher dort weiter nur Opa/Oma.

- Offen (test60): Poppen-Profilbesucher – Zahl in der Ausblenden-Leiste zählt nur den gezeichneten Ausschnitt der virtuellen Liste (oben 2, unten 3).

### Schritt 44: Grenzen je Quelle im Kern (test62)

SC.Regeln.grenzen/grenzenAus: Welche Grenzen für eine Quelle gelten (gemeinsame Grenzen → global, sonst Quelle bzw. suche;
Ausweichen interaktionen → global → aus). Vorher je Modul eigen mit unterschiedlichen Ausweichen (Moppel-Ziele erst global,
xHamster-Anzeige ohne Ausweichen → leer). Kern-Einstufung, Poppen limitsOf, xHamster (Scan, Einstellungen, Anzeige),
EroNity-Quallen-Suche und Moppel-Ziele nutzen eine Rechnung.

### Schritt 45: Bedarf des Hintergrundscans und Scroll-Kasten im Kern (test63)

SC.Scans.bedarf: eine Regel, wann Blockieren/Vermessen/Aufräumen nötig sind (JOYclub, Poppen, EroNity; JOYclub mit eigenem
Zusatzgrund Kommentare, EroNity mit festem „Anfragen“; Vermessen nur, wo die Plattform vermessen kann). xHamster bleibt eigen
(Aufräumen immer: Favoriten säubern). SC.scrollKasten ersetzt die Kopien in JOYclub und Poppen.

### Schritt 46: Eingabefelder der Seite beschreiben im Kern (test64)

SC.eingabeSetzen/eingabeEinfuegen: Wert so setzen, dass das Programm der Seite ihn sieht, und Text als eigene Zeile an der
Schreibmarke einfügen. Vorher sechs Kopien (JOYclub setValue; Poppen Nick-Feld der Blockierliste, Notizfeld, zwei
Einfügen-Varianten im Chat, Termin anhängen).
- Kosmetik (für den Schluss): Hinweis „Daten gehören zu einem anderen Konto“ sieht auf JOYclub (oben, schmal) und Poppen
  (unten, groß, mit ×) verschieden aus – Inhalt gleich; vereinheitlichen nur nach Nutzer.

### Schritt 47: AWO-Rechnung im Kern (test65)

SC.Awo.rechnen zählt und gewichtet (Anteil erwarteter Stufe-3-Gäste je Gruppe, gewichtet; Poppens unsichtbare Gäste als
Stufe 3, verteilt nach den sichtbaren Gruppen). Die Einstufung je Gast bleibt bei der Plattform: JOYclub zählt Gäste ohne
Alter als Stufe 3, EroNity lässt sie weg (offen für Nutzer: vereinheitlichen?).
- Kosmetik (für den Schluss): AWO-Zahl auf JOYclub „12,5 %“/„12 %“ (ohne Nachkommastelle bei ganzen Zahlen), auf Poppen immer
  „12,0 %“; Farben gleich, Plaketten gleich aufgebaut.

- Geklärt (14.12. nachts, test108): JOYclubs guests_scroll_data überlappt seine Seiten (40 je Seite, aber Wiederholungen); eine Party mit „Alle Gäste (666)“ lieferte 554 verschiedene Gäste – gleich bei Wiederholung, je Geschlecht (278/201/75 statt 294/222/75) und vereinigt. Mehr gibt die Schnittstelle nicht her. Die fehlenden zählen jetzt im AWO als Stufe 3 (wie Gäste ohne Alter), verteilt wie die geladenen; Tooltip nennt die Zahl.

- Entschieden (Nutzer 14.12.): AWO – Gäste ohne Alter überall Stufe 3 (EroNity angepasst, test69). jaf_lock später mit PC-Test. Kosmetik am Schluss.

- Befund Paaralter (14.12.): Poppens Listen und user/info liefern bei Paaren je Person ein Alter (age[i] ↔ user_trait.gender[i]); fehlt eins: 126 / Geburtsjahr 1900. Sugar-Erkennung funktioniert damit bei Paaren mit zwei Angaben. test70: Paar mit einer gültigen Angabe nutzt die Grenzen dieser Person (einzelWer). Offen: ob user/search ebenso zwei Alter liefert (Zähler im Debug-Protokoll).

## Befund 14.12. 10:55: Poppen zeigt alte Sperren weiter in der Suche
- SizeQueenAC-Suche Männer: zwei 57-Jährige standen auf Poppens Sperrliste (mit Opa-Notiz, gleichzeitig gesperrt, beide seit ~2 Monaten inaktiv) und erschienen trotzdem in der Suche.
- Test mit Nutzers Freigabe über Poppens eigene Oberfläche: `POST /v2-api/ignore/delete {nickname}` → 200, dann Menü „Diesen Popster ignorieren“ → `POST /v2-api/ignore/add {uid, nickname}` → 200 (dieselbe Anfrage wie BL.add des Skripts), Notiz danach per `ignore/comment/add` wiederhergestellt.
- Danach waren beide aus der Suche verschwunden. Frisch gesperrte (z. B. NEU-Profil) verschwinden sofort.
- Placeholder-Alter „2011 Jahre“ auf einer Suchkarte gesehen – noch nicht abgefangen (126/1900 werden es).

## Framework 48 (14.12.): JOYclub-Tab-Sperre über den Kern
SC.Sperre kennt `ueberSeiten` (kein Freigeben beim Verlassen, kein Selbst-Erneuern) und `lesen/setzen/erneuern`. JOYclub nutzt SC.TAB_ID und SC.Sperre(jaf_lock); altes Format {owner,…} gilt als fremd bzw. läuft nach 30 s ab. Zwei-Tab-Test durch Nutzer am PC.

## Vorgabe Nutzer 14.12. 11:59
Umbau in größeren Schritten: mehrere Änderungen sammeln, einmal gemeinsam testen und ausliefern, statt je Klick eine Testfassung. Nutzer bekommt eine Fassung erst, wenn sich ein ganzer Block für ihn zu testen lohnt.

## Mitglieder-Scan im Kern (Vorstellung Nutzer 14.12. 12:46)

Nutzer: PAL-Funktion „getPlatformFeatures“ (was die Plattform kann: Alter ohne Profilbesuch, Ignorierte in Suchen …),
Kern-Funktion „DoMemberScan“, die über PAL „ListMembers“ (nach Alter, Körperbau …) Mitglieder holt, bewertet und über
„GetMemberBMI“ vermisst bzw. „DoMemberBlock“ blockiert. Grob, darf sinnvoll abgewandelt werden.

Umsetzung (Namen wie im übrigen Kern):
- getPlatformFeatures = `SC.Plattform.kann(pf, …)` (gibt es schon) mit den Angaben `suche.zeigtIgnorierte`,
  `suche.trefferMax`, `suche.schritte`, `alter.ohneBesuch`, `vermessen`, `blockieren.notiz`.
- DoMemberScan = `SC.Mitgliederscan.lauf(pf, ctx)`: plant die Schritte (`SC.Suche.schritte`), blättert, bewertet
  (`SC.Regeln.einstufen`, Whitelist, Haushalt, schon gesperrt), zählt (`SC.Scans.zahlen`), blockiert bzw. reiht ein.
- Adapter-Methoden (alle optional): `mitglieder({ schritt, seite })` → `{ liste: [{ id, nick, g, ages, land, gk }], weiter }`
  (ListMembers), `gesperrt(m)`, `blockieren(m, notiz)` (DoMemberBlock), `vermessen(m)` (GetMemberBMI), `merken(m)`.
- Reihenfolge der Umstellung: xHamster → EroNity → Poppen → JOYclub (vom einfachsten zum umfangreichsten);
  Stand und Fortsetzen über Seitenwechsel übernimmt der Kern.

## Ausgaben: Build im Kern, Draw im PAL (Nutzer 14.12. 12:53)

Kernroutinen liefern Rohdaten (Position im Scan, gefunden, schon blockiert/vermessen, zu blockieren/vermessen …) an
Kern-Bauroutinen, die Aufbau und Reihenfolge festlegen; PAL-Zeichenroutinen zeichnen das im Look'n'Feel der Plattform
an passender Stelle.

| Nutzer | Umsetzung |
|---|---|
| BuildScanProgress | `SC.Scans.zahlen(roh)` (Zeilen der Tabelle, feste Reihenfolge, Plattform-Eigenes hinten) und `SC.Scans.zeile(roh)` (eine Zeile für Rekorder/Statuszeilen) |
| DrawScanProgress | `SC.ScanDialog.lauf(…)` mit dem Stil der Plattform (`STIL[pf]`: Akzent, Rundung, Schrift); ein Adapter kann eine eigene Zeichnung liefern (`SC.Plattform.setzen(pf, { zeichne: { scan } })`), sonst gilt die des Kerns |
| BuildSettings / DrawSettings | als Nächstes: Einstellungsseiten aus einer Beschreibung im Kern (Abschnitte, Zeilen, Steuerelemente), gezeichnet je Plattform |

Rohdaten des Mitglieder-Scans: `SC.Mitgliederscan.lauf` führt den Stand (gesehen, Treffer, schon blockiert, blockiert,
Fehler, Gründe je Übersprung); die Plattform ruft daraus `SC.Scans.zahlen` für ihr Fenster.

## Einstellungsseiten: Bestandsaufnahme (14.12.)

| JOYclub | Poppen | xHamster | EroNity |
|---|---|---|---|
| Grenzen und Blockieren | Männer / Frauen / Paare (je Karte) | Altersgrenzen | Grenzen und Blockieren |
| – | Automatik | – | – |
| (in Grenzen) | Moppel-Liebhaber | (in Altersgrenzen) | (in Grenzen) |
| (Allgemein) | (Allgemein) | Whitelist | (Allgemein) |
| Scans | Scans | Scans | Scans |
| Ausblenden | Ausblenden | Ausblenden (ganz oben) | Ausblenden |
| AWO-Faktor | AWO-Faktor | – | – |
| Ignorierliste, Wer ignoriert mich? | Gruppen | Blockierliste und Interaktionen | – |
| Allgemein | Allgemein | Anzeige, Home Assistant | Allgemein (Whitelist, Home Assistant) |
| Sicherung | Sicherung | Sicherung und Prüflauf | – |
| API-Rekorder, Abgleich, Betrieb, Kontobindung | – | – | – |

Vorschlag einheitliche Reihenfolge (BuildSettings): 1 Grenzen und Blockieren · 2 Moppel-Liebhaber · 3 Whitelist ·
4 Scans · 5 Ausblenden · 6 AWO-Faktor (nur mit Partys) · 7 Plattform-Listen (Ignorier-/Blockierliste, Gruppen, Wer
ignoriert mich) · 8 Allgemein (Anzeige, Home Assistant) · 9 Sicherung und Prüflauf · 10 Fehlersuche (Rekorder,
Abgleich, Betrieb, Kontobindung). Abschnitte, die eine Plattform nicht kann, fallen weg; Reihenfolge bleibt.

## Schritt 49 (14.12.): Event-Scan im Kern (SC.Eventscan.lauf)
Der Kern geht die Events durch (Stopp, Übernahme durch ein anderes Gerät, Lebenszeichen für die Geräte-Sperre, Pause
zwischen zwei Events, Fortsetzen ab `start`); die Plattform macht ein Event (`ereignis(ev, i)` → `'stop'` | `'weiter'` |
sonst). JOYclub (Party-Scan, bgEvRun) und EroNity (Quelle „Events“) laufen darüber. Poppen: Events folgen, sobald es dort
einen Event-Scan gibt. Abgenommene Fenster (JOYclub-Party-Scan) bleiben unverändert.

## Framework 50/51 (14.12. nachts)
- Kern: SC.warten (JOYclub, Poppen, xHamster je eigen), SC.Awo.farbe (JOYclub, Poppen, EroNity), SC.xxlSvg (Poppen, xHamster), SC.moppelGesucht (Poppen, xHamster).
- Kern: SC.Vormerkliste + SC.alterSeit. xHamster nutzt sie; EroNity hatte den Schalter „vormerken“ ohne Liste und hat jetzt eine (Alter zählt ab dem Vormerken als Untergrenze weiter, fällige gehen zu Beginn eines Blockier-Laufs auf die Warteliste). JOYclub (jaf_watch, Personen je Pfad) und Poppen (IndexedDB) bleiben vorerst eigen.

## Framework 55–57 (15.12. nachts, test115–test117)
- 55: Smiley-Tabellen und -Übersetzung (JOYclub smToJoy, Poppen translateSmileys/smileysToUnicode) → `SC.Smileys` (MAP, uebersetzen, zuUnicode, nachLaenge, EMOJI_ANFANG). Vergleichstexte für die Abgleich-Prüfsummen (JOYclub smNorm, Poppen stripSmileys) bleiben bewusst unverändert, sonst sähen alle Vorlagen beim nächsten Abgleich geändert aus.
- 56: `SC.Kennwort` (PBKDF2-SHA256 → AES-GCM) ersetzt flEncrypt/flDecrypt und encryptJSON/decryptJSON; `SC.Vorlagen.dateiSchreiben/dateiLesen` ersetzen die Dateiköpfe und das Lesen auf beiden Seiten. Dateiformat unverändert, beide Seiten lesen die Datei der anderen.
- 57: `SC.Einstellungen.kontobindung/betrieb` im Zeilenmodell von `sicherung()` ({ titel, text, stand, knoepfe: [{ text, fn, aus, frage }] }); je Plattform ein Zeichner (zeilenJoy, zeilenPop, zeilenXh, zeilenErn) für Sicherung, Kontobindung, Betrieb. Dabei gefunden: xHamster-Einstellungen verdrahteten seit test103 nichts hinter „Home Assistant speichern“ (Hilfsfunktion vor der Definition) – behoben.
- Offen aus „Betrieb überall“: xHamster und EroNity haben noch keinen „Lauf zurücksetzen“ (kein gemeinsamer Laufzustand zum Zurücksetzen). Kommt mit dem Schritt Wartelisten/Blockier-Läufe.
- Noch nicht im Kern (Textvorlagen): Papierkorb (JOYclub im Abgleich-Stand, Poppen eigener Speicher) und das Mischen beim Import (JOYclub mit Basis-Prüfsummen, Poppen einfacher) – kommt mit dem „finalen Schritt“ gleicher Abgleich auf beiden Seiten (Nutzer 13.12.).

## Framework 58 (15.12.): Textvorlagen einlesen im Kern (SC.Vorlagen.importieren)
Der Ablauf beim Einlesen einer Textvorlagen-Datei steht jetzt im Kern. Bis 0.18 hatte ihn nur JOYclub vollständig. Die Plattform liefert ihren Bestand und führt die Schritte aus (anlegen, löschen, ändern), der Kern entscheidet:
- Gleiche Kennung oder gleicher Name bedeutet dieselbe Vorlage.
- In der Datei gelöscht: hier ebenfalls löschen, wenn die Vorlage seit dem gemeinsamen Stand unverändert ist, sonst fragen.
- Hier gelöscht und in der Datei seitdem unverändert: nicht wieder anlegen.
- Nur eine Seite geändert: deren Fassung gilt. Beide geändert: mischen, wenn das geht, sonst fragen.
- Modus „ersetzen“: Was nicht in der Datei steht, kommt in den Papierkorb.

Code Drift behoben (Poppen):
- Der Import ging nur nach Namen und hängte geänderte Texte an. Jetzt gelten Kennungen, Löschmarken und ein gemeinsamer Stand je Partnerkonto (`tpl_file_base`).
- Der Export enthielt nur Name und Text. Jetzt enthält er Kennung, Stand und Löschmarken aus dem Papierkorb.
- Poppens Kennungen werden nicht umgeschrieben, weil die Ablage sie kennt. Der gemeinsame Stand gilt für beide Kennungen.

Tests: framework.test „SC.Vorlagen.importieren …“ und „Poppen: Textvorlagen-Import über den Kern …“.

## Framework 59 (15.12.): Sonderseiten im Kern, Merkmalswerte, Zwischenablage
- `SC.Sonderseite`: `bis(text)` liest die Uhrzeit aus dem Wartungstext. `wartung(pf, text)` bestimmt, wann neu geladen wird: Uhrzeit laut Seite, sonst der feste Wert der Plattform (PAL `wartungMin`), sonst 5, 10 … 30 Minuten. `nichtGefunden(pf)` lädt einmal neu und hält dann an. JOYclub und Poppen nutzen das. Poppen liest jetzt auch die Uhrzeit aus der Wartungsseite.
- **Fehler seit test100 behoben:** `SC.Plattform.merkmal()` liefert nur ja/nein. ersterScanMax, haMeldungen, moppelUnterstufe und wartungMin wurden darüber gelesen und ergaben „true“ statt ihres Werts. Folgen: Der erste Lauf einer Liste brach nach einem Eintrag ab, Poppen wartete bei Wartung 1 statt 15 Minuten, die Moppel-Unterstufe und die HA-Meldungsnamen fehlten. Neu ist `SC.Plattform.wert(pf, name, standard)`.
- `SC.kopieren`: Die Zwischenablage nutzt zuerst GM_setClipboard, also in der App die Android-Zwischenablage. Poppens Textvorlagen-Export nahm nur navigator.clipboard und lief in der App ins Leere.

## Schönheitsfehler: Entscheidungen (Nutzer 15.12.)
- Bezeichnungsfelder am Handy zweispaltig (Einzahl | Mehrzahl) auf JOYclub, Poppen und xHamster, wie auf EroNity.
- JOYclub-Regler: Stehen die Griffe zusammen, gibt es eine gemeinsame Beschriftung („99–100“), und „aus“ ragt nicht über den Rand.
- xHamster: Die Auswahlfelder bekommen xHamsters dunklen, abgerundeten Stil.
- EroNity: Der leere Kasten unter den Schaltern bei „Frauen“ entfällt. Poppen: Die Beschriftung „Benutzer ist Moppel-Liebhaber“ steht über dem Schalter.
- AWO-Faktor überall als ganze Zahl („12 %“).
- Hinweis „Daten gehören zu einem anderen Konto“ überall wie auf Poppen (unten, groß, mit ×).
- xHamster: „Requests“/„Messages“ werden mit „Bedienung auf Deutsch“ zu „Anfragen“/„Nachrichten“.
- Rekorder-Menüs (nur Debug-Fassung) auf JOYclub, Poppen und xHamster gleich, Rückmeldung als Einblendung.
- Poppen „Sync“ zeigt den Fortschritt in Prozent. EroNity „Ignore-Liste abgleichen“ meldet, wenn es fertig ist.
- JOYclub /groups/: „Opa-Scan“ bündig mit „Kategorien“.
- Poppen-Profilbesucher: Der Ausblende-Zähler zählt alle geladenen Einträge, nicht nur den gezeichneten Teil.

## Arbeitsweise ab 15.12. 14:39 (Nutzer)
- test141 ist die letzte Fassung auf v0.18/main. Größere Umbauten (u. a. gemeinsames Mitglieder-Gedächtnis) auf dem Zweig `dev`
  als 0.19.0-devN – nie auf main; Tests durch den App-Chat nur auf Note9/Note10. Produktivgeräte (Browser, S24, Note20) bleiben auf 0.18.
- Kleinere Fehler: nur genau dieser Fix als neue 0.18-Fassung auf v0.18 und main, danach in dev übernehmen.
- Offene Rückfragen halten nichts auf: sammeln, mit einer vertretbaren Annahme weiterarbeiten, später beantworten lassen.
- Sync-Daten (Home Assistant, F3-Einheiten, Textvorlagen, Fickliste …) dürfen nicht so verändert werden, dass 0.18 nicht mehr
  arbeiten kann: nur ergänzen, nichts umbenennen oder umdeuten, was 0.18 liest.
- Neue HA-Integration nur abwärtskompatibel; Neustart dafür erlaubt, dann alle anliegenden Updates mitnehmen (Checkliste).

## Frage 14 (Nutzer 15.12. „ja“, 16.12. erneut „ja“): Einstellungsseiten aus einem gemeinsamen Bauplan
Stand: Reihenfolge der Abschnitte, Titel, Experten-Abschnitte und die Zeilen von Sicherung, Kontobindung, Betrieb,
Sperrliste und Home Assistant kommen schon aus dem Kern (SC.Einstellungen). Offen sind die Zeilen der übrigen
Abschnitte (Moppel, Ausblenden, Grenzen, AWO, Scans & Whitelist, Gruppen, Anzeige) – jede Plattform baut sie selbst.

Plan (Zweig dev, Schritt für Schritt, je Schritt eine dev-Fassung):
1. Bauplan im Kern: `SC.Einstellungen.ZEILEN[abschnitt] = [{ id, titel, hilfe?, art }]` in fester Reihenfolge, Titel
   und Kurztext nur dort. Die Plattform liefert je id einen Baustein (`bausteine[id](zeile)`), fehlt er, fällt die Zeile
   weg (wie bei den Abschnitten). Zeichnen bleibt Sache der Plattform (Look'n'Feel).
2. Zuerst „Scans & Whitelist“ und „Anzeige“ (überall vorhanden, wenig Plattformlogik), dann „Gruppen“, „AWO“,
   „Moppel“, „Ausblenden“, zuletzt „Grenzen“ (größter Abschnitt, Profiltypen aus dem PAL).
3. Danach entfallen die Nachsortierungen per Beschriftung (z. B. ordnenJoy: rang()/verschieben()).
Gespeicherte Einstellungen ändern sich dabei nicht (nur der Aufbau der Seite) – 0.18 bleibt unberührt.

### Schritt 1 (dev14)
- `SC.Einstellungen.ZEILEN/zeilenRang/zeilenOrdnen/hilfe`: Reihenfolge der Zeilen und welche Zeilen ihren Erklärtext behalten – „Scans & Whitelist“ auf allen vier Plattformen daraus (vorher viermal eigene Regeln).
- Nutzer 16.12. 11:38: „Die App soll diesen Bauplan mit ihrem eigenen Aufbau übergehen“ → `window.__scBauplan` (vor dem Skript gesetzt) oder `SC.Einstellungen.bauplanSetzen(plan)`: reihenfolge, experten, zeilen, hilfe; Fehlendes bleibt wie im Kern.

### Schritt 1b (dev15)
- App-Chat dev14: Abschnitte, die ein App-Bauplan nicht nennt, bleiben dahinter in Kern-Reihenfolge (alle Plattformen gleich, nichts verschwindet).
- Nutzer 16.12. 12:25 (über den App-Chat): „Wer ignoriert mich?“ nicht in den Einstellungen, sondern neben dem Aufruf der Ignorier-/Blockierliste der Plattform – Kern `SC.WerIgnoriert.einhaengen(pf, { muster, oeffnen })`. JOYclub: Links auf /ignore; Poppen: Eintrag „Wer blockiert mich?“ direkt hinter „Blockierliste“ im Privatsphäre-Menü; xHamster: Links auf /my/blocked-users. EroNity: kann nicht erkennen, wer einen ignoriert – entfällt. Menüeinträge bleiben zusätzlich.

### dev16 (Aufträge des Nutzers über den App-Chat, 16.12. 12:36–12:52)
- Einheitlich „Ignorierliste“ (Titel, Stand „Ignoriert …“, „Ignorierliste abgleichen“, Hinweise; Menü „Wer ignoriert mich?“). Interne Quellenkennung „Blockierliste“ im Poppen-Gedächtnis bleibt (Daten von 0.18).
- Kein Scan-Start in den Einstellungen (xHamster „Opas blockieren“ entfernt).
- „Ausblenden“ heißt „Älteste ausblenden“, ohne Erklärtexte; nur sichtbar, wenn mindestens eine Gruppe die visuelle Einstufung an hat (SC.Einstellungen.sichtbar).
- „Gemeinsame Grenzen für alle Quellen“ → „Grenzen je Quelle“ (umgekehrt; gespeicherter Wert bleibt) auf JOYclub, Poppen, EroNity.
- dev17: „Sonstige Listen“ nicht mehr als Zeile (Wert bleibt bis zur Entscheidung des Nutzers); „Höchstens je Lauf blockieren“ (xHamster) entfällt, keine Obergrenze je Lauf.

## dev18 (Nutzer 16.12. 13:34/13:48)
- Kommentare EroNity: Opa-Kommentare unter Videos und Bildern ausblenden; „Löschen“ nur, wo die Seite es anbietet (eigene Galerien: Formular mit cjob), sonst wie „nur ausblenden“. xHamster: „Löschen“ = „nur ausblenden“; Kommentare unter Videos zählen jetzt als „Kommentare“.
- Freunde/Abonnenten anderer Profile und Karten auf Profil-, Video- und Startseiten zählen als „Gruppen“ (xHamster, EroNity, JOYclub-Freundeslisten fremder Profile).
- Eigene Freundesliste blendet nie aus (JOYclub eigene /profile/friends, xHamster /my/friends und /my/blocked-users, EroNity mycontacts.php; Poppen /friends war schon nur Anzeige).
- Neu im Kern: Einstellung „Freundschaftsanfragen“ (Ausblenden | Ablehnen). Ablehnen klickt den Ablehnen-Knopf der Zeile, je Zeile einmal. Angebunden: Poppen /friends/requests, xHamster /my/friend-requests. Offen: Seiten der Freundschaftsanfragen auf JOYclub und EroNity (App-Chat sucht).
- „EroNity-Körperbau“ entfernt (Plattform-Eigenschaft, nichts einzustellen): Vermessen ist immer an.
- dev19 (App-Auftrag 16.12. 13:38, Nutzer): xHamster ohne „Tiefenscans auch sichtbar“ (keine Profilbesuche sichtbar); „Länder“ steht an seiner Stelle.
- dev20: xHamster lehnt Anfragen über die Schnittstelle ab (friends/friendship decline, wie der Interaktionen-Scan); EroNity ohne Zeile „Freundschaftsanfragen“ (keine Seite dafür). Poppen-Adresse der Anfragen offen (/friends/requests ist 404).
- dev21 (Nutzer 16.12. 14:59): Abschnitt „Anzeige“ (Party-Termine) steht direkt unter „Home Assistant“, im Experten-Bereich.
- dev22: xHamster-Anfragezeilen (.friends-block-item) werden bewertet (App-Chat: vorher kein data-sc-ab). Poppen-Anfragenadresse erst bei vorliegender Anfrage ermittelbar.

### Schritt 2 (dev23)
- `SC.Einstellungen.ZEILEN` jetzt auch für moppel, ausblenden, grenzen, awo, gruppen. Alle vier Plattformen ordnen jeden Abschnitt danach (JOYclub Tabellen, Poppen Karten, xHamster Raster, EroNity Zeilen; Grenzen nur der obere Teil, Gruppen Männer/Frauen/Paare darunter bleiben).
- `zeilenOrdnen`: label === null hängt ein Element an die Zeile davor (Wertspalte, Unterzeile).
- Sichtbare Änderungen: JOYclub „Freundschaftsanfragen“ jetzt am Ende von „Älteste ausblenden“ (stand oben), JOYclub „Gruppen“: „Verwaltete Gruppen“ vor „Beim Gruppen-Scan prüfen“ (wie Poppen).
- Die App übergeht die Zeilenfolge wie bisher mit `bauplanSetzen({ zeilen: { abschnitt: [Muster | null] } })`.

### Schritt 3 (dev24, Nutzer 16.12. „Schritt 3 jetzt“)
- JOYclub und Poppen bauen jede Zeile gleich im Abschnitt des Kerns (`sec(k)` bzw. `secP(k)`, Titel aus `SC.Einstellungen.titel`). Die alten Sammelabschnitte „Allgemein“, „Scans“ und „Automatik“ entstehen nicht mehr.
- ordnenJoy/ordnenPop erkennen nur noch Abschnitte an den Kern-Titeln, ordnen sie und sortieren die Zeilen nach `ZEILEN`/`HILFE`. Kein Umhängen von Zeilen nach ihrer Beschriftung mehr (Ausnahme: Poppens Experten-Kasten für Rekorder/Betrieb-Zeilen, die andere Teile des Skripts dort einhängen).
- xHamster und EroNity bauten schon über `SC.Einstellungen.bauen` je Abschnitt.
- JOYclub: Die Zeile, die „Freundschaftsanfragen“ nach oben schob (insertBefore), ist entfernt.

## Offene Frage 15 (Nutzer 16.12.: Kopie entfernen) – dev25
- Kein Spiegel der sechs JOYclub-Listen mehr im gemeinsamen Gedächtnis (LISTEN_MEM/LISTEN_SPIEGEL = null). Die Listen bleiben im Blockspeicher des Kerns (Format von 0.18, unverändert).
- Einmaliges Aufräumen: IndexedDB „jaf-mit“ gelöscht, GM-Schlüssel jaf_mit_* entfernt, Merker jaf_mit_weg. 0.18 hat beides nie benutzt.
- SC.ListenSpiegel bleibt im Kern (getestet), wird aber von keiner Plattform mehr benutzt.
