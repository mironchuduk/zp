/** @file Точка входа браузера. Связывает API или CSV с расчётами, представлениями, событиями и анимацией. */

let updTime = null;
const pop = $('#pop');
let popFor = null;
/** Выделяет компанию или премии в видимых столбцах. Временные подписи сохраняют исходные итоги для анимации. */
function highlightIncome(key) {
  const svg = $('svg[data-income="main"]');
  if (!svg) return;
  const active = key && key.getAttribute('aria-pressed') !== 'false';
  const amounts = new Map();
  for (const bar of svg.querySelectorAll('.bar')) {
    const { company, month, value } = bar.dataset;
    const match = key?.dataset.k === 'bonus' ? bar.hasAttribute('data-bonus') : company === key?.dataset.k;
    bar.classList.toggle('dimmed', !!active && !match);
    bar.classList.toggle('highlighted', !!active && match);
    if (match) amounts.set(month, (amounts.get(month) || 0) + Number(value));
  }
  // Leave the animated totals intact while showing the selected category.
  svg.querySelectorAll('.category-label').forEach((node) => node.remove());
  for (const label of svg.querySelectorAll('text[data-plot]')) {
    label.style.visibility = active ? 'hidden' : '';
    const amount = amounts.get(label.dataset.plot);
    if (!active || !amount) continue;
    const copy = label.cloneNode(false);
    copy.removeAttribute('data-plot');
    copy.classList.add('category-label');
    copy.style.visibility = '';
    copy.textContent = n0(amount);
    label.after(copy);
  }
}
/** Размещает подсказку у элемента в пределах окна. pin закрепляет её до следующего нажатия. */
function showPop(el, pin) {
  const legend = el.matches('.income-key');
  if (legend || pop.classList.contains('income-summary')) highlightIncome(legend ? el : null);
  pop.classList.toggle('income-summary', legend);
  pop.textContent = el.dataset.ni;
  if (pin && el.matches('.income-key[data-k]')) {
    pop.textContent += '\n' + T(el.getAttribute('aria-pressed') === 'false' ? 'Коснитесь ещё раз, чтобы показать' : 'Коснитесь ещё раз, чтобы скрыть');
  }
  pop.style.display = 'block';
  const r = el.getBoundingClientRect(),
    w = pop.offsetWidth,
    h = pop.offsetHeight,
    x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  let y = legend && r.top >= h + 16 ? r.top - h - 8 : r.bottom + 8;
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
  pop.style.left = x + 'px';
  pop.style.top = y + 'px';
  popFor = pin ? el : null;
}
/** Различает касание и обычный клик, включая браузеры без pointerType в событии click. */
const touchLegendClick = (e) =>
  e.pointerType === 'touch' || (e.detail > 0 && matchMedia('(hover:none)').matches);
/** Убирает подсказку и восстанавливает яркость и суммы всех видимых серий. */
const hidePop = () => {
  if (pop.classList.contains('income-summary')) {
    highlightIncome(null);
    pop.classList.remove('income-summary');
  }
  pop.style.display = 'none';
  popFor = null;
};
/** Закрепляет пояснение по нажатию. Клик мышью по легенде передаёт управление фильтру графика. */
document.addEventListener('click', (e) => {
  const n = e.target.closest && e.target.closest('[data-ni]');
  if (n?.matches('.income-key[data-k]') && !touchLegendClick(e)) return hidePop();
  if (n) {
    popFor === n ? hidePop() : showPop(n, true);
  } else hidePop();
});
/** Открывает пояснения при перемещении фокуса с клавиатуры. */
document.addEventListener('focusin', (e) => {
  if (e.target.matches(':is(.card-hint, .income-key):focus-visible')) showPop(e.target, false);
});
/** Закрывает пояснение после ухода фокуса с кнопки. */
document.addEventListener('focusout', (e) => {
  if (e.target.matches('.card-hint, .income-key')) hidePop();
});
/** Показывает подсказку под курсором, если другая подсказка не закреплена. */
document.addEventListener('mouseover', (e) => {
  const n = e.target.closest && e.target.closest('[data-ni]');
  if (n && !popFor) showPop(n, false);
});
/** Убирает только незакреплённое пояснение при уходе курсора. */
document.addEventListener('mouseout', (e) => {
  const n = e.target.closest && e.target.closest('[data-ni]');
  if (n && !popFor) hidePop();
});
/** По Escape закрывает пояснение и снимает выбор месяца на главной. */
document.addEventListener('keydown', (e) => {
  if (e.key == 'Escape') {
    hidePop();
    if (sel != null) {
      sel = null;
      draw();
    }
  }
});
if (typeof window != 'undefined') addEventListener('scroll', hidePop, true);
let ME = null,
  ENT = [],
  authMode = 'login',
  formId = null,
  lastSnap = '';
/** Определяет, доступен ли серверный режим с личными записями. */
const useApi = () => typeof Api != 'undefined' && Api.enabled(),
  /** Экранирует специальные символы перед подстановкой текста в HTML и атрибуты. */
  esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    ),
  /** Читает серверную дату YYYY-MM-DD в локальном календаре без смещения часового пояса. */
  pdate = (s) => {
    const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(+m[1], m[2] - 1, +m[3]) : null;
  },
  /** Меняет порядок частей даты для предупреждений и экспорта в формате ДД.ММ.ГГГГ. */
  fdot = (s) => (s ? s.split('-').reverse().join('.') : ''),
  /** Показывает локализованную дату или прочерк при отсутствии значения. */
  fdl = (s) => (s ? dt(pdate(s)) : '—'),
  /** Собирает строку даты для формы и API из локальных полей Date. */
  ymd = (d) =>
    d
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      : '',
  /**
   * Преобразует запись API в строку расчёта, сохраняя отдельно исходное и экранированное название компании.
   * @returns {IncomeRow} Строка для Calc.compute.
   */
  toRow = (e) => ({
    id: e.id,
    c: esc(e.company),
    craw: e.company,
    gig: e.type == 'Подработка',
    p: e.type == 'Премия',
    s: pdate(e.start),
    e: pdate(e.end),
    a: +e.amount,
    cur: e.currency || 'USD',
    pay: pdate(e.payDate),
  }),
  /** Сериализует только синхронизируемые настройки в стабильном порядке для сравнения перед записью. */
  snap = () =>
    JSON.stringify(
      Object.fromEntries(
        Object.keys(localStorage)
          .filter((k) => /^(h|i|d|cur|lang|theme)$|^ord_|^oc_/.test(k))
          .sort()
          .map((k) => [k, localStorage[k]]),
      ),
    );
/** Заменяет локальные настройки серверными и согласует поля формы, тему, язык и валюту. */
function applySettings(s) {
  Object.keys(localStorage)
    .filter((k) => /^(h|i|d|cur|lang|theme)$|^ord_|^oc_/.test(k))
    .forEach((k) => delete localStorage[k]);
  Object.entries(s).forEach(([k, v]) => {
    localStorage[k] = v;
  });
  st.h = positive(localStorage.h, 168.7);
  st.i = +localStorage.i || 3;
  st.d = positive(localStorage.d, 21);
  st.cur = localStorage.cur || 'USD';
  $('#h').value = st.h;
  $('#i').value = st.i;
  $('#d').value = st.d;
  $('#cur').value = st.cur;
  lang = localStorage.lang || 'ru';
  setTheme(localStorage.theme || document.documentElement.dataset.theme || 'light');
  lastSnap = snap();
}
let liveTimer, reportTimer, reportClock, reportDate;
/** Определяет, нужно ли отложить начисление оклада за текущий будний день. */
const deferTodaySalary = (clock) => !clock.weekend && clock.progress < 1;
let reportVersion = 0,
  reportMessage = '',
  csvRows = null;
