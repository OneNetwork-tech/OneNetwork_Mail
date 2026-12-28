#!/bin/bash
set -e

rm -f /usr/bin/onenetwork-mail || true

if [ -f /etc/apparmor.d/onenetwork-mail ]; then
  if command -v apparmor_parser >/dev/null 2>&1; then
    apparmor_parser -R /etc/apparmor.d/onenetwork-mail >/dev/null 2>&1 || true
  fi
  rm -f /etc/apparmor.d/onenetwork-mail || true
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
