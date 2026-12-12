# Sammler 0.18.0

Umsetzung erst nach „Leg los“.

## Hauptthema: gemeinsames Framework für JOYclub und Poppen

Plan: `docs/framework-0.18.md` (Nutzer, 12.12.2026). Eigene JOYclub-Einstellungen bleiben; Code Drift beim Vergleich vorher/nachher beachten.

## Aus 0.17 verschoben (Nutzer, 12.12.2026)

- Poppen Kontaktanzeigen: Woher kommt der Autor?
- Poppen Gruppen und Startseite: Wird der Ring um das Profilbild abgeschnitten?
- Poppen Events: Liste „Interessiert“ an einem Event mit Interessierten prüfen.
- Poppen: Rahmen und Pillen bleiben unter der unteren Navigationsleiste (z-index).
- Folgen der Grundsätze vom 12.12.2026 (siehe `sammler-0.17.md`): Quallen-Seite und Fickliste mit Poppens Karte,
  Dialoge und Bedienelemente nach Vorbild der Plattform, Statusknöpfe und Sortierung je Plattform.
- Umbau: restliche Seiten mit eigenem Aufbau auf den gemeinsamen Kern (JOYclub ClubMail; Poppen Posteingang,
  Benachrichtigungen, Chat-Spalte, Beiträge, runde Bilder, Profil; xHamster Messenger, Benachrichtigungen, Profil;
  EroNity Kästen).
- xHamster: /my/friends schmücken.

## JOYclub-Quallen-Seite (12.12.2026)

- Neu: Quallen-Liste = Mitgliedersuche `/member/#sc-quallen` (Figur fest „eher etwas mehr“ über bmi=3 in jeder apiv2-/members-Anfrage,
  Nachfilter: vermessen und kein Moppel → ausgeblendet). Menü und App-Marke `#sc-quallen` führen dorthin.
- Offen: die alte eigene Quallen-Liste (`quallenListe`, Karten aus dem Gedächtnis) ist nur noch über den Testhaken erreichbar –
  entfernen, sobald Nutzer die neue Seite abgenommen hat (Grundsatz „möglichst wenig doppelter Code“).
