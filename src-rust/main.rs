#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod browser_manager;
mod config;
mod discovery;
mod updater;
mod url_cleaner;
mod win_reg;

use crate::browser_manager::{
    create_browser_profile_on_disk, delete_browser_profile, rename_browser_profile,
};
use crate::config::{load_config, save_config, AppConfig, CustomCreatedProfile};
use crate::discovery::{
    discover_all_profiles, discover_browser_catalog, discover_installed_browsers, InstalledBrowser,
    ProfileItem,
};
use crate::updater::{
    check_for_updates, current_version, download_and_apply_update, is_installed_mode, UpdateInfo,
};
use crate::url_cleaner::clean_url;
use crate::win_reg::{
    is_browser_registered_in_windows, open_windows_default_apps, register_browser_in_windows,
    spawn_browser_detached, unregister_browser_in_windows,
};
use include_dir::{include_dir, Dir};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::{Icon, Window, WindowBuilder};
use wry::http::{header::CONTENT_TYPE, Response};
use wry::{WebContext, WebView, WebViewBuilder};

static SRC_ASSETS: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/src");
const SINGLE_INSTANCE_ADDR: &str = "127.0.0.1:49271";

#[derive(Debug, Clone)]
enum UserEvent {
    IncomingUrl { url: String, force_config: bool },
    IpcMessage(String),
    UpdateChecked(UpdateInfo),
    UpdateCheckReply { req_id: u64, info: UpdateInfo },
    InstallUpdateReply { req_id: u64, result: Result<String, String> },
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PipePayload {
    url: String,
    force_config: bool,
}

struct AppState {
    config: AppConfig,
    browsers: Vec<InstalledBrowser>,
    profiles: Vec<ProfileItem>,
    pending_url: String,
    start_in_config: bool,
    last_signature: String,
    ui_ready: bool,
    pending_update: Option<UpdateInfo>,
}

impl AppState {
    fn refresh_discovery(&mut self) -> Value {
        let browsers = discover_installed_browsers();
        let profiles = discover_all_profiles(Some(&browsers));
        let catalog = discover_browser_catalog(&browsers, &profiles);
        self.last_signature = build_signature(&browsers, &profiles);
        self.browsers = browsers;
        self.profiles = profiles;
        self.config = load_config();
        json!({
            "profiles": self.profiles,
            "installedBrowsers": self.browsers,
            "browserCatalog": catalog,
            "config": self.config,
        })
    }
}

fn build_signature(browsers: &[InstalledBrowser], profiles: &[ProfileItem]) -> String {
    let b: Vec<String> = browsers
        .iter()
        .map(|b| format!("{}:{}", b.browser_type, b.exe_path))
        .collect();
    let p: Vec<String> = profiles
        .iter()
        .map(|p| format!("{}:{}", p.id, p.nickname))
        .collect();
    format!("{}::{}", b.join("|"), p.join("|"))
}

fn extract_url_from_args(args: &[String]) -> Option<String> {
    for arg in args.iter().skip(1) {
        if arg.starts_with("http://") || arg.starts_with("https://") {
            return Some(arg.clone());
        }
    }
    None
}

fn match_rule(url: &str, config: &AppConfig) -> Option<String> {
    let lower_url = url.to_ascii_lowercase();
    for r in &config.rules {
        if r.enabled && !r.pattern.is_empty() {
            let pat = r.pattern.to_ascii_lowercase();
            let trimmed = pat.trim_matches('*');
            if !trimmed.is_empty() && lower_url.contains(trimmed) {
                return Some(r.profile_id.clone());
            }
        }
    }
    None
}

fn try_send_to_existing_instance(url: &str, force_config: bool) -> Option<TcpListener> {
    match TcpListener::bind(SINGLE_INSTANCE_ADDR) {
        Ok(listener) => Some(listener),
        Err(_) => {
            if let Ok(mut stream) = TcpStream::connect(SINGLE_INSTANCE_ADDR) {
                let payload = PipePayload {
                    url: url.to_string(),
                    force_config,
                };
                if let Ok(line) = serde_json::to_string(&payload) {
                    let _ = writeln!(stream, "{}", line);
                    let _ = stream.flush();
                }
            }
            None
        }
    }
}

fn start_instance_listener(listener: TcpListener, proxy: EventLoopProxy<UserEvent>) {
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let mut reader = BufReader::new(stream);
            let mut line = String::new();
            if reader.read_line(&mut line).is_ok() {
                if let Ok(payload) = serde_json::from_str::<PipePayload>(line.trim()) {
                    let _ = proxy.send_event(UserEvent::IncomingUrl {
                        url: payload.url,
                        force_config: payload.force_config,
                    });
                }
            }
        }
    });
}