/** Подготавливает серверные записи к пересчёту. При полной загрузке сбрасывает историю раздела курсов. */
function rebuild(keepView = false) {
  if (!keepView) MK = null;
  return refreshReport(ENT.map(toRow), keepView);
}
/**
 * Запускает пересчёт. Только последняя версия запроса может применить курсы и обновить экран.
 * @param {IncomeRow[]} rows Нормализованные записи API или CSV.
 * @param {boolean} [keepView=false] Сохранить прежнее представление до готовности новых курсов.
 * @returns {Promise<void>} Завершается после основного отчёта. Данные инфляции могут прийти позже.
 */
async function refreshReport(rows, keepView = false) {
  const version = ++reportVersion;
  reportClock = Calc.minskTime();
  reportDate = reportClock.date;
  R = Calc.started(rows, reportDate);
  D = null;
  updTime = null;
  $('#upd').textContent = '';
  delete $('#upd').dataset.ni;
  reportMessage = rows.length && !R.length ? 'Нет записей с наступившей датой начала' : '';
  if (keepView && R.length) clearInterval(liveTimer);
  else draw();
  if (!R.length) return;
  // Start with this currency's cached CPI or manual rate. Only FX blocks the report.
  const inflation = loadCpi().catch(() => null);
  let convert;
  try {
    convert = await getFx(R);
  } catch {
    if (version !== reportVersion) return;
    reportMessage = 'Курсы недоступны. Выберите другую валюту или повторите загрузку.';
    draw();
    return;
  }
  if (version !== reportVersion) return;
  fx = convert;
  loadedAt = new Date();
  calc();
  updTime = loadedAt.toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' });
  setUpd();
  draw();
  const readyAt = performance.now() + (keepView ? currencyDuration : 0);
  inflation.then((fresh) => {
    if (!fresh || version !== reportVersion) return;
    // Avoid replacing animated nodes in the middle of a currency transition.
    /** Откладывает замену узлов с инфляцией до конца анимации и повторно проверяет версию отчёта. */
    setTimeout(() => {
      if (version !== reportVersion || !D) return;
      applyCpi(fresh);
      calc();
      setUpd();
      refreshInflationBlocks();
    }, Math.max(0, readyAt - performance.now()));
  });
}
/** Заменяет только зависящие от CPI блоки. В разделе годов пересобирает всю сравнительную таблицу. */
function refreshInflationBlocks() {
  if (view === 'years') return draw();
  const blocks = { home: ['growth'], career: ['infl'], market: ['cpi', 'src'] }[view];
  if (!blocks) return;
  const template = document.createElement('template');
  template.innerHTML = T({ home, career, market }[view]());
  for (const id of blocks) {
    const selector = '.blk[data-b="' + id + '"]';
    const next = template.content.querySelector(selector);
    if (next) $('#main').querySelector(selector)?.replaceWith(next);
  }
  cardOrder();
}
/** Применяет подтверждённую сессию. Переиспользует предварительный отчёт при совпадении даты, записей и настроек. */
async function startWith(j, cached) {
  const reuse =
    D &&
    cached &&
    JSON.stringify(cached) === JSON.stringify(j.entries) &&
    reportClock.day === Calc.minskTime().day;
  const previous = snap();
  Api.rememberReport(j.entries);
  ME = j.user;
  ENT = j.entries || [];
  $('#whoe').textContent = ME.email;
  document.body.classList.remove('auth');
  applySettings(j.settings || {});
  if (reuse && previous === lastSnap) {
    $('#who').style.display = '';
    $('#navdata').style.display = '';
    return;
  }
  D = null;
  applyLang();
  await rebuild();
}
/** Выводит форму входа или регистрации согласно authMode. */
function showAuth() {
  document.body.classList.add('auth');
  updateLayoutTools();
  const reg = authMode == 'register';
  $('#main').innerHTML =
    T(`<div class="card big auth-card"><div class="logo" style="margin:0">zp</div><div class="tabs"><button class="btn ${reg ? 'sec' : ''}" data-act="tab" data-m="login">Вход</button><button class="btn ${reg ? '' : 'sec'}" data-act="tab" data-m="register">Регистрация</button></div>
 <div class="fi"><label>Эл. почта</label><input id="a_email" type="email" autocomplete="username"></div><div class="fi"><label>Пароль</label><input id="a_pass" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}"></div>${reg ? '<div class="fi"><label>Код приглашения</label><input id="a_inv" autocomplete="off"></div>' : ''}
 <div class="msg" id="amsg"></div><button class="btn" data-act="auth" style="width:100%">${reg ? 'Зарегистрироваться' : 'Войти'}</button></div>`);
}
/** Передаёт данные формы выбранной операции авторизации и открывает полученный отчёт. */
async function doAuth() {
  const em = $('#a_email').value,
    pw = $('#a_pass').value,
    reg = authMode == 'register';
  $('#amsg').textContent = '';
  await startWith(reg ? await Api.register(em, pw, $('#a_inv').value) : await Api.login(em, pw));
}
/** Разбирает ошибку API и возвращает пользователя к входу при недействительной сессии. */
function handleErr(err) {
  const m = T(err.message || 'Ошибка сервера');
  if (err.code == 'auth' && ME) {
    Api.clear();
    resetReport();
    showAuth();
    const a = $('#amsg');
    if (a) a.textContent = m;
    return;
  }
  const t = document.querySelector('#fmsg') || document.querySelector('#amsg');
  if (t) t.textContent = m;
  else alert(m);
}
/** Предлагает первые действия пользователю без записей. */
const emptyHtml = () =>
  `<h2>Обзор</h2><div class="card big"><div class="cap">Записей пока нет</div><div class="s" style="margin:10px 0 14px">Добавьте первую запись, чтобы увидеть аналитику.</div><div class="tb"><button class="btn" data-act="add">+ Добавить запись</button>${CFG.csv ? '<button class="btn sec" data-act="import">Импорт из Google Таблицы</button>' : ''}</div></div>`;
