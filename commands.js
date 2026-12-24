/**
 * Command Overlay Grammar Tree — Everyday Windows Edition
 * Tailored for non-technical Windows users with natural sentence phrases and questions.
 * Exposed on window.COMMAND_TREE so index.html works directly via file:// without CORS errors.
 */
(function () {
  "use strict";

  function getOpenWithApps(itemId, displayPath) {
    var lower = displayPath.toLowerCase();
    if (lower.endsWith(".html") || lower.endsWith(".htm")) {
      return [
        { id: itemId + "-with-chrome", label: "Chrome", phrase: "using Chrome", icon: "🌐", command: 'chrome "' + displayPath + '"' },
        { id: itemId + "-with-edge", label: "Edge", phrase: "using Edge", icon: "↗", command: 'msedge "' + displayPath + '"' },
        { id: itemId + "-with-notepad", label: "Notepad", phrase: "using Notepad", icon: "📄", command: 'notepad "' + displayPath + '"' }
      ];
    }
    if (lower.endsWith(".xlsx") || lower.endsWith(".csv")) {
      return [
        { id: itemId + "-with-excel", label: "Excel", phrase: "using Excel", icon: "▤", command: 'excel "' + displayPath + '"' },
        { id: itemId + "-with-notepad", label: "Notepad", phrase: "using Notepad", icon: "📄", command: 'notepad "' + displayPath + '"' }
      ];
    }
    if (lower.endsWith(".docx") || lower.endsWith(".doc") || lower.endsWith(".txt")) {
      return [
        { id: itemId + "-with-word", label: "Word", phrase: "using Word", icon: "📄", command: 'winword "' + displayPath + '"' },
        { id: itemId + "-with-notepad", label: "Notepad", phrase: "using Notepad", icon: "📄", command: 'notepad "' + displayPath + '"' }
      ];
    }
    if (lower.endsWith(".jpg") || lower.endsWith(".png")) {
      return [
        { id: itemId + "-with-photos", label: "Photos", phrase: "using Photos", icon: "🖼", command: 'photos "' + displayPath + '"' },
        { id: itemId + "-with-paint", label: "Paint", phrase: "using Paint", icon: "✎", command: 'mspaint "' + displayPath + '"' }
      ];
    }
    if (lower.endsWith(".zip") || lower.endsWith(".tar.gz")) {
      return [
        { id: itemId + "-with-explorer", label: "File Explorer", phrase: "using File Explorer", icon: "📁", command: 'explorer "' + displayPath + '"' }
      ];
    }
    return [
      { id: itemId + "-with-default", label: "Default App", phrase: "using the default app", icon: "↗", command: 'start "" "' + displayPath + '"' },
      { id: itemId + "-with-notepad", label: "Notepad", phrase: "using Notepad", icon: "📄", command: 'notepad "' + displayPath + '"' }
    ];
  }

  function makeFileModifiers(itemId, displayPath, isFolder) {
    if (isFolder) {
      return [
        {
          id: itemId + "-open-folder",
          label: "Open Folder",
          phrase: "and open this folder",
          icon: "📁",
          command: 'explorer "' + displayPath + '"'
        },
        {
          id: itemId + "-copy-path",
          label: "Copy Location",
          phrase: "and copy its location",
          icon: "⧉",
          command: 'clipboard.write "' + displayPath + '"'
        }
      ];
    }

    return [
      {
        id: itemId + "-open-file",
        label: "Open File",
        phrase: "and open it",
        question: "Which app would you like to use?",
        icon: "↗",
        children: getOpenWithApps(itemId, displayPath)
      },
      {
        id: itemId + "-show-folder",
        label: "Show in Folder",
        phrase: "and show its folder",
        icon: "📁",
        command: 'explorer /select,"' + displayPath + '"'
      },
      {
        id: itemId + "-print",
        label: "Print",
        phrase: "and print it",
        icon: "⎙",
        command: 'print "' + displayPath + '"'
      },
      {
        id: itemId + "-copy-path",
        label: "Copy Location",
        phrase: "and copy its location",
        icon: "⧉",
        command: 'clipboard.write "' + displayPath + '"'
      }
    ];
  }

  function makeFileNode(id, label, icon, displayPath) {
    var isFolder = icon === "📁";
    return {
      id: id,
      label: label,
      phrase: (isFolder ? "the folder “" : "“") + label + "”",
      icon: icon,
      children: makeFileModifiers(id, displayPath, isFolder)
    };
  }

  window.COMMAND_TREE = [
    {
      id: "open",
      label: "Open",
      phrase: "open",
      question: "What would you like to open?",
      icon: "↗",
      children: [
        {
          id: "open-apps",
          label: "An App",
          phrase: "an app",
          question: "Which app?",
          icon: "◈",
          children: [
            {
              id: "app-chrome",
              label: "Chrome",
              phrase: "called Chrome,",
              question: "Which page would you like to go to?",
              icon: "🌐",
              children: [
                { id: "chrome-google", label: "Google", phrase: "and go to Google", icon: "↗", command: "chrome https://www.google.com" },
                { id: "chrome-youtube", label: "YouTube", phrase: "and go to YouTube", icon: "▶", command: "chrome https://www.youtube.com" },
                { id: "chrome-gmail", label: "Gmail", phrase: "and go to Gmail", icon: "✉", command: "chrome https://mail.google.com" },
                { id: "chrome-maps", label: "Maps", phrase: "and go to Maps", icon: "⌖", command: "chrome https://maps.google.com" },
                { id: "chrome-news", label: "News", phrase: "and go to News", icon: "▤", command: "chrome https://news.google.com" },
                { id: "chrome-home", label: "Just Chrome", phrase: "on a new tab", icon: "🌐", command: "launch --app chrome" }
              ]
            },
            { id: "app-word", label: "Word", phrase: "called Word", icon: "📄", command: "launch --app winword" },
            { id: "app-excel", label: "Excel", phrase: "called Excel", icon: "▤", command: "launch --app excel" },
            { id: "app-mail", label: "Mail", phrase: "called Mail", icon: "✉", command: "launch --app outlook" },
            { id: "app-photos", label: "Photos", phrase: "called Photos", icon: "🖼", command: "launch --app photos" },
            { id: "app-calendar", label: "Calendar", phrase: "called Calendar", icon: "📅", command: "launch --app calendar" },
            { id: "app-calculator", label: "Calculator", phrase: "called Calculator", icon: "⊞", command: "launch --app calc" },
            { id: "app-spotify", label: "Spotify", phrase: "called Spotify", icon: "♪", command: "launch --app spotify" }
          ]
        },
        {
          id: "open-bookmarks",
          label: "A Website",
          phrase: "a website",
          question: "Which website?",
          icon: "★",
          children: [
            { id: "bm-google", label: "Google", phrase: "called Google", icon: "↗", command: "open-url https://www.google.com" },
            { id: "bm-youtube", label: "YouTube", phrase: "called YouTube", icon: "▶", command: "open-url https://www.youtube.com" },
            { id: "bm-gmail", label: "Gmail", phrase: "called Gmail", icon: "✉", command: "open-url https://mail.google.com" },
            { id: "bm-weather", label: "Weather", phrase: "for the weather", icon: "☀", command: "open-url https://weather.com" },
            { id: "bm-news", label: "News", phrase: "for the news", icon: "▤", command: "open-url https://news.google.com" },
            { id: "bm-maps", label: "Maps", phrase: "for maps", icon: "⌖", command: "open-url https://maps.google.com" }
          ]
        },
        {
          id: "open-settings",
          label: "Settings",
          phrase: "my settings",
          question: "Which setting would you like to open?",
          icon: "⚙",
          children: [
            { id: "set-display", label: "Display & Brightness", phrase: "for the screen", icon: "▣", command: "ms-settings:display" },
            { id: "set-network", label: "Wi-Fi & Internet", phrase: "for Wi-Fi", icon: "⇄", command: "ms-settings:network-wifi" },
            { id: "set-audio", label: "Sound", phrase: "for sound", icon: "♪", command: "ms-settings:sound" },
            { id: "set-bluetooth", label: "Bluetooth & Devices", phrase: "for Bluetooth", icon: "ᛒ", command: "ms-settings:bluetooth" },
            { id: "set-printers", label: "Printers & Scanners", phrase: "for printers", icon: "⎙", command: "ms-settings:printers" },
            { id: "set-accessibility", label: "Accessibility", phrase: "for accessibility", icon: "◉", command: "ms-settings:easeofaccess" },
            { id: "set-updates", label: "Windows Update", phrase: "for Windows Update", icon: "↻", command: "ms-settings:windowsupdate" },
            { id: "set-privacy", label: "Privacy & Security", phrase: "for privacy and security", icon: "⊘", command: "ms-settings:privacy" }
          ]
        }
      ]
    },
    {
      id: "files",
      label: "Files",
      phrase: "find something in",
      question: "Which folder should we look in?",
      icon: "📁",
      children: [
        {
          id: "files-documents",
          label: "Documents",
          phrase: "Documents,",
          question: "Which document or folder?",
          icon: "📄",
          children: [
            makeFileNode("doc-budget", "Household Budget.xlsx", "📄", "~/Documents/Household Budget.xlsx"),
            makeFileNode("doc-letter", "Cover Letter.docx", "📄", "~/Documents/Cover Letter.docx"),
            makeFileNode("doc-notes", "Family Notes.txt", "📄", "~/Documents/Family Notes.txt"),
            makeFileNode("doc-receipts", "Receipts", "📁", "~/Documents/Receipts"),
            makeFileNode("doc-taxes", "Tax Records", "📁", "~/Documents/Tax Records")
          ]
        },
        {
          id: "files-pictures",
          label: "Pictures",
          phrase: "Pictures,",
          question: "Which picture or folder?",
          icon: "🖼",
          children: [
            makeFileNode("pic-family", "Family Photo.jpg", "🖼", "~/Pictures/Family Photo.jpg"),
            makeFileNode("pic-holiday", "Summer Holiday", "📁", "~/Pictures/Summer Holiday"),
            makeFileNode("pic-screenshots", "Screenshots", "📁", "~/Pictures/Screenshots"),
            makeFileNode("pic-camera", "Camera Roll", "📁", "~/Pictures/Camera Roll")
          ]
        },
        {
          id: "files-downloads",
          label: "Downloads",
          phrase: "Downloads,",
          question: "Which download?",
          icon: "↓",
          children: [
            makeFileNode("dl-manual", "Printer Manual.pdf", "📄", "~/Downloads/Printer Manual.pdf"),
            makeFileNode("dl-photos", "Holiday Photos.zip", "📦", "~/Downloads/Holiday Photos.zip"),
            makeFileNode("dl-sheet", "Expenses.csv", "📄", "~/Downloads/Expenses.csv")
          ]
        },
        {
          id: "files-projects",
          label: "Projects",
          phrase: "Projects,",
          question: "Which project or folder?",
          icon: "📁",
          children: [
            {
              id: "proj-command-overlay",
              label: "command-overlay",
              phrase: "inside “command-overlay”,",
              question: "Which file or folder inside command-overlay?",
              icon: "📁",
              children: [
                {
                  id: "co-modules",
                  label: "modules",
                  phrase: "inside “modules”,",
                  question: "Which file inside modules?",
                  icon: "📁",
                  children: [
                    makeFileNode("co-mod-radial", "radial.js", "📄", "~/Projects/command-overlay/modules/radial.js")
                  ]
                },
                makeFileNode("co-index", "index.html", "📄", "~/Projects/command-overlay/index.html"),
                makeFileNode("co-styles", "styles.css", "📄", "~/Projects/command-overlay/styles.css"),
                makeFileNode("co-commands", "commands.js", "📄", "~/Projects/command-overlay/commands.js"),
                makeFileNode("co-app", "app.js", "📄", "~/Projects/command-overlay/app.js"),
                makeFileNode("co-memory", "memory.md", "📄", "~/Projects/command-overlay/memory.md")
              ]
            },
            makeFileNode("proj-atlas-ui", "atlas-ui-kit", "📁", "~/Projects/atlas-ui-kit"),
            makeFileNode("proj-beacon-api", "beacon-api", "📁", "~/Projects/beacon-api"),
            makeFileNode("proj-canvas-notes", "canvas-notes", "📁", "~/Projects/canvas-notes"),
            makeFileNode("proj-delta-sync", "delta-sync", "📁", "~/Projects/delta-sync"),
            makeFileNode("proj-echo-cli", "echo-cli", "📁", "~/Projects/echo-cli"),
            makeFileNode("proj-flux-charts", "flux-charts", "📁", "~/Projects/flux-charts"),
            makeFileNode("proj-grid-engine", "grid-engine", "📁", "~/Projects/grid-engine"),
            makeFileNode("proj-halo-theme", "halo-theme", "📁", "~/Projects/halo-theme"),
            makeFileNode("proj-ledger-app", "ledger-app", "📁", "~/Projects/ledger-app"),
            makeFileNode("proj-nova-docs", "nova-docs", "📁", "~/Projects/nova-docs"),
            makeFileNode("proj-orbit-player", "orbit-player", "📁", "~/Projects/orbit-player"),
            makeFileNode("proj-pulse-monitor", "pulse-monitor", "📁", "~/Projects/pulse-monitor"),
            makeFileNode("proj-quark-router", "quark-router", "📁", "~/Projects/quark-router")
          ]
        },
        {
          id: "files-windows",
          label: "Windows (System)",
          phrase: "Windows,",
          question: "Which system folder?",
          icon: "🛡",
          defaultHidden: true,
          children: [
            makeFileNode("win-fonts", "Fonts", "📁", "C:/Windows/Fonts"),
            makeFileNode("win-temp", "Temp", "📁", "C:/Windows/Temp")
          ]
        },
        {
          id: "files-program-files",
          label: "Program Files",
          phrase: "Program Files,",
          question: "Which program folder?",
          icon: "🛡",
          defaultHidden: true,
          children: [
            makeFileNode("pf-common", "Common Files", "📁", "C:/Program Files/Common Files")
          ]
        },
        {
          id: "files-appdata",
          label: "AppData",
          phrase: "AppData,",
          question: "Which AppData folder?",
          icon: "🛡",
          defaultHidden: true,
          children: [
            makeFileNode("ad-local", "Local", "📁", "~/AppData/Local"),
            makeFileNode("ad-roaming", "Roaming", "📁", "~/AppData/Roaming")
          ]
        }
      ]
    },
    {
      id: "fix",
      label: "Fix a Problem",
      phrase: "fix a problem with",
      question: "What seems to be the trouble?",
      icon: "🛠",
      children: [
        {
          id: "fix-frozen",
          label: "A Frozen App",
          phrase: "a frozen app",
          question: "How would you like to fix it?",
          icon: "⊘",
          children: [
            { id: "fix-taskmgr", label: "Open Task Manager", phrase: "by opening Task Manager", icon: "▤", command: "taskmgr" },
            { id: "fix-explorer", label: "Restart Taskbar & Desktop", phrase: "by restarting the desktop", icon: "↻", command: "sys.restart-explorer" }
          ]
        },
        {
          id: "fix-internet",
          label: "Wi-Fi & Internet",
          phrase: "my internet connection",
          question: "What should I try?",
          icon: "⇄",
          children: [
            { id: "fix-net-trouble", label: "Run Troubleshooter", phrase: "using the troubleshooter", icon: "✓", command: "msdt.exe /id NetworkDiagnosticsWeb" },
            { id: "fix-net-wifi", label: "Open Wi-Fi Settings", phrase: "by opening Wi-Fi settings", icon: "⚙", command: "ms-settings:network-wifi" },
            { id: "fix-net-reconnect", label: "Reconnect Wi-Fi", phrase: "by reconnecting Wi-Fi", icon: "↻", command: "sys.wifi --reconnect" }
          ]
        },
        {
          id: "fix-sound",
          label: "Sound & Audio",
          phrase: "my sound",
          question: "What should I try?",
          icon: "♪",
          children: [
            { id: "fix-aud-unmute", label: "Unmute Sound", phrase: "by unmuting it", icon: "♪", command: "sys.audio --unmute" },
            { id: "fix-aud-trouble", label: "Run Audio Check", phrase: "using the audio troubleshooter", icon: "✓", command: "msdt.exe /id AudioPlaybackDiagnostic" },
            { id: "fix-aud-settings", label: "Open Sound Settings", phrase: "by opening sound settings", icon: "⚙", command: "ms-settings:sound" }
          ]
        },
        {
          id: "fix-printer",
          label: "Printers",
          phrase: "my printer",
          question: "What should I try?",
          icon: "⎙",
          children: [
            { id: "fix-prt-open", label: "Open Printers & Scanners", phrase: "by opening printer settings", icon: "⎙", command: "ms-settings:printers" },
            { id: "fix-prt-queue", label: "Clear Stuck Print Jobs", phrase: "by clearing stuck print jobs", icon: "⌫", command: "sys.printer --clear-queue" }
          ]
        },
        {
          id: "fix-speed",
          label: "Computer Speed",
          phrase: "my computer running slowly",
          question: "What would you like to check?",
          icon: "⚡",
          children: [
            { id: "fix-spd-startup", label: "Check Startup Apps", phrase: "by checking startup apps", icon: "▤", command: "ms-settings:startupapps" },
            { id: "fix-spd-storage", label: "Free Up Space", phrase: "by freeing up space", icon: "⌫", command: "ms-settings:storagesense" },
            { id: "fix-spd-taskmgr", label: "See What's Using Memory", phrase: "in Task Manager", icon: "▤", command: "taskmgr" }
          ]
        }
      ]
    },
    {
      id: "system",
      label: "Adjust Computer",
      phrase: "adjust",
      question: "What would you like to adjust?",
      icon: "⚙",
      children: [
        {
          id: "sys-volume",
          label: "Volume",
          phrase: "my volume",
          question: "What would you like to do with volume?",
          icon: "♪",
          children: [
            { id: "vol-up", label: "Turn Up", phrase: "and turn it up", icon: "▲", command: "sys.volume --up" },
            { id: "vol-down", label: "Turn Down", phrase: "and turn it down", icon: "▼", command: "sys.volume --down" },
            { id: "vol-mute", label: "Mute / Unmute", phrase: "and mute or unmute it", icon: "♪", command: "sys.volume --toggle-mute" },
            { id: "vol-speakers", label: "Choose Speakers", phrase: "and choose speakers", icon: "◉", command: "ms-settings:sound" }
          ]
        },
        {
          id: "sys-display",
          label: "Screen & Brightness",
          phrase: "my screen",
          question: "What would you like to change?",
          icon: "▣",
          children: [
            { id: "scr-bright-up", label: "Brighter", phrase: "to be brighter", icon: "☀", command: "sys.brightness --up" },
            { id: "scr-bright-down", label: "Dimmer", phrase: "to be dimmer", icon: "☾", command: "sys.brightness --down" },
            { id: "scr-dark-mode", label: "Light / Dark Mode", phrase: "between light and dark mode", icon: "◐", command: "sys.theme --toggle" },
            { id: "scr-extend", label: "Second Screen", phrase: "for a second screen", icon: "◫", command: "DisplaySwitch.exe" }
          ]
        },
        {
          id: "sys-access",
          label: "Easy to See",
          phrase: "visibility",
          question: "What would help?",
          icon: "◉",
          children: [
            { id: "acc-text", label: "Make Text Bigger", phrase: "by making text bigger", icon: "A", command: "ms-settings:easeofaccess-display" },
            { id: "acc-magnifier", label: "Open Magnifier", phrase: "by opening Magnifier", icon: "⌕", command: "magnify" },
            { id: "acc-captions", label: "Live Captions", phrase: "with live captions", icon: "💬", command: "sys.accessibility --captions" },
            { id: "acc-contrast", label: "High Contrast", phrase: "with high contrast", icon: "◐", command: "ms-settings:easeofaccess-highcontrast" }
          ]
        },
        {
          id: "sys-power",
          label: "Power",
          phrase: "my computer’s power",
          question: "What would you like your computer to do?",
          icon: "⏻",
          children: [
            { id: "pwr-lock", label: "Lock Screen", phrase: "and lock the screen", icon: "🔒", command: "rundll32.exe user32.dll,LockWorkStation" },
            { id: "pwr-sleep", label: "Sleep", phrase: "and go to sleep", icon: "☾", command: "sys.power --sleep" },
            { id: "pwr-restart", label: "Restart", phrase: "and restart", icon: "↻", command: "shutdown /r /t 0" },
            { id: "pwr-shutdown", label: "Shut Down", phrase: "and shut down", icon: "⏻", command: "shutdown /s /t 0" }
          ]
        }
      ]
    },
    {
      id: "cleanup",
      label: "Clean & Save",
      phrase: "take care of",
      question: "What would you like to take care of?",
      icon: "✓",
      children: [
        {
          id: "cln-backup",
          label: "Back Up My Files",
          phrase: "backing up",
          question: "What would you like to back up?",
          icon: "◫",
          children: [
            { id: "bkp-docs", label: "Documents", phrase: "my Documents", icon: "📄", command: "sys.backup --folder documents" },
            { id: "bkp-pics", label: "Pictures", phrase: "my Pictures", icon: "🖼", command: "sys.backup --folder pictures" },
            { id: "bkp-status", label: "Check Backup Status", phrase: "my backup status", icon: "✓", command: "ms-settings:backup" }
          ]
        },
        {
          id: "cln-space",
          label: "Free Up Space",
          phrase: "freeing up space",
          question: "What should we clear?",
          icon: "⌫",
          children: [
            { id: "spc-bin", label: "Empty Recycle Bin", phrase: "by emptying the Recycle Bin", icon: "⌫", command: "sys.clean --recycle-bin" },
            { id: "spc-temp", label: "Remove Temp Files", phrase: "by removing temporary files", icon: "⌫", command: "cleanmgr" },
            { id: "spc-check", label: "Check Storage Space", phrase: "by checking storage", icon: "▤", command: "ms-settings:storagesense" }
          ]
        },
        {
          id: "cln-safety",
          label: "Updates & Safety",
          phrase: "keeping my computer safe",
          question: "What would you like to check?",
          icon: "🛡",
          children: [
            { id: "saf-update", label: "Check for Updates", phrase: "by checking Windows Update", icon: "↻", command: "ms-settings:windowsupdate" },
            { id: "saf-scan", label: "Quick Virus Scan", phrase: "with a quick virus scan", icon: "✓", command: "windowsdefender://quickscan" },
            { id: "saf-security", label: "Open Windows Security", phrase: "in Windows Security", icon: "🛡", command: "windowsdefender://" }
          ]
        }
      ]
    },
    {
      id: "quick",
      label: "Quick Tools",
      phrase: "quickly start",
      question: "What would you like to start?",
      icon: "◷",
      children: [
        {
          id: "qk-timer",
          label: "Timer",
          phrase: "a timer for",
          question: "How long should the timer run?",
          icon: "◷",
          children: [
            { id: "tmr-5", label: "5 minutes", phrase: "5 minutes", icon: "◷", command: "quick.timer --minutes 5" },
            { id: "tmr-15", label: "15 minutes", phrase: "15 minutes", icon: "◷", command: "quick.timer --minutes 15" },
            { id: "tmr-30", label: "30 minutes", phrase: "30 minutes", icon: "◷", command: "quick.timer --minutes 30" },
            { id: "tmr-60", label: "1 hour", phrase: "1 hour", icon: "◷", command: "quick.timer --minutes 60" }
          ]
        },
        {
          id: "qk-note",
          label: "Note",
          phrase: "a new note for",
          question: "What kind of note?",
          icon: "✎",
          children: [
            { id: "note-quick", label: "Quick Note", phrase: "a quick note", icon: "✎", command: "quick.note --template quick" },
            { id: "note-shop", label: "Shopping List", phrase: "a shopping list", icon: "✎", command: "quick.note --template shopping" },
            { id: "note-todo", label: "To-Do List", phrase: "a to-do list", icon: "✎", command: "quick.note --template todo" }
          ]
        },
        {
          id: "qk-screenshot",
          label: "Screenshot",
          phrase: "a screenshot of",
          question: "What would you like to capture?",
          icon: "⬚",
          children: [
            { id: "shot-region", label: "Selected Area", phrase: "a selected area", icon: "⬚", command: "ms-screenclip:" },
            { id: "shot-full", label: "Whole Screen", phrase: "the whole screen", icon: "▣", command: "quick.screenshot --mode fullscreen" },
            { id: "shot-window", label: "Current Window", phrase: "the current window", icon: "◫", command: "quick.screenshot --mode window" }
          ]
        }
      ]
    }
  ];
})();
