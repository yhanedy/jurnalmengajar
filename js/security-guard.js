/**
 * SMADA SECURITY GUARD v2
 * - Deteksi DevTools multi-metode (low false-positive)
 * - Overlay + auto-unlock
 * - Block right-click, copy, F12, Ctrl+Shift+I, Ctrl+U
 * - Config di atas (bisa disable untuk debugging)
 */
(function() {
    'use strict';
    const CONFIG = {
        enabled: true,
        checkInterval: 1500,
        threshold: 160,
        blockRightClick: true,
        blockCopy: true,
        blockF12: true,
        blockCtrlShiftI: true,
        blockCtrlU: true,
        redirectOnDetect: false,
        overlayMessage: 'Akses terbatas. Tutup DevTools untuk melanjutkan.'
    };

    if (!CONFIG.enabled) return;

    let isLocked = false;
    let intervalId = null;

    function isDevToolsBySize() {
        const w = window.outerWidth - window.innerWidth;
        const h = window.outerHeight - window.innerHeight;
        return w > CONFIG.threshold || h > CONFIG.threshold;
    }

    function isDevToolsByConsole() {
        let detected = false;
        const el = new Image();
        Object.defineProperty(el, 'id', {
            get() { detected = true; return 'detected'; }
        });
        console.log('%c', el);
        return detected;
    }

    function isDevToolsByTiming() {
        const start = performance.now();
        const fn = new Function('return 1+1');
        fn();
        return (performance.now() - start) > 50;
    }

    function detect() {
        return isDevToolsBySize() || isDevToolsByConsole() || isDevToolsByTiming();
    }

    function showOverlay() {
        if (document.getElementById('smada-security-overlay')) return;
        const overlay = document.createElement('div');
        overlay.id = 'smada-security-overlay';
        overlay.style.cssText = `
            position: fixed; inset: 0; z-index: 999999;
            background: rgba(15,23,42,0.97); color: #fff;
            display: flex; flex-direction: column;
            align-items: center; justify-content: center;
            font-family: system-ui, sans-serif; text-align: center;
            padding: 24px; backdrop-filter: blur(6px);
        `;
        overlay.innerHTML = `
            <div style="font-size:48px;margin-bottom:16px;">🔒</div>
            <h2 style="font-size:18px;font-weight:800;margin:0 0 8px;">Akses Terbatas</h2>
            <p style="font-size:13px;opacity:.85;max-width:420px;line-height:1.6;">
                ${CONFIG.overlayMessage}
            </p>
        `;
        document.body.appendChild(overlay);
        document.body.style.pointerEvents = 'none';
    }

    function hideOverlay() {
        const overlay = document.getElementById('smada-security-overlay');
        if (overlay) overlay.remove();
        document.body.style.pointerEvents = '';
    }

    function lockdown() {
        if (isLocked) return;
        isLocked = true;
        showOverlay();
        if (CONFIG.redirectOnDetect) {
            setTimeout(() => {
                localStorage.removeItem('smada_user');
                localStorage.removeItem('smada_token');
                window.location.replace('login.html');
            }, 2500);
        }
    }

    function unlock() {
        if (!isLocked) return;
        isLocked = false;
        hideOverlay();
    }

    function loop() {
        if (detect()) lockdown();
        else if (isLocked) unlock();
    }

    function blockEvents() {
        if (CONFIG.blockRightClick) {
            document.addEventListener('contextmenu', e => e.preventDefault());
        }
        if (CONFIG.blockCopy) {
            document.addEventListener('copy', e => e.preventDefault());
            document.addEventListener('cut', e => e.preventDefault());
            document.addEventListener('selectstart', e => {
                const t = e.target;
                if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
                e.preventDefault();
            });
        }
        document.addEventListener('keydown', e => {
            const key = e.key.toLowerCase();
            const ctrl = e.ctrlKey || e.metaKey;
            if (CONFIG.blockF12 && key === 'f12') e.preventDefault();
            if (CONFIG.blockCtrlShiftI && ctrl && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) e.preventDefault();
            if (CONFIG.blockCtrlU && ctrl && key === 'u') e.preventDefault();
        });
    }

    function start() {
        blockEvents();
        intervalId = setInterval(loop, CONFIG.checkInterval);
        setTimeout(loop, 800);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();
