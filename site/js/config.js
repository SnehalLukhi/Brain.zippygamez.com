// Google Ad Manager IDs. On localhost the site runs in preview mode: banner boxes
// are labelled placeholders and rewarded ads are simulated.
window.BFG_CONFIG = {
    networkId: '23393188659',
    // Enter each ad unit code from Inventory > Ad units. An empty entry shows no ad.
    gamUnits: {
        rewarded: 'zippygamez.com_reward',
        interstitial: 'zippygamez.com_inter',
        anchor: 'zippygamez.com_anchor', // sticks to the bottom of the screen
        bfg_top: 'zippygamez.com_d1',
        bfg_quiz_home: 'zippygamez.com_d2',
        bfg_quiz_start: 'zippygamez.com_d2',
        bfg_result: 'zippygamez.com_d3',
        bfg_content: 'zippygamez.com_d1',
    },
    gtmId: '',          // Google Tag Manager, e.g. 'GTM-XXXXXXX'
};
