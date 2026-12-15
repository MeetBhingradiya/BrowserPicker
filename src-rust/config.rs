use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouteRule {
    pub id: String,
    pub pattern: String,
    pub profile_id: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomBrowserProfile {
    pub id: String,
    pub name: String,
    pub profile_dir: String,
    pub launch_arg: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomBrowserDef {
    pub id: String,
    pub name: String,
    pub exe_path: String,
    pub browser_type: String,
    pub is_chromium: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user_data_path: Option<String>,
    #[serde(default)]
    pub profiles: Vec<CustomBrowserProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomCreatedProfile {
    pub id: String,
    pub browser_type: String,
    pub nickname: String,
    pub profile_dir: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub avatar_color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default)]
    pub hidden_profile_ids: Vec<String>,
    #[serde(default)]
    pub deleted_profile_ids: Vec<String>,
    #[serde(default)]
    pub profile_aliases: HashMap<String, String>,
    #[serde(default)]
    pub profile_avatars: HashMap<String, String>,
    #[serde(default)]
    pub custom_profiles: Vec<CustomCreatedProfile>,
    #[serde(default)]
    pub rules: Vec<RouteRule>,
    #[serde(default)]
    pub custom_browsers: Vec<CustomBrowserDef>,
    #[serde(default = "default_true")]
    pub auto_clean_trackers: bool,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub show_labels: bool,
}

fn default_true() -> bool {
    true
}

fn default_theme() -> String {
    "auto".to_string()
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            hidden_profile_ids: Vec::new(),
            deleted_profile_ids: Vec::new(),
            profile_aliases: HashMap::new(),
            profile_avatars: HashMap::new(),
            custom_profiles: Vec::new(),
            rules: Vec::new(),
            custom_browsers: Vec::new(),
            auto_clean_trackers: true,
            theme: "auto".to_string(),
            show_labels: false,
        }
    }
}

pub fn resolve_config_path() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sidecar = dir.join("config.json");
            if sidecar.exists() {
                return sidecar;
            }
        }
    }

    let dev_config = PathBuf::from(r"M:\Workspace\BrowserPicker\config.json");
    if dev_config.exists() {
        return dev_config;
    }

    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join("Browser Picker").join("config.json");
    }

    PathBuf::from("config.json")
}

pub fn load_config() -> AppConfig {
    let path = resolve_config_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(parsed) = serde_json::from_str::<AppConfig>(&raw) {
            return parsed;
        }
    }
    AppConfig::default()
}

pub fn save_config(cfg: &AppConfig) {
    let path = resolve_config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(&path, json);
    }
}
