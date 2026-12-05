// SPDX-License-Identifier: Unlicense
//
// Moves windows between monitors. Everything goes through Mutter's own
// Meta.Window.move_to_monitor(), which is what GNOME's "Move window one
// monitor to the left/right" shortcuts use: it works the same on Wayland and
// X11, keeps maximized and tiled windows maximized or tiled, carries attached
// dialogs along, and scales the window's position to the new monitor. The
// "center" and "same-offset" placements then nudge a floating window to its
// final spot with one move_resize_frame() call.
//
// Monitors are put in a fixed order (by position, or by GNOME's numbering)
// and the shortcuts step through that order, so with two monitors "next"
// and "previous" both just toggle.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const MOVABLE_TYPES = [
    Meta.WindowType.NORMAL,
    Meta.WindowType.DIALOG,
    Meta.WindowType.MODAL_DIALOG,
    Meta.WindowType.UTILITY,
];

// Delay before reading a moved window's final rectangle (for the pointer
// warp). Wayland clients confirm the new geometry asynchronously.
const SETTLE_MS = 80;

function isMaximized(window) {
    if (window.get_maximize_flags)
        return window.get_maximize_flags() === Meta.MaximizeFlags.BOTH;
    return window.maximized_horizontally && window.maximized_vertically;
}

function isMaximizedAny(window) {
    if (window.get_maximize_flags)
        return window.get_maximize_flags() !== 0;
    return window.maximized_horizontally || window.maximized_vertically;
}

export class WindowMover {
    constructor(settings) {
        this._settings = settings;
        this._timeouts = new Set();
    }

    destroy() {
        for (const id of this._timeouts)
            GLib.source_remove(id);
        this._timeouts.clear();
        this._settings = null;
    }

    // ---------------------------------------------------------------------
    // Monitors

    // Monitor indices in the order the shortcuts step through them.
    orderedMonitors() {
        const display = global.display;
        const indices = [...Array(display.get_n_monitors()).keys()];
        if (this._settings.get_string('monitor-order') === 'layout') {
            indices.sort((a, b) => {
                const ga = display.get_monitor_geometry(a);
                const gb = display.get_monitor_geometry(b);
                return ga.x - gb.x || ga.y - gb.y;
            });
        }
        return indices;
    }

    // The monitor `steps` positions away from `monitor`, or -1 when there is
    // none (one monitor, or the end of the line with wrap-around off).
    stepMonitor(monitor, steps) {
        const order = this.orderedMonitors();
        if (order.length < 2)
            return -1;
        const pos = order.indexOf(monitor);
        if (pos < 0)
            return order[0];
        let next = pos + steps;
        if (next < 0 || next >= order.length) {
            if (!this._settings.get_boolean('wrap-around'))
                return -1;
            next = ((next % order.length) + order.length) % order.length;
        }
        return next === pos ? -1 : order[next];
    }

    _directionSign() {
        return this._settings.get_string('direction') === 'previous' ? -1 : 1;
    }

    // ---------------------------------------------------------------------
    // Window selection

    // Attached dialogs follow their parent, so act on the parent instead.
    _rootWindow(window) {
        let root = window;
        while (root.is_attached_dialog?.() && root.get_transient_for())
            root = root.get_transient_for();
        return root;
    }

    // Whether a window may be moved at all. `bulk` relaxes nothing but adds
    // the minimized-window rule used by swap and gather.
    _canMove(window, bulk = false) {
        if (!window || window.is_override_redirect())
            return false;
        if (!MOVABLE_TYPES.includes(window.get_window_type()))
            return false;
        if (window.skip_taskbar && bulk)
            return false;
        if (window.allows_move && !window.allows_move())
            return false;
        if (window.is_fullscreen() && this._settings.get_boolean('skip-fullscreen'))
            return false;
        if (isMaximized(window) && this._settings.get_boolean('skip-maximized'))
            return false;
        if (bulk && window.minimized && !this._settings.get_boolean('include-minimized'))
            return false;
        return true;
    }

    // Windows swap and gather work on: the current workspace's windows plus
    // windows shown on every workspace, without attached dialogs.
    _bulkWindows() {
        const workspace = global.workspace_manager.get_active_workspace();
        return workspace.list_windows().filter(w =>
            !w.is_attached_dialog?.() && this._canMove(w, true));
    }

