"""Write the stillopen files the "Try it" page runs, served from this site.

    python3 scripts/try_bundle.py --stillopen ../stillopen

It writes assets/try/stillopen.zip (the skill folder, as the Claude Code plugin installs it), assets/try/demo.zip
(stillopen's demo app with its planted flaws), assets/try/demo-logs.zip (the demo's three days of logs, from
demo/make_logs.py, with demo/hunt.config.json) and _data/try.json with the versions, counts and sizes the page states.
The zips are written with fixed dates in a fixed order, so rebuilding from the same files gives the same bytes.

Python itself, Pyodide, loads from jsDelivr at the version in PYODIDE; assets/try/worker.mjs names the same address,
and this script stops when the two differ. To move to a new Pyodide, change both.
"""
import argparse
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "assets", "try")
SKIP = {"__pycache__", "node_modules", ".stillopen", ".git"}
FIXED = (1980, 1, 1, 0, 0, 0)
# The Pyodide release the worker loads. bytes: its core files a browser downloads (pyodide.mjs, pyodide.asm.mjs,
# pyodide.asm.wasm, python_stdlib.zip, pyodide-lock.json), as the 314.0.8 core release holds them.
PYODIDE = {"version": "314.0.8", "python": "3.14.2", "bytes": 13530536,
           "url": "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/"}


def pack(src, dest):
    """A zip of the folder, entries sorted and dated alike. Returns how many files it holds."""
    names = []
    for folder, dirs, files in os.walk(src):
        dirs[:] = sorted(d for d in dirs if d not in SKIP)
        names += [os.path.join(folder, name) for name in files]
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for full in sorted(names, key=lambda p: os.path.relpath(p, src).replace(os.sep, "/")):
            info = zipfile.ZipInfo(os.path.relpath(full, src).replace(os.sep, "/"), FIXED)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(full, "rb") as handle:
                archive.writestr(info, handle.read())
    return len(names)


def demo_logs(stillopen, dest):
    """demo-logs.zip: the demo's logs under logs/ and its hunt.config.json. Returns how many attacks they hold."""
    sys.path.insert(0, os.path.join(stillopen, "demo"))
    import make_logs
    work = tempfile.mkdtemp(prefix="try-demo-logs-")
    try:
        make_logs.write(os.path.join(work, "logs"))
        shutil.copyfile(os.path.join(stillopen, "demo", "hunt.config.json"), os.path.join(work, "hunt.config.json"))
        pack(work, dest)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    return len(make_logs.STORIES)


def rule_count(stillopen):
    """How many Sigma rules the hunt runs, as docs/detections.md states it."""
    with open(os.path.join(stillopen, "docs", "detections.md"), encoding="utf-8") as handle:
        return int(re.search(r"^(\d+) rules:", handle.read(), re.M).group(1))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--stillopen", required=True, help="a checkout of github.com/stillopen/stillopen")
    args = parser.parse_args()
    with open(os.path.join(OUT, "worker.mjs"), encoding="utf-8") as handle:
        worker = handle.read()
    if worker.count(PYODIDE["url"]) != 2:
        raise SystemExit("assets/try/worker.mjs does not load Pyodide from %s: change both together" % PYODIDE["url"])
    skill = os.path.join(args.stillopen, "skills", "stillopen")
    files = pack(skill, os.path.join(OUT, "stillopen.zip"))
    demo = pack(os.path.join(args.stillopen, "demo", "vulnerable-app"), os.path.join(OUT, "demo.zip"))
    stories = demo_logs(args.stillopen, os.path.join(OUT, "demo-logs.zip"))
    with open(os.path.join(skill, "scripts", "lib", "version.py"), encoding="utf-8") as handle:
        version = re.search(r'TOOL_VERSION = "([^"]+)"', handle.read()).group(1)
    zipped = os.path.getsize(os.path.join(OUT, "stillopen.zip"))
    data = {
        "stillopen": {"version": version, "files": files, "bytes": zipped},
        "demo": {"files": demo, "bytes": os.path.getsize(os.path.join(OUT, "demo.zip"))},
        "hunt": {"rules": rule_count(args.stillopen), "stories": stories,
                 "demo_bytes": os.path.getsize(os.path.join(OUT, "demo-logs.zip"))},
        "pyodide": PYODIDE,
        "download_mb": round((PYODIDE["bytes"] + zipped) / 1048576.0, 1),
    }
    with open(os.path.join(HERE, "_data", "try.json"), "w", encoding="utf-8", newline="\n") as handle:
        json.dump(data, handle, indent=1, sort_keys=True)
        handle.write("\n")
    print("wrote assets/try/: stillopen %s (%d files), demo (%d files); Pyodide %s from jsDelivr; about %s MB on a "
          "first visit" % (version, files, demo, PYODIDE["version"], data["download_mb"]))


if __name__ == "__main__":
    main()
