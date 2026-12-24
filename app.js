/**
 * Command Overlay — Modular State Machine & UI Controller
 */
(function () {
  "use strict";

  var FILTER_THRESHOLD = 8;
  var MAX_RECENT = 10;
  var STORAGE_KEY = "command_overlay_recent_v1";
  var FAV_STORAGE_KEY = "command_overlay_favorites_v1";

  var tree = Array.isArray(window.COMMAND_TREE) ? window.COMMAND_TREE : [];

  var state = {
    isOpen: true,
    selectionPath: [],
    filters: {},
    letterFilters: {},
    focusedIndex: -1,
    showingFavorites: false,
    editingFavoriteKey: null,
    settingsOpen: false,
    recentExpanded: false,
    recentCommands: loadRecent(),
    favorites: loadFavorites()
  };

  var els = {
    scrim: document.getElementById("overlay-scrim"),
    hudShell: document.getElementById("command-hud"),
    backdropToggle: document.getElementById("backdrop-toggle-btn"),
    breadcrumbBar: document.getElementById("breadcrumb-bar"),
    starBtn: document.getElementById("star-btn"),
    goBtn: document.getElementById("go-btn"),
    resetBtn: document.getElementById("reset-btn"),
    minBtn: document.getElementById("min-btn"),
    maxBtn: document.getElementById("max-btn"),
    closeBtn: document.getElementById("close-btn"),
    wordStage: document.getElementById("word-stage"),
    finderStack: document.getElementById("finder-stack"),
    recentPopover: document.getElementById("recent-popover"),
    recentClearBtn: document.getElementById("recent-clear-btn"),
    recentCloseBtn: document.getElementById("recent-close-btn"),
    recentToggleBtn: document.getElementById("recent-toggle-btn"),
    settingsToggleBtn: document.getElementById("settings-toggle-btn"),
    settingsBackdrop: document.getElementById("settings-backdrop"),
    settingsCloseBtn: document.getElementById("settings-close-btn"),
    settingsBody: document.getElementById("settings-body"),
    recentCount: document.getElementById("recent-count"),
    recentList: document.getElementById("recent-list"),
    toastRegion: document.getElementById("toast-region")
  };

  function isLeaf(node) {
    return !node || !Array.isArray(node.children) || node.children.length === 0;
  }

  function loadRecent() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return [];
      }
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function saveRecent() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.recentCommands));
    } catch (_err) {
      // Ignore storage quota / privacy-mode errors on file://
    }
  }

  function loadFavorites() {
    try {
      var raw = window.localStorage.getItem(FAV_STORAGE_KEY);
      if (!raw) {
        return [];
      }
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function saveFavorites() {
    try {
      window.localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(state.favorites));
    } catch (_err) {
      // Ignore storage quota / privacy-mode errors on file://
    }
  }

  function getPathKey(pathIds) {
    return (pathIds || []).join(">");
  }

  function isCurrentPathSaved() {
    if (state.selectionPath.length === 0) {
      return false;
    }
    var key = getPathKey(state.selectionPath.map(function (node) { return node.id; }));
    return state.favorites.some(function (fav) {
      return getPathKey(fav.pathIds) === key;
    });
  }

  function toggleCurrentFavorite() {
    if (state.selectionPath.length === 0) {
      return;
    }
    var pathIds = state.selectionPath.map(function (node) { return node.id; });
    var key = getPathKey(pathIds);
    var exists = state.favorites.some(function (fav) {
      return getPathKey(fav.pathIds) === key;
    });

    if (exists) {
      state.favorites = state.favorites.filter(function (fav) {
        return getPathKey(fav.pathIds) !== key;
      });
      saveFavorites();
      render();
      showToast(buildChainLabel(state.selectionPath), "Removed from Favorites.", "Removed");
      return;
    }

    state.favorites.unshift({
      pathIds: pathIds,
      chainLabel: buildChainLabel(state.selectionPath)
    });
    saveFavorites();
    render();
    showToast(buildChainLabel(state.selectionPath), "Saved to Favorites.", "Saved");
  }

  function removeFavoriteByKey(key) {
    if (state.editingFavoriteKey === key) {
      state.editingFavoriteKey = null;
    }
    state.favorites = state.favorites.filter(function (fav) {
      return getPathKey(fav.pathIds) !== key;
    });
    saveFavorites();
    render();
  }

  function renameFavoriteByKey(key, newName) {
    var trimmed = (newName || "").trim();
    state.favorites.forEach(function (fav) {
      if (getPathKey(fav.pathIds) === key) {
        if (trimmed) {
          fav.customName = trimmed;
        } else {
          delete fav.customName;
        }
      }
    });
    state.editingFavoriteKey = null;
    saveFavorites();
    render();
  }

  var dirCache = {};

  var BUILTIN_FS_PATHS = {
    "files-documents": "~/Documents",
    "files-pictures": "~/Pictures",
    "files-downloads": "~/Downloads",
    "files-projects": "~/Projects",
    "files-windows": "C:/Windows",
    "files-program-files": "C:/Program Files",
    "files-appdata": "~/AppData"
  };

  function getTauriInvoke() {
    if (
      window.__TAURI__ &&
      window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === "function"
    ) {
      return window.__TAURI__.core.invoke;
    }
    return null;
  }

  function buildRealFileActions(itemId, fullPath, isDir) {
    if (isDir) {
      return [
        { id: itemId + "-open-dir", label: "Open Folder", phrase: "and open this folder", icon: "📁", command: 'explorer "' + fullPath + '"' },
        { id: itemId + "-copy", label: "Copy Location", phrase: "and copy its location", icon: "⧉", command: 'clipboard.write "' + fullPath + '"' }
      ];
    }
    return [
      { id: itemId + "-open", label: "Open File", phrase: "and open it", icon: "↗", command: 'open "' + fullPath + '"' },
      { id: itemId + "-show", label: "Show in Folder", phrase: "and show its folder", icon: "📁", command: 'explorer /select,"' + fullPath + '"' },
      { id: itemId + "-copy", label: "Copy Location", phrase: "and copy its location", icon: "⧉", command: 'clipboard.write "' + fullPath + '"' }
    ];
  }

  function loadRealDirectory(fsPath) {
    var invoke = getTauriInvoke();
    if (!invoke || !fsPath) {
      return;
    }
    if (dirCache[fsPath] === "loading") {
      return;
    }
    dirCache[fsPath] = "loading";
    invoke("list_directory", { path: fsPath })
      .then(function (entries) {
        var nodes = (Array.isArray(entries) ? entries : []).map(function (item) {
          return {
            id: item.id,
            label: item.label,
            phrase: (item.isDir ? "inside “" : "“") + item.label + (item.isDir ? "”," : "”"),
            question: item.isDir ? "Inside " + item.label + ":" : "What would you like to do with " + item.label + "?",
            icon: item.isDir ? "📁" : "📄",
            fsPath: item.isDir ? item.path : null,
            children: buildRealFileActions(item.id, item.path, item.isDir)
          };
        });
        dirCache[fsPath] = nodes;
        render();
      })
      .catch(function (err) {
        dirCache[fsPath] = [];
        showToast("Could not read folder", String(err), "Folder Error");
        render();
      });
  }

  function getBuiltinFsPath(nodeId) {
    if (
      window.SettingsStore &&
      window.SettingsStore.getFolderSource &&
      window.SettingsStore.getFolderSource() === "onedrive" &&
      window.SettingsStore.getOneDrivePath
    ) {
      var od = window.SettingsStore.getOneDrivePath();
      if (od) {
        if (nodeId === "files-documents") { return od + "\\Documents"; }
        if (nodeId === "files-pictures") { return od + "\\Pictures"; }
      }
    }
    return BUILTIN_FS_PATHS[nodeId] || null;
  }

  function getRowItems(depth) {
    var raw = [];
    if (depth === 0) {
      raw = tree;
    } else {
      var parent = state.selectionPath[depth - 1];
      var realPath = parent && (parent.fsPath || (getTauriInvoke() ? getBuiltinFsPath(parent.id) : null));
      if (realPath && getTauriInvoke()) {
        if (Array.isArray(dirCache[realPath])) {
          raw = dirCache[realPath].slice();
        } else {
          loadRealDirectory(realPath);
          raw = parent && Array.isArray(parent.children) ? parent.children.slice() : [];
        }
      } else {
        raw = parent && Array.isArray(parent.children) ? parent.children.slice() : [];
      }
      if (parent && parent.id === "files" && window.SettingsStore && window.SettingsStore.getCustomFolderNodes) {
        raw = raw.concat(window.SettingsStore.getCustomFolderNodes());
      } else if (parent && parent.id === "open-apps" && window.SettingsStore) {
        var seenLabels = {};
        raw.forEach(function (n) {
          seenLabels[(n.label || "").toLowerCase()] = true;
        });
        if (window.SettingsStore.getInstalledAppNodes) {
          window.SettingsStore.getInstalledAppNodes().forEach(function (n) {
            var key = (n.label || "").toLowerCase();
            if (!seenLabels[key]) {
              seenLabels[key] = true;
              raw.push(n);
            }
          });
        }
        if (window.SettingsStore.getCustomAppNodes) {
          raw = raw.concat(window.SettingsStore.getCustomAppNodes());
        }
      } else if (parent && parent.id === "open-bookmarks" && window.SettingsStore && window.SettingsStore.getCustomWebsiteNodes) {
        raw = raw.concat(window.SettingsStore.getCustomWebsiteNodes());
      }
    }
    if (!window.SettingsStore) {
      return raw;
    }
    return raw.filter(function (node) {
      return !window.SettingsStore.isHidden(node.id);
    });
  }

  function getFirstLetterBucket(label) {
    var first = (label || "").trim().charAt(0).toUpperCase();
    return /^[A-Z]$/.test(first) ? first : "#";
  }

  function getAvailableLetters(items) {
    var seen = {};
    items.forEach(function (item) {
      seen[getFirstLetterBucket(item.label)] = true;
    });
    return Object.keys(seen).sort(function (a, b) {
      if (a === "#") { return 1; }
      if (b === "#") { return -1; }
      return a.localeCompare(b);
    });
  }

  function getFilteredItems(depth) {
    var items = getRowItems(depth);
    var query = (state.filters[depth] || "").trim().toLowerCase();
    var letter = state.letterFilters[depth] || "";
    if ((!query && !letter) || items.length <= FILTER_THRESHOLD) {
      return items;
    }
    return items.filter(function (item) {
      if (letter && getFirstLetterBucket(item.label) !== letter) {
        return false;
      }
      if (query && item.label.toLowerCase().indexOf(query) === -1) {
        return false;
      }
      return true;
    });
  }

  function getActiveRowDepth() {
    var lastSelected = state.selectionPath[state.selectionPath.length - 1];
    if (lastSelected && !isLeaf(lastSelected)) {
      return state.selectionPath.length;
    }
    return Math.max(0, state.selectionPath.length - 1);
  }

  function clearFiltersFrom(depth) {
    Object.keys(state.filters).forEach(function (key) {
      if (Number(key) >= depth) {
        delete state.filters[key];
      }
    });
    Object.keys(state.letterFilters).forEach(function (key) {
      if (Number(key) >= depth) {
        delete state.letterFilters[key];
      }
    });
  }

  function getRowTitle(depth) {
    if (depth === 0) {
      return "What would you like to do?";
    }
    var parent = state.selectionPath[depth - 1];
    if (parent && parent.question) {
      return parent.question;
    }
    return parent ? "Inside " + parent.label : "Pick one";
  }

  function setOverlayOpen(open) {
    if (!open && getTauriInvoke() && window.__TAURI__ && window.__TAURI__.window) {
      window.__TAURI__.window.getCurrentWindow().close();
      return;
    }
    state.isOpen = Boolean(open);
    els.scrim.classList.toggle("is-open", state.isOpen);
    els.scrim.setAttribute("aria-hidden", state.isOpen ? "false" : "true");
  }

  function toggleOverlay() {
    setOverlayOpen(!state.isOpen);
  }

  function selectBlock(depth, node) {
    state.showingFavorites = false;
    state.selectionPath = state.selectionPath.slice(0, depth);
    state.selectionPath.push(node);
    state.focusedIndex = -1;
    clearFiltersFrom(depth + 1);
    render();
  }

  function jumpToDepth(depth) {
    state.showingFavorites = false;
    state.selectionPath = state.selectionPath.slice(0, depth);
    state.focusedIndex = -1;
    clearFiltersFrom(depth);
    render();
  }

  function stepBack() {
    if (state.showingFavorites) {
      state.showingFavorites = false;
      render();
      return;
    }
    if (state.selectionPath.length === 0) {
      setOverlayOpen(false);
      return;
    }
    var removedDepth = state.selectionPath.length - 1;
    state.selectionPath.pop();
    state.focusedIndex = -1;
    clearFiltersFrom(removedDepth + 1);
    render();
  }

  function resetChain() {
    state.showingFavorites = false;
    state.selectionPath = [];
    state.filters = {};
    state.focusedIndex = -1;
    render();
  }

  function getCurrentLeaf() {
    if (state.selectionPath.length === 0) {
      return null;
    }
    var last = state.selectionPath[state.selectionPath.length - 1];
    return isLeaf(last) ? last : null;
  }

  function buildChainLabel(path) {
    return "I want to " + path.map(function (node) {
      return node.phrase || node.label;
    }).join(" ") + ".";
  }

  function hasOnlyLeafActions(node) {
    if (isLeaf(node)) {
      return false;
    }
    return node.children.every(function (child) {
      return isLeaf(child) || (!isLeaf(child) && child.children.every(isLeaf));
    });
  }

  function isBrowsableFolder(node) {
    return !isLeaf(node) && !hasOnlyLeafActions(node);
  }

  function getDisplayedListDepth(anchorDepth) {
    var displayDepth = anchorDepth;
    while (
      state.selectionPath[displayDepth] &&
      isBrowsableFolder(state.selectionPath[displayDepth])
    ) {
      displayDepth += 1;
    }
    return displayDepth;
  }

  function getCurrentExecutable() {
    var leaf = getCurrentLeaf();
    if (leaf) {
      return { node: leaf, path: state.selectionPath };
    }
    return null;
  }

  function executeCurrent() {
    var executable = getCurrentExecutable();
    if (!executable) {
      return;
    }

    var chainLabel = buildChainLabel(executable.path);
    var payload = executable.node.command || chainLabel;
    var pathIds = executable.path.map(function (node) { return node.id; });
    var timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    var entry = {
      chainLabel: chainLabel,
      payload: payload,
      pathIds: pathIds,
      time: timestamp
    };

    state.recentCommands = [entry].concat(
      state.recentCommands.filter(function (item) {
        return item.chainLabel !== entry.chainLabel;
      })
    ).slice(0, MAX_RECENT);

    saveRecent();
    renderRecent();

    var timerMatch = payload.match(/^quick\.timer\s+--minutes\s+(\d+)/i);
    if (timerMatch && window.AppTimer && typeof window.AppTimer.start === "function") {
      var mins = Number(timerMatch[1]);
      window.AppTimer.start(mins, function (doneMins) {
        showToast("Timer finished!", doneMins + (doneMins === 1 ? " minute is up." : " minutes are up."), "Time's up");
      });
      showToast(chainLabel, "Countdown started (" + mins + " min).", "Timer Started");
      return;
    }

    if (window.Checklists && typeof window.Checklists.open === "function") {
      if (payload === "quick.note --template shopping") {
        window.Checklists.open("shopping");
        return;
      }
      if (payload === "quick.note --template todo") {
        window.Checklists.open("todo");
        return;
      }
    }

    var invoke = getTauriInvoke();
    if (typeof invoke === "function") {
      if (payload.indexOf('clipboard.write "') === 0) {
        var clipText = payload.slice('clipboard.write "'.length).replace(/"$/, "");
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(clipText).catch(function () {});
        }
        showToast(chainLabel, clipText, "Copied");
        return;
      }
      invoke("execute_command", { command: payload })
        .then(function () {
          showToast(chainLabel, payload, "Launched");
        })
        .catch(function (err) {
          showToast(chainLabel, String(err), "Could not run");
        });
      return;
    }

    showToast(chainLabel, payload);
  }

  function resolvePathByIds(pathIds) {
    var resolved = [];
    var level = tree;

    for (var i = 0; i < pathIds.length; i += 1) {
      var id = pathIds[i];
      var match = null;
      for (var j = 0; j < level.length; j += 1) {
        if (level[j].id === id) {
          match = level[j];
          break;
        }
      }
      if (!match) {
        break;
      }
      resolved.push(match);
      level = Array.isArray(match.children) ? match.children : [];
    }

    return resolved;
  }

  function replayRecent(entry) {
    var resolved = resolvePathByIds(entry.pathIds || []);
    if (resolved.length === 0) {
      return;
    }
    state.selectionPath = resolved;
    state.filters = {};
    setOverlayOpen(true);
    render();
    showToast("Loaded chain: " + entry.chainLabel, entry.payload, "Replayed");
  }

  function showToast(chainLabel, payload, heading) {
    var toast = document.createElement("div");
    toast.className = "toast";

    var title = document.createElement("div");
    title.className = "toast__title";
    title.textContent = "✓ " + (heading || "Opened");

    var chain = document.createElement("div");
    chain.className = "toast__chain";
    chain.textContent = chainLabel;

    var code = document.createElement("div");
    code.className = "toast__payload";
    code.textContent = payload;

    toast.appendChild(title);
    toast.appendChild(chain);
    toast.appendChild(code);
    els.toastRegion.appendChild(toast);

    window.requestAnimationFrame(function () {
      toast.classList.add("is-visible");
    });

    window.setTimeout(function () {
      toast.classList.remove("is-visible");
      window.setTimeout(function () {
        if (toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 240);
    }, 3400);
  }

  function renderBreadcrumb() {
    els.breadcrumbBar.innerHTML = "";

    var lead = document.createElement("span");
    lead.className = "sentence-lead";
    lead.textContent = "I want to";
    els.breadcrumbBar.appendChild(lead);

    state.selectionPath.forEach(function (node, index) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "sentence-chip";
      if (isLeaf(node)) {
        chip.classList.add("is-leaf");
      }
      chip.title = "Click to change this part";
      chip.textContent = node.phrase || node.label;

      chip.addEventListener("click", function () {
        jumpToDepth(index);
      });

      els.breadcrumbBar.appendChild(chip);
    });

    if (!getCurrentExecutable()) {
      var blank = document.createElement("span");
      blank.className = "sentence-blank";
      blank.textContent = state.selectionPath.length === 0 ? "pick something…" : "…";
      els.breadcrumbBar.appendChild(blank);
    } else {
      var period = document.createElement("span");
      period.className = "sentence-punct";
      period.setAttribute("aria-hidden", "true");
      period.textContent = ".";
      els.breadcrumbBar.appendChild(period);
    }
  }

  function renderExecuteState() {
    var ready = Boolean(getCurrentExecutable());
    els.goBtn.hidden = !ready;
    els.goBtn.disabled = !ready;
    els.goBtn.classList.toggle("is-ready", ready);

    var canStar = state.selectionPath.length > 0;
    var saved = isCurrentPathSaved();
    els.starBtn.hidden = !canStar;
    els.starBtn.classList.toggle("is-saved", saved);
    els.starBtn.innerHTML = "";
    if (window.Icons) {
      els.starBtn.appendChild(window.Icons.createEl("star"));
    } else {
      els.starBtn.textContent = saved ? "★" : "☆";
    }
    els.starBtn.setAttribute("aria-pressed", saved ? "true" : "false");
    els.starBtn.title = saved ? "Remove from Favorites" : "Save this sentence to Favorites";
  }

  function buildBlockElement(node, depth, index, isActiveRow) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "command-block";

    var selectedNode = state.selectionPath[depth];
    var isSelected = selectedNode && selectedNode.id === node.id;
    var leaf = isLeaf(node);

    if (isSelected) {
      btn.classList.add("is-selected");
    }
    if (leaf) {
      btn.classList.add("is-leaf");
    }

    if (node.icon) {
      var icon = document.createElement("span");
      icon.className = "command-block__icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = node.icon;
      btn.appendChild(icon);
    }

    var text = document.createElement("span");
    text.textContent = node.label;
    btn.appendChild(text);

    var meta = document.createElement("span");
    meta.className = "command-block__badge";
    if (isBrowsableFolder(node)) {
      meta.textContent = "Open ›";
    } else if (leaf || hasOnlyLeafActions(node)) {
      meta.textContent = "Open";
    }
    if (meta.textContent) {
      btn.appendChild(meta);
    }

    btn.addEventListener("click", function (event) {
      event.stopPropagation();
      selectBlock(depth, node);
    });

    return btn;
  }

  function populateGrid(gridEl, depth, isActiveRow, countEl) {
    var totalItems = getRowItems(depth);
    var visibleItems = getFilteredItems(depth);
    gridEl.innerHTML = "";

    if (countEl) {
      countEl.textContent = visibleItems.length + "/" + totalItems.length;
    }

    if (visibleItems.length === 0) {
      var empty = document.createElement("div");
      empty.className = "empty-filter-state";
      empty.textContent = "No matching commands.";
      gridEl.appendChild(empty);
      return;
    }

    visibleItems.forEach(function (node, index) {
      gridEl.appendChild(buildBlockElement(node, depth, index, isActiveRow));
    });
  }

  function renderRows() {
    els.rowsContainer.innerHTML = "";

    var totalRows = 1;
    for (var d = 0; d < state.selectionPath.length; d += 1) {
      if (!isLeaf(state.selectionPath[d])) {
        totalRows += 1;
      }
    }

    var activeDepth = getActiveRowDepth();

    for (var depth = 0; depth < totalRows; depth += 1) {
      (function (rowDepth) {
        var rowItems = getRowItems(rowDepth);
        var isActiveRow = rowDepth === activeDepth;

        var row = document.createElement("section");
        row.className = "command-row";
        row.dataset.depth = String(rowDepth);
        if (isActiveRow) {
          row.classList.add("is-active");
        }

        var meta = document.createElement("div");
        meta.className = "command-row__meta";

        var label = document.createElement("span");
        label.className = "command-row__label";
        label.textContent = getRowTitle(rowDepth);
        meta.appendChild(label);

        var grid = document.createElement("div");
        grid.className = "block-grid";

        var countEl = null;
        if (rowItems.length > FILTER_THRESHOLD) {
          var filterWrap = document.createElement("label");
          filterWrap.className = "row-filter";

          var icon = window.Icons
            ? window.Icons.createEl("search", "row-filter__icon")
            : document.createElement("span");
          if (!window.Icons) {
            icon.className = "row-filter__icon";
            icon.setAttribute("aria-hidden", "true");
            icon.textContent = "⌕";
          }

          var input = document.createElement("input");
          input.type = "search";
          input.className = "row-filter__input";
          input.placeholder = "Filter " + rowItems.length + " items…";
          input.value = state.filters[rowDepth] || "";
          input.dataset.filterDepth = String(rowDepth);
          input.setAttribute("aria-label", "Filter " + getRowTitle(rowDepth));

          countEl = document.createElement("span");
          countEl.className = "row-filter__count";

          input.addEventListener("input", function () {
            state.filters[rowDepth] = input.value;
            populateGrid(grid, rowDepth, rowDepth === getActiveRowDepth(), countEl);
          });

          filterWrap.appendChild(icon);
          filterWrap.appendChild(input);
          filterWrap.appendChild(countEl);
          meta.appendChild(filterWrap);
        }

        populateGrid(grid, rowDepth, isActiveRow, countEl);

        row.appendChild(meta);
        row.appendChild(grid);
        els.rowsContainer.appendChild(row);
      })(depth);
    }

    els.rowsContainer.scrollTop = els.rowsContainer.scrollHeight;
  }

  function buildProseSentence(resolved, fallbackLabel) {
    var wrap = document.createElement("span");
    wrap.className = "prose-sentence";

    if (!resolved || resolved.length === 0) {
      wrap.textContent = fallbackLabel || "";
      return wrap;
    }

    var leadIcon = resolved[resolved.length - 1].icon || resolved[0].icon;
    if (leadIcon) {
      if (window.Icons) {
        wrap.appendChild(window.Icons.createEl(leadIcon, "prose-sentence__icon"));
      } else {
        var iconEl = document.createElement("span");
        iconEl.className = "prose-sentence__icon";
        iconEl.setAttribute("aria-hidden", "true");
        iconEl.textContent = leadIcon;
        wrap.appendChild(iconEl);
      }
    }

    resolved.forEach(function (node, index) {
      var phrase = node.phrase || node.label;
      if (index === 0 && phrase.length > 0) {
        phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1);
      }
      var isKeyPart = isLeaf(node) || index === resolved.length - 2 || index === resolved.length - 1;
      if (isKeyPart) {
        var strong = document.createElement("span");
        strong.className = "prose-sentence__emphasis";
        strong.textContent = phrase;
        wrap.appendChild(strong);
      } else {
        wrap.appendChild(document.createTextNode(phrase));
      }
      if (index < resolved.length - 1) {
        wrap.appendChild(document.createTextNode(" "));
      }
    });

    if (isLeaf(resolved[resolved.length - 1])) {
      wrap.appendChild(document.createTextNode("."));
    }

    return wrap;
  }

  function renderRecent() {
    els.recentCount.textContent = String(state.recentCommands.length);
    els.recentToggleBtn.setAttribute("aria-expanded", state.recentExpanded ? "true" : "false");
    els.recentPopover.hidden = !state.recentExpanded;

    els.recentList.innerHTML = "";
    if (state.recentCommands.length === 0) {
      var empty = document.createElement("div");
      empty.className = "recent-empty";
      empty.textContent = "Nothing used yet.";
      els.recentList.appendChild(empty);
      return;
    }

    state.recentCommands.forEach(function (entry) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "recent-item";

      var chain = document.createElement("span");
      chain.className = "recent-item__chain";
      var resolved = resolvePathByIds(entry.pathIds || []);
      chain.appendChild(buildProseSentence(resolved, entry.chainLabel));

      var meta = document.createElement("span");
      meta.className = "recent-item__meta";
      meta.textContent = entry.time || "";

      btn.appendChild(chain);
      btn.appendChild(meta);
      btn.addEventListener("click", function () {
        state.recentExpanded = false;
        replayRecent(entry);
      });

      els.recentList.appendChild(btn);
    });
  }

  function buildColumnOption(node, depth, selectedId, isAppList) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "word-option";
    var leaf = isLeaf(node);
    if (selectedId && selectedId === node.id) {
      btn.classList.add("is-selected");
    }
    if (leaf) {
      btn.classList.add("is-leaf");
    }

    var appIconUrl = (isAppList || node.isInstalled) && window.SettingsStore && window.SettingsStore.getAppIcon
      ? window.SettingsStore.getAppIcon(node)
      : "";

    if (appIconUrl) {
      var img = document.createElement("img");
      img.className = "word-option__icon word-option__icon--img";
      img.src = appIconUrl;
      img.alt = "";
      img.setAttribute("aria-hidden", "true");
      btn.appendChild(img);
    } else if (node.icon) {
      if (window.Icons) {
        btn.appendChild(window.Icons.createEl(node.icon, "word-option__icon"));
      } else {
        var icon = document.createElement("span");
        icon.className = "word-option__icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = node.icon;
        btn.appendChild(icon);
      }
    }

    var label = document.createElement("span");
    label.textContent = node.label;
    btn.appendChild(label);

    if (!leaf) {
      var arrow = document.createElement("span");
      arrow.className = "word-option__arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "›";
      btn.appendChild(arrow);
    }

    btn.addEventListener("click", function (event) {
      event.stopPropagation();
      selectBlock(depth, node);
    });

    return btn;
  }

  function renderFavoritesPanel() {
    var panel = document.createElement("section");
    panel.className = "stack-panel is-entering";
    panel.dataset.depthBack = "0";

    var header = document.createElement("div");
    header.className = "finder-col__header";

    var backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "panel-back-btn";
    backBtn.textContent = "← Back";
    backBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      state.showingFavorites = false;
      render();
    });
    header.appendChild(backBtn);

    var title = document.createElement("span");
    title.className = "finder-col__title";
    title.textContent = "Favorites";
    header.appendChild(title);

    var count = document.createElement("span");
    count.className = "row-filter__count";
    count.textContent = String(state.favorites.length);
    header.appendChild(count);

    panel.appendChild(header);

    var listEl = document.createElement("div");
    listEl.className = "finder-col__list";
    listEl.setAttribute("role", "list");

    if (state.favorites.length === 0) {
      var empty = document.createElement("div");
      empty.className = "finder-col__empty";
      empty.textContent = "No saved sentences yet. Click the ☆ star beside any sentence to save it here.";
      listEl.appendChild(empty);
    } else {
      state.favorites.forEach(function (fav) {
        var favKey = getPathKey(fav.pathIds);
        var resolved = resolvePathByIds(fav.pathIds || []);
        var row = document.createElement("div");
        row.className = "fav-row";

        if (state.editingFavoriteKey === favKey) {
          var input = document.createElement("input");
          input.type = "text";
          input.className = "fav-rename-input";
          input.value = fav.customName || "";
          input.placeholder = "Give this favorite a friendly name…";
          input.setAttribute("aria-label", "Rename favorite");

          var cancelled = false;
          input.addEventListener("keydown", function (event) {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              renameFavoriteByKey(favKey, input.value);
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancelled = true;
              state.editingFavoriteKey = null;
              render();
            }
          });
          input.addEventListener("blur", function () {
            if (!cancelled && state.editingFavoriteKey === favKey) {
              renameFavoriteByKey(favKey, input.value);
            }
          });
          input.addEventListener("click", function (event) {
            event.stopPropagation();
          });

          row.appendChild(input);
          listEl.appendChild(row);
          window.requestAnimationFrame(function () {
            input.focus();
            input.select();
          });
          return;
        }

        var openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "recent-item";

        var chain = document.createElement("span");
        chain.className = "recent-item__chain";
        if (fav.customName) {
          var customWrap = document.createElement("span");
          customWrap.className = "fav-custom-title";

          var customName = document.createElement("span");
          customName.className = "fav-custom-title__name";
          var leadIcon = resolved.length > 0 ? (resolved[resolved.length - 1].icon || resolved[0].icon) : "";
          customName.textContent = (leadIcon ? leadIcon + " " : "") + fav.customName;

          var customSub = document.createElement("span");
          customSub.className = "fav-custom-title__sub";
          customSub.textContent = buildProseSentence(resolved, fav.chainLabel).textContent;

          customWrap.appendChild(customName);
          customWrap.appendChild(customSub);
          chain.appendChild(customWrap);
        } else {
          chain.appendChild(buildProseSentence(resolved, fav.chainLabel));
        }

        openBtn.appendChild(chain);
        openBtn.addEventListener("click", function () {
          state.showingFavorites = false;
          state.selectionPath = resolved;
          state.filters = {};
          state.focusedIndex = -1;
          render();
        });

        var actions = document.createElement("div");
        actions.className = "fav-row__actions";

        var editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "fav-edit-btn";
        editBtn.title = "Rename favorite";
        editBtn.setAttribute("aria-label", "Rename favorite");
        if (window.Icons) {
          editBtn.appendChild(window.Icons.createEl("edit"));
        } else {
          editBtn.textContent = "✎";
        }
        editBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          state.editingFavoriteKey = favKey;
          render();
        });

        var rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "fav-remove-btn";
        rmBtn.title = "Remove from Favorites";
        rmBtn.setAttribute("aria-label", "Remove from Favorites");
        if (window.Icons) {
          rmBtn.appendChild(window.Icons.createEl("star"));
        } else {
          rmBtn.textContent = "★";
        }
        rmBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          removeFavoriteByKey(favKey);
        });

        actions.appendChild(editBtn);
        actions.appendChild(rmBtn);
        row.appendChild(openBtn);
        row.appendChild(actions);
        listEl.appendChild(row);
      });
    }

    panel.appendChild(listEl);
    return panel;
  }

  function populatePanelList(listEl, countEl, depth, selectedId) {
    var items = getFilteredItems(depth);
    listEl.innerHTML = "";
    if (countEl) {
      countEl.textContent = String(items.length);
    }
    if (items.length === 0) {
      var empty = document.createElement("div");
      empty.className = "finder-col__empty";
      empty.textContent = "No matching options.";
      listEl.appendChild(empty);
      return;
    }
    var parentNode = depth > 0 ? state.selectionPath[depth - 1] : null;
    var isAppList = Boolean(parentNode && parentNode.id === "open-apps");
    items.forEach(function (node) {
      listEl.appendChild(buildColumnOption(node, depth, selectedId, isAppList));
    });

    // Show Favorites shortcut on the Home card
    if (depth === 0) {
      var favBtn = document.createElement("button");
      favBtn.type = "button";
      favBtn.className = "word-option word-option--favorites";
      if (state.showingFavorites) {
        favBtn.classList.add("is-selected");
      }

      if (window.Icons) {
        favBtn.appendChild(window.Icons.createEl("star", "word-option__icon"));
      } else {
        var fIcon = document.createElement("span");
        fIcon.className = "word-option__icon";
        fIcon.setAttribute("aria-hidden", "true");
        fIcon.textContent = "★";
        favBtn.appendChild(fIcon);
      }

      var fLabel = document.createElement("span");
      fLabel.textContent = "Favorites";
      favBtn.appendChild(fLabel);

      var fCount = document.createElement("span");
      fCount.className = "word-option__arrow";
      fCount.textContent = state.favorites.length > 0 ? String(state.favorites.length) + " ›" : "›";
      favBtn.appendChild(fCount);

      favBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        state.selectionPath = [];
        state.showingFavorites = true;
        state.focusedIndex = -1;
        render();
      });

      listEl.appendChild(favBtn);
    }
  }

  function renderWordStage() {
    var activeDepth = getActiveRowDepth();
    els.finderStack.innerHTML = "";
    var hoverArmed = false;

    window.setTimeout(function () {
      els.finderStack.addEventListener("pointermove", function () {
        hoverArmed = true;
      }, { once: true });
    }, 120);

    if (state.showingFavorites) {
      var homePanel = document.createElement("section");
      homePanel.className = "stack-panel is-background";
      homePanel.dataset.depthBack = "1";
      homePanel.addEventListener("click", function () {
        state.showingFavorites = false;
        render();
      });
      var homeHeader = document.createElement("div");
      homeHeader.className = "finder-col__header";
      var homeTitle = document.createElement("span");
      homeTitle.className = "finder-col__title";
      homeTitle.textContent = getRowTitle(0);
      homeHeader.appendChild(homeTitle);
      homePanel.appendChild(homeHeader);

      var homeList = document.createElement("div");
      homeList.className = "finder-col__list";
      homeList.setAttribute("role", "list");
      populatePanelList(homeList, null, 0, null);
      homePanel.appendChild(homeList);

      els.finderStack.appendChild(homePanel);
      els.finderStack.appendChild(renderFavoritesPanel());
      return;
    }

    var startDepth = Math.max(0, activeDepth - 3);
    for (var depth = startDepth; depth <= activeDepth; depth += 1) {
      (function (panelDepth) {
        var depthBack = activeDepth - panelDepth;
        var allItems = getRowItems(panelDepth);
        var selectedNode = state.selectionPath[panelDepth];
        var isRootOnly = activeDepth === 0;
        var isActive = panelDepth === activeDepth;

        var panel = document.createElement("section");
        panel.className = "stack-panel";
        if (isRootOnly) {
          panel.classList.add("is-root-only");
        } else {
          panel.dataset.depthBack = String(depthBack);
        }
        if (isActive && !isRootOnly) {
          panel.classList.add("is-entering");
        }
        if (!isActive) {
          var peekTimer = null;
          panel.classList.add("is-background");

          function schedulePeek() {
            if (!hoverArmed || peekTimer || panel.classList.contains("is-peeked")) {
              return;
            }
            peekTimer = window.setTimeout(function () {
              peekTimer = null;
              panel.classList.add("is-peeked");
            }, 500);
          }

          panel.addEventListener("pointerenter", schedulePeek);
          panel.addEventListener("pointermove", schedulePeek);
          panel.addEventListener("pointerleave", function () {
            if (peekTimer) {
              window.clearTimeout(peekTimer);
              peekTimer = null;
            }
            panel.classList.remove("is-peeked");
          });
          panel.addEventListener("click", function () {
            if (peekTimer) {
              window.clearTimeout(peekTimer);
              peekTimer = null;
            }
            jumpToDepth(panelDepth);
          });
        }

        var header = document.createElement("div");
        header.className = "finder-col__header";

        if (isActive && panelDepth > 0) {
          var backBtn = document.createElement("button");
          backBtn.type = "button";
          backBtn.className = "panel-back-btn";
          backBtn.textContent = "← Back";
          backBtn.addEventListener("click", function (event) {
            event.stopPropagation();
            stepBack();
          });
          header.appendChild(backBtn);
        }

        var title = document.createElement("span");
        title.className = "finder-col__title";
        title.textContent = getRowTitle(panelDepth);
        header.appendChild(title);

        var countEl = null;
        var needsSearch = allItems.length > FILTER_THRESHOLD;
        if (needsSearch) {
          countEl = document.createElement("span");
          countEl.className = "row-filter__count";
          header.appendChild(countEl);
        }

        panel.appendChild(header);

        var listEl = document.createElement("div");
        listEl.className = "finder-col__list";
        listEl.setAttribute("role", "list");

        if (needsSearch && isActive) {
          var searchRow = document.createElement("div");
          searchRow.className = "finder-col__search-row";

          var searchWrap = document.createElement("label");
          searchWrap.className = "finder-col__search";

          var icon = window.Icons
            ? window.Icons.createEl("search", "row-filter__icon")
            : document.createElement("span");
          if (!window.Icons) {
            icon.className = "row-filter__icon";
            icon.setAttribute("aria-hidden", "true");
            icon.textContent = "⌕";
          }

          var input = document.createElement("input");
          input.type = "search";
          input.className = "row-filter__input";
          input.placeholder = "Search " + allItems.length + " options…";
          input.value = state.filters[panelDepth] || "";
          input.dataset.filterDepth = String(panelDepth);
          input.setAttribute("aria-label", "Search " + getRowTitle(panelDepth));

          input.addEventListener("input", function () {
            state.filters[panelDepth] = input.value;
            populatePanelList(listEl, countEl, panelDepth, selectedNode ? selectedNode.id : null);
          });

          searchWrap.appendChild(icon);
          searchWrap.appendChild(input);
          searchRow.appendChild(searchWrap);

          // Dynamic first-letter filter pills (only letters actually present in this view)
          var letters = getAvailableLetters(allItems);
          if (letters.length > 1) {
            var letterBar = document.createElement("div");
            letterBar.className = "letter-filter-bar";
            letterBar.setAttribute("role", "group");
            letterBar.setAttribute("aria-label", "Filter by first letter");

            function updateActiveLetterButtons() {
              var activeLetter = state.letterFilters[panelDepth] || "";
              Array.prototype.forEach.call(letterBar.querySelectorAll(".letter-pill"), function (btn) {
                var val = btn.dataset.letter || "";
                btn.classList.toggle("is-active", val === activeLetter);
              });
            }

            var allBtn = document.createElement("button");
            allBtn.type = "button";
            allBtn.className = "letter-pill";
            allBtn.dataset.letter = "";
            allBtn.textContent = "All";
            allBtn.addEventListener("click", function () {
              delete state.letterFilters[panelDepth];
              updateActiveLetterButtons();
              populatePanelList(listEl, countEl, panelDepth, selectedNode ? selectedNode.id : null);
            });
            letterBar.appendChild(allBtn);

            letters.forEach(function (ch) {
              var lBtn = document.createElement("button");
              lBtn.type = "button";
              lBtn.className = "letter-pill";
              lBtn.dataset.letter = ch;
              lBtn.textContent = ch;
              lBtn.addEventListener("click", function () {
                if (state.letterFilters[panelDepth] === ch) {
                  delete state.letterFilters[panelDepth];
                } else {
                  state.letterFilters[panelDepth] = ch;
                }
                updateActiveLetterButtons();
                populatePanelList(listEl, countEl, panelDepth, selectedNode ? selectedNode.id : null);
              });
              letterBar.appendChild(lBtn);
            });

            updateActiveLetterButtons();
            searchRow.appendChild(letterBar);
          }

          panel.appendChild(searchRow);
        }

        populatePanelList(listEl, countEl, panelDepth, selectedNode ? selectedNode.id : null);
        panel.appendChild(listEl);
        els.finderStack.appendChild(panel);
      })(depth);
    }
  }

  function renderSettings() {
    els.settingsToggleBtn.setAttribute("aria-expanded", state.settingsOpen ? "true" : "false");
    els.settingsBackdrop.hidden = !state.settingsOpen;
    if (state.settingsOpen && window.SettingsStore) {
      window.SettingsStore.renderDrawer(els.settingsBody, tree, function () {
        dirCache = {};
        state.selectionPath = [];
        state.showingFavorites = false;
        render();
      });
    }
  }

  var idleTimer = null;
  var idleStepTimer = null;
  var IDLE_DELAY_MS = 10000;
  var IDLE_PULSE_MS = 3000;
  var IDLE_GAP_MS = 500;

  function isIdleEligible() {
    return (
      state.isOpen &&
      state.selectionPath.length === 0 &&
      !state.showingFavorites &&
      !state.settingsOpen &&
      !state.recentExpanded &&
      !(window.Checklists && window.Checklists.isOpen())
    );
  }

  function clearIdleNudge() {
    if (idleTimer) {
      window.clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (idleStepTimer) {
      window.clearTimeout(idleStepTimer);
      idleStepTimer = null;
    }
    els.breadcrumbBar.classList.remove("is-idle-prompt");
    els.finderStack.classList.remove("is-idle-options");
  }

  function runIdleNudge() {
    if (!isIdleEligible()) {
      clearIdleNudge();
      return;
    }
    els.breadcrumbBar.classList.add("is-idle-prompt");
    idleStepTimer = window.setTimeout(function () {
      els.breadcrumbBar.classList.remove("is-idle-prompt");
      if (!isIdleEligible()) {
        return;
      }
      idleStepTimer = window.setTimeout(function () {
        if (!isIdleEligible()) {
          return;
        }
        els.finderStack.classList.add("is-idle-options");
        idleStepTimer = window.setTimeout(function () {
          els.finderStack.classList.remove("is-idle-options");
          if (isIdleEligible()) {
            idleTimer = window.setTimeout(runIdleNudge, IDLE_DELAY_MS);
          }
        }, IDLE_PULSE_MS);
      }, IDLE_GAP_MS);
    }, IDLE_PULSE_MS);
  }

  function resetIdleNudge() {
    clearIdleNudge();
    if (isIdleEligible()) {
      idleTimer = window.setTimeout(runIdleNudge, IDLE_DELAY_MS);
    }
  }

  function render() {
    renderBreadcrumb();
    renderExecuteState();
    renderSettings();
    els.wordStage.hidden = false;
    renderWordStage();
    renderRecent();
    resetIdleNudge();
  }

  function bindEvents() {
    els.backdropToggle.addEventListener("click", toggleOverlay);

    els.scrim.addEventListener("click", function (event) {
      if (event.target === els.scrim) {
        setOverlayOpen(false);
      }
    });

    els.starBtn.addEventListener("click", toggleCurrentFavorite);
    els.goBtn.addEventListener("click", executeCurrent);
    els.resetBtn.addEventListener("click", resetChain);
    if (els.minBtn) {
      els.minBtn.addEventListener("click", function () {
        if (window.__TAURI__ && window.__TAURI__.window) {
          window.__TAURI__.window.getCurrentWindow().minimize();
        }
      });
    }
    if (els.maxBtn) {
      els.maxBtn.addEventListener("click", function () {
        if (window.__TAURI__ && window.__TAURI__.window) {
          window.__TAURI__.window.getCurrentWindow().toggleMaximize();
        }
      });
    }
    els.closeBtn.addEventListener("click", function () {
      setOverlayOpen(false);
    });

    els.settingsToggleBtn.addEventListener("click", function () {
      state.recentExpanded = false;
      state.settingsOpen = !state.settingsOpen;
      render();
    });

    els.settingsCloseBtn.addEventListener("click", function () {
      state.settingsOpen = false;
      renderSettings();
    });

    els.settingsBackdrop.addEventListener("click", function (event) {
      if (event.target === els.settingsBackdrop) {
        state.settingsOpen = false;
        renderSettings();
      }
    });

    els.recentToggleBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      state.settingsOpen = false;
      state.recentExpanded = !state.recentExpanded;
      render();
    });

    els.recentCloseBtn.addEventListener("click", function () {
      state.recentExpanded = false;
      renderRecent();
    });

    els.recentClearBtn.addEventListener("click", function () {
      state.recentCommands = [];
      saveRecent();
      renderRecent();
    });

    els.recentPopover.addEventListener("click", function (event) {
      if (event.target === els.recentPopover) {
        state.recentExpanded = false;
        renderRecent();
      }
    });

    document.addEventListener("keydown", function (event) {
      // Alt + Space toggles overlay globally
      if (event.altKey && (event.code === "Space" || event.key === " ")) {
        event.preventDefault();
        toggleOverlay();
        return;
      }

      if (!state.isOpen) {
        return;
      }

      var target = event.target;
      var isFilterInput =
        target instanceof HTMLInputElement &&
        target.classList.contains("row-filter__input");
      var isTextField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target && target.isContentEditable);

      if (event.key === "Escape") {
        event.preventDefault();
        if (window.Checklists && window.Checklists.isOpen()) {
          window.Checklists.close();
          return;
        }
        if (state.settingsOpen) {
          state.settingsOpen = false;
          renderSettings();
          return;
        }
        if (state.recentExpanded) {
          state.recentExpanded = false;
          renderRecent();
          return;
        }
        if (isFilterInput && target.value.length > 0) {
          var filterDepth = Number(target.dataset.filterDepth);
          state.filters[filterDepth] = "";
          target.value = "";
          render();
          return;
        }
        stepBack();
        return;
      }

      // Never intercept navigation/execution keys while modals are open or user is typing
      if (
        (window.Checklists && window.Checklists.isOpen()) ||
        state.settingsOpen ||
        state.recentExpanded ||
        (isTextField && !isFilterInput)
      ) {
        return;
      }

      // Arrow-key navigation inside the active Columns panel
      if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        var navDepth = getActiveRowDepth();
        var navItems = getFilteredItems(navDepth);
        var activeButtons = els.finderStack.querySelectorAll('.stack-panel[data-depth-back="0"] .word-option, .stack-panel.is-root-only .word-option');

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (navItems.length > 0) {
            event.preventDefault();
            var delta = event.key === "ArrowDown" ? 1 : -1;
            if (state.focusedIndex < 0) {
              state.focusedIndex = delta > 0 ? 0 : navItems.length - 1;
            } else {
              state.focusedIndex = (state.focusedIndex + delta + navItems.length) % navItems.length;
            }
            Array.prototype.forEach.call(activeButtons, function (btn, idx) {
              var isFocused = idx === state.focusedIndex;
              btn.classList.toggle("is-focused", isFocused);
              if (isFocused) {
                btn.scrollIntoView({ block: "nearest" });
              }
            });
          }
          return;
        }

        if (event.key === "ArrowLeft" && !isFilterInput) {
          event.preventDefault();
          stepBack();
          return;
        }

        if (event.key === "ArrowRight" && !isFilterInput && state.focusedIndex >= 0 && navItems[state.focusedIndex]) {
          event.preventDefault();
          selectBlock(navDepth, navItems[state.focusedIndex]);
          return;
        }
      }

      if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        var isButton = target instanceof HTMLButtonElement;
        if (!isButton && state.focusedIndex >= 0) {
          var enterDepth = getActiveRowDepth();
          var enterItems = getFilteredItems(enterDepth);
          if (enterItems[state.focusedIndex]) {
            event.preventDefault();
            selectBlock(enterDepth, enterItems[state.focusedIndex]);
            return;
          }
        }
        if (!isButton && getCurrentExecutable()) {
          event.preventDefault();
          executeCurrent();
        }
        return;
      }

      // Quick-select 1-9 in active row when not typing in a filter input
      if (
        !isFilterInput &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        /^[1-9]$/.test(event.key)
      ) {
        var activeDepth = getActiveRowDepth();
        var visible = getFilteredItems(activeDepth);
        var idx = Number(event.key) - 1;
        if (visible[idx]) {
          event.preventDefault();
          selectBlock(activeDepth, visible[idx]);
        }
      }
    });
  }

  function updateGreeting() {
    var el = document.getElementById("hud-greeting");
    if (!el) {
      return;
    }
    var now = new Date();
    var hour = now.getHours();
    var greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    var dateStr = now.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
    var timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    el.textContent = greeting + "  ·  " + dateStr + "  ·  " + timeStr;
  }

  if (getTauriInvoke()) {
    document.documentElement.classList.add("is-desktop");
  }
  updateGreeting();
  window.setInterval(updateGreeting, 30000);
  ["pointermove", "pointerdown", "keydown", "wheel"].forEach(function (evtName) {
    document.addEventListener(evtName, resetIdleNudge, { passive: true });
  });
  bindEvents();
  render();
  if (window.SettingsStore && typeof window.SettingsStore.initDesktop === "function") {
    window.SettingsStore.initDesktop(render);
  }
})();
