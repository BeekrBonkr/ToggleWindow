#!/bin/bash
# Runs inside dbus-run-session. Env: OUT, UUID, S
set -u
SCHEMA=org.gnome.shell.extensions.toggle-window
EXT="$HOME/.local/share/gnome-shell/extensions/$UUID"
export GSETTINGS_SCHEMA_DIR="$EXT/schemas"

shot() {
    gdbus call --session --dest org.gnome.Shell --object-path /local/TwTestHelper \
        --method local.TwTestHelper.Screenshot "$OUT/$1.png" 2>&1 | grep -v "^(true" | sed "s/^/screenshot $1: /"
}
ev() {
    gdbus call --session --dest org.gnome.Shell --object-path /local/TwTestHelper \
        --method local.TwTestHelper.Eval "$1" | python3 -c 'import sys,ast; print(ast.literal_eval(sys.stdin.read().strip())[0])'
}
mover() { ev "(() => { const m = Main.extensionManager.lookup('$UUID').stateObj._mover; $1; return 1; })()" >/dev/null; sleep 1; }
wins() {
    ev "global.get_window_actors().map(a => a.meta_window).filter(w => w.get_window_type() === 0).map(w => { const r = w.get_frame_rect(); return [w.get_wm_class(), 'mon ' + w.get_monitor(), [r.x, r.y, r.width, r.height], w.has_focus() ? 'focus' : '', w.is_fullscreen() ? 'fullscreen' : '', w.get_maximize_flags?.() ? 'max' : '']; })"
}
focus() { ev "global.get_window_actors().map(a => a.meta_window).find(w => (w.get_wm_class() ?? '').toLowerCase().includes('$1')).activate(global.get_current_time()); 1" >/dev/null; sleep 0.5; }

gsettings set org.gnome.shell enabled-extensions "['$UUID', 'tw-test-helper@local']"
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
gsettings set org.gnome.shell welcome-dialog-last-shown-version '999.0'
gsettings set $SCHEMA show-osd true

gnome-shell --headless --wayland --virtual-monitor 1600x900 --virtual-monitor 1280x720 > "$OUT/shell.log" 2>&1 &
SHELL_PID=$!
for i in $(seq 1 40); do
    grep -q "Using Wayland display name" "$OUT/shell.log" 2>/dev/null && break
    sleep 0.5
done
sleep 4
WD=$(grep -o "Using Wayland display name .wayland-[0-9]*" "$OUT/shell.log" | grep -o "wayland-[0-9]*" | head -1)
if [ -z "$WD" ]; then echo "no nested wayland display, aborting"; kill $SHELL_PID; exit 1; fi
export WAYLAND_DISPLAY=$WD
echo "nested wayland: $WD"
ev "Main.overview.hide(); 1" >/dev/null
echo "--- extension state: $(ev "Main.extensionManager.lookup('$UUID').state")"
echo "--- monitors"; ev "[...Array(global.display.get_n_monitors()).keys()].map(i => { const g = global.display.get_monitor_geometry(i); return [i, g.x, g.y, g.width, g.height]; })"
echo "--- keybinding registered: $(ev "'kb-toggle-window' in Main.wm._allowedKeybindings")"

gnome-calculator >/dev/null 2>&1 &
sleep 3
gedit >/dev/null 2>&1 &
sleep 5
echo "--- start"; wins
shot 01-start

focus calc
echo "--- toggle calculator (relative)"; mover "m.toggleFocused()"; wins
shot 02-toggled
echo "--- toggle calculator back"; mover "m.toggleFocused()"; wins

gsettings set $SCHEMA placement center
focus calc
echo "--- toggle calculator (center)"; mover "m.toggleFocused()"; wins
gsettings set $SCHEMA placement same-offset
echo "--- toggle back (same-offset)"; mover "m.toggleFocused()"; wins
gsettings set $SCHEMA placement relative

focus gedit
ev "global.display.get_focus_window().maximize(); 1" >/dev/null; sleep 1
echo "--- toggle maximized gedit"; mover "m.toggleFocused()"; wins
shot 03-maximized-moved
gsettings set $SCHEMA skip-maximized true
echo "--- skip-maximized on, toggle gedit (should stay)"; mover "m.toggleFocused()"; wins
gsettings set $SCHEMA skip-maximized false

ev "global.display.get_focus_window().make_fullscreen(); 1" >/dev/null; sleep 1.5
echo "--- fullscreen gedit, toggle (should stay)"; mover "m.toggleFocused()"; wins
ev "global.display.get_focus_window().unmake_fullscreen(); 1" >/dev/null; sleep 1

echo "--- swap monitors"; mover "m.swapMonitors()"; wins
shot 04-swapped
gsettings set $SCHEMA gather-target primary
echo "--- gather onto primary"; mover "m.gatherWindows()"; wins
shot 05-gathered

gsettings set $SCHEMA wrap-around false
focus calc
echo "--- wrap off, direction previous from leftmost (should stay)"
gsettings set $SCHEMA direction previous
mover "m.toggleFocused()"; wins
gsettings set $SCHEMA direction next
gsettings set $SCHEMA warp-pointer true
gsettings set $SCHEMA wrap-around true
# Headless shells have no pointer until a virtual one moves
ev "(() => { const seat = global.stage.context.get_backend().get_default_seat(); globalThis.__vp = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE); globalThis.__vp.notify_absolute_motion(global.get_current_time() * 1000, 800, 600); return 1; })()" >/dev/null
sleep 0.5; ev "Main.overview.hide(); 1" >/dev/null; sleep 1; focus calc
echo "pointer before: $(ev "global.get_pointer().slice(0, 2)")"
echo "--- warp pointer"; mover "m.toggleFocused()"; wins; echo "pointer: $(ev "global.get_pointer().slice(0, 2)")"
shot 06-warp-osd

echo "--- real keybinding (Super+Alt+M via virtual keyboard)"
focus calc
ev "(() => { const seat = global.stage.context.get_backend().get_default_seat(); const kb = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE); const t = () => global.get_current_time() * 1000; const K = [Clutter.KEY_Super_L, Clutter.KEY_Alt_L, Clutter.KEY_m]; for (const k of K) kb.notify_keyval(t(), k, Clutter.KeyState.PRESSED); for (const k of K.reverse()) kb.notify_keyval(t(), k, Clutter.KeyState.RELEASED); return 1; })()" >/dev/null
sleep 1.5; wins

echo "--- prefs"; GI_TYPELIB_PATH=/usr/lib64/gnome-shell/girepository-1.0 LD_LIBRARY_PATH=/usr/lib64/gnome-shell GTK_USE_PORTAL=0 ADW_DISABLE_PORTAL=1 timeout 60 gjs -m "$S/prefs-harness.js" "$EXT" "$OUT" > "$OUT/prefs.log" 2>&1; echo "prefs exit $?"; grep -v "^$" "$OUT/prefs.log" | head -30

echo "--- disable/enable"
ev "Main.extensionManager.disableExtension('$UUID'); 1" >/dev/null; sleep 1
echo "state after disable: $(ev "Main.extensionManager.lookup('$UUID').state")"
ev "Main.extensionManager.enableExtension('$UUID'); 1" >/dev/null; sleep 1
echo "state after enable: $(ev "Main.extensionManager.lookup('$UUID').state")"

echo "--- shell log (errors)"
grep -n "JS ERROR\|toggle-window\|CRITICAL\|JS WARNING" "$OUT/shell.log" | head -40
kill $SHELL_PID 2>/dev/null
sleep 1
kill $(jobs -p) 2>/dev/null
