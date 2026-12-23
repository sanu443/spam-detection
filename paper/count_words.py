"""Counts the prose words of paper/report.tex (brief: at most 5000, excluding code, figures, tables, references).

Counted: abstract, section text, paragraph titles. Not counted: floats (tables, figures and their captions),
displayed equations, headings, the bibliography, the appendix tables. A \\V{...} number macro counts as one word.
Run: uv run python paper/count_words.py
"""
import re
from pathlib import Path

tex = (Path(__file__).parent / "report.tex").read_text(encoding="utf-8")
tex = tex.split(r"\begin{document}")[1].split(r"\end{document}")[0]
tex = re.sub(r"(?<!\\)%.*", "", tex)
tex = re.sub(r"\\maketitle|\\bibliography(style)?\{[^}]*\}|\\appendix", " ", tex)
for env in ("table", "figure", "equation", "tikzpicture"):
    tex = re.sub(r"\\begin\{%s\*?\}.*?\\end\{%s\*?\}" % (env, env), " ", tex, flags=re.S)
tex = re.sub(r"\\(sub)*section\*?\{[^}]*\}", " ", tex)
tex = re.sub(r"~?\\cite\{[^}]*\}|\\label\{[^}]*\}", " ", tex)
tex = re.sub(r"\\[Cc]ref\{[^}]*\}", "Ref", tex)
tex = re.sub(r"\\V\{[^}]*\}", "N", tex)
tex = re.sub(r"\$[^$]*\$", "M", tex)  # an inline formula counts as one word
tex = re.sub(r"\\(begin|end)\{[^}]*\}(\[[^\]]*\])?", " ", tex)
tex = re.sub(r"\\item\[([^\]]*)\]", r"\1 ", tex)
tex = re.sub(r"\\[a-zA-Z]+\*?", " ", tex)
tex = re.sub(r"[{}~\\]", " ", tex)
words = [w for w in tex.split() if re.search(r"[A-Za-z0-9]", w)]
print(f"prose words (limit 5000; tables, figures, captions, equations and references excluded): {len(words)}")
