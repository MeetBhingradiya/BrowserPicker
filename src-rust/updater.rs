use serde::{Deserialize, Serialize};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const DETACHED_PROCESS: u32 = 0x0000_0008;
const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
const GITHUB_OWNER_REPO: &str = "MeetBhingradiya/BrowserPicker";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub is_installed: bool,
    pub asset_name: Option<String>,
    pub download_url: Option<String>,
    pub sha256: Option<String>,
    pub release_url: String,
    pub release_notes: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: Option<String>,
    html_url: Option<String>,
    body: Option<String>,
    assets: Option<Vec<GitHubAsset>>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

pub fn current_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

pub fn is_installed_mode() -> bool {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return dir.join("unins000.exe").is_file();
        }
    }
    false
}

fn parse_semver_parts(ver: &str) -> Vec<u64> {
    ver.trim()
        .trim_start_matches(['v', 'V'])
        .split('.')
        .map(|part| {
            let digits: String = part.chars().take_while(|c| c.is_ascii_digit()).collect();
            digits.parse::<u64>().unwrap_or(0)
        })
        .collect()
}

fn is_newer_version(latest: &str, current: &str) -> bool {
    let mut a = parse_semver_parts(latest);
    let mut b = parse_semver_parts(current);
    let max_len = a.len().max(b.len());
    a.resize(max_len, 0);
    b.resize(max_len, 0);
    a > b
}

