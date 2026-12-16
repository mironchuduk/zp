/** @file Проверки статической публикации приложения на GitHub Pages. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/** Разрешает локальные ссылки относительно index.html, проверяет наличие файлов и компилирует скрипты без запуска. */
test('Локальные ресурсы доступны при публикации в подкаталоге', () => {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(https?:|data:|#)/.test(url)) continue;
    assert.ok(!url.startsWith('/'), url);
    const [pathname] = url.split(/[?#]/);
    const file = path.join(root, pathname);
    assert.ok(fs.statSync(file).isFile(), url);
    if (pathname.endsWith('.js')) new vm.Script(fs.readFileSync(file, 'utf8'), { filename: url });
  }
});
