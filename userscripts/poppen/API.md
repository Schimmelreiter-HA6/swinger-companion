# poppen.de – interne Web-API (v2-api)

Inoffizielle Beschreibung der Schnittstellen, die die Weboberfläche von poppen.de selbst benutzt, soweit sie beim Bau des Opa-Schutz-Skripts bekannt geworden sind. Grundlage sind API-Rekorder-Aufnahmen, gespeicherte Seiten und das Verhalten der Seite. **Nichts davon ist von poppen.de dokumentiert oder zugesagt**; Felder und Pfade können sich jederzeit ändern.

Stand: Skript-Version 2.9, 25.10.2026; Fehlercodes (Abschnitt 1), Endpunkt-Listen (Abschnitt 9) und Rekorder (Abschnitt 11) auf dem Stand von Swinger Companion 0.23.0, 24.12.2026.

Legende:
- ✅ **genutzt**: Das Skript ruft den Endpunkt selbst auf (Felder geprüft).
- 👁 **beobachtet**: Das Skript liest nur die Antworten mit, die die Seite ohnehin lädt.
- 📼 **nur bekannt**: im Rekorder gesehen, vom Skript nicht verwendet.
- ❔ **unsicher**: Aufbau der Antwort nicht durch eine Aufnahme belegt; das Skript liest ihn bewusst fehlertolerant.

---

## 1. Allgemeines

**Basis-URL:** `https://www.poppen.de/v2-api/<pfad>`

**Anmeldung:** über die Cookies der angemeldeten Sitzung (`credentials: 'include'`). Die Seite schickt zusätzlich eigene Kopfzeilen mit. Das Skript übernimmt diese Kopfzeilen nur im Arbeitsspeicher (ohne `Cookie`, `Host`, `Content-Length`, `Content-Type`) und speichert sie nie. Kommen eigene Abfragen vor der ersten Abfrage der Seite und scheitern mit 401/403, wartet es bis zu 8 Sekunden auf diese Kopfzeilen und versucht es einmal neu.

**Methoden:** `GET` mit Query-Parametern, `POST` mit JSON-Body (`Content-Type: application/json`).

**Parameter `_version=2`:** Viele GET-Abfragen der Seite tragen `_version=2`; ohne ihn liefern manche Endpunkte ein älteres Format.

**Antwort-Hülle:** immer JSON

```json
{ "code": 0, "data": { … } }
```

- `code: 0` heißt Erfolg, sonst Fehler mit `msg` (bzw. `message` oder `error`).
- Ein HTTP-Fehler kann trotzdem eine solche Hülle tragen.
- Der Text ist oft leer; dann sagt nur der Code, was los ist.

**Fehlercodes** (so weit aufgezeichnet):

| Code | bei | Bedeutung |
|---|---|---|
| 20903 | `messenger/p2p/permission` | Nachrichtenfilter des Mitglieds: Man kann nur einen Sticker senden |
| 21505 | `user/info/<nickname>`, `v3/profile/gallery` | Profil gibt es nicht (mehr); ohne Text |
| 21524 | `user/info/<nickname>` | das Mitglied hat einen ignoriert |
| 21525 | `user/info/<nickname>` | das Mitglied steht auf der eigenen Ignorierliste |
| 21526 | `user/info/<nickname>` | von poppen gesperrt |
| 21527 | `user/info/<nickname>` | von poppen bis zum Fakecheck gesperrt |
| 21528 | `user/info/<nickname>` | Profil nicht einsehbar |
| 21553 | `user/info/<nickname>` | Anmeldung nötig |
| 22603 | `group/profile` | ❔ einmal aufgezeichnet, ohne Text; vermutlich Gruppe nicht (mehr) verfügbar |
| 22605 | `group/attend` | Beitritt nicht möglich; poppen liefert dazu einen Text |
| 24500 | `global/reminder`, `v2/user/completion` | **kein Fehler: Eine Ankündigung steht an.** Statt `data` kommt `extra: { announcement_id }`, der Text ist leer. Die Seite wechselt daraufhin auf `/view/announcement/page/<id>` und holt den Inhalt mit `announcement/website/show?id=<id>`. Aufgezeichnet mit der Ankündigung 1236 „Du hast die Regie!“ (bei poppen als „For Female Users“ geführt, kam nur beim Frauen-Konto) – die Zwischenseite, die das Skript ohnehin überspringt (Abschnitt 10) |
| 26201 | `fsk18/kyc/state` | ❔ ohne Text; vermutlich gibt es keinen Verifikationsvorgang |

**Blättern:** Es gibt drei Varianten.

| Variante | Anfrage | Antwort | Ende |
|---|---|---|---|
| Seiten | `page` (ab 1) | `next_page` | `next_page` ist 0/fehlt oder gleich `page` |
| Offset | `offset` | `next` | `next` ist 0/fehlt oder gleich `offset` |
| Cursor | ohne `page` beim ersten Aufruf | `next_page` als undurchsichtiger Wert | `next_page` fehlt |

### Mitglieds-Objekt

Taucht in fast allen Listen auf (`users[]`, `list[].user`, `group_data`, `owner` …):

| Feld | Bedeutung |
|---|---|
| `uid` | Benutzer-ID, Zahl als Text (manchmal als Zahl). **Bei verschleierten Mitgliedern eine Prüfsumme statt einer Zahl** |
| `nickname` | Name. Verschleiert: erster Buchstabe + Sternchen (`p******`) |
| `is_blurry` | `true` bei verschleierten Einträgen (z. B. Freunde anderer, ausgeblendete Gruppenmitglieder) |
| `gender` | Array mit Profiltypen: `m` Mann, `w` Frau, `ts` Trans, `tv` Nicht-binär; Paar = zwei Einträge, z. B. `["w","m"]` |
| `gender_string` | `m`, `w`, `ts`, `tv` oder `p` (Paar) |
| `age` | Array, bei Paaren zwei Werte; `99` = Alter nicht angegeben, `0` = unbekannt/gelöscht |
| `birthday` | Array `YYYY-MM-DD` (nicht immer vorhanden) |
| `avatar` | Bild-URL; enthält im Dateinamen die Benutzer-ID (`…/<uid>-<hash>_350_sq.jpg`) |
| `geo_location` | `geo_id`, `country_iso`, `country_name`, `region`, `city`, `district`, `zipcode`, `lat`, `lon`, `tz`, `distance`, `distance_unit` |
| `membership` / `payclass` | z. B. `normal`, `premium`, `vip`, **`site_admin` = Mitarbeiter von poppen.de** |
| `is_active`, `last_visible_login`, `signup_date` | Zeitstempel in Millisekunden |
| `fakecheck` | z. B. `open` |
| `description` | Profiltext |

**Gelöschte Mitglieder** erscheinen in Unterhaltungen als `nickname: "Gelöschter Popster"` mit `age: [0]`.

**Bild-URLs:** `img-<x>.poppen.de/<signatur>,<ablauf>/<fsk>/…/<uid>-<hash>[_<größe>[_sq]].jpg`. Ohne Größen-Endung gibt es das Original, `_350_sq` ist das quadratische Vorschaubild. Verschwommene Platzhalter enthalten `plcblur`.

---

## 2. Eigenes Konto

