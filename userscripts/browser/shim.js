// Swinger Companion im eingebauten Browser (ohne Tampermonkey) – Ersatz für die GM_-Funktionen.
// Wird vor das Skript gesetzt (build-browser.mjs) und mit einem Tool-Aufruf in eine geöffnete Seite geladen:
//   await (async () => { const t = await fetch('<Adresse>/sc-browser.js').then((r) => r.text()); (0, eval)(t); await window.__scBrowserBereit; })()
// Speicher: IndexedDB „sc-gm“ je Herkunft (wie ein eigener Browser je Seite; gemeinsam ist nur Home Assistant).
// window.__scSeiteHost: Seite, als die das Skript laufen soll (z. B. 'www.poppen.de' hinter dem Proxy auf dem MiniPC).
(() => {
  if (window.__scBrowserGeladen) return;
  window.__scBrowserGeladen = true;
  const w = window;
  const store = new Map();
  const listeners = new Map();
  let lid = 0;
  const kanal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sc-gm') : null;
  let db = null;
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('sc-gm', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const schreiben = (k, v) => { if (!db) return; try { const tx = db.transaction('kv', 'readwrite'); if (v === undefined) tx.objectStore('kv').delete(k); else tx.objectStore('kv').put(v, k); } catch (e) { console.warn('[SC-Browser] Speichern', k, e); } };
  const melden = (k, alt, neu, remote) => { for (const l of listeners.values()) if (l.k === k) { try { l.fn(k, alt, neu, remote); } catch (e) { /* egal */ } } };
  const kopie = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  if (kanal) kanal.onmessage = (ev) => { const m = ev.data || {}; const alt = store.get(m.k); if (m.weg) store.delete(m.k); else store.set(m.k, m.v); melden(m.k, alt, m.v, true); };
  w.GM_getValue = (k, d) => (store.has(k) ? kopie(store.get(k)) : d);
  w.GM_setValue = (k, v) => { const alt = store.get(k); const neu = kopie(v === undefined ? null : v); store.set(k, neu); schreiben(k, neu); try { kanal && kanal.postMessage({ k, v: neu }); } catch (e) { /* egal */ } melden(k, alt, neu, false); };
  w.GM_deleteValue = (k) => { const alt = store.get(k); store.delete(k); schreiben(k, undefined); try { kanal && kanal.postMessage({ k, weg: true }); } catch (e) { /* egal */ } melden(k, alt, undefined, false); };
  w.GM_listValues = () => [...store.keys()];
  w.GM_addValueChangeListener = (k, fn) => { listeners.set(++lid, { k, fn }); return lid; };
  w.GM_removeValueChangeListener = (id) => { listeners.delete(id); };
  const menue = w.__scMenu = [];
  w.GM_registerMenuCommand = (name, fn) => { const i = menue.findIndex((m) => m.name === name); if (i >= 0) menue.splice(i, 1); menue.push({ name, fn }); return name; };
  w.GM_unregisterMenuCommand = (name) => { const i = menue.findIndex((m) => m.name === name); if (i >= 0) menue.splice(i, 1); };
  w.__scMenuRufe = (name) => { const m = menue.find((x) => x.name === name || x.name.includes(name)); if (!m) return 'nicht gefunden'; m.fn(); return m.name; };
  w.GM_setClipboard = (t) => { try { navigator.clipboard.writeText(String(t)); } catch (e) { /* egal */ } };
  // fetch statt Tampermonkeys Netz: geht nur, wo die Gegenseite CORS erlaubt (Home Assistant: Webhooks); fremde Herkunft ohne
  //  Cookies (mit Cookies verlangt CORS eine ausdrückliche Freigabe, die Home Assistant nicht gibt)
  w.GM_xmlhttpRequest = (o) => {
    const ctl = new AbortController();
    let fertig = false;
    const t = o.timeout ? setTimeout(() => { if (fertig) return; fertig = true; ctl.abort(); o.ontimeout && o.ontimeout({}); }, o.timeout) : 0;
    const h = Object.assign({}, o.headers || {}); delete h.Referer; delete h.referer; delete h.Cookie; delete h.cookie; delete h['User-Agent'];
    // fremde Herkunft: keine Vorab-Anfrage (OPTIONS) auslösen – Home Assistants Webhooks beantworten sie nicht. JSON geht als
    //  text/plain (der Webhook liest den Rumpf trotzdem als JSON), andere eigene Kopfzeilen fallen weg.
    let fremd = true; try { fremd = new URL(o.url, location.href).origin !== location.origin; } catch (e) { /* fremd */ }
    if (fremd) for (const k of Object.keys(h)) { if (/^content-type$/i.test(k)) h[k] = 'text/plain;charset=UTF-8'; else if (!/^(accept|accept-language|content-language)$/i.test(k)) delete h[k]; }
    fetch(o.url, { method: o.method || 'GET', headers: h, body: o.data, signal: ctl.signal, credentials: (() => { try { return !o.anonymous && new URL(o.url, location.href).origin === location.origin ? 'include' : 'omit'; } catch (e) { return 'omit'; } })() }).then(async (r) => {
      if (fertig) return; fertig = true; clearTimeout(t);
      let response, text = '';
      if (o.responseType === 'blob') response = await r.blob();
      else if (o.responseType === 'arraybuffer') response = await r.arrayBuffer();
      else { text = await r.text(); response = text; if (o.responseType === 'json') { try { response = JSON.parse(text); } catch (e) { response = null; } } }
      const responseHeaders = [...r.headers].map(([k, v]) => `${k}: ${v}`).join('\r\n');
      const ant = { status: r.status, statusText: r.statusText, responseText: text, response, responseHeaders, finalUrl: r.url, readyState: 4 };
      o.onload && o.onload(ant); o.onloadend && o.onloadend(ant);
    }).catch((e) => { if (fertig) return; fertig = true; clearTimeout(t); const ant = { status: 0, error: String(e && e.message || e), readyState: 4 }; o.onerror && o.onerror(ant); o.onloadend && o.onloadend(ant); });
    return { abort() { if (!fertig) { fertig = true; ctl.abort(); o.onabort && o.onabort({}); } } };
  };
  w.unsafeWindow = w;
  w.GM_info = { script: { name: 'Swinger Companion', version: '__VERSION__' }, scriptHandler: 'Claude-Browser', version: '1' };
  w.__scBrowserBereit = (async () => {
    try {
      db = await idb();
      await new Promise((res) => { const tx = db.transaction('kv', 'readonly'); const os = tx.objectStore('kv'); const r = os.openCursor(); r.onsuccess = () => { const c = r.result; if (c) { store.set(c.key, c.value); c.continue(); } else res(); }; r.onerror = () => res(); });
    } catch (e) { console.warn('[SC-Browser] Speicher nicht verfügbar – nur für diese Seite', e); }
    try { __SKRIPT__(); } catch (e) { console.error('[SC-Browser] Skript', e); throw e; }
    return { werte: store.size };
  })();
})();
