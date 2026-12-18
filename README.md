# stillopen.github.io

Notes on [stillopen](https://github.com/stillopen/stillopen), published at <https://stillopen.github.io>.

Posts are Markdown files in `_posts/`, named `YYYY-MM-DD-title.md`. GitHub Pages builds the site with Jekyll on every push to `main`; nothing needs installing to publish.

The overview's numbers are in `_data/benchmark.json`. After scoring a benchmark run with `bench_checks.py score --record` in the stillopen repository, refresh them with:

```
python3 scripts/benchmark_data.py --bench ../stillopen-bench
```

It writes aggregate counts only: no repository, file, finding or verdict leaves the private benchmark folder.

The coverage page (`/coverage/`) reads `_data/coverage.json`. After the stillopen repository's `tools/attack_layer.py` writes a new `docs/attack-layer.json`, refresh it with:

```
python3 scripts/coverage_data.py --stillopen ../stillopen
```

The "Try it" page (`/try/`) runs stillopen's code checks and its log hunt in the browser on Pyodide: `assets/try/stillopen.zip` (the skill folder), `assets/try/demo.zip` (the demo app) and `assets/try/demo-logs.zip` (the demo's logs, from `demo/make_logs.py`, with its `hunt.config.json`) come from this site, and Pyodide from jsDelivr at the version `assets/try/worker.mjs` pins. After a stillopen release, rebuild the zips with:

```
python3 scripts/try_bundle.py --stillopen ../stillopen
```

To move to a new Pyodide, change its address in `assets/try/worker.mjs` and `PYODIDE` in `scripts/try_bundle.py` together; the script stops when they differ.
