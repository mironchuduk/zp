/** @file Общие настройки, навигация и форматирование. R хранит исходные строки отчёта, D — результат Calc.compute. */

/** Принимает только конечную положительную норму часов или дней, иначе использует значение по умолчанию. */
function positive(value, fallback) {
  return Number.isFinite(+value) && +value > 0 ? +value : fallback;
}
let lang = localStorage.lang || 'ru';
/** Выбирает локаль для группировки разрядов и десятичного разделителя. */
const LOC = () => (lang == 'en' ? 'en-US' : 'ru-RU'),
  /** Задаёт формат дат с днём перед месяцем для обоих языков. */
  LOCD = () => (lang == 'en' ? 'en-GB' : 'ru-RU'),
  /** Возвращает десятичный разделитель для чисел с фиксированной точностью. */
  DS = () => (lang == 'en' ? '.' : ','),
  SYMS = { USD: '$', EUR: '€', BYN: 'BYN', RUB: '₽' },
  /** Выбирает знак текущей валюты отчёта. */
  sym = () => SYMS[st.cur] || '$';
/** Находит первый элемент документа по CSS-селектору. */
const $ = (s) => document.querySelector(s),
  COL = ['#6c4de0', '#3aa6e8', '#f0a35e', '#e4607a', '#4fbf8f', '#9aa0b4'],
  MN = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
/** Округляет до целого с разделителями разрядов. Отсутствующее значение выводит как прочерк. */
const n0 = (x) => (x == null ? '—' : Math.round(x).toLocaleString(LOC())),
  /** Выводит сумму в уже выбранной валюте, связывая число и знак неразрывным пробелом. */
  $$ = (x) => (x == null ? '—' : n0(x) + '\u00a0' + sym()),
  /** Показывает ровно два знака после запятой, в том числе у целых ставок. */
  n2 = (x) =>
    x == null ? '—' : x.toLocaleString(LOC(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  /** Форматирует долю единицы как процент с одним десятичным знаком и знаком роста. */
  pc = (x) => (x == null ? '—' : (x > 0 ? '+' : '') + (x * 100).toFixed(1).replace('.', DS()) + '%'),
  /** Назначает цвет изменения по знаку, оставляя пропуски без цветовой оценки. */
  gc = (x) => (x == null ? '' : x > 0 ? 'up' : 'dn');
/** Округляет длительность в месяцах до десятых без обязательного завершающего нуля. */
const fm = (x) => String(Math.round(x * 10) / 10).replace('.', DS()),
  /** Получает короткую подпись месяца и года из абсолютного m.idx. */
  mname = (m) => MN[m.idx % 12] + ' ' + Math.floor(m.idx / 12),
  /** Форматирует календарную дату на языке интерфейса. */
  dt = (d) => d.toLocaleDateString(LOCD());
/** per и sel задают период обзора и индекс выбранного месяца. hide и ex управляют видимостью серий и деталей. */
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
/** Сохраняет норму часов, дней или запасную инфляцию и пересчитывает уже загруженный отчёт. */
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
/** Восстанавливает раздел вкладки, проверяя доступность навигации и режима API. */
function initialView() {
  const saved = history.state?.zpView;
  if (saved === 'data' && !window.CFG?.api) return 'home';
  return [...document.querySelectorAll('#nav [data-v]')].some((item) => item.dataset.v === saved)
    ? saved
    : 'home';
}
/** Сохраняет раздел в текущей записи истории без добавления шага для кнопки «Назад». */
function selectView(next) {
  view = next;
  history.replaceState({ ...history.state, zpView: next }, '');
}
/** Переключает раздел, закрывает мобильную панель и прокручивает страницу к началу. */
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
/** Ищет пояснение по разделу и заголовку карточки и экранирует его для HTML-атрибутов. */
function cardHint(label) {
  const hint = cardHints[view]?.[label];
  if (!hint) return '';
  const text = hint[lang === 'en' ? 1 : 0];
  return `<button type="button" class="ni card-hint" aria-label="${esc(label)}" aria-description="${esc(text)}" data-ni="${esc(text)}">i</button>`;
}
/** Собирает HTML показателя с кнопками перестановки. Для меняющегося заголовка передавайте постоянный id. */
const card = (ic, l, v, s, c = '', id = l) =>
  `<div class="card" data-cid="${id}"><span class="mc"><button data-mc="-1" aria-label="Карточка назад">‹</button><button data-mc="1" aria-label="Карточка вперёд">›</button><i class="gc" title="Перетащить">⠿</i></span><div class="cap"><span class="ic">${ic}</span>${l}${cardHint(l)}</div><div class="v ${c}">${v}</div><div class="s">${s || ''}</div></div>`;
