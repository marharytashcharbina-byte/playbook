// Интерфейс рабочей части Playbook. Всё в браузере, никаких сетевых запросов.
// История задач нигде не сохраняется: в памяти браузера лежат только настройки.
(function () {
  'use strict';
  var P = window.Playbook, SAMPLE = window.PLAYBOOK_SAMPLE_CSV;
  var STORE_KEY = 'playbook.settings.v1';
  var MAX_LISTED = 20, MAX_KEYS = 5;
  var STATIONS = P.STATION_ORDER;

  // ---------- тексты ----------
  var I18N = {
    ru: {
      title: 'Playbook: рабочая часть',
      h1: 'Загрузите историю задач, и Playbook покажет, где ломается передача работы',
      promise: 'Файл читается в вашем браузере и никуда не отправляется. После загрузки страницы она не делает сетевых запросов.',
      tryBtn: 'Попробовать на примере', uploadBtn: 'Загрузить свой файл', sampleBtn: 'Скачать образец формата',
      format: 'Формат: CSV с колонками task, from, to, when (задача, из статуса, в статус, когда). Запятая или точка с запятой, даты вида 2026-06-04 17:00 или 04.06.2026. Также можно загрузить ответ Jira с историей (JSON, expand=changelog): он читается тут же в браузере.',
      fictional: 'Данные выдуманные: команда и задачи придуманы для примера.',
      read: function (total, skipped) { return 'Прочитано ' + total.toLocaleString('ru-RU') + ' строк, пропущено ' + skipped.toLocaleString('ru-RU') + (skipped ? '.' : '. Все строки поняты.'); },
      skipSum: function (n) { return 'Показать пропущенные строки (' + n + ')'; },
      line: function (n, why, text) { return 'строка ' + n + ' (' + why + '): ' + text; },
      reason_empty: 'нет ключа задачи или статуса «в»', reason_date: 'не удалось понять дату',
      more: function (n) { return 'и ещё ' + n; },
      p_empty: ['Файл пустой', 'В файле нет ни одной строки. Выберите файл с историей переходов задач.'],
      p_header: ['Не нашёл колонки', 'В первой строке должны быть названия колонок: task, from, to, when (или по-русски: задача, из статуса, в статус, когда). Разделитель: запятая или точка с запятой.'],
      p_nothing: ['Не получилось прочитать ни одной строки', 'Колонки нашлись, но в строках нет понятных данных. Чаще всего дело в дате: поддерживаются 2026-06-04, 2026-06-04 17:00 и 04.06.2026.'],
      p_json: ['Это не тот JSON', 'Ожидается ответ Jira с историей: у каждой задачи должен быть блок changelog. Проверьте, что в адрес добавлено expand=changelog, и откройте его снова.'],
      p_nochangelog: ['В JSON нет истории', 'Файл прочитан, но в задачах нет блока changelog. Добавьте в адрес expand=changelog и сохраните ответ заново.'],
      p_read: ['Файл не открылся', 'Браузер не смог прочитать файл. Попробуйте сохранить его как CSV и выбрать снова.'],
      goodFile: 'Так выглядит правильный файл:',
      // сопоставление
      mapH: 'Шаг 1. Сопоставьте статусы со станциями',
      mapLead: 'Страница предложила станции по названиям статусов. Это только предложение: проверьте и поправьте.',
      mapSample: 'Для примера статусы сопоставлены заранее. Можно поменять: результат пересчитается.',
      mapApply: 'Применить сопоставление', mapApplied: 'Сопоставление применено. Изменения ниже пересчитывают результат сразу.',
      colStatus: 'Статус в файле', colStation: 'Станция', hide: 'не показывать', blockedOpt: 'Blocked (блокер)',
      suggested: 'предложено', fromMemory: 'из памяти браузера', countIn: function (n) { return n + ' переходов'; },
      // карта
      mapTitle: 'Карта: как задачи ходят по станциям', mapSub: 'Под станцией: медианное время задачи на ней.',
      medDays: function (d) { return d < 1 ? Math.max(1, Math.round(d * 24)) + ' ч' : (Math.round(d * 10) / 10).toString().replace('.', ',') + ' дн'; },
      medNone: 'нет данных', mapAria: 'Карта станций с медианным временем и маркерами найденных сбоев',
      markBypass: 'Обход спеки', markBack: 'Возврат', markBlock: 'Блокер', goCard: 'К карточке: ',
      // сбои
      cardsH: 'Найденные закономерности',
      f_bypass: 'Обход спеки', f_back: 'Возврат на более раннюю станцию', f_blocker: 'Долгое время в Blocked',
      fact_bypass: function (n, t) { return n + ' из ' + t + ' задач дошли до Development, не побывав в Spec.'; },
      fact_back: function (n, t) { return n + ' из ' + t + ' задач перешли на станцию раньше, чем были до этого.'; },
      fact_blocker: function (n, t, c) { return n + ' из ' + t + ' задач провели в статусе Blocked больше ' + c.blockerDays + ' календарных дней.'; },
      fact_skip: function (n, t, c) { return n + ' из ' + t + ' задач ни разу не были в статусе «' + c.x + '».'; },
      fact_cback: function (n, t, c) { return n + ' из ' + t + ' задач вернулись из «' + c.x + '» в «' + c.y + '».'; },
      fact_stay: function (n, t, c) { return n + ' из ' + t + ' задач провели в статусе «' + c.x + '» больше ' + c.n + ' календарных дней.'; },
      fact_times: function (n, t, c) { return n + ' из ' + t + ' задач были в статусе «' + c.x + '» не меньше ' + c.n + ' раз.'; },
      c_skip: function (c) { return 'Пропуск статуса «' + c.x + '»'; },
      c_cback: function (c) { return 'Возврат из «' + c.x + '» в «' + c.y + '»'; },
      c_stay: function (c) { return 'Больше ' + c.n + ' дн. в статусе «' + c.x + '»'; },
      c_times: function (c) { return 'Статус «' + c.x + '» не меньше ' + c.n + ' раз'; },
      keysLabel: 'Ключи задач (до пяти):',
      caveat: 'Баги и срочные исправления могут проходить без спеки, это нормально.',
      none: function (n) { return 'Закономерность не найдена, подходящих задач меньше ' + n + '.'; },
      noSpec: 'Ни один статус не сопоставлен со станцией Spec, поэтому сбой «обход спеки» пропущен: у команды, видимо, нет этапа спеки. Если он есть, сопоставьте статус выше.',
      // правила
      ruleLabel: 'Правило', st_proposed: 'предложено', st_editing: 'редактируется', st_approved: 'утверждено',
      edit: 'Править', approve: 'Утвердить', cancel: 'Отмена', ruleField: 'Текст правила', emptyRule: 'Пустой текст утвердить нельзя.',
      rule_bypass: 'Не передавай задачу в Development, пока по ней нет спеки. Если спеку пропускаешь сознательно (баг или срочное исправление), скажи об этом в задаче.',
      rule_back: function (pair) { return 'Перед переводом задачи на следующую станцию проверь, что результат предыдущей принят' + (pair ? '. Чаще всего задачи возвращаются из ' + pair[0] + ' в ' + pair[1] + ': проверь это место в первую очередь.' : '.'); },
      rule_blocker: function (c) { return 'Если задача заблокирована, в тот же день запиши в ней причину и того, кто может снять блокер. Если блокер длится больше ' + c.blockerDays + ' дней, сообщи об этом команде.'; },
      ruleCustomHint: 'Для своего вида сбоя правило пишете вы.',
      // утверждённые и файл
      appH: 'Утверждённые правила', appNone: 'Пока ничего не утверждено.',
      fileH: 'Файл с правилами для агента', fileHow: 'Скопируйте его в AGENTS.md или CLAUDE.md своего проекта.',
      download: 'Скачать', copy: 'Скопировать', copied: 'Скопировано', copyFail: 'Не удалось скопировать, выделите текст и скопируйте вручную.',
      fileNeed: 'Кнопки станут доступны, когда вы утвердите хотя бы одно правило.',
      fileEvidence: 'Правила утверждены, но фактов из данных пока нет: история задач нигде не хранится. Загрузите файл истории и примените сопоставление, тогда файл с правилами соберётся.',
      f_head: 'Следуй этим правилам команды.', f_rule: 'Правило', f_fact: 'Факт', f_tasks: 'Задачи',
      f_foot: function (date, p) { return 'Файл сделан ' + date + (p ? ' по истории переходов с ' + p.from + ' по ' + p.to : '') + '.'; },
      // настройки
      setH: 'Настройки', setMin: 'Минимум задач для сбоя', setDays: 'Дней в Blocked, после которых это блокер',
      setDown: 'Скачать настройки', setUp: 'Загрузить настройки', setReset: 'Сбросить всё',
      setOk: 'Настройки загружены.', setBad: 'Файл настроек не подошёл.', setConfirm: 'Удалить сохранённые настройки в этом браузере?', setResetDone: 'Настройки сброшены.',
      setMemory: 'Настройки хранятся в этом браузере на этом компьютере. История задач не хранится никогда.',
      setNoMemory: 'Браузер не даёт сохранять данные (возможно, приватный режим): страница работает, но ничего не запомнит. Настройки можно скачать файлом.',
      // конструктор
      cH: 'Свой вид сбоя', cLead: 'Соберите условие из четырёх кубиков. Свободного описания нет: название собирается из условия.',
      cKind: 'Кубик', k_skip: 'задача ни разу не была в статусе X', k_back: 'задача вернулась из X в Y', k_stay: 'задача пробыла в статусе X дольше N дней', k_times: 'статус X встречается в задаче не меньше N раз',
      cX: 'Статус X', cY: 'Статус Y', cN: 'N', cAdd: 'Добавить сбой', cRemove: 'Удалить сбой', cBad: 'Выберите статусы и число больше нуля.', cSame: 'X и Y должны быть разными.',
      lang: 'Язык', skipLink: 'К содержимому'
    },
    en: {
      title: 'Playbook: working app',
      h1: 'Upload your task history and Playbook shows where handoffs break',
      promise: 'The file is read in your browser and is never sent anywhere. After the page loads it makes no network requests.',
      tryBtn: 'Try the example', uploadBtn: 'Upload your file', sampleBtn: 'Download the sample format',
      format: 'Format: CSV with columns task, from, to, when. Comma or semicolon, dates like 2026-06-04 17:00 or 04.06.2026 (day first). You can also load a Jira response with history (JSON, expand=changelog): it is read right here in the browser.',
      fictional: 'The data is fictional: the team and tasks are made up for this example.',
      read: function (total, skipped) { return 'Read ' + total.toLocaleString('en-US') + ' rows, skipped ' + skipped.toLocaleString('en-US') + (skipped ? '.' : '. Every row was understood.'); },
      skipSum: function (n) { return 'Show skipped rows (' + n + ')'; },
      line: function (n, why, text) { return 'row ' + n + ' (' + why + '): ' + text; },
      reason_empty: 'no task key or "to" status', reason_date: 'could not read the date',
      more: function (n) { return 'and ' + n + ' more'; },
      p_empty: ['The file is empty', 'There is not a single row in the file. Choose a file with task transition history.'],
      p_header: ['No columns found', 'The first row must have column names: task, from, to, when. The separator is a comma or a semicolon.'],
      p_nothing: ['Could not read a single row', 'The columns were found, but the rows hold no readable data. Most often it is the date: 2026-06-04, 2026-06-04 17:00 and 04.06.2026 are supported.'],
      p_json: ['This is not the right JSON', 'A Jira response with history is expected: every issue must have a changelog block. Check that expand=changelog is in the address and open it again.'],
      p_nochangelog: ['No history in the JSON', 'The file was read, but the issues have no changelog block. Add expand=changelog to the address and save the response again.'],
      p_read: ['The file did not open', 'The browser could not read the file. Try saving it as CSV and choosing it again.'],
      goodFile: 'This is what a correct file looks like:',
      mapH: 'Step 1. Map statuses to stations',
      mapLead: 'The page suggested stations from the status names. It is only a suggestion: check it and fix it.',
      mapSample: 'For the example, statuses are mapped in advance. You can change them: the result is recalculated.',
      mapApply: 'Apply mapping', mapApplied: 'Mapping applied. Changes below recalculate the result right away.',
      colStatus: 'Status in the file', colStation: 'Station', hide: 'do not show', blockedOpt: 'Blocked (blocker)',
      suggested: 'suggested', fromMemory: 'from browser memory', countIn: function (n) { return n + ' transitions'; },
      mapTitle: 'Map: how tasks move through the stations', mapSub: 'Under each station: the median time a task spent there.',
      medDays: function (d) { return d < 1 ? Math.max(1, Math.round(d * 24)) + ' h' : (Math.round(d * 10) / 10) + ' d'; },
      medNone: 'no data', mapAria: 'Station map with median times and markers for the patterns found',
      markBypass: 'Spec bypass', markBack: 'Return', markBlock: 'Blocker', goCard: 'Go to card: ',
      cardsH: 'Patterns found',
      f_bypass: 'Spec bypass', f_back: 'Return to an earlier station', f_blocker: 'Long time in Blocked',
      fact_bypass: function (n, t) { return n + ' of ' + t + ' tasks reached Development without ever being in Spec.'; },
      fact_back: function (n, t) { return n + ' of ' + t + ' tasks moved to a station earlier than the one they were at.'; },
      fact_blocker: function (n, t, c) { return n + ' of ' + t + ' tasks spent more than ' + c.blockerDays + ' calendar days in Blocked.'; },
      fact_skip: function (n, t, c) { return n + ' of ' + t + ' tasks were never in status "' + c.x + '".'; },
      fact_cback: function (n, t, c) { return n + ' of ' + t + ' tasks went back from "' + c.x + '" to "' + c.y + '".'; },
      fact_stay: function (n, t, c) { return n + ' of ' + t + ' tasks spent more than ' + c.n + ' calendar days in status "' + c.x + '".'; },
      fact_times: function (n, t, c) { return n + ' of ' + t + ' tasks were in status "' + c.x + '" at least ' + c.n + ' times.'; },
      c_skip: function (c) { return 'Skipped status "' + c.x + '"'; },
      c_cback: function (c) { return 'Return from "' + c.x + '" to "' + c.y + '"'; },
      c_stay: function (c) { return 'More than ' + c.n + ' d in status "' + c.x + '"'; },
      c_times: function (c) { return 'Status "' + c.x + '" at least ' + c.n + ' times'; },
      keysLabel: 'Task keys (up to five):',
      caveat: 'Bugs and urgent fixes may go through without a spec, and that is fine.',
      none: function (n) { return 'No pattern found: fewer than ' + n + ' matching tasks.'; },
      noSpec: 'No status is mapped to the Spec station, so the "spec bypass" check is skipped: the team seems to have no spec stage. If it does, map a status above.',
      ruleLabel: 'Rule', st_proposed: 'proposed', st_editing: 'editing', st_approved: 'approved',
      edit: 'Edit', approve: 'Approve', cancel: 'Cancel', ruleField: 'Rule text', emptyRule: 'An empty rule cannot be approved.',
      rule_bypass: 'Do not move a task to Development until it has a spec. If you skip the spec on purpose (a bug or an urgent fix), say so in the task.',
      rule_back: function (pair) { return 'Before moving a task to the next station, check that the previous station\'s result is accepted' + (pair ? '. Tasks most often go back from ' + pair[0] + ' to ' + pair[1] + ': check that handoff first.' : '.'); },
      rule_blocker: function (c) { return 'If a task is blocked, write the reason and who can unblock it in the task the same day. If a blocker lasts more than ' + c.blockerDays + ' days, tell the team.'; },
      ruleCustomHint: 'For your own kind of pattern you write the rule.',
      appH: 'Approved rules', appNone: 'Nothing is approved yet.',
      fileH: 'Rules file for the agent', fileHow: 'Copy it into the AGENTS.md or CLAUDE.md of your project.',
      download: 'Download', copy: 'Copy', copied: 'Copied', copyFail: 'Could not copy, select the text and copy it by hand.',
      fileNeed: 'The buttons unlock once you approve at least one rule.',
      fileEvidence: 'The rules are approved, but there are no facts from data yet: task history is never stored. Load the history file and apply the mapping, and the rules file will be built.',
      f_head: 'Follow these team rules.', f_rule: 'Rule', f_fact: 'Fact', f_tasks: 'Tasks',
      f_foot: function (date, p) { return 'File made on ' + date + (p ? ' from transition history between ' + p.from + ' and ' + p.to : '') + '.'; },
      setH: 'Settings', setMin: 'Minimum tasks for a pattern', setDays: 'Days in Blocked after which it is a blocker',
      setDown: 'Download settings', setUp: 'Load settings', setReset: 'Reset everything',
      setOk: 'Settings loaded.', setBad: 'That settings file did not fit.', setConfirm: 'Delete the settings saved in this browser?', setResetDone: 'Settings reset.',
      setMemory: 'Settings are stored in this browser on this computer. Task history is never stored.',
      setNoMemory: 'The browser does not allow saving (maybe private mode): the page works but remembers nothing. You can download the settings as a file.',
      cH: 'Your own kind of pattern', cLead: 'Build a condition from four blocks. There is no free-text description: the name is made from the condition.',
      cKind: 'Block', k_skip: 'task was never in status X', k_back: 'task went back from X to Y', k_stay: 'task spent more than N days in status X', k_times: 'status X appears in a task at least N times',
      cX: 'Status X', cY: 'Status Y', cN: 'N', cAdd: 'Add pattern', cRemove: 'Remove pattern', cBad: 'Pick the statuses and a number above zero.', cSame: 'X and Y must differ.',
      lang: 'Language', skipLink: 'Skip to content'
    }
  };

  // ---------- состояние ----------
  var S = {
    lang: 'ru',
    thresholds: { minTasks: 3, blockerDays: 3 },
    mapping: {},   // status -> станция | '' (не показывать); запоминается
    rules: {},     // failureId -> {state, text, draft, snap}; snap = утверждённая версия, запоминается
    custom: [],    // {id, kind, x, y, n}; запоминается
    nextCustom: 1,
    data: null,    // {parsed, fictional, statuses, mapping, confirmed, failures}; НЕ запоминается
    storage: true
  };

  function t(key) {
    var v = I18N[S.lang][key], a = Array.prototype.slice.call(arguments, 1);
    return typeof v === 'function' ? v.apply(null, a) : v;
  }
  function tl(lang, key) {
    var v = I18N[lang][key], a = Array.prototype.slice.call(arguments, 2);
    return typeof v === 'function' ? v.apply(null, a) : v;
  }
  function $(id) { return document.getElementById(id); }
  function el(tag, text, cls, attrs) {
    var e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  function clear(node) { node.textContent = ''; return node; }

  // ---------- память браузера (всё в try: без неё страница работает) ----------
  function readStore() {
    try { return JSON.parse(window.localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { S.storage = false; return null; }
  }
  function settingsObject() {
    var rules = {};
    Object.keys(S.rules).forEach(function (id) { var sn = S.rules[id].snap; if (sn) rules[id] = { text: sn.text, lang: sn.lang, title: sn.title }; }); // факты и ключи задач не сохраняются: это данные команды
    return { app: 'playbook', version: 1, lang: S.lang, thresholds: S.thresholds, mapping: S.mapping, rules: rules, custom: S.custom, nextCustom: S.nextCustom };
  }
  function save() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(settingsObject())); }
    catch (e) { S.storage = false; renderSettingsNote(); }
  }
  function applySettings(o) {
    if (!o || typeof o !== 'object') return false;
    var th = o.thresholds || {};
    if (+th.minTasks >= 1) S.thresholds.minTasks = Math.floor(+th.minTasks);
    if (+th.blockerDays >= 0) S.thresholds.blockerDays = Math.floor(+th.blockerDays);
    if (o.mapping && typeof o.mapping === 'object') {
      S.mapping = {};
      Object.keys(o.mapping).forEach(function (k) { var v = o.mapping[k]; if (v === '' || v === P.BLOCKED || STATIONS.indexOf(v) !== -1) S.mapping[k] = v; });
    }
    if (Array.isArray(o.custom)) {
      S.custom = o.custom.filter(function (c) { return c && P.CUSTOM_KINDS.indexOf(c.kind) !== -1 && typeof c.id === 'string' && typeof c.x === 'string'; })
        .map(function (c) { return { id: c.id, kind: c.kind, x: c.x, y: typeof c.y === 'string' ? c.y : '', n: Math.max(1, Math.floor(+c.n || 1)) }; });
    }
    if (+o.nextCustom > 0) S.nextCustom = Math.floor(+o.nextCustom);
    if (o.rules && typeof o.rules === 'object') {
      S.rules = {};
      Object.keys(o.rules).forEach(function (id) {
        var r = o.rules[id];
        if (r && typeof r.text === 'string' && r.text.trim() && (r.lang === 'ru' || r.lang === 'en')) {
          S.rules[id] = { state: 'approved', text: r.text, draft: null, snap: { text: r.text, lang: r.lang, title: String(r.title || id), fact: '', keys: [], period: null } };
        }
      });
    }
    if (o.lang === 'ru' || o.lang === 'en') S.lang = o.lang;
    P.CONFIG.minTasks = S.thresholds.minTasks; P.CONFIG.blockerDays = S.thresholds.blockerDays;
    return true;
  }

  // ---------- вычисления ----------
  function currentMapping() { return S.data.mapping; }

  function failureDefs() {
    var defs = [{ id: 'bypass', kind: 'bypass' }, { id: 'back', kind: 'back' }, { id: 'blocker', kind: 'blocker' }];
    S.custom.forEach(function (c) { defs.push({ id: c.id, kind: 'custom', c: c }); });
    return defs;
  }
  function computeFailures() {
    var d = S.data, rows = d.parsed.rows, m = d.mapping;
    d.failures = failureDefs().map(function (f) {
      if (f.kind === 'bypass') f.res = P.findSpecBypass(rows, m);
      else if (f.kind === 'back') f.res = P.findReturn(rows, m);
      else if (f.kind === 'blocker') f.res = P.findBlocker(rows, m);
      else f.res = P.findCustom(rows, f.c);
      return f;
    });
    d.medians = P.stationMedians(rows, m);
    // Утверждённое правило из памяти хранит только текст. Факт и ключи берём из загруженной истории.
    d.failures.forEach(function (f) {
      var r = S.rules[f.id];
      if (r && r.snap && f.res.found && !(f.kind === 'bypass' && !f.res.specMapped)) {
        r.snap.fact = factOf(r.snap.lang, f); r.snap.keys = f.res.keys.slice(0, MAX_KEYS); r.snap.period = P.period(rows);
      }
    });
  }
  function titleOf(lang, f) { return f.kind === 'custom' ? tl(lang, 'c_' + (f.c.kind === 'back' ? 'cback' : f.c.kind), f.c) : tl(lang, 'f_' + f.kind); }
  function factOf(lang, f) {
    var r = f.res;
    if (f.kind === 'custom') return tl(lang, 'fact_' + (f.c.kind === 'back' ? 'cback' : f.c.kind), r.count, r.total, f.c);
    return tl(lang, 'fact_' + f.kind, r.count, r.total, S.thresholds);
  }
  function templateOf(f) {
    if (f.kind === 'bypass') return t('rule_bypass');
    if (f.kind === 'back') return t('rule_back', f.res.pair);
    if (f.kind === 'blocker') return t('rule_blocker', S.thresholds);
    return '';
  }
  function ruleOf(id) { return S.rules[id] || (S.rules[id] = { state: 'proposed', text: null, draft: null, snap: null }); }

  // ---------- рендер ----------
  function applyStatic() {
    document.documentElement.lang = S.lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach(function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    $('langRu').setAttribute('aria-pressed', S.lang === 'ru'); $('langEn').setAttribute('aria-pressed', S.lang === 'en');
    $('setMin').value = S.thresholds.minTasks; $('setDays').value = S.thresholds.blockerDays;
    renderSettingsNote();
  }
  function renderSettingsNote() { $('setNote').textContent = S.storage ? t('setMemory') : t('setNoMemory'); }

  function showProblem(kind) {
    S.data = null;
    $('result').hidden = true;
    var p = t('p_' + kind);
    $('problemTitle').textContent = p[0]; $('problemText').textContent = p[1];
    $('sampleHead').textContent = SAMPLE.split('\n').slice(0, 5).join('\n');
    $('problem').hidden = false;
    $('problem').setAttribute('data-kind', kind);
    renderAll();
  }

  function renderAll() {
    applyStatic();
    var d = S.data;
    if (d) {
      $('problem').hidden = true;
      $('result').hidden = false;
      renderRead(); renderMapping();
      var ok = d.confirmed;
      $('mapSection').hidden = !ok; $('cardsSection').hidden = !ok;
      if (ok) { computeFailures(); renderMap(); renderCards(); renderBuilder(); }
    } else {
      $('result').hidden = true;
      if ($('problem').getAttribute('data-kind')) { var p = t('p_' + $('problem').getAttribute('data-kind')); $('problemTitle').textContent = p[0]; $('problemText').textContent = p[1]; }
    }
    renderApproved(); renderFile();
  }

  function renderRead() {
    var d = S.data, parsed = d.parsed;
    $('fictional').hidden = !d.fictional;
    $('read').textContent = t('read', parsed.total, parsed.skipped.length);
    var list = clear($('skippedList'));
    parsed.skipped.slice(0, MAX_LISTED).forEach(function (s) { list.appendChild(el('li', t('line', s.line, t('reason_' + s.reason), s.text.slice(0, 120)))); });
    if (parsed.skipped.length > MAX_LISTED) list.appendChild(el('li', t('more', parsed.skipped.length - MAX_LISTED)));
    $('skippedSum').textContent = t('skipSum', parsed.skipped.length);
    $('skipped').hidden = !parsed.skipped.length;
  }

  function stationOption(value, label, selected) {
    var o = el('option', label); o.value = value; if (selected) o.selected = true; return o;
  }
  function renderMapping() {
    var d = S.data, box = clear($('mapRows'));
    $('mapLead').textContent = d.fictional ? t('mapSample') : (d.confirmed ? t('mapApplied') : t('mapLead'));
    $('mapApply').hidden = d.confirmed;
    d.statuses.forEach(function (s, i) {
      var cur = d.mapping[s.name], val = cur === null || cur === undefined ? '' : cur;
      var row = el('div', '', 'maprow');
      var id = 'st' + i;
      var lab = el('label', s.name, 'statusname', { 'for': id });
      lab.appendChild(el('span', ' · ' + t('countIn', s.count), 'note'));
      var sel = el('select', '', '', { id: id });
      sel.appendChild(stationOption('', t('hide'), val === ''));
      STATIONS.forEach(function (st) { sel.appendChild(stationOption(st, st, val === st)); });
      sel.appendChild(stationOption(P.BLOCKED, t('blockedOpt'), val === P.BLOCKED));
      sel.addEventListener('change', function () {
        d.mapping[s.name] = sel.value === '' ? null : sel.value;
        d.suggested[s.name] = false;
        if (d.persist) { S.mapping[s.name] = sel.value; save(); }
        if (d.confirmed) { var f = document.activeElement && document.activeElement.id; renderAll(); if (f) { var n = $(f); if (n) n.focus(); } }
        else renderMapping();
      });
      row.appendChild(lab); row.appendChild(sel);
      if (d.suggested[s.name]) row.appendChild(el('span', d.fromMemory[s.name] ? t('fromMemory') : t('suggested'), 'badge'));
      box.appendChild(row);
    });
  }

  function ruleHtmlId(id) { return 'card-' + id; }
  function focusIn(id, sel) { var n = document.querySelector('#' + ruleHtmlId(id) + ' ' + sel); if (n) n.focus(); }

  function renderCards() {
    var box = clear($('cards'));
    S.data.failures.forEach(function (f) { box.appendChild(buildCard(f)); });
  }
  function buildCard(f) {
    var r = f.res, card = el('article', '', 'card', { id: ruleHtmlId(f.id), tabindex: '-1' });
    card.appendChild(el('h3', titleOf(S.lang, f)));
    if (f.kind === 'bypass' && !r.specMapped) { card.appendChild(el('p', t('noSpec'))); card.classList.add('muted'); }
    else if (!r.found) { card.appendChild(el('p', t('none', S.thresholds.minTasks))); card.classList.add('muted'); }
    else {
      card.appendChild(el('p', factOf(S.lang, f), 'fact'));
      card.appendChild(el('p', t('keysLabel'), 'note'));
      var ul = el('ul', '', 'keys');
      r.keys.slice(0, MAX_KEYS).forEach(function (k) { ul.appendChild(el('li', k)); });
      if (r.keys.length > MAX_KEYS) ul.appendChild(el('li', t('more', r.keys.length - MAX_KEYS)));
      card.appendChild(ul);
      if (f.kind === 'bypass') card.appendChild(el('p', t('caveat'), 'note'));
      card.appendChild(buildRule(f));
    }
    if (f.kind === 'custom') {
      var rm = el('button', t('cRemove'), 'ghost small', { type: 'button' });
      rm.addEventListener('click', function () {
        S.custom = S.custom.filter(function (c) { return c.id !== f.id; });
        delete S.rules[f.id]; save(); renderAll();
      });
      card.appendChild(rm);
    }
    return card;
  }

  // Правило: «предложено» → «редактируется» → «утверждено»
  function buildRule(f) {
    var rule = ruleOf(f.id);
    if (f.kind === 'custom' && rule.state === 'proposed' && rule.text === null && !rule.snap) { rule.state = 'editing'; rule.draft = ''; }
    var box = el('div', '', 'rule');
    box.appendChild(el('span', t('st_' + rule.state), 'badge st-' + rule.state));
    var shown = rule.state === 'approved' ? rule.snap.text : (rule.text === null ? templateOf(f) : rule.text);
    if (rule.state === 'editing') {
      var tid = 'rt-' + f.id;
      box.appendChild(el('label', t('ruleField'), 'note', { 'for': tid }));
      var ta = el('textarea', '', '', { id: tid, rows: '4' });
      ta.value = rule.draft;
      var err = el('p', t('emptyRule'), 'err', { role: 'alert' }); err.hidden = !!rule.draft.trim();
      var ok = el('button', t('approve'), 'rule-approve', { type: 'button' }); ok.disabled = !rule.draft.trim();
      ta.addEventListener('input', function () { rule.draft = ta.value; ok.disabled = !ta.value.trim(); err.hidden = !!ta.value.trim(); });
      ok.addEventListener('click', function () { approveRule(f, rule); });
      var cancel = el('button', t('cancel'), 'ghost rule-cancel', { type: 'button' });
      cancel.addEventListener('click', function () { rule.state = rule.snap ? 'approved' : 'proposed'; rule.draft = null; renderRules(f.id, '.rule-edit'); });
      box.appendChild(ta); box.appendChild(err);
      var row = el('div', '', 'actions'); row.appendChild(ok); row.appendChild(cancel); box.appendChild(row);
    } else {
      box.appendChild(el('p', shown, 'ruletext'));
      var row2 = el('div', '', 'actions');
      var ed = el('button', t('edit'), 'ghost rule-edit', { type: 'button' });
      ed.addEventListener('click', function () { rule.state = 'editing'; rule.draft = shown; renderRules(f.id, 'textarea'); });
      row2.appendChild(ed);
      if (rule.state === 'proposed') {
        var ap = el('button', t('approve'), 'rule-approve', { type: 'button' });
        ap.addEventListener('click', function () { rule.draft = shown; approveRule(f, rule); });
        row2.appendChild(ap);
      }
      box.appendChild(row2);
    }
    return box;
  }
  function approveRule(f, rule) {
    var text = (rule.draft || '').trim();
    if (!text) return;
    rule.text = text;
    rule.snap = { text: text, lang: S.lang, title: titleOf(S.lang, f), fact: factOf(S.lang, f), keys: f.res.keys.slice(0, MAX_KEYS), period: P.period(S.data.parsed.rows) };
    rule.state = 'approved'; rule.draft = null;
    save(); renderRules(f.id, '.rule-edit');
  }
  function renderRules(id, focusSel) {
    var card = $(ruleHtmlId(id)), f = S.data.failures.filter(function (x) { return x.id === id; })[0];
    if (card && f) card.replaceWith(buildCard(f));
    renderApproved(); renderFile();
    if (focusSel) focusIn(id, focusSel);
  }

  function approvedList() {
    var order = ['bypass', 'back', 'blocker'].concat(S.custom.map(function (c) { return c.id; }));
    Object.keys(S.rules).forEach(function (id) { if (order.indexOf(id) === -1) order.push(id); });
    return order.filter(function (id) { return S.rules[id] && S.rules[id].snap; }).map(function (id) { return S.rules[id].snap; });
  }
  function renderApproved() {
    var list = approvedList(), box = clear($('approved'));
    if (!list.length) { box.appendChild(el('p', t('appNone'), 'note')); return; }
    var ol = el('ol', '', 'approvedlist');
    list.forEach(function (s) { var li = el('li'); li.appendChild(el('strong', s.title)); li.appendChild(el('span', ' ' + s.text)); ol.appendChild(li); });
    box.appendChild(ol);
  }

  // Итоговый Markdown: только утверждённые правила, факты и ключи задач, дата и период в конце.
  function buildMarkdown() {
    var list = approvedList().filter(function (s) { return s.fact; });
    if (!list.length) return '';
    var lang = list[0].lang, out = [tl(lang, 'f_head'), ''], lo = null, hi = null;
    list.forEach(function (s, i) {
      out.push('## ' + (i + 1) + '. ' + s.title);
      out.push(tl(s.lang, 'f_rule') + ': ' + s.text);
      out.push(tl(s.lang, 'f_fact') + ': ' + s.fact);
      out.push(tl(s.lang, 'f_tasks') + ': ' + s.keys.join(', '));
      out.push('');
      if (s.period) { if (lo === null || s.period.from < lo) lo = s.period.from; if (hi === null || s.period.to > hi) hi = s.period.to; }
    });
    out.push(tl(lang, 'f_foot', new Date().toISOString().slice(0, 10), lo ? { from: lo, to: hi } : null));
    return out.join('\n') + '\n';
  }
  function renderFile() {
    var md = buildMarkdown(), has = !!md;
    $('filePreview').textContent = has ? md : '';
    $('filePreview').hidden = !has;
    var any = approvedList().length > 0;
    $('fileNeed').hidden = has;
    $('fileNeed').textContent = t(any ? 'fileEvidence' : 'fileNeed');
    $('fileDown').disabled = !has; $('fileCopy').disabled = !has;
    $('fileDown').setAttribute('aria-describedby', has ? '' : 'fileNeed'); $('fileCopy').setAttribute('aria-describedby', has ? '' : 'fileNeed');
  }

  // ---------- карта ----------
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    var n = document.createElementNS(SVGNS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text) n.textContent = text;
    return n;
  }
  function goToCard(id) {
    var c = $(ruleHtmlId(id));
    if (!c) return;
    c.scrollIntoView({ block: 'center' });
    c.focus({ preventScroll: true });
    c.classList.add('flash');
    setTimeout(function () { c.classList.remove('flash'); }, 2000);
  }
  function marker(g, id, label, draw) {
    var m = svg('g', { 'class': 'marker', tabindex: '0', role: 'button', 'aria-label': t('goCard') + label });
    m.appendChild(svg('title', {}, label));
    draw(m);
    m.addEventListener('click', function () { goToCard(id); });
    m.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goToCard(id); } });
    g.appendChild(m);
  }
  function renderMap() {
    var d = S.data, host = clear($('metro')), w = host.clientWidth || $('metro').parentNode.clientWidth || 700;
    var horizontal = w >= 560, n = STATIONS.length, pos = {}, W, H;
    if (horizontal) { W = 760; H = 260; STATIONS.forEach(function (s, i) { pos[s] = { x: 60 + i * (W - 120) / (n - 1), y: 120 }; }); }
    else { W = 340; H = 60 + (n - 1) * 70 + 40; STATIONS.forEach(function (s, i) { pos[s] = { x: 150, y: 40 + i * 70 }; }); }
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'group', 'aria-label': t('mapAria'), 'class': 'metrosvg' });
    var a = pos[STATIONS[0]], b = pos[STATIONS[n - 1]];
    s.appendChild(svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, 'class': 'track' }));
    STATIONS.forEach(function (st) {
      var p = pos[st], med = d.medians[st];
      s.appendChild(svg('circle', { cx: p.x, cy: p.y, r: 11, 'class': 'station' }));
      var txt = med ? t('medDays', med.days) : '—';
      if (horizontal) {
        s.appendChild(svg('text', { x: p.x, y: p.y + 34, 'text-anchor': 'middle', 'class': 'stname' }, st));
        s.appendChild(svg('text', { x: p.x, y: p.y + 54, 'text-anchor': 'middle', 'class': 'stmed' }, txt));
      } else {
        s.appendChild(svg('text', { x: p.x - 24, y: p.y - 2, 'text-anchor': 'end', 'class': 'stname' }, st));
        s.appendChild(svg('text', { x: p.x - 24, y: p.y + 17, 'text-anchor': 'end', 'class': 'stmed' }, txt));
      }
      var tt = svg('title', {}, st + ': ' + (med ? txt + ' (' + med.tasks + ')' : t('medNone'))); s.appendChild(tt);
    });
    var found = {};
    d.failures.forEach(function (f) { if (f.res.found && (f.kind !== 'bypass' || f.res.specMapped)) found[f.id] = f; });
    var layer = svg('g', {});
    if (found.bypass) {
      var from = pos.Request, to = pos.Development, lab = t('markBypass');
      marker(layer, 'bypass', lab, function (m) {
        var path = horizontal ? 'M' + from.x + ',' + (from.y - 12) + ' C' + from.x + ',' + (from.y - 80) + ' ' + to.x + ',' + (from.y - 80) + ' ' + to.x + ',' + (to.y - 12)
          : 'M' + (from.x + 12) + ',' + from.y + ' C' + (from.x + 110) + ',' + from.y + ' ' + (to.x + 110) + ',' + to.y + ' ' + (to.x + 12) + ',' + to.y;
        m.appendChild(svg('path', { d: path, 'class': 'hit bypass' }));
        m.appendChild(svg('path', { d: path, 'class': 'arc bypass' }));
        var tx = horizontal ? (from.x + to.x) / 2 : from.x + 90, ty = horizontal ? from.y - 70 : (from.y + to.y) / 2;
        m.appendChild(svg('text', { x: horizontal ? tx : from.x + 96, y: ty, 'text-anchor': horizontal ? 'middle' : 'start', 'class': 'mlabel' }, lab));
      });
    }
    if (found.back) {
      var pr = found.back.res.pair || ['QA', 'Development'], f1 = pos[pr[0]], t1 = pos[pr[1]], lab2 = t('markBack');
      marker(layer, 'back', lab2, function (m) {
        var path = horizontal ? 'M' + f1.x + ',' + (f1.y + 66) + ' C' + f1.x + ',' + (f1.y + 120) + ' ' + t1.x + ',' + (f1.y + 120) + ' ' + t1.x + ',' + (t1.y + 66)
          : 'M' + (f1.x + 12) + ',' + f1.y + ' C' + (f1.x + 190) + ',' + f1.y + ' ' + (t1.x + 190) + ',' + t1.y + ' ' + (t1.x + 14) + ',' + t1.y;
        m.appendChild(svg('path', { d: path, 'class': 'hit back' }));
        m.appendChild(svg('path', { d: path, 'class': 'arc back', 'marker-end': 'url(#arrow)' }));
        var tx = horizontal ? (f1.x + t1.x) / 2 : f1.x + 150, ty = horizontal ? f1.y + 128 : (f1.y + t1.y) / 2;
        m.appendChild(svg('text', { x: tx, y: ty, 'text-anchor': 'middle', 'class': 'mlabel' }, lab2));
      });
    }
    if (found.blocker) {
      var at = pos[found.blocker.res.at || 'Development'], lab3 = t('markBlock');
      marker(layer, 'blocker', lab3, function (m) {
        var cx = horizontal ? at.x + 26 : at.x + 40, cy = horizontal ? at.y - 30 : at.y;
        m.appendChild(svg('circle', { cx: cx, cy: cy, r: 16, 'class': 'hit blocker' }));
        m.appendChild(svg('circle', { cx: cx, cy: cy, r: 13, 'class': 'block' }));
        m.appendChild(svg('rect', { x: cx - 8, y: cy - 2.5, width: 16, height: 5, rx: 1, fill: '#fff' }));
        if (!horizontal) m.appendChild(svg('text', { x: cx - 16, y: cy - 22, 'class': 'mlabel' }, lab3));
      });
    }
    var defs = svg('defs', {}); var mk = svg('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: '8', refY: '5', markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse' });
    mk.appendChild(svg('path', { d: 'M0,0 L10,5 L0,10 z', 'class': 'arrowhead' })); defs.appendChild(mk); s.insertBefore(defs, s.firstChild);
    s.appendChild(layer);
    host.appendChild(s);
    $('mapTitle').textContent = t('mapTitle'); $('mapSub').textContent = t('mapSub');
  }

  // ---------- конструктор своих сбоев ----------
  function renderBuilder() {
    var d = S.data, kindSel = $('cKind'), keep = kindSel.value || 'skip';
    clear(kindSel);
    P.CUSTOM_KINDS.forEach(function (k) { var o = el('option', t('k_' + k)); o.value = k; if (k === keep) o.selected = true; kindSel.appendChild(o); });
    [$('cX'), $('cY')].forEach(function (sel) {
      var cur = sel.value; clear(sel);
      d.statuses.forEach(function (s) { var o = el('option', s.name); o.value = s.name; if (s.name === cur) o.selected = true; sel.appendChild(o); });
    });
    syncBuilder();
    $('cMsg').textContent = '';
  }
  function syncBuilder() {
    var k = $('cKind').value;
    $('cYWrap').hidden = k !== 'back'; $('cNWrap').hidden = !(k === 'stay' || k === 'times');
  }

  // ---------- действия ----------
  function loadText(text, fictional) {
    var parsed = P.parseTransitions(text);
    if (parsed.error) return showProblem(parsed.error);
    var statuses = P.statusList(parsed.rows), mapping = {}, suggested = {}, fromMemory = {};
    if (fictional) statuses.forEach(function (s) { mapping[s.name] = P.SAMPLE_STATIONS[s.name] === undefined ? null : P.SAMPLE_STATIONS[s.name]; });
    else statuses.forEach(function (s) {
      if (Object.prototype.hasOwnProperty.call(S.mapping, s.name)) { mapping[s.name] = S.mapping[s.name] === '' ? null : S.mapping[s.name]; fromMemory[s.name] = true; }
      else mapping[s.name] = P.guessStation(s.name);
      suggested[s.name] = true;
    });
    S.data = { parsed: parsed, fictional: fictional, statuses: statuses, mapping: mapping, suggested: suggested, fromMemory: fromMemory, confirmed: !!fictional, persist: !fictional, failures: [], medians: {} };
    $('problem').hidden = true;
    renderAll();
    $('result').scrollIntoView({ block: 'start' });
  }
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function setLang(l) { S.lang = l; save(); renderAll(); }
  function applyThresholds() {
    var m = Math.floor(+$('setMin').value), dd = Math.floor(+$('setDays').value);
    if (!(m >= 1)) m = S.thresholds.minTasks; if (!(dd >= 0)) dd = S.thresholds.blockerDays;
    S.thresholds.minTasks = m; S.thresholds.blockerDays = dd;
    P.CONFIG.minTasks = m; P.CONFIG.blockerDays = dd;
    save(); renderAll();
  }

  function init() {
    var saved = readStore();
    S.lang = (navigator.language || 'en').toLowerCase().indexOf('ru') === 0 ? 'ru' : 'en';
    if (saved) applySettings(saved);
    // обёртка: даже если память недоступна, страница работает
    $('try').addEventListener('click', function () { loadText(SAMPLE, true); });
    $('file').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var reader = new FileReader();
      reader.onload = function () { loadText(String(reader.result), false); };
      reader.onerror = function () { showProblem('read'); };
      reader.readAsText(f, 'utf-8'); e.target.value = '';
    });
    $('pick').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } });
    $('sample').addEventListener('click', function () { download('playbook-sample.csv', SAMPLE, 'text/csv'); });
    $('mapApply').addEventListener('click', function () {
      var d = S.data; d.confirmed = true;
      d.statuses.forEach(function (s) { d.suggested[s.name] = false; S.mapping[s.name] = d.mapping[s.name] === null ? '' : d.mapping[s.name]; });
      save(); renderAll(); $('cardsSection').scrollIntoView({ block: 'start' });
    });
    $('langRu').addEventListener('click', function () { setLang('ru'); });
    $('langEn').addEventListener('click', function () { setLang('en'); });
    $('setMin').addEventListener('change', applyThresholds); $('setDays').addEventListener('change', applyThresholds);
    $('setDown').addEventListener('click', function () { download('playbook-settings.json', JSON.stringify(settingsObject(), null, 2), 'application/json'); });
    $('setFile').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var ok = false;
        try { var o = JSON.parse(String(reader.result)); if (o && o.app === 'playbook') ok = applySettings(o); } catch (err) { ok = false; }
        $('setMsg').textContent = t(ok ? 'setOk' : 'setBad');
        if (ok) { save(); renderAll(); }
      };
      reader.onerror = function () { $('setMsg').textContent = t('setBad'); };
      reader.readAsText(f, 'utf-8'); e.target.value = '';
    });
    $('setUpPick').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('setFile').click(); } });
    $('setReset').addEventListener('click', function () {
      if (!window.confirm(t('setConfirm'))) return;
      try { window.localStorage.removeItem(STORE_KEY); } catch (e) { /* без памяти нечего удалять */ }
      S.thresholds = { minTasks: 3, blockerDays: 3 }; P.CONFIG.minTasks = 3; P.CONFIG.blockerDays = 3;
      S.mapping = {}; S.rules = {}; S.custom = []; S.nextCustom = 1;
      $('setMsg').textContent = t('setResetDone'); renderAll();
    });
    $('cKind').addEventListener('change', syncBuilder);
    $('cAdd').addEventListener('click', function () {
      var k = $('cKind').value, x = $('cX').value, y = $('cY').value, n = Math.floor(+$('cN').value);
      var needN = k === 'stay' || k === 'times';
      if (!x || (k === 'back' && !y) || (needN && !(n >= 1))) { $('cMsg').textContent = t('cBad'); return; }
      if (k === 'back' && x === y) { $('cMsg').textContent = t('cSame'); return; }
      var c = { id: 'c' + S.nextCustom++, kind: k, x: x, y: k === 'back' ? y : '', n: needN ? n : 1 };
      S.custom.push(c); save(); renderAll();
      $('cMsg').textContent = '';
      var fresh = $(ruleHtmlId(c.id)); if (fresh) { fresh.scrollIntoView({ block: 'center' }); focusIn(c.id, 'textarea'); }
    });
    $('fileDown').addEventListener('click', function () { var md = buildMarkdown(); if (md) download('AGENTS.md', md, 'text/markdown'); });
    $('fileCopy').addEventListener('click', function () {
      var md = buildMarkdown(); if (!md) return;
      function done(ok) { $('copyMsg').textContent = t(ok ? 'copied' : 'copyFail'); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(md).then(function () { done(true); }, function () { done(false); });
      else { var ta = document.createElement('textarea'); ta.value = md; document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } ta.remove(); done(ok); }
    });
    var timer = null, lastW = window.innerWidth;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (S.data && S.data.confirmed) renderMap(); lastW = window.innerWidth; }, 120);
    });
    P.CONFIG.minTasks = S.thresholds.minTasks; P.CONFIG.blockerDays = S.thresholds.blockerDays;
    renderAll();
  }
  init();
})();
