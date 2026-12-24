use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledApp {
    pub id: String,
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryItem {
    pub id: String,
    pub label: String,
    pub path: String,
    pub is_dir: bool,
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Could not resolve config directory: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create config directory: {e}"))?;
    Ok(dir.join("config.json"))
}

fn expand_user_path(raw: &str) -> PathBuf {
    let trimmed = raw.trim().trim_matches('"');
    if let Some(rest) = trimmed.strip_prefix("~/").or_else(|| trimmed.strip_prefix("~\\")) {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            return PathBuf::from(profile).join(rest.replace('/', "\\"));
        }
    } else if trimmed == "~" {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            return PathBuf::from(profile);
        }
    }
    PathBuf::from(trimmed.replace('/', "\\"))
}

fn slugify(input: &str) -> String {
    input
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OneDriveInfo {
    pub available: bool,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowsWallpaper {
    pub label: String,
    pub path: String,
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 63) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 63) as usize] as char } else { '=' });
    }
    out
}

#[cfg(target_os = "windows")]
fn collect_wallpaper_images(dir: &Path, out: &mut Vec<WindowsWallpaper>) {
    if out.len() >= 12 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 12 {
            break;
        }
        let path = entry.path();
        if path.is_dir() {
            collect_wallpaper_images(&path, out);
            continue;
        }
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if ext == "jpg" || ext == "jpeg" || ext == "png" {
            let label = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Wallpaper")
                .to_string();
            out.push(WindowsWallpaper {
                label,
                path: path.to_string_lossy().to_string(),
            });
        }
    }
}

#[tauri::command]
fn list_windows_wallpapers() -> Vec<WindowsWallpaper> {
    let mut items = Vec::new();
    #[cfg(target_os = "windows")]
    {
        let root = Path::new("C:\\Windows\\Web\\Wallpaper");
        collect_wallpaper_images(root, &mut items);
    }
    items
}

#[tauri::command]
fn read_image_data_url(path: String) -> Result<String, String> {
    let target = if path == "__DESKTOP__" {
        #[cfg(target_os = "windows")]
        {
            let app_data = std::env::var("APPDATA")
                .map_err(|_| "Could not locate APPDATA".to_string())?;
            PathBuf::from(app_data)
                .join("Microsoft")
                .join("Windows")
                .join("Themes")
                .join("TranscodedWallpaper")
        }
        #[cfg(not(target_os = "windows"))]
        {
            return Err("Desktop wallpaper lookup is Windows-only".to_string());
        }
    } else {
        expand_user_path(&path)
    };

    let bytes = fs::read(&target)
        .map_err(|e| format!("Could not read wallpaper {}: {e}", target.display()))?;
    let mime = match target
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        _ => "image/jpeg",
    };
    Ok(format!("data:{mime};base64,{}", base64_encode(&bytes)))
}

#[tauri::command]
fn detect_onedrive() -> OneDriveInfo {
    let candidates = [
        std::env::var("OneDrive").ok(),
        std::env::var("OneDriveConsumer").ok(),
        std::env::var("OneDriveCommercial").ok(),
        std::env::var("USERPROFILE")
            .ok()
            .map(|p| PathBuf::from(p).join("OneDrive").to_string_lossy().to_string()),
    ];

    for cand in candidates.into_iter().flatten() {
        let p = PathBuf::from(&cand);
        if p.exists() && p.is_dir() {
            return OneDriveInfo {
                available: true,
                path: p.to_string_lossy().to_string(),
            };
        }
    }

    OneDriveInfo {
        available: false,
        path: String::new(),
    }
}

#[tauri::command]
fn load_config(app: AppHandle) -> Result<String, String> {
    let path = config_path(&app)?;
    if !path.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(&path).map_err(|e| format!("Failed to read config.json: {e}"))
}

