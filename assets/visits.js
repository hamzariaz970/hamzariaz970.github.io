/* Each page load is independent. Send only predefined actions, elapsed time and referral host. */
(() => {
  'use strict';
  const endpoint = 'https://ssxtalenqpjnzuewqgzh.supabase.co/functions/v1/portfolio';
  const isCV = location.pathname === '/assets/cv.html';
  const cvLinks = document.querySelectorAll('a[href*="Hamza_Riaz_CV.pdf"]:not([download])');
  const pdf = document.querySelector('#cv-document');
  let visit = null;
  let loaded = false;
  let heartbeat;
  const sectionTimers = new Map();
  const visibleSections = new Set();
  let observer;

  function skipAnalytics() {
    if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || !crypto.randomUUID) return true;
    // Honor an earlier refusal until its original expiry. Retire any old browser ID.
    try {
      const key = 'portfolio.analytics.v1';
      const old = JSON.parse(localStorage.getItem(key));
      if (old?.visitor === null && old.until > Date.now()) return true;
      if (old) localStorage.removeItem(key);
    } catch { /* The counter works without browser storage. */ }
    return false;
  }

  function referringHost() {
    try {
      const host = new URL(document.referrer).hostname;
      if (!host.includes('.') || /^[0-9.]+$/.test(host)) return '';
      return host === location.hostname ? 'portfolio' : host;
    } catch { return ''; }
  }

  // Add only time actually visible. Bound gaps caused by suspended browsers.
  function tick() {
    const now = performance.now();
    if (visit.since !== null) visit.visible += Math.min(35000, now - visit.since);
    visit.since = document.hidden ? null : now;
  }

  function send(kind, target = '') {
    if (!visit) return;
    tick();
    const body = JSON.stringify({
      key: 'sb_publishable_z2NaYaEOTdWwr0Bt2YokFw_dCzYJNi1',
      visit: visit.id, page: isCV ? 'cv' : 'portfolio',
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
    heartbeat = setInterval(() => {
      if (!document.hidden) send('time');
    }, 30000);
    if (!isCV && 'IntersectionObserver' in window) {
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

  function activate() {
    stop();
    if (skipAnalytics()) return;
    visit = { id: crypto.randomUUID(), ref: referringHost(), seq: 0,
      visible: 0, since: null, started: false, viewed: false };
    if (!isCV && navigator.pdfViewerEnabled && !/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      for (const a of cvLinks) {
        a.dataset.pdf = a.href;
        a.href = 'assets/cv.html' + new URL(a.dataset.pdf).search;
      }
    }
    openVisit();
  }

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
    if (event.persisted) activate();
  });
  activate();
})();
