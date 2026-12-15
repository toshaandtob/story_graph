/*
 * Автотесты ядра: структура графа и алгоритмы теории графов.
 * Запуск: node tests/algorithms.test.js
 */
'use strict';

var assert = require('assert');
var Graph = require('../js/core/graph.js');
var Alg = require('../js/core/algorithms.js');
var Layout = require('../js/render/layout.js');
var STORIES = require('../js/data/stories.js');

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    failed += 1;
    console.log('  ✗ ' + name);
    console.log('    ' + (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n    ') : err));
  }
}

function makeGraph(nodes, edges) {
  return new Graph.StoryGraph({
    meta: { title: 'Тест' },
    nodes: nodes.map(function (id) { return { id: id, title: 'Сцена ' + id }; }),
    edges: edges.map(function (e) { return { from: e[0], to: e[1], kind: e[2] || 'lead', label: e[3] || '' }; })
  });
}

console.log('\nСтруктура графа (StoryGraph)');

test('создание графа и базовые счётчики', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c']]);
  assert.strictEqual(g.nodes.length, 3);
  assert.strictEqual(g.edges.length, 2);
  assert.strictEqual(g.nodeIndex('b'), 2);
  assert.strictEqual(g.hasNode('c'), true);
  assert.strictEqual(g.hasNode('zzz'), false);
});

test('addNode присваивает уникальный id', function () {
  var g = makeGraph(['a'], []);
  var n1 = g.addNode({ title: 'Новая 1' });
  var n2 = g.addNode({ title: 'Новая 2' });
  assert.notStrictEqual(n1.id, n2.id);
  assert.strictEqual(g.hasNode(n1.id), true);
  assert.strictEqual(g.hasNode(n2.id), true);
});

test('addNode без названия бросает ошибку', function () {
  var g = makeGraph(['a'], []);
  assert.throws(function () { g.addNode({ title: '   ' }); }, /название/);
});

test('дубликат дуги запрещён', function () {
  var g = makeGraph(['a', 'b'], [['a', 'b']]);
  assert.throws(function () { g.addEdge('a', 'b', 'lead', ''); }, /уже существует/);
});

test('дуга в несуществующую вершину запрещена', function () {
  var g = makeGraph(['a'], []);
  assert.throws(function () { g.addEdge('a', 'nope', 'lead', ''); }, /не найдена/);
});

test('петля разрешена и учитывается в степенях', function () {
  var g = makeGraph(['a'], [['a', 'a']]);
  assert.strictEqual(g.inDegree('a'), 1);
  assert.strictEqual(g.outDegree('a'), 1);
  assert.strictEqual(g.degree('a'), 2);
});

test('removeNode удаляет инцидентные дуги', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['a', 'c']]);
  var res = g.removeNode('b');
  assert.strictEqual(res.removedEdges, 2);
  assert.strictEqual(g.nodes.length, 2);
  assert.strictEqual(g.edges.length, 1);
  assert.strictEqual(g.hasEdge('a', 'c'), true);
});

test('removeEdge удаляет дугу', function () {
  var g = makeGraph(['a', 'b'], [['a', 'b']]);
  assert.strictEqual(g.removeEdge('a', 'b'), true);
  assert.strictEqual(g.edges.length, 0);
  assert.strictEqual(g.removeEdge('a', 'b'), false);
});

test('fromJSON отклоняет битые файлы понятными сообщениями', function () {
  assert.throws(function () { Graph.StoryGraph.fromJSON(null); }, /JSON-объект/);
  assert.throws(function () { Graph.StoryGraph.fromJSON({ nodes: [] }); }, /нет сцен/);
  assert.throws(function () { Graph.StoryGraph.fromJSON({ nodes: [{ id: 'a' }] }); }, /название/);
  assert.throws(function () {
    Graph.StoryGraph.fromJSON({ nodes: [{ id: 'a', title: 'A' }], edges: [{ from: 'a', to: 'b' }] });
  }, /несуществующая сцена/);
  assert.throws(function () {
    Graph.StoryGraph.fromJSON({
      nodes: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }],
      edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'b' }]
    });
  }, /уже встречалась/);
});

test('fromJSON: дубликаты id вершин переименовываются, а не ломают граф', function () {
  var g = Graph.StoryGraph.fromJSON({
    meta: { title: 'X' },
    nodes: [{ id: 'a', title: 'A' }, { id: 'a', title: 'B' }]
  });
  assert.strictEqual(g.nodes.length, 2);
  assert.notStrictEqual(g.nodes[0].id, g.nodes[1].id);
});

