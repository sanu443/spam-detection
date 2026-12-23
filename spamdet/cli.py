"""Command line: ``spamdet download | run CONFIG | report RESULTS | dashboard | explore``. Thin: parses arguments, calls the package."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .config import ConfigError, load_config, select_variants
from .data import DatasetError

# The Streamlit script sits outside the package (see its docstring); found relative to this file.
DASHBOARD_SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "dashboard_app.py"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="spamdet", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("download", help="download the UCI SMS Spam Collection into data/")
    p.add_argument("--dest", default="data")

    p = sub.add_parser("run", help="run an experiment from a TOML config")
    p.add_argument("config")
    p.add_argument("--variant", action="append", help="run only this variant (repeatable)")
    p.add_argument("--device", choices=["auto", "cpu", "cuda"])
    p.add_argument("--dataset", help="override dataset_path")
    p.add_argument("--output-dir", help="override output_dir")
    p.add_argument("--report", action="store_true", help="also write tables and figures for the run")

    p = sub.add_parser("report", help="write tables and figures for a results record")
    p.add_argument("results", help="a results.json, a run folder, or a results folder (latest run is used)")
    p.add_argument("--out", help="output folder (default: <run folder>/report)")

    p = sub.add_parser("dashboard", help="start the Streamlit demo dashboard on the latest run")
    p.add_argument("--results", default="results", help="results folder (default: results)")
    p.add_argument("--port", type=int, default=8501)

    p = sub.add_parser("explore", help="open the interactive presentation: one message traced through the "
                                       "tokenizers, Naive Bayes and the CNN-LSTM, training and results")
    p.add_argument("--results", default="results", help="results folder or run (default: newest full run)")
    p.add_argument("--port", type=int, default=8600)
    p.add_argument("--no-browser", action="store_true", help="don't open a browser tab")
    p.add_argument("--export", nargs="?", const="", metavar="PATH",
                   help="write the presentation's data snapshot (default: spamdet/web/data.js) and exit, "
                        "without starting the server")
    p.add_argument("--analysis", help="analysis.json with per-attack-type F1 for --export "
                                      "(default: paper/analysis.json when it is from the same run)")

    args = parser.parse_args(argv)
    try:
        if args.command == "download":
            from .data import download_dataset

            print(f"Saved {download_dataset(args.dest)}")
        elif args.command == "run":
            from .runner import run_experiment

            config = load_config(args.config, device=args.device, dataset_path=args.dataset,
                                 output_dir=args.output_dir)
            if args.variant:
                config = select_variants(config, args.variant)
            record = run_experiment(config)
            if args.report:
                _report(record["path"], None)
        elif args.command == "report":
            _report(args.results, args.out)
        elif args.command == "dashboard":
            import subprocess

            # Headless skips Streamlit's first-run e-mail prompt, which blocks (or dies without a stdin).
            return subprocess.call([sys.executable, "-m", "streamlit", "run", str(DASHBOARD_SCRIPT), "--server.port",
                                    str(args.port), "--server.headless", "true",
                                    "--browser.gatherUsageStats", "false", "--", "--results", args.results])
        elif args.command == "explore":
            from .explorer import export, serve

            if args.export is not None:
                out = export(args.results, args.export or None, args.analysis)
                print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")
                return 0
            return serve(args.results, args.port, open_browser=not args.no_browser)
    except (ConfigError, DatasetError, FileNotFoundError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    return 0


def _report(results, out):
    from .reporting import write_report

    written = write_report(results, out)
    print(f"Wrote {len(written)} files to {written[0].parent.parent if written else out}")


if __name__ == "__main__":
    sys.exit(main())
