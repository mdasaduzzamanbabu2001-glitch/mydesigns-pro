/* Pro Tool Suite - shared top navigation bar (injected into both section UIs) */
(function () {
  'use strict';
  var script = document.currentScript;
  var active = (script && script.getAttribute('data-section')) || 'pixelcut';
  var NAV_H = 46;
  var HADITH_H = 54; // Keep the combined header height in sync with the embedded Studio web views.

  var css = [
    ':root{--suite-nav-h:' + NAV_H + 'px;--suite-header-h:' + (NAV_H + HADITH_H) + 'px}',
    'body{box-sizing:border-box!important;padding-top:var(--suite-header-h)!important}',
    'body.view-active{padding-top:calc(var(--suite-header-h) + 8px)!important}',
    '#suite-nav{position:fixed;top:0;left:0;right:0;height:var(--suite-nav-h);z-index:2147483000;display:flex;align-items:center;gap:8px;padding:0 14px;box-sizing:border-box;background:linear-gradient(180deg,#0b1220,#101b31);border-bottom:1px solid rgba(148,163,184,.2);font-family:Poppins,"Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none}',
    '#suite-hadith{position:fixed;top:var(--suite-nav-h);left:0;right:0;height:' + HADITH_H + 'px;z-index:2147482999;box-sizing:border-box;display:grid;justify-items:center;align-content:start;padding:4px 8px;pointer-events:none;text-align:center;color:#e3effb;font:13px/1.35 "Segoe UI","Nirmala UI",system-ui,sans-serif}',
    '#suite-hadith .hadith-glass{box-sizing:border-box;max-width:100%;padding:5px clamp(10px,2vw,24px);border:1px solid rgba(168,207,244,.22);border-radius:11px;background:rgba(15,29,48,.84);box-shadow:0 3px 10px rgba(0,0,0,.16);backdrop-filter:blur(14px) saturate(1.15)}',
    ':root[data-theme="day"] #suite-hadith .hadith-glass{background:rgba(241,248,255,.88);border-color:rgba(100,147,186,.3);box-shadow:0 3px 10px rgba(36,80,120,.1)}',
    '#suite-hadith .hadith-quote{font-weight:600}',
    '#suite-hadith .hadith-caption{font-size:11px;color:#acbfd3}',
    '#suite-hadith cite{color:#88c5e7;font-style:normal;white-space:nowrap}',
    ':root[data-theme="day"] #suite-hadith{color:#203f60}',
    ':root[data-theme="day"] #suite-hadith .hadith-caption{color:#425d78}',
    ':root[data-theme="day"] #suite-hadith cite{color:#23658e}',
    '#suite-nav .s-brand{display:flex;align-items:center;gap:9px;padding-right:14px;margin-right:6px;border-right:1px solid rgba(148,163,184,.22)}',
    '#suite-nav .s-logo{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,#3390ec,#6366f1 60%,#38bdf8);box-shadow:0 4px 12px rgba(51,144,236,.35)}',
    '#suite-nav .s-name{font-weight:700;font-size:13.5px;color:#e8eefb;letter-spacing:.2px}',
    '#suite-nav .s-name b{color:#7dd3fc;font-weight:700}',
    '#suite-nav .s-namebox{display:flex;flex-direction:column;justify-content:center;line-height:1.15}',
    '#suite-nav .s-ver{font-size:10px;font-weight:600;color:#64748b;letter-spacing:.3px}',
    '#suite-nav .s-ver:empty{display:none}',
    '#suite-nav .s-tab{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 14px;border:1px solid transparent;border-radius:10px;background:transparent;color:#94a3b8;font:600 12.5px Poppins,"Segoe UI",system-ui,sans-serif;cursor:pointer;outline:none;transition:background .15s,color .15s,border-color .15s}',
    '#suite-nav .s-tab.active{background:linear-gradient(135deg,rgba(51,144,236,.32),rgba(99,102,241,.26));border-color:rgba(125,211,252,.38);color:#fff;cursor:default}',
    '#suite-nav .s-tab svg{width:15px;height:15px;flex:none}',
    '#suite-nav .s-spacer{flex:1}',
    '#suite-nav .s-upd{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 12px;border:1px solid rgba(148,163,184,.25);border-radius:9px;background:rgba(148,163,184,.08);color:#94a3b8;font:600 11.5px Poppins,"Segoe UI",system-ui,sans-serif;cursor:pointer;outline:none;margin-right:10px}',
    '#suite-nav .s-upd:hover{background:rgba(125,211,252,.14);border-color:rgba(125,211,252,.4);color:#e2e8f0}',
    '#suite-nav .s-upd svg{width:14px;height:14px;flex:none}',
    '#suite-nav .s-check{margin-right:0;white-space:nowrap}',
    '#suite-nav .s-check.update-ready{background:#0c785b;color:#fff;border-color:#139077}',
    '#suite-nav .s-check.update-ready:hover:enabled{background:#08634a;color:#fff;border-color:#139077}',
    '#suite-nav .s-check:focus-visible{outline:2px solid #38bdf8;outline-offset:2px}',
    '#suite-nav .s-theme{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 9px;border:1px solid #435671;border-radius:9px;background:#1a2940;color:#e2edf9;font:600 11.5px Poppins,"Segoe UI",system-ui,sans-serif;white-space:nowrap;cursor:pointer}',
    '#suite-nav .s-theme:hover:enabled{border-color:#7dd3fc}',
    '#suite-nav .s-theme:focus-visible{outline:2px solid #38bdf8;outline-offset:2px}',
    '#suite-nav .s-theme svg{display:block;width:14px;height:14px}',
    '#suite-nav .s-theme-track{position:relative;width:25px;height:14px;background:#64748b;border-radius:999px}',
    '#suite-nav .s-theme-track::after{content:"";position:absolute;left:2px;top:2px;width:10px;height:10px;border-radius:50%;background:#fff}',
    '#suite-nav .s-theme[aria-pressed="true"] .s-theme-track{background:#1596dd}',
    '#suite-nav .s-theme[aria-pressed="true"] .s-theme-track::after{transform:translateX(11px)}',
    ':root[data-theme="day"] #suite-nav{background:linear-gradient(180deg,#fff,#eaf3fd);border-bottom-color:#c8d9ec}',
    ':root[data-theme="day"] #suite-nav .s-brand{border-right-color:#cbd9e7}',
    ':root[data-theme="day"] #suite-nav .s-name{color:#183253}',
    ':root[data-theme="day"] #suite-nav .s-name b{color:#075985}',
    ':root[data-theme="day"] #suite-nav .s-tab{color:#395475}',
    ':root[data-theme="day"] #suite-nav .s-tab.active{background:#d6eafd;border-color:#93bedf;color:#164a75}',
    ':root[data-theme="day"] #suite-nav .s-upd,:root[data-theme="day"] #suite-nav .s-theme{background:#f8fbff;border-color:#bfd2e7;color:#284766}',
    ':root[data-theme="day"] #suite-nav .s-check.update-ready{background:#daf3e8;border-color:#77be9e;color:#176349}',
    ':root[data-theme="day"] #suite-nav .s-upd:hover,:root[data-theme="day"] #suite-nav .s-theme:hover:enabled{background:#e4f1fc;border-color:#7bafdb}',
    '#suite-uph{position:fixed;left:0;right:0;bottom:0;top:var(--suite-header-h);z-index:2147482000;display:none;align-items:center;justify-content:center;background:rgba(15,23,42,.55);backdrop-filter:blur(5px);font-family:Poppins,"Segoe UI",system-ui,sans-serif}',
    '#suite-uph.open{display:flex}',
    '#suite-uph .uph-card{width:min(560px,92vw);max-height:78vh;display:flex;flex-direction:column;border-radius:18px;background:#fff;color:#0f172a;border:1px solid #dbe5f3;box-shadow:0 24px 60px rgba(15,23,42,.35);overflow:hidden}',
    '#suite-uph.dark .uph-card{background:#111a2b;color:#e8eefb;border-color:rgba(148,163,184,.2)}',
    '#suite-uph .uph-head{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid #e5edf8}',
    '#suite-uph.dark .uph-head{border-color:rgba(148,163,184,.16)}',
    '#suite-uph .uph-title{font-size:15px;font-weight:700;flex:1}',
    '#suite-uph .uph-cur{font-size:11px;font-weight:700;padding:3px 10px;border-radius:999px;background:#e0f2fe;color:#0369a1;border:1px solid #bae6fd}',
    '#suite-uph.dark .uph-cur{background:rgba(56,189,248,.14);color:#7dd3fc;border-color:rgba(56,189,248,.35)}',
    '#suite-uph .uph-x{width:30px;height:30px;border-radius:9px;border:1px solid #dbe5f3;background:transparent;color:inherit;font-size:16px;cursor:pointer}',
    '#suite-uph.dark .uph-x{border-color:rgba(148,163,184,.25)}',
    '#suite-uph .uph-list{overflow:auto;padding:12px 16px 16px;scrollbar-gutter:stable;color-scheme:light;--uph-track:#ecf3fa;--uph-thumb:#9eb7d1;--uph-thumb-hover:#7598ba}',
    '#suite-uph.dark .uph-list{color-scheme:dark;--uph-track:#111a2b;--uph-thumb:#455d78;--uph-thumb-hover:#607e9f}',
    '#suite-uph .uph-list::-webkit-scrollbar{width:10px}',
    '#suite-uph .uph-list::-webkit-scrollbar-track{background:var(--uph-track)}',
    '#suite-uph .uph-list::-webkit-scrollbar-thumb{border:2px solid var(--uph-track);border-radius:999px;background:var(--uph-thumb)}',
    '#suite-uph .uph-list::-webkit-scrollbar-thumb:hover{background:var(--uph-thumb-hover)}',
    '#suite-uph .uph-list::-webkit-scrollbar-button{display:none}',
    '#suite-uph .uph-item{padding:11px 14px;border:1px solid #e5edf8;border-radius:12px;margin-bottom:9px;background:#f8fafc}',
    '#suite-uph.dark .uph-item{background:rgba(148,163,184,.07);border-color:rgba(148,163,184,.16)}',
    '#suite-uph .uph-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '#suite-uph .uph-ver{font-size:13.5px;font-weight:700}',
    '#suite-uph .uph-tag{font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;background:#dcfce7;color:#15803d}',
    '#suite-uph .uph-tag.manual{background:#e0f2fe;color:#0369a1}',
    '#suite-uph .uph-tag.setup{background:#ede9fe;color:#6d28d9}',
    '#suite-uph.dark .uph-tag{background:rgba(34,197,94,.16);color:#86efac}',
    '#suite-uph.dark .uph-tag.manual{background:rgba(56,189,248,.16);color:#7dd3fc}',
    '#suite-uph.dark .uph-tag.setup{background:rgba(139,92,246,.2);color:#c4b5fd}',
    '#suite-uph .uph-date{margin-left:auto;font-size:11.5px;color:#64748b}',
    '#suite-uph.dark .uph-date{color:#94a3b8}',
    '#suite-uph .uph-notes{margin-top:6px;font-size:12px;color:#475569;line-height:1.45}',
    '#suite-uph.dark .uph-notes{color:#a8b5c9}',
    '#suite-uph .uph-empty{padding:30px 10px;text-align:center;font-size:13px;color:#64748b}',
    '#suite-nav .s-hint{font-size:11px;color:#64748b}',
    '#suite-nav .s-upcoming{opacity:.75;cursor:default;white-space:nowrap}#suite-nav .s-upcoming span{padding:2px 6px;border:1px solid currentColor;border-radius:999px;font-size:10px}',
    '#suite-nav .s-tab.drag-target{outline:2px solid #38bdf8;outline-offset:-2px}',
    '#suite-nav .s-brand,#suite-nav .s-logo,#suite-nav .s-theme,#suite-nav .s-upd{flex-shrink:0}',
    '#suite-nav .s-name,#suite-nav .s-tab,#suite-nav .s-upd{white-space:nowrap}',
    '#suite-nav .s-tabs{display:flex;gap:8px;align-items:center}',
    '#suite-nav .s-studio-picker{display:none}',
    '#suite-nav .s-studio-picker:focus-visible,#suite-nav .s-tab:focus-visible{outline:2px solid #38bdf8;outline-offset:2px}',
    '@media(max-width:1700px){#suite-nav .s-hint,#suite-nav .s-upcoming{display:none}}',
    '@media(max-width:1440px){#suite-nav .s-studio-picker{display:inline-flex;align-items:center;gap:8px;min-width:0;height:32px;padding:0 10px;border:1px solid #435674;border-radius:9px;background:#20324e;color:#eaf4ff;font:600 12px Poppins,"Segoe UI",system-ui,sans-serif;cursor:pointer}#suite-nav .s-studio-picker span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#suite-nav .s-studio-picker svg{width:15px;height:15px;flex:none}#suite-nav .s-tabs{display:none;position:absolute;top:calc(100% + 4px);left:12px;width:min(245px,calc(100vw - 24px));max-height:calc(100vh - 56px);overflow:auto;flex-direction:column;align-items:stretch;gap:3px;padding:6px;box-sizing:border-box;border:1px solid #405775;border-radius:12px;background:#152339;box-shadow:0 12px 26px #0005}#suite-nav .s-tabs[data-open]{display:flex}#suite-nav .s-tabs .s-tab{justify-content:flex-start}#suite-nav .s-upd{margin-right:0}}',
    ':root[data-theme="day"] #suite-nav .s-studio-picker{color:#183e63;background:#e7f2fe;border-color:#adc8e3}',
    ':root[data-theme="day"] #suite-nav .s-tabs[data-open]{background:#f7fbff;border-color:#adc8e3}',
    '#suite-nav .s-tab[data-target]:is(:hover,:focus-visible),#suite-nav .s-studio-picker:is(:hover,:focus-visible){background:rgba(56,151,238,.21);border-color:rgba(96,185,255,.53);color:#c5e8ff}',
    '#suite-nav :is(.s-tab[data-target],.s-studio-picker):is(:hover,:focus-visible) svg{color:#65c7ff;stroke:currentColor}',
    ':root[data-theme="day"] #suite-nav :is(.s-tab[data-target],.s-studio-picker):is(:hover,:focus-visible){background:#d9eeff;border-color:#82bdef;color:#174b7b}',
    ':root[data-theme="day"] #suite-nav :is(.s-tab[data-target],.s-studio-picker):is(:hover,:focus-visible) svg{color:#096bb6}',
    '@media(max-width:620px){#suite-nav{gap:5px;padding:0 8px}#suite-nav .s-brand{margin:0;padding:0;border:0}#suite-nav .s-namebox,#suite-nav .s-theme-label,#suite-nav .s-theme-track,#suite-nav .s-action-label{display:none}#suite-nav .s-upd,#suite-nav .s-theme{padding:0;width:30px;justify-content:center}#suite-hadith .hadith-caption{font-size:10px}}'
  ].join('\n');
  var style = document.createElement('style');
  style.id = 'suite-nav-style';
  style.textContent = css;
  document.head.appendChild(style);

  var ICON_PIXELCUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g data-motion="scissor-top"><circle cx="6" cy="6" r="3"/><path d="m8.12 8.12 4 4m2.35 2.36L20 20"/></g><g data-motion="scissor-bottom"><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/></g></svg>';
  var ICON_MYDESIGN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g data-motion="pen"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></g></svg>';
  var ICON_GEMINI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2c1.5 6 4 8.5 10 10-6 1.5-8.5 4-10 10C10.5 16 8 13.5 2 12c6-1.5 8.5-4 10-10Z"/></svg>';
  var ICON_UPSCALER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path data-motion="expand" d="M8 16l8-8m-6 0h6v6"/></svg>';
  var ICON_FACEBOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path data-motion="feed" d="M14 21v-8h3l.5-4H14V7c0-1 .4-2 2-2h2V2h-3c-3.5 0-5 2-5 5v2H7v4h3v8"/></svg>';
  var ICON_INSTAGRAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle data-motion="shutter" cx="12" cy="12" r="4"/><path data-motion="flash" d="M17.5 6.5h.01"/></svg>';
  var ICON_STORY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/><path data-motion="story" opacity="0" d="M6.5 18h11" pathLength="1" stroke-dasharray="1"/></svg>';
  var LOGO = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/><path d="M13 7h8M3 17h8"/></svg>';

  var HIST_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline data-motion="clock" points="12 7 12 12 15.5 14"/></svg>';

  var UPDATE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path data-motion="refresh" d="M21 4v6h-6M3 20v-6h6M20.4 9a9 9 0 0 0-15.2-3.6L3 8m18 8-2.2 2.6A9 9 0 0 1 3.6 15"/></svg>';

  var THEME_DAY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19"/></svg>';
  var THEME_NIGHT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/></svg>';

  var nav = document.createElement('div');
  nav.id = 'suite-nav';
  nav.innerHTML =
    '<div class="s-brand"><span class="s-logo">' + LOGO + '</span><span class="s-namebox"><span class="s-name">Pro Tool <b>Suite</b></span><span class="s-ver" id="suite-ver"></span></span></div>' +
    '<button class="s-studio-picker" type="button" aria-expanded="false" aria-controls="suite-studio-tabs" aria-label="Choose studio"><span>Studios</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path data-motion="picker" d="m6 9 6 6 6-6"/></svg></button>' +
    '<div class="s-tabs" id="suite-studio-tabs" role="group" aria-label="Studios">' +
    '<button class="s-tab" data-target="pixelcut" title="Ctrl+1">' + ICON_PIXELCUT + 'Pixelcut Studio</button>' +
    '<button class="s-tab" data-target="mydesign" title="Ctrl+2">' + ICON_MYDESIGN + 'MyDesigns Studio</button>' +
    '<button class="s-tab" data-target="upscaler" title="Ctrl+3">' + ICON_UPSCALER + 'Upscaler Studio</button>' +
    '<button class="s-tab" data-target="hoodie" title="Ctrl+4">' + ICON_FACEBOOK + 'FB Hoodie Studio</button>' +
    '<button class="s-tab" data-target="mockup" title="Ctrl+5">' + ICON_INSTAGRAM + 'Insta Mockup</button>' +
    '<button class="s-tab" data-target="story" title="Ctrl+6">' + ICON_STORY + 'Story Mockup</button>' +
    '<button class="s-tab s-upcoming" type="button" disabled>' + ICON_GEMINI + 'Gemini <span>Upcoming</span></button>' +
    '</div><div class="s-spacer"></div>' +
    '<button class="s-theme" type="button" aria-label="Night mode" aria-pressed="false" title="Switch Day / Night" disabled><span class="s-theme-icon" aria-hidden="true"></span><span class="s-theme-label">Day</span><span class="s-theme-track" aria-hidden="true"></span></button>' +
    '<button class="s-upd s-check" id="checkUpdateBtn" type="button" title="Check for updates" aria-label="Check for updates">' + UPDATE_ICON + '<span class="s-action-label">Update</span></button>' +
    '<button class="s-upd" id="suite-upd-btn" title="Update History" aria-label="Update History">' + HIST_ICON + '<span class="s-action-label">Update History</span></button><div class="s-hint">Ctrl+1 Pixelcut &middot; Ctrl+2 MyDesigns &middot; Ctrl+3 Upscaler</div>';
  document.body.insertBefore(nav, document.body.firstChild);

  var hadith = document.createElement('aside');
  hadith.id = 'suite-hadith';
  hadith.setAttribute('aria-label', 'Prayer reminder');
  hadith.innerHTML = '<div class="hadith-glass">' +
    '<div class="hadith-quote" lang="bn">নিশ্চয়ই, কিয়ামতের দিন সর্বপ্রথম নামাজের হিসাব নেওয়া হবে।</div>' +
    '<div class="hadith-caption"><span lang="en">On the Day of Judgment, prayer will be the first deed we are held to account for.</span>' +
    ' <span aria-hidden="true">·</span> <cite lang="bn" title="Sunan Abi Dawud 864">সুনান আবু দাউদ ৮৬৪</cite></div></div>';
  nav.after(hadith);

  var themeButton = nav.querySelector('.s-theme');
  var themeIcon = themeButton.querySelector('.s-theme-icon');
  var themeLabel = themeButton.querySelector('.s-theme-label');
  var currentTheme;
  var receivedTheme = false;

  function legacyTheme() {
    try {
      if (active === 'pixelcut') return localStorage.getItem('pixelcut_theme') === 'dark' ? 'night' : 'day';
      if (active === 'mydesign') return localStorage.getItem('mydesigns_night_mode') === 'true' ? 'night' : 'day';
      return localStorage.getItem('upscaler_night_mode') === 'false' ? 'day' : 'night';
    } catch (_) {
      return active === 'upscaler' ? 'night' : 'day';
    }
  }

  function applyTheme(theme) {
    if (theme !== 'day' && theme !== 'night') return;
    currentTheme = theme;
    var night = theme === 'night';
    document.documentElement.dataset.theme = theme;
    document.body.classList.toggle('dark-theme', night && active === 'pixelcut');
    document.body.classList.toggle('night-mode', night && active !== 'pixelcut');
    themeButton.setAttribute('aria-pressed', String(night));
    themeIcon.innerHTML = night ? THEME_NIGHT : THEME_DAY;
    themeLabel.textContent = night ? 'Night' : 'Day';
    document.getElementById('suite-uph')?.classList.toggle('dark', night);
  }

  var initialTheme = legacyTheme();
  applyTheme(initialTheme);
  var api = window.api;
  if (api?.getSuiteTheme && api.setSuiteTheme && api.onSuiteTheme) {
    api.onSuiteTheme(function (theme) {
      receivedTheme = true;
      applyTheme(theme);
    });
    api.getSuiteTheme(initialTheme).then(function (theme) {
      if (!receivedTheme) applyTheme(theme);
      themeButton.disabled = false;
    }).catch(function (error) { console.error('Could not load suite theme:', error); });

    themeButton.addEventListener('click', async function () {
      themeButton.disabled = true;
      try { await api.setSuiteTheme(currentTheme === 'night' ? 'day' : 'night'); }
      catch (error) { console.error('Could not change suite theme:', error); }
      finally { themeButton.disabled = false; }
    });
  }

  /* [SUITEVER] current version = "version" in the ROOT package.json (pushed by main.js on every page load) */
  var verEl = nav.querySelector('#suite-ver');
  function setVer(v) { if (verEl && v) verEl.textContent = 'v' + String(v).replace(/^v/i, ''); }
  setVer(window.__SUITE_VERSION__);
  window.addEventListener('suite-version', function (e) { setVer(e && e.detail); });


  /* [UPDATEHISTORY] panel: when each update was installed and from which version to which version */
  var uph = document.createElement('div');
  uph.id = 'suite-uph';
  uph.innerHTML = '<div class="uph-card"><div class="uph-head"><span class="uph-title">Update History</span><span class="uph-cur" id="uph-cur"></span><button class="uph-x" id="uph-close" title="Close">&times;</button></div><div class="uph-list" id="uph-list"></div></div>';
  document.body.appendChild(uph);
  var MODE_LABEL = { auto: 'Automatic', manual: 'Manual', setup: 'Merged setup' };
  function renderHistory() {
    var list = uph.querySelector('#uph-list');
    var items = (window.__SUITE_UPDATES__ || []).slice().reverse();
    uph.querySelector('#uph-cur').textContent = window.__SUITE_VERSION__ ? 'Current: v' + String(window.__SUITE_VERSION__).replace(/^v/i, '') : '';
    list.innerHTML = '';
    if (!items.length) {
      var empty = document.createElement('div'); empty.className = 'uph-empty';
      empty.textContent = 'No updates installed yet. Every update will be listed here.';
      list.appendChild(empty); return;
    }
    items.forEach(function (it) {
      var d = new Date(it.at);
      var row = document.createElement('div'); row.className = 'uph-item';
      var top = document.createElement('div'); top.className = 'uph-row';
      var ver = document.createElement('span'); ver.className = 'uph-ver';
      ver.textContent = (/^\d/.test(it.from) ? 'v' + it.from : it.from) + '  \u2192  v' + String(it.to).replace(/^v/i, '');
      var tag = document.createElement('span'); tag.className = 'uph-tag ' + (it.mode || 'manual');
      tag.textContent = MODE_LABEL[it.mode] || 'Update';
      var date = document.createElement('span'); date.className = 'uph-date';
      date.textContent = isNaN(d) ? '' : d.toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      top.appendChild(ver); top.appendChild(tag); top.appendChild(date); row.appendChild(top);
      if (it.notes) { var nt = document.createElement('div'); nt.className = 'uph-notes'; nt.textContent = it.notes; row.appendChild(nt); }
      list.appendChild(row);
    });
  }
  function openHistory() {
    // the website view is a native layer above the page: hide it first (click the app's own Hide Website button)
    if (document.body.classList.contains('view-active')) { var tv = document.getElementById('toggleViewBtn'); if (tv) tv.click(); }
    var dark = document.body.classList.contains('night-mode') || document.body.classList.contains('dark-theme');
    uph.classList.toggle('dark', dark);
    renderHistory();
    setTimeout(function () { uph.classList.add('open'); }, 60);
  }
  function closeHistory() { uph.classList.remove('open'); }
  nav.querySelector('#suite-upd-btn').addEventListener('click', openHistory);
  uph.querySelector('#uph-close').addEventListener('click', closeHistory);
  uph.addEventListener('click', function (e) { if (e.target === uph) closeHistory(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeHistory(); });
  window.addEventListener('suite-updates', function () { if (uph.classList.contains('open')) renderHistory(); });

  var updateButton = nav.querySelector('#checkUpdateBtn');
  var updateDialog = document.createElement('dialog');
  updateDialog.id = 'suite-update-dialog';
  updateDialog.setAttribute('aria-labelledby', 'suite-update-title');
  updateDialog.innerHTML = '<h2 id="suite-update-title">Suite Update</h2>' +
    '<p role="status"></p><p class="suite-update-notes" hidden></p>' +
    '<div class="suite-update-actions"><button type="button" data-close>Close</button>' +
    '<button type="button" data-install hidden>Update &amp; Restart</button></div>';
  document.body.appendChild(updateDialog);

  var updateStyle = document.createElement('style');
  updateStyle.textContent = `
    #suite-update-dialog { width:min(440px, calc(100vw - 56px)); box-sizing:border-box; padding:22px; border:1px solid #b8cce2; border-radius:16px; background:#fff; color:#14243a; box-shadow:0 20px 64px #02091966; }
    body:is(.night-mode,.dark-theme) #suite-update-dialog, html[data-theme="night"] #suite-update-dialog { background:#121c2b; color:#edf5ff; border-color:#324258; }
    #suite-update-dialog::backdrop { background:#060d1a99; }
    #suite-update-dialog h2 { margin:0; font-size:18px; color:inherit; }
    #suite-update-dialog p { margin:12px 0; white-space:pre-wrap; overflow-wrap:anywhere; }
    #suite-update-dialog .suite-update-notes { max-height:35vh; overflow:auto; font-size:13px; }
    #suite-update-dialog .suite-update-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:18px; }
    #suite-update-dialog button { padding:7px 12px; min-height:32px; border:1px solid #7890a755; border-radius:8px; color:inherit; background:#7890a71a; font:inherit; font-size:12px; cursor:pointer; }
    #suite-update-dialog button[data-install] { background:#0965bb; color:white; }
    #suite-update-dialog button:disabled { opacity:.6; cursor:default; }
    #suite-update-dialog [hidden] { display:none !important; }
    #checkUpdateBtn.update-ready { background:#067348; color:#fff; border-color:transparent; }
    button[data-paste-image] { display:inline-flex; align-items:center; justify-content:center; gap:7px; }
  `;
  document.head.appendChild(updateStyle);

  var updateMessage = updateDialog.querySelector('[role="status"]');
  var updateNotes = updateDialog.querySelector('.suite-update-notes');
  var installButton = updateDialog.querySelector('[data-install]');
  var closeUpdateButton = updateDialog.querySelector('[data-close]');
  var pendingUpdate;
  var installingUpdate = false;

  function showUpdateInfo(info) {
    pendingUpdate = info;
    updateButton.classList.add('update-ready');
    updateButton.querySelector('span').textContent = 'Update Available';
    if (!updateDialog.open || installingUpdate) return;
    updateMessage.textContent = 'v' + info.currentVersion + ' → v' + info.newVersion;
    updateNotes.textContent = info.notes || '';
    updateNotes.hidden = !info.notes;
    installButton.hidden = false;
  }

  updateButton.addEventListener('click', function () {
    if (document.body.classList.contains('view-active')) document.getElementById('toggleViewBtn')?.click();
    updateDialog.showModal();
    if (pendingUpdate) {
      showUpdateInfo(pendingUpdate);
    } else {
      updateMessage.textContent = 'Checking for updates…';
      window.api.checkForUpdate(true);
    }
  });
  installButton.addEventListener('click', function () {
    installingUpdate = true;
    installButton.disabled = closeUpdateButton.disabled = true;
    updateMessage.textContent = 'Downloading update…';
    window.api.startLiveUpdate();
  });
  closeUpdateButton.addEventListener('click', function () { updateDialog.close(); });
  updateDialog.addEventListener('cancel', function (event) { if (installingUpdate) event.preventDefault(); });
  window.api?.onUpdateAvailable?.(showUpdateInfo);
  window.api?.onUpdateStatus?.(function (status) {
    if (status.type === 'pending') {
      showUpdateInfo(status.info);
      return;
    }
    if (updateDialog.open) {
      if (status.type !== 'toast' || (!pendingUpdate && !installingUpdate)) {
        updateMessage.textContent = status.message;
      }
      if (status.type === 'error') {
        installingUpdate = false;
        installButton.disabled = closeUpdateButton.disabled = false;
      }
    } else if (status.type === 'toast' && !/Your app is up to date/i.test(status.message)) {
      window.dispatchEvent(new CustomEvent('suite-background-update', { detail: status.message }));
    }
  });

  function deliverClipboard(detail) {
    window.dispatchEvent(new CustomEvent('suite-image-paste', { detail: detail }));
  }

  document.addEventListener('paste', function (event) {
    if (event.target.closest?.('input:not([type="file"]), textarea, [contenteditable="true"]')) return;
    var files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    deliverClipboard({ files: files });
  });
  document.querySelector('[data-paste-image]')?.addEventListener('click', async function () {
    try {
      var bytes = await window.api.readClipboardImage();
      if (!bytes) { deliverClipboard({ error: 'Copy an image to the clipboard first.' }); return; }
      deliverClipboard({ files: [new File([bytes], 'Clipboard Image.png', { type: 'image/png' })] });
    } catch (error) {
      deliverClipboard({ error: error.message.replace(/^.*?Error: /, '') });
    }
  });

  const iconMotion = {
    'scissor-top': ['rotate(-22deg)', '12px 12px'],
    'scissor-bottom': ['rotate(22deg)', '12px 12px'],
    pen: ['rotate(-12deg) translate(1px, -1px)', '6px 6px'],
    expand: ['translate(2px, -2px)'],
    feed: ['translateY(-2px)'],
    shutter: ['scale(.48)', '12px 12px'],
    flash: [{ opacity: .15 }],
    clock: ['rotate(-40deg)', '12px 12px'],
    refresh: ['rotate(360deg)', '12px 12px'],
    picker: ['translateY(2px)']
  };
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const iconAnimations = new WeakMap();
  const runningIconAnimations = new Set();
  const hoverAnimations = new Set();
  let hoveredTarget = null;

  function stopHoverMotion() {
    hoveredTarget = null;
    for (const animation of hoverAnimations) animation.cancel();
    hoverAnimations.clear();
  }

  function animateIcon(part, frames, repeat, duration = 440) {
    iconAnimations.get(part)?.cancel();
    if (repeat) {
      // Leave the glyph at rest briefly before the next gesture.
      const end = frames[frames.length - 1];
      frames = frames.map((frame, index) => ({
        ...frame,
        offset: (frame.offset ?? index / (frames.length - 1)) * .72,
        easing: 'ease-in-out'
      }));
      frames.push({ ...end, offset: 1 });
    }
    const animation = part.animate(frames, {
      duration: repeat ? Math.round(duration / .72) : duration,
      iterations: repeat ? Infinity : 1,
      easing: repeat ? 'linear' : 'ease-in-out'
    });
    iconAnimations.set(part, animation);
    runningIconAnimations.add(animation);
    if (repeat) hoverAnimations.add(animation);
    const cleanup = () => {
      runningIconAnimations.delete(animation);
      hoverAnimations.delete(animation);
    };
    animation.onfinish = cleanup;
    animation.oncancel = cleanup;
  }

  const controlSelector = 'button, a[href], summary, [role="button"], [role="tab"]';
  const iconSelector = 'svg, [data-icon], i[class], .icon, .material-icons, .material-symbols-outlined';
  const actionMotions = [
    [/\b(theme|night|day|dark|light)\b/, 'rotate(-30deg)'],
    [/\b(refresh|reload|retry|reset)\b|check.*update/, 'rotate(360deg)', 'full'],
    [/\b(history|recent|stats)\b/, 'rotate(-32deg)'],
    [/\b(clear|delete|trash)\b/, 'rotate(-15deg) translateY(-1px)'],
    [/\b(close|remove|dismiss)\b/, 'rotate(25deg) scale(.78)'],
    [/\b(stop|pause|cancel)\b/, 'scale(.68)'],
    [/\b(save|download|export|install)\b/, 'translateY(3px)'],
    [/\b(paste|clipboard)\b/, 'translateY(2px) scale(.9)'],
    [/\b(send|forward|external|website)\b/, 'translate(3px,-2px)'],
    [/\b(preview|view|gallery|search|zoom)\b/, 'scale(1.23)'],
    [/\b(settings|tolerance|quality)\b/, 'rotate(35deg)'],
    [/\b(open|folder|output)\b/, 'perspective(24px) rotateX(-22deg) translateY(-1px)'],
    [/\b(choose|select|pick|upload|template|designs)\b/, 'translateY(-3px)'],
    [/\b(start|run|play|generate|process)\b/, 'translateX(3px)'],
    [/\b(upscale|expand|maximize)\b/, 'translate(2px,-2px) scale(1.13)'],
    [/\b(back|previous|left)\b/, 'translateX(-3px)'],
    [/\b(next|right)\b/, 'translateX(3px)'],
    [/\b(batch|stack|copy)\b/, 'translate(2px,-2px)'],
    [/\b(ai|sparkles|magic)\b/, 'rotate(22deg) scale(1.19)'],
    [/\b(failure|failed|error|warning)\b/, 'rotate(-12deg)'],
    [/\b(apply|done|complete|completed|check)\b/, 'translate(1px,-2px) scale(1.13)']
  ];

  function animateActionIcon(icon, label, repeat) {
    const rule = actionMotions.find(([pattern]) => pattern.test(label));
    const transform = rule?.[1] || 'scale(1.15)';
    // Animate the relevant mark on familiar compound glyphs when available.
    let parts = [];
    if (icon.matches('svg')) {
      if (/\b(remove|close|clear|reset)\b/.test(label)) parts = [...icon.querySelectorAll(':scope > line')];
      else if (/\bhistory\b/.test(label)) parts = [...icon.querySelectorAll(':scope > polyline')];
      else if (/\b(preview|search|zoom)\b/.test(label)) parts = [...icon.querySelectorAll(':scope > circle')];
      else if (/\b(start|run|play|generate|process)\b/.test(label)) parts = [...icon.querySelectorAll(':scope > polygon')];
      else if (/\btheme\b/.test(label)) parts = [...icon.querySelectorAll(':scope > path')];
    }
    for (const part of parts.length ? parts : [icon]) {
      const neutral = { transform: 'none', transformOrigin: 'center', transformBox: 'view-box', opacity: 1 };
      const peak = { ...neutral, transform };
      const frames = rule?.[2] === 'full' ? [neutral, peak] : [neutral, { ...peak, offset: .46 }, neutral];
      animateIcon(part, frames, repeat);
    }
  }

  function motionTarget(element) {
    return element.closest?.(controlSelector) || element.closest?.(iconSelector);
  }

  function playIconMotion(event) {
    if (reduceMotion.matches || event.pointerType === 'touch') return;
    const target = motionTarget(event.target);
    if (!target || target.matches(':disabled, [aria-disabled="true"]')) return;
    if (target.contains(event.relatedTarget)) return;

    const repeat = event.type === 'pointerover';
    if (repeat) {
      if (hoveredTarget === target) return;
      stopHoverMotion();
    } else if (hoveredTarget === target || !target.matches(':focus-visible')) {
      return;
    }

    const control = target.matches(controlSelector) ? target : null;
    const icons = control
      ? [...control.querySelectorAll(iconSelector)].filter(icon => !icon.parentElement.closest(iconSelector))
      : [target];
    const parts = control?.querySelectorAll('[data-motion]') || [];
    const textIcon = control && !control.childElementCount &&
      /^[×✕✖✗✘✚+✓✔☰←→‹›↻⟳…]$/u.test(control.textContent.trim());
    if (!icons.length && !parts.length && !textIcon) return;
    if (repeat) hoveredTarget = target;

    const label = [
      target.dataset.action, target.id, target.getAttribute('aria-label'), target.title,
      target.classList?.contains('s-theme') ? 'theme' : '', control?.textContent.trim().slice(0, 100)
    ].filter(Boolean).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase();

    for (const icon of icons) {
      if (!icon.querySelector('[data-motion]')) animateActionIcon(icon, label, repeat);
    }
    if (textIcon) {
      // Animate the glyph's color directly without wrapping or replacing its text.
      const restingColor = getComputedStyle(control).color;
      const highlight = document.documentElement.dataset.theme === 'day' ? '#096bb6' : '#65c7ff';
      animateIcon(control, [
        { color: restingColor },
        { color: highlight, offset: .46 },
        { color: restingColor }
      ], repeat);
    }
    for (const part of parts) {
      const motion = part.dataset.motion;
      const [movement, origin = '0 0'] = iconMotion[motion] || [];
      const neutral = { transform: 'none', transformOrigin: origin, opacity: 1 };
      const peak = typeof movement === 'string'
        ? { ...neutral, transform: movement }
        : { ...neutral, ...movement };
      const frames = motion === 'story' ? [
        { opacity: 0, strokeDashoffset: 1 },
        { opacity: 1, strokeDashoffset: 0, offset: .75 },
        { opacity: 0, strokeDashoffset: 0 }
      ]
        : motion === 'refresh' ? [neutral, peak]
        : [neutral, { ...peak, offset: .47 }, neutral];
      animateIcon(part, frames, repeat, motion === 'story' ? 550 : 440);
    }
  }

  document.addEventListener('pointerover', playIconMotion);
  document.addEventListener('focusin', playIconMotion);
  document.addEventListener('pointerout', event => {
    if (hoveredTarget?.contains(event.target) && !hoveredTarget.contains(event.relatedTarget)) stopHoverMotion();
  });
  document.addEventListener('pointercancel', stopHoverMotion);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopHoverMotion();
  });
  window.addEventListener('blur', stopHoverMotion);
  reduceMotion.addEventListener('change', event => {
    if (event.matches) {
      stopHoverMotion();
      runningIconAnimations.forEach(animation => animation.cancel());
    }
  });

  window.api?.onSuiteDrop?.(items => {
    const files = items.map(item => {
      const file = new File([item.bytes], item.name, { type: item.type });
      if (item.sourcePath) Object.defineProperty(file, 'path', { value: item.sourcePath });
      return file;
    });
    deliverClipboard({ files, fromStudioDrop: true });
  });

  const picker = nav.querySelector('.s-studio-picker');
  const studioTabs = nav.querySelector('#suite-studio-tabs');
  const compactLayout = matchMedia('(max-width: 1440px)');
  function setStudioPicker(open) {
    studioTabs.toggleAttribute('data-open', open);
    picker.setAttribute('aria-expanded', String(open));
  }
  picker.addEventListener('dragover', event => {
    if (event.dataTransfer?.types.includes('Files')) setStudioPicker(true);
  });
  picker.addEventListener('click', () => setStudioPicker(!studioTabs.hasAttribute('data-open')));
  document.addEventListener('pointerdown', event => {
    if (!nav.contains(event.target)) setStudioPicker(false);
  });
  compactLayout.addEventListener('change', () => setStudioPicker(false));
  nav.addEventListener('keydown', event => {
    if (event.key === 'Escape' && studioTabs.hasAttribute('data-open')) {
      setStudioPicker(false);
      picker.focus();
      event.stopPropagation();
    }
  });

  const tabs = nav.querySelectorAll('.s-tab[data-target]');
  for (const tab of tabs) {
    const target = tab.dataset.target;
    if (target === active) {
      tab.classList.add('active');
      tab.setAttribute('aria-current', 'page');
      picker.querySelector('span').textContent = tab.textContent.trim();
      picker.setAttribute('aria-label', 'Choose studio. Current studio: ' + tab.textContent.trim());
    }
    tab.addEventListener('click', () => {
      if (studioTabs.hasAttribute('data-open')) {
        setStudioPicker(false);
        picker.focus();
      }
      go(target);
    });
    if (['hoodie', 'mockup', 'story'].includes(target)) continue;
    let hover;
    let requested = false;
    const hasFiles = event => event.dataTransfer?.types.includes('Files');
    function clearHover() {
      clearTimeout(hover);
      hover = undefined;
      requested = false;
      tab.classList.remove('drag-target');
    }
    tab.addEventListener('dragover', event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      tab.classList.add('drag-target');
      if (!hover && !requested && target !== active) {
        hover = setTimeout(() => {
          hover = undefined;
          requested = true;
          go(target);
        }, 400);
      }
    });
    tab.addEventListener('dragleave', event => {
      if (!tab.contains(event.relatedTarget)) clearHover();
    });
    tab.addEventListener('drop', async event => {
      clearHover();
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      const files = Array.from(event.dataTransfer.files).filter(file => file.type.startsWith('image/'));
      if (!files.length) return;
      if (target === active) {
        deliverClipboard({ files, fromStudioDrop: true });
        return;
      }
      try {
        if (files.reduce((size, file) => size + file.size, 0) > 64 * 1024 * 1024) {
          throw new Error('Direct tab drops support up to 64 MB at a time. Hold over the tab, then drop inside the Studio.');
        }
        const items = await Promise.all(files.map(async file => ({
          name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()),
          sourcePath: file.path || window.api.getFilePath?.(file) || ''
        })));
        await window.api.sendSuiteDrop(target, items);
      } catch (error) {
        deliverClipboard({ error: error.message.replace(/^.*?Error: /, '') });
      }
    });
  }

  function go(target) {
    window.api?.switchSection?.(target);
  }
  document.addEventListener('keydown', function (e) {
    if (!e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key === '1') { e.preventDefault(); go('pixelcut'); }
    else if (e.key === '2') { e.preventDefault(); go('mydesign'); }
    else if (e.key === '3') { e.preventDefault(); go('upscaler'); }
    else if (e.key === '4') { e.preventDefault(); go('hoodie'); }
    else if (e.key === '5') { e.preventDefault(); go('mockup'); }
    else if (e.key === '6') { e.preventDefault(); go('story'); }
  });
})();
