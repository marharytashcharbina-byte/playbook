// Чтение истории переходов и поиск сбоев. Без DOM и сети: работает и в браузере, и в Node.
(function (root) {
  var MIN_TASKS = 3; // порог: сбой показывается, если подходящих задач не меньше

  // Станции для примера заданы заранее. Blocked — не станция, поэтому не показывается.
  var SAMPLE_STATIONS = {
    'New': 'Request', 'Spec': 'Spec', 'Design': 'Design',
    'In Development': 'Development', 'QA': 'QA', 'Done': 'Release', 'Blocked': null
  };

  // Простейший разбор CSV: запятая, без кавычек. Полноценное чтение — отдельная задача.
  function parseTransitions(text) {
    var lines = text.trim().split(/\r?\n/), out = [];
    for (var i = 1; i < lines.length; i++) {
      var p = lines[i].split(',');
      if (p.length < 4) continue;
      out.push({ task: p[0].trim(), from: p[1].trim(), to: p[2].trim(), when: p[3].trim() });
    }
    return out;
  }

  function groupByTask(rows) {
    var byTask = {};
    rows.forEach(function (r) { (byTask[r.task] = byTask[r.task] || []).push(r); });
    return byTask;
  }

  // Обход спеки: задача дошла до Development, не побывав в Spec.
  function findSpecBypass(rows, stations) {
    var byTask = groupByTask(rows), keys = Object.keys(byTask), hits = [];
    keys.forEach(function (key) {
      var seen = {};
      byTask[key].forEach(function (r) {
        seen[stations[r.from]] = true; seen[stations[r.to]] = true;
      });
      if (seen.Development && !seen.Spec) hits.push(key);
    });
    hits.sort();
    return { total: keys.length, count: hits.length, keys: hits, found: hits.length >= MIN_TASKS };
  }

  root.Playbook = {
    MIN_TASKS: MIN_TASKS, SAMPLE_STATIONS: SAMPLE_STATIONS,
    parseTransitions: parseTransitions, findSpecBypass: findSpecBypass
  };
})(typeof window !== 'undefined' ? window : globalThis);
