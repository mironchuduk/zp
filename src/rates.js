const FXID = { USD: 431, EUR: 451, RUB: 456 },
  SC = { USD: 1, EUR: 1, RUB: 100 },
  dayOf = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5,
  iso = (d) => new Date(d * 864e5).toISOString().slice(0, 10);
let fx = () => 1,
  fxUsed = false;
// Serialize updates for one currency so the ticker and reports share downloads.
const fxPending = new Map();
async function rateHistory(c, lo, today) {
  const pending = fxPending.get(c);
  if (pending) {
    const history = await pending;
    if (history.lo <= lo && history.hi >= today) return history;
    return rateHistory(c, lo, today);
  }
  const task = updateHistory(c, lo, today);
  fxPending.set(c, task);
  try {
    return await task;
  } finally {
    fxPending.delete(c);
  }
}

async function updateHistory(c, lo, today) {
  const key = 'fx_' + c;
  let ch;
  try {
    ch = JSON.parse(localStorage[key]);
  } catch {}
  if (
    !Number.isInteger(ch?.lo) ||
    !Number.isInteger(ch.hi) ||
    ch.lo > ch.hi ||
    !(ch.d?.[ch.lo] > 0 && ch.d[ch.hi] > 0)
  )
    ch = null;
  if (ch && ch.lo <= lo && ch.hi >= today && ch.d[lo] > 0 && ch.d[today] > 0) return ch;

  const d = ch?.d || {};
  const chunks = [];
  function addRange(start, end) {
    for (let a = start; a <= end; a += 360) chunks.push([a, Math.min(a + 359, end)]);
  }
  if (!ch) addRange(lo, today);
  else {
    addRange(lo, ch.lo - 1);
    addRange(ch.hi + 1, today);
    if (lo >= ch.lo && lo <= ch.hi && !d[lo]) addRange(lo, lo);
  }
  async function download([a, b]) {
    const r = await fetch(
      `https://api.nbrb.by/exrates/rates/dynamics/${FXID[c]}?startdate=${iso(a)}&enddate=${iso(b)}`,
    );
    if (!r.ok) throw Error(r.status);
    for (const x of await r.json()) {
      const rate = x.Cur_OfficialRate / SC[c];
      const day = dayOf(new Date(x.Date));
      if (day >= a && day <= b && Number.isFinite(rate) && rate > 0) d[day] = rate;
    }
    if (!(d[a] > 0 && d[b] > 0)) throw Error('Missing exchange rates');
  }
  // Two batches per currency at a time, including on a cold start.
  try {
    for (let i = 0; i < chunks.length; i += 2) await Promise.all(chunks.slice(i, i + 2).map(download));
    if (!(d[lo] > 0 && d[today] > 0)) throw Error('Missing exchange rates');
  } catch (e) {
    throw Error(
      'Не удалось получить курсы НБ РБ для ' +
        c +
        ' (' +
        e.message +
        '). Проверьте интернет и попробуйте позже.',
    );
  }
  const history = { d, lo: Math.min(ch?.lo ?? lo, lo), hi: Math.max(ch?.hi ?? today, today) };
  // A full browser cache must not invalidate a successful response.
  try {
    localStorage[key] = JSON.stringify(history);
  } catch {}
  return history;
}

async function fxArr(need, minD) {
  const today = dayOf(new Date()),
    lo = minD,
    N = today + 62 - lo + 1,
    A = {},
    lastD = {};
  await Promise.all(
    need.map(async (c) => {
      const { d, hi } = await rateHistory(c, lo, today);
      const arr = new Float64Array(N);
      let last = 0;
      for (let i = 0; i < N; i++) {
        const v = d[lo + i];
        if (Number.isFinite(v) && v > 0) last = v;
        if (!last) throw Error('Invalid exchange rates');
        arr[i] = last;
      }
      A[c] = arr;
      lastD[c] = hi;
    }),
  );
  return { A, lo, N, lastD };
}
function quoteCurrencies() {
  return ['BYN', 'USD', 'EUR', 'RUB'].filter((c) => c !== st.cur);
}
function crossRate(byn, base, quote, day) {
  return byn(base, day) / byn(quote, day);
}
async function getFx(R) {
  const used = new Set(R.map((r) => r.cur)),
    T0 = st.cur;
  fxUsed = false;
  if (used.size == 1 && used.has(T0)) return () => 1;
  fxUsed = true;
  const need = [...new Set([...used, T0])].filter((c) => c != 'BYN'),
    minD = Math.min(...R.flatMap((r) => [r.s, r.e, r.pay].filter(Boolean).map(dayOf))),
    { A, lo, N } = await fxArr(need, minD);
  const byn = (c, d) => (c == 'BYN' ? 1 : A[c][Math.min(Math.max(d - lo, 0), N - 1)]);
  return (c, d) => (c == T0 ? 1 : byn(c, d) / byn(T0, d));
}
const CW = () => {
  const w = ($('#main') || {}).clientWidth || 772;
  return Math.max(280, Math.min(2000, w - (w < 600 ? 36 : 52)));
};
let cpi = (i) => Math.pow(1 + st.i / 100, i / 12),
  cpiSrc = 'ручная ставка',
  cpiMeta = { src: 'ручная ставка', monthly: false },
  loadedAt = null;
