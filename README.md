# Toggle Window

<div align="center">

<a href="https://ko-fi.com/bkrbnkr"><img alt="Support me on Ko-fi" src="https://img.shields.io/badge/Ko--fi-buy_me_a_coffee-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white"></a>

</div>

A GNOME Shell extension that throws the focused window to your other monitor
with one shortcut. Press it again and the window comes back.

It started as a bash script (`windowtoggle.sh`, still in this repo) that
faked Super+Left/Right with `xdotool`. The extension asks Mutter to move the
window directly, so it works on Wayland as well as X11, needs no extra
packages, and picks up your monitor layout on its own.

## Features

- **One shortcut, two monitors:** Super+Alt+M toggles the focused window
  between monitors. With three or more it steps through them, left to right
  or right to left, with or without wrapping around.
- **Leaves fullscreen windows alone**, so a stray key press never throws a
  video or game to the other screen. Optionally skip maximized windows too.
- **Keeps maximized and tiled windows maximized or tiled** on the new monitor,
  and carries attached dialogs along.
- **Placement:** keep the same relative spot (GNOME's own behavior), center
  the window on the new monitor, or keep the same distance from the
  top-left corner. Windows larger than the new monitor can be shrunk to fit.
- **Focus and pointer:** focus follows the window, and the pointer can jump
  to the middle of it.
- **Swap monitors:** an optional shortcut swaps every window between two
  monitors.
- **Gather windows:** an optional shortcut brings every window on the
  current workspace to the monitor under the pointer, the focused window's
  monitor or the primary monitor.
- **On-screen popup** (optional) showing which monitor the window went to.
- **Shortcut editor** in the preferences that warns when a key combination
  is already used by GNOME, and lets you change GNOME's own "Move window one
  monitor left/right/up/down" shortcuts from the same page.

## Requirements

- GNOME Shell 48, 49, 50 or 51
- Wayland or X11

## Install

From source:

```bash
git clone https://github.com/BeekrBonkr/ToggleWindow.git
cd ToggleWindow
make install
```

On Wayland, log out and back in so GNOME Shell sees the new extension, then:

```bash
gnome-extensions enable toggle-window@beekrbonkr.github.io
```

Open the preferences with `gnome-extensions prefs toggle-window@beekrbonkr.github.io`
or from the Extensions app.

`make pack` builds a zip you can install with
`gnome-extensions install --force toggle-window@beekrbonkr.github.io.shell-extension.zip`.
`make uninstall` removes it.

## Usage

Focus a window and press **Super+Alt+M**. The other shortcuts (move the
opposite way, swap monitors, gather windows) start unbound: set them on the
Shortcuts page of the preferences.

## Known limitations

- Swap and gather only touch the current workspace and windows shown on
  every workspace.
- The popup numbers monitors in the order the shortcut steps through them,
  which may differ from the numbers in GNOME's Displays settings when
  "Monitor order" is set to "By position".
- Super+Alt+M is free in stock GNOME, but another extension or a custom
  shortcut may already use it. The preferences point out clashes with
  GNOME's own shortcuts only.

## The old script

`windowtoggle.sh` is the original X11-only version. It needs `xdotool` and
`xprop`, a hardcoded monitor width, and Super+Left/Right bound to "Move
window one monitor to the left / right". The extension replaces it, but it
is kept for anyone who wants a script instead.

## Testing

`make test` runs the extension in a headless GNOME Shell with two virtual
monitors and an isolated settings database. It opens a calculator and a text
editor, runs every action (toggle, placement modes, fullscreen and maximized
skipping, swap, gather, pointer warp, the real Super+Alt+M key press),
prints where the windows end up, loads the preferences window and saves
screenshots under `$TMPDIR/toggle-window-test/`. Nothing touches your
running session. It needs `gnome-calculator` and `gedit`.

Issues and pull requests are welcome.

---

## Support

<div align="center">

This project is free and open source, and I work on it in my spare time.<br>
If it saved you some time, you can buy me a coffee. No pressure - the code stays free either way.

<a href="https://ko-fi.com/bkrbnkr"><img alt="Support me on Ko-fi" src="https://img.shields.io/badge/Ko--fi-bkrbnkr-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white"></a>

</div>

<!-- more ways to support go here -->
<!-- - [PayPal](...) -->
<!-- - [GitHub Sponsors](...) -->

## License

Public domain under the [Unlicense](LICENSE).
