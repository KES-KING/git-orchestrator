#!/usr/bin/env bash
# Exercise the installed VSIX with Orca on a private display, accessibility bus and user configuration.
set -eu
if pgrep -u "$(id -u)" -x orca >/dev/null; then
  printf 'Orca already owns this user session. Run this check under a separate test user.\n' >&2
  exit 2
fi
qa_reader_dir=$(mktemp -d "${TMPDIR:-/tmp}/orchestrator-reader-XXXXXXXX")
export GO_READER_DIR="$qa_reader_dir"
export XDG_RUNTIME_DIR="$qa_reader_dir/runtime" XDG_CONFIG_HOME="$qa_reader_dir/config"
export XDG_DATA_HOME="$qa_reader_dir/data" XDG_CACHE_HOME="$qa_reader_dir/cache" XDG_STATE_HOME="$qa_reader_dir/state"
mkdir -p "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
chmod 700 "$XDG_RUNTIME_DIR"
export GO_TEST_ATSPI=1 GO_HOST_UI=1 NO_AT_BRIDGE=0
export PULSE_SERVER="unix:$XDG_RUNTIME_DIR/no-audio" SPEECHD_ADDRESS="unix_socket:$XDG_RUNTIME_DIR/no-speech" SPEECHD_SPAWN=0
printf 'Reader fixture %s\n' "$qa_reader_dir"
xvfb-run -a -s '-screen 0 1440x1000x24 -nolisten tcp' dbus-run-session -- bash -ec '
  gsettings set org.gnome.desktop.interface toolkit-accessibility true
  orca -u "$GO_READER_DIR/orca-settings" --debug-file "$GO_READER_DIR/orca.log" --debug > "$GO_READER_DIR/service.log" 2>&1 &
  reader_pid=$!
  trap '\''kill "$reader_pid" 2>/dev/null || true'\'' EXIT
  timeout --kill-after=5 180 npm run test:host > "$GO_READER_DIR/host.log" 2>&1
  rg -i -m1 "SPEECH OUTPUT:.*Initial api" "$GO_READER_DIR/orca.log"
  rg -i -m1 "SPEECH OUTPUT:.*(Commit message|Stage files|History)" "$GO_READER_DIR/orca.log"
  printf "ORCA_COMMIT_AND_CONTROL_OK\n"
'
