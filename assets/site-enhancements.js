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
    var homeHeader = document.querySelector('header .hdr-in');
    var toolNav = document.querySelector('header.top nav');
    var target = homeHeader || toolNav;
    if (!target || target.querySelector('.theme-toggle')) return;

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

    if (homeHeader) {
      var menuButton = homeHeader.querySelector('.menu-btn');
      if (menuButton) homeHeader.insertBefore(button, menuButton);
      else homeHeader.appendChild(button);
    } else {
      target.appendChild(button);
    }
  }

  // Google Consent Mode v2: default optional storage to denied before loading Google tags.
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () {
    window.dataLayer.push(arguments);
  };
  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    wait_for_update: 500
  });

  function updateGoogleConsent(consent) {
    var analytics = consent.analytics === true;
    var advertising = consent.advertising === true;

    // Explicitly disable or re-enable Google Analytics collection.
    var gaId = typeof GA_MEASUREMENT_ID !== 'undefined' ? GA_MEASUREMENT_ID : '';
    if (/^G-[A-Z0-9]+$/i.test(gaId || '')) {
      window['ga-disable-' + gaId] = !analytics;
    }

    window.gtag('consent', 'update', {
      analytics_storage: analytics ? 'granted' : 'denied',
      ad_storage: advertising ? 'granted' : 'denied',
      ad_user_data: advertising ? 'granted' : 'denied',
      ad_personalization: advertising ? 'granted' : 'denied'
    });

  }

  function loadAnalytics() {
    var id = typeof GA_MEASUREMENT_ID !== 'undefined' ? GA_MEASUREMENT_ID : '';
    if (!/^G-[A-Z0-9]+$/i.test(id || '') || window.__easypdfGaLoaded) return;

    window.__easypdfGaLoaded = true;
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(s);

    window.gtag('js', new Date());
    window.gtag('config', id, {
      anonymize_ip: true,
      send_page_view: false
    });
    window.gtag('event', 'page_view');
  }

  function loadAdsense() {
    var client = typeof ADSENSE_CLIENT_ID !== 'undefined' ? ADSENSE_CLIENT_ID : '';
    if (!/^ca-pub-[0-9]{16}$/.test(client || '') || window.__easypdfAdsLoaded) return;
    var slots = Array.prototype.slice.call(document.querySelectorAll('.ad-slot[data-ad-slot]'))
      .filter(function (slot) { return /^[0-9]+$/.test(slot.getAttribute('data-ad-slot') || ''); });
    if (!slots.length) return; // Do not load AdSense until a valid ad unit exists.

    window.__easypdfAdsLoaded = true;
    window.adsbygoogle = window.adsbygoogle || [];

    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
    document.head.appendChild(s);

    slots.forEach(function (slot) {
      slot.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' +
        client + '" data-ad-slot="' + slot.getAttribute('data-ad-slot') +
        '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      try { window.adsbygoogle.push({}); } catch (e) {}
    });
  }

  function loadCuelinks() {
    if (window.__easypdfCueLoaded) return;
    window.__easypdfCueLoaded = true;
    window.cId = '346963';
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://cdn0.cuelinks.com/js/cuelinksv2.js';
    document.body.appendChild(s);
  }

  function applyConsent(consent) {
    consent = consent || (window.EasyPDFConsent && window.EasyPDFConsent.get()) || {};

    // GPC overrides saved preferences and all later consent events.
    if (typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true) {
      consent = { necessary: true, analytics: false, advertising: false };
    }

    updateGoogleConsent(consent);
    if (consent.analytics === true) loadAnalytics();
    if (consent.advertising === true) { loadAdsense(); loadCuelinks(); }
  }
  document.addEventListener('easypdf:consentchange', function (event) { applyConsent(event.detail); });

  document.addEventListener('DOMContentLoaded', function () {
    addThemeButton();
    applyConsent();
  });
})();
