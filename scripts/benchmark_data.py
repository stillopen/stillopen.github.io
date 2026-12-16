"""Write _data/benchmark.json, the numbers the overview shows, from a stillopen benchmark folder.

    python3 scripts/benchmark_data.py --bench ../stillopen-bench

It reads history.jsonl (one line for each run scored with `bench_checks.py score --record`) and corpus.json, and
keeps aggregates only: counts per set, precision, every held-out set added up, how many labels there are and
how many a person confirmed. No repository, file, finding or verdict leaves the benchmark folder.
"""
import argparse
import json
import os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETS = ("tuning", "held-out")
COUNTS = ("repos", "findings", "true", "false", "unlabelled")


def percent(counts):
    judged = counts.get("true", 0) + counts.get("false", 0)
    return "%.1f" % (100.0 * counts["true"] / judged) if judged else "0"


def summary(record):
    sets = {}
    for name in SETS:
        counts = {key: int((record.get("sets") or {}).get(name, {}).get(key) or 0) for key in COUNTS}
        counts["precision_percent"] = percent(counts)
        sets[name] = counts
    return sets


def build(bench):
    with open(os.path.join(bench, "history.jsonl"), encoding="utf-8") as handle:
        records = [json.loads(line) for line in handle if line.strip()]
    if not records:
        raise SystemExit("history.jsonl has no scored runs: run bench_checks.py score --record first")
    with open(os.path.join(bench, "corpus.json"), encoding="utf-8") as handle:
        corpus = json.load(handle)["repos"]
    latest = records[-1]
    # A run may score one set only, so each set's numbers come from the latest record that scored it.
    sets = {name: {key: 0 for key in COUNTS} for name in SETS}
    for name in SETS:
        for record in reversed(records):
            counts = summary(record)[name]
            if counts["repos"]:
                checks = [dict(check=check, precision_percent=percent(found), **found)
                          for check, found in ((record.get("checks") or {}).get(name) or {}).items()]
                sets[name] = dict(counts, scored=record["scored"],
                                  checks=sorted(checks, key=lambda item: (-item["findings"], item["check"])))
                break
        sets[name].setdefault("precision_percent", "0")
    rows = {}
    for record in records:          # one row a run and set: the last time it was scored
        for name, counts in summary(record).items():
            if counts["repos"]:
                rows[(record.get("run"), name)] = dict(scored=record["scored"], set=name, findings=counts["findings"],
                                                       true=counts["true"], false=counts["false"],
                                                       precision_percent=counts["precision_percent"])
    history = sorted(rows.values(), key=lambda row: row["scored"])
    # Every held-out set is run once, so its rows added up are every held-out measurement made so far.
    held_out = [row for row in history if row["set"] == "held-out"]
    pooled = {key: sum(row[key] for row in held_out) for key in ("findings", "true", "false")}
    pooled.update(sets=len(held_out), precision_percent=percent(pooled))
    return {
        "scored": latest["scored"],
        "labels": int(latest.get("labels") or 0),
        "confirmed": int(latest.get("confirmed") or 0),
        "held_out_repos": sum(1 for repo in corpus if repo.get("set") == "held-out"),
        "sets": sets,
        "held_out_pooled": pooled,
        "history": history,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--bench", default=os.environ.get("STILLOPEN_BENCH"), required=False)
    args = parser.parse_args(argv)
    if not args.bench:
        parser.error("name the benchmark folder with --bench or STILLOPEN_BENCH")
    data = build(args.bench)
    out = os.path.join(HERE, "_data", "benchmark.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(data, handle, indent=1, sort_keys=True)
        handle.write("\n")
    print("Wrote %s" % out)


if __name__ == "__main__":
    main()