fn load_window_icon() -> Option<Icon> {
    let f = SRC_ASSETS.get_file("icon.png")?;
    let mut decoder = png::Decoder::new(std::io::Cursor::new(f.contents()));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info().ok()?;
    let mut buf = vec![0u8; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut buf).ok()?;
    let bytes = &buf[..info.buffer_size()];
    let rgba = match info.color_type {
        png::ColorType::Rgba => bytes.to_vec(),
        png::ColorType::Rgb => {
            let mut out = Vec::with_capacity((bytes.len() / 3) * 4);
            for chunk in bytes.chunks_exact(3) {
                out.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
            }
            out
        }
        _ => return None,
    };
    Icon::from_rgba(rgba, info.width, info.height).ok()
}

fn mime_for_path(p: &str) -> &'static str {
    let lower = p.to_ascii_lowercase();
    if lower.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".js") {
        "application/javascript; charset=utf-8"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else {
        "application/octet-stream"
    }
}

fn launch_profile_by_id(state: &AppState, profile_id: &str, target_url: &str) -> bool {
    let Some(profile) = state.profiles.iter().find(|p| p.id == profile_id) else {
        return false;
    };
    let mut args: Vec<String> = profile.launch_args.iter().skip(1).cloned().collect();
    let trimmed = target_url.trim();
    if !trimmed.is_empty() {
        let (cleaned, _) = clean_url(trimmed);
        args.push(cleaned);
    }
    spawn_browser_detached(&profile.exe_path, &args).is_ok()
}

fn push_event_to_webview(webview: &WebView, event_name: &str, payload: &Value) {
    if let Ok(json_str) = serde_json::to_string(payload) {
        let script = format!(
            "window.__bpDispatch && window.__bpDispatch({}, {});",
            serde_json::to_string(event_name).unwrap_or_else(|_| "\"\"".into()),
            json_str
        );
        let _ = webview.evaluate_script(&script);
    }
}

fn init_bridge_script() -> &'static str {
    r#"
(() => {
  if (window.api) return;
  const listeners = { 'init-data': [], 'profiles-updated': [], 'update-available': [] };
  const pending = new Map();
  let nextReqId = 1;

  window.__bpDispatch = (event, data) => {
    const cbs = listeners[event] || [];
    for (const cb of cbs) {
      try { cb(data); } catch (e) { console.error(e); }
    }
  };

  window.__bpResolve = (reqId, ok, result) => {
    const entry = pending.get(reqId);
    if (!entry) return;
    pending.delete(reqId);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(String(result || 'IPC error')));
  };

  function post(cmd, payload) {
    window.ipc.postMessage(JSON.stringify({ cmd, payload }));
  }

  function invoke(cmd, payload) {
    return new Promise((resolve, reject) => {
      const reqId = nextReqId++;
      pending.set(reqId, { resolve, reject });
      window.ipc.postMessage(JSON.stringify({ cmd, reqId, payload }));
    });
  }

  window.api = {
    onInitData: (cb) => { listeners['init-data'].push(cb); },
    onProfilesUpdated: (cb) => { listeners['profiles-updated'].push(cb); },
    onUpdateAvailable: (cb) => { listeners['update-available'].push(cb); },
    refreshData: () => invoke('refresh-data'),
    launchProfile: (profileId, url) => post('launch-profile', { profileId, url }),
    saveConfig: (config) => post('save-config', config),
    renameProfile: (profileId, newName) => invoke('rename-profile', { profileId, newName }),
    setProfileAvatar: (profileId, avatarBase64) => invoke('set-profile-avatar', { profileId, avatarBase64 }),
    deleteProfile: (profileId) => invoke('delete-profile', { profileId }),
    createProfile: (profileData) => invoke('create-profile', profileData),
    browseExe: () => invoke('browse-exe'),
    openWindowsDefaultApps: () => post('open-default-apps'),
    registerBrowser: () => invoke('register-browser'),
    unregisterBrowser: () => invoke('unregister-browser'),
    checkRegistration: () => invoke('check-registration'),
    openInstallUrl: (url) => post('open-install-url', url),
    close: () => post('close-window'),
    copyToClipboard: (text) => post('copy-clipboard', text),
    getAppVersion: () => invoke('get-app-version'),
    checkForUpdates: () => invoke('check-for-updates'),
    installUpdate: (downloadUrl, assetName, sha256) => invoke('install-update', { downloadUrl, assetName, sha256 }),
  };

  document.addEventListener('DOMContentLoaded', () => {
    post('ready');
    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const target = e.target;
      if (!target || !target.closest) return;
      if (target.closest('button, a, input, select, textarea, [data-no-drag], .no-drag')) return;
      const style = window.getComputedStyle(target);
      const region = style.getPropertyValue('-webkit-app-region') || style.getPropertyValue('app-region');
      const inTitlebar = !!target.closest('.titlebar');
      if (region === 'drag' || (inTitlebar && region !== 'no-drag')) {
        post('drag-window');
      }
    });
  });
})();
"#
}

