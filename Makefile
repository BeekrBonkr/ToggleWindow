UUID = toggle-window@beekrbonkr.github.io
INSTALL_DIR = $(HOME)/.local/share/gnome-shell/extensions/$(UUID)
EXTRA = mover.js keybindings.js shortcuts.js prefsShortcuts.js
SRC = extension.js prefs.js metadata.json $(EXTRA)

.PHONY: all install uninstall pack clean test

all: schemas/gschemas.compiled

schemas/gschemas.compiled: schemas/org.gnome.shell.extensions.toggle-window.gschema.xml
	glib-compile-schemas --strict schemas/

install: all
	mkdir -p $(INSTALL_DIR)/schemas
	cp $(SRC) $(INSTALL_DIR)/
	cp schemas/*.gschema.xml schemas/gschemas.compiled $(INSTALL_DIR)/schemas/
	@echo "Installed. Log out and back in (Wayland), then: gnome-extensions enable $(UUID)"

uninstall:
	rm -rf $(INSTALL_DIR)

pack: all
	gnome-extensions pack --force $(foreach f,$(EXTRA),--extra-source=$(f)) .

clean:
	rm -f schemas/gschemas.compiled *.shell-extension.zip

# Headless GNOME Shell with two virtual monitors; drives the shortcuts'
# code paths and prints window positions. Does not touch the live session.
test: install
	tests/nested-test.sh
