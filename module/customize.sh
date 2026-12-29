# shellcheck disable=SC2034
# Read by the root manager's install framework, which sources this file —
# not used within customize.sh itself, hence the "unused" false positive.
SKIPUNZIP=1

DATADIR="/data/adb/magic_v2ray"

ui_print "- Detected Architecture: $ARCH"

# ---------------------------------------------------------------------------
# 0. Stop an engine that is still running with the PREVIOUS build. The root
#    manager swaps files underneath a live daemon: the process keeps its old
#    code and its old config-file name, so after a flash the app talks to a core
#    that ignores every config it writes — node switching then looks like it
#    does nothing until the phone is rebooted.
# ---------------------------------------------------------------------------
OLDHELPER=/data/adb/modules/magic_v2ray/bin/xhuskydg_helper
RUN=/mnt/runtime/magicv2ray/run
if [ -x "$OLDHELPER" ]; then
    ui_print "- Stopping the engine that still runs the previous build..."
    if command -v timeout >/dev/null 2>&1; then
        timeout 8 "$OLDHELPER" service --stop >/dev/null 2>&1
    else
        "$OLDHELPER" service --stop >/dev/null 2>&1 &
        sleep 2
    fi
    i=0
    while [ $i -lt 8 ] && [ -p "$RUN/control.pipe" ]; do sleep 1; i=$((i+1)); done
    if [ -p "$RUN/control.pipe" ]; then
        PID=$(cat "$RUN/control_loop.pid" 2>/dev/null)
        [ -n "$PID" ] && kill -9 "$PID" 2>/dev/null
        XPID=$(cat "$RUN/xray.pid" 2>/dev/null)
        [ -n "$XPID" ] && kill -9 "$XPID" 2>/dev/null
        sleep 1
    fi
    rm -f "$RUN/control.pipe" 2>/dev/null
    ui_print "  Engine stopped; the new build starts at boot or from the app."
fi

# ---------------------------------------------------------------------------
# 1. Extract only the matching architecture's binaries.
#    SKIPUNZIP=1 means nothing is extracted unless it is listed here, so this
#    block is the module's complete file manifest.
# ---------------------------------------------------------------------------
mkdir -p "$MODPATH/bin"

case "$ARCH" in
    arm64) ABI=arm64-v8a ;;
    arm)   ABI=armeabi-v7a ;;
    x64)   ABI=x86_64 ;;
    x86)   ABI=x86 ;;
    *)
        ui_print "! Unsupported CPU architecture: $ARCH"
        abort "! This module supports arm64-v8a, armeabi-v7a, x86_64 and x86 only."
        ;;
esac

# This file is shipped in two layouts:
#   * the Fox V2Ray APK (flash it renamed to .zip): executables are the app's
#     native libs, lib/<abi>/lib{xray,xhuskydg_helper}.so
#   * the headless module zip from build.sh: bin/<abi>/{xray,xhuskydg_helper}
# (curl is built into xhuskydg_helper: `xhuskydg_helper curl ...`)
if unzip -l "$ZIPFILE" 2>/dev/null | grep -q "lib/$ABI/libxray.so"; then
    ui_print "- Extracting Xray-core for $ABI (from APK)..."
    LIBTMP="${TMPDIR:-/data/local/tmp}/mv_lib"
    rm -rf "$LIBTMP"; mkdir -p "$LIBTMP"
    unzip -j -o "$ZIPFILE" "lib/$ABI/libxray.so" "lib/$ABI/libxhuskydg_helper.so" "lib/$ABI/libbpf2socks.so" \
        -d "$LIBTMP" >&2 || abort "! Failed to extract $ABI binaries"
    mv -f "$LIBTMP/libxray.so"            "$MODPATH/bin/xray"
    mv -f "$LIBTMP/libxhuskydg_helper.so" "$MODPATH/bin/xhuskydg_helper"
    mv -f "$LIBTMP/libbpf2socks.so"        "$MODPATH/bin/bpf2socks"
    rm -rf "$LIBTMP"
else
    ui_print "- Extracting Xray-core for $ABI..."
    unzip -j -o "$ZIPFILE" "bin/$ABI/*" -d "$MODPATH/bin" >&2 || abort "! Failed to extract $ABI binaries"