### `GET user/session/info` ✅
Query: `_version=2`

Antwort: `data.account` mit `uid`, `nickname`, `gender`, `age`, `geo_location`, `secondary_location_status` (Zweitwohnsitz ja/nein), `membership` (`premium` bei Premium) und weiteren Feldern.

> **Achtung:** Die Antwort enthält auch die E-Mail-Adresse des Kontos. Das Skript liest **nur** `uid`, `nickname`, `gender`, `geo_location`, `secondary_location_status` und `membership`; alles andere wird verworfen und vom Rekorder geschwärzt.

Den Ort des Zweitwohnsitzes liefert `session/info` nicht, wohl aber `user/info` des **eigenen** Profils (siehe Abschnitt 6, `secondary_location`). Das Skript liest ihn seit 0.9.0 dort.

### `GET wio/state` / `POST wio/state` ✅
Sichtbarkeit („Unsichtbar surfen“).
- GET: Antwort `visible` oder `invisible` (direkt oder als `value`/`state`)
- POST: Body `{ "value": "invisible" }` bzw. `"visible"`

Das Skript schaltet damit vor Profilaufrufen auf Wunsch unsichtbar und danach zurück. Ändert sich die Sichtbarkeit sofort, erscheinen Besuche erfahrungsgemäß erst nach einigen Sekunden nicht mehr, deshalb wartet es 15 Sekunden.

### `GET messenger/backend/settings` 📼
Einstellungen der Chat-Verbindung. **Enthält Zugangsdaten für den Nachrichten-Server; vom Skript bewusst nicht verwendet** und vom Rekorder geschwärzt.

---

## 3. Blockierliste

### `POST v2/ignore/list` ✅ 👁
Body: `{ "page": 1, "nickname": "", "sort": "recently_added" }`. Mit `nickname` wird nach dem Namen gefiltert.

Antwort: `data.list[]` mit
- `ignore_id`
- `note` (eigene Notiz zur Sperre)
- `user` (Mitglieds-Objekt)

Dazu `next_page`, 30 Einträge je Seite.

### `GET ignore/uid/list` ✅
Alle gesperrten IDs auf einmal: `data.list` = Array von uid-Texten. Gelegentlich nur per `POST` mit `{}` erreichbar, das Skript versucht beides.

### `POST ignore/add` ✅
Body: `{ "uid": "123", "nickname": "Name" }`. Ist das Mitglied schon gesperrt, kommt ein Fehler mit „already“/„bereits“ im Text.

### `POST ignore/delete` ✅
Body: `{ "uid": "123", "nickname": "Name" }`

### `POST ignore/comment/add` ✅
Notiz zu einer Sperre setzen. Body: `{ "igrid": "123", "comment": "Text" }`. **`igrid` ist die uid des Gesperrten, nicht die `ignore_id`.**

### `GET ignore/be-ignored/uid/list` ✅
Query: `_version=2`. Liefert die IDs der Mitglieder, die einen **selbst** blockiert haben: `data.list` als Array von uid-Texten. Das Skript füllt damit alle 30 Minuten die Liste „Besonders böse Popsters“ (ersetzt deren Inhalt; User-IDs werden zu Nicknames aufgelöst (Zuordnung dauerhaft im Tampermonkey-Speicher, Profilgedächtnis nur als Rückfall) und alphabetisch sortiert), siehe Abschnitt 7 (`group/attendee/kick`).

**Sperren ohne bekannte uid:** Dafür gibt es keinen bekannten Endpunkt. Das Skript nutzt das Formular „Benutzer hinzufügen“ auf `/setting/privacy/ignore-list` in einem unsichtbaren Rahmen.

---

## 4. Interaktionen

### `GET rates` ✅ 👁
Likes auf eigene Bilder. Query: `_version=2`, ab Seite 2 zusätzlich `page=<next_page>` (Cursor).

Antwort: `data.rates[]` mit
- `uid` (wer geliked hat)
- `user` (Mitglieds-Objekt)
- `timestemp` (sic, Millisekunden)
- `image` (`media_id`, `media_type`, `media_data.source_url`/`preview_url`, `is_private`, `is_avatar`, `owner`)

### `GET my/received/gift` ✅ 👁
Empfangene Sticker. Query: `uid=<eigene uid>`, `limit=30`, ab Seite 2 `page`.

Antwort: `data.list[]` mit `id` (fortlaufend, eignet sich zum Erkennen neuer Einträge), `uid` und `user`. Dazu `next_page`.

### `POST messenger/group/list` ✅ 👁
Liste der Unterhaltungen, **ohne Nachrichtentexte**. Body: `{ "offset": 0, "filter": 0 }`.

Antwort: `data.list[]` mit
- `group_type`: `1` = Einzelchat
- `group_data`: Mitglieds-Objekt, zusätzlich `payclass`
- `last_updated` (Millisekunden)

Dazu `data.next` als nächster Offset.

### `POST messenger/p2p/profile/display` ✅
Kurzprofil zu einem Chatpartner, ohne Profilbesuch. Body: `{ "nickname": "Name" }`.

Antwort: `age`, `city`, `friend_status` (`friend`/`none` …) und `note` (eigene private Notiz).

### `messenger/message/list` 📼
Nachrichten einer Unterhaltung. Vom Skript nicht verwendet; der Rekorder schwärzt Inhalte.

### `GET profile/visitors` ✅
Profilbesucher. Query: `_version=2`, `sort_by`, `page`, `limit`, optional `gender[]`. Antwort: `data.users[]` mit `uid`, `nickname`, `avatar`, `gender`, `age`, `birthday`, `timestamp`, `distance`, `count`, `can_see`, `histories`; dazu `next_page`, `total`. Das Skript liest darüber die Profilbesucher (früher durch Durchscrollen der Seite).

---

## 5. Freunde und Favoriten

### `POST friends/list` ✅ 👁
### `POST favourite/list` ✅ 👁
Beide haben denselben Aufbau. Body: `{ "sort": "online", "page": 1 }`.

Antwort: `data.users[]` (Mitglieds-Objekte), `next_page`, `total_count`.

- Mit `uid` im Body: Freunde **eines anderen** Mitglieds. Diese Einträge sind teils verschleiert (`is_blurry`, Prüfsumme statt uid).
- In der Oberfläche sehen Freunde und Favoriten gleich aus (`/friends/1`, `/favourite/1`); unterscheiden lassen sie sich nur über den Endpunkt.

---

## 6. Profile

### `GET user/info/<nickname>` ✅ 👁
Name in Kleinbuchstaben, URL-kodiert. Query: `_version=2`.

Antwort:
- `data.userInfo`: `uid`, `nickname`, `gender` (Text), `age` (Array), `avatar`, `userClass`
- `data.user_trait`, jeweils als Arrays:
  - `gender`
  - `size` (cm)
  - `weight` (kg)
  - `figure_name` (Zahl)
  - `ethnicity` (Zahl, siehe `i18n/pull`)
  - `spoken_language` (verschachteltes Array mit Sprachkürzeln, z. B. `[["de","en"]]`)
- `data.hideFootprint` (nur Premium): `{ timeLimit: "60", sessionId: "hfp_…" }`
- beim **eigenen** Profil in `data.userInfo`: `secondary_location` (`city`, `region`, `country`, `lat`, `lon` …) und `secondary_location_status` (`1` = aktiv)

