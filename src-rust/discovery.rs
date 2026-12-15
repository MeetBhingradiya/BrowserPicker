use crate::config::{load_config, AppConfig};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use include_dir::{include_dir, Dir};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
use winreg::RegKey;

static ICONS_DIR: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/src/icons");

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileItem {
    pub id: String,
    pub browser_type: String,
    pub browser_name: String,
    pub profile_dir: String,
    pub nickname: String,
    pub display_name: String,
    pub email: String,
    pub avatar_base64: Option<String>,
    pub initials: String,
    pub initial_color: String,
    pub badge_png: String,
    pub exe_path: String,
    pub launch_args: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledBrowser {
    pub browser_type: String,
    pub browser_name: String,
    pub short_name: String,
    pub exe_path: String,
    pub user_data_dir: Option<String>,
    pub engine: String,
    pub badge_png: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub private_flag: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub extra_args: Option<Vec<String>>,
    pub default_color: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_custom: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserCatalogItem {
    pub browser_type: String,
    pub browser_name: String,
    pub short_name: String,
    pub engine: String,
    pub badge_png: String,
    pub default_color: String,
    pub installed: bool,
    pub exe_path: Option<String>,
    pub profile_count: usize,
    pub install_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_custom: Option<bool>,
}

struct KnownBrowserSpec {
    browser_type: &'static str,
    browser_name: &'static str,
    short_name: &'static str,
    engine: &'static str,
    exe_candidates: Vec<PathBuf>,
    user_data_candidates: Vec<PathBuf>,
    icon_file: &'static str,
    private_flag: Option<&'static str>,
    extra_args: Vec<&'static str>,
    default_color: &'static str,
    install_url: &'static str,
}

const PASTEL_COLORS: &[&str] = &[
    "#1A73E8", "#D93025", "#188038", "#E37400", "#8430CE", "#12B5CB", "#FA7B17", "#E52592", "#5F6368",
];

fn get_initial_color(s: &str) -> String {
    let mut hash: i32 = 0;
    for ch in s.encode_utf16() {
        hash = (ch as i32).wrapping_add(hash.wrapping_shl(5).wrapping_sub(hash));
    }
    let idx = (hash.unsigned_abs() as usize) % PASTEL_COLORS.len();
    PASTEL_COLORS[idx].to_string()
}

fn get_initials(name: &str) -> String {
    let mut clean = String::new();
    let mut in_paren = false;
    for ch in name.chars() {
        if ch == '(' {
            in_paren = true;
        } else if ch == ')' {
            in_paren = false;
        } else if !in_paren {
            clean.push(ch);
        }
    }
    let words: Vec<&str> = clean.split_whitespace().collect();
    if words.len() >= 2 {
        let a = words[0].chars().next().unwrap_or('?');
        let b = words[1].chars().next().unwrap_or('?');
        return format!("{}{}", a, b).to_uppercase();
    }
    clean
        .trim()
        .chars()
        .next()
        .or_else(|| name.chars().next())
        .unwrap_or('?')
        .to_uppercase()
        .to_string()
}

fn load_embedded_png(file_name: &str) -> String {
    if let Some(f) = ICONS_DIR.get_file(file_name) {
        return format!("data:image/png;base64,{}", BASE64.encode(f.contents()));
    }
    String::new()
}

fn load_embedded_svg(file_name: &str) -> String {
    if let Some(f) = ICONS_DIR.get_file(file_name) {
        if let Ok(s) = std::str::from_utf8(f.contents()) {
            return format!(
                "data:image/svg+xml;utf8,{}",
                utf8_percent_encode(s, NON_ALPHANUMERIC)
            );
        }
    }
    String::new()
}

fn make_generic_browser_svg(label: &str, color: &str) -> String {
    let ch = label.trim().chars().next().unwrap_or('B').to_uppercase().to_string();
    let svg = format!(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='16' fill='{}'/><text x='32' y='42' text-anchor='middle' font-family='Segoe UI, Arial, sans-serif' font-size='30' font-weight='700' fill='#ffffff'>{}</text></svg>",
        color, ch
    );
    format!(
        "data:image/svg+xml;utf8,{}",
        utf8_percent_encode(&svg, NON_ALPHANUMERIC)
    )
}

fn normalize_exe_key(p: &str) -> String {
    p.replace('/', "\\").trim().to_ascii_lowercase()
}

fn resolve_first_file(paths: &[PathBuf]) -> Option<String> {
    for p in paths {
        if p.is_file() {
            return Some(p.to_string_lossy().replace('/', "\\"));
        }
    }
    None
}

fn resolve_first_dir(paths: &[PathBuf]) -> Option<String> {
    for p in paths {
        if p.is_dir() {
            return Some(p.to_string_lossy().replace('/', "\\"));
        }
    }
    None
}

fn get_known_browser_specs() -> Vec<KnownBrowserSpec> {
    let local = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default());
    let roaming = PathBuf::from(std::env::var("APPDATA").unwrap_or_default());
    let pf = PathBuf::from(std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into()));
    let pf86 = PathBuf::from(std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into()));
    let userprofile = PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default());

    vec![
        KnownBrowserSpec {
            browser_type: "chrome",
            browser_name: "Google Chrome",
            short_name: "Chrome",
            engine: "chromium",
            exe_candidates: vec![
                pf.join("Google/Chrome/Application/chrome.exe"),
                pf86.join("Google/Chrome/Application/chrome.exe"),
                local.join("Google/Chrome/Application/chrome.exe"),
            ],
            user_data_candidates: vec![local.join("Google/Chrome/User Data")],
            icon_file: "chrome.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#1A73E8",
            install_url: "https://www.google.com/chrome/",
        },
        KnownBrowserSpec {
            browser_type: "edge",
            browser_name: "Microsoft Edge",
            short_name: "Edge",
            engine: "chromium",
            exe_candidates: vec![
                pf86.join("Microsoft/Edge/Application/msedge.exe"),
                pf.join("Microsoft/Edge/Application/msedge.exe"),
                local.join("Microsoft/Edge/Application/msedge.exe"),
            ],
            user_data_candidates: vec![local.join("Microsoft/Edge/User Data")],
            icon_file: "edge.png",
            private_flag: Some("-inprivate"),
            extra_args: vec![],
            default_color: "#0078D4",
            install_url: "https://www.microsoft.com/edge/download",
        },
        KnownBrowserSpec {
            browser_type: "brave",
            browser_name: "Brave Browser",
            short_name: "Brave",
            engine: "chromium",
            exe_candidates: vec![
                pf.join("BraveSoftware/Brave-Browser/Application/brave.exe"),
                pf86.join("BraveSoftware/Brave-Browser/Application/brave.exe"),
                local.join("BraveSoftware/Brave-Browser/Application/brave.exe"),
            ],
            user_data_candidates: vec![local.join("BraveSoftware/Brave-Browser/User Data")],
            icon_file: "brave.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#FB542B",
            install_url: "https://brave.com/download/",
        },
        KnownBrowserSpec {
            browser_type: "vivaldi",
            browser_name: "Vivaldi",
            short_name: "Vivaldi",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Vivaldi/Application/vivaldi.exe"),
                pf.join("Vivaldi/Application/vivaldi.exe"),
                pf86.join("Vivaldi/Application/vivaldi.exe"),
            ],
            user_data_candidates: vec![local.join("Vivaldi/User Data")],
            icon_file: "vivaldi.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#EF3939",
            install_url: "https://vivaldi.com/download/",
        },
        KnownBrowserSpec {
            browser_type: "opera",
            browser_name: "Opera",
            short_name: "Opera",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Programs/Opera/opera.exe"),
                local.join("Programs/Opera/launcher.exe"),
                pf.join("Opera/opera.exe"),
                pf.join("Opera/launcher.exe"),
            ],
            user_data_candidates: vec![roaming.join("Opera Software/Opera Stable")],
            icon_file: "opera.png",
            private_flag: Some("--private"),
            extra_args: vec![],
            default_color: "#FF1B2D",
            install_url: "https://www.opera.com/download",
        },
        KnownBrowserSpec {
            browser_type: "opera-gx",
            browser_name: "Opera GX",
            short_name: "Opera GX",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Programs/Opera GX/opera.exe"),
                local.join("Programs/Opera GX/launcher.exe"),
                pf.join("Opera GX/opera.exe"),
            ],
            user_data_candidates: vec![roaming.join("Opera Software/Opera GX Stable")],
            icon_file: "opera-gx.png",
            private_flag: Some("--private"),
            extra_args: vec![],
            default_color: "#FA1E4E",
            install_url: "https://www.opera.com/gx",
        },
        KnownBrowserSpec {
            browser_type: "dia",
            browser_name: "Dia Browser",
            short_name: "Dia",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Dia/Application/dia.exe"),
                pf.join("Dia/Application/dia.exe"),
            ],
            user_data_candidates: vec![local.join("Dia/User Data")],
            icon_file: "dia.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#4F46E5",
            install_url: "https://diabrowser.com/",
        },
        KnownBrowserSpec {
            browser_type: "arc",
            browser_name: "Arc Browser",
            short_name: "Arc",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Arc/Application/arc.exe"),
                pf.join("Arc/Application/arc.exe"),
            ],
            user_data_candidates: vec![local.join("Arc/User Data")],
            icon_file: "arc.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#5B6CFF",
            install_url: "",
        },
        KnownBrowserSpec {
            browser_type: "shift",
            browser_name: "Shift Browser",
            short_name: "Shift",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Shift/chromium/shift.exe"),
                pf.join("Shift/shift.exe"),
            ],
            user_data_candidates: vec![local.join("Shift/User Data")],
            icon_file: "shift.png",
            private_flag: Some("--incognito"),
            extra_args: vec!["--no-sandbox"],
            default_color: "#E040FB",
            install_url: "https://shift.com/download/",
        },
        KnownBrowserSpec {
            browser_type: "chromium",
            browser_name: "Chromium",
            short_name: "Chromium",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Chromium/Application/chrome.exe"),
                pf.join("Chromium/Application/chrome.exe"),
            ],
            user_data_candidates: vec![local.join("Chromium/User Data")],
            icon_file: "chromium.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#4587F4",
            install_url: "https://www.chromium.org/getting-involved/download-chromium/",
        },
        KnownBrowserSpec {
            browser_type: "thorium",
            browser_name: "Thorium",
            short_name: "Thorium",
            engine: "chromium",
            exe_candidates: vec![
                local.join("Thorium/Application/thorium.exe"),
                pf.join("Thorium/Application/thorium.exe"),
            ],
            user_data_candidates: vec![local.join("Thorium/User Data")],
            icon_file: "thorium.png",
            private_flag: Some("--incognito"),
            extra_args: vec![],
            default_color: "#0F9D58",
            install_url: "https://thorium.rocks/",
        },
        KnownBrowserSpec {
            browser_type: "firefox",
            browser_name: "Mozilla Firefox",
            short_name: "Firefox",
            engine: "gecko",
            exe_candidates: vec![
                pf.join("Mozilla Firefox/firefox.exe"),
                pf86.join("Mozilla Firefox/firefox.exe"),
                local.join("Mozilla Firefox/firefox.exe"),
            ],
            user_data_candidates: vec![roaming.join("Mozilla/Firefox")],
            icon_file: "firefox.png",
            private_flag: Some("-private-window"),
            extra_args: vec![],
            default_color: "#FF7139",
            install_url: "https://www.mozilla.org/firefox/new/",
        },
        KnownBrowserSpec {
            browser_type: "tor",
            browser_name: "Tor Browser",
            short_name: "Tor",
            engine: "gecko",
            exe_candidates: vec![
                local.join("Tor Browser/Browser/firefox.exe"),
                userprofile.join("Desktop/Tor Browser/Browser/firefox.exe"),
                userprofile.join("Tor Browser/Browser/firefox.exe"),
                pf.join("Tor Browser/Browser/firefox.exe"),
                pf86.join("Tor Browser/Browser/firefox.exe"),
            ],
            user_data_candidates: vec![
                local.join("Tor Browser/Browser/TorBrowser/Data/Browser"),
                userprofile.join("Desktop/Tor Browser/Browser/TorBrowser/Data/Browser"),
            ],
            icon_file: "tor.png",
            private_flag: None,
            extra_args: vec![],
            default_color: "#7D4698",
            install_url: "https://www.torproject.org/download/",
        },
        KnownBrowserSpec {
            browser_type: "zen",
            browser_name: "Zen Browser",
            short_name: "Zen",
            engine: "gecko",
            exe_candidates: vec![
                pf.join("Zen Browser/zen.exe"),
                local.join("Zen Browser/zen.exe"),
                local.join("Programs/Zen Browser/zen.exe"),
            ],
            user_data_candidates: vec![roaming.join("zen")],
            icon_file: "zen.png",
            private_flag: Some("-private-window"),
            extra_args: vec![],
            default_color: "#6E56CF",
            install_url: "https://zen-browser.app/download/",
        },
        KnownBrowserSpec {
            browser_type: "floorp",
            browser_name: "Floorp",
            short_name: "Floorp",
            engine: "gecko",
            exe_candidates: vec![
                pf.join("Ablaze Floorp/floorp.exe"),
                local.join("Ablaze Floorp/floorp.exe"),
            ],
            user_data_candidates: vec![roaming.join("Floorp")],
            icon_file: "floorp.png",
            private_flag: Some("-private-window"),
            extra_args: vec![],
            default_color: "#00A2E8",
            install_url: "https://floorp.app/download",
        },
        KnownBrowserSpec {
            browser_type: "librewolf",
            browser_name: "LibreWolf",
            short_name: "LibreWolf",
            engine: "gecko",
            exe_candidates: vec![
                pf.join("LibreWolf/librewolf.exe"),
                local.join("LibreWolf/librewolf.exe"),
            ],
            user_data_candidates: vec![roaming.join("LibreWolf")],
            icon_file: "librewolf.png",
            private_flag: Some("-private-window"),
            extra_args: vec![],
            default_color: "#00ACFF",
            install_url: "https://librewolf.net/installation/windows/",
        },
        KnownBrowserSpec {
            browser_type: "waterfox",
            browser_name: "Waterfox",
            short_name: "Waterfox",
            engine: "gecko",
            exe_candidates: vec![
                pf.join("Waterfox/waterfox.exe"),
                local.join("Waterfox/waterfox.exe"),
            ],
            user_data_candidates: vec![roaming.join("Waterfox")],
            icon_file: "waterfox.png",
            private_flag: Some("-private-window"),
            extra_args: vec![],
            default_color: "#0073E6",
            install_url: "https://www.waterfox.net/download/",
        },
    ]
}