/** Составляет предупреждение с примерами пересечений, исключая прежнюю версию редактируемой строки. */
function overlapWarning(entries) {
  const previous = ENT.filter((e) => !entries.some((x) => x.id != null && x.id == e.id));
  const conflicts = Calc.salaryOverlaps(entries, previous);
  if (!conflicts.length) return '';
  const en = lang === 'en';
  /** Подписывает границы оклада, включая договор без даты окончания. */
  const period = (e) => fdot(e.start) + ' — ' + (fdot(e.end) || (en ? 'ongoing' : 'без даты окончания'));
  const examples = conflicts.slice(0, 3).map(([a, b]) => a.company + ' · ' + period(a) + ' / ' + period(b));
  return [
    en
      ? 'Salary periods overlap. Both salaries count on shared workdays.'
      : 'Периоды зарплаты пересекаются. За общие рабочие дни оба оклада будут начислены одновременно.',
    ...examples,
    en
      ? 'For a raise, end the previous salary the day before the new one starts. Continue with both salaries?'
      : 'Если это повышение, закройте прежний оклад за день до начала нового. Продолжить с обоими окладами?',
  ].join('\n\n');
}
/** Показывает записи от новых к старым и отмечает пересекающиеся оклады. */
function dataView() {
  const overlapping = new Set(Calc.salaryOverlaps(ENT).flat());
  const L = ENT.slice().sort((a, b) => (b.start < a.start ? -1 : b.start > a.start ? 1 : 0)),
    /** Выбирает число знаков после запятой по наличию дробной части суммы. */
    am = (v) => (Number.isInteger(+v) ? n0(v) : n2(v));
  return `<h2>Данные</h2><div class="tb"><button class="btn" data-act="add">+ Добавить запись</button>${CFG.csv ? '<button class="btn sec" data-act="import">Импорт из Google Таблицы</button>' : ''}<button class="btn sec" data-act="export">Экспорт CSV</button></div>
 <div class="card big" style="overflow-x:auto">${L.length ? `<table><tr><th>Компания</th><th>Тип</th><th>Начало</th><th>Конец</th><th>Сумма</th><th>Валюта</th><th>Дата выплаты</th><th></th></tr>${L.map((e) => `<tr><td><b>${esc(e.company)}</b>${overlapping.has(e) ? '<br><small class="dn">⚠ Пересечение окладов</small>' : ''}</td><td>${esc(e.type)}${e.hours ? '<br><small>' + Number(e.hours) + ' × ' + Number(e.rate) + '</small>' : ''}</td><td>${fdl(e.start)}</td><td>${fdl(e.end)}</td><td>${am(e.amount)}</td><td>${e.currency}</td><td>${fdl(e.payDate)}</td><td style="white-space:nowrap"><button class="ic2" data-act="edit" data-id="${e.id}">✎</button><button class="ic2" data-act="del" data-id="${e.id}">✕</button></td></tr>`).join('')}</table>` : '<div class="s">Записей пока нет</div>'}</div>`;
}
/** Открывает редактор записи по id или создаёт пустую форму и подключает предварительный расчёт. */
function openForm(id) {
  formId = id || null;
  const e = id ? ENT.find((x) => x.id == id) : { type: 'Зарплата', currency: st.cur || 'USD' },
    cos = [...new Set(ENT.map((x) => x.company))],
    /** Собирает варианты списка с выбранным значением для полей формы. */
    o = (a, v) => a.map((x) => `<option${x == v ? ' selected' : ''}>${x}</option>`).join(''),
    m = document.createElement('div');
  m.className = 'modal';
  m.id = 'modal';
  m.innerHTML = T(`<div class="mbox"><div class="cap">${id ? 'Редактировать запись' : 'Новая запись'}</div>
 <div class="fi" style="margin-top:14px"><label>Компания</label><input id="f_company" list="f_cl" maxlength="100" value="${esc(e.company || '')}"><datalist id="f_cl">${cos.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
 <div class="fr"><div class="fi"><label>Тип</label><select id="f_type">${o(['Зарплата', 'Премия', 'Подработка'], e.type)}</select></div><div class="fi"><label>Валюта</label><select id="f_cur">${o(['USD', 'EUR', 'BYN', 'RUB'], e.currency || 'USD')}</select></div></div>
 <div class="fr"><div class="fi"><label>Начало</label><input id="f_start" type="date" value="${e.start || ''}"></div><div class="fi"><label>Конец</label><input id="f_end" type="date" value="${e.end || ''}"></div></div>
 <div id="gig">
 <div class="fi"><label for="f_mode">Оплата</label><select id="f_mode"><option value="fixed">За весь срок</option><option value="hour">По часам</option></select></div>
 <div class="fr" id="hourly"><div class="fi"><label for="f_hours">Часы</label><input id="f_hours" type="number" step="any" min="0"></div>
 <div class="fi"><label for="f_rate">Ставка в час</label><input id="f_rate" type="number" step="any" min="0"></div></div></div>
 <div class="fr"><div class="fi"><label>Сумма</label><input id="f_amount" type="number" step="any" min="0" value="${e.amount ?? ''}"></div><div class="fi"><label>Дата выплаты</label><input id="f_pay" type="date" value="${e.payDate || ''}"></div></div>
 <div class="s" id="split" aria-live="polite"></div><div class="s" id="standard">Зарплата: даты периода и сумма за месяц; пустой «Конец» значит «работаю сейчас». Премия: период, за который она выдана; «Дата выплаты» нужна, чтобы пересчитать по курсу.</div><div class="msg" id="fmsg"></div>
 <div class="tb" style="margin:14px 0 0"><button class="btn" data-act="save">Сохранить</button><button class="btn sec" data-act="cancel">Отмена</button>${id ? '<button class="btn sec" data-act="del2" style="margin-left:auto;color:var(--dn)">Удалить</button>' : ''}</div></div>`);
  document.body.appendChild(m);
  /** Находит поле по короткому имени без общего префикса f_. */
  const field = (k) => $('#f_' + k),
    type = field('type'),
    amount = field('amount');
  [...type.options].forEach((opt, i) => (opt.value = ['Зарплата', 'Премия', 'Подработка'][i]));
  type.value = e.type;
  field('mode').value = e.hours ? 'hour' : 'fixed';
  field('hours').value = e.hours || '';
  field('rate').value = e.rate || '';
  let fixed = amount.value;
  /** Согласует поля с типом дохода, вычисляет почасовую сумму и показывает распределение по будням. */
  function preview() {
    const gig = type.value == 'Подработка',
      hour = gig && field('mode').value == 'hour';
    $('#gig').hidden = !gig;
    $('#standard').hidden = gig;
    $('#hourly').style.display = hour ? 'grid' : 'none';
    if (!amount.readOnly) fixed = amount.value;
    amount.readOnly = hour;
    const h = +field('hours').value,
      r = +field('rate').value;
    if (hour) amount.value = h > 0 && r > 0 ? (h * r).toFixed(2) : '';
    else if (amount.value !== fixed) amount.value = fixed;
    const start = field('start').value,
      end = field('end').value || start;
    const days = Calc.workdays(Date.parse(start) / 86400000, Date.parse(end) / 86400000);
    $('#split').textContent = !gig
      ? ''
      : (lang == 'en'
          ? 'Mon–Fri only. Leave the end blank for one day.'
          : 'Только пн–пт. Для одного дня оставьте конец пустым.') +
        (days > 0 && +amount.value > 0
          ? ' ' +
            (lang == 'en' ? 'Workdays' : 'Рабочих дней') +
            ' · ' +
            days +
            ' · ≈ ' +
            n2(+amount.value / days) +
            ' ' +
            field('cur').value +
            (lang == 'en' ? ' per day' : ' в день')
          : '');
  }
  m.addEventListener('input', preview);
  m.addEventListener('change', preview);
  preview();
}
/** Удаляет редактор из DOM и завершает редактирование записи. */
const closeForm = () => {
  const m = document.getElementById && document.getElementById('modal');
  if (m && m.remove) m.remove();
  formId = null;
};
/** Проверяет значения и пересечения, сохраняет запись и пересчитывает отчёт по ответу сервера. */
async function saveForm() {
  /** Читает значение поля редактора по короткому имени. */
  const g = (k) => $('#f_' + k).value,
    ent = {
      id: formId,
      company: g('company').trim(),
      type: g('type'),
      currency: g('cur'),
      start: g('start'),
      end: g('end'),
      amount: g('amount'),
      payDate: g('pay'),
    };
  if (ent.type == 'Подработка') {
    ent.end = ent.end || ent.start;
    if (ent.start > ymd(new Date())) throw Error('Начало в будущем');
    if (g('mode') == 'hour') {
      ent.hours = +g('hours');
      ent.rate = +g('rate');
      if (!(ent.hours > 0 && ent.rate > 0)) throw Error('Проверьте часы и ставку');
    }
    if (!(Number.isFinite(+ent.amount) && +ent.amount > 0)) throw Error('Введите положительную сумму');
  }
  if (!ent.company) throw new Error('Укажите компанию');
  if (!ent.start) throw new Error('Укажите дату начала');
  if (ent.amount === '') throw new Error('Введите сумму');
  if (ent.end && ent.end < ent.start) throw new Error('Дата конца раньше начала');
  if (
    ent.type == 'Подработка' &&
    !Calc.workdays(Date.parse(ent.start) / 86400000, Date.parse(ent.end) / 86400000)
  )
    throw Error(lang == 'en' ? 'Include at least one weekday.' : 'Выберите хотя бы один рабочий день.');
  const warning = overlapWarning([ent]);
  if (warning && !confirm(warning)) return;
  const j = await Api.save(ent);
  ENT = j.entries;
  closeForm();
  await rebuild();
}
/** Загружает CSV, преобразует строки к формату API и запрашивает подтверждение перед массовым импортом. */
async function doImport() {
  const r = await fetch(CFG.csv, { cache: 'no-store' });
  if (!r.ok) throw new Error('Таблица недоступна');
  const list = Calc.rows(await r.text()).map((x) => ({
    company: x.c,
    hours: x.hours,
    rate: x.rate,
    type: x.gig ? 'Подработка' : x.p ? 'Премия' : 'Зарплата',
    start: ymd(x.s),
    end: ymd(x.e),
    amount: x.a,
    currency: x.cur,
    payDate: ymd(x.pay),
  }));
  const warning = overlapWarning(list);
  if (!confirm([T('Импортировать записей:') + ' ' + list.length + '?', warning].filter(Boolean).join('\n\n')))
    return;
  const j = await Api.importAll(list);
  ENT = j.entries;
  await rebuild();
}
/** Создаёт скачиваемый CSV из текущих записей, включая поля почасовой подработки. */
function doExport() {
  /** Заключает поле CSV в кавычки и удваивает вложенные кавычки. */
  const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"',
    L = [
      'Компания,Тип,Начало,Конец,Сумма,Валюта,Дата выплаты,Часы,Ставка',
      ...ENT.map((e) =>
        [
          q(e.company),
          e.type,
          fdot(e.start),
          fdot(e.end),
          e.amount,
          e.currency,
          fdot(e.payDate),
          e.hours || '',
          e.rate || '',
        ].join(','),
      ),
    ],
    a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\n')], { type: 'text/csv' }));
  a.download = 'zp-data.csv';
  a.click();
}
/** Маршрутизирует действия форм по data-act и снимает признак занятости даже при ошибке. */
document.addEventListener('click', async (e) => {
  const b = e.target.closest && e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act,
    id = b.dataset.id,
    busy = ['auth', 'save', 'import', 'del', 'del2'].includes(a),
    t0 = b.textContent;
  if (busy) {
    b.classList.add('busy');
    if (a == 'auth') b.textContent = T(authMode == 'register' ? 'Регистрируем…' : 'Входим…');
  }
  try {
    if (a == 'add') openForm();
    else if (a == 'edit') openForm(id);
    else if (a == 'cancel') closeForm();
    else if (a == 'save') await saveForm();
    else if (a == 'del' || a == 'del2') {
      if (confirm(T('Удалить эту запись?'))) {
        const j = await Api.remove(id || formId);
        ENT = j.entries;
        closeForm();
        await rebuild();
      }
    } else if (a == 'import') await doImport();
    else if (a == 'export') doExport();
    else if (a == 'auth') await doAuth();
    else if (a == 'tab') {
      authMode = b.dataset.m;
      showAuth();
    }
  } catch (err) {
    handleErr(err);
  } finally {
    if (busy && b.isConnected) {
      b.classList.remove('busy');
      if (a == 'auth') b.textContent = t0;
    }
  }
});
/** Отправляет форму входа или регистрации по Enter. */
document.addEventListener('keydown', (e) => {
  if (e.key == 'Enter' && e.target.closest && e.target.closest('.auth-card')) doAuth().catch(handleErr);
});
/** Завершает сессию и убирает личный отчёт с экрана. */
$('#lo').onclick = () => {
  Api.logout();
  selectView('home');
  resetReport();
  showAuth();
};
let savingSettings = false;
/** Сохраняет только изменившиеся настройки. Если они менялись во время запроса, запускает ещё одну запись. */
async function syncSettings() {
  if (!ME || savingSettings) return;
  const user = ME,
    data = snap();
  if (data === lastSnap) return;
  savingSettings = true;
  try {
    await Api.saveSettings(JSON.parse(data));
    if (ME === user) lastSnap = data;
  } catch {
    // The next scheduled sync retries unsaved changes.
    return;
  } finally {
    savingSettings = false;
  }
  if (ME === user && data !== snap()) syncSettings();
}
/** Периодическая проверка повторяет синхронизацию после временной сетевой ошибки. */
{
  const iv = setInterval(syncSettings, 4000);
  if (iv && iv.unref) iv.unref();
}
/** Блокирует взаимодействие с предварительным отчётом до подтверждения сессии. */
function previewMode(active) {
  $('#previewStatus').hidden = !active;
  $('#previewStatus').textContent =
    lang === 'en' ? 'Updating report…' : 'Обновляем отчёт…';
  $('.wrap').inert = active;
  $('#tools').inert = active;
}

