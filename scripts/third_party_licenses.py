#!/usr/bin/env python3
"""Writes THIRD-PARTY-LICENSES.md: the licence texts of everything the app ships
that belongs to others (Rust crates, JavaScript packages, fonts).

Sources:
  - Rust: `cargo about generate --format json` with about.toml (only crates that
    are compiled into the app for the shipped platforms; build and dev
    dependencies are left out).
  - JavaScript: `license-checker-rseidelsohn --production` in ui/ (packages that
    end up in the bundled interface).
  - Fonts: crates/export/fonts/OFL-*.txt (the same fonts are bundled for the
    interface through the @fontsource packages).

The file is committed and bundled with the installers (tauri.conf.json,
bundle.resources). Run again after changing dependencies; `--check` fails if
the committed file is out of date.

Needs: cargo-about (`cargo install --locked cargo-about --features cli`) and
`npm --prefix ui ci`.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "THIRD-PARTY-LICENSES.md"
OWN_LICENCE = "PolyForm-Noncommercial-1.0.0"
FONTS = [
    ("Inter", "OFL-Inter.txt"),
    ("Source Serif 4", "OFL-SourceSerif4.txt"),
    ("JetBrains Mono", "OFL-JetBrainsMono.txt"),
    ("Caveat", "OFL-Caveat.txt"),
]


def run(cmd: list[str], cwd: Path) -> str:
    try:
        # shutil.which finds `npx.cmd` on Windows, where a bare "npx" cannot be started.
        exe = shutil.which(cmd[0]) or cmd[0]
        return subprocess.run([exe, *cmd[1:]], cwd=cwd, check=True, capture_output=True, text=True).stdout
    except FileNotFoundError:
        sys.exit(f"missing tool: {cmd[0]}")
    except subprocess.CalledProcessError as e:
        sys.exit(f"{' '.join(cmd)} failed:\n{e.stderr[-4000:]}")


def fence(text: str) -> str:
    """A code fence longer than any run of backticks in the text."""
    longest, run_len = 0, 0
    for ch in text:
        run_len = run_len + 1 if ch == "`" else 0
        longest = max(longest, run_len)
    marks = "`" * max(3, longest + 1)
    return f"{marks}text\n{text.strip()}\n{marks}"


def rust_section() -> list[str]:
    # Through a file: cargo-about refuses to write to a pipe when PowerShell is a parent process.
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "about.json"
        run(["cargo", "about", "generate", "--format", "json", "--locked", "--output-file", str(out)], ROOT)
        data = json.loads(out.read_text(encoding="utf-8"))
    lines = ["## Rust crates", ""]
    # One block per distinct licence text, with the crates that use it.
    blocks = []
    for lic in data["licenses"]:
        if lic["id"] == OWN_LICENCE:
            continue
        crates = sorted({f"{u['crate']['name']} {u['crate']['version']}" for u in lic["used_by"]})
        blocks.append((lic["id"], crates, lic["text"]))
    blocks.sort(key=lambda b: (b[0], b[1]))
    lines.append(
        f"{len({c for b in blocks for c in b[1]})} crates, used unchanged. Each licence text below names the crates it "
        "applies to. The source code of every crate is available at https://crates.io/crates/<name>/<version> "
        "(MPL-2.0 section 3.2 asks for this pointer)."
    )
    lines.append("")
    for lic_id, crates, text in blocks:
        lines += [f"### {lic_id}", "", "Used by: " + ", ".join(crates) + ".", ""]
        if lic_id == "MPL-2.0":
            names = [c.split(" ") for c in crates]
            lines += ["Source: " + ", ".join(f"https://crates.io/crates/{n}/{v}" for n, v in names) + ".", ""]
        lines += [fence(text), ""]
    return lines


def npm_section() -> list[str]:
    raw = run(
        ["npx", "--no-install", "license-checker-rseidelsohn", "--production", "--json", "--excludePrivatePackages"],
        ROOT / "ui",
    )
    data = json.loads(raw)
    lines = ["## JavaScript packages", "", f"{len(data)} packages bundled into the interface.", ""]
    for name in sorted(data):
        info = data[name]
        lic = info.get("licenses", "UNKNOWN")
        lic = " OR ".join(lic) if isinstance(lic, list) else lic
        lines += [f"### {name}", "", f"Licence: {lic}.", ""]
        path = info.get("licenseFile")
        if path and Path(path).is_file() and "readme" not in Path(path).name.lower():
            lines += [fence(Path(path).read_text(encoding="utf-8", errors="replace")), ""]
        else:
            lines += ["(The package ships no separate licence file; see the licence named above.)", ""]
    return lines


def font_section() -> list[str]:
    lines = ["## Fonts", "", "Bundled for the interface and for export (PNG, PDF).", ""]
    for name, file in FONTS:
        text = (ROOT / "crates/export/fonts" / file).read_text(encoding="utf-8")
        lines += [f"### {name}", "", "Licence: SIL Open Font License 1.1.", "", fence(text), ""]
    return lines


def build() -> str:
    lines = [
        "# Third-party licences",
        "",
        "<!-- Generated by scripts/third_party_licenses.py. Do not edit by hand. -->",
        "",
        "D'arulee MindFlow itself is licensed under the PolyForm Noncommercial License 1.0.0 "
        "(see LICENSE.md). It contains the following software and fonts by others, "
        "each under its own licence.",
        "",
    ]
    lines += font_section() + npm_section() + rust_section()
    # Some licence files use CRLF; one line ending keeps the file stable.
    return "\n".join(lines).replace("\r\n", "\n").replace("\r", "\n").rstrip() + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="fail if THIRD-PARTY-LICENSES.md is out of date")
    args = parser.parse_args()
    text = build()
    if args.check:
        current = OUT.read_text(encoding="utf-8") if OUT.exists() else ""
        if current != text:
            sys.exit("THIRD-PARTY-LICENSES.md is out of date: run scripts/third_party_licenses.py")
        print("THIRD-PARTY-LICENSES.md is up to date")
        return
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(text) // 1024} KB)")


if __name__ == "__main__":
    main()
