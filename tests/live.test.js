/** @file Проверки часов и доходов счётчика без зависимости от времени запуска тестов. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { minskTime, liveTotals, compute, rows } = require('../src/calc.js');
/** Задаёт момент в UTC для проверки рабочего расписания Минска. */
const clock = (t) => minskTime(new Date(t + 'Z'));
/** Проверяет границы смены, непрерывность начислений днём и остановку в выходные. */
test('Минск, 10–18 без обеда, в выходные часы не идут', () => {
  for (const [time, p] of [
    ['06:59:59', 0],
    ['07:00:00', 0],
    ['11:00:00', 0.5],
    ['15:00:00', 1],
    ['20:00:00', 1],
  ]) {
    assert.equal(clock('2026-12-11T' + time).progress, p);
  }
  assert.equal(clock('2026-12-11T21:00:00').weekend, true);
  assert.equal(clock('2026-12-12T11:00:00').progress, 0);
});
/** Сравнивает накопленные суммы за разные интервалы при неполном рабочем дне. */
test('Доход с начала недели, месяца и года включает только прошедшую часть дня', () => {
  const data = rows(
    'Компания,Тип,Начало,Конец,Сумма,Валюта\nA,Зарплата,01.01.2026,,2300,USD\nB,Подработка,11.12.2026,11.12.2026,200,USD\nA,Премия,11.12.2026,11.12.2026,20,USD',
  );
  const c = clock('2026-12-11T11:00:00');
  const report = compute(data, { hours: 170, infl: 0, now: c.date });
  const t = liveTotals(report, c);
  assert.equal(t.today, 160);
  assert.equal(t.week, 560);
  assert.equal(t.month, 960);
  assert.equal(Math.round(t.year), 26260);
  const weekend = liveTotals(report, clock('2026-12-13T11:00:00'));
  assert.equal(weekend.today, 0);
  assert.equal(weekend.week, 720);
});

/** Сверяет отчёт и счётчик на границах дня, сохраняя распределение премии и подработки. */
test('Оклад попадает в отчёт в 18:00 по Минску, а в счётчик — по мере работы', () => {
  const data = rows(
    'Компания,Тип,Начало,Конец,Сумма,Валюта\nA,Зарплата,01.12.2026,,2300,USD\nA,Премия,10.12.2026,11.12.2026,40,USD\nB,Подработка,11.12.2026,11.12.2026,200,USD',
  );
  for (const [time, salary, live] of [
    ['2026-12-10T21:00:00', 0, 0],
    ['2026-12-11T11:00:00', 0, 160],
    ['2026-12-11T14:59:59', 0, 320 * (1 - 1 / 28800)],
    ['2026-12-11T15:00:00', 100, 320],
  ]) {
    const c = clock(time);
    const report = compute(data, {
      hours: 170, infl: 0, now: c.date, deferTodaySalary: c.progress < 1,
    });
    assert.equal(report.M[0].salT, 800 + salary);
    assert.equal(report.C.find((company) => company.name === 'A').sal, 800 + salary);
    assert.equal(report.daySum(c.day, c.day), 220 + salary);
    assert.equal(report.daySum(c.day - 1, c.day - 1), 120);
    assert.equal(report.all.t, 1040 + salary);
    assert.equal(report.salNow, 2300);
    assert.ok(Math.abs(liveTotals(report, c).today - live) < 1e-9);
  }
});

/** Проверяет доли отработанного времени в пятницу, в выходные и при переходе в новый год. */
test('Прогресс рабочих периодов по Минску, включая выходные и смену года', () => {
  /** Обнуляет доход через daySum, чтобы проверить прогресс независимо от выплат. */
  const periods = (t) => liveTotals({ daySum: () => 0 }, clock(t)).periods;
  const friday = periods('2026-12-11T11:00:00');
  assert.equal(friday.week.progress, 4.5 / 5);
  assert.equal(friday.month.progress, 8.5 / 23);
  const end = periods('2026-12-11T15:00:00');
  assert.equal(end.week.progress, 1);
  assert.deepEqual(periods('2026-12-13T11:00:00'), end);
  assert.equal(periods('2026-12-14T07:00:00').week.progress, 0);
  const last = periods('2026-12-31T20:59:59');
  assert.equal(last.year.progress, 1);
  assert.equal(last.month.progress, 1);
  const next = periods('2026-12-31T21:00:00');
  assert.equal(next.month.progress, 0);
  assert.equal(next.year.progress, 0);
  assert.equal(next.week.progress, 4 / 5);
});
