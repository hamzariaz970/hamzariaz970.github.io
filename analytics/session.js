const address = 'https://hamzariaz970.github.io/analytics/';
const endpoint = 'https://ssxtalenqpjnzuewqgzh.supabase.co/functions/v1/portfolio-history';
const ticketKey = 'analytics.ticket';
const flowKey = 'analytics.github';
const signIn = document.querySelector('#signin');
const login = document.querySelector('#login');
const report = document.querySelector('#report');
const message = document.querySelector('#message');
const initial = message.textContent;
const setup = location.hash === '#setup';
const params = new URLSearchParams(location.search);
history.replaceState(null, '', '/analytics/');

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

async function request(payload, ticket) {
  const headers = {'Content-Type':'application/json'};
  if (ticket) headers.Authorization = 'Bearer ' + ticket;
  const res = await fetch(endpoint, {
    method:'POST', body:JSON.stringify(payload), headers, cache:'no-store',
    credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(18000)
  });
  if (!res.ok) throw Object.assign(new Error('Request failed'), {status:res.status});
  return res.status === 204 ? null : res.json();
}

async function authorize(clientId) {
  const state = random();
  const verifier = random();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(flowKey, JSON.stringify({state, verifier, action:'login', created:Date.now()}));
  const args = new URLSearchParams({
    client_id:clientId, redirect_uri:address, state, code_challenge:encode(new Uint8Array(digest)),
    code_challenge_method:'S256'
  });
  location.assign('https://github.com/login/oauth/authorize?' + args);
}

function register() {
  // This one-time form asks GitHub for an owner-only app with no repository permissions.
  const state = random();
  sessionStorage.setItem(flowKey, JSON.stringify({state, action:'register', created:Date.now()}));
  const form = document.createElement('form');
  form.method = 'post';
  form.action = 'https://github.com/settings/apps/new?state=' + state;
  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'manifest';
  input.value = JSON.stringify({
    name:'HamzaRiaz970 Portfolio Login', url:address, redirect_url:address, callback_urls:[address],
    description:'Sign in to the private analytics dashboard for hamzariaz970.github.io.',
    public:false, default_permissions:{}, default_events:[], hook_attributes:{url:endpoint, active:false}
  });
  form.append(input);
  document.body.append(form);
  form.submit();
}

async function begin() {
  signIn.disabled = true;
  const {clientId} = await request({action:'config'});
  if (clientId) return authorize(clientId);
  if (setup) return register();
  message.textContent = 'The owner has not finished setting up GitHub sign-in yet.';
  signIn.disabled = false;
}

function fail(error) {
  if (error.status === 401 || error.status === 403) sessionStorage.removeItem(ticketKey);
  const messages = {
    401:'The sign-in has expired. Sign in again to continue.',
    403:'Access denied. Only the portfolio owner can open this report.',
    409:'Registration is complete. Sign in with GitHub to continue.'
  };
  message.textContent = messages[error.status] || error.notice || 'Unable to connect. Please try again.';
  signIn.disabled = false;
}

let expiration;
async function logout(ticket) {
  // Clear the page first, even if the revocation request cannot reach the server.
  clearTimeout(expiration);
  sessionStorage.removeItem(ticketKey);
  report.replaceChildren();
  report.hidden = true;
  login.hidden = false;
  message.textContent = 'Signed out.';
  signIn.disabled = false;
  try { await request({action:'logout'}, ticket); }
  catch { message.textContent = 'Signed out on this device. The server session will expire automatically.'; }
}

async function openReport(session) {
  const {ticket,until} = session;
  if (until <= Date.now()) return logout(ticket);
  message.textContent = 'Loading your visits…';
  signIn.disabled = true;
  let offset = 0;
  const rows = [];
  let layout;
  do {
    const batch = await request({action:'history', offset}, ticket);
    if (offset === 0) layout = batch.dashboard;
    rows.push(...batch.rows);
    offset = batch.next;
  } while (offset !== null);
  const {render} = await import('./report.js?v=2');
  if (until <= Date.now()) return logout(ticket);
  // Only the server's fixed layout is HTML. All data fields use textContent.
  report.innerHTML = layout;
  report.querySelector('#logout').onclick = () => logout(ticket);
  report.querySelector('#refresh').onclick = () => location.reload();
  render(rows);
  login.hidden = true;
  report.hidden = false;
  expiration = setTimeout(() => logout(ticket), until - Date.now());
}

async function start() {
  if (window.top !== window.self) throw {notice:'Open this page in its own tab.'};
  if (setup) {
    message.textContent = 'One-time setup for hamzariaz970. Register a private GitHub App for sign-in. No repository access is requested.';
    signIn.textContent = 'Set up GitHub sign-in ↗';
  }
  signIn.onclick = () => begin().catch(fail);
  if (params.has('error')) throw {notice:'GitHub sign-in was cancelled.'};
  if (params.has('code')) {
    const flow = JSON.parse(sessionStorage.getItem(flowKey));
    sessionStorage.removeItem(flowKey);
    if (!flow || flow.state !== params.get('state') || Date.now()-flow.created > 3600000) {
      throw {notice:'This sign-in link is invalid or expired. Start again in this tab.'};
    }
    message.textContent = 'Verifying your GitHub account…';
    const result = await request({action:flow.action, code:params.get('code'), verifier:flow.verifier});
    if (flow.action === 'register') return authorize(result.clientId);
    sessionStorage.setItem(ticketKey, JSON.stringify({ticket:result.ticket, until:Date.now()+7200000}));
  }
  const session = JSON.parse(sessionStorage.getItem(ticketKey));
  if (session) return openReport(session);
  if (!setup) message.textContent = initial;
  signIn.disabled = false;
}

window.addEventListener('pagehide', () => { report.hidden = true; report.replaceChildren(); });
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
start().catch(fail);