#[tauri::command]
fn save_config(app: AppHandle, contents: String) -> Result<String, String> {
    let path = config_path(&app)?;
    fs::write(&path, contents).map_err(|e| format!("Failed to save config.json: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn list_directory(path: String) -> Result<Vec<DirEntryItem>, String> {
    let resolved = expand_user_path(&path);
    if !resolved.exists() {
        return Err(format!("Folder not found: {}", resolved.display()));
    }
    if !resolved.is_dir() {
        return Err(format!("Not a folder: {}", resolved.display()));
    }

    let read_dir = fs::read_dir(&resolved)
        .map_err(|e| format!("Could not read {}: {e}", resolved.display()))?;

    let mut folders: Vec<DirEntryItem> = Vec::new();
    let mut files: Vec<DirEntryItem> = Vec::new();

    for entry in read_dir.flatten() {
        let entry_path = entry.path();
        let Some(name) = entry_path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if name.starts_with('.') || name.eq_ignore_ascii_case("desktop.ini") {
            continue;
        }
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::fs::MetadataExt;
            const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
            const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;
            if let Ok(meta) = fs::symlink_metadata(&entry_path) {
                let attrs = meta.file_attributes();
                if (attrs & FILE_ATTRIBUTE_HIDDEN) != 0 || (attrs & FILE_ATTRIBUTE_SYSTEM) != 0 {
                    continue;
                }
            }
        }
        let is_dir = entry_path.is_dir();
        let full_path = entry_path.to_string_lossy().to_string();
        let item = DirEntryItem {
            id: format!("fs-{}", slugify(&full_path)),
            label: name.to_string(),
            path: full_path,
            is_dir,
        };
        if is_dir {
            folders.push(item);
        } else {
            files.push(item);
        }
    }

    folders.sort_by(|a, b| a.label.to_lowercase().cmp(&b.label.to_lowercase()));
    files.sort_by(|a, b| a.label.to_lowercase().cmp(&b.label.to_lowercase()));
    folders.extend(files);
    Ok(folders)
}

#[tauri::command]
async fn pick_open_md(
    app: AppHandle,
    title: String,
    initial_dir: String,
) -> Result<Option<String>, String> {
    let main_window = app.get_webview_window("main");

    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = rfd::FileDialog::new()
            .set_title(&title)
            .add_filter("Markdown checklist", &["md", "txt"]);
        let dir_trimmed = initial_dir.trim();
        if !dir_trimmed.is_empty() {
            let p = expand_user_path(dir_trimmed);
            if p.exists() && p.is_dir() {
                dialog = dialog.set_directory(p);
            }
        }
        Ok(dialog.pick_file().map(|p| p.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("Open dialog failed: {e}"))?;

    if let Some(ref win) = main_window {
        let _ = win.set_focus();
    }

    result
}

#[tauri::command]
async fn pick_save_md(
    app: AppHandle,
    title: String,
    default_name: String,
    initial_dir: String,
) -> Result<Option<String>, String> {
    let main_window = app.get_webview_window("main");

    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut dialog = rfd::FileDialog::new()
            .set_title(&title)
            .add_filter("Markdown checklist", &["md"])
            .set_file_name(&default_name);
        let dir_trimmed = initial_dir.trim();
        if !dir_trimmed.is_empty() {
            let p = expand_user_path(dir_trimmed);
            if p.exists() && p.is_dir() {
                dialog = dialog.set_directory(p);
            }
        }
        Ok(dialog.save_file().map(|p| p.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("Save dialog failed: {e}"))?;

    if let Some(ref win) = main_window {
        let _ = win.set_focus();
    }

    result
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let resolved = expand_user_path(&path);
    if !resolved.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(&resolved).map_err(|e| format!("Could not read {}: {e}", resolved.display()))
}

#[tauri::command]
fn delete_file(path: String) -> Result<(), String> {
    let resolved = expand_user_path(&path);
    if !resolved.exists() {
        return Ok(());
    }
    fs::remove_file(&resolved)
        .map_err(|e| format!("Could not delete {}: {e}", resolved.display()))
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<String, String> {
    let resolved = expand_user_path(&path);
    if let Some(parent) = resolved.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(&resolved, contents)
        .map_err(|e| format!("Could not save {}: {e}", resolved.display()))?;
    Ok(resolved.to_string_lossy().to_string())
}

#[tauri::command]
async fn pick_folder(app: AppHandle) -> Result<Option<String>, String> {
    let main_window = app.get_webview_window("main");

    let result = tauri::async_runtime::spawn_blocking(|| {
        let folder = rfd::FileDialog::new()
            .set_title("Choose a folder to add to I want to")
            .pick_folder();
        Ok(folder.map(|p| p.to_string_lossy().to_string()))
    })
    .await
    .map_err(|e| format!("Folder picker task failed: {e}"))?;

    if let Some(ref win) = main_window {
        let _ = win.set_focus();
    }

    result
}

#[cfg(target_os = "windows")]
fn collect_lnk_files(dir: &Path, out: &mut BTreeMap<String, InstalledApp>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_lnk_files(&path, out);
            continue;
        }
        let is_lnk = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| s.eq_ignore_ascii_case("lnk"))
            .unwrap_or(false);
        if !is_lnk {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = stem.to_lowercase();
        if lower.contains("uninstall") || lower.contains("readme") || lower.contains("help") {
            continue;
        }
        let id = format!("installed-{}", slugify(&lower));
        out.entry(lower).or_insert_with(|| InstalledApp {
            id,
            label: stem.to_string(),
            path: path.to_string_lossy().to_string(),
        });
    }
}

#[tauri::command]
fn get_app_icons(app: AppHandle, paths: Vec<String>) -> Result<BTreeMap<String, String>, String> {
    let mut result = BTreeMap::new();
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;

        let cache_dir = app
            .path()
            .app_cache_dir()
            .map_err(|e| format!("Could not resolve cache dir: {e}"))?
            .join("app-icons");
        fs::create_dir_all(&cache_dir)
            .map_err(|e| format!("Could not create icon cache dir: {e}"))?;

        let mut missing: Vec<(String, PathBuf)> = Vec::new();

        for raw in paths {
            let trimmed = raw.trim().to_string();
            if trimmed.is_empty() {
                continue;
            }
            let key = slugify(&trimmed);
            let out_file = cache_dir.join(format!("{key}.png"));
            if out_file.exists() {
                if let Ok(bytes) = fs::read(&out_file) {
                    if !bytes.is_empty() {
                        result.insert(
                            trimmed,
                            format!("data:image/png;base64,{}", base64_encode(&bytes)),
                        );
                        continue;
                    }
                }
            }
            missing.push((trimmed, out_file));
        }

        if !missing.is_empty() {
            let list_file = cache_dir.join("pending.txt");
            let mut lines = String::new();
            for (src, dst) in &missing {
                lines.push_str(src);
                lines.push('\t');
                lines.push_str(&dst.to_string_lossy());
                lines.push('\n');
            }
            let _ = fs::write(&list_file, lines);

            let ps_list = list_file.to_string_lossy().replace('\'', "''");
            let script = format!(
                "Add-Type -AssemblyName System.Drawing; \
                 $sh = New-Object -ComObject WScript.Shell; \
                 Get-Content -LiteralPath '{}' | ForEach-Object {{ \
                   $parts = $_ -split \"`t\", 2; \
                   if ($parts.Length -eq 2) {{ \
                     $src = $parts[0]; $dst = $parts[1]; \
                     try {{ \
                       $target = $src; \
                       if ($src.ToLower().EndsWith('.lnk')) {{ \
                         $sc = $sh.CreateShortcut($src); \
                         if ($sc.IconLocation -and $sc.IconLocation -ne ',0') {{ \
                           $ip = ($sc.IconLocation -split ',')[0].Trim('\"'); \
                           if ($ip -and (Test-Path -LiteralPath $ip)) {{ $target = $ip }} \
                         }} elseif ($sc.TargetPath -and (Test-Path -LiteralPath $sc.TargetPath)) {{ \
                           $target = $sc.TargetPath \
                         }} \
                       }} \
                       $ico = [System.Drawing.Icon]::ExtractAssociatedIcon($target); \
                       if ($ico) {{ \
                         $bmp = $ico.ToBitmap(); \
                         $bmp.Save($dst, [System.Drawing.Imaging.ImageFormat]::Png); \
                         $bmp.Dispose(); $ico.Dispose(); \
                       }} \
                     }} catch {{}} \
                   }} \
                 }}",
                ps_list
            );

            let _ = Command::new("powershell")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .status();

            let _ = fs::remove_file(&list_file);

            for (src, dst) in missing {
                if dst.exists() {
                    if let Ok(bytes) = fs::read(&dst) {
                        if !bytes.is_empty() {
                            result.insert(
                                src,
                                format!("data:image/png;base64,{}", base64_encode(&bytes)),
                            );
                        }
                    }
                }
            }
        }
    }
    Ok(result)
}

#[tauri::command]
fn scan_installed_apps() -> Vec<InstalledApp> {
    let mut apps = BTreeMap::new();
    #[cfg(target_os = "windows")]
    {
        if let Ok(program_data) = std::env::var("PROGRAMDATA") {
            let start_menu = Path::new(&program_data)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs");
            collect_lnk_files(&start_menu, &mut apps);
        }
        if let Ok(app_data) = std::env::var("APPDATA") {
            let user_menu = Path::new(&app_data)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs");
            collect_lnk_files(&user_menu, &mut apps);
        }
    }
    apps.into_values().collect()
}

#[cfg(target_os = "windows")]
fn run_powershell_hidden(script: &str) -> Result<(), String> {
    Command::new("powershell")
        .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", script])
        .spawn()
        .map_err(|e| format!("PowerShell failed: {e}"))?;
    Ok(())
}

#[tauri::command]
fn execute_command(command: String) -> Result<String, String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return Err("Empty command".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        // Real Windows mappings for all sys.* / quick.* / print actions
        match trimmed {
            "sys.volume --up" => {
                run_powershell_hidden("$w = New-Object -ComObject WScript.Shell; 1..5 | ForEach-Object { $w.SendKeys([char]175) }")?;
                return Ok("Turned volume up".to_string());
            }
            "sys.volume --down" => {
                run_powershell_hidden("$w = New-Object -ComObject WScript.Shell; 1..5 | ForEach-Object { $w.SendKeys([char]174) }")?;
                return Ok("Turned volume down".to_string());
            }
            "sys.volume --toggle-mute" | "sys.audio --unmute" => {
                run_powershell_hidden("$w = New-Object -ComObject WScript.Shell; $w.SendKeys([char]173)")?;
                return Ok("Toggled sound mute".to_string());
            }
            "sys.brightness --up" => {
                run_powershell_hidden("$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue; $b = (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue).CurrentBrightness; if ($m -and $null -ne $b) { $n = [Math]::Min(100, $b + 10); Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{Timeout=1; Brightness=$n} | Out-Null }")?;
                return Ok("Increased screen brightness".to_string());
            }
            "sys.brightness --down" => {
                run_powershell_hidden("$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue; $b = (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue).CurrentBrightness; if ($m -and $null -ne $b) { $n = [Math]::Max(10, $b - 10); Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{Timeout=1; Brightness=$n} | Out-Null }")?;
                return Ok("Decreased screen brightness".to_string());
            }
            "sys.theme --toggle" => {
                run_powershell_hidden("$p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'; $cur = (Get-ItemProperty -Path $p -Name AppsUseLightTheme).AppsUseLightTheme; $next = if ($cur -eq 1) { 0 } else { 1 }; Set-ItemProperty -Path $p -Name AppsUseLightTheme -Value $next; Set-ItemProperty -Path $p -Name SystemUsesLightTheme -Value $next")?;
                return Ok("Toggled light/dark mode".to_string());
            }
            "sys.power --sleep" => {
                Command::new("rundll32.exe")
                    .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                    .spawn()
                    .map_err(|e| format!("Failed to sleep: {e}"))?;
                return Ok("Putting computer to sleep".to_string());
            }
            "sys.clean --recycle-bin" => {
                run_powershell_hidden("Clear-RecycleBin -Force -ErrorAction SilentlyContinue")?;
                return Ok("Emptied Recycle Bin".to_string());
            }
            "sys.restart-explorer" => {
                run_powershell_hidden("Stop-Process -Name explorer -Force")?;
                return Ok("Restarted desktop & taskbar".to_string());
            }
            "sys.wifi --reconnect" => {
                Command::new("cmd").args(["/C", "start", "", "ms-settings:network-wifi"]).spawn().ok();
                return Ok("Opened Wi-Fi settings".to_string());
            }
            "sys.printer --clear-queue" => {
                Command::new("cmd").args(["/C", "start", "", "ms-settings:printers"]).spawn().ok();
                return Ok("Opened Printers & Scanners".to_string());
            }
            "sys.accessibility --captions" => {
                Command::new("cmd").args(["/C", "start", "", "ms-settings:easeofaccess"]).spawn().ok();
                return Ok("Opened Accessibility settings".to_string());
            }
            _ => {}
        }

        if trimmed.starts_with("sys.backup ") {
            Command::new("cmd").args(["/C", "start", "", "ms-settings:backup"]).spawn().ok();
            return Ok("Opened Windows Backup settings".to_string());
        }

        if trimmed.starts_with("quick.timer ") {
            Command::new("cmd").args(["/C", "start", "", "ms-clock:"]).spawn().ok();
            return Ok("Opened Windows Clock for timer".to_string());
        }

        if trimmed.starts_with("quick.note ") {
            Command::new("notepad.exe").spawn().map_err(|e| format!("Failed to open Notepad: {e}"))?;
            return Ok("Opened Notepad".to_string());
        }

        if trimmed.starts_with("quick.screenshot ") {
            Command::new("cmd").args(["/C", "start", "", "ms-screenclip:"]).spawn().ok();
            return Ok("Opened Snipping Tool".to_string());
        }

        if let Some(rest) = trimmed.strip_prefix("print ") {
            let p = expand_user_path(rest.trim());
            let script = format!("Start-Process -FilePath '{}' -Verb Print", p.display().to_string().replace('\'', "''"));
            run_powershell_hidden(&script)?;
            return Ok(format!("Sent to printer: {}", p.display()));
        }

        // Special Explorer /select syntax (use raw_arg so spaces in filenames don't break /select,)
        if let Some(rest) = trimmed.strip_prefix("explorer /select,") {
            use std::os::windows::process::CommandExt;
            let p = expand_user_path(rest.trim());
            let raw = format!("/select,\"{}\"", p.display());
            Command::new("explorer")
                .raw_arg(&raw)
                .spawn()
                .map_err(|e| format!("Failed to open Explorer: {e}"))?;
            return Ok(format!("Showed in folder: {}", p.display()));
        }

        // Direct open / explorer folder
        if let Some(rest) = trimmed
            .strip_prefix("open ")
            .or_else(|| trimmed.strip_prefix("open-url "))
        {
            let target = rest.trim().trim_matches('"');
            let final_target = if target.starts_with("http://") || target.starts_with("https://") {
                target.to_string()
            } else {
                expand_user_path(target).to_string_lossy().to_string()
            };
            Command::new("cmd")
                .args(["/C", "start", "", &final_target])
                .spawn()
                .map_err(|e| format!("Failed to open {final_target}: {e}"))?;
            return Ok(format!("Opened: {final_target}"));
        }

        if let Some(rest) = trimmed.strip_prefix("explorer ") {
            let p = expand_user_path(rest.trim());
            Command::new("explorer")
                .arg(&p)
                .spawn()
                .map_err(|e| format!("Failed to open folder: {e}"))?;
            return Ok(format!("Opened folder: {}", p.display()));
        }

        if let Some(rest) = trimmed.strip_prefix("chrome ") {
            let target = rest.trim().trim_matches('"');
            let final_target = if target.starts_with("http://") || target.starts_with("https://") {
                target.to_string()
            } else {
                expand_user_path(target).to_string_lossy().to_string()
            };
            Command::new("cmd")
                .args(["/C", "start", "", "chrome", &final_target])
                .spawn()
                .map_err(|e| format!("Failed to open Chrome: {e}"))?;
            return Ok(format!("Opened in Chrome: {final_target}"));
        }

        if let Some(rest) = trimmed.strip_prefix("launch --app ") {
            let app_name = rest.trim().trim_matches('"');
            Command::new("cmd")
                .args(["/C", "start", "", app_name])
                .spawn()
                .map_err(|e| format!("Failed to launch {app_name}: {e}"))?;
            return Ok(format!("Launched: {app_name}"));
        }

        // Default fallback (ms-settings:, .lnk paths, taskmgr, cleanmgr, magnify, etc.)
        let clean = trimmed.trim_matches('"');
        Command::new("cmd")
            .args(["/C", "start", "", clean])
            .spawn()
            .map_err(|e| format!("Failed to run command: {e}"))?;
        return Ok(format!("Launched: {clean}"));
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err(format!("Command execution is only configured for Windows: {trimmed}"))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_config,
            save_config,
            detect_onedrive,
            list_windows_wallpapers,
            read_image_data_url,
            list_directory,
            pick_folder,
            pick_open_md,
            pick_save_md,
            read_text_file,
            write_text_file,
            delete_file,
            scan_installed_apps,
            get_app_icons,
            execute_command
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
