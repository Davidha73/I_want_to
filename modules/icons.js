/**
 * Command Overlay — Google Material Symbols Icon Mapper
 * Single-purpose module mapping legacy Unicode/emoji glyphs and semantic keys
 * to Google Material Symbols Rounded ligature names.
 */
(function () {
  "use strict";

  var GLYPH_MAP = {
    "↗": "open_in_new",
    "◈": "apps",
    "🌐": "public",
    "▶": "play_arrow",
    "✉": "mail",
    "⌖": "location_on",
    "▤": "table_chart",
    "📄": "description",
    "🖼": "image",
    "📅": "calendar_month",
    "⊞": "calculate",
    "♪": "music_note",
    "★": "star",
    "☆": "star",
    "☀": "light_mode",
    "⚙": "settings",
    "▣": "desktop_windows",
    "⇄": "wifi",
    "ᛒ": "bluetooth",
    "⎙": "print",
    "◉": "accessibility_new",
    "↻": "refresh",
    "⊘": "security",
    "📁": "folder",
    "↓": "download",
    "📦": "folder_zip",
    "🛡": "shield",
    "🛠": "build",
    "✓": "check_circle",
    "⌫": "delete_sweep",
    "⚡": "bolt",
    "▲": "volume_up",
    "▼": "volume_down",
    "☾": "bedtime",
    "◐": "contrast",
    "◫": "connected_tv",
    "A": "text_fields",
    "⌕": "search",
    "💬": "subtitles",
    "⏻": "power_settings_new",
    "🔒": "lock",
    "◷": "timer",
    "✎": "edit",
    "⬚": "screenshot_region",
    "⧉": "content_copy",
    "⌘": "code",
    "❯": "terminal"
  };

  function toName(raw) {
    if (!raw) {
      return "radio_button_unchecked";
    }
    var trimmed = String(raw).trim();
    if (GLYPH_MAP[trimmed]) {
      return GLYPH_MAP[trimmed];
    }
    if (/^[a-z0-9_]+$/.test(trimmed)) {
      return trimmed;
    }
    return "apps";
  }

  function createEl(raw, extraClass) {
    var span = document.createElement("span");
    span.className = "material-symbols-rounded" + (extraClass ? " " + extraClass : "");
    span.setAttribute("aria-hidden", "true");
    span.textContent = toName(raw);
    return span;
  }

  window.Icons = {
    toName: toName,
    createEl: createEl
  };
})();
