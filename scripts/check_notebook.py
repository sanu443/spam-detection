"""Run notebooks/reproduce.ipynb top to bottom with MODE forced (default "smoke"), without saving outputs.

    uv run python scripts/check_notebook.py [smoke|load|full]

Exits non-zero if any cell fails. Run it before publishing the notebook.
"""
import re
import sys
from pathlib import Path

import nbformat
from nbclient import NotebookClient

ROOT = Path(__file__).resolve().parents[1]


def main(mode: str = "smoke") -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    nb = nbformat.read(ROOT / "notebooks" / "reproduce.ipynb", as_version=4)
    first_code = next(c for c in nb.cells if c.cell_type == "code")
    first_code.source = re.sub(r'^MODE = "\w+"', f'MODE = "{mode}"', first_code.source, flags=re.M)
    NotebookClient(nb, timeout=3600, kernel_name="python3", resources={"metadata": {"path": str(ROOT)}}).execute()
    for cell in nb.cells:
        for out in cell.get("outputs", []):
            if out.get("name") == "stdout":
                print(out["text"].rstrip())
    print(f"OK: notebook ran end to end with MODE = {mode!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
