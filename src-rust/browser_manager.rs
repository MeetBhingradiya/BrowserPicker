use crate::config::load_config;
use crate::discovery::discover_installed_browsers;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn get_user_data_dir(browser_type: &str) -> Option<String> {
    let norm = browser_type.to_ascii_lowercase();
    let installed = discover_installed_browsers();
    if let Some(m) = installed.iter().find(|b| b.browser_type.eq_ignore_ascii_case(&norm)) {
        if let Some(ud) = &m.user_data_dir {
            return Some(ud.clone());
        }
    }

    let local = PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default());
    if norm == "chrome" || norm.contains("chrome") {
        return Some(local.join("Google/Chrome/User Data").to_string_lossy().into_owned());
    }
    if norm == "edge" || norm.contains("edge") || norm.contains("msedge") {
        return Some(local.join("Microsoft/Edge/User Data").to_string_lossy().into_owned());
    }
    if norm == "shift" {
        return Some(local.join("Shift/User Data").to_string_lossy().into_owned());
    }

    let cfg = load_config();
    for cb in &cfg.custom_browsers {
        if cb.browser_type == norm || cb.id == norm {
            if let Some(ud) = &cb.user_data_path {
                if Path::new(ud).exists() {
                    return Some(ud.clone());
                }
            }
        }
    }
    None
}

pub fn rename_browser_profile(browser_type: &str, profile_dir: &str, new_name: &str) -> bool {
    if browser_type.is_empty() || profile_dir.is_empty() || new_name.is_empty() {
        return false;
    }
    if profile_dir == "Incognito" || profile_dir == "InPrivate" {
        return true;
    }
    let Some(ud) = get_user_data_dir(browser_type) else {
        return false;
    };
    if !Path::new(&ud).exists() {
        return false;
    }

    let mut success = false;

    let ls_path = Path::new(&ud).join("Local State");
    if let Ok(raw) = fs::read_to_string(&ls_path) {
        if let Ok(mut data) = serde_json::from_str::<Value>(&raw) {
            if let Some(entry) = data
                .get_mut("profile")
                .and_then(|p| p.get_mut("info_cache"))
                .and_then(|c| c.get_mut(profile_dir))
                .and_then(|e| e.as_object_mut())
            {
                entry.insert("name".to_string(), json!(new_name));
                if entry.contains_key("shortcut_name") {
                    entry.insert("shortcut_name".to_string(), json!(new_name));
                }
                if let Ok(out) = serde_json::to_string_pretty(&data) {
                    if fs::write(&ls_path, out).is_ok() {
                        success = true;
                    }
                }
            }
        }
    }

    let pref_path = Path::new(&ud).join(profile_dir).join("Preferences");
    if let Ok(raw) = fs::read_to_string(&pref_path) {
        if let Ok(mut data) = serde_json::from_str::<Value>(&raw) {
            if let Some(obj) = data.as_object_mut() {
                let prof = obj.entry("profile").or_insert_with(|| json!({}));
                if let Some(pobj) = prof.as_object_mut() {
                    pobj.insert("name".to_string(), json!(new_name));
                    if let Ok(out) = serde_json::to_string_pretty(&data) {
                        if fs::write(&pref_path, out).is_ok() {
                            success = true;
                        }
                    }
                }
            }
        }
    }

    success
}

pub fn delete_browser_profile(browser_type: &str, profile_dir: &str) -> bool {
    if browser_type.is_empty() || profile_dir.is_empty() {
        return false;
    }
    if profile_dir == "Incognito" || profile_dir == "InPrivate" {
        return true;
    }
    let Some(ud) = get_user_data_dir(browser_type) else {
        return false;
    };
    if !Path::new(&ud).exists() {
        return false;
    }

    let mut success = false;
    let ls_path = Path::new(&ud).join("Local State");
    if let Ok(raw) = fs::read_to_string(&ls_path) {
        if let Ok(mut data) = serde_json::from_str::<Value>(&raw) {
            if let Some(prof) = data.get_mut("profile").and_then(|p| p.as_object_mut()) {
                let removed = prof
                    .get_mut("info_cache")
                    .and_then(|c| c.as_object_mut())
                    .and_then(|c| c.remove(profile_dir))
                    .is_some();
                if removed {
                    if let Some(arr) = prof.get_mut("profiles_order").and_then(|o| o.as_array_mut()) {
                        arr.retain(|v| v.as_str() != Some(profile_dir));
                    }
                    if let Ok(out) = serde_json::to_string_pretty(&data) {
                        if fs::write(&ls_path, out).is_ok() {
                            success = true;
                        }
                    }
                }
            }
        }
    }

    let target_folder = Path::new(&ud).join(profile_dir);
    if target_folder.exists() && fs::remove_dir_all(&target_folder).is_ok() {
        success = true;
    }

    success
}

pub fn create_browser_profile_on_disk(browser_type: &str, profile_dir: &str, name: &str) -> bool {
    if browser_type.is_empty() || profile_dir.is_empty() || name.is_empty() {
        return false;
    }
    let Some(ud) = get_user_data_dir(browser_type) else {
        return false;
    };
    if !Path::new(&ud).exists() {
        return false;
    }

    let target_folder = Path::new(&ud).join(profile_dir);
    let _ = fs::create_dir_all(&target_folder);

    let pref_path = target_folder.join("Preferences");
    let mut pref_data = fs::read_to_string(&pref_path)
        .ok()
        .and_then(|r| serde_json::from_str::<Value>(&r).ok())
        .unwrap_or_else(|| json!({}));
    if let Some(obj) = pref_data.as_object_mut() {
        let prof = obj.entry("profile").or_insert_with(|| json!({}));
        if let Some(pobj) = prof.as_object_mut() {
            pobj.insert("name".to_string(), json!(name));
        }
        if let Ok(out) = serde_json::to_string_pretty(&pref_data) {
            let _ = fs::write(&pref_path, out);
        }
    }

    let ls_path = Path::new(&ud).join("Local State");
    if let Ok(raw) = fs::read_to_string(&ls_path) {
        if let Ok(mut data) = serde_json::from_str::<Value>(&raw) {
            let now_secs = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_secs_f64())
                .unwrap_or(0.0);
            if let Some(root) = data.as_object_mut() {
                let prof = root.entry("profile").or_insert_with(|| json!({}));
                if let Some(pobj) = prof.as_object_mut() {
                    let cache = pobj.entry("info_cache").or_insert_with(|| json!({}));
                    if let Some(cobj) = cache.as_object_mut() {
                        cobj.insert(
                            profile_dir.to_string(),
                            json!({
                                "name": name,
                                "active_time": now_secs,
                                "is_using_default_name": false,
                                "is_using_default_avatar": true,
                                "use_gaia_picture": false
                            }),
                        );
                    }
                    let order = pobj.entry("profiles_order").or_insert_with(|| json!([]));
                    if let Some(arr) = order.as_array_mut() {
                        if !arr.iter().any(|v| v.as_str() == Some(profile_dir)) {
                            arr.push(json!(profile_dir));
                        }
                    }
                }
            }
            if let Ok(out) = serde_json::to_string_pretty(&data) {
                if fs::write(&ls_path, out).is_ok() {
                    return true;
                }
            }
        }
    }

    true
}
