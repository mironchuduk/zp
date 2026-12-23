/** @file Страницы отчёта и их HTML и SVG. Представления читают общую модель D, обработчики в app.js используют атрибуты data-*. */

/** Пересчитывает модель из исходных строк с текущими настройками и курсами. */
function calc() {
  D = Calc.compute(R, {
    now: reportDate,
    deferTodaySalary: deferTodaySalary(reportClock),
    hours: st.h,
    infl: st.i / 100,
    fx,
    cpi,
  });
}
/** Выбирает месяцы графика. В режиме «Сейчас» график сохраняет всю историю. */
function range() {
  const M = D.M;
  if (per == 'all' || per == 'now') return M;
  if (per == '12') return M.slice(-12);
  return M.filter((m) => Math.floor(m.idx / 12) == +per);
}
/** Подбирает верхнюю границу и деления оси, чтобы подписи легко читались. */
function niceScale(v) {
  let best = null;
  const k0 = Math.floor(Math.log10(v));
  [k0 - 2, k0 - 1, k0].forEach((k) =>
    [1, 2, 5, 2.5, 4, 3, 6, 8].forEach((m) => {
      const s = m * Math.pow(10, k),
        n = Math.ceil(v / s - 1e-9);
      if (n < 3 || n > 6) return;
      if (!best || n * s < best.step * best.n * 0.95) best = { step: s, n };
    }),
  );
  return best || { step: v / 4, n: 4 };
}
/** Округляет масштаб до удобного для графика значения. */
function nice(v) {
  const e = Math.pow(10, Math.floor(Math.log10(v / 4))),
    f = v / 4 / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}
/** Разбивает доход месяца на видимые части. Подработки уже входят в сумму без премий, поэтому вычитаем их из оклада. */
function incomeParts(m, vis, showBonuses = true) {
  const parts = [];
  for (const { k, name } of D.C) {
    if (!vis[k]) continue;
    const color = COL[k % COL.length];
    /** Добавляет отдельный сегмент с привязкой к компании и типу выплаты. */
    const add = (value, label, bonus = false) => {
      if (value > 0) parts.push({ k, value, name, label, color, opacity: bonus ? 0.4 : 1, bonus });
    };
    add(m.s[k] - m.jobs[k], 'Зарплата');
    add(m.jobs[k], 'Подработка');
    if (showBonuses) add(m.p[k], 'Премия', true);
  }
  return parts;
}
/** Собирает подсказку столбца из его составляющих и итога. */
function incomeTip(m, parts, total) {
  /** Форматирует сумму для подсказки в валюте отчёта. */
  const money = (v) => v.toLocaleString(LOC(), { maximumFractionDigits: 2 }) + '&nbsp;' + sym();
  const rows = parts
    .map(
      ({ name, label, color, opacity, value }) =>
        `<div class="income-row"><i style="background:${color};opacity:${opacity}"></i><span>${name}<small>${label}</small></span><strong>${money(value)}</strong></div>`,
    )
    .join('');
  return `<div class="income-tip"><b>${mname(m)}</b>${rows}<div class="income-total"><span>Итого</span><strong>${money(total)}</strong></div></div>`;
}
/** Строит SVG-контур сегмента с учётом скругления верхнего края. */
function barPath([left, right, top, bottom, radius]) {
  const edge = radius
    ? `V${top + radius} Q${left} ${top} ${left + radius} ${top} H${right - radius} Q${right} ${top} ${right} ${top + radius}`
    : `V${top} H${right}`;
  return `M${left} ${bottom} ${edge} V${bottom} Z`;
}
/**
 * Рисует месячные доходы на главной и в разделе компаний. Индексы связывают столбцы с детализацией, координаты нужны для анимации.
 * @param {Array} ms Месяцы в порядке отображения.
 * @param {Array} vis Видимые компании.
 * @param {boolean} main Режим главной страницы.
 * @param {boolean} [showBonuses=true] Включать премии в столбцы и итоги.
 */
function chart(ms, vis, main, showBonuses = true) {
  const W = CW(),
    H = main ? 250 : 200,
    pb = 22,
    pt = 10,
    /** Суммирует видимые сегменты для расчёта высоты столбца. */
    tot = (m) => m.s.reduce((a, v, k) => a + (vis[k] ? v + (showBonuses ? m.p[k] : 0) : 0), 0),
    sc = niceScale(Math.max(1, ...ms.map(tot)) * (ms.length <= 14 ? 1.12 : 1.02)),
    mx = sc.step * sc.n,
    pl = Math.max(42, n0(mx).length * 7.4 + 14),
    bw = (W - pl) / ms.length,
    bwid = Math.min(bw * 0.7, 48),
    /** Переводит величину дохода в вертикальную координату SVG. */
    y = (v) => pt + (H - pt - pb) * (1 - v / mx);
  let g = '<g class="income-axis">';
  for (let t = 0; t <= sc.n; t++) {
    const v = sc.step * t;
    g += `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--line)"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${n0(v)}</text>`;
  }
  g += '</g>';
  ms.forEach((m, j) => {
    const x = pl + j * bw;
    const parts = incomeParts(m, vis, showBonuses);
    const left = x + (bw - bwid) / 2,
      right = left + bwid;
    let a = 0;
    parts.forEach(({ k, value, color, opacity, bonus }, index) => {
      const bottom = y(a);
      a += value;
      const top = y(a);
      // Leave even the smallest payments visible.
      const gap = index ? Math.min(1.2, (bottom - top) / 3) : 0;
      const radius = index === parts.length - 1 ? Math.min(3, bwid / 2, bottom - top - gap) : 0;
      const bounds = [left, right, top, bottom - gap, radius];
      g += `<path class="bar" data-company="${k}" data-month="${m.idx}" data-value="${value}"${bonus ? ' data-bonus' : ''} data-plot="${m.idx}-${index}" data-bounds="${bounds}" d="${barPath(bounds)}" fill="${color}" opacity="${opacity}"/>`;
    });
    if (ms.length <= 14 && a > 0)
      g += `<text data-plot="${m.idx}" data-bounds="${x + bw / 2},${y(a) - 6}" x="${x + bw / 2}" y="${y(a) - 6}" text-anchor="middle" style="fill:var(--ink);font-size:11px;font-weight:600;pointer-events:none">${n0(a)}</text>`;
    if (ms.length <= 14 || j % Math.ceil(ms.length / 10) == 0)
      g += `<text x="${x + bw / 2}" y="${H - 5}" text-anchor="middle">${MN[m.idx % 12]} ${String(Math.floor(m.idx / 12)).slice(2)}</text>`;
    const tp = incomeTip(m, parts, a);
    g += `<rect ${main ? `data-i="${m.i}"` : ''} data-m="1" data-tip="${esc(tp)}" x="${x}" y="0" width="${bw}" height="${H - pb}" fill="${main && sel == m.i ? '#6c4de022' : 'transparent'}"/>`;
  });
  return `<svg data-income="${main ? 'main' : vis.indexOf(true)}" viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>`;
}
/** Отображает долю в процентах. */
const pct = (x) => (x * 100).toFixed(1).replace('.', DS()) + '%';
/** Показывает доли компаний на кольцевой диаграмме и рядом приводит суммы и премии. */
function dist(ms) {
  const lab =
    per == 'all' || per == 'now'
      ? 'за всё время'
      : per == '12'
        ? 'за последние 12 месяцев'
        : 'за ' + per + ' год';
  const C = D.C.map((c) => ({
      c,
      t: ms.reduce((a, m) => a + m.s[c.k] + m.p[c.k], 0),
      p: ms.reduce((a, m) => a + m.p[c.k], 0),
    }))
      .filter((x) => x.t > 0.005)
      .sort((a, b) => b.t - a.t),
    T = C.reduce((a, x) => a + x.t, 0);
  if (!T)
    return `<div class="card big"><div class="cap">Вклад компаний</div><div class="s" style="margin-top:10px">Нет дохода за выбранный период</div></div>`;
  const R = 62,
    Ln = 2 * Math.PI * R;
  let off = 0;
  const arcs = C.map((x) => {
    const f = x.t / T,
      s = `<circle data-motion="arc-${x.c.k}" r="${R}" cx="90" cy="90" fill="none" stroke="${COL[x.c.k % 6]}" stroke-width="26" stroke-dasharray="${Math.max(f * Ln - (C.length > 1 ? 2 : 0), 0.1)} ${Ln}" stroke-dashoffset="${-off * Ln}" transform="rotate(-90 90 90)" data-tip="<b>${x.c.name}</b><br>${$$(x.t)} · ${pct(f)}"/>`;
    off += f;
    return s;
  }).join('');
  return `<div class="card big"><div class="cap">Вклад компаний, ${lab}</div><div class="dist"><svg viewBox="0 0 180 180" width="180" height="180">${arcs}<text class="dist-total" x="90" y="89" text-anchor="middle" style="font-size:17px;font-weight:700;fill:var(--ink)">${n0(T)}</text><text x="90" y="105" text-anchor="middle" style="font-size:10px">всего · ${sym()}</text></svg>
 <div>${C.map((x) => `<div data-motion="row-${x.c.k}" class="dr"><div><i class="dot" style="background:${COL[x.c.k % 6]}"></i><b>${x.c.name}</b></div><div class="dbar"><span style="width:${(x.t / T) * 100}%;background:${COL[x.c.k % 6]}"></span></div><div class="r"><b>${$$(x.t)}</b> · ${pct(x.t / T)}${x.p > 0.005 ? `<small>в т.ч. премии ${$$(x.p)}</small>` : ''}</div></div>`).join('')}</div></div></div>`;
}
/** Формирует подпись активного периода обзора. */
const plab = () =>
  per == 'all' || per == 'now'
    ? 'за всё время'
    : per == '12'
      ? 'за последние 12 месяцев'
      : 'за ' + per + ' год';
