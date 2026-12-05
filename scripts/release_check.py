#!/usr/bin/env python3
"""Release tester: checks everything that must hold before the app is published.

Every check ends as PASS, FAIL, WARN or MANUAL (a human must confirm).
The report goes to the terminal, docs/release/REPORT.md and docs/release/report.json.
The exit code is 0 only if no check FAILS.

Usage:
  scripts/release_check.py            all checks except the installer build
  scripts/release_check.py --quick    skip the slow ones (cargo test, UI regression, bundle)
  scripts/release_check.py --bundle   also build the installer (takes minutes)
  scripts/release_check.py --only ui.smoke_chromium
  scripts/release_check.py --list     names of all checks

Needs Python 3.9, git, cargo, npm and the `playwright` Python package.
The UI checks start their OWN core and UI server (ports 5193/5194 or free
ones) and stop them again; they never touch ports 5173/5174.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "docs" / "release"
MOD = "Meta" if sys.platform == "darwin" else "Control"

# Files this tester (and its agent) write themselves; they do not make the tree "dirty".
OWN_OUTPUT = {"docs/release/REPORT.md", "docs/release/report.json", "docs/release/VERDICT.md"}

# SHA-256 of the licence body in LICENSE.md (everything after the "---" line,
# line endings normalised, surrounding whitespace stripped) as of 2026-12-02.
# This pins that day's text. It does not prove the text equals upstream.
LICENSE_BODY_SHA256 = "df23779e856a6e0136819f4072e903a9edcd091cbe4526e59e0fa6c4ec44bdd1"
LICENSE_ID = "PolyForm-Noncommercial-1.0.0"

ALLOWED_LICENSES = {
    "MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "Zlib", "Unlicense",
    "Unicode-3.0", "Unicode-DFS-2016", "CC0-1.0", "MPL-2.0", "OFL-1.1", "BSL-1.0", "0BSD",
}

PRODUCT_CODE = ["crates/*/src", "src-tauri/src", "ui/src"]

PASS, FAIL, WARN, MANUAL = "PASS", "FAIL", "WARN", "MANUAL"


# ---------------------------------------------------------------- helpers

class Result:
    def __init__(self, status, summary, evidence=None):
        self.status = status
        self.summary = summary
        self.evidence = [str(e) for e in (evidence or [])]
        self.name = ""
        self.group = ""
        self.seconds = 0.0

    def as_dict(self):
        return {"name": self.name, "group": self.group, "status": self.status,
                "summary": self.summary, "evidence": self.evidence, "seconds": round(self.seconds, 1)}


def ok(summary, evidence=None):
    return Result(PASS, summary, evidence)


def fail(summary, evidence=None):
    return Result(FAIL, summary, evidence)


def warn(summary, evidence=None):
    return Result(WARN, summary, evidence)


def manual(summary, steps):
    return Result(MANUAL, summary, steps)


def run(cmd, cwd=ROOT, timeout=600, env=None):
    """Runs a command. Returns (exit code, output). The exit code is None when
    the program is missing, and -1 after a timeout."""
    try:
        p = subprocess.run(cmd, cwd=str(cwd), timeout=timeout, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        return p.returncode, p.stdout.decode("utf-8", "replace")
    except FileNotFoundError:
        return None, f"program not found: {cmd[0]}"
    except subprocess.TimeoutExpired as e:
        out = (e.stdout or b"").decode("utf-8", "replace")
        return -1, out + f"\n[timeout after {timeout} s]"


def tail(text, lines=15):
    rows = [r for r in text.rstrip().splitlines() if r.strip()]
    return rows[-lines:]


def cmd_evidence(cmd, code, out, lines=15):
    return [f"$ {' '.join(cmd)}", f"exit code: {code}"] + tail(out, lines)


def git(*args, timeout=120):
    return run(["git", *args], timeout=timeout)


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def tracked_files():
    code, out = git("ls-files", "-z")
    return [f for f in out.split("\0") if f] if code == 0 else []


_cache = {}


def cargo_metadata():
    if "meta" not in _cache:
        code, out = run(["cargo", "metadata", "--format-version", "1", "--locked"], timeout=300)
        if code != 0:
            _cache["meta"] = (None, cmd_evidence(["cargo", "metadata", "--format-version", "1", "--locked"], code, out, 8))
        else:
            # cargo may print warnings before the JSON.
            _cache["meta"] = (json.loads(out[out.index("{"):]), [])
    return _cache["meta"]


def license_allowed(expr):
    """True if an SPDX-like expression can be satisfied with allowed licences
    only: OR needs one allowed side, AND needs both, WITH keeps the base."""
    tokens = re.findall(r"\(|\)|[A-Za-z0-9.+-]+", expr.replace("/", " OR "))
    pos = 0

    def peek():
        return tokens[pos].upper() if pos < len(tokens) else None

    def factor():
        nonlocal pos
        if pos >= len(tokens):
            raise ValueError("unexpected end")
        tok = tokens[pos]
        pos += 1
        if tok == "(":
            value = either()
            if peek() != ")":
                raise ValueError("missing )")
            pos += 1
            return value
        if tok == ")" or tok.upper() in ("OR", "AND", "WITH"):
            raise ValueError("unexpected " + tok)
        if peek() == "WITH":
            pos += 2  # the exception only widens what is permitted
        return tok in ALLOWED_LICENSES

    def both():
        value = factor()
        while peek() == "AND":
            nonlocal_advance()
            value = factor() and value
        return value

    def either():
        value = both()
        while peek() == "OR":
            nonlocal_advance()
            value = both() or value
        return value

    def nonlocal_advance():
        nonlocal pos
        pos += 1

    try:
        value = either()
        return value and pos == len(tokens)
    except ValueError:
        return False


# ---------------------------------------------------------------- repository

def check_repo_clean(ctx):
    code, out = git("status", "--porcelain", "--untracked-files=all")
    if code != 0:
        return warn("git status could not run", cmd_evidence(["git", "status", "--porcelain"], code, out))
    rows = [r for r in out.splitlines() if r.strip() and r[3:].strip().strip('"') not in OWN_OUTPUT]
    if rows:
        return fail(f"{len(rows)} changed or untracked file(s) in the working tree",
                    ["$ git status --porcelain --untracked-files=all (without the tester's own output files)"] + rows[:20])
    return ok("working tree is clean (the tester's own output files are not counted)")


def check_repo_pushed(ctx):
    code, branch = git("rev-parse", "--abbrev-ref", "HEAD")
    branch = branch.strip()
    _, head = git("rev-parse", "HEAD")
    head = head.strip()
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    code, out = run(["git", "ls-remote", "origin", f"refs/heads/{branch}"], timeout=30, env=env)
    if code == 0 and out.strip():
        remote = out.split()[0]
        if remote == head:
            return ok(f"{branch} is pushed: local and origin are both at {head[:10]}")
        return fail(f"{branch} differs from origin", [f"local  {head}", f"origin {remote}", "$ git ls-remote origin"])
    # The remote did not answer: fall back to the last known state, which may be stale.
    code2, tracking = git("rev-parse", f"origin/{branch}")
    tracking = tracking.strip()
    evidence = [f"$ git ls-remote origin refs/heads/{branch}", f"exit code: {code}"] + tail(out, 4)
    if code2 != 0:
        return fail(f"branch {branch} has no counterpart on origin", evidence)
    if tracking != head:
        return fail(f"{branch} differs from the last fetched origin/{branch}",
                    evidence + [f"local {head}", f"origin/{branch} {tracking}"])
    return warn("origin could not be asked; local equals the last fetched origin state",
                evidence + [f"local == origin/{branch} == {head}"])


def check_repo_large_files(ctx):
    limit = 5 * 1024 * 1024
    big = []
    for f in tracked_files():
        p = ROOT / f
        if p.is_file() and p.stat().st_size > limit and not f.startswith("crates/export/fonts/"):
            big.append(f"{p.stat().st_size / 1e6:.1f} MB  {f}")
    # Blobs that are only in the history still travel with every clone.
    old = []
    code, out = run(["sh", "-c", "git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectsize) %(rest)'"], timeout=300)
    if code == 0:
        current = set(tracked_files())
        for row in out.splitlines():
            parts = row.split(" ", 2)
            if len(parts) == 3 and parts[0] == "blob" and int(parts[1]) > limit and parts[2] not in current:
                old.append(f"{int(parts[1]) / 1e6:.1f} MB  {parts[2]} (history only)")
    if big:
        return fail(f"{len(big)} tracked file(s) over 5 MB outside the fonts folder", big[:20])
    if old:
        return warn(f"{len(old)} blob(s) over 5 MB remain in the git history", old[:20])
    return ok("no tracked file over 5 MB outside crates/export/fonts, none in the history")


# Patterns that are almost certainly a real secret -> FAIL.
SECRET_PATTERNS = [
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("AWS access key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})")),
    ("API key (sk-...)", re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}")),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("npm token", re.compile(r"\bnpm_[A-Za-z0-9]{36}\b")),
    ("password in URL", re.compile(r"[a-z][a-z0-9+.-]*://[^/\s:@'\"]+:[^/\s:@'\"${}<>]{6,}@[A-Za-z0-9.-]+")),
]
# A literal assigned to a name that sounds secret: needs a human look -> WARN.
ASSIGNED_SECRET = re.compile(
    r"(?i)\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?key|auth[_-]?token|private[_-]?key)\b"
    r"\"?\s*[:=]\s*[\"']([^\"'\s${}<>]{12,})[\"']")
LOCK_FILES = ("Cargo.lock", "ui/package-lock.json")


def redact(text):
    text = text.strip()
    return text[:6] + "…" + f"({len(text)} chars)"


def scan_line(line):
    """Returns (certain, suspicious) findings for one line of text."""
    certain = [f"{label}: {redact(m.group(0))}" for label, rx in SECRET_PATTERNS for m in rx.finditer(line)]
    suspicious = [f"assigned literal: {m.group(0)[:24]}…" for m in ASSIGNED_SECRET.finditer(line)]
    return certain, suspicious


def check_repo_secrets(ctx):
    certain, suspicious = [], []
    for f in tracked_files():
        p = ROOT / f
        if not p.is_file() or p.stat().st_size > 3 * 1024 * 1024:
            continue
        data = p.read_bytes()
        if b"\0" in data:
            continue
        for no, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
            c, s = scan_line(line)
            certain += [f"{f}:{no}: {x}" for x in c]
            if f not in LOCK_FILES:
                suspicious += [f"{f}:{no}: {x}" for x in s]
    # History: every line that was ever added, on all branches.
    code, out = git("log", "--all", "-p", "--no-color", "-U0", "--format=commit %h", timeout=600)
    if code != 0:
        return warn("git history could not be read", cmd_evidence(["git", "log", "--all", "-p"], code, out, 5))
    commit, path, history_lines = "", "", 0
    for line in out.splitlines():
        if line.startswith("commit "):
            commit = line[7:]
        elif line.startswith("+++ "):
            path = line[6:]
        elif line.startswith("+"):
            history_lines += 1
            c, s = scan_line(line[1:])
            certain += [f"history {commit} {path}: {x}" for x in c]
            if path not in LOCK_FILES:
                suspicious += [f"history {commit} {path}: {x}" for x in s]
    certain = sorted(set(certain))
    suspicious = sorted(set(suspicious))
    if certain:
        return fail(f"{len(certain)} probable secret(s) in tracked files or history", certain[:20])
    if suspicious:
        return warn(f"{len(suspicious)} literal(s) assigned to secret-sounding names; a human must look",
                    suspicious[:20])
    return ok(f"no secret pattern in {len(tracked_files())} tracked files and {history_lines} added lines of history")


EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
HARMLESS_MAIL = re.compile(r"(?i)(@users\.noreply\.github\.com|noreply@github\.com|noreply@|@example\.(com|org|net)|@beispiel\.de)")
NOT_A_MAIL = re.compile(r"(?i)\.(png|svg|jpg|jpeg|ico|icns|ttf|js|ts|tsx|json|md|css|git)$")


def check_repo_emails(ctx):
    code, out = git("log", "--all", "--format=%ae%n%ce")
    if code != 0:
        return warn("git log could not run", cmd_evidence(["git", "log"], code, out, 5))
    addresses = sorted(set(a.strip() for a in out.splitlines() if a.strip()))
    personal = [a for a in addresses if not re.search(r"(?i)(@users\.noreply\.github\.com|^noreply@github\.com)$", a)]
    if personal:
        return fail(f"{len(personal)} author/committer address(es) are not GitHub noreply addresses", personal)
    # Addresses inside tracked files are not forbidden, but worth a look.
    in_files = []
    for f in tracked_files():
        p = ROOT / f
        if f in LOCK_FILES or not p.is_file() or p.stat().st_size > 3 * 1024 * 1024:
            continue
        data = p.read_bytes()
        if b"\0" in data:
            continue
        for m in EMAIL.finditer(data.decode("utf-8", "replace")):
            a = m.group(0)
            if not HARMLESS_MAIL.search(a) and not NOT_A_MAIL.search(a):
                in_files.append(f"{f}: {a}")
    in_files = sorted(set(in_files))
    if in_files:
        return warn(f"commits use only noreply addresses, but {len(in_files)} e-mail address(es) appear in tracked files",
                    in_files[:15])
    return ok(f"all commits use GitHub noreply addresses ({len(addresses)} distinct); no address in tracked files")


# ---------------------------------------------------------------- licence

def check_license_text(ctx):
    path = ROOT / "LICENSE.md"
    if not path.exists():
        return fail("LICENSE.md is missing")
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    if "\n---\n" not in text:
        return fail("LICENSE.md has no '---' line that separates the notice from the licence text")
    body = text.split("\n---\n", 1)[1].strip()
    digest = hashlib.sha256(body.encode("utf-8")).hexdigest()
    if "PolyForm Noncommercial License 1.0.0" not in body:
        return fail("the licence body does not name the PolyForm Noncommercial License 1.0.0")
    if digest != LICENSE_BODY_SHA256:
        return fail("the licence body differs from the pinned text",
                    [f"expected sha256 {LICENSE_BODY_SHA256}", f"found    sha256 {digest}",
                     "If the change is intended, compare with https://polyformproject.org/licenses/noncommercial/1.0.0 and update LICENSE_BODY_SHA256."])
    return ok("LICENSE.md body matches the pinned PolyForm Noncommercial 1.0.0 text (pinned 2026-12-02; equality with upstream is a manual check)")


def check_license_fields(ctx):
    problems = []
    m = re.search(r"\[workspace\.package\](.*?)(?:\n\[|\Z)", read("Cargo.toml"), re.S)
    cargo = re.search(r'^license\s*=\s*"([^"]*)"', m.group(1), re.M) if m else None
    if not cargo or cargo.group(1) != LICENSE_ID:
        problems.append(f"Cargo.toml [workspace.package] license = {cargo.group(1) if cargo else 'missing'}")
    npm = json.loads(read("ui/package.json")).get("license")
    if npm != LICENSE_ID:
        problems.append(f"ui/package.json license = {npm}")
    meta, err = cargo_metadata()
    if meta:
        for p in meta["packages"]:
            if p["source"] is None and p.get("license") != LICENSE_ID:
                problems.append(f"workspace crate {p['name']} license = {p.get('license')}")
    else:
        problems.append("cargo metadata could not run, workspace crates not checked: " + " | ".join(err[-2:]))
    if problems:
        return fail("licence fields do not all say " + LICENSE_ID, problems)
    return ok(f"Cargo.toml, every workspace crate and ui/package.json declare {LICENSE_ID}")


def check_license_readme(ctx):
    text = read("README.md") if (ROOT / "README.md").exists() else ""
    missing = []
    if "PolyForm Noncommercial" not in text:
        missing.append("README.md does not name the PolyForm Noncommercial licence")
    if "LICENSE.md" not in text:
        missing.append("README.md does not link LICENSE.md")
    if not (ROOT / "docs" / "THIRD-PARTY.md").exists():
        missing.append("docs/THIRD-PARTY.md is missing")
    elif "THIRD-PARTY.md" not in text:
        missing.append("README.md does not link docs/THIRD-PARTY.md")
    if missing:
        return fail("the licence is not fully stated in the README", missing)
    return ok("README names the licence and links LICENSE.md and docs/THIRD-PARTY.md")


def check_license_notices(ctx):
    """The complete list of third-party licences with their texts must ship with the installers."""
    path = ROOT / "docs" / "THIRD-PARTY.md"
    if not path.exists():
        return fail("docs/THIRD-PARTY.md is missing")
    text = path.read_text(encoding="utf-8")
    open_notes = [l.strip() for l in text.splitlines() if re.search(r"(?i)not been done yet|\bTODO\b|not read one by one", l)]
    if open_notes:
        return warn("docs/THIRD-PARTY.md itself says the full list of third-party licence texts is not done",
                    open_notes[:5])
    full = ROOT / "THIRD-PARTY-LICENSES.md"
    if not full.exists():
        return fail("THIRD-PARTY-LICENSES.md is missing: run scripts/third_party_licenses.py")
    conf = json.loads((ROOT / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
    resources = conf.get("bundle", {}).get("resources") or {}
    shipped = resources.values() if isinstance(resources, dict) else resources
    if not any("THIRD-PARTY-LICENSES.md" in str(r) for r in shipped):
        return fail("THIRD-PARTY-LICENSES.md is not bundled (bundle.resources in src-tauri/tauri.conf.json)")
    return ok("THIRD-PARTY-LICENSES.md exists and is bundled with the installers; docs/THIRD-PARTY.md names no open work")


def check_license_rust_deps(ctx):
    meta, err = cargo_metadata()
    if not meta:
        return warn("cargo metadata could not run, Rust dependencies not checked", err)
    bad, count = [], 0
    for p in meta["packages"]:
        if p["source"] is None:
            continue  # workspace member
        count += 1
        lic = p.get("license")
        if not lic:
            bad.append(f"{p['name']} {p['version']}: no licence declared" + (" (only a licence file)" if p.get("license_file") else ""))
        elif not license_allowed(lic):
            bad.append(f"{p['name']} {p['version']}: {lic}")
    if bad:
        return fail(f"{len(bad)} of {count} Rust dependencies have no allowed licence", sorted(bad)[:40])
    return ok(f"all {count} Rust dependencies declare an allowed licence")


def check_license_npm_deps(ctx):
    path = ROOT / "ui" / "package-lock.json"
    if not path.exists():
        return fail("ui/package-lock.json is missing")
    packages = json.loads(path.read_text(encoding="utf-8")).get("packages", {})
    bad, count = [], 0
    for name, info in packages.items():
        if not name or info.get("dev") or info.get("link"):
            continue
        count += 1
        lic = info.get("license")
        short = name.replace("node_modules/", "")
        if not lic or not isinstance(lic, str):
            bad.append(f"{short} {info.get('version')}: no licence declared")
        elif not license_allowed(lic):
            bad.append(f"{short} {info.get('version')}: {lic}")
    if count == 0:
        return fail("no runtime npm dependency found in ui/package-lock.json; the lock file looks wrong")
    if bad:
        return fail(f"{len(bad)} of {count} runtime npm dependencies have no allowed licence", sorted(bad)[:40])
    return ok(f"all {count} runtime npm dependencies declare an allowed licence")


def check_license_fonts(ctx):
    folder = ROOT / "crates" / "export" / "fonts"
    fonts = sorted(p for p in folder.glob("*") if p.suffix.lower() in (".ttf", ".otf", ".woff", ".woff2"))
    if not fonts:
        return fail("no font files in crates/export/fonts")
    families = sorted({re.split(r"[-.]", p.name)[0] for p in fonts})
    missing = []
    for family in families:
        texts = [p for p in folder.glob("*.txt") if family.lower() in p.name.lower()]
        if not texts:
            missing.append(f"{family}: no licence file next to the font")
        elif not any("SIL OPEN FONT LICENSE" in p.read_text(encoding="utf-8", errors="replace").upper() for p in texts):
            missing.append(f"{family}: {texts[0].name} does not contain the SIL Open Font License")
    if missing:
        return fail("font licence files are missing or unexpected", missing)
    return ok(f"{len(fonts)} font files, {len(families)} families, each with its OFL text next to it")


# ---------------------------------------------------------------- versions

def versions():
    m = re.search(r"\[workspace\.package\](.*?)(?:\n\[|\Z)", read("Cargo.toml"), re.S)
    v = re.search(r'^version\s*=\s*"([^"]*)"', m.group(1), re.M) if m else None
    return {
        "Cargo.toml": v.group(1) if v else None,
        "src-tauri/tauri.conf.json": json.loads(read("src-tauri/tauri.conf.json")).get("version"),
        "ui/package.json": json.loads(read("ui/package.json")).get("version"),
    }


def check_version_consistent(ctx):
    v = versions()
    lines = [f"{k}: {val}" for k, val in v.items()]
    meta, _ = cargo_metadata()
    if meta:
        odd = [f"crate {p['name']}: {p['version']}" for p in meta["packages"]
               if p["source"] is None and p["version"] != v["Cargo.toml"]]
        if odd:
            return fail("workspace crates do not all carry the workspace version", lines + odd)
    if not v["Cargo.toml"] or v["Cargo.toml"] != v["src-tauri/tauri.conf.json"]:
        return fail("Cargo.toml and src-tauri/tauri.conf.json disagree on the version", lines)
    if v["ui/package.json"] != v["Cargo.toml"]:
        return warn("ui/package.json carries a different version than the app", lines)
    return ok(f"version {v['Cargo.toml']} in Cargo.toml, tauri.conf.json and ui/package.json")


def check_version_stable(ctx):
    v = versions()["Cargo.toml"] or ""
    if v.startswith("0."):
        return warn(f"the version is still {v} (0.x signals 'not stable yet')", [f"Cargo.toml [workspace.package] version = {v}"])
    return ok(f"version {v} is 1.0 or later")


def check_version_tag(ctx):
    v = versions()["Cargo.toml"]
    code, out = git("tag", "--list", f"v{v}")
    if code != 0:
        return warn("git tag could not run", cmd_evidence(["git", "tag", "--list"], code, out, 5))
    if out.strip():
        _, at = git("rev-list", "-n", "1", f"v{v}")
        return warn(f"tag v{v} already exists; a new release needs a new version",
                    [f"$ git tag --list v{v}", out.strip(), f"points at {at.strip()[:10]}"])
    return ok(f"tag v{v} does not exist yet")


# ---------------------------------------------------------------- quality gates

def check_quality_check_sh(ctx):
    cmd = ["./scripts/check.sh"]
    code, out = run(cmd, timeout=3600)
    if code is None:
        return warn("scripts/check.sh could not be started", cmd_evidence(cmd, code, out))
    if code != 0:
        return fail("scripts/check.sh failed (fmt, clippy, cargo test, typecheck, lint, UI tests, build)",
                    cmd_evidence(cmd, code, out, 40))
    tests = sum(int(n) for n in re.findall(r"test result: ok\. (\d+) passed", out))
    return ok(f"scripts/check.sh passed ({tests} Rust tests reported ok)")


def check_quality_fast_gates(ctx):
    """--quick only: the gates of check.sh without `cargo test` and the UI build."""
    gates = [
        ["cargo", "fmt", "--all", "--check"],
        ["cargo", "clippy", "--workspace", "--all-targets", "--all-features", "--", "-D", "warnings"],
        ["npm", "--prefix", "ui", "run", "typecheck"],
        ["npm", "--prefix", "ui", "run", "lint"],
        ["npm", "--prefix", "ui", "test"],
    ]
    for cmd in gates:
        code, out = run(cmd, timeout=1800)
        if code is None:
            return warn("a gate could not be started", cmd_evidence(cmd, code, out))
        if code != 0:
            return fail(f"gate failed: {' '.join(cmd[:4])}", cmd_evidence(cmd, code, out, 30))
    return ok("fmt, clippy, typecheck, lint and UI tests pass (cargo test and build are skipped by --quick)")


LEFTOVERS = {
    ".rs": [r"\btodo!\s*\(", r"\bunimplemented!\s*\(", r"\bdbg!\s*\("],
    ".ts": [r"\bconsole\.log\s*\(", r"^\s*debugger\b"],
    ".tsx": [r"\bconsole\.log\s*\(", r"^\s*debugger\b"],
}


def check_quality_leftovers(ctx):
    hits, files = [], 0
    for pattern in PRODUCT_CODE:
        for folder in ROOT.glob(pattern):
            for p in sorted(folder.rglob("*")):
                rules = LEFTOVERS.get(p.suffix)
                if not rules or not p.is_file() or re.search(r"\.test\.tsx?$", p.name) or "generated" in p.parts:
                    continue
                files += 1
                for no, line in enumerate(p.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
                    # Unit tests sit at the end of a Rust file; they are not product code.
                    if p.suffix == ".rs" and line.strip() == "#[cfg(test)]":
                        break
                    if line.lstrip().startswith("//"):
                        continue
                    if any(re.search(r, line) for r in rules):
                        hits.append(f"{p.relative_to(ROOT)}:{no}: {line.strip()[:120]}")
    if hits:
        return fail(f"{len(hits)} debugging leftover(s) in product code", hits[:30])
    return ok(f"no todo!, unimplemented!, dbg!, console.log or debugger in {files} product source files")


# ---------------------------------------------------------------- translations

def catalogs():
    de = json.loads(read("ui/src/i18n/de.json"))
    en = json.loads(read("ui/src/i18n/en.json"))
    return de, en


def check_i18n_keys(ctx):
    de, en = catalogs()
    only_de = sorted(set(de) - set(en))
    only_en = sorted(set(en) - set(de))
    if only_de or only_en:
        return fail(f"de.json and en.json differ in their keys ({len(only_de)} only German, {len(only_en)} only English)",
                    [f"only in de.json: {k}" for k in only_de[:15]] + [f"only in en.json: {k}" for k in only_en[:15]])
    return ok(f"de.json and en.json have the same {len(en)} keys")


def check_i18n_values(ctx):
    de, en = catalogs()
    problems = []
    for lang, cat in (("de", de), ("en", en)):
        for k, v in cat.items():
            if not isinstance(v, str) or not v.strip():
                problems.append(f"{lang}.json {k}: empty value")
    placeholder = re.compile(r"\{[A-Za-z0-9_]+\}")
    for k in sorted(set(de) & set(en)):
        a, b = sorted(set(placeholder.findall(str(de[k])))), sorted(set(placeholder.findall(str(en[k]))))
        if a != b:
            problems.append(f"{k}: placeholders differ, de {a} / en {b}")
    if problems:
        return fail(f"{len(problems)} problem(s) in the translation values", problems[:30])
    return ok("no empty values; placeholders match in both languages")


# Stems that only occur when an umlaut or ß was written with an ASCII substitute.
UMLAUT_SUBSTITUTES = re.compile(
    r"(?i)\b\w*(fuer|ueber|koenn|loesch|aender|oeffn|groess|schliess|zurueck|waehl|fueg|verfueg|moegl|naechst|"
    r"pruef|gueltig|fuehr|schluessel|laenge|hoehe|staerk|fuell|eintraeg|schaltflaech|oberflaech|haeufig|"
    r"erklaer|geraet|aehnlich|ungueltig|verknuepf|hinzufueg|praesent|uebersicht|menue|gross\b|heiss|weiss\b|"
    r"ausser|strasse|massstab|regelmaess|gemaess)\w*")


def check_i18n_umlauts(ctx):
    de, _ = catalogs()
    hits = []
    for k, v in de.items():
        for m in UMLAUT_SUBSTITUTES.finditer(str(v)):
            hits.append(f"{k}: “{m.group(0)}” in “{str(v)[:70]}”")
    if hits:
        return fail(f"{len(hits)} German text(s) seem to use ae/oe/ue/ss instead of umlauts", hits[:30])
    return ok(f"no ASCII umlaut substitute found in {len(de)} German texts (word-list heuristic)")


# ---------------------------------------------------------------- own UI instances

class HarnessError(Exception):
    """The test instances could not be started. `product` is True when the
    reason is a failing build of the product itself."""

    def __init__(self, message, evidence=None, product=False):
        super().__init__(message)
        self.evidence = evidence or []
        self.product = product


def port_free(port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            return False
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family, socket.SOCK_STREAM) as s:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                s.bind((host, port))
        except OSError as e:
            if family == socket.AF_INET or getattr(e, "errno", None) == 48:
                return False
    return True


def pick_port(preferred, taken=()):
    forbidden = {5173, 5174, *taken}  # 5173/5174 belong to someone else
    if preferred not in forbidden and port_free(preferred):
        return preferred
    for _ in range(50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        if port not in forbidden:
            return port
    raise HarnessError("no free port found")


def wait_for_port(port, proc, seconds=20):
    end = time.time() + seconds
    while time.time() < end:
        if proc.poll() is not None:
            return False
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.3)
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return True
        time.sleep(0.2)
    return False


class Instances:
    """Our own core (dev server) and our own static UI server. Only processes
    started here are ever stopped, and only by their PID."""

    def __init__(self):
        self.tmp = None
        self.ui_port = None
        self.core_port = None
        self.core = None
        self.web = None
        self.error = None

    @property
    def url(self):
        return f"http://127.0.0.1:{self.ui_port}/"

    def ensure(self):
        if self.error:
            raise self.error
        if self.web:
            return
        try:
            self._start()
        except HarnessError as e:
            self.error = e
            self.stop()
            raise

    def _start(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="mindmap-release-check-"))
        self.ui_port = pick_port(5193)
        self.core_port = pick_port(5194, taken=(self.ui_port,))

        cmd = ["cargo", "build", "-p", "mindmap-mcp", "--features", "devserver", "--bin", "devserver"]
        code, out = run(cmd, timeout=1800)
        if code != 0:
            raise HarnessError("the dev server (Rust core) does not build", cmd_evidence(cmd, code, out), product=code is not None)

        # A second `vite` dev server fails on a lock, so the UI is built and served as files.
        dist = self.tmp / "dist"
        cmd = ["npx", "vite", "build", "--outDir", str(dist), "--emptyOutDir"]
        env = dict(os.environ, VITE_DEVSERVER_URL=f"http://127.0.0.1:{self.core_port}/rpc")
        code, out = run(cmd, cwd=ROOT / "ui", timeout=900, env=env)
        if code != 0:
            raise HarnessError("the UI does not build", cmd_evidence(cmd, code, out), product=code is not None)

        self.start_core()
        self.web = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(self.ui_port), "--bind", "127.0.0.1", "--directory", str(dist)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if not wait_for_port(self.ui_port, self.web):
            raise HarnessError(f"the static UI server did not come up on port {self.ui_port}")

    def start_core(self):
        """(Re)starts the core with an empty document and no recovery snapshots."""
        self.stop_process(self.core)
        recovery = Path(tempfile.gettempdir()) / f"mindmap-recovery-{self.core_port}"
        shutil.rmtree(recovery, ignore_errors=True)
        recovery.mkdir(exist_ok=True)
        log = open(self.tmp / "core.log", "ab")
        self.core = subprocess.Popen([str(ROOT / "target" / "debug" / "devserver"), str(self.core_port)],
                                     cwd=str(ROOT), stdout=log, stderr=log)
        if not wait_for_port(self.core_port, self.core):
            raise HarnessError(f"the core did not come up on port {self.core_port}",
                               tail((self.tmp / "core.log").read_text(errors="replace"), 8))

    @staticmethod
    def stop_process(proc):
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)

    def stop(self):
        self.stop_process(self.web)
        self.stop_process(self.core)
        self.web = self.core = None
        if self.tmp:
            shutil.rmtree(self.tmp, ignore_errors=True)
        if self.core_port:
            shutil.rmtree(Path(tempfile.gettempdir()) / f"mindmap-recovery-{self.core_port}", ignore_errors=True)


def harness_result(e):
    """Turns a start-up problem into a result: a broken product build fails, anything else warns."""
    if e.product:
        return fail(f"own test instances could not start: {e}", e.evidence)
    return warn(f"could not run: {e}", e.evidence)


def import_playwright():
    try:
        from playwright.sync_api import sync_playwright
        return sync_playwright
    except ImportError as e:
        raise HarnessError(f"the playwright Python package is not installed ({e})")


# ---------------------------------------------------------------- UI regression

def check_ui_regression(ctx):
    inst = ctx["instances"]
    try:
        import_playwright()
        inst.ensure()
        inst.start_core()
    except HarnessError as e:
        return harness_result(e)
    # ui_check.py hard-codes the ports and finds its fixtures next to itself.
    work = inst.tmp / "regression"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    source = (ROOT / "scripts" / "ui_check.py").read_text(encoding="utf-8")
    source = source.replace("http://localhost:5173", f"http://127.0.0.1:{inst.ui_port}")
    source = source.replace("5173", str(inst.ui_port)).replace("5174", str(inst.core_port))
    (work / "ui_check.py").write_text(source, encoding="utf-8")
    os.symlink(ROOT / "scripts" / "fixtures", work / "fixtures")
    cmd = [sys.executable, str(work / "ui_check.py"), str(work / "out")]
    code, out = run(cmd, cwd=work, timeout=2400)
    shown = ["$ python3 <copy of scripts/ui_check.py with ports "
             f"{inst.ui_port}/{inst.core_port}> <out>", f"exit code: {code}"] + tail(out, 40)
    try:
        inst.start_core()  # leave a fresh document for the checks that follow
    except HarnessError as e:
        shown.append(f"core restart after the run failed: {e}")
    if code != 0:
        return fail("the UI regression (scripts/ui_check.py) reports errors", shown)
    return ok("scripts/ui_check.py passed against own instances "
              f"(UI {inst.ui_port}, core {inst.core_port}, production build of the UI)")


# ---------------------------------------------------------------- UI smoke

LOCALES = ["en-US", "de-DE"]
SCHEMES = ["light", "dark"]
SIZES = [(1440, 900), (800, 600)]

# Runs in the page: what a user can see and reach right now.
PAGE_FACTS = r"""
() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
      && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
  }
  const describe = (el) => {
    const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
    return `${el.tagName.toLowerCase()}${cls} ${el.outerHTML.replace(/\s+/g, ' ').slice(0, 90)}`
  }
  const name = (el) => {
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ')
    const img = el.querySelector('img[alt], svg[aria-label], svg title')
    return (el.getAttribute('aria-label') || by || el.textContent || el.getAttribute('title') || el.getAttribute('value')
      || (img && (img.getAttribute('alt') || img.getAttribute('aria-label') || img.textContent)) || '').trim()
  }
  const buttons = [...document.querySelectorAll('button, [role=button], input[type=button], input[type=submit]')].filter(visible)
  const texts = [document.body.innerText]
  for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]')) {
    if (!visible(el)) continue
    for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (el.getAttribute(a)) texts.push(el.getAttribute(a))
  }
  const doc = document.documentElement
  // A shell with `overflow: hidden` never scrolls sideways; it cuts controls off instead.
  const scrollable = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(e).overflowX)) return true; return false }
  const cutOff = [...document.querySelectorAll('button, input, select, textarea, [role=button]')].filter((el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('svg')
      && (r.right > innerWidth + 1 || r.left < -1) && !scrollable(el)
  })
  return {
    cutOff: cutOff.map(describe),
    overflow: Math.max(doc.scrollWidth, document.body.scrollWidth) - doc.clientWidth,
    buttons: buttons.length,
    unnamed: buttons.filter((b) => !name(b)).map(describe),
    texts,
  }
}
"""

# Endings that make "word.word" a file name or a domain, not a message key.
NOT_A_KEY_SUFFIX = {"json", "md", "io", "mindmap", "mindproject", "txt", "png", "svg", "pdf", "xml", "html",
                    "com", "org", "de", "mm", "opml", "bpmn", "archimate", "csv", "wav", "webm", "mp4"}


def raw_keys(texts):
    """Message keys that reached the screen untranslated, e.g. "toolbar.save"."""
    de, en = catalogs()
    keys = set(de) | set(en)
    prefixes = "|".join(sorted({re.escape(k.split(".")[0]) for k in keys}, key=len, reverse=True))
    pattern = re.compile(r"(?<![\w./-])(?:%s)(?:\.[A-Za-z][A-Za-z0-9_]*)+(?![\w-])" % prefixes)
    found = set()
    for text in texts:
        for m in pattern.finditer(text):
            token = m.group(0)
            if token in keys or token.rsplit(".", 1)[1].lower() not in NOT_A_KEY_SUFFIX:
                found.add(token)
    return sorted(found)


def open_app(browser, url, locale, scheme, size, problems, label):
    context = browser.new_context(viewport={"width": size[0], "height": size[1]}, color_scheme=scheme, locale=locale)
    page = context.new_page()
    page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
    page.on("console", lambda m: m.type == "error" and problems.append(f"{label}: console error: {m.text[:200]}"))
    page.on("pageerror", lambda e: problems.append(f"{label}: page error: {str(e)[:200]}"))
    page.goto(url)
    page.wait_for_selector("[data-node]", timeout=20000)
    page.wait_for_timeout(400)
    return context, page


def smoke_one(browser, url, locale, scheme, size, problems, label):
    de, en = catalogs()
    catalog = de if locale.startswith("de") else en
    context, page = open_app(browser, url, locale, scheme, size, problems, label)
    try:
        facts = page.evaluate(PAGE_FACTS)
        if facts["overflow"] > 1:
            problems.append(f"{label}: page is {facts['overflow']} px wider than the window (horizontal overflow)")
        for c in facts["cutOff"][:5]:
            problems.append(f"{label}: control reaches beyond the window edge (cut off sideways): {c}")
        if facts["buttons"] == 0:
            problems.append(f"{label}: no visible button at all")
        for b in facts["unnamed"][:5]:
            problems.append(f"{label}: button without accessible name: {b}")
        for key in raw_keys(facts["texts"])[:5]:
            problems.append(f"{label}: raw message key on screen: {key}")
        # The interface must really be in the language of the system.
        if catalog["app.untitled"] not in " ".join(facts["texts"]) and catalog["palette.title"] not in " ".join(facts["texts"]):
            page.keyboard.press(f"{MOD}+k")
            page.wait_for_timeout(300)
            if page.locator(f"[role=dialog] input[placeholder={json.dumps(catalog['palette.placeholder'])}]").count() == 0:
                problems.append(f"{label}: the interface is not in the language of locale {locale}")
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
        # Command palette.
        page.keyboard.press(f"{MOD}+k")
        try:
            page.wait_for_selector("[role=dialog] [role=option]", timeout=4000)
            options = page.locator("[role=dialog] [role=option]").count()
            placeholder = page.locator("[role=dialog] input").first.get_attribute("placeholder")
            if placeholder != catalog["palette.placeholder"]:
                problems.append(f"{label}: palette placeholder is “{placeholder}”, expected “{catalog['palette.placeholder']}”")
            for key in raw_keys(page.evaluate(PAGE_FACTS)["texts"])[:5]:
                problems.append(f"{label}: raw message key in the command palette: {key}")
        except Exception as e:  # noqa: BLE001 - Playwright raises its own timeout type
            options = 0
            problems.append(f"{label}: command palette did not open with {MOD}+K or lists no commands ({type(e).__name__})")
        return options
    finally:
        context.close()


def smoke_matrix(ctx, engine):
    """Runs every combination of language, theme and window size in one engine.
    Returns a Result. An engine that cannot launch is a WARN for webkit."""
    inst = ctx["instances"]
    try:
        sync_playwright = import_playwright()
        inst.ensure()
        inst.start_core()
    except HarnessError as e:
        return harness_result(e)
    problems, runs, options_seen = [], 0, []
    with sync_playwright() as p:
        try:
            browser = getattr(p, engine).launch()
        except Exception as e:  # noqa: BLE001
            message = str(e).strip().splitlines()[0][:300]
            return warn(f"{engine} could not be launched, so this engine was not tested", [message])
        try:
            for locale in LOCALES:
                for scheme in SCHEMES:
                    for size in SIZES:
                        label = f"{engine} {locale} {scheme} {size[0]}x{size[1]}"
                        runs += 1
                        try:
                            options_seen.append(smoke_one(browser, inst.url, locale, scheme, size, problems, label))
                        except Exception as e:  # noqa: BLE001
                            problems.append(f"{label}: the app did not load: {str(e).strip().splitlines()[0][:200]}")
        finally:
            browser.close()
    problems = list(dict.fromkeys(problems))
    if problems:
        return fail(f"{len(problems)} problem(s) in {runs} smoke runs with {engine}", problems[:40])
    return ok(f"{runs} smoke runs with {engine} (en/de, light/dark, 1440x900 and 800x600): app loads, no errors, "
              f"no overflow, all buttons named, no raw keys, palette lists {min(options_seen)}–{max(options_seen)} commands")


def check_ui_smoke_chromium(ctx):
    return smoke_matrix(ctx, "chromium")


def check_ui_smoke_webkit(ctx):
    return smoke_matrix(ctx, "webkit")


# ---------------------------------------------------------------- accessibility measurements

# Runs in the page. Contrast after WCAG 2.x; text inside the map (SVG) is the user's own styling.
A11Y_MEASURE = r"""
() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05
      && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
  }
  const rgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 })
  const background = (el) => {
    const layers = []
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor)
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 }
    for (const c of layers.reverse()) bg = over(c, bg)
    return bg
  }
  const describe = (el) => {
    const text = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
    const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
    return `${el.tagName.toLowerCase()}${cls}${text ? ` “${text}”` : ''}`
  }
  const out = { contrast: [], targets: [], texts: 0, controls: 0, unparsed: 0 }
  const seen = new Set()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || !n.nodeValue.trim() || el.closest('svg') || seen.has(el) || !visible(el)) continue
    if (el.closest(':disabled,[aria-disabled=true]')) continue
    seen.add(el)
    const s = getComputedStyle(el)
    const fg0 = rgb(s.color)
    if (!fg0) { out.unparsed++; continue }
    out.texts++
    const bg = background(el)
    const fg = over({ ...fg0, a: fg0.a * Number(s.opacity) }, bg)
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const size = parseFloat(s.fontSize)
    const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700)
    if (ratio < (large ? 3 : 4.5)) out.contrast.push({ el: describe(el), ratio: Math.round(ratio * 100) / 100, size, large })
  }
  // Native check boxes, radio buttons and sliders keep the size the system gives them.
  const controls = [...document.querySelectorAll('button, input, select, textarea, [role=button]')]
    .filter((el) => visible(el) && !el.disabled && !['checkbox', 'radio', 'range', 'hidden'].includes(el.type))
  out.controls = controls.length
  for (const el of controls) {
    const r = el.getBoundingClientRect()
    if (r.width < 24 || r.height < 24) out.targets.push({ el: describe(el), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 })
  }
  return out
}
"""


def a11y_measurements(ctx):
    """Start screen and one selected topic, in both themes. Cached for the two checks."""
    if "a11y" in _cache:
        return _cache["a11y"]
    inst = ctx["instances"]
    sync_playwright = import_playwright()
    inst.ensure()
    inst.start_core()
    data = {"contrast": {}, "targets": {}, "texts": 0, "controls": 0, "unparsed": 0, "states": []}
    problems = []
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
        except Exception as e:  # noqa: BLE001
            raise HarnessError(f"chromium could not be launched: {str(e).strip().splitlines()[0][:200]}")
        try:
            for scheme in SCHEMES:
                context, page = open_app(browser, inst.url, "en-US", scheme, (1440, 900), problems, f"a11y {scheme}")
                for state in ("start", "topic selected"):
                    if state == "topic selected":
                        page.locator("[data-node]").first.click()
                        page.wait_for_timeout(400)
                    m = page.evaluate(A11Y_MEASURE)
                    where = f"{scheme}, {state}"
                    data["states"].append(where)
                    data["texts"] += m["texts"]
                    data["controls"] += m["controls"]
                    data["unparsed"] += m["unparsed"]
                    for c in m["contrast"]:
                        data["contrast"].setdefault((c["el"], c["ratio"], scheme), dict(c, where=where))
                    for t in m["targets"]:
                        data["targets"].setdefault((t["el"], t["w"], t["h"]), dict(t, where=where))
                context.close()
        finally:
            browser.close()
    _cache["a11y"] = data
    return data


def check_a11y_contrast(ctx):
    try:
        data = a11y_measurements(ctx)
    except HarnessError as e:
        return harness_result(e)
    except Exception as e:  # noqa: BLE001
        return warn("the measurement could not run", [str(e).strip().splitlines()[0][:300]])
    low = sorted(data["contrast"].values(), key=lambda c: c["ratio"])
    scope = f"{data['texts']} text elements measured in {len(data['states'])} states ({'; '.join(data['states'])})"
    notes = [f"{data['unparsed']} text element(s) have a colour that could not be parsed and were not measured"] if data["unparsed"] else []
    if low:
        return warn(f"{len(low)} text element(s) below the WCAG contrast of 4.5:1 (3:1 for large text)",
                    [scope] + notes + [f"{c['ratio']}:1 at {c['size']}px{' (large)' if c['large'] else ''}  {c['el']}  [{c['where']}]" for c in low[:5]])
    if notes:
        return warn("no low contrast found, but some text could not be measured", [scope] + notes)
    return ok(f"no text below 4.5:1 (3:1 large); {scope}")


def check_a11y_targets(ctx):
    try:
        data = a11y_measurements(ctx)
    except HarnessError as e:
        return harness_result(e)
    except Exception as e:  # noqa: BLE001
        return warn("the measurement could not run", [str(e).strip().splitlines()[0][:300]])
    small = sorted(data["targets"].values(), key=lambda t: (min(t["w"], t["h"]), t["w"] * t["h"]))
    scope = f"{data['controls']} buttons and inputs measured in {len(data['states'])} states (native check boxes, radio buttons and sliders excluded)"
    if small:
        return warn(f"{len(small)} click target(s) smaller than 24x24 CSS px",
                    [scope] + [f"{t['w']}x{t['h']} px  {t['el']}  [{t['where']}]" for t in small[:5]])
    return ok(f"no click target below 24x24 px; {scope}")


# ---------------------------------------------------------------- documentation

GERMAN_WORDS = {"der", "die", "das", "und", "mit", "für", "ist", "nicht", "ein", "eine", "oder", "auf", "über",
                "wird", "werden", "den", "dem", "im", "zum", "zur", "auch", "nur", "sind", "beim", "durch"}
ENGLISH_WORDS = {"the", "and", "with", "for", "is", "not", "a", "an", "of", "to", "or", "on", "are", "this",
                 "that", "it", "you", "can", "from", "by", "as", "be", "your", "which"}


def prose(markdown):
    """Markdown without code blocks, inline code and link targets."""
    text = re.sub(r"```.*?```", " ", markdown, flags=re.S)
    text = re.sub(r"`[^`]*`", " ", text)
    return re.sub(r"\]\([^)]*\)", "] ", text)


def check_docs_readme_english(ctx):
    if not (ROOT / "README.md").exists():
        return fail("README.md is missing")
    words = re.findall(r"[A-Za-zÄÖÜäöüß]+", prose(read("README.md")).lower())
    german = sum(w in GERMAN_WORDS for w in words)
    english = sum(w in ENGLISH_WORDS for w in words)
    umlauts = sum(1 for w in words if re.search(r"[äöüß]", w))
    share = german / max(1, german + english)
    counts = [f"{len(words)} words; German function words {german}, English function words {english}, words with umlauts {umlauts}",
              f"German share of function words: {share:.0%} (limit 25 %)"]
    if share > 0.25:
        return fail("README.md is not written in English (heuristic)", counts)
    return ok("README.md reads as English (heuristic)", counts)


def check_docs_readme_content(ctx):
    if not (ROOT / "README.md").exists():
        return fail("README.md is missing")
    text = read("README.md")
    missing = []
    if not re.search(r"(?i)\b(install|installation|download)", text):
        missing.append("no word about installation (install / download)")
    if not re.search(r"(?i)\bbuild", text) or "tauri" not in text.lower():
        missing.append("no instructions to build from source")
    if not re.search(r"(?i)licen[sc]e", text):
        missing.append("no licence section")
    if not re.search(r"\]\((?:\./)?docs/tutorials/?[^)]*\)", text):
        missing.append("no link into docs/tutorials/")
    if missing:
        return fail("README.md lacks required content", missing)
    return ok("README.md covers installation, build, licence and links to the tutorials")


MD_LINK = re.compile(r"(!?)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
HTML_SRC = re.compile(r"<(img|a|video|source)\b[^>]*?\b(?:src|href)=[\"']([^\"']+)[\"']", re.I)


def links_in(path):
    """(is_image, target) for every Markdown or HTML link outside code blocks."""
    text = re.sub(r"```.*?```", " ", path.read_text(encoding="utf-8"), flags=re.S)
    text = re.sub(r"`[^`\n]*`", " ", text)
    found = [(bool(m.group(1)), m.group(2)) for m in MD_LINK.finditer(text)]
    found += [(m.group(1).lower() in ("img", "video", "source"), m.group(2)) for m in HTML_SRC.finditer(text)]
    return found


def broken_links(path, images_only=False):
    broken = []
    for is_image, target in links_in(path):
        if images_only and not is_image:
            continue
        if re.match(r"(?i)^(https?:|mailto:|#|data:)", target):
            continue
        file_part = target.split("#", 1)[0].split("?", 1)[0]
        resolved = (ROOT / file_part.lstrip("/")) if file_part.startswith("/") else (path.parent / file_part)
        if not resolved.exists():
            broken.append(f"{path.relative_to(ROOT)}: {target}")
    return broken


def tutorial_files():
    folder = ROOT / "docs" / "tutorials"
    return sorted(folder.rglob("*.md")) if folder.is_dir() else []


def check_docs_tutorials(ctx):
    if not (ROOT / "docs" / "tutorials").is_dir():
        return fail("docs/tutorials/ does not exist")
    files = tutorial_files()
    if len(files) < 3:
        return fail(f"docs/tutorials/ holds {len(files)} Markdown file(s); at least three are required",
                    [str(f.relative_to(ROOT)) for f in files])
    missing = [b for f in files for b in broken_links(f, images_only=True)]
    if missing:
        return fail(f"{len(missing)} image(s) referenced by the tutorials do not exist", missing[:30])
    images = sum(1 for f in files for is_image, _ in links_in(f) if is_image)
    return ok(f"{len(files)} tutorials; all {images} referenced images exist")


REQUIRED_DOCS = ["docs/FORMAT.md", "docs/DECISIONS.md", "docs/PROGRESS.md", "docs/USABILITY.md", "docs/THIRD-PARTY.md"]


def check_docs_files(ctx):
    missing = [d for d in REQUIRED_DOCS if not (ROOT / d).is_file() or not (ROOT / d).read_text(encoding="utf-8").strip()]
    if missing:
        return fail("required documents are missing or empty", missing)
    return ok("FORMAT, DECISIONS, PROGRESS, USABILITY and THIRD-PARTY exist in docs/")


def check_docs_links(ctx):
    files = ([ROOT / "README.md"] if (ROOT / "README.md").exists() else []) + tutorial_files()
    broken = [b for f in files for b in broken_links(f)]
    total = sum(len(links_in(f)) for f in files)
    if broken:
        return fail(f"{len(broken)} relative link(s) in README.md and the tutorials lead nowhere", broken[:30])
    if not tutorial_files():
        return ok(f"all relative links in README.md resolve ({total} links; there are no tutorials to check yet)")
    return ok(f"all relative links in README.md and {len(tutorial_files())} tutorials resolve ({total} links)")


def check_docs_unverified(ctx):
    """What the developers themselves list as not verified must be weighed before a release."""
    text = read("docs/PROGRESS.md") if (ROOT / "docs" / "PROGRESS.md").exists() else ""
    m = re.search(r"^## Nicht geprüft\s*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    known = re.search(r"^## Bekannte Fehler\s*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not m:
        return warn("docs/PROGRESS.md has no section 'Nicht geprüft'; the list of unverified points cannot be read")
    items = [l[2:].strip() for l in m.group(1).splitlines() if l.startswith("- ")]
    bugs = [l[2:].strip() for l in (known.group(1).splitlines() if known else []) if l.startswith("- ") and l[2:].strip().lower() != "keine"]
    if bugs:
        return fail(f"docs/PROGRESS.md lists {len(bugs)} known bug(s)", [b[:200] for b in bugs[:10]])
    if items:
        return warn(f"docs/PROGRESS.md lists {len(items)} point(s) as not verified; each needs a decision before release",
                    [i[:200] for i in items[:8]] + ([f"… and {len(items) - 8} more"] if len(items) > 8 else []))
    return ok("docs/PROGRESS.md lists no known bugs and nothing as unverified")


# ---------------------------------------------------------------- dependencies

def check_deps_audit(ctx):
    """Known vulnerabilities in dependencies (needs network access)."""
    findings, could_not = [], []
    cmd = ["cargo", "audit", "--json"]
    code, out = run(cmd, timeout=300)
    try:
        report = json.loads(out[out.index("{"):])
        for v in report["vulnerabilities"]["list"]:
            findings.append(f"cargo: {v['package']['name']} {v['package']['version']}: {v['advisory']['id']} {v['advisory']['title'][:80]}")
        notices = [f"cargo {kind}: {w['package']['name']} {w['package']['version']}"
                   + (f": {w['advisory']['id']} {w['advisory']['title'][:70]}" if w.get("advisory") else "")
                   for kind, entries in report.get("warnings", {}).items() for w in entries]
    except (ValueError, KeyError, TypeError):
        notices = []
        could_not += cmd_evidence(cmd, code, out, 4)
    cmd = ["npm", "--prefix", "ui", "audit", "--omit=dev", "--json"]
    code, out = run(cmd, timeout=300)
    try:
        report = json.loads(out[out.index("{"):])
        if "error" in report:
            raise ValueError(report["error"])
        for name, v in report.get("vulnerabilities", {}).items():
            findings.append(f"npm: {name}: severity {v.get('severity')}")
    except (ValueError, KeyError):
        could_not += cmd_evidence(cmd, code, out, 4)
    if findings:
        return fail(f"{len(findings)} known vulnerability(ies) in dependencies", findings[:30])
    if could_not:
        return warn("the vulnerability audit could not run completely (cargo-audit installed? network?)", could_not)
    if notices:
        return warn(f"no known vulnerability, but cargo audit prints {len(notices)} warning(s) (unmaintained, unsound or yanked crates)",
                    ["$ cargo audit --json"] + notices[:20])
    return ok("cargo audit and npm audit (runtime dependencies) report no known vulnerability")


# ---------------------------------------------------------------- packaging

def check_pkg_tauri_conf(ctx):
    conf = json.loads(read("src-tauri/tauri.conf.json"))
    problems = [f"{field} is missing" for field in ("productName", "identifier", "version") if not conf.get(field)]
    icons = conf.get("bundle", {}).get("icon", [])
    if not icons:
        problems.append("bundle.icon lists no icons")
    problems += [f"icon does not exist: src-tauri/{i}" for i in icons if not (ROOT / "src-tauri" / i).is_file()]
    if not conf.get("bundle", {}).get("active"):
        problems.append("bundle.active is not true")
    if not any(i.endswith(".icns") for i in icons) or not any(i.endswith(".ico") for i in icons):
        problems.append("icons for macOS (.icns) and Windows (.ico) are both needed")
    if problems:
        return fail("src-tauri/tauri.conf.json is not ready for packaging", problems)
    return ok(f"productName “{conf['productName']}”, identifier {conf['identifier']}, version {conf['version']}, {len(icons)} icons exist")


def check_pkg_csp(ctx):
    conf = json.loads(read("src-tauri/tauri.conf.json"))
    csp = conf.get("app", {}).get("security", {}).get("csp")
    if not csp:
        return warn("no Content Security Policy is set for the app window",
                    ["src-tauri/tauri.conf.json: app.security.csp = " + json.dumps(csp),
                     "Notes and imported files can carry markup; without a CSP nothing limits what injected script may load."])
    return ok("a Content Security Policy is set")


def check_pkg_workflow(ctx):
    path = ROOT / ".github" / "workflows" / "release.yml"
    if not path.exists():
        return fail(".github/workflows/release.yml is missing")
    text = re.sub(r"(?m)#.*$", "", path.read_text(encoding="utf-8"))
    missing = [name for name, rx in (("macOS", r"\bmacos-[\w.-]+"), ("Windows", r"\bwindows-[\w.-]+"), ("Linux", r"\bubuntu-[\w.-]+"))
               if not re.search(r"(?m)^\s*-?\s*(os|runs-on):\s*\[?[^\n]*" + rx, text)]
    if missing:
        return fail("release.yml does not build for: " + ", ".join(missing))
    notes = []
    if "tauri-action" not in text and "tauri build" not in text:
        return fail("release.yml never builds the Tauri bundle (no tauri-action, no `tauri build`)")
    if not re.search(r"(?i)APPLE_CERTIFICATE|APPLE_SIGNING_IDENTITY|WINDOWS_CERTIFICATE|signingIdentity", text):
        notes.append("the workflow configures no code signing; installers will be unsigned (see manual.signing)")
    if notes:
        return warn("release.yml builds macOS, Windows and Linux, but without code signing", notes)
    return ok("release.yml builds for macOS, Windows and Linux")


def check_pkg_bundle(ctx):
    started = time.time()
    cmd = ["npm", "--prefix", "ui", "run", "tauri", "build"]
    code, out = run(cmd, timeout=3600)
    if code is None:
        return warn("the installer build could not be started", cmd_evidence(cmd, code, out))
    if code != 0:
        return fail("the installer does not build", cmd_evidence(cmd, code, out, 40))
    folder = ROOT / "target" / "release" / "bundle"
    wanted = (".dmg", ".msi", ".exe", ".deb", ".rpm", ".AppImage")
    built = [p for p in folder.rglob("*") if p.is_file() and p.suffix in wanted and p.stat().st_mtime >= started - 5]
    apps = [p for p in folder.rglob("*.app") if p.is_dir() and p.stat().st_mtime >= started - 5]
    listed = [f"{p.stat().st_size / 1e6:.1f} MB  {p.relative_to(ROOT)}" for p in sorted(built)]
    for app in sorted(apps):
        size = sum(f.stat().st_size for f in app.rglob("*") if f.is_file())
        listed.append(f"{size / 1e6:.1f} MB  {app.relative_to(ROOT)}/")
    if not listed:
        return fail("the build ended without error but produced no installer", cmd_evidence(cmd, code, out, 15))
    return ok(f"installer built for this system: {len(listed)} file(s)", listed)


# ---------------------------------------------------------------- manual checks

def manual_check(summary, steps):
    return lambda ctx: manual(summary, steps)


MANUAL_CHECKS = [
    ("manual.macos_app", "The real Tauri app on macOS works", [
        "Build with `./scripts/package.sh`, install the .dmg on a Mac that never ran the app, start it from Applications.",
        "Create a map with a few topics, save it (⌘S, save dialog), quit, reopen via ⌘O (open dialog) and via double click in Finder.",
        "Drag a topic onto another topic: it is re-parented. Drag several selected topics at once.",
        "Drop an image and a PDF from Finder onto a topic: both appear as attachments, the image is shown.",
        "Record audio (microphone), video (camera) and the screen; macOS asks for permission each time; play each recording at the topic.",
        "Trackpad: two-finger swipe pans, pinch zooms around the pointer; zoom from about 2 % to 4000 %.",
        "Export PNG, SVG and PDF through the save dialog and compare them with the screen.",
        "Evidence: macOS version, app version, a screenshot or note per step.",
    ]),
    ("manual.windows_build", "The Windows installer installs and the app works", [
        "Run the workflow `release` (workflow_dispatch or tag) and download the .msi/.exe from the draft release.",
        "Install on Windows 10 or 11, start the app, create, save and reopen a map, export a PNG.",
        "Check recording with microphone and camera (WebView2) and the fonts in the PNG export.",
        "Evidence: link to the workflow run, Windows version, result per step.",
    ]),
    ("manual.linux_build", "The Linux packages install and the app works", [
        "Download .deb, .rpm and .AppImage from the draft release of the workflow `release`.",
        "Install the .deb on Ubuntu 22.04 or newer (and start the AppImage), create, save and reopen a map, export a PNG.",
        "Check recording (WebKitGTK supports fewer formats) and that the app reports an unsupported format instead of failing.",
        "Evidence: link to the workflow run, distribution and version, result per step.",
    ]),
    ("manual.screen_reader", "The app can be used with a screen reader (VoiceOver)", [
        "macOS: turn VoiceOver on with ⌘F5 and start the app.",
        "Walk through toolbar, map and sidebar with F6 and Tab: every control is announced with a name and a role.",
        "Create a topic, rename it, open the command palette (⌘K) and run a command; VoiceOver announces what happened.",
        "Open a dialog (Help, Export): focus moves into it, Esc closes it and focus returns.",
        "Evidence: list of controls that are silent or announced wrongly.",
    ]),
    ("manual.bpmn_interop", "Exported BPMN opens in Camunda Modeler and bpmn.io", [
        "Create a BPMN sheet with pool, two lanes, start event, user task, exclusive gateway, service task, end event and a message flow.",
        "Export as BPMN 2.0 XML. Open the file in Camunda Modeler and at https://demo.bpmn.io (drag the file in).",
        "All elements appear at their positions, flows are connected, there is no import warning.",
        "Change something there, save, import the file into the app: the change arrives.",
        "Evidence: tool versions, screenshots of both tools, any warning verbatim.",
    ]),
    ("manual.archimate_interop", "Exported ArchiMate opens in Archi", [
        "Create an ArchiMate sheet with elements of at least three layers and several relationship types.",
        "Export in the Open Group Model Exchange File Format and import it in Archi (File > Import > Open Exchange Format).",
        "Elements, relationships and the view appear; Archi's validator reports no error.",
        "Export from Archi and import into the app: the model arrives.",
        "Evidence: Archi version, screenshot, any validator message verbatim.",
    ]),
    ("manual.signing", "Installers are signed; the macOS app is notarised", [
        "macOS: `codesign --verify --deep --strict --verbose=2 <App>.app` and `spctl --assess --type execute -v <App>.app` both succeed.",
        "macOS: `xcrun stapler validate <App>.app` (or the .dmg) succeeds; a downloaded copy opens without a Gatekeeper warning.",
        "Windows: the properties of the .msi/.exe show a valid digital signature; SmartScreen does not block.",
        "If the owner decides to publish unsigned: record that decision and describe the warning and the workaround in the README.",
        "Evidence: output of the commands, or the written decision.",
    ]),
    ("manual.app_icons", "The app icons are final artwork, not placeholders", [
        "docs/PROGRESS.md notes that the app icons are placeholders. Look at src-tauri/icons/icon.png and at the icon in Dock, Finder and the installer.",
        "Confirm that the artwork is final and that the owner holds the rights to it.",
        "Evidence: the owner's confirmation.",
    ]),
    ("manual.usability_test", "A usability test with five people has taken place", [
        "Five people from the target group (knowledge workers, consultants, architects) who do not know the app.",
        "Tasks without help: build a map with ten topics, re-parent one, attach an image, add a task with due date, export a PDF, model a small BPMN process.",
        "Record per task: solved or not, time, where the person got stuck. Enter findings with severity in docs/USABILITY.md.",
        "No finding of severity 3 or 4 may stay open for the release.",
        "Evidence: date, participants (anonymous), table of results.",
    ]),
    ("manual.legal_review", "The licence choice has been reviewed legally", [
        "Have someone with legal knowledge confirm that PolyForm Noncommercial 1.0.0 fits the owner's intent (source visible, no commercial use without a separate licence).",
        "Compare the body of LICENSE.md word for word with https://polyformproject.org/licenses/noncommercial/1.0.0 (the automated check only pins the text of 2026-12-02).",
        "Confirm that the bundled fonts (OFL-1.1) and the MPL-2.0 crates may ship in a noncommercial-licensed app and that their notices are included.",
        "Confirm the 'Required Notice' line in LICENSE.md (name, year, URL).",
        "Evidence: who reviewed, when, with which result.",
    ]),
]


# ---------------------------------------------------------------- registry

# (name, function, when): "always", "full" (skipped by --quick), "quick" (only with --quick), "bundle" (only with --bundle)
CHECKS = [
    ("repo.clean", check_repo_clean, "always"),
    ("repo.pushed", check_repo_pushed, "always"),
    ("repo.large_files", check_repo_large_files, "always"),
    ("repo.secrets", check_repo_secrets, "always"),
    ("repo.emails", check_repo_emails, "always"),
    ("licence.text", check_license_text, "always"),
    ("licence.fields", check_license_fields, "always"),
    ("licence.readme", check_license_readme, "always"),
    ("licence.notices", check_license_notices, "always"),
    ("licence.rust_deps", check_license_rust_deps, "always"),
    ("licence.npm_deps", check_license_npm_deps, "always"),
    ("licence.fonts", check_license_fonts, "always"),
    ("version.consistent", check_version_consistent, "always"),
    ("version.stable", check_version_stable, "always"),
    ("version.tag", check_version_tag, "always"),
    ("quality.check_sh", check_quality_check_sh, "full"),
    ("quality.fast_gates", check_quality_fast_gates, "quick"),
    ("quality.leftovers", check_quality_leftovers, "always"),
    ("deps.audit", check_deps_audit, "always"),
    ("i18n.keys", check_i18n_keys, "always"),
    ("i18n.values", check_i18n_values, "always"),
    ("i18n.umlauts", check_i18n_umlauts, "always"),
    ("ui.smoke_chromium", check_ui_smoke_chromium, "always"),
    ("ui.smoke_webkit", check_ui_smoke_webkit, "always"),
    ("a11y.contrast", check_a11y_contrast, "always"),
    ("a11y.targets", check_a11y_targets, "always"),
    ("ui.regression", check_ui_regression, "full"),
    ("docs.readme_english", check_docs_readme_english, "always"),
    ("docs.readme_content", check_docs_readme_content, "always"),
    ("docs.tutorials", check_docs_tutorials, "always"),
    ("docs.files", check_docs_files, "always"),
    ("docs.links", check_docs_links, "always"),
    ("docs.unverified", check_docs_unverified, "always"),
    ("pkg.tauri_conf", check_pkg_tauri_conf, "always"),
    ("pkg.csp", check_pkg_csp, "always"),
    ("pkg.workflow", check_pkg_workflow, "always"),
    ("pkg.bundle", check_pkg_bundle, "bundle"),
] + [(name, manual_check(summary, steps), "always") for name, summary, steps in MANUAL_CHECKS]


def run_check(name, function, when, ctx):
    args = ctx["args"]
    started = time.time()
    if when == "full" and args.quick:
        result = warn("not run: skipped by --quick", ["Run without --quick before a release."])
    elif when == "bundle" and (not args.bundle or args.quick):
        result = warn("not run: the installer is only built with --bundle",
                      ["Run `scripts/release_check.py --bundle` (or `--only pkg.bundle --bundle`) before a release."])
    else:
        try:
            result = function(ctx)
        except Exception as e:  # noqa: BLE001 - a broken check must not look like a pass
            import traceback
            result = fail(f"the check itself crashed: {type(e).__name__}: {e}", traceback.format_exc().splitlines()[-6:])
    result.name = name
    result.group = name.split(".")[0]
    result.seconds = time.time() - started
    return result


# ---------------------------------------------------------------- report

def counts(results):
    return {s: sum(r.status == s for r in results) for s in (PASS, FAIL, WARN, MANUAL)}


def conclusion(results):
    c = counts(results)
    if c[FAIL]:
        return f"Publishing is NOT possible: {c[FAIL]} check(s) fail."
    return (f"No automated check fails. Publishing is possible once the {c[WARN]} warning(s) are judged "
            f"and the {c[MANUAL]} manual check(s) are confirmed by a human.")


def header(ctx):
    _, commit = git("rev-parse", "--short", "HEAD")
    _, branch = git("rev-parse", "--abbrev-ref", "HEAD")
    args = ctx["args"]
    mode = "quick" if args.quick else "full"
    if args.bundle and not args.quick:
        mode += " + bundle"
    if args.only:
        mode = f"only {args.only}"
    return {"date": datetime.now().astimezone().isoformat(timespec="seconds"), "commit": commit.strip(),
            "branch": branch.strip(), "mode": mode, "version": versions()["Cargo.toml"],
            "platform": f"{sys.platform}, Python {sys.version.split()[0]}"}


def print_report(results, ctx):
    print()
    for status in (FAIL, WARN, MANUAL):
        rows = [r for r in results if r.status == status]
        if not rows:
            continue
        print(f"--- {status} ({len(rows)}) " + "-" * 50)
        for r in rows:
            print(f"{r.name}: {r.summary}")
            for e in r.evidence:
                print(f"    {e}")
    c = counts(results)
    print("-" * 64)
    print(f"PASS {c[PASS]}   FAIL {c[FAIL]}   WARN {c[WARN]}   MANUAL {c[MANUAL]}")
    print(conclusion(results))


def write_report(results, ctx):
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    head = header(ctx)
    c = counts(results)
    data = {"header": head, "counts": c, "conclusion": conclusion(results), "exit_code": 1 if c[FAIL] else 0,
            "results": [r.as_dict() for r in results]}
    (OUT_DIR / "report.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    md = ["# Release check report", "",
          f"- Date: {head['date']}", f"- Commit: `{head['commit']}` on `{head['branch']}`, version {head['version']}",
          f"- Mode: {head['mode']}", f"- System: {head['platform']}", "",
          f"**{conclusion(results)}**", "",
          "| PASS | FAIL | WARN | MANUAL |", "|---|---|---|---|", f"| {c[PASS]} | {c[FAIL]} | {c[WARN]} | {c[MANUAL]} |", "",
          "Written by `scripts/release_check.py`. What each check means: [CHECKLIST.md](CHECKLIST.md).", "",
          "## All checks", "", "| Check | Result | Summary | Time |", "|---|---|---|---|"]
    for r in results:
        md.append(f"| `{r.name}` | {r.status} | {r.summary.replace('|', '/')} | {r.seconds:.0f} s |")
    for status, title in ((FAIL, "Failed"), (WARN, "Warnings"), (MANUAL, "Manual checks (a human must confirm)")):
        rows = [r for r in results if r.status == status]
        if not rows:
            continue
        md += ["", f"## {title}", ""]
        for r in rows:
            md += [f"### `{r.name}`: {r.summary}", ""]
            if status == MANUAL:
                md += [f"{i}. {step}" for i, step in enumerate(r.evidence, 1)]
            elif r.evidence:
                md += ["```text"] + r.evidence + ["```"]
            md.append("")
    (OUT_DIR / "REPORT.md").write_text("\n".join(md).rstrip() + "\n", encoding="utf-8")


# ---------------------------------------------------------------- main

def main():
    parser = argparse.ArgumentParser(description="Checks everything that must hold before the app is published.")
    parser.add_argument("--quick", action="store_true", help="skip the slow checks (cargo test, UI regression, bundle)")
    parser.add_argument("--bundle", action="store_true", help="also build the installer (takes minutes)")
    parser.add_argument("--only", metavar="NAME", help="run a single check; no report files are written")
    parser.add_argument("--list", action="store_true", help="list the names of all checks")
    args = parser.parse_args()

    if args.list:
        for name, _, when in CHECKS:
            print(f"{name:26} {when}")
        return 0
    selected = CHECKS
    if args.only:
        selected = [c for c in CHECKS if c[0] == args.only]
        if not selected:
            print(f"unknown check: {args.only}; see --list", file=sys.stderr)
            return 2
        # Asking for one check by name means: run it, whatever its usual mode.
        selected = [(n, f, "always" if w == "quick" else w) for n, f, w in selected]
    else:
        selected = [c for c in CHECKS if not (c[2] == "quick" and not args.quick)]

    ctx = {"args": args, "instances": Instances()}
    results = []
    try:
        for name, function, when in selected:
            print(f"… {name}", end="", flush=True)
            result = run_check(name, function, when, ctx)
            print(f"\r{result.status:6} {name:26} {result.summary}  ({result.seconds:.0f} s)", flush=True)
            results.append(result)
    finally:
        ctx["instances"].stop()

    print_report(results, ctx)
    if args.only:
        print("(--only: docs/release/REPORT.md and report.json were not written)")
    else:
        write_report(results, ctx)
        print(f"Report: {OUT_DIR / 'REPORT.md'} and {OUT_DIR / 'report.json'}")
    return 1 if any(r.status == FAIL for r in results) else 0


if __name__ == "__main__":
    sys.exit(main())
