# Einstellungen angleichen – Entscheidungen Nutzer (14.12.2026, Abschnitt für Abschnitt)

1. Moppel-Liebhaber: wie Poppen (Schalter, farbiger BMI-Regler, Bezeichnungen, Suchradius, Profiltypen); Plattform-Eigenes bleibt zusätzlich.
   Achtung: Poppen zeigt vier statt drei Stufen, weil Poppen selbst mehr Körperbau-Stufen hat und wir dort zwei überlagern statt einer. Die Zahl der Stufen kommt also aus dem PAL der Plattform, nicht fest drei.
2. Ausblenden: Zeile „Höchste Altersstufe ausblenden“ überall weg (nur JOYclub hatte sie); Zeilen kommen aus dem Kern.
3. Grenzen und Blockieren: wie JOYclub. Je Gruppe zwei Regler (Visuell | Ignorieren ab); „Ignorieren ab“ nur sichtbar, wenn „Ignorieren aktiv“ an ist (so schon JOYclub/Poppen/EroNity; xHamster zeigt beide immer → angleichen). Profiltypen je Plattform aus dem PAL. „Eigene Grenzen“ bleibt JOYclub-eigen. Sugar-Zeilen wie JOYclub.
4. AWO-Faktor: wie JOYclub (Tabelle Stufe 1/2/3 × Männer/Frauen/Paare + Gewichtungsregler); EroNity bekommt den Abschnitt; xHamster ohne (keine Events).
5. Scans & Whitelist: wie JOYclub (Whitelist bearbeiten, Automatische Whitelist anzeigen, Warteliste Anzeigen/Jetzt abarbeiten/Leeren, Hintergrundscan, Tiefenscans); Plattform-Eigenes (Rangfolge/Limit, Länder, Höchstens je Lauf, Letzter Lauf) am Ende des Abschnitts.
6. Gruppen: wie Poppen (Verwaltete Gruppen + Beim Gruppen-Scan prüfen, „neu laden“); EroNity bekommt den Abschnitt; xHamster ohne (keine Gruppen).
7. Interaktionen (nur xHamster): Abschnitt entfällt, läuft im xHamster+-Scan mit.
8. „Wer ignoriert mich?“: raus aus den Einstellungen, als Menüeintrag (öffnet die Liste derer, die einen ignorieren/blockieren – kein Scan), wie auf Poppen schon vorhanden; auf allen Plattformen, wo erkennbar.
9. Sperrliste: überall wie xHamster – Abschnitt „Blockierliste“/„Ignorierliste“ (Name wie die Plattform) mit Stand, Vorgemerkt, Abgleichen auf allen vier.
10. Anzeige: Party-Termine (Datei wählen) wie JOYclub auf allen vier – auch EroNity und xHamster (xHamster: Termine zum Anhängen an Nachrichten). xHamster-Schalter „Opas in der Dating-Suche ausblenden“ wandert nach „Ausblenden“ (Suchen und Mitgliederlisten).
11. Sicherung: drei Zeilen überall (umgesetzt in test101); Knopf „Fickliste-Bilder einlesen“ auf allen vier (gesperrt, wo es noch nicht geht). Speichern/Abbrechen-Position unverändert (keine Entscheidung).
12. Home Assistant: wie EroNity – Feld + „Speichern“, Erklärtext kurz, auf allen vier (JOYclub ohne „und senden“/Hinweis, Poppen und xHamster mit Knopf).
13. Kontobindung: angeglichen (test101).
14. Betrieb: wie JOYclub überall – nur „Lauf zurücksetzen“; Poppens „Wartungsseite“ wird fest im PAL (keine Einstellung).

## Umsetzung test104
- 9 Sperrliste: überall Stand (Ignoriert/Blockiert · davon vom Skript · abgeglichen), Vorgemerkt, „<Liste> abgleichen“ (Kern SC.Einstellungen.sperrStand). EroNity: Vormerkliste gibt es noch nicht („noch nicht verfügbar“).
- 1 Moppel: farbiger BMI-Regler mit Legende im Kern (moppelRegler) auf JOYclub, xHamster, EroNity; Bezeichnungen als eigene Zeile. Poppen-Unterstufe „Plus-Size“ über PAL moppelUnterstufe.
- 4 AWO: Poppen als Raster wie JOYclub, EroNity neu (Raster + Gewichtungsregler).
- 5 Scans & Whitelist: xHamster „Whitelist bearbeiten“ + „Automatische Whitelist anzeigen“; EroNity Warteliste Anzeigen/Leeren.
- 8 xHamster-Menü „Wer blockiert mich?“.
- Offen: 6 Gruppen (EroNity, JOYclub „Verwaltete Gruppen“ – Funktion fehlt noch), 10 Termine an xHamster-Nachrichten anhängen.

## Umsetzung test109 (14.12. nachts)
- 6 Gruppen auf EroNity: Abschnitt „Gruppen“ mit „Gruppen-Leitung“ (Besitzer aus mygroups.php, Moderatoren aus groupmember.php; automatische Whitelist, einmal am Tag gelesen, „neu laden“) und „Verwaltete Gruppen“ (Gruppen, die ich besitze/moderiere; Schalter „Mitglieder whitelisten“, Mitglieder aller Seiten).
- Noch offen: Entsperren von Gruppen-Leitung, die das Skript gesperrt hatte (Poppen macht das über SC.Gruppen.leitung); „Beim Gruppen-Scan prüfen“ – EroNity hat keinen Gruppen-Scan (Mitgliederlisten ohne Alter); JOYclub „Verwaltete Gruppen“.
- test110: EroNity „Textvorlage einfügen“ im Nachrichtenfeld (Termine + Textvorlagen aus der gemeinsamen Ablage, Kern SC.Vorlagen; fügt nur ein). Punkt 10 (Termine an xHamster-Nachrichten) war schon vorhanden (Textvorlagen-Knopf zeigt „Termine“ zuerst).
- test110: JOYclub „Verwaltete Gruppen“ – der Gruppen-Scan erkennt Gruppen, in denen das eigene Konto Moderator ist; deren Mitglieder kommen auf die automatische Whitelist („Verwaltete Gruppe: …“), dort wird niemand ignoriert. Einstellungen → Gruppen: Liste mit Haken „Mitglieder whitelisten“.