/** Оценивает влияние валютных колебаний, сравнивая фактический доход с доходом по курсам начала периода. */
function fxEff(ms) {
  const ref = dayOf(new Date(Math.floor(ms[0].idx / 12), ms[0].idx % 12, 1)),
    today = dayOf(reportDate),
    O = { now: reportDate, deferTodaySalary: deferTodaySalary(reportClock), hours: st.h, infl: st.i / 100 },
    cs = [...new Set(R.map((r) => r.cur))].filter((c) => c != st.cur),
    act = ms.reduce((a, m) => a + m.tot, 0),
    /** Повторяет расчёт с заданной функцией курса и суммирует только исследуемые месяцы. */
    run = (f) => {
      const d = Calc.compute(R, { ...O, fx: f });
      return ms.reduce((a, m) => a + d.M[m.i].tot, 0);
    },
    cons = run((c, d) => fx(c, ref));
  return {
    act,
    cons,
    eff: act - cons,
    by: cs
      .map((c) => ({
        c,
        eff: act - run((x, d) => (x == c ? fx(x, ref) : fx(x, d))),
        r0: fx(c, ref),
        r1: fx(c, today),
      }))
      .filter((x) => Math.abs(x.eff) > 0.005),
  };
}
/** Показывает валютный эффект за период и вклад отдельных валют. */
function fxBlock(ms) {
  if (!fxUsed || !ms.length) return '';
  const e = fxEff(ms);
  if (!e.by.length) return '';
  const p = e.cons ? e.eff / e.cons : null,
    /** Добавляет знак изменения к денежной сумме. */
    sg = (x) => (x > 0 ? '+' : '') + $$(x);
  return `<div class="card big"><div class="cap">Влияние курсов валют, ${plab()}${ni('Эффект = доход по реальным курсам минус тот же доход по курсам на начало периода. Плюс: курс помог, минус: отнял.')}</div><div class="grid" data-g="fx" style="margin:10px 0">${card(sym(), 'Доход фактически', $$(e.act), 'по курсам НБ РБ на каждую дату')}${card('=', 'При курсах на начало периода', $$(e.cons), 'если бы курсы не менялись')}${card('±', 'Эффект курсов', sg(e.eff), p == null ? '' : pc(p) + ' к доходу', gc(e.eff))}</div>
 ${e.by.map((x) => `<div class="dr" style="grid-template-columns:90px 1fr 150px"><div><b>${x.c}</b></div><div class="s">1 ${st.cur} = ${rateFormat(1 / x.r0)} ${x.c} → ${rateFormat(1 / x.r1)} ${x.c}: ${x.c} ${x.r1 >= x.r0 ? 'укрепился' : 'ослаб'} на ${pct(Math.abs(x.r1 / x.r0 - 1))}</div><div class="r"><b class="${gc(x.eff)}">${sg(x.eff)}</b></div></div>`).join('')}</div>`;
}
/** Показывает долю премий в доходе за выбранный период. */
function premBlock(ms) {
  const J = ms.reduce((a, m) => a + m.jobs.reduce((x, y) => x + y, 0), 0),
    T = ms.reduce((a, m) => a + m.tot, 0),
    P = ms.reduce((a, m) => a + m.prT, 0);
  if (!T) return '';
  const C = D.C.map((c) => ({
      c,
      t: ms.reduce((a, m) => a + m.s[c.k] + m.p[c.k], 0),
      p: ms.reduce((a, m) => a + m.p[c.k], 0),
    }))
      .filter((x) => x.t > 0.005)
      .sort((a, b) => b.t - a.t),
    /** Делит полосу высоты h между премией p и остальным доходом из общей суммы t. */
    bar = (p, t, h) =>
      `<div class="sb" style="height:${h}px"><span style="width:${(1 - p / t) * 100}%;background:var(--ac)"></span><span style="width:${(p / t) * 100}%;background:#e4607a"></span></div>`;
  return `<div class="card big"><div class="cap">Доля премий в доходе, ${plab()}${ni('Сколько дохода за период пришло из премий, в целом и по каждой компании.')}</div>
 <div class="pm"><div><div class="big2">${pct(P / T)}</div><div class="s">${P > 0 ? $$(P) + ' из ' + $$(T) : 'премий за период не было'}</div></div><div>${bar(P, T, 16)}<div class="leg" style="margin-top:10px"><span style="cursor:default"><i class="dot" style="background:var(--ac)"></i>зарплата ${$$(T - P - J)}${J ? ' · Подработки ' + $$(J) : ''}</span><span style="cursor:default"><i class="dot" style="background:#e4607a"></i>премии ${$$(P)}</span></div></div></div>
 ${C.map((x) => `<div data-motion="row-${x.c.k}" class="dr" style="grid-template-columns:150px 1fr 190px"><div><i class="dot" style="background:${COL[x.c.k % 6]}"></i><b>${x.c.name}</b></div>${bar(x.p, x.t, 8)}<div class="r"><b>${pct(x.p / x.t)}</b><small>${$$(x.p)} из ${$$(x.t)}</small></div></div>`).join('')}</div>`;
}
/** Сравнивает доходы за сопоставимые интервалы с поправкой на инфляцию. */
function growthBlock() {
  const t = reportDate,
    cy = t.getFullYear(),
    tm = t.getMonth(),
    td = t.getDate(),
    /** Форматирует изменение со знаком. */
    sg = (x) => (x > 0 ? '+' : '') + $$(x),
    /** Преобразует календарную дату в номер дня UTC. */
    dn = (y, m, d) => Date.UTC(y, m, d) / 864e5,
    /** Находит середину интервала в долях месяца для поправки на рост цен. */
    mid = (a, b) => {
      const x = new Date(((a + b) / 2) * 864e5);
      return x.getUTCFullYear() * 12 + x.getUTCMonth() + (x.getUTCDate() - 1) / 30.4;
    },
    /** Сравнивает суммы двух периодов по включительным границам дней. */
    cmp = (lab, pl, a, b, a0, b0) => {
      const c = D.daySum(a, b),
        p = D.daySum(a0, b0);
      if (!(p > 0)) return null;
      const g = c / p - 1,
        r = cpi(mid(a, b)) / cpi(mid(a0, b0));
      return { lab, pl, c, p, d: c - p, g, rg: (1 + g) / r - 1, dr: c - p * r };
    },
    today = dn(cy, tm, td),
    pr = `${td} ${MN[tm]}`,
    rows = [
      cmp(
        'Последние 12 мес.',
        'пред. 12 мес.',
        dn(cy, tm - 12, td) + 1,
        today,
        dn(cy, tm - 24, td) + 1,
        dn(cy, tm - 12, td),
      ),
      cmp(
        `${cy} (1 ${MN[0]} – ${pr})`,
        `${cy - 1} (1 ${MN[0]} – ${pr})`,
        dn(cy, 0, 1),
        today,
        dn(cy - 1, 0, 1),
        dn(cy - 1, tm, td),
      ),
    ];
  for (let y = cy - 1; y > Math.floor(D.first / 12); y--)
    rows.push(cmp(String(y), String(y - 1), dn(y, 0, 1), dn(y, 11, 31), dn(y - 1, 0, 1), dn(y - 1, 11, 31)));
  const R2 = rows.filter(Boolean),
    ytd = R2.find((x) => x.lab.startsWith(cy + ' ')),
    l = D.l12;
  return `<div class="card big"><div class="cap">Рост дохода${ni('Сравниваются одинаковые отрезки года: например, январь–октябрь этого года с январём–октябрём прошлого. «С учётом инфляции»: доход прошлого периода пересчитан в цены текущего (в скобках разница в сумме). Инфляция: ' + cpiSrc + ' «Среднегодовой рост» — единый годовой процент, при котором за те же годы получился бы такой же итог (сложный процент).')}</div>
 <div class="grid" data-g="growth" style="margin:12px 0">${card('%', 'Реальный рост, 12 мес.', pc(l.r), 'номинально ' + pc(l.g), gc(l.r))}${card('↗', 'Среднегодовой рост', pc(D.cagrR), 'номинально ' + pc(D.cagr), gc(D.cagrR))}${ytd ? card('△', `${cy} к ${cy - 1}, тот же период`, pc(ytd.rg), sg(ytd.d) + ' · номинально ' + pc(ytd.g), gc(ytd.rg)) : ''}</div>
 ${R2.length ? `<div style="overflow-x:auto"><table><tr><th>Период</th><th>Доход</th><th>Сравнение с</th><th>Доход</th><th>Изменение</th><th>Изменение, %</th><th>С учётом инфляции</th></tr>${R2.map((x) => `<tr><td><b>${x.lab}</b></td><td>${$$(x.c)}</td><td>${x.pl}</td><td>${$$(x.p)}</td><td class="${gc(x.d)}">${sg(x.d)}</td><td class="${gc(x.g)}">${pc(x.g)}</td><td class="${gc(x.rg)}">${pc(x.rg)} <span class="s">(${sg(x.dr)})</span></td></tr>`).join('')}</table></div>` : '<div class="s">Для сравнения нужен хотя бы год данных.</div>'}</div>`;
}
/** Связывает пункты легенды с фильтрами графика и суммами за видимый период. */
function incomeLegend(ms, showBonuses) {
  if (!ms.length) return '';
  const period = mname(ms[0]) + (ms.length > 1 ? ' — ' + mname(ms[ms.length - 1]) : '');
  const items = [];
  for (const { k, name } of D.C) {
    const base = ms.reduce((sum, m) => sum + m.s[k], 0);
    const premiums = ms.reduce((sum, m) => sum + m.p[k], 0);
    if (!base && !premiums) continue;
    const bonus = showBonuses ? premiums : 0;
    const total = base + bonus;
    const hint = esc(period + '\nИтого: ' + $$(total) + (bonus ? '\nв т.ч. премии ' + $$(bonus) : ''));
    items.push(
      `<button type="button" class="income-key" data-k="${k}" aria-pressed="${!hide.has(k)}" data-ni="${hint}" aria-description="${hint}"><i class="dot" style="background:${COL[k % COL.length]}"></i>${name}</button>`,
    );
  }
  const bonuses = ms.reduce(
    (sum, m) => m.p.reduce((total, value, k) => hide.has(k) ? total : total + value, sum),
    0,
  );
  if (bonuses) {
    const hint = esc(period + '\nПремии: ' + $$(bonuses));
    items.push(
      `<button type="button" class="income-key" data-k="bonus" aria-pressed="${showBonuses}" data-ni="${hint}" aria-description="${hint}"><i class="dot" style="background:#aaa;opacity:.5"></i>премии (светлее)</button>`,
    );
  }
  return items.join('');
}
/** Собирает обзор, совмещая показатели карьеры с блоками выбранного периода. */
function home() {
  const l = D.l12,
    A = D.all,
    dd = st.d,
    yrs = D.ys.map((s) => s.y),
    ms = range(),
    m = sel != null ? D.M[sel] : null,
    showBonuses = !hide.has('bonus'),
    visible = D.C.map((c) => !hide.has(c.k)),
    details = m ? incomeParts(m, visible, showBonuses) : [],
    /** Нормирует показатель, сохраняя отсутствие данных отдельно от нулевого дохода. */
    dv = (x) => (x == null ? null : x / dd);
  /** Формирует кнопку фильтра обзора и отмечает выбранный период. */
  const periodButton = (value, label) =>
    `<button class="${value === per ? 'on' : ''}" data-p="${value}">${label}</button>`;
  const presets = [
    ['now', 'Сейчас'],
    ['12', '12 месяцев'],
    ['all', 'Всё время'],
  ].map(([value, label]) => periodButton(value, label)).join('');
  const yearButtons = yrs.slice().reverse().map((y) => periodButton(String(y), y)).join('');
  const now = per == 'now',
    S = now
      ? { am: D.salNow, hr: D.rateNow, ay: D.salNow * 12 }
      : per == '12'
        ? l
        : per == 'all'
          ? A
          : D.ys.find((s) => s.y == +per) || l;
  /** Формирует ячейку сводки со значением и подписью для сравнения. */
  const hs = (lab, v, al) =>
    `<div class="hs"><span class="cap">${lab}</span><b>${v}</b><small>${al}</small></div>`;
  const L = [],
    /** Регистрирует блок обзора по устойчивому идентификатору для сохранения порядка. */
    B = (id, x) => {
      L.push({ id, html: x });
      return '';
    },
    bestC = D.C.reduce((a, c) => (c.t > a.t ? c : a), D.C[0]),
    bestY = D.ys.reduce((a, s) => (s.t > a.t ? s : a), D.ys[0]),
    sr = R.filter((r) => !r.p),
    maxS = sr.reduce((a, r) => (uu(r) > uu(a) ? r : a), sr[0]),
    Mx = D.M,
    th = D.rec.tot * 0.97,
    /** Ищет наибольший оклад за полный отработанный месяц. Исключает текущий месяц и подработки. */
    mxs = (() => {
      let b = null;
      D.M.forEach((m) => {
        if (m.idx >= D.cur) return;
        D.C.forEach((c) => {
          if (D.f[c.k][m.i] > 0.999 && m.s[c.k] > m.jobs[c.k] && (!b || m.s[c.k] - m.jobs[c.k] > b.v))
            b = { v: m.s[c.k] - m.jobs[c.k], c: c.name, m };
        });
      });
      return b;
    })();
  let ra = D.rec.i,
    rb = D.rec.i;
  while (ra > 0 && Mx[ra - 1].tot >= th) ra--;
  while (rb < Mx.length - 1 && Mx[rb + 1].tot >= th) rb++;
  const html = `<h2>Обзор</h2>${B('hero', `<div class="hero"><div class="seg overview-periods"><div class="overview-presets">${presets}</div><div class="overview-years">${yearButtons}</div>${now ? '<span class="s overview-period-note">без премий</span>' : ''}</div><div class="hr">${hs('в час', n2(S.hr) + '\u00a0' + sym(), now ? '12 мес.: ' + n2(l.hr) : 'сейчас: ' + n2(D.rateNow))}${hs('в день', $$(dv(S.am)), now ? '12 мес.: ' + $$(dv(l.am)) : 'сейчас: ' + $$(dv(D.salNow)))}${hs('в месяц', $$(S.am), now ? '12 мес.: ' + $$(l.am) : 'сейчас: ' + $$(D.salNow))}${hs('в год', $$(S.ay), now ? '12 мес.: ' + $$(l.ay) : 'сейчас: ' + $$(D.salNow * 12))}</div></div>`)}${B('kpi', `<div class="grid" data-g="kpi">${card('⌛', 'Общий стаж', expStr(A.mo), 'с ' + mname(D.M[0]))}${card('∑', 'Всего', $$(A.t), 'за ' + fm(A.mo) + ' мес. работы')}${card(sym(), 'Сейчас', $$(D.salNow), 'в месяц, ставка ' + n2(D.rateNow) + ' ' + sym() + '/ч')}${card('★', 'Самый долгий стаж', D.longest.name, fm(D.longest.mo) + ' мес.')}${card('◎', 'Принесла больше всего', bestC.name, $$(bestC.t) + ' · ' + pct(bestC.share))}${card('↑', 'Максимальная зарплата', mxs ? $$(mxs.v) : '—', mxs ? mxs.c + ', ' + mname(mxs.m) : 'пока нет полного месяца')}${card('▲', 'Рекорд месяца', $$(D.rec.tot), ra == rb ? mname(D.rec) : mname(D.M[ra]) + ' — ' + mname(D.M[rb]) + ' · ' + (rb - ra + 1) + ' мес. подряд')}${card('◆', 'Лучший год', String(bestY.y), $$(bestY.t))}</div>`)}${B(
    'month',
    `<div class="card big"><div class="cap">Доход по месяцам</div><div class="leg" style="margin:8px 0">${incomeLegend(ms, showBonuses)}</div>${chart(
      ms,
      visible,
      true,
      showBonuses,
    )}
 ${
   m
     ? `<div class="s" id="det"><b>${mname(m)}:</b> ${details
         .map((p) => p.name + ' · ' + p.label + ' ' + $$(p.value))
         .join(
           ' · ',
         )} → <b>${$$(details.reduce((sum, part) => sum + part.value, 0))}</b></div>`
     : ''
 }</div>`,
  )}${B('growth', growthBlock())}${B('dist', dist(ms))}${B('prem', premBlock(ms))}${B('fx', fxBlock(ms))}`;
  return '<h2>Обзор' + tickerHtml() + '</h2>' + wrap('home', L);
}
const cpp = {};
/** Строит подробный отчёт по одной компании и её выплатам. */
function det(c) {
  const k = c.k,
    Cf = D.f[k],
    idxs = Cf.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
  if (!idxs.length) return '';
  const i0 = idxs[0],
    i1 = idxs[idxs.length - 1],
    today = dayOf(new Date()),
    /** Пересчитывает исходную сумму по курсу начала записи. */
    u = (r) => r.a * D.fx(r.cur, dayOf(r.s)),
    /** Сохраняет исходную валюту и при необходимости показывает приблизительный эквивалент. */
    am = (r) => (r.cur == st.cur ? $$(r.a) : n0(r.a) + '\u00a0' + r.cur + ' (≈' + $$(u(r)) + ')'),
    sr = R.filter((r) => r.c == c.name && !r.p).sort((a, b) => a.s - b.s),
    pr = R.filter((r) => r.c == c.name && r.p).sort((a, b) => a.s - b.s),
    opn = sr.some((r) => !r.e),
    ld = opn ? today : Math.max(...sr.map((r) => dayOf(r.e))),
    yrs = [...new Set(idxs.map((i) => Math.floor(D.M[i].idx / 12)))].sort((a, b) => b - a);
  let mode = cpp[k] || 'all';
  if (/^\d{4}$/.test(mode) && !yrs.includes(+mode)) mode = 'all';
  let w0 = i0,
    w1 = i1;
  if (mode == '12' || mode == 'now') w0 = Math.max(i0, i1 - 11);
  else if (/^\d{4}$/.test(mode)) {
    const ii = idxs.filter((i) => Math.floor(D.M[i].idx / 12) == +mode);
    w0 = ii[0];
    w1 = ii[ii.length - 1];
  }
  const ms = D.M.slice(w0, w1 + 1),
    mo = ms.reduce((a, m) => a + Cf[m.i], 0),
    job = ms.reduce((a, m) => a + m.jobs[k], 0),
    sal = ms.reduce((a, m) => a + m.s[k], 0),
    pm = ms.reduce((a, m) => a + m.p[k], 0),
    tot = sal + pm,
    all = ms.reduce((a, m) => a + m.tot, 0),
    am0 = mo ? tot / mo : 0,
    act = sr.filter((r) => !r.gig && dayOf(r.s) <= ld && (!r.e || dayOf(r.e) >= ld)),
    rate = act.reduce((s, r) => s + r.a * D.fx(r.cur, ld), 0),
    dA = Date.UTC(Math.floor(D.M[w0].idx / 12), D.M[w0].idx % 12, 1) / 864e5,
    dB = Date.UTC(Math.floor(D.M[w1].idx / 12), (D.M[w1].idx % 12) + 1, 0) / 864e5,
    srw = mode == 'now' ? act : sr.filter((r) => dayOf(r.s) <= dB && (!r.e || dayOf(r.e) >= dA)),
    prw =
      mode == 'now'
        ? []
        : pr.filter((r) =>
            r.e ? dayOf(r.s) <= dB && dayOf(r.e) >= dA : dayOf(r.s) >= dA && dayOf(r.s) <= dB,
          ),
    seg = [
      ['now', opn ? 'Сейчас' : 'Последний день'],
      ['12', '12 месяцев'],
      ['all', 'Весь период'],
      ...yrs.map((y) => [String(y), String(y)]),
    ]
      .map(([v, t]) => `<button class="${v == mode ? 'on' : ''}" data-cp="${k}:${v}">${t}</button>`)
      .join(''),
    cards =
      mode == 'now'
        ? [
            ['Ставка в месяц', $$(rate)],
            ['В день', $$(rate / st.d)],
            ['В час', n2(rate / st.h) + '\u00a0' + sym()],
            ['В год', $$(rate * 12)],
          ]
        : [
            ['Месяцев', fm(mo)],
            ['Зарплата', $$(sal - job)],
            ...(job > 0 ? [['Подработки', $$(job)]] : []),
            ['Премии', $$(pm)],
            ['Доля премий', pct(tot ? pm / tot : 0)],
            ['Доля в доходе этих месяцев', pct(all ? tot / all : 0)],
            ['В день', $$(am0 / st.d)],
            ['В час', n2(am0 / st.h) + '\u00a0' + sym()],
          ];
  return `<div class="det"><div class="seg" style="margin-bottom:10px">${seg}</div><div class="s" style="margin-bottom:12px">${mode == 'now' ? 'на ' + dstr(ld) : mname(ms[0]) + ' — ' + mname(ms[ms.length - 1])}${ni('Период считается по вашим датам работы в этой компании. «Доля в доходе этих месяцев»: какую часть всего вашего дохода за эти месяцы принесла эта компания. У каждой компании свои месяцы, поэтому доли разных компаний не складываются в 100%. Общую картину с суммой 100% показывает блок «Вклад компаний» на главной.')}</div><div class="grid" style="margin-top:0">${cards.map(([l, v]) => `<div><div class="cap">${l}</div><div class="v" style="font-size:20px">${v}</div></div>`).join('')}</div>
 ${chart(
   ms,
   D.C.map((_, j) => j == k),
   false,
 )}
 <div class="cols"><div><div class="cap">Зарплата по периодам</div><table>${srw
   .filter((r) => !r.gig)
   .map((r) => {
     const salaries = sr.filter((x) => !x.gig),
       j = salaries.indexOf(r),
       g = j > 0 && u(salaries[j - 1]) > 0 ? u(r) / u(salaries[j - 1]) - 1 : null;
     return `<tr><td>${dt(r.s)} — ${r.e ? dt(r.e) : 'н.в.'}</td><td>${am(r)}</td><td class="${gc(g)}">${pc(g)}</td></tr>`;
   })
   .join('')}</table></div>
 ${mode == 'now' ? '' : `<div><div class="cap">Премии</div>${prw.length ? `<table>${prw.map((r) => `<tr><td>${r.e ? 'за ' + dt(r.s) + ' — ' + dt(r.e) : dt(r.s) + ' (за год до даты)'}</td><td>${am(r)}</td></tr>`).join('')}</table>` : '<div class="s" style="margin-top:10px">Премий не было</div>'}</div>`}</div></div>`;
}
/** Собирает страницу компаний с разбивкой доходов. */
function cos() {
  return `<h2>Компании</h2><div class="grid" style="grid-template-columns:1fr">${D.C.slice()
    .sort(recent)
    .map((c) => {
      const o = ex.has(c.k),
        col = COL[c.k % 6];
      return `<div data-motion="company-${c.k}" class="card co ${o ? 'open' : ''}" style="border-color:${col}55"><div class="ch" data-co="${c.k}"><div class="cap"><i class="dot" style="background:${col}"></i>${c.name}<span class="chev">${o ? '▴' : '▾'}</span></div><div class="v">${$$(c.t)}</div><div class="s">${c.from ? dt(c.from) + ' — ' + (c.open ? 'н.в.' : dt(c.to)) + ' · ' + fm(c.mo) + ' мес.' : 'Только премии'}<br>${(c.share * 100).toFixed(1).replace('.', DS())}% дохода · премии ${$$(c.pr)} (${pct(c.t ? c.pr / c.t : 0)})</div><div class="s" style="margin-top:10px;color:var(--ink)">${$$(c.am)} в мес. · ${$$(c.ay)} в год · ${n2(c.hr)} ${sym()}/ч</div></div>${o ? det(c) : ''}</div>`;
    })
    .join('')}</div>`;
}
/** Сводит результаты по годам и выводит детализацию выбранных строк. */
function years() {
  const l = D.l12,
    p = D.p12;
  return `<h2>Годы${ni('Рост считается по среднему доходу в месяц. Нулевые периоды в начале пропускаются, база: первый год с доходом. Реальный рост учитывает инфляцию. Нажмите на строку, чтобы открыть период на главной.' + ' «Среднегодовой рост» — единый годовой процент, при котором за те же годы получился бы такой же итог (сложный процент).')}</h2><div class="grid">${card('%', '12 мес. к предыдущим', pc(l.r), 'номинально: ' + pc(l.g), gc(l.r))}${card('Ø', 'Средний рост год к году', pc(D.avgR), 'номинально: ' + pc(D.avgG), gc(D.avgR))}${card('↗', 'Среднегодовой рост', pc(D.cagrR), 'номинально: ' + pc(D.cagr), gc(D.cagrR))}</div>
 <div class="card big"><table><tr><th>Период</th><th>Мес.</th><th>Заработано</th><th>Доля премий</th><th>В месяц</th><th>В час</th><th>Рост</th><th>Реальный</th></tr>
 ${[
   ['12 мес.', l, '12'],
   ['Пред. 12', p, ''],
   ...D.ys
     .slice()
     .reverse()
     .map((s) => [s.y, s, s.y]),
 ]
   .map(
     ([n, s, k]) =>
       `<tr class="${k ? 'y' : ''}" data-y="${k}"><td><b>${n}</b></td><td>${fm(s.mo)}</td><td>${$$(s.t)}</td><td>${s.t > 0 ? pct(s.p / s.t) : '—'}</td><td>${$$(s.am)}</td><td>${n2(s.hr)}</td><td class="${gc(s.g)}">${n == 'Пред. 12' ? '' : pc(s.g)}</td><td class="${gc(s.r)}">${n == 'Пред. 12' ? '' : pc(s.r)}</td></tr>`,
   )
   .join('')}</table>
 </div>`;
}
/** Приводит сумму к валюте отчёта на дату начала записи. */
const uu = (r) => r.a * D.fx(r.cur, dayOf(r.s)),
  /** Показывает исходную сумму и эквивалент при несовпадении валют. */
  amx = (r) => (r.cur == st.cur ? $$(r.a) : n0(r.a) + '\u00a0' + r.cur + ' (≈' + $$(uu(r)) + ')'),
  /** Экранирует двойные кавычки в тексте атрибута подсказки. */
  qt = (s) => s.replace(/"/g, '&quot;'),
  /** Создаёт доступный с клавиатуры значок пояснения. */
  ni = (t) => `<span class="ni" data-ni="${qt(t)}" tabindex="0">i</span>`;
/** Ставит действующие договоры первыми, остальные сортирует от недавних к старым. */
const recent = (a, b) => (b.open ? 1e15 : +b.to) - (a.open ? 1e15 : +a.to) || b.from - a.from;
/** Рисует периоды работы компаний на единой шкале времени. */
function timeline() {
  const C = D.C,
    rows = R.filter((r) => !r.p),
    pr = R.filter((r) => r.p),
    d0 = dayOf(new Date(Math.floor(D.first / 12), D.first % 12, 1)),
    d1 = dayOf(new Date(Math.floor(D.cur / 12), (D.cur % 12) + 1, 0)),
    W = CW(),
    pl = W < 420 ? 72 : 100,
    LH = 40,
    H = C.length * LH + 28,
    /** Переводит дату в горизонтальную координату шкалы. */
    x = (d) => pl + ((Math.min(Math.max(d, d0), d1) - d0) / (d1 - d0)) * (W - pl - 8);
  let g = '';
  for (let y = Math.floor(D.first / 12) + (D.first % 12 ? 1 : 0); y <= Math.floor(D.cur / 12); y++) {
    const xx = x(dayOf(new Date(y, 0, 1)));
    g += `<line x1="${xx}" x2="${xx}" y1="0" y2="${H - 20}" style="stroke:var(--line)" stroke-dasharray="3 4"/><text x="${xx}" y="${H - 6}" text-anchor="middle">${y}</text>`;
  }
  C.slice()
    .sort(recent)
    .forEach((c, ix) => {
      const cy = ix * LH + 4,
        col = COL[c.k % 6];
      g += `<text x="0" y="${cy + LH / 2 - 2}" style="font-size:12px;fill:var(--ink);font-weight:600">${W < 420 && c.name.length > 11 ? c.name.slice(0, 10) + '…' : c.name}</text>`;
      rows
        .filter((r) => r.c == c.name)
        .forEach((r) => {
          const a = x(dayOf(r.s)),
            b = x(r.e ? dayOf(r.e) + 1 : d1 + 1),
            w = Math.max(b - a, 3);
          g +=
            `<rect x="${a}" y="${cy}" width="${w}" height="${LH - 14}" rx="8" fill="${col}" opacity="${r.a ? 1 : 0.35}" style="stroke:var(--card)" stroke-width="1.5" data-tip="${qt(`<b>${c.name}</b><br>${dt(r.s)} — ${r.e ? dt(r.e) : 'н.в.'}<br>${amx(r)} ${r.gig ? 'Подработка' : 'в мес.'}`)}"/>` +
            (w > 56
              ? `<text x="${a + w / 2}" y="${cy + (LH - 14) / 2 + 4}" text-anchor="middle" style="fill:#fff;font-size:11px;font-weight:600;pointer-events:none">${n0(uu(r))} ${sym()}</text>`
              : '');
        });
      pr.filter((r) => r.c == c.name).forEach((r) => {
        const xx = x(dayOf(r.pay || r.e || r.s));
        g += `<path d="M${xx} ${cy - 3} l7 7 l-7 7 l-7 -7z" style="fill:var(--card)" stroke="${col}" stroke-width="2.5" data-tip="${qt(`<b>Премия · ${c.name}</b><br>${amx(r)}<br>${r.e ? 'за ' + dt(r.s) + ' — ' + dt(r.e) : 'за год до ' + dt(r.s)}${r.pay ? '<br>выплачена ' + dt(r.pay) : ''}`)}"/>`;
      });
    });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>`;
}
/** Сопоставляет номинальную зарплату с её эквивалентом в сегодняшних ценах. */
function salChart(M, rate, real) {
  if (!M.length) return '<div class="s">График появится после завершения первого месяца.</div>';
  const W = CW(),
    H = 240,
    pb = 22,
    pt = 10,
    sc = niceScale(Math.max(...real, ...rate, 1) * 1.02),
    mx = sc.step * sc.n,
    pl = Math.max(42, n0(mx).length * 7.4 + 14),
    bw = (W - pl) / M.length,
    /** Переводит зарплату в координату общей оси обеих линий. */
    y = (v) => pt + (H - pt - pb) * (1 - v / mx);
  let g = '<g class="income-axis">';
  for (let t = 0; t <= sc.n; t++) {
    const v = sc.step * t;
    g += `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--line)"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${n0(v)}</text>`;
  }
  g += '</g>';
  /** Формирует точки ступенчатой линии для одного ряда зарплат. */
  const pts = (v) => M.map((m, j) => `${pl + j * bw},${y(v[j])} ${pl + (j + 1) * bw},${y(v[j])}`).join(' ');
  g += `<polyline fill="none" stroke="#6c4de0" stroke-width="2.5" points="${pts(rate)}"/><polyline fill="none" stroke="#e4607a" stroke-width="2.5" stroke-dasharray="6 4" points="${pts(real)}"/>`;
  M.forEach((m, j) => {
    if (m.idx % 12 == 0)
      g += `<text x="${pl + j * bw}" y="${H - 5}" text-anchor="middle">${Math.floor(m.idx / 12)}</text>`;
    g += `<rect data-m="1" data-hy="${y(rate[j])}" data-hc="#6c4de0" data-hy2="${y(real[j])}" data-hc2="#e4607a" data-tip="${qt(`<b>${mname(m)}</b><br>зарплата: ${$$(rate[j])}<br>в ценах сегодня: ${$$(real[j])}`)}" x="${pl + j * bw}" y="0" width="${bw}" height="${H - pb}" fill="transparent"/>`;
  });
  return `<svg class="salary-chart" viewBox="0 0 ${W} ${H}" width="100%">${g}</svg>`;
}
/** Собирает карьерную историю, статистику повышений и сравнение зарплаты с инфляцией. */
function career() {
  const M = D.completedMonths,
    rows = R.filter((r) => !r.p && !r.gig).sort((a, b) => a.s - b.s),
    rate = M.map((m) => (m.salaryShare > 0 ? m.salT / m.salaryShare : 0)),
    real = M.map((m, j) => {
      const v = (rate[j] * cpi(D.cur)) / cpi(m.idx);
      return Number.isFinite(v) ? v : rate[j];
    }),
    j0 = rate.findIndex((v) => v > 0),
    now = D.salNow;
  const ch = [];
  rows.forEach((r, j) => {
    if (!j) return;
    const p = rows[j - 1],
      a = uu(p),
      b = uu(r);
    ch.push({
      r,
      p,
      same: p.c == r.c,
      g: a > 0 ? b / a - 1 : null,
      a,
      b,
      mo: (r.s.getFullYear() - p.s.getFullYear()) * 12 + r.s.getMonth() - p.s.getMonth(),
    });
  });
  const up = ch.filter((x) => x.same && x.g > 0.0001),
    mv = ch.filter((x) => !x.same && x.g != null),
    /** Находит среднее или возвращает null, когда наблюдений нет. */
    av = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const ng0 = 0;
  const ng = j0 >= 0 ? now / rate[j0] - 1 : null,
    rg = j0 >= 0 ? now / real[j0] - 1 : null;
  const L = [],
    /** Добавляет блок карьеры с ключом для настройки расположения. */
    B = (id, x) => {
      L.push({ id, html: x });
      return '';
    };
  /** Сравнивает годовой рост зарплаты с ростом цен. */
  const vd = (() => {
    const cy = Math.floor(D.cur / 12),
      /** Выбирает месяцы года для сравнения зарплат. */
      ym = (y) => {
        const v = M.filter((m) => Math.floor(m.idx / 12) == y && rate[m.i] > 0).map((m) => rate[m.i]);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      },
      vr = [];
    for (let y = Math.floor(D.first / 12) + 1; y <= cy; y++) {
      const a = ym(y - 1),
        b = ym(y);
      if (a > 0 && b > 0) vr.push({ y, g: b / a - 1, i: cpi(y * 12 + 5) / cpi((y - 1) * 12 + 5) - 1 });
    }
    if (!vr.length)
      return '<div class="s" style="margin-top:12px">Для сравнения с инфляцией нужны два года с зарплатой.</div>';
    const bad = vr.filter((x) => x.g <= x.i),
      cum = j0 >= 0 ? cpi(D.cur) / cpi(M[j0].idx) - 1 : null;
    return `<div style="margin-top:16px;font-size:14px"><b class="${bad.length ? 'dn' : 'up'}">${bad.length ? `Рост зарплаты обгонял инфляцию в ${vr.length - bad.length} из ${vr.length} лет, не обгонял в ${bad.map((x) => x.y).join(', ')}` : 'Рост зарплаты обгонял инфляцию в каждом году'}</b>${cum != null ? `<div class="s" style="margin-top:4px">С ${mname(M[j0])} зарплата выросла на ${pct(ng)}, цены за это время на ${pct(cum)}.</div>` : ''}</div>
  ${vr.map((x) => `<div class="dr" style="grid-template-columns:150px 1fr 1fr 70px"><div><b>${x.y}</b>${x.y == cy ? ' <span class="s">(год не закончен)</span>' : ''}</div><div class="s">зарплата в среднем ${pc(x.g)}</div><div class="s">инфляция ${pc(x.i)}</div><div class="r"><b class="${x.g > x.i ? 'up' : 'dn'}">${x.g > x.i ? 'обогнал' : 'отстал'}</b></div></div>`).join('')}`;
  })();
  const html = `<h2>Карьера</h2>${B('tl', `<div class="card big"><div class="cap">Где и когда работали${ni('Блоки: периоды зарплаты (сумма в месяц), ромбики: премии. Наведите курсор для деталей.')}</div>${timeline()}</div>`)}${B('stat', `<div class="grid" data-g="stat">${card('↑', 'Повышений в компаниях', up.length, 'средний размер ' + pc(av(up.map((x) => x.g))))}${card('⏱', 'Повышение раз в', up.length ? fm(av(up.map((x) => x.mo))) + ' мес.' : '—', 'в среднем между ступенями')}${card('⇄', 'Смен работы', mv.length, 'средний скачок ' + pc(av(mv.map((x) => x.g))))}${card('★', 'Лучший скачок при смене', mv.length ? pc(Math.max(...mv.map((x) => x.g))) : '—', '')}</div>`)}${B(
    'infl',
    `<div class="card big"><div class="cap">Зарплата и инфляция (без премий)${ni('Розовая линия: сколько стоила бы прежняя зарплата в нынешних ценах. Если фиолетовая выше, вы обогнали инфляцию.')}</div><div class="grid" data-g="infl" style="margin:10px 0">${card(sym(), 'Зарплата сейчас', $$(now), j0 >= 0 ? 'в ' + mname(M[j0]) + ' была ' + $$(rate[j0]) : '')}${card('%', 'Рост номинальный', pc(ng), 'без учёта инфляции', gc(ng))}${card('↗', 'Рост реальный', pc(rg), 'инфляция: ' + cpiSrc, gc(rg))}</div>
 <div class="leg" style="margin-bottom:6px"><span style="cursor:default"><i class="dot" style="background:#6c4de0"></i>зарплата, $ в месяц</span><span style="cursor:default"><i class="dot" style="background:#e4607a"></i>то же в ценах сегодняшнего дня</span></div>${salChart(M, rate, real)}
 <div class="s">График и сравнение по годам учитывают только завершённые месяцы.</div>
 ${vd}</div>`,
  )}${B(
    'tab',
    `<div class="card big"><div class="cap">Повышения и смены работы${ni('Суммы в выбранной валюте (другие валюты по курсу на дату начала периода). «Через» это время с предыдущей ступени.')}</div><table><tr><th>Дата</th><th>Событие</th><th>Было → стало</th><th>Изменение</th><th>Через</th></tr>${ch
      .slice()
      .reverse()
      .map(
        (x) =>
          `<tr><td>${dt(x.r.s)}</td><td>${x.same ? (x.g > 0.0001 ? 'Повышение' : x.g < -0.0001 ? 'Снижение' : 'Продление') + ' · ' + x.r.c : x.p.c + ' → ' + x.r.c}</td><td>${$$(x.a)} → ${$$(x.b)}</td><td class="${gc(x.g)}">${pc(x.g)}</td><td>${x.mo} мес.</td></tr>`,
      )
      .join('')}</table>
 </div>`,
  )}`;
  return '<h2>Карьера</h2>' + wrap('career', L);
}
/** Выбирает русскую форму слова по последним цифрам числа. */
const plr = (n, a) => {
    const m = n % 100,
      d = n % 10;
    return n + ' ' + (m > 10 && m < 15 ? a[2] : d == 1 ? a[0] : d > 1 && d < 5 ? a[1] : a[2]);
  },
  /** Выражает длительность стажа в годах и месяцах. */
  expStr = (mo) => {
    mo = Math.round(mo);
    if (lang == 'en') {
      const y = Math.floor(mo / 12),
        m = mo % 12;
      return (
        [y ? y + ' year' + (y > 1 ? 's' : '') : '', m ? m + ' month' + (m > 1 ? 's' : '') : '']
          .filter(Boolean)
          .join(' and ') || '0 months'
      );
    }
    const y = Math.floor(mo / 12),
      m = mo % 12;
    return (
      [y ? plr(y, ['год', 'года', 'лет']) : '', m ? plr(m, ['месяц', 'месяца', 'месяцев']) : '']
        .filter(Boolean)
        .join(' и ') || '0 месяцев'
    );
  };
