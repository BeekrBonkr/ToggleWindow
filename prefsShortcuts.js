// SPDX-License-Identifier: Unlicense
//
// Shortcut editing for the preferences window:
//   - a row that shows an accelerator and opens a capture dialog on click,
//   - a registry of every shortcut the window knows about, plus GNOME's own
//     window manager, mutter and shell shortcuts, so a clash is pointed out
//     before the new shortcut is saved.
// Adapted from Always On Indicate's prefsShortcuts.js.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

// GNOME schemas whose string-array keys are all shortcuts.
const GNOME_KEYBINDING_SCHEMAS = [
    ['org.gnome.desktop.wm.keybindings', 'GNOME'],
    ['org.gnome.mutter.keybindings', 'GNOME'],
    ['org.gnome.mutter.wayland.keybindings', 'GNOME'],
    ['org.gnome.shell.keybindings', 'GNOME Shell'],
];

// ---------------------------------------------------------------------------
// Accelerator helpers

export function normalizeAccelerator(accel) {
    if (!accel)
        return '';
    const [ok, keyval, mods] = Gtk.accelerator_parse(accel);
    if (!ok || (keyval === 0 && mods === 0))
        return accel;
    return Gtk.accelerator_name(keyval, mods);
}

function readAccelerator(settings, key, isArray) {
    if (isArray) {
        const value = settings.get_strv(key);
        return value.length > 0 ? value[0] : '';
    }
    return settings.get_string(key);
}

function writeAccelerator(settings, key, isArray, accel) {
    if (isArray)
        settings.set_strv(key, accel ? [accel] : []);
    else
        settings.set_string(key, accel ?? '');
}

// ---------------------------------------------------------------------------
// Registry: every shortcut the page knows about, for conflict detection

export class ShortcutRegistry {
    constructor() {
        this._entries = [];
    }

    // A later entry for the same schema key replaces an earlier one, so a
    // titled row supersedes the generic GNOME entry for that key.
    add(entry) {
        const id = entry.settings.schema_id;
        this._entries = this._entries.filter(e =>
            !(e.key === entry.key && e.settings.schema_id === id));
        this._entries.push(entry);
        return entry;
    }

    conflicts(accel, except) {
        const wanted = normalizeAccelerator(accel);
        if (!wanted)
            return [];
        return this._entries.filter(entry => {
            if (entry === except)
                return false;
            if (!entry.settings.settings_schema.has_key(entry.key))
                return false;
            const values = entry.isArray
                ? entry.settings.get_strv(entry.key)
                : [entry.settings.get_string(entry.key)];
            return values.some(v => normalizeAccelerator(v) === wanted);
        });
    }
}

// ---------------------------------------------------------------------------
// Capture dialog

