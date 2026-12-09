// Чтение истории переходов и поиск сбоев. Без DOM и сети: работает и в браузере, и в Node.
(function (root) {
  // Все пороги в одном месте: позже их можно вынести в настройки.
  var CONFIG = {
    minTasks: 3,    // сбой показывается, если подходящих задач не меньше
    blockerDays: 3  // «долгий» блокер: больше стольких календарных дней в статусе Blocked
  };
  var STATION_ORDER = ['Request', 'Spec', 'Design', 'Development', 'QA', 'Release'];
  var BLOCKED = 'Blocked'; // особое значение сопоставления: не станция, а признак блокера

  // Станции для примера заданы заранее. Blocked — не станция, поэтому не показывается.
  var SAMPLE_STATIONS = {
    'New': 'Request', 'Spec': 'Spec', 'Design': 'Design',
    'In Development': 'Development', 'QA': 'QA', 'Done': 'Release', 'Blocked': 'Blocked'
  };

  var HEADER_ALIASES = {
    task: ['task', 'key', 'issue', 'задача', 'ключ'],
    from: ['from', 'из', 'из статуса', 'from status'],
    to: ['to', 'в', 'в статус', 'to status'],
    when: ['when', 'date', 'когда', 'дата']
  };

  // Дата: ISO (2026-06-04, 2026-06-04 17:00, ...T17:00:00Z) или день-месяц-год (04.06.2026, 04/06/2026).
  // Возвращает миллисекунды или null.
  function parseDate(s) {
    s = s.trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(s), y, mo, d, h, mi, se;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0); se = +(m[6] || 0); }
    else {
      m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
      if (!m) return null;
      d = +m[1]; mo = +m[2]; y = +m[3]; h = +(m[4] || 0); mi = +(m[5] || 0); se = +(m[6] || 0);
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
    var t = Date.UTC(y, mo - 1, d, h, mi, se);
    return new Date(t).getUTCDate() === d ? t : null; // отсекает 31.02
  }

  function splitLine(line, delim) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) {
        if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === delim) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }

  function colIndex(header, name) {
    for (var i = 0; i < header.length; i++) {
      if (HEADER_ALIASES[name].indexOf(header[i].trim().toLowerCase()) !== -1) return i;
    }
    return -1;
  }

  // Дата из JSON Jira: 2026-06-04T10:00:00.000+0300 (смещение с двоеточием или без, или Z). Миллисекунды UTC или null.
  function parseJiraDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(String(s));
    if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (m[7] && m[7] !== 'Z') {
      var sign = m[7][0] === '-' ? -1 : 1, hh = +m[7].slice(1, 3), mm = +m[7].slice(-2);
      t -= sign * (hh * 60 + mm) * 60000;
    }
    return t;
  }

  // Ответ REST API Jira с expand=changelog: {issues:[{key, changelog:{histories:[{created, items:[{field, fromString, toString}]}]}}]}
  // или одна задача {key, changelog}. Берутся только переходы статуса (field = status).
  function parseJiraJson(text) {
    var res = { rows: [], skipped: [], total: 0, error: null }, data;
    try { data = JSON.parse(text); } catch (e) { res.error = 'json'; return res; }
    var issues = Array.isArray(data) ? data : data && Array.isArray(data.issues) ? data.issues : data && data.key ? [data] : null;
    if (!issues) { res.error = 'json'; return res; }
    var sawChangelog = false;
    issues.forEach(function (it) {
      var h = it && it.changelog && it.changelog.histories;
      if (!h) return;
      sawChangelog = true;
      h.forEach(function (hist) {
        (hist.items || []).forEach(function (item) {
          if (item.field !== 'status') return;
          res.total++;
          var when = parseJiraDate(hist.created);
          if (!it.key || !item.toString || when === null) { res.skipped.push({ line: res.total, text: String(it.key || '?') + ' ' + String(hist.created), reason: when === null ? 'date' : 'empty' }); return; }
          res.rows.push({ task: it.key, from: item.fromString || '', to: item.toString, when: when });
        });
      });
    });
    if (!sawChangelog) res.error = 'nochangelog';
    else if (!res.rows.length) res.error = 'nothing';
    return res;
  }

  // Результат: { rows, skipped:[{line, text, reason}], total, error }
  // total — число строк с данными (без заголовка и пустых). error — простыми словами, если не поняли ничего.
  function parseTransitions(text) {
    var res = { rows: [], skipped: [], total: 0, error: null };
    text = String(text).replace(/^﻿/, '');
    if (/^\s*[\[{]/.test(text)) return parseJiraJson(text);
    var lines = text.split(/\r\n|\n|\r/);
    var first = 0;
    while (first < lines.length && !lines[first].trim()) first++;
    if (first >= lines.length) { res.error = 'empty'; return res; }

    var head = lines[first];
    var delim = (head.split(';').length > head.split(',').length) ? ';' : ',';
    var header = splitLine(head, delim);
    var idx = { task: colIndex(header, 'task'), from: colIndex(header, 'from'), to: colIndex(header, 'to'), when: colIndex(header, 'when') };
    var hasHeader = idx.task >= 0 && idx.from >= 0 && idx.to >= 0 && idx.when >= 0;
    var start = first + 1;
    if (!hasHeader) {
      // Заголовка нет: если первая строка похожа на данные, колонки идут по порядку.
      if (header.length >= 4 && parseDate(header[3]) !== null) { idx = { task: 0, from: 1, to: 2, when: 3 }; start = first; }
      else { res.error = 'header'; return res; }
    }
    for (var i = start; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      res.total++;
      var p = splitLine(lines[i], delim);
      var task = (p[idx.task] || '').trim(), from = (p[idx.from] || '').trim(), to = (p[idx.to] || '').trim();
      var when = parseDate(p[idx.when] || '');
      var reason = !task || !to ? 'empty' : when === null ? 'date' : null;
      if (reason) res.skipped.push({ line: i + 1, text: lines[i], reason: reason });
      else res.rows.push({ task: task, from: from, to: to, when: when });
    }
    if (!res.rows.length) res.error = 'nothing';
    return res;
  }

  // Предположение станции по названию статуса. Окончательное сопоставление делает человек (отдельная задача).
  function guessStation(name) {
    var s = name.toLowerCase();
    if (/block|блок/.test(s)) return BLOCKED;
    if (/spec|спек|analys|аналит|требовани/.test(s)) return 'Spec';
    if (/design|дизайн/.test(s)) return 'Design';
    if (/\bqa\b|test|тест|review|ревью|провер/.test(s)) return 'QA';
    if (/done|release|релиз|готов|closed|закрыт|resolved/.test(s)) return 'Release';
    if (/dev|разраб|progress|в работе/.test(s)) return 'Development';
    if (/new|open|backlog|request|запрос|нов|бэклог|к выполнению|to do|todo/.test(s)) return 'Request';
    return null;
  }

  function guessStations(rows) {
    var map = {};
    rows.forEach(function (r) {
      if (r.from && !(r.from in map)) map[r.from] = guessStation(r.from);
      if (!(r.to in map)) map[r.to] = guessStation(r.to);
    });
    return map;
  }

  function groupByTask(rows) {
    var byTask = {};
    rows.forEach(function (r) { (byTask[r.task] = byTask[r.task] || []).push(r); });
    return byTask;
  }

  var DAY = 864e5;
  function dayNo(t) { return Math.floor(t / DAY); }

  function sortedByWhen(list) {
    // сортировка устойчивая: при равных датах сохраняется порядок строк в файле
    return list.map(function (r, i) { return { r: r, i: i }; })
      .sort(function (a, b) { return a.r.when - b.r.when || a.i - b.i; })
      .map(function (x) { return x.r; });
  }

  function histories(rows) {
    var byTask = groupByTask(rows);
    Object.keys(byTask).forEach(function (k) { byTask[k] = sortedByWhen(byTask[k]); });
    return byTask;
  }

  function result(byTask, hits, extra) {
    hits.sort();
    var r = { total: Object.keys(byTask).length, count: hits.length, keys: hits, found: hits.length >= CONFIG.minTasks };
    for (var k in extra) r[k] = extra[k];
    return r;
  }

  function hasStation(stations, name) {
    for (var k in stations) if (stations[k] === name) return true;
    return false;
  }

  function mode(counts) {
    var best = null;
    for (var k in counts) if (best === null || counts[k] > counts[best]) best = k;
    return best;
  }

  // Обход спеки: задача дошла до Development, не побывав в Spec.
  // specMapped=false — ни один статус не сопоставлен со станцией Spec: сбой не считается.
  function findSpecBypass(rows, stations) {
    var byTask = histories(rows), hits = [];
    var specMapped = hasStation(stations, 'Spec');
    if (specMapped) Object.keys(byTask).forEach(function (key) {
      var seen = {};
      byTask[key].forEach(function (r) { seen[stations[r.from]] = true; seen[stations[r.to]] = true; });
      if (seen.Development && !seen.Spec) hits.push(key);
    });
    return result(byTask, hits, { specMapped: specMapped });
  }

  // Возврат: задача перешла на станцию раньше, чем была до этого (например, из QA обратно в Development).
  // Статусы без станции (и Blocked) в сравнении не участвуют. pair — самая частая пара «откуда, куда».
  function findReturn(rows, stations) {
    var byTask = histories(rows), hits = [], pairs = {};
    Object.keys(byTask).forEach(function (key) {
      var back = false;
      byTask[key].forEach(function (r) {
        var a = STATION_ORDER.indexOf(stations[r.from]), b = STATION_ORDER.indexOf(stations[r.to]);
        if (a !== -1 && b !== -1 && b < a) { back = true; var p = stations[r.from] + '>' + stations[r.to]; pairs[p] = (pairs[p] || 0) + 1; }
      });
      if (back) hits.push(key);
    });
    var pair = mode(pairs);
    return result(byTask, hits, { pair: pair ? pair.split('>') : null });
  }

  // Сколько календарных дней задача провела в статусе (по закончившимся пребываниям). Возвращает самое долгое или 0.
  function longestStay(history, isStatus) {
    var since = null, best = 0;
    history.forEach(function (r) {
      if (since === null && isStatus(r.to) && !isStatus(r.from)) since = r.when;
      else if (since !== null && isStatus(r.from) && !isStatus(r.to)) {
        best = Math.max(best, dayNo(r.when) - dayNo(since));
        since = null;
      }
    });
    return best;
  }

  // Блокер: задача провела в статусе, сопоставленном с Blocked, больше CONFIG.blockerDays календарных дней.
  // Незакрытая блокировка не считается. at — станция, на которой чаще всего случались блокировки.
  function findBlocker(rows, stations) {
    var byTask = histories(rows), hits = [], at = {};
    var isB = function (name) { return stations[name] === BLOCKED; };
    Object.keys(byTask).forEach(function (key) {
      var h = byTask[key];
      if (longestStay(h, isB) > CONFIG.blockerDays) {
        hits.push(key);
        for (var i = 0; i < h.length; i++) if (isB(h[i].to) && !isB(h[i].from) && STATION_ORDER.indexOf(stations[h[i].from]) !== -1) { at[stations[h[i].from]] = (at[stations[h[i].from]] || 0) + 1; break; }
      }
    });
    return result(byTask, hits, { at: mode(at) });
  }

  // Свои сбои: условие собирается из четырёх кубиков, статусы указываются по названию из файла.
  // kind: skip (пропустила X) | back (вернулась из X в Y) | stay (дольше n дней в X) | times (X не меньше n раз)
  var CUSTOM_KINDS = ['skip', 'back', 'stay', 'times'];
  function findCustom(rows, c) {
    var byTask = histories(rows), hits = [];
    Object.keys(byTask).forEach(function (key) {
      var h = byTask[key], ok = false;
      if (c.kind === 'skip') ok = !h.some(function (r) { return r.from === c.x || r.to === c.x; });
      else if (c.kind === 'back') ok = h.some(function (r) { return r.from === c.x && r.to === c.y; });
      else if (c.kind === 'stay') ok = longestStay(h, function (n) { return n === c.x; }) > c.n;
      else if (c.kind === 'times') ok = h.filter(function (r) { return r.to === c.x; }).length >= c.n;
      if (ok) hits.push(key);
    });
    return result(byTask, hits, {});
  }

  // Время на станциях: сколько календарных дней задача провела на станции (между входом и следующим переходом).
  // Берётся сумма по задаче, потом медиана по задачам. Статус без следующего перехода (задача там и осталась) не считается.
  function stationMedians(rows, stations) {
    var byTask = histories(rows), per = {};
    STATION_ORDER.forEach(function (s) { per[s] = []; });
    Object.keys(byTask).forEach(function (key) {
      var h = byTask[key], sum = {};
      for (var i = 0; i + 1 < h.length; i++) {
        var st = stations[h[i].to];
        if (STATION_ORDER.indexOf(st) !== -1) sum[st] = (sum[st] || 0) + (h[i + 1].when - h[i].when) / DAY;
      }
      for (var s in sum) per[s].push(sum[s]);
    });
    var out = {};
    STATION_ORDER.forEach(function (s) {
      var v = per[s].sort(function (a, b) { return a - b; }), n = v.length;
      out[s] = n ? { days: n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2, tasks: n } : null;
    });
    return out;
  }

  // Статусы из файла по порядку частоты: [{name, count}]
  function statusList(rows) {
    var c = {};
    rows.forEach(function (r) { if (r.from) c[r.from] = (c[r.from] || 0) + 1; c[r.to] = (c[r.to] || 0) + 1; });
    return Object.keys(c).map(function (k) { return { name: k, count: c[k] }; })
      .sort(function (a, b) { return b.count - a.count || (a.name < b.name ? -1 : 1); });
  }

  function period(rows) {
    var lo = Infinity, hi = -Infinity;
    rows.forEach(function (r) { if (r.when < lo) lo = r.when; if (r.when > hi) hi = r.when; });
    var iso = function (t) { return new Date(t).toISOString().slice(0, 10); };
    return rows.length ? { from: iso(lo), to: iso(hi) } : null;
  }

  root.Playbook = {
    CONFIG: CONFIG, SAMPLE_STATIONS: SAMPLE_STATIONS,
    parseTransitions: parseTransitions, parseJiraJson: parseJiraJson, parseDate: parseDate,
    guessStation: guessStation, guessStations: guessStations, findSpecBypass: findSpecBypass,
    findReturn: findReturn, findBlocker: findBlocker, findCustom: findCustom, CUSTOM_KINDS: CUSTOM_KINDS,
    stationMedians: stationMedians, statusList: statusList, period: period,
    STATION_ORDER: STATION_ORDER, BLOCKED: BLOCKED
  };
})(typeof window !== 'undefined' ? window : globalThis);
