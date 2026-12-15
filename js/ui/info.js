/*
 * Сюжетный граф — панель сведений: история, выбранная сцена или связь.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});
  var D = root.Domain;

  function esc(v) { return D.esc(v); }

  function shortTitle(title, max) {
    var t = String(title || '');
    return t.length > max ? t.slice(0, max - 1).trim() + '…' : t;
  }

  function nodeChip(graph, id, extraClass, attrAction) {
    var node = graph.node(id);
    if (!node) return '';
    var idx = graph.nodeIndex(id);
    var action = attrAction || 'select-node';
    return '<button type="button" class="sg-chip sg-chip--node' + (extraClass ? ' ' + extraClass : '') + '" data-action="' + action + '" data-id="' + esc(id) + '" title="' + esc(node.title) + '">' +
      '<span class="sg-chip-num">' + idx + '</span>' + esc(shortTitle(node.title, 26)) + '</button>';
  }

  function edgeKey(edge) {
    return edge.from + '->' + edge.to;
  }

  function edgeSummary(graph, edge) {
    var a = graph.node(edge.from);
    var b = graph.node(edge.to);
    var kind = D.edgeKind(edge.kind);
    return '<li class="sg-rel-item">' +
      '<button type="button" class="sg-rel-btn" data-action="select-edge" data-edge="' + esc(edgeKey(edge)) + '" title="Открыть сведения о связи">' +
      '<span class="sg-rel-dot" style="background:' + kind.color + '"></span>' +
      '<span class="sg-rel-text">' + (a ? esc(shortTitle(a.title, 22)) : esc(edge.from)) + ' → ' + (b ? esc(shortTitle(b.title, 22)) : esc(edge.to)) + '</span>' +
      '<span class="sg-rel-kind">' + esc(kind.label) + '</span>' +
      '</button>' +
      '<button type="button" class="sg-icon-btn" data-action="edit-edge" data-edge="' + esc(edgeKey(edge)) + '" title="Редактировать связь" aria-label="Редактировать связь">✎</button>' +
      '<button type="button" class="sg-icon-btn sg-icon-btn--danger" data-action="delete-edge" data-edge="' + esc(edgeKey(edge)) + '" title="Удалить связь" aria-label="Удалить связь">✕</button>' +
      '</li>';
  }

  /* ------------------------------------------------------------------ */
  /* История                                                             */
  /* ------------------------------------------------------------------ */

  function renderStoryInfo(graph, analysis) {
    var m = graph.meta;
    var metaRows = '';
    if (m.workAuthor) metaRows += '<div class="sg-meta-row"><span>Автор произведения</span><b>' + esc(m.workAuthor) + '</b></div>';
    if (m.type) metaRows += '<div class="sg-meta-row"><span>Тип</span><b>' + esc(m.type) + '</b></div>';
    if (m.year) metaRows += '<div class="sg-meta-row"><span>Год / эпоха</span><b>' + esc(m.year) + '</b></div>';

    var badges = '<div class="sg-badge-row">' +
      '<span class="sg-pill ' + (analysis.isDAG ? 'sg-pill--ok' : 'sg-pill--warn') + '">' + (analysis.isDAG ? 'ациклический граф' : 'есть циклы') + '</span>' +
      '<span class="sg-pill ' + (analysis.isWeaklyConnected ? 'sg-pill--ok' : 'sg-pill--warn') + '">' + (analysis.isWeaklyConnected ? 'связный' : 'несвязный') + '</span>' +
      '</div>';

    return '' +
      '<div class="sg-info-head">' +
      '  <div class="sg-info-kicker">Сюжетный граф истории</div>' +
      '  <h2 class="sg-info-title">' + esc(m.title) + '</h2>' +
      '  ' + badges +
      '</div>' +
      (m.description ? '<p class="sg-info-desc">' + esc(m.description) + '</p>' : '') +
      (metaRows ? '<div class="sg-meta">' + metaRows + '</div>' : '') +
      '<div class="sg-stat-grid">' +
      '  <div class="sg-stat"><b>' + analysis.nodeCount + '</b><span>сцен (вершин)</span></div>' +
      '  <div class="sg-stat"><b>' + analysis.edgeCount + '</b><span>связей (дуг)</span></div>' +
      '  <div class="sg-stat"><b>' + analysis.cycles.length + '</b><span>' + D.plural(analysis.cycles.length, ['цикл', 'цикла', 'циклов']) + ' без петель</span></div>' +
      '  <div class="sg-stat"><b>' + analysis.components.length + '</b><span>' + D.plural(analysis.components.length, ['компонента связности', 'компоненты связности', 'компонент связности']) + '</span></div>' +
      '</div>' +
      (m.insight ? '<div class="sg-callout"><div class="sg-callout-title">Что показывает граф</div><p>' + esc(m.insight) + '</p></div>' : '') +
      '<div class="sg-callout sg-callout--muted">' +
      '  <div class="sg-callout-title">Как читать граф</div>' +
      '  <p>Каждая вершина — сцена или событие, каждая стрелка — причинно-следственная связь или порядок «раньше → позже». ' +
      '  Нажмите на вершину или дугу, чтобы увидеть подробности. Вкладка «Анализ графа» покажет степени вершин, циклы, топологическую сортировку и матрицу смежности.</p>' +
      '</div>' +
      '<div class="sg-info-actions">' +
      '  <button type="button" class="sg-btn sg-btn--primary" data-action="add-node">+ Добавить сцену</button>' +
      '  <button type="button" class="sg-btn" data-action="add-edge">+ Добавить связь</button>' +
      '  <button type="button" class="sg-btn" data-action="edit-meta">Редактировать историю</button>' +
      '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* Сцена (вершина)                                                     */
  /* ------------------------------------------------------------------ */

  function renderNodeInfo(graph, node, analysis) {
    var type = D.nodeType(node.type);
    var idx = graph.nodeIndex(node.id);
    var inD = graph.inDegree(node.id);
    var outD = graph.outDegree(node.id);
    var rel = graph.edgesOf(node.id);

    var nodeCycles = [];
    analysis.cycles.forEach(function (cyc) {
      if (cyc.indexOf(node.id) !== -1) nodeCycles.push(cyc);
    });
    var hasLoop = analysis.selfLoops.some(function (e) { return e.from === node.id; });
    var inTopo = analysis.topo.order.indexOf(node.id);
    var inCycle = hasLoop || nodeCycles.length > 0;
    var topoText;
    if (inTopo >= 0) topoText = '№' + (inTopo + 1);
    else if (inCycle) topoText = 'не входит — вершина лежит на цикле';
    else topoText = 'не входит — зависит от цикла';

    var cycleHtml = '';
    if (hasLoop || nodeCycles.length) {
      cycleHtml += '<div class="sg-section"><h4>Участие в циклах</h4>';
      if (hasLoop) cycleHtml += '<p class="sg-note">Вершина имеет петлю (дуга сама в себя) — это цикл длины 1.</p>';
      if (nodeCycles.length) {
        cycleHtml += '<ul class="sg-cycle-list">';
        nodeCycles.slice(0, 6).forEach(function (cyc, i) {
          cycleHtml += '<li><button type="button" class="sg-link-btn" data-action="highlight-cycle" data-cycle="' + esc(JSON.stringify(cyc)) + '">Цикл ' + (i + 1) + ' (' + cyc.length + ' ' + D.plural(cyc.length, ['вершина', 'вершины', 'вершин']) + ')</button></li>';
        });
        cycleHtml += '</ul>';
        if (nodeCycles.length > 6) cycleHtml += '<p class="sg-note">…и ещё ' + (nodeCycles.length - 6) + '.</p>';
      }
      cycleHtml += '</div>';
    }

    var html = '' +
      '<div class="sg-info-head">' +
      '  <div class="sg-info-kicker">Сцена №' + idx + ' · <span style="color:' + type.color + '">' + esc(type.label) + '</span></div>' +
      '  <h2 class="sg-info-title">' + esc(node.title) + '</h2>' +
      '  <div class="sg-badge-row">' +
      '    <span class="sg-pill" style="--pill:' + type.color + '">' + esc(type.label) + '</span>' +
      (node.chapter ? '    <span class="sg-pill sg-pill--muted">' + esc(node.chapter) + '</span>' : '') +
      '    <span class="sg-pill sg-pill--muted">id: ' + esc(node.id) + '</span>' +
      '  </div>' +
      '</div>' +
      (node.summary ? '<p class="sg-info-desc">' + esc(node.summary) + '</p>' : '<p class="sg-note">Описание сцены не заполнено.</p>') +
      '<div class="sg-info-hint">' + esc(type.hint) + '</div>' +
      '<div class="sg-stat-grid sg-stat-grid--3">' +
      '  <div class="sg-stat"><b>' + inD + '</b><span>deg⁻ входящих</span></div>' +
      '  <div class="sg-stat"><b>' + outD + '</b><span>deg⁺ исходящих</span></div>' +
      '  <div class="sg-stat"><b>' + (inD + outD) + '</b><span>deg степень</span></div>' +
      '</div>' +
      '<div class="sg-info-rows">' +
      '  <div class="sg-meta-row"><span>Позиция в топологической сортировке</span><b>' + esc(topoText) + '</b></div>' +
      '  <div class="sg-meta-row"><span>Персонажи</span><b>' + (node.characters.length ? esc(node.characters.join(', ')) : '—') + '</b></div>' +
      '</div>' +
      cycleHtml +
      '<div class="sg-section">' +
      '  <h4>Входящие связи <span class="sg-count">' + rel.incoming.length + '</span></h4>' +
      (rel.incoming.length ? '<ul class="sg-rel-list">' + rel.incoming.map(function (e) { return edgeSummary(graph, e); }).join('') + '</ul>' : '<p class="sg-note">Входящих связей нет — это исток графа (начало истории).</p>') +
      '</div>' +
      '<div class="sg-section">' +
      '  <h4>Исходящие связи <span class="sg-count">' + rel.outgoing.length + '</span></h4>' +
      (rel.outgoing.length ? '<ul class="sg-rel-list">' + rel.outgoing.map(function (e) { return edgeSummary(graph, e); }).join('') + '</ul>' : '<p class="sg-note">Исходящих связей нет — это сток графа (финал).</p>') +
      '</div>' +
      '<div class="sg-info-actions">' +
      '  <button type="button" class="sg-btn sg-btn--primary" data-action="add-edge-from" data-id="' + esc(node.id) + '">+ Связь из сцены</button>' +
      '  <button type="button" class="sg-btn" data-action="add-edge-to" data-id="' + esc(node.id) + '">+ Связь в сцену</button>' +
      '  <button type="button" class="sg-btn" data-action="edit-node" data-id="' + esc(node.id) + '">Редактировать</button>' +
      '  <button type="button" class="sg-btn sg-btn--danger" data-action="delete-node" data-id="' + esc(node.id) + '">Удалить</button>' +
      '</div>';
    return html;
  }

  /* ------------------------------------------------------------------ */
  /* Связь (дуга)                                                        */
  /* ------------------------------------------------------------------ */

  function renderEdgeInfo(graph, edge, analysis) {
    var kind = D.edgeKind(edge.kind);
    var a = graph.node(edge.from);
    var b = graph.node(edge.to);
    var key = edgeKey(edge);
    var isLoop = edge.from === edge.to;
    var onCycle = isLoop || analysis.cycles.some(function (cyc) {
      for (var i = 0; i < cyc.length; i++) {
        var next = cyc[(i + 1) % cyc.length];
        if (cyc[i] === edge.from && next === edge.to) return true;
      }
      return false;
    });
    var reverse = graph.getEdge(edge.to, edge.from);

    return '' +
      '<div class="sg-info-head">' +
      '  <div class="sg-info-kicker">Связь (дуга)</div>' +
      '  <h2 class="sg-info-title">' + esc(a ? a.title : edge.from) + ' <span class="sg-arrow-glyph">→</span> ' + esc(b ? b.title : edge.to) + '</h2>' +
      '  <div class="sg-badge-row">' +
      '    <span class="sg-pill" style="--pill:' + kind.color + '">' + esc(kind.label) + '</span>' +
      (onCycle ? '    <span class="sg-pill sg-pill--warn">' + (isLoop ? 'петля' : 'лежит на цикле') + '</span>' : '') +
      '    <span class="sg-pill sg-pill--muted">' + esc(edge.from) + ' → ' + esc(edge.to) + '</span>' +
      '  </div>' +
      '</div>' +
      (edge.label ? '<p class="sg-info-desc"><b>Подпись:</b> ' + esc(edge.label) + '</p>' : '') +
      (isLoop ? '<div class="sg-info-hint">Петля — дуга из вершины в неё саму. Она образует цикл длины 1 и увеличивает степень вершины на 2 (по 1 к deg⁻ и deg⁺).</div>' : '') +
      (reverse && !isLoop ? '<div class="sg-info-hint">Существует и обратная дуга ' + esc(edge.to) + ' → ' + esc(edge.from) + ' — вместе они образуют цикл длины 2.</div>' : '') +
      (!isLoop && !onCycle ? '<div class="sg-info-hint">Эта дуга не входит ни в один цикл — она соединяет два слоя графа слева направо.</div>' : '') +
      '<div class="sg-info-rows">' +
      '  <div class="sg-meta-row"><span>Откуда</span><b>' + nodeChip(graph, edge.from) + '</b></div>' +
      '  <div class="sg-meta-row"><span>Куда</span><b>' + nodeChip(graph, edge.to) + '</b></div>' +
      '  <div class="sg-meta-row"><span>Вид связи</span><b>' + esc(kind.label) + '</b></div>' +
      '</div>' +
      '<div class="sg-info-actions">' +
      '  <button type="button" class="sg-btn sg-btn--primary" data-action="edit-edge" data-edge="' + esc(key) + '">Редактировать связь</button>' +
      '  <button type="button" class="sg-btn sg-btn--danger" data-action="delete-edge" data-edge="' + esc(key) + '">Удалить связь</button>' +
      '  <button type="button" class="sg-btn" data-action="back-to-story">← К истории</button>' +
      '</div>';
  }

  root.InfoPanel = {
    renderStoryInfo: renderStoryInfo,
    renderNodeInfo: renderNodeInfo,
    renderEdgeInfo: renderEdgeInfo,
    nodeChip: nodeChip
  };
})(typeof window !== 'undefined' ? window : globalThis);
