// Opens the extension's preferences window the way gnome-extensions-app
// does, visits every page and takes screenshots through the test helper
// extension running in the nested shell.
// Usage: gjs -m prefs-harness.js <extension dir> <out dir>
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Adw from 'gi://Adw?version=1';
import 'gi://Gtk?version=4.0';

Gio.Resource.load('/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource')._register();

const [extPath, outDir] = ARGV;
const dir = Gio.File.new_for_path(extPath);
const [, metaBytes] = dir.get_child('metadata.json').load_contents(null);
const metadata = JSON.parse(new TextDecoder().decode(metaBytes));

Adw.init();
const loop = new GLib.MainLoop(null, false);
const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));

function shot(name) {
    try {
        Gio.DBus.session.call_sync('org.gnome.Shell', '/local/TwTestHelper', 'local.TwTestHelper',
            'Screenshot', new GLib.Variant('(s)', [`${outDir}/${name}.png`]), null,
            Gio.DBusCallFlags.NONE, 5000, null);
    } catch (e) {
        print(`screenshot ${name} failed: ${e.message}`);
    }
}

function* walk(widget) {
    yield widget;
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        yield* walk(child);
}

async function run() {
    const prefsModule = await import(dir.get_child('prefs.js').get_uri());
    const prefsObj = new prefsModule.default({...metadata, dir, path: extPath});
    const window = new Adw.PreferencesWindow({title: metadata.name});
    await prefsObj.fillPreferencesWindow(window);
    window.set_default_size(720, 820);
    window.present();
    await sleep(1500);

    const pages = [...walk(window)].filter(w => w instanceof Adw.PreferencesPage && w.title);
    print(`pages: ${pages.map(p => p.title).join(', ')}`);
    for (const page of pages) {
        window.set_visible_page(page);
        await sleep(700);
        const rows = [...walk(page)].filter(w => w instanceof Adw.PreferencesRow).map(r => r.title);
        print(`${page.title}: ${rows.length} rows: ${rows.join(' | ')}`);
        shot(`prefs-${page.title.toLowerCase().replace(/[^a-z]+/g, '-')}`);
    }

    // Open a shortcut capture dialog and close it again
    const row = [...walk(pages[1])].find(w => w instanceof Adw.ActionRow &&
        w.title === 'Move window to the other monitor');
    row?.emit('activated');
    await sleep(800);
    shot('prefs-shortcut-dialog');
    const dialogs = Gtk.Window.list_toplevels().filter(w => w !== window && w.get_visible());
    print(`shortcut dialog open: ${dialogs.length > 0}`);
    dialogs.forEach(d => d.close());
    window.close();
}

import Gtk from 'gi://Gtk';
run().catch(e => print(`ERROR ${e}\n${e.stack}`)).finally(() => loop.quit());
loop.run();