fi

# curl is an applet of the helper: bin/curl -> xhuskydg_helper (argv[0] picks the applet)
rm -f "$MODPATH/bin/curl"
ln -s xhuskydg_helper "$MODPATH/bin/curl" || abort "! Failed to create bin/curl symlink"

# ---------------------------------------------------------------------------
# 2. Extract scripts and routing databases. (The Web UI is the Fox V2Ray app.)
#    uninstall.sh MUST be in this list — it was previously omitted, so the
#    root solution never found it and user credentials in $DATADIR survived
#    module removal indefinitely.
# ---------------------------------------------------------------------------
ui_print "- Extracting management scripts..."
unzip -j -o "$ZIPFILE" "service.sh"       -d "$MODPATH" >&2 || abort "! Failed to extract service.sh"
unzip -j -o "$ZIPFILE" "uninstall.sh"     -d "$MODPATH" >&2 || abort "! Failed to extract uninstall.sh"
unzip -j -o "$ZIPFILE" "action.sh"        -d "$MODPATH" >&2 || abort "! Failed to extract action.sh"
unzip -j -o "$ZIPFILE" "bin/geoip.dat"    -d "$MODPATH/bin" >&2 || abort "! Failed to extract geoip.dat"
unzip -j -o "$ZIPFILE" "bin/geosite.dat"  -d "$MODPATH/bin" >&2 || abort "! Failed to extract geosite.dat"
unzip -j -o "$ZIPFILE" "module.prop"      -d "$MODPATH" >&2 || abort "! Failed to extract module.prop"

# ---------------------------------------------------------------------------
# 3. Verify the payload actually landed before we let the install succeed.
#    A half-extracted module used to install "successfully" and then fail
#    silently at boot with no indication of why.
# ---------------------------------------------------------------------------
ui_print "- Verifying payload..."
for f in bin/xray bin/xhuskydg_helper bin/bpf2socks bin/geoip.dat bin/geosite.dat \
         service.sh uninstall.sh action.sh; do
    [ -s "$MODPATH/$f" ] || abort "! Missing or empty after extraction: $f"
done

# ---------------------------------------------------------------------------
# 4. Permissions.
#    Magisk applies its defaults BEFORE sourcing this script, and with
#    SKIPUNZIP=1 nothing existed at that point — so every mode must be set
#    here explicitly.
# ---------------------------------------------------------------------------
ui_print "- Setting permissions..."
set_perm_recursive "$MODPATH"        0 0 0755 0644
set_perm_recursive "$MODPATH/bin"    0 0 0755 0755
set_perm "$MODPATH/service.sh"       0 0 0755
set_perm "$MODPATH/uninstall.sh"     0 0 0755
set_perm "$MODPATH/action.sh"        0 0 0755
# geo databases are data, not executables
set_perm "$MODPATH/bin/geoip.dat"    0 0 0644
set_perm "$MODPATH/bin/geosite.dat"  0 0 0644

# ---------------------------------------------------------------------------
# 5. Private data directory.
#    Holds profiles, settings and config.json — i.e. every server address,
#    UUID, password and WireGuard private key the user imports. 0700/0600,
#    root-owned. (/data/adb is already 0700, this is defence in depth.)
# ---------------------------------------------------------------------------
ui_print "- Preparing $DATADIR"
[ -e "$DATADIR" ] && [ ! -d "$DATADIR" ] && rm -f "$DATADIR"
mkdir -p "$DATADIR"
set_perm "$DATADIR" 0 0 0700
for f in profiles.base64 settings.base64 active_config.txt config.json ip_hunt.list; do
    [ -f "$DATADIR/$f" ] && set_perm "$DATADIR/$f" 0 0 0600
done

# ---------------------------------------------------------------------------
# 5b. Carry the app's current data into the root data directory when the app
#     was used without root (VpnService mode). In that mode profiles, settings
#     and lists live in the app's own files/data; root mode reads $DATADIR, so
#     after a flash the app would open to an empty list and look wiped. Copy
#     only user files that are not already in $DATADIR (never overwrite what
#     root mode has). The app does the same on its first root start when the
#     installer's domain cannot read the app's private directory.
# ---------------------------------------------------------------------------
PKG=com.seleneling.proxy
APPDATA=""
for d in "/data/user/0/$PKG" "/data/data/$PKG"; do
    if [ -d "$d/files/data" ]; then APPDATA="$d/files/data"; break; fi
