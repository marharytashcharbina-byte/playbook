// Чтение истории переходов и поиск сбоев. Без DOM и сети: работает и в браузере, и в Node.
(function (root) {
  // Все пороги в одном месте: позже их можно вынести в настройки.
  var CONFIG = {
    minTasks: 3,    // сбой показывается, если подходящих задач не меньше
    blockerDays: 3  // «долгий» блокер: больше стольких календарных дней в статусе Blocked
  };
  var STATION_ORDER = ['Request', 'Spec', 'Design', 'Development', 'QA', 'Release'];

  // Станции для примера заданы заранее. Blocked — не станция, поэтому не показывается.
  var SAMPLE_STATIONS = {
    'New': 'Request', 'Spec': 'Spec', 'Design': 'Design',
    'In Development': 'Development', 'QA': 'QA', 'Done': 'Release', 'Blocked': null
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

  // Результат: { rows, skipped:[{line, text, reason}], total, error }
  // total — число строк с данными (без заголовка и пустых). error — простыми словами, если не поняли ничего.
  function parseTransitions(text) {
    var res = { rows: [], skipped: [], total: 0, error: null };
    text = String(text).replace(/^﻿/, '');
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
    if (/block|блок/.test(s)) return null;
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

  // Обход спеки: задача дошла до Development, не побывав в Spec.
  // specMapped=false — в данных нет ни одного статуса, сопоставленного со Spec: сбой не считается.
  function findSpecBypass(rows, stations) {
    var byTask = groupByTask(rows), keys = Object.keys(byTask), hits = [], specMapped = false;
    keys.forEach(function (key) {
      var seen = {};
      byTask[key].forEach(function (r) {
        seen[stations[r.from]] = true; seen[stations[r.to]] = true;
      });
      if (seen.Spec) specMapped = true;
      if (seen.Development && !seen.Spec) hits.push(key);
    });
    hits.sort();
    return { total: keys.length, count: hits.length, keys: hits, specMapped: specMapped, found: specMapped && hits.length >= CONFIG.minTasks };
  }

  function finish(byTask, hits) {
    hits.sort();
    return { total: Object.keys(byTask).length, count: hits.length, keys: hits, found: hits.length >= CONFIG.minTasks };
  }

  function sortedByWhen(list) {
    // сортировка устойчивая: при равных датах сохраняется порядок строк в файле
    return list.map(function (r, i) { return { r: r, i: i }; })
      .sort(function (a, b) { return a.r.when - b.r.when || a.i - b.i; })
      .map(function (x) { return x.r; });
  }

  // Возврат: задача перешла на станцию раньше, чем была до этого (например, из QA обратно в Development).
  // Статусы без станции в сравнении не участвуют.
  function findReturn(rows, stations) {
    var byTask = groupByTask(rows), hits = [];
    Object.keys(byTask).forEach(function (key) {
      var back = sortedByWhen(byTask[key]).some(function (r) {
        var a = STATION_ORDER.indexOf(stations[r.from]), b = STATION_ORDER.indexOf(stations[r.to]);
        return a !== -1 && b !== -1 && b < a;
      });
      if (back) hits.push(key);
    });
    return finish(byTask, hits);
  }

  function isBlockedStatus(name) { return /block|блок/i.test(name); }

  // Блокер: задача провела в статусе Blocked больше CONFIG.blockerDays календарных дней.
  // Считаются только закончившиеся блокировки (есть переход из Blocked).
  function findBlocker(rows) {
    var byTask = groupByTask(rows), hits = [], DAY = 864e5;
    Object.keys(byTask).forEach(function (key) {
      var since = null, long = false;
      sortedByWhen(byTask[key]).forEach(function (r) {
        if (since === null && isBlockedStatus(r.to) && !isBlockedStatus(r.from)) since = r.when;
        else if (since !== null && isBlockedStatus(r.from) && !isBlockedStatus(r.to)) {
          if (Math.floor(r.when / DAY) - Math.floor(since / DAY) > CONFIG.blockerDays) long = true;
          since = null;
        }
      });
      if (long) hits.push(key);
    });
    return finish(byTask, hits);
  }

  root.Playbook = {
    CONFIG: CONFIG, SAMPLE_STATIONS: SAMPLE_STATIONS,
    parseTransitions: parseTransitions, parseDate: parseDate,
    guessStations: guessStations, findSpecBypass: findSpecBypass,
    findReturn: findReturn, findBlocker: findBlocker
  };
})(typeof window !== 'undefined' ? window : globalThis);
