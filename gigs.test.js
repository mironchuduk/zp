const test = require('node:test')
const assert = require('node:assert/strict')
const {rows, compute} = require('./calc.js')
const header = 'Компания,Тип,Начало,Конец,Сумма,Валюта,Дата выплаты,Часы,Ставка\n'
const opts = {now:new Date(2024,2,1),hours:160,infl:0}
test('Почасовая работа через 29 февраля и курс на дату выплаты',()=>{
  const data=rows(header+'A,Подработка,28.02.2024,01.03.2024,300,EUR,29.02.2024,7.5,40')
  assert.equal(data[0].hours*data[0].rate,300)
  const day=Date.UTC(2024,1,29)/86400000
  const d=compute(data,{...opts,fx:(_,i)=>i===day?2:1})
  assert.deepEqual(d.M.map(m=>m.tot),[400,200])
  assert.equal(d.daySum(day,day),200)
  assert.equal(d.salNow,0)
  assert.equal(d.all.p,0)
})
test('Подработка в один день поверх оклада',()=>{
  const d=compute(rows(header+'A,Зарплата,01.02.2024,,2900,USD\nA,Подработка,29.02.2024,,75,USD'),opts)
  assert.equal(d.M[0].tot,2975)
  assert.equal(d.M[0].any,1)
  assert.equal(d.salNow,2900)
})
test('Будущие дни не начисляются заранее',()=>{
  const d=compute(rows(header+'A,Подработка,01.03.2024,04.03.2024,100,USD'),opts)
  assert.equal(d.all.t,25)
})
