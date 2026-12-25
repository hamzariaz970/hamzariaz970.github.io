const day = 86400000;
const calendar = new Intl.DateTimeFormat(undefined, {month:'short',day:'numeric'});
const timestamp = new Intl.DateTimeFormat(undefined, {
  month:'short', day:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit'
});
const labels = {
  section:'Viewed section', navigate:'Navigation', link:'Link', click:'Control',
  cv_open:'CV link', cv_view:'CV viewer loaded', cv_download:'Download requested'
};
const duration = s => s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + s % 60 + 's';
const countries = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'],{type:'region'}) : null;
const countryOf = r => r.country ? (countries?.of(r.country) || r.country) : 'Unknown';
function locationOf(r) {
  const parts = [r.city, r.region, r.country && countryOf(r)].filter(Boolean);
  return [...new Set(parts)].join(', ') || 'Unknown';
}
const sourceOf = r => r.referrer || 'Direct or unavailable';
const pageOf = r => r.page === 'cv' ? 'CV viewer' : 'Portfolio';
const get = id => document.getElementById(id);

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

// Explain the exclusions in assets/visits.js without sending a test visit.
function exclusionReason() {
  if (navigator.globalPrivacyControl) return 'Global Privacy Control is on.';
  if (navigator.doNotTrack === '1') return 'Do Not Track is on.';
  if (!crypto.randomUUID) return 'This browser lacks support for random visit IDs.';
  try {
    const choice = JSON.parse(localStorage.getItem('portfolio.analytics.v1'));
    if (choice?.visitor === null && choice.until > Date.now()) {
      return 'An earlier opt-out is active until ' + timestamp.format(choice.until) + '.';
    }
  } catch { /* Storage is optional on the public site. */ }
}

function rank(id, names) {
  const counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  const list = [...counts].sort((a,b) => b[1] - a[1]);
  const target = get(id);
  target.replaceChildren();
  if (!list.length) target.append(element('p','No activity in this selection.'));
  for (const [name, count] of list) {
    const row = element('div');
    const bar = element('progress');
    bar.max = list[0][1];
    bar.value = count;
    bar.setAttribute('aria-label',name);
    row.append(element('span',name), element('b',count), bar);
    target.append(row);
  }
}

function summary(rows, pages, now, days) {
  const sum = (records, key) => records.reduce((total,r) => total + r[key], 0);
  const avg = pages.length ? duration(Math.round(sum(pages,'seconds') / pages.length)) : '—';
  const metrics = [
    ['Portfolio visits',pages.length], ['With a click',pages.filter(r=>r.clicks>0).length],
    ['Clicks',sum(rows,'clicks')], ['Avg. visible time',avg], ['CV link clicks',sum(rows,'opens')],
    ['CV viewer loads',sum(rows,'views')], ['Download clicks',sum(rows,'downloads')]
  ];
  get('stats').replaceChildren(...metrics.map(([name,value]) => {
    const tile = element('div');
    tile.append(element('span',name), element('strong',value));
    return tile;
  }));
  const bins = new Array(days).fill(0);
  for (const row of pages) {
    const age = Math.max(0,now-Date.parse(row.started));
    bins[Math.max(0,days-1-Math.floor(age/day))]++;
  }
  const peak = Math.max(...bins,1);
  get('trend').replaceChildren(...bins.map((n,i) => {
    const bar = element('i');
    bar.style.height = (n / peak * 100) + '%';
    bar.title = calendar.format(now-(days-1-i)*day) + ' · ' + n + ' visits';
    return bar;
  }));
  get('start').textContent = calendar.format(now-days*day);
  get('end').textContent = calendar.format(now);
}

function visit(row) {
  const details = element('details');
  const heading = element('summary');
  const fields = [
    [timestamp.format(Date.parse(row.started)),pageOf(row)],
    [locationOf(row),row.browser + ' · ' + row.device],
    [sourceOf(row),'Referring site'], [duration(row.seconds),'Visible'], [row.clicks,'Clicks']
  ];
  for (const [value,caption] of fields) {
    const field = element('span');
    field.append(element('b',value),element('small',caption));
    heading.append(field);
  }
  const timeline = element('ol');
  for (const action of [{at:row.started,target:pageOf(row)},...row.actions]) {
    const item = element('li');
    item.append(element('time',timestamp.format(Date.parse(action.at))),
      element('span',labels[action.kind] || 'Opened'),element('b',action.target));
    timeline.append(item);
  }
  details.append(heading,timeline);
  return details;
}

export function render(all) {
  const now = Date.now();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let days = 90;
  let cvOnly = false;
  let rows;
  let shown;

  function more() {
    const next = rows.slice(shown,shown+30);
    for (const r of next) get('visits').append(visit(r));
    shown += next.length;
    get('more').hidden = shown === rows.length;
  }

  function update() {
    const q = get('search').value.trim().toLowerCase();
    rows = all.filter(r =>
      now - Date.parse(r.started) <= days * day &&
      (!cvOnly || r.page === 'cv' || r.opens + r.views + r.downloads > 0) &&
      (!q || [locationOf(r),sourceOf(r),r.device,r.browser,pageOf(r),...r.actions.map(a=>a.target)]
        .join(' ').toLowerCase().includes(q))
    );
    const pages = rows.filter(r => r.page === 'portfolio');
    const actions = rows.flatMap(r => r.actions);
    get('cv').setAttribute('aria-pressed',String(cvOnly));
    for (const button of get('range').children) {
      button.setAttribute('aria-pressed',String(Number(button.dataset.days) === days));
    }
    summary(rows,pages,now,days);
    rank('locations',pages.map(countryOf));
    if (get('cities')) rank('cities',pages.filter(r => r.city).map(locationOf));
    rank('sources',pages.map(sourceOf));
    rank('sections',actions.filter(a => a.kind === 'section').map(a => a.target.replaceAll('-',' ')));
    rank('links',actions.filter(a => a.kind !== 'section' && a.kind !== 'cv_view').map(a => a.target));
    get('visits').replaceChildren();
    if (!rows.length) get('visits').append(element('p',all.length ?
      'No visits match these filters.' : 'No visits recorded yet.'));
    shown = 0;
    more();
  }
  get('updated').textContent = 'Updated ' + timestamp.format(now) + ' · ' + zone;
  const reason = exclusionReason();
  if (reason) {
    const notice = element('p');
    notice.id = 'browser-notice';
    notice.append(element('strong', reason), ' This browser’s portfolio and CV visits are excluded. ',
      'To test, visit your portfolio from another profile that allows analytics, then select Refresh here.');
    get('updated').after(notice);
  }
  get('range').onclick = e => { if (e.target.dataset.days) {days = Number(e.target.dataset.days); update();} };
  get('cv').onclick = () => { cvOnly = !cvOnly; update(); };
  get('search').oninput = update;
  get('more').onclick = more;
  update();
}
