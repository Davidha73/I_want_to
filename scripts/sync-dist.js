/**
 * Copies the standalone vanilla frontend files into ./dist for Tauri v2 bundling.
 */
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");

const entries = [
  "index.html",
  "styles.css",
  "commands.js",
  "config.json",
  "app.js",
  "modules"
];

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const entry of entries) {
  const src = path.join(root, entry);
  const dest = path.join(dist, entry);
  if (fs.existsSync(src)) {
    fs.cpSync(src, dest, { recursive: true });
  }
}

console.log("Synced frontend assets to dist/");