**Zählt als Profilbesuch** (der Eintrag erscheint etwa 75 s später in der Besucherliste). Ein gesperrtes Profil antwortet mit Code `21525`.

### `POST profile/hidefootprint` ✅
Body: `{ "sid": "<hideFootprint.sessionId>" }`, innerhalb von 60 s nach dem `user/info`. Antwort: `data: null`. Verbirgt den Besuch dieses `user/info` (nur Premium; von JOY+ am 06.12.2026 mit zwei Messpunkten und einer gezählten Gegenprobe geprüft). Einen echten Seitenaufruf verbirgt es nicht. Das Skript ruft es seit 0.9.0 direkt nach jedem eigenen `user/info` auf; ohne Premium schaltet es stattdessen unsichtbar (`wio/state`).

### `GET v3/profile/gallery` ✅
Query: `_version=2`, `nickname=<name klein>`, `page=1`, `limit=<n>`.

Antwort: `data.items[]` mit
- `media_type` (`image` …)
- `is_private` (private Bilder sind für Fremde verschwommene Platzhalter)
- `media_data.source_url` / `preview_url`

Dazu `total`, `next_page`.

### `POST i18n/pull` ✅
Übersetzungstexte der Oberfläche. Body: `{ "locale": "de-DE", "module": "<modul>" }`, z. B. `profile`, `user`, `search`, `common`.

Antwort: flaches Objekt aus Schlüssel und Text, z. B. `"ethnicity.1": "Afroamerikanisch"`. Das Skript sucht Schlüssel nach dem Muster `ethnic…<trenner><zahl>`, um die Zahlen aus `user_trait.ethnicity` zu benennen.

### `v2/comment/list` 📼
Kommentare (z. B. Gästebuch/Bilder). Vom Skript nicht verwendet.

### `GET global/emojis` 📼
Liste der Smileys/Emojis der Seite (Kürzel und Bild). Grundlage der Tabelle `smiley-map.json`.

---

## 7. Gruppen

### `GET group/my` ✅
Query: `_version=2`, `page`, `subset`, `limit=25`, bei `managed` zusätzlich `sort=pending_count`.
- `subset=managed`: Gruppen, die man verwaltet
- `subset=attended`: Gruppen, in denen man Mitglied ist (enthält teils auch die verwalteten)

Antwort: `data.cms_list[]` mit
- `cms_id` (Gruppen-ID)
- `name`
- `profile_url`
- `attendee_count`
- `pending_count` (offene Beitrittsanfragen)
- `creator_status`: **eigene** Rolle, `owner`, `moderator` oder `normal`

Dazu `next_page`, `total`.

### `GET group/attendee/list` ✅ 👁
Mitglieder einer Gruppe. Query: `_version=2`, `page`, `cms_id`, `limit=30`.

Antwort: `data.users[]`, `total`, `invisible_count` (unsichtbar geschaltete Mitglieder, nicht in der Liste), `next_page`.

- In fremden Gruppen können **alle** Einträge verschleiert sein (`is_blurry`, Prüfsumme, Sternchen-Name). Dann ist die Mitgliederliste nicht einsehbar.
- Verschwindet ein Mitglied aus der Liste und steigt `invisible_count` um genau so viele, hat es sich vermutlich nur unsichtbar geschaltet.

Das Skript nutzt dies im Scan „Gruppen (Blacklist)“ für Gruppen, in denen man nur Mitglied ist. Für **verwaltete** Gruppen verwendet es stattdessen `group/attendee/manage/list` (unverschleiert).

### `POST group/attendee/manage/list` ✅
Verwaltungsliste der Mitglieder einer **eigenen** Gruppe (unverschleiert, auch unsichtbar geschaltete). Query: `_version=2`. Body: `{ "cms_id": "…", "page": 1, "limit": 30, "keyword": "", "sort": "last_joined" }`.
- `keyword`: Namenssuche (leer = alle).
- `sort`: `last_joined`, `last_visible_login` oder `has_preview`.

Antwort: `data.users[]` (Mitglieds-Objekte, zusätzlich `note` = eigene Notiz zum Mitglied), `total`, `next_page`.

### `GET group/profile` ✅
Gruppenprofil. Query: `_version=2`, `cms_id`. Der **Besitzer** steht unter `data.creator` (Mitglieds-Objekt). Das Skript sucht fehlertolerant unter Schlüsseln mit `creator`/`owner`.

### `POST group/moderator/list` ✅
Moderatoren einer Gruppe. Body: `{ "cms_id": "…" }`. Antwort: `data.users[]`, `total`, `next_page`. **Der Abrufende selbst fehlt in der Liste** – als Besitzer sieht man nur die anderen Moderatoren, als Moderator nicht sich selbst. Bei einer allein geführten Gruppe ist `users` leer.

### `POST group/attendee/kick` ✅
Ein Mitglied aus einer eigenen Gruppe entfernen. Query: `_version=2`. Body: `{ "cms_id": "…", "nickname": "…" }` (über den **Nickname**, nicht die uid). Antwort: `data: null`. Das Mitglied verliert sofort den Zugriff, `total` der Gruppe sinkt um eins.

### `POST group/attendee/note` ✅
Eigene Notiz an einem Gruppenmitglied setzen. Query: `_version=2`. Body: `{ "cms_id": "…", "nickname": "…", "note": "…" }`. Antwort: `data: null`. Die gesetzte Notiz liefert `group/attendee/manage/list` im Feld `note` zurück.

### `GET group/attendee/specific/pending/list` ✅
Offene Beitrittsanfragen einer Gruppe. Query: `_version=2`, `cms_id`, `page`, `limit`, `sort`. Antwort: `data.users[]` (Mitglieds-Objekte inkl. `note`), `total`, `next_page`. Das Skript nutzt dies für die Anwenden-Vorschau der Regeln und als Gegenprobe vor und nach jeder Entscheidung.

### `POST group/update` 📼
Setzt u. a. die poppen.de-eigenen Automatik-Regeln. Body: `{ cms_id, auto_approve_genders:[…], auto_approve_has_fakecheck, auto_approve_has_preview }`. Vom Skript nicht verwendet (die skript-eigenen Regeln arbeiten unabhängig davon).

### `POST group/attendee/deny` ✅ / `POST group/attendee/approve` ⚠️
Query: `_version=2`. Body: `{ "cms_id": "…", "nickname": "…" }`. Antwort: `data: null`. Lehnt eine Beitrittsanfrage ab bzw. nimmt sie an; keine Rückfrage, die Anfrage ist sofort aus der offenen Liste verschwunden. `deny` ist an einer echten Anfrage geprüft (JOY+, 06.12.2026), `approve` folgt demselben Muster, ist aber noch nie echt gelaufen. Das Skript entscheidet seit 0.9.0 nur noch so und hält jeden Aufruf mit Antwort und Gegenprobe im Rekorder fest.

### `POST group/<id>/attend` 📼
Body: `{ "visible": true }`. Beitreten; Antwort `data.attendee_status`. Vom Skript nicht verwendet.

---

## 8. Mitgliedersuche

