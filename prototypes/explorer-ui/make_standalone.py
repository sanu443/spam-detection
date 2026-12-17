"""PROTOTYPE, throwaway: inline every round-7 variant into one self-contained HTML file (fonts, KaTeX, rough.js,
fixture data), so it opens by double-click on any machine with no internet. Output: round7/dist/*.html.
Run: uv run --no-project python prototypes/explorer-ui/make_standalone.py"""
import base64, re
from pathlib import Path

R7 = Path(__file__).with_name("round7")
OUT = R7 / "dist"
OUT.mkdir(exist_ok=True)

def data_uri(path):
    return "data:font/woff2;base64," + base64.b64encode(path.read_bytes()).decode()

def inline_css(css_path):
    css = css_path.read_text(encoding="utf-8")
    def sub(m):
        ref = m.group(1).strip("'\"")
        p = (css_path.parent / ref).resolve()
        if ref.endswith(".woff2") and p.exists():
            return f"url({data_uri(p)})"
        return "url(about:blank)"   # .woff/.ttf fallbacks are not shipped; woff2 is listed first
    return re.sub(r"url\(([^)]+)\)", sub, css)

def script(text):
    return "<script>" + text.replace("</script", "<\\/script") + "</script>"

for page in sorted(R7.glob("*.html")):
    html = page.read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">',
                  lambda m: "<style>" + inline_css((R7 / m.group(1)).resolve()) + "</style>", html)
    html = re.sub(r'<script src="([^"]+)"></script>',
                  lambda m: script((R7 / m.group(1)).resolve().read_text(encoding="utf-8")), html)
    (OUT / page.name).write_text(html, encoding="utf-8")
    print(page.name, (OUT / page.name).stat().st_size // 1024, "KB")