/** Восстанавливает порядок блоков страницы и добавляет элементы управления к непустым блокам. */
function wrap(v, L) {
  let o = [];
  try {
    o = JSON.parse(localStorage['ord_' + v] || '[]');
  } catch (e) {}
  /** Отправляет незнакомые ключи в конец сохранённого списка. */
  const ix = (x) => {
    const i = o.indexOf(x.id);
    return i < 0 ? 99 : i;
  };
  L.sort((a, b) => ix(a) - ix(b));
  return L.filter((x) => x.html)
    .map(
      (x) =>
        `<div class="blk" data-b="${x.id}" data-view="${v}"><span class="mv"><button data-mv="-1" aria-label="Блок выше">↑</button><button data-mv="1" aria-label="Блок ниже">↓</button><i class="gr" title="Перетащить">⠿</i></span>${x.html}</div>`,
    )
    .join('');
}
/** Сохраняет порядок блоков активной страницы. */
const saveOrder = (v) => {
  localStorage['ord_' + v] = JSON.stringify(
    [...document.querySelectorAll('.blk[data-view="' + v + '"]')].map((b) => b.dataset.b),
  );
};
let drag = null;
const layoutButton = $('#layoutEdit'),
  resetButton = $('#rst');
let editingView = null;
/** Согласует видимость и состояние кнопок с режимом редактирования. */
function updateLayoutTools() {
  const available = D && !document.body.classList.contains('auth') && $('#main .blk');
  if (editingView && (!available || editingView !== view)) {
    editingView = null;
    syncSettings();
  }
  const editing = editingView !== null;
  document.body.classList.toggle('editing', editing);
  layoutButton.hidden = !available;
  layoutButton.title = T(editing ? 'Готово' : 'Редактировать расположение');
  layoutButton.setAttribute('aria-label', layoutButton.title);
  layoutButton.querySelector('span').textContent = T('Готово');
  resetButton.hidden = !editing;
  resetButton.textContent = T('Сбросить расположение');
  if (!editing)
    document
      .querySelectorAll('.blk[draggable],.card[draggable]')
      .forEach((el) => el.removeAttribute('draggable'));
}
/** Переключает редактирование страницы и синхронизирует настройки при выходе. */
layoutButton.onclick = () => {
  if (editingView) syncSettings();
  editingView = editingView ? null : view;
  updateLayoutTools();
};
/** Выходит из редактирования по Escape через обычную кнопку завершения. */
document.addEventListener('keydown', (e) => {
  if (editingView && e.key === 'Escape') layoutButton.click();
});
/** Снимает разрешение на перетаскивание, если пользователь только нажал на ручку. */
document.addEventListener('mouseup', () => {
  if (!drag)
    document
      .querySelectorAll('.blk[draggable],.card[draggable]')
      .forEach((el) => el.removeAttribute('draggable'));
});
/** Меняет соседние блоки местами по нажатию стрелки. */
document.addEventListener('click', (e) => {
  if (!editingView) return;
  const a = e.target.closest && e.target.closest('[data-mv]');
  if (!a) return;
  const b = a.closest('.blk'),
    dn = +a.dataset.mv > 0,
    s = dn ? b.nextElementSibling : b.previousElementSibling;
  if (s && s.classList.contains('blk')) {
    s.parentNode.insertBefore(b, dn ? s.nextSibling : s);
    saveOrder(b.dataset.view);
  }
});
/** Разрешает перетаскивать блок за ручку в режиме редактирования. */
document.addEventListener('mousedown', (e) => {
  const g = e.target.closest && e.target.closest('.gr');
  if (editingView && g) g.closest('.blk').draggable = true;
});
/** Запоминает перемещаемый элемент и отмечает его на странице. */
document.addEventListener('dragstart', (e) => {
  if (!editingView) return;
  const b =
    e.target.closest &&
    (e.target.closest('.card[draggable=true]') || e.target.closest('.blk[draggable=true]'));
  if (!b) return;
  drag = b;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', b.dataset.b || b.dataset.cid);
  b.classList.add('dragging');
});
/** Выбирает место вставки блока по позиции указателя. */
document.addEventListener('dragover', (e) => {
  if (!drag || !drag.classList.contains('blk')) return;
  e.preventDefault();
  const t = e.target.closest('.blk');
  if (t && t != drag && t.dataset.view == drag.dataset.view) {
    const r = t.getBoundingClientRect();
    t.parentNode.insertBefore(drag, e.clientY < r.top + r.height / 2 ? t : t.nextSibling);
  }
});
/** Завершает перенос, убирает временные стили и сохраняет порядок. */
document.addEventListener('dragend', () => {
  if (!drag) return;
  drag.draggable = false;
  drag.classList.remove('dragging');
  if (drag.classList.contains('card')) saveCards(drag.parentNode);
  else saveOrder(drag.dataset.view);
  drag = null;
});
/** После подтверждения сбрасывает порядок блоков и карточек на всех страницах. */
resetButton.onclick = () => {
  if (!editingView || !confirm(T('Сбросить расположение блоков и карточек во всех разделах?'))) return;
  Object.keys(localStorage)
    .filter((k) => k.startsWith('ord_') || k.startsWith('oc_'))
    .forEach((k) => delete localStorage[k]);
  if (D) draw();
};
/** Восстанавливает порядок карточек отдельно для каждой сетки. */
const cardOrder = () =>
    document.querySelectorAll('.grid[data-g]').forEach((g) => {
      let o = [];
      try {
        o = JSON.parse(localStorage['oc_' + g.dataset.g] || '[]');
      } catch (e) {}
      if (!o.length) return;
      if (g.dataset.g === 'cpi') {
        const oldLabels = ['Последний год с данными', 'За последние 12 мес.', 'Latest year with data', 'Last 12 mo.'];
        o = o.map((id) => oldLabels.includes(id) ? 'cpi-recent' : id);
      }
      /** Определяет позицию карточки по её сохранённому ключу. */
      const ix = (c) => {
        const i = o.indexOf(c.dataset.cid);
        return i < 0 ? 99 : i;
      };
      [...g.children].sort((a, b) => ix(a) - ix(b)).forEach((c) => g.appendChild(c));
    }),
  /** Записывает текущую последовательность карточек сетки. */
  saveCards = (g) => {
    localStorage['oc_' + g.dataset.g] = JSON.stringify([...g.children].map((c) => c.dataset.cid));
  };
