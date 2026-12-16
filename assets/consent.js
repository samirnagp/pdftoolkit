/* EasyPDF consent manager. Essential storage only; optional integrations require explicit category consent. */
(function () {
  'use strict';
  if (window.EasyPDFConsent) return;
  var KEY = 'easypdf_consent_v2';
  var VERSION = 2;
  var current = { necessary: true, analytics: false, advertising: false };
  var listeners = [];
  function read() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && saved.version === VERSION && saved.categories) {
        current.analytics = saved.categories.analytics === true;
        current.advertising = saved.categories.advertising === true;
      }
    } catch (e) {}
    return current;
  }
  function save(next) {
    current = { necessary: true, analytics: next.analytics === true, advertising: next.advertising === true };
    try { localStorage.setItem(KEY, JSON.stringify({ version: VERSION, categories: current, updatedAt: new Date().toISOString() })); } catch (e) {}
    listeners.forEach(function (fn) { try { fn(current); } catch (e) {} });
    document.dispatchEvent(new CustomEvent('easypdf:consentchange', { detail: current }));
  }
  function el(tag, attrs, content) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) { if (key === 'className') node.className = attrs[key]; else node.setAttribute(key, attrs[key]); });
    if (content !== undefined) node.textContent = content;
    return node;
  }
  function openPreferences() {
    if (document.getElementById('easypdf-consent-panel')) return;
    var panel = el('section', { id: 'easypdf-consent-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'easypdf-consent-title' });
    var title = el('h2', { id: 'easypdf-consent-title' }, 'Privacy preferences');
    var intro = el('p', {}, 'Choose which optional technologies EasyPDF may use. Necessary storage keeps your choice and supports core site functions.');
    panel.appendChild(title); panel.appendChild(intro);
    var rows = [
      ['necessary', 'Necessary', 'Always active. Required for site operation and remembering your choices.', true],
      ['analytics', 'Analytics', 'Helps us understand site usage. Disabled unless you opt in.', false],
      ['advertising', 'Advertising', 'Allows advertising technologies, including Google AdSense if configured. Disabled unless you opt in.', false]
    ];
    var controls = {};
    rows.forEach(function (item) {
      var row = el('label', { className: 'easypdf-consent-row' });
      var input = el('input', { type: 'checkbox', name: item[0] });
      input.checked = item[0] === 'necessary' ? true : current[item[0]];
      input.disabled = item[3];
      controls[item[0]] = input;
      var copy = el('span');
      copy.appendChild(el('strong', {}, item[1]));
      copy.appendChild(el('small', {}, item[2]));
      row.appendChild(input); row.appendChild(copy); panel.appendChild(row);
    });
    var actions = el('div', { className: 'easypdf-consent-actions' });
    var saveBtn = el('button', { type: 'button' }, 'Save choices');
    var acceptBtn = el('button', { type: 'button' }, 'Accept all');
    var rejectBtn = el('button', { type: 'button' }, 'Reject optional');
    saveBtn.addEventListener('click', function () { save({ analytics: controls.analytics.checked, advertising: controls.advertising.checked }); panel.remove(); });
    acceptBtn.addEventListener('click', function () { save({ analytics: true, advertising: true }); panel.remove(); });
    rejectBtn.addEventListener('click', function () { save({ analytics: false, advertising: false }); panel.remove(); });
    actions.appendChild(saveBtn); actions.appendChild(acceptBtn); actions.appendChild(rejectBtn); panel.appendChild(actions);
    document.body.appendChild(panel);
    saveBtn.focus();
  }
  function showBanner() {
    if (document.getElementById('easypdf-consent-banner')) return;
    var banner = el('aside', { id: 'easypdf-consent-banner', role: 'dialog', 'aria-label': 'Cookie preferences' });
    banner.appendChild(el('p', {}, 'EasyPDF uses necessary storage for the site. With your permission, optional analytics and advertising technologies may also be used. You can change your choices at any time.'));
    var accept = el('button', { type: 'button' }, 'Accept all');
    var reject = el('button', { type: 'button' }, 'Reject optional');
    var customise = el('button', { type: 'button' }, 'Preferences');
    accept.addEventListener('click', function () { save({ analytics: true, advertising: true }); banner.remove(); });
    reject.addEventListener('click', function () { save({ analytics: false, advertising: false }); banner.remove(); });
    customise.addEventListener('click', function () { banner.remove(); openPreferences(); });
    banner.appendChild(accept); banner.appendChild(reject); banner.appendChild(customise);
    document.body.appendChild(banner);
  }
  read();
  window.EasyPDFConsent = {
    get: function () { return current; },
    hasChoice: function () { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); return !!(s && s.version === VERSION); } catch (e) { return false; } },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    openPreferences: openPreferences,
    showBanner: showBanner
  };
  function init() {
    var settings = document.getElementById('cookie-settings');
    if (settings) settings.addEventListener('click', function (event) { event.preventDefault(); openPreferences(); });
    if (!window.EasyPDFConsent.hasChoice()) showBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();