/** Сбрасывает личные данные и инвалидирует незавершённые расчёты перед сменой сессии. */
function resetReport() {
  reportVersion++;
  clearInterval(liveTimer);
  clearTimeout(reportTimer);
  cancelAnimationFrame(currencyFrame);
  previewMode(false);
  closeForm();
  hideTip();
  hidePop();
  tip.replaceChildren();
  pop.replaceChildren();
  ME = null;
  ENT = [];
  R = [];
  D = null;
  reportMessage = '';
  updTime = null;
  $('#whoe').textContent = '';
  $('#who').style.display = 'none';
  $('#upd').textContent = '';
  $('#navdata').style.display = 'none';
}

/** Начинает проверку сессии и чтение кеша. Предварительный показ возможен до ответа сервера. */
async function bootBackend() {
  const token = Api.token();
  if (!token) {
    Api.forgetReport();
    showAuth();
    return;
  }
  let waiting = true,
    cached;
  // Start the authoritative request first. Never enable writes from a snapshot.
  const request = Api.boot();
  if (view !== 'data')
    Api.cachedReport()
      .then((entries) => {
        if (!waiting || !entries?.length || Api.token() !== token) return;
        cached = entries;
        previewMode(true);
        return refreshReport(entries.map(toRow));
      })
      .catch(() => Api.forgetReport());
  try {
    const response = await request;
    waiting = false;
    if (Api.token() !== token) return;
    previewMode(false);
    await startWith(response, cached);
  } catch (e) {
    waiting = false;
    if (Api.token() !== token) return;
    resetReport();
    if (e.code === 'auth') {
      Api.clear();
      showAuth();
    } else {
      $('#main').innerHTML = T(
        `<div class="hd"></div><div class="err"><b>Не удалось загрузить данные.</b><br>${esc(e.message)}<div class="tb"><button class="btn" id="retryBoot">Повторить загрузку</button></div></div>`,
      );
      /** Повторяет серверный запуск после ошибки соединения. */
      $('#retryBoot').onclick = () => location.reload();
    }
  }
}

// A restored page may have missed logout events while in the back-forward cache.
/** Перепроверяет сессию при восстановлении вкладки из кеша переходов браузера. */
addEventListener('pageshow', (event) => {
  if (event.persisted && useApi()) {
    resetReport();
    $('#main').replaceChildren();
    location.reload();
  }
});
/** Убирает данные предыдущего пользователя при смене токена в другой вкладке. */
addEventListener('storage', (event) => {
  if (!useApi() || (event.key !== null && event.key !== 'zp_tok')) return;
  Api.forgetReport();
  resetReport();
  $('#main').replaceChildren();
  location.reload();
});
/** Выбирает серверный запуск при наличии API, иначе читает опубликованную таблицу. */
const load = () => (useApi() ? bootBackend() : loadCsv());
let TK = null,
  TKbusy = false;
