/**
 * I want to — Built-in Markdown Checklist Module
 * Supports Shopping List and To-Do List saved as portable .md files with checkboxes.
 */
(function () {
  "use strict";

  var LIST_DEFS = {
    shopping: { title: "Shopping List", defaultFile: "Shopping List.md", placeholder: "Add item (e.g. Milk, bread…)" },
    todo: { title: "To-Do List", defaultFile: "To-Do List.md", placeholder: "Add task (e.g. Call dentist…)" }
  };

  var STORAGE_PREFIX = "i_want_to_checklist_v1_";
  var activeKey = null;
  var activePath = "";
  var editingIdx = -1;
  var addPriority = false;
  var todoFilter = "all";
  var isDirty = false;
  var confirmMode = "";
  var items = [];
  var statusNote = "";
  var bound = false;

  function getInvoke() {
    if (
      window.__TAURI__ &&
      window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === "function"
    ) {
      return window.__TAURI__.core.invoke;
    }
    return null;
  }

  function parseMarkdown(md) {
    var parsed = [];
    String(md || "").split(/\r?\n/).forEach(function (line) {
      var m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
      if (m) {
        var text = m[2].trim();
        var priority = false;
        var due = "";
        if (text.indexOf("(!) ") === 0) {
          priority = true;
          text = text.slice(4).trim();
        }
        var dueMatch = text.match(/\s*\(due:\s*(\d{4}-\d{2}-\d{2})\)\s*$/);
        if (dueMatch) {
          due = dueMatch[1];
          text = text.slice(0, dueMatch.index).trim();
        }
        if (text) {
          parsed.push({
            text: text,
            done: m[1].toLowerCase() === "x",
            priority: priority,
            due: due
          });
        }
      }
    });
    return parsed;
  }

  function toMarkdown(key, list) {
    var def = LIST_DEFS[key] || LIST_DEFS.todo;
    var lines = ["# " + def.title, ""];
    list.forEach(function (item) {
      var body = item.text;
      if (key === "todo") {
        if (item.priority) {
          body = "(!) " + body;
        }
        if (item.due) {
          body = body + " (due: " + item.due + ")";
        }
      }
      lines.push("- [" + (item.done ? "x" : " ") + "] " + body);
    });
    lines.push("");
    return lines.join("\n");
  }

  function formatDueLabel(isoDate) {
    if (!isoDate) {
      return "";
    }
    var parts = isoDate.split("-");
    if (parts.length !== 3) {
      return isoDate;
    }
    var target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (diffDays === 0) { return "Today"; }
    if (diffDays === 1) { return "Tomorrow"; }
    if (diffDays === -1) { return "Yesterday"; }
    return target.toLocaleDateString([], { day: "numeric", month: "short" });
  }

  function isOverdue(isoDate, done) {
    if (!isoDate || done) {
      return false;
    }
    var parts = isoDate.split("-");
    if (parts.length !== 3) {
      return false;
    }
    var target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return target.getTime() < today.getTime();
  }

  function saveLocal(key, list) {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(list));
    } catch (_err) {}
  }

  function loadLocal(key) {
    try {
      var raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_err) {
      return [];
    }
  }

  function getSavedPath(key) {
    if (!window.SettingsStore || !window.SettingsStore.getListMeta) {
      return "";
    }
    var meta = window.SettingsStore.getListMeta();
    return (meta.listPaths && meta.listPaths[key]) || "";
  }

  function getInitialFolder() {
    if (!window.SettingsStore || !window.SettingsStore.getListMeta) {
      return "";
    }
    return window.SettingsStore.getListMeta().lastListFolder || "";
  }

  function fileBaseName(fullPath) {
    var parts = String(fullPath || "").split(/[\\/]+/).filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : fullPath;
  }

  function updateSubtitle() {
    var sub = document.getElementById("checklist-subtitle");
    var delBtn = document.getElementById("checklist-delete-btn");
    if (delBtn) {
      delBtn.hidden = !activePath;
    }
    if (!sub || !activeKey) {
      return;
    }
    var progress = "";
    if (activeKey === "todo" && items.length > 0) {
      var doneCount = items.filter(function (i) { return i.done; }).length;
      progress = doneCount + " of " + items.length + " done";
    }
    var base = "";
    if (statusNote) {
      base = statusNote;
    } else if (activePath) {
      base = "Linked to " + fileBaseName(activePath);
    } else if (getInvoke()) {
      base = "New list — click Save to choose where to keep it.";
    } else {
      base = "New list (browser preview).";
    }
    sub.textContent = progress ? progress + "  ·  " + base : base;
  }

  function hideResumeBanner() {
    var banner = document.getElementById("checklist-resume");
    if (banner) {
      banner.hidden = true;
    }
  }

  function showResumeBannerIfAvailable(key) {
    var banner = document.getElementById("checklist-resume");
    var text = document.getElementById("checklist-resume-text");
    if (!banner || !text) {
      return;
    }
    var lastPath = getSavedPath(key);
    if (lastPath && getInvoke()) {
      text.textContent = "Last saved list: " + fileBaseName(lastPath);
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  }

  function persistAuto() {
    if (!activeKey) {
      return;
    }
    saveLocal(activeKey, items);
    var invoke = getInvoke();
    if (invoke && activePath) {
      var target = activePath;
      invoke("write_text_file", {
        path: target,
        contents: toMarkdown(activeKey, items)
      })
        .then(function () {
          isDirty = false;
          statusNote = "Saved to " + fileBaseName(target);
          updateSubtitle();
        })
        .catch(function (err) {
          statusNote = "Could not save: " + String(err);
          updateSubtitle();
        });
    } else {
      isDirty = items.length > 0;
    }
  }

  function saveToFile(forcePrompt, onSaved) {
    if (!activeKey) {
      return;
    }
    var def = LIST_DEFS[activeKey];
    var invoke = getInvoke();
    var md = toMarkdown(activeKey, items);

    if (!invoke) {
      var blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = def.defaultFile;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 500);
      statusNote = "Downloaded " + def.defaultFile;
      updateSubtitle();
      return;
    }

    var currentPath = activePath;
    var writePath = function (targetPath) {
      if (!targetPath) {
        return;
      }
      invoke("write_text_file", { path: targetPath, contents: md })
        .then(function () {
          activePath = targetPath;
          isDirty = false;
          hideConfirm();
          hideResumeBanner();
          if (window.SettingsStore && window.SettingsStore.setListPath) {
            window.SettingsStore.setListPath(activeKey, targetPath);
          }
          statusNote = "Saved to " + fileBaseName(targetPath);
          updateSubtitle();
          if (typeof onSaved === "function") {
            onSaved();
          }
        })
        .catch(function (err) {
          statusNote = "Could not save: " + String(err);
          updateSubtitle();
        });
    };

    if (!forcePrompt && currentPath) {
      writePath(currentPath);
      return;
    }

    invoke("pick_save_md", {
      title: "Save " + def.title,
      defaultName: def.defaultFile,
      initialDir: getInitialFolder()
    })
      .then(function (chosen) {
        if (chosen) {
          writePath(String(chosen));
        }
      })
      .catch(function () {});
  }

  function isDueTodayOrOverdue(isoDate, done) {
    if (!isoDate || done) {
      return false;
    }
    var parts = isoDate.split("-");
    if (parts.length !== 3) {
      return false;
    }
    var target = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return target.getTime() <= today.getTime();
  }

  function sortTodoItems() {
    if (activeKey !== "todo") {
      return;
    }
    items.sort(function (a, b) {
      if (Boolean(a.done) !== Boolean(b.done)) {
        return a.done ? 1 : -1;
      }
      if (Boolean(a.priority) !== Boolean(b.priority)) {
        return a.priority ? -1 : 1;
      }
      var aDue = a.due || "9999-12-31";
      var bDue = b.due || "9999-12-31";
      if (aDue !== bDue) {
        return aDue < bDue ? -1 : 1;
      }
      return 0;
    });
  }

  function updateFilterBar() {
    var bar = document.getElementById("checklist-filters");
    if (!bar) {
      return;
    }
    bar.hidden = activeKey !== "todo" || items.length === 0;
    Array.prototype.forEach.call(bar.querySelectorAll("[data-todo-filter]"), function (btn) {
      btn.classList.toggle("is-active", btn.dataset.todoFilter === todoFilter);
    });
  }

  function renderList() {
    var listEl = document.getElementById("checklist-items");
    if (!listEl) {
      return;
    }
    updateFilterBar();
    listEl.innerHTML = "";
    var visibleIndices = [];
    items.forEach(function (item, idx) {
      if (activeKey === "todo") {
        if (todoFilter === "important" && !item.priority) { return; }
        if (todoFilter === "today" && !isDueTodayOrOverdue(item.due, item.done)) { return; }
      }
      visibleIndices.push(idx);
    });
    if (visibleIndices.length === 0) {
      var empty = document.createElement("div");
      empty.className = "finder-col__empty";
      empty.textContent = items.length === 0
        ? "Nothing on this list yet. Add your first item above."
        : "No tasks match this filter.";
      listEl.appendChild(empty);
      updateSubtitle();
      return;
    }
    visibleIndices.forEach(function (idx) {
      var item = items[idx];
      var row = document.createElement("div");
      row.className = "checklist-row" + (item.done ? " is-done" : "");
      if (editingIdx !== idx && (activeKey !== "todo" || todoFilter === "all")) {
        var handle = document.createElement("span");
        handle.className = "checklist-drag-handle material-symbols-rounded";
        handle.setAttribute("aria-hidden", "true");
        handle.textContent = "drag_indicator";
        handle.title = "Drag to reorder";
        row.dataset.itemIdx = String(idx);
        row.appendChild(handle);

        handle.addEventListener("pointerdown", function (event) {
          if (event.button !== 0) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          var fromIdx = idx;
          var dropIdx = idx;
          row.classList.add("is-dragging");
          document.body.classList.add("is-checklist-dragging");

          function clearHighlights() {
            Array.prototype.forEach.call(listEl.querySelectorAll(".is-drag-over"), function (el) {
              el.classList.remove("is-drag-over");
            });
          }

          function onMove(moveEvt) {
            clearHighlights();
            var rows = Array.prototype.slice.call(listEl.querySelectorAll(".checklist-row[data-item-idx]"));
            var matched = null;
            for (var r = 0; r < rows.length; r += 1) {
              var rect = rows[r].getBoundingClientRect();
              if (moveEvt.clientY >= rect.top && moveEvt.clientY <= rect.bottom) {
                matched = rows[r];
                break;
              }
            }
            if (matched) {
              var targetIdx = Number(matched.dataset.itemIdx);
              if (!Number.isNaN(targetIdx)) {
                dropIdx = targetIdx;
                if (targetIdx !== fromIdx) {
                  matched.classList.add("is-drag-over");
                }
              }
            }
          }

          function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            clearHighlights();
            row.classList.remove("is-dragging");
            document.body.classList.remove("is-checklist-dragging");
            if (dropIdx !== fromIdx && dropIdx >= 0 && dropIdx < items.length) {
              var moved = items.splice(fromIdx, 1)[0];
              items.splice(dropIdx, 0, moved);
              persistAuto();
              renderList();
            }
          }

          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onUp);
        });
      }

      if (editingIdx === idx) {
        var editWrap = document.createElement("div");
        editWrap.className = "checklist-edit-row";

        var editInput = document.createElement("input");
        editInput.type = "text";
        editInput.className = "checklist-edit-input";
        editInput.value = item.text;
        editInput.setAttribute("aria-label", "Edit item");

        var editDue = null;
        if (activeKey === "todo") {
          editDue = document.createElement("input");
          editDue.type = "date";
          editDue.className = "checklist-due-input";
          editDue.value = item.due || "";
          editDue.title = "Due date (clear to remove)";
          editDue.setAttribute("aria-label", "Edit due date");
        }

        var cancelled = false;
        var commit = function () {
          if (cancelled || editingIdx !== idx) {
            return;
          }
          var nextText = editInput.value.trim();
          editingIdx = -1;
          if (nextText) {
            items[idx].text = nextText;
            if (editDue) {
              items[idx].due = editDue.value || "";
            }
            sortTodoItems();
            persistAuto();
          }
          renderList();
        };

        var onKey = function (event) {
          event.stopPropagation();
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            cancelled = true;
            editingIdx = -1;
            renderList();
          }
        };

        var onBlurCheck = function () {
          window.setTimeout(function () {
            if (!cancelled && editingIdx === idx && !editWrap.contains(document.activeElement)) {
              commit();
            }
          }, 80);
        };

        editInput.addEventListener("keydown", onKey);
        editInput.addEventListener("blur", onBlurCheck);
        editWrap.appendChild(editInput);

        if (editDue) {
          editDue.addEventListener("keydown", onKey);
          editDue.addEventListener("blur", onBlurCheck);
          editWrap.appendChild(editDue);
        }

        var saveEditBtn = document.createElement("button");
        saveEditBtn.type = "button";
        saveEditBtn.className = "checklist-add__submit";
        saveEditBtn.textContent = "Save";
        saveEditBtn.addEventListener("mousedown", function (event) {
          event.preventDefault();
        });
        saveEditBtn.addEventListener("click", commit);
        editWrap.appendChild(saveEditBtn);

        row.appendChild(editWrap);
        listEl.appendChild(row);
        window.requestAnimationFrame(function () {
          editInput.focus();
          editInput.select();
        });
        return;
      }

      var label = document.createElement("label");
      label.className = "checklist-row__label";

      var check = document.createElement("input");
      check.type = "checkbox";
      check.className = "checklist-check";
      check.checked = Boolean(item.done);
      check.addEventListener("change", function () {
        items[idx].done = check.checked;
        sortTodoItems();
        persistAuto();
        renderList();
      });

      var text = document.createElement("span");
      text.className = "checklist-row__text";
      text.textContent = item.text;
      text.title = "Double-click to edit";
      text.addEventListener("dblclick", function (event) {
        event.preventDefault();
        event.stopPropagation();
        editingIdx = idx;
        renderList();
      });

      label.appendChild(check);
      label.appendChild(text);

      var actions = document.createElement("div");
      actions.className = "checklist-row__actions";

      if (activeKey === "todo") {
        if (!label.parentNode) {
          row.appendChild(label);
        }
        if (item.due) {
          var dueChip = document.createElement("button");
          dueChip.type = "button";
          dueChip.className = "checklist-due-chip" + (isOverdue(item.due, item.done) ? " is-overdue" : "");
          dueChip.textContent = formatDueLabel(item.due);
          dueChip.title = "Due " + item.due + " — click to edit";
          dueChip.addEventListener("click", function (event) {
            event.stopPropagation();
            editingIdx = idx;
            renderList();
          });
          row.appendChild(dueChip);
        }

        var priBtn = document.createElement("button");
        priBtn.type = "button";
        priBtn.className = "checklist-priority-dot" + (item.priority ? " is-important" : "");
        priBtn.title = item.priority ? "Important (click to clear)" : "Mark as important";
        priBtn.setAttribute("aria-label", priBtn.title);
        priBtn.setAttribute("aria-pressed", item.priority ? "true" : "false");
        priBtn.addEventListener("click", function (event) {
          event.stopPropagation();
          items[idx].priority = !items[idx].priority;
          sortTodoItems();
          persistAuto();
          renderList();
        });
        if (item.priority) {
          row.appendChild(priBtn);
        } else {
          actions.appendChild(priBtn);
        }
      }

      var editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "checklist-row__action";
      editBtn.title = "Edit item";
      editBtn.setAttribute("aria-label", "Edit " + item.text);
      if (window.Icons) {
        editBtn.appendChild(window.Icons.createEl("edit"));
      } else {
        editBtn.textContent = "✎";
      }
      editBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        editingIdx = idx;
        renderList();
      });

      var rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "checklist-row__remove";
      rmBtn.title = "Remove item";
      rmBtn.setAttribute("aria-label", "Remove " + item.text);
      rmBtn.textContent = "×";
      rmBtn.addEventListener("click", function () {
        items.splice(idx, 1);
        persistAuto();
        renderList();
      });

      actions.appendChild(editBtn);
      actions.appendChild(rmBtn);
      if (!label.parentNode) {
        row.appendChild(label);
      }
      row.appendChild(actions);
      listEl.appendChild(row);
    });
    updateSubtitle();
  }

  function loadPathIntoEditor(path) {
    var invoke = getInvoke();
    if (!invoke || !path || !activeKey) {
      return;
    }
    invoke("read_text_file", { path: path })
      .then(function (raw) {
        activePath = path;
        isDirty = false;
        items = parseMarkdown(raw);
        sortTodoItems();
        saveLocal(activeKey, items);
        if (window.SettingsStore && window.SettingsStore.setListPath) {
          window.SettingsStore.setListPath(activeKey, path);
        }
        hideResumeBanner();
        statusNote = "Opened " + fileBaseName(path);
        updateSubtitle();
        renderList();
      })
      .catch(function (err) {
        statusNote = "Could not open: " + String(err);
        updateSubtitle();
      });
  }

  function startNewList() {
    if (!activeKey) {
      return;
    }
    activePath = "";
    isDirty = false;
    items = [];
    statusNote = "";
    saveLocal(activeKey, items);
    updateSubtitle();
    renderList();
    showResumeBannerIfAvailable(activeKey);
    var input = document.getElementById("checklist-input");
    if (input) {
      input.focus();
    }
  }

  function openFromFile() {
    if (!activeKey) {
      return;
    }
    var def = LIST_DEFS[activeKey];
    var invoke = getInvoke();

    if (!invoke) {
      var picker = document.createElement("input");
      picker.type = "file";
      picker.accept = ".md,.txt,text/markdown,text/plain";
      picker.addEventListener("change", function () {
        var file = picker.files && picker.files[0];
        if (!file) {
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          items = parseMarkdown(String(reader.result || ""));
          saveLocal(activeKey, items);
          statusNote = "Opened " + file.name;
          updateSubtitle();
          renderList();
        };
        reader.readAsText(file);
      });
      picker.click();
      return;
    }

    invoke("pick_open_md", {
      title: "Open " + def.title,
      initialDir: getInitialFolder()
    })
      .then(function (chosen) {
        if (chosen) {
          loadPathIntoEditor(String(chosen));
        }
      })
      .catch(function () {});
  }

  function hideConfirm() {
    confirmMode = "";
    var bar = document.getElementById("checklist-confirm");
    if (bar) {
      bar.hidden = true;
    }
  }

  function showDeleteConfirm() {
    if (!activePath || !activeKey) {
      return;
    }
    var bar = document.getElementById("checklist-confirm");
    var text = document.getElementById("checklist-confirm-text");
    var saveBtn = document.getElementById("checklist-confirm-save");
    var dangerBtn = document.getElementById("checklist-confirm-delete");
    if (!bar || !text || !dangerBtn) {
      return;
    }
    confirmMode = "delete";
    var def = LIST_DEFS[activeKey] || LIST_DEFS.todo;
    text.textContent = "Delete " + def.title + " (" + fileBaseName(activePath) + ") from your computer?";
    if (saveBtn) { saveBtn.hidden = true; }
    dangerBtn.textContent = "Delete";
    bar.hidden = false;
  }

  function showUnsavedConfirm() {
    var bar = document.getElementById("checklist-confirm");
    var text = document.getElementById("checklist-confirm-text");
    var saveBtn = document.getElementById("checklist-confirm-save");
    var dangerBtn = document.getElementById("checklist-confirm-delete");
    if (!bar || !text || !dangerBtn) {
      return;
    }
    confirmMode = "unsaved";
    text.textContent = "You have unsaved changes. Close without saving?";
    if (saveBtn) { saveBtn.hidden = false; }
    dangerBtn.textContent = "Discard";
    bar.hidden = false;
  }

  function handleConfirmDanger() {
    if (confirmMode === "unsaved") {
      forceClose();
      return;
    }
    confirmDeleteList();
  }

  function confirmDeleteList() {
    var target = activePath;
    var key = activeKey;
    hideConfirm();
    if (!target || !key) {
      return;
    }
    var invoke = getInvoke();
    if (!invoke) {
      return;
    }
    invoke("delete_file", { path: target })
      .then(function () {
        if (window.SettingsStore && window.SettingsStore.clearListPath) {
          window.SettingsStore.clearListPath(key);
        }
        activePath = "";
        items = [];
        saveLocal(key, items);
        statusNote = "Deleted " + fileBaseName(target);
        updateSubtitle();
        renderList();
        hideResumeBanner();
      })
      .catch(function (err) {
        statusNote = "Could not delete: " + String(err);
        updateSubtitle();
      });
  }

  function bindOnce() {
    if (bound) {
      return;
    }
    bound = true;

    var form = document.getElementById("checklist-form");
    var input = document.getElementById("checklist-input");
    var priToggle = document.getElementById("checklist-add-priority");
    var dueInput = document.getElementById("checklist-add-due");
    var newBtn = document.getElementById("checklist-new-btn");
    var openBtn = document.getElementById("checklist-open-btn");
    var closeBtn = document.getElementById("checklist-close-btn");
    var saveBtn = document.getElementById("checklist-save-btn");
    var saveAsBtn = document.getElementById("checklist-saveas-btn");
    var clearBtn = document.getElementById("checklist-clear-btn");
    var deleteBtn = document.getElementById("checklist-delete-btn");
    var confirmSave = document.getElementById("checklist-confirm-save");
    var confirmCancel = document.getElementById("checklist-confirm-cancel");
    var confirmDelete = document.getElementById("checklist-confirm-delete");
    var printBtn = document.getElementById("checklist-print-btn");
    var resumeBtn = document.getElementById("checklist-resume-btn");
    var resumeDismiss = document.getElementById("checklist-resume-dismiss");

    var filterBar = document.getElementById("checklist-filters");
    if (filterBar) {
      Array.prototype.forEach.call(filterBar.querySelectorAll("[data-todo-filter]"), function (btn) {
        btn.addEventListener("click", function () {
          todoFilter = btn.dataset.todoFilter || "all";
          renderList();
        });
      });
    }

    if (priToggle) {
      priToggle.addEventListener("click", function () {
        addPriority = !addPriority;
        priToggle.classList.toggle("is-active", addPriority);
        priToggle.setAttribute("aria-pressed", addPriority ? "true" : "false");
      });
    }

    if (form && input) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        var text = input.value.trim();
        if (!text) {
          return;
        }
        var newItem = { text: text, done: false };
        if (activeKey === "todo") {
          newItem.priority = addPriority;
          newItem.due = dueInput && dueInput.value ? dueInput.value : "";
          addPriority = false;
          var filterBar = document.getElementById("checklist-filters");
    if (filterBar) {
      Array.prototype.forEach.call(filterBar.querySelectorAll("[data-todo-filter]"), function (btn) {
        btn.addEventListener("click", function () {
          todoFilter = btn.dataset.todoFilter || "all";
          renderList();
        });
      });
    }

    if (priToggle) {
            priToggle.classList.remove("is-active");
            priToggle.setAttribute("aria-pressed", "false");
          }
          if (dueInput) {
            dueInput.value = "";
          }
        }
        items.push(newItem);
        sortTodoItems();
        input.value = "";
        persistAuto();
        renderList();
        input.focus();
      });
    }

    if (newBtn) {
      newBtn.addEventListener("click", startNewList);
    }
    if (openBtn) {
      openBtn.addEventListener("click", openFromFile);
    }
    if (resumeBtn) {
      resumeBtn.addEventListener("click", function () {
        if (activeKey) {
          loadPathIntoEditor(getSavedPath(activeKey));
        }
      });
    }
    if (resumeDismiss) {
      resumeDismiss.addEventListener("click", hideResumeBanner);
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", close);
    }
    if (saveBtn) {
      saveBtn.addEventListener("click", function () { saveToFile(false); });
    }
    if (saveAsBtn) {
      saveAsBtn.addEventListener("click", function () { saveToFile(true); });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        items = items.filter(function (item) { return !item.done; });
        persistAuto();
        renderList();
      });
    }
    if (printBtn) {
      printBtn.addEventListener("click", function () { window.print(); });
    }
    if (deleteBtn) {
      deleteBtn.addEventListener("click", showDeleteConfirm);
    }
    if (confirmSave) {
      confirmSave.addEventListener("click", function () {
        saveToFile(false, forceClose);
      });
    }
    if (confirmCancel) {
      confirmCancel.addEventListener("click", hideConfirm);
    }
    if (confirmDelete) {
      confirmDelete.addEventListener("click", handleConfirmDanger);
    }
  }

  function open(key) {
    bindOnce();
    var def = LIST_DEFS[key];
    if (!def) {
      return;
    }
    activeKey = key;
    activePath = "";
    editingIdx = -1;
    addPriority = false;
    todoFilter = "all";
    isDirty = false;
    items = [];
    statusNote = "";
    hideConfirm();

    var todoControls = document.getElementById("checklist-todo-controls");
    if (todoControls) {
      todoControls.hidden = key !== "todo";
    }
    var priToggle = document.getElementById("checklist-add-priority");
    var filterBar = document.getElementById("checklist-filters");
    if (filterBar) {
      Array.prototype.forEach.call(filterBar.querySelectorAll("[data-todo-filter]"), function (btn) {
        btn.addEventListener("click", function () {
          todoFilter = btn.dataset.todoFilter || "all";
          renderList();
        });
      });
    }

    if (priToggle) {
      priToggle.classList.remove("is-active");
      priToggle.setAttribute("aria-pressed", "false");
    }
    var dueInput = document.getElementById("checklist-add-due");
    if (dueInput) {
      dueInput.value = "";
    }

    var backdrop = document.getElementById("checklist-backdrop");
    var titleEl = document.getElementById("checklist-title");
    var input = document.getElementById("checklist-input");
    if (!backdrop || !titleEl || !input) {
      return;
    }
    titleEl.textContent = def.title;
    input.placeholder = def.placeholder;
    backdrop.hidden = false;

    updateSubtitle();
    renderList();
    showResumeBannerIfAvailable(key);

    window.requestAnimationFrame(function () {
      input.focus();
    });
  }

  function forceClose() {
    activeKey = null;
    editingIdx = -1;
    isDirty = false;
    hideConfirm();
    var backdrop = document.getElementById("checklist-backdrop");
    if (backdrop) {
      backdrop.hidden = true;
    }
  }

  function close() {
    if (isDirty && !activePath && items.length > 0) {
      showUnsavedConfirm();
      return;
    }
    forceClose();
  }

  function isOpen() {
    var backdrop = document.getElementById("checklist-backdrop");
    return Boolean(backdrop && !backdrop.hidden);
  }

  window.Checklists = {
    open: open,
    close: close,
    isOpen: isOpen
  };
})();