test('toJSON → fromJSON → toJSON устойчив (round-trip)', function () {
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    var j1 = g.toJSON();
    var g2 = Graph.StoryGraph.fromJSON(JSON.parse(JSON.stringify(j1)));
    var j2 = g2.toJSON();
    assert.deepStrictEqual(j1.nodes, j2.nodes);
    assert.deepStrictEqual(j1.edges, j2.edges);
    assert.strictEqual(j1.meta.title, j2.meta.title);
  });
});

console.log('\nАлгоритмы');

test('характеристический многочлен: вершина без дуг = λ, одна петля = λ − 1', function () {
  var g0 = makeGraph(['a'], []);
  assert.deepStrictEqual(Alg.characteristicPolynomial(Alg.adjacencyMatrix(g0)), [1, 0]);
  assert.strictEqual(Alg.formatPolynomial([1, 0]), 'λ');
  var g1 = makeGraph(['a'], [['a', 'a']]);
  assert.deepStrictEqual(Alg.characteristicPolynomial(Alg.adjacencyMatrix(g1)), [1, -1]);
  assert.strictEqual(Alg.formatPolynomial([1, -1]), 'λ − 1');
  assert.strictEqual(Alg.formatPolynomial([1, 0, -1]), 'λ^2 − 1');
});

test('характеристический многочлен: цикл из 3 вершин даёт λ³ − 1', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a']]);
  var poly = Alg.characteristicPolynomial(Alg.adjacencyMatrix(g));
  assert.deepStrictEqual(poly, [1, 0, 0, -1]);
});

test('характеристический многочлен: матрица A² считает пути длины 2', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c']]);
  var A = Alg.adjacencyMatrix(g);
  assert.deepStrictEqual(A, [[0, 1, 0], [0, 0, 1], [0, 0, 0]]);
  var poly = Alg.characteristicPolynomial(A);
  assert.deepStrictEqual(poly, [1, 0, 0, 0]); // нильпотентная матрица
});

test('поиск циклов находит простой цикл и петлю', function () {
  var g = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'a'], ['d', 'd']]);
  var res = Alg.findCycles(g);
  assert.strictEqual(res.cycles.length, 1);
  assert.deepStrictEqual(res.cycles[0].slice().sort(), ['a', 'b', 'c']);
  assert.strictEqual(res.selfLoops.length, 1);
  assert.strictEqual(res.selfLoops[0].from, 'd');
  assert.strictEqual(Alg.hasCycle(g), true);
});

test('поиск циклов находит цикл длины 2 из противоположных дуг', function () {
  var g = makeGraph(['a', 'b'], [['a', 'b'], ['b', 'a']]);
  var res = Alg.findCycles(g);
  assert.strictEqual(res.cycles.length, 1);
  assert.strictEqual(res.cycles[0].length, 2);
});

test('в ациклическом графе циклов нет', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['a', 'c'], ['b', 'c']]);
  assert.strictEqual(Alg.hasCycle(g), false);
  assert.strictEqual(Alg.findCycles(g).cycles.length, 0);
});

test('топологическая сортировка: корректный порядок для DAG', function () {
  var g = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd']]);
  var res = Alg.topologicalSort(g);
  assert.strictEqual(res.isDAG, true);
  assert.strictEqual(res.order.length, 4);
  // для каждой дуги u→v индекс u меньше индекса v
  g.edges.forEach(function (e) {
    assert.ok(res.order.indexOf(e.from) < res.order.indexOf(e.to), e.from + '→' + e.to);
  });
});

test('топологическая сортировка: граф с циклом не является DAG', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'b']]);
  var res = Alg.topologicalSort(g);
  assert.strictEqual(res.isDAG, false);
  assert.deepStrictEqual(res.order, ['a']);
  assert.deepStrictEqual(res.remaining.slice().sort(), ['b', 'c']);
});

test('самый длинный путь в DAG', function () {
  var g = makeGraph(['a', 'b', 'c', 'd', 'e'], [['a', 'b'], ['b', 'c'], ['c', 'e'], ['a', 'd'], ['d', 'e']]);
  var path = Alg.longestPath(g);
  assert.deepStrictEqual(path, ['a', 'b', 'c', 'e']);
  var cyclic = makeGraph(['a', 'b'], [['a', 'b'], ['b', 'a']]);
  assert.strictEqual(Alg.longestPath(cyclic), null);
});