/** Запрашивает недавние котировки для строки сравнения с прошлой неделей. */
async function loadTicker() {
  const today = dayOf(new Date());
  TK = { ...(await fxArr(['USD', 'EUR', 'RUB'], today - 14)), today };
}
/** Читает цену единицы валюты в BYN из короткой истории тикера. */
const tkb = (c, d) => (c == 'BYN' ? 1 : TK.A[c][Math.min(Math.max(d - TK.lo, 0), TK.N - 1)]);
/** Строит строку текущих курсов и недельных изменений для выбранной базы. */
function tickerHtml() {
  if (!TK) return '';
  const b = st.cur,
    d = TK.today,
    pv = d - 7,
    f = rateFormat;
  return `<span class="tk"><span>1 ${b} =</span>${['USD', 'EUR', 'BYN', 'RUB']
    .filter((c) => c != b)
    .map((c) => {
      const v = tkb(b, d) / tkb(c, d),
        p = tkb(b, pv) / tkb(c, pv);
      return `<span class="tkc" data-tip="${qt(`<b>${dstr(d)}</b><br>1 ${b} = ${f(v)} ${c}<br>за неделю: ${pc(v / p - 1)}`)}">${f(v)} ${c}</span>`;
    })
    .join('')}</span>`;
}
/** Загружает тикер независимо от основного отчёта и обновляет заголовок, если обзор ещё открыт. */
const startTicker = () => {
  TKbusy = true;
  loadTicker()
    .then(() => {
      TKbusy = false;
      const heading = $('#main > h2');
      if (view === 'home' && D && heading && !heading.querySelector('.tk'))
        heading.insertAdjacentHTML('beforeend', tickerHtml());
    })
    .catch(() => {
      TKbusy = false;
      TK = false;
    });
};
// The ring has a 98-unit opening. Reserve padding and allow for wider digits
// during currency transitions without measuring layout on every frame.
/** Подбирает размер шрифта суммы в кольцевой диаграмме с запасом для промежуточных цифр. */
function fitDistTotal(el, previous = '') {
  if (!el) return;
  const style = getComputedStyle(el);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = style.fontWeight + ' 17px ' + style.fontFamily;
  /** Измеряет ширину строки на canvas с гарнитурой и насыщенностью диаграммы. */
  const width = (text) => ctx.measureText(text).width;
  const widest = [...'0123456789'].reduce((a, b) => (width(a) > width(b) ? a : b));
  /** Оценивает верхнюю границу ширины, подставляя самую широкую цифру на каждую позицию. */
  const bound = (text) => width(text.replace(/\d/g, widest));
  el.style.fontSize = Math.min(17, (17 * 82) / Math.max(bound(el.textContent), bound(previous))) + 'px';
}
/** Повторяет измерение, когда браузер заменил запасной шрифт загруженным. */
document.fonts?.addEventListener('loadingdone', () => fitDistTotal($('.dist-total')));

/** Пересчитывает отчёт в конце смены и при смене даты по Минску. */
function draw() {
  // Завершение выделения само перерисует страницу. Пока палец на графике, сохраняем его SVG.
  if (view === 'market' && rateDrag?.active) return;
  cancelAnimationFrame(currencyFrame);
  clearInterval(liveTimer);
  clearTimeout(reportTimer);
  if (D) {
    const now = new Date();
    const clock = Calc.minskTime(now);
    if (reportClock.day !== clock.day) return loadReport();
    const pending = deferTodaySalary(clock);
    if (pending !== deferTodaySalary(reportClock)) {
      reportClock = clock;
      calc();
    }
    const boundary = pending ? 18 * 3600 : 24 * 3600;
    reportTimer = setTimeout(draw, (boundary - clock.seconds) * 1000 - now.getMilliseconds());
  }
  renderView();
  fitDistTotal($('.dist-total'));
  updateLayoutTools();
}
/** Переключает состояния загрузки, ошибки и готового отчёта. Секундный таймер нужен только на странице счётчика. */
function renderView() {
  rateDrag = null;
  hidePop();
  hideTip();
  document.querySelectorAll('nav a').forEach((a) => (a.className = a.dataset.v == view ? 'on' : ''));
  {
    const nd = $('#navdata'),
      wh = $('#who');
    if (nd) nd.style.display = ME ? '' : 'none';
    if (wh) wh.style.display = ME ? '' : 'none';
  }
  if (ME && view == 'data') {
    $('#main').innerHTML = T(dataView());
    return;
  }
  if (!D && reportMessage) {
    $('#main').innerHTML =
      '<div class="hd"></div><div class="card">' +
      T(reportMessage) +
      '<div class="tb"><button class="btn" id="retryReport">' +
      T('Повторить загрузку') +
      '</button></div></div>';
    /** Повторяет расчёт после ошибки получения курсов. */
    $('#retryReport').onclick = () => loadReport();
    return;
  }
  if (!D) {
    $('#main').innerHTML = ME && !ENT.length ? T(emptyHtml()) : loadingSkeleton(view);
    return;
  }
  if (view === 'live') {
    $('#main').innerHTML = live();
    liveTimer = setInterval(tickLive, 1000);
    tickLive();
    return;
  }
  if (view == 'home' && TK === null && !TKbusy) startTicker();
  $('#main').innerHTML = T({ home, cos, years, career, market }[view]());
  if (view === 'market') {
    for (const plot of document.querySelectorAll('.rate-plot'))
      plot.addEventListener('touchmove', moveRateTouch, { passive: false });
    if (rateSelection && MK) paintRateSelection(rpRange(), rateSelection);
  }
  const p = $('#per');
  if (p) {
    p.value = per;
    /** При смене периода убирает подробности ранее выбранного месяца. */
    p.onchange = (e) => {
      per = e.target.value;
      sel = null;
      draw();
    };
  }
  cardOrder();
}
const tip = $('#tip'),
  th = $('#th');
/** Применяет тему к документу и обновляет цвет панели браузера. */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.theme = t;
  th.textContent = t == 'dark' ? '☀' : '☾';
  document.querySelector('meta[name=theme-color]').content = t == 'dark' ? '#0e0f14' : '#f3f4f8';
}
/** Переключает светлую и тёмную темы по текущему атрибуту документа. */
th.onclick = () => setTheme(document.documentElement.dataset.theme == 'dark' ? 'light' : 'dark');
setTheme(document.documentElement.dataset.theme || 'light');
let curHit = null;
/** Удаляет направляющие графика и снимает активное состояние предыдущей точки. */
function clearMark() {
  document.querySelectorAll('.hl').forEach((n) => n.remove());
  if (curHit && curHit.classList) curHit.classList.remove('act');
  curHit = null;
}
/** Рисует линию и маркеры по координатам из data-атрибутов области наведения. */
function mark(el) {
  if (!el.dataset.m || !el.ownerSVGElement) return;
  const x = +el.getAttribute('x') + +el.getAttribute('width') / 2,
    y0 = +el.getAttribute('y'),
    y1 = y0 + +el.getAttribute('height');
  let g = `<line class="hl" x1="${x}" x2="${x}" y1="${y0}" y2="${y1}"/>`;
  if (el.dataset.hy != null)
    g += `<circle class="hl" cx="${x}" cy="${el.dataset.hy}" r="4.5" fill="${el.dataset.hc || '#6c4de0'}"/>`;
  if (el.dataset.hy2 != null)
    g += `<circle class="hl" cx="${x}" cy="${el.dataset.hy2}" r="4.5" fill="${el.dataset.hc2 || '#e4607a'}"/>`;
  el.ownerSVGElement.insertAdjacentHTML('beforeend', g);
  el.classList.add('act');
  curHit = el;
}
let rateDrag = null, rateDragged = false;
/** Переводит горизонтальную координату указателя в ближайший день, ограничивая её диапазоном оси. */
function rateDay(drag, x) {
  const fraction = Math.max(0, Math.min(1, (x - drag.left) / drag.width));
  return drag.d1 + Math.round(fraction * (drag.d2 - drag.d1));
}
/** Показывает одно выделение на всех графиках курсов без изменения их масштаба. */
function paintRateSelection(range, selection) {
  const span = range.d2 - range.d1;
  if (!span) return;
  /** Вычисляет положение границы в процентах от ширины области построения. */
  const pos = (day) => (100 * (day - range.d1)) / span + '%';
  document.querySelectorAll('.rate-overlay').forEach((overlay) => {
    overlay.setAttribute('visibility', 'visible');
    const rect = overlay.querySelector('.rate-brush');
    rect.setAttribute('x', pos(selection.d1));
    rect.setAttribute('width', (100 * (selection.d2 - selection.d1)) / span + '%');
    for (const edge of overlay.querySelectorAll('[data-edge]'))
      edge.setAttribute('x', pos(selection[edge.dataset.edge]));
  });
}
/** Упорядочивает даты независимо от направления движения и пересечения границ. */
function draggedRange(drag, x) {
  const end = rateDay(drag, x);
  return { d1: Math.min(drag.anchor, end), d2: Math.max(drag.anchor, end) };
}
/** Запоминает начальную точку выделения и противоположную границу при движении ручки. */
function startRateDrag(target, x, y, id, touch = false) {
  const chart = target.closest?.('.rate-chart');
  if (!chart || rateDrag) return;
  const { d1, d2 } = rpRange();
  const { left, width } = chart.querySelector('.rate-area').getBoundingClientRect();
  const edge = target.closest('[data-edge]');
  if (!width || (!edge && x < left) || d1 >= d2) return;
  rateDrag = { chart, id, touch, x, y, left, width, d1, d2 };
  rateDrag.anchor = edge && rateSelection
    ? rateSelection[edge.dataset.edge === 'd1' ? 'd2' : 'd1']
    : rateDay(rateDrag, x);
}

