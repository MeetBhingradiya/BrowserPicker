# Browser Picker

**Fast, lightweight native Windows browser & profile picker, URL router, and default browser chooser** built with **Rust** (`tao` + `wry` / WebView2) and **React 19 + TypeScript**.

Designed as a tiny, ultra-fast alternative to Electron browser pickers — compiles to a **~2 MB** standalone executable using **~6–7 MB private RAM** while automatically discovering your installed browsers and user profiles across Windows 10 & Windows 11.

![Browser Picker UI](docs/screenshots/picker-dark.jpg)

## Features

- **Multi-Browser & Profile Discovery** — Automatically detects profiles (names, emails, avatars) across Google Chrome, Microsoft Edge, Brave, Vivaldi, Opera, Opera GX, Arc, Mozilla Firefox, Tor, Zen, and custom/portable `.exe` browsers.
- **Keyboard-First Picker** — Navigate with `↑ ↓ ← →`, launch with `Enter` or `1–9`, copy URL with `C`, dismiss with `Esc`.
- **URL Tracker Stripping** — Clean `utm_*`, `fbclid`, `gclid`, and other tracking parameters before opening links.
- **Auto-Routing Rules** — Match domains or wildcards (e.g. `*github.com*`) to open directly in a specific browser profile without showing the picker.
- **Profile Management** — Hide unused profiles, create new profiles, rename or delete profiles inline, and register Browser Picker as a Windows `StartMenuInternet` default browser.
- **GitHub Releases Auto-Updater** — Checks for updates in the background and verifies SHA-256 checksums before applying (supports both Portable & Installed setups).
- **Theme Support** — System Auto, Dark, and Light modes.

## Tech Stack

- **Backend / Native Shell:** Rust (`tao`, `wry`, `winreg`, `serde`, `include_dir`, `rfd`)
- **Frontend:** React 19, TypeScript, CSS design tokens
- **Bundler / Tooling:** Bun (`bun build`)

## Download & Install

Grab the latest release from [GitHub Releases](../../releases):

- **Portable (`BrowserPicker-vX.Y.Z-portable-x64.exe`)** — Single-file executable (~2 MB). Run directly on Windows 10/11 with zero installation.
- **Installer (`BrowserPicker-vX.Y.Z-setup-x64.exe`)** — Full Windows installer with Start Menu & optional Desktop shortcuts, `StartMenuInternet` browser registration, and a clean Windows **Uninstaller** in *Apps & Features*.

> **Windows 10 Note:** Windows 11 includes Microsoft Edge WebView2 by default. On Windows 10, if WebView2 isn't installed yet, install the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).

### Verify Download Integrity & Provenance

Every release includes `SHA256SUMS.txt` and GitHub Build Provenance Attestations:

```powershell
# Verify SHA-256 hash
Get-FileHash .\BrowserPicker-v1.0.0-portable-x64.exe -Algorithm SHA256

# Verify GitHub Actions build provenance (requires GitHub CLI)
gh attestation verify .\BrowserPicker-v1.0.0-portable-x64.exe --owner MeetBhingradiya
```

## Project Structure

```text
BrowserPicker/
├── src-rust/          # Native Windows shell, discovery, URL cleaner, registry & auto-updater
├── src-ui/            # React 19 + TypeScript UI components
│   └── components/    # TitleBar, PickerView, ManageView, CreateProfileModal
├── src/               # Embedded web assets (index.html, style.css, bundled renderer.js, icons)
├── installer/         # Inno Setup 6 Windows installer & uninstaller script
├── docs/screenshots/  # Showcase screenshots
├── build.rs           # Windows icon & version resource embedding
├── Cargo.toml         # Rust manifest
└── package.json       # Bun / React UI scripts
```

## Build from Source (Windows)

### Prerequisites
- [Rust](https://rustup.rs/) (MSVC toolchain)
- [Bun](https://bun.sh/)
- Microsoft Edge WebView2 Runtime

### Steps

```powershell
# 1. Install UI dependencies & bundle React frontend into src/renderer.js
bun install
bun run typecheck
bun run build

# 2. Build the native Rust binary
cargo build --release
```

The compiled binary will be at `target\release\BrowserPicker.exe`.

### Usage

- **Configure profiles, rules & Windows default browser:**
  ```powershell
  .\target\release\BrowserPicker.exe --config
  ```
- **Open a URL via picker:**
  ```powershell
  .\target\release\BrowserPicker.exe "https://github.com"
  ```

## Automated Releases (GitHub Actions)

Pushing a version tag (`v*`) triggers [`.github/workflows/release.yml`](.github/workflows/release.yml) on `windows-latest` to build and publish:
- `BrowserPicker-v<version>-portable-x64.exe`
- `BrowserPicker-v<version>-setup-x64.exe` (Inno Setup installer + uninstaller)
- `SHA256SUMS.txt` & `.sha256` checksum files
- GitHub Build Provenance Attestations (`actions/attest-build-provenance`)

> **Optional Authenticode Signing:** Add `WINDOWS_PFX_BASE64` and `WINDOWS_PFX_PASSWORD` to your repository's *Actions secrets* to automatically sign both `.exe` artifacts with `signtool.exe` before checksums and release upload.

## Keywords & Topics

`windows-browser-picker` · `browser-selector` · `default-browser` · `chrome-profile-switcher` · `edge-profile-picker` · `multi-browser` · `url-router` · `utm-cleaner` · `rust` · `webview2` · `react` · `windows-10` · `windows-11`

## License

Licensed under the [MIT License](LICENSE). Provided **"AS IS"**, without warranty of any kind — see [LICENSE](LICENSE) for details.