### `POST user/search` ✅ 👁
Body (wie die Suchseite, ergänzt um `page` und `limit=20`):

```json
{
  "location": { "geo_id": "…", "country_iso": "DE", "country_name": "Germany", "…": "…", "distance": 0, "distance_unit": "km" },
  "genders": ["m"], "age_min": 60, "age_max": 60,
  "size_min": 130, "size_max": 220, "weight_min": 0, "weight_max": 300,
  "has_image": 0, "online": false, "enable_search_gender": false, "enable_fakecheck_status": false,
  "sort": ["last_riseup"], "order": ["desc"],
  "preference_conjunction": "or", "second_preference_conjunction": "or",
  "page": 1, "limit": 20
}
```

- `distance: 0` = ganzes Land.
- Antwort: `data.users[]`, `total`, `next_page`.
- Die Trefferzahl ist je Suche begrenzt. Das Skript sucht deshalb Alter für Alter und für die Figur-Badges Größe für Größe.
- Die Seite selbst lädt die Ergebnisse auch über diesen Endpunkt; das Skript sortiert dabei auf Wunsch die Antwort um.

---

## 9. Weitere bekannte, ungenutzte Endpunkte

### Übersicht aller ungenutzten Endpunkte

Diese Endpunkte sind bekannt, das Skript ruft sie aber nicht auf.

| Endpunkt | Abschnitt | Zweck |
|---|---|---|
| `messenger/backend/settings` | 2 | Chat-Verbindung (enthält Zugangsdaten, bewusst ungenutzt) |
| `messenger/message/list` | 4 | Nachrichten einer Unterhaltung |
| `v2/comment/list` | 6 | Kommentare |
| `global/emojis` | 6 | Smiley-/Emoji-Liste |
| `group/attendee/specific/pending/list` | 7 | offene Beitrittsanfragen |
| `group/attendee/deny` | 7 | Beitrittsanfrage ablehnen |

### Allgemeine Abfragen der Seite

Die Seite ruft außerdem laufend allgemeine Endpunkte auf, die nichts mit einzelnen Mitgliedern zu tun haben. Der Rekorder erkennt sie an ihrem Pfad-Anfang und gibt für sie keinen Funktionshinweis. Ihr Zweck ist nur aus dem Namen erschlossen, Parameter und Antworten sind nicht ausgewertet.

| Pfad-Anfang | vermuteter Zweck |
|---|---|
| `i18n/…` | Übersetzungstexte (siehe `i18n/pull`) |
| `global/…` | allgemeine Daten der Seite (z. B. `global/emojis`) |
| `messenger/status…`, `messenger/irc…`, `messenger/backend…` | Zustand und Verbindung des Chats |
| `wio/…` | Sichtbarkeit / „Wer ist online“ |
| `dino…` | Zählung und Verfolgung durch die Seite (Kopfzeilen wie `dino_client` werden geschwärzt) |
| `user/gaclient…` | Statistik (Analytics-Kennung) |
| `fakecheck…` | Fake-Check-Status |
| `fsk18…` | Altersverifikation / FSK-18-Freigabe |
| `feedback…` | Rückmeldungen an poppen.de |
| `browser-notification…` | Browser-Benachrichtigungen |
| `tooltip…` | Hinweisblasen der Oberfläche |
| `points…` | Punkte-/Belohnungssystem |
| `egg-hunt…` | Aktions-Spiel (z. B. Ostern) |

Weitere Endpunkte lassen sich mit dem API-Rekorder finden (Abschnitt 11): Die gesuchte Funktion einmal von Hand auslösen und danach den Rekorder exportieren.

### Vom Rekorder aufgenommene Endpunkte, die das Skript nicht nutzt 📼

Stand 24.12.2026, aus den Aufnahmen zweier Konten seit Ende Oktober. Anfrage und Antwort nennen nur die Feldnamen der Aufnahmen; der Zweck ist aus Namen, Feldern und der Seite erschlossen, auf der die Abfrage lief (❔ = nicht belegt). 👥 heißt: Die Antwort enthält Mitglieds-Objekte (Abschnitt 1) an der genannten Stelle – das Skript liest sie dort bisher nicht mit.

Diese Liste steht auch im Skript (`DOC_API`). Was dort und in `USED_API` fehlt, meldet der Rekorder als neu.

#### Startseite und Allgemeines

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `GET feed/homepage/search/arguments` | Query `_version` | `genders[], location{city}, lat, lon, distance, age_min, age_max, enable_search_gender, single, category[], …` | gemerkter Filter der Startseite |
| `POST upload/user/image` | Formular `private` (0/1), `image` (Datei, höchstens 30 MB) | `id` | Foto ins Profil laden, erscheint als eigener Beitrag; danach `POST user/image/settings` mit `id, operate: edit_comment, comment` für den Text am Bild. Aus dem Code der Seite, 28.12.2026; nutzt die HA-Integration ab 0.28.2 |
| `POST statusupdate/add` | Query `_version`; Body `content` | der neue Beitrag | Statusmeldung auf die eigene Pinnwand (aus dem Code der Seite, 28.12.2026); nutzt die HA-Integration ab 0.28, nicht das Skript |
| `POST feed/profile` | Query `_version`; Body `nickname` | `next, exid, feed_list[]{…}, page` | Beiträge eines Profils 👥 `feed_list[].cms_data.creator`, `feed_list[].cms_data.preview_image.owner`, `feed_list[].creator` |
| `POST feed/group` | Query `_version`; Body `exid, group_id, next` | `next, exid, feed_list[]{…}, page` | Beiträge einer Gruppe 👥 `feed_list[].cms_data.creator`, `feed_list[].cms_data.preview_image.owner`, `feed_list[].creator` |
| `POST feed/news/detail` | Query `_version`; Body `news_id, type` | `feed{…}` | ein einzelner News-Beitrag |
| `GET global/reminder` | Query `_version` | `birthday{status,extra}, tr_payment{status,extra}, chargeback{status,extra}` | Hinweise beim Seitenstart (Geburtstag, Zahlung, Rückbuchung). **Code 24500**, wenn eine Ankündigung ansteht (Abschnitt 1, Fehlercodes) |
| `GET v2/user/completion` | – | `percentage, tasks[]{status,name}` | Vollständigkeit des eigenen Profils (Prozent, offene Aufgaben). Kann ebenfalls **Code 24500** liefern |
| `GET announcement/website/show` | Query `_version, id` | `title, description, image, image_mobile, image_show, announcement_id, announcement_name` | Inhalt einer Ankündigung (`id`); die Seite ruft das auf `/view/announcement/page/<id>` ab |
| `GET seo/lp` | Query `_version` | `regIsTop, showSmartbanner, hideFooter, noPopup, showHeader, metaTitle, metaDescription, hreflang[], canonical, …` | Bausteine der Startseite für nicht angemeldete Besucher 👥 `blocks[].data.users[]` |
| `GET smartbanner/user` | Query `_version` | `url` | Link für das App-Banner |
| `GET public/smartbanner/guest` | Query `_version` | `url` | Link für das App-Banner (nicht angemeldet) |
| `GET tooltip/tour/desktop` | – | `show` | ob die Einführungstour gezeigt wird |
| `GET tooltip/tour/mobile` | – | `show` | ob die Einführungstour gezeigt wird (mobile Ansicht) |
| `GET feedback/web/survey` | Query `_version, placement` | – | Umfrage-Einblendung (bisher immer leer) |
| `GET points/count` | – | `global, today, limit, unread_income` | Punktestand |
| `POST birthday/presents` | – | `payclass, number` | Geburtstagsgeschenk der Seite (`/happybirthday`) |

