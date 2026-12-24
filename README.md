# I want to

A calm, everyday Windows home screen where users visually build plain-English sentences to open apps, find files, and adjust common computer settings—no hotkeys, jargon, or typing required.

Built with **Tauri v2** and a lightweight vanilla HTML, CSS, and JavaScript frontend.

## Features

- **Natural Sentence Builder** — Click through friendly choices to build requests like *"I want to find something in Projects, inside “my-app”, and open this folder."* with a large pulsing **Go** button.
- **Calm Sliding Columns** — Stacked frosted panels keep the screen uncluttered, with subtle rounded corners and a gentle hover-peek on earlier panels.
- **Real Windows Integration** — Browses real local (or OneDrive) folders, launches installed apps, shows real Windows app icons (cached locally), adjusts volume/brightness, and opens Windows Settings pages.
- **Favorites & Recents** — Save frequently used sentences with a star, give them custom friendly names, and replay recent actions from a spacious modal.
- **Gentle Idle Guide** — On the Home screen, after 10 seconds of inactivity, *"I want to pick something…"* and the options below softly pulse to guide unsure users.
- **Everyday-Friendly Settings** — Tabbed settings modal for **Appearance** (4 themes including Light, text sizes, reduced motion, custom or built-in Windows wallpapers), **Commands**, **Apps**, **Websites**, and **Folders** (system folders hidden by default).
- **Local Config File** — Stores preferences in a portable `config.json` with import/export support.

## Tech Stack

- **Frontend:** Vanilla HTML, CSS, JavaScript (zero runtime frameworks), Google Material Symbols Rounded, Caveat wordmark font
- **Desktop Shell:** Tauri v2 (Rust + Windows WebView2)
- **Native Picker:** `rfd` for native Windows folder selection

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://www.rust-lang.org/tools/install) (for Tauri v2)
- Windows 10/11 with WebView2 (built into Windows 11)

### Run in Development

```bash
npm install
npm run dev
```

### Build for Production

```bash
npm run build
```

Release bundles are generated inside `src-tauri/target/release/bundle/`.

## Configuration

Copy `example_config.json` to `config.json` if you want to import starter settings via **Settings › Import config.json**.

## Suggested GitHub Tags / Topics

`tauri` `windows` `desktop-app` `accessibility` `launcher` `vanilla-js` `rust` `webview2` `productivity` `ux` `beginner-friendly` `home-screen` `sentence-builder`

## License

Add your preferred license (e.g., MIT) before publishing.
