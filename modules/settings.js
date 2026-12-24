/**
 * Command Overlay — Settings & Config Modal Module
 * Three clear tabs: Appearance, Commands, and Folders (OS folders hidden by default).
 */
(function () {
  "use strict";

  var DEFAULT_HIDDEN_IDS = ["files-windows", "files-program-files", "files-appdata"];

  var DEFAULTS = {
    theme: "midnight",
    textSize: "normal",
    reduceMotion: false,
    folderSource: "local",
    wallpaperData: "",
    wallpaperDim: 0.65,
    hiddenIds: DEFAULT_HIDDEN_IDS.slice(),
    customFolders: [],
    customApps: [],
    customWebsites: [],
    listPaths: {},
    lastListFolder: ""
  };

  var settings = cloneDefaults();
  var installedApps = [];
  var appIcons = {};
  var windowsWallpapers = [];
  var oneDriveInfo = { available: false, path: "" };
  var activeTabId = "appearance";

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

  function isDesktop() {
    return Boolean(getTauriInvoke());
  }

  function initDesktop(onLoaded) {
    var invoke = getTauriInvoke();
    if (!invoke) {
      return;
    }

    var configTask = invoke("load_config")
      .then(function (raw) {
        if (raw && String(raw).trim()) {
          try {
            applyConfigObject(JSON.parse(String(raw)));
          } catch (_err) {
            // Keep defaults if saved file is malformed
          }
        }
      })
      .catch(function () {
        // Keep defaults on read error
      });

    var appsTask = invoke("scan_installed_apps")
      .then(function (list) {
        installedApps = Array.isArray(list) ? list : [];
      })
      .catch(function () {
        installedApps = [];
      });

    var oneDriveTask = invoke("detect_onedrive")
      .then(function (info) {
        if (info && info.available && info.path) {
          oneDriveInfo = { available: true, path: String(info.path) };
        }
      })
      .catch(function () {
        oneDriveInfo = { available: false, path: "" };
      });

    var wallTask = invoke("list_windows_wallpapers")
      .then(function (list) {
        windowsWallpapers = Array.isArray(list) ? list : [];
      })
      .catch(function () {
        windowsWallpapers = [];
      });

    Promise.all([configTask, appsTask, oneDriveTask, wallTask]).then(function () {
      if (typeof onLoaded === "function") {
        onLoaded();
      }
      if (installedApps.length > 0) {
        var paths = installedApps.map(function (entry) { return entry.path; }).filter(Boolean);
        invoke("get_app_icons", { paths: paths })
          .then(function (map) {
            if (!map || typeof map !== "object") {
              return;
            }
            installedApps.forEach(function (entry) {
              var dataUrl = map[entry.path];
              if (dataUrl) {
                appIcons[entry.path] = dataUrl;
                appIcons[(entry.label || "").toLowerCase()] = dataUrl;
              }
            });
            if (typeof onLoaded === "function") {
              onLoaded();
            }
          })
          .catch(function () {});
      }
    });
  }

  function getAppIcon(node) {
    if (!node) {
      return "";
    }
    if (node.command && appIcons[node.command]) {
      return appIcons[node.command];
    }
    var lower = (node.label || "").toLowerCase();
    if (lower && appIcons[lower]) {
      return appIcons[lower];
    }
    if (lower === "chrome" && appIcons["google chrome"]) {
      return appIcons["google chrome"];
    }
    return "";
  }

  function getInstalledAppNodes() {
    return installedApps.map(function (entry) {
      return {
        id: entry.id,
        label: entry.label,
        phrase: "called " + entry.label,
        icon: "◈",
        isInstalled: true,
        command: entry.path
      };
    });
  }

  function cloneDefaults() {
    return {
      theme: DEFAULTS.theme,
      textSize: DEFAULTS.textSize,
      reduceMotion: DEFAULTS.reduceMotion,
      folderSource: DEFAULTS.folderSource,
      wallpaperData: "",
      wallpaperDim: DEFAULTS.wallpaperDim,
      hiddenIds: DEFAULT_HIDDEN_IDS.slice(),
      customFolders: [],
      customApps: [],
      customWebsites: [],
      listPaths: {},
      lastListFolder: ""
    };
  }

  function applyConfigObject(parsed) {
    if (!parsed || typeof parsed !== "object") {
      return false;
    }
    settings = {
      theme: parsed.theme || DEFAULTS.theme,
      textSize: parsed.textSize || DEFAULTS.textSize,
      reduceMotion: Boolean(parsed.reduceMotion),
      folderSource: parsed.folderSource === "onedrive" ? "onedrive" : "local",
      wallpaperData: typeof parsed.wallpaperData === "string" ? parsed.wallpaperData : "",
      wallpaperDim: typeof parsed.wallpaperDim === "number" ? parsed.wallpaperDim : DEFAULTS.wallpaperDim,
      hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds : DEFAULT_HIDDEN_IDS.slice(),
      customFolders: Array.isArray(parsed.customFolders) ? parsed.customFolders : [],
      customApps: Array.isArray(parsed.customApps) ? parsed.customApps : [],
      customWebsites: Array.isArray(parsed.customWebsites) ? parsed.customWebsites : [],
      listPaths: parsed.listPaths && typeof parsed.listPaths === "object" ? parsed.listPaths : {},
      lastListFolder: typeof parsed.lastListFolder === "string" ? parsed.lastListFolder : ""
    };
    apply();
    return true;
  }

  function getListMeta() {
    return {
      listPaths: settings.listPaths || {},
      lastListFolder: settings.lastListFolder || ""
    };
  }

  function clearListPath(listKey) {
    if (settings.listPaths && settings.listPaths[listKey]) {
      delete settings.listPaths[listKey];
      save();
    }
  }

  function setListPath(listKey, fullPath) {
    if (!settings.listPaths || typeof settings.listPaths !== "object") {
      settings.listPaths = {};
    }
    var clean = (fullPath || "").trim();
    if (!clean) {
      return;
    }
    settings.listPaths[listKey] = clean;
    var sepIdx = Math.max(clean.lastIndexOf("\\"), clean.lastIndexOf("/"));
    if (sepIdx > 0) {
      settings.lastListFolder = clean.slice(0, sepIdx);
    }
    save();
  }

  function getFolderSource() {
    return settings.folderSource === "onedrive" && oneDriveInfo.available ? "onedrive" : "local";
  }

  function getOneDrivePath() {
    return oneDriveInfo.available ? oneDriveInfo.path : "";
  }

  function exportConfigFile() {
    var blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = "config.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 500);
  }

  function importConfigFile(file, container, tree, onChange) {
    if (!file) {
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || "{}"));
        if (applyConfigObject(parsed)) {
          if (typeof onChange === "function") {
            onChange();
          }
          renderDrawer(container, tree, onChange);
        }
      } catch (_err) {
        // Invalid JSON file ignored silently
      }
    };
    reader.readAsText(file);
  }

  function save() {
    var invoke = getTauriInvoke();
    if (invoke) {
      invoke("save_config", { contents: JSON.stringify(settings, null, 2) }).catch(function () {
        // Ignore write error; user can still use Export config.json
      });
    }
  }

  function apply() {
    var root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.textSize = settings.textSize;
    root.dataset.reduceMotion = settings.reduceMotion ? "true" : "false";

    var layer = document.getElementById("wallpaper-layer");
    var img = document.getElementById("wallpaper-img");
    var scrim = document.getElementById("wallpaper-scrim");

    if (settings.wallpaperData) {
      root.dataset.hasWallpaper = "true";
      if (layer && img && scrim) {
        layer.hidden = false;
        if (img.getAttribute("src") !== settings.wallpaperData) {
          img.setAttribute("src", settings.wallpaperData);
        }
        var dim = typeof settings.wallpaperDim === "number" ? settings.wallpaperDim : 0.65;
        scrim.style.opacity = String(dim);
      }
    } else {
      delete root.dataset.hasWallpaper;
      if (layer && img) {
        layer.hidden = true;
        img.removeAttribute("src");
      }
    }
  }

  function isHidden(id) {
    return settings.hiddenIds.indexOf(id) !== -1;
  }

  function setHidden(id, hidden) {
    var idx = settings.hiddenIds.indexOf(id);
    if (hidden && idx === -1) {
      settings.hiddenIds.push(id);
    } else if (!hidden && idx !== -1) {
      settings.hiddenIds.splice(idx, 1);
    }
    save();
  }

  function resetAll(onChange) {
    settings = cloneDefaults();
    save();
    apply();
    if (typeof onChange === "function") {
      onChange();
    }
  }

  function countEnabledRoots(tree) {
    return tree.filter(function (node) {
      return !isHidden(node.id);
    }).length;
  }

  function renderAppearancePane(pane, container, tree, onChange) {
    var themeSection = document.createElement("div");
    themeSection.className = "settings-section";

    var themeTitle = document.createElement("h3");
    themeTitle.className = "settings-section__title";
    themeTitle.textContent = "Theme";
    themeSection.appendChild(themeTitle);

    var themeGrid = document.createElement("div");
    themeGrid.className = "settings-pill-grid";
    [
      { id: "midnight", label: "Midnight" },
      { id: "ocean", label: "Ocean" },
      { id: "slate", label: "Slate" },
      { id: "light", label: "Light" }
    ].forEach(function (preset) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "settings-pill" + (settings.theme === preset.id ? " is-active" : "");
      btn.textContent = preset.label;
      btn.addEventListener("click", function () {
        settings.theme = preset.id;
        save();
        apply();
        renderDrawer(container, tree, onChange);
      });
      themeGrid.appendChild(btn);
    });
    themeSection.appendChild(themeGrid);
    pane.appendChild(themeSection);

    var sizeSection = document.createElement("div");
    sizeSection.className = "settings-section";

    var sizeTitle = document.createElement("h3");
    sizeTitle.className = "settings-section__title";
    sizeTitle.textContent = "Text Size";
    sizeSection.appendChild(sizeTitle);

    var sizeGrid = document.createElement("div");
    sizeGrid.className = "settings-pill-grid";
    [
      { id: "normal", label: "Normal" },
      { id: "large", label: "Large" },
      { id: "xlarge", label: "Extra Large" }
    ].forEach(function (opt) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "settings-pill" + (settings.textSize === opt.id ? " is-active" : "");
      btn.textContent = opt.label;
      btn.addEventListener("click", function () {
        settings.textSize = opt.id;
        save();
        apply();
        renderDrawer(container, tree, onChange);
      });
      sizeGrid.appendChild(btn);
    });
    sizeSection.appendChild(sizeGrid);
    pane.appendChild(sizeSection);

    var motionSection = document.createElement("div");
    motionSection.className = "settings-section";

    var motionLabel = document.createElement("label");
    motionLabel.className = "settings-check-row";
    var motionBox = document.createElement("input");
    motionBox.type = "checkbox";
    motionBox.className = "settings-checkbox";
    motionBox.checked = !settings.reduceMotion;
    motionBox.addEventListener("change", function () {
      settings.reduceMotion = !motionBox.checked;
      save();
      apply();
    });
    var motionText = document.createElement("span");
    motionText.textContent = "Smooth animations & Go pulse";
    motionLabel.appendChild(motionBox);
    motionLabel.appendChild(motionText);
    motionSection.appendChild(motionLabel);
    pane.appendChild(motionSection);

    // 4. Personal Wallpaper
    var wallSection = document.createElement("div");
    wallSection.className = "settings-section";

    var wallTitle = document.createElement("h3");
    wallTitle.className = "settings-section__title";
    wallTitle.textContent = "Home Screen Wallpaper";
    wallSection.appendChild(wallTitle);

    var wallRow = document.createElement("div");
    wallRow.className = "settings-pill-grid";

    var wallInput = document.createElement("input");
    wallInput.type = "file";
    wallInput.accept = "image/*";
    wallInput.className = "settings-file-hidden";
    wallInput.addEventListener("change", function () {
      var file = wallInput.files && wallInput.files[0];
      if (!file) {
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        settings.wallpaperData = String(reader.result || "");
        save();
        apply();
        renderDrawer(container, tree, onChange);
      };
      reader.readAsDataURL(file);
      wallInput.value = "";
    });

    var chooseWallBtn = document.createElement("button");
    chooseWallBtn.type = "button";
    chooseWallBtn.className = "hud-btn hud-btn--ghost";
    chooseWallBtn.textContent = settings.wallpaperData ? "Change Image…" : "Choose Image…";
    chooseWallBtn.addEventListener("click", function () {
      wallInput.click();
    });

    wallRow.appendChild(wallInput);
    wallRow.appendChild(chooseWallBtn);

    var invoke = getTauriInvoke();
    if (invoke) {
      var desktopWallBtn = document.createElement("button");
      desktopWallBtn.type = "button";
      desktopWallBtn.className = "hud-btn hud-btn--ghost";
      desktopWallBtn.textContent = "Use My Desktop Wallpaper";
      desktopWallBtn.addEventListener("click", function () {
        invoke("read_image_data_url", { path: "__DESKTOP__" })
          .then(function (dataUrl) {
            settings.wallpaperData = String(dataUrl || "");
            save();
            apply();
            renderDrawer(container, tree, onChange);
          })
          .catch(function () {});
      });
      wallRow.appendChild(desktopWallBtn);
    }

    if (settings.wallpaperData) {
      var removeWallBtn = document.createElement("button");
      removeWallBtn.type = "button";
      removeWallBtn.className = "hud-btn hud-btn--ghost";
      removeWallBtn.textContent = "Remove Wallpaper";
      removeWallBtn.addEventListener("click", function () {
        settings.wallpaperData = "";
        save();
        apply();
        renderDrawer(container, tree, onChange);
      });
      wallRow.appendChild(removeWallBtn);
    }

    wallSection.appendChild(wallRow);

    if (invoke && windowsWallpapers.length > 0) {
      var gallery = document.createElement("div");
      gallery.className = "wallpaper-gallery";
      windowsWallpapers.slice(0, 8).forEach(function (wp) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "settings-pill";
        btn.textContent = wp.label;
        btn.title = wp.path;
        btn.addEventListener("click", function () {
          invoke("read_image_data_url", { path: wp.path })
            .then(function (dataUrl) {
              settings.wallpaperData = String(dataUrl || "");
              save();
              apply();
              renderDrawer(container, tree, onChange);
            })
            .catch(function () {});
        });
        gallery.appendChild(btn);
      });
      wallSection.appendChild(gallery);
    }

    if (settings.wallpaperData) {
      var dimLabel = document.createElement("label");
      dimLabel.className = "settings-slider-row";

      var dimText = document.createElement("span");
      dimText.textContent = "Readability tint (" + Math.round(settings.wallpaperDim * 100) + "%)";

      var dimSlider = document.createElement("input");
      dimSlider.type = "range";
      dimSlider.min = "0.2";
      dimSlider.max = "0.9";
      dimSlider.step = "0.05";
      dimSlider.value = String(settings.wallpaperDim);
      dimSlider.className = "settings-slider";
      dimSlider.addEventListener("input", function () {
        settings.wallpaperDim = Number(dimSlider.value);
        dimText.textContent = "Readability tint (" + Math.round(settings.wallpaperDim * 100) + "%)";
        apply();
      });
      dimSlider.addEventListener("change", save);

      dimLabel.appendChild(dimText);
      dimLabel.appendChild(dimSlider);
      wallSection.appendChild(dimLabel);
    }

    pane.appendChild(wallSection);
  }

  function renderCommandsPane(pane, tree, onChange) {
    var hint = document.createElement("p");
    hint.className = "settings-section__hint";
    hint.textContent = "Choose which categories and sub-menus appear on the Home screen.";
    pane.appendChild(hint);

    var grid = document.createElement("div");
    grid.className = "settings-commands-grid";

    tree.forEach(function (rootNode) {
      var group = document.createElement("details");
      group.className = "settings-group";
      group.open = true;

      var summary = document.createElement("summary");
      summary.className = "settings-group__summary";

      var rootLabel = document.createElement("label");
      rootLabel.className = "settings-check-row";
      rootLabel.addEventListener("click", function (event) {
        event.stopPropagation();
      });

      var rootCheck = document.createElement("input");
      rootCheck.type = "checkbox";
      rootCheck.className = "settings-checkbox";
      rootCheck.checked = !isHidden(rootNode.id);
      rootCheck.addEventListener("change", function () {
        if (!rootCheck.checked && countEnabledRoots(tree) <= 1) {
          rootCheck.checked = true;
          return;
        }
        setHidden(rootNode.id, !rootCheck.checked);
        if (typeof onChange === "function") {
          onChange();
        }
      });

      var rootText = document.createElement("span");
      rootText.className = "settings-group__label";
      if (rootNode.icon && window.Icons) {
        rootText.appendChild(window.Icons.createEl(rootNode.icon, "settings-item-icon"));
      }
      rootText.appendChild(document.createTextNode(rootNode.label));

      rootLabel.appendChild(rootCheck);
      rootLabel.appendChild(rootText);
      summary.appendChild(rootLabel);

      var subNodes = (rootNode.children || []).filter(function (child) {
        return !child.defaultHidden;
      });
      if (subNodes.length > 0 && rootNode.id !== "files") {
        var chevron = document.createElement("span");
        chevron.className = "settings-group__chevron";
        chevron.setAttribute("aria-hidden", "true");
        chevron.textContent = "▸";
        summary.appendChild(chevron);
      }

      group.appendChild(summary);

      if (subNodes.length > 0 && rootNode.id !== "files") {
        var subList = document.createElement("div");
        subList.className = "settings-sublist";

        subNodes.forEach(function (subNode) {
          var subLabel = document.createElement("label");
          subLabel.className = "settings-check-row settings-check-row--sub";

          var subCheck = document.createElement("input");
          subCheck.type = "checkbox";
          subCheck.className = "settings-checkbox";
          subCheck.checked = !isHidden(subNode.id);
          subCheck.addEventListener("change", function () {
            setHidden(subNode.id, !subCheck.checked);
            if (typeof onChange === "function") {
              onChange();
            }
          });

          var subText = document.createElement("span");
          subText.className = "settings-item-text";
          if (subNode.icon && window.Icons) {
            subText.appendChild(window.Icons.createEl(subNode.icon, "settings-item-icon"));
          }
          subText.appendChild(document.createTextNode(subNode.label));

          subLabel.appendChild(subCheck);
          subLabel.appendChild(subText);
          subList.appendChild(subLabel);
        });

        group.appendChild(subList);
      }

      grid.appendChild(group);
    });

    pane.appendChild(grid);
  }

  function buildCustomFolderNode(entry) {
    return {
      id: entry.id,
      label: entry.label,
      phrase: entry.label + ",",
      question: "Which file or folder inside " + entry.label + "?",
      icon: "📁",
      fsPath: entry.path,
      isCustom: true,
      children: [
        {
          id: entry.id + "-open",
          label: "Open Folder",
          phrase: "and open this folder",
          icon: "📁",
          command: 'explorer "' + entry.path + '"'
        },
        {
          id: entry.id + "-copy",
          label: "Copy Location",
          phrase: "and copy its location",
          icon: "⧉",
          command: 'clipboard.write "' + entry.path + '"'
        }
      ]
    };
  }

  function getCustomFolderNodes() {
    return settings.customFolders.map(buildCustomFolderNode);
  }

  function addCustomFolder(label, path) {
    var cleanLabel = (label || "").trim();
    var cleanPath = (path || "").trim();
    if (!cleanLabel) {
      return false;
    }
    var finalPath = cleanPath || ("~/" + cleanLabel);
    settings.customFolders.push({
      id: "custom-folder-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      label: cleanLabel,
      path: finalPath
    });
    save();
    return true;
  }

  function removeCustomFolder(id) {
    settings.customFolders = settings.customFolders.filter(function (entry) {
      return entry.id !== id;
    });
    settings.hiddenIds = settings.hiddenIds.filter(function (hid) {
      return hid !== id;
    });
    save();
  }

  function getCustomAppNodes() {
    return settings.customApps.map(function (entry) {
      return {
        id: entry.id,
        label: entry.label,
        phrase: "called " + entry.label,
        icon: "◈",
        isCustom: true,
        command: entry.command
      };
    });
  }

  function getCustomWebsiteNodes() {
    return settings.customWebsites.map(function (entry) {
      return {
        id: entry.id,
        label: entry.label,
        phrase: "called " + entry.label,
        icon: "↗",
        isCustom: true,
        command: "open-url " + entry.url
      };
    });
  }

  function addCustomApp(label, command) {
    var cleanLabel = (label || "").trim();
    var cleanCmd = (command || "").trim();
    if (!cleanLabel) {
      return false;
    }
    settings.customApps.push({
      id: "custom-app-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      label: cleanLabel,
      command: cleanCmd || ('launch --app "' + cleanLabel + '"')
    });
    save();
    return true;
  }

  function removeCustomApp(id) {
    settings.customApps = settings.customApps.filter(function (e) { return e.id !== id; });
    settings.hiddenIds = settings.hiddenIds.filter(function (hid) { return hid !== id; });
    save();
  }

  function addCustomWebsite(label, url) {
    var cleanLabel = (label || "").trim();
    var cleanUrl = (url || "").trim();
    if (!cleanLabel) {
      return false;
    }
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = "https://" + cleanUrl;
    }
    settings.customWebsites.push({
      id: "custom-site-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      label: cleanLabel,
      url: cleanUrl || "https://www.google.com"
    });
    save();
    return true;
  }

  function removeCustomWebsite(id) {
    settings.customWebsites = settings.customWebsites.filter(function (e) { return e.id !== id; });
    settings.hiddenIds = settings.hiddenIds.filter(function (hid) { return hid !== id; });
    save();
  }

  function findSubNode(tree, rootId, childId) {
    for (var i = 0; i < tree.length; i += 1) {
      if (tree[i].id === rootId && Array.isArray(tree[i].children)) {
        for (var j = 0; j < tree[i].children.length; j += 1) {
          if (tree[i].children[j].id === childId) {
            return tree[i].children[j];
          }
        }
      }
    }
    return null;
  }

  function renderSimpleCollectionPane(pane, container, tree, opts, onChange) {
    var section = document.createElement("div");
    section.className = "settings-section";

    var title = document.createElement("h3");
    title.className = "settings-section__title";
    title.textContent = opts.title;
    section.appendChild(title);

    var hint = document.createElement("p");
    hint.className = "settings-section__hint";
    hint.textContent = opts.hint;
    section.appendChild(hint);

    var grid = document.createElement("div");
    grid.className = "settings-subgrid";

    var searchInput = null;
    if ((opts.builtInItems || []).length + (opts.customItems || []).length > 10) {
      searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className = "settings-input";
      searchInput.placeholder = "Search " + opts.title.toLowerCase() + "…";
      searchInput.setAttribute("aria-label", "Search " + opts.title.toLowerCase());
      section.appendChild(searchInput);
    }

    function populateCollectionGrid(query) {
      var q = (query || "").trim().toLowerCase();
      grid.innerHTML = "";

      (opts.builtInItems || []).forEach(function (item) {
        if (!q || (item.label || "").toLowerCase().indexOf(q) !== -1) {
          grid.appendChild(buildFolderToggleCard(item, false, onChange, Boolean(opts.showAppIcons)));
        }
      });

      (opts.customItems || []).forEach(function (entry) {
        if (q && (entry.label || "").toLowerCase().indexOf(q) === -1) {
          return;
        }
        var card = document.createElement("div");
        card.className = "settings-subcard settings-subcard--custom";

        var label = document.createElement("label");
        label.className = "settings-check-row";

        var check = document.createElement("input");
        check.type = "checkbox";
        check.className = "settings-checkbox";
        check.checked = !isHidden(entry.id);
        check.addEventListener("change", function () {
          setHidden(entry.id, !check.checked);
          if (typeof onChange === "function") {
            onChange();
          }
        });

        var text = document.createElement("span");
        text.className = "settings-item-text";
        if (window.Icons) {
          text.appendChild(window.Icons.createEl(opts.icon, "settings-item-icon"));
        }
        text.appendChild(document.createTextNode(entry.label));
        text.title = entry.command || entry.url || "";

        label.appendChild(check);
        label.appendChild(text);

        var removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "settings-card-remove";
        removeBtn.title = "Remove " + entry.label;
        removeBtn.setAttribute("aria-label", "Remove " + entry.label);
        removeBtn.textContent = "✕";
        removeBtn.addEventListener("click", function () {
          opts.onRemove(entry.id);
          if (typeof onChange === "function") {
            onChange();
          }
          renderDrawer(container, tree, onChange);
        });

        card.appendChild(label);
        card.appendChild(removeBtn);
        grid.appendChild(card);
      });
    }

    if (searchInput) {
      searchInput.addEventListener("input", function () {
        populateCollectionGrid(searchInput.value);
      });
    }

    populateCollectionGrid("");
    section.appendChild(grid);

    var form = document.createElement("form");
    form.className = "settings-add-folder";

    var nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "settings-input";
    nameInput.placeholder = opts.namePlaceholder;
    nameInput.setAttribute("aria-label", opts.namePlaceholder);

    var valueInput = document.createElement("input");
    valueInput.type = "text";
    valueInput.className = "settings-input";
    valueInput.placeholder = opts.valuePlaceholder;
    valueInput.setAttribute("aria-label", opts.valuePlaceholder);

    var addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "hud-btn hud-btn--ghost settings-add-btn";
    addBtn.textContent = opts.addLabel;

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (opts.onAdd(nameInput.value, valueInput.value)) {
        if (typeof onChange === "function") {
          onChange();
        }
        renderDrawer(container, tree, onChange);
      }
    });

    form.appendChild(nameInput);
    form.appendChild(valueInput);
    form.appendChild(addBtn);
    section.appendChild(form);

    pane.appendChild(section);
  }

  function renderFoldersPane(pane, container, tree, onChange) {
    var filesNode = null;
    for (var i = 0; i < tree.length; i += 1) {
      if (tree[i].id === "files") {
        filesNode = tree[i];
        break;
      }
    }
    if (!filesNode || !Array.isArray(filesNode.children)) {
      return;
    }

    var personal = filesNode.children.filter(function (f) { return !f.defaultHidden; });
    var system = filesNode.children.filter(function (f) { return Boolean(f.defaultHidden); });

    // Folder source selector (shown when OneDrive is detected on Windows)
    if (oneDriveInfo.available) {
      var sourceSection = document.createElement("div");
      sourceSection.className = "settings-section";

      var sourceTitle = document.createElement("h3");
      sourceTitle.className = "settings-section__title";
      sourceTitle.textContent = "Default Location for Documents & Pictures";
      sourceSection.appendChild(sourceTitle);

      var sourceHint = document.createElement("p");
      sourceHint.className = "settings-section__hint";
      sourceHint.textContent = "OneDrive detected at " + oneDriveInfo.path;
      sourceSection.appendChild(sourceHint);

      var sourceGrid = document.createElement("div");
      sourceGrid.className = "settings-pill-grid";
      [
        { id: "local", label: "This PC" },
        { id: "onedrive", label: "OneDrive" }
      ].forEach(function (opt) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "settings-pill" + (settings.folderSource === opt.id ? " is-active" : "");
        btn.textContent = opt.label;
        btn.addEventListener("click", function () {
          settings.folderSource = opt.id;
          save();
          if (typeof onChange === "function") {
            onChange();
          }
          renderDrawer(container, tree, onChange);
        });
        sourceGrid.appendChild(btn);
      });
      sourceSection.appendChild(sourceGrid);
      pane.appendChild(sourceSection);
    }

    // Personal Folders
    var personalSection = document.createElement("div");
    personalSection.className = "settings-section";

    var pTitle = document.createElement("h3");
    pTitle.className = "settings-section__title";
    pTitle.textContent = "Personal Folders";
    personalSection.appendChild(pTitle);

    var pGrid = document.createElement("div");
    pGrid.className = "settings-subgrid";
    personal.forEach(function (folder) {
      pGrid.appendChild(buildFolderToggleCard(folder, false, onChange));
    });
    settings.customFolders.forEach(function (entry) {
      pGrid.appendChild(buildCustomFolderCard(entry, container, tree, onChange));
    });
    personalSection.appendChild(pGrid);

    // Add Custom Folder Form
    var addForm = document.createElement("form");
    addForm.className = "settings-add-folder";

    var folderPicker = document.createElement("input");
    folderPicker.type = "file";
    folderPicker.className = "settings-file-hidden";
    folderPicker.setAttribute("webkitdirectory", "");
    folderPicker.setAttribute("directory", "");

    var nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "settings-input";
    nameInput.placeholder = "Folder name (e.g. Recipes)";
    nameInput.setAttribute("aria-label", "Folder name");

    var pathInput = document.createElement("input");
    pathInput.type = "text";
    pathInput.className = "settings-input";
    pathInput.placeholder = "Location (e.g. C:/Users/You/Recipes)";
    pathInput.setAttribute("aria-label", "Folder location");

    function applyPickedFolder(folderName) {
      if (!folderName) {
        return;
      }
      nameInput.value = folderName;
      if (!pathInput.value.trim()) {
        pathInput.value = "~/" + folderName;
      }
    }

    var browseBtn = document.createElement("button");
    browseBtn.type = "button";
    browseBtn.className = "hud-btn hud-btn--ghost settings-add-btn";
    browseBtn.textContent = "Browse…";
    browseBtn.title = "Choose a folder from your computer";
    browseBtn.addEventListener("click", function () {
      var invoke = getTauriInvoke();
      if (invoke) {
        invoke("pick_folder")
          .then(function (fullPath) {
            if (fullPath) {
              var parts = String(fullPath).split(/[\\/]+/).filter(Boolean);
              var folderName = parts[parts.length - 1] || String(fullPath);
              nameInput.value = folderName;
              pathInput.value = String(fullPath);
            }
          })
          .catch(function () {
            folderPicker.click();
          });
        return;
      }
      if (typeof window.showDirectoryPicker === "function") {
        window.showDirectoryPicker({ mode: "read" })
          .then(function (dirHandle) {
            if (dirHandle && dirHandle.name) {
              applyPickedFolder(dirHandle.name);
            }
          })
          .catch(function (err) {
            // User cancelled dialog — ignore AbortError; fall back otherwise
            if (err && err.name !== "AbortError") {
              folderPicker.click();
            }
          });
        return;
      }
      folderPicker.click();
    });

    folderPicker.addEventListener("change", function () {
      var files = folderPicker.files;
      if (files && files.length > 0 && files[0].webkitRelativePath) {
        var topFolder = files[0].webkitRelativePath.split("/")[0];
        applyPickedFolder(topFolder);
      }
      folderPicker.value = "";
    });

    var addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "hud-btn hud-btn--ghost settings-add-btn";
    addBtn.textContent = "+ Add Folder";

    addForm.addEventListener("submit", function (event) {
      event.preventDefault();
      if (addCustomFolder(nameInput.value, pathInput.value)) {
        if (typeof onChange === "function") {
          onChange();
        }
        renderDrawer(container, tree, onChange);
      }
    });

    addForm.appendChild(folderPicker);
    addForm.appendChild(nameInput);
    addForm.appendChild(pathInput);
    addForm.appendChild(browseBtn);
    addForm.appendChild(addBtn);
    personalSection.appendChild(addForm);
    pane.appendChild(personalSection);

    // Operating System Folders (Hidden by default)
    var sysSection = document.createElement("div");
    sysSection.className = "settings-section";

    var sTitle = document.createElement("h3");
    sTitle.className = "settings-section__title";
    sTitle.textContent = "System Folders (Recommended: Hidden)";
    sysSection.appendChild(sTitle);

    var sHint = document.createElement("p");
    sHint.className = "settings-section__hint";
    sHint.textContent = "Operating system folders are kept hidden by default so everyday users cannot accidentally change important Windows files.";
    sysSection.appendChild(sHint);

    var sGrid = document.createElement("div");
    sGrid.className = "settings-subgrid";
    system.forEach(function (folder) {
      sGrid.appendChild(buildFolderToggleCard(folder, true, onChange));
    });
    sysSection.appendChild(sGrid);
    pane.appendChild(sysSection);
  }

  function buildCustomFolderCard(entry, container, tree, onChange) {
    var card = document.createElement("div");
    card.className = "settings-subcard settings-subcard--custom";

    var label = document.createElement("label");
    label.className = "settings-check-row";

    var check = document.createElement("input");
    check.type = "checkbox";
    check.className = "settings-checkbox";
    check.checked = !isHidden(entry.id);
    check.addEventListener("change", function () {
      setHidden(entry.id, !check.checked);
      if (typeof onChange === "function") {
        onChange();
      }
    });

    var text = document.createElement("span");
    text.className = "settings-item-text";
    if (window.Icons) {
      text.appendChild(window.Icons.createEl("folder", "settings-item-icon"));
    }
    text.appendChild(document.createTextNode(entry.label));
    text.title = entry.path;

    label.appendChild(check);
    label.appendChild(text);

    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "settings-card-remove";
    removeBtn.title = "Remove " + entry.label;
    removeBtn.setAttribute("aria-label", "Remove " + entry.label);
    removeBtn.textContent = "✕";
    removeBtn.addEventListener("click", function () {
      removeCustomFolder(entry.id);
      if (typeof onChange === "function") {
        onChange();
      }
      renderDrawer(container, tree, onChange);
    });

    card.appendChild(label);
    card.appendChild(removeBtn);
    return card;
  }

  function buildFolderToggleCard(folder, isSystem, onChange, showAppIcons) {
    var card = document.createElement("label");
    card.className = "settings-subcard" + (isSystem ? " settings-subcard--system" : "");

    var check = document.createElement("input");
    check.type = "checkbox";
    check.className = "settings-checkbox";
    check.checked = !isHidden(folder.id);
    check.addEventListener("change", function () {
      setHidden(folder.id, !check.checked);
      if (typeof onChange === "function") {
        onChange();
      }
    });

    var text = document.createElement("span");
    text.className = "settings-item-text";
    var appIconUrl = showAppIcons ? getAppIcon(folder) : "";
    if (appIconUrl) {
      var img = document.createElement("img");
      img.className = "settings-item-icon--img";
      img.src = appIconUrl;
      img.alt = "";
      img.setAttribute("aria-hidden", "true");
      text.appendChild(img);
    } else if (folder.icon && window.Icons) {
      text.appendChild(window.Icons.createEl(folder.icon, "settings-item-icon"));
    }
    text.appendChild(document.createTextNode(folder.label));

    card.appendChild(check);
    card.appendChild(text);
    return card;
  }

  function renderDrawer(container, tree, onChange) {
    container.innerHTML = "";

    var tabs = document.createElement("div");
    tabs.className = "settings-tabs";
    tabs.setAttribute("role", "tablist");

    [
      { id: "appearance", label: "Appearance" },
      { id: "commands", label: "Commands" },
      { id: "apps", label: "Apps" },
      { id: "websites", label: "Websites" },
      { id: "folders", label: "Folders" }
    ].forEach(function (tabDef) {
      var tab = document.createElement("button");
      tab.type = "button";
      tab.className = "settings-tab" + (activeTabId === tabDef.id ? " is-active" : "");
      tab.setAttribute("role", "tab");
      tab.textContent = tabDef.label;
      tab.addEventListener("click", function () {
        activeTabId = tabDef.id;
        renderDrawer(container, tree, onChange);
      });
      tabs.appendChild(tab);
    });

    container.appendChild(tabs);

    var pane = document.createElement("div");
    pane.className = "settings-pane";

    if (activeTabId === "commands") {
      renderCommandsPane(pane, tree, onChange);
    } else if (activeTabId === "apps") {
      var appsParent = findSubNode(tree, "open", "open-apps");
      var combinedApps = (appsParent && Array.isArray(appsParent.children)) ? appsParent.children.slice() : [];
      var seenAppLabels = {};
      combinedApps.forEach(function (item) {
        seenAppLabels[(item.label || "").toLowerCase()] = true;
      });
      getInstalledAppNodes().forEach(function (item) {
        var key = (item.label || "").toLowerCase();
        if (!seenAppLabels[key]) {
          seenAppLabels[key] = true;
          combinedApps.push(item);
        }
      });
      combinedApps.sort(function (a, b) {
        return (a.label || "").toLowerCase().localeCompare((b.label || "").toLowerCase());
      });
      renderSimpleCollectionPane(pane, container, tree, {
        title: "Available Apps",
        hint: "Toggle any built-in or installed PC app on or off, or add your own.",
        icon: "◈",
        showAppIcons: true,
        builtInItems: combinedApps,
        customItems: settings.customApps,
        namePlaceholder: "App name (e.g. Zoom)",
        valuePlaceholder: "Command or path (optional)",
        addLabel: "+ Add App",
        onAdd: addCustomApp,
        onRemove: removeCustomApp
      }, onChange);
    } else if (activeTabId === "websites") {
      var sitesParent = findSubNode(tree, "open", "open-bookmarks");
      renderSimpleCollectionPane(pane, container, tree, {
        title: "Saved Websites",
        hint: "Choose which websites appear under Open › A Website, or add your own.",
        icon: "↗",
        builtInItems: sitesParent ? sitesParent.children : [],
        customItems: settings.customWebsites,
        namePlaceholder: "Website name (e.g. BBC News)",
        valuePlaceholder: "Address (e.g. bbc.co.uk)",
        addLabel: "+ Add Website",
        onAdd: addCustomWebsite,
        onRemove: removeCustomWebsite
      }, onChange);
    } else if (activeTabId === "folders") {
      renderFoldersPane(pane, container, tree, onChange);
    } else {
      renderAppearancePane(pane, container, tree, onChange);
    }

    container.appendChild(pane);

    var footer = document.createElement("div");
    footer.className = "settings-footer";

    var fileActions = document.createElement("div");
    fileActions.className = "settings-footer__group";

    var fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "application/json,.json";
    fileInput.hidden = true;
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      importConfigFile(file, container, tree, onChange);
      fileInput.value = "";
    });

    var importBtn = document.createElement("button");
    importBtn.type = "button";
    importBtn.className = "hud-btn hud-btn--ghost";
    importBtn.textContent = "Import config.json";
    importBtn.addEventListener("click", function () {
      fileInput.click();
    });

    var exportBtn = document.createElement("button");
    exportBtn.type = "button";
    exportBtn.className = "hud-btn hud-btn--ghost";
    exportBtn.textContent = "Export config.json";
    exportBtn.addEventListener("click", exportConfigFile);

    fileActions.appendChild(fileInput);
    fileActions.appendChild(importBtn);
    fileActions.appendChild(exportBtn);

    var resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "hud-btn hud-btn--ghost";
    resetBtn.textContent = "Reset All Settings";
    resetBtn.addEventListener("click", function () {
      resetAll(onChange);
      renderDrawer(container, tree, onChange);
    });

    footer.appendChild(fileActions);
    footer.appendChild(resetBtn);
    container.appendChild(footer);
  }

  apply();

  window.SettingsStore = {
    isHidden: isHidden,
    isDesktop: isDesktop,
    initDesktop: initDesktop,
    getFolderSource: getFolderSource,
    getOneDrivePath: getOneDrivePath,
    getInstalledAppNodes: getInstalledAppNodes,
    getAppIcon: getAppIcon,
    getCustomFolderNodes: getCustomFolderNodes,
    getCustomAppNodes: getCustomAppNodes,
    getCustomWebsiteNodes: getCustomWebsiteNodes,
    getListMeta: getListMeta,
    setListPath: setListPath,
    clearListPath: clearListPath,
    apply: apply,
    renderDrawer: renderDrawer
  };
})();
