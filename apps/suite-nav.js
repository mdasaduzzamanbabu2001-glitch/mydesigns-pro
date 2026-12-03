/* Pro Tool Suite - shared top navigation bar (injected into both section UIs) */
(function () {
  'use strict';
  var script = document.currentScript;
  var active = (script && script.getAttribute('data-section')) || 'pixelcut';
  var NAV_H = 46; // keep in sync with SUITE_NAV_H in apps/*/main.js

  var css = [
    ':root{--suite-nav-h:' + NAV_H + 'px}',
    'body{box-sizing:border-box!important;padding-top:var(--suite-nav-h)!important}',
    'body.view-active{padding-top:calc(var(--suite-nav-h) + 8px)!important}',
    '#suite-nav{position:fixed;top:0;left:0;right:0;height:var(--suite-nav-h);z-index:2147483000;display:flex;align-items:center;gap:8px;padding:0 14px;box-sizing:border-box;background:linear-gradient(180deg,#0b1220,#101b31);border-bottom:1px solid rgba(148,163,184,.2);font-family:Poppins,"Segoe UI",system-ui,sans-serif;user-select:none;-webkit-user-select:none}',
    '#suite-nav .s-brand{display:flex;align-items:center;gap:9px;padding-right:14px;margin-right:6px;border-right:1px solid rgba(148,163,184,.22)}',
    '#suite-nav .s-logo{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,#3390ec,#6366f1 60%,#38bdf8);box-shadow:0 4px 12px rgba(51,144,236,.35)}',
    '#suite-nav .s-name{font-weight:700;font-size:13.5px;color:#e8eefb;letter-spacing:.2px}',
    '#suite-nav .s-name b{color:#7dd3fc;font-weight:700}',
    '#suite-nav .s-namebox{display:flex;flex-direction:column;justify-content:center;line-height:1.15}',
    '#suite-nav .s-ver{font-size:10px;font-weight:600;color:#64748b;letter-spacing:.3px}',
    '#suite-nav .s-ver:empty{display:none}',
    '#suite-nav .s-tab{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 14px;border:1px solid transparent;border-radius:10px;background:transparent;color:#94a3b8;font:600 12.5px Poppins,"Segoe UI",system-ui,sans-serif;cursor:pointer;outline:none;transition:background .15s,color .15s,border-color .15s}',
    '#suite-nav .s-tab:hover{background:rgba(148,163,184,.13);color:#e2e8f0}',
    '#suite-nav .s-tab.active{background:linear-gradient(135deg,rgba(51,144,236,.32),rgba(99,102,241,.26));border-color:rgba(125,211,252,.38);color:#fff;cursor:default}',
    '#suite-nav .s-tab.busy{opacity:.7;pointer-events:none}',
    '#suite-nav .s-tab svg{width:15px;height:15px;flex:none}',
    '#suite-nav .s-spacer{flex:1}',
    '#suite-nav .s-hint{font-size:11px;color:#64748b}'
  ].join('\n');
  var style = document.createElement('style');
  style.id = 'suite-nav-style';
  style.textContent = css;
  document.head.appendChild(style);

  var ICON_PIXELCUT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>';
  var ICON_MYDESIGN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>';
  var LOGO = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/><path d="M13 7h8M3 17h8"/></svg>';

  var nav = document.createElement('div');
  nav.id = 'suite-nav';
  nav.innerHTML =
    '<div class="s-brand"><span class="s-logo">' + LOGO + '</span><span class="s-namebox"><span class="s-name">Pro Tool <b>Suite</b></span><span class="s-ver" id="suite-ver"></span></span></div>' +
    '<button class="s-tab" data-target="pixelcut" title="Ctrl+1">' + ICON_PIXELCUT + 'Pixelcut Studio</button>' +
    '<button class="s-tab" data-target="mydesign" title="Ctrl+2">' + ICON_MYDESIGN + 'MyDesigns Studio</button>' +
    '<div class="s-spacer"></div><div class="s-hint">Ctrl+1 Pixelcut &middot; Ctrl+2 MyDesigns</div>';
  document.body.insertBefore(nav, document.body.firstChild);

  /* [SUITEVER] current version = "version" in the ROOT package.json (pushed by main.js on every page load) */
  var verEl = nav.querySelector('#suite-ver');
  function setVer(v) { if (verEl && v) verEl.textContent = 'v' + String(v).replace(/^v/i, ''); }
  setVer(window.__SUITE_VERSION__);
  window.addEventListener('suite-version', function (e) { setVer(e && e.detail); });

  var tabs = nav.querySelectorAll('.s-tab');
  Array.prototype.forEach.call(tabs, function (t) {
    if (t.getAttribute('data-target') === active) t.classList.add('active');
    t.addEventListener('click', function () { go(t.getAttribute('data-target'), t); });
  });

  function go(target, el) {
    if (target === active) return;
    if (!(window.api && window.api.switchSection)) return;
    if (!el) el = nav.querySelector('[data-target="' + target + '"]');
    if (el) { el.classList.add('busy'); setTimeout(function () { el.classList.remove('busy'); }, 4000); }
    window.api.switchSection(target);
  }
  document.addEventListener('keydown', function (e) {
    if (!e.ctrlKey || e.altKey || e.shiftKey) return;
    if (e.key === '1') { e.preventDefault(); go('pixelcut'); }
    else if (e.key === '2') { e.preventDefault(); go('mydesign'); }
  });
})();
