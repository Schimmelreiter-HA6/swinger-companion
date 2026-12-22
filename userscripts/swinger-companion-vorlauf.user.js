// ==UserScript==
// @name         Swinger Companion – Vorlauf
// @namespace    https://github.com/Schimmelreiter/swinger-companion
// @version      1.0.1
// @description  Hält EroNity unsichtbar, bis Swinger Companion die Seite umgebaut hat (kein Aufblitzen des Originals). Nur zusammen mit „Swinger Companion“ sinnvoll.
// @match        https://www.eronity.com/*
// @match        https://eronity.com/*
// @grant        none
// @run-at       document-start
// @noframes
// @updateURL    https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion-vorlauf.user.js
// @downloadURL  https://raw.githubusercontent.com/Schimmelreiter-HA6/swinger-companion/main/userscripts/swinger-companion-vorlauf.user.js
// ==/UserScript==
// 0.18 (Nutzer 15.12.): Tampermonkey startet das große Hauptskript erst, wenn es dessen Speicher geladen hat – auf EroNity
//  gemessen gut 0,7 s nach dem ersten Bild. Dieses Vorskript braucht keinen Speicher und läuft deshalb sofort: Es blendet die
//  Seite aus (dunkler Hintergrund), bis das Hauptskript „html.ern-bereit“ setzt. Spätestens nach 3 s erscheint sie trotzdem
//  (Hauptskript aus, Design aus oder nicht installiert).
(function () {
  'use strict';
  const css = 'html:not(.ern-bereit) body { opacity: 0 !important; } html { background: #141518 !important; } html.ern-bereit body { transition: opacity .12s ease-out; }';
  const setzen = () => {
    const ziel = document.head || document.documentElement;
    if (!ziel) return false;
    const st = document.createElement('style');
    st.id = 'ern-vorlauf';
    st.textContent = css;
    ziel.appendChild(st);
    try { (window.__scZeiten = window.__scZeiten || {}).vorlauf = Math.round(performance.now()); } catch (e) { /* egal */ }
    setTimeout(() => { document.documentElement.classList.add('ern-bereit'); }, 3000);
    return true;
  };
  // ganz am Anfang gibt es manchmal noch kein <html> – dann auf das erste Element warten (vor dem ersten Bild)
  if (!setzen()) { const mo = new MutationObserver(() => { if (setzen()) mo.disconnect(); }); mo.observe(document, { childList: true, subtree: true }); }
})();
