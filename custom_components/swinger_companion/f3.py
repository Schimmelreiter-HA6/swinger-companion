"""0.20: Fickliste Format 3 (docs/FORMAT3.md) im gemeinsamen Abgleich (sync_v1).

Alle Sammlungen liegen als Einheiten ``f3/…`` in einem eigenen Bereich des Abgleichs (``F3_PID``), gemeinsam für
alle eigenen Personen: Personen und Konten gehören allen, Einträge und Treffen tragen die eigene Person in der ID
bzw. im Feld ``ich``. Jede Einheit ist ein Feld; ein Datensatz entsteht mit ``f3/<sammlung>/<id>`` = ``true`` und
wird mit einer Löschmarke auf derselben Einheit gelöscht (danach werden ältere Feldänderungen abgelehnt).
"""

from __future__ import annotations

import functools
import json
import re
from typing import Any

F3_PID = "_f3"
F3_PREFIX = "f3/"
COLLECTIONS = ("ich", "person", "konto", "eintrag", "treffen", "bezug", "party")

_I = r"i:[A-Za-z0-9_-]{1,40}"
_P = r"p:[A-Za-z0-9_-]{1,40}"
_T = r"t:[A-Za-z0-9_-]{1,40}"
_K = r"[a-z][a-z0-9]{1,15}:[^/\s|]{1,120}"
_MK = r"[^/\s]{1,120}"
_PF = r"[a-z][a-z0-9]{1,15}"

STATUS = ("want", "done", "no", "never")
MEDIEN_MODI = ("alle", "person", "keine")
BEZUG_ARTEN = ("partner", "stamm", "sonst")
THUMB_MAX = 64 * 1024
STAND_MAX = 32 * 1024
FORTSETZEN_MAX = 4 * 1024   # Stelle eines abgebrochenen Scans (Schritt, Seite …)
GAESTE_MAX = 256 * 1024   # Gästeliste einer Party (0.22.5: mit Vorschaubild je Gast)
TEILNAHME = ("registered", "waitlist", "bookmarked")
FIG_PERSONEN = 4
_SHA = re.compile(r"^[0-9a-f]{64}$")