/** Показывает текущие границы и значения курсов до завершения жеста. */
function previewRateDrag(drag, x) {
  if (!drag.active) {
    drag.active = true;
    rateDragged = true;
    hideTip();
  }
  const range = draggedRange(drag, x);
  const { d1: a, d2: b } = range;
  drag.preview = range;
  paintRateSelection(drag, range);
  $('.rate-period').textContent = dstr(a) + ' — ' + dstr(b);
  document.querySelectorAll('[data-rate]').forEach((el) => {
    el.innerHTML = rateSummary(el.dataset.rate, a, b);
  });
}

/** Сохраняет непустой диапазон и перерисовывает страницу после завершения жеста. */
function finishRateDrag(range) {
  const drag = rateDrag;
  rateDrag = null;
  if (!drag?.active || !drag.chart.isConnected) return;
  if (range && range.d1 !== range.d2) rateSelection = range;
  draw();
}

document.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || e.pointerType === 'touch') return;
  rateDragged = false;
  if (e.button === 0) startRateDrag(e.target, e.clientX, e.clientY, e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  const drag = rateDrag;
  if (!drag || drag.touch || drag.id !== e.pointerId || !drag.chart.isConnected) return;
  if (!drag.active) {
    if (Math.abs(e.clientX - drag.x) < 5) return;
    drag.chart.setPointerCapture(e.pointerId);
  }
  previewRateDrag(drag, e.clientX);
});
/** Завершает жест мыши или пера. Сенсорный жест обрабатывается событиями Touch Events. */
function finishRatePointer(e) {
  const drag = rateDrag;
  if (drag && !drag.touch && drag.id === e.pointerId)
    finishRateDrag(e.type === 'pointerup' ? draggedRange(drag, e.clientX) : null);
}

document.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) {
    if (rateDrag?.touch) finishRateDrag(rateDrag.preview);
    return;
  }
  rateDragged = false;
  const t = e.changedTouches[0];
  startRateDrag(e.target, t.clientX, t.clientY, t.identifier, true);
}, { passive: true });

/** Определяет направление до первого выделения. После выбора диапазона блокирует прокрутку до отпускания пальца. */
function moveRateTouch(e) {
  const drag = rateDrag;
  const t = e.touches[0];
  if (!drag?.touch || e.touches.length !== 1 || t.identifier !== drag.id) return;
  if (!drag.active) {
    const dx = Math.abs(t.clientX - drag.x);
    const dy = Math.abs(t.clientY - drag.y);
    // Диагональный старт отдаём прокрутке, пока палец явно не пошёл вдоль оси времени.
    if (e.cancelable && Math.max(dx, dy) < 10) return;
    if (!e.cancelable || dx < dy * 1.5) {
      rateDrag = null;
      return;
    }
  }
  if (e.cancelable) e.preventDefault();
  previewRateDrag(drag, t.clientX);
}

/** При системной отмене касания сохраняет последний показанный диапазон. */
function finishRateTouch(e) {
  const drag = rateDrag;
  if (!drag?.touch) return;
  const t = Array.from(e.changedTouches).find((touch) => touch.identifier === drag.id);
  if (t) finishRateDrag(e.type === 'touchend' ? draggedRange(drag, t.clientX) : drag.preview);
}
document.addEventListener('touchend', finishRateTouch);
document.addEventListener('touchcancel', finishRateTouch);
/** Возвращает расчёт к периоду, выбранному кнопками над графиками. */
function resetRateSelection() {
  rateSelection = null;
  draw();
}
/** Сбрасывает выделение по клику снаружи, игнорируя завершение перетаскивания и элементы управления. */
document.addEventListener('click', (e) => {
  // A drag can also generate a click after the chart has been redrawn.
  if (view !== 'market' || !rateSelection || rateDragged || !e.detail) return;
  if (e.target.closest('button, a, input, select, label, [data-ni], [data-edge], .mv, .mc')) return;
  const brush = e.target.closest('.rate-chart')?.querySelector('.rate-brush');
  if (brush) {
    const { left, right, top, bottom } = brush.getBoundingClientRect();
    if (e.clientX >= left && e.clientX <= right && e.clientY >= top && e.clientY <= bottom) return;
  }
  resetRateSelection();
});
document.addEventListener('pointerup', finishRatePointer);
document.addEventListener('pointercancel', finishRatePointer);
/** В разделе курсов Escape отменяет текущее движение либо снимает готовое выделение. */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || view !== 'market') return;
  if (rateDrag) finishRateDrag();
  else if (rateSelection) resetRateSelection();
});
if (typeof window !== 'undefined') addEventListener('blur', () => finishRateDrag(rateDrag?.touch ? rateDrag.preview : null));
/** Показывает содержимое data-tip у курсора или касания и связывает его с отметкой на графике. */
function showTip(el, cx, cy, touch) {
  if (rateDrag?.active) return;
  tip.innerHTML = el.dataset.tip;
  tip.style.display = 'block';
  const w = tip.offsetWidth || 180,
    h = tip.offsetHeight || 70;
  let x, y;
  if (touch) {
    x = Math.min(Math.max(8, cx - w / 2), innerWidth - w - 8);
    y = cy - h - 18;
    if (y < 8) y = cy + 26;
  } else {
    x = cx + 14;
    y = cy + 14;
    if (x + w > innerWidth - 8) x = Math.max(8, cx - 14 - w);
    if (y + h > innerHeight - 8) y = Math.max(8, cy - 14 - h);
  }
  tip.style.left = x + 'px';
  tip.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  if (el !== curHit) {
    clearMark();
    mark(el);
    if (!curHit) curHit = el;
  }
}
/** Скрывает всплывающее значение и удаляет маркеры. */
const hideTip = () => {
  tip.style.display = 'none';
  clearMark();
};
// Подсказка позиционируется в окне и теряет привязку при прокрутке страницы или вложенного блока.
window.addEventListener('scroll', hideTip, { capture: true, passive: true });
/** На сенсорном экране ищет точку под пальцем при движении по графику. */
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.target.closest?.('.rate-plot')) return;
    const t = e.touches[0],
      el = document.elementFromPoint(t.clientX, t.clientY);
    if (el && el.dataset && el.dataset.tip && el.dataset.m) showTip(el, t.clientX, t.clientY, true);
  },
  { passive: true },
);
/** Возвращает к обзору по нажатию на логотип. */
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('.logo,.mlogo') && (ME || !useApi())) {
    selectView('home');
    sel = null;
    document.body.classList.remove('sheet');
    if (typeof window != 'undefined') scrollTo(0, 0);
    draw();
  }
});
/** Открывает и закрывает мобильную панель настроек. */
$('#gear').onclick = (e) => {
  e.stopPropagation();
  document.body.classList.toggle('sheet');
};
/** Закрывает панель при внешнем клике и обрабатывает подсказки на устройствах без наведения. */
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest && !t.closest('.set') && !t.closest('#gear')) document.body.classList.remove('sheet');
  if (typeof matchMedia == 'undefined' || !matchMedia('(hover:none)').matches) return;
  const x = t.dataset && t.dataset.tip;
  if (x) showTip(t, e.clientX, e.clientY, true);
  else hideTip();
});
const lg = $('#lg'),
  cs = $('#cur');
