"""Inline the talk (``spamdet/web/``) into one self-contained HTML file: fonts, KaTeX, rough.js, the data snapshot.
The result opens by double-click on any machine, with no server and no internet.

    uv run python scripts/build_presentation.py [OUT]      # default: spamdet/web/dist/presentation.html
"""
from __future__ import annotations

import base64
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "spamdet" / "web"


def inline_css(css_path: Path) -> str:
    css = css_path.read_text(encoding="utf-8")

    def sub(m):
        ref = m.group(1).strip("'\"")
        target = (css_path.parent / ref).resolve()
        if ref.endswith(".woff2") and target.is_file():
            return "url(data:font/woff2;base64," + base64.b64encode(target.read_bytes()).decode() + ")"
        return "url(about:blank)"  # .woff/.ttf fallbacks are not shipped; woff2 is listed first

    return re.sub(r"url\(([^)]+)\)", sub, css)


def build(out: Path) -> Path:
    html = (WEB / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">',
                  lambda m: "<style>" + inline_css(WEB / m.group(1)) + "</style>", html)
    html = re.sub(r'<script src="([^"]+)"></script>',
                  lambda m: "<script>" + (WEB / m.group(1)).read_text(encoding="utf-8").replace("</script", "<\\/script")
                  + "</script>", html)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    return out


if __name__ == "__main__":
    path = build(Path(sys.argv[1]) if len(sys.argv) > 1 else WEB / "dist" / "presentation.html")
    print(path, path.stat().st_size // 1024, "KB")
