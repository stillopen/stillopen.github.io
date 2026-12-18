// Runs stillopen's audit on Pyodide (CPython compiled to WebAssembly), off the page's main thread. stillopen's skill
// folder (./stillopen.zip) and the demo app (./demo.zip) come from this site; the Pyodide runtime comes from jsDelivr,
// at the exact version below (scripts/try_bundle.py checks _data/try.json names the same one). The project's files
// arrive from the page in a message and stay in this worker's memory; nothing is sent anywhere.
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

function clear(py) {
  py.runPython("import shutil\nfor p in ('/project', '/out'):\n    shutil.rmtree(p, ignore_errors=True)");
}

function write(py, files) {
  for (const file of files) {
    const parts = file.path.split("/");
    if (parts.some((part) => part === "" || part === "." || part === "..")) continue;
    const dir = "/project/" + parts.slice(0, -1).join("/");
    py.FS.mkdirTree(dir);
    py.FS.writeFile("/project/" + file.path, new Uint8Array(file.data));
  }
}

self.onmessage = async (event) => {
  const message = event.data;
  try {
    const py = await ready();
    clear(py);
    py.FS.mkdirTree("/project");
    if (message.type === "demo") {
      py.unpackArchive(await fetchZip("./demo.zip"), "zip", {extractDir: "/project"});
    } else {
      write(py, message.files);
    }
    post({type: "status", text: "Running the checks."});
    const started = performance.now();
    py.globals.set("APP_NAME", message.name || "your app");
    const summary = JSON.parse(py.runPython(RUN));
    post({
      type: "done",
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