struct RegistryBrowserEntry {
    display_name: String,
    exe_path: String,
}

fn extract_exe_from_cmd(cmd: &str) -> Option<String> {
    let trimmed = cmd.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some(rest) = trimmed.strip_prefix('"') {
        if let Some(end) = rest.find('"') {
            let candidate = &rest[..end];
            if candidate.to_ascii_lowercase().ends_with(".exe") {
                return Some(candidate.to_string());
            }
        }
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(idx) = lower.find(".exe") {
        let slice = trimmed[..idx + 4].trim_start_matches(['"', '\'']);
        return Some(slice.to_string());
    }
    None
}

fn scan_windows_registry_browsers() -> Vec<RegistryBrowserEntry> {
    let mut results = Vec::new();
    let hives = [
        (RegKey::predef(HKEY_CURRENT_USER), r"SOFTWARE\Clients\StartMenuInternet"),
        (RegKey::predef(HKEY_LOCAL_MACHINE), r"SOFTWARE\Clients\StartMenuInternet"),
        (RegKey::predef(HKEY_LOCAL_MACHINE), r"SOFTWARE\WOW6432Node\Clients\StartMenuInternet"),
    ];

    let mut seen_keys = HashSet::new();
    for (hive, sub) in hives {
        let Ok(root) = hive.open_subkey_with_flags(sub, KEY_READ) else {
            continue;
        };
        for key_name in root.enum_keys().flatten() {
            let lower_key = key_name.to_ascii_lowercase();
            if lower_key.contains("browserpicker") || lower_key.contains("browsertamer") {
                continue;
            }
            if !seen_keys.insert(lower_key) {
                continue;
            }
            let Ok(bkey) = root.open_subkey_with_flags(&key_name, KEY_READ) else {
                continue;
            };
            let display_name: String = bkey
                .get_value("")
                .ok()
                .filter(|s: &String| !s.is_empty())
                .unwrap_or_else(|| key_name.trim_end_matches(".exe").to_string());

            let Ok(cmd_key) = bkey.open_subkey_with_flags(r"shell\open\command", KEY_READ) else {
                continue;
            };
            let Ok(cmd_val) = cmd_key.get_value::<String, _>("") else {
                continue;
            };
            let Some(exe_path) = extract_exe_from_cmd(&cmd_val) else {
                continue;
            };
            let base = Path::new(&exe_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            if matches!(base.as_str(), "browserpicker.exe" | "bt.exe" | "iexplore.exe" | "electron.exe") {
                continue;
            }
            if !Path::new(&exe_path).is_file() {
                continue;
            }
            results.push(RegistryBrowserEntry { display_name, exe_path });
        }
    }
    results
}

fn build_short_name(name: &str) -> String {
    let mut s = name.to_string();
    for prefix in ["Google ", "Microsoft ", "Mozilla "] {
        if s.to_ascii_lowercase().starts_with(&prefix.to_ascii_lowercase()) {
            s = s[prefix.len()..].to_string();
        }
    }
    if s.to_ascii_lowercase().ends_with(" browser") {
        s.truncate(s.len() - " browser".len());
    }
    let trimmed = s.trim().to_string();
    if trimmed.is_empty() {
        name.to_string()
    } else {
        trimmed
    }
}

fn slugify_browser_type(name: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for ch in name.to_ascii_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash && !out.is_empty() {
            out.push('-');
            prev_dash = true;
        }
    }
    let trimmed = out.trim_matches('-').to_string();
    if trimmed.is_empty() {
        "other".to_string()
    } else {
        trimmed
    }
}

pub fn discover_installed_browsers() -> Vec<InstalledBrowser> {
    let specs = get_known_browser_specs();
    let config: AppConfig = load_config();
    let registry_entries = scan_windows_registry_browsers();

    let mut discovered = Vec::new();
    let mut seen_exe_paths = HashSet::new();
    let mut seen_types = HashSet::new();

    for spec in &specs {
        let mut exe_path = resolve_first_file(&spec.exe_candidates);
        if exe_path.is_none() {
            for r in &registry_entries {
                if seen_exe_paths.contains(&normalize_exe_key(&r.exe_path)) {
                    continue;
                }
                let reg_base = Path::new(&r.exe_path)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_ascii_lowercase())
                    .unwrap_or_default();
                let cand_match = spec.exe_candidates.iter().any(|c| {
                    c.file_name()
                        .map(|n| n.to_string_lossy().to_ascii_lowercase() == reg_base)
                        .unwrap_or(false)
                });
                if cand_match || r.display_name.eq_ignore_ascii_case(spec.browser_name) {
                    exe_path = Some(r.exe_path.clone());
                    break;
                }
            }
        }
        let Some(exe) = exe_path else { continue };
        if !seen_exe_paths.insert(normalize_exe_key(&exe)) {
            continue;
        }
        seen_types.insert(spec.browser_type.to_string());

        let badge = load_embedded_png(spec.icon_file);
        let badge_png = if badge.is_empty() {
            make_generic_browser_svg(spec.short_name, spec.default_color)
        } else {
            badge
        };

        let user_data_dir = resolve_first_dir(&spec.user_data_candidates)
            .or_else(|| spec.user_data_candidates.first().map(|p| p.to_string_lossy().into_owned()));

        let extra_args = if spec.extra_args.is_empty() {
            None
        } else {
            Some(spec.extra_args.iter().map(|s| (*s).to_string()).collect())
        };

        discovered.push(InstalledBrowser {
            browser_type: spec.browser_type.to_string(),
            browser_name: spec.browser_name.to_string(),
            short_name: spec.short_name.to_string(),
            exe_path: exe,
            user_data_dir,
            engine: spec.engine.to_string(),
            badge_png,
            private_flag: spec.private_flag.map(|s| s.to_string()),
            extra_args,
            default_color: spec.default_color.to_string(),
            is_custom: None,
        });
    }

    let local = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default());
    let roaming = PathBuf::from(std::env::var("APPDATA").unwrap_or_default());

    for reg in &registry_entries {
        let norm_exe = normalize_exe_key(&reg.exe_path);
        if !seen_exe_paths.insert(norm_exe) {
            continue;
        }
        let short_name = build_short_name(&reg.display_name);
        let mut b_type = slugify_browser_type(&short_name);
        if seen_types.contains(&b_type) {
            b_type = format!("{}-reg", b_type);
        }
        seen_types.insert(b_type.clone());

        let color = get_initial_color(&reg.display_name);
        let clean_name = reg.display_name.trim_end_matches("Browser").trim().to_string();

        let exe_dir = Path::new(&reg.exe_path).parent().unwrap_or_else(|| Path::new(""));
        let chromium_ud = resolve_first_dir(&[
            exe_dir.join("..").join("User Data"),
            local.join(&clean_name).join("User Data"),
            local.join(&reg.display_name).join("User Data"),
        ]);
        let gecko_ud = resolve_first_dir(&[roaming.join(&clean_name), roaming.join(&reg.display_name)]);

        let (engine, user_data_dir) = if let Some(ud) = chromium_ud {
            ("chromium".to_string(), Some(ud))
        } else if let Some(gd) = gecko_ud {
            if Path::new(&gd).join("profiles.ini").is_file() {
                ("gecko".to_string(), Some(gd))
            } else {
                ("other".to_string(), Some(gd))
            }
        } else {
            ("other".to_string(), None)
        };

        let private_flag = match engine.as_str() {
            "chromium" => Some("--incognito".to_string()),
            "gecko" => Some("-private-window".to_string()),
            _ => None,
        };

        discovered.push(InstalledBrowser {
            browser_type: b_type,
            browser_name: reg.display_name.clone(),
            short_name: short_name.clone(),
            exe_path: reg.exe_path.clone(),
            user_data_dir,
            engine,
            badge_png: make_generic_browser_svg(&short_name, &color),
            private_flag,
            extra_args: None,
            default_color: color,
            is_custom: None,
        });
    }

    for cb in &config.custom_browsers {
        if cb.exe_path.is_empty() || !Path::new(&cb.exe_path).is_file() {
            continue;
        }
        if !seen_exe_paths.insert(normalize_exe_key(&cb.exe_path)) {
            continue;
        }
        let b_type = if cb.browser_type.is_empty() {
            cb.id.clone()
        } else {
            cb.browser_type.clone()
        };
        let short_name = build_short_name(&cb.name);
        let color = get_initial_color(&cb.name);
        let bundled = load_embedded_png(&format!("{}.png", b_type));
        let badge_png = if bundled.is_empty() {
            make_generic_browser_svg(&short_name, &color)
        } else {
            bundled
        };
        let engine = if b_type == "firefox" {
            "gecko"
        } else if cb.is_chromium {
            "chromium"
        } else {
            "other"
        };
        let private_flag = if b_type == "firefox" {
            Some("-private-window".to_string())
        } else if cb.is_chromium {
            Some("--incognito".to_string())
        } else {
            None
        };

        discovered.push(InstalledBrowser {
            browser_type: b_type,
            browser_name: cb.name.clone(),
            short_name,
            exe_path: cb.exe_path.clone(),
            user_data_dir: cb.user_data_path.clone(),
            engine: engine.to_string(),
            badge_png,
            private_flag,
            extra_args: None,
            default_color: color,
            is_custom: Some(true),
        });
    }

    discovered
}

