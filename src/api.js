/** @file Клиент Google Apps Script. Остальной интерфейс работает с Api и не зависит от формата серверных запросов. */

// Адаптер серверной части (Google Apps Script). Чтобы позже перейти на другой бэкенд, достаточно переписать только этот файл.
/** Замыкает ключ сессии и счётчик изменений кеша внутри адаптера. */
(function (root) {
  var K = 'zp_tok';
  // Only the current session can reuse a short-lived, authenticated snapshot.
  const cacheKey = 'zp_report_v1';
  let generation = 0;
  /** Удаляет снимок и отменяет публикацию результатов ещё не законченного шифрования. */
  function forgetReport() {
    generation++;
    try {
      sessionStorage.removeItem(cacheKey);
    } catch {}
  }
  /** Выводит ключ AES-GCM из версии кеша, адреса API и токена. Смена любого компонента делает снимок нечитаемым. */
  async function reportKey(token) {
    const bytes = new TextEncoder().encode(JSON.stringify([cacheKey, root.CFG.api, token]));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  /**
   * Шифрует записи с новым IV и сохраняет в sessionStorage только для всё ещё активной сессии.
   * @param {Object[]} entries Декодированные записи сервера. Пустой список очищает снимок.
   */
  async function rememberReport(entries) {
    forgetReport();
    const version = generation,
      token = localStorage[K];
    if (!token || !entries?.length) return;
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new TextEncoder().encode(JSON.stringify({ time: Date.now(), entries }));
      const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await reportKey(token), data);
      if (version !== generation || localStorage[K] !== token) return;
      const bytes = new Uint8Array(encrypted);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      sessionStorage.setItem(cacheKey, JSON.stringify({ iv: [...iv], payload: btoa(binary) }));
    } catch {} // Storage and Web Crypto are optional.
  }
  /**
   * Расшифровывает снимок для быстрого предварительного показа до проверки сессии сервером.
   * @returns {Promise<Object[]
   * undefined>} Записи моложе десяти минут либо undefined при промахе или ошибке.
   */
  async function cachedReport() {
    const token = localStorage[K],
      version = generation;
    try {
      if (!token) return forgetReport();
      const raw = sessionStorage.getItem(cacheKey);
      if (!raw) return;
      const { iv, payload } = JSON.parse(raw);
      const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(iv) },
        await reportKey(token),
        bytes,
      );
      if (version !== generation || token !== localStorage[K]) return;
      const { time, entries } = JSON.parse(new TextDecoder().decode(plain));
      const age = Date.now() - time;
      if (age >= 0 && age < 600000 && Array.isArray(entries)) return entries;
    } catch {}
    if (version === generation) forgetReport();
  }
  /** Проверяет наличие адреса API. При его отсутствии приложение использует CSV. */
  function enabled() {
    return !!(root.CFG && root.CFG.api);
  }
  /** Создаёт ошибку с кодом net, чтобы интерфейс отличал сбой связи от ответа сервера. */
  function netErr() {
    var e = new Error('Не удалось связаться с сервером');
    e.code = 'net';
    return e;
  }
  // Legacy Apps Script accepts only two types. Keep metadata with the entry.
  const tag = / \[zp:g1:([0-9.e+-]*):([0-9.e+-]*)\]$/;
  /**
   * Упаковывает подработку в поддерживаемую сервером премию с меткой часов и ставки.
   * @throws {Error} При конфликте с зарезервированной меткой или превышении длины названия.
   */
  function encode(e) {
    if (e.type !== 'Подработка') {
      if (tag.test(e.company)) throw Error('Reserved company suffix');
      return e;
    }
    const company = e.company + ' [zp:g1:' + (e.hours || '') + ':' + (e.rate || '') + ']';
    if (company.length > 100) throw Error('Сократите название компании');
    const { hours, rate, ...entry } = e;
    return { ...entry, company, type: 'Премия' };
  }
  /** Восстанавливает подработку по суффиксу премии, сохраняя остальные поля записи. */
  function decode(e) {
    const m = e.type === 'Премия' && e.company.match(tag);
    return m
      ? { ...e, company: e.company.slice(0, m.index), type: 'Подработка', hours: m[1], rate: m[2] }
      : e;
  }
  /**
   * Отправляет действие, привязанное к текущему токену. Перед записью сбрасывает кеш даже при последующем сбое.
   * @param {string} action Имя операции Apps Script.
   * @param {Object} [data] Поля тела запроса.
   * @returns {Promise<Object>} Ответ с декодированными записями, если сервер их вернул.
   * @throws {Error} При сетевой ошибке, смене токена или отказе сервера.
   */
  async function call(action, data) {
    var r, j;
    const token = localStorage[K] || '';
    const writing = ['add', 'update', 'delete', 'import'].includes(action);
    if (writing) forgetReport();
    try {
      r = await fetch(root.CFG.api, {
        method: 'POST',
        signal: action === 'boot' ? root.AbortSignal?.timeout?.(20000) : undefined,
        body: JSON.stringify(Object.assign({ action: action, token: token }, data || {})),
      });
    } catch (e) {
      throw netErr();
    }
    try {
      j = await r.json();
    } catch (e) {
      throw netErr();
    }
    if ((localStorage[K] || '') !== token) throw netErr();
    if (!j.ok) {
      var er = new Error(j.error || 'Ошибка сервера');
      er.code = j.code || '';
      throw er;
    }
    if (j.entries) j.entries = j.entries.map(decode);
    if (writing) rememberReport(j.entries);
    return j;
  }
  root.Api = {
    cachedReport,
    rememberReport,
    forgetReport,
    enabled: enabled,
    /** Читает текущий токен, возвращая пустую строку для гостя. */
    token: function () {
      return localStorage[K] || '';
    },
    /** Сбрасывает локальную сессию и связанный с ней снимок отчёта. */
    clear: function () {
      forgetReport();
      delete localStorage[K];
    },
    /** Авторизует пользователя по почте и паролю и заменяет токен после успешного ответа. */
    login: async function (email, password) {
      var j = await call('login', { email: email, password: password });
      forgetReport();
      localStorage[K] = j.token;
      return j;
    },
    /** Создаёт учётную запись по приглашению и сохраняет токен новой сессии. */
    register: async function (email, password, invite) {
      var j = await call('register', { email: email, password: password, invite: invite });
      forgetReport();
      localStorage[K] = j.token;
      return j;
    },
    /** Начинает выход на сервере и сразу удаляет локальный доступ даже при недоступной сети. */
    logout: async function () {
      const pending = call('logout');
      root.Api.clear();
      await pending.catch(() => {});
    },
    /** Запрашивает пользователя, настройки и записи для проверки сессии при запуске. */
    boot: function () {
      return call('boot');
    },
    /** Выбирает обновление по id или создание и приводит запись к формату сервера. */
    save: function (entry) {
      return call(entry.id ? 'update' : 'add', { entry: encode(entry) });
    },
    /** Удаляет запись по серверному идентификатору. */
    remove: function (id) {
      return call('delete', { id: id });
    },
    /** Преобразует весь импорт в формат Apps Script и отправляет одним запросом. */
    importAll: function (entries) {
      return call('import', { entries: entries.map(encode) });
    },
    /** Отправляет настройки отдельно от финансовых записей. */
    saveSettings: function (settings) {
      return call('saveSettings', { settings: settings });
    },
  };
})(this);
