# Swinger Companion

Ein Tampermonkey-Userscript für Dating- und Swinger-Seiten und eine Home-Assistant-Integration, die seine Daten übernimmt.

**Ein Skript für alle Seiten:** [Swinger Companion](userscripts/README.md)
([installieren](https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion.user.js))
für JOYclub, poppen.de, xHamster und eroNity. Fickliste, Textvorlagen und Termin-Datei teilen sich alle Seiten über
den Tampermonkey-Speicher des Skripts; das Datenformat steht in [docs/FORMAT.md](docs/FORMAT.md).

## Home-Assistant-Integration

`custom_components/swinger_companion` (Installation über HACS als benutzerdefiniertes Repository vom Typ *Integration*, oder den Ordner kopieren). Je Person ein Eintrag; jedes Konto auf jeder Seite wird ein eigenes Gerät unter der Person, sobald sein Skript zum ersten Mal sendet. Sensoren je Person: *Zu ficken*, *Gefickt* (Anzahl, Personen als Attribut mit Profil-Links, Treffen, Anmerkung, signierter Adresse des Vorschaubilds und `pics` mit den signierten Adressen aller Bilder in voller Auflösung, `videos` mit denen der Videos; JOYclub-Videos schickt das Skript ab 2.19 in Teilen, Home Assistant macht daraus MP4) und *Letztes Treffen*; die Bilder liegen unter `<config>/swinger_companion/<Eintrag>/`. Jede Person der Fickliste ist ein eigenes Gerät unter der Person mit *Status* (änderbar), *Eigener Name* (änderbar; die Person heißt dann überall in Home Assistant „Name (Nick)“), *Anmerkung* (änderbar, bis 255 Zeichen; länger mit der Aktion *Anmerkung setzen*) und *Letztes Treffen*; die Aktion *Treffen eintragen* trägt ein Treffen ein, die Aktion *Bilder und Videos übernehmen* holt Bilder und Videos aus einem Ordner (unterhalb von `<config>` oder aus `allowlist_external_dirs`) ohne Doppelte, auch ähnliche Bilder in anderer Größe. Änderungen übernimmt das JOYclub-Skript (ab 2.14) bei seiner nächsten Übertragung; je Konto: *Letzte Übertragung*. Einrichtung im Skript: siehe [JOYclub-Anleitung](userscripts/joyclub/README.md#home-assistant).

**Pinnwand und eigene Anmeldung (ab 0.28):** Home Assistant kann auf die eigene Pinnwand jedes Kontos schreiben: Statusmeldung bei JOYclub, poppen.de und eroNity (höchstens 160 Zeichen), Post mit Titel bei xHamster. Entweder mit der Aktion `swinger_companion.post` (ein Text für mehrere Konten, bei JOYclub wahlweise nur für Freunde) oder mit der Benachrichtigungs-Entität „Pinnwand“ des Kontos. Dafür braucht das Konto in seinen Einstellungen (Swinger Companion → Konto → Neu konfigurieren) die Login-Cookies der Seite als Cookie-Export: JOYclub `SSOAUTOID`/`FUP_sso_autologin`, poppen.de `remember_me`, xHamster `_id` und `UID`, eroNity `coo_srnm` und `coo_srpss19`. Mit ihnen liest Home Assistant auch die ungelesenen Nachrichten selbst. Ein Beitrag wird genau einmal gesendet; bleibt die Antwort aus, meldet Home Assistant das und versucht es nicht noch einmal.

```yaml
action: swinger_companion.post
data:
  device_id: [<Gerät des Kontos>, <weiteres Konto>]
  message: Wir sind heute Abend unterwegs.
  title: Heute Abend      # nur xHamster, sonst die erste Zeile
  visibility: all         # oder friends (nur JOYclub)
```

*Wall and own login (from 0.28):* Home Assistant can write on the own wall of each account: a status message on JOYclub, poppen.de and eroNity (160 characters at most), a post with a title on xHamster. Use the action `swinger_companion.post` (one text for several accounts, on JOYclub optionally for friends only) or the notify entity "Wall" of the account. The account needs the login cookies of the site in its settings (Swinger Companion → account → reconfigure), pasted as a cookie export: JOYclub `SSOAUTOID`/`FUP_sso_autologin`, poppen.de `remember_me`, xHamster `_id` and `UID`, eroNity `coo_srnm` and `coo_srpss19`. With them Home Assistant also reads the unread messages itself. A post is sent exactly once; if no answer comes back, Home Assistant reports that and does not try again.

**EroNity ohne Aufblitzen:** Tampermonkey startet das Skript in manchen Chrome-Fassungen erst nach dem ersten Bild der Seite. Dann blitzt EroNity kurz im Originallayout auf. Abhilfe: In der Erweiterung [Stylus](https://add0n.com/stylus.html) den Stil [`userscripts/swinger-companion-eronity-vorlauf.user.css`](userscripts/swinger-companion-eronity-vorlauf.user.css) installieren. Er hält die Seite unsichtbar, bis das Skript sie fertig umgebaut hat, und gibt sie spätestens nach 3 s frei. Das zusätzliche Tampermonkey-Skript `swinger-companion-vorlauf.user.js` ist wahlfrei. Wo Tampermonkey spät startet, hilft es nicht.

**Schnellerer Start mit dem Sicherungs-Skript (ab 0.22):** Tampermonkey reicht dem Skript vor jedem Start seinen ganzen Speicher weiter, auf jeder Seite. Die großen Sicherungskopien (Messwerte, Rettungsanker) liest das Skript aber nur nach dem Zurücksetzen des Browsers. Das zweite Skript [Swinger Companion – Sicherung](https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion-sicherung.user.js) hält sie. Es läuft nur auf `<Seite>/sc-sicherung`, das Hauptskript erreicht es über einen unsichtbaren Rahmen derselben Seite. Die Kopien bleiben im Tampermonkey-Speicher und überstehen weiterhin „Browserdaten löschen“. Ohne das zweite Skript bleibt alles wie bisher.

*Faster start with the backup script (from 0.22):* Tampermonkey hands the whole store to the script before every start, on every page. The large backup copies (measurements, anchors) are only read after the browser was reset. The second script [Swinger Companion – Sicherung](https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion-sicherung.user.js) keeps them; it runs only on `<site>/sc-sicherung`, which the main script opens in a hidden frame of the same site. The copies stay in Tampermonkey's store and still survive "clear browsing data". Without the second script nothing changes.

Updates holt Tampermonkey automatisch. Das Repo hieß früher `joyclub-opa-scan`, das
poppen-Skript lag in `poppen-opa-scan`; beide sind hierher umgezogen.

Inoffiziell, privat und nicht kommerziell – nicht verbunden mit den Betreibern der
genannten Seiten.

Lizenz: siehe [LICENSE](LICENSE).