#### Profile

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `GET user/cover-image` | Query `nickname` | `category, cover_image_url, cover_image_crop_url, offset_y, offset_x, scale, owner_nickname` | Titelbild eines Profils |
| `POST user/search/similar` | Query `_version`; Body `limit, nickname, page` | `total, next_page, users[]` | „Ähnliche Mitglieder“ auf einer Profilseite 👥 `users[]` |
| `GET personal/from/user` | Query `_version, limit, nickname, page` | `total, next_page, cms_list[]{…}` | Kontaktanzeigen eines Mitglieds 👥 `cms_list[].cms_location.preview_image.owner`, `cms_list[].creator` |
| `GET received/gift` | Query `limit, uid` | `count, days, list[], nextPage` | Sticker, die ein Mitglied erhalten hat (das eigene Gegenstück ist `my/received/gift`) 👥 `list[]`, `list[].user` |
| `GET show/gift` | Query `_version` | `[]{…}` | Sticker-Katalog (Preis, Bestand) |
| `POST send/gift` | Body `gid, uid` | – | Sticker senden |
| `GET access/gift` | – | – | ❔ Antwort ohne Daten; vermutlich die Erlaubnis, Sticker zu senden |
| `GET matching/detail/*` | – | `compatibilities[], user_compatibility{score,match_level,match_description}, shared_attr[]{content,image}` | Übereinstimmung mit einem Mitglied (`matching/detail/<uid>`): Punkte, gemeinsame Merkmale |
| `GET quiz/get/user/result/*` | Query `_version, ignore_settings` | `box_type, result{…}` | Quiz-Ergebnis eines Mitglieds (`quiz/get/user/result/<nickname>`) |
| `POST friends/get` | Query `_version`; Body `tid` | `private_comment, see_private_image, know_personally, sid_visible, tid_visible` | eigene Freundschaftsangaben zu einem Mitglied: Notiz, Freigabe privater Bilder |
| `POST v2/favourite/add` | Body `tid` | `friend` | Favorit setzen |
| `POST favourite/delete` | Body `tid` | – | Favorit entfernen |
| `POST profile/note/add` | Body `note, tid` | – | Notiz zu einem Mitglied speichern |
| `GET profile/myvisits` | Query `gender[], limit, page, sort_by` | `next_page, users[], can_see_max_record, page_unread_count` | Profile, die man selbst besucht hat 👥 `users[]` |
| `GET profile/visitors/arguments` | – | `genders[]` | gemerkter Filter der Besucherliste |
| `POST poke/list` | Body `last, page` | `list[], unread_count, is_tail` | erhaltene Flirts 👥 `list[]` |
| `GET club/bookmark/list` | Query `_version, cms_id, limit` | `total, next_page, invisible_count, users[]` | Mitglieder, die sich einen Club gemerkt haben 👥 `users[]` |
| `GET place/bookmark/list` | Query `_version, cms_id, limit` | `total, next_page, invisible_count, users[]` | Mitglieder, die sich einen Ort gemerkt haben 👥 `users[]` |

#### Eigenes Konto und Einstellungen

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `POST user/editinfo` | Query `_version` | `aboutMe{interested,lookingFor,description,wishes}, userInfo, relationship{…}, …` | eigenes Profil zum Bearbeiten (Aufbau wie `user/info`) 👥 `userInfo` |
| `POST user/update/description` | Body `description` | – | Profiltext speichern |
| `GET user/extra/info` | – | `status{fsk18_checked,is_bounce_email}, info{email,phone}, extra{new_email}` | Kontoangaben (E-Mail, Telefon, FSK-18-Status); der Rekorder schwärzt die Werte |
| `GET user/login/option/list` | Query `key` | `{<Nummer>: Text}` | Auswahllisten für Profilfelder (`key`) |
| `POST user/image/settings` | Body `id, operate` | – | Einstellung eines eigenen Bildes ändern |
| `GET settings/app/safe` | Query `_version` | `app_safe` | Einstellung „App-Sicherheit“ |
| `GET settings/get/privacy` | – | `show_profile_feed, hide_message_statistic, vhistory_visible, guest_image_visible, google_visible, guest_visible` | Sichtbarkeits-Einstellungen |
| `GET fakecheck/status` | – | `status, loading, verify_type, reason` | Stand des Fake-Checks |
| `GET fsk18/kyc/state` | Query `is_main` | `state` | Stand der Altersverifikation. Code 26201 kam ohne Text; vermutlich „kein Vorgang“ (nicht belegt) |
| `POST fsk18/kyc/invite` | Body `media_id, owner_id, resource_type` | – | ❔ zu einem FSK-18-Medium eines anderen Mitglieds; vermutlich die Bitte um Altersverifikation |
| `GET preference/list` | Query `type` | `[]{id,name,category_id,category_name}` | Liste der Vorlieben (`type`) |
| `GET search/preference` | Query `_version, keyword, limit` | `[]{…}` | Vorlieben nach Stichwort suchen |
| `GET video/user/my-videos` | Query `_version, nickname, order, page, sort` | `items[]{…}, total, next_page, require_age_check` | eigene Videos 👥 `items[].owner` |
| `POST video/user/prepare-upload` | Query `_version`; Body `extension, is_private` | `uuid, video_id, connection_info{httpEndpoint,maxSize,chunkSize}` | Video-Upload vorbereiten (liefert Ziel und Stückgröße) |
| `POST video/user/set-comment` | Body `comment, video_id` | – | Beschreibung eines eigenen Videos setzen |
| `POST video/user/delete-my-video` | Body `video_id` | – | eigenes Video löschen |
| `POST av/acl-resolve` | Body `application, media_id` | `url` | Abspiel-Adresse für ein Video holen |
| `POST browser-notification/register-device` | Body `fcm_token` | – | Browser für Push-Benachrichtigungen anmelden |
| `POST user/gaclient` | Body `client_id, session_id` | – | Statistik-Kennung melden |
| `POST dino/get-token` | – | `uid, uname, token, dino_addr_url, dino_addr_path` | Zugang zum Echtzeit-Dienst der Seite (Token; der Rekorder schwärzt ihn) |

#### Kommentare, Likes, Benachrichtigungen

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `POST v2/comment/add` | Query `_version`; Body `content, item_id, item_type, parent_id` | `status, comment_id, likes{item_type,count,liked,can_like,item_id}, creator, item_type, item_id, content, parent_id, …` | Kommentar schreiben 👥 `creator` |
| `POST v2/like/do` | Body `item_id, item_type, like` | – | Like setzen oder entfernen |
| `POST comment/list` | Body `category, id, item_id, page` | `[]` | ältere Kommentar-Abfrage der Bilder-Verwaltung (`/images/settings/user`) |
| `POST notification/msg/delete` | Body `id` | `[]` | Benachrichtigung löschen |

