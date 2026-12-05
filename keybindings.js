// SPDX-License-Identifier: Unlicense
//
// The extension's shortcuts. Only the main "move to the other monitor"
// shortcut is bound by default; the rest start unbound and can be set in the
// preferences. Mutter re-reads the keys when they change, so editing a
// shortcut takes effect without restarting the extension.

import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {KEYBINDINGS} from './shortcuts.js';

export class Keybindings {
    // handlers: {settings key → function}
    constructor(settings, handlers) {
        this._names = [];

        const modes = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;
        for (const [name] of KEYBINDINGS) {
            const handler = handlers[name];
            if (!handler)
                continue;
            Main.wm.addKeybinding(name, settings,
                Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, modes,
                () => handler());
            this._names.push(name);
        }
    }

    destroy() {
        for (const name of this._names)
            Main.wm.removeKeybinding(name);
        this._names = [];
    }
}
