"""Write _data/coverage.json, the ATT&CK coverage page's data, from stillopen's Navigator layer.

    python3 scripts/coverage_data.py --stillopen ../stillopen

It reads docs/attack-layer.json (written by stillopen's tools/attack_layer.py) and tools/attack_catalog.py (MITRE's
names and tactics for the techniques the rules use, at the ATT&CK version the layer names), and places each technique
under every tactic ATT&CK lists it under, in the matrix's order, with its score (the number of rules) and the rules.
A sub-technique is listed under its parent.
"""
import argparse
import json
import os
import re
import runpy

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def url(technique_id):
    base, _dot, sub = technique_id.partition(".")
    return "https://attack.mitre.org/techniques/%s/%s" % (base, (sub + "/") if sub else "")


def shade(score):
    """1 to 5, for the cell's colour: 1, 2-3, 4-7, 8-15, 16 or more rules."""
    for level, floor in ((5, 16), (4, 8), (3, 4), (2, 2)):
        if score >= floor:
            return level
    return 1


def build(layer, catalog):
    names = catalog["TECHNIQUES"]
    entries = {item["techniqueID"]: item for item in layer["techniques"]}
    columns = []
    for short, tactic_name in catalog["TACTICS"]:
        cells = []
        for technique_id, item in sorted(entries.items(), key=lambda pair: (-pair[1]["score"], pair[0])):
            if "." in technique_id or short not in names[technique_id][1]:
                continue
            subs = sorted(other for other in entries if other.startswith(technique_id + "."))
            cells.append({
                "id": technique_id,
                "name": names[technique_id][0],
                "url": url(technique_id),
                "score": item["score"],
                "shade": shade(item["score"]),
                "subs": [{"id": sub, "name": names[sub][0], "url": url(sub), "score": entries[sub]["score"]}
                         for sub in subs],
                "rules": [{"key": m["name"], "title": m["value"]} for m in item["metadata"]],
            })
        columns.append({"tactic": short, "name": tactic_name, "techniques": cells,
                        "rules": len({r["key"] for c in cells for r in c["rules"]})})
    return {
        "attack_version": catalog["ATTACK_VERSION"],
        "techniques": sum(1 for i in entries if "." not in i),
        "subtechniques": sum(1 for i in entries if "." in i),
        "rules": len({m["name"] for item in entries.values() for m in item["metadata"]}),
        "all_rules": int(re.search(r"of (\d+) rules", layer.get("description", "")).group(1)),
        "description": layer.get("description", ""),
        "tactics": columns,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--stillopen", required=True, help="a checkout of github.com/stillopen/stillopen")
    args = parser.parse_args()
    with open(os.path.join(args.stillopen, "docs", "attack-layer.json"), encoding="utf-8") as handle:
        layer = json.load(handle)
    catalog = runpy.run_path(os.path.join(args.stillopen, "tools", "attack_catalog.py"))
    data = build(layer, catalog)
    out = os.path.join(HERE, "_data", "coverage.json")
    with open(out, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(data, handle, indent=1, ensure_ascii=False)
        handle.write("\n")
    print("wrote %s: %d techniques, %d sub-techniques, %d rules" % (
        os.path.relpath(out, HERE), data["techniques"], data["subtechniques"], data["rules"]))


if __name__ == "__main__":
    main()
