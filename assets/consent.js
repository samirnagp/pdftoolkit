/* EasyPDF consent manager. Essential storage only; optional integrations require explicit category consent. */
(function () {
  'use strict';
  if (window.EasyPDFConsent) return;
  var KEY = 'easypdf_consent_v2';
  var GPC_NOTICE_KEY = 'easypdf_gpc_notice_dismissed_v1';

  function hasDismissedGpcNotice() {
    try { return localStorage.getItem(GPC_NOTICE_KEY) === '1'; }
    catch (e) { return false; }
  }

  function dismissGpcNotice() {
    try { localStorage.setItem(GPC_NOTICE_KEY, '1'); } catch (e) {}
  }
  var VERSION = 2;
  var current = { necessary: true, analytics: false, advertising: false };
  var listeners = [];
  var returnFocus = null;
  var modalOverlay = null;
  var backgroundStates = [];

  function gpcEnabled() {
    return typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true;
  }

  function notifyChange() {
    listeners.forEach(function (fn) {
      try { fn(Object.assign({}, current)); } catch (e) {}
    });
    document.dispatchEvent(new CustomEvent('easypdf:consentchange', {
      detail: Object.assign({}, current)
    }));
  }
  function read() {
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (
        saved &&
        saved.version === VERSION &&
        saved.categories &&
        typeof saved.categories.analytics === 'boolean' &&
        typeof saved.categories.advertising === 'boolean'
      ) {
        current.analytics = saved.categories.analytics;
        current.advertising = saved.categories.advertising;
      } else {
        current.analytics = false;
        current.advertising = false;
      }
    } catch (e) {}
    if (gpcEnabled()) {
      current.analytics = false;
      current.advertising = false;
    }
    return current;
  }
  function save(next) {
    var gpc = gpcEnabled();
    var updated = {
      necessary: true,
      analytics: !gpc && next.analytics === true,
      advertising: !gpc && next.advertising === true
    };
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: VERSION, categories: updated, updatedAt: new Date().toISOString() }));
    } catch (e) {
      return false;
    }
    current = updated;
    notifyChange();
    return true;
  }
  function showStorageError(container) {
    var message = container.querySelector('[data-consent-storage-error]');
    if (!message) {
      message = el('p', { role: 'alert', 'aria-live': 'assertive', 'data-consent-storage-error': 'true', className: 'easypdf-consent-error' },
        'Your choice could not be saved in this browser. Please enable site storage and try again.');
      container.appendChild(message);
    }
  }
  function el(tag, attrs, content) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) { if (key === 'className') node.className = attrs[key]; else node.setAttribute(key, attrs[key]); });
    if (content !== undefined) node.textContent = content;
    return node;
  }
  function focusElement(node) {
    if (!node || typeof node.focus !== 'function') return;
    try { node.focus({ preventScroll: true }); }
    catch (e) { node.focus(); }
  }

  function focusAfterBanner() {
    var target = document.querySelector('main');
    if (!target) return;
    if (target.tagName === 'MAIN' && !target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1');
    }
    focusElement(target);
  }

  function isolateBackground(overlay) {
    backgroundStates = [];
    Array.prototype.forEach.call(document.body.children, function (node) {
      if (node === overlay) return;
      backgroundStates.push({
        node: node,
        inert: node.inert,
        hadInert: node.hasAttribute('inert'),
        ariaHidden: node.getAttribute('aria-hidden')
      });
      node.inert = true;
      node.setAttribute('aria-hidden', 'true');
    });
  }

  function restoreBackground() {
    backgroundStates.forEach(function (state) {
      if (!document.contains(state.node)) return;
      state.node.inert = state.inert;
      if (!state.hadInert) state.node.removeAttribute('inert');
      if (state.ariaHidden === null) state.node.removeAttribute('aria-hidden');
      else state.node.setAttribute('aria-hidden', state.ariaHidden);
    });
    backgroundStates = [];
  }

  function closePreferences(panel) {
    if (modalOverlay) modalOverlay.remove();
    else if (panel) panel.remove();
    modalOverlay = null;
    restoreBackground();

    var target = returnFocus && document.contains(returnFocus)
      ? returnFocus
      : document.getElementById('cookie-settings');
    returnFocus = null;
    if (target) {
      focusElement(target);
      window.requestAnimationFrame(function () {
        if (document.contains(target)) focusElement(target);
      });
    }
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && modalOverlay) {
      event.preventDefault();
      event.stopPropagation();
      closePreferences(document.getElementById('easypdf-consent-panel'));
    }
  }, true);

  function openPreferences(focusTarget) {
    if (document.getElementById('easypdf-consent-panel')) return;
    returnFocus = focusTarget || document.activeElement;

    var overlay = el('div', { className: 'easypdf-consent-backdrop' });
    var panel = el('section', {
      id: 'easypdf-consent-panel',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'easypdf-consent-title',
      'aria-describedby': 'easypdf-consent-intro',
      tabindex: '-1'
    });
    var title = el('h2', { id: 'easypdf-consent-title' }, 'Privacy preferences');
    var intro = el('p', { id: 'easypdf-consent-intro' }, 'Choose which optional technologies EasyPDF may use. Necessary storage keeps your choice and supports core site functions.');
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
      input.disabled = item[3] || (gpcEnabled() && item[0] !== 'necessary');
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
    saveBtn.addEventListener('click', function () {
      if (save({ analytics: controls.analytics.checked, advertising: controls.advertising.checked })) closePreferences(panel);
      else showStorageError(panel);
    });
    acceptBtn.addEventListener('click', function () {
      if (save({ analytics: true, advertising: true })) closePreferences(panel);
      else showStorageError(panel);
    });
    rejectBtn.addEventListener('click', function () {
      if (save({ analytics: false, advertising: false })) closePreferences(panel);
      else showStorageError(panel);
    });

    panel.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      var focusable = Array.prototype.slice.call(
        panel.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
      ).filter(function (node) { return node.getClientRects().length > 0; });
      if (!focusable.length) {
        event.preventDefault();
        focusElement(panel);
        return;
      }
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (!panel.contains(document.activeElement)) {
        event.preventDefault();
        focusElement(event.shiftKey ? last : first);
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        focusElement(last);
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        focusElement(first);
      }
    });

    actions.appendChild(saveBtn); actions.appendChild(acceptBtn); actions.appendChild(rejectBtn); panel.appendChild(actions);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    modalOverlay = overlay;
    focusElement(saveBtn);
    isolateBackground(overlay);
  }
  function showBanner() {
    if (document.getElementById('easypdf-consent-banner')) return;
    var banner = el('aside', {
      id: 'easypdf-consent-banner',
      role: 'dialog',
      'aria-label': 'Cookie preferences',
      'aria-modal': 'true',
      tabindex: '-1'
    });
    var bannerText = gpcEnabled()
      ? 'Global Privacy Control is enabled in this browser. EasyPDF will keep optional analytics and advertising technologies disabled.'
      : 'EasyPDF uses necessary storage for the site. With your permission, optional analytics and advertising technologies may also be used. You can change your choices at any time.';
    banner.appendChild(el('p', {}, bannerText));
    var accept = el('button', { type: 'button' }, gpcEnabled() ? 'Continue' : 'Accept all');
    var reject = el('button', { type: 'button' }, 'Reject optional');
    var customise = el('button', { type: 'button' }, 'Preferences');
    if (gpcEnabled()) {
      accept.addEventListener('click', function () {
        dismissGpcNotice();
        banner.remove();
        restoreBackground();
        focusAfterBanner();
      });

      banner.addEventListener('keydown', function (event) {
        if (event.key !== 'Tab') return;
        event.preventDefault();
        focusElement(accept);
      });

      banner.appendChild(accept);
      document.body.appendChild(banner);
      isolateBackground(banner);
      focusElement(accept);
      return;
    }
    accept.addEventListener('click', function () {
      if (save({ analytics: true, advertising: true })) {
        banner.remove();
        focusAfterBanner();
      }
      else showStorageError(banner);
    });
    reject.addEventListener('click', function () {
      if (save({ analytics: false, advertising: false })) {
        banner.remove();
        focusAfterBanner();
      }
      else showStorageError(banner);
    });
    customise.addEventListener('click', function () {
      var settings = document.getElementById('cookie-settings');
      banner.remove();
      openPreferences(settings);
    });
    banner.appendChild(accept); banner.appendChild(reject); banner.appendChild(customise);
    document.body.appendChild(banner);
  }
  read();
  window.EasyPDFConsent = {
    get: function () { return Object.assign({}, current); },
    hasChoice: function () { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); return !!(s && s.version === VERSION && s.categories && typeof s.categories.analytics === 'boolean' && typeof s.categories.advertising === 'boolean'); } catch (e) { return false; } },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
    openPreferences: openPreferences,
    showBanner: showBanner
  };
  function init() {
    var settings = document.getElementById('cookie-settings');
    if (settings) settings.addEventListener('click', function (event) { event.preventDefault(); openPreferences(); });
    if (gpcEnabled() ? !hasDismissedGpcNotice() : !window.EasyPDFConsent.hasChoice()) showBanner();
  }

  window.addEventListener('storage', function (event) {
    if (event.key !== KEY && event.key !== null) return;
    read();
    notifyChange();
    if (gpcEnabled()) {
      current.analytics = false;
      current.advertising = false;
      notifyChange();
    }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