#### Freunde

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `POST friends/decline` | Body `sid` | – | Freundschaftsanfrage ablehnen |

#### Nachrichten und Chat

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `POST messenger/group/sync` | Body `filter, offset` | `expired, list[]{…}, removes[]{…}, next` | laufender Abgleich der Unterhaltungsliste (geänderte und entfernte Unterhaltungen) 👥 `list[].group_data`, `removes[].group_data` |
| `POST messenger/message/sync` | Body `group_id, offset` | `expired, list[]{…}, next` | laufender Abgleich der Nachrichten einer Unterhaltung 👥 `list[].message_data.receiver` |
| `POST messenger/group/peer_last_read` | Body `group_id` | `peer_last_read` | bis wohin das Gegenüber gelesen hat |
| `POST messenger/attachment/list` | Body `group_id` | `list[]{…}, next` | Anhänge einer Unterhaltung |
| `POST messenger/message/react` | Body `author_id, created_time, emoji, group_id, message_id` | `message_id, group_id, author, message_type, message_data{content,mention,whisper,style}, recall, created_at, …` | Reaktion (Emoji) auf eine Nachricht |
| `POST messenger/p2p/send/json` | Body `client_id, data, group_id, nickname, quote, type` | `message_id, group_id, author, message_type, message_data{content,mention,whisper,style}, recall, created_at, …` | Nachricht senden |
| `POST messenger/p2p/highlight/check` | Body `group_id, nickname` | `status, points` | ob und für wie viele Punkte eine Nachricht hervorgehoben werden kann |
| `GET messenger/p2p/settings` | Query `_version` | `age_min, age_max, genders[], message_length, is_single, has_image, has_fakecheck, flood_protect, video_call, …` | eigener Nachrichtenfilter |
| `POST messenger/p2p/settings` | Query `_version`; Body `age, attach_fsk18_perm, flood_protect, genders, group_join_perm, group_whisper, has_fakecheck, has_image, hide_gif, is_single, locations, message_length…` | – | Nachrichtenfilter speichern |
| `POST messenger/status` | Body `uid` | `messenger_status, messenger_disabled_reason, create_group_status, chat_status, chat_disabled_reason` | ob Nachrichten und Chat für das Konto freigeschaltet sind |
| `GET messenger/status` | – | `messenger_status, messenger_disabled_reason, create_group_status, chat_status, chat_disabled_reason` | wie `POST messenger/status` |
| `POST messenger/irc/backend-settings` | Body `csrfKey` | `msg_sound, fast_submit, dino_client, room_invisible, max_room_create, max_room_join, room_filters[], …` | Einstellungen der Chaträume |
| `GET messenger/irc/my-rooms` | – | `room_list[]` | eigene Chaträume |
| `GET messenger/irc/users-count` | – | `users_count` | Anzahl der Mitglieder im Chat |
| `POST videocall/stop` | Body `callee_uid, caller_uid, channel, reason[code], reason[orig]` | – | Videoanruf beenden oder abweisen |
| `POST wio/heartbeat` | – | – | Lebenszeichen („online“) |
| `POST wio/last-online` | Body `uid` | `last_online` | letzter Online-Zeitpunkt eines Mitglieds |
| `POST wio/states` | – | `{<uid>: Zustand}` | Online-Zustand mehrerer Mitglieder |
| `GET report/reason` | – | `[]{1}` | Gründe für eine Meldung |

#### Gruppen

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `POST group/search` | Query `_version`; Body `keyword, lat, limit, location, lon, page` | `total, next_page, cms_list[]{…}` | Gruppen suchen 👥 `cms_list[].creator`, `cms_list[].preview_image.owner` |
| `POST group/suggest/category` | Query `_version`; Body `category_id, limit` | `total, next_page, cms_list[]{…}, category{…}` | Gruppenvorschläge einer Kategorie 👥 `cms_list[].creator`, `cms_list[].preview_image.owner` |
| `POST group/suggest/popular` | Query `_version`; Body `limit, page` | `total, next_page, cms_list[]{…}` | beliebte Gruppen 👥 `cms_list[].creator`, `cms_list[].preview_image.owner` |
| `POST group/suggest/similar` | Query `_version`; Body `cms_id, limit, page` | `total, next_page, cms_list[]{…}` | ähnliche Gruppen 👥 `cms_list[].creator`, `cms_list[].preview_image.owner` |
| `POST group/similar-magazines` | Query `_version`; Body `group_id` | `magazine_list[]{…}` | passende Magazin-Artikel zu einer Gruppe |
| `POST group/similar-topics` | Query `_version`; Body `group_id, sex_channel` | `topic_list[]{…}` | passende Forenthemen zu einer Gruppe |
| `GET group/categories` | Query `_version` | `categories[]{…}` | Kategorien |
| `GET group/cover-image` | Query `cms_id` | `category, cover_image_url, cover_image_crop_url, offset_y, offset_x, scale, owner_nickname` | Titelbild einer Gruppe |
| `POST group/attend` | Query `_version`; Body `cms_id, ignore_newsfeed, visible` | `attendee_status` | einer Gruppe beitreten. Code 22605, wenn der Beitritt nicht möglich ist (Text von poppen vorhanden) |
| `POST group/update` | Query `_version`; Body `auto_approve_genders, auto_approve_has_fakecheck, auto_approve_has_preview, category, description, has_location, id, name, privacy, private_description, target_groups` | `cms_id, cms_type, profile_url, status, status_string, name, description, private_description, category{…}, …` | Gruppe bearbeiten (Beschreibung, Beitrittsregeln) 👥 `creator`, `moderators[]`, `preview_image.owner` |
| `GET group-feed/gallery` | Query `_version, group_id, page` | `total, next_page, items[]{…}` | Bilder einer Gruppe 👥 `items[].owner` |
| `GET group-feed/video/gallery` | Query `_version, group_id, page` | `total, next_page, items[]{…}` | Videos einer Gruppe 👥 `items[].owner` |
| `GET v2/group/search/arguments` | – | `location{city}, lat, lon, distance, is_default` | gemerkter Suchfilter |