fn run_hidden_powershell(script: &str) -> Result<String, String> {
    let out = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to invoke PowerShell: {}", e))?;

    if !out.status.success() {
        let raw_err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let clean_err = raw_err
            .lines()
            .next()
            .unwrap_or("")
            .split("At line:")
            .next()
            .unwrap_or("")
            .trim()
            .to_string();
        let msg = if clean_err.is_empty() {
            format!("PowerShell exited with {}", out.status)
        } else {
            clean_err
        };
        return Err(msg);
    }

    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn extract_sha256_for_asset(sums_text: &str, asset_name: &str) -> Option<String> {
    for line in sums_text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let hash = parts.next()?;
        let file = parts.next()?.trim_start_matches('*');
        if file.eq_ignore_ascii_case(asset_name)
            && hash.len() == 64
            && hash.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

pub fn check_for_updates() -> UpdateInfo {
    let cur = current_version().to_string();
    let installed = is_installed_mode();
    let fallback_url = format!("https://github.com/{}/releases", GITHUB_OWNER_REPO);

    let api_url = format!(
        "https://api.github.com/repos/{}/releases/latest",
        GITHUB_OWNER_REPO
    );

    let ps = format!(
        "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
         $headers = @{{ 'User-Agent' = 'BrowserPicker/{}'; 'Accept' = 'application/vnd.github+json' }}; \
         (Invoke-WebRequest -UseBasicParsing -Uri '{}' -Headers $headers -TimeoutSec 12).Content",
        cur, api_url
    );

    let raw_json = match run_hidden_powershell(&ps) {
        Ok(s) if !s.is_empty() => s,
        Ok(_) => {
            return UpdateInfo {
                current_version: cur.clone(),
                latest_version: cur,
                has_update: false,
                is_installed: installed,
                asset_name: None,
                download_url: None,
                sha256: None,
                release_url: fallback_url,
                release_notes: String::new(),
                error: Some("Empty response from GitHub Releases API".to_string()),
            };
        }
        Err(err) => {
            return UpdateInfo {
                current_version: cur.clone(),
                latest_version: cur,
                has_update: false,
                is_installed: installed,
                asset_name: None,
                download_url: None,
                sha256: None,
                release_url: fallback_url,
                release_notes: String::new(),
                error: Some(err),
            };
        }
    };

    let release: GitHubRelease = match serde_json::from_str(&raw_json) {
        Ok(r) => r,
        Err(e) => {
            return UpdateInfo {
                current_version: cur.clone(),
                latest_version: cur,
                has_update: false,
                is_installed: installed,
                asset_name: None,
                download_url: None,
                sha256: None,
                release_url: fallback_url,
                release_notes: String::new(),
                error: Some(format!("Invalid release metadata: {}", e)),
            };
        }
    };

    let latest_tag = release.tag_name.unwrap_or_else(|| cur.clone());
    let latest_ver = latest_tag.trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(&latest_ver, &cur);
    let release_url = release.html_url.unwrap_or(fallback_url);
    let release_notes = release.body.unwrap_or_default();
    let assets = release.assets.unwrap_or_default();

    let chosen_asset = if installed {
        assets
            .iter()
            .find(|a| a.name.to_ascii_lowercase().ends_with("-setup-x64.exe"))
            .or_else(|| {
                assets
                    .iter()
                    .find(|a| a.name.to_ascii_lowercase().ends_with("-portable-x64.exe"))
            })
    } else {
        assets
            .iter()
            .find(|a| a.name.to_ascii_lowercase().ends_with("-portable-x64.exe"))
            .or_else(|| {
                assets.iter().find(|a| {
                    let lower = a.name.to_ascii_lowercase();
                    lower.ends_with(".exe") && !lower.contains("setup")
                })
            })
    };

    let (asset_name, download_url) = match chosen_asset {
        Some(a) => (Some(a.name.clone()), Some(a.browser_download_url.clone())),
        None => (None, None),
    };

    let mut sha256 = None;
    if has_update {
        if let Some(ref name) = asset_name {
            if let Some(sums_asset) = assets
                .iter()
                .find(|a| a.name.eq_ignore_ascii_case("SHA256SUMS.txt"))
            {
                let ps_sums = format!(
                    "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
                     (Invoke-WebRequest -UseBasicParsing -Uri '{}' -TimeoutSec 10).Content",
                    sums_asset.browser_download_url.replace('\'', "''")
                );
                if let Ok(sums_body) = run_hidden_powershell(&ps_sums) {
                    sha256 = extract_sha256_for_asset(&sums_body, name);
                }
            }
        }
    }

    UpdateInfo {
        current_version: cur,
        latest_version: latest_ver,
        has_update,
        is_installed: installed,
        asset_name,
        download_url,
        sha256,
        release_url,
        release_notes,
        error: None,
    }
}

pub fn download_and_apply_update(
    download_url: &str,
    asset_name: &str,
    expected_sha256: Option<&str>,
) -> Result<String, String> {
    if !(download_url.starts_with("https://github.com/MeetBhingradiya/BrowserPicker/")
        || download_url.starts_with("https://objects.githubusercontent.com/"))
    {
        return Err("Untrusted update download URL".to_string());
    }

    let safe_name: String = asset_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    if safe_name.is_empty() || !safe_name.to_ascii_lowercase().ends_with(".exe") {
        return Err("Invalid update asset filename".to_string());
    }

    let update_dir = std::env::temp_dir().join("BrowserPicker-Update");
    std::fs::create_dir_all(&update_dir)
        .map_err(|e| format!("Failed to create temp update dir: {}", e))?;
    let downloaded_path: PathBuf = update_dir.join(&safe_name);
    let downloaded_str = downloaded_path.to_string_lossy().into_owned();

    let dl_ps = format!(
        "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
         Invoke-WebRequest -UseBasicParsing -Uri '{}' -OutFile '{}' -TimeoutSec 120",
        download_url.replace('\'', "''"),
        downloaded_str.replace('\'', "''")
    );
    run_hidden_powershell(&dl_ps)?;

    if !downloaded_path.is_file() {
        return Err("Downloaded update binary missing on disk".to_string());
    }

    if let Some(expected) = expected_sha256.map(|s| s.trim().to_ascii_lowercase()) {
        if !expected.is_empty() {
            let hash_ps = format!(
                "(Get-FileHash -Path '{}' -Algorithm SHA256).Hash.ToLowerInvariant()",
                downloaded_str.replace('\'', "''")
            );
            let actual = run_hidden_powershell(&hash_ps)?;
            if actual != expected {
                let _ = std::fs::remove_file(&downloaded_path);
                return Err(format!(
                    "SHA-256 mismatch! Expected {}, got {}",
                    expected, actual
                ));
            }
        }
    }

    let is_setup = safe_name.to_ascii_lowercase().contains("setup");
    if is_setup {
        Command::new(&downloaded_path)
            .args([
                "/VERYSILENT",
                "/SUPPRESSMSGBOXES",
                "/CLOSEAPPLICATIONS",
                "/RESTARTAPPLICATIONS",
            ])
            .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
            .spawn()
            .map_err(|e| format!("Failed to launch installer: {}", e))?;
        return Ok("installer".to_string());
    }

    let current_exe = std::env::current_exe()
        .map_err(|e| format!("Cannot resolve current executable path: {}", e))?;
    let current_exe_str = current_exe.to_string_lossy().into_owned();
    let pid = std::process::id();

    let script_path = update_dir.join("apply-update.ps1");
    let log_path = update_dir.join("update.log");
    let script_content = format!(
        r#"$ErrorActionPreference = 'Stop'
$log = '{log}'
$src = '{src}'
$dst = '{dst}'
$targetPid = {pid}

function Log($msg) {{
    Add-Content -Path $log -Value ("[" + (Get-Date -Format 's') + "] " + $msg) -ErrorAction SilentlyContinue
}}

Log "Starting portable update pid=$targetPid src=$src dst=$dst"
for ($i = 0; $i -lt 50; $i++) {{
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 200
}}
Start-Sleep -Milliseconds 300

$replaced = $false
for ($try = 1; $try -le 20; $try++) {{
    try {{
        Copy-Item -Path $src -Destination $dst -Force
        $replaced = $true
        Log "Copy succeeded on attempt $try"
        break
    }} catch {{
        Log "Attempt $try failed: $($_.Exception.Message)"
        try {{
            $old = "$dst.old"
            if (Test-Path $old) {{ Remove-Item $old -Force -ErrorAction SilentlyContinue }}
            if (Test-Path $dst) {{ Rename-Item -Path $dst -NewName ([IO.Path]::GetFileName($old)) -Force -ErrorAction Stop }}
            Copy-Item -Path $src -Destination $dst -Force
            $replaced = $true
            Log "Rename+Copy succeeded on attempt $try"
            Remove-Item $old -Force -ErrorAction SilentlyContinue
            break
        }} catch {{
            Start-Sleep -Milliseconds 350
        }}
    }}
}}

if ($replaced) {{
    Remove-Item $src -Force -ErrorAction SilentlyContinue
    Start-Process -FilePath $dst -ArgumentList '--config'
    Log "Relaunched $dst"
}} else {{
    Log "FAILED to replace $dst after 20 attempts"
}}
"#,
        log = log_path.to_string_lossy().replace('\'', "''"),
        src = downloaded_str.replace('\'', "''"),
        dst = current_exe_str.replace('\'', "''"),
        pid = pid,
    );

    std::fs::write(&script_path, script_content)
        .map_err(|e| format!("Failed to write updater script: {}", e))?;

    Command::new("powershell")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
            &script_path.to_string_lossy(),
        ])
        .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map_err(|e| format!("Failed to start portable self-updater: {}", e))?;

    Ok("portable".to_string())
}
