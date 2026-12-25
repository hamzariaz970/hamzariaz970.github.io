/* Optional portfolio analytics. Do not send page text, input, referrer paths or URL parameters. */
(() => {
  'use strict';
  const endpoint = 'https://ssxtalenqpjnzuewqgzh.supabase.co/functions/v1/portfolio';
  const isCV = location.pathname === '/assets/cv.html';
  const key = 'portfolio.analytics.v1';
  const consent = document.querySelector('#analytics-choice');
  const controls = document.querySelector('#analytics-settings');
  const blocked = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  const cvLinks = document.querySelectorAll('a[href*="Hamza_Riaz_CV.pdf"]:not([download])');
  const pdf = document.querySelector('#cv-document');
  let visit = null;
  let loaded = false;
  let heartbeat;
  const sectionTimers = new Map();
  const visibleSections = new Set();
  let observer;

  function readChoice() {
    try {
      const choice = JSON.parse(localStorage.getItem(key));
      if (choice?.until > Date.now()) return choice;
      if (choice) localStorage.removeItem(key);
    } catch { /* Storage can be disabled. */ }
    return null;
  }

  function referringHost() {
    try {
      const host = new URL(document.referrer).hostname;
      return host === location.hostname ? 'portfolio' : host;
    } catch { return ''; }
  }

  // Add only time actually visible. Bound gaps caused by suspended browsers.
  function tick() {
    const now = performance.now();
    if (visit.since !== null) visit.visible += Math.min(35000, now - visit.since);
    visit.since = document.hidden ? null : now;
  }

  function send(kind, target = '', locationFields = {}) {
    if (!visit) return;
    if (Date.now() >= visit.until) { stop(); return; }
    tick();
    const body = JSON.stringify({
      key: 'sb_publishable_z2NaYaEOTdWwr0Bt2YokFw_dCzYJNi1', ...locationFields,
      visitor: visit.visitor, visit: visit.id, page: isCV ? 'cv' : 'portfolio',
      seq: visit.seq++, kind, target, visible: Math.round(visit.visible), ref: visit.ref
    });
    // No credentials, third-party scripts or retry queues. Analytics must never block navigation.
    fetch(endpoint, { method: 'POST', body, keepalive: true, credentials: 'omit',
      referrerPolicy: 'no-referrer', cache: 'no-store' }).catch(() => {});
  }

  // Track adjacent sections separately, including columns that share a row on desktop.
  function recordSection(name) {
    if (!visit || document.hidden || sectionTimers.has(name)) return;
    const timer = setTimeout(() => {
      if (!document.hidden && visibleSections.has(name)) send('section', name);
    }, 750);
    sectionTimers.set(name, timer);
  }

  function clearSectionTimers() {
    sectionTimers.forEach(timer => clearTimeout(timer));
    sectionTimers.clear();
  }

  function openVisit() {
    if (!visit || document.hidden || visit.started) return;
    visit.started = true;
    visit.since = performance.now();
    send('open');
    const id = visit.id;
    fetch('https://api.db-ip.com/v2/free/self', {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(4000)
    }).then(response => response.ok ? response.json() : null).then(place => {
      if (visit?.id === id && place?.countryCode) {
        send('location', '', {country: place.countryCode, region: place.stateProv, city: place.city});
      }
    }).catch(() => {});
    heartbeat = setInterval(() => {
      if (!document.hidden) send('time');
    }, 30000);
    if (!isCV) {
      // Record the section after it stays in the visible area for 750 ms.
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const name = entry.target.id;
          if (entry.isIntersecting) {
            visibleSections.add(name);
            recordSection(name);
          } else {
            visibleSections.delete(name);
            clearTimeout(sectionTimers.get(name));
            sectionTimers.delete(name);
          }
        }
      }, { rootMargin: '-80px 0px -100px 0px' });
      document.querySelectorAll('main > section[id], #tools, #research-experience, #education')
        .forEach(section => observer.observe(section));
    }
    cvView();
  }

  function cvView() {
    if (!visit?.started || visit.viewed || !loaded || document.hidden) return;
    visit.viewed = true;
    send('cv_view', 'Embedded CV');
  }
  if (pdf) {
    const version = new URLSearchParams(location.search).get('v');
    if (/^\d{1,8}$/.test(version)) {
      pdf.dataset.src = 'Hamza_Riaz_CV.pdf?v=' + version;
      document.querySelectorAll('a[href*="Hamza_Riaz_CV.pdf"]').forEach(a => a.href = pdf.dataset.src);
    }
    pdf.addEventListener('load', () => { loaded = true; cvView(); }, {once:true});
    pdf.src = pdf.dataset.src;
  }

  function stop() {
    clearInterval(heartbeat);
    clearSectionTimers();
    visibleSections.clear();
    observer?.disconnect();
    observer = null;
    visit = null;
    for (const a of cvLinks) if (a.dataset.pdf) a.href = a.dataset.pdf;
  }

  function activate(choice) {
    stop();
    if (blocked || !choice?.visitor || !crypto.randomUUID) return;
    visit = { ...choice, id: crypto.randomUUID(), ref: referringHost(), seq: 0,
      visible: 0, since: null, started: false, viewed: false };
    if (!isCV && navigator.pdfViewerEnabled && !/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      for (const a of cvLinks) {
        a.dataset.pdf = a.href;
        a.href = 'assets/cv.html' + new URL(a.dataset.pdf).search;
      }
    }
    openVisit();
  }

  function choose(allow) {
    const choice = {visitor: allow && !blocked ? crypto.randomUUID() : null,
      until: Date.now() + 90 * 86400000};
    try { localStorage.setItem(key, JSON.stringify(choice)); } catch { /* This page only. */ }
    if (consent) consent.hidden = true;
    activate(choice);
  }

  const saved = readChoice();
  if (consent && controls && !blocked && crypto.randomUUID) {
    controls.hidden = false;
    controls.addEventListener('click', () => {
      consent.hidden = !consent.hidden;
      if (!consent.hidden) consent.querySelector('button').focus();
    });
    consent.hidden = !!saved;
    consent.querySelector('[data-allow]').addEventListener('click', () => choose(true));
    consent.querySelector('[data-decline]').addEventListener('click', () => choose(false));
  }
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      const preference = readChoice();
      if (consent) consent.hidden = blocked || !!preference;
      activate(preference);
    }
  });

  function clicked(event) {
    if (!visit?.started || !event.isTrusted || (event.type === 'auxclick' && event.button !== 1)) return;
    const node = event.target.closest('[data-event]');
    if (!node) return;
    let kind = 'click';
    if (node.matches('[download]')) kind = 'cv_download';
    else if (node.dataset.event.startsWith('CV ·')) kind = 'cv_open';
    else if (node.tagName === 'A') kind = node.getAttribute('href')?.startsWith('#') ? 'navigate' : 'link';
    let name = node.dataset.event;
    if (node.id === 'abstract-paper-link') name = 'Paper · ' + (node.dataset.paper || 'Abstract');
    if (node.dataset.abstract) document.querySelector('#abstract-paper-link').dataset.paper = node.dataset.abstract;
    send(kind, name);
  }

  document.addEventListener('click', clicked, true);
  document.addEventListener('auxclick', clicked, true);
  document.addEventListener('visibilitychange', () => {
    if (!visit) return;
    if (document.hidden) {
      clearSectionTimers();
      if (visit.started) send('time');
    } else {
      if (!visit.started) openVisit();
      else { visit.since = performance.now(); visibleSections.forEach(recordSection); cvView(); }
    }
  });
  window.addEventListener('pagehide', () => {
    if (visit?.started && visit.since !== null) send('time');
    stop();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) activate(readChoice());
  });
  activate(saved);
})();