    // ---------------------------------------------------------------------
    // Actions

    // Move the focused window `steps` monitors along (sign from settings
    // and `reverse`).
    toggleFocused(reverse = false) {
        const focused = global.display.get_focus_window();
        if (!focused)
            return;
        const window = this._rootWindow(focused);
        if (!this._canMove(window))
            return;
        const sign = this._directionSign() * (reverse ? -1 : 1);
        const target = this.stepMonitor(window.get_monitor(), sign);
        if (target < 0)
            return;

        this._moveWindow(window, target);
        if (this._settings.get_boolean('refocus-window'))
            focused.activate(global.get_current_time());
        if (this._settings.get_boolean('warp-pointer'))
            this._warpPointerLater(window);
        this._showOsd(target);
    }

    // Swap every window between the focused window's monitor (or the
    // pointer's, when nothing is focused) and the next monitor.
    swapMonitors() {
        const focused = global.display.get_focus_window();
        const from = focused ? focused.get_monitor() : global.display.get_current_monitor();
        const to = this.stepMonitor(from, this._directionSign());
        if (to < 0)
            return;

        const windows = this._bulkWindows();
        const moveOut = windows.filter(w => w.get_monitor() === from);
        const moveIn = windows.filter(w => w.get_monitor() === to);
        for (const w of moveOut)
            this._moveWindow(w, to);
        for (const w of moveIn)
            this._moveWindow(w, from);

        if (focused && this._settings.get_boolean('refocus-window'))
            focused.activate(global.get_current_time());
        this._showOsd(to);
    }

    // Move every window on the current workspace to one monitor.
    gatherWindows() {
        let target;
        switch (this._settings.get_string('gather-target')) {
        case 'focused': {
            const focused = global.display.get_focus_window();
            target = focused ? focused.get_monitor() : global.display.get_current_monitor();
            break;
        }
        case 'primary':
            target = global.display.get_primary_monitor();
            break;
        default:
            target = global.display.get_current_monitor();
        }

        for (const w of this._bulkWindows()) {
            if (w.get_monitor() !== target)
                this._moveWindow(w, target);
        }
        this._showOsd(target);
    }

    // ---------------------------------------------------------------------
    // Moving one window

    _moveWindow(window, target) {
        const placement = this._settings.get_string('placement');
        const floating = !isMaximizedAny(window) && !window.is_fullscreen();
        const before = window.get_frame_rect();
        const fromArea = window.get_work_area_for_monitor(window.get_monitor());

        window.move_to_monitor(target);

        if (placement === 'relative' || !floating)
            return;

        const area = window.get_work_area_for_monitor(target);
        let {width, height} = before;
        if (this._settings.get_boolean('fit-to-monitor')) {
            width = Math.min(width, area.width);
            height = Math.min(height, area.height);
        }

        let x, y;
        if (placement === 'center') {
            x = area.x + Math.round((area.width - width) / 2);
            y = area.y + Math.round((area.height - height) / 2);
        } else { // same-offset
            x = area.x + (before.x - fromArea.x);
            y = area.y + (before.y - fromArea.y);
        }
        // Keep the window inside the target work area
        x = Math.max(area.x, Math.min(x, area.x + area.width - width));
        y = Math.max(area.y, Math.min(y, area.y + area.height - height));

        window.move_resize_frame(true, x, y, width, height);
    }

    _warpPointerLater(window) {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_MS, () => {
            this._timeouts.delete(id);
            if (window.get_compositor_private()) {
                const rect = window.get_frame_rect();
                const seat = global.stage.context.get_backend().get_default_seat();
                seat.warp_pointer(
                    rect.x + Math.round(rect.width / 2),
                    rect.y + Math.round(rect.height / 2));
            }
            return GLib.SOURCE_REMOVE;
        });
        this._timeouts.add(id);
    }

    _showOsd(monitor) {
        if (!this._settings.get_boolean('show-osd'))
            return;
        const number = this.orderedMonitors().indexOf(monitor) + 1;
        const icon = new Gio.ThemedIcon({name: 'video-display-symbolic'});
        const label = `Monitor ${number}`;
        const osd = Main.osdWindowManager;
        if (osd.showOne)
            osd.showOne(monitor, icon, label);
        else
            osd.show(monitor, icon, label);
    }
}