function mkCpi(p, tail) {
  p.sort((a, b) => a[0] - b[0]);
  const f = p[0],
    l = p[p.length - 1],
    g = () => 1 + (tail != null ? tail : st.i / 100);
  return (i) => {
    if (i <= f[0]) return f[1] / Math.pow(g(), (f[0] - i) / 12);
    if (i >= l[0]) return l[1] * Math.pow(g(), (i - l[0]) / 12);
    let k = 0;
    while (p[k + 1][0] < i) k++;
    const a = p[k],
      b = p[k + 1];
    return a[1] * Math.pow(b[1] / a[1], (i - a[0]) / (b[0] - a[0]));
  };
}
async function fredCpi() {
  const r = await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL&cosd=2015-01-01');
  if (!r.ok) throw 0;
  const p = (await r.text())
    .trim()
    .split('\n')
    .slice(1)
    .map((l) => l.split(','))
    .map(([d, v]) => [+d.slice(0, 4) * 12 + (+d.slice(5, 7) - 1), parseFloat(v)])
    .filter((x) => x[1] > 0);
  if (p.length < 12) throw 0;
  return p;
}
async function blsCpi() {
  const y = new Date().getFullYear(),
    r = await fetch(
      `https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0?startyear=${y - 9}&endyear=${y}`,
    );
  if (!r.ok) throw 0;
  const d = (await r.json()).Results.series[0].data,
    p = d
      .filter((x) => /^M(0[1-9]|1[0-2])$/.test(x.period))
      .map((x) => [+x.year * 12 + (+x.period.slice(1) - 1), parseFloat(x.value)])
      .filter((x) => x[1] > 0);
  if (p.length < 12) throw 0;
  return p;
}
async function wbCpi(cc) {
  const r = await fetch(
    'https://api.worldbank.org/v2/country/' +
      cc +
      '/indicator/FP.CPI.TOTL.ZG?format=json&per_page=100&date=2010:' +
      new Date().getFullYear(),
  );
  if (!r.ok) throw 0;
  const j = (await r.json())[1]
    .filter((x) => x.value != null)
    .map((x) => [+x.date, x.value])
    .sort((a, b) => a[0] - b[0]);
  if (!j.length) throw 0;
  let q = 1;
  const p = [[(j[0][0] - 1) * 12 + 6, 1]];
  j.forEach(([y, v]) => {
    q *= 1 + v / 100;
    p.push([y * 12 + 6, q]);
  });
  return p;
}
const GEN = { USD: 'США', EUR: 'еврозоны', BYN: 'Беларуси', RUB: 'России' },
  CN = { USD: 'США', EUR: 'Еврозона', BYN: 'Беларусь', RUB: 'Россия' },
  WBC = { USD: 'USA', EUR: 'EMU', BYN: 'BLR', RUB: 'RUS' };
async function loadCpi() {
  const c0 = st.cur,
    KEY = 'cpi3_' + c0;
  let c;
  try {
    c = JSON.parse(localStorage[KEY]);
  } catch (e) {}
  applyCpi(c);
  if (!c || Date.now() - c.t > 6048e5) {
    let n = null;
    if (c0 == 'USD') {
      try {
        n = { pts: await fredCpi(), src: 'США CPI (FRED), помесячно' };
      } catch (e) {
        try {
          n = { pts: await blsCpi(), src: 'США CPI (BLS), помесячно' };
        } catch (e1) {}
      }
    }
    if (!n) {
      try {
        n = { pts: await wbCpi(WBC[c0]), src: CN[c0] + ' CPI (World Bank), по годам' };
      } catch (e2) {}
    }
    if (n) {
      c = { t: Date.now(), ...n };
      try {
        localStorage[KEY] = JSON.stringify(c);
      } catch {}
      return c;
    }
  }
}
function applyCpi(c) {
  if (c && c.pts) c.pts = c.pts.filter((p) => Number.isFinite(p[1]) && p[1] > 0);
  if (c && c.pts && c.pts.length > 1) {
    const monthly = /помесячно/.test(c.src),
      P = c.pts.slice().sort((x, y) => x[0] - y[0]),
      L = P[P.length - 1],
      pv = monthly ? P.find((p) => p[0] == L[0] - 12) : P[P.length - 2],
      tail = pv && pv[1] > 0 ? L[1] / pv[1] - 1 : null;
    cpi = mkCpi(P, tail);
    cpiSrc = c.src;
    cpiMeta = { src: c.src, t: c.t, monthly, pts: c.pts, last: L[0], tail };
  } else {
    cpi = (i) => Math.pow(1 + st.i / 100, i / 12);
    cpiSrc = 'ручная ставка ' + st.i + '%';
    cpiMeta = { src: 'ручная ставка', monthly: false };
  }
}
