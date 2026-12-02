#!/usr/bin/env bash
# Builds the installer for the system this runs on (macOS: .app and .dmg,
# Windows: .msi and .exe, Linux: .deb, .rpm and .AppImage).
# Installers for the other systems come from .github/workflows/release.yml.
set -euo pipefail
cd "$(dirname "$0")/.."
npm --prefix ui run tauri build -- "$@"
echo
echo "Installers:"
find target/release/bundle -maxdepth 2 -type f \( -name '*.dmg' -o -name '*.msi' -o -name '*.exe' -o -name '*.deb' -o -name '*.rpm' -o -name '*.AppImage' \) 2>/dev/null || true
find target/release/bundle -maxdepth 2 -name '*.app' 2>/dev/null || true
