"""Streamlit entry script. Start it with ``uv run spamdet dashboard`` (or
``uv run streamlit run spamdet/app.py -- --results results``)."""
import argparse

from spamdet.dashboard import default_services, render

parser = argparse.ArgumentParser()
parser.add_argument("--results", default="results")
args, _ = parser.parse_known_args()
render(default_services(args.results))
