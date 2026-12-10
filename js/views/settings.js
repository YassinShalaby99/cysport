// Settings: goal alerts, start with Windows, the phone address and data status.
import { get, post } from '../api.js';
import { html, ic, img, mount, skeleton, toast } from '../ui.js';
import { syncFavs } from '../prefs.js';

const TYPES = [
  ['soon', 'قبل المباراة بربع ساعة', 'مع القنوات الناقلة إن وُجدت'],
  ['start', 'انطلاق المباراة', ''],
  ['goal', 'الأهداف', 'مع اسم الهدّاف والدقيقة، وإلغاء الهدف بعد المراجعة'],
  ['red', 'البطاقات الحمراء', 'مع اسم اللاعب المطرود'],
  ['end', 'نهاية المباراة', 'النتيجة النهائية وركلات الترجيح'],
];

const sw = (key, on, disabled, label) => html`<span class="sw"><input type="checkbox" role="switch" aria-label="${label}" data-key="${key}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><i></i></span>`;

const ago = (iso) => {
  if (!iso) return '—';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'الآن';
  if (min < 60) return `منذ ${min} د`;
  const h = Math.round(min / 60);
  return h < 48 ? `منذ ${h} س` : `منذ ${Math.round(h / 24)} يوم`;
};

export async function render(el, _params, ctx) {
  let p = null;
  let status = null;
  let busy = false;

  async function load() {
    const [r, s] = await Promise.all([syncFavs(), get('/api/status', { force: true }).catch(() => null)]);
    p = r.prefs;
    status = s;
  }

  let follow = null;
  const favChip = (t) => html`<a class="chip" href="#/team/${t.id}">${img(t.logo, t.name)}${t.name}</a>`;

  // The phone app has no goal alerts, Windows start or phone address: its own favourites and season instead.
  function drawApp() {
    const favs = p.favTeams;
    const st = status?.store;
    const sync = status?.sync;
    const meta = st?.meta || {};
    const comp = (l) => {
      const m = meta[l.id] || {};
      const state = sync?.running === l.id ? 'يُحمَّل الآن…'
        : m.syncedAt ? `${ago(m.syncedAt)} · ${(m.count ?? 0).toLocaleString('en')} مباراة`
          : m.error ? html`<span class="warn">تعذر التحميل، سيُعاد المحاولة</span>` : 'لم تُحمَّل بعد';
      return html`<a class="set-row comp" href="#/league/${l.id}">${img(l.logo, l.ar)}<div><b>${l.ar}</b><small>${state}</small></div></a>`;
    };
    mount(el, html`<div class="page-head"><h1>${ic('gear')}الإعدادات</h1><span class="sub">البيانات والمفضلة</span></div>

      <section class="card-block set-card">
        <div class="set-head">${ic('star')}<div><h2>فرقك المفضلة</h2>
          <p>محفوظة على هذا الهاتف، وتظهر مبارياتها أولاً في صفحة اليوم.</p></div></div>
        <div class="set-foot"><div class="fav-chips">${favs.length
          ? favs.map(favChip)
          : html`<span class="lbl">لم تختر فرقاً مفضلة بعد. اضغط النجمة في صفحة أي فريق أو مباراة.</span>`}
          <a class="chip ghost" href="#/favorites">${ic('star')}إدارة المفضلة</a></div></div>
      </section>

      <section class="card-block set-card">
        <div class="set-head">${ic('database')}<div><h2>البيانات</h2>
          <p>من 365Scores مباشرة: كل 15 ثانية أثناء المباريات والتطبيق مفتوح، والموسم كاملاً مرة كل يوم.</p></div>
          <button class="btn" id="syncNow">${ic('refresh')}تحديث الآن</button></div>
        <div class="set-stats four">
          <div><b>${st ? st.matches.toLocaleString('en') : '—'}</b><small>مباراة محفوظة</small></div>
          <div><b>${sync ? `${sync.done}/${sync.total}` : '—'}</b><small>بطولة محدَّثة</small></div>
          <div><b>${ago(status?.live?.lastTick)}</b><small>آخر تحديث مباشر</small></div>
          <div><b>${status ? (status.upstream?.ok ? 'متصل' : 'غير متصل') : '—'}</b><small>مصدر البيانات</small></div>
        </div>
        <div class="set-list comps">${ctx.leagues.map(comp)}</div>
      </section>`);
    el.querySelector('#syncNow').addEventListener('click', syncNow);
    // While the season downloads, follow it here (the page polls only when matches change).
    clearTimeout(follow);
    if (sync && sync.done < sync.total) {
      follow = setTimeout(async () => {
        if (!ctx.alive()) return;
        status = await get('/api/status', { force: true }).catch(() => status);
        if (ctx.alive()) draw();
      }, 3000);
    }
  }

  async function syncNow(e) {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await post('/api/sync', {});
      toast('جارٍ تحديث بيانات الموسم');
      status = await get('/api/status', { force: true }).catch(() => status);
    } catch {
      toast('تعذر بدء التحديث');
    }
    if (ctx.alive()) draw();
  }

  function draw() {
    if (p.app) return drawApp();
    const a = p.settings?.alerts || {};
    const off = !p.canEdit;
    const favs = p.favTeams;
    const st = status?.store;
    mount(el, html`<div class="page-head"><h1>${ic('gear')}الإعدادات</h1><span class="sub">التنبيهات والتشغيل</span></div>
      ${off ? html`<div class="note warn">${ic('info')}<span>تُغيَّر هذه الإعدادات من الكمبيوتر الذي يعمل عليه CySport فقط. يمكنك من هنا إضافة الفرق للمفضلة.</span></div>` : ''}

      <section class="card-block set-card">
        <div class="set-head">${ic('bell')}<div><h2>تنبيهات المباريات</h2>
          <p>إشعارات ويندوز على هذا الكمبيوتر لمباريات فرقك المفضلة، حتى والنافذة مغلقة.</p></div>
          ${sw('enabled', a.enabled, off, 'تنبيهات المباريات')}</div>
        <div class="set-list ${a.enabled ? '' : 'muted'}">
          ${TYPES.map(([k, t, d]) => html`<label class="set-row"><div><b>${t}</b>${d ? html`<small>${d}</small>` : ''}</div>${sw(k, a[k], off || !a.enabled, t)}</label>`)}
        </div>
        <div class="set-foot">
          <div class="fav-chips">${favs.length
            ? html`<span class="lbl">التنبيهات لـ ${favs.length} ${favs.length === 1 ? 'فريق' : 'فرق'}:</span>${favs.map(favChip)}`
            : html`<span class="lbl warn">${ic('star')}لم تختر فرقاً مفضلة بعد، فلن تصلك تنبيهات. اضغط النجمة في صفحة أي فريق أو مباراة.</span>`}
            <a class="chip ghost" href="#/favorites">${ic('star')}إدارة المفضلة</a></div>
          ${off ? '' : html`<button class="btn" id="testAlert">${ic('bell')}إرسال تنبيه تجريبي</button>`}
        </div>
      </section>

      <section class="card-block set-card">
        <div class="set-head">${ic('power')}<div><h2>التشغيل مع ويندوز</h2>
          <p>يعمل CySport في الخلفية بلا نافذة عند تسجيل الدخول، فتصل التنبيهات ويعمل رابط الهاتف دائماً. افتح النافذة متى شئت من اختصار CySport.</p></div>
          ${p.autostart === null ? html`<span class="sub">غير متاح</span>` : sw('autostart', p.autostart, off, 'التشغيل مع ويندوز')}</div>
      </section>

      <section class="card-block set-card">
        <div class="set-head">${ic('phone')}<div><h2>على هاتفك</h2>
          <p>افتح هذا الرابط في متصفح الهاتف وهو على نفس شبكة الواي فاي، ثم "إضافة إلى الشاشة الرئيسية".</p></div></div>
        <div class="set-foot">${p.lanUrls.length
          ? p.lanUrls.map((u) => html`<code class="url" dir="ltr">${u}</code>`)
          : html`<span class="lbl">لا توجد شبكة محلية متصلة الآن.</span>`}</div>
      </section>

      <section class="card-block set-card">
        <div class="set-head">${ic('database')}<div><h2>البيانات</h2>
          <p>من 365Scores، تُحدَّث كل 15 ثانية أثناء المباريات وكل 3 دقائق في غيرها.</p></div></div>
        <div class="set-stats">
          <div><b>${st ? st.matches.toLocaleString('en') : '—'}</b><small>مباراة محفوظة</small></div>
          <div><b>${ago(status?.live?.lastTick)}</b><small>آخر تحديث مباشر</small></div>
          <div><b>${status ? (status.upstream?.ok ? 'متصل' : 'غير متصل') : '—'}</b><small>مصدر البيانات</small></div>
        </div>
      </section>`);

    el.querySelectorAll('input[data-key]').forEach((input) => input.addEventListener('change', () => save(input)));
    el.querySelector('#testAlert')?.addEventListener('click', testAlert);
  }

  async function save(input) {
    if (busy) { input.checked = !input.checked; return; }
    busy = true;
    const k = input.dataset.key;
    const body = k === 'autostart' ? { autostart: input.checked } : { alerts: { [k]: input.checked } };
    try {
      const next = await post('/api/settings', body);
      p = { ...next, favTeams: p.favTeams };
      if (k === 'autostart') toast(p.autostart ? 'سيعمل CySport مع بدء تشغيل ويندوز' : 'لن يعمل CySport تلقائياً مع ويندوز');
    } catch (err) {
      input.checked = !input.checked;
      toast(err.status === 403 ? 'تُغيَّر الإعدادات من الكمبيوتر فقط' : 'تعذر حفظ الإعداد');
    } finally {
      busy = false;
    }
    if (ctx.alive()) draw();
  }

  async function testAlert(e) {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const r = await post('/api/alerts/test', {});
      toast(r.shown ? 'تم الإرسال — انظر أسفل يمين الشاشة' : 'لم يقبل ويندوز الإشعار، تأكد من تفعيل الإشعارات في إعدادات ويندوز');
    } catch {
      toast('تعذر إرسال التنبيه');
    } finally {
      b.disabled = false;
    }
  }

  mount(el, skeleton(3));
  await load();
  if (!ctx.alive()) return;
  draw();
  return { refresh: async () => { await load(); if (ctx.alive()) draw(); } };
}