_UNITS: list[tuple[re.Pattern[str], str]] = [(re.compile(f"^f3/{rx}$"), kind) for rx, kind in (
    (f"ich/({_I})", "rec"),
    (f"ich/({_I})/name", "str60"),
    (f"ich/({_I})/konten", "konten"),
    (f"ich/({_I})/scan/{_PF}", "scan"),                   # 0.24: letzter Scan dieser eigenen Person je Plattform
    (f"ich/({_I})/fortsetzen/{_PF}/[a-z]{{1,20}}", "fortsetzen"),   # 0.26.2: Stelle eines abgebrochenen Scans (alle Geräte)
    (f"ich/({_I})/moppel/{_K}", "einstufung"),           # 0.24: Moppel-Einstufung eines Kontos durch diese eigene Person
    (f"person/({_P})", "rec"),
    (f"person/({_P})/typ", "str40"),
    (f"person/({_P})/ext", "ext"),
    (f"person/({_P})/ich", "ich"),                        # diese Person ist eine eigene Person (z. B. Partner/in)
    (f"person/({_P})/medium/{_MK}", "medium"),            # manuell zugefügt (ohne Konto)
    (f"person/({_P})/medium/{_MK}/personen", "personen"),
    (f"person/({_P})/tel", "tel"),                        # 0.21: Personen ohne Konto (auch mit Konto möglich)
    (f"person/({_P})/anschrift", "anschrift"),
    (f"person/({_P})/kommentar", "notiz"),                # gemeinsam (die Anmerkung im Eintrag ist je eigener Person)
    (f"konto/({_K})", "rec"),
    (f"konto/({_K})/(?:pf|uid|nick|typ)", "str120"),
    (f"konto/({_K})/url", "url"),
    (f"konto/({_K})/tot", "tot"),
    (f"konto/({_K})/thumb", "thumb"),
    (f"konto/({_K})/person/{_P}", "true"),
    (f"konto/({_K})/medium/{_MK}", "medium"),
    (f"konto/({_K})/medium/{_MK}/personen", "personen"),
    (f"konto/({_K})/stand/[0-9]{{1,16}}", "stand"),       # 0.21: Profil-Archiv
    (f"konto/({_K})/fig", "fig"),                         # 0.24: Größe/Gewicht laut Profil (Tatsache, mit Abrufzeit)
    (f"konto/({_K})/aktiv", "aktiv"),                     # 0.26.4: zuletzt gesehen / erstes Bild (EroNity-Quallen, alle Geräte)
    (f"eintrag/({_I}/{_P})", "rec"),
    (f"eintrag/({_I}/{_P})/status", "status"),
    (f"eintrag/({_I}/{_P})/name", "str60"),
    (f"eintrag/({_I}/{_P})/notiz", "notiz"),
    (f"eintrag/({_I}/{_P})/fremdMedien", "bool"),
    (f"eintrag/({_I}/{_P})/angaben", "angaben"),          # 0.26.4: von Hand nachgetragen/überschrieben, je eigenes Ich (Quelle „Swinger Companion“)
    (f"eintrag/({_I}/{_P})/tel", "tel"),                  # 0.26: je eigener Person (nicht gemeinsam sichtbar)
    (f"eintrag/({_I}/{_P})/telegram", "str120"),          # 0.26: https://t.me/<name>
    (f"eintrag/({_I}/{_P})/medien/{_K}", "modus"),
    (f"eintrag/({_I}/{_P})/verlauf/[0-9]{{1,16}}", "str200"),
    (f"treffen/({_T})", "rec"),
    (f"treffen/({_T})/ich", "ich"),
    (f"treffen/({_T})/konto", "kontoid"),
    (f"treffen/({_T})/(?:datum|zeit|wo|club|link)", "str400"),
    (f"treffen/({_T})/notiz", "notiz"),
    (f"treffen/({_T})/person/{_P}", "true"),
    (f"bezug/({_P}\\|{_P})", "rec"),
    (f"bezug/({_P}\\|{_P})/art", "art"),
    (f"bezug/({_P}\\|{_P})/text", "str60"),
    # 0.22: Event-Historie (gemeinsam): eine Party je <pf>:<event-id>, Status je eigenem Konto, Gästeliste
    (f"party/({_K})", "rec"),
    (f"party/({_K})/(?:name|club|wo|start|ende)", "str400"),
    (f"party/({_K})/link", "url"),
    (f"party/({_K})/gaeste", "gaeste"),
    (f"party/({_K})/konto/{_K}", "teilnahme"),
)]


class F3Error(ValueError):
    """Ungültige Einheit oder ungültiger Wert."""


@functools.lru_cache(maxsize=262144)
def parse(unit: str) -> tuple[str, str, str] | None:
    """``f3/<sammlung>/<id>[/…]`` → (sammlung, id, rest) oder None, wenn die Einheit nicht vorgesehen ist."""
    for rx, _kind in _UNITS:
        if m := rx.match(unit):
            col = unit.split("/", 2)[1]
            rid = m.group(1)
            rest = unit[len(f"f3/{col}/{rid}"):].lstrip("/")
            return col, rid, rest
    return None


def _kind(unit: str) -> str | None:
    return next((kind for rx, kind in _UNITS if rx.match(unit)), None)


def _str(v: Any, n: int) -> str:
    if not isinstance(v, str) or len(v) > n:
        raise F3Error(f"Text bis {n} Zeichen")
    return v


