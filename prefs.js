// SPDX-License-Identifier: Unlicense

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {KEYBINDINGS} from './shortcuts.js';
import {ShortcutRegistry, addGnomeShortcuts, makeShortcutRow} from './prefsShortcuts.js';

function bindCombo(settings, key, comboRow, values) {
    comboRow.selected = Math.max(0, values.indexOf(settings.get_string(key)));
    comboRow.connect('notify::selected', () => {
        settings.set_string(key, values[comboRow.selected]);
    });
    settings.connect(`changed::${key}`, () => {
        const index = values.indexOf(settings.get_string(key));
        if (index >= 0 && index !== comboRow.selected)
            comboRow.selected = index;
    });
}

// [values, labels] → a ComboRow bound to an enum key.
function comboRow(settings, key, title, subtitle, choices) {
    const row = new Adw.ComboRow({
        title,
        subtitle,
        model: Gtk.StringList.new(choices.map(([, label]) => label)),
    });
    bindCombo(settings, key, row, choices.map(([value]) => value));
    return row;
}

function switchRow(settings, key, title, subtitle) {
    const row = new Adw.SwitchRow({title, subtitle});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

// GNOME's own shortcuts that do something similar, shown so they can be
// changed (or freed up) from the same place.
const GNOME_MONITOR_KEYS = [
    ['move-to-monitor-left', 'Move window one monitor to the left'],
    ['move-to-monitor-right', 'Move window one monitor to the right'],
    ['move-to-monitor-up', 'Move window one monitor up'],
    ['move-to-monitor-down', 'Move window one monitor down'],
];

// [title, subtitle, url] shown on the About page.
const LINKS = [
    ['Toggle Window on GitHub', 'Source code, issues and releases',
        'https://github.com/BeekrBonkr/ToggleWindow'],
    ['Report an issue', 'Bugs, feature requests and questions',
        'https://github.com/BeekrBonkr/ToggleWindow/issues'],
    ['Topbar Tweaks', 'My other extension: a top bar on every monitor',
        'https://github.com/BeekrBonkr/TopbarTweaks'],
    ['Always On Indicate', 'My other extension: see and manage always-on-top and sticky windows',
        'https://github.com/BeekrBonkr/AlwaysOnIndicate'],
    ['Buy me a coffee', 'Ko-fi', 'https://ko-fi.com/bkrbnkr'],
];

// A row that opens a web page in the default browser when activated.
function linkRow(window, title, subtitle, uri, icon = 'adw-external-link-symbolic') {
    const row = new Adw.ActionRow({title, subtitle: subtitle ?? '', activatable: true});
    row.add_suffix(new Gtk.Image({icon_name: icon, valign: Gtk.Align.CENTER}));
    row.connect('activated', () => {
        new Gtk.UriLauncher({uri}).launch(window, null, (launcher, result) => {
            try {
                launcher.launch_finish(result);
            } catch (e) {
                if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    console.warn(`Could not open ${uri}: ${e.message}`);
            }
        });
    });
    return row;
}

export default class ToggleWindowPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings; // keep alive for the window's lifetime

        window.add(this._buildGeneralPage(settings));
        window.add(this._buildShortcutsPage(settings));
        window.add(this._buildAboutPage(window));
    }

    _buildGeneralPage(settings) {
        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'video-display-symbolic',
        });

        // ---- Behavior
        const behavior = new Adw.PreferencesGroup({
            title: 'Behavior',
            description: 'With two monitors the shortcut simply toggles between them. ' +
                'Direction and order matter with three or more.',
        });
        page.add(behavior);

        behavior.add(comboRow(settings, 'direction', 'Direction',
            'Which way the main shortcut steps', [
                ['next', 'Next (left to right)'],
                ['previous', 'Previous (right to left)'],
            ]));
        behavior.add(comboRow(settings, 'monitor-order', 'Monitor order',
            'How monitors are counted', [
                ['layout', 'By position'],
                ['index', 'By GNOME\'s numbering'],
            ]));
        behavior.add(switchRow(settings, 'wrap-around', 'Wrap around',
            'From the last monitor, go back to the first'));
        behavior.add(switchRow(settings, 'skip-fullscreen', 'Leave fullscreen windows alone',
            'A fullscreen video or game is never moved'));
        behavior.add(switchRow(settings, 'skip-maximized', 'Leave maximized windows alone',
            'Only move windows that are not maximized'));

        // ---- Placement
        const placement = new Adw.PreferencesGroup({
            title: 'Placement',
            description: 'Maximized and tiled windows always stay maximized or tiled on the new monitor.',
        });
        page.add(placement);

        placement.add(comboRow(settings, 'placement', 'Where the window lands',
            'For windows that are not maximized', [
                ['relative', 'Same relative spot (GNOME default)'],
                ['center', 'Centered'],
                ['same-offset', 'Same distance from the top-left corner'],
            ]));
        const fitRow = switchRow(settings, 'fit-to-monitor', 'Shrink to fit',
            'Make windows that are larger than the target monitor fit on it');
        placement.add(fitRow);
        const updateFit = () => {
            fitRow.sensitive = settings.get_string('placement') !== 'relative';
        };
        settings.connect('changed::placement', updateFit);
        updateFit();
        placement.add(switchRow(settings, 'refocus-window', 'Keep the window focused',
            'Focus follows the window to the other monitor'));
        placement.add(switchRow(settings, 'warp-pointer', 'Move the pointer too',
            'Puts the mouse pointer in the middle of the moved window'));

        // ---- Swap and gather
        const bulk = new Adw.PreferencesGroup({
            title: 'Swap and Gather',
            description: 'These act on the current workspace and on windows shown on every workspace.',
        });
        page.add(bulk);

        bulk.add(comboRow(settings, 'gather-target', 'Gather windows onto',
            'Where "Gather all windows" puts them', [
                ['pointer', 'The monitor under the pointer'],
                ['focused', 'The focused window\'s monitor'],
                ['primary', 'The primary monitor'],
            ]));
        bulk.add(switchRow(settings, 'include-minimized', 'Include minimized windows',
            'Move minimized windows as well'));

        // ---- Feedback
        const feedback = new Adw.PreferencesGroup({title: 'Feedback'});
        page.add(feedback);
        feedback.add(switchRow(settings, 'show-osd', 'Show a popup on the target monitor',
            'A display icon and the monitor number, like the volume popup'));

        return page;
    }

    _buildShortcutsPage(settings) {
        const page = new Adw.PreferencesPage({
            title: 'Shortcuts',
            icon_name: 'preferences-desktop-keyboard-shortcuts-symbolic',
        });

        const registry = new ShortcutRegistry();
        addGnomeShortcuts(registry);

        const own = new Adw.PreferencesGroup({
            title: 'Toggle Window',
            description: 'Click a shortcut to change it. Backspace in the dialog clears it.',
        });
        page.add(own);
        for (const [key, title, subtitle] of KEYBINDINGS) {
            own.add(makeShortcutRow({
                settings, key, isArray: true, title, subtitle, registry,
                label: `Toggle Window: ${title}`,
            }));
        }

        const source = Gio.SettingsSchemaSource.get_default();
        const wmSchema = source?.lookup('org.gnome.desktop.wm.keybindings', true);
        if (wmSchema) {
            const wm = new Gio.Settings({settings_schema: wmSchema});
            const gnome = new Adw.PreferencesGroup({
                title: 'GNOME\'s Built-in Monitor Shortcuts',
                description: 'GNOME can already move a window one monitor in a fixed direction. ' +
                    'These are system settings, shared with Settings → Keyboard.',
            });
            page.add(gnome);
            for (const [key, title] of GNOME_MONITOR_KEYS) {
                if (!wmSchema.has_key(key))
                    continue;
                gnome.add(makeShortcutRow({
                    settings: wm, key, isArray: true, title, registry,
                    label: `GNOME: ${title}`,
                }));
            }
        }

        return page;
    }

    _buildAboutPage(window) {
        const page = new Adw.PreferencesPage({
            title: 'About',
            icon_name: 'help-about-symbolic',
        });

        const header = new Adw.PreferencesGroup({
            title: this.metadata.name,
            description: `${this.metadata.description}\n\nVersion ${this.metadata['version-name'] ?? this.metadata.version ?? 'dev'}`,
        });
        page.add(header);

        const links = new Adw.PreferencesGroup({title: 'Links'});
        page.add(links);
        for (const [title, subtitle, url] of LINKS)
            links.add(linkRow(window, title, subtitle, url));

        return page;
    }
}
