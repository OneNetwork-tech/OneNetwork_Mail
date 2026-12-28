#!/bin/bash
set -e

APP_DIR="/opt/OneNetwork Mail"
SANDBOX="$APP_DIR/chrome-sandbox"
BIN="$APP_DIR/onenetwork-mail"

# Ensure chrome-sandbox has SUID root permissions for Chromium sandbox on Linux
if [ -f "$SANDBOX" ]; then
  chown root:root "$SANDBOX" || true
  chmod 4755 "$SANDBOX" || true
fi

# Provide symlink in /usr/bin
ln -sf "$BIN" /usr/bin/onenetwork-mail || true

# Install Ubuntu 24.04+ AppArmor userns profile so Chromium sandbox launches cleanly
if [ -d /etc/apparmor.d ]; then
  cat > /etc/apparmor.d/onenetwork-mail <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile onenetwork-mail "/opt/OneNetwork Mail/onenetwork-mail" flags=(unconfined) {
  userns,
  include if exists <local/onenetwork-mail>
}
EOF
  if command -v apparmor_parser >/dev/null 2>&1; then
    apparmor_parser -r -W /etc/apparmor.d/onenetwork-mail >/dev/null 2>&1 || true
  fi
fi

# Refresh desktop launcher and icon caches
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi
