// The "Try it" page: reads a project folder the visitor picks or drops, keeps the files stillopen reads, and hands
// them to worker.mjs, which runs the audit on Pyodide. The report comes back as HTML and is shown in a sandboxed
// frame. Nothing leaves the browser.
(function () {
  "use strict";
  // As stillopen's own scan: the folders it skips and the largest file it reads (lib/context.py).
  var SKIP_DIRS = ["node_modules", ".git", ".stillopen", "dist", "build", ".next", ".vercel", ".turbo", "__pycache__",
                   ".venv", "venv", "env", "coverage", ".pytest_cache", ".mypy_cache", "out"];
  var MAX_BYTES = 1000000;
  var BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|woff2?|ttf|otf|eot|mp[34]|mov|avi|webm|wav|ogg|flac|wasm|exe|dll|so|dylib|bin|dat|db|sqlite3?|psd|ai|sketch|fig)$/i;
  var MAX_FILES = 20000;
  var MAX_TOTAL = 80 * 1048576;
  // This script's own address, read while it runs: the worker sits next to it.
  var HERE = document.currentScript ? document.currentScript.src : location.href;

  var status = document.getElementById("try-status");
  var result = document.getElementById("try-result");
  var input = document.getElementById("try-folder");
  var pick = document.getElementById("try-pick");
  var demo = document.getElementById("try-demo");
  var drop = document.getElementById("try-drop");
  var worker = null;
  var urls = [];
  var busy = false;

  function say(text, bad) {
    status.textContent = text;
    status.classList.toggle("hot", !!bad);
  }

  function setBusy(value) {
    busy = value;
    pick.disabled = value;
    demo.disabled = value;
  }

  function keep(path, size) {
    var parts = path.split("/");
    for (var i = 0; i < parts.length - 1; i++) {
      if (SKIP_DIRS.indexOf(parts[i]) !== -1) return false;
    }
    return size <= MAX_BYTES && !BINARY.test(path);
  }

  function getWorker() {
    if (worker) return worker;
    worker = new Worker(new URL("worker.mjs", HERE), {type: "module"});
    worker.onmessage = function (event) {
      var message = event.data;
      if (message.type === "status") say(message.text);
      else if (message.type === "error") { say("The audit stopped: " + message.text, true); setBusy(false); }
      else if (message.type === "done") { show(message); setBusy(false); }
    };
    worker.onerror = function (event) {
      say("The audit could not start: " + (event.message || "this browser cannot run it") + ".", true);
      setBusy(false);
    };
    return worker;
  }

  function blobUrl(text, type) {
    var url = URL.createObjectURL(new Blob([text], {type: type}));
    urls.push(url);
    return url;
  }

  function show(message) {
    urls.forEach(function (url) { URL.revokeObjectURL(url); });
    urls = [];
    var s = message.summary;
    say("Done in " + message.seconds.toFixed(1) + " s: " + s.findings + (s.findings === 1 ? " finding" : " findings") +
        ", " + s.in_sarif + " of them with a place in the code.");
    result.textContent = "";
    var lines = document.createElement("pre");
    lines.className = "try-lines";
    lines.textContent = s.lines.join("\n");
    var links = document.createElement("p");
    links.className = "try-links";
    [["report.html", message.report, "text/html"], ["findings.json", message.findings, "application/json"],
     ["stillopen.sarif", message.sarif, "application/sarif+json"]].forEach(function (item) {
      var a = document.createElement("a");
      a.className = "link";
      a.href = blobUrl(item[1], item[2]);
      a.download = item[0];
      a.textContent = "Download " + item[0];
      links.appendChild(a);
    });
    var frame = document.createElement("iframe");
    frame.className = "try-frame";
    frame.title = "stillopen report";
    frame.setAttribute("sandbox", "allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox allow-modals");
    frame.src = blobUrl(message.report, "text/html");
    result.appendChild(lines);
    result.appendChild(links);
    result.appendChild(frame);
    frame.scrollIntoView({behavior: "smooth", block: "start"});
  }

  function run(name, entries) {
    var kept = entries.filter(function (entry) { return keep(entry.path, entry.file.size); });
    if (!kept.length) { say("Nothing in that folder for stillopen to read.", true); return; }
    var total = kept.reduce(function (sum, entry) { return sum + entry.file.size; }, 0);
    if (kept.length > MAX_FILES || total > MAX_TOTAL) {
      say("That is " + kept.length + " files and " + Math.round(total / 1048576) + " MB after the usual folders are left " +
          "out: more than a browser tab should hold. Run the command line on it instead.", true);
      return;
    }
    setBusy(true);
    say("Reading " + kept.length + " files (" + (entries.length - kept.length) + " left out: dependencies, builds, " +
        "binaries and files over 1 MB).");
    Promise.all(kept.map(function (entry) {
      return entry.file.arrayBuffer().then(function (data) { return {path: entry.path, data: data}; });
    })).then(function (files) {
      getWorker().postMessage({type: "files", name: name, files: files}, files.map(function (f) { return f.data; }));
    }, function (error) {
      say("Could not read the folder: " + error, true);
      setBusy(false);
    });
  }

  // A folder from the picker: each file's path starts with the folder's own name, which is left off.
  input.addEventListener("change", function () {
    var files = Array.prototype.slice.call(input.files || []);
    if (!files.length) return;
    var top = (files[0].webkitRelativePath || files[0].name).split("/")[0];
    run(top, files.map(function (file) {
      var path = (file.webkitRelativePath || file.name).split("/").slice(1).join("/") || file.name;
      return {path: path, file: file};
    }));
    input.value = "";
  });
  pick.addEventListener("click", function () { if (!busy) input.click(); });
  demo.addEventListener("click", function () {
    if (busy) return;
    setBusy(true);
    say("Starting.");
    getWorker().postMessage({type: "demo", name: "Acme Insights (demo)"});
  });

  // A folder dropped on the page, read through the entries API.
  function readAll(entry, prefix, out) {
    if (entry.isFile) {
      return new Promise(function (resolve) {
        entry.file(function (file) { out.push({path: prefix + entry.name, file: file}); resolve(); }, resolve);
      });
    }
    if (!entry.isDirectory || SKIP_DIRS.indexOf(entry.name) !== -1) return Promise.resolve();
    var reader = entry.createReader();
    return new Promise(function (resolve) {
      var children = [];
      (function more() {
        reader.readEntries(function (batch) {
          if (!batch.length) {
            Promise.all(children.map(function (child) { return readAll(child, prefix + entry.name + "/", out); }))
              .then(resolve);
            return;
          }
          children = children.concat(Array.prototype.slice.call(batch));
          more();
        }, resolve);
      })();
    });
  }
  ["dragenter", "dragover"].forEach(function (type) {
    drop.addEventListener(type, function (event) { event.preventDefault(); drop.classList.add("is-over"); });
  });
  ["dragleave", "drop"].forEach(function (type) {
    drop.addEventListener(type, function () { drop.classList.remove("is-over"); });
  });
  drop.addEventListener("drop", function (event) {
    event.preventDefault();
    if (busy) return;
    var items = event.dataTransfer && event.dataTransfer.items;
    var entry = items && items.length && items[0].webkitGetAsEntry ? items[0].webkitGetAsEntry() : null;
    if (!entry || !entry.isDirectory) { say("Drop a folder, not a file.", true); return; }
    var out = [];
    say("Reading the folder.");
    readAll(entry, "", out).then(function () {
      run(entry.name, out.map(function (item) {
        return {path: item.path.split("/").slice(1).join("/"), file: item.file};
      }));
    });
  });
})();