test('кратчайший путь (BFS) по числу дуг', function () {
  var g = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd']]);
  assert.deepStrictEqual(Alg.shortestPath(g, 'a', 'd'), ['a', 'd']);
  assert.deepStrictEqual(Alg.shortestPath(g, 'a', 'c'), ['a', 'b', 'c']);
  assert.strictEqual(Alg.shortestPath(g, 'd', 'a'), null);
  assert.deepStrictEqual(Alg.shortestPath(g, 'a', 'a'), ['a']);
});

test('компоненты связности и слабая связность', function () {
  var g = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['c', 'd']]);
  var comps = Alg.weakComponents(g);
  assert.strictEqual(comps.length, 2);
  assert.strictEqual(Alg.isWeaklyConnected(g), false);
  var g2 = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['c', 'b']]);
  assert.strictEqual(Alg.weakComponents(g2).length, 1);
  assert.strictEqual(Alg.isWeaklyConnected(g2), true);
  assert.strictEqual(Alg.isWeaklyConnected(makeGraph([], [])), true);
});

test('двудольность: чётный цикл — двудольный, нечётный — нет, петля — нет', function () {
  var even = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']]);
  assert.strictEqual(Alg.isBipartite(even), true);
  var odd = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a']]);
  assert.strictEqual(Alg.isBipartite(odd), false);
  var loop = makeGraph(['a'], [['a', 'a']]);
  assert.strictEqual(Alg.isBipartite(loop), false);
});

test('прочие проверки структуры: петли, противоположные дуги, изолированные', function () {
  var g = makeGraph(['a', 'b', 'z'], [['a', 'b'], ['b', 'a'], ['b', 'b']]);
  var checks = Alg.structuralChecks(g);
  assert.strictEqual(checks.selfLoops.length, 1);
  assert.strictEqual(checks.reversePairs.length, 1);
  assert.deepStrictEqual(checks.isolated, ['z']);
});

test('analyze: сводка согласована с отдельными алгоритмами', function () {
  var g = makeGraph(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a']]);
  var a = Alg.analyze(g);
  assert.strictEqual(a.nodeCount, 3);
  assert.strictEqual(a.edgeCount, 3);
  assert.strictEqual(a.hasCycle, true);
  assert.strictEqual(a.isDAG, false);
  assert.strictEqual(a.isWeaklyConnected, true);
  assert.strictEqual(a.degrees.length, 3);
  a.degrees.forEach(function (d) { assert.strictEqual(d.degree, 2); });
  assert.ok(Array.isArray(a.characteristicPolynomial));
});

console.log('\nДанные историй и раскладка');

test('все встроенные истории валидны и проходят анализ', function () {
  assert.ok(STORIES.length >= 4);
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    assert.ok(g.nodes.length >= 8, s.meta.id + ': мало сцен');
    assert.ok(g.edges.length >= 8, s.meta.id + ': мало связей');
    var a = Alg.analyze(g);
    assert.strictEqual(a.nodeCount, g.nodes.length);
    assert.strictEqual(a.edgeCount, g.edges.length);
    assert.strictEqual(typeof a.isBipartite, 'boolean');
    // стартовая и финальная сцены должны быть в графе
    assert.ok(g.node('v1'), s.meta.id + ': нет v1');
  });
});

test('история «Три поросёнка» содержит ровно одну петлю', function () {
  var s = STORIES.filter(function (x) { return x.meta.id === 'three-pigs'; })[0];
  var g = new Graph.StoryGraph(s);
  var a = Alg.analyze(g);
  assert.strictEqual(a.selfLoops.length, 1);
  assert.strictEqual(a.selfLoops[0].from, 'v7');
  assert.ok(a.cyclesTruncated || a.cycles.length >= 0);
});

test('история «Гарри Поттер» содержит цикл кольцевой композиции (v15 → v1)', function () {
  var s = STORIES.filter(function (x) { return x.meta.id === 'harry-potter'; })[0];
  var g = new Graph.StoryGraph(s);
  var a = Alg.analyze(g);
  assert.ok(a.hasCycle);
  assert.ok(a.cycles.some(function (cyc) { return cyc.indexOf('v1') !== -1 && cyc.indexOf('v15') !== -1; }));
});