#### Suche und Entdecken

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `POST user/search/riseup` | Query `_version`; Body `limit, page` | `total, next_page, users[]` | hervorgehobene Mitglieder über der Suche („Nach oben“) 👥 `users[]` |
| `GET user/riseup/statistics` | – | `has_free_riseup, cost_points, user_points, city, position` | eigener Stand bei „Nach oben“ (Punkte, Position) |
| `POST speed/dating/play` | Query `_version`; Body `genders, limit, max_age, min_age, single` | `users[], remain_count, buy_poke{count,point,likes}` | Vorschläge im Speed-Dating 👥 `users[]` |
| `GET v2/speed/dating/search/arguments` | Query `_version` | `genders[], age_min, age_max, single` | gemerkter Filter des Speed-Datings |
| `POST top100/members/active` | Body `age_max, age_min, distance, genders, has_image, lat, limit, location, lon, page, period, tg_status` | `total, next_page, users[], position{period,all}` | Top 100 der aktivsten Mitglieder 👥 `users[]` |
| `GET top100/search/arguments` | – | `genders[], location{city}, lat, lon, distance, age_min, age_max, has_image, tg_status, period` | gemerkter Filter der Top 100 |
| `POST personal/search` | Query `_version`; Body `distance, genders, lat, limit, location, log, page, sort` | `total, next_page, cms_list[]{…}` | Kontaktanzeigen suchen 👥 `cms_list[].cms_event.preview_image.owner`, `cms_list[].cms_location.preview_image.owner`, `cms_list[].creator` |
| `GET personal/categories` | – | `categories[]{id,name}` | Kategorien der Kontaktanzeigen |
| `GET v2/personal/search/arguments` | – | `genders[], location{city}, lat, lon, distance, age_min, age_max, has_image, is_default` | gemerkter Suchfilter der Kontaktanzeigen |
| `POST location/search` | Query `_version`; Body `limit, location, order, sort` | `total, next_page, cms_list[]{…}` | Clubs und Orte suchen 👥 `cms_list[].creator`, `cms_list[].preview_image.owner` |
| `GET location/categories` | – | `categories[]{id,name}` | Kategorien der Clubs und Orte |
| `GET v2/location/search/arguments` | – | `location{city}, lat, lon, distance, is_default` | gemerkter Suchfilter der Clubs und Orte |
| `GET event/categories` | – | `categories[]{id,name}` | Kategorien der Veranstaltungen |
| `GET event/gallery` | Query `_version, cms_id, page` | `total, images[]{…}` | Bilder einer Veranstaltung 👥 `images[].owner` |
| `GET v2/event/search/arguments` | – | `location{city}, lat, lon, distance, category[], is_default` | gemerkter Suchfilter der Veranstaltungen |
| `POST v2/competition/overview` | Query `_version`; Body `gender` | `competition{…}, image{…}, myUpload[], my_upload_count` | Fotowettbewerb 👥 `image.owner` |

#### Forum

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `GET forum/channels` | Query `_version` | `[]{…}` | Bereiche des Forums |
| `POST forum/topics` | Query `_version`; Body `page, sort` | `topic_list[]{…}, total_count, page_size` | Themenliste |
| `POST forum/session/sync` | – | `action` | Anmeldung am Forum abgleichen |
| `POST forum/posts/by-likes` | Body `lang, target_id, type_magazine` | `posts[]{…}` | beliebteste Forenbeiträge eines Mitglieds (Profilseite) 👥 `posts[].creator` |
| `POST forum/easter-egg/posts` | Query `_version`; Body `egg_publish_time, page` | `posts[]{…}, page, topic{topic_id,title}` | Forenbeiträge zum Aktions-Spiel 👥 `posts[].creator`, `posts[].quote_content[].creator` |

#### Aktions-Spiel (egg-hunt)

| Endpunkt | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|
| `GET egg-hunt/campaign` | – | `campaign_running, discovered_amount, total_amount, title, title_desc` | ob eine Aktion läuft, eigener Fortschritt |
| `POST egg-hunt/draw` | Body `page_name, profile_nickname` | `image, impression` | prüft bei jedem Seitenaufruf, ob ein Fundstück erscheint |
| `GET egg-hunt/peek` | Query `uid` | `i18n{…}` | Hinweis auf einer Profilseite (`uid`) |
| `GET egg-hunt/home` | Query `_version` | `forum_topic, news_topic, total_amount, discovered_amount, gifted_amount, top_hunters[], …` | Übersicht der Aktion mit Bestenlisten 👥 `top_givers[].user`, `top_hunters[]` |
| `GET egg-hunt/map` | Query `_version, impression` | `forum_topic, news_topic, total_amount, discovered_amount, gifted_amount, eggs[]{…}, i18n{…}` | Karte der Fundstücke |
| `GET egg-hunt/tour` | – | `show, steps[]` | Einführung in die Aktion |
| `POST egg-hunt/tour` | – | – | Einführung als gesehen merken |

### Vom Skript genutzte Endpunkte, die oben noch nicht beschrieben sind

| Endpunkt | | Anfrage | Antwort (`data`) | Zweck |
|---|---|---|---|---|
| `GET event/attendee/list` | ✅ 👁 | Query `_version, cms_id, limit, page` | `total, next_page, invisible_count, users[]` | Teilnehmer einer Veranstaltung (Party-Scan; mitgelesen für das Gedächtnis) |
| `GET event/bookmark/list` | ✅ 👁 | Query `_version, cms_id, limit, page` | `total, next_page, invisible_count, users[]` | Mitglieder, die sich eine Veranstaltung gemerkt haben |
| `GET event/profile` | ✅ | Query `_version, cms_id` | `cms_id, cms_type, profile_url, status, status_string, name, description, category{…}, created_at, updated_at, …` | Angaben zu einer Veranstaltung |
| `POST event/search` | ✅ | Query `_version`; Body `category, distance, exclude, lat, limit, location, lon, order, sort` | `total, next_page, cms_list[]{…}` | Veranstaltungen suchen |
| `POST feed/groups` | 👁 | Query `_version` | `next, exid, feed_list[]{…}, page` | Beiträge aller eigenen Gruppen (Gruppen-Newsfeed) |
| `GET global/counter` | 👁 | Query `_version` | `rate, visitor, poke, friend_request, inbox, chat, system, secret_access_request, matches, zendesk, …` | Zähler der Seite (neue Besucher, Nachrichten, Anfragen …) |
| `POST messenger/p2p/permission` | ✅ 👁 | Body `group_id, nickname` | `type, list[]` | ob man einem Mitglied schreiben darf; **Code 20903** = Nachrichtenfilter |
| `POST messenger/group/hide/toggle` | ✅ | Body `group_id, status` | – | Unterhaltung ausblenden / einblenden |
| `POST messenger/group/read/toggle` | ✅ | Body `group_id, status` | – | Unterhaltung als gelesen / ungelesen markieren |
| `GET secret/pending` | ✅ 👁 | Query `_version, page` | `page, total_page, next_page, amount, list[]{sender,request}` | offene Anfragen auf private Bilder |
| `POST secret/pending/operate` | ✅ 👁 | Body `accept, id, ignore` | `act` | Anfrage auf private Bilder annehmen oder ablehnen |
| `GET secret/approved` | 👁 | Query `_version, limit, page` | `page, total_page, next_page, amount, list[]{sender,access}` | erteilte Freigaben privater Bilder (das Skript liest auch die Form `secret/approved/list` mit, die bisher nicht aufgezeichnet wurde) |
| `POST secret/approved/operate` | 👁 | Body `accept, id` | – | erteilte Freigabe ändern oder entziehen |
| `GET video/user/preview-list` | ✅ 👁 | Query `_version, limit, nickname, page` | `items[]{…}, total, next_page` | Videos eines Profils (Vorschau) |
| `GET geo/country/all` | ✅ | – | `countries[]{iso,status,developing,name,translations}` | Länderliste |
| `POST group/moderator/promote` | ✅ | Query `_version`; Body `cms_id, nickname` | `total, next_page, users[]` | Mitglied zum Moderator machen |
| `POST user/list/relationship` | ✅ | Query `_version` | `pending_list[], category[]{…}, list[]{…}, friend[], max_num, single` | eigene Beziehungen („Wir gehören zusammen“) |
| `POST secret/grant` | ✅ | nicht aufgezeichnet | nicht aufgezeichnet | private Bilder von sich aus freigeben |
| `POST comment/delete` | ✅ | nicht aufgezeichnet | nicht aufgezeichnet | Kommentar löschen (ältere Form) |
| `POST v2/comment/delete` | ✅ | nicht aufgezeichnet | nicht aufgezeichnet | Kommentar löschen |
| `POST messenger/group/delete` | ✅ | nicht aufgezeichnet | nicht aufgezeichnet | Unterhaltung löschen |

