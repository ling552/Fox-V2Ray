/* ---------------------------------------------------------------- NekoBox layout
 *
 * A second interface for the same app, switched from App settings. The classic
 * layout is untouched: everything here is inert until <html data-layout="neko">.
 *
 * Shape, as asked for: subscriptions across the top for switching, one card per
 * node under them, the engine on a bar at the bottom where one button starts it
 * and the same button stops it, and the menus in the top right.
 *
 * Why it does not stutter or jump, which is the whole point of this file:
 *
 *   1. No scroll listener anywhere. The classic layout eases the header towards
 *      the scroll position, and that loop is what made pages appear to jump.
 *      Here the app bar and the connection bar are position:fixed and the
 *      subscription strip is position:sticky: the compositor holds them, the
 *      main thread does nothing per frame.
 *   2. No height is derived from content. The bars are fixed numbers, the card
 *      row has a fixed min-height, and the rate line uses tabular figures, so
 *      starting the engine or a latency result landing cannot move anything.
 *   3. The list is rebuilt only when the set of nodes actually changes. A
 *      latency result, a selection, or a filter touches one node's class or one
 *      span's textContent — never the DOM structure. Rebuilding a 500-row list
 *      on every probe callback is what makes a list feel heavy.
 *   4. One reflow per rebuild: the cards go into a DocumentFragment and land in
 *      a single replaceChildren().
 *   5. Nothing polls while the app is in the background.
 */
