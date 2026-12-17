import { $, $$, esc, fmt, money, dt, api, toast, copyText, initAuth, modal } from './admin-common.js';
import { COUNTRIES, findByTz, clockIn } from './timezones.js';

const LOGO = 'https://res.cloudinary.com/h74mxqsb/image/upload/v1797431281/929644035_1097474529922587_536819366780547560_n-Photoroom_begrbh.png';
const ST = { pending: 'قيد الانتظار', in_progress: 'جاري التحضير', finished: 'تم التنفيذ', rejected: 'مرفوض' };
const PAY = { vodafone: 'فودافون كاش', instapay: 'انستا باي', orange: 'أورنج كاش', etisalat: 'اتصالات كاش', cod: 'الدفع عند الاستلام' };
const RS = { none: 'غير مدرج', pending: 'في الانتظار', sending: 'جاري الإرسال', sent: 'تم الإرسال', failed: 'فشل' };

const S = {
  orders: [], settings: null, filter: 'all', tab: 'orders', known: null, newCodes: new Set(),
  dirty: false, muted: localStorage.getItem('chef.muted') === '1', sel: new Set(),
  period: 'today', sub: 'orders', analytics: [], resetAt: null, relayMode: 'manual', relayConn: 'manual',
  sigOrders: '', rejectId: null, timers: [],
};
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('abuhabiba-store') : null;
const rcModal = modal('#rcModal'), rjModal = modal('#rjModal');

/* ---------- chime ---------- */
let actx;
function chime() {
  if (S.muted) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime;
    [880, 1175, 1568].forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0, t + i * 0.18); g.gain.linearRampToValueAtTime(0.28, t + i * 0.18 + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.18 + 0.4);
      o.start(t + i * 0.18); o.stop(t + i * 0.18 + 0.45);
    });
  } catch {}
}
function renderMute() { $('#muteBtn').textContent = S.muted ? '🔕 مكتوم' : '🔔 الصوت'; }
$('#muteBtn').onclick = () => { S.muted = !S.muted; localStorage.setItem('chef.muted', S.muted ? '1' : '0'); renderMute(); if (!S.muted) chime(); };

