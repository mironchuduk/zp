function positive(value, fallback) {
  return Number.isFinite(+value) && +value > 0 ? +value : fallback;
}
let lang = localStorage.lang || 'ru';
const LOC = () => (lang == 'en' ? 'en-US' : 'ru-RU'),
  LOCD = () => (lang == 'en' ? 'en-GB' : 'ru-RU'),
  DS = () => (lang == 'en' ? '.' : ','),
  SYMS = { USD: '$', EUR: '€', BYN: 'BYN', RUB: '₽' },
  sym = () => SYMS[st.cur] || '$';
const $ = (s) => document.querySelector(s),
  COL = ['#6c4de0', '#3aa6e8', '#f0a35e', '#e4607a', '#4fbf8f', '#9aa0b4'],
  MN = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const n0 = (x) => (x == null ? '—' : Math.round(x).toLocaleString(LOC())),
  $$ = (x) => (x == null ? '—' : n0(x) + '\u00a0' + sym()),
  n2 = (x) =>
    x == null ? '—' : x.toLocaleString(LOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  pc = (x) => (x == null ? '—' : (x > 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', DS()) + '%'),
  gc = (x) => (x == null ? '' : x > 0 ? 'up' : 'dn');
const fm = (x) => String(Math.round(x * 10) / 10).replace('.', DS()),
  mname = (m) => MN[m.idx % 12] + ' ' + Math.floor(m.idx / 12),
  dt = (d) => d.toLocaleDateString(LOCD());
let R,
  D,
  view = initialView(),
  per = 'now',
  sel = null,
  hide = new Set(),
  ex = new Set(),
  st = {
    h: positive(localStorage.h, 168.7),
    i: +localStorage.i || 3,
    d: positive(localStorage.d, 21),
    cur: localStorage.cur || 'USD',
  };
$('#h').value = st.h;
$('#i').value = st.i;
$('#d').value = st.d;
['h', 'i', 'd'].forEach(
  (k) =>
    ($('#' + k).onchange = (e) => {
      if (k !== 'i' && !(+e.target.value > 0)) {
        e.target.value = st[k];
        return;
      }
      st[k] = +e.target.value;
      localStorage[k] = st[k];
      if (D) calc();
      draw();
    }),
);
// Keep the section on reload without affecting other tabs or the Back button.
function initialView() {
  const saved = history.state?.zpView;
  if (saved === 'data' && !window.CFG?.api) return 'home';
  return [...document.querySelectorAll('#nav [data-v]')].some((item) => item.dataset.v === saved)
    ? saved
    : 'home';
}
function selectView(next) {
  view = next;
  history.replaceState({ ...history.state, zpView: next }, '');
}
$('#nav').onclick = (e) => {
  const nv = e.target.closest('[data-v]');
  if (nv) {
    MKerr = null;
    selectView(nv.dataset.v);
    document.body.classList.remove('sheet');
    if (typeof window != 'undefined') scrollTo(0, 0);
    draw();
  }
};
function cardHint(label) {
  const hint = cardHints[view]?.[label];
  if (!hint) return '';
  const text = hint[lang === 'en' ? 1 : 0];
  return `<button type="button" class="ni card-hint" aria-label="${esc(label)}" aria-description="${esc(text)}" data-ni="${esc(text)}">i</button>`;
}
const card = (ic, l, v, s, c = '', id = l) =>
  `<div class="card" data-cid="${id}"><span class="mc"><button data-mc="-1" aria-label="Карточка назад">‹</button><button data-mc="1" aria-label="Карточка вперёд">›</button><i class="gc" title="Перетащить">⠿</i></span><div class="cap"><span class="ic">${ic}</span>${l}${cardHint(l)}</div><div class="v ${c}">${v}</div><div class="s">${s || ''}</div></div>`;
