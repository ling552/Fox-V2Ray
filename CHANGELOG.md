# Fox V2Ray v7.1.3 Release Notes

A test build on top of v7.1.2. Only the third number moves, and `update.json` still points at v7.1.0 — a
pre-release is not offered through the update channel.

## One window for every question

Every confirmation now asks in the window the node list uses to switch a node: a small card near the
bottom, no page dim, outside tap / Back / Esc means cancel. Deleting a node, a subscription, a rule or a
host entry, resetting the traffic or routing settings (with its preset picker), the traffic-limit prompt
(with its fields), the three-way "apply / discard / stay" on a tab change and the root / non-root switch
(a native `confirm()` until now) all use this card, and it sits above the modals that open it. The card,
the proxy-chain node picker, the permission dialog of an external app, the update notes and the loading
box share one surface recipe (`.mv-float`): the colour comes from the theme (seed, day / night), the
transparency and the blur from the glass settings, instead of hard-coded blacks and blues.

## Proxy chains: candidates per layer, fixed or auto, the path drawn

- **Candidates.** Every layer (hop) of a chain can hold up to three nodes: "新增" after the layer's
  selectors adds one, at three the button goes away, and every layer can. The chain URI carries them
  (`cands=<urlencode(JSON array of arrays, aligned with hopList)>`); the chain in use stays `hopList` —
  what the config, the API, older versions and the home page see.
- **Node picker.** Tapping a selector opens a floating card that lists the groups (subscriptions, Manual)
  first; a tap expands a group's nodes (name, protocol, server, and the delay the node list measured). A
  search filters across all groups. Chains and policy groups are not offered, nor a node the layer already
  holds. The card follows the theme: colour, transparency, blur.
- **Fixed or auto.** Under the chain name, once a layer has two or more candidates: **Fixed** — the node
  in use is yours; **Auto** — the app picks, by the delay measured *through the chain*.
- **The path.** The editor is the diagram of the traffic's path: this device, the layers, the internet,
  with a curved arrow from the node in use of one layer to the node in use of the next. In fixed mode tap
  a candidate, or drag the head or the tail of an arrow onto one, to switch — the arrow in front follows,
  the path stays one line. From the third layer on, a tail stays where the arrow in front points: only
  heads move there. In auto mode nothing drags; the arrows show the measured path.
- **Auto.** One round probes every candidate of every multi-candidate layer in its place — the chain as
  it is in use, with that candidate at that layer — end to end, with the node list's real-delay probe (a
  throwaway xray with an observatory). A layer switches when its node in use is dead, or the best
  candidate is at least 20% faster. A round runs shortly after an auto chain is connected and then every
  five minutes while the engine runs it; "立即测速" measures right away from the editor. A switch is written
  back into `hopList`, the list and the home page (`CHAIN: VLESS → VMESS`, as before) follow, and a
  running engine is reloaded with the new chain. Each candidate's number shows on its chip.

# Fox V2Ray v7.1.2 Release Notes

A test build on top of v7.1.1. Only the third number moves, and `update.json` still points at v7.1.0 — a
pre-release is not offered through the update channel.

## Hotspot clients: "no network" or "huge latency" as soon as the engine ran

With **Enable IPv6** off (the default), the root engine switched IPv6 off for the whole phone - and for
everybody on its hotspot:

- `ip6tables mangle PREROUTING` dropped every inbound IPv6 packet that did not come from four cellular
  interface prefixes or `lo`. That is the hotspot interface, so a client lost the IPv6 that Android's
  tethering had just advertised to it - including its DNS queries to the phone's IPv6 address.
- IPv6 forwarding was switched off, and the phone's own ICMPv6 was dropped in `OUTPUT`, so an ICMPv6 "no
  route" aimed at a client never left the phone.
- A client therefore waited for a timeout on IPv6 before every connection, or got no answer at all;
  the same with "Allow tether from proxy" on or off, because none of this depended on it.

Now:

- **Hotspot clients that are not proxied are not touched.** No inbound drop, no forwarding reject, IPv6
  forwarding stays as Android set it: the hotspot behaves as with the engine off.
- **The phone's own IPv6 switch** is `filter/OUTPUT -> XRAY_V6_BLOCK` and answers with REJECT "no route"
  instead of a DROP: a socket that tried IPv6 fails at once and falls back to IPv4. xray, the radio
  (IMS), the excluded apps, loopback / link-local / multicast destinations and ICMPv6 neighbour
  discovery, MLD and the kernel's error messages pass. A client's DNS over IPv6 to the phone reaches
  Android's resolver again.
- **Proxied clients** get that "no route" for forwarded IPv6 - and it does reach them now - and the
  phone stops advertising IPv6 on a proxied hotspot (router advertisements are dropped), so they use the
  proxied IPv4 at once.