/* ---------- tabs ---------- */
function setTab(t) {
  S.tab = t;
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  ['orders', 'archive', 'sales', 'settings', 'deals'].forEach((k) => { $('#tab-' + k).hidden = k !== t; });
  if (t === 'sales') loadAnalytics();
  if (t === 'settings') loadCatalog(false);
  if (t === 'deals') loadDeals();
  renderAll();
}
$$('#tabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.tab)));

/* ---------- orders ---------- */
async function loadOrders() {
  try {
    const d = await api('/api/chef/orders');
    const list = d.orders; S.resetAt = d.profitResetAt;
    const pend = list.filter((o) => o.status === 'pending' && !o.isArchived).map((o) => o.orderCode);
    if (S.known === null) S.known = new Set(list.map((o) => o.orderCode));
    else {
      let fresh = false;
      list.forEach((o) => { if (!S.known.has(o.orderCode)) { S.known.add(o.orderCode); S.newCodes.add(o.orderCode); fresh = true; } });
      if (fresh) { chime(); toast('🔔 طلب جديد وصل!'); }
    }
    void pend;
    const sig = JSON.stringify(list.map((o) => [o.id, o.status, o.isArchived, o.relay.status, o.updatedAt])) + S.filter + [...S.newCodes];
    S.orders = list;
    if (sig !== S.sigOrders) { S.sigOrders = sig; renderAll(); }
  } catch {}
}
const active = () => S.orders.filter((o) => !o.isArchived);

function renderAll() { renderPills(); renderOrders(); renderArchive(); if (S.tab === 'sales') renderSales(); $('#cntOrders').textContent = active().filter((o) => o.status === 'pending').length; }

function renderPills() {
  const a = active();
  const defs = [['all', 'الكل'], ['pending', 'قيد الانتظار'], ['in_progress', 'جاري التحضير'], ['finished', 'تم التنفيذ'], ['rejected', 'مرفوض']];
  $('#pills').innerHTML = defs.map(([k, l]) => `<button data-f="${k}" class="${S.filter === k ? 'on' : ''}">${l}<b>${k === 'all' ? a.length : a.filter((o) => o.status === k).length}</b></button>`).join('');
  $$('#pills button').forEach((b) => (b.onclick = () => { S.filter = b.dataset.f; S.sigOrders = ''; renderAll(); }));
}

function orderCard(o) {
  const pickup = o.fulfillmentType === 'pickup';
  const rel = o.relay || { status: 'none' };
  const relBtn = S.relayMode === 'webhook'
    ? `<button class="mini" data-act="relay" data-code="${o.orderCode}">${rel.status === 'failed' ? 'إعادة المحاولة' : 'إرسال لواتساب'}</button>`
    : rel.waUrl ? `<a class="mini" href="${esc(rel.waUrl)}" target="_blank" rel="noopener" data-act="wa" data-code="${o.orderCode}">${rel.status === 'sent' ? 'إعادة الإرسال' : 'إرسال عبر واتساب'}</a>` : '';
  const btns = [];
  if (o.status === 'pending') btns.push(`<button class="btn btn-gold" data-act="start" data-id="${o.id}">بدء التحضير</button>`);
  if (o.status === 'pending' || o.status === 'in_progress') btns.push(`<button class="btn btn-gold" data-act="finish" data-id="${o.id}">تم التنفيذ / مدفوع</button>`, `<button class="btn btn-danger" data-act="reject" data-id="${o.id}">رفض</button>`);
  if (o.status === 'finished' || o.status === 'rejected') btns.push(`<button class="btn btn-outline" data-act="archive" data-id="${o.id}">أرشفة</button>`);
  btns.push(`<button class="btn btn-outline" data-act="print" data-id="${o.id}">🖨 طباعة</button>`);
  return `<article class="o-card ${S.newCodes.has(o.orderCode) ? 'new' : ''}" data-code="${o.orderCode}">
    <div class="o-top"><b>${o.orderCode}</b><span class="st ${o.status}">${ST[o.status]}</span></div>
    <div class="o-row"><span class="o-time">${dt(o.createdAt)}</span><span class="badge-f ${o.fulfillmentType}">${pickup ? '🏪 استلام من الفرع' : '🛵 توصيل'}</span>${o.isPaid ? '<span class="badge-f" style="background:#0f4a2f;color:#6ff0b0">مدفوع</span>' : ''}</div>
    <div class="o-row">👤 ${esc(o.customerName)} <a href="tel:${esc(o.customerPhone)}">${esc(o.customerPhone)}</a><button class="mini" data-act="copy" data-v="${esc(o.customerPhone)}">نسخ</button></div>
    <div class="o-row">📍 ${pickup ? '<b>استلام من الفرع</b>' : esc(o.deliveryAddress)}</div>
    ${o.deliveryNotes ? `<div class="o-note">📝 ${esc(o.deliveryNotes)}</div>` : ''}
    ${o.status === 'rejected' && o.rejectionReason ? `<div class="reject-note">سبب الرفض: ${esc(o.rejectionReason)}</div>` : ''}
    <table class="o-items">${o.items.map((i) => `<tr><td>${fmt(i.qty)} × ${esc(i.name)}</td><td>${money(i.unitPrice * i.qty)}</td></tr>`).join('')}</table>
    <div class="o-tot"><span>المجموع</span><span>${money(o.subtotal)}</span></div>
    <div class="o-tot"><span>التوصيل</span><span>${o.deliveryFee ? money(o.deliveryFee) : 'مجاناً'}</span></div>
    <div class="o-tot grand"><span>الإجمالي</span><span>${money(o.grandTotal)}</span></div>
    <div class="o-row">💳 ${PAY[o.paymentMethod] || o.paymentMethod}${o.senderWalletPhone ? ` — من: <a href="tel:${esc(o.senderWalletPhone)}">${esc(o.senderWalletPhone)}</a>` : ''}${o.hasReceipt ? `<button class="mini" data-act="receipt" data-id="${o.id}">عرض الإيصال</button>` : ''}</div>
    <div class="relay-row"><span>واتساب: <span class="rs ${rel.status}">${RS[rel.status] || rel.status}</span>${rel.lastError ? ` <small class="muted">(${esc(rel.lastError)})</small>` : ''}</span>${relBtn}</div>
    <div class="o-actions">${btns.join('')}</div></article>`;
}

function renderOrders() {
  const list = active().filter((o) => S.filter === 'all' || o.status === S.filter);
  $('#ordersGrid').innerHTML = list.length ? list.map(orderCard).join('') : '<p class="muted">لا توجد طلبات.</p>';
}

async function patchOrder(id, body) {
  try { await api('/api/chef/orders/' + id, { method: 'PATCH', body: JSON.stringify(body) }); S.sigOrders = ''; await loadOrders(); bc && bc.postMessage({ t: 'orders' }); } catch (e) { toast(e.message, 'err'); }
}

$('#ordersGrid').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, id = Number(b.dataset.id);
  const o = S.orders.find((x) => x.id === id || x.orderCode === b.dataset.code);
  if (act === 'start') patchOrder(id, { action: 'start' });
  else if (act === 'finish') patchOrder(id, { action: 'finish' });
  else if (act === 'archive') patchOrder(id, { action: 'archive' });
  else if (act === 'reject') { S.rejectId = id; $('#rjReason').value = ''; rjModal.open(); }
  else if (act === 'print') printOrder(o);
  else if (act === 'receipt') openReceipt(o);
  else if (act === 'copy') copyText(b.dataset.v, b);
  else if (act === 'wa') { api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'mark-sent', orderId: b.dataset.code }) }).then(loadOrders).catch(() => {}); }
  else if (act === 'relay') {
    b.disabled = true;
    try { const r = await api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'send', orderId: b.dataset.code }) }); toast(r.ok ? 'تم الإرسال ✓' : 'فشل الإرسال: ' + (r.error || ''), r.ok ? '' : 'err'); } catch (ex) { toast(ex.message, 'err'); }
    b.disabled = false; S.sigOrders = ''; loadOrders();
  }
});
$$('#rjModal [data-close]').forEach((b) => (b.onclick = () => rjModal.close()));
$('#rjOk').onclick = async () => {
  const reason = $('#rjReason').value.trim(); if (!reason) { toast('سبب الرفض مطلوب', 'err'); return; }
  rjModal.close(); await patchOrder(S.rejectId, { action: 'reject', reason });
};

