use serde::Serialize;
use std::os::windows::process::CommandExt;
use std::process::Command;
use winreg::enums::{HKEY_CURRENT_USER, KEY_WRITE};
use winreg::RegKey;

const DETACHED_PROCESS: u32 = 0x0000_0008;
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RegisterResult {
    pub success: bool,
    pub exe_path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

pub fn get_target_exe_for_registration() -> String {
    if let Ok(portable) = std::env::var("PORTABLE_EXECUTABLE_FILE") {
        if !portable.is_empty() && std::path::Path::new(&portable).exists() {
            return portable;
        }
    }
    std::env::current_exe()
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_else(|_| "BrowserPicker.exe".to_string())
}

pub fn register_browser_in_windows() -> RegisterResult {
    let exe_path = get_target_exe_for_registration();
    let open_cmd = format!("\"{}\" \"%1\"", exe_path);
    let icon_val = format!("\"{}\",0", exe_path);
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let root = r"Software\Clients\StartMenuInternet\BrowserPicker";

    let try_reg = || -> std::io::Result<()> {
        let (k, _) = hkcu.create_subkey_with_flags(root, KEY_WRITE)?;
        k.set_value("", &"Browser Picker")?;

        let (caps, _) = hkcu.create_subkey_with_flags(format!(r"{}\Capabilities", root), KEY_WRITE)?;
        caps.set_value("ApplicationName", &"Browser Picker")?;
        caps.set_value("ApplicationDescription", &"Multi-Browser Profile & Link Picker")?;

        let (assoc, _) =
            hkcu.create_subkey_with_flags(format!(r"{}\Capabilities\URLAssociations", root), KEY_WRITE)?;
        assoc.set_value("http", &"BrowserPickerHTML")?;
        assoc.set_value("https", &"BrowserPickerHTML")?;

        let (dicon, _) = hkcu.create_subkey_with_flags(format!(r"{}\DefaultIcon", root), KEY_WRITE)?;
        dicon.set_value("", &icon_val)?;

        let (cmd, _) = hkcu.create_subkey_with_flags(format!(r"{}\shell\open\command", root), KEY_WRITE)?;
        cmd.set_value("", &open_cmd)?;

        let (reg_apps, _) = hkcu.create_subkey_with_flags(r"Software\RegisteredApplications", KEY_WRITE)?;
        reg_apps.set_value("BrowserPicker", &format!(r"{}\Capabilities", root))?;

        let (html_cls, _) = hkcu.create_subkey_with_flags(r"Software\Classes\BrowserPickerHTML", KEY_WRITE)?;
        html_cls.set_value("", &"Browser Picker HTML Document")?;

        let (html_cmd, _) = hkcu.create_subkey_with_flags(
            r"Software\Classes\BrowserPickerHTML\shell\open\command",
            KEY_WRITE,
        )?;
        html_cmd.set_value("", &open_cmd)?;
        Ok(())
    };

    match try_reg() {
        Ok(()) => RegisterResult {
            success: true,
            exe_path,
            error: None,
        },
        Err(e) => RegisterResult {
            success: false,
            exe_path,
            error: Some(e.to_string()),
        },
    }
}

pub fn unregister_browser_in_windows() -> RegisterResult {
    let exe_path = get_target_exe_for_registration();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);

    let _ = hkcu.delete_subkey_all(r"Software\Clients\StartMenuInternet\BrowserPicker");
    let _ = hkcu.delete_subkey_all(r"Software\Classes\BrowserPickerHTML");
    if let Ok(reg_apps) = hkcu.open_subkey_with_flags(r"Software\RegisteredApplications", KEY_WRITE) {
        let _ = reg_apps.delete_value("BrowserPicker");
    }

    RegisterResult {
        success: !is_browser_registered_in_windows(),
        exe_path,
        error: None,
    }
}

pub fn is_browser_registered_in_windows() -> bool {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let cmd_ok = hkcu
        .open_subkey(r"Software\Clients\StartMenuInternet\BrowserPicker\shell\open\command")
        .and_then(|k| k.get_value::<String, _>(""))
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);
    let reg_ok = hkcu
        .open_subkey(r"Software\RegisteredApplications")
        .and_then(|k| k.get_value::<String, _>("BrowserPicker"))
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);
    cmd_ok && reg_ok
}

pub fn open_windows_default_apps() {
    let _ = Command::new("cmd")
        .args(["/C", "start", "", "ms-settings:defaultapps"])
        .creation_flags(0x0800_0000)
        .spawn();
}

pub fn spawn_browser_detached(exe_path: &str, args: &[String]) -> std::io::Result<u32> {
    let child = Command::new(exe_path)
        .args(args)
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()?;
    Ok(child.id())
}
