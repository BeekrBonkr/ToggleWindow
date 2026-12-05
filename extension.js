// SPDX-License-Identifier: Unlicense
//
// Toggle Window: throw the focused window to the other monitor with one
// shortcut. This file only wires settings, shortcuts and the window mover
// together; the moving itself lives in mover.js.

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Keybindings} from './keybindings.js';
import {WindowMover} from './mover.js';

export default class ToggleWindowExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._mover = new WindowMover(this._settings);
        this._keybindings = new Keybindings(this._settings, {
            'kb-toggle-window': () => this._mover.toggleFocused(false),
            'kb-toggle-window-reverse': () => this._mover.toggleFocused(true),
            'kb-swap-monitors': () => this._mover.swapMonitors(),
            'kb-gather-windows': () => this._mover.gatherWindows(),
        });
    }

    disable() {
        this._keybindings?.destroy();
        this._mover?.destroy();
        this._keybindings = null;
        this._mover = null;
        this._settings = null;
    }
}
