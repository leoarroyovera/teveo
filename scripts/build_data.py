"""Genera data/meta.json (categoría y logo) y data/status.json (estado de cada stream)."""
import concurrent.futures
import json
import pathlib
import re
import unicodedata
import urllib.parse
import urllib.request

PLAYLISTS = [
    "https://cdn.jsdelivr.net/gh/iptv-org/iptv@refs/heads/master/streams/cl.m3u",
    "https://raw.githubusercontent.com/iptv-org/iptv/refs/heads/master/streams/cl.m3u",
]
EXTRA = "https://iptv-org.github.io/iptv/countries/cl.m3u"
GIST = "https://gist.githubusercontent.com/Eghost1/cdae6249795e033e7d14c49d41590b26/raw/canales.m3u"
ASIELLB = "https://gist.githubusercontent.com/asiellb/e1c77c6d65096d0b972083fca4e1c32d/raw/c48de2abe1a02ec685b02648b943424251bb1c8a/IPTVChile1"
RADIOSTV = "https://raw.githubusercontent.com/leoarroyovera/CMF/refs/heads/main/RadiosTV.m3u"
IPTV_108 = "http://108.175.13.7/playlist.m3u"
M3UCL = "https://m3u.cl/lista/CL.m3u"
TDCDIGITAL = "https://raw.githubusercontent.com/tdcdigital/iptv/refs/heads/master/streams/cl.m3u"
IPTV_NEWS = "https://iptv-org.github.io/iptv/categories/news.m3u"
IPTV_SPA = "https://iptv-org.github.io/iptv/languages/spa.m3u"
HACKS_NEWS = "https://live.hacks.tools/iptv/categories/news.m3u"
API = "https://iptv-org.github.io/api/"
ORIGIN = "https://leoarroyovera.github.io"
HEADERS = {"User-Agent": "Mozilla/5.0 (teveo-check)", "Origin": ORIGIN}
OUT = pathlib.Path(__file__).resolve().parent.parent / "data"


def fetch(url, timeout=60):
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read().decode("utf-8", errors="replace")


def read_playlist(urls):
    for url in urls:
        try:
            text = fetch(url)
            if "#EXTINF" in text:
                return text
        except Exception as error:  # se intenta con la siguiente
            print(f"No se pudo leer {url}: {error}")
    return ""


def stream_urls(text):
    return [line.strip() for line in text.splitlines() if re.match(r"\s*https?://", line)]


# Alias de nombre que unen fuentes al mismo canal. Debe coincidir con NAME_ALIASES de js/playlist.js.
NAME_ALIASES = {
    "tvn-24-horas": "24-horas",
    "tvn-24-horas-2": "24-horas",
}


def slugify(text):
    """Equivalente a slug() de js/playlist.js."""
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = re.sub(r"[^a-z0-9]+", "-", text.lower())
    return text.strip("-")


def channel_key(name):
    """Clave canónica de un canal (slug del nombre con alias). Coincide con channelKey() del frontend."""
    s = slugify(name)
    return NAME_ALIASES.get(s, s)


def _clean_name(title, attrs):
    """Nombre normalizado como lo hace parseM3U() en el frontend, para mapear URL → canal."""
    name = re.sub(r"\s*\[[^\]]*\]", "", title)
    name = re.sub(r"\s*\(\d{3,4}[pi]\)", "", name, flags=re.IGNORECASE)
    name = re.sub(r"\s*\(Chile\)", "", name, flags=re.IGNORECASE).strip()
    return name or attrs.get("tvg-name", "") or "Canal sin nombre"


def url_channel_keys(text):
    """Mapa {url: clave de canal} de una lista M3U, para saber a qué canal pertenece cada stream."""
    keys = {}
    pending = None
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("#EXTINF"):
            attrs = {k.lower(): v for k, v in re.findall(r'([\w-]+)="([^"]*)"', line)}
            bare = re.sub(r'"[^"]*"', lambda q: "_" * len(q.group()), line)
            comma = bare.find(",")
            title = line[comma + 1:].strip() if comma >= 0 else attrs.get("tvg-name", "")
            pending = (attrs, title)
        elif line and not line.startswith("#"):
            if pending and re.match(r"https?://", line, re.IGNORECASE):
                attrs, title = pending
                keys[line] = channel_key(_clean_name(title, attrs))
            pending = None
    return keys