fn handle_ipc_message(
    raw: &str,
    state: &mut AppState,
    window: &Window,
    webview: &WebView,
    proxy: &EventLoopProxy<UserEvent>,
) {
    let Ok(msg) = serde_json::from_str::<Value>(raw) else {
        return;
    };
    let cmd = msg.get("cmd").and_then(|v| v.as_str()).unwrap_or("");
    let req_id = msg.get("reqId").and_then(|v| v.as_u64());
    let payload = msg.get("payload").cloned().unwrap_or(Value::Null);

    let reply_ok = |val: Value| {
        if let Some(id) = req_id {
            if let Ok(s) = serde_json::to_string(&val) {
                let _ = webview.evaluate_script(&format!("window.__bpResolve({}, true, {});", id, s));
            }
        }
    };

    match cmd {
        "ready" => {
            state.ui_ready = true;
            let mut data = state.refresh_discovery();
            let (cleaned, _) = clean_url(&state.pending_url);
            if let Some(obj) = data.as_object_mut() {
                obj.insert("url".to_string(), json!(cleaned));
                obj.insert("startInConfig".to_string(), json!(state.start_in_config));
            }
            push_event_to_webview(webview, "init-data", &data);
            if let Some(ref update_info) = state.pending_update {
                if let Ok(val) = serde_json::to_value(update_info) {
                    push_event_to_webview(webview, "update-available", &val);
                }
            }
        }
        "drag-window" => {
            let _ = window.drag_window();
        }
        "close-window" => {
            window.set_visible(false);
        }
        "launch-profile" => {
            let profile_id = payload
                .get("profileId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let target_url = payload
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.pending_url);
            launch_profile_by_id(state, profile_id, target_url);
            window.set_visible(false);
        }
        "save-config" => {
            if let Ok(cfg) = serde_json::from_value::<AppConfig>(payload) {
                state.config = cfg.clone();
                save_config(&cfg);
                state.refresh_discovery();
            }
        }
        "refresh-data" => {
            let data = state.refresh_discovery();
            reply_ok(data);
        }
        "rename-profile" => {
            let profile_id = payload.get("profileId").and_then(|v| v.as_str()).unwrap_or("");
            let new_name = payload.get("newName").and_then(|v| v.as_str()).unwrap_or("");
            let mut disk_updated = false;
            if let Some(target) = state.profiles.iter().find(|p| p.id == profile_id) {
                disk_updated = rename_browser_profile(&target.browser_type, &target.profile_dir, new_name);
            }
            if !profile_id.is_empty() && !new_name.is_empty() {
                state
                    .config
                    .profile_aliases
                    .insert(profile_id.to_string(), new_name.to_string());
                save_config(&state.config);
            }
            state.refresh_discovery();
            reply_ok(json!({ "success": true, "diskUpdated": disk_updated }));
        }
        "delete-profile" => {
            let profile_id = payload.get("profileId").and_then(|v| v.as_str()).unwrap_or("");
            let mut disk_updated = false;
            if let Some(target) = state.profiles.iter().find(|p| p.id == profile_id) {
                disk_updated = delete_browser_profile(&target.browser_type, &target.profile_dir);
            }
            if !profile_id.is_empty()
                && !state
                    .config
                    .deleted_profile_ids
                    .iter()
                    .any(|id| id == profile_id)
            {
                state.config.deleted_profile_ids.push(profile_id.to_string());
            }
            state.config.custom_profiles.retain(|cp| cp.id != profile_id);
            save_config(&state.config);
            state.refresh_discovery();
            reply_ok(json!({ "success": true, "diskUpdated": disk_updated }));
        }
        "create-profile" => {
            let browser_type = payload
                .get("browserType")
                .and_then(|v| v.as_str())
                .unwrap_or("chrome")
                .to_string();
            let nickname = payload
                .get("nickname")
                .and_then(|v| v.as_str())
                .unwrap_or("Profile")
                .to_string();
            let profile_dir = payload
                .get("profileDir")
                .and_then(|v| v.as_str())
                .unwrap_or("Profile 1")
                .to_string();
            let avatar_color = payload
                .get("avatarColor")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let avatar_base64 = payload
                .get("avatarBase64")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());

            let disk_updated = create_browser_profile_on_disk(&browser_type, &profile_dir, &nickname);
            let ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let new_id = format!("created-{}", ts);
            if let Some(av) = avatar_base64 {
                state.config.profile_avatars.insert(new_id.clone(), av);
            }
            state.config.custom_profiles.push(CustomCreatedProfile {
                id: new_id.clone(),
                browser_type,
                nickname,
                profile_dir,
                avatar_color,
            });
            save_config(&state.config);
            state.refresh_discovery();
            let created_item = state.profiles.iter().find(|p| p.id == new_id).cloned();
            reply_ok(json!({
                "success": true,
                "createdItem": created_item,
                "diskUpdated": disk_updated
            }));
        }
        "set-profile-avatar" => {
            let profile_id = payload
                .get("profileId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let avatar = payload
                .get("avatarBase64")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .unwrap_or_default();
            if !profile_id.is_empty() {
                if avatar.is_empty() {
                    state.config.profile_avatars.remove(profile_id);
                } else {
                    state.config.profile_avatars.insert(profile_id.to_string(), avatar);
                }
                save_config(&state.config);
                state.refresh_discovery();
            }
            reply_ok(json!({ "success": true }));
        }
        "browse-exe" => {
            let picked = rfd::FileDialog::new()
                .set_title("Select Browser Executable (e.g. brave.exe, vivaldi.exe)")
                .add_filter("Executable Applications (*.exe)", &["exe"])
                .pick_file()
                .map(|p| p.to_string_lossy().into_owned());
            reply_ok(json!(picked));
        }
        "open-default-apps" => {
            open_windows_default_apps();
        }
        "register-browser" => {
            let res = register_browser_in_windows();
            reply_ok(serde_json::to_value(res).unwrap_or(Value::Null));
        }
        "unregister-browser" => {
            let res = unregister_browser_in_windows();
            reply_ok(serde_json::to_value(res).unwrap_or(Value::Null));
        }
        "check-registration" => {
            let registered = is_browser_registered_in_windows();
            reply_ok(json!({ "registered": registered }));
        }
        "open-install-url" => {
            if let Some(raw_url) = payload.as_str() {
                if raw_url.starts_with("https://") || raw_url.starts_with("http://") {
                    let primary = state.profiles.iter().find(|p| {
                        let d = p.profile_dir.to_ascii_lowercase();
                        d != "incognito" && d != "inprivate" && d != "private"
                    });
                    if let Some(p) = primary {
                        if Path::new(&p.exe_path).is_file() {
                            let mut args: Vec<String> = p.launch_args.iter().skip(1).cloned().collect();
                            args.push(raw_url.to_string());
                            let _ = spawn_browser_detached(&p.exe_path, &args);
                        }
                    }
                }
            }
        }
        "copy-clipboard" => {
            if let Some(text) = payload.as_str() {
                if let Ok(mut cb) = arboard::Clipboard::new() {
                    let _ = cb.set_text(text.to_string());
                }
            }
        }
        "get-app-version" => {
            reply_ok(json!({
                "version": current_version(),
                "isInstalled": is_installed_mode()
            }));
        }
        "check-for-updates" => {
            if let Some(id) = req_id {
                let p = proxy.clone();
                std::thread::spawn(move || {
                    let info = check_for_updates();
                    let _ = p.send_event(UserEvent::UpdateCheckReply { req_id: id, info });
                });
            }
        }
        "install-update" => {
            if let Some(id) = req_id {
                let download_url = payload
                    .get("downloadUrl")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let asset_name = payload
                    .get("assetName")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let sha256 = payload
                    .get("sha256")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                let p = proxy.clone();
                std::thread::spawn(move || {
                    let result = download_and_apply_update(
                        &download_url,
                        &asset_name,
                        sha256.as_deref(),
                    );
                    let _ = p.send_event(UserEvent::InstallUpdateReply { req_id: id, result });
                });
            }
        }
        _ => {}
    }
}

