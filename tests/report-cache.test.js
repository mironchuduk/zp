const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const crypto = require('node:crypto').webcrypto;
const source = fs.readFileSync(require.resolve('../src/api.js'), 'utf8');
const entries = [{ company: 'Example company', amount: 12345, type: 'Зарплата' }];

function setup() {
  const storage = new Map();
  let time = 1000;
  const context = vm.createContext({
    CFG: { api: '/test' },
    localStorage: { zp_tok: 'example-session' },
    crypto,
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    Date: { now: () => time },
    sessionStorage: {
      setItem: (k, v) => storage.set(k, v),
      getItem: (k) => storage.get(k),
      removeItem: (k) => storage.delete(k),
    },
    fetch: async () => ({ json: async () => ({ ok: true, entries }) }),
  });
  vm.runInContext(source, context);
  return { api: context.Api, context, storage, advance: (ms) => (time += ms) };
}

test('Снимок зашифрован и доступен только десять минут', async () => {
  const { api, storage, advance } = setup();
  await api.rememberReport(entries);
  assert.equal(storage.size, 1);
  assert.ok(![...storage.values()][0].includes(entries[0].company));
  assert.equal(JSON.stringify(await api.cachedReport()), JSON.stringify(entries));
  advance(600000);
  assert.equal(await api.cachedReport(), undefined);
  assert.equal(storage.size, 0);
});
test('Смена сеанса, смена API и повреждение снимка исключают повторное использование', async () => {
  const { api, context, storage } = setup();
  for (const change of [
    () => (context.localStorage.zp_tok = 'other'),
    () => (context.CFG.api = '/other'),
    () => storage.set('zp_report_v1', 'invalid'),
  ]) {
    await api.rememberReport(entries);
    change();
    assert.equal(await api.cachedReport(), undefined);
    assert.equal(storage.size, 0);
  }
});
test('Позднее завершение шифрования не восстанавливает данные после выхода', async () => {
  const { api, storage } = setup();
  await api.rememberReport(entries);
  const pending = api.rememberReport(entries);
  await api.logout();
  await pending;
  assert.equal(storage.size, 0);
  assert.equal(api.token(), '');
});
test('При недоступном хранилище серверный запуск продолжает работать', async () => {
  const { context, api } = setup();
  delete context.sessionStorage;
  await api.rememberReport(entries);
  assert.equal(await api.cachedReport(), undefined);
  assert.equal((await api.boot()).entries[0].amount, 12345);
});

test('Перед изменением записей старый снимок удаляется даже при ошибке сети', async () => {
  const { context, api, storage } = setup();
  for (const change of [() => api.save(entries[0]), () => api.remove('1'), () => api.importAll(entries)]) {
    await api.rememberReport(entries);
    context.fetch = async () => {
      throw Error('offline');
    };
    await assert.rejects(change());
    assert.equal(storage.size, 0);
  }
});
