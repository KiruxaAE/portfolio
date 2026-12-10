(() => {
  const endpoint = document.currentScript.dataset.endpoint;
  const notice = document.querySelector('#analytics-notice');
  if (!endpoint || !notice || !window.crypto?.randomUUID) return;

  const choiceKey = 'kiruxa.analytics.choice';
  const visitKey = 'kiruxa.analytics.visit';
  const inactivity = 30 * 60 * 1000;
  const identifySource = () => {
    const tag = new URLSearchParams(location.search).get('utm_source');
    if (tag === 'telegram' || tag === 'threads') return tag;
    if (!document.referrer) return 'direct';
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    if (host === 't.me' || host === 'telegram.org') return 'telegram';
    if (host === 'threads.com' || host === 'threads.net') return 'threads';
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram';
    if (host === 'youtube.com' || host === 'youtu.be') return 'youtube';
    if (/^(google\.[a-z.]+|yandex\.(ru|com)|bing\.com|duckduckgo\.com)$/.test(host)) return 'search';
    return host === location.hostname ? 'direct' : 'other';
  };
  const source = identifySource();
  const taggedSource = ['telegram', 'threads'].includes(new URLSearchParams(location.search).get('utm_source'));

  function read(storage, key) {
    try { return window[storage].getItem(key); } catch { return null; }
  }
  function write(storage, key, value) {
    try {
      if (value === null) window[storage].removeItem(key);
      else window[storage].setItem(key, value);
    } catch { /* The visitor can block browser storage. */ }
  }

  let choice = read('localStorage', choiceKey);
  let visit = null;
  let observer = null;
  const seen = new Set();
  const sectionIds = ['cases', 'about', 'gallery', 'pricing', 'contact', 'approach',
    'cyberzone', 'kidala-series', 'creator-reels', 'cadet-film'];
  const visibleHeadings = new Map(sectionIds.map(id => [
    document.getElementById(id)?.querySelector('h2, h3, summary'), id
  ]).filter(([heading]) => heading));

  function event(kind, target, id = crypto.randomUUID()) {
    return {id, visitor: visit.visitor, session: visit.session, source: visit.source, kind, target};
  }

  function track(kind, target = '') {
    if (choice !== 'yes') return;
    const now = Date.now();
    const events = [];
    if (!visit || now - visit.last >= inactivity || (taggedSource && visit.source !== source)) {
      visit = {visitor: visit?.visitor || crypto.randomUUID(), session: crypto.randomUUID(), source, last: now};
      events.push(event('session', '', visit.session));
    }
    visit.last = now;
    write('sessionStorage', visitKey, JSON.stringify(visit));
    if (kind) events.push(event(kind, target));
    if (events.length) fetch(endpoint, {
      method: 'POST', body: JSON.stringify(events), keepalive: true,
      credentials: 'omit', referrerPolicy: 'no-referrer'
    }).catch(() => {});
  }

  function start() {
    try { visit = JSON.parse(read('sessionStorage', visitKey)); } catch { visit = null; }
    if (visit && (!visit.visitor || !visit.session || !Number.isFinite(visit.last))) visit = null;
    track();
    if (!('IntersectionObserver' in window)) return;
    observer?.disconnect();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = visibleHeadings.get(entry.target);
        if (!entry.isIntersecting || seen.has(id)) continue;
        seen.add(id);
        observer.unobserve(entry.target);
        track('view', id);
      }
    }, { rootMargin: '-70px 0px 0px', threshold: .6 });
    for (const [heading, id] of visibleHeadings) {
      if (!seen.has(id)) observer.observe(heading);
    }
  }

  const preferences = document.querySelector('#analytics-preferences');
  function setChoice(value) {
    const changed = choice !== value;
    choice = value;
    write('localStorage', choiceKey, value);
    notice.hidden = true;
    preferences.focus({preventScroll: true});
    if (!changed) return;
    if (value === 'yes') start();
    else {
      observer?.disconnect();
      visit = null;
      seen.clear();
      write('sessionStorage', visitKey, null);
    }
  }

  notice.querySelector('[data-allow-analytics]').addEventListener('click', () => setChoice('yes'));
  notice.querySelector('[data-decline-analytics]').addEventListener('click', () => setChoice('no'));
  preferences.addEventListener('click', () => {
    notice.hidden = false;
    notice.querySelector('[data-decline-analytics]').focus({preventScroll: true});
  });
  preferences.hidden = false;
  notice.hidden = choice === 'yes' || choice === 'no';
  if (choice === 'yes') start();

  document.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return;
    const target = e.target.closest('[data-analytics-contact]');
    if (target) track('contact', target.dataset.analyticsContact);
  });
  window.portfolioAnalytics = { video(id) { track('play', id); } };
})();
