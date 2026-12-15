# Swinger Companion im eingebauten Browser (ohne Tampermonkey)

Nutzer 15.12.2026: Claude darf das Skript im eingebauten Browser mit vollen Rechten laufen lassen (HA, Speicher, Scans,
Blockieren/Entsperren, Nachrichten/Formulare).

- `node browser/build-browser.mjs` baut `browser/sc-browser.js` (Ersatz für Tampermonkey + Skript, nicht im Git).
- Auf dem MiniPC liegt die Datei in `/srv/sc-browser/`, ausgeliefert von Caddy an den Poppen-Proxys (8800/8801) unter einem
  zufälligen Pfad `/__sc-…/` mit CORS (nur Heimnetz). Sicherung der Proxy-Dateien: `/root/claude-ha/alt/88xx.caddy.vor-sc-browser`.
- Laden je Seite (nach jedem echten Neuladen; reine #-Wechsel laden nicht neu → vorher `location.reload()`):
  `window.__scSeiteHost = 'www.poppen.de'` (nur hinter dem Proxy), dann die Datei holen und als `<script>` mit der
  nonce der Seite einsetzen (JOYclub verbietet eval), danach `await window.__scBrowserBereit`.
- Speicher: IndexedDB „sc-gm“ je Herkunft (eigener Speicher je Seite/Konto, gemeinsam nur über Home Assistant).
- Netz: GM_xmlhttpRequest über fetch; fremde Herkunft ohne Cookies und als text/plain (Home Assistants Webhooks beantworten
  keine OPTIONS-Vorabfrage).
- Konten im eingebauten Browser (15.12.): Poppen 8800 Wildschwein_AC, 8801 SizeQueenAC, JOYclub SizeQueenAC,
  EroNity Wildschwein_AC, xHamster SizeQueenAC. Home-Assistant-Adressen sind je Seite im Speicher (einmalig eingesetzt).
