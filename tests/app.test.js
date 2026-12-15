/*
 * Интеграционные тесты приложения «Сюжетный граф» (index.html) в DOM-шиме.
 * Запуск: node tests/app.test.js
 */
'use strict';

var assert = require('assert');
var path = require('path');
var dom = require('./dom-sim.js');

var passed = 0;
var failed = 0;

function tick() {
  // Даём выполниться отложенным колбэкам (setTimeout, rAF).
  var args = arguments;
  return new Promise(function (resolve) {
    setTimeout(function () { resolve.apply(null, args); }, 10);
  });
}

function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(function () {
      passed += 1;
      console.log('  ✓ ' + name);
    })
    .catch(function (err) {
      failed += 1;
      console.log('  ✗ ' + name);
      console.log('    ' + (err && err.stack ? err.stack.split('\n').slice(0, 6).join('\n    ') : err));
    });
}

function boot(hash, storage) {
  return dom.loadPage(path.join(__dirname, '..', 'index.html'), { hash: hash, localStorage: storage });
}

function click(page, el) {
  assert.ok(el, 'элемент для клика не найден');
  el.dispatchEvent(page.createEvent('click'));
}

function modalSave(page) {
  var root = page.document.getElementById('sg-modal-root');
  var btn = root.querySelector('[data-modal-save]');
  assert.ok(btn, 'кнопка сохранения в модальном окне не найдена');
  btn.click();
  return root;
}

function modalCancel(page) {
  var root = page.document.getElementById('sg-modal-root');
  var btn = root.querySelector('[data-modal-cancel]') || root.querySelector('[data-modal-close]');
  assert.ok(btn, 'кнопка отмены не найдена');
  btn.click();
}

function setModalField(page, selector, value) {
  var root = page.document.getElementById('sg-modal-root');
  var el = root.querySelector(selector);
  assert.ok(el, 'поле ' + selector + ' не найдено');
  el.value = value;
  return el;
}