def official_urls(text):
    """De una lista de terceros, solo las URL de los dominios que la app acepta (js/playlist.js)."""
    source = (OUT.parent / "js" / "playlist.js").read_text(encoding="utf-8")
    hosts = set(re.findall(r"'([^']+)'", source.split("OFFICIAL_HOSTS = [")[1].split("]")[0]))
    return [url for url in stream_urls(text) if urllib.parse.urlsplit(url).hostname in hosts]


def channel_ids(text):
    return {m.split("@")[0] for m in re.findall(r'tvg-id="([^"]+)"', text)}


def probe(url):
    """Devuelve (estado, texto, url final) de una respuesta."""
    request = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=12) as response:
        head = response.read(65536 if ".m3u8" in url.lower() else 2048)
        allowed = response.headers.get("Access-Control-Allow-Origin")
        state = "ok" if allowed in ("*", ORIGIN) else "cors"
        return state, head.decode("utf-8", errors="replace"), response.geturl()


def check(url):
    """'ok', 'cors' (responde pero el navegador lo bloquearía) o 'down'."""
    target = re.sub(r"^http://", "https://", url)  # el sitio es HTTPS
    hls = ".m3u8" in target.lower()
    try:
        state, text, final = probe(target)
        if not hls:
            return "ok" if text else "down"
        if not text.startswith("#EXTM3U"):
            return "down"
        # Una lista maestra puede responder aunque sus señales estén caídas: se revisa la primera.
        if "#EXT-X-STREAM-INF" in text:
            variant = next(line.strip() for line in text.splitlines() if line.strip() and not line.startswith("#"))
            variant = re.sub(r"^http://", "https://", urllib.parse.urljoin(final, variant))
            variant_state, text, _ = probe(variant)
            if not text.startswith("#EXTM3U"):
                return "down"
            state = "cors" if "cors" in (state, variant_state) else "ok"
        return state if "#EXTINF" in text else "down"
    except Exception:
        return "down"


def build_meta(ids):
    channels = {c["id"]: c for c in json.loads(fetch(API + "channels.json"))}
    logos = {}
    # Primero el logo vigente y general del canal; los de una señal específica quedan de respaldo.
    ordered = sorted(json.loads(fetch(API + "logos.json")), key=lambda l: (not l.get("in_use"), bool(l.get("feed"))))
    for logo in ordered:
        logos.setdefault(logo["channel"], logo["url"])

    meta = {}
    for cid in sorted(ids):
        categories = (channels.get(cid) or {}).get("categories") or []
        specific = [c for c in categories if c != "general"]
        entry = {}
        if categories:
            entry["c"] = (specific or categories)[0]
        if cid in logos:
            entry["l"] = logos[cid]
        if entry:
            meta[cid] = entry
    return meta


def load_config():
    """Lee data/channels.json (lista de canales descartados). Vacío si no existe."""
    path = OUT / "channels.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return {}


def main():
    main_list = read_playlist(PLAYLISTS)
    extra_list = read_playlist([EXTRA])
    main_list = "\n".join(filter(None, (main_list, extra_list)))
    if not main_list:
        raise SystemExit("No se pudo descargar la lista principal.")
    radiostv_list = read_playlist([RADIOSTV])

    meta = build_meta(channel_ids(main_list))
    gist_text = read_playlist([GIST])
    asiellb_text = read_playlist([ASIELLB])
    texts = [main_list, radiostv_list, gist_text, asiellb_text,
             read_playlist([IPTV_108]), read_playlist([M3UCL]), read_playlist([TDCDIGITAL]),
             read_playlist([IPTV_NEWS]), read_playlist([IPTV_SPA]), read_playlist([HACKS_NEWS])]
    # Qué canal es cada URL (nombre normalizado como el frontend), para respetar los canales descartados.
    keys = {}
    for text in texts:
        keys.update(url_channel_keys(text))

    urls = set(stream_urls(main_list) + stream_urls(radiostv_list) + official_urls(gist_text) + official_urls(asiellb_text))
    for text in texts[4:]:
        urls.update(stream_urls(text))

    # data/channels.json (lo genera el panel #admin): no se chequean las señales de canales descartados.
    excluded = set(load_config().get("excluded") or [])
    urls = sorted(u for u in urls if keys.get(u) not in excluded)
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as pool:
        status = dict(zip(urls, pool.map(check, urls)))

    OUT.mkdir(exist_ok=True)
    for name, key, value in (("meta.json", "channels", meta), ("status.json", "urls", status)):
        (OUT / name).write_text(json.dumps({key: value}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    totals = {s: list(status.values()).count(s) for s in ("ok", "cors", "down")}
    print(f"{len(meta)} canales con datos; streams: {totals}")


if __name__ == "__main__":
    main()