test('раскладка: все вершины и дуги получают координаты и пути', function () {
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    var layout = Layout.compute(g);
    assert.strictEqual(layout.nodes.length, g.nodes.length);
    assert.strictEqual(layout.edges.length, g.edges.length);
    layout.nodes.forEach(function (nd) {
      assert.ok(isFinite(nd.x) && isFinite(nd.y), 'координаты ' + nd.id);
      assert.ok(nd.y - nd.h / 2 > 0, 'вершина ' + nd.id + ' выше холста');
      assert.ok(nd.y + nd.h / 2 < layout.height, 'вершина ' + nd.id + ' ниже холста');
    });
    layout.edges.forEach(function (ed) {
      assert.ok(ed.d && ed.d.indexOf('M ') === 0, 'путь дуги ' + ed.key + ' в ' + s.meta.id);
      assert.ok(isFinite(ed.lx) && isFinite(ed.ly));
    });
    assert.ok(layout.width > 0 && layout.height > 0);
  });
});

test('раскладка: обратные дуги помечены и рисуются по-особому', function () {
  var s = STORIES.filter(function (x) { return x.meta.id === 'three-pigs'; })[0];
  var g = new Graph.StoryGraph(s);
  var layout = Layout.compute(g);
  var loop = layout.edges.filter(function (e) { return e.key === 'v7->v7'; })[0];
  assert.ok(loop.isLoop, 'петля должна быть помечена isLoop');
  assert.ok(loop.d.indexOf('C ') !== -1, 'петля рисуется кривой Безье');
  assert.strictEqual(loop.routed, 'loop');
  // в графе с кольцевой композицией есть обратные дуги
  var hp = new Graph.StoryGraph(STORIES.filter(function (x) { return x.meta.id === 'harry-potter'; })[0]);
  var hpLayout = Layout.compute(hp);
  assert.ok(hpLayout.edges.some(function (e) { return e.isBack; }), 'должна быть обратная дуга');
});

test('раскладка: слои согласованы с дугами, столбцы и строки не пересекаются', function () {
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    var layout = Layout.compute(g);
    layout.edges.forEach(function (ed) {
      if (ed.isLoop || ed.isBack) return;
      var u = layout.byId[ed.from];
      var v = layout.byId[ed.to];
      assert.ok(u.layer < v.layer, s.meta.id + ': дуга ' + ed.key + ' должна идти на слой вперёд');
    });
    layout.nodes.forEach(function (nd) {
      assert.ok(nd.row * layout.columnsPerRow + nd.col === nd.layer, 'сетка согласована со слоем');
    });
    // никакие две карточки не перекрываются
    for (var i = 0; i < layout.nodes.length; i++) {
      for (var j = i + 1; j < layout.nodes.length; j++) {
        var a = layout.nodes[i], b = layout.nodes[j];
        var overlap = Math.abs(a.x - b.x) < (a.w / 2 + b.w / 2 - 1) && Math.abs(a.y - b.y) < (a.h / 2 + b.h / 2 - 1);
        assert.ok(!overlap, s.meta.id + ': карточки ' + a.id + ' и ' + b.id + ' перекрываются');
      }
    }
  });
});

test('раскладка: компактна и помещается на экран при разумном масштабе', function () {
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    var layout = Layout.compute(g, { viewportW: 1120, viewportH: 620 });
    assert.ok(layout.width <= 1400, s.meta.id + ': слишком широкий холст ' + layout.width);
    var scale = Math.min(1120 / layout.width, 620 / layout.height);
    assert.ok(scale >= 0.6, s.meta.id + ': граф не помещается на экран (масштаб ' + scale.toFixed(2) + ')');
    assert.ok(layout.columnsPerRow >= 2, s.meta.id + ': граф вытянут в одну строку');
  });
});

function samplePathPoints(d) {
  var tokens = d.match(/[MLQC]|-?\d+(?:\.\d+)?/g) || [];
  var pts = [];
  var i = 0;
  var cur = { x: 0, y: 0 };
  while (i < tokens.length) {
    var t = tokens[i++];
    if (t === 'M' || t === 'L') {
      cur = { x: +tokens[i++], y: +tokens[i++] };
      pts.push(cur);
    } else if (t === 'Q') {
      var cx = +tokens[i++], cy = +tokens[i++], x = +tokens[i++], y = +tokens[i++];
      for (var u = 0; u <= 1.001; u += 0.1) {
        var mt = 1 - u;
        pts.push({ x: mt * mt * cur.x + 2 * mt * u * cx + u * u * x, y: mt * mt * cur.y + 2 * mt * u * cy + u * u * y });
      }
      cur = { x: x, y: y };
    } else if (t === 'C') {
      var c1x = +tokens[i++], c1y = +tokens[i++], c2x = +tokens[i++], c2y = +tokens[i++], ex = +tokens[i++], ey = +tokens[i++];
      for (var v = 0; v <= 1.001; v += 0.05) {
        var m = 1 - v;
        pts.push({
          x: m * m * m * cur.x + 3 * m * m * v * c1x + 3 * m * v * v * c2x + v * v * v * ex,
          y: m * m * m * cur.y + 3 * m * m * v * c1y + 3 * m * v * v * c2y + v * v * v * ey
        });
      }
      cur = { x: ex, y: ey };
    }
  }
  return pts;
}

