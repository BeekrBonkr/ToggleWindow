#!/bin/bash
# Runs the extension in a headless GNOME Shell with two virtual monitors and
# an isolated settings database, opens a few windows, drives every action
# through the shell and prints where the windows end up. Also loads the
# preferences window. Nothing touches the live session.
#
# Usage: tests/nested-test.sh [run-id]
# Output: $TMPDIR/toggle-window-test/run-<run-id>/ (test.log, shell.log, *.png)
# Requires: gnome-shell, gjs, python3, gnome-calculator, gedit.
# The extension must be installed (make install) first.
set -u
S=$(cd "$(dirname "$0")" && pwd)
export OUT=${TMPDIR:-/tmp}/toggle-window-test/run-${1:-1}
export UUID=toggle-window@beekrbonkr.github.io
export S
rm -rf "$OUT"; mkdir -p "$OUT/config" "$OUT/data/gnome-shell/extensions"
export XDG_CONFIG_HOME="$OUT/config"
export XDG_DATA_HOME="$OUT/data"
ln -s "$HOME/.local/share/gnome-shell/extensions/$UUID" "$OUT/data/gnome-shell/extensions/"
ln -s "$S/helper/tw-test-helper@local" "$OUT/data/gnome-shell/extensions/"
dbus-run-session -- bash "$S/inner.sh" > "$OUT/test.log" 2>&1
cat "$OUT/test.log"
echo "done: $OUT"
