const test = require('node:test');
const assert = require('node:assert/strict');
const { minskTime, liveTotals, compute, rows } = require('../src/calc.js');
const clock = (t) => minskTime(new Date(t + 'Z'));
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
