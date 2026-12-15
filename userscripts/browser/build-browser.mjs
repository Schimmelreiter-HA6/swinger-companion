// baut browser/sc-browser.js: Ersatz für Tampermonkey + Skript (als Funktion, die der Ersatz nach dem Laden des Speichers aufruft)
import { readFileSync, writeFileSync } from 'node:fs';
const d = new URL('.', import.meta.url);
const skript = readFileSync(new URL('../swinger-companion.user.js', d), 'utf8');
const ver = (/@version\s+(\S+)/.exec(skript) || [])[1] || '?';
const shim = readFileSync(new URL('shim.js', d), 'utf8').replace('__VERSION__', ver + '-browser');
const out = shim.replace('__SKRIPT__();', () => '(function () {\n' + skript + '\n}).call(window);');
writeFileSync(new URL('sc-browser.js', d), out);
console.log('sc-browser.js', ver, out.length);