fn parse_firefox_profiles_ini(user_data_dir: &str) -> Vec<String> {
    let ini_path = Path::new(user_data_dir).join("profiles.ini");
    let Ok(raw) = fs::read_to_string(ini_path) else {
        return Vec::new();
    };
    let mut names = Vec::new();
    let mut in_profile = false;
    let mut current_name = String::new();

    for raw_line in raw.lines() {
        let line = raw_line.trim();
        if line.starts_with('[') && line.ends_with(']') {
            if in_profile && !current_name.is_empty() {
                names.push(std::mem::take(&mut current_name));
            }
            in_profile = line.to_ascii_lowercase().starts_with("[profile");
            current_name.clear();
        } else if in_profile {
            if let Some(rest) = line.strip_prefix("Name=").or_else(|| line.strip_prefix("name=")) {
                current_name = rest.trim().to_string();
            }
        }
    }
    if in_profile && !current_name.is_empty() {
        names.push(current_name);
    }
    names
}

pub fn discover_all_profiles(installed_override: Option<&[InstalledBrowser]>) -> Vec<ProfileItem> {
    let owned_installed;
    let installed_browsers: &[InstalledBrowser] = match installed_override {
        Some(slice) => slice,
        None => {
            owned_installed = discover_installed_browsers();
            &owned_installed
        }
    };

    let incognito_avatar = load_embedded_svg("incognito.svg");
    let inprivate_avatar = load_embedded_svg("inprivate.svg");
    let config = load_config();

    let mut installed_by_type: HashMap<&str, &InstalledBrowser> = HashMap::new();
    for b in installed_browsers {
        installed_by_type.insert(b.browser_type.as_str(), b);
    }

    let mut profiles: Vec<ProfileItem> = Vec::new();

    for browser in installed_browsers {
        if browser.is_custom == Some(true) {
            continue;
        }
        let extra = browser.extra_args.clone().unwrap_or_default();

        if browser.engine == "chromium" {
            let mut added = false;
            if let Some(ud) = &browser.user_data_dir {
                let ls_path = Path::new(ud).join("Local State");
                if let Ok(raw) = fs::read_to_string(&ls_path) {
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                        if let Some(info_cache) = json
                            .get("profile")
                            .and_then(|p| p.get("info_cache"))
                            .and_then(|c| c.as_object())
                        {
                            for (dir, info) in info_cache {
                                let mut avatar_b64: Option<String> = None;
                                let mut candidates = Vec::new();
                                if let Some(gaia_file) = info.get("gaia_picture_file_name").and_then(|v| v.as_str()) {
                                    if !gaia_file.is_empty() {
                                        candidates.push(gaia_file.to_string());
                                    }
                                }
                                candidates.push("Edge Profile Picture.png".to_string());
                                candidates.push("Google Profile Picture.png".to_string());

                                for fname in candidates {
                                    let p = Path::new(ud).join(dir).join(fname);
                                    if let Ok(bytes) = fs::read(&p) {
                                        avatar_b64 = Some(format!("data:image/png;base64,{}", BASE64.encode(bytes)));
                                        break;
                                    }
                                }

                                let nickname = info
                                    .get("name")
                                    .and_then(|v| v.as_str())
                                    .filter(|s| !s.is_empty())
                                    .unwrap_or(dir.as_str())
                                    .to_string();
                                let display_name = info
                                    .get("gaia_name")
                                    .and_then(|v| v.as_str())
                                    .filter(|s| !s.is_empty())
                                    .map(|s| s.to_string())
                                    .unwrap_or_else(|| nickname.clone());
                                let email = info
                                    .get("user_name")
                                    .and_then(|v| v.as_str())
                                    .filter(|s| !s.is_empty())
                                    .map(|s| s.to_string())
                                    .unwrap_or_else(|| {
                                        if browser.browser_type == "shift" {
                                            "Workstation Spaces".to_string()
                                        } else {
                                            String::new()
                                        }
                                    });

                                let mut launch_args = vec![browser.exe_path.clone()];
                                launch_args.extend(extra.clone());
                                launch_args.push(format!("--profile-directory={}", dir));

                                let initials_val = get_initials(if display_name.is_empty() { &nickname } else { &display_name });
                                profiles.push(ProfileItem {
                                    id: format!("{}-{}", browser.browser_type, dir),
                                    browser_type: browser.browser_type.clone(),
                                    browser_name: browser.browser_name.clone(),
                                    profile_dir: dir.clone(),
                                    nickname: nickname.clone(),
                                    display_name,
                                    email,
                                    avatar_base64: avatar_b64,
                                    initials: initials_val,
                                    initial_color: get_initial_color(&nickname),
                                    badge_png: browser.badge_png.clone(),
                                    exe_path: browser.exe_path.clone(),
                                    launch_args,
                                });
                                added = true;
                            }
                        }
                    }
                }
            }

            if !added {
                let mut launch_args = vec![browser.exe_path.clone()];
                launch_args.extend(extra.clone());
                launch_args.push("--profile-directory=Default".to_string());
                let nickname = if browser.short_name == "Shift" {
                    "Shift Workstation".to_string()
                } else {
                    format!("{} Default", browser.short_name)
                };
                profiles.push(ProfileItem {
                    id: format!("{}-Default", browser.browser_type),
                    browser_type: browser.browser_type.clone(),
                    browser_name: browser.browser_name.clone(),
                    profile_dir: "Default".to_string(),
                    nickname,
                    display_name: browser.browser_name.clone(),
                    email: "Default Profile".to_string(),
                    avatar_base64: None,
                    initials: get_initials(&browser.short_name),
                    initial_color: browser.default_color.clone(),
                    badge_png: browser.badge_png.clone(),
                    exe_path: browser.exe_path.clone(),
                    launch_args,
                });
            }

            if let Some(pflag) = &browser.private_flag {
                let is_inprivate = browser.browser_type == "edge";
                let mut launch_args = vec![browser.exe_path.clone()];
                launch_args.extend(extra);
                launch_args.push(pflag.clone());
                profiles.push(ProfileItem {
                    id: format!(
                        "{}-{}",
                        browser.browser_type,
                        if is_inprivate { "inprivate" } else { "incognito" }
                    ),
                    browser_type: browser.browser_type.clone(),
                    browser_name: browser.browser_name.clone(),
                    profile_dir: if is_inprivate { "InPrivate" } else { "Incognito" }.to_string(),
                    nickname: format!(
                        "{} {}",
                        browser.short_name,
                        if is_inprivate { "InPrivate" } else { "Incognito" }
                    ),
                    display_name: if is_inprivate { "InPrivate Window" } else { "Incognito Window" }.to_string(),
                    email: "Private Browsing".to_string(),
                    avatar_base64: Some(if is_inprivate {
                        inprivate_avatar.clone()
                    } else {
                        incognito_avatar.clone()
                    }),
                    initials: "IN".to_string(),
                    initial_color: if is_inprivate { "#002050" } else { "#202124" }.to_string(),
                    badge_png: browser.badge_png.clone(),
                    exe_path: browser.exe_path.clone(),
                    launch_args,
                });
            }
        } else if browser.engine == "gecko" {
            let ini_profiles = browser
                .user_data_dir
                .as_deref()
                .map(parse_firefox_profiles_ini)
                .unwrap_or_default();
            if !ini_profiles.is_empty() {
                for gp in ini_profiles {
                    let mut launch_args = vec![browser.exe_path.clone()];
                    launch_args.extend(extra.clone());
                    launch_args.push("-P".to_string());
                    launch_args.push(gp.clone());
                    profiles.push(ProfileItem {
                        id: format!("{}-{}", browser.browser_type, gp),
                        browser_type: browser.browser_type.clone(),
                        browser_name: browser.browser_name.clone(),
                        profile_dir: gp.clone(),
                        nickname: format!("{} ({})", browser.short_name, gp),
                        display_name: gp.clone(),
                        email: browser.browser_name.clone(),
                        avatar_base64: None,
                        initials: get_initials(&gp),
                        initial_color: browser.default_color.clone(),
                        badge_png: browser.badge_png.clone(),
                        exe_path: browser.exe_path.clone(),
                        launch_args,
                    });
                }
            } else {
                let mut launch_args = vec![browser.exe_path.clone()];
                launch_args.extend(extra.clone());
                profiles.push(ProfileItem {
                    id: format!("{}-default", browser.browser_type),
                    browser_type: browser.browser_type.clone(),
                    browser_name: browser.browser_name.clone(),
                    profile_dir: "default".to_string(),
                    nickname: format!("{} Default", browser.short_name),
                    display_name: browser.browser_name.clone(),
                    email: "Default Profile".to_string(),
                    avatar_base64: None,
                    initials: get_initials(&browser.short_name),
                    initial_color: browser.default_color.clone(),
                    badge_png: browser.badge_png.clone(),
                    exe_path: browser.exe_path.clone(),
                    launch_args,
                });
            }

            if let Some(pflag) = &browser.private_flag {
                let mut launch_args = vec![browser.exe_path.clone()];
                launch_args.extend(extra);
                launch_args.push(pflag.clone());
                profiles.push(ProfileItem {
                    id: format!("{}-private", browser.browser_type),
                    browser_type: browser.browser_type.clone(),
                    browser_name: browser.browser_name.clone(),
                    profile_dir: "Private".to_string(),
                    nickname: format!("{} Private", browser.short_name),
                    display_name: "Private Window".to_string(),
                    email: "Private Browsing".to_string(),
                    avatar_base64: Some(incognito_avatar.clone()),
                    initials: "PR".to_string(),
                    initial_color: "#202124".to_string(),
                    badge_png: browser.badge_png.clone(),
                    exe_path: browser.exe_path.clone(),
                    launch_args,
                });
            }
        } else {
            let mut launch_args = vec![browser.exe_path.clone()];
            launch_args.extend(extra);
            profiles.push(ProfileItem {
                id: format!("{}-default", browser.browser_type),
                browser_type: browser.browser_type.clone(),
                browser_name: browser.browser_name.clone(),
                profile_dir: "Default".to_string(),
                nickname: browser.browser_name.clone(),
                display_name: browser.browser_name.clone(),
                email: "Browser".to_string(),
                avatar_base64: None,
                initials: get_initials(&browser.short_name),
                initial_color: browser.default_color.clone(),
                badge_png: browser.badge_png.clone(),
                exe_path: browser.exe_path.clone(),
                launch_args,
            });
        }
    }

    for cb in &config.custom_browsers {
        if cb.exe_path.is_empty() || !Path::new(&cb.exe_path).is_file() {
            continue;
        }
        let b_type = if cb.browser_type.is_empty() {
            cb.id.as_str()
        } else {
            cb.browser_type.as_str()
        };
        let Some(meta) = installed_by_type.get(b_type) else {
            continue;
        };
        if meta.is_custom != Some(true) {
            continue;
        }

        if !cb.profiles.is_empty() {
            for cp in &cb.profiles {
                let mut args = vec![cb.exe_path.clone()];
                if !cp.launch_arg.is_empty() {
                    args.push(cp.launch_arg.clone());
                }
                profiles.push(ProfileItem {
                    id: format!("custom-{}-{}", cb.id, cp.id),
                    browser_type: b_type.to_string(),
                    browser_name: cb.name.clone(),
                    profile_dir: cp.profile_dir.clone(),
                    nickname: format!("{} ({})", cb.name, cp.name),
                    display_name: cp.name.clone(),
                    email: cb.name.clone(),
                    avatar_base64: None,
                    initials: get_initials(if cp.name.is_empty() { &cb.name } else { &cp.name }),
                    initial_color: get_initial_color(&cb.name),
                    badge_png: meta.badge_png.clone(),
                    exe_path: cb.exe_path.clone(),
                    launch_args: args,
                });
            }
        } else {
            profiles.push(ProfileItem {
                id: format!("custom-{}", cb.id),
                browser_type: b_type.to_string(),
                browser_name: cb.name.clone(),
                profile_dir: "Default".to_string(),
                nickname: cb.name.clone(),
                display_name: cb.name.clone(),
                email: "Custom Browser".to_string(),
                avatar_base64: None,
                initials: get_initials(&cb.name),
                initial_color: get_initial_color(&cb.name),
                badge_png: meta.badge_png.clone(),
                exe_path: cb.exe_path.clone(),
                launch_args: vec![cb.exe_path.clone()],
            });
        }
    }

    for cp in &config.custom_profiles {
        let b_type = if cp.browser_type.is_empty() {
            "chrome"
        } else {
            cp.browser_type.as_str()
        };
        let Some(installed) = installed_by_type.get(b_type).copied() else {
            continue;
        };
        if !Path::new(&installed.exe_path).is_file() {
            continue;
        }
        let mut launch_args = vec![installed.exe_path.clone()];
        if installed.engine == "gecko" {
            launch_args.push("-P".to_string());
            launch_args.push(cp.profile_dir.clone());
        } else {
            if let Some(extra) = &installed.extra_args {
                launch_args.extend(extra.clone());
            }
            launch_args.push(format!("--profile-directory={}", cp.profile_dir));
        }

        profiles.push(ProfileItem {
            id: cp.id.clone(),
            browser_type: installed.browser_type.clone(),
            browser_name: installed.browser_name.clone(),
            profile_dir: cp.profile_dir.clone(),
            nickname: cp.nickname.clone(),
            display_name: cp.nickname.clone(),
            email: format!("{} Custom Profile", installed.browser_name),
            avatar_base64: None,
            initials: get_initials(&cp.nickname),
            initial_color: cp
                .avatar_color
                .clone()
                .unwrap_or_else(|| get_initial_color(&cp.nickname)),
            badge_png: installed.badge_png.clone(),
            exe_path: installed.exe_path.clone(),
            launch_args,
        });
    }

    for p in &mut profiles {
        if let Some(alias) = config.profile_aliases.get(&p.id) {
            if !alias.is_empty() {
                p.nickname = alias.clone();
                p.display_name = alias.clone();
            }
        }
        if let Some(avatar) = config.profile_avatars.get(&p.id) {
            if !avatar.is_empty() {
                p.avatar_base64 = Some(avatar.clone());
            }
        }
    }

    let deleted: HashSet<&str> = config.deleted_profile_ids.iter().map(|s| s.as_str()).collect();
    let mut active: Vec<ProfileItem> = profiles
        .into_iter()
        .filter(|p| !deleted.contains(p.id.as_str()))
        .collect();

    let is_private_name = |name: &str| {
        let l = name.to_ascii_lowercase();
        l.contains("incognito") || l.contains("inprivate") || l.split_whitespace().any(|w| w == "private")
    };

    active.sort_by(|a, b| {
        let a_meet = a.nickname.to_ascii_lowercase().contains("meet");
        let b_meet = b.nickname.to_ascii_lowercase().contains("meet");
        match (a_meet, b_meet) {
            (true, false) => return std::cmp::Ordering::Less,
            (false, true) => return std::cmp::Ordering::Greater,
            _ => {}
        }
        let a_priv = is_private_name(&a.nickname);
        let b_priv = is_private_name(&b.nickname);
        match (a_priv, b_priv) {
            (true, false) => return std::cmp::Ordering::Less,
            (false, true) => return std::cmp::Ordering::Greater,
            _ => {}
        }
        a.nickname.cmp(&b.nickname)
    });

    active
}

