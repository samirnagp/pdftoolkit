/* EasyPDF V2 progressive enhancements. No dependencies. */
(function () {
  'use strict';
  var root = document.documentElement;
  var storageKey = 'easypdf-theme';
  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  var saved = '';
  try { saved = localStorage.getItem(storageKey) || ''; } catch (e) {}
  var theme = saved || (prefersDark ? 'dark' : 'light');
  root.setAttribute('data-theme', theme);

  function addThemeButton() {
    var nav = document.querySelector('header nav');
    if (!nav || nav.querySelector('.theme-toggle')) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle';
    button.setAttribute('aria-label', 'Switch colour theme');
    function paint() {
      var dark = root.getAttribute('data-theme') === 'dark';
      button.textContent = dark ? '☀ Light' : '☾ Dark';
      button.setAttribute('aria-pressed', String(dark));
    }
    button.addEventListener('click', function () {
      theme = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', theme);
      try { localStorage.setItem(storageKey, theme); } catch (e) {}
      paint();
    });
    paint();
    nav.appendChild(button);
  }

  function loadAnalytics() {
    var id = typeof GA_MEASUREMENT_ID !== 'undefined' ? GA_MEASUREMENT_ID : '';
    if (!/^G-[A-Z0-9]+$/i.test(id || '') || window.__easypdfGaLoaded) return;
    window.__easypdfGaLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', id, { anonymize_ip: true });
  }

  function loadAdsense() {
    var client = typeof ADSENSE_CLIENT_ID !== 'undefined' ? ADSENSE_CLIENT_ID : '';
    if (!/^ca-pub-[0-9]{16}$/.test(client || '') || window.__easypdfAdsLoaded) return;
    var slots = Array.prototype.slice.call(document.querySelectorAll('.ad-slot[data-ad-slot]'))
      .filter(function (slot) { return /^[0-9]+$/.test(slot.getAttribute('data-ad-slot') || ''); });
    if (!slots.length) return; // Do not load the AdSense library until at least one real ad unit exists.
    window.__easypdfAdsLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
    document.head.appendChild(s);
    slots.forEach(function (slot) {
      slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' +
        client + '" data-ad-slot="' + slot.getAttribute('data-ad-slot') +
        '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    });
  }

  var consentKey = 'easypdf_consent';
  function gpcEnabled() { return navigator.globalPrivacyControl === true; }
  function consentValue() { try { return localStorage.getItem(consentKey) || ''; } catch (e) { return ''; } }
  function applyConsent() {
    if (!gpcEnabled() && consentValue() === 'yes') {
      loadAnalytics();
      loadAdsense();
    }
  }
  function showConsent() {
    if (document.getElementById('cc')) return;
    var box = document.createElement('div');
    box.id = 'cc';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Privacy choices');
    if (gpcEnabled()) {
      box.innerHTML = '<p>Global Privacy Control is enabled. EasyPDF will not load optional analytics or advertising trackers in this browser.</p><a href="/privacy.html">Privacy Policy</a>';
    } else {
      box.innerHTML = '<p>We use optional analytics and advertising technologies. Choose whether to allow them. You can change your choice in Cookie settings. See our <a href="/privacy.html">Privacy Policy</a>.</p><button class="btn" id="cc-y" type="button">Accept optional cookies</button> <button class="btn alt" id="cc-n" type="button">Reject optional cookies</button>';
      document.body.appendChild(box);
      document.getElementById('cc-y').addEventListener('click', function () {
        try { localStorage.setItem(consentKey, 'yes'); } catch (e) {}
        box.remove(); applyConsent();
      });
      document.getElementById('cc-n').addEventListener('click', function () {
        try { localStorage.setItem(consentKey, 'no'); } catch (e) {}
        box.remove();
      });
      return;
    }
    document.body.appendChild(box);
  }
  function initConsent() {
    var choice = consentValue();
    if (gpcEnabled()) { showConsent(); return; }
    if (choice === 'yes') { applyConsent(); return; }
    if (choice !== 'no') showConsent();
  }

  document.addEventListener('DOMContentLoaded', function () {
    addThemeButton();
    initConsent();
    var settings = document.getElementById('cookie-settings');
    if (settings) settings.addEventListener('click', function (event) {
      event.preventDefault();
      try { localStorage.removeItem(consentKey); } catch (e) {}
      var existing = document.getElementById('cc');
      if (existing) existing.remove();
      showConsent();
    });
  });
})();
