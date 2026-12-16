/** @file Изолированные сценарии загрузки, хранения и пересчёта рыночных данных. */

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/rates.js'), 'utf8');
const day = 86400000;
const today = Math.floor(Date.UTC(2026, 11, 14) / day);
/** Запускает rates.js в отдельном контексте. Передача прежнего хранилища имитирует повторное открытие страницы. */
function setup(localStorage = {}) {
  const requests = [];
  const ctx = vm.createContext({
    localStorage,
    st: { cur: 'USD' },
    /** Записывает запрошенные границы и выдаёт по одной котировке на день. */
    fetch: async (url) => {
      const params = new URL(url).searchParams;
      const start = Date.parse(params.get('startdate')) / day;
      const end = Date.parse(params.get('enddate')) / day;
      requests.push([start, end]);
      const rows = [];
      for (let i = start; i <= end; i++)
        rows.push({
          Date: new Date(i * day).toISOString().slice(0, 10) + 'T00:00:00',
          Cur_OfficialRate: i / 10000,
        });
      /** Возвращает подготовленные строки в формате ответа банка. */
      return { ok: true, json: async () => rows };
    },
  });
  vm.runInContext(source, ctx);
  return { ctx, requests, localStorage };
}
/** Сверяет количество сетевых запросов при одновременном чтении и после перезапуска. */
test('Параллельные чтения делят пакеты, повторное открытие использует сохранённую историю', async () => {
  const { ctx, requests, localStorage } = setup();
  const [full, short] = await Promise.all([
    ctx.rateHistory('USD', today - 360, today),
    ctx.rateHistory('USD', today - 7, today),
  ]);
  assert.deepEqual(requests, [
    [today - 360, today - 1],
    [today, today],
  ]);
  assert.equal(full.d[today - 1], (today - 1) / 10000);
  assert.equal(short.d[today], today / 10000);
  const reload = setup(localStorage);
  await reload.ctx.rateHistory('USD', today - 100, today);
  assert.equal(reload.requests.length, 0);
});
/** Проверяет границы запросов при расширении сохранённого периода в обе стороны. */
test('Догружаются только новые дни и недостающее начало периода', async () => {
  const { ctx, requests } = setup();
  await ctx.rateHistory('EUR', today - 10, today - 1);
  const h = await ctx.rateHistory('EUR', today - 15, today);
  assert.deepEqual(requests.slice(1), [
    [today - 15, today - 11],
    [today, today],
  ]);
  assert.equal(h.d[today - 5], (today - 5) / 10000);
});
/** Проверяет восстановление загрузки после сбоя с сохранением ранее полученных дней. */
test('Ошибка обновления не портит историю и не блокирует повторную попытку', async () => {
  const { ctx, localStorage } = setup();
  await ctx.rateHistory('USD', today - 10, today - 1);
  const previous = localStorage.fx_USD;
  const original = ctx.fetch;
  /** Подменяет сетевой ответ на время неудачного обновления. */
  ctx.fetch = async () => ({ ok: false, status: 503 });
  await assert.rejects(ctx.rateHistory('USD', today - 10, today));
  assert.equal(localStorage.fx_USD, previous);
  ctx.fetch = original;
  assert.equal((await ctx.rateHistory('USD', today - 10, today)).hi, today);
});
/** Проверяет доступ к свежим значениям в памяти при отказе записи на диск. */
test('При переполнении хранилища загруженные курсы остаются доступны для расчёта', async () => {
  const storage = new Proxy(
    {},
    {
      /** Имитирует исчерпание квоты браузера при записи свойства. */
      set() {
        throw Error('quota');
      },
    },
  );
  const { ctx } = setup(storage);
  const h = await ctx.rateHistory('RUB', today, today);
  assert.equal(h.d[today], today / 10000 / 100);
});

/** Задерживает ответ по евро до смены валюты и проверяет применение данных при возврате к евро. */
test('Задержка CPI не переносит инфляцию между валютами, новый ответ применяется явно', async () => {
  const { ctx } = setup({
    cpi3_BYN: JSON.stringify({ t: Date.now(), pts: [[24000, 1], [24012, 1.1]], src: 'BYN' }),
  });
  ctx.st.i = 3;
  ctx.st.cur = 'BYN';
  await ctx.loadCpi();
  let release;
  /** Оставляет запрос открытым до ручного вызова release. */
  ctx.fetch = () => new Promise((resolve) => { release = resolve; });
  ctx.st.cur = 'EUR';
  const pending = ctx.loadCpi();
  /** Читает активный источник из лексической области скрипта. */
  const sourceName = () => vm.runInContext('cpiSrc', ctx);
  assert.equal(sourceName(), 'ручная ставка 3%');
  ctx.st.cur = 'BYN';
  await ctx.loadCpi();
  /** Завершает отложенный запрос годовым значением CPI еврозоны. */
  release({ ok: true, json: async () => [{}, [{ date: '2025', value: 2 }]] });
  const fresh = await pending;
  assert.match(fresh.src, /Еврозона/);
  assert.equal(sourceName(), 'BYN');
  ctx.st.cur = 'EUR';
  await ctx.loadCpi();
  assert.equal(sourceName(), fresh.src);
});

/** Сверяет пересчёт валют через общую стоимость в белорусских рублях на дату расчёта. */
test('Курсы за единицу выбранной валюты используют обе котировки на одну дату', () => {
  const { ctx } = setup();
  const rates = { USD: [3, 3.2], EUR: [3.6, 4], BYN: [1, 1], RUB: [0.03, 0.04] };
  /** Подставляет тестовые банковские котировки для проверки направления пересчёта. */
  const byn = (c, d) => rates[c][d];
  for (const base of Object.keys(rates)) {
    ctx.st.cur = base;
    const quotes = new Set(ctx.quoteCurrencies());
    assert.deepEqual(quotes, new Set(Object.keys(rates).filter((c) => c !== base)));
    for (const quote of quotes) {
      for (const day of [0, 1]) {
        const result = ctx.crossRate(byn, base, quote, day);
        assert.ok(Math.abs(result * rates[quote][day] - rates[base][day]) < 1e-10);
      }
    }
  }
});