/** Хранит исходные русские строки боковой панели для многократного переключения языка. */
function trStatic() {
  if (typeof NodeFilter == 'undefined') return;
  const w = document.createTreeWalker(document.querySelector('aside'), NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (['upd', 'whoe'].includes(n.parentNode.id) || !n.nodeValue.trim()) continue;
    if (n.__ru == null) n.__ru = n.nodeValue;
    n.nodeValue = T(n.__ru);
  }
}
/** Показывает время обновления и источник курсов и инфляции для текущего расчёта. */
function setUpd() {
  if (!updTime) return;
  $('#upd').textContent = T('Обновлено') + ' ' + updTime;
  {
    const tx =
        (fxUsed ? T('Курсы НБ РБ, всё в') + ' ' + st.cur + '. ' : '') + T('Инфляция:') + ' ' + T(cpiSrc),
      e0 = $('#upd');
    if (e0.dataset) e0.dataset.ni = tx;
    else e0.title = tx;
  }
}
/** Согласует подписи месяцев, язык документа, статические строки и текущий отчёт. */
function applyLang() {
  MN.splice(0, 12, ...(lang == 'en' ? MNe : MNr));
  lg.textContent = lang == 'en' ? 'RU' : 'EN';
  document.documentElement.lang = lang;
  trStatic();
  setUpd();
  draw();
}
/** Сохраняет переключение языка и обновляет интерфейс. */
lg.onclick = () => {
  lang = lang == 'en' ? 'ru' : 'en';
  localStorage.lang = lang;
  applyLang();
};
cs.value = st.cur;
// Match fields by their place within a card or row, even when companies change rank.
/** Вычисляет ключ узла по пути от карточки или блока, сохраняя связь значений при смене порядка. */
function motionKey(el) {
  const parts = [];
  while (el && el.id !== 'main') {
    const key = el.dataset.motion ?? el.dataset.cid ?? el.dataset.b ?? el.id;
    parts.push(key ? el.localName + ':' + key : Array.prototype.indexOf.call(el.parentNode.children, el));
    el = el.parentElement;
  }
  return JSON.stringify(parts);
}

