// The "Try it" page: reads a project folder, or log files, that the visitor picks or drops, and hands them to
// worker.mjs, which runs stillopen's audit or its log hunt on Pyodide. The audit's report comes back as HTML and is
// shown in a sandboxed frame; the hunt's timeline comes back as text. Nothing leaves the browser.
(function () {
  "use strict";
  // As stillopen's own scan: the folders it skips and the largest file it reads (lib/context.py).
  var SKIP_DIRS = ["node_modules", ".git", ".stillopen", "dist", "build", ".next", ".vercel", ".turbo", "__pycache__",
                   ".venv", "venv", "env", "coverage", ".pytest_cache", ".mypy_cache", "out"];
  var MAX_BYTES = 1000000;
  var BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|pdf|zip|gz|tgz|bz2|xz|7z|rar|jar|woff2?|ttf|otf|eot|mp[34]|mov|avi|webm|wav|ogg|flac|wasm|exe|dll|so|dylib|bin|dat|db|sqlite3?|psd|ai|sketch|fig)$/i;
  var MAX_FILES = 20000;
  var MAX_TOTAL = 80 * 1048576;
  var MAX_LOGS = 150 * 1048576;
  // This script's own address, read while it runs: the worker sits next to it.
  var HERE = document.currentScript ? document.currentScript.src : location.href;

  var worker = null;
  var urls = [];
  var busy = false;
  var current = null;
  var boxes = [];

  function byId(id) { return document.getElementById(id); }

  function say(box, text, bad) {
    box.status.textContent = text;
    box.status.classList.toggle("hot", !!bad);
  }

  function setBusy(value) {
    busy = value;
    boxes.forEach(function (box) { box.buttons.forEach(function (button) { button.disabled = value; }); });
  }

  function getWorker() {
    if (worker) return worker;
    worker = new Worker(new URL("worker.mjs", HERE), {type: "module"});
    worker.onmessage = function (event) {
      var message = event.data;
      if (!current) return;
      if (message.type === "status") say(current, message.text);
      else if (message.type === "error") { say(current, current.stopped + message.text, true); setBusy(false); }
      else if (message.type === "done") { current.show(message); setBusy(false); }
    };
    worker.onerror = function (event) {
      if (current) say(current, "It could not start: " + (event.message || "this browser cannot run it") + ".", true);
      setBusy(false);
    };
    return worker;
  }

  function blobUrl(text, type) {
    var url = URL.createObjectURL(new Blob([text], {type: type}));
    urls.push(url);
    return url;
  }

  function fresh(box) {
    urls.forEach(function (url) { URL.revokeObjectURL(url); });
    urls = [];
    boxes.forEach(function (other) { other.result.textContent = ""; });
    return box.result;
  }

  function downloads(items) {
    var links = document.createElement("p");
    links.className = "try-links";
    items.forEach(function (item) {
      var a = document.createElement("a");
      a.className = "link";
      a.href = blobUrl(item[1], item[2]);
      a.download = item[0];
      a.textContent = "Download " + item[0];
      links.appendChild(a);
    });
    return links;
  }

  function showAudit(message) {
    var s = message.summary;
    say(this, "Done in " + message.seconds.toFixed(1) + " s: " + s.findings + (s.findings === 1 ? " finding" : " findings") +
        ", " + s.in_sarif + " of them with a place in the code.");
    var result = fresh(this);
    var lines = document.createElement("pre");
    lines.className = "try-lines";
    lines.textContent = s.lines.join("\n");
    var frame = document.createElement("iframe");
    frame.className = "try-frame";
    frame.title = "stillopen report";
    frame.setAttribute("sandbox", "allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox allow-modals");
    frame.src = blobUrl(message.report, "text/html");
    result.appendChild(lines);
    result.appendChild(downloads([["report.html", message.report, "text/html"],
                                  ["findings.json", message.findings, "application/json"],
                                  ["stillopen.sarif", message.sarif, "application/sarif+json"]]));
    result.appendChild(frame);
    frame.scrollIntoView({behavior: "smooth", block: "start"});
  }

  // The hunt's terminal text, with each hit's level word marked so the worst stand out.
  function showHunt(message) {
    var s = message.summary;
    say(this, "Done in " + message.seconds.toFixed(1) + " s: " + s.hits + (s.hits === 1 ? " hit" : " hits") + " in " +
        s.events.toLocaleString("en") + (s.events === 1 ? " event." : " events."));
    var result = fresh(this);
    var pre = document.createElement("pre");
    pre.className = "try-lines try-hunt";
    s.text.split("\n").forEach(function (line, index) {
      if (index) pre.appendChild(document.createTextNode("\n"));
      var level = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d {2})(critical|high|medium|low|informational)\b/.exec(line);
      if (!level) { pre.appendChild(document.createTextNode(line)); return; }
      var word = document.createElement("span");
      word.className = "lv-" + level[2];
      word.textContent = level[2];
      pre.appendChild(document.createTextNode(level[1]));
      pre.appendChild(word);
      pre.appendChild(document.createTextNode(line.slice(level[0].length)));
    });
    result.appendChild(downloads(message.files));
    result.appendChild(pre);
    pre.scrollIntoView({behavior: "smooth", block: "start"});
  }

  function keepCode(path, size) {
    var parts = path.split("/");
    for (var i = 0; i < parts.length - 1; i++) {
      if (SKIP_DIRS.indexOf(parts[i]) !== -1) return false;
    }
    return size <= MAX_BYTES && !BINARY.test(path);
  }

  function runAudit(box, name, entries) {
    var kept = entries.filter(function (entry) { return keepCode(entry.path, entry.file.size); });
    if (!kept.length) { say(box, "Nothing in that folder for stillopen to read.", true); return; }
    var total = kept.reduce(function (sum, entry) { return sum + entry.file.size; }, 0);
    if (kept.length > MAX_FILES || total > MAX_TOTAL) {
      say(box, "That is " + kept.length + " files and " + Math.round(total / 1048576) + " MB after the usual folders " +
          "are left out: more than a browser tab should hold. Run the command line on it instead.", true);
      return;
    }
    send(box, kept, {type: "files", name: name}, "Reading " + kept.length + " files (" + (entries.length - kept.length) +
         " left out: dependencies, builds, binaries and files over 1 MB).");
  }

  function runHunt(box, name, entries) {
    var seen = {};
    var kept = entries.filter(function (entry) {
      return entry.path.split("/").every(function (part) { return part.charAt(0) !== "."; });
    }).map(function (entry) {
      // Files picked one by one have no folder, and exports often share a name (Supabase names each by its
      // dates), so a second file of a name gets one of its own rather than replacing the first.
      var path = entry.path;
      for (var n = 2; seen[path]; n++) {
        var cut = entry.path.lastIndexOf("/") + 1;
        path = entry.path.slice(0, cut) + n + "-" + entry.path.slice(cut);
      }
      seen[path] = true;
      return {path: path, file: entry.file};
    });
    if (!kept.length) { say(box, "No log files there.", true); return; }
    var total = kept.reduce(function (sum, entry) { return sum + entry.file.size; }, 0);
    if (total > MAX_LOGS) {
      say(box, "That is " + Math.round(total / 1048576) + " MB of logs: more than a browser tab should hold. Run " +
          "hunt.py on them instead.", true);
      return;
    }
    send(box, kept, {type: "hunt-files"}, "Reading " + kept.length + (kept.length === 1 ? " file." : " files."));
  }

  function send(box, kept, message, text) {
    current = box;
    setBusy(true);
    say(box, text);
    Promise.all(kept.map(function (entry) {
      return entry.file.arrayBuffer().then(function (data) { return {path: entry.path, data: data}; });
    })).then(function (files) {
      message.files = files;
      getWorker().postMessage(message, files.map(function (f) { return f.data; }));
    }, function (error) {
      say(box, "Could not read the files: " + error, true);
      setBusy(false);
    });
  }

  // A folder dropped on the page, read through the entries API.
  function readAll(entry, prefix, out, skip) {
    if (entry.isFile) {
      return new Promise(function (resolve) {
        entry.file(function (file) { out.push({path: prefix + entry.name, file: file}); resolve(); }, resolve);
      });
    }
    if (!entry.isDirectory || (skip && SKIP_DIRS.indexOf(entry.name) !== -1)) return Promise.resolve();
    var reader = entry.createReader();
    return new Promise(function (resolve) {
      var children = [];
      (function more() {
        reader.readEntries(function (batch) {
          if (!batch.length) {
            Promise.all(children.map(function (child) { return readAll(child, prefix + entry.name + "/", out, skip); }))
              .then(resolve);
            return;
          }
          children = children.concat(Array.prototype.slice.call(batch));
          more();
        }, resolve);
      })();
    });
  }

  // A picked folder's file paths start with the folder's own name, which is left off.
  function picked(files) {
    var top = (files[0].webkitRelativePath || files[0].name).split("/")[0];
    return {name: top, entries: files.map(function (file) {
      var path = file.webkitRelativePath ? file.webkitRelativePath.split("/").slice(1).join("/") : file.name;
      return {path: path || file.name, file: file};
    })};
  }

  function setup(box) {
    boxes.push(box);
    box.inputs.forEach(function (pair) {
      var button = pair[0], input = pair[1];
      button.addEventListener("click", function () { if (!busy) input.click(); });
      input.addEventListener("change", function () {
        var files = Array.prototype.slice.call(input.files || []);
        input.value = "";
        if (!files.length) return;
        var got = picked(files);
        box.run(box, got.name, got.entries);
      });
    });
    box.demo.addEventListener("click", function () {
      if (busy) return;
      current = box;
      setBusy(true);
      say(box, "Starting.");
      getWorker().postMessage(box.demoMessage);
    });
    ["dragenter", "dragover"].forEach(function (type) {
      box.drop.addEventListener(type, function (event) { event.preventDefault(); box.drop.classList.add("is-over"); });
    });
    ["dragleave", "drop"].forEach(function (type) {
      box.drop.addEventListener(type, function () { box.drop.classList.remove("is-over"); });
    });
    box.drop.addEventListener("drop", function (event) {
      event.preventDefault();
      if (busy) return;
      var items = Array.prototype.slice.call((event.dataTransfer && event.dataTransfer.items) || []);
      var entries = items.map(function (item) { return item.webkitGetAsEntry ? item.webkitGetAsEntry() : null; })
        .filter(Boolean);
      if (!entries.length || (!box.files && !entries[0].isDirectory)) {
        say(box, box.files ? "Drop log files or a folder." : "Drop a folder, not a file.", true);
        return;
      }
      var out = [];
      say(box, "Reading.");
      var folder = entries.length === 1 && entries[0].isDirectory;
      Promise.all(entries.map(function (entry) { return readAll(entry, "", out, !box.files); })).then(function () {
        box.run(box, folder ? entries[0].name : "logs", out.map(function (item) {
          return {path: folder ? item.path.split("/").slice(1).join("/") : item.path, file: item.file};
        }));
      });
    });
  }

  setup({
    status: byId("try-status"), result: byId("try-result"), drop: byId("try-drop"), demo: byId("try-demo"),
    buttons: [byId("try-pick"), byId("try-demo")], inputs: [[byId("try-pick"), byId("try-folder")]],
    demoMessage: {type: "demo", name: "Acme Insights (demo)"}, run: runAudit, show: showAudit, files: false,
    stopped: "The audit stopped: ",
  });
  setup({
    status: byId("hunt-status"), result: byId("hunt-result"), drop: byId("hunt-drop"), demo: byId("hunt-demo"),
    buttons: [byId("hunt-pick"), byId("hunt-pick-folder"), byId("hunt-demo")],
    inputs: [[byId("hunt-pick"), byId("hunt-files")], [byId("hunt-pick-folder"), byId("hunt-folder")]],
    demoMessage: {type: "hunt-demo"}, run: runHunt, show: showHunt, files: true, stopped: "The hunt stopped: ",
  });
})();