def check(unit: str, value: Any) -> Any:
    """Wert einer Einheit prüfen und bereinigt zurückgeben; wirft F3Error."""
    kind = _kind(unit)
    if kind is None:
        raise F3Error("unbekannte Einheit (docs/FORMAT3.md)")
    if kind == "rec" or kind == "true":
        if value is not True:
            raise F3Error("true")
        return True
    if value is None and kind not in ("rec", "true"):
        return None  # Feld leeren
    if kind.startswith("str"):
        return _str(value, int(kind[3:]))
    if kind == "notiz":
        return _str(value, 8000)
    if kind == "url":
        v = _str(value, 2000)
        if v and not v.startswith("https://"):
            raise F3Error("Link mit https://")
        return v
    if kind == "status":
        if value not in STATUS:
            raise F3Error(f"status: {', '.join(STATUS)} oder null")
        return value
    if kind == "modus":
        if value not in MEDIEN_MODI:
            raise F3Error(f"medien: {', '.join(MEDIEN_MODI)}")
        return value
    if kind == "art":
        if value not in BEZUG_ARTEN:
            raise F3Error(f"art: {', '.join(BEZUG_ARTEN)}")
        return value
    if kind == "bool":
        if not isinstance(value, bool):
            raise F3Error("true oder false")
        return value
    if kind == "tot":
        if not isinstance(value, (int, float)) or isinstance(value, bool) or value < 0:
            raise F3Error("Zeitpunkt (ms) oder null")
        return int(value)
    if kind == "thumb":
        v = _str(value, THUMB_MAX)
        if not re.match(r"^data:image/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$", v):
            raise F3Error("Vorschaubild als data-URL (JPEG/PNG/WebP)")
        return v
    if kind == "ext":
        if not isinstance(value, dict):
            raise F3Error("Objekt {ort, kurz, texte, bild}")
        return {k: value[k] for k in ("ort", "kurz", "texte", "bild") if k in value}
    if kind in ("konten", "personen"):
        rx = re.compile(f"^{_K}$" if kind == "konten" else f"^(?:{_P}|{_I})$")
        if not isinstance(value, list) or len(value) > 50 or not all(isinstance(x, str) and rx.match(x) for x in value):
            raise F3Error("Liste von IDs")
        return list(dict.fromkeys(value))
    if kind == "medium":
        if not isinstance(value, dict) or value.get("art") not in ("bild", "video"):
            raise F3Error("{art: bild|video, src, vid?, at}")
        out = {"art": value["art"], "src": _str(value.get("src") or "", 2000)}
        if value.get("vid") is not None:
            out["vid"] = _str(str(value["vid"]), 120)
        if isinstance(value.get("at"), (int, float)) and not isinstance(value.get("at"), bool):
            out["at"] = int(value["at"])
        # Fingerabdrücke für Duplikate über Konten hinweg (docs/FORMAT3.md „Duplikate“)
        if isinstance(value.get("sha"), str) and re.match(r"^[0-9a-f]{64}$", value["sha"]):
            out["sha"] = value["sha"]
        if isinstance(value.get("dhash"), str) and re.match(r"^[0-9a-f]{16}$", value["dhash"]):
            out["dhash"] = value["dhash"]
        if isinstance(value.get("px"), int) and not isinstance(value.get("px"), bool) and value["px"] > 0:
            out["px"] = value["px"]
        # 0.26: Videos nur nach Auswahl (Userscript 0.16) – vorgeschlagen, ausgewählt, verworfen, nur für Freunde
        for k in ("vorschlag", "wahl", "nein", "freunde"):
            if value.get(k) is True:
                out[k] = True
        return out
    if kind == "tel":
        if not isinstance(value, list) or len(value) > 10:
            raise F3Error("Liste [{nr, art}] (bis 10)")
        out = []
        for x in value:
            if not isinstance(x, dict) or not isinstance(x.get("nr"), str) or not x["nr"].strip():
                raise F3Error("{nr, art}")
            out.append({"nr": _str(x["nr"].strip(), 40), "art": _str(str(x.get("art") or ""), 40)})
        return out
    if kind == "anschrift":
        if not isinstance(value, dict):
            raise F3Error("{strasse, plz, ort, land}")
        return {k: _str(str(value[k]), 120) for k in ("strasse", "plz", "ort", "land") if value.get(k)}
    if kind == "stand":
        if not isinstance(value, dict) or len(json.dumps(value, separators=(",", ":"))) > STAND_MAX:
            raise F3Error(f"Stand als Objekt bis {STAND_MAX // 1024} KB")
        for k in ("bild", "seite"):
            if value.get(k) is not None and not (isinstance(value[k], str) and _SHA.match(value[k])):
                raise F3Error(f"{k}: SHA-256")
        out = {k: value[k] for k in ("nick", "typ", "ort", "alter", "warum", "stufe", "bild", "seite", "daten") if value.get(k) is not None}
        for k in ("nick", "typ", "ort", "warum"):
            if k in out:
                _str(out[k], 200)
        return out
    if kind == "ich":
        if not isinstance(value, str) or not re.match(f"^{_I}$", value):
            raise F3Error("ID einer eigenen Person (i:…)")
        return value
    if kind == "teilnahme":
        if value not in TEILNAHME:
            raise F3Error(f"teilnahme: {', '.join(TEILNAHME)} oder null")
        return value
    if kind == "gaeste":
        if not isinstance(value, list) or len(value) > 3000 or len(json.dumps(value, separators=(",", ":"))) > GAESTE_MAX:
            raise F3Error(f"Gästeliste als Liste bis {GAESTE_MAX // 1024} KB")
        out = []
        for g in value:
            if not isinstance(g, dict):
                raise F3Error("Gast {n?, t, a?, l?}")
            x: dict[str, Any] = {"t": _str(str(g.get("t") or ""), 40)}
            if g.get("n"):
                x["n"] = _str(str(g["n"]), 120)
            if isinstance(g.get("a"), list):
                x["a"] = [int(a) for a in g["a"][:2] if isinstance(a, int) and not isinstance(a, bool) and 0 < a < 130]
            if g.get("l"):
                lk = _str(str(g["l"]), 400)
                if not lk.startswith("https://"):
                    raise F3Error("Link mit https://")
                x["l"] = lk
            if g.get("anon"):
                x["anon"] = True
            if g.get("b"):   # 0.22.5: Vorschaubild (SHA-256 einer Datei in _f3/)
                if not isinstance(g["b"], str) or not re.match(r"^[0-9a-f]{64}$", g["b"]):
                    raise F3Error("Vorschaubild: SHA-256")
                x["b"] = g["b"]
            out.append(x)
        return out
    if kind == "kontoid":
        if not isinstance(value, str) or not re.match(f"^{_K}$", value):
            raise F3Error("Konto-ID (<pf>:…)")
        return value
    if kind == "scan":
        if not isinstance(value, dict) or not _ms(value.get("beginn")):
            raise F3Error("{beginn, ende?, von?}")
        out = {"beginn": int(value["beginn"])}
        if value.get("ende") is not None:
            if not _ms(value["ende"]):
                raise F3Error("ende: Zeitpunkt (ms)")
            out["ende"] = int(value["ende"])
        if value.get("von"):
            out["von"] = _str(str(value["von"]), 60)
        # 0.26.2: Sperre über alle Geräte – Gerät (Kennung der Installation) und Puls (ms, jede Minute während des Laufs)
        if value.get("geraet"):
            out["geraet"] = _str(str(value["geraet"]), 40)
        if value.get("puls") is not None:
            if not _ms(value["puls"]):
                raise F3Error("puls: Zeitpunkt (ms)")
            out["puls"] = int(value["puls"])
        # 0.26.2: Fortschritt des laufenden Scans für andere Geräte (mit dem Puls, alle 15 s)
        fs = value.get("fortschritt")
        if fs is not None:
            if not isinstance(fs, dict):
                raise F3Error("fortschritt: {text?, anteil?, zahlen?, at?}")
            fo: dict[str, Any] = {}
            if fs.get("text"):
                fo["text"] = _str(str(fs["text"]), 200)
            if fs.get("anteil") is not None:
                a = fs["anteil"]
                if isinstance(a, bool) or not isinstance(a, (int, float)) or not 0 <= a <= 1:
                    raise F3Error("fortschritt.anteil: 0…1")
                fo["anteil"] = round(float(a), 4)
            z = fs.get("zahlen")
            if z is not None:
                if not isinstance(z, list) or len(z) > 12:
                    raise F3Error("fortschritt.zahlen: bis 12 [Bezeichnung, Zahl]")
                fo["zahlen"] = []
                for e in z:
                    if not isinstance(e, list) or len(e) != 2 or isinstance(e[1], bool) or not isinstance(e[1], int) or not 0 <= e[1] <= 10_000_000:
                        raise F3Error("fortschritt.zahlen: [Bezeichnung, Zahl]")
                    fo["zahlen"].append([_str(str(e[0]), 40), e[1]])
            for k in ("at", "regung"):   # regung: letzte Änderung des Fortschritts (2 Minuten ohne = hängt)
                if fs.get(k) is not None:
                    if not _ms(fs[k]):
                        raise F3Error(f"fortschritt.{k}: Zeitpunkt (ms)")
                    fo[k] = int(fs[k])
            out["fortschritt"] = fo
        # 0.24.1: Ergebnis des Laufs (Statistik für den Scan-Dialog und die Push-Nachricht der App)
        stat = value.get("stat")
        if stat is not None:
            if not isinstance(stat, dict):
                raise F3Error("stat: {ignoriert, whitelist, vermessen, inaktiv?, abgebrochen?}")
            st = {}
            for k in ("ignoriert", "whitelist", "vermessen"):
                n = stat.get(k, 0)
                if isinstance(n, bool) or not isinstance(n, int) or not 0 <= n <= 1_000_000:
                    raise F3Error(f"stat.{k}: Anzahl")
                st[k] = n
            for k in ("inaktiv", "abgebrochen"):
                if stat.get(k) is True:
                    st[k] = True
            out["stat"] = st
        return out
    if kind == "einstufung":
        if not isinstance(value, dict) or value.get("s") not in (0, 1, 2, 3) or isinstance(value.get("s"), bool) or not _ms(value.get("at")):
            raise F3Error("{s: 0…3, bmi?, at}")
        out = {"s": value["s"], "at": int(value["at"])}
        if value.get("bmi") is not None:
            out["bmi"] = _bmi(value["bmi"])
        return out
    if kind == "fortsetzen":
        if not isinstance(value, dict) or not _ms(value.get("at")) or not isinstance(value.get("s"), dict):
            raise F3Error("{at, s: {…}}")
        out = {"at": int(value["at"]), "s": value["s"]}
        if len(json.dumps(out, ensure_ascii=False)) > FORTSETZEN_MAX:
            raise F3Error(f"Stelle zu groß (höchstens {FORTSETZEN_MAX} Zeichen)")
        return out
    if kind == "angaben":
        # {at, geb?, h?, w?, kb?, g?, ort?} – jedes Feld einzeln; fehlt es, gilt das Profil bzw. ein verknüpftes Konto
        if not isinstance(value, dict) or not _ms(value.get("at")):
            raise F3Error("{at, geb?, h?, w?, kb?, g?, ort?}")
        out: dict[str, Any] = {"at": int(value["at"])}
        for k, lo, hi in (("geb", 1900, 2100), ("h", 100, 250), ("w", 25, 400)):
            if value.get(k) is not None:
                v = value[k]
                if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
                    raise F3Error(f"{k}: {lo}…{hi}")
                out[k] = int(v) if k == "geb" else round(float(v), 1)
        if value.get("g") not in (None, ""):
            if value["g"] not in ("w", "m", "d"):
                raise F3Error("g: w, m oder d")
            out["g"] = value["g"]
        for k, n in (("kb", 40), ("ort", 80)):
            if value.get(k) not in (None, ""):
                out[k] = _str(str(value[k]), n)
        return out
    if kind == "aktiv":
        if not isinstance(value, dict) or not _ms(value.get("at")) or not isinstance(value.get("inaktiv"), bool):
            raise F3Error("{at, inaktiv, ll?, bild?}")
        out = {"at": int(value["at"]), "inaktiv": value["inaktiv"]}
        if value.get("ll"):
            out["ll"] = _str(str(value["ll"]), 80)
        if value.get("bild"):
            b = _str(str(value["bild"]), 300)
            if not re.match(r"^(?:https://|/content/)[^\s\"']+$", b):
                raise F3Error("bild: https://… oder /content/…")
            out["bild"] = b
        return out
    if kind == "fig":
        if not isinstance(value, dict) or not _ms(value.get("at")) or not isinstance(value.get("p", []), list) or len(value.get("p", [])) > FIG_PERSONEN:
            raise F3Error(f"{{at, p: [{{h, w, wmax?, g?}}] (bis {FIG_PERSONEN}), kb?}}")
        out = {"at": int(value["at"]), "p": []}
        for x in value.get("p", []):
            if not isinstance(x, dict):
                raise F3Error("Person {h, w, g?}")
            y: dict[str, Any] = {}
            for k, lo, hi in (("h", 100, 250), ("w", 25, 400), ("wmax", 25, 400)):   # wmax: Gewicht nur als Band bekannt
                if x.get(k) is not None:
                    if not isinstance(x[k], (int, float)) or isinstance(x[k], bool) or not lo <= x[k] <= hi:
                        raise F3Error(f"{k}: {lo}…{hi}")
                    y[k] = round(float(x[k]), 1)
            if x.get("g"):
                y["g"] = _str(str(x["g"]), 20)
            out["p"].append(y)
        if value.get("kb") not in (None, ""):
            out["kb"] = _str(str(value["kb"]), 40)
        return out
    raise F3Error("unbekannte Einheit")


