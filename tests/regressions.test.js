/** @file Пограничные случаи импорта, начислений и истории карьеры. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { rows, compute } = require('../src/calc.js');
const options = { now: new Date(2024, 1, 29), hours: 160, infl: 0 };
/** Преобразует тестовые строки в записи через штатный разбор CSV. */
const parse = (line) => rows('Компания,Тип,Начало,Конец,Сумма,Валюта,Дата выплаты\n' + line);
const salary = 'A,Зарплата,01.02.2024,,2100,USD';
const future = 'B,Зарплата,01.03.2024,,4000,EUR';

/** Исключает пустой отчёт и оклады, которые ещё не начали действовать. */
test('Пустой период и будущий оклад не создают отчёт', () => {
  assert.equal(compute([], options), null);
  assert.equal(compute(parse(future), options), null);
  const result = compute(parse(salary + '\n' + future), options);
  assert.equal(result.salNow, 2100);
  assert.equal(result.C.length, 1);
  assert.equal(compute(parse(future), { ...options, now: new Date(2024, 2, 1) }).salNow, 4000);
});
/** Различает допустимые високосные даты, ошибки полей и неизвестные типы дохода. */
test('CSV проверяет начало, конец, выплату, високосные дни и тип', () => {
  for (const line of [
    'A,Зарплата,31.02.2024,,100',
    'A,Премия,01.01.2024,2024-04-31,100',
    'A,Премия,01.01.2023,,100,USD,29.02.2023',
    'A,Подрабока,01.01.2024,,100',
    'A,,01.01.2024,,100',
    'A,Зарплата,01.01.2024,,100abc',
  ]) {
    assert.throws(() => parse(salary + '\n' + line), /Строка 3/);
  }
  assert.equal(parse('A,Зарплата,2024-02-29,,100')[0].s.getDate(), 29);
});
/** Проверяет защиту от деления на нулевую или отрицательную норму. */
test('Нулевая и отрицательная нормы часов отклоняются', () => {
  for (const hours of [0, -1, Infinity, NaN])
    assert.throws(() => compute(parse(salary), { ...options, hours }), RangeError);
});
/** Проверяет, что премия даёт доход без добавления дней работы. */
test('Компания с одной премией без фиктивного стажа', () => {
  const [company] = compute(parse('A,Премия,2024-02-29,,250'), options).C;
  assert.deepEqual([company.from, company.to, company.mo, company.t], [null, null, 0, 250]);
});
/** Проверяет сумму двух одновременных окладов при единственном календарном периоде стажа. */
test('При параллельных договорах оклады складываются, стаж учитывается один раз', () => {
  const result = compute(parse(salary + '\n' + salary), options);
  assert.equal(result.salNow, 4200);
  assert.equal(result.all.mo, 1);
});

/** После двух ошибок проверяет восстановление конвертации по реальной котировке. */
test('Курс валют нельзя подменять единицей при сбое или пустом ответе', async () => {
  const vm = require('node:vm');
  const context = vm.createContext({
    localStorage: {},
    st: { cur: 'USD' },
    /** Имитирует отсутствие сети. */
    fetch: async () => {
      throw Error('offline');
    },
  });
  vm.runInContext(require('node:fs').readFileSync(require.resolve('../src/rates.js'), 'utf8'), context);
  const entry = { cur: 'BYN', s: new Date() };
  await assert.rejects(context.getFx([entry]));
  /** Возвращает успешный HTTP-ответ без единой котировки. */
  context.fetch = async () => ({ ok: true, json: async () => [] });
  await assert.rejects(context.getFx([entry]));
  /** Возвращает курс 3 BYN за доллар для проверки повторной попытки. */
  context.fetch = async () => ({ ok: true, json: async () => [{ Date: entry.s, Cur_OfficialRate: 3 }] });
  const fx = await context.getFx([entry]);
  assert.equal(2100 * fx('BYN', Math.floor(Date.now() / 86400000)), 700);
});

const { salaryOverlaps } = require('../src/calc.js');
const jan = { company: 'Demo', type: 'Зарплата', start: '2024-01-01', end: '2024-01-31' };
const feb = { ...jan, start: '2024-02-01', end: '' };

/** Различает общий последний день и начало следующего договора на следующий день. */
test('Граница периодов включается, соседние периоды разрешены', () => {
  assert.equal(salaryOverlaps([feb], [jan]).length, 0);
  const raise = { ...feb, start: jan.end, company: ' demo ' };
  assert.deepEqual(salaryOverlaps([raise], [jan]), [[jan, raise]]);
  assert.deepEqual(salaryOverlaps([jan], [raise]), [[jan, raise]]);
});
/** Проверяет поиск конфликтов без даты окончания и между строками одной загрузки. */
test('Открытые оклады, вложенные периоды и пересечения внутри импорта', () => {
  const open = { ...jan, end: null };
  const nested = { ...jan, start: '2024-01-15' };
  assert.equal(salaryOverlaps([feb, nested, open]).length, 2);
  assert.equal(salaryOverlaps([feb], [open, nested]).length, 1);
  assert.equal(salaryOverlaps([open], [feb]).length, 1);
});
/** Ограничивает проверку пересечений затронутыми окладами одной компании. */
test('Другие компании, премии, подработки и старые конфликты не мешают сохранению', () => {
  const entries = [
    { ...jan, company: 'Other' },
    { ...jan, type: 'Премия' },
    { ...jan, type: 'Подработка' },
  ];
  assert.deepEqual(salaryOverlaps(entries, [jan, { ...jan }]), []);
});

/** Сопоставляет обзор и карьеру до и после закрытия декабря. */
test('Карьера учитывает декабрь только с января, сохраняя начисления в обзоре', () => {
  const data = parse('A,Зарплата,03.11.2026,,2902,USD\nB,Зарплата,01.12.2026,04.12.2026,3901.50,USD');
  /** Пересчитывает одни и те же записи на разные даты среза. */
  const report = (day) => compute(data, { ...options, now: new Date(2026, 11, day) });
  const dec = report(11);
  assert.equal(Math.round(dec.M.at(-1).salT), 1814);
  assert.equal(dec.salNow, 2902);
  assert.equal(dec.completedMonths.length, 1);
  assert.equal(report(31).completedMonths.length, 1);
  assert.equal(report(32).completedMonths.length, 2);
  assert.equal(report(0).completedMonths.length, 0);
});
