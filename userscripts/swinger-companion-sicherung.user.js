// ==UserScript==
// @name         Swinger Companion – Sicherung
// @namespace    https://github.com/Schimmelreiter/swinger-companion
// @version      1.0.3
// @description  Keeps the backup copies of Swinger Companion (measurements, anchors) so they are not handed to every page. / Hält die Sicherungskopien von Swinger Companion, damit sie nicht jeder Seite mitgegeben werden.
// @icon         https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/custom_components/swinger_companion/brand/icon.png
// @match        https://www.joyclub.de/sc-sicherung*
// @match        https://www.eronity.com/sc-sicherung*
// @match        https://eronity.com/sc-sicherung*
// @match        https://xhamster.com/sc-sicherung*
// @match        https://*.xhamster.com/sc-sicherung*
// @match        https://www.poppen.de/sc-sicherung*
// @match        https://poppen.de/sc-sicherung*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @run-at       document-start
// @updateURL    https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion-sicherung.user.js
// @downloadURL  https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion-sicherung.user.js
// ==/UserScript==

// Swinger Companion opens <site>/sc-sicherung in a hidden frame of the same site and talks to this script with postMessage.
// This script only runs there, so Tampermonkey hands its store (the large backup copies) to that one page only.
// Only messages from the parent frame of the same origin are answered, and only the backup keys are accepted.
(() => {
  'use strict';
  const ERLAUBT = /^(sc_f3_mess$|vaf2_mir_(m_\d+|arch|q)$|jaf_anc\|)/;
  try { window.stop(); } catch (e) { /* the site's page is not needed */ }
  if (window.top === window) {
    // opened directly: a short note instead of the site's error page
    const zeigen = () => {
      const n = GM_listValues().filter((k) => ERLAUBT.test(k));
      const groesse = n.reduce((s, k) => s + String(GM_getValue(k, '') || '').length, 0);
      document.documentElement.innerHTML = '<head><meta charset="utf-8"><title>Swinger Companion – Sicherung</title></head>' +
        '<body style="font:16px system-ui,sans-serif;margin:2em;max-width:40em">' +
        '<h1 style="font-size:1.3em">Swinger Companion – Sicherung</h1>' +
        `<p>Dieses Skript hält ${n.length} Sicherungskopien (${(groesse / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB) für Swinger Companion.</p>` +
        '<p>This script keeps the backup copies of Swinger Companion.</p></body>';
    };
    if (document.documentElement) zeigen(); else document.addEventListener('DOMContentLoaded', zeigen, { once: true });
    return;
  }
  const O = location.origin;
  const antwort = (m) => { try { window.parent.postMessage(m, O); } catch (e) { /* parent gone */ } };
  window.addEventListener('message', (ev) => {
    if (ev.origin !== O || ev.source !== window.parent) return;
    const m = ev.data;
    if (!m || m.sct !== 1 || !m.id || !m.op) return;
    try {
      if (m.op === 'setzen') {
        const gesetzt = [];
        for (const [k, v] of Object.entries(m.werte || {})) {
          if (!ERLAUBT.test(k)) continue;
          GM_setValue(k, v);
          const zur = GM_getValue(k, undefined);
          if (zur !== undefined && JSON.stringify(zur).length === JSON.stringify(v).length) gesetzt.push(k);
        }
        antwort({ sct: 1, id: m.id, ok: true, gesetzt });
      } else if (m.op === 'holen') {
        const werte = {};
        for (const k of m.keys || []) { if (!ERLAUBT.test(k)) continue; const v = GM_getValue(k, undefined); if (v !== undefined) werte[k] = v; }
        antwort({ sct: 1, id: m.id, ok: true, werte });
      } else if (m.op === 'loeschen') {
        for (const k of m.keys || []) if (ERLAUBT.test(k)) GM_deleteValue(k);
        antwort({ sct: 1, id: m.id, ok: true });
      } else if (m.op === 'liste') {
        const keys = GM_listValues().filter((k) => ERLAUBT.test(k) && k.startsWith(m.pre || '')).map((k) => [k, String(GM_getValue(k, '') || '').length]);
        antwort({ sct: 1, id: m.id, ok: true, keys });
      } else antwort({ sct: 1, id: m.id, ok: false, err: 'unbekannt: ' + m.op });
    } catch (e) { antwort({ sct: 1, id: m.id, ok: false, err: String(e && e.message || e) }); }
  });
  antwort({ sct: 1, bereit: true, v: (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '1' });
})();