def _ms(v: Any) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0


def _bmi(v: Any) -> float:
    if not isinstance(v, (int, float)) or isinstance(v, bool) or not 8 <= v <= 150:
        raise F3Error("bmi: 8…150")
    return round(float(v), 1)


def record_unit(unit: str) -> str | None:
    """Einheit des Datensatzes, zu dem ``unit`` gehört (für das Löschen); None für den Datensatz selbst."""
    p = parse(unit)
    if p is None or not p[2]:
        return None
    return f"f3/{p[0]}/{p[1]}"


def max_bytes(unit: str, default: int) -> int:
    if unit.startswith("f3/konto/") and unit.endswith("/thumb"):
        return THUMB_MAX + 100
    if unit.startswith("f3/konto/") and "/stand/" in unit:
        return STAND_MAX + 100
    if unit.startswith("f3/party/") and unit.endswith("/gaeste"):
        return GAESTE_MAX + 100
    return default


def scan_uebernommen(unit: str, value: Any, cur: Any) -> str:
    """0.26.2: Scan-Stand eines Geräts, dessen Lauf ein anderes Gerät inzwischen übernommen hat → Fehlertext, sonst ''.

    Übernommen heißt: der gespeicherte Stand stammt von einem anderen Gerät und hat einen jüngeren Beginn.
    """
    if _kind(unit) != "scan" or not isinstance(value, dict) or not isinstance(cur, dict):
        return ""
    g_neu, g_alt = value.get("geraet"), cur.get("geraet")
    if not g_neu or not g_alt or g_neu == g_alt:
        return ""
    if int(cur.get("beginn") or 0) > int(value.get("beginn") or 0):
        return "Scan von einem anderen Gerät übernommen – hier abbrechen"
    return ""