---
| `POST feed/homepage` | 👁 | Query `_version`; Body `age_max, age_min, age_range, category, distance, enable_search_gender, exid, genders, lat, location, lon, next…` | `next, exid, feed_list[]{…}, page` | Beiträge der Startseite; Filter wie `feed/homepage/search/arguments`, blättern mit `next`/`exid`. **Mitgelesen seit 0.23.0:** Wer mit einem Beitrag (`feed_list[].creator`) oder in einem Kasten (`feed_data.list`) erscheint, zählt als Quelle „Startseite“ (Grenzen der Spalte Gruppen); alle anderen Mitglieder der Antwort werden nur gemerkt |
| `POST v2/comment/preview` | 👁 | Body `comment_id, item_id, item_type, msg_id, type` | `comment{…}, item{…}, creator, comments{count,item_id,item_type,can_comment}, …` | der Kommentar, auf den eine Benachrichtigung zeigt, samt Beitrag (Seite `/notifications/detail`). **Mitgelesen seit 0.23.0:** `comment.creator` zählt als Quelle „Benachrichtigungen“; `actor_usernames` nennt bei zusammengefassten Benachrichtigungen alle Namen |
| `POST v2/like/preview` | 👁 | Body `comment_id, item_id, item_type, msg_id, type` | `comment{…}, item{…}, creator, comments{count,item_id,item_type,can_comment}, …` | der Like, auf den eine Benachrichtigung zeigt, samt Beitrag. Wer geliked hat, steht nur als Name in `actor_usernames`. **Mitgelesen seit 0.23.0:** nur fürs Gedächtnis |
| `POST v2/like/list` | 👁 | Body `item_id, item_type, page` | `users[], next, total` | wer einen Beitrag geliked hat. **Mitgelesen seit 0.23.0:** Bei einem eigenen Beitrag zählen die Mitglieder als Quelle „Likes“, sonst werden sie nur gemerkt. Eigen ist ein Beitrag, wenn `item_type`/`item_id` zuvor als `likes` eines Objekts mit dem eigenen Konto als `owner`/`creator` kamen, oder auf den Seiten `/images/settings` und `/video/settings` |
| `POST friends/requests/pending/in` | 👁 | Body `page` | `users[], next_page, total_count` | eingegangene Freundschaftsanfragen. **Mitgelesen seit 0.23.0:** zählt als Quelle „Freundschaftsanfragen“ (Grenzen der Spalte Interaktionen) |

## 10. Seiten ohne API-Weg

| Aufgabe | Lösung im Skript |
|---|---|
| Profilbesucher lesen | Seite `/connection/visitors` unsichtbar laden und auslesen |
| Sperren ohne uid | Formular auf `/setting/privacy/ignore-list` |
| Beitrittsanfragen annehmen | Knopf „Akzeptieren“ auf `/groups/<id>/requests` |
| Ort des Zweitwohnsitzes | Seite `/setting/profile` |
| Zwischenseite „Du hast die Regie!“ | `/view/announcement/page/1236` wird übersprungen. Ausgelöst wird sie durch den Code 24500 (Abschnitt 1) |

---

## 11. Rekorder

Mit *Experten-Einstellungen → API-Rekorder* schneidet das Skript die Abfragen der Seite mit.

- **Ein Eintrag je Art von Abfrage:** Methode, Pfad und die Namen der Parameter. Namen und Nummern am Ende eines Profil-Aufrufs gehören nicht zum Pfad (`user/info/*`, `matching/detail/*`, `quiz/get/user/result/*`), Zahlen im Pfad werden zu `*`.
- **Beispiele:** je Eintrag bis zu 12, eines je Form der Anfrage und je Antwort-Code. Ein neuer Fehlercode ist also ein neues Beispiel. Listen sind auf 50 Einträge gekürzt.
- **Bekannt oder neu:** Bekannt ist, was das Skript nutzt (`USED_API`) oder was in Abschnitt 9 beschrieben ist (`DOC_API`). Alles andere ist neu. Die Einstufung folgt immer der aktuellen Liste, auch für ältere Aufnahmen.
- **An Home Assistant:** Mit eingetragener Adresse geht die Aufnahme alle 30 Minuten dorthin, aber nur, wenn es etwas Neues gibt (neuer Eintrag, neues Beispiel, neues Scan-Protokoll). Home Assistant behält je Plattform und Konto die letzten 10 Stände im Ordner `swinger_companion/<Eintrag>/.rekorder`.

Vor dem Speichern wird geschwärzt:
- E-Mail-Adressen, Passwörter, Token, Sitzungs-IDs, Telefonnummern
- Nachrichten-, Profil- und Notiztexte, Interview-Antworten
- genaue Koordinaten und Postleitzahl (die Stadt bleibt)
- beim Geburtstag alles außer dem Jahr

Nicht geschwärzt wird seit 0.22.13 der Text einer Fehlerantwort (`code` ≠ 0): Er stammt von poppen und erklärt den Code.

Neue Funktionen lassen sich so einmal von Hand auslösen und danach nachbauen.

## Ergänzungen 2.29

### `POST messenger/group/item/p2p` (ID → Nickname) ✅
Body `{ group_id: "<uid>", nickname: "" }` → `data.group_data { uid, nickname, age[], gender[], avatar, payclass, user_status }`. poppens Profilseite ruft das selbst auf; funktioniert ohne bestehenden Chat (dann `group_id` = uid, `last_message: null`). Das Skript nutzt es erst nach bestandenem Selbsttest (Nick/Geschlecht/Alter bekannter Profile, kein leerer Chat), gedrosselt und je ID nur einmal.

### `GET user/search/detailed/arguments` ✅
Liefert die auf dem Server gemerkte letzte Suche (dieselben Felder wie der Body von `user/search`, dazu `lat`, `lon`, `is_default`). Jede `user/search`-Abfrage überschreibt sie – auch Hintergrund-Suchen. Das Skript schreibt die Antwort auf den gemerkten Nutzer-Stand um, solange eine eigene Hintergrund-Suche den Server-Stand verändert hat, und stellt ihn danach per Mini-Suche (`limit: 1`) wieder her.

### `POST group/attendee/approve` / `POST group/attendee/deny` ✅
Body `{ cms_id, uid }`. Annehmen bzw. Ablehnen einer Beitrittsanfrage (Hintergrund-Bearbeitung).

### `POST notification/msg/list` – `msg_type: "cms_private_request_group"`
`data { name, sender, link, link_to_request_page: "/groups/jreqs/<cms>", nicknames }`. Auslöser der Hintergrund-Bearbeitung. Löschen einer Benachrichtigung: `POST notification/msg/delete`, Body `{ id }` (seit 24.12.2026 aufgezeichnet, vom Skript nicht genutzt).
