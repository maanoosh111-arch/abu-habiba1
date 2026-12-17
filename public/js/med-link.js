import { $, $$, esc, dt, api, toast, initAuth } from './admin-common.js';

const RS = { pending: 'في الانتظار', sending: 'جاري الإرسال', sent: 'تم الإرسال', failed: 'فشل' };
const S = { state: null, filter: 'all', q: '', timers: [], phonesDirty: false };

$$('#tabs button').forEach((b) => (b.onclick = () => {
  $$('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  ['conn', 'queue', 'phones', 'webhook'].forEach((k) => { $('#tab-' + k).hidden = k !== b.dataset.tab; });
}));

async function load() {
  try { S.state = await api('/api/chef/relay'); render(); } catch {}
}

function render() {
  const st = S.state; if (!st) return;
  const webhook = st.mode === 'webhook';
  const chip = $('#chipMode'); chip.textContent = webhook ? '🟢 الإرسال التلقائي مفعّل' : '🟡 وضع الإرسال اليدوي'; chip.className = 'chip ' + (webhook ? 'ok' : 'warn');
  $('#modeText').innerHTML = webhook ? 'الطلبات الجديدة تُرسل تلقائياً إلى جسر واتساب المُعدّ في <code class="k">WHATSAPP_RELAY_URL</code>.' : 'لا يوجد جسر واتساب تلقائي مُعدّ. تُحفظ كل رسالة طلب في الطابور، ويمكنك إرسالها بنقرة واحدة عبر واتساب (wa.me).';
  $('#modeHelp').textContent = webhook
    ? 'كل طلب يُرسل كـ JSON: { orderId, to, jid, message, caption, image } مع الترويسة X-Webhook-Secret = WHATSAPP_RELAY_SECRET.\nإعادة المحاولة تلقائياً: 10ث ← 30ث ← 90ث ← 270ث (حتى 5 محاولات).'
    : 'لتفعيل الإرسال التلقائي مع صورة إيصال التحويل كمرفق حقيقي، اربط خدمة واتساب خارجية (مثل مشروع med-link / Baileys) عبر المتغيرين WHATSAPP_RELAY_URL و WHATSAPP_RELAY_SECRET.\nالتطبيق سيرسل لها نص الطلب + صورة الإيصال (Base64) كـ caption.';
  // queue
  $('#stats').innerHTML = [['الإجمالي', st.stats.total], ['تم الإرسال', st.stats.sent], ['في الانتظار', st.stats.pending], ['فشل', st.stats.failed]].map(([l, v]) => `<div class="kpi"><small>${l}</small><b>${v}</b></div>`).join('');
  $('#qFilter').innerHTML = [['all', 'الكل'], ['pending', 'انتظار'], ['sent', 'تم'], ['failed', 'فشل']].map(([k, l]) => `<button data-f="${k}" class="${S.filter === k ? 'on' : ''}">${l}</button>`).join('');
  $$('#qFilter button').forEach((b) => (b.onclick = () => { S.filter = b.dataset.f; render(); }));
  const list = st.queue.filter((q) => (S.filter === 'all' || q.status === S.filter || (S.filter === 'pending' && q.status === 'sending')) && (!S.q || q.orderId.toLowerCase().includes(S.q)));
  $('#qTbl').innerHTML = `<thead><tr><th>الطلب</th><th>الحالة</th><th>المحاولات</th><th>المصدر</th><th>إيصال</th><th>الوقت</th><th></th></tr></thead><tbody>${list.map((q) => `<tr><td><b>${esc(q.orderId)}</b></td><td><span class="rs ${q.status}">${RS[q.status] || q.status}</span>${q.lastError ? `<div class="muted">${esc(q.lastError)}</div>` : ''}</td><td>${q.attempts}</td><td>${q.source === 'external' ? 'خارجي' : 'داخلي'}</td><td>${q.hasReceipt ? '✓' : '—'}</td><td>${dt(q.createdAt)}</td><td>${webhook ? `<button class="mini" data-retry="${esc(q.orderId)}">${q.status === 'sent' ? 'إعادة إرسال' : 'إعادة المحاولة'}</button>` : `<a class="mini" target="_blank" rel="noopener" href="${esc(q.waUrl)}" data-sent="${esc(q.orderId)}">إرسال عبر واتساب</a>`}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">الطابور فارغ</td></tr>'}</tbody>`;
  $('#events').textContent = st.events.map((e) => `[${dt(e.createdAt)}] ${e.message}`).join('\n') || 'لا أحداث بعد';
  // phones
  if (!S.phonesDirty) { $('#pSender').value = st.config.sender; $('#pRecipient').value = st.config.recipient; $('#pCc').value = st.config.countryCode; }
  $('#pJid').textContent = st.config.recipientJid || '—';
  $('#secState').textContent = st.config.secretConfigured ? 'مُعدّ ✓' : 'غير مُعدّ';
  $('#epUrl').textContent = location.origin + '/887med-link999/api/orders';
}

$('#qSearch').oninput = (e) => { S.q = e.target.value.trim().toLowerCase(); render(); };
$('#qTbl').addEventListener('click', async (e) => {
  const r = e.target.closest('[data-retry]'), s = e.target.closest('[data-sent]');
  if (r) { r.disabled = true; try { const d = await api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'retry', orderId: r.dataset.retry }) }); toast(d.ok ? 'تم الإرسال ✓' : 'فشل: ' + (d.error || ''), d.ok ? '' : 'err'); } catch (x) { toast(x.message, 'err'); } load(); }
  if (s) { api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'mark-sent', orderId: s.dataset.sent }) }).then(load).catch(() => {}); }
});

$$('#phonesForm input').forEach((i) => i.addEventListener('input', () => { S.phonesDirty = true; }));
$('#phonesForm').onsubmit = async (e) => {
  e.preventDefault();
  try { S.state = await api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'config', sender: $('#pSender').value, recipient: $('#pRecipient').value, countryCode: $('#pCc').value }) }); S.phonesDirty = false; render(); toast('تم الحفظ ✓'); } catch (x) { toast(x.message, 'err'); }
};
$('#testForm').onsubmit = async (e) => {
  e.preventDefault(); $('#tLink').hidden = true;
  try {
    const d = await api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'test', to: $('#tTo').value, message: $('#tMsg').value }) });
    if (d.manual) { $('#tLink').href = d.waUrl; $('#tLink').hidden = false; toast('اضغط الزر لفتح واتساب'); } else toast('تم إرسال رسالة الاختبار ✓');
  } catch (x) { toast(x.message, 'err'); }
  load();
};
$('#genSecret').onclick = async () => {
  if (S.state && S.state.config.secretConfigured && !confirm('سيتم إبطال المفتاح القديم. متابعة؟')) return;
  try { const d = await api('/api/chef/relay', { method: 'POST', body: JSON.stringify({ action: 'secret' }) }); const b = $('#secBox'); b.hidden = false; b.textContent = 'المفتاح (احفظه الآن، لن يظهر مرة أخرى):\n' + d.secret; load(); } catch (x) { toast(x.message, 'err'); }
};

initAuth(() => { load(); S.timers.push(setInterval(load, 4000)); }, () => { S.timers.forEach(clearInterval); S.timers = []; });
