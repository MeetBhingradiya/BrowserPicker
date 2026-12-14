# Browser Picker

A fast, lightweight native Windows link & browser profile picker built with **Rust** (`tao` + `wry` / WebView2) and **React 19 + TypeScript**.

Designed to replace heavy Electron pickers — compiles to a **~2 MB** standalone binary using **~6–7 MB private RAM** while automatically discovering your installed browsers and profiles.

## Features

- **Multi-Browser & Profile Discovery** — Automatically detects profiles (names, emails, avatars) across Chrome, Microsoft Edge, Brave, Vivaldi, Opera, Opera GX, Arc, Firefox, Tor, Zen, and custom/portable `.exe` browsers.
- **Keyboard-First Picker** — Navigate with `↑ ↓ ← →`, launch with `Enter` or `1–9`, copy URL with `C`, dismiss with `Esc`.
- **URL Tracker Stripping** — Clean `utm_*`, `fbclid`, `gclid`, and other tracking parameters before opening links.
- **Auto-Routing Rules** — Match domains or wildcards (e.g. `*github.com*`) to open directly in a specific browser profile without showing the picker.
- **Profile Management** — Hide unused profiles, create new profiles, rename or delete profiles inline, and register Browser Picker as a Windows `StartMenuInternet` default browser.
- **Theme Support** — System Auto, Dark, and Light modes.

## Tech Stack

- **Backend / Native Shell:** Rust (`tao`, `wry`, `winreg`, `serde`, `include_dir`)
- **Frontend:** React 19, TypeScript, CSS design tokens
- **Bundler / Tooling:** Bun (`bun build`)

## Project Structure

```text
BrowserPicker/
├── src-rust/          # Native Windows shell, browser/profile discovery, URL cleaner, registry integration
├── src-ui/            # React 19 + TypeScript UI components
│   └── components/    # TitleBar, PickerView, ManageView, CreateProfileModal
├── src/               # Embedded web assets (index.html, style.css, bundled renderer.js, icons)
├── build.rs           # Windows icon & version resource embedding
├── Cargo.toml         # Rust manifest
└── package.json       # Bun / React UI scripts
```

## Download & Install

Grab the latest release from [GitHub Releases](../../releases):

- **Portable (`BrowserPicker-vX.Y.Z-portable-x64.exe`)** — Single-file executable (~2 MB). Run directly on any Windows 10/11 machine with zero installation.
- **Installer (`BrowserPicker-vX.Y.Z-setup-x64.exe`)** — Full Windows installer with Start Menu & optional Desktop shortcuts, `StartMenuInternet` browser registration, and a clean Windows **Uninstaller** in *Apps & Features*.

### Verify Download Integrity & Provenance

Every release includes `SHA256SUMS.txt` and GitHub Build Provenance Attestations:

```powershell
# Verify SHA-256 hash
Get-FileHash .\BrowserPicker-v1.0.0-portable-x64.exe -Algorithm SHA256

# Verify GitHub Actions build provenance (requires GitHub CLI)
gh attestation verify .\BrowserPicker-v1.0.0-portable-x64.exe --owner MeetBhingradiya
```

## Build from Source (Windows)

### Prerequisites
- [Rust](https://rustup.rs/) (MSVC toolchain)
- [Bun](https://bun.sh/)
- Microsoft Edge WebView2 Runtime (pre-installed on Windows 10/11)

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

## License

MIT
