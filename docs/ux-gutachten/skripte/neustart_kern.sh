#!/bin/sh
# Restart the reviewer's own devserver (port 5184) to reset the document. Only kills the PID recorded by this script.
S="${UX_SCRATCH:-/private/tmp/claude-502/-Users-m100948-Documents-mindmap-app/c69af236-4fa0-4d94-9bcc-c38b16e3424a/scratchpad}"
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
if [ -f "$S/devserver.pid" ]; then kill "$(cat "$S/devserver.pid")" 2>/dev/null; sleep 0.5; fi
rm -rf "${TMPDIR%/}/mindmap-recovery-5184"
nohup "$ROOT/target/debug/devserver" 5184 > "$S/devserver.log" 2>&1 &
echo $! > "$S/devserver.pid"
sleep 1
