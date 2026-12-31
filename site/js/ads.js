// Ads: Google Ad Manager through Google Publisher Tag (GPT). Unit codes are in config.js.
(function () {
    const cfg = window.BFG_CONFIG || {};
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    const gamUnits = cfg.gamUnits || {};
    const live = !local;
    // A unit is a GAM code under cfg.networkId, or a full /network/unit path.
    const gamPath = function (code) { return code.startsWith('/') ? code : '/' + cfg.networkId + '/' + code; };

    function loadScript(src, attrs) {
        const s = document.createElement('script');
        s.async = true;
        s.src = src;
        Object.entries(attrs || {}).forEach(([k, v]) => s.setAttribute(k, v));
        document.head.appendChild(s);
    }

    if (cfg.gtmId) {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
        loadScript('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(cfg.gtmId));
    }

    if (live) {
        window.googletag = window.googletag || { cmd: [] }; // queues until GPT has loaded
        loadScript('https://securepubads.g.doubleclick.net/tag/js/gpt.js', { crossorigin: 'anonymous' });
    }

    // Only one rewarded ad may be loading or showing at a time. Holds the callbacks
    // of continueAfterAd() calls that arrived meanwhile.
    let waiting = null;
    const LOAD_TIMEOUT = 5000; // give up on an ad that has not started by then

    function release() {
        const queued = waiting || [];
        waiting = null;
        queued.forEach(function (fn) { fn(); });
    }

    window.bfgAdBusy = function () { return waiting !== null; };

    // Used where the next step used to open an interstitial. Ad Manager has no
    // "show now" call (GPT shows its interstitial on link clicks), so this only
    // waits for a rewarded ad that is already running.
    window.bfgInterstitial = function (name, done) {
        const next = typeof done === 'function' ? done : function () {};
        if (waiting) return waiting.push(next);
        next();
    };

    // Callbacks: viewed (the only one that may grant a reward), dismissed,
    // unavailable, and started (the ad is about to show).
    window.bfgRewarded = function (name, callbacks) {
        const handlers = callbacks || {};
        if (waiting) return handlers.unavailable?.({ breakStatus: 'busy' });
        if (live && !gamUnits.rewarded) return handlers.unavailable?.({ breakStatus: 'noUnit' });
        waiting = [];
        let settled = false;
        let timer = null;
        let cleanup = function () {}; // removes a GAM slot, also after a timeout
        const settle = function (type, info) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            cleanup();
            try {
                handlers[type]?.(info || {});
            } finally {
                release();
            }
        };
        // Preview mode: grant the reward so the whole flow can be tried.
        if (!live) {
            console.info('[ads] preview rewarded: ' + name);
            handlers.started?.();
            return setTimeout(function () { settle('viewed', { breakStatus: 'preview' }); }, 300);
        }
        timer = setTimeout(function () { settle('unavailable', { breakStatus: 'timeout' }); }, LOAD_TIMEOUT);
        gamRewarded(handlers, settle, function (keepTimer) { if (!keepTimer) clearTimeout(timer); return !settled; },
            function (fn) { cleanup = fn; });
    };

    // Ad Manager rewarded ad. stillWanted() says whether the request is still open
    // and stops the load timer unless keepTimer; onSettle() registers the cleanup.
    function gamRewarded(handlers, settle, stillWanted, onSettle) {
        window.googletag.cmd.push(function () {
            if (!stillWanted(true)) return; // timed out before GPT loaded
            const googletag = window.googletag;
            const pubads = googletag.pubads();
            let slot = null;
            let granted = false;
            const listeners = {};
            const finish = function (type, status) { settle(type, { breakStatus: status }); };
            onSettle(function () {
                Object.keys(listeners).forEach(function (name) { pubads.removeEventListener(name, listeners[name]); });
                if (slot) googletag.destroySlots([slot]);
            });
            const listen = function (name, fn) {
                listeners[name] = function (event) { if (event.slot === slot) fn(event); };
                pubads.addEventListener(name, listeners[name]);
            };
            try {
                slot = googletag.defineOutOfPageSlot(gamPath(gamUnits.rewarded), googletag.enums.OutOfPageFormat.REWARDED);
                // null: GPT does not support rewarded ads on this page or device.
                if (!slot) return finish('unavailable', 'unsupported');
                slot.addService(pubads);
                listen('rewardedSlotReady', function (event) {
                    if (!stillWanted()) return;
                    handlers.started?.();
                    event.makeRewardedVisible();
                });
                listen('rewardedSlotGranted', function () { granted = true; });
                listen('rewardedSlotClosed', function () {
                    finish(granted ? 'viewed' : 'dismissed', granted ? 'viewed' : 'dismissed');
                });
                listen('slotRenderEnded', function (event) { if (event.isEmpty) finish('unavailable', 'noFill'); });
                googletag.display(slot);
            } catch (error) {
                finish('unavailable', 'error');
            }
        });
    }

    const FIXED_SIZE = ['bfg_quiz_start', 'bfg_result']; // 300x250 only

    // Ad Manager page setup: the interstitial, anchor and banner units that have a code.
    if (live) {
        document.addEventListener('DOMContentLoaded', function () {
            window.googletag.cmd.push(function () {
                const googletag = window.googletag;
                const slots = [];
                const interstitial = gamUnits.interstitial
                    && googletag.defineOutOfPageSlot(gamPath(gamUnits.interstitial), googletag.enums.OutOfPageFormat.INTERSTITIAL);
                if (interstitial) slots.push(interstitial.addService(googletag.pubads()));
                // null where GPT does not support anchor ads on this screen.
                const anchor = gamUnits.anchor
                    && googletag.defineOutOfPageSlot(gamPath(gamUnits.anchor), googletag.enums.OutOfPageFormat.BOTTOM_ANCHOR);
                if (anchor) slots.push(anchor.addService(googletag.pubads()));
                const boxes = [];
                document.querySelectorAll('[data-bfg-ad]').forEach(function (box, index) {
                    const name = box.dataset.bfgAd;
                    if (!gamUnits[name]) return;
                    const holder = document.createElement('div');
                    holder.id = 'bfg-gam-' + index;
                    box.appendChild(holder);
                    const sizes = FIXED_SIZE.includes(name) ? [[300, 250]] : [[300, 250], [320, 100], [320, 50]];
                    googletag.defineSlot(gamPath(gamUnits[name]), sizes, holder.id)?.addService(googletag.pubads());
                    boxes.push(holder.id);
                });
                googletag.enableServices();
                slots.concat(boxes).forEach(function (slot) { googletag.display(slot); });
            });
        });
    }

    // --- Traffic rules: UTM / device, session counters, click ads ---

    // sessionStorage can be blocked; fall back to memory for this page.
    const memory = {};
    function remember(key, value) {
        memory[key] = String(value);
        try { sessionStorage.setItem(key, String(value)); } catch (error) {}
    }
    function recall(key) {
        try { return sessionStorage.getItem(key) ?? memory[key] ?? null; } catch (error) { return memory[key] ?? null; }
    }

    if (new URLSearchParams(location.search).get('utm_campaign') === 'allcountry') remember('bfg_utm', '1');
    const isUtm = recall('bfg_utm') === '1';
    // Phones and tablets count as mobile (iPadOS reports itself as a Mac).
    const isMobile = Boolean(navigator.userAgentData?.mobile)
        || /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent)
        || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    window.bfgTraffic = { isUtm: isUtm, isMobile: isMobile };

    // UTM mobile: one rewarded ad per session, 1.2s after the first page loads.
    function showInitialRewarded() {
        if (recall('bfg_initial_rewarded') === '1') return;
        window.bfgRewarded('utm_initial_reward', {
            started: function () { remember('bfg_initial_rewarded', '1'); },
        });
    }

    if (isUtm && isMobile) {
        document.addEventListener('DOMContentLoaded', function () {
            setTimeout(showInitialRewarded, 1200);
        });
    }

    // Clicks the general click handler does not count: the intro quiz and quiz
    // answers, controls that run their own ad flow, and account forms.
    const NOT_COUNTED = '#introQuestions, #answerPopup, #optionsContainer, #adTriggerModal, #startQuizBtn, #earnFreeCoinsBtn, form';

    // Which ad, if any, the nth counted click of the session gets.
    function adForClick(n) {
        if (!isMobile) return n % 5 === 0 ? 'interstitial' : null;
        if (isUtm && n <= 4) return 'rewarded';
        return 'interstitial';
    }

    function isModified(event) {
        return event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
    }

    function nextClick() {
        return (Number(recall('bfg_clicks')) || 0) + 1;
    }

    // Play Quiz navigates from its own handler, so its rewarded ad has to start
    // first (capture phase); the handler's bfgInterstitial call then waits for it.
    let quizStarting = false; // a second tap would charge the entry fee again
    window.addEventListener('pageshow', function () { quizStarting = false; });
    document.addEventListener('click', function (event) {
        if (!event.target.closest?.('#startQuizBtn')) return;
        if (quizStarting) return event.stopPropagation();
        quizStarting = true;
        const count = nextClick();
        if (window.bfgAdBusy() || adForClick(count) !== 'rewarded') return;
        remember('bfg_clicks', count);
        window.bfgRewarded('site_click_reward', {});
    }, true);

    // GPT shows its interstitial on link clicks. Before it sees a click, block the
    // links whose click these rules do not give an interstitial.
    if (live) {
        window.addEventListener('click', function (event) {
            const link = event.target.closest?.('a[href]');
            if (!link) return;
            const counted = !isModified(event) && !link.closest(NOT_COUNTED) && !window.bfgAdBusy();
            link.setAttribute('data-google-interstitial', String(counted && adForClick(nextClick()) === 'interstitial'));
        }, true);
    }

    document.addEventListener('click', function (event) {
        const target = event.target.closest?.('a[href], button');
        if (!target || event.defaultPrevented || isModified(event) || target.closest(NOT_COUNTED)) return;
        const leaves = target.tagName === 'A' && target.target !== '_blank' && !target.hasAttribute('download')
            && /^https?:$/.test(target.protocol) && !target.getAttribute('href').startsWith('#');
        const proceed = function () { if (leaves) location.assign(target.href); };
        // While an ad is loading or showing, start no other; follow links after it.
        if (window.bfgAdBusy()) {
            if (leaves) {
                event.preventDefault();
                window.bfgInterstitial('queued_link', proceed);
            }
            return;
        }

        const count = nextClick();
        const kind = adForClick(count);
        // GPT can only show an interstitial on a link that leaves the page. On any
        // other control the click is not counted, so the interstitial stays due.
        if (kind === 'interstitial' && !leaves) return;
        remember('bfg_clicks', count);
        // For an interstitial the link is followed normally so GPT can act on it.
        if (kind !== 'rewarded') return;

        // A link would unload the page under the ad, so follow it afterwards.
        if (leaves) event.preventDefault();
        window.bfgRewarded('site_click_reward', { viewed: proceed, dismissed: proceed, unavailable: proceed });
    });

    // On localhost the banner boxes are labelled placeholders.
    if (!live) {
        document.addEventListener('DOMContentLoaded', function () {
            document.querySelectorAll('[data-bfg-ad]').forEach(function (box) {
                const name = box.dataset.bfgAd;
                const hold = document.createElement('div');
                hold.textContent = name;
                hold.style.cssText = 'display:flex;margin:0 auto;align-items:center;justify-content:center;border:1px dashed #cbd5e1;font-size:12px;'
                    + (FIXED_SIZE.includes(name) ? 'height:250px;width:300px' : 'height:100px;width:94%');
                box.appendChild(hold);
            });
        });
    }
})();
