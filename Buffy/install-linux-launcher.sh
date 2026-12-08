#!/usr/bin/env bash
# Adds a "Buffy" launcher (bear icon) to your applications menu and Desktop.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
chmod +x "$DIR/start-buffy.sh"
APPS="$HOME/.local/share/applications"; mkdir -p "$APPS"
cat > "$APPS/buffy.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Buffy
Comment=Your cozy study den
Exec=bash -c 'cd "$DIR" && python3 server.py'
Icon=$DIR/icons/icon-512.png
Terminal=false
Categories=Education;Utility;
StartupWMClass=localhost
DESK
chmod +x "$APPS/buffy.desktop"
DESKTOP="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
if [ -d "$DESKTOP" ]; then
  cp "$APPS/buffy.desktop" "$DESKTOP/Buffy.desktop"; chmod +x "$DESKTOP/Buffy.desktop"
  gio set "$DESKTOP/Buffy.desktop" metadata::trusted true 2>/dev/null || true
fi
update-desktop-database "$APPS" 2>/dev/null || true
echo "Done! Look for the bear 🐻 'Buffy' on your Desktop and in the applications menu."
echo "(If the Desktop icon shows a warning, right-click it → 'Allow Launching'.)"
