# Fox V2Ray

A community rewrite of **Magic V2Ray**, a system-level transparent proxy manager for rooted Android, built on [Xray-core](https://github.com/XTLS/Xray-core).

Fox V2Ray keeps the root daemon / Netfilter routing engine and the VpnService mode, and rebuilds the app around a modern Android interface: bottom navigation, Material 3 Expressive surfaces, Monet wallpaper colors, liquid-glass panels and predictive back.

## Features

- **Root mode** — runs as a root daemon and marks traffic at the Netfilter layer, so system UIDs and hotspot clients are covered without taking Android's VPN slot.
- **Non-root mode** — a standard `VpnService` engine that works without root.
- **Subscriptions and nodes** — VLESS, VMess, Trojan, Shadowsocks, WireGuard, Hysteria2, MASQUE, proxy chains and policy groups.
- **Routing** — custom rules, geo databases, DNS settings, per-app and per-user exclusions.
- **Modern UI** — bottom navigation, dashboard home, settings hub, Monet dynamic color (Android 12+), liquid glass and predictive back (Android 13+).
- **External control API** — `magicv2ray://` links and intents for other apps.

## Install

Build the APK from source (see below). Tagged source snapshots are published on [Releases](https://github.com/ling552/Fox-V2Ray/releases).

The APK also doubles as a flashable module zip: rename `.apk` to `.zip` and flash it in Magisk, KernelSU or APatch.

## Build

Requirements: JDK 17, Gradle 8.7+ (8.9 recommended), Android SDK platform 35, Android NDK, Go (the version in `core/xray-core/go.mod`), `curl` and `unzip`.

```sh
./build.sh                  # all ABIs + universal APK
MV_ABIS=arm64-v8a ./build.sh  # one ABI for a quick test build
```

Signing uses `MV_KEYSTORE`, `MV_KEYSTORE_PASSWORD`, `MV_KEY_ALIAS` and `MV_KEY_PASSWORD` (or `MV2R_KEYSTORE.env`); without them the debug key is used.

## Project layout

- `app/` — Android app and Web UI (`app/src/main/assets/webroot`)
- `core/xray-core/` — Xray core sources (vendored)
- `native/` — C/C++ helper, service and vendored curl
- `module/` — Magisk / KernelSU module files
- `docs/` — documentation and translations

## Credits

Fox V2Ray is based on **Magic V2Ray**, originally created by **HuskyDG** ([@vincentng295](https://github.com/vincentng295)). Thank you to the original author and to the Xray-core, openxtun, curl-android, libsu, Shizuku and libadb projects.

## License

GNU General Public License v3.0 or later. See [LICENSE](LICENSE). Copyright and license notices of the original project are preserved.

## Author

ling552 — [github.com/ling552](https://github.com/ling552)