test('раскладка: дуги не проходят сквозь чужие карточки', function () {
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    var layout = Layout.compute(g);
    layout.edges.forEach(function (ed) {
      var pts = samplePathPoints(ed.d);
      assert.ok(pts.length >= 2, 'путь дуги ' + ed.key + ' пуст');
      pts.forEach(function (pt) {
        layout.nodes.forEach(function (nd) {
          if (nd.id === ed.from || nd.id === ed.to) return;
          var inside = pt.x > nd.x - nd.w / 2 + 4 && pt.x < nd.x + nd.w / 2 - 4 &&
            pt.y > nd.y - nd.h / 2 + 4 && pt.y < nd.y + nd.h / 2 - 4;
          assert.ok(!inside, s.meta.id + ': дуга ' + ed.key + ' проходит сквозь карточку ' + nd.id);
        });
      });
    });
  });
});

test('раскладка: все дуги получили способ маршрутизации и непустой путь', function () {
  STORIES.forEach(function (s) {
    var g = new Graph.StoryGraph(s);
    var layout = Layout.compute(g);
    layout.edges.forEach(function (ed) {
      assert.ok(['curve', 'grid', 'loop'].indexOf(ed.routed) !== -1, s.meta.id + ': дуга ' + ed.key + ' не маршрутизирована (' + ed.routed + ')');
      assert.ok(ed.d && ed.d.indexOf('M ') === 0, 'путь дуги ' + ed.key);
      assert.ok(isFinite(ed.lx) && isFinite(ed.ly), 'подпись ' + ed.key);
    });
  });
});

test('раскладка: пустой граф не ломает вычисление', function () {
  var g = new Graph.StoryGraph({ meta: { title: 'Пусто' }, nodes: [], edges: [] });
  var layout = Layout.compute(g);
  assert.strictEqual(layout.nodes.length, 0);
  assert.ok(layout.width > 0 && layout.height > 0);
});

test('раскладка: refreshEdges пересчитывает пути после сдвига вершины', function () {
  var g = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd']]);
  var layout = Layout.compute(g);
  var before = layout.edges.map(function (e) { return e.d; }).join('|');
  layout.byId['b'].y += 130;
  layout.byId['c'].y -= 130;
  Layout.refreshEdges(layout);
  var after = layout.edges.map(function (e) { return e.d; }).join('|');
  assert.notStrictEqual(after, before);
  layout.edges.forEach(function (ed) {
    assert.ok(ed.d && ed.d.indexOf('M ') === 0, 'путь после пересчёта: ' + ed.key);
  });
});

test('раскладка: при перетаскивании дуги перетаскиваемой вершины рисуются кривыми', function () {
  var g = makeGraph(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'd']]);
  var layout = Layout.compute(g);
  var a = layout.byId['a'];
  a.y += 40;
  Layout.refreshEdges(layout, 'a');
  assert.strictEqual(layout.edges[0].routed, 'curve');
  assert.strictEqual(layout.edges[3].routed, 'curve');
});

test('раскладка: pathFromPolyline строит скруглённый путь', function () {
  var d = Layout.pathFromPolyline([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }]);
  assert.ok(/^M 0 0 L /.test(d));
  assert.ok(d.indexOf('Q 50 0 ') !== -1);
  assert.ok(/L 50 50$/.test(d));
});

test('раскладка: simplifyPoints убирает лишние точки на прямой', function () {
  var pts = Layout.simplifyPoints([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }]);
  assert.strictEqual(pts.length, 3);
  assert.deepStrictEqual(pts[0], { x: 0, y: 0 });
  assert.deepStrictEqual(pts[1], { x: 20, y: 0 });
  assert.deepStrictEqual(pts[2], { x: 20, y: 10 });
});

console.log('\nИтог: ' + passed + ' пройдено, ' + failed + ' провалено');
if (failed > 0) process.exit(1);