done
if [ -d "$APPDATA" ]; then
    ui_print "- Reading the app's existing data..."
    kept=0
    for f in profiles.base64 settings.base64 active_config.txt ip_hunt.list hosts \
             bypassIface.txt excludelist.txt webui_remote.json; do
        if [ -f "$APPDATA/$f" ] && [ ! -e "$DATADIR/$f" ]; then
            if cp -f "$APPDATA/$f" "$DATADIR/$f" 2>/dev/null; then
                set_perm "$DATADIR/$f" 0 0 0600
                kept=1
            fi
        fi
    done
    if [ -d "$APPDATA/location_assets" ] && [ ! -d "$DATADIR/location_assets" ]; then
        if cp -rf "$APPDATA/location_assets" "$DATADIR/location_assets" 2>/dev/null; then
            set_perm_recursive "$DATADIR/location_assets" 0 0 0755 0644
            kept=1
        fi
    fi
    if [ "$kept" = "1" ]; then
        ui_print "  Kept the current app data (subscriptions and settings)."
    fi
fi

# ---------------------------------------------------------------------------
# 6. Install the app too, when this zip is the APK itself (magic_v2ray.apk
#    renamed to .zip). Without this a flash updated the module and left the app
#    on its old build: `pm install` was never checked, and a refused install
#    looked exactly like a successful flash. The app's data is kept (-r).
# ---------------------------------------------------------------------------
if unzip -l "$ZIPFILE" 2>/dev/null | grep -q "AndroidManifest.xml"; then
    # Keep a copy of the APK inside the module: action.sh installs the app from
    # it when the app is not installed yet (e.g. after uninstalling the app).
    cp -f "$ZIPFILE" "$MODPATH/app.apk"
    set_perm "$MODPATH/app.apk" 0 0 0644

    TMPAPK=/data/local/tmp/magic_v2ray_install.apk
    if cp -f "$ZIPFILE" "$TMPAPK" && chmod 644 "$TMPAPK"; then
        ui_print "- Installing the Fox V2Ray app..."
        old_code="$(pm dump "$PKG" 2>/dev/null | sed -n 's/.*versionCode=\([0-9][0-9]*\).*/\1/p' | head -n 1)"
        # A live process keeps the old classes in memory even after a successful
        # install, so the user saw a flash that changed nothing. Stop it first.
        am force-stop "$PKG" >/dev/null 2>&1
        PMOUT=""
        if command -v pm >/dev/null 2>&1; then
            PMOUT="$(pm install -r -d --user 0 "$TMPAPK" 2>&1)"
        fi
        case "$PMOUT" in
            *Success*) ;;
            *)
                # pm missing or refused: ask the package manager service directly.
                if command -v cmd >/dev/null 2>&1; then
                    PMOUT="$(cmd package install -r -d --user 0 "$TMPAPK" 2>&1)"
                fi
                ;;
        esac
        case "$PMOUT" in
            *Success*)
                new_code="$(pm dump "$PKG" 2>/dev/null | sed -n 's/.*versionCode=\([0-9][0-9]*\).*/\1/p' | head -n 1)"
                if [ -n "$new_code" ] && [ "$new_code" = "$old_code" ]; then
                    ui_print "! The installer accepted the APK but the app is still $old_code."
                    ui_print "  This zip carries the build that is already installed."
                elif [ -n "$new_code" ]; then
                    ui_print "  App updated: ${old_code:-?} -> $new_code (data kept)."
                else
                    ui_print "  App updated (data kept)."
                fi
                ;;
            *)
                ui_print "! App install failed: $(printf '%s' "$PMOUT" | tail -n 2)"
                ui_print "  The module is installed. Install the app from the .apk in this zip."
                ;;
        esac
        am force-stop "$PKG" >/dev/null 2>&1
        rm -f "$TMPAPK"
    else
        ui_print "! Could not stage the APK for installation."
    fi
fi

ui_print " "
ui_print "  Fox V2Ray installed."
ui_print "  Open the Fox V2Ray app to configure."
ui_print " "
