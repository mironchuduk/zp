/** @file Вычислительное ядро. Одинаковые функции доступны как window.Calc в браузере и через require в тестах. */

/**
 * Нормализованная запись дохода. Границы периода включительны.
 * @typedef {Object} IncomeRow
 * @property {string} c Компания.
 * @property {boolean} p Признак премии.
 * @property {boolean} gig Признак подработки.
 * @property {Date} s Начало периода.
 * @property {Date
 * null} e Конец периода или открытый договор.
 * @property {Date
 * null} pay Дата выплаты для выбора курса.
 * @property {string} cur Валюта записи.
 * @property {number} a Оклад за месяц либо полная сумма премии или подработки.
 * @property {number
 * string} [hours] Часы почасовой работы.
 * @property {number
 * string} [rate] Ставка за час.
 */

/** Изолирует внутренние преобразования дат и публикует только операции из api. */
(function (root) {
  /** Кодирует месяц как год × 12 + номер месяца от нуля. Разность индексов даёт число месяцев. */
  const ms = (d) => d.getFullYear() * 12 + d.getMonth();
  /** Разбирает CSV посимвольно, чтобы сохранить запятые, переносы строк и удвоенные кавычки внутри полей. */
  function parseCSV(t) {
    const r = [];
    let row = [],
      f = '',
      q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) {
        if (c == '"') {
          if (t[i + 1] == '"') {
            f += '"';
            i++;
          } else q = false;
        } else f += c;
      } else if (c == '"') q = true;
      else if (c == ',') {
        row.push(f);
        f = '';
      } else if (c == '\n' || c == '\r') {
        if (c == '\r' && t[i + 1] == '\n') i++;
        row.push(f);
        r.push(row);
        row = [];
        f = '';
      } else f += c;
    }
    if (f || row.length) {
      row.push(f);
      r.push(row);
    }
    return r;
  }
  /** Читает ДД.ММ.ГГГГ или YYYY-MM-DD. Пустая дата даёт null, невозможная — undefined. */
  function pd(s) {
    s = (s || '').trim();
    if (!s) return null;
    const local = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!local && !iso) return undefined;
    const [y, m, d] = local ? [+local[3], +local[2], +local[1]] : iso.slice(1).map(Number);
    const date = new Date(y, m - 1, d);
    if (date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d) return date;
  }
  /** Убирает пробелы и знак доллара. Группы из трёх цифр после запятых трактует как разряды. */
  function pn(s) {
    s = (s || '').replace(/[\s\u00a0$]/g, '');
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
    return s ? Number(s.replace(',', '.')) : NaN;
  }
  /** Сводит символы валют и старые коды к четырём обозначениям приложения. */
  const CUR = {
    USD: 'USD',
    $: 'USD',
    EUR: 'EUR',
    '€': 'EUR',
    BYN: 'BYN',
    BYR: 'BYN',
    RUB: 'RUB',
    RUR: 'RUB',
    '₽': 'RUB',
  };
  /**
   * Проверяет CSV до расчёта. Для почасовой подработки сверяет сумму с произведением часов и ставки.
   * @param {string} csv Текст с заголовком и запятыми между полями.
   * @returns {IncomeRow[]} Записи с датами без времени и едиными кодами валют.
   * @throws {Error} Если таблица пуста или строка не проходит проверку.
   */
  function rows(csv) {
    const T = parseCSV(csv.replace(/^\uFEFF/, '')),
      h = (T[0] || []).map((x) => x.trim().toLowerCase()),
      /** Ищет столбец по началу заголовка и при отсутствии использует запасную позицию. */
      ix = (n, d) => {
        const i = h.findIndex((x) => x == n || x.startsWith(n));
        return i < 0 ? d : i;
      };
    const ic = ix('компания', 0),
      it = ix('тип', 1),
      is = ix('начало', 2),
      ie = ix('конец', 3),
      ia = ix('сумма', 4),
      iv = ix('валюта', -1),
      ip = ix('дата выплаты', -1),
      out = [];
    T.slice(1).forEach((r, i) => {
      if (!r[ic] || !r[ic].trim()) return;
      const s = pd(r[is]),
        e = pd(r[ie]),
        a = pn(r[ia]),
        pay = ip < 0 ? null : pd(r[ip]);
      if (!['Зарплата', 'Премия', 'Подработка'].includes((r[it] || '').trim()))
        throw Error('Строка ' + (i + 2) + ': неизвестный тип записи');
      if (!s || e === undefined || (e && e < s) || pay === undefined || !Number.isFinite(a))
        throw new Error('Строка ' + (i + 2) + ' в таблице: проверьте даты (дд.мм.гггг) и сумму');
      const cu = iv < 0 || !(r[iv] || '').trim() ? 'USD' : CUR[r[iv].trim().toUpperCase()];
      if (!cu)
        throw new Error(
          'Строка ' + (i + 2) + ': неизвестная валюта «' + r[iv] + '». Допустимо USD, EUR, BYN, RUB',
        );
      const gig = (r[it] || '').trim() == 'Подработка',
        hours = pn(r[ix('часы', -1)]),
        rate = pn(r[ix('ставка', -1)]);
      if (
        gig &&
        (!(a > 0) ||
          !Number.isFinite(a) ||
          (e && e < s) ||
          ((!isNaN(hours) || !isNaN(rate)) &&
            !(hours > 0 && rate > 0 && Math.abs(hours * rate - a) < 0.0051)))
      )
        throw Error('Строка ' + (i + 2) + ': проверьте подработку');
      out.push({
        gig,
        hours: hours || '',
        rate: rate || '',
        c: r[ic].trim(),
        p: (r[it] || '').trim() == 'Премия',
        s,
        e: gig && !e ? s : e,
        a,
        cur: cu,
        pay,
      });
    });
    if (!out.length) throw new Error('В таблице нет данных');
    return out;
  }
  // Номер дня UTC, 0 = четверг 01.01.1970.
  /** Определяет будний день по номеру суток с 01.01.1970, в том числе для отрицательных номеров. */
  const weekday = (d) => (((d + 3) % 7) + 7) % 7 < 5;
  /**
   * Считает понедельники–пятницы на отрезке [a, b]. Полные недели обрабатывает за один шаг.
   * @param {number} a Первый день UTC включительно.
   * @param {number} b Последний день UTC включительно.
   * @returns {number} Ноль для обратного интервала.
   */
  function workdays(a, b) {
    if (!(b >= a)) return 0;
    const weeks = Math.floor((b - a + 1) / 7);
    let count = weeks * 5;
    for (let d = a + weeks * 7; d <= b; d++) if (weekday(d)) count++;
    return count;
  }
  /** Отсекает будущие записи, оставляя весь сегодняшний календарный день. */
  function started(rows, now = new Date()) {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return rows.filter((r) => r.s < end);
  }
  /**
   * Строит отчёт из начислений по дням. Оклады задают рабочие дни для распределения премий.
   * Подработки добавляются после премий. Пересекающиеся дни учитываются в общем стаже один раз.
   * @param {IncomeRow[]} R Строки CSV или результат преобразования записей API в toRow.
   * @param {Object} o Параметры расчёта.
   * @param {Date} [o.now] Дата среза. По умолчанию используется текущая дата.
   * @param {boolean} [o.deferTodaySalary=false] Учитывать оклад за сегодня только в живом счётчике до конца смены.
   * @param {number} o.hours Норма часов за полный рабочий месяц.
   * @param {number} o.infl Запасная годовая инфляция в долях единицы.
   * @param {Function} [o.fx] Множитель для пары (валюта записи, номер дня UTC).
   * @param {Function} [o.cpi] Индекс цен по абсолютному индексу месяца.
   * @returns {Object
   * null} M — месяцы, C — компании, ys — годы. Без начавшихся записей возвращает null.
   * @throws {RangeError} Если норма часов не является конечным положительным числом.
   */
  function compute(R, o) {
    R = started(R, o.now);
    if (!R.length) return null;
    if (!Number.isFinite(o.hours) || o.hours <= 0) throw RangeError('Укажите положительное число часов');
    const now = o.now || new Date(),
      cur = ms(now),
      H = o.hours,
      I = o.infl,
      /** При отсутствии конвертера суммы уже считаются выраженными в одной валюте. */
      fx = o.fx || (() => 1),
      /** Восстанавливает индекс цен из постоянной годовой ставки, если нет ряда CPI. */
      cp = o.cpi || ((i) => Math.pow(1 + I, i / 12)),
      /** Корректирует номинальный рост между месяцами a и b на изменение уровня цен. */
      rl = (g, a, b) => (g == null ? null : (1 + g) / (cp(b) / cp(a)) - 1);
    const cos = [...new Set(R.map((r) => r.c))],
      first = Math.min(...R.map((r) => ms(r.s))),
      n = cur - first + 1,
      K = cos.length;
    /** Получает целый номер суток из календарных полей, исключая влияние переходов часов. */
    const U = (y, m, d) => Date.UTC(y, m, d) / 864e5,
      /** Берёт локальные поля даты, чтобы при переводе в UTC не сдвинуть календарный день. */
      UD = (d) => U(d.getFullYear(), d.getMonth(), d.getDate());
    const fd = U(Math.floor(first / 12), first % 12, 1),
      ed = U(Math.floor(cur / 12), (cur % 12) + 1, 0),
      T = ed - fd + 1,
      td = Math.min(UD(now), ed),
      dtot = new Float64Array(T);
    const md = [],
      /** Связывает смещение дня от fd с позицией месяца в M. В md хранится полная норма будней. */
      dm = new Int32Array(T);
    let off = 0;
    for (let i = 0; i < n; i++) {
      const idx = first + i,
        dim = new Date(Date.UTC(Math.floor(idx / 12), (idx % 12) + 1, 0)).getUTCDate();
      md.push(workdays(fd + off, fd + off + dim - 1));
      for (let j = 0; j < dim; j++) dm[off + j] = i;
      off += dim;
    }
    /** Первое измерение массивов — компания. Второе — день у cv и месяц у sal и pr. */
    const cv = cos.map(() => new Uint8Array(T)),
      sal = cos.map(() => Array(n).fill(0)),
      pr = cos.map(() => Array(n).fill(0));
    let pendingSalary = 0;
    // Зарплата пропорциональна отработанным дням месяца.
    R.forEach((r) => {
      if (r.p || r.gig) return;
      const k = cos.indexOf(r.c),
        a = Math.max(UD(r.s), fd),
        b = Math.min(r.e ? UD(r.e) : td, td);
      for (let d = a; d <= b; d++) {
        if (!weekday(d)) continue;
        cv[k][d - fd] = 1;
        const i = dm[d - fd],
          v = (r.a * fx(r.cur, d)) / md[i];
        if (o.deferTodaySalary && d === td) {
          pendingSalary += v;
        } else {
          sal[k][i] += v;
          dtot[d - fd] += v;
        }
      }
    });
    // премия: если указан период (Начало и Конец), делится по дням работы в этой компании внутри периода;
    // если конца нет, как раньше: год до даты в «Начало»
    R.forEach((r) => {
      /** Для премии курс фиксируется на дату выплаты, иначе на конец заданного периода или дату премии. */
      if (!r.p) return;
      const k = cos.indexOf(r.c),
        P = UD(r.s),
        hasP = !!r.e,
        amt = r.a * fx(r.cur, r.pay ? UD(r.pay) : hasP ? UD(r.e) : P);
      if (!hasP && P > ed) return;
      const a0 = hasP ? P : U(r.s.getFullYear() - 1, r.s.getMonth(), r.s.getDate() + 1),
        b0 = hasP ? UD(r.e) : P,
        lo = Math.max(a0, fd),
        hi = Math.min(b0, ed);
      let N = 0;
      for (let d = lo; d <= hi; d++) N += cv[k][d - fd];
      if (N) {
        for (let d = lo; d <= hi; d++)
          if (cv[k][d - fd]) {
            pr[k][dm[d - fd]] += amt / N;
            dtot[d - fd] += amt / N;
          }
      } else {
        const q = Math.min(Math.max(b0, fd), ed);
        pr[k][dm[q - fd]] += amt;
        dtot[q - fd] += amt;
      }
    });
    // Премии уже распределены по графику оклада. В итогах занятости учитываем завершённые дни оклада.
    if (o.deferTodaySalary) for (const days of cv) days[td - fd] = 0;
    // Разовые работы распределяются независимо от графика оклада.
    /** Дни оклада фиксируются до добавления подработок, чтобы отдельно оценивать полноту месяца на основной работе. */
    const jobs = cos.map(() => Array(n).fill(0)),
      salaryDays = Array(n).fill(0);
    for (let d = 0; d < T; d++) if (cv.some((days) => days[d])) salaryDays[dm[d]]++;
    for (const r of R.filter((r) => r.gig)) {
      const k = cos.indexOf(r.c),
        a = UD(r.s),
        b = r.e ? UD(r.e) : a;
      const days = workdays(a, b);
      if (!days) continue;
      const v = (r.a * fx(r.cur, r.pay ? UD(r.pay) : b)) / days;
      for (let d = a; d <= Math.min(td, b); d++) {
        if (!weekday(d)) continue;
        const j = d - fd,
          i = dm[j];
        cv[k][j] = 1;
        jobs[k][i] += v;
        dtot[j] += v;
      }
    }
    const f = cos.map(() => Array(n).fill(0)),
      /** Доля занятости каждой компании хранится в f, объединение рабочих дней всех компаний — в an. */
      an = Array(n).fill(0);
    for (let d = 0; d < T; d++) {
      let a = 0;
      for (let k = 0; k < K; k++)
        if (cv[k][d]) {
          f[k][dm[d]]++;
          a = 1;
        }
      an[dm[d]] += a;
    }
    for (let i = 0; i < n; i++) {
      an[i] /= md[i];
      for (let k = 0; k < K; k++) f[k][i] /= md[i];
    }
    /** Складывает начисления, начиная с нуля даже для пустого набора. */
    const sum = (a) => a.reduce((x, y) => x + y, 0),
      /** Возвращает null при отсутствии наблюдений, чтобы отличить их от нулевого роста. */
      avg = (a) => (a.length ? sum(a) / a.length : null);
    /** В M поле s уже включает jobs. В salT входит только оклад, поэтому jobs прибавляется к нему один раз. */
    const M = [];
    for (let i = 0; i < n; i++) {
      const s = cos.map((_, k) => sal[k][i]),
        p = cos.map((_, k) => pr[k][i]);
      M.push({
        i,
        idx: first + i,
        s: s.map((v, k) => v + jobs[k][i]),
        jobs: jobs.map((v) => v[i]),
        salaryShare: salaryDays[i] / md[i],
        p,
        salT: sum(s),
        prT: sum(p),
        tot: sum(s) + sum(p) + sum(jobs.map((v) => v[i])),
        occ: sum(f.map((c) => c[i])),
        any: an[i],
      });
    }
    M.forEach((m, i) => (m.ma = avg(M.slice(Math.max(0, i - 11), i + 1).map((x) => x.tot))));
    /** Агрегирует месяцы от a до b включительно. Доход за час делит на норму часов с учётом долей месяца. */
    const st = (a, b) => {
      let mo = 0,
        t = 0,
        p = 0,
        oc = 0;
      M.forEach((m) => {
        if (m.idx >= a && m.idx <= b) {
          mo += m.any;
          t += m.tot;
          p += m.prT;
          oc += m.occ;
        }
      });
      const am = mo > 0 ? t / mo : null;
      return { mo, t, p, am, ay: am == null ? null : am * 12, hr: mo > 0 ? t / (mo * H) : null };
    };
    /** Вычисляет относительный рост только для положительной базы сравнения. */
    const g = (c, p) => (p > 0 && c != null ? c / p - 1 : null),
      /** Пересчитывает рост по одной годовой ставке. Для исторических интервалов используется rl. */
      real = (x) => (x == null ? null : (1 + x) / (1 + I) - 1);
    const l12 = st(cur - 11, cur),
      p12 = st(cur - 23, cur - 12),
      all = st(first, cur);
    l12.g = g(l12.am, p12.am);
    l12.r = rl(l12.g, cur - 18, cur - 6);
    const ys = [];
    for (let y = Math.floor(first / 12); y <= now.getFullYear(); y++) {
      const s = st(y * 12, y * 12 + 11);
      s.y = y;
      ys.push(s);
    }
    ys.forEach((s, i) => {
      s.g = i ? g(s.am, ys[i - 1].am) : null;
      s.r = i ? rl(s.g, (s.y - 1) * 12 + 5, s.y * 12 + 5) : null;
    });
    const base = ys.find((s) => s.am > 0),
      last = ys[ys.length - 1],
      N = base ? last.y - base.y : 0;
    const cagr = base && N > 0 ? Math.pow(last.am / base.am, 1 / N) - 1 : null;
    const gg = ys.map((s) => s.g).filter((x) => x != null),
      rr = ys.map((s) => s.r).filter((x) => x != null);
    /** Собирает итоги по компаниям. Индекс k связывает карточку с массивами каждого месяца. */
    const C = cos.map((name, k) => {
      const sr = R.filter((r) => r.c == name && !r.p),
        mo = sum(f[k]),
        t = sum(M.map((m) => m.s[k] + m.p[k]));
      return {
        name,
        k,
        mo,
        sal: sum(sal[k]),
        pr: sum(pr[k]),
        t,
        share: all.t ? t / all.t : 0,
        am: mo ? t / mo : 0,
        from: sr.length ? new Date(Math.min(...sr.map((r) => r.s))) : null,
        open: sr.some((r) => !r.e),
        to: !sr.length || sr.some((r) => !r.e) ? null : new Date(Math.max(...sr.map((r) => r.e))),
      };
    });
    C.forEach((c) => {
      c.ay = c.am * 12;
      c.hr = c.am / H;
    });
    const today = UD(now),
      act = R.filter((r) => !r.p && !r.gig && UD(r.s) <= today && (!r.e || UD(r.e) >= today)),
      salNow = sum(act.map((r) => r.a * fx(r.cur, today))),
      nAct = new Set(act.map((r) => r.c)).size;
    const rec = M.reduce((a, m) => (m.tot > a.tot ? m : a), M[0]);
    return {
      fx,
      f,
      M,
      completedMonths: M.filter((m) => m.idx < cur),
      pendingSalary: { day: td, amount: pendingSalary },
      C,
      first,
      cur,
      /** Суммирует начисления между двумя днями UTC включительно, ограничивая запрос границами отчёта. */
      daySum: (a, b) => {
        let s = 0;
        for (let d = Math.max(a, fd); d <= Math.min(b, ed); d++) s += dtot[d - fd];
        return s;
      },
      l12,
      p12,
      all,
      ys,
      base,
      cagr,
      cagrR:
        base && N > 0 && cagr != null
          ? Math.pow(last.am / base.am / (cp(last.y * 12 + 5) / cp(base.y * 12 + 5)), 1 / N) - 1
          : null,
      avgG: avg(gg),
      avgR: avg(rr),
      salNow,
      rateNow: nAct ? salNow / H : null,
      rec,
      longest: C.reduce((a, c) => (c.mo > a.mo ? c : a), C[0]),
    };
  }
  // Даты формы и API в формате YYYY-MM-DD. Обе границы включены.
  /**
   * Ищет пересечения окладов внутри одной компании с учётом открытых периодов.
   * @param {Object[]} incoming Проверяемые записи формы или импорта.
   * @param {Object[]} [existing] Уже сохранённые записи.
   * @returns {Array} Пары конфликтующих записей, в которых хотя бы одна запись входящая.
   */
  function salaryOverlaps(incoming, existing = []) {
    const groups = new Map();
    const conflicts = [];
    for (const entry of [...existing, ...incoming]) {
      if (entry.type !== 'Зарплата') continue;
      const key = entry.company.trim().replace(/\s+/g, ' ').toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    const added = new Set(incoming);
    for (const group of groups.values()) {
      group.sort((a, b) => a.start.localeCompare(b.start));
      // Сравниваем с самым длинным активным периодом. Для старых строк
      // учитываем только входящие записи, чтобы не повторять старые конфликты.
      let longest, longestIncoming;
      for (const entry of group) {
        const prior = added.has(entry) ? longest : longestIncoming;
        if (prior && (!prior.end || prior.end >= entry.start)) conflicts.push([prior, entry]);
        if (!longest || (longest.end && (!entry.end || entry.end > longest.end))) longest = entry;
        if (
          added.has(entry) &&
          (!longestIncoming || (longestIncoming.end && (!entry.end || entry.end > longestIncoming.end)))
        )
          longestIncoming = entry;
      }
    }
    return conflicts;
  }
  // Минск — UTC+3. Даты записей в compute представляют календарные дни.
  /**
   * Переводит момент времени в минские сутки UTC+3. Доля смены растёт с 10 до 18 по будням.
   * @returns {Object} day — номер суток, seconds — секунд с полуночи, progress — доля смены от 0 до 1.
   */
  function minskTime(now = new Date()) {
    const t = new Date(now.getTime() + 3 * 3600000);
    const day = Math.floor(t.getTime() / 86400000);
    const seconds = t.getUTCHours() * 3600 + t.getUTCMinutes() * 60 + t.getUTCSeconds();
    const progress = weekday(day) ? Math.max(0, Math.min(1, (seconds - 36000) / 28800)) : 0;
    return {
      day,
      seconds,
      progress,
      weekend: !weekday(day),
      date: new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 12),
    };
  }

  /** Определяет границы недели с понедельника, календарного месяца и года по результату minskTime. */
  function livePeriods({ day, date, progress }) {
    const year = date.getFullYear(),
      month = date.getMonth();
    const monday = day - ((day + 3) % 7);
    /** Делит прошедшие будни и долю текущей смены на число будней полного периода. */
    const period = (start, end) => ({
      start,
      end,
      progress: (workdays(start, day - 1) + progress) / workdays(start, end),
    });
    return {
      week: period(monday, monday + 6),
      month: period(day - date.getDate() + 1, Date.UTC(year, month + 1, 0) / 86400000),
      year: period(Date.UTC(year, 0, 1) / 86400000, Date.UTC(year, 11, 31) / 86400000),
    };
  }

  /**
   * Вычисляет суммы счётчика по дневным начислениям отчёта и минскому времени.
   * @param {Object} report Результат compute с методом daySum.
   * @param {Object} clock Результат minskTime.
   * @returns {Object} Полный день, заработанная часть дня, итоги и прогресс периодов.
   */
  function liveTotals(report, clock) {
    const { day, progress } = clock;
    const periods = livePeriods(clock);
    const pending = report.pendingSalary;
    const full = report.daySum(day, day) + (pending?.day === day ? pending.amount : 0);
    const today = full * progress;
    /** Добавляет к завершённым дням ровно одну заработанную часть текущего дня. */
    const since = (start) => report.daySum(start, day - 1) + today;
    return {
      today,
      full,
      periods,
      week: since(periods.week.start),
      month: since(periods.month.start),
      year: since(periods.year.start),
    };
  }

  const api = { minskTime, livePeriods, liveTotals, rows, compute, workdays, started, salaryOverlaps };
  if (typeof module != 'undefined') module.exports = api;
  else root.Calc = api;
})(this);
