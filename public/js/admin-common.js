// Shared helpers for the hidden admin dashboards (auth, api, toast, formatting).
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const money = (n) => `${fmt(n)} ج.م`;
export const dt = (d) => (d ? new Date(d).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : '—');

const TOKEN_KEY = 'chef.token';
let onLogout = () => {};

export function toast(msg, type = '') {
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2600);
}

export async function api(path, opts = {}) {
  const headers = { 'content-type': 'application/json', 'x-requested-with': 'XMLHttpRequest', ...(opts.headers || {}) };
  const tok = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  if (tok) headers.authorization = 'Bearer ' + tok;
  const res = await fetch(path, { ...opts, headers, cache: 'no-store', credentials: 'same-origin' });
  let data = null; try { data = await res.json(); } catch {}
  if (res.status === 401 && !path.includes('/session')) { showLogin(); throw new Error('unauthorized'); }
  if (!res.ok) { const e = new Error((data && data.error) || 'خطأ'); e.status = res.status; throw e; }
  return data;
}

export async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove();
  }
  if (btn) { const o = btn.textContent; btn.textContent = 'تم النسخ ✓'; btn.classList.add('done'); setTimeout(() => { btn.textContent = o; btn.classList.remove('done'); }, 1200); }
}

export function showLogin(needsSetup) {
  sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY);
  $('#panel').hidden = true; $('#login').hidden = false; onLogout();
  if (needsSetup !== undefined) setupMode(needsSetup);
}
function setupMode(on) {
  $('#loginTitle').textContent = on ? 'إعداد رمز الدخول' : 'دخول المدير';
  $('#loginHint').textContent = on ? 'هذه أول مرة — اختر رمزاً (4 أحرف على الأقل)' : 'أدخل رمز الدخول (PIN)';
  $('#pin2').hidden = !on; $('#loginBtn').textContent = on ? 'حفظ والدخول' : 'دخول';
  $('#loginForm').dataset.setup = on ? '1' : '';
}

export function logout() {
  api('/api/chef/session', { method: 'DELETE' }).catch(() => {});
  showLogin(false);
}

export async function initAuth(onReady, onOut = () => {}) {
  onLogout = onOut;
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#loginErr'); err.hidden = true;
    const setup = $('#loginForm').dataset.setup === '1';
    const pin = $('#pin').value;
    if (setup && pin !== $('#pin2').value) { err.textContent = 'الرمزان غير متطابقين'; err.hidden = false; return; }
    try {
      const d = await api(setup ? '/api/chef/setup-pin' : '/api/chef/session', { method: 'POST', body: JSON.stringify({ pin }) });
      sessionStorage.setItem(TOKEN_KEY, d.token); localStorage.setItem(TOKEN_KEY, d.token);
      $('#pin').value = ''; $('#pin2').value = '';
      $('#login').hidden = true; $('#panel').hidden = false; onReady();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  };
  try {
    const s = await api('/api/chef/session');
    if (s.authed) { $('#login').hidden = true; $('#panel').hidden = false; onReady(); }
    else showLogin(s.needsSetup);
  } catch { showLogin(false); }
  $('#logoutBtn') && ($('#logoutBtn').onclick = logout);
}

export function modal(id) {
  const w = $(id);
  return {
    open() { w.classList.remove('closing'); w.hidden = false; },
    close() { w.classList.add('closing'); setTimeout(() => { w.hidden = true; w.classList.remove('closing'); }, 200); },
    el: w,
  };
}