/* ---------- receipt modal ---------- */
$$('#rcModal [data-close]').forEach((b) => (b.onclick = () => rcModal.close()));
async function openReceipt(o) {
  $('#rcTitle').textContent = 'إيصال ' + o.orderCode; $('#rcBody').innerHTML = '<div class="spinner" style="margin:30px auto"></div>'; rcModal.open();
  try {
    const d = await api(`/api/chef/orders/${o.id}/receipt`);
    if (!d.receiptImage) { $('#rcBody').innerHTML = '<p class="muted">لا يوجد إيصال.</p>'; return; }
    $('#rcBody').innerHTML = `<img src="${esc(d.receiptImage)}" alt="" referrerpolicy="no-referrer" style="max-width:100%;max-height:65dvh;border-radius:12px"><div style="margin-top:10px"><button class="btn btn-gold" id="rcDl">تحميل PNG</button></div>`;
    $('#rcDl').onclick = () => downloadPng(d.receiptImage, `receipt-${o.orderCode}.png`);
  } catch (e) { $('#rcBody').innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
function downloadPng(src, name) {
  const img = new Image(); img.crossOrigin = 'anonymous';
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
    c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }, 'image/png');
  };
  img.onerror = () => window.open(src, '_blank'); img.src = src;
}

/* ---------- print 80mm ---------- */
function printOrder(o) {
  if (!o) return;
  const pickup = o.fulfillmentType === 'pickup'; const sup = S.settings ? S.settings.supportNumber : '';
  $('#printArea').innerHTML = `<img class="pl" src="${LOGO}" alt="" referrerpolicy="no-referrer"><h2>ابو حبيبة - للمشويات</h2><div class="ctr">${esc(o.orderCode)}</div><div class="ctr">${new Date(o.createdAt).toLocaleString('ar-EG')}</div><hr>
    <div><b>${pickup ? 'استلام من الفرع' : 'توصيل'}</b></div><div>العميل: ${esc(o.customerName)}</div><div>الهاتف: ${esc(o.customerPhone)}</div>${pickup ? '' : `<div>العنوان: ${esc(o.deliveryAddress)}</div>`}${o.deliveryNotes ? `<div>ملاحظات: ${esc(o.deliveryNotes)}</div>` : ''}<div>الدفع: ${PAY[o.paymentMethod] || o.paymentMethod}</div><hr>
    <table><tr><th>الصنف</th><th>كمية</th><th>إجمالي</th></tr>${o.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${fmt(i.qty)}</td><td>${fmt(i.unitPrice * i.qty)}</td></tr>`).join('')}</table><hr>
    <div>المجموع: ${fmt(o.subtotal)} ج.م</div><div>التوصيل: ${fmt(o.deliveryFee)} ج.م</div><div class="tot">الإجمالي: ${fmt(o.grandTotal)} ج.م</div><hr><div class="ctr">خدمة العملاء: ${esc(sup)}</div><div class="ctr">شكراً لطلبكم ❤</div>`;
  const img = $('#printArea img'); const go = () => setTimeout(() => window.print(), 50);
  if (img.complete) go(); else { img.onload = go; img.onerror = go; }
}

/* ---------- archive ---------- */
function renderArchive() {
  const list = S.orders.filter((o) => o.isArchived);
  S.sel = new Set([...S.sel].filter((id) => list.some((o) => o.id === id)));
  $('#archTbl').innerHTML = `<thead><tr><th></th><th>الطلب</th><th>الحالة</th><th>العميل</th><th>الإجمالي</th><th>الدفع</th><th>التاريخ</th><th></th></tr></thead><tbody>${list.map((o) => `<tr><td><input type="checkbox" data-sel="${o.id}" ${S.sel.has(o.id) ? 'checked' : ''}></td><td><b>${o.orderCode}</b></td><td><span class="st ${o.status}">${ST[o.status]}</span></td><td>${esc(o.customerName)}</td><td>${money(o.grandTotal)}</td><td>${PAY[o.paymentMethod] || ''}</td><td>${dt(o.createdAt)}</td><td>${o.hasReceipt ? `<button class="mini" data-a="rc" data-id="${o.id}">الإيصال</button> ` : ''}<button class="mini" data-a="pr" data-id="${o.id}">طباعة</button> <button class="mini" data-a="del" data-id="${o.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">الأرشيف فارغ</td></tr>'}</tbody>`;
  $('#selAll').checked = list.length > 0 && S.sel.size === list.length;
}
$('#archTbl').addEventListener('click', async (e) => {
  const cb = e.target.closest('[data-sel]'); if (cb) { const id = Number(cb.dataset.sel); cb.checked ? S.sel.add(id) : S.sel.delete(id); $('#selAll').checked = S.sel.size === S.orders.filter((o) => o.isArchived).length; return; }
  const b = e.target.closest('[data-a]'); if (!b) return; const id = Number(b.dataset.id); const o = S.orders.find((x) => x.id === id);
  if (b.dataset.a === 'rc') openReceipt(o); else if (b.dataset.a === 'pr') printOrder(o);
  else if (b.dataset.a === 'del' && confirm('حذف الطلب نهائياً من الأرشيف؟')) { await api('/api/chef/orders/' + id, { method: 'DELETE' }).catch((x) => toast(x.message, 'err')); S.sigOrders = ''; loadOrders(); }
});
$('#selAll').onchange = (e) => { const list = S.orders.filter((o) => o.isArchived); S.sel = e.target.checked ? new Set(list.map((o) => o.id)) : new Set(); renderArchive(); };
$('#bulkDel').onclick = async () => { if (!S.sel.size) return toast('حدد طلبات أولاً', 'err'); if (!confirm(`حذف ${S.sel.size} طلب؟`)) return; await api('/api/chef/orders', { method: 'POST', body: JSON.stringify({ ids: [...S.sel] }) }); S.sel.clear(); S.sigOrders = ''; loadOrders(); toast('تم الحذف'); };
$('#clearArch').onclick = async () => { if (!confirm('مسح كل الأرشيف؟')) return; await api('/api/chef/orders', { method: 'POST', body: JSON.stringify({ all: true }) }); S.sigOrders = ''; loadOrders(); toast('تم مسح الأرشيف'); };

/* ---------- sales & profits ---------- */
async function loadAnalytics() { try { const d = await api('/api/chef/analytics'); S.analytics = d.orders; S.resetAt = d.profitResetAt; renderSales(); } catch {} }
function periodStart() {
  const n = new Date(); const d = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  if (S.period === '7') d.setDate(d.getDate() - 6); else if (S.period === '30') d.setDate(d.getDate() - 29);
  return d.getTime();
}
function renderSales() {
  $('#periods').innerHTML = [['today', 'اليوم'], ['7', 'آخر 7 أيام'], ['30', 'آخر 30 يوم']].map(([k, l]) => `<button data-p="${k}" class="${S.period === k ? 'on' : ''}">${l}</button>`).join('');
  $$('#periods button').forEach((b) => (b.onclick = () => { S.period = b.dataset.p; renderSales(); }));
  $$('#subTabs button').forEach((b) => { b.classList.toggle('on', b.dataset.sub === S.sub); b.onclick = () => { S.sub = b.dataset.sub; renderSales(); }; });
  $('#resetNote').textContent = S.resetAt ? 'فترة المحاسبة الحالية تبدأ من: ' + dt(S.resetAt) : '';
  const from = Math.max(periodStart(), S.resetAt ? new Date(S.resetAt).getTime() : 0);
  const list = S.analytics.filter((o) => o.completedAt && new Date(o.completedAt).getTime() >= from);
  const rev = list.reduce((a, o) => a + o.grandTotal, 0), prof = list.reduce((a, o) => a + o.totalProfit, 0);
  const qty = list.reduce((a, o) => a + o.items.reduce((x, i) => x + i.qty, 0), 0);
  $('#kpis').innerHTML = [['إجمالي المبيعات', money(rev)], ['صافي الربح', money(prof)], ['هامش الربح', (rev ? (prof / rev) * 100 : 0).toFixed(1) + '%'], ['الطلبات المكتملة', fmt(list.length)], ['إجمالي القطع المباعة', fmt(qty)]].map(([l, v]) => `<div class="kpi"><small>${l}</small><b>${v}</b></div>`).join('');
  if (S.sub === 'orders') {
    $('#salesTbl').innerHTML = `<thead><tr><th>الطلب</th><th>العميل</th><th>النوع</th><th>المجموع</th><th>التوصيل</th><th>الإجمالي</th><th>الربح</th><th>وقت الإنهاء</th><th></th></tr></thead><tbody>${list.map((o) => `<tr><td><b>${o.orderCode}</b></td><td>${esc(o.customerName)}</td><td>${o.fulfillmentType === 'pickup' ? 'فرع' : 'توصيل'}</td><td>${money(o.subtotal)}</td><td>${money(o.deliveryFee)}</td><td>${money(o.grandTotal)}</td><td>${money(o.totalProfit)}</td><td>${dt(o.completedAt)}</td><td><button class="mini" data-pr="${o.id}">طباعة</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">لا توجد بيانات</td></tr>'}</tbody>`;
    $$('#salesTbl [data-pr]').forEach((b) => (b.onclick = () => printOrder({ ...list.find((o) => o.id === Number(b.dataset.pr)), }))); 
  } else {
    const rows = []; list.forEach((o) => o.items.forEach((i) => rows.push({ o, i })));
    const tq = rows.reduce((a, r) => a + r.i.qty, 0), tl = rows.reduce((a, r) => a + r.i.qty * r.i.unitPrice, 0), tp = rows.reduce((a, r) => a + r.i.qty * r.i.unitProfitSnapshot, 0);
    $('#salesTbl').innerHTML = `<thead><tr><th>المنتج</th><th>القسم</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>ربح الوحدة</th><th>إجمالي الربح</th><th>الطلب</th><th>وقت البيع</th></tr></thead><tbody>${rows.map(({ o, i }) => `<tr><td>${esc(i.name)}</td><td>${esc(i.category)}</td><td>${fmt(i.qty)}</td><td>${money(i.unitPrice)}</td><td>${money(i.qty * i.unitPrice)}</td><td>${money(i.unitProfitSnapshot)}</td><td>${money(i.qty * i.unitProfitSnapshot)}</td><td>${o.orderCode}</td><td>${dt(o.completedAt)}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">لا توجد بيانات</td></tr>'}</tbody><tfoot><tr><td colspan="2">المجموع</td><td>${fmt(tq)}</td><td></td><td>${money(tl)}</td><td></td><td>${money(tp)}</td><td colspan="2"></td></tr></tfoot>`;
  }
}
$('#resetProfit').onclick = async () => { if (!confirm('بدء فترة محاسبة جديدة؟ (لن تُحذف الطلبات)')) return; await api('/api/chef/settings', { method: 'PUT', body: JSON.stringify({ resetProfit: true }) }); await loadAnalytics(); toast('تم تصفير العداد'); };

/* ---------- settings ---------- */
async function loadSettings() {
  try {
    const s = await api('/api/chef/settings'); S.settings = s;
    renderChips();
    if (!S.dirty) fillSettings(s); else { renderSwitches(s); }
  } catch {}
}
function renderChips() {
  const s = S.settings; if (!s) return;
  const c = $('#chipStore'); c.textContent = s.isOpen ? '🟢 المتجر مفتوح' : '🔴 المتجر مغلق'; c.className = 'chip ' + (s.isOpen ? 'ok' : 'bad');
  const w = $('#chipWa'); const m = { connected: ['متصل', 'ok'], manual: ['وضع يدوي', 'warn'], qr: ['QR جاهز', 'warn'], disconnected: ['غير متصل', 'bad'] }[S.relayConn] || ['—', 'warn'];
  w.textContent = 'واتساب: ' + m[0]; w.className = 'chip ' + m[1];
}
function renderSwitches(s) {
  $('#swOpen').checked = s.isOpen; $('#swOpen').disabled = s.autoScheduleEnabled;
  $('#swAuto').checked = s.autoScheduleEnabled; $('#autoNote').hidden = !s.autoScheduleEnabled;
  $('#openLbl').textContent = s.isOpen ? 'مفتوح' : 'مغلق';
}
function fillSettings(s) {
  renderSwitches(s);
  $('#sOpen').value = s.openTime; $('#sClose').value = s.closeTime; $('#sFee').value = s.deliveryFee;
  $('#sTransfer').value = s.transferNumber; $('#sSupport').value = s.supportNumber; $('#sNote').value = s.customerNote;
  buildTz(s);
}
$$('#settingsForm input, #settingsForm textarea').forEach((i) => i.addEventListener('input', () => { S.dirty = true; $('#saveState').textContent = 'تعديلات غير محفوظة'; }));
async function putSettings(body) { const s = await api('/api/chef/settings', { method: 'PUT', body: JSON.stringify(body) }); S.settings = s; renderChips(); return s; }
$('#swOpen').onchange = async (e) => { try { const s = await putSettings({ isOpen: e.target.checked }); renderSwitches(s); S.sigOrders = ''; loadOrders(); toast(s.isOpen ? 'تم فتح المتجر' : 'تم إغلاق المتجر وتفريغ الأرشيف'); } catch (x) { toast(x.message, 'err'); } };
$('#swAuto').onchange = async (e) => { try { const s = await putSettings({ autoScheduleEnabled: e.target.checked }); renderSwitches(s); toast(e.target.checked ? 'تم تفعيل الجدولة' : 'تم إيقاف الجدولة'); } catch (x) { toast(x.message, 'err'); } };
$('#settingsForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const s = await putSettings({ openTime: $('#sOpen').value, closeTime: $('#sClose').value, deliveryFee: Number($('#sFee').value), transferNumber: $('#sTransfer').value, supportNumber: $('#sSupport').value, customerNote: $('#sNote').value });
    S.dirty = false; fillSettings(s); $('#saveState').textContent = 'تم الحفظ ✓'; toast('تم حفظ الإعدادات');
  } catch (x) { toast(x.message, 'err'); }
};
function buildTz(s) {
  const cs = $('#tzCountry'); const cur = findByTz(s.scheduleTimezone);
  const code = (COUNTRIES.find((c) => c.code === s.scheduleCountry) || (cur && cur.country) || COUNTRIES[0]).code;
  if (!cs.options.length) cs.innerHTML = COUNTRIES.map((c) => `<option value="${c.code}">${c.name}</option>`).join('');
  cs.value = code; fillCities(code, s.scheduleCity, s.scheduleTimezone); tickTz();
}
function fillCities(code, city, tz) {
  const c = COUNTRIES.find((x) => x.code === code); $('#tzCityLbl').textContent = c.label;
  $('#tzCity').innerHTML = c.zones.map((z, i) => `<option value="${i}">${z.name}</option>`).join('');
  let idx = c.zones.findIndex((z) => z.name === city); if (idx < 0) idx = Math.max(0, c.zones.findIndex((z) => z.tz === tz));
  $('#tzCity').value = String(idx);
}
function tickTz() {
  const s = S.settings; if (!s) return;
  const c = COUNTRIES.find((x) => x.code === s.scheduleCountry); $('#tzLabel').textContent = `🌍 ${c ? c.name + ' — ' : ''}${s.scheduleCity && !s.scheduleCity.includes('/') ? s.scheduleCity : s.scheduleTimezone}`;
  $('#tzClock').textContent = clockIn(s.scheduleTimezone);
}
setInterval(tickTz, 1000);
$('#tzBtn').onclick = () => { $('#tzPick').hidden = !$('#tzPick').hidden; };
$('#tzCountry').onchange = (e) => { fillCities(e.target.value, '', ''); saveTz(); };
$('#tzCity').onchange = saveTz;
async function saveTz() {
  const c = COUNTRIES.find((x) => x.code === $('#tzCountry').value); const z = c.zones[Number($('#tzCity').value)];
  try { await putSettings({ scheduleCountry: c.code, scheduleCity: z.name, scheduleTimezone: z.tz }); tickTz(); toast('تم تحديث المنطقة الزمنية'); loadSettings(); } catch (x) { toast(x.message, 'err'); }
}
async function loadCatalog(fresh) {
  try {
    const d = await api('/api/chef/catalog' + (fresh ? '?fresh=1' : ''));
    $('#catTbl').innerHTML = `<thead><tr><th>المنتج</th><th>القسم</th><th>السعر</th><th>التكلفة</th><th>الربح</th><th>صور</th></tr></thead><tbody>${d.products.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.category)}</td><td>${money(p.price)}</td><td>${money(p.cost)}</td><td>${money(p.profit)}</td><td>${p.images.length}</td></tr>`).join('')}</tbody>`;
    if (fresh) toast('تم التحديث من Google Sheets ✓');
  } catch (e) { toast('تعذر تحميل المنيو', 'err'); }
}
$('#refreshCat').onclick = () => loadCatalog(true);

/* ---------- deals ---------- */
let dealImage = '';
function compress(file, max = 1280) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const r = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = rej; img.src = url;
  });
}
function setPrev(src) { dealImage = src; const p = $('#dPrev'); p.hidden = !src; if (src) p.src = src; }
$('#dImgFile').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 8 * 1024 * 1024) return toast('الصورة أكبر من 8MB', 'err'); try { setPrev(await compress(f)); $('#dImgUrl').value = ''; } catch { toast('تعذرت قراءة الصورة', 'err'); } };
$('#dImgUrl').oninput = (e) => { const v = e.target.value.trim(); setPrev(/^https?:\/\/\S+$/i.test(v) ? v : ''); };
$('#dealForm').onsubmit = async (e) => {
  e.preventDefault(); const err = $('#dErr'); err.hidden = true;
  try {
    await api('/api/chef/deals', { method: 'POST', body: JSON.stringify({ imageUrl: dealImage, name: $('#dName').value, description: $('#dDesc').value, price: Number($('#dPrice').value), originalPrice: Number($('#dOrig').value), durationHours: Number($('#dHours').value) }) });
    e.target.reset(); setPrev(''); toast('تم نشر العرض ✓'); loadDeals(); bc && bc.postMessage({ t: 'deals' });
  } catch (x) { err.textContent = x.message; err.hidden = false; }
};
async function loadDeals() {
  try {
    const d = await api('/api/chef/deals');
    $('#dealsActive').innerHTML = d.active.length ? d.active.map((x) => `<div class="deal-row"><img src="${esc(x.imageUrl)}" referrerpolicy="no-referrer" alt=""><div><b>${esc(x.name)}</b><div class="muted">${money(x.price)} بدلاً من ${money(x.originalPrice)} — ينتهي ${dt(x.expiresAt)}</div></div><button class="btn btn-outline sm" data-end="${x.id}">إنهاء الآن</button></div>`).join('') : '<p class="muted">لا توجد عروض نشطة.</p>';
    $('#dealsArch').innerHTML = `<thead><tr><th>العرض</th><th>السعر</th><th>السبب</th><th>أُرشف في</th><th></th></tr></thead><tbody>${d.archive.map((x) => `<tr><td>${esc(x.name)}</td><td>${money(x.price)}</td><td>${x.archiveReason === 'manual' ? 'إنهاء يدوي' : 'انتهت المدة'}</td><td>${dt(x.archivedAt)}</td><td><button class="mini" data-del="${x.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">الأرشيف فارغ</td></tr>'}</tbody>`;
  } catch {}
}
$('#tab-deals').addEventListener('click', async (e) => {
  const en = e.target.closest('[data-end]'), de = e.target.closest('[data-del]');
  if (en) { await api('/api/chef/deals/' + en.dataset.end, { method: 'PATCH' }); loadDeals(); toast('تم إنهاء العرض'); }
  if (de) { await api('/api/chef/deals/' + de.dataset.del, { method: 'DELETE' }); loadDeals(); }
});
$('#clearDeals').onclick = async () => { if (!confirm('مسح أرشيف العروض؟')) return; await api('/api/chef/deals', { method: 'DELETE' }); loadDeals(); };

/* ---------- relay status chip ---------- */
async function loadRelay() {
  try { const r = await api('/api/chef/relay'); const was = S.relayMode; S.relayMode = r.mode; S.relayConn = r.connection; renderChips(); if (was !== r.mode) { S.sigOrders = ''; renderAll(); } } catch {}
}

/* ---------- boot ---------- */
function start() {
  renderMute(); S.known = null;
  loadOrders(); loadSettings(); loadRelay();
  S.timers.push(setInterval(() => { loadOrders(); loadSettings(); if (S.tab === 'deals') loadDeals(); if (S.tab === 'sales') loadAnalytics(); }, 4000));
  S.timers.push(setInterval(loadRelay, 12000));
  if (bc) bc.onmessage = (e) => { if (e.data.t === 'orders') loadOrders(); };
  document.addEventListener('click', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {} }, { once: true });
}
initAuth(start, () => { S.timers.forEach(clearInterval); S.timers = []; });