(function () {
    'use strict';

    var DIRECT = '\u0002direct';          // tab id of the built-in no-proxy node
    var DIRECT_KEY = '\u0002direct';      // card key of it
    var TAB_STORE = 'mv_nk_tab';          // which subscription was last open

    var S = {
        tabSig: '',        // rebuild the strip only when the subscription list changes
        listSig: '',       // rebuild the cards only when the nodes change
        cards: {},         // card key -> { card: Element, ms: Element }
        filter: '',        // search text, already lower-cased
        rateBusy: false,
        rateTimer: 0,
        ratePrev: null,
        statusTimer: 0
    };

    function d(id) { return document.getElementById(id); }
    function isNeko() { return document.documentElement.getAttribute('data-layout') === 'neko'; }
    function keyOf(cat, id) { return cat + '\u0000' + id; }

    function mk(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }

    // An icon from neko/icons.js as inline SVG. It used to be a CSS mask over a
    // fetched .svg file, which draws nothing in an Android WebView: those paths
    // are black, the mask resolves to luminance, and black has none — every
    // button came out blank. Inline SVG inherits the text colour instead.
    function icon(name) {
        var s = mk('span', 'nk-ico');
        s.appendChild(window.NKIcons.svg(name));
        s.setAttribute('aria-hidden', 'true');
        return s;
    }

    function iconButton(name, cls, label, run) {
        var b = mk('button', cls || 'nk-bar-btn');
        b.type = 'button';
        if (label) { b.setAttribute('aria-label', label); b.title = label; }
        b.appendChild(icon(name));
        b.addEventListener('click', run);
        return b;
    }

    // A modal's header buttons carry text glyphs (← ✓ ✕) that the classic layout
    // draws inside its glass circles. NekoBox draws the app bar with Material
    // icons, so here the same buttons get the matching inline SVG; switching
    // back to classic restores the glyph. The original markup is kept on the
    // element the first time it is seen, before anything else rewrites it.
    var GLYPHS = { '\u2190': 'arrow_back', '\u2713': 'check', '\u2715': 'close', '\u2716': 'close', '\u00d7': 'close' };
    function paintModalIcons() {
        if (!window.NKIcons) return;
        var btns = document.querySelectorAll('.modal-icon-btn');
        var neko = isNeko();
        for (var i = 0; i < btns.length; i++) {
            var b = btns[i];
            if (b._nkGlyph === undefined) b._nkGlyph = b.innerHTML;
            // A button that already carries an icon has no text to map any more: it is
            // recognised by the mark put on it when the icon was set.
            var name = b._nkIcon || GLYPHS[String(b.textContent || '').trim()];
            if (neko) {
                if (name && window.NKIcons.has(name) && b._nkIcon !== name) {
                    b.replaceChildren(window.NKIcons.svg(name));
                    b._nkIcon = name;
                }
            } else if (b._nkIcon) {
                b.innerHTML = b._nkGlyph;
                b._nkIcon = null;
            }
        }
    }

    // ------------------------------------------------------------------ data
    function categories() {
        if (typeof profiles !== 'object' || !profiles) return [];
        var out = Object.keys(profiles).filter(function (c) {
            var p = profiles[c];
            return (p && p.nodes && p.nodes.length > 0) || (p && p.custom) ||
                (typeof _subFetching !== 'undefined' && _subFetching.has(c));
        });
        if (typeof _subFetching !== 'undefined') {
            _subFetching.forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); });
        }
        return out;
    }

    function storedTab() {
        try { return localStorage.getItem(TAB_STORE) || ''; } catch (e) { return ''; }
    }
    function storeTab(id) {
        try { localStorage.setItem(TAB_STORE, id); } catch (e) { /* private mode */ }
    }

    function activeTab() {
        var cats = categories();
        var saved = storedTab();
        if (saved === DIRECT) return DIRECT;
        if (saved && cats.indexOf(saved) >= 0) return saved;
        return cats.length ? cats[0] : DIRECT;
    }

    function nodesOf(cat) {
        if (cat === DIRECT) return [];
        var p = profiles[cat];
        return (p && p.nodes) ? p.nodes : [];
    }

    function protoLabel(node) {
        if (typeof _isGroupNode === 'function' && _isGroupNode(node)) {
            var g = typeof _findPolicyGroup === 'function' ? _findPolicyGroup(node.id) : null;
            return g && typeof _policyGroupMeta === 'function' ? _policyGroupMeta(g) : 'GROUP';
        }
        if (node.protocol === 'chain') {
            var hops = typeof parseChainHops === 'function' ? parseChainHops(node.rawUri) : [];
            return hops.length
                ? 'CHAIN: ' + hops.map(function (h) { return String(h).split('://')[0].toUpperCase(); }).join(' \u2192 ')
                : 'CHAIN';
        }
        return String(node.protocol || '').toUpperCase();
    }

    // ------------------------------------------------------------ app bar
    function paintBar() {
        var title = d('nk-bar-title');
        if (!title) return;
        var tab = currentTabId();
        title.textContent = pageTitle(tab);
        var back = d('nk-back');
        if (back) back.hidden = (tab === 'tab-dashboard');
    }

    // Page titles reuse the keys the classic bottom navigation and the Settings
    // hub already carry, so a new page needs no new string here.
    var TAB_TITLES = {
        'tab-dashboard': 'nav_home',
        'tab-latency': 'nav_latency',
        'tab-traffic': 'nav_traffic',
        'tab-settings': 'tab_settings',
        'tab-network': 'tab_network',
        'tab-routing': 'tab_routing',
        'tab-hosts': 'tab_hosts',
        'tab-exclude': 'tab_exclude',
        'tab-access': 'tab_access',
        'tab-log': 'tab_log',
        'tab-appsettings': 'tab_appsettings',
        'tab-about': 'tab_about',
        'tab-proxyinfo': 'nav_home'
    };

    function pageTitle(id) {
        if (id === 'tab-dashboard') return 'Fox V2Ray';
        var k = TAB_TITLES[id];
        return k ? t(k) : 'Fox V2Ray';
    }

    function currentTabId() {
        var el = document.querySelector('.tab-content.active');
        return el ? el.id : 'tab-dashboard';
    }

    // ------------------------------------------------------- subscription strip
    function buildTabs(force) {
        var bar = d('neko-tabs');
        if (!bar) return;
        var cats = categories();
        var sig = [DIRECT].concat(cats).join('\u0001');
        if (!force && sig === S.tabSig) { paintTabs(); return; }
        S.tabSig = sig;

        var frag = document.createDocumentFragment();
        frag.appendChild(tabButton(DIRECT, t('builtin_direct_name')));
        for (var i = 0; i < cats.length; i++) frag.appendChild(tabButton(cats[i], cats[i]));
        bar.replaceChildren(frag);          // one reflow
        paintTabs();
    }

    function tabButton(id, label) {
        var b = mk('button', 'nk-tab', label);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.dataset.tab = id;
        b.addEventListener('click', function () {
            if (activeTab() === id && storedTab() === id) return;
            storeTab(id);
            paintTabs();
            buildList(true);
        });
        return b;
    }

    function paintTabs() {
        var bar = d('neko-tabs');
        if (!bar) return;
        var cur = activeTab();
        var nodes = bar.children;
        for (var i = 0; i < nodes.length; i++) {
            var on = nodes[i].dataset.tab === cur;
            nodes[i].classList.toggle('active', on);
            nodes[i].setAttribute('aria-selected', on ? 'true' : 'false');
            if (on) {
                nodes[i].setAttribute('aria-current', 'true');
                // Keep the active subscription visible without animating the
                // strip itself: an animated scrollIntoView here would read as a
                // jump every time a subscription is picked.
                var b = nodes[i];
                if (b.offsetLeft < bar.scrollLeft || b.offsetLeft + b.offsetWidth > bar.scrollLeft + bar.clientWidth) {
                    bar.scrollLeft = Math.max(0, b.offsetLeft - 12);
                }
            } else {
                nodes[i].removeAttribute('aria-current');
            }
        }
    }

    // -------------------------------------------------------------- node cards
    function buildList(force) {
        var list = d('neko-list');
        if (!list) return;
        var cat = activeTab();
        var nodes = nodesOf(cat);
        // A chain's line follows the hops in use, which an auto chain changes by itself.
        var sig = cat + '\u0003' + (cat === DIRECT ? 'direct' : nodes.map(function (n) {
            return n.id + '\u0004' + (n.name || '') + '\u0004' + (n.protocol || '') + '\u0004' + (n.loc || '')
                + (n.protocol === 'chain' ? '\u0004' + protoLabel(n) : '');
        }).join('\u0005'));
        if (!force && sig === S.listSig) { paintSelection(); applyFilter(); return; }
        S.listSig = sig;

        var frag = document.createDocumentFragment();
        S.cards = {};
        if (cat === DIRECT) {
            frag.appendChild(directCard());
        } else if (!nodes.length) {
            frag.appendChild(mk('div', 'nk-empty', t('nk_no_nodes')));
        } else {
            for (var i = 0; i < nodes.length; i++) frag.appendChild(nodeCard(cat, nodes[i]));
        }
        list.replaceChildren(frag);         // one reflow
        paintSelection();
        applyFilter();
    }

    function directCard() {
        var card = mk('div', 'nk-card');
        card.dataset.key = DIRECT_KEY;
        var row = mk('div', 'nk-card-row');
        var text = mk('div', 'nk-card-text');
        text.addEventListener('click', function () { selectDirectNode(); });
        var dName = t('builtin_direct_name'), dMeta = t('builtin_direct_meta');
        text.appendChild(mk('div', 'nk-name', dName));
        var sub = mk('div', 'nk-sub');
        sub.appendChild(mk('span', 'nk-proto', dMeta));
        text.appendChild(sub);
        row.appendChild(text);
        card.appendChild(row);
        card.dataset.hay = (dName + ' ' + dMeta).toLowerCase();
        S.cards[DIRECT_KEY] = { card: card, ms: null };
        return card;
    }

    function nodeCard(cat, node) {
        var key = keyOf(cat, node.id);
        var card = mk('div', 'nk-card');
        card.dataset.key = key;
        var row = mk('div', 'nk-card-row');

        if (!(typeof _isGroupNode === 'function' && _isGroupNode(node))) {
            var flag = document.createElement('img');
            flag.className = 'nk-flag';
            flag.alt = '';
            flag.loading = 'lazy';
            flag.decoding = 'async';
            flag.src = _flagSrc(node.loc);
            flag.addEventListener('error', function () {
                var fb = FLAG_DIR + FLAG_UNKNOWN + '.png';
                if (flag.src.indexOf(fb) < 0) flag.src = fb;
            }, { once: true });
            row.appendChild(flag);
        }

        var text = mk('div', 'nk-card-text');
        text.addEventListener('click', function () { selectNode(cat, node.id); });
        var cName = node.name || node.address || node.id, cProto = protoLabel(node);
        text.appendChild(mk('div', 'nk-name', cName));

        var sub = mk('div', 'nk-sub');
        sub.appendChild(mk('span', 'nk-proto', cProto));
        text.appendChild(sub);
        row.appendChild(text);
        // Search text is fixed for the life of the card; building it once here keeps
        // a keystroke down to one string test per card instead of two queries and a
        // couple of textContent reads each.
        card.dataset.hay = (cName + ' ' + cProto).toLowerCase();

        // Latency sits to the left of the overflow button, the place the inline
        // action trio used to hold; the trio itself collapsed into that button.
        var ms = mk('span', 'nk-ms');
        var side = mk('div', 'nk-card-side');
        side.appendChild(ms);
        side.appendChild(cardActions(cat, node));
        row.appendChild(side);
        card.appendChild(row);
        S.cards[key] = { card: card, ms: ms };
        restorePing(ms, cat, node.id);
        return card;
    }

    // Edit / share / delete collapsed into one overflow button anchored to the
    // row's right edge; the menu itself is the static #nk-node-menu, retargeted
    // per open. Delete stays inside the app's own confirmation, so nothing
    // happens on a stray tap.
    function cardActions(cat, node) {
        var btn = iconButton('more_vert', 'nk-act nk-kebab', t('nk_more'), function (ev) {
            // The document-level closer shuts every menu on any click; without
            // stopping propagation the menu would close in the same tick.
            ev.stopPropagation();
            openNodeMenu(cat, node, btn);
        });
        return btn;
    }

    function openNodeMenu(cat, node, anchor) {
        var menu = d('nk-node-menu');
        if (!menu || !anchor) return;
        // Second tap on the same kebab closes what the first tap opened. The
        // document-level closer never sees this click (the kebab stops it), so
        // without this the menu could only be dismissed by tapping elsewhere.
        var reopen = menu.classList.contains('show') && menu._nvAnchor === anchor && menu._node === node;
        closeAllMenus();
        if (reopen) return;
        menu._cat = cat;
        menu._node = node;
        var isGroup = !!(typeof _isGroupNode === 'function' && _isGroupNode(node));
        ['nk-nm-share', 'nk-nm-full', 'nk-nm-tcp', 'nk-nm-http', 'nk-nm-ip', 'nk-nm-flag'].forEach(function (id) {
            var el = d(id);
            if (el) el.hidden = isGroup;
        });
        showPopupMenu(menu, anchor);
        menu._nvAnchor = anchor;
    }

    function nodeMenuTarget() {
        var menu = d('nk-node-menu');
        return menu ? { cat: menu._cat, node: menu._node } : null;
    }

    function restorePing(el, cat, id) {
        if (!el || typeof _probeResults === 'undefined') return;
        var r = _probeResults.get(typeof _pingKey === 'function' ? _pingKey(cat, id) : keyOf(cat, id));
        if (!r) return;
        el.textContent = r.text;
        el.style.color = r.color;
        el.title = r.title || '';
    }

    // Called from main.js whenever a probe writes a result: one span changes
    // text, the list is not touched.
    function setPing(cat, nodeId, r) {
        var c = S.cards[keyOf(cat, nodeId)];
        if (!c || !c.ms) return;
        c.ms.textContent = r.text;
        c.ms.style.color = r.color;
        c.ms.title = r.title || '';
    }

    // activeConfig is "<category>:<nodeId>" and the card key is "<category>\0<nodeId>",
    // so the pointer is split on its FIRST colon — the same split main.js makes —
    // to compare the two. Comparing them directly never matched and no card was
    // ever shown as selected.
    function activeKey() {
        if (typeof activeConfig !== 'string' || !activeConfig) return null;
        var i = activeConfig.indexOf(':');
        if (i < 0) return null;
        return keyOf(activeConfig.slice(0, i), activeConfig.slice(i + 1));
    }

    // A country flag arrives from a lookup that runs after the card exists.
    // Repaint that one <img>; no rebuild.
    function refreshFlag(category, node) {
        var c = S.cards[keyOf(category, node.id)];
        if (!c || !c.card) return;
        var img = c.card.querySelector('img.nk-flag');
        if (img) img.src = _flagSrc(node.loc);
    }

    function paintSelection() {
        var want = activeKey();
        var all = d('neko-list');
        if (!all) return;
        var cards = all.children;
        for (var i = 0; i < cards.length; i++) {
            var k = cards[i].dataset.key;
            if (!k) continue;
            cards[i].classList.toggle('selected', k === want);
        }
    }

    function applyFilter() {
        var q = S.filter;
        var list = d('neko-list');
        if (!list) return;
        var cards = list.children;
        for (var i = 0; i < cards.length; i++) {
            var card = cards[i];
            if (!card.dataset.key) continue;
            if (!q) { if (card.hidden) card.hidden = false; continue; }
            var hay = card.dataset.hay;
            if (hay === undefined) {
                var name = card.querySelector('.nk-name');
                var proto = card.querySelector('.nk-proto');
                hay = ((name ? name.textContent : '') + ' ' + (proto ? proto.textContent : '')).toLowerCase();
                card.dataset.hay = hay;
            }
            var hide = hay.indexOf(q) < 0;
            if (card.hidden !== hide) card.hidden = hide;
        }
    }

    // ------------------------------------------------------ connection bar
    function serviceUp() {
        var b = d('service-status');
        return !!(b && b.classList.contains('active'));
    }

    function paintConn() {
        var bar = d('neko-connbar');
        if (!bar) return;
        var up = serviceUp();
        bar.classList.toggle('up', up);

        var btn = d('nk-conn-toggle');
        if (btn) {
            btn.replaceChildren(icon(up ? 'pause' : 'play_arrow'));
            var lbl = up ? t('btn_stop') : t('btn_start');
            btn.setAttribute('aria-label', lbl);
            btn.title = lbl;
        }
        var status = d('nk-conn-status');
        if (status) {
            var name = '';
            try { name = typeof getActiveNodeLabel === 'function' ? getActiveNodeLabel() : ''; } catch (e) { name = ''; }
            status.textContent = up
                ? (name ? t('nk_conn_running') + ' \u00b7 ' + name : t('nk_conn_running'))
                : t('nk_conn_stopped');
        }
        var hiddenChrome = document.documentElement.classList.contains('nk-nospeed');
        if (up && !hiddenChrome && !S.rateTimer && !document.hidden) startRates();
        if (hiddenChrome && S.rateTimer) { stopRates(); paintRates(null); }
        if (!up && S.rateTimer) { stopRates(); paintRates(null); }
    }

    function paintRates(r) {
        var u = d('nk-rate-up'), v = d('nk-rate-down');
        var f = function (n) {
            if (typeof fmtTrafficRate === 'function') return fmtTrafficRate(n);
            return (n >= 1024 ? (n / 1024).toFixed(1) + ' KB/s' : Math.round(n) + ' B/s');
        };
        if (u) u.textContent = (r && isFinite(r.up)) ? f(r.up) : '0 B/s';
        if (v) v.textContent = (r && isFinite(r.down)) ? f(r.down) : '0 B/s';
    }

    // Two seconds, and only while this layout is on screen with the engine up:
    // each sample is one shell round trip, and the point of this build is that
    // the interface stays light.
    function startRates() {
        stopRates();
        S.ratePrev = null;
        S.rateTimer = setInterval(pollRates, 2000);
        pollRates();
    }

    function stopRates() {
        if (S.rateTimer) { clearInterval(S.rateTimer); S.rateTimer = 0; }
        S.ratePrev = null;
    }

    function pollRates() {
        if (S.rateBusy || !isNeko() || document.hidden || !serviceUp()) return;
        // The Traffic page polls the same counters once a second; two readers on
        // one shell bridge for the same number is waste, so it wins there.
        if (currentTabId() === 'tab-traffic') return;
        if (typeof pollTrafficSample !== 'function') return;
        S.rateBusy = true;
        var guard = setTimeout(function () { S.rateBusy = false; }, 7000);
        var finish = function () { clearTimeout(guard); S.rateBusy = false; };
        try {
            pollTrafficSample(function (s) { finish(); applySample(s); });
        } catch (e) { finish(); }
    }

    function applySample(s) {
        if (!s || !isFinite(s.ms) || !isFinite(s.tx) || !isFinite(s.rx)) return;
        var t = s.ms / 1000;
        var prev = S.ratePrev;
        S.ratePrev = { t: t, tx: s.tx, rx: s.rx };
        if (!prev) return;
        var dt = t - prev.t;
        if (dt < 0.4 || dt > 30) return;
        if (s.tx < prev.tx || s.rx < prev.rx) return;   // counters reset = new interface
        paintRates({ up: (s.tx - prev.tx) / dt, down: (s.rx - prev.rx) / dt });
    }

    // ------------------------------------------------------------- drawer
    function openDrawer() {
        var dr = d('neko-drawer'), sc = d('neko-scrim');
        if (!dr || !sc) return;
        // The page is not repositioned and its scroll is not locked: the scrim
        // takes the touch and the drawer scrolls on its own, so opening the
        // menu cannot shift what is behind it.
        sc.classList.add('show');
        sc.style.display = 'block';
        dr.style.display = 'block';
        // One frame so the transition has a start state to move from.
        requestAnimationFrame(function () { dr.classList.add('show'); });
        paintDrawerActive();
    }

    function closeDrawer() {
        var dr = d('neko-drawer'), sc = d('neko-scrim');
        if (!dr || !sc) return;
        dr.classList.remove('show');
        sc.classList.remove('show');
        rdHideLater(dr);
        rdHideLater(sc);
    }

    function rdHideLater(el) {
        setTimeout(function () {
            if (!el.classList.contains('show')) el.style.display = 'none';
        }, 200);
    }

    function paintDrawerActive() {
        var tab = currentTabId();
        var rows = document.querySelectorAll('#neko-drawer .nk-dr-item');
        for (var i = 0; i < rows.length; i++) {
            rows[i].classList.toggle('active', rows[i].dataset.go === tab);
        }
    }

    // ------------------------------------------------------- popup menus
    function popup(menuId, anchor) {
        var menu = d(menuId);
        if (!menu || !anchor) return;
        var open = menu.classList.contains('show');
        closeAllMenus();
        if (!open) showPopupMenu(menu, anchor);
    }

    // The overflow menu acts on whichever subscription is open.
    function bindOverflow() {
        var menu = d('nk-more-menu');
        if (!menu) return;
        var cat = activeTab();
        var isDirect = (cat === DIRECT);
        var data = isDirect ? null : profiles[cat];
        var hasUrl = !!(data && data.url);
        var website = !!(data && data.website);

        setMenuVisibility(menu, {
            'nk-mm-open-site': website,
            'nk-mm-reload': hasUrl && !isDirect,
            'nk-mm-edit': !isDirect,
            'nk-mm-dedupe': !isDirect,
            'nk-mm-tcp': !isDirect,
            'nk-mm-http': !isDirect,
            'nk-mm-ip': !isDirect,
            'nk-mm-flag': !isDirect,
            'nk-mm-delete': !isDirect
        });
        menu._cat = cat;
    }

    function setMenuVisibility(menu, map) {
        Object.keys(map).forEach(function (id) {
            var el = d(id);
            if (el) el.hidden = !map[id];
        });
    }

    function menuCat() {
        var menu = d('nk-more-menu');
        return (menu && menu._cat) || activeTab();
    }

    // ---------------------------------------------------------------- wiring
    // Settings pages carry no live connection chrome: they are entered from the
    // menu in the top left and are for reading and editing. Everything else —
    // the dashboard and the monitor pages — keeps the speed line and the round
    // start button at the bottom.
    function isSettingsPage(id) {
        return typeof SETTINGS_SUBTABS !== 'undefined' && SETTINGS_SUBTABS.has(id);
    }

    function paintChrome() {
        var root = document.documentElement;
        var id = currentTabId();
        root.classList.toggle('nk-dash', id === 'tab-dashboard');
        root.classList.toggle('nk-nospeed', isSettingsPage(id));
    }

    function onTabChange() {
        if (!isNeko()) return;
        closeDrawer();
        paintBar();
        paintDrawerActive();
        paintChrome();
        if (currentTabId() === 'tab-dashboard') { buildTabs(); buildList(); }
        paintConn();
    }

    function install() {
        var root = document.documentElement;

        // --- app bar -----------------------------------------------------
        var back = d('nk-back');
        if (back) back.addEventListener('click', function () {
            // Every page here is reached from the drawer or from the dashboard, so
            // back means the dashboard: there is no Settings hub page to return to
            // and the guards on the page being left still run through switchTab.
            switchTab('tab-dashboard');
        });

        var menuBtn = d('nk-menu');
        if (menuBtn) menuBtn.addEventListener('click', openDrawer);

        var searchBtn = d('nk-search-btn');
        var search = d('neko-search');
        var searchOn = false;
        var titleEl = d('nk-bar-title');
        var searchWrap = function (on) {
            searchOn = on;
            if (!search || !searchBtn) return;
            search.hidden = !on;
            if (titleEl) titleEl.hidden = on;
            searchBtn.replaceChildren(icon(on ? 'close' : 'search'));
            searchBtn.setAttribute('aria-label', t(on ? 'btn_cancel' : 'nk_search'));
            if (on) { search.value = ''; S.filter = ''; applyFilter(); setTimeout(function () { search.focus(); }, 30); }
            else { search.value = ''; S.filter = ''; applyFilter(); }
        };
        if (searchBtn) searchBtn.addEventListener('click', function () { searchWrap(!searchOn); });
        if (search) {
            var debounce = 0;
            search.addEventListener('input', function () {
                clearTimeout(debounce);
                debounce = setTimeout(function () {
                    S.filter = String(search.value || '').trim().toLowerCase();
                    applyFilter();
                }, 120);
            });
        }

        var addBtn = d('nk-add');
        if (addBtn) addBtn.addEventListener('click', function (e) { e.stopPropagation(); popup('nk-add-menu', addBtn); });
        var moreBtn = d('nk-more');
        if (moreBtn) moreBtn.addEventListener('click', function (e) { e.stopPropagation(); bindOverflow(); popup('nk-more-menu', moreBtn); });

        // --- drawer rows --------------------------------------------------
        var rows = document.querySelectorAll('#neko-drawer .nk-dr-item');
        for (var i = 0; i < rows.length; i++) {
            (function (row) {
                row.addEventListener('click', function () {
                    var go = row.dataset.go;
                    closeDrawer();
                    if (!go) return;
                    // Sub-pages of the Settings hub open through the same switch
                    // the classic bottom navigation uses, so guards and dirty
                    // checks still apply.
                    if (typeof SETTINGS_SUBTABS !== 'undefined' && SETTINGS_SUBTABS.has(go)) openSettingsPage(go);
                    else switchTab(go);
                });
            })(rows[i]);
        }
        // --- per-node overflow menu ---------------------------------------
        var nodeMenu = d('nk-node-menu');
        if (nodeMenu) {
            var act = function (fn) {
                return function () {
                    var tgt = nodeMenuTarget();
                    closeAllMenus();
                    if (!tgt || !tgt.node) return;
                    var ev = { stopPropagation: function () {} };
                    fn(ev, tgt.cat, tgt.node);
                };
            };
            var nmEdit = d('nk-nm-edit'), nmMove = d('nk-nm-move'), nmShare = d('nk-nm-share'),
                nmFull = d('nk-nm-full'), nmTcp = d('nk-nm-tcp'), nmHttp = d('nk-nm-http'),
                nmIp = d('nk-nm-ip'), nmFlag = d('nk-nm-flag'), nmDel = d('nk-nm-delete');
            if (nmEdit) nmEdit.addEventListener('click', act(function (ev, cat, node) {
                if (typeof _isGroupNode === 'function' && _isGroupNode(node)) return openPolicyGroupModal(node.id);
                if (node.protocol === 'chain') return openProxyChainEditModal(ev, cat, node.id);
                return openEditNodeModal(ev, cat, node.id);
            }));
            if (nmMove) nmMove.addEventListener('click', act(function (ev, cat, node) {
                openMoveNodeModal(ev, cat, node.id);
            }));
            if (nmShare) nmShare.addEventListener('click', act(function (ev, cat, node) {
                copyNodePayloadUrl(ev, cat, node.id);
            }));
            if (nmFull) nmFull.addEventListener('click', act(function (ev, cat, node) {
                copyNodeFullConfig(ev, cat, node.id);
            }));
            if (nmTcp) nmTcp.addEventListener('click', act(function (ev, cat, node) {
                runNodeTest(ev, cat, node.id, 'tcp');
            }));
            if (nmHttp) nmHttp.addEventListener('click', act(function (ev, cat, node) {
                runNodeTest(ev, cat, node.id, 'http');
            }));
            if (nmIp) nmIp.addEventListener('click', act(function (ev, cat, node) {
                runNodeTest(ev, cat, node.id, 'ip');
            }));
            if (nmFlag) nmFlag.addEventListener('click', act(function (ev, cat, node) {
                runNodeFlag(ev, cat, node.id);
            }));
            if (nmDel) nmDel.addEventListener('click', act(function (ev, cat, node) {
                deleteNode(ev, cat, node.id);
            }));
        }

        var drClose = d('nk-drawer-close');
        if (drClose) drClose.addEventListener('click', closeDrawer);
        var scrim = d('neko-scrim');
        if (scrim) scrim.addEventListener('click', closeDrawer);

        // --- connection bar ----------------------------------------------
        var toggle = d('nk-conn-toggle');
        if (toggle) toggle.addEventListener('click', function () {
            toggleService(serviceUp() ? 'stop' : 'start');
            // The shell answers asynchronously; ask for the status right after so
            // the bar settles without waiting for the periodic poll.
            setTimeout(function () { if (typeof updateStatusDisplay === 'function') updateStatusDisplay(); }, 900);
            setTimeout(paintConn, 1600);
        });
        var info = d('nk-conn-info');
        if (info) info.addEventListener('click', function () {
            if (typeof openProxyInfo === 'function') openProxyInfo();
        });

        // --- overflow menu actions ---------------------------------------
        onMenu('nk-mm-open-site', function () { openProviderSite(menuCat()); });
        onMenu('nk-mm-reload', function () { reloadCategory(menuCat()); });
        onMenu('nk-mm-edit', function () { openEditSubModal(menuCat()); });
        onMenu('nk-mm-dedupe', function () { deduplicateCategory(menuCat()); });
        onMenu('nk-mm-tcp', function (e) { runCategoryTest(e, menuCat(), 'tcp'); });
        onMenu('nk-mm-http', function (e) { runCategoryTest(e, menuCat(), 'http'); });
        onMenu('nk-mm-ip', function (e) { runCategoryTest(e, menuCat(), 'ip'); });
        onMenu('nk-mm-flag', function (e) { runCategoryFlags(e, menuCat()); });
        onMenu('nk-mm-testlog', function () { openLastTestLog(); });
        onMenu('nk-mm-delete', function () { removeCategory(menuCat()); });

        // --- add menu -----------------------------------------------------
        onMenu('nk-am-import', function () { toggleImportCard(); });
        onMenu('nk-am-clip', function () { importFromClipboard(); });
        onMenu('nk-am-file', function () { importFromFile(); });
        onMenu('nk-am-cat', function () { openAddCategoryModal(); });
        onMenu('nk-am-provider', function () { openAddProviderModal(); });
        onMenu('nk-am-group', function () { openPolicyGroupModal(); });
        onMenu('nk-am-chain', function () { openProxyChainModal(); });
        ['vmess', 'vless', 'trojan', 'shadowsocks', 'wireguard', 'hysteria2', 'masque', 'socks', 'http']
            .forEach(function (p) {
                onMenu('nk-am-' + p, function () { openNewNodeModal(p); });
            });

        // --- status ------------------------------------------------------
        // The bar follows the badge the app already maintains, so there is no
        // second source of truth and no extra shell traffic when nothing changed.
        // A slow status poll keeps the bar honest when an external session starts
        // or the engine dies on its own. Four seconds, only while visible. The
        // badge refresh itself calls onStatus() the moment it lands, so the bar
        // follows the engine within a frame instead of waiting for this tick.
        S.statusTimer = setInterval(function () {
            if (!isNeko() || document.hidden) return;
            // Every one of these is a root shell round trip. The bar already
            // follows each landed status read (onStatus) and each page swap, so
            // this tick only covers the cases nothing announces: the tile or the
            // notification starting or stopping the engine while this page sits
            // still. Eight seconds is enough for that and leaves the bridge free.
            if (typeof updateStatusDisplay === 'function') updateStatusDisplay();
        }, 8000);

        document.addEventListener('visibilitychange', function () {
            if (document.hidden) { stopRates(); return; }
            if (!isNeko()) return;
            paintConn();
            if (currentTabId() === 'tab-dashboard') { buildTabs(); buildList(); }
        });

        window.addEventListener('resize', function () { if (isNeko()) paintConn(); });
        window.addEventListener('orientationchange', function () {
            setTimeout(function () { if (isNeko()) paintConn(); }, 300);
        });

        // --- first paint -------------------------------------------------
        if (window.NKIcons) window.NKIcons.mount(document);
        paintModalIcons();
        if (isNeko()) {
            paintChrome();
            paintBar();
            buildTabs(true);
            buildList(true);
            paintConn();
        }
    }

    function onMenu(id, run) {
        var el = d(id);
        if (!el) return;
        el.addEventListener('click', function (e) {
            closeAllMenus();
            run(e);
        });
    }

    // ------------------------------------------------------------------ API
    var Neko = {
        isNeko: isNeko,
        sync: function () {
            if (!isNeko()) return;
            buildTabs();
            buildList();
            paintSelection();
        },
        setPing: setPing,
        refreshFlag: refreshFlag,
        // Called by main.js once a status read has landed.
        onStatus: function () { if (isNeko()) paintConn(); },
        onTabChange: onTabChange,
        // Opening the main screen: switch to the active node's subscription and put
        // its card in the middle of the viewport (main.js calls this).
        locateActive: function () {
            if (typeof activeConfig !== 'string' || activeConfig.indexOf(':') < 0) return false;
            var cat = activeConfig.slice(0, activeConfig.indexOf(':'));
            if (categories().indexOf(cat) >= 0 && activeTab() !== cat) {
                storeTab(cat);
                paintTabs();
                buildList(true);
            }
            var el = document.querySelector('#neko-list .nk-card.selected');
            if (!el) return false;
            el.scrollIntoView({ block: 'center', behavior: 'auto' });
            return true;
        },
        openDrawer: openDrawer,
        closeDrawer: closeDrawer,
        // Switching layout at runtime: no reload, no scroll change.
        applyLayout: function (name) {
            var neko = (name === 'neko');
            document.documentElement.setAttribute('data-layout', neko ? 'neko' : 'classic');
            paintModalIcons();
            if (neko) {
                paintChrome();
                paintBar();
                buildTabs(true);
                buildList(true);
                paintConn();
            } else {
                closeDrawer();
                stopRates();
                document.documentElement.classList.remove('nk-dash');
                // The classic list was not being kept up to date while its layout
                // was off screen; build it now, before it can be seen.
                if (typeof renderProfiles === 'function') renderProfiles();
            }
        }
    };

    window.NekoLayout = Neko;

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
})();
