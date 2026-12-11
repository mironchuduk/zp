// Адаптер серверной части (Google Apps Script). Чтобы позже перейти на другой бэкенд, достаточно переписать только этот файл.
(function (root) {
  var K = 'zp_tok';
  function enabled() {
    return !!(root.CFG && root.CFG.api);
  }
  function netErr() {
    var e = new Error('Не удалось связаться с сервером');
    e.code = 'net';
    return e;
  }
  // Legacy Apps Script accepts only two types. Keep metadata with the entry.
  const tag = / \[zp:g1:([0-9.e+-]*):([0-9.e+-]*)\]$/;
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
  function decode(e) {
    const m = e.type === 'Премия' && e.company.match(tag);
    return m
      ? { ...e, company: e.company.slice(0, m.index), type: 'Подработка', hours: m[1], rate: m[2] }
      : e;
  }
  async function call(action, data) {
    var r, j;
    try {
      r = await fetch(root.CFG.api, {
        method: 'POST',
        body: JSON.stringify(Object.assign({ action: action, token: localStorage[K] || '' }, data || {})),
      });
    } catch (e) {
      throw netErr();
    }
    try {
      j = await r.json();
    } catch (e) {
      throw netErr();
    }
    if (!j.ok) {
      var er = new Error(j.error || 'Ошибка сервера');
      er.code = j.code || '';
      throw er;
    }
    if (j.entries) j.entries = j.entries.map(decode);
    return j;
  }
  root.Api = {
    enabled: enabled,
    token: function () {
      return localStorage[K] || '';
    },
    clear: function () {
      delete localStorage[K];
    },
    login: async function (email, password) {
      var j = await call('login', { email: email, password: password });
      localStorage[K] = j.token;
      return j;
    },
    register: async function (email, password, invite) {
      var j = await call('register', { email: email, password: password, invite: invite });
      localStorage[K] = j.token;
      return j;
    },
    logout: async function () {
      try {
        await call('logout');
      } catch (e) {}
      delete localStorage[K];
    },
    boot: function () {
      return call('boot');
    },
    save: function (entry) {
      return call(entry.id ? 'update' : 'add', { entry: encode(entry) });
    },
    remove: function (id) {
      return call('delete', { id: id });
    },
    importAll: function (entries) {
      return call('import', { entries: entries.map(encode) });
    },
    saveSettings: function (settings) {
      return call('saveSettings', { settings: settings });
    },
  };
})(this);
