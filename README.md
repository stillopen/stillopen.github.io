# stillopen.github.io

Notes on [stillopen](https://github.com/stillopen/stillopen), published at <https://stillopen.github.io>.

Posts are Markdown files in `_posts/`, named `YYYY-MM-DD-title.md`. GitHub Pages builds the site with Jekyll on every push to `main`; nothing needs installing to publish.

The overview's numbers are in `_data/benchmark.json`. After scoring a benchmark run with `bench_checks.py score --record` in the stillopen repository, refresh them with:

```
python3 scripts/benchmark_data.py --bench ../stillopen-bench
```

It writes aggregate counts only: no repository, file, finding or verdict leaves the private benchmark folder.