async function run() {
  console.log('\nЗагрузка приложения');

  var page, app, doc;

  await test('index.html загружается, приложение инициализируется без ошибок', async function () {
    page = boot();
    doc = page.document;
    app = page.window.SG && page.window.SG.app;
    assert.ok(app, 'SG.app не создан');
    assert.strictEqual(app.stories.length, 4);
    assert.strictEqual(app.selectedIndex, 0);
    assert.strictEqual(app.graph.meta.id, 'harry-potter');
    assert.strictEqual(app.graph.nodes.length, 15);
    assert.strictEqual(app.graph.edges.length, 16);
  });

  await test('в DOM отрисованы все вершины и дуги графа', async function () {
    var nodes = doc.querySelectorAll('.sg-node');
    var edges = doc.querySelectorAll('.sg-edge');
    assert.strictEqual(nodes.length, 15);
    assert.strictEqual(edges.length, 16);
    assert.strictEqual(doc.querySelectorAll('.sg-edge-label').length, 16);
  });

  await test('сайдбар: список из 4 историй, активна первая', async function () {
    var items = doc.querySelectorAll('.sg-story-btn');
    assert.strictEqual(items.length, 4);
    var active = doc.querySelector('.sg-story-item.is-active');
    assert.ok(active);
    assert.ok(active.textContent.indexOf('Гарри Поттер') !== -1);
  });

  await test('панель сведений: показана информация об истории и статистика', async function () {
    var panel = doc.getElementById('side-panel');
    var text = panel.textContent;
    assert.ok(text.indexOf('Гарри Поттер и философский камень') !== -1);
    assert.ok(text.indexOf('сцен (вершин)') !== -1);
    assert.ok(text.indexOf('связей (дуг)') !== -1);
    assert.ok(text.indexOf('Пархоменко') === -1); // автор проекта — в подвале, не в панели
  });

  await test('подвал содержит разработчика: Пархоменко Антон, ИИТО, 2 курс', async function () {
    var footer = doc.querySelector('.sg-footer-author');
    assert.ok(footer);
    assert.ok(footer.textContent.indexOf('Пархоменко Антон') !== -1);
    assert.ok(footer.textContent.indexOf('ИИТО') !== -1);
    assert.ok(footer.textContent.indexOf('2 курс') !== -1);
    var main = doc.querySelector('.sg-footer-main');
    assert.ok(main.textContent.indexOf('Дискретные модели в информатике') !== -1);
  });

  console.log('\nВыбор истории и сцен');

  await test('переключение истории по клику в сайдбаре', async function () {
    var items = doc.querySelectorAll('.sg-story-btn');
    click(page, items[1]); // Гамлет
    assert.strictEqual(app.selectedIndex, 1);
    assert.strictEqual(app.graph.meta.id, 'hamlet');
    assert.strictEqual(app.graph.nodes.length, 13);
    assert.strictEqual(doc.querySelectorAll('.sg-node').length, 13);
    var panel = doc.getElementById('side-panel').textContent;
    assert.ok(panel.indexOf('Гамлет') !== -1);
  });

  await test('hash #story=three-pigs открывает нужную историю', async function () {
    var p2 = boot('#story=three-pigs');
    assert.strictEqual(p2.window.SG.app.graph.meta.id, 'three-pigs');
    assert.strictEqual(p2.document.querySelectorAll('.sg-node').length, 10);
    assert.strictEqual(p2.window.SG.app.graph.edges.length, 12);
  });

  await test('клик по вершине показывает сведения о сцене', async function () {
    app.selectStory(0, true);
    var nodeEl = doc.querySelector('.sg-node[data-node-id="v13"]');
    assert.ok(nodeEl, 'вершина v13 не найдена');
    nodeEl.dispatchEvent(page.createEvent('pointerdown', { button: 0, pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 100 }));
    nodeEl.dispatchEvent(page.createEvent('pointerup', { button: 0, pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 100 }));
    var text = doc.getElementById('side-panel').textContent;
    assert.ok(text.indexOf('Схватка с Квирреллом') !== -1, 'заголовок сцены');
    assert.ok(text.indexOf('Кульминация') !== -1, 'тип сцены');
    assert.ok(text.indexOf('deg⁻') !== -1 && text.indexOf('deg⁺') !== -1);
    var sel = doc.querySelector('.sg-node.is-selected');
    assert.ok(sel && sel.getAttribute('data-node-id') === 'v13');
  });

  await test('клик по дуге показывает сведения о связи', async function () {
    var hit = doc.querySelector('.sg-edge-hit[data-edge-key="v1->v2"]');
    assert.ok(hit, 'дуга v1->v2 не найдена');
    hit.dispatchEvent(page.createEvent('pointerdown', { button: 0, pointerType: 'mouse', pointerId: 2, clientX: 200, clientY: 100 }));
    hit.dispatchEvent(page.createEvent('pointerup', { button: 0, pointerType: 'mouse', pointerId: 2, clientX: 200, clientY: 100 }));
    var text = doc.getElementById('side-panel').textContent;
    assert.ok(text.indexOf('Связь (дуга)') !== -1);
    assert.ok(text.indexOf('Причина → следствие') !== -1);
    assert.ok(text.indexOf('Письмо из Хогвартса') !== -1);
    assert.ok(text.indexOf('Диагон-аллея') !== -1);
  });

  await test('клик по фону возвращает панель к сведениям об истории', async function () {
    var svg = doc.querySelector('.sg-svg');
    svg.dispatchEvent(page.createEvent('pointerdown', { button: 0, pointerType: 'mouse', pointerId: 3, clientX: 5, clientY: 5 }));
    svg.dispatchEvent(page.createEvent('pointerup', { button: 0, pointerType: 'mouse', pointerId: 3, clientX: 5, clientY: 5 }));
    var text = doc.getElementById('side-panel').textContent;
    assert.ok(text.indexOf('Сюжетный граф истории') !== -1);
    assert.strictEqual(doc.querySelectorAll('.sg-node.is-selected').length, 0);
  });

  console.log('\nВкладка «Анализ графа»');

  await test('вкладка «Анализ графа» отображается и содержит разделы', async function () {
    var tab = doc.querySelector('.sg-tab[data-tab="analysis"]');
    click(page, tab);
    var panel = doc.getElementById('side-panel');
    var text = panel.textContent;
    ['Сводные характеристики', 'Степени вершин', 'Циклы', 'Топологическая сортировка', 'Связность', 'Матрица смежности', 'Характеристический многочлен', 'Проверка структуры графа'].forEach(function (heading) {
      assert.ok(text.indexOf(heading) !== -1, 'нет раздела: ' + heading);
    });
    assert.ok(tab.classList.contains('is-active'));
  });

  await test('анализ Гарри Поттера: циклы, матрица 15×15, многочлен, не DAG', async function () {
    app.selectStory(0, true);
    app.tab = 'analysis';
    app._renderTabs();
    app._renderPanel();
    var a = app.analysis;
    assert.strictEqual(a.nodeCount, 15);
    assert.strictEqual(a.edgeCount, 16);
    assert.strictEqual(a.hasCycle, true);
    assert.strictEqual(a.isDAG, false);
    assert.ok(a.cycles.length >= 1);
    assert.strictEqual(a.adjacencyMatrix.length, 15);
    assert.ok(Array.isArray(a.characteristicPolynomial));
    assert.strictEqual(a.characteristicPolynomial.length, 16);
    assert.strictEqual(a.characteristicPolynomial[0], 1);
    var polyText = doc.getElementById('side-panel').textContent;
    assert.ok(polyText.indexOf('χ(λ) =') !== -1);
    var matrixTables = doc.querySelectorAll('.sg-matrix');
    assert.ok(matrixTables.length >= 1);
    assert.strictEqual(doc.querySelectorAll('.sg-cycle-item').length, a.cycles.length);
  });

  await test('подсветка цикла по клику включает is-dim у остальных вершин', async function () {
    app.tab = 'analysis';
    app._renderTabs();
    app._renderPanel();
    var link = doc.querySelector('[data-action="highlight-cycle"]');
    assert.ok(link, 'ссылка на цикл не найдена');
    click(page, link);
    assert.ok(app.highlightCycle && app.highlightCycle.length >= 2);
    var hot = doc.querySelectorAll('.sg-node.is-hot');
    var dim = doc.querySelectorAll('.sg-node.is-dim');
    assert.strictEqual(hot.length, app.highlightCycle.length);
    assert.ok(dim.length > 0);
    var hotEdges = doc.querySelectorAll('.sg-edge.is-hot');
    assert.strictEqual(hotEdges.length, app.highlightCycle.length);
  });

  await test('клик по строке таблицы степеней выбирает вершину', async function () {
    var row = doc.querySelector('.sg-row-click');
    assert.ok(row);
    click(page, row);
    assert.ok(app.scene.selection && app.scene.selection.type === 'node');
    assert.ok(doc.querySelector('.sg-node.is-selected'));
  });

  console.log('\nРедактирование: сцены и связи');

  await test('добавление сцены через диалог', async function () {
    app.tab = 'info';
    app.scene.selectNode(null);
    app._renderTabs();
    app._renderPanel();
    var before = app.graph.nodes.length;
    var addBtn = doc.querySelector('[data-action="add-node"]');
    assert.ok(addBtn);
    click(page, addBtn);
    var root = doc.getElementById('sg-modal-root');
    assert.ok(root.querySelector('.sg-modal'), 'модальное окно не открылось');
    setModalField(page, '[name=title]', 'Эпилог: 19 лет спустя');
    var radios = root.querySelectorAll('input[name="sg-node-type"]');
    var epilogue = radios.filter(function (r) { return r.value === 'epilogue'; })[0];
    epilogue.checked = true;
    setModalField(page, '[name=chapter]', 'Эпилог');
    setModalField(page, '[name=characters]', 'Гарри, Джинни, Альбус');
    setModalField(page, '[name=summary]', 'Герои провожают детей на Хогвартс-экспресс.');
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.nodes.length, before + 1);
    var added = app.graph.nodes[app.graph.nodes.length - 1];
    assert.strictEqual(added.title, 'Эпилог: 19 лет спустя');
    assert.strictEqual(added.type, 'epilogue');
    // Массив создан в другом realm (vm), поэтому сравниваем через Array.from.
    assert.deepStrictEqual(Array.from(added.characters), ['Гарри', 'Джинни', 'Альбус']);
    assert.strictEqual(doc.querySelectorAll('.sg-node').length, before + 1);
  });

  await test('добавление сцены без названия отклоняется с сообщением об ошибке', async function () {
    app.tab = 'info';
    app.scene.selectNode(null);
    app._renderTabs();
    app._renderPanel();
    var before = app.graph.nodes.length;
    click(page, doc.querySelector('[data-action="add-node"]'));
    var root = doc.getElementById('sg-modal-root');
    setModalField(page, '[name=title]', '   ');
    modalSave(page);
    var err = root.querySelector('.sg-modal-error');
    assert.ok(err && !err.hidden, 'ошибка не показана');
    assert.ok(err.textContent.indexOf('название') !== -1);
    assert.strictEqual(app.graph.nodes.length, before);
    modalCancel(page);
  });

  await test('добавление связи (с автопривязкой к выбранной сцене) и проверка анализа', async function () {
    var before = app.graph.edges.length;
    var lastNode = app.graph.nodes[app.graph.nodes.length - 1];
    app.scene.selectNode(lastNode.id);
    app._renderPanel();
    var btn = doc.querySelector('[data-action="add-edge-from"]');
    assert.ok(btn);
    click(page, btn);
    var root = doc.getElementById('sg-modal-root');
    var fromSel = root.querySelector('[name=from]');
    assert.strictEqual(fromSel.getAttribute('disabled') !== null, true, 'поле «откуда» должно быть заблокировано');
    var toSel = root.querySelector('[name=to]');
    toSel.value = 'v14';
    var kinds = root.querySelectorAll('input[name="sg-edge-kind"]');
    kinds.filter(function (r) { return r.value === 'cause'; })[0].checked = true;
    setModalField(page, '[name=label]', 'после победы');
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.edges.length, before + 1);
    assert.ok(app.graph.hasEdge(lastNode.id, 'v14'));
    // появился новый цикл: v14 → v15 → v1 … → новый узел → v14
    assert.ok(app.graph.hasEdge('v15', 'v1'));
  });

  await test('дубликат связи отклоняется с сообщением', async function () {
    var before = app.graph.edges.length;
    app.scene.selectNode('v1');
    app._renderPanel();
    click(page, doc.querySelector('[data-action="add-edge-from"]'));
    var root = doc.getElementById('sg-modal-root');
    root.querySelector('[name=to]').value = 'v2'; // уже есть v1->v2
    modalSave(page);
    var err = root.querySelector('.sg-modal-error');
    assert.ok(err && !err.hidden);
    assert.ok(err.textContent.indexOf('уже существует') !== -1);
    assert.strictEqual(app.graph.edges.length, before);
    modalCancel(page);
  });

  await test('редактирование сцены меняет название на графе', async function () {
    app.scene.selectNode('v2');
    app._renderPanel();
    click(page, doc.querySelector('[data-action="edit-node"]'));
    setModalField(page, '[name=title]', 'Диагон-аллея (изменено)');
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.node('v2').title, 'Диагон-аллея (изменено)');
  });

  await test('редактирование связи меняет подпись и вид', async function () {
    app.scene.selectNode('v1');
    app._renderPanel();
    var edgeBtn = doc.querySelector('[data-action="edit-edge"][data-edge="v1->v2"]');
    assert.ok(edgeBtn, 'кнопка редактирования связи не найдена');
    click(page, edgeBtn);
    var root = doc.getElementById('sg-modal-root');
    setModalField(page, '[name=label]', 'новая подпись');
    root.querySelectorAll('input[name="sg-edge-kind"]').filter(function (r) { return r.value === 'parallel'; })[0].checked = true;
    modalSave(page);
    await tick();
    var e = app.graph.getEdge('v1', 'v2');
    assert.strictEqual(e.label, 'новая подпись');
    assert.strictEqual(e.kind, 'parallel');
  });

  await test('удаление связи через подтверждение', async function () {
    var before = app.graph.edges.length;
    app.scene.selectNode('v1');
    app._renderPanel();
    click(page, doc.querySelector('[data-action="delete-edge"][data-edge="v1->v2"]'));
    var root = doc.getElementById('sg-modal-root');
    assert.ok(root.textContent.indexOf('Удалить связь?') !== -1);
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.edges.length, before - 1);
    assert.strictEqual(app.graph.hasEdge('v1', 'v2'), false);
  });

  await test('удаление сцены удаляет её и инцидентные дуги', async function () {
    var nodesBefore = app.graph.nodes.length;
    var edgesBefore = app.graph.edges.length;
    var degV2 = app.graph.degree('v2');
    app.scene.selectNode('v2');
    app._renderPanel();
    click(page, doc.querySelector('[data-action="delete-node"]'));
    var root = doc.getElementById('sg-modal-root');
    assert.ok(root.textContent.indexOf('Удалить сцену?') !== -1);
    assert.ok(root.textContent.indexOf('связ') !== -1);
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.nodes.length, nodesBefore - 1);
    assert.strictEqual(app.graph.edges.length, edgesBefore - degV2);
    assert.strictEqual(app.graph.hasNode('v2'), false);
    assert.strictEqual(doc.querySelectorAll('.sg-node').length, nodesBefore - 1);
  });

  await test('сброс истории возвращает исходный граф Гарри Поттера', async function () {
    click(page, doc.querySelector('[data-top="reset"]'));
    var root = doc.getElementById('sg-modal-root');
    assert.ok(root.textContent.indexOf('Сбросить') !== -1);
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.nodes.length, 15);
    assert.strictEqual(app.graph.edges.length, 16);
    assert.strictEqual(app.graph.node('v2').title, 'Диагон-аллея');
    assert.strictEqual(app.graph.getEdge('v1', 'v2').label, 'покупки к школе');
    assert.strictEqual(doc.querySelectorAll('.sg-node').length, 15);
  });

  console.log('\nСвоя история, импорт, экспорт, localStorage');

  await test('создание новой истории: попадает в список и сохраняется в localStorage', async function () {
    var before = app.stories.length;
    click(page, doc.querySelector('[data-top="new-story"]'));
    await tick();
    assert.strictEqual(app.stories.length, before + 1);
    var entry = app.stories[app.stories.length - 1];
    assert.strictEqual(entry.custom, true);
    assert.strictEqual(app.graph.meta.id, entry.data.meta.id);
    // открылся диалог параметров истории — переименуем
    setModalField(page, '[name=title]', 'Моя сказка');
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.meta.title, 'Моя сказка');
    var raw = page.localStorage.getItem('sg.custom.stories.v1');
    assert.ok(raw, 'localStorage пуст');
    var list = JSON.parse(raw);
    assert.ok(list.some(function (s) { return s.meta.title === 'Моя сказка'; }));
    var activeItem = doc.querySelector('.sg-story-item.is-active');
    assert.ok(activeItem && activeItem.textContent.indexOf('Моя сказка') !== -1);
  });

  await test('пользовательская история переживает перезагрузку страницы', async function () {
    var p2 = boot('', page.localStorage.dump());
    var stories = p2.window.SG.app.stories;
    assert.strictEqual(stories.length, 5);
    var custom = stories.filter(function (s) { return s.custom; });
    assert.strictEqual(custom.length, 1);
    assert.strictEqual(custom[0].data.meta.title, 'Моя сказка');
    assert.strictEqual(p2.document.querySelectorAll('.sg-story-btn').length, 5);
  });

  await test('экспорт формирует JSON-файл с графом', async function () {
    app.selectStory(0, true); // Гарри Поттер
    click(page, doc.querySelector('[data-top="export"]'));
    var blob = page.lastBlob.value;
    assert.ok(blob && blob._content, 'blob не сформирован');
    var data = JSON.parse(blob._content);
    assert.strictEqual(data.meta.title, 'Гарри Поттер и философский камень');
    assert.strictEqual(data.nodes.length, 15);
    assert.strictEqual(data.edges.length, 16);
    assert.strictEqual(data.meta.custom, true);
  });

  await test('импорт корректного JSON добавляет историю и открывает её', async function () {
    var fileContent = JSON.stringify({
      meta: { id: 'imported-test', title: 'Импорт: Колобок', workAuthor: 'народная сказка', type: 'Сказка', custom: true },
      nodes: [
        { id: 'a', title: 'Колобок ушёл', type: 'setup', summary: 'Дед и баба испекли колобка.' },
        { id: 'b', title: 'Встреча с лисой', type: 'climax' }
      ],
      edges: [{ from: 'a', to: 'b', kind: 'cause', label: 'побег' }]
    });
    app.importFile({ size: fileContent.length, _content: fileContent });
    await tick();
    assert.strictEqual(app.stories.length, 6);
    assert.strictEqual(app.graph.meta.title, 'Импорт: Колобок');
    assert.strictEqual(app.graph.nodes.length, 2);
    assert.strictEqual(app.graph.edges.length, 1);
    assert.strictEqual(doc.querySelectorAll('.sg-node').length, 2);
    // «Колобок» — нечётный цикл? нет, просто цепочка: DAG
    assert.strictEqual(app.analysis.isDAG, true);
  });

  await test('импорт файла с ошибкой предлагает импортировать как пустую историю', async function () {
    var before = app.stories.length;
    var bad = JSON.stringify({ meta: { title: 'Странный файл' }, nodes: [{ id: 'a', title: 'Один' }], edges: [{ from: 'a', to: 'nope' }] });
    app.importFile({ size: bad.length, _content: bad });
    await tick();
    var root = doc.getElementById('sg-modal-root');
    assert.ok(root.textContent.indexOf('не похож на сюжетный граф') !== -1);
    modalSave(page); // «Импортировать как пустую»
    await tick();
    assert.strictEqual(app.stories.length, before + 1);
    assert.strictEqual(app.graph.meta.title, 'Странный файл');
    assert.strictEqual(app.graph.nodes.length, 2);
  });

  await test('полностью нечитаемый JSON не ломает приложение', async function () {
    var before = app.stories.length;
    app.importFile({ size: 10, _content: '{не json' });
    await tick();
    assert.strictEqual(app.stories.length, before);
    var toast = doc.getElementById('toast');
    assert.ok(toast.textContent.indexOf('Не удалось прочитать JSON') !== -1);
  });

  await test('удаление пользовательской истории', async function () {
    var count = app.stories.length;
    var delBtns = doc.querySelectorAll('[data-story-del]');
    assert.ok(delBtns.length >= 1, 'кнопки удаления пользовательских историй не найдены');
    // Удаляем именно «Странный файл».
    var target = delBtns.filter(function (b) {
      var item = b.closest('.sg-story-item');
      return item && item.textContent.indexOf('Странный файл') !== -1;
    })[0];
    assert.ok(target, 'кнопка удаления для «Странный файл» не найдена');
    click(page, target);
    var root = doc.getElementById('sg-modal-root');
    assert.ok(root.textContent.indexOf('Удалить историю?') !== -1);
    modalSave(page);
    await tick();
    assert.strictEqual(app.stories.length, count - 1);
    assert.ok(!app.stories.some(function (s) { return s.data.meta.title === 'Странный файл'; }));
    assert.ok(app.stories.some(function (s) { return s.data.meta.title === 'Моя сказка'; }));
  });

  await test('редактирование параметров истории (кнопка «Редактировать историю»)', async function () {
    app.selectStory(0, true);
    app.scene.selectNode(null);
    app._renderPanel();
    click(page, doc.querySelector('[data-action="edit-meta"]'));
    setModalField(page, '[name=title]', 'Гарри Поттер (моя версия)');
    setModalField(page, '[name=insight]', 'Новый вывод о графе.');
    modalSave(page);
    await tick();
    assert.strictEqual(app.graph.meta.title, 'Гарри Поттер (моя версия)');
    assert.ok(doc.getElementById('side-panel').textContent.indexOf('Новый вывод о графе.') !== -1);
    var title = doc.querySelector('#topbar-title');
    assert.ok(title.textContent.indexOf('Гарри Поттер (моя версия)') !== -1);
  });

  await test('переименование не ломает id истории в hash', async function () {
    assert.strictEqual(page.window.location.hash, '#story=harry-potter');
  });

  console.log('\nСтраница теории');

  await test('theory.html содержит разделы теории и разработчика', async function () {
    var p3 = dom.loadPage(path.join(__dirname, '..', 'theory.html'), {});
    var text = p3.document.body.textContent;
    ['Граф, вершины и рёбра', 'Ориентированный граф', 'Степень вершины', 'Цикл', 'Связность',
      'Дерево', 'Двудольный граф', 'Матрица смежности', 'Топологическая сортировка',
      'Кратчайший путь', 'Изоморфизм графов', 'Сюжетный граф', 'Алгоритмы проекта', 'Источники'].forEach(function (h) {
      assert.ok(text.indexOf(h) !== -1, 'нет темы: ' + h);
    });
    assert.ok(text.indexOf('Пархоменко Антон') !== -1);
    assert.ok(text.indexOf('ИИТО') !== -1);
    assert.ok(text.indexOf('2 курс') !== -1);
    assert.ok(p3.document.querySelectorAll('a[href="index.html"]').length >= 2);
  });

  await test('в index.html есть ссылка на theory.html', async function () {
    var p4 = boot();
    assert.ok(p4.document.querySelector('a[href="theory.html"]'));
  });

  console.log('\nИтог: ' + passed + ' пройдено, ' + failed + ' провалено');
  if (failed > 0) process.exit(1);
}

run().catch(function (err) {
  console.error('Критическая ошибка тестового раннера:', err);
  process.exit(1);
});