/** Перемещает карточку стрелками внутри её сетки. */
document.addEventListener('click', (e) => {
  if (!editingView) return;
  const a = e.target.closest && e.target.closest('[data-mc]');
  if (!a) return;
  const c = a.closest('.card'),
    dn = +a.dataset.mc > 0,
    s = dn ? c.nextElementSibling : c.previousElementSibling;
  if (s) {
    c.parentNode.insertBefore(c, dn ? s.nextSibling : s);
    saveCards(c.parentNode);
  }
});
/** Включает перетаскивание отдельной карточки за ручку. */
document.addEventListener('mousedown', (e) => {
  const g = e.target.closest && e.target.closest('.gc');
  if (editingView && g) g.closest('.card').draggable = true;
});
/** Выбирает позицию карточки в пределах исходной сетки. */
document.addEventListener('dragover', (e) => {
  if (!drag || !drag.classList.contains('card')) return;
  e.preventDefault();
  const t = e.target.closest('.card');
  if (t && t != drag && t.parentNode == drag.parentNode) {
    const r = t.getBoundingClientRect();
    t.parentNode.insertBefore(drag, e.clientX < r.left + r.width / 2 ? t : t.nextSibling);
  }
});
if (typeof window != 'undefined') {
  let rt, layoutWidth = window.innerWidth;
  /** Панели мобильного браузера меняют высоту окна. Замена SVG в этот момент прерывает выделение. */
  addEventListener('resize', () => {
    if (window.innerWidth === layoutWidth) return;
    layoutWidth = window.innerWidth;
    clearTimeout(rt);
    /** Пересчитывает размеры графиков после паузы, если отчёт уже загружен. */
    rt = setTimeout(() => {
      if (D) draw();
    }, 200);
  });
}
let MK = null,
  MKerr = null,
  MKbusy = false,
  rp = 'all',
  rateSelection = null;