- **Proxied clients, direct flows fixed:** `HOTSPOT_PREROUTING` marked "everything that did not come in
  through the tun", which also caught the upstream interface - where the replies of a client's *direct*
  connections arrive (a LAN address, the upstream's own subnet). They were sent into the tun and lost, so
  a proxied client could not reach the LAN / intranet. The current upstream interface is RETURNed first,
  and follows network handovers.
- **TPROXY engine:** forwarded IPv6 of hotspot clients is refused only while they are proxied.
- **Expose SOCKS5 port to LAN:** the address list puts IPv4 first and offers no IPv6 address while IPv6
  is off - the inbound binds `0.0.0.0` then, so such an address was refused. A hotspot client that had
  copied one saw "cannot connect to the phone's proxy".

## Harder to detect for an app that is excluded

- **The tun is no longer called `xraytun0`.** An app looking for a VPN / proxy enumerates the network
  interfaces and flags every name containing `tun` / `tap` / `ppp`; that name was the one thing an
  excluded app could still see. The interface is `dummy1` now (reads as the next of the `dummy0` Android
  kernels carry). The name in the xray config does not matter - Android xray uses the fd the service hands
  it - so a config written before this build still runs, and the config is regenerated on the first start
  after the flash anyway. `uninstall.sh` cleans up both names.
- **The LAN SOCKS5 port is closed on this phone.** With "Expose SOCKS5 port to LAN" on (default port
  10808), any app could find a listening SOCKS proxy by scanning localhost. Apps (uid 10000 and up) get
  a TCP reset / ICMP unreachable for it; the devices on the LAN or hotspot that it is for are not
  affected, since their requests never pass `OUTPUT`.
- **Excluded apps keep their IPv6** while IPv6 is off, exactly as they keep their IPv4: they are no more
  proxied over the one than over the other.
- What stays visible: the interface is point-to-point with address `198.18.0.1`, and a check that flags
  *any* unknown point-to-point interface will still see it. The TPROXY root engine (Network settings, Root
  engine) creates no interface at all.

## Neko layout: one save action per modal, and the header in NekoBox's own style

7.1.1 made every modal header visible again and added a bottom save bar to the edit-subscription and
config-detail modals - so those two showed the classic glass header with its ✓ **and** a "保存" button
underneath. Now:

- In the NekoBox layout a modal's top bar is the app bar's sibling: the same flat surface and height, a
  back arrow and title at the left, plain icon buttons, with the Material icons the app bar uses instead
  of the ← / ✓ / ✕ text glyphs (restored when switching back to classic).
- A modal that has the bottom save bar saves from the bar; its header keeps back and title only - in both
  layouts.

## No English flash on start

The page is written in English and was translated only after the engine settings had been read (several
shell round trips), so a non-English interface showed English first. The language is now known before
the first paint (mirrored into the app settings, which `theme.js` reads synchronously in `<head>`), and a
non-English page is kept invisible until the translated paint.

# Fox V2Ray v7.1.1 Release Notes

A test build on top of v7.1.0. Only the third number moves, and `update.json` still
points at v7.1.0 — a pre-release is not offered through the update channel.

## "Found a new version" showed the release metadata JSON instead of the notes

The `changelog` URL of `update.json` is a GitHub release page (HTML). `UpdateChecker`
asked for it with `Accept: application/json`, so GitHub answered with a small
release-metadata object (`tag_name`, `update_url`, `update_authenticity_token`, …) and
the popup rendered that JSON as if it were the release notes.

Now:

- Release notes come from the repository's `CHANGELOG.md`: the section whose top-level
  heading names this version (`# Fox V2Ray vX.Y.Z Release Notes`). It is fetched as
  text (through the same mirrors and the running proxy), and `update.json` may still
  override it with `notes` or `notesUrl`.
- Text that is not notes — the release-metadata JSON or an HTML page — is rejected both
  when fetched and when a cached result from an older build is read back; the popup
  then says there are no notes instead of printing JSON. A cached check that announced
  an update without notes is refreshed in the background (at most once per 6 hours).
- The WebUI renders the notes as Markdown and refreshes an open popup when the notes
  arrive.

## Neko layout: modal headers had no save or back button, now a bottom save bar

The Neko layout hid its classic top bar with `html[data-layout="neko"] header`, which
matched every `<header class="modal-header">` too — so in NekoBox layout no modal had a
title, a back arrow or the ✓ save button. The rule is now scoped to the page header
(`.container > header`) and every modal header is visible again.

The edit-subscription and config-detail modals also got a bottom save bar (sticky at
the bottom of the screen, padded for the gesture bar) so "保存" is always in reach on a
tall form. Six UI languages.

## Flashing the module keeps the app's current data

An app that had been used in non-root (VpnService) mode keeps profiles, settings and
lists in its private `files/data`; root mode reads `/data/adb/magic_v2ray`. After a
flash the app opened to an empty list and looked wiped.

- `customize.sh` reads the installed app's `files/data` during a flash and copies every
  user file that is missing from `$DATADIR` (never overwriting root data that is already
  there), plus `location_assets`.
- The app does the same on its first root start (`ModuleInstaller.adoptNonRootData`) in
  case the installer's domain cannot read the app's private directory: missing files are
  copied as root, owner 0:0, mode 0600, and the SELinux context is restored.

# Fox V2Ray v7.1.0 Release Notes

A formal release on top of v7.0.3; `update.json` now points at v7.1.0.

## "Xray core crashed" when opening the app after a module update

Xray-core 26.12.22 (module 7.0.3) dropped the old outbound settings shape
(`settings.vnext` / `settings.servers`). A config written by an older build is refused at
once:

    failed to build outbound handler for protocol vless > common/errors:
    The feature VLESS outbound "settings.vnext" has been removed and migrated to flat "settings"

The app only regenerated `config.v3.json` when a node was picked or a setting saved, so
after flashing the module the service resumed the old config at boot, xray exited
immediately and the app reported "Xray 内核已崩溃" every time it was opened — with the
last four lines of `service.log` appended ("backup rule …", "sublist: download failed …"),
which say nothing about the crash.

Now:

- Every config write stamps `config.stamp` with the module version it was generated for.
  At startup the app compares it with `module.prop` and, when they differ (the first start
  after a module flash), regenerates `config.v3.json` from the active node **before the
  first status read**. A running engine is reloaded, one that crashed on the old config is
  started again, and a toast says "配置已按新版内核重新生成。". The professional-mode
  config is never touched.
- A crashed engine is restarted once per app start. If it stays down, the toast now shows
  xray's own error line (`proxy_control log_read`), and the same crash is reported only
  once instead of on every entry.
- SOCKS, HTTP and Shadowsocks outbounds now emit flat settings as well — they still used
  `settings.servers`, so a node of those kinds could not start with the new core at all.
  The professional-mode template and the non-root hotspot bridge use flat settings too,
  and Hysteria2 `user:pass` links keep the password.
- `ABOUT_WEBSITE_URL` in `vars.js` was undefined (the About tab's links were never
  filled); the unused entry is gone.

# Fox V2Ray v7.0.3 Release Notes

A test build on top of v7.0.2. Only the third number moves, and `update.json` still
points at v7.0.0 — a pre-release is not offered through the update channel.

## Upstream Magic V2Ray v8.0.1 synced (Xray-core v26.12.22)

The fork now carries upstream v8.0.1. Highlights from upstream v8.0 / v8.0.1:

- **TPROXY root engine (experimental)** — root mode can use the kernel's `xt_TPROXY`
  instead of a TUN device or eBPF; hotspot clients are intercepted on the detected AP /
  USB / Bluetooth-PAN interfaces and the rules follow network handovers.
- **SNI spoofing** — spoof domain / method (`low-ttl`, `decoy222`) / packet count / TTL,
  Auto Spoof SNI, fragmentation moved to the TCP final mask.
- **DNS-over-TLS**, built-in **DNS presets** (Auto, Global, China, Russia, Iran).
- **TCP Fast Open** for proxy outbounds; **policy-group failover** strategy.
- **Drag to reorder nodes** (the fork keeps its one-second hold implementation).
- **FakeDNS maps survive Xray restarts**; `drop` outbound; IPv6 routing fixes
  (v8.0.1: no IPv6 route when VpnService disables IPv6).

The fork's own layout (NekoBox, settings hub, bottom navigation) and its features are
kept; the upstream duplicates of the drag reorder were dropped in favour of the fork's.

## Selecting a node switches at once again

`applyActiveConfig` (and `_forceRestart` with `onlyIfRunning`) collapsed the
`status` + `reload` round trip into one shell script:

    if [ "$(proxy_control status)" = running ]; then proxy_control reload && echo reloaded; fi

A real root shell runs that script. The non-root VpnService and the remote WebUI do not:
`VpnController.intercept` (and the remote whitelist) match the FIRST `proxy_control <verb>`
in the line and ignore the rest, so they only answered `status` and the reload never ran —
the node stayed the old one until the engine was stopped and started by hand. Those two
paths now take the two-step form (status, then reload); the root path keeps the single
round trip.

## The main screen opens on the active node

Opening the main screen now expands the active node's category and scrolls its row to the
middle of the viewport (classic list). In the NekoBox layout it switches to the active
node's subscription tab first and centres the selected card. This happens on the first
paint after start and every time the dashboard tab is entered.

## Hotspot: the exposed SOCKS5 port is exempt from the tether mark

`HOTSPOT_PREROUTING` marks every hotspot client packet (in_if != tun) with PROXY_MARK and
`XRAY_MARK` marks everything from apps; a LAN / hotspot client that points its proxy at
this phone's exposed SOCKS5 port could therefore be pulled into the tun and time out —
"connected device has no network". The exposed port now gets the same two firewall
exemptions the remote WebUI has: `XRAY_MARK tcp sport <port> RETURN` and
`HOTSPOT_PREROUTING tcp dport <port> RETURN` (IPv4 and IPv6).

The tethering hardware acceleration (offload) warning from upstream is also present: on
devices with "Tethering hardware acceleration" on, hotspot traffic never reaches netfilter
and clients skip the proxy or lose their connection — the Traffic settings page now says so.

# Fox V2Ray v7.0.2 Release Notes

A test build on top of v7.0.1. Only the third number moves, and `update.json` still
points at v7.0.0 — a pre-release is not offered through the update channel.

## Classic layout: black background behind the cards

In the classic layout the page behind the cards could come out solid black instead of the
wallpaper. The picture was painted by `body::before` — a fixed, full-screen pseudo-element
at `z-index: -2` — and that same pseudo-element also carries the ambient mesh's
`filter: blur(56px)` and `opacity: .62` from the rule further down the sheet, because the
wallpaper rule never cleared them. A full-screen filtered layer is exactly what an Android
WebView's GPU path can fail to rasterise, and when it does the layer draws as black while
the composited layers above it (the glass header, the glass cards, the bottom dock) still
paint. The classic layout is where it showed: its header is `position: sticky` with a
`backdrop-filter`, the cards are glass, and everything between them sat on that one
filtered layer.

The wallpaper is now the root element's own background:

    html.has-bg {
        background-image:
            linear-gradient(var(--mv-bg-dim), var(--mv-bg-dim)),   /* the wash */
            var(--mv-bg-image);                                    /* the picture */
        background-size: cover, cover;
        background-attachment: fixed, fixed;
    }

The browser paints that on the canvas — under every box, fixed to the viewport, with no
negative z-index, no pseudo-element and no filter. The dim wash is the first layer (a
gradient of `--mv-bg-dim`), so Clear wallpaper is just `--mv-bg-dim` going to alpha 0
(theme.js). `body::before` (the ambient mesh) is switched off while a wallpaper is on, and
the old `bg-pure` overrides for the old layers are gone.

Measured on the packaged sheet in Chromium: with a wallpaper on, `html` computes
`linear-gradient(rgba(246, 250, 245, 0.35), …), url("data:…")`, `size=cover, cover`,
`attachment=fixed, fixed`; `body::before` is `display: none`; clear wallpaper puts the
gradient at alpha 0; the background stays put while the page scrolls (checked at
`scrollY = 900` on a 40-row list); NekoBox layout and dark theme get the same canvas
background.

There is no blurred wallpaper layer any more: the "Glass blur" slider still drives every
frosted surface (header, cards, rows, menus), and "Clear wallpaper" no longer has a blur to
undo — the wash is the only thing between the picture and the page.

# Fox V2Ray v7.0.1 Release Notes

A test build on top of v7.0.0. Only the third number moves, and `update.json` still points
at v7.0.0 — a pre-release is not offered through the update channel.

## Category TCPing: the whole subscription finished on "..." and nothing else

v7.0.0 rewrote a category TCPing as a batched helper call, and the rewrite passed the
node's dial-log through the wrong door:

    _logDial(log, target, host) { log(...); ... }
    ...
    _logDial(buf, target, host);        // buf is an array, not a sink

`buf` is the node's log array. `log(...)` on an array throws `TypeError: log is not a
function`, and it threw on the first node that had an address resolved — which rejected the
whole `_pingCategoryTcp` promise. `runCategoryTest` had no handler, so the rows the run had
touched stayed on "..." and the run was simply gone; tapping the menu entry again started,
and lost, another run. A single-node test goes through `_runTcping`, which passes a real
sink, so single nodes kept answering. The one-line fix is `_logDial((line) => buf.push(line), ...)`.

The run also got three guards so a failure like that can never look like a hang again:

- `runCategoryTest` catches a failed run, settles the rows it had left on "..." to "?" and
  says so in a toast (new string in all five languages).
- The per-node fallback (helper without `tcpingm`) times the address the resolve stage
  already produced — one `tcping` call per node instead of re-entering the probe plumbing.
- When the batch could not be answered by any helper, the first node's log gets the reason
  (`tcpingm: no output`, or the helper's own stderr line), so "last test log" says why the
  run fell back.

## A category run no longer queues behind its own DNS lookups

Resolving a subscription's server domains and running the batch both go through the probe
gate (the root shell pool). With one domain per node, a slow resolver filled the gate with
lookups first and the batch — the one call that produces the answers — sat behind all of
them.

- The gate is three slots with five shells in the pool, and has an urgent queue: the batch
  and the handshakes go first, DNS lookups wait.
- The resolve stage has a budget (8 s plus 120 ms per node, capped at 30 s). A healthy
  lookup is ~0.2 s and a healthy run never reaches it; a resolver that does not answer gets
  its remaining nodes marked "?" (tooltip: DNS lookup did not answer in time) instead of
  holding the list on "..." for minutes. Literal IP nodes never wait on it.
- `dnsjson` runs with `timeout 4` (was 6), so an unanswered lookup releases its shell
  sooner.

## The batch tries both helpers

`tcpingm` was invoked through the APK's own helper only (`ksu.nativeHelper`), while the
single-node handshake uses `/data/adb/modules/.../bin/xhuskydg_helper`. A root manager's su
context may refuse to execute the APK's file — plain app data under `/data/app` — so on
such a device the batch failed silently while single nodes worked. The batch now tries the
module helper first (the proven-executable path) and the APK helper second; `quicping`
does the same, so a Hysteria2 node whose APK helper cannot be executed still gets its QUIC
handshake number instead of falling back to the slow tunnel probe.

## Verified in a real browser against the packaged files

A simulated device bridge (the page's own JS, its own page, a `ksu` stub that answers the
probe shells with delays and timeouts) ran a whole-category TCPing on 150-node
subscriptions:

| Case | Result |
| --- | --- |
| 150 nodes, domains, fast DNS | all 150 get a number in 3.8 s (3 batch calls) |
| 150 nodes, IP literal | all 150 in 0.6 s (3 batch calls) |
| module helper refuses `tcpingm`, APK helper works | all 150 in 3.8 s (2 attempts per chunk) |
| no helper can do `tcpingm` | all 150 by per-node `tcping` in 2.3 s; log says `tcpingm: no output` |
| dead DNS, 100 domains | all 100 settle on "?" in 20 s (was: never) |
| slow DNS (380 ms), 150 domains | all 150 in 19.7 s |
| exception injected mid-run | touched rows become "?", toast "Test interrupted", no unhandled rejection |

NekoBox layout checked as well: the cards' latency spans are filled by both the batch and
the fallback. `main.js` / `i18n.js` parse; five languages at 1015 keys each, no gaps.

# Fox V2Ray v7.0.0 Release Notes

This is the first **formal** release since v6.3.0. It carries everything the 6.3.x test
builds brought — the NekoBox layout and its icon fix, the page and latency-run fixes of
6.3.2, the node overflow menu and clear-wallpaper mode of 6.3.5/6.3.6, the glass blur slider
and frosted top bar of 6.3.7 — and the connection, latency and scrolling work below.
`update.json` now points at this release.

## TCPing a whole category: one process instead of one shell script per node

A category TCPing used to be one root-shell script per node, two at a time behind the probe
gate. Each target paid a bridge round trip and its own timeout, so a hundred unreachable
nodes cost fifty serialised timeouts and a hundred spawns — the wall-clock time of the test
was mostly shell overhead, not the network.

`xhuskydg_helper tcpingm <list> [timeout_ms] [concurrency]` now takes the whole list and
runs up to 16 non-blocking connects at once, each with the same 1000 ms deadline the single
`tcping` uses, and prints `<id><TAB><ms>` for every target. Same rules as `tcping`: IP
literals only, root drops to xray's uid before the first socket, addresses of one target
are tried in order inside its one timeout.

- Category TCPing resolves the targets first (the lookups are cached and shared), splits
  them into chunks of 64 and sends one helper run per chunk. One trip through the probe
  gate per chunk instead of one per node.
- Nodes with a non-TCP handshake (Hysteria / QUIC) keep the per-node path unchanged.
- A helper that predates `tcpingm` (older module zip) and the remote WebUI — which has no
  shell — fall back to the old per-node route automatically; nothing breaks on mixed
  versions.
- Host test (`native/tests/test_tcpingm.cpp`, wired into `run_host_tests.sh`): 12 targets
  to an unreachable address finish in 402 ms with the 400 ms timeout — serial would be
  4.8 s; a listening port answers `>= 1 ms`, a closed port answers `-1`, a bad line is
  skipped, and address lists are tried in order.

## Switching nodes asks the daemon once, not twice

`applyActiveConfig` ran `proxy_control status` and, if running, a second `proxy_control
reload` — two root-shell round trips before a node switch took effect. Both are now one
script (`status`, and `reload` only when it says running, reporting back with a marker);
`_forceRestart({onlyIfRunning})` likewise. The remote WebUI keeps its two-step path because
its shell whitelist only forwards single verbs.

## The connect path shares the DNS cache

`resolveOutboundViaSystemDns` was uncached on the connect path: every node switch ran a
`dnsjson` root-shell lookup for the server domain, up to the 8 s ceiling when the resolver
was slow. Most subscriptions keep all nodes on one hostname, so the lookup is now shared
with the short-lived probe cache (30 s TTL, positives only). Switching between nodes of the
same subscription costs a map hit instead of another lookup.

## Scrolling: off-screen rows and cards are skipped

`.config-item` (classic list) and `.nk-card` (NekoBox cards) now carry
`content-visibility: auto` with a `contain-intrinsic-size` that matches the real row height
(41 px and 44 px content boxes → measured 70 px and 66 px with padding and border). Off
screen rows skip style, layout and paint until they scroll near the viewport. This matters
most on the NekoBox list, where every card carries a `backdrop-filter`: a hundred of those
composited at once is what made long subscriptions stutter.

Measured in Chromium on the packaged assets with 150 nodes: the document height does not
change while scrolling (classic 11088 px before and 11088 px after a 500 px scroll, NekoBox
11300 px before and after — identical to the same runs with containment switched off), and
the node menu still hit-tests inside its own box. The intrinsic sizes were set from the
measured heights on purpose: an estimate that is off (the first attempt claimed 48 px for a
41 px content box) makes the scrollbar jump by the difference while rows come into view.

## The header loop no longer forces a layout on every frame

The classic collapsing header read `scrollHeight`/`clientHeight` inside its rAF step to
compute how far the page can travel. Reading `scrollHeight` forces a synchronous layout,
and the step runs on every frame of a fling. The span is now cached and recomputed only
when the page actually changes height — on measure, on the body ResizeObserver resync and
on the tab-swap reset. Scrolling still compacts the bar exactly as before (per-frame `--p`
reaches 1.000 and `hdr-compact` is set at 500 px).

## NekoBox search: one string test per card

Card search text is built once when the card is created (`dataset.hay`) instead of two
`querySelector`s plus two `textContent` reads per card per keystroke, and `hidden` is only
written when it changes. Filtering a full subscription is now a single substring test per
card.

# Fox V2Ray v6.3.7 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## Glass blur: a slider that cannot be switched off

New slider under Background image (`bgBlur`, 10–100, part of the appearance payload): the
blur *behind* node cards and menus. It drives one variable, `--mv-glass-blur`, which the
header, the classic glass cards, the NekoBox `.nk-card`, the bottom dock, toasts, modal
headers and every popup menu now read. The mapping is `4 + value × 0.35` px — default 60
→ 25 px, lowest stop 10 → 7.5 px, top 100 → 39 px — and the stored value is clamped to
10–100, so there is no stop at which the surfaces go sharp.

This is what was wrong in 6.3.6: Clear wallpaper still switched every `backdrop-filter` off
with `!important` (a rule left from the first version of the switch). With Panel opacity
also at 0 the cards and the node menu were bare holes in the picture — the menu text sat
straight on the wallpaper. Clear wallpaper now only touches the wallpaper layer.

## Menus are never read-through

`.mv-popup` painted `--md-surface-3` at 92%, and that variable carries the panel-opacity
alpha while a wallpaper is on: at 0% an open menu was transparent. Menus, dialogs and the
mini confirm card now take the opaque `--md-surface` at 94% with the blur slider's radius.
An open node menu is a solid frosted panel at every setting.

Measured on the packaged stylesheet — Clear wallpaper, 0% panels, 60 blur, NekoBox layout:
`.nk-card` transparent with `backdrop-filter: blur(25px) saturate(1.6)`; menu
`color(srgb … / 0.94)` with the same blur; `#neko-appbar` and `#neko-tabs` transparent and
blurred with the top-bar switch on; `body::before` `filter: none`, `opacity: 1`.

## Clear wallpaper starts the panels at their most solid

Turning Clear wallpaper on used to set Panel opacity to 0 — that is where the see-through
screens came from. It now sets it to the slider's maximum (100); 0 is still reachable by
hand. Below 2% the panels are plain frosted glass: the tint and the shadow go, the blur
and the hairline border stay, so a card is a pane of glass instead of a hole. Installs
that already had Clear wallpaper on with the slider at 0 are moved to 100 once on update
(`bgTuneV2` marker).

## New: frosted transparent top bar

Toggle under Background image (`bgTopFrost`). On, the top gives up its solid surface and
blurs what scrolls beneath it: `header` in the classic layout, `#neko-appbar` and the
subscription strip in NekoBox. Off by default — a backdrop-filter over a scrolling list is
the most expensive composite this screen can do, and the solid bar is the cheap, smooth
look.

## Also

- `#app-bg-dim`, `#app-bg-panel` and `#app-bg-blur` share one slider width so the rows
  line up.
- Appearance export/import (`settingsio.js`) now carries `bgPure`, `bgPanel`, `bgBlur`,
  `bgTopFrost`.
- i18n: new strings in all five blocks (en / zh / zh-tw / vi / ru), 1013 keys each.

# Fox V2Ray v6.3.6 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## Clear wallpaper actually clears the wallpaper

The switch was wired to `backdrop-filter` alone, and the picture was never behind one: the
wallpaper is painted by `body::before`, and a rule further down that same file styles that
element with `filter: blur(56px)`. So the frosted look survived at full strength, which is
why the setting looked like it did nothing. It now sets `filter: none` and `opacity: 1` on
the wallpaper layer itself, drops the dim wash to nothing, and the panel opacity control
that replaced the old hardcoded surface alphas starts at 0 in this mode.

Measured on the packaged stylesheet with the class set: `body::before` computes to
`filter: none`, `opacity: 1`, `body::after` `opacity: 0`.

## Panel opacity: a real 0

New slider under Background image (`bgPanel`, 0–100, stored with the rest of the appearance
payload). Below 2% the app switches to `bg-panel-clear`: cards, bars, groups, rows and the
header lose their surface colour and their shadow entirely, so the picture is the
background; text keeps a thin outline and a soft shadow so a light photo cannot swallow it.
Menus and dialogs keep a floor — those are read *over* the page, never through it. The same
two rules exist for the NekoBox cards.

## Node rows: the full per-node menu, and it closes

The overflow menu had three items where the classic list had eight. It now carries what the
classic menu carries: Edit, Move to subscription, Share, Copy full config, TCPing, Check
HTTP, Check exit IP, Get flag, Delete (red). Group nodes get Edit/Move/Delete only, since
the rest do not apply to them.

Second tap on the same ⋮ closes the menu. The kebab stops propagation (the document-level
closer must not shut it in the tick it opens), which also meant that closer never saw a
second tap, so the menu could only be dismissed by tapping somewhere else.

## A test log no longer opens by itself

A finished category run called `showTestLog` unconditionally, so a window dropped over
whatever page the user had moved to — Traffic, Settings — carrying results about a list that
was not on screen. It now stores the log and says "test finished"; the full log is the
"Last test log" entry in the subscription menu, and the dialog only opens on the node page.
Leaving the dashboard closes it.

## Latency: the MSS clamp follows the tun MTU

The clamp was hardcoded to 1350 for IPv4 and 1330 for IPv6 while the tun MTU is a setting
(default 1350, up to 9000). Raise the MTU and every segment the peer sends is one the tun
cannot carry: it is fragmented or dropped, and each handshake on that connection pays for
it. That is what "far slower than other apps" looks like on a device with a large MTU or a
tunnel underneath. The clamp is now `mtu − 40` for IPv4 and `mtu − 60` for IPv6, floored at
536. Clearing the rules removes the current value *and* both constants older builds wrote —
a stale clamp caps throughput for as long as the engine keeps running.

## Root on KernelSU and APatch: no more `su -M`

Every root shell was opened with `Shell.FLAG_MOUNT_MASTER`, which libsu turns into `su -M`.
That flag is Magisk's: it puts the shell in the global mount namespace. KernelSU's `su` has
no `-M` and APatch's refuses it, so the request was denied, the pool stayed empty, the app
concluded "no root" and the root engine was unreachable — on a device that had granted root
perfectly well. That is the "unusable on some phones" report.

Opening a shell now tries the mount-master form first and falls back to a plain one. A plain
shell is enough: nothing this app runs needs a global mount namespace — the module writes to
its own directory under `/data/adb` and the helper takes the xtables lock itself. `-M` was a
convenience, never a requirement. `RootShell.rootManager()` reports which manager answered
(Magisk / KernelSU / APatch / unknown) for the log and for the setup screen.

# Fox V2Ray v6.3.5 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## The drawer frosts the page behind it

Opening the left menu left the page fully readable through the scrim, so the menu and the
page competed for attention. The scrim now blurs what stays visible behind it
(`blur(16px) saturate(1.2)` over a slightly lighter dim), and engines without
backdrop-filter fall back to a heavier dim instead. The drawer itself is unchanged: solid
surface, above the bar.

## The docked engine buttons can no longer end up off-screen

Away from the home page the start/stop pair docks onto the status line, positioned from
`--wcol`, a width measured once per layout. When that measurement went stale (late fonts,
a language switch, a text-zoom change) the pair kept the old number and could hang past
the edge of the screen. A live guard now reads the docked pair back after every settle
(page swap, re-measure, resize) and repairs what it finds: overflow past the right edge
pulls the pair inward, and an oversized width — the pair is right-anchored, so it walks
off the LEFT of the screen — is shrunk until both edges are inside and the status text is
clear. Verified at a 360 px viewport with a deliberately stale 600 px measurement: the
pair came back inside on the first guard pass.

## Node rows: one overflow button instead of three

The edit / share / delete trio on every node card is now a single ⋮ button at the row's
right edge; latency keeps its place immediately to the left of it. The three actions live
in a small menu anchored to the button (groups get no share; group and chain nodes open
their own editors). The button stops propagation, because the document-level menu closer
would otherwise close the menu in the same tick it opens.

## Menus are as wide as their longest label

`.dash-more-menu` was a fixed 280–300 px for every language. It is now `max-content`
(clamped to the viewport), so the subscription menu reads as a compact column instead of a
half-empty panel, and the per-node menu matches it. The destructive item is red at rest in
both menus, not only on hover.

## The wallpaper can show sharp: Clear wallpaper

The frosted look came from `backdrop-filter` on the bar, cards, popups and toasts, plus
the dim wash over the picture. A new switch in App settings → Background image —
**Clear wallpaper** (`bgPure`) — turns all of that off: no blur anywhere (the drawer
scrim keeps its own, that one is wanted), the dim layer drops back to grain only, and the
surface alphas rise to 0.94/0.92 so text still sits on something readable. The pref is
part of the app settings payload and applies before first paint like the rest of the
appearance set.

## Picking a node asks in a small card

Node selection (plain-node warning, ordinary switch, direct route, end-external-session
before a switch) used the full-screen confirm modal — a dimmed, blurred page for a
yes/no. These now use `showMiniConfirm`: a small card above the bottom bar, no page dim,
outside tap or Esc cancels, the same Promise contract as `showConfirm`. Destructive
flows (deleting a node or subscription) keep the full dialog.

Verified in Chromium against the packaged assets in both layouts: the docked pair stays
inside the viewport with a stale measurement at 360 px, the node menu opens and stays open
with three items and a red delete, both menus measure at their label width, the scrim
blurs, the clear-wallpaper toggle switches the header's computed backdrop-filter to none,
and the mini confirm resolves true on OK and false on outside tap with no overlay in
between. i18n parity holds at five languages.

# Fox V2Ray v6.3.4 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## Icons are visible again: drawn as inline SVG, not masks

Every icon in the NekoBox layout came out as an empty box. The glyphs were black-path SVG
files fetched over the network and painted through a CSS `mask`. In a desktop browser that
works; in an Android WebView it paints nothing at all. The reason is `mask-mode`: for an
image mask it resolves to luminance, and a black area has zero luminance, so the mask is
fully transparent everywhere the glyph is — the shape cuts itself out of existence while
its box still takes up space.

They are now stored as raw path data (`neko/icons.js`, same Material Design glyphs, still
nothing redrawn) and rendered as inline `<svg fill="currentColor">`. The colour comes from
the inherited text colour as before, so palette, dark theme and accent keep working, and a
missing glyph can no longer happen: the data ships in the same file that draws it.

Verified in a real Chromium against the packaged assets: all 19 statically written glyphs
mount as SVG paths, computed colour `rgb(25,28,25)` on an app bar of `rgb(246,250,245)`.

## Settings pages drop the speed bar

The pages reached from the top-left menu (Settings, Network, Routing, Hosts, Excluded
apps, Access, Traffic settings, App settings, Xray log, About) are pages to read and edit,
not a live connection view. The bottom bar with the speeds and the round start button is
gone there, and the reserved body space goes with it: content starts right under the app
bar and the last row ends at the bottom edge. The dashboard and the monitor pages keep the
bar; the rate poll no longer starts while a settings page is showing.

---

# Fox V2Ray v6.3.3 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## A second interface: the NekoBox layout

App settings → Appearance → **Interface layout** now offers two complete layouts. The classic
one is unchanged and stays the default. Nothing is reimplemented: both read and write the same
profile data, the same engine controls and the same settings, so a node picked in one is picked
in the other.

| What the reference does | How this build does it |
| --- | --- |
| Subscriptions across the top for switching | A fixed strip of tabs under the app bar, one per category, plus the built-in Direct Routing entry |
| One card per node | Name, protocol, country flag, latency on the right, and edit / share / delete as the three actions |
| Engine on a bar at the bottom, one button for start and stop | A fixed connection bar: live up/down rates, the state and the node name, and a round button that starts the engine and stops it again on the second tap. Tapping the text opens the proxy-connection page |
| Menus in the top right | Search, add, and an overflow menu that acts on the open subscription. Everything else is in a drawer behind the left-hand button |

Icons are the Material Design set fetched from `cdn.jsdelivr.net/npm/@material-design-icons` and
committed under `assets/webroot/neko/` — nothing redrawn. They are drawn as CSS masks in
`currentColor`, so they follow the palette and the dark theme with no second copy per colour.

## Why it does not stutter or jump

This is the part that took the work, because the classic layout's smoothness comes from a
scroll-driven header and that mechanism does not belong on this screen.

- **Nothing listens to scroll.** The app bar, the subscription strip and the connection bar are
  `position: fixed`; the compositor holds all three. There is no per-frame main-thread work, so
  there is nothing that can lag behind the finger.
- **The header-collapse loop is switched off in this layout.** It measured and animated a header
  that is not on screen — once per scroll frame, on a list that can hold hundreds of rows.
- **No height is derived from content.** The bars are fixed pixel heights, the card row has a
  fixed `min-height`, and the rate line uses tabular figures. A latency result landing or the
  engine starting cannot move anything.
- **The list is rebuilt only when the nodes change.** A card carries a signature of its data; a
  probe result, a selection or the search box writes into one existing span or toggles one class
  and never rebuilds the rows. Re-rendering hundreds of cards from a probe callback is exactly
  what makes a list feel heavy.
- **One reflow per rebuild.** The cards are built into a `DocumentFragment` and land through a
  single `replaceChildren()`.
- **The classic list is not built at all while this layout is on.** Its section is `display:none`,
  so `renderProfiles()` would spend a full row set — flags, kebab menus, long-press sorters — on
  something invisible. It hands over to the cards instead, and builds the classic list again on
  the way back.
- **Search is debounced** at 120 ms and only toggles `hidden` on the cards already in the DOM.
- **Background is quiet.** The rate reader is one shell round trip every two seconds and only
  while this layout is on screen with the engine up; it stands down on the Traffic page, which
  polls the same counters, and stops entirely when the app is hidden.

## Other pages in this layout

Asked for during the build, and done: the engine controls moved to the bottom bar on **every**
page, and the pages' own content starts at the very top under the app bar. The dashboard carries
the subscription strip as a second fixed bar (100 px of top padding); every other page has only
the app bar (56 px), so their content really does begin at the top edge.

## Switching layouts

The choice is stored with the other appearance settings (`MVTheme`, so it survives a restart) and
applied by `theme.js` **before the first paint** — the first frame is already in the chosen
layout, there is no flash of the other one and no reload. Changing it in App settings takes
effect at once, in place.

## Notes

- `com.seleneling.proxy`, the module id `magic_v2ray` and `/data/adb/magic_v2ray` are unchanged.
- `update.json` is untouched, so this build does not reach anyone through the update channel.
- Cards keep the built-in confirmation before a node is connected and before one is deleted; the
  same two prompts the classic list uses.

---

# Fox V2Ray v6.3.2 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## Pages no longer jump when they open

Three separate things were moving a page at the moment it appeared, and they stacked.

- **The page carried the previous page's scroll position.** Switching tabs never reset the
  window, so a short page inherited a long page's offset and had it clamped away in one step,
  while a long page opened halfway down. The position is now reset between removing and adding
  `.active` — no frame is painted with the old page scrolled up but still on screen — and the
  header's scroll listener is stood down for that swap so it cannot read the position halfway
  through.
- **The page entrance animated `translateY(12px)`.** The page slid up while the sticky bar above
  it did not move, which reads as the screen lurching. The entrance is a 180 ms fade now.
- **The bar eased towards its new value after the page had already been laid out.** It now lands
  on it: `mvHeaderReset` cancels any glide still running from the page that went away and writes
  the measured value in one step. Pages that fill in after they are shown (flags, list pages) are
  covered by a resize observer on the body, so the value keeps describing the page that exists
  rather than the one that existed at switch time.

## Latency tests no longer freeze the app

The tests were saturating the bridge, not hanging.

- **Every probe is a root shell round trip, and a whole-category run issued hundreds at once.**
  `PROBE_EXEC_CONCURRENCY` (2) gates DNS lookups, TCPing, quicping, the observatory probe and the
  throwaway xray start/stop. `RootShell.MAX_SHELLS` went from 3 to 5, so a batch always leaves
  shells free for the status badge, the traffic counters and the latency tick.
- **Concurrency lowered where it was costing more than it bought.** `NODE_TEST_CONCURRENCY` 10 → 4,
  `TCPING_CONCURRENCY` 20 → 4 (it was twice the real-delay value), `UDP_PROBE_CONCURRENCY` 4 → 2
  (each of those is a full xray process).
- **Every recurring read has a deadline and a re-entrancy guard.** `ksu.exec` now accepts
  `options.timeoutMs`; the bridge caps the script and drops the shell that outlived it instead of
  returning it to the pool. Status badge, latency tick, log tail and both traffic reads skip a tick
  while their previous one is still out, and each has a watchdog that releases the flag if a
  callback never arrives.
- **Probes report again.** The merged v7.1 code called a bare `log(...)` that does not exist in this
  tree, so the first log line any probe reached threw and the node stayed on `...` for good. The
  buffer is now passed in (`opts.log`), with a no-op sink for single-node tests.

## Build

Same chain as v6.3.1: Actions with the release keystore, four ABI APKs, universal APK and the
flashable universal zip.

# Fox V2Ray v6.3.1 Release Notes

A test build. Only the third number moves, and nothing here is pushed through the update
channel — `update.json` still points at v6.3.0.

## Reorder needs a one-second hold, and it no longer turns into a scroll

The hold was two seconds and allowed the finger 6 px. On a phone both are wrong at once: a finger
being held still drifts further than 6 px over two seconds, and the WebView hands a scroll a
`pointercancel` the moment the finger passes its own slop (~8 px), so the timer was destroyed before
it could fire and the list scrolled instead. Measured on the category list, that was most attempts.

- **The hold is one second** (`SORT_HOLD_MS`) and the wander budget is 16 px (~4 mm): enough for the
  tremor of a held finger, small enough that a swipe of intent leaves it inside the first frame.
- **The hold is measured from touch events, not pointer events.** A scroll the browser claims
  mid-gesture cancels the pointer stream even though the finger is still down; `touchmove` keeps
  arriving, so the timer, the position and the release are all tracked there.
- **Picking a row up now stops the scroll that had already started**, through the non-passive
  `touchmove` guard that has to be installed before the finger goes down (one listener per list,
  idle unless a drag is live, so no scroller leaves the compositor's fast path).
- **The row shows the press** — a `hold-pending` fill from `touchstart` to pick-up, instead of the
  row looking dead until the buzz at one second.

## Upstream v7.1

Synced from **Magic V2Ray v7.1** (`vincentng295/Magic_V2Ray`, 111 commits since the v7.0 port), with
this fork's modifications kept wherever the two disagreed — package id `com.seleneling.proxy`, module
id `magic_v2ray`, the bottom navigation, the Fox V2Ray naming and icons, the pre-release version
scheme, compileSdk 35 / targetSdk 34, and the vendored-toolchain build.

Brought in:

- **bpf2socks root engine** (`native/jni/service/bpf.c`, `module/bin/<abi>/bpf2socks`). The source is
  vendored at `native/bpf2socks` (Asterisk4Magisk, GPL-3.0) and cross-compiled per ABI by `build.sh`
  with the NDK, including the tc eBPF object; `./build.sh --update-bpf` forces a rebuild. The cgroup
  hooks, the fake-ICMP rules, the IPv6 token prefix route and their uninstall cleanup ship with it.
  It stays off unless it is chosen as the root engine.
- **System DNS over the helper** (`sysdns.c`, `SystemDnsMain`, `SystemDnsServer`), pinned-DNS
  refresh, and DNS answers resolved as the Xray uid.
- **Latency and diagnostics** through `/api` (`LatencyProbe`, `latency.c`, `tcping.cpp`): probe hosts
  resolved through live system DNS, probes run as the Xray user, HTTP delay without the TCP
  pre-check, and probe logs per category.
- **Routing**: IPv6 token route managed with the BPF lifecycle, backup uid rule, ICMP echo handling
  for bpf2socks, ULA decoy through the interface table, in-process TUN for WireGuard.
- **Per-user app exclusions and per-user process rules** (`exclude.c`, `ipt.c`, the exclusion UI).
- **Non-root fallbacks**: remote WebUI directory fallbacks, remote node probes, geo install over the
  remote panel.
- **Desktop client** (`desktop/`, Windows Go + WebView2 + NSIS) as source. It is not built by this
  repository's release workflow.

Not taken: the upstream CI build/windows/release jobs (this fork releases through
`.github/workflows/release.yml` with its own keystore secrets); `ci.yml` keeps only the checks —
shell parse, native host compile, Web UI syntax + i18n + injection guards, python tests, packaging
manifest. `core/xray-core` was already vendored here, so no submodule is fetched at build time.

# Fox V2Ray v6.3.0 Release Notes

This is the first **formal** release under the new name. The app, the module and the repository are
now **Fox V2Ray** (`ling552/Fox-V2Ray`); the original project, its copyright notices and the GPL-3.0
licence are unchanged and still credited at the bottom of the README.

## What changed

- **Name and identity.** App label, window title, notification names, welcome/setup screens, module
  name, README and docs all say Fox V2Ray. Every link points at `github.com/ling552/Fox-V2Ray`.
- **App icon is 图一.** Legacy, round and adaptive icons (background/foreground/monochrome layers) are
  generated from the supplied illustration.
- **Quick Settings icon is 图二.** The Control Center tile now uses the supplied line drawing as its
  alpha mask; the same drawing is used for the Android 13+ themed (monochrome) icon.
- **File names.** Release assets are `fox_v2ray-<version>-<abi>.apk` and
  `fox_v2ray-<version>-universal.zip`. `update.json` points at v6.3.0.

## What deliberately did not change

The package id `com.seleneling.proxy`, the Magisk module id `magic_v2ray` and the data directory
`/data/adb/magic_v2ray` stay as they are: changing them would install a second app, orphan every
profile and leave the old module running beside the new one. They are internal identities, not the
product name; upgrading from 6.2.x keeps all settings and nodes.

# Fox V2Ray v6.2.11 Release Notes

## Why switching still did nothing after v6.2.10

The config file name was only half of it. **The native daemon is a separate process**, and a module
flash replaces its binary on disk without touching the process that is running it. That daemon keeps
its old code and its old config-file name in memory, so the app happily wrote `config.v3.json` while
the live core still opened `config.v2.json`: every switch was ignored until the phone was rebooted.
If you flashed v6.2.10 and tested right away, you were still talking to the previous build.

- **Flashing now stops the running engine first.** `customize.sh` asks the old daemon to stop (and
  kills it by pid if it refuses) before the root manager swaps the files, so the new build is what
  runs next.
- **The app checks the daemon it is talking to.** 6.2.11 adds a `version` verb to the control pipe;
  before a switch or a start the app asks for it. No answer, or an older version than the module,
  means the daemon predates the flash: the app stops it, starts the binary that is on disk, and says
  so in a toast. An old module (6.2.10 or earlier) has no such verb and is left alone — it is its own
  build by definition.
- **Switching out of an app session now works.** When another app holds a temporary session, Xray
  reads the session's own config, so a node switch cannot take effect. Instead of a quiet "deferred"
  toast, the app asks whether to end the session and then switches.
- **A failed write is reported.** If the config file could not be written (no root, read-only data
  dir), the app says so with the error instead of reloading the old config and looking like nothing
  happened.

Flashing this zip is what fixes an already-stuck device; installing only the APK keeps the
compatibility mode from 6.2.10 and changes nothing about the daemon.

# Fox V2Ray v6.2.10 Release Notes

## Switching nodes works again with a 6.2.8-or-older module

- **The APK now writes the config file the on-disk core actually reads.** v6.2.9 renamed the engine
  config to `config.v3.json`, but only the v6.2.9 module's xray reads that name; an older module keeps
  reading `config.v2.json`. Installing the v6.2.9 APK without flashing the new zip therefore wrote a
  file the running service never opened, and every node switch was ignored - the engine stayed on the
  node from the old v2 config. `ensureCoreCaps()` now reads the module's `module.prop` and picks the
  path: `v6.2.9+` -> `config.v3.json`, `<=6.2.8` -> `config.v2.json`. The probe finishes before the
  first read/write.
- **The same applies to the mark scheme.** A pre-6.2.9 core has no uid bypass, so every dialing outbound
  must carry `sockopt.mark = 255`; the page puts it back only for those cores (and keeps stripping a
  leftover 255 on v3 cores). Pro-mode validation follows the same rule: mark required on old cores,
  removed on new ones.
- **External sessions follow it too.** `magicv2ray://connect` writes its override config under the same
  name the core reads, with marks added on old cores.
- **The built-in latency probes keep working on an old module.** `xhuskydg_helper runas` first appeared
  in 6.2.9; the probe script now uses it only when the module has it, runs xray directly otherwise, and
  gives probe configs `sockopt.mark = 255` on pre-6.2.9 cores so they leave through the real interface.
- **Log export picks whichever config exists** (`config.v3.json` or `config.v2.json`).

If the module is already on v6.2.9 or newer, nothing changes: the page keeps writing `config.v3.json`
without marks, and the uid bypass is used.

# Fox V2Ray v6.2.9 Release Notes

Upstream shipped v7.0 while this fork was at 6.2.8. Everything below was ported onto the fork's own
tree (package `com.seleneling.proxy`, this fork's UI, its release pipeline); nothing was merged blindly.

## Remote WebUI (upstream)

- **The control board can be served over the network.** Root mode runs the page from the native daemon
  (`native/jni/service/webui.c`); non-root runs it from a foreground service (`RemoteWebService`). Both
  serve the same assets, behind a login (user name + password), a per-session CSRF token and a lock-out
  after repeated wrong passwords. Listen address and port are set in App settings -> Expose WebUI; the
  panel's own settings page drives the same knobs through `KsuBridge`.
- **The panel can test and diagnose.** `/api/tcping`, `/api/http` and `/api/ip` run from the engine that
  owns the device: root mode starts a throw-away xray (or the helper) as xray's uid, non-root runs it as
  the app, they are killed after 40 s at the latest. Geo files can be downloaded/installed from the same
  page, and the remote session can read the log tail and the last latency sample.

## Routing: a dedicated uid instead of fwmark 255 (upstream)

- **xray now bypasses the tun by its uid `999909999`, not by `sockopt.mark`.** That uid is RETURNed at the
  head of `XRAY_MARK` (before the DNS capture) and, when an upstream interface is pinned, an
  `ip rule uidrange 999909999 lookup <table>` sends it out of that interface. `sockopt.mark = 255` is gone
  everywhere: a leftover 255 would point the socket at netId 255, which does not exist.
- **`config.v3.json` replaces `config.v2.json`.** The engine reads/writes v3; an existing v2 is carried
  over once, with its marks stripped. `service.sh` restores `config.base.json` into v3 at boot, and
  `uninstall.sh` also removes the uid rule.
- **The Hysteria2 QUIC probe follows the same rule.** `xhuskydg_helper quicping` resolves the name as root,
  switches to that uid, then does one QUIC handshake - the SO_MARK it used before no longer exists.

## Terms (upstream)

- **The app asks for acceptance before anything runs** (root check, module install, engine). The text is
  `TERM.md`; "Read full terms" opens this fork's copy. `Terms.VERSION` is bumped when the text changes.

## Not taken

- Upstream's targetSdk 36/37 and its Gradle 9.4.1 / AGP 9.2.1 jump: this fork stays on compileSdk 35 /
  targetSdk 34, Gradle 8.9 and AGP 8.5.2, which is what its release workflow builds and signs.
- Upstream's busybox-from-source change: this fork keeps fetching the static osm0sis busybox and verifying
  what it stages.

## Kept from this fork

- The AnyTLS outbound (v6.2.7), the `insecure=1` / `allowInsecure` pipeline with the post-load capability
  gate (v6.2.8), the traffic page with the "never entered the tunnel" share, the Fox V2Ray UI, icon
  set and version scheme (pre-release bumps only the third number).

# Fox V2Ray v6.2.0 Release Notes

## Look

- **The "Image overlay" slider now changes the picture.** The wallpaper scrim and the film-grain layer both painted on `body::after`, and the grain rule dimmed that pseudo-element to `opacity: .035`. The scrim inherited the dimming, so 35% reached the screen as 1.2% and 80% as 2.8%: moving the slider did nothing you could see, and a wallpaper stayed glaring while the text on it lost contrast. The scrim owns the layer outright now.
- **The app bar no longer sits off-centre on a wallpaper.** `html.has-bg header` pulled itself 16 px left with negative margins, but `header { max-width: 100% }` kept it card-wide, so the bar was dragged out of the middle — 2 px on the left, 34 px on the right — on every page as long as a wallpaper was set. That is the "drifted" layout that survived killing the app and rebooting the phone, because the wallpaper is a saved setting. Margins and width now agree, so the bleed is symmetric.

## Updates

- **Flashing the module updates the app too.** `customize.sh` ran `pm install -r` and never looked at the answer, so a refused install was indistinguishable from a successful flash, and a running app kept its old classes in memory even when the install worked. The script now stops the app first, installs with `-r -d --user 0` (data kept), falls back to `cmd package install` when `pm` refuses, reads the version code back, and says which of those happened. If the zip carries the build that is already installed, it says so instead of pretending.
- **The in-app update can download again.** The app is a proxy, and its own sockets went out directly: on a network where GitHub is blocked the browser could fetch an update the app never could, and a 67 MB APK that stalled was thrown away and started from zero. Downloads now go through the engine's loopback SOCKS inbound while it is running (direct as the second route), resume from the part file with `Range`, survive a 60 s read timeout, and keep the partial file so the next mirror continues where the last one stopped.

# Fox V2Ray v6.1.0 Release Notes

## Header

- **The buttons dock after a short swipe on a long page.** Their travel used to be tied to the whole document: on a page with an hour of content you had to scroll to the very bottom before the pair came home, which no thumb does. The dock distance now comes from the travel the bar actually makes (1.6× the height it gives up, at least 120 dp), so a short page keeps the old rule — the pair arrives exactly when the page reaches its bottom — and a long one comes home on one swipe.
- **Away from the home page the pair is already docked.** Those tabs open on their own content, and a full-width button row ate the top of it. Their position no longer depends on whether anything was scrolled, and switching back to the home page re-reads that page's own scroll position.

## Root mode

- **The module is installed by flashing it, not by the app.** In root mode the app no longer writes the module into `/data/adb/modules` itself; flashing the APK (renamed `.zip`) in Magisk, KernelSU or APatch is the one path that installs it. Everything else that needs root is unchanged: the engine, iptables, the control pipe, the boot start.
- **One service per device.** `xhuskydg_helper service` wiped its runtime directory at the top of every invocation, so a second caller unlinked the control pipe of the daemon that had just come up: the live process kept its fd, but every later `proxy_control start` opened a FIFO nobody read, and the engine stayed down however often it was asked. The daemon now takes an exclusive `flock` and a duplicate exits without touching the live runtime directory.
- **The boot start no longer waits six minutes** for `sys.boot_completed` before doing anything, and a failed start leaves a watchdog behind instead of a silent log line.

## Builds

- **Releases are built and signed by GitHub Actions.** Pushing a `v*` tag runs `.github/workflows/release.yml`: JDK 17, Gradle 8.9, Go 1.27, NDK 23.1.7779620, SDK 35, the keystore from the repository's Actions secrets. The job verifies that every APK carries the release certificate (not the debug key) and publishes the checksums with the build, so a locally built, differently signed APK cannot be mistaken for a release.

# Fox V2Ray v6.0 Release Notes

## Security

- **Xray binary verification.** The SHA-256 of each architecture's `xray` binary is now embedded in the helper. The service, `openxtun` and `vpnrun` refuse to start a binary that does not match, and the APK contents are verified at build time. A tampered or replaced core now fails closed instead of running.

## New

- **Per-user app exclusions.** The Exclude apps tab now finds apps in every Android user: work profiles, Samsung Secure Folder, Xiaomi / Redmi Dual apps and other cloned users. Each app instance is its own row (for example `com.termux` and `com.termux - Island (10)`), so you can search, filter and exclude it independently of its copies. A filter bar lets you show the owner or a single user. Exclusion rules are applied and monitored per instance, each with its own UID, and follow installs and removals as they happen.
- **Per-user process routing rules.** The `process` field of a routing rule accepts `package@user` (for example `com.termux@10`), and the process picker lists each app instance by Android user. An instance resolves to its own UID (`user × 100000 + appId`). UIDs of clone-only apps found by the exclusion picker are remembered for later.
- **Configurable DNS for outbound domains.** A new DNS setting controls how the domain of an outbound server (a node, a chain hop) is resolved, defaulting to the device's local resolver. It is used when generating configs and for system-DNS lookups, and the DNS modal is translated. The upstream queries are routed directly, by inbound tag, so they never loop through the tunnel.
- **Automatic DNS refresh on network change.** Pinned DNS and gateway addresses are re-resolved when connectivity changes, in both root and VPN modes. They are also refreshed before Xray starts (boot, tile and control-app starts). Existing pins are kept when no system resolver is available.
- **Xray restarts after network handovers**, for example Wi-Fi to mobile data, even when the DNS pins and addresses did not change. Periodic signature checks catch changes that were missed.
- **External API level 4.**
  - **Custom outbounds.** `overrides.routing.outbounds` lets an external session define its own outbounds (node URIs, `freedom://localhost` or a `chain://` of nodes) for its routing rules. They live in their own namespace, are never saved and disappear when the session ends. Server addresses and credentials stay out of the session log, and the confirmation dialog repeats the plaintext warning for each one.
  - **DNS override.** `overrides.traffic.dnsOutboundDomain` sets the DNS servers for outbound domains for the session only.
  - `getInfo` advertises the new `custom_outbounds` and `dns_outbound_domain` features.

## Improvements

- **Compatible with netd.** The proxy now uses a dedicated mark bit with masked updates and rules, so the mark bits Android's netd already sets are left intact.
- The default DNS-over-HTTPS endpoints use Cloudflare and Google hostnames instead of IP-based URLs, and both are included in the default outbound DNS domain setting.
- `dnsParallelQuery` is now disabled by default.
- DNS refresh and Xray restart events (network change, config refresh, standby, restart, failures) are written to the app log, so they can be followed from the Log tab.

---

[Click here for older release notes](https://github.com/ling552/Fox-V2Ray/releases)
