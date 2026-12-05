// SPDX-License-Identifier: Unlicense
//
// The extension's shortcut keys, shared by the shell side (keybindings.js)
// and the preferences. Kept free of shell imports so prefs can load it.

// [settings key, title, subtitle]
export const KEYBINDINGS = [
    ['kb-toggle-window', 'Move window to the other monitor',
        'With three or more monitors, steps in the chosen direction'],
    ['kb-toggle-window-reverse', 'Move window the opposite way',
        'Steps against the chosen direction'],
    ['kb-swap-monitors', 'Swap windows between monitors',
        'The focused window\'s monitor and the next one trade windows'],
    ['kb-gather-windows', 'Gather all windows',
        'Brings every window on this workspace to one monitor'],
];