/** Преобразует индекс месяца в подпись месяца и года. */
const mi = (i) => MN[i % 12] + ' ' + Math.floor(i / 12),
  /** Форматирует номер дня через полдень UTC. */
  dstr = (d) => dt(new Date(d * 864e5 + 432e5)),
  /** Подписывает последнюю доступную точку CPI с учётом частоты публикации. */
  lastLbl = () =>
    cpiMeta.pts
      ? cpiMeta.monthly
        ? mi(cpiMeta.last)
        : Math.floor(cpiMeta.last / 12) + ' год'
      : 'нет данных';
/** Определяет инфляцию за год и статус доступных наблюдений. */
function yInfl(y) {
  const P = cpiMeta.pts;
  if (!P) return { v: st.i / 100, note: 'ручная ставка' };
  if (cpiMeta.monthly) {
    const m = P.filter((p) => Math.floor(p[0] / 12) == y);
    if (m.length) {
      const mm = new Set(m.map((p) => p[0] % 12)),
        pv = P.filter((p) => Math.floor(p[0] / 12) == y - 1 && mm.has(p[0] % 12));
      if (pv.length == m.length)
        return {
          v: m.reduce((s, p) => s + p[1], 0) / m.length / (pv.reduce((s, p) => s + p[1], 0) / pv.length) - 1,
          note: m.length < 12 ? 'данные до ' + MN[Math.max(...m.map((p) => p[0] % 12))] : '',
        };
    }
    return { v: cpi(y * 12 + 6) / cpi((y - 1) * 12 + 6) - 1, note: 'оценка' };
  }
  return {
    v: cpi(y * 12 + 6) / cpi((y - 1) * 12 + 6) - 1,
    note: y <= Math.floor(cpiMeta.last / 12) ? '' : 'оценка',
  };
}
/** Собирает сводные показатели CPI и годовую таблицу для валюты отчёта. */
function cpiBlock() {
  const E = Math.min(D.cur, cpiMeta.last || D.cur),
    S = D.first,
    ratio = cpi(E) / cpi(S),
    avg = Math.pow(ratio, 12 / Math.max(12, E - S)) - 1,
    cy = Math.floor(D.cur / 12),
    fy = Math.floor(S / 12),
    rows = [];
  for (let y = cy; y >= fy; y--)
    rows.push({ y, ...yInfl(y), cum: cpi(Math.min(y * 12 + 11, D.cur)) / cpi(S) - 1 });
  /** Использует один ключ карточки для годового и месячного источников. */
  const recent = (title, value, note) => card('↻', title, pc(value), note, '', 'cpi-recent');
  const rec = cpiMeta.monthly
    ? recent('За 12 месяцев', cpi(E) / cpi(E - 12) - 1, 'до ' + mi(E))
    : cpiMeta.pts
      ? recent('За ' + lastLbl(), yInfl(Math.floor(cpiMeta.last / 12)).v, 'официальные данные')
      : recent('За 12 месяцев', st.i / 100, 'ручная ставка');
  return `<div class="card big"><div class="cap">Инфляция ${GEN[st.cur]} (CPI)${ni('Годовая инфляция по среднему индексу цен за год. «Оценка» значит, что официальных данных за период ещё нет и продлена ставка последнего известного года. Накопленная считается с начала вашей карьеры.')}</div>
 <div class="grid" data-g="cpi" style="margin:12px 0">${card('Ø', 'Средняя за карьеру', pc(avg), 'в год, по данным до ' + lastLbl())}${card('∑', 'Накопленная за карьеру', pc(ratio - 1), 'цены ×' + n2(ratio))}${rec}${card('◷', 'Свежесть данных', lastLbl(), cpiMeta.src)}</div>
 <table><tr><th>Год</th><th>Инфляция за год</th><th>Накопленная с начала карьеры</th><th>Данные</th></tr>${rows.map((x) => `<tr><td><b>${x.y}</b></td><td>${pc(x.v)}</td><td>${pc(x.cum)}</td><td class="s">${x.note || 'официальные'}</td></tr>`).join('')}</table></div>`;
}
/** Загружает котировки с начала первого месяца отчёта и отмечает время загрузки. */
async function loadMarket() {
  const minD = dayOf(new Date(Math.floor(D.first / 12), D.first % 12, 1));
  MK = { ...(await fxArr(['USD', 'EUR', 'RUB'], minD)), t: Date.now() };
}
/** Читает стоимость единицы валюты в BYN, ограничивая индекс границами истории. */
const bnk = (c, d) => (c == 'BYN' ? 1 : MK.A[c][Math.min(Math.max(d - MK.lo, 0), MK.N - 1)]),
  /** Выражает единицу выбранной валюты в валюте c на день d. */
  marketRate = (c, d) => crossRate(bnk, st.cur, c, d);
