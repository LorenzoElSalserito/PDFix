#!/bin/sh
# RPM passes 1 when it removes the old version during an upgrade, dpkg passes "upgrade": the new version needs
# its command and its profile, so only a real removal takes them away.
set -e
program='${executable}'
case "$1" in
    0|remove|purge)
        if command -v update-alternatives >/dev/null 2>&1; then
            update-alternatives --remove "$program" '/opt/${sanitizedProductName}/${executable}' || true
        elif [ -L "/usr/bin/$program" ]; then
            rm -f "/usr/bin/$program"
        fi
        if [ -f "/etc/apparmor.d/$program" ]; then
            if ! ischroot 2>/dev/null && command -v apparmor_parser >/dev/null 2>&1; then
                apparmor_parser --remove "/etc/apparmor.d/$program" 2>/dev/null || true
            fi
            rm -f "/etc/apparmor.d/$program"
        fi
        ;;
esac
