/*
 * Сюжетный граф — панель «Анализ графа»: степени вершин, циклы, топологическая
 * сортировка, связность, матрица смежности, характеристический многочлен.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});
  var D = root.Domain;
  var A = root.Algorithms;

  function esc(v) { return D.esc(v); }
  function shortTitle(t, max) {
    t = String(t || '');
    return t.length > max ? t.slice(0, max - 1).trim() + '…' : t;
  }

  function statusPill(ok, textOk, textBad) {
    return '<span class="sg-pill ' + (ok ? 'sg-pill--ok' : 'sg-pill--warn') + '">' + (ok ? textOk : textBad) + '</span>';
  }

  function cycleText(graph, cyc) {
    var titles = cyc.map(function (id) {
      var n = graph.node(id);
      return n ? shortTitle(n.title, 16) : id;
    });
    return titles.join(' → ') + ' → ' + titles[0];
  }

  function renderAnalysis(graph, analysis) {
    var n = analysis.nodeCount;
    var m = analysis.edgeCount;
    var html = '';

    /* --- Сводка --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Сводные характеристики</h3>' +
      '<div class="sg-badge-row">' +
      statusPill(n > 0, 'вершин: ' + n, 'нет вершин') +
      statusPill(m > 0, 'дуг: ' + m, 'нет дуг') +
      statusPill(analysis.isDAG, 'ациклический (DAG)', 'содержит циклы') +
      statusPill(analysis.isWeaklyConnected, 'слабо связный', 'несвязный') +
      statusPill(analysis.isBipartite, 'двудольный', 'не двудольный') +
      '</div>' +
      '<p class="sg-note">Ориентированный граф G = (V, E): |V| = ' + n + ', |E| = ' + m + '. ' +
      'Плотность: ' + (n > 1 ? (m / (n * (n - 1))).toFixed(3) : '—') + ' (доля дуг от максимально возможных ' + (n * (n - 1)) + ' без петель).</p>' +
      '</div>';

    /* --- Степени --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Степени вершин</h3>' +
      '<p class="sg-note">deg(v) = deg⁻(v) + deg⁺(v). Сумма полустепеней исхода равна числу дуг: Σdeg⁺ = ' +
      analysis.degrees.reduce(function (s, d) { return s + d.outDegree; }, 0) + ' = |E|.</p>' +
      '<div class="sg-table-wrap"><table class="sg-table">' +
      '<thead><tr><th>Сцена</th><th>deg⁻</th><th>deg⁺</th><th>deg</th><th>Роль</th></tr></thead><tbody>';
    analysis.degrees.forEach(function (d) {
      var node = graph.node(d.id);
      var role = '';
      if (d.inDegree === 0 && d.outDegree === 0) role = 'изолированная';
      else if (d.outDegree === 0 && d.inDegree > 0) role = 'сток (финал)';
      else if (d.inDegree === 0 && d.outDegree > 0) role = 'исток (начало)';
      html += '<tr class="sg-row-click" data-action="select-node" data-id="' + esc(d.id) + '">' +
        '<td><span class="sg-num">' + graph.nodeIndex(d.id) + '</span>' + esc(shortTitle(node ? node.title : d.id, 22)) + '</td>' +
        '<td>' + d.inDegree + '</td><td>' + d.outDegree + '</td><td><b>' + d.degree + '</b></td>' +
        '<td class="sg-muted">' + role + '</td></tr>';
    });
    html += '</tbody></table></div></div>';

    /* --- Циклы --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Циклы</h3>';
    if (!analysis.hasCycle) {
      html += '<p class="sg-note">Циклов нет: граф ациклический. Это значит, что историю можно однозначно выстроить в линейный список «раньше → позже» (топологическая сортировка).</p>';
    } else {
      html += '<p class="sg-note">В графе ' + analysis.cycles.length + ' ' + D.plural(analysis.cycles.length, ['простой цикл', 'простых цикла', 'простых циклов']) +
        ' длины ≥ 2' + (analysis.selfLoops.length ? ' и ' + analysis.selfLoops.length + ' ' + D.plural(analysis.selfLoops.length, ['петля', 'петли', 'петель']) : '') + '. ' +
        'Простой цикл — замкнутый путь без повторения вершин; в истории он означает повторяющийся мотив, кольцевую композицию или возврат героя.</p>';
      if (analysis.selfLoops.length) {
        html += '<ul class="sg-cycle-list">';
        analysis.selfLoops.forEach(function (e) {
          var node = graph.node(e.from);
          html += '<li><button type="button" class="sg-link-btn" data-action="highlight-cycle" data-cycle="' + esc(JSON.stringify([e.from])) + '">' +
            'Петля: ' + esc(shortTitle(node ? node.title : e.from, 30)) + ' ↻ (цикл длины 1)</button></li>';
        });
        html += '</ul>';
      }
      if (analysis.cycles.length) {
        html += '<ul class="sg-cycle-list">';
        analysis.cycles.slice(0, 12).forEach(function (cyc, i) {
          html += '<li class="sg-cycle-item">' +
            '<button type="button" class="sg-link-btn" data-action="highlight-cycle" data-cycle="' + esc(JSON.stringify(cyc)) + '">' +
            '<span class="sg-cycle-num">' + (i + 1) + '</span>' + esc(cycleText(graph, cyc)) + '</button>' +
            '<span class="sg-muted sg-cycle-len">' + cyc.length + ' ' + D.plural(cyc.length, ['вершина', 'вершины', 'вершин']) + '</span>' +
            '</li>';
        });
        html += '</ul>';
        if (analysis.cycles.length > 12) html += '<p class="sg-note">Показаны первые 12 циклов из ' + analysis.cycles.length + '.</p>';
      }
      if (analysis.cyclesTruncated) html += '<p class="sg-note">Циклов очень много — перечисление остановлено, чтобы страница оставалась быстрой.</p>';
    }
    html += '</div>';

    /* --- Топологическая сортировка --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Топологическая сортировка</h3>';
    if (analysis.isDAG) {
      html += '<p class="sg-note">Алгоритм Кана: на каждом шаге выбирается вершина с нулевой полустепенью захода. ' +
        'Порядок «раньше → позже» для всех сцен истории:</p>' +
        '<ol class="sg-topo-list">';
      analysis.topo.order.forEach(function (id) {
        var node = graph.node(id);
        html += '<li><button type="button" class="sg-link-btn" data-action="select-node" data-id="' + esc(id) + '">' +
          '<span class="sg-num">' + graph.nodeIndex(id) + '</span>' + esc(node ? node.title : id) + '</button></li>';
      });
      html += '</ol>';
    } else {
      html += '<p class="sg-note">Полная топологическая сортировка невозможна: в графе есть цикл — вершины ' +
        'нельзя выстроить так, чтобы все дуги шли слева направо.</p>';
      if (analysis.topo.order.length) {
        html += '<p class="sg-note"><b>Начальный фрагмент без циклов</b> (вершины, которые удалось снять алгоритмом Кана): ' +
          analysis.topo.order.map(function (id) { var nd = graph.node(id); return esc(shortTitle(nd ? nd.title : id, 22)); }).join(', ') + '.</p>';
      }
      html += '<p class="sg-note"><b>Вершины, оставшиеся в графе (лежат на циклах или зависят от них):</b> ' +
        analysis.topo.remaining.map(function (id) { var nd = graph.node(id); return esc(shortTitle(nd ? nd.title : id, 22)); }).join(', ') + '.</p>';
    }
    html += '</div>';

    /* --- Связность --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Связность</h3>';
    if (analysis.isWeaklyConnected) {
      html += '<p class="sg-note">Граф слабо связный: если не учитывать направление стрелок, все сцены образуют одну компоненту связности.</p>';
    } else {
      html += '<p class="sg-note">Граф распадается на ' + analysis.components.length + ' ' +
        D.plural(analysis.components.length, ['компоненту связности', 'компоненты связности', 'компонент связности']) +
        ' (с учётом рёбер в обе стороны). Историю стоит проверить: возможно, какая-то ветвь не связана с остальными.</p>' +
        '<ul class="sg-cycle-list">';
      analysis.components.forEach(function (comp, i) {
        html += '<li><b>Компонента ' + (i + 1) + '</b> (' + comp.length + '): ' +
          comp.slice(0, 6).map(function (id) { var nd = graph.node(id); return esc(shortTitle(nd ? nd.title : id, 20)); }).join(', ') +
          (comp.length > 6 ? '…' : '') + '</li>';
      });
      html += '</ul>';
    }
    if (analysis.structural.isolated.length) {
      html += '<p class="sg-note"><b>Изолированные вершины</b> (deg = 0): ' +
        analysis.structural.isolated.map(function (id) { var nd = graph.node(id); return esc(shortTitle(nd ? nd.title : id, 22)); }).join(', ') + '.</p>';
    }
    html += '</div>';

    /* --- Матрица смежности --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Матрица смежности A</h3>';
    if (n === 0) {
      html += '<p class="sg-note">Нет вершин.</p>';
    } else if (n > 20) {
      html += '<p class="sg-note">Матрица ' + n + '×' + n + ' слишком велика для показа в панели (порог — 20 вершин).</p>';
    } else {
      html += '<p class="sg-note">a<sub>ij</sub> = 1, если есть дуга из сцены i в сцену j, иначе 0. Номера строк и столбцов совпадают с номерами сцен.</p>';
      html += '<div class="sg-table-wrap"><table class="sg-matrix"><thead><tr><th></th>';
      for (var c = 1; c <= n; c++) html += '<th>' + c + '</th>';
      html += '</tr></thead><tbody>';
      for (var r = 1; r <= n; r++) {
        html += '<tr><th>' + r + '</th>';
        for (var cc = 1; cc <= n; cc++) {
          var v = analysis.adjacencyMatrix[r - 1][cc - 1];
          html += '<td class="' + (v ? 'is-one' : '') + '">' + v + '</td>';
        }
        html += '</tr>';
      }
      html += '</tbody></table></div>';
      var sq = matrixSquare(analysis.adjacencyMatrix);
      html += '<details class="sg-details"><summary>Матрица A² — число путей длины 2 между сценами</summary>' +
        '<p class="sg-note">Элемент (i, j) матрицы A² равен числу различных путей длины 2 из вершины i в вершину j. ' +
        'След матрицы A² равен числу упорядоченных пар смежных вершин.</p>' +
        '<div class="sg-table-wrap"><table class="sg-matrix"><thead><tr><th></th>';
      for (var c2 = 1; c2 <= n; c2++) html += '<th>' + c2 + '</th>';
      html += '</tr></thead><tbody>';
      for (var r2 = 1; r2 <= n; r2++) {
        html += '<tr><th>' + r2 + '</th>';
        for (var c3 = 1; c3 <= n; c3++) {
          var v2 = sq[r2 - 1][c3 - 1];
          html += '<td class="' + (v2 ? 'is-one' : '') + '">' + v2 + '</td>';
        }
        html += '</tr>';
      }
      html += '</tbody></table></div></details>';
    }
    html += '</div>';

    /* --- Характеристический многочлен --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Характеристический многочлен</h3>';
    if (analysis.characteristicPolynomial) {
      html += '<p class="sg-note">χ(λ) = det(λI − A) вычислен методом Фаддеева–Леверье по матрице смежности:</p>' +
        '<div class="sg-formula">χ(λ) = ' + esc(A.formatPolynomial(analysis.characteristicPolynomial, 'λ')) + '</div>' +
        '<p class="sg-note">Свободный член χ(0) = det(−A) = ' + esc(String(analysis.characteristicPolynomial[analysis.characteristicPolynomial.length - 1])) + '. ' +
        'Корни этого многочлена — собственные значения матрицы смежности (спектр графа).</p>';
    } else {
      html += '<p class="sg-note">В графе ' + n + ' вершин — многочлен степени ' + n + ' не выводится в панели (порог — 24 вершины).</p>';
    }
    html += '</div>';

    /* --- Проверка структуры --- */
    html += '<div class="sg-panel-block">' +
      '<h3>Проверка структуры графа</h3>' +
      '<p class="sg-note">' +
      (analysis.structural.selfLoops.length
        ? 'Найдены петли: ' + analysis.structural.selfLoops.length + '. '
        : 'Петель (дуг из вершины в саму себя) нет. ') +
      (analysis.structural.reversePairs.length
        ? 'Найдены пары противоположных дуг (циклы длины 2): ' + analysis.structural.reversePairs.length + '.'
        : 'Пар противоположных дуг (u→v и v→u) нет.') +
      '</p>' +
      '<p class="sg-note">Определения: <b>орграф</b> — граф с направленными дугами; <b>петля</b> — дуга из вершины в неё саму; ' +
      '<b>противоположные дуги</b> — дуги u→v и v→u; <b>простой путь</b> — путь без повторения вершин; ' +
      '<b>орцикл</b> — замкнутый путь.</p>' +
      '</div>';

    return html;
  }

  function matrixSquare(m) {
    var n = m.length;
    var out = [];
    for (var i = 0; i < n; i++) {
      var row = [];
      for (var j = 0; j < n; j++) {
        var s = 0;
        for (var k = 0; k < n; k++) s += m[i][k] * m[k][j];
        row.push(s);
      }
      out.push(row);
    }
    return out;
  }

  root.AnalysisPanel = { renderAnalysis: renderAnalysis };
})(typeof window !== 'undefined' ? window : globalThis);