pub fn discover_browser_catalog(
    installed: &[InstalledBrowser],
    profiles: &[ProfileItem],
) -> Vec<BrowserCatalogItem> {
    let specs = get_known_browser_specs();
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for p in profiles {
        *counts.entry(p.browser_type.as_str()).or_insert(0) += 1;
    }

    let mut catalog = Vec::new();
    let mut seen_types = HashSet::new();

    for b in installed {
        seen_types.insert(b.browser_type.as_str());
        let install_url = specs
            .iter()
            .find(|s| s.browser_type == b.browser_type)
            .map(|s| s.install_url.to_string());
        catalog.push(BrowserCatalogItem {
            browser_type: b.browser_type.clone(),
            browser_name: b.browser_name.clone(),
            short_name: b.short_name.clone(),
            engine: b.engine.clone(),
            badge_png: b.badge_png.clone(),
            default_color: b.default_color.clone(),
            installed: true,
            exe_path: Some(b.exe_path.clone()),
            profile_count: counts.get(b.browser_type.as_str()).copied().unwrap_or(0),
            install_url,
            is_custom: b.is_custom,
        });
    }

    for spec in &specs {
        if seen_types.contains(spec.browser_type) || spec.install_url.is_empty() {
            continue;
        }
        let bundled = load_embedded_png(spec.icon_file);
        let badge_png = if bundled.is_empty() {
            make_generic_browser_svg(spec.short_name, spec.default_color)
        } else {
            bundled
        };
        catalog.push(BrowserCatalogItem {
            browser_type: spec.browser_type.to_string(),
            browser_name: spec.browser_name.to_string(),
            short_name: spec.short_name.to_string(),
            engine: spec.engine.to_string(),
            badge_png,
            default_color: spec.default_color.to_string(),
            installed: false,
            exe_path: None,
            profile_count: 0,
            install_url: Some(spec.install_url.to_string()),
            is_custom: None,
        });
    }

    catalog
}
