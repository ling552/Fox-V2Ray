// "App settings" tab: theme (system / light / dark) and primary colour (Monet / default / custom).
// The palette engine lives in theme.js; this file only wires the controls and the colour picker.
(function () {
    'use strict';
    var T = window.MVTheme;
    var $ = function (id) { return document.getElementById(id); };
    if (!T) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    function init() {
    if (!$('app-theme')) return;

    var SWATCHES = ['#006E1C', '#00796B', '#0061A4', '#3F51B5', '#6750A4', '#9C27B0',
                    '#C2185B', '#BA1A1A', '#E65100', '#F9A825', '#795548', '#607D8B'];
    var themeSel = $('app-theme'), colorSel = $('app-color');
    var hsv = { h: 140, s: 100, v: 43 };

    // ---- HSV <-> hex
    function hsvToHex(h, s, v) {
        s /= 100; v /= 100;
        var f = function (n) { var k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
        return T.rgbToHex([f(5) * 255, f(3) * 255, f(1) * 255]);
    }
    function hexToHsv(hex) {
        var c = T.hexToRgb(hex).map(function (x) { return x / 255; });
        var max = Math.max.apply(null, c), min = Math.min.apply(null, c), d = max - min, h = 0;
        if (d) {
            if (max === c[0]) h = ((c[1] - c[2]) / d) % 6;
            else if (max === c[1]) h = (c[2] - c[0]) / d + 2;
            else h = (c[0] - c[1]) / d + 4;
            h = (h * 60 + 360) % 360;
        }
        return { h: h, s: max ? d / max * 100 : 0, v: max * 100 };
    }

    // ---- main controls
    function syncColorRow() {
        var p = T.get(), custom = p.color === 'custom';
        $('app-color-current').hidden = !custom;
        $('app-color-dot').style.background = p.seed;
        $('app-color-hex').textContent = p.seed;
    }
    function syncControls() {
        var p = T.get();
        themeSel.value = p.theme;
        // Monet needs Android 12+: below that the option is greyed out (and a saved "system" shows as Default).
        var sysOk = T.systemColorSupported();
        colorSel.querySelector('option[value="system"]').disabled = !sysOk;
        colorSel.value = p.color === 'system' && !sysOk ? 'default' : p.color;
        syncColorRow();
        syncMonet();
    }
    // Settings hub: one-tap Monet switch (same stored preference as the colour select).
    function syncMonet() {
        var m = $('monet-toggle');
        if (!m) return;
        var p = T.get(), ok = T.systemColorSupported();
        m.checked = ok && p.color === 'system';
        m.disabled = !ok;
        var row = m.closest('.hub-row') || m.closest('.setting-item-row');
        if (row) row.classList.toggle('is-disabled', !ok);
        m.title = ok ? '' : 'Android 12+';
    }
    // ---- display size (DPI): applied natively (density override), so the screen is re-created after saving
    var dpiSel = $('app-dpi');
    if (dpiSel && window.ksu && typeof window.ksu.applyUiScale === 'function') {
        $('app-dpi-row').style.display = '';
        var cur = String(T.get().dpi || 100);
        if (!dpiSel.querySelector('option[value="' + cur + '"]')) {
            var o = document.createElement('option'); o.value = cur; o.textContent = cur + '%'; dpiSel.appendChild(o);
        }
        dpiSel.value = cur;
        dpiSel.addEventListener('change', function () {
            T.set({ dpi: +dpiSel.value });
            try { window.ksu.applyUiScale(); } catch (e) { /* host without applyUiScale */ }
        });
    }
    // ---- interface layout (classic / NekoBox). Applied here rather than on a
    // reload: switching sets data-layout on <html> and NekoLayout fills the
    // chrome in, so no page is rebuilt and the scroll position does not change.
    var layoutSel = $('app-layout');
    if (layoutSel) {
        layoutSel.value = T.get().layout === 'neko' ? 'neko' : 'classic';
        layoutSel.addEventListener('change', function () {
            var v = layoutSel.value === 'neko' ? 'neko' : 'classic';
            T.set({ layout: v });
            if (window.NekoLayout && typeof window.NekoLayout.applyLayout === 'function') {
                window.NekoLayout.applyLayout(v);
            }
        });
    }
    themeSel.addEventListener('change', function () { T.set({ theme: themeSel.value }); });
    colorSel.addEventListener('change', function () {
        if (colorSel.value === 'custom') openPicker();
        else { T.set({ color: colorSel.value }); syncColorRow(); syncMonet(); }
    });
    $('app-color-change').addEventListener('click', openPicker);

    // ---- picker
    function paintPicker(fromHex) {
        var hex = hsvToHex(hsv.h, hsv.s, hsv.v);
        $('cp-preview').style.background = hex;
        if (!fromHex) $('cp-hex').value = hex;
        $('cp-hue').value = hsv.h; $('cp-sat').value = hsv.s; $('cp-val').value = hsv.v;
        $('cp-sat').style.background = 'linear-gradient(to right,' + hsvToHex(hsv.h, 0, hsv.v) + ',' + hsvToHex(hsv.h, 100, hsv.v) + ')';
        $('cp-val').style.background = 'linear-gradient(to right,#000,' + hsvToHex(hsv.h, hsv.s, 100) + ')';
        document.querySelectorAll('.cp-swatch').forEach(function (b) { b.classList.toggle('selected', b.dataset.color === hex); });
    }
    function openPicker() {
        hsv = hexToHsv(T.get().seed);
        paintPicker();
        $('color-picker-modal').style.display = 'block';
    }
    function closePicker() {
        $('color-picker-modal').style.display = 'none';
        syncControls();                       // a cancelled "Choose custom color..." reverts the select
    }
    ['cp-hue', 'cp-sat', 'cp-val'].forEach(function (id) {
        $(id).addEventListener('input', function () {
            hsv = { h: +$('cp-hue').value, s: +$('cp-sat').value, v: +$('cp-val').value };
            paintPicker();
        });
    });
    $('cp-hex').addEventListener('input', function () {
        var v = this.value.trim();
        if (v[0] !== '#') v = '#' + v;
        if (/^#[0-9a-fA-F]{6}$/.test(v)) { hsv = hexToHsv(v); paintPicker(true); }
    });
    var box = $('cp-swatches');
    SWATCHES.forEach(function (hex) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'cp-swatch'; b.dataset.color = hex; b.style.background = hex;
        b.setAttribute('aria-label', hex);
        b.addEventListener('click', function () { hsv = hexToHsv(hex); paintPicker(); });
        box.appendChild(b);
    });
    $('cp-cancel').addEventListener('click', closePicker);
    $('cp-ok').addEventListener('click', function () {
        T.set({ color: 'custom', seed: hsvToHex(hsv.h, hsv.s, hsv.v) });
        $('color-picker-modal').style.display = 'none';
        syncControls();
    });

    var monet = $('monet-toggle');
    if (monet) monet.addEventListener('change', function () { T.set({ color: monet.checked ? 'system' : 'default' }); syncControls(); });
    window.setMonetColor = function (on) {
        T.set({ color: on ? 'system' : 'default' });
        syncControls();
    };

    syncControls();

    // ---- wallpaper
    var bgInput = $('app-bg-input');
    function showBgError(on) { var e = $('app-bg-error'); if (e) e.style.display = on ? '' : 'none'; }
    function syncBg() {
        var has = T.hasImage() && T.get().bg, p = T.get();
        $('app-bg-preview').hidden = !has;
        if (has) $('app-bg-preview').style.backgroundImage = 'url("' + T.getImage() + '")';
        $('app-bg-remove').hidden = !has;
        $('app-bg-theme-row').style.display = has ? '' : 'none';
        $('app-bg-dim-row').style.display = has ? '' : 'none';
        $('app-bg-theme').checked = p.bgTheme;
        $('app-bg-dim').value = p.bgDim;
        $('app-bg-pure-row').style.display = has ? '' : 'none';
        $('app-bg-pure').checked = p.bgPure;
        $('app-bg-panel-row').style.display = has ? '' : 'none';
        $('app-bg-panel').value = p.bgPanel;
        // Blur strength is not tied to a picture: the ambient mesh is behind the
        // glass cards even without one, so the slider always applies.
        $('app-bg-blur').value = p.bgBlur;
        $('app-bg-topfrost-row').style.display = has ? '' : 'none';
        $('app-bg-topfrost').checked = p.bgTopFrost;
    }
    // Dominant colour: hue histogram weighted by saturation*value; falls back to the mean colour.
    function dominantColor(ctx, w, h) {
        var d = ctx.getImageData(0, 0, w, h).data, bins = [], i, n = 24, tot = [0, 0, 0, 0];
        for (i = 0; i < n; i++) bins.push({ w: 0, r: 0, g: 0, b: 0 });
        for (i = 0; i < d.length; i += 4) {
            var r = d[i], g = d[i + 1], b = d[i + 2];
            tot[0] += r; tot[1] += g; tot[2] += b; tot[3]++;
            var hv = hexToHsv(T.rgbToHex([r, g, b]));
            var wt = (hv.s / 100) * (hv.v / 100);
            if (hv.s < 18 || hv.v < 15 || hv.v > 97) continue;
            var bin = bins[Math.floor(hv.h / (360 / n)) % n];
            bin.w += wt; bin.r += r * wt; bin.g += g * wt; bin.b += b * wt;
        }
        var best = bins.reduce(function (a, b) { return b.w > a.w ? b : a; }, bins[0]);
        if (best.w > 0) return T.rgbToHex([best.r / best.w, best.g / best.w, best.b / best.w]);
        return T.rgbToHex([tot[0] / tot[3], tot[1] / tot[3], tot[2] / tot[3]]);
    }
    function processImage(file) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
            try {
                var MAX = 1280, k = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight));
                var cv = document.createElement('canvas');
                cv.width = Math.max(1, Math.round(im.naturalWidth * k));
                cv.height = Math.max(1, Math.round(im.naturalHeight * k));
                var ctx = cv.getContext('2d');
                ctx.drawImage(im, 0, 0, cv.width, cv.height);
                var sm = document.createElement('canvas'); sm.width = 48; sm.height = 48;
                var sctx = sm.getContext('2d');
                sctx.drawImage(im, 0, 0, 48, 48);
                var seed = dominantColor(sctx, 48, 48);
                var data = cv.toDataURL('image/jpeg', 0.82);
                if (!T.setImage(data, seed)) throw new Error('store');
                showBgError(false);
            } catch (e) { showBgError(true); }
            URL.revokeObjectURL(url);
            syncBg();
        };
        im.onerror = function () { URL.revokeObjectURL(url); showBgError(true); };
        im.src = url;
    }
    $('app-bg-pick').addEventListener('click', function () { bgInput.value = ''; bgInput.click(); });
    bgInput.addEventListener('change', function () { if (bgInput.files && bgInput.files[0]) processImage(bgInput.files[0]); });
    $('app-bg-remove').addEventListener('click', function () { T.clearImage(); showBgError(false); syncBg(); });
    $('app-bg-theme').addEventListener('change', function () { T.set({ bgTheme: this.checked }); });
    $('app-bg-dim').addEventListener('input', function () { T.set({ bgDim: +this.value }); });
    $('app-bg-pure').addEventListener('change', function () {
        // Clear wallpaper is about the picture, not the interface: the wallpaper
        // layer loses its blur and wash, while the panels start at their most
        // solid (the slider's maximum) instead of dropping to see-through. The
        // slider is still there to go lower; the switch going off leaves it.
        var on = this.checked;
        T.set(on ? { bgPure: true, bgPanel: 100 } : { bgPure: false });
        $('app-bg-panel').value = T.get().bgPanel;
    });
    $('app-bg-panel').addEventListener('input', function () { T.set({ bgPanel: +this.value }); });
    $('app-bg-blur').addEventListener('input', function () { T.set({ bgBlur: +this.value }); });
    $('app-bg-topfrost').addEventListener('change', function () { T.set({ bgTopFrost: this.checked }); });
    syncBg();

    // ---- country flags: auto lookup after an import (read by main.js through localStorage)
    var af = $('app-auto-flag');
    if (af) {
        try { af.checked = localStorage.getItem('mv_auto_flag') !== '0'; } catch (e) { af.checked = true; }
        af.addEventListener('change', function () {
            try { localStorage.setItem('mv_auto_flag', af.checked ? '1' : '0'); } catch (e) { /* storage unavailable */ }
        });
    }

    // ---- notification: live tunnel speed (state lives in the host, see ProxyNotifier)
    var nt = $('app-notif-traffic'), k = window.ksu;
    if (nt && k && typeof k.setNotifTraffic === 'function' && typeof k.getNotifTraffic === 'function') {
        $('notif-box').style.display = '';
        try { nt.checked = !!k.getNotifTraffic(); } catch (e) { nt.checked = false; }
        nt.addEventListener('change', function () {
            try { k.setNotifTraffic(nt.checked); } catch (e) { /* host without the option */ }
        });
    }

    // ---- Always-on VPN (VpnService mode): the switch is Android's, this only shows its state and opens the page
    var ab = $('vpn-always-box');
    if (ab && k && typeof k.getAlwaysOnState === 'function' && typeof k.openVpnSettings === 'function'
        && typeof MV_NONROOT !== 'undefined' && MV_NONROOT) {
        ab.style.display = '';
        var paintAlwaysOn = function () {
            var st = {};
            try { st = JSON.parse(k.getAlwaysOnState()) || {}; } catch (e) { /* host without the state */ }
            $('app-always-on-status').textContent = !st.known ? t('always_on_unknown')
                : st.alwaysOn ? t(st.lockdown ? 'always_on_on_lockdown' : 'always_on_on') : t('always_on_off');
        };
        paintAlwaysOn();
        $('btn-vpn-always').addEventListener('click', function () {
            try { k.openVpnSettings(); } catch (e) { /* host without the page */ }
        });
        // back from the system settings: show what the user chose there
        document.addEventListener('visibilitychange', function () { if (!document.hidden) paintAlwaysOn(); });
        window.addEventListener('focus', paintAlwaysOn);
    }
    }
})();