const ShortcutDialog = GObject.registerClass({
    Signals: {'chosen': {param_types: [GObject.TYPE_STRING]}},
}, class ShortcutDialog extends Adw.Window {
    _init(parent, title, registry, entry) {
        super._init({
            title,
            transient_for: parent,
            modal: true,
            default_width: 420,
            default_height: 240,
            resizable: false,
        });
        this._registry = registry;
        this._entry = entry;
        this._pending = null;

        const toolbar = new Adw.ToolbarView();
        toolbar.add_top_bar(new Adw.HeaderBar({show_title: false}));
        this.set_content(toolbar);

        const box = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 12,
            margin_top: 12, margin_bottom: 24, margin_start: 24, margin_end: 24,
            valign: Gtk.Align.CENTER,
        });
        toolbar.set_content(box);

        box.append(new Gtk.Label({label: title, css_classes: ['title-2']}));
        this._hint = new Gtk.Label({
            label: 'Press a key combination.\nBackspace clears the shortcut, Escape cancels.',
            justify: Gtk.Justification.CENTER,
            css_classes: ['dim-label'],
            wrap: true,
        });
        box.append(this._hint);

        this._shortcutLabel = new Gtk.ShortcutLabel({
            disabled_text: '…',
            halign: Gtk.Align.CENTER,
        });
        box.append(this._shortcutLabel);

        this._conflictLabel = new Gtk.Label({
            wrap: true,
            justify: Gtk.Justification.CENTER,
            css_classes: ['warning'],
            visible: false,
        });
        box.append(this._conflictLabel);

        const buttons = new Gtk.Box({
            spacing: 12,
            halign: Gtk.Align.CENTER,
            visible: false,
        });
        this._buttons = buttons;
        const cancel = new Gtk.Button({label: 'Cancel'});
        cancel.connect('clicked', () => this.close());
        const useAnyway = new Gtk.Button({label: 'Use Anyway', css_classes: ['destructive-action']});
        useAnyway.connect('clicked', () => this._choose(this._pending));
        buttons.append(cancel);
        buttons.append(useAnyway);
        box.append(buttons);

        const controller = new Gtk.EventControllerKey();
        controller.connect('key-pressed', (_c, keyval, keycode, state) =>
            this._onKeyPressed(keyval, keycode, state));
        this.add_controller(controller);
    }

    _onKeyPressed(keyval, keycode, state) {
        const mask = state & Gtk.accelerator_get_default_mod_mask();

        if (mask === 0) {
            if (keyval === Gdk.KEY_Escape) {
                this.close();
                return Gdk.EVENT_STOP;
            }
            if (keyval === Gdk.KEY_BackSpace) {
                this._choose('');
                return Gdk.EVENT_STOP;
            }
        }

        // Ignore bare modifier presses
        if (keyval === Gdk.KEY_Shift_L || keyval === Gdk.KEY_Shift_R ||
            keyval === Gdk.KEY_Control_L || keyval === Gdk.KEY_Control_R ||
            keyval === Gdk.KEY_Alt_L || keyval === Gdk.KEY_Alt_R ||
            keyval === Gdk.KEY_Super_L || keyval === Gdk.KEY_Super_R ||
            keyval === Gdk.KEY_Meta_L || keyval === Gdk.KEY_Meta_R ||
            keyval === Gdk.KEY_Hyper_L || keyval === Gdk.KEY_Hyper_R ||
            keyval === Gdk.KEY_ISO_Level3_Shift || keyval === Gdk.KEY_Caps_Lock)
            return Gdk.EVENT_STOP;

        if (!Gtk.accelerator_valid(keyval, mask))
            return Gdk.EVENT_STOP;

        const accel = Gtk.accelerator_name_with_keycode(null, keyval, keycode, mask);
        this._shortcutLabel.accelerator = accel;

        const conflicts = this._registry?.conflicts(accel, this._entry) ?? [];
        if (conflicts.length > 0) {
            this._pending = accel;
            this._conflictLabel.label = `Already used by: ${conflicts.map(c => c.label).join(', ')}`;
            this._conflictLabel.visible = true;
            this._buttons.visible = true;
            return Gdk.EVENT_STOP;
        }
        this._choose(accel);
        return Gdk.EVENT_STOP;
    }

    _choose(accel) {
        this.emit('chosen', accel ?? '');
        this.close();
    }
});

// Every shortcut key in GNOME's own keybinding schemas, for conflict checks.
// Rows built for these elsewhere (with a title) replace the generic entry.
export function addGnomeShortcuts(registry) {
    const source = Gio.SettingsSchemaSource.get_default();
    for (const [id, owner] of GNOME_KEYBINDING_SCHEMAS) {
        const schema = source?.lookup(id, true);
        if (!schema)
            continue;
        const settings = new Gio.Settings({settings_schema: schema});
        for (const key of schema.list_keys()) {
            if (schema.get_key(key).get_value_type().dup_string() !== 'as')
                continue;
            registry.add({label: `${owner}: ${key.replaceAll('-', ' ')}`, settings, key, isArray: true});
        }
    }
}

// ---------------------------------------------------------------------------
// Row

// params: {settings, key, isArray, title, subtitle, registry, label}
export function makeShortcutRow(params) {
    const {settings, key, isArray, title, subtitle, registry} = params;
    const row = new Adw.ActionRow({title, subtitle: subtitle ?? '', activatable: true});

    const entry = registry?.add({
        label: params.label ?? title,
        settings, key, isArray,
    });

    const shortcutLabel = new Gtk.ShortcutLabel({
        disabled_text: 'Disabled',
        valign: Gtk.Align.CENTER,
    });
    row.add_suffix(shortcutLabel);

    const clear = new Gtk.Button({
        icon_name: 'edit-clear-symbolic',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
        tooltip_text: 'Clear shortcut',
    });
    clear.connect('clicked', () => writeAccelerator(settings, key, isArray, ''));
    row.add_suffix(clear);

    const update = () => {
        const accel = readAccelerator(settings, key, isArray);
        shortcutLabel.accelerator = accel;
        clear.visible = !!accel;
    };
    settings.connect(`changed::${key}`, update);
    update();

    row.connect('activated', () => {
        const dialog = new ShortcutDialog(row.get_root(), title, registry, entry);
        dialog.connect('chosen', (_d, accel) => writeAccelerator(settings, key, isArray, accel));
        dialog.present();
    });
    return row;
}

