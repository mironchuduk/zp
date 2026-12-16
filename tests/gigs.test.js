/** @file Распределение окладов и подработок по рабочим дням на фиксированных календарных примерах. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { rows, compute } = require('../src/calc.js');
const header = 'Компания,Тип,Начало,Конец,Сумма,Валюта,Дата выплаты,Часы,Ставка\n';
const opts = { now: new Date(2024, 2, 1), hours: 160, infl: 0 };
/** Делит выплату между февралём и мартом в пропорции 2 к 1 и проверяет отсутствие постоянного оклада. */
test('Почасовая работа через 29 февраля и курс на дату выплаты', () => {
  const data = rows(header + 'A,Подработка,28.02.2024,01.03.2024,300,EUR,29.02.2024,7.5,40');
  assert.equal(data[0].hours * data[0].rate, 300);
  const day = Date.UTC(2024, 1, 29) / 86400000;
  /** Удваивает курс только в день выплаты, чтобы обнаружить конвертацию по дням работы. */
  const d = compute(data, { ...opts, fx: (_, i) => (i === day ? 2 : 1) });
  assert.deepEqual(
    d.M.map((m) => m.tot),
    [400, 200],
  );
  assert.equal(d.daySum(day, day), 200);
  assert.equal(d.salNow, 0);
  assert.equal(d.all.p, 0);
});
/** Проверяет совместное начисление оклада и однодневной подработки. */
test('Подработка в один день поверх оклада', () => {
  const d = compute(rows(header + 'A,Зарплата,01.02.2024,,2900,USD\nA,Подработка,29.02.2024,,75,USD'), opts);
  assert.ok(Math.abs(d.M[0].tot - 2975) < 1e-8);
  assert.equal(d.M[0].any, 1);
  assert.equal(d.salNow, 2900);
});
/** Ограничивает начисленную часть договора датой отчёта. */
test('Будущие дни не начисляются заранее', () => {
  const d = compute(rows(header + 'A,Подработка,01.03.2024,04.03.2024,100,USD'), opts);
  assert.equal(d.all.t, 50);
});
/** Сверяет дневной доход с нормой марта и проверяет нулевые начисления в выходные. */
test('Март 2024 — 21 будний день, выходные не оплачиваются', () => {
  const data = rows(header + 'A,Зарплата,01.03.2024,,2100,USD');
  const day = Date.UTC(2024, 2, 1) / 86400000;
  const d = compute(data, { ...opts, now: new Date(2024, 2, 31) });
  assert.equal(d.all.t, 2100);
  assert.equal(d.all.mo, 1);
  assert.equal(d.daySum(day + 1, day + 2), 0);
  assert.equal(d.daySum(day, day + 3), 200);
  assert.equal(compute(data, { ...opts, now: new Date(2024, 2, 3) }).all.t, 100);
});
/** Проверяет разделение выплаты по двум месяцам, граница которых приходится на выходные. */
test('Пятница и понедельник в разных месяцах, выходные без начислений', () => {
  const data = rows(
    header + 'A,Подработка,31.05.2024,03.06.2024,300,USD\nB,Подработка,01.06.2024,02.06.2024,50,USD',
  );
  const d = compute(data, { ...opts, now: new Date(2024, 5, 3) });
  assert.deepEqual(
    d.M.map((m) => m.tot),
    [150, 150],
  );
  const sat = Date.UTC(2024, 5, 1) / 86400000;
  assert.equal(d.daySum(sat, sat + 1), 0);
});