/** Находит денежные суммы, проценты и курсы в текстовых узлах. Запоминает диапазон символов и точность каждого числа. */
function numericFields() {
  const result = new Map();
  if (view === 'data') return result;
  const walker = document.createTreeWalker($('#main'), NodeFilter.SHOW_TEXT);
  const decimal = DS();
  // Запятая в русской локали — десятичный разделитель даже при четырёх знаках после неё.
  const token = decimal === ','
    ? /[+-]?\d+(?:[\u00a0\u202f ]\d{3})*(?:,\d+)?/g
    : /[+-]?\d+(?:[\u00a0\u202f, ]\d{3})*(?:\.\d+)?/g;
  let node;
  while ((node = walker.nextNode())) {
    const text = node.data;
    if (!/\d/.test(text)) continue;
    const el = node.parentElement;
    if (el.closest('button,select,[data-plot],.income-axis,.cap,.seg,.live-head,.tk>span:first-child'))
      continue;
    const bare = el.matches('.dist-total, .hs:first-child small, tr[data-y] td:nth-child(6)');
    const rate = el.matches('.rate-value, .rate-tick, [data-b="fxavg"] td:not(:first-child)');
    const matches = [];
    // Exchange rates have no currency suffix and may contain four decimal places.
    for (const m of text.matchAll(rate ? /[+-]?\d+(?:[.,]\d+)?/g : token)) {
      const end = m.index + m[0].length;
      const tail = text.slice(end);
      if (/^\s*BYN\s*\(≈/.test(tail)) continue;
      const percent = /^%/.test(tail);
      const money = /^\s*(?:[$€₽]|BYN\b)/.test(tail);
      if (!rate && !percent && !money && !(bare && !tail.trim()) && !el.matches('.tkc') && text[m.index - 1] !== '×')
        continue;
      const raw = m[0].replace(/\s/g, '');
      const value = Number(decimal === ',' ? raw.replace(',', '.') : raw.replaceAll(',', ''));
      if (!Number.isFinite(value)) continue;
      matches.push({
        start: m.index,
        end,
        value,
        digits: raw.split(decimal)[1]?.length || 0,
        signed: m[0][0] === '+',
        kind: percent ? 'percent' : money ? 'money' : 'rate',
      });
    }
    if (!matches.length) continue;
    const index = Array.prototype.indexOf.call(el.childNodes, node);
    result.set(motionKey(el) + ':' + index, { node, text, matches });
  }
  return result;
}

/** Добавляет покадровые функции для совпавших полей, сохраняя текст вокруг чисел и конечное форматирование. */
function numberSteps(before, after, steps) {
  const formats = new Map();
  for (const [key, { node, text, matches }] of after) {
    const old = before.get(key);
    if (!old || old.text === text || old.matches.length !== matches.length) continue;
    const edits = [];
    matches.forEach(({ start, end, value, digits, signed, kind }, i) => {
      const prev = old.matches[i];
      if (prev.kind !== kind || prev.value === value) return;
      const id = digits + ':' + signed;
      if (!formats.has(id))
        formats.set(
          id,
          new Intl.NumberFormat(LOC(), {
            minimumFractionDigits: digits,
            maximumFractionDigits: digits,
            signDisplay: signed ? 'exceptZero' : 'auto',
          }),
        );
      edits.push({ start, end, from: prev.value, to: value, format: formats.get(id) });
    });
    if (!edits.length) continue;
    const total = node.parentElement.matches('.dist-total') ? node.parentElement : null;
    if (total) fitDistTotal(total, old.text);
    steps.push((t) => {
      if (t === 1) {
        node.data = text;
        if (total) fitDistTotal(total);
        return;
      }
      let out = '',
        cursor = 0;
      for (const { start, end, from, to, format } of edits) {
        out += text.slice(cursor, start) + format.format(from + (to - from) * t);
        cursor = end;
      }
      node.data = out + text.slice(cursor);
    });
  }
}

// Rate curves, step charts and donut segments keep the same topology across currencies.
/** Снимает координаты линий и параметры дуг SVG для интерполяции между двумя валютами. */
function chartGeometry() {
  const result = new Map();
  for (const el of document.querySelectorAll('#main .salary-chart polyline, #main .rate-chart polyline, #main .dist circle')) {
    const attrs = el.localName === 'circle' ? ['stroke-dasharray', 'stroke-dashoffset'] : ['points'];
    for (const attr of attrs) {
      const text = el.getAttribute(attr);
      result.set(motionKey(el) + attr, { el, attr, text, values: text.split(/[ ,]+/).map(Number) });
    }
  }
  return result;
}

const currencyDuration = 760;
let currencyFrame;
/** Собирает текущее состояние подписей, осей, столбцов, кривых и долей до замены DOM. */
function currencySnapshot() {
  const plots = new Map();
  for (const el of document.querySelectorAll('#main [data-plot]')) {
    const key = el.ownerSVGElement.dataset.income + ':' + el.dataset.plot;
    plots.set(key, { el, bounds: el.dataset.bounds.split(',').map(Number) });
  }
  return {
    plots,
    axes: [...document.querySelectorAll('#main .income-axis')],
    amounts: numericFields(),
    geometry: chartGeometry(),
    shares: new Map(
      [...document.querySelectorAll('#main .dbar span, #main .sb span')].map((el) => [motionKey(el), el]),
    ),
  };
}

/**
 * Сопоставляет снимки по ключам и запускает общий переход от старых значений к новым.
 * @param {Object} before Результат currencySnapshot до смены валюты.
 */
function animateCurrency(before) {
  const after = currencySnapshot();
  const steps = [];
  // Currency changes can alter the number of ticks, so blend the two scales.
  after.axes.forEach((axis, i) => {
    const old = before.axes[i];
    if (!old || old.innerHTML === axis.innerHTML) return;
    const ghost = old.cloneNode(true);
    ghost.removeAttribute('class');
    ghost.setAttribute('aria-hidden', 'true');
    axis.before(ghost);
    steps.push((t) => {
      axis.style.opacity = t;
      ghost.style.opacity = 1 - t;
      if (t === 1) ghost.remove();
    });
  });
  numberSteps(before.amounts, after.amounts, steps);
  for (const [key, { el, attr, text, values }] of after.geometry) {
    const old = before.geometry.get(key);
    if (!old || old.text === text || old.values.length !== values.length) continue;
    steps.push((t) => {
      el.setAttribute(
        attr,
        t === 1 ? text : values.map((v, i) => old.values[i] + (v - old.values[i]) * t).join(' '),
      );
    });
  }
  const formatLabel = new Intl.NumberFormat(LOC());
  for (const [key, { el, bounds }] of after.plots) {
    const old = before.plots.get(key);
    if (!old) continue;
    const label = el.tagName === 'text';
    /** Читает округлённую подпись столбца без локализованных разделителей тысяч. */
    const number = (node) => Number(node.textContent.replace(/[\s,]/g, ''));
    const from = label ? number(old.el) : 0,
      to = label ? number(el) : 0;
    steps.push((t) => {
      const pos = t === 1 ? bounds : bounds.map((v, i) => old.bounds[i] + (v - old.bounds[i]) * t);
      el.dataset.bounds = pos;
      if (label) {
        el.setAttribute('x', pos[0]);
        el.setAttribute('y', pos[1]);
        el.firstChild.data = formatLabel.format(from + (to - from) * t);
      } else el.setAttribute('d', barPath(pos));
    });
  }
  after.shares.forEach((el, i) => {
    const old = before.shares.get(i);
    if (!old || old.style.width === el.style.width) return;
    const a = parseFloat(old.style.width),
      b = parseFloat(el.style.width);
    steps.push((t) => {
      el.style.width = a + (b - a) * t + '%';
    });
  });
  if (!steps.length) return;
  let start;
  /** Применяет одинаковый сглаженный прогресс ко всем элементам до точного достижения конечных значений. */
  function frame(now) {
    start ??= now;
    const t = Math.min(1, (now - start) / currencyDuration);
    const progress = t * t * (3 - 2 * t);
    for (const step of steps) step(progress);
    if (t < 1) currencyFrame = requestAnimationFrame(frame);
  }
  for (const step of steps) step(0);
  currencyFrame = requestAnimationFrame(frame);
}
/** Останавливает прежнюю анимацию и запускает следующую только для актуального раздела и версии отчёта. */
cs.onchange = async () => {
  const section = view;
  cancelAnimationFrame(currencyFrame);
  const before = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : currencySnapshot();
  st.cur = cs.value;
  localStorage.cur = st.cur;
  if (ME || !useApi()) {
    const pending = loadReport(!!D || !!before?.plots.size || !!before?.geometry.size);
    const version = reportVersion;
    await pending;
    if (before && D && version === reportVersion && view === section) animateCurrency(before);
  }
};
/** Пересчитывает доступные записи или впервые загружает CSV, если их ещё нет. */
function loadReport(keepView = false) {
  return ME ? rebuild(keepView) : csvRows ? refreshReport(csvRows, keepView) : loadCsv();
}
/** Разбирает нажатия на периоды, легенду, компании, строки годов и столбцы месячного дохода. */
document.addEventListener('click', (e) => {
  const t = e.target,
    k = t.closest('[data-k]'),
    y = t.closest('[data-y]'),
    co = t.closest('[data-co]'),
    pb = t.closest('[data-p]'),
    rb = t.closest('[data-rp]'),
    cb = t.closest('[data-cp]');
  // On touch, the first tap pins the amount and a second tap toggles the series.
  if (t.closest('[data-ni]') && (!k || popFor === k)) return;
  if (cb) {
    const q = cb.dataset.cp.split(':');
    cpp[q[0]] = q[1];
    draw();
  } else if (rb) {
    rp = rb.dataset.rp;
    resetRateSelection();
  } else if (pb) {
    per = pb.dataset.p;
    sel = null;
    draw();
  } else if (k) {
    const i = k.dataset.k === 'bonus' ? 'bonus' : +k.dataset.k;
    hide.has(i) ? hide.delete(i) : hide.add(i);
    draw();
  } else if (co) {
    const i = +co.dataset.co;
    ex.has(i) ? ex.delete(i) : ex.add(i);
    draw();
  } else if (y && y.dataset.y) {
    per = y.dataset.y;
    selectView('home');
    sel = null;
    draw();
  } else if (t.dataset.i != null) {
    sel = sel == +t.dataset.i ? null : +t.dataset.i;
    draw();
    if (sel !== null && matchMedia('(hover:none)').matches) {
      const hit = document.querySelector(`rect[data-i="${sel}"]`);
      if (hit) showTip(hit, e.clientX, e.clientY, true);
    }
  } else if (sel != null && !(t.closest && t.closest('#det'))) {
    sel = null;
    draw();
  }
});
/** Перемещает подсказку вместе с мышью и скрывает её при уходе с активной области. */
document.addEventListener('mousemove', (e) => {
  const x = e.target.dataset && e.target.dataset.tip;
  if (!x) {
    hideTip();
    return;
  }
  showTip(e.target, e.clientX, e.clientY, false);
});
/** Загружает свежий CSV в режиме без API и выводит диагностику для локального файла или недоступного источника. */
async function loadCsv() {
  try {
    if (location.protocol == 'file:')
      throw new Error(
        'Страница открыта как файл на компьютере. Браузер так не пускает к данным из интернета. Откройте сайт по адресу GitHub Pages (https://...github.io/...).',
      );
    let r;
    try {
      r = await fetch(CFG.csv, { cache: 'no-store' });
    } catch (e) {
      throw new Error(
        'Браузер не смог получить таблицу (сеть, блокировщик рекламы или Google отклонил запрос). <a href="' +
          CFG.csv +
          '" target="_blank">Откройте ссылку на таблицу напрямую</a>: должен скачаться или показаться CSV. Если там ошибка, лист не опубликован как CSV.',
      );
    }
    if (!r.ok)
      throw new Error(
        'Таблица недоступна (код ' + r.status + '). Проверьте публикацию листа и ссылку в config.js',
      );
    csvRows = Calc.rows(await r.text());
    await refreshReport(csvRows);
  } catch (e) {
    $('#main').innerHTML = T(
      `<div class="hd"></div><div class="err"><b>Не удалось загрузить данные.</b><br>${e.message}</div>`,
    );
  }
}
/** Сначала восстанавливаем язык интерфейса, затем асинхронно запрашиваем данные. */
applyLang();
load();