# ---------- Lesen: Datensätze aus den Einheiten ----------

def record(col: str, rid: str, group: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    """0.27.4: ein Datensatz aus seinen Einheiten (``group``: Einheit → Eintrag) – dasselbe Ergebnis wie ``view`` für
    diesen Datensatz; None, wenn er nicht (mehr) gilt."""
    root = group.get(f"f3/{col}/{rid}")
    if root is None or root.get("del") or root.get("v") is not True:
        return None
    rec: dict[str, Any] = {"id": rid}
    pre = len(f"f3/{col}/{rid}")
    for u in sorted(group):
        x = group[u]
        if x.get("del"):
            continue
        rest = u[pre:].lstrip("/")
        rec.setdefault("_ts", {})[rest or "."] = x.get("ts", 0)
        rec.setdefault("_by", {})[rest or "."] = x.get("by") or ""
        if not rest:
            continue
        v = x.get("v")
        parts = rest.split("/")
        if col == "konto" and parts[0] == "person":
            rec.setdefault("personen", []).append(parts[1])
        elif col in ("konto", "person") and parts[0] == "medium":
            m = rec.setdefault("medien", {}).setdefault(parts[1], {"k": parts[1]})
            if len(parts) == 3:
                m["personen"] = v
            elif isinstance(v, dict):
                m.update(v)
        elif col == "konto" and parts[0] == "stand":
            rec.setdefault("staende", []).append(dict(v, at=int(parts[1])) if isinstance(v, dict) else {"at": int(parts[1])})
        elif col == "ich" and parts[0] == "fortsetzen" and len(parts) == 3:
            if v is not None:
                rec.setdefault("fortsetzen", {}).setdefault(parts[1], {})[parts[2]] = v
        elif col == "ich" and parts[0] in ("scan", "moppel"):
            if v is not None:
                rec.setdefault(parts[0], {})[parts[1]] = v
        elif col == "party" and parts[0] == "konto":
            if v is not None:
                rec.setdefault("konten", {})[parts[1]] = v
        elif col == "treffen" and parts[0] == "person":
            rec.setdefault("personen", []).append(parts[1])
        elif col == "eintrag" and parts[0] == "medien":
            rec.setdefault("medien", {})[parts[1]] = v
        elif col == "eintrag" and parts[0] == "verlauf":
            rec.setdefault("verlauf", []).append({"at": int(parts[1]), "was": v})
        elif v is not None:
            rec[parts[0]] = v
    if col == "konto":
        rec["medien"] = list(rec.get("medien", {}).values())
        if "staende" in rec:
            rec["staende"].sort(key=lambda x: x["at"])
    elif col == "person":
        if "medien" in rec:
            rec["medien"] = list(rec["medien"].values())
    elif col == "eintrag":
        rec["verlauf"] = sorted(rec.get("verlauf", []), key=lambda x: x["at"])
    return rec


_ICH_NEBEN = ("scan/", "moppel/", "fortsetzen/")


class Index:
    """0.27.4: die Ansicht (wie ``view``) wird nur für geänderte Datensätze neu gebaut.

    Vorher entstand sie nach jeder Änderung komplett neu – bei über 300.000 Einheiten ein bis zwei Sekunden im
    Hauptprozess von Home Assistant, und das bei jedem Messwert, den ein Gerät schickte.
    ``fl_rev`` zählt nur Änderungen, die eine Fickliste betreffen können (nicht: Messwerte fremder Konten, Scan-Stände).
    """

    def __init__(self, units: dict[str, dict[str, Any]]) -> None:
        self.units = units
        self.groups: dict[tuple[str, str], dict[str, dict[str, Any]]] = {}
        self.fremd: set[str] = set()   # Einheiten, die nicht vorgesehen sind (zählen nur mit)
        self.n = 0
        self.rev = 0
        self.fl_rev = 0
        self.out: dict[str, dict[str, Any]] = {c: {} for c in COLLECTIONS}
        for u, x in units.items():
            self._eintragen(u, x)
        for (col, rid), g in self.groups.items():
            rec = record(col, rid, g)
            if rec is not None:
                self.out[col][rid] = rec

    def _eintragen(self, u: str, x: dict[str, Any]) -> tuple[str, str, str] | None:
        p = parse(u)
        if p is None:
            if u not in self.fremd:
                self.fremd.add(u); self.n += 1
            return None
        g = self.groups.setdefault((p[0], p[1]), {})
        if u not in g:
            self.n += 1
        g[u] = x
        return p

    def _eigene_konten(self) -> set[str]:
        return {k for i in self.out["ich"].values() for k in (i.get("konten") or [])}

    def anwenden(self, dirty: set[str]) -> bool:
        """Geänderte Einheiten einarbeiten; False = Bestand passt nicht mehr (dann neu aufbauen)."""
        if not dirty:
            return self.n == len(self.units)
        betroffen: dict[tuple[str, str], bool] = {}
        for u in dirty:
            x = self.units.get(u)
            if x is None:
                p = parse(u)
                if p is None:
                    if u in self.fremd:
                        self.fremd.discard(u); self.n -= 1
                    continue
                g = self.groups.get((p[0], p[1]))
                if g is not None and g.pop(u, None) is not None:
                    self.n -= 1
                    if not g:
                        del self.groups[(p[0], p[1])]
            else:
                p = self._eintragen(u, x)
                if p is None:
                    continue
            key = (p[0], p[1])
            neben = p[0] == "ich" and p[2].startswith(_ICH_NEBEN)
            betroffen[key] = betroffen.get(key, False) or not neben
        if self.n != len(self.units):
            return False
        eigen = self._eigene_konten()
        out = dict(self.out)
        kopiert: set[str] = set()
        fl = False
        for (col, rid), wichtig in betroffen.items():
            alt = self.out[col].get(rid)
            neu = record(col, rid, self.groups.get((col, rid)) or {})
            if col not in kopiert:
                out[col] = dict(out[col]); kopiert.add(col)
            if neu is None:
                out[col].pop(rid, None)
            else:
                out[col][rid] = neu
            if col in ("eintrag", "treffen", "bezug", "person"):
                fl = True
            elif col == "ich":
                fl = fl or wichtig
            elif col == "konto":
                fl = fl or rid in eigen or bool((alt or {}).get("personen")) or bool((neu or {}).get("personen"))
        self.out = out
        self.rev += 1
        if fl:
            self.fl_rev += 1
        return True


def view(units: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Alle Sammlungen aus den gültigen Einheiten (ohne gelöschte Datensätze und ohne Löschmarken)."""
    out: dict[str, dict[str, Any]] = {c: {} for c in COLLECTIONS}
    alive: set[tuple[str, str]] = set()
    for u, x in units.items():
        p = parse(u)
        if p and not p[2] and not x.get("del") and x.get("v") is True:
            alive.add((p[0], p[1]))
    for u, x in sorted(units.items()):
        p = parse(u)
        if p is None or x.get("del") or (p[0], p[1]) not in alive:
            continue
        col, rid, rest = p
        rec = out[col].setdefault(rid, {"id": rid})
        # jedes änderbare Element trägt die Zeit seiner letzten Änderung und wer sie gemacht hat
        rec.setdefault("_ts", {})[rest or "."] = x.get("ts", 0)
        rec.setdefault("_by", {})[rest or "."] = x.get("by") or ""
        if not rest:
            continue
        v = x.get("v")
        parts = rest.split("/")
        if col == "konto" and parts[0] == "person":
            rec.setdefault("personen", []).append(parts[1])
        elif col in ("konto", "person") and parts[0] == "medium":
            m = rec.setdefault("medien", {}).setdefault(parts[1], {"k": parts[1]})
            if len(parts) == 3:
                m["personen"] = v
            elif isinstance(v, dict):
                m.update(v)
        elif col == "konto" and parts[0] == "stand":
            rec.setdefault("staende", []).append(dict(v, at=int(parts[1])) if isinstance(v, dict) else {"at": int(parts[1])})
        elif col == "ich" and parts[0] == "fortsetzen" and len(parts) == 3:
            if v is not None:
                rec.setdefault("fortsetzen", {}).setdefault(parts[1], {})[parts[2]] = v
        elif col == "ich" and parts[0] in ("scan", "moppel"):
            if v is not None:
                rec.setdefault(parts[0], {})[parts[1]] = v
        elif col == "party" and parts[0] == "konto":
            if v is not None:
                rec.setdefault("konten", {})[parts[1]] = v
        elif col == "treffen" and parts[0] == "person":
            rec.setdefault("personen", []).append(parts[1])
        elif col == "eintrag" and parts[0] == "medien":
            rec.setdefault("medien", {})[parts[1]] = v
        elif col == "eintrag" and parts[0] == "verlauf":
            rec.setdefault("verlauf", []).append({"at": int(parts[1]), "was": v})
        elif v is not None:
            rec[parts[0]] = v
    for k in out["konto"].values():
        k["medien"] = list(k.get("medien", {}).values())
    for k in out["person"].values():
        if "medien" in k:
            k["medien"] = list(k["medien"].values())
    for k in out["konto"].values():
        if "staende" in k:
            k["staende"].sort(key=lambda x: x["at"])
    for e in out["eintrag"].values():
        e["verlauf"] = sorted(e.get("verlauf", []), key=lambda x: x["at"])
    return out
