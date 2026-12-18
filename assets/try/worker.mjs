// Runs stillopen's audit, or its log hunt, on Pyodide (CPython compiled to WebAssembly), off the page's main thread.
// stillopen's skill folder (./stillopen.zip), the demo app (./demo.zip) and the demo's logs (./demo-logs.zip) come
// from this site; the Pyodide runtime comes from jsDelivr, at the exact version below (scripts/try_bundle.py checks
// _data/try.json names the same one). The visitor's files arrive from the page in a message and stay in this
// worker's memory; nothing is sent anywhere.
import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";

let python = null;

function post(message) {
  self.postMessage(message);
}

async function fetchZip(name) {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(name + ": HTTP " + response.status);
  return response.arrayBuffer();
}

async function ready() {
  if (python) return python;
  post({type: "status", text: "Loading Python. The first visit downloads it; after that your browser keeps a copy."});
  python = await loadPyodide({indexURL: PYODIDE});
  post({type: "status", text: "Loading stillopen."});
  python.unpackArchive(await fetchZip("./stillopen.zip"), "zip", {extractDir: "/stillopen"});
  python.runPython("import sys\nsys.path.insert(0, '/stillopen/scripts')");
  return python;
}

const RUN = `
import contextlib, io, json
import audit, sarif
from lib import jsonio, paths
from lib import spec as speclib

with contextlib.redirect_stdout(io.StringIO()):
    report = audit.audit("/project", "/out", app_name=APP_NAME)
document, kept = sarif.build(report, specs=speclib.load_all(paths.CHECKS_DIR))
jsonio.dump(document, "/out/stillopen.sarif")
lines = audit.summary(report, "/out", not_read=audit.files_not_read("/out"))
json.dumps({"findings": len(report["findings"]), "in_sarif": len(kept), "lines": lines[:-1]})
`;

// The hunt over /logs, with /config/hunt.config.json when the visitor gave one: hunt.json and the timelines in
// /hout, and the timeline and summary as the terminal shows them, without colour.
const HUNT = `
import json, os
import hunt
from lib import hunt_rules, navigator, terminal

config_path = "/config/hunt.config.json"
config = hunt_rules.load_config(config_path) if os.path.exists(config_path) else hunt_rules.load_config()
result = hunt.hunt("/logs", config=config)
hunt.write_outputs(result, "/hout")
json.dumps({"hits": len(result["hits"]), "events": result["summary"]["events"],
            "text": terminal.render(result, "low", color=False),
            "layer": json.dumps(navigator.layer(result), indent=1)})
`;

function clear(py) {
  py.runPython("import shutil\nfor p in ('/project', '/out', '/logs', '/config', '/hout', '/hunt-demo'):\n" +
               "    shutil.rmtree(p, ignore_errors=True)");
}

function safe(path) {
  const parts = path.split("/");
  return parts.length && !parts.some((part) => part === "" || part === "." || part === "..");
}

function write(py, root, files) {
  for (const file of files) {
    if (!safe(file.path)) continue;
    const parts = file.path.split("/");
    py.FS.mkdirTree(root + "/" + parts.slice(0, -1).join("/"));
    py.FS.writeFile(root + "/" + file.path, new Uint8Array(file.data));
  }
}

async function runHunt(py, message) {
  py.FS.mkdirTree("/logs");
  if (message.type === "hunt-demo") {
    py.unpackArchive(await fetchZip("./demo-logs.zip"), "zip", {extractDir: "/hunt-demo"});
    py.runPython("import os, shutil\nos.makedirs('/config', exist_ok=True)\n" +
                 "shutil.move('/hunt-demo/logs', '/logs/demo')\n" +
                 "shutil.move('/hunt-demo/hunt.config.json', '/config/hunt.config.json')");
  } else {
    const config = message.files.filter((file) => file.path.split("/").pop() === "hunt.config.json");
    write(py, "/logs", message.files.filter((file) => file.path.split("/").pop() !== "hunt.config.json"));
    if (config.length) {
      py.FS.mkdirTree("/config");
      py.FS.writeFile("/config/hunt.config.json", new Uint8Array(config[0].data));
    }
  }
  post({type: "status", text: "Running the rules."});
  const started = performance.now();
  const summary = JSON.parse(py.runPython(HUNT));
  post({
    type: "done",
    kind: "hunt",
    seconds: (performance.now() - started) / 1000,
    summary: summary,
    files: [["hunt.json", py.FS.readFile("/hout/hunt.json", {encoding: "utf8"}), "application/json"],
            ["timeline.csv", py.FS.readFile("/hout/timeline.csv", {encoding: "utf8"}), "text/csv"],
            ["hunt-layer.json", summary.layer, "application/json"]],
  });
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    const py = await ready();
    clear(py);
    if (message.type === "hunt-demo" || message.type === "hunt-files") {
      await runHunt(py, message);
      return;
    }
    py.FS.mkdirTree("/project");
    if (message.type === "demo") {
      py.unpackArchive(await fetchZip("./demo.zip"), "zip", {extractDir: "/project"});
    } else {
      write(py, "/project", message.files);
    }
    post({type: "status", text: "Running the checks."});
    const started = performance.now();
    py.globals.set("APP_NAME", message.name || "your app");
    const summary = JSON.parse(py.runPython(RUN));
    post({
      type: "done",
      kind: "audit",
      seconds: (performance.now() - started) / 1000,
      summary: summary,
      report: py.FS.readFile("/out/report.html", {encoding: "utf8"}),
      findings: py.FS.readFile("/out/findings.json", {encoding: "utf8"}),
      sarif: py.FS.readFile("/out/stillopen.sarif", {encoding: "utf8"}),
    });
  } catch (error) {
    post({type: "error", text: String((error && error.message) || error)});
  }
};
