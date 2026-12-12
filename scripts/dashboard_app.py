"""Streamlit entry script for the dashboard. Start it with ``uv run spamdet dashboard``.

It lives outside the package on purpose: Streamlit puts the script's folder on ``sys.path``, and inside
``spamdet/`` the package's own modules (``tokenizers.py``) would shadow the libraries of the same name.
The results folder comes from ``--results`` or the ``SPAMDET_RESULTS`` environment variable.
"""
import argparse
import os

from spamdet.dashboard import default_services, render

parser = argparse.ArgumentParser()
parser.add_argument("--results", default=os.environ.get("SPAMDET_RESULTS", "results"))
args, _ = parser.parse_known_args()
render(default_services(args.results))