fn show_fatal_error(title: &str, message: &str) {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let dir = Path::new(&local).join("BrowserPicker");
        let _ = std::fs::create_dir_all(&dir);
        let _ = std::fs::write(dir.join("crash.log"), format!("{}: {}\n", title, message));
    }
    let _ = rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title(title)
        .set_description(message)
        .set_buttons(rfd::MessageButtons::Ok)
        .show();
}

fn webview_user_data_dir() -> std::path::PathBuf {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let dir = Path::new(&local).join("BrowserPicker").join("WebView2");
        if std::fs::create_dir_all(&dir).is_ok() {
            return dir;
        }
    }
    let dir = std::env::temp_dir().join("BrowserPicker-WebView2");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

fn main() {
    std::panic::set_hook(Box::new(|info| {
        show_fatal_error("Browser Picker Error", &info.to_string());
    }));

    let args: Vec<String> = std::env::args().collect();
    let force_config = args.iter().any(|a| a == "--config" || a == "--manage");
    let raw_url = extract_url_from_args(&args).unwrap_or_default();
    let (cleaned_url, _) = clean_url(&raw_url);

    // Check single-instance lock first
    let Some(instance_listener) = try_send_to_existing_instance(&cleaned_url, force_config) else {
        return;
    };

    // Fast path: if launched with a URL that matches an enabled rule, launch & exit immediately with zero WebView overhead
    let mut initial_state = AppState {
        config: load_config(),
        browsers: Vec::new(),
        profiles: Vec::new(),
        pending_url: cleaned_url.clone(),
        start_in_config: force_config,
        last_signature: String::new(),
        ui_ready: false,
        pending_update: None,
    };

    if !force_config && !cleaned_url.is_empty() {
        if let Some(matched_id) = match_rule(&cleaned_url, &initial_state.config) {
            initial_state.refresh_discovery();
            if launch_profile_by_id(&initial_state, &matched_id, &cleaned_url) {
                return;
            }
        }
    }

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    start_instance_listener(instance_listener, proxy.clone());

    {
        let update_proxy = proxy.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(2));
            let info = check_for_updates();
            if info.has_update {
                let _ = update_proxy.send_event(UserEvent::UpdateChecked(info));
            }
        });
    }

    let window = WindowBuilder::new()
        .with_title("Browser Picker")
        .with_inner_size(LogicalSize::new(980.0, 720.0))
        .with_min_inner_size(LogicalSize::new(700.0, 540.0))
        .with_decorations(false)
        .with_always_on_top(true)
        .with_window_icon(load_window_icon())
        .build(&event_loop)
        .expect("Failed to create window");

    // Center on primary monitor
    if let Some(monitor) = window.current_monitor().or_else(|| window.primary_monitor()) {
        let m_size = monitor.size();
        let w_size = window.outer_size();
        let x = ((m_size.width as i32 - w_size.width as i32) / 2).max(0);
        let y = ((m_size.height as i32 - w_size.height as i32) / 2).max(0);
        window.set_outer_position(tao::dpi::PhysicalPosition::new(x, y));
    }

    let ipc_proxy = proxy.clone();
    let mut web_context = WebContext::new(Some(webview_user_data_dir()));
    let webview = match WebViewBuilder::with_web_context(&mut web_context)
        .with_custom_protocol("app".to_string(), |_webview_id, request| {
            let req_path = request.uri().path().trim_start_matches('/');
            let file_path = if req_path.is_empty() { "index.html" } else { req_path };
            if let Some(file) = SRC_ASSETS.get_file(file_path) {
                Response::builder()
                    .status(200)
                    .header(CONTENT_TYPE, mime_for_path(file_path))
                    .body(file.contents().to_vec().into())
                    .unwrap()
            } else {
                Response::builder()
                    .status(404)
                    .header(CONTENT_TYPE, "text/plain")
                    .body(b"Not Found".to_vec().into())
                    .unwrap()
            }
        })
        .with_initialization_script(init_bridge_script())
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UserEvent::IpcMessage(req.body().to_string()));
        })
        .with_url("app://localhost/index.html")
        .build(&window)
    {
        Ok(wv) => wv,
        Err(err) => {
            show_fatal_error(
                "WebView2 Runtime Required",
                &format!(
                    "Browser Picker could not initialize Microsoft Edge WebView2 ({}).\n\nOn Windows 10, please install the Microsoft Edge WebView2 Evergreen Runtime from:\nhttps://developer.microsoft.com/en-us/microsoft-edge/webview2/",
                    err
                ),
            );
            return;
        }
    };

    let mut state = initial_state;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                window.set_visible(false);
            }
            Event::WindowEvent {
                event: WindowEvent::Focused(true),
                ..
            } => {
                if state.ui_ready && window.is_visible() {
                    let prev = state.last_signature.clone();
                    let mut data = state.refresh_discovery();
                    if state.last_signature != prev {
                        let (cleaned, _) = clean_url(&state.pending_url);
                        if let Some(obj) = data.as_object_mut() {
                            obj.insert("url".to_string(), json!(cleaned));
                        }
                        push_event_to_webview(&webview, "profiles-updated", &data);
                    }
                }
            }
            Event::UserEvent(UserEvent::IpcMessage(raw)) => {
                handle_ipc_message(&raw, &mut state, &window, &webview, &proxy);
            }
            Event::UserEvent(UserEvent::UpdateChecked(info)) => {
                state.pending_update = Some(info.clone());
                if state.ui_ready {
                    if let Ok(val) = serde_json::to_value(&info) {
                        push_event_to_webview(&webview, "update-available", &val);
                    }
                }
            }
            Event::UserEvent(UserEvent::UpdateCheckReply { req_id, info }) => {
                if info.has_update {
                    state.pending_update = Some(info.clone());
                }
                if let Ok(s) = serde_json::to_string(&info) {
                    let _ = webview.evaluate_script(&format!("window.__bpResolve({}, true, {});", req_id, s));
                }
            }
            Event::UserEvent(UserEvent::InstallUpdateReply { req_id, result }) => {
                match result {
                    Ok(mode) => {
                        if let Ok(s) = serde_json::to_string(&json!({ "success": true, "mode": mode })) {
                            let _ = webview.evaluate_script(&format!("window.__bpResolve({}, true, {});", req_id, s));
                        }
                        window.set_visible(false);
                        std::thread::spawn(|| {
                            std::thread::sleep(std::time::Duration::from_millis(250));
                            std::process::exit(0);
                        });
                    }
                    Err(err) => {
                        if let Ok(s) = serde_json::to_string(&json!({ "success": false, "error": err })) {
                            let _ = webview.evaluate_script(&format!("window.__bpResolve({}, true, {});", req_id, s));
                        }
                    }
                }
            }
            Event::UserEvent(UserEvent::IncomingUrl { url, force_config }) => {
                state.config = load_config();
                let (cleaned, _) = clean_url(&url);
                state.pending_url = cleaned.clone();
                state.start_in_config = force_config;

                if !force_config && !cleaned.is_empty() {
                    if let Some(matched_id) = match_rule(&cleaned, &state.config) {
                        state.refresh_discovery();
                        if launch_profile_by_id(&state, &matched_id, &cleaned) {
                            return;
                        }
                    }
                }

                let mut data = state.refresh_discovery();
                if let Some(obj) = data.as_object_mut() {
                    obj.insert("url".to_string(), json!(cleaned));
                    obj.insert("startInConfig".to_string(), json!(force_config));
                }
                push_event_to_webview(&webview, "init-data", &data);
                window.set_visible(true);
                window.set_focus();
            }
            _ => {}
        }
    });
}