/** Сопоставляет текущие курсы со средними за карьеру и отдельные годы. */
function fxAvgBlock() {
  const today = dayOf(new Date()),
    CS = quoteCurrencies(),
    cy = new Date().getFullYear(),
    fy = Math.floor(D.first / 12),
    /** Усредняет дневные кросс-курсы в доступной части интервала. */
    avg = (c, a, b) => {
      let s = 0,
        n = 0;
      for (let d = Math.max(a, MK.lo); d <= Math.min(b, today); d++) {
        s += marketRate(c, d);
        n++;
      }
      return n ? s / n : null;
    },
    /** Задаёт календарные границы для среднего курса за год. */
    yr = (y, c) => avg(c, dayOf(new Date(y, 0, 1)), dayOf(new Date(y, 11, 31))),
    rows = [
      ['Сегодня', CS.map((c) => marketRate(c, today)), null],
      ['Вся карьера, среднее', CS.map((c) => avg(c, MK.lo, today)), null],
    ];
  for (let y = cy; y >= fy; y--)
    rows.push([
      y == cy ? y + ' (на сегодня)' : String(y),
      CS.map((c) => yr(y, c)),
      CS.map((c) => yr(y - 1, c)),
    ]);
  return `<div class="card big"><div class="cap">Курсы валют: сколько стоит 1 ${st.cur}${ni('Официальные курсы НБ РБ. Для года среднее по дням года, процент: изменение к предыдущему году. Рост означает укрепление выбранной валюты.')}</div>
 <table><tr><th>Период</th>${CS.map((c) => `<th>1 ${st.cur} = ${c}</th>`).join('')}</tr>${rows.map(([n, v, p]) => `<tr><td><b>${n}</b></td>${v.map((x, i) => `<td>${x == null ? '—' : rateFormat(x)}${p && p[i] ? ` <span class="s">${pc(x / p[i] - 1)}</span>` : ''}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
/** Определяет полный интервал оси времени независимо от выделения пользователя. */
function rpRange() {
  const today = dayOf(new Date()),
    cy = new Date().getFullYear(),
    fy = Math.floor(D.first / 12),
    ys = [];
  for (let y = cy; y >= fy; y--) ys.push(y);
  let d1, d2;
  if (rp == 'all') {
    d1 = MK.lo;
    d2 = today;
  } else if (rp == '12') {
    d1 = Math.max(MK.lo, today - 365);
    d2 = today;
  } else {
    const y = +rp;
    d1 = Math.max(dayOf(new Date(y, 0, 1)) - 1, MK.lo);
    d2 = Math.min(dayOf(new Date(y, 11, 31)), today);
  }
  if (rateSelection && (rateSelection.d1 < d1 || rateSelection.d2 > d2)) rateSelection = null;
  return { d1, d2, ys };
}
/** Показывает курс на обеих границах выделения и относительное изменение. */
function rateSummary(c, start, end) {
  const a = marketRate(c, start), b = marketRate(c, end);
  return `${rateFormat(a)} → ${rateFormat(b)} <span class="s">${pc(b / a - 1)}</span>`;
}
/** Выбирает точность по величине курса и локализует десятичный разделитель. */
function rateFormat(v) {
  return (v < 0.1 ? v.toFixed(4) : v < 10 ? v.toFixed(3) : v < 100 ? v.toFixed(2) : v.toFixed(1)).replace('.', DS());
}
/** Рисует историю одной пары и слой выделения без изменения масштаба графика. */
function rateChart(c, d1, d2, col) {
  const W = Math.max(300, Math.min(560, CW())),
    H = 210,
    pl = 50,
    pb = 24,
    pt = 10,
    n = Math.max(2, d2 - d1),
    sp = Math.max(1, Math.floor(n / 180)),
    P = [];
  for (let d = d1; d <= d2; d += sp) P.push([d, marketRate(c, d)]);
  if (P[P.length - 1][0] != d2) P.push([d2, marketRate(c, d2)]);
  let mn = Math.min(...P.map((p) => p[1])),
    mx = Math.max(...P.map((p) => p[1]));
  const pad = (mx - mn || mx * 0.02) * 0.12;
  mn -= pad;
  mx += pad;
  /** Переводит день в позицию по горизонтали. */
  const x = (d) => pl + ((d - d1) / (d2 - d1 || 1)) * (W - pl - 8),
    /** Переводит курс в позицию по вертикали. */
    y = (v) => pt + (H - pt - pb) * (1 - (v - mn) / (mx - mn)),
    f = rateFormat;
  let g = '';
  for (let t = 0; t <= 3; t++) {
    const v = mn + ((mx - mn) * t) / 3;
    g += `<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" style="stroke:var(--line)"/><text class="rate-tick" x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${f(v)}</text>`;
  }
  const ticks = Math.min(3, d2 - d1);
  for (let t = 0; t <= ticks; t++) {
    const d = Math.round(d1 + ((d2 - d1) * t) / (ticks || 1)),
      dd = new Date(d * 864e5 + 432e5);
    g += `<text x="${x(d)}" y="${H - 5}" text-anchor="${t == 0 ? 'start' : t == ticks ? 'end' : 'middle'}">${n > 400 ? MN[dd.getMonth()] + ' ' + String(dd.getFullYear()).slice(2) : dd.getDate() + ' ' + MN[dd.getMonth()]}</text>`;
  }
  g += `<polyline fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" points="${P.map((p) => x(p[0]) + ',' + y(p[1])).join(' ')}"/>`;
  const bw = (W - pl - 8) / P.length;
  P.forEach((p) => {
    g += `<rect data-m="1" data-hy="${y(p[1])}" data-hc="${col}" data-tip="${qt(`<b>${dstr(p[0])}</b><br>1 ${st.cur} = ${f(p[1])} ${c}`)}" x="${x(p[0]) - bw / 2}" y="0" width="${bw}" height="${H - pb}" fill="transparent"/>`;
  });
  return `<svg class="rate-chart" viewBox="0 0 ${W} ${H}" width="100%">${g}<svg overflow="visible" x="${pl}" y="${pt}" width="${W - pl - 8}" height="${H - pt - pb}" pointer-events="none"><rect class="rate-area" width="100%" height="100%" fill="none"/><g class="rate-overlay" visibility="hidden">
    <rect class="rate-brush" width="0" height="100%"/>
    ${['d1', 'd2'].map(edge => `<svg data-edge="${edge}" overflow="visible">
      <rect class="rate-grip" x="-5" y="50%" width="10" height="14" rx="3" transform="translate(0 -7)"/>
      <rect class="rate-hit" x="-12" y="50%" width="24" height="32" transform="translate(0 -16)" fill="transparent"/>
    </svg>`).join('')}
  </g></svg></svg>`;
}
/** Объединяет графики валют общим выбором периода и кнопкой сброса. */
function fxLineBlock() {
  const { d1, d2, ys } = rpRange(),
    seg = [['all', 'Вся карьера'], ['12', '12 месяцев'], ...ys.map((y) => [String(y), String(y)])]
      .map(([k, t]) => `<button class="${k == rp ? 'on' : ''}" data-rp="${k}">${t}</button>`)
      .join('');
  const cs = quoteCurrencies()
    .map((c, i) => {
      const col = COL[i];
      const value = rateSelection ? rateSummary(c, rateSelection.d1, rateSelection.d2)
        : `${rateFormat(marketRate(c, d2))} <span class="s">${pc(marketRate(c, d2) / marketRate(c, d1) - 1)}</span>`;
      return `<div><div class="cap"><i class="dot" style="background:${col}"></i>1 ${st.cur} = ${c}</div><div class="v rate-value" data-rate="${c}">${value}</div><div class="rate-plot">${rateChart(c, d1, d2, col)}</div></div>`;
    })
    .join('');
  return `<div class="card big"><div class="cap">Динамика курса: сколько стоит 1 ${st.cur}${ni('Курсы НБ РБ за единицу выбранной валюты. Выберите период кнопкой или выделите его на графике.')}</div><div class="seg" style="margin:12px 0">${seg}</div>
  <div class="rate-tools"><span class="s rate-period">${dstr(rateSelection?.d1 ?? d1)} — ${dstr(rateSelection?.d2 ?? d2)}</span>
    <button data-rp="${rp}" aria-label="Сбросить выделение" aria-keyshortcuts="Escape" title="Сбросить выделение (Esc)" ${rateSelection ? '' : 'disabled'}>↺</button>
  </div>
  <div class="s rate-help">Проведите по графику, чтобы выбрать период</div><div class="rcs">${cs}</div></div>`;
}
/** Сравнивает валютные пары по началу и концу рассматриваемого периода. */
function fxChgBlock() {
  const { d1, d2 } = rateSelection || rpRange(),
    CS = ['USD', 'EUR', 'BYN', 'RUB'],
    /** Получает кросс-курс для произвольной пары на одну и ту же дату. */
    v = (a, b, d) => crossRate(bnk, a, b, d);
  return `<div class="card big"><div class="cap">Как менялись курсы, ${dstr(d1)} — ${dstr(d2)}${ni('Как изменилась стоимость валюты в строке, если измерять её в валюте столбца. Например, строка EUR, столбец USD: +5% значит, что евро подорожал к доллару на 5%.')}</div>
 <table><tr><th>Валюта</th>${CS.map((c) => `<th>к ${c}</th>`).join('')}</tr>${CS.map(
   (a) =>
     `<tr><td><b>${a}</b></td>${CS.map((b) => {
       if (a == b) return '<td class="s">—</td>';
       const g = v(a, b, d2) / v(a, b, d1) - 1;
       return `<td class="${gc(g)}">${pc(g)}</td>`;
     }).join('')}</tr>`,
 ).join('')}</table></div>`;
}
/** Показывает источники рыночных данных и время обновления. */
function srcBlock() {
  /** Собирает строку сведений об источнике. */
  const r = (n, t) => `<div class="sr"><b>${n}</b><div class="s" style="font-size:13px">${t}</div></div>`,
    /** Форматирует отметку времени обновления. */
    tm = (t) =>
      new Date(t).toLocaleString(LOC(), {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
  return `<div class="card big"><div class="cap">Откуда данные</div>${r('Таблица Google', `${R.length} строк, загружена ${loadedAt ? tm(loadedAt) : '—'}`)}${r('Курсы валют', 'НБ РБ (api.nbrb.by): USD, EUR, RUB к белорусскому рублю' + (MK ? `, последний курс на ${dstr(Math.max(...Object.values(MK.lastD)))}, загружено ${tm(MK.t)}` : fxUsed ? '' : ' (для расчётов не нужны: все суммы в ' + st.cur + ')'))}${r('Инфляция', `${cpiMeta.src}, последние данные: ${lastLbl()}${cpiMeta.t ? ', обновлено ' + tm(cpiMeta.t) : ''}`)}</div>`;
}
/** Собирает страницу курсов и инфляции с учётом состояния загрузки. */
function market() {
  if (!MK && !MKbusy && !MKerr) {
    MKbusy = true;
    loadMarket()
      .then(() => {
        MKbusy = false;
        if (view == 'market') draw();
      })
      .catch((e) => {
        MKbusy = false;
        MKerr = e.message;
        if (view == 'market') draw();
      });
  }
  const L = [],
    /** Привязывает блок страницы курсов к ключу сохранённого порядка. */
    B = (id, x) => {
      L.push({ id, html: x });
      return '';
    };
  const html = `${B('cpi', cpiBlock())}${MK ? B('fxavg', fxAvgBlock()) + B('fxline', fxLineBlock()) + B('fxchg', fxChgBlock()) : B('fxload', `<div class="card big"><div class="cap">Курсы валют</div><div class="s" style="margin-top:10px">${MKerr || 'Загружаю курсы НБ РБ…'}</div></div>`)}${B('src', srcBlock())}`;
  return '<h2>Курсы и инфляция</h2>' + wrap('market', L);
}

/** Имитирует структуру выбранной страницы до получения отчёта. */
function loadingSkeleton(section) {
  const line = '<div class="sk-line"></div>';
  const panel = '<div class="sk-panel"></div>';
  /** Создаёт заглушку одной карточки. */
  const card = (body) => `<div class="card big">${line}${body}</div>`;
  /** Объединяет заглушки показателей в сетку. */
  const metrics = (count) =>
    `<div class="grid" data-g="kpi">${('<div class="card">' + line.repeat(3) + '</div>').repeat(count)}</div>`;
  const rows = card('<div class="sk-rows">' + line.repeat(7) + '</div>');
  const chart = card(panel);
  let body;
  switch (section) {
    case 'career':
      body = card('<div class="sk-timeline">' + line.repeat(4) + '</div>') + metrics(4) + chart;
      break;
    case 'live':
      body = chart + metrics(3);
      break;
    case 'home':
      body = chart + metrics(8) + chart;
      break;
    case 'years':
      body = metrics(4) + chart + rows;
      break;
    case 'cos':
      body = chart + rows;
      break;
    case 'data':
      body = rows;
      break;
    default:
      body = chart + chart;
  }
  return `<div class="skeleton" role="status" aria-label="${T('Загружаю данные')}"><div class="hd">${line}</div>${body}</div>`;
}

/** Создаёт страницу счётчика с индикаторами рабочего дня и более длинных периодов. */
function live() {
  const en = lang === 'en';
  const { week } = Calc.livePeriods(Calc.minskTime());
  const range = new Intl.DateTimeFormat(LOCD(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const labels = [
    range.formatRange(new Date(week.start * 86400000), new Date(week.end * 86400000)),
    reportDate.toLocaleDateString(LOCD(), { month: 'long', year: 'numeric' }),
    reportDate.getFullYear(),
  ];
  const periods = en ? ['This week', 'This month', 'This year'] : ['За неделю', 'За месяц', 'За год'];
  return `<h2>${en ? 'Live earnings' : 'Счётчик дохода'}</h2>
    <section class="hero earnings">
      <div class="live-head"><span id="live-status"></span><span id="live-clock"></span></div>
      <div class="cap">${en ? 'Earned today' : 'Заработано сегодня'}</div>
      <div id="live-today" class="live-money"></div>
      <progress id="live-progress" max="1" aria-label="${en ? 'Workday' : 'Рабочий день'}"></progress>
      <div class="live-head"><span>10:00</span><span id="live-percent"></span><span>18:00</span></div>
    </section>
    <div class="grid live-grid">${['week', 'month', 'year']
      .map(
        (
          key,
          i,
        ) => `<div class="card"><div class="cap">${periods[i]}</div><div class="live-money" id="live-${key}"></div>
    <progress id="progress-${key}" max="1" aria-label="${periods[i]} · ${labels[i]}"></progress>
    <div class="live-head"><span>${labels[i]}</span><span id="percent-${key}"></span></div></div>`,
      )
      .join('')}</div>
    <p class="s">${en ? 'Monday to Friday, 10:00–18:00 Minsk time (UTC+3). Daily earnings include allocated bonuses and side jobs. Bars show elapsed working time. The week starts on Monday.' : 'Пн–пт, 10:00–18:00 по Минску (UTC+3). В дневную сумму входят доли премий и подработок. Шкалы показывают долю прошедшего рабочего времени. Неделя начинается в понедельник.'}</p>`;
}

/** Обновляет суммы и прогресс счётчика без перестроения всей страницы. */
function tickLive() {
  const clock = Calc.minskTime();
  if (clock.day !== dayOf(reportDate)) return loadReport();
  const totals = Calc.liveTotals(D, clock);
  const en = lang === 'en';
  const state = clock.weekend ? 0 : clock.seconds < 36000 ? 1 : clock.progress === 1 ? 3 : 2;
  const status = $('#live-status');
  status.textContent = (
    en
      ? ['Weekend', 'Before work', 'Working', 'Workday over']
      : ['Выходной', 'До начала работы', 'Рабочее время', 'Рабочий день завершён']
  )[state];
  status.classList.toggle('active', state === 2);
  $('#live-clock').textContent =
    (en ? 'Minsk' : 'Минск') + ' · ' + new Date(clock.seconds * 1000).toISOString().slice(11, 19);
  $('#live-progress').value = clock.progress;
  $('#live-percent').textContent = Math.floor(clock.progress * 100) + '%';
  for (const [key, period] of Object.entries(totals.periods)) {
    $('#progress-' + key).value = period.progress;
    $('#percent-' + key).textContent = Math.floor(period.progress * 100) + '%';
  }
  for (const key of ['today', 'week', 'month', 'year']) {
    const digits = key === 'today' ? 4 : 2;
    $('#live-' + key).textContent =
      totals[key].toLocaleString(LOC(), { minimumFractionDigits: digits, maximumFractionDigits: digits }) +
      ' ' +
      sym();
  }
}
