/*
 * Сюжетный граф — главный контроллер приложения.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
(function (global) {
  'use strict';

  var SG = (global.SG = global.SG || {});
  var root = SG;
  var Graph = SG.Graph;
  var Alg = SG.Algorithms;
  var D = SG.Domain;
  var Layout = SG.Layout;

  var STORAGE_KEY = 'sg.custom.stories.v1';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function App() {
    this.stories = SG.STORIES.map(function (s) { return { data: JSON.parse(JSON.stringify(s)), custom: false }; });
    this.selectedIndex = 0;
    this.graph = null;
    this.analysis = null;
    this.layout = null;
    this.tab = 'info';
    this.scene = null;
    this.highlightCycle = null;
    this._lastFitIndex = -1;
    this._loadCustomStories();
  }

  /* ------------------------------------------------------------------ */
  /* Пользовательские истории (localStorage)                             */
  /* ------------------------------------------------------------------ */

  App.prototype._loadCustomStories = function () {
    try {
      var raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var list = JSON.parse(raw);
      if (!Array.isArray(list)) return;
      var self = this;
      list.forEach(function (item) {
        try {
          var g = Graph.StoryGraph.fromJSON(item);
          if (!g.meta.custom) g.meta.custom = true;
          var data = g.toJSON();
          if (!self.stories.some(function (s) { return s.data.meta.id === data.meta.id; })) {
            self.stories.push({ data: data, custom: true });
          }
        } catch (e) { /* пропускаем повреждённую запись */ }
      });
    } catch (e) { /* localStorage недоступен — работаем без сохранения */ }
  };

  App.prototype._persistCustomStories = function () {
    try {
      var custom = this.stories.filter(function (s) { return s.custom; }).map(function (s) { return s.data; });
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify(custom));
    } catch (e) { /* переполнение или запрет хранилища — не критично */ }
  };

  App.prototype._currentEntry = function () {
    return this.stories[this.selectedIndex] || this.stories[0];
  };

  /* ------------------------------------------------------------------ */
  /* Запуск                                                              */
  /* ------------------------------------------------------------------ */

  App.prototype.init = function () {
    var self = this;
    this.el = {
      storyList: $('#story-list'),
      storyMeta: $('#story-meta'),
      canvas: $('#graph-canvas'),
      sidePanel: $('#side-panel'),
      tabs: $all('.sg-tab'),
      tabBody: $('#tab-body'),
      toast: $('#toast'),
      fileInput: $('#file-input'),
      sidebar: $('#sidebar')
    };

    this._bindTopbar();
    this._bindSidebar();
    this._bindTabs();
    this._bindPanelActions();
    this._bindKeyboard();

    this.scene = new SG.Scene.GraphScene(this.el.canvas, {
      onSelect: function (id) { self._onNodeSelected(id); },
      onSelectEdge: function (edge) { self._onEdgeSelected(edge); },
      onBackgroundClick: function () { self._onBackgroundClick(); },
      onNodeMoveEnd: function () {
        // Маршруты дуг уже пересчитаны сценой; здесь можно добавить
        // дополнительную реакцию (например, сохранение позиций).
      }
    });

    // Выбор истории из адресной строки (#story=hamlet), иначе первая.
    var fromHash = this._storyFromHash();
    var initIndex = 0;
    if (fromHash !== null) {
      for (var i = 0; i < this.stories.length; i++) {
        if (this.stories[i].data.meta.id === fromHash) { initIndex = i; break; }
      }
    }
    this.selectStory(initIndex, true);

    global.addEventListener('hashchange', function () {
      var id = self._storyFromHash();
      if (id === null) return;
      var idx = -1;
      self.stories.forEach(function (s, i) { if (s.data.meta.id === id) idx = i; });
      if (idx >= 0 && idx !== self.selectedIndex) self.selectStory(idx, true);
    });

    global.addEventListener('resize', function () {
      if (!self.scene || !self.layout) return;
      // При изменении размера окна подгоняем масштаб, только если пользователь
      // сам не масштабировал и не сдвигал граф.
      if (!self.scene._userInteraction) self.scene.fit();
    });
  };

  App.prototype._storyFromHash = function () {
    try {
      var m = /(?:^|[#&])story=([^&]+)/.exec(global.location.hash || '');
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  };

  /* ------------------------------------------------------------------ */
  /* Верхняя панель и сайдбар                                            */
  /* ------------------------------------------------------------------ */

  App.prototype._bindTopbar = function () {
    var self = this;
    var fileInput = this.el.fileInput;

    document.addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('[data-top]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-top');
      if (action === 'export') self.exportJSON();
      else if (action === 'import') fileInput.click();
      else if (action === 'new-story') self.createNewStory();
      else if (action === 'reset') self.resetCurrentStory();
      else if (action === 'print') global.print();
      else if (action === 'menu') self.el.sidebar.classList.toggle('is-open');
      else if (action === 'close-sidebar') self.el.sidebar.classList.remove('is-open');
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      self.importFile(file);
      fileInput.value = '';
    });
  };

  App.prototype._bindSidebar = function () {
    var self = this;
    this.el.storyList.addEventListener('click', function (ev) {
      var item = ev.target.closest ? ev.target.closest('[data-story-index]') : null;
      if (!item) return;
      var idx = parseInt(item.getAttribute('data-story-index'), 10);
      if (!isNaN(idx)) {
        self.selectStory(idx, false);
        self.el.sidebar.classList.remove('is-open');
      }
    });
  };

  App.prototype._bindTabs = function () {
    var self = this;
    this.el.tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        self.tab = tab.getAttribute('data-tab');
        self._renderTabs();
        self._renderPanel();
      });
    });
  };

  App.prototype._bindPanelActions = function () {
    var self = this;
    this.el.sidePanel.addEventListener('click', function (ev) {
      var el = ev.target.closest ? ev.target.closest('[data-action]') : null;
      if (!el) return;
      var action = el.getAttribute('data-action');
      var id = el.getAttribute('data-id');
      var edgeKey = el.getAttribute('data-edge');
      self._handleAction(action, { id: id, edge: edgeKey, el: el });
    });
  };

  App.prototype._bindKeyboard = function () {
    var self = this;
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (document.body.classList.contains('sg-modal-open')) return;
        self.scene.selection = null;
        self.scene._applySelection();
        self._onBackgroundClick();
      }
    });
  };

  /* ------------------------------------------------------------------ */
  /* Выбор истории и пересчёт модели                                     */
  /* ------------------------------------------------------------------ */

  App.prototype.selectStory = function (index, fromHash) {
    if (index < 0 || index >= this.stories.length) return;
    this.selectedIndex = index;
    this.highlightCycle = null;
    this.tab = 'info';

    this._rebuildGraph(true);
    this._renderStoryList();
    this._renderStoryMeta();
    this._renderTabs();

    try {
      var hash = '#story=' + encodeURIComponent(this.graph.meta.id);
      if (global.location.hash !== hash) {
        if (global.history && global.history.replaceState) {
          global.history.replaceState(null, '', hash);
        } else {
          global.location.hash = hash;
        }
      }
    } catch (e) { /* file:// в некоторых браузерах — не страшно */ }

    if (this.scene) this.scene.selectNode(null);
    if (fromHash) this.scene && this.scene.fit();
    this._renderPanel();
  };

  /**
   * Пересобирает граф, анализ и раскладку из данных текущей истории.
   * fitView — вписать граф в экран; иначе сохранить текущий вид.
   */
  App.prototype._rebuildGraph = function (fitView) {
    var entry = this._currentEntry();
    this.graph = new Graph.StoryGraph(entry.data);
    this.analysis = Alg.analyze(this.graph);

    var isSameStory = this._lastFitIndex === this.selectedIndex;
    var view = this._viewportSize();
    this.layout = Layout.compute(this.graph, { viewportW: view.w, viewportH: view.h });
    this._lastFitIndex = this.selectedIndex;

    if (this.scene) {
      var doFit = fitView || !isSameStory;
      this.scene.setGraph(this.graph, this.layout, doFit);
    }
  };

  App.prototype._viewportSize = function () {
    var canvas = this.el && this.el.canvas;
    var w = canvas && canvas.clientWidth ? canvas.clientWidth : 0;
    var h = canvas && canvas.clientHeight ? canvas.clientHeight : 0;
    return {
      w: w > 200 ? w : 1120,
      h: h > 200 ? h : 620
    };
  };

  /* ------------------------------------------------------------------ */
  /* Отрисовка сайдбара                                                  */
  /* ------------------------------------------------------------------ */

  App.prototype._renderStoryList = function () {
    var self = this;
    var html = '';
    this.stories.forEach(function (entry, i) {
      var m = entry.data.meta;
      var nodes = entry.data.nodes.length;
      var edges = entry.data.edges.length;
      html += '<li class="sg-story-item' + (i === self.selectedIndex ? ' is-active' : '') + '">' +
        '<button type="button" class="sg-story-btn" data-story-index="' + i + '">' +
        '  <span class="sg-story-title">' + D.esc(m.title) + '</span>' +
        '  <span class="sg-story-sub">' + (m.workAuthor ? D.esc(m.workAuthor) + ' · ' : '') + nodes + ' ' + D.plural(nodes, ['сцена', 'сцены', 'сцен']) + ' · ' + edges + ' ' + D.plural(edges, ['связь', 'связи', 'связей']) + '</span>' +
        (entry.custom ? '  <span class="sg-story-tag">моя история</span>' : '') +
        '</button>' +
        (entry.custom ? '<button type="button" class="sg-icon-btn sg-icon-btn--danger sg-story-del" data-action="delete-story" data-story-del="' + i + '" title="Удалить историю" aria-label="Удалить историю">✕</button>' : '') +
        '</li>';
    });
    this.el.storyList.innerHTML = html;

    // Обработчик удаления истории — отдельно, чтобы не всплывал к выбору.
    $all('[data-story-del]', this.el.storyList).forEach(function (btn) {
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var idx = parseInt(btn.getAttribute('data-story-del'), 10);
        self._deleteCustomStory(idx);
      });
    });
  };

  App.prototype._renderStoryMeta = function () {
    var m = this.graph.meta;
    var parts = [];
    if (m.type) parts.push(m.type);
    if (m.year) parts.push(m.year);
    document.title = 'Сюжетный граф — ' + m.title;
    this.el.storyMeta.innerHTML =
      '<span class="sg-story-meta-title" id="topbar-title">' + D.esc(m.title) + '</span>' +
      (parts.length ? '<span class="sg-story-meta-sub">' + D.esc(parts.join(' · ')) + '</span>' : '');
  };

  App.prototype._renderTabs = function () {
    var self = this;
    this.el.tabs.forEach(function (tab) {
      tab.classList.toggle('is-active', tab.getAttribute('data-tab') === self.tab);
    });
  };

  /* ------------------------------------------------------------------ */
  /* Отрисовка правой панели                                             */
  /* ------------------------------------------------------------------ */

  App.prototype._renderPanel = function () {
    var el = this.el.sidePanel;
    var scroll = el.scrollTop;
    var sel = this.scene ? this.scene.selection : null;

    if (this.tab === 'analysis') {
      el.innerHTML = SG.AnalysisPanel.renderAnalysis(this.graph, this.analysis);
    } else if (sel && sel.type === 'node') {
      var node = this.graph.node(sel.id);
      el.innerHTML = node
        ? SG.InfoPanel.renderNodeInfo(this.graph, node, this.analysis)
        : SG.InfoPanel.renderStoryInfo(this.graph, this.analysis);
    } else if (sel && sel.type === 'edge') {
      var edge = this._edgeByKey(sel.id);
      el.innerHTML = edge
        ? SG.InfoPanel.renderEdgeInfo(this.graph, edge, this.analysis)
        : SG.InfoPanel.renderStoryInfo(this.graph, this.analysis);
    } else {
      el.innerHTML = SG.InfoPanel.renderStoryInfo(this.graph, this.analysis);
    }
    el.scrollTop = scroll;
  };

  App.prototype._edgeByKey = function (key) {
    if (!key) return null;
    for (var i = 0; i < this.graph.edges.length; i++) {
      if (Graph.edgeKey(this.graph.edges[i].from, this.graph.edges[i].to) === key) return this.graph.edges[i];
    }
    return null;
  };

  /* ------------------------------------------------------------------ */
  /* События сцены                                                       */
  /* ------------------------------------------------------------------ */

  App.prototype._onNodeSelected = function (id) {
    this.tab = 'info';
    this._renderTabs();
    this.highlightCycle = null;
    this.scene.setHighlight(null);
    this._renderPanel();
  };

  App.prototype._onEdgeSelected = function (edge) {
    this.tab = 'info';
    this._renderTabs();
    this.highlightCycle = null;
    this.scene.setHighlight(null);
    this._renderPanel();
  };

  App.prototype._onBackgroundClick = function () {
    this.highlightCycle = null;
    if (this.scene) this.scene.setHighlight(null);
    this._renderPanel();
  };

  App.prototype._highlightCycle = function (cycle) {
    if (!cycle || !cycle.length) return;
    var ids = [];
    var edges = [];
    if (cycle.length === 1) {
      ids = [cycle[0]];
      edges = [cycle[0] + '->' + cycle[0]];
    } else {
      for (var i = 0; i < cycle.length; i++) {
        ids.push(cycle[i]);
        edges.push(cycle[i] + '->' + cycle[(i + 1) % cycle.length]);
      }
    }
    this.highlightCycle = cycle;
    this.scene.setHighlight(ids, edges);
    this._toast(cycle.length === 1
      ? 'Подсвечена петля: цикл длины 1'
      : 'Подсвечен цикл из ' + cycle.length + ' ' + D.plural(cycle.length, ['вершины', 'вершин', 'вершин']) + '. Нажмите на фон, чтобы снять подсветку.');
  };

  /* ------------------------------------------------------------------ */
  /* Действия панели                                                     */
  /* ------------------------------------------------------------------ */

  App.prototype._handleAction = function (action, ctx) {
    if (action === 'select-node') {
      var id = ctx.id;
      if (!this.graph.hasNode(id)) return;
      this.tab = 'info';
      this._renderTabs();
      this.scene.selectNode(id);
      var nd = this.layout.byId[id];
      if (nd) this._centerOnNode(nd);
      this._renderPanel();
    } else if (action === 'select-edge') {
      var key = ctx.edge;
      if (!this._edgeByKey(key)) return;
      this.tab = 'info';
      this._renderTabs();
      this.scene.selectEdge(key);
      this._renderPanel();
    } else if (action === 'back-to-story') {
      this.scene.selection = null;
      this.scene.selectNode(null);
      this.scene.setHighlight(null);
      this._renderPanel();
    } else if (action === 'highlight-cycle') {
      try {
        var cycle = JSON.parse(ctx.el.getAttribute('data-cycle'));
        this._highlightCycle(cycle);
      } catch (e) { /* ignore */ }
    } else if (action === 'add-node') {
      this._openAddNode();
    } else if (action === 'edit-node') {
      this._openEditNode(ctx.id);
    } else if (action === 'delete-node') {
      this._deleteNode(ctx.id);
    } else if (action === 'add-edge') {
      this._openAddEdge({});
    } else if (action === 'add-edge-from') {
      this._openAddEdge({ from: ctx.id, lockedFrom: true });
    } else if (action === 'add-edge-to') {
      this._openAddEdge({ to: ctx.id, lockedTo: true });
    } else if (action === 'edit-edge') {
      this._openEditEdge(ctx.edge);
    } else if (action === 'delete-edge') {
      this._deleteEdge(ctx.edge);
    } else if (action === 'edit-meta') {
      this._openEditMeta();
    }
  };

  App.prototype._centerOnNode = function (nd) {
    if (!this.scene) return;
    var svg = this.scene.svg;
    var w = svg.clientWidth;
    var h = svg.clientHeight;
    if (!w || !h) return;
    this.scene._tx = w / 2 - nd.x * this.scene._scale;
    this.scene._ty = h / 2 - nd.y * this.scene._scale;
    this.scene._applyTransform();
  };

  /* ------------------------------------------------------------------ */
  /* Операции редактирования                                             */
  /* ------------------------------------------------------------------ */

  App.prototype._commit = function (opts) {
    // Переносим правки в запись истории, затем пересчитываем анализ и панели.
    this._syncGraphToEntry();
    var entry = this._currentEntry();
    var savedSelection = this.scene ? this.scene.selection : null;
    this.graph = new Graph.StoryGraph(entry.data);
    this.analysis = Alg.analyze(this.graph);
    this.layout = Layout.compute(this.graph);
    this.scene.setGraph(this.graph, this.layout, false);
    if (opts && opts.selectNode) {
      this.scene.selection = { type: 'node', id: opts.selectNode };
      this.scene._applySelection();
    } else if (opts && opts.selectEdge) {
      this.scene.selection = { type: 'edge', id: opts.selectEdge };
      this.scene._applySelection();
    } else if (opts && opts.keepSelection && savedSelection) {
      if (savedSelection.type === 'node' && this.graph.hasNode(savedSelection.id)) {
        this.scene.selection = savedSelection;
        this.scene._applySelection();
      } else if (savedSelection.type === 'edge' && this._edgeByKey(savedSelection.id)) {
        this.scene.selection = savedSelection;
        this.scene._applySelection();
      }
    }
    this._afterMutation();
  };

  App.prototype._afterMutation = function () {
    var entry = this._currentEntry();
    if (entry.custom) this._persistCustomStories();
    this._renderStoryList();
    this._renderStoryMeta();
    this._renderTabs();
    this._renderPanel();
  };

  App.prototype._openAddNode = function () {
    var self = this;
    SG.Dialogs.openNodeForm({
      graph: this.graph,
      node: null,
      onSave: function (data) {
        var node = self.graph.addNode(data);
        // Автоматически связываем новую сцену с выбранной вершиной, если она выбрана.
        var sel = self.scene.selection;
        var linkedFrom = null;
        if (sel && sel.type === 'node' && self.graph.hasNode(sel.id) && sel.id !== node.id) {
          self.graph.addEdge(sel.id, node.id, 'lead', '');
          linkedFrom = self.graph.node(sel.id);
        }
        self._commit({ selectNode: node.id });
        self._toast(linkedFrom
          ? 'Сцена «' + node.title + '» добавлена и связана со сценой «' + linkedFrom.title + '».'
          : 'Сцена «' + node.title + '» добавлена.');
      }
    });
  };

  App.prototype._openEditNode = function (id) {
    var self = this;
    var node = this.graph.node(id);
    if (!node) return;
    SG.Dialogs.openNodeForm({
      graph: this.graph,
      node: node,
      onSave: function (data) {
        self.graph.updateNode(id, data);
        self._commit({ keepSelection: true });
        self._toast('Сцена сохранена.');
      }
    });
  };

  App.prototype._deleteNode = function (id) {
    var self = this;
    var node = this.graph.node(id);
    if (!node) return;
    var deg = this.graph.degree(id);
    SG.Dialogs.confirm({
      title: 'Удалить сцену?',
      message: 'Сцена «' + node.title + '» будет удалена вместе с ' + deg + ' ' +
        D.plural(deg, ['связью', 'связями', 'связями']) + '. Это действие можно отменить только кнопкой «Сбросить историю».',
      confirmLabel: 'Удалить',
      danger: true,
      onConfirm: function () {
        self.graph.removeNode(id);
        self._commit({});
        self._toast('Сцена удалена.');
      }
    });
  };

  App.prototype._openAddEdge = function (opts) {
    var self = this;
    if (this.graph.nodes.length === 0) {
      this._toast('Сначала добавьте хотя бы одну сцену.');
      return;
    }
    SG.Dialogs.openEdgeForm({
      graph: this.graph,
      edge: null,
      from: opts.from,
      to: opts.to,
      lockedFrom: opts.lockedFrom,
      lockedTo: opts.lockedTo,
      onSave: function (data) {
        var edge = self.graph.addEdge(data.from, data.to, data.kind, data.label);
        self._commit({ selectEdge: Graph.edgeKey(edge.from, edge.to) });
        self._toast('Связь добавлена.');
      }
    });
  };

  App.prototype._openEditEdge = function (key) {
    var self = this;
    var edge = this._edgeByKey(key);
    if (!edge) return;
    SG.Dialogs.openEdgeForm({
      graph: this.graph,
      edge: edge,
      onSave: function (data) {
        self.graph.updateEdge(edge.from, edge.to, { kind: data.kind, label: data.label });
        self._commit({ keepSelection: true });
        self._toast('Связь сохранена.');
      }
    });
  };

  App.prototype._deleteEdge = function (key) {
    var self = this;
    var edge = this._edgeByKey(key);
    if (!edge) return;
    var a = this.graph.node(edge.from);
    var b = this.graph.node(edge.to);
    SG.Dialogs.confirm({
      title: 'Удалить связь?',
      message: 'Связь «' + (a ? a.title : edge.from) + ' → ' + (b ? b.title : edge.to) + '» будет удалена.',
      confirmLabel: 'Удалить',
      danger: true,
      onConfirm: function () {
        self.graph.removeEdge(edge.from, edge.to);
        self._commit({});
        self._toast('Связь удалена.');
      }
    });
  };

  App.prototype._openEditMeta = function () {
    var self = this;
    SG.Dialogs.openMetaForm({
      meta: this.graph.meta,
      onSave: function (data) {
        Object.assign(self.graph.meta, data);
        self._syncGraphToEntry();
        self._commit({});
        self._toast('Параметры истории сохранены.');
      }
    });
  };

  /**
   * Переносит текущее состояние графа в запись истории (для редактируемых историй
   * и пользовательских историй). Встроенные истории тоже становятся редактируемыми
   * в текущей сессии.
   */
  App.prototype._syncGraphToEntry = function () {
    var entry = this._currentEntry();
    var json = this.graph.toJSON();
    json.meta.id = entry.data.meta.id;
    json.meta.custom = entry.custom || !!entry.data.meta.custom;
    entry.data = json;
    if (!entry.custom) {
      entry.edited = true;
    }
  };

  App.prototype._deleteCustomStory = function (index) {
    var self = this;
    var entry = this.stories[index];
    if (!entry || !entry.custom) return;
    SG.Dialogs.confirm({
      title: 'Удалить историю?',
      message: 'Пользовательская история «' + entry.data.meta.title + '» будет удалена из браузера безвозвратно.',
      confirmLabel: 'Удалить',
      danger: true,
      onConfirm: function () {
        self.stories.splice(index, 1);
        if (self.stories.length === 0) {
          self.stories.push({ data: JSON.parse(JSON.stringify(SG.STORIES[0])), custom: false });
        }
        if (self.selectedIndex >= self.stories.length) self.selectedIndex = self.stories.length - 1;
        if (index < self.selectedIndex) self.selectedIndex -= 1;
        self._persistCustomStories();
        self.selectStory(self.selectedIndex, true);
        self._toast('История удалена.');
      }
    });
  };

  App.prototype.resetCurrentStory = function () {
    var self = this;
    var entry = this._currentEntry();
    var id = entry.data.meta.id;
    var template = null;
    for (var i = 0; i < SG.STORIES.length; i++) {
      if (SG.STORIES[i].meta.id === id) { template = SG.STORIES[i]; break; }
    }
    if (!template && !entry.custom) return;
    SG.Dialogs.confirm({
      title: template ? 'Сбросить изменения?' : 'Удалить свою историю?',
      message: template
        ? 'Все правки истории «' + template.meta.title + '» будут отменены, граф вернётся к исходному виду.'
        : 'Это ваша собственная история — вернуть её к исходному состоянию нельзя, поэтому она будет удалена из браузера.',
      confirmLabel: template ? 'Сбросить' : 'Удалить',
      danger: true,
      onConfirm: function () {
        if (template) {
          entry.data = JSON.parse(JSON.stringify(template));
          self._persistCustomStories();
          self.selectStory(self.selectedIndex, true);
          self._toast('История восстановлена.');
        } else {
          self._deleteCustomStory(self.selectedIndex);
        }
      }
    });
  };

  /* ------------------------------------------------------------------ */
  /* Новая история, импорт, экспорт                                      */
  /* ------------------------------------------------------------------ */

  App.prototype.createNewStory = function () {
    var self = this;
    var metaId = Graph.makeMetaId('my-story');
    var blank = {
      meta: {
        id: metaId,
        title: 'Моя история',
        workAuthor: '',
        type: 'Своя история',
        year: '',
        description: '',
        insight: 'Это ваша собственная история: добавляйте сцены и связи кнопками в панели справа, переименуйте историю и опишите, что показывает её граф.',
        custom: true
      },
      nodes: [
        { id: 'v1', title: 'Начало', type: 'setup', chapter: '', characters: [], summary: 'С чего начинается ваша история?' },
        { id: 'v2', title: 'Событие', type: 'event', chapter: '', characters: [], summary: 'Что произошло дальше?' },
        { id: 'v3', title: 'Развязка', type: 'resolution', chapter: '', characters: [], summary: 'Чем всё закончилось?' }
      ],
      edges: [
        { from: 'v1', to: 'v2', kind: 'cause', label: 'завязка' },
        { from: 'v2', to: 'v3', kind: 'lead', label: 'развитие' }
      ]
    };
    var g = new Graph.StoryGraph(blank);
    this.stories.push({ data: g.toJSON(), custom: true });
    var idx = this.stories.length - 1;
    this._persistCustomStories();
    this.selectStory(idx, true);
    this._toast('Создана новая история. Переименуйте её и добавьте сцены.');
    this._openEditMeta();
  };

  App.prototype.exportJSON = function () {
    try {
      var data = this.graph.toJSON();
      data.meta.id = this._currentEntry().data.meta.id;
      data.meta.custom = true;
      var json = JSON.stringify(data, null, 2);
      var blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var slug = String(data.meta.title || 'story').toLowerCase()
        .replace(/[^a-zа-яё0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'story';
      a.href = url;
      a.download = 'story-graph-' + slug + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 100);
      this._toast('Граф сохранён в файл ' + a.download);
    } catch (e) {
      this._toast('Не удалось экспортировать: ' + (e.message || e));
    }
  };

  App.prototype.importFile = function (file) {
    var self = this;
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      this._toast('Файл слишком большой (максимум 2 МБ).');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var raw = JSON.parse(String(reader.result));
        var graph;
        try {
          graph = Graph.StoryGraph.fromJSON(raw);
        } catch (err) {
          SG.Dialogs.confirm({
            title: 'Файл не похож на сюжетный граф',
            message: (err.message || String(err)) + ' Импортировать его как новую пустую историю с этим названием?',
            confirmLabel: 'Импортировать как пустую',
            onConfirm: function () {
              self._importAsBlank(raw);
            }
          });
          return;
        }
        self._finishImport(graph.toJSON());
      } catch (e) {
        self._toast('Не удалось прочитать JSON: ' + (e.message || e));
      }
    };
    reader.onerror = function () {
      self._toast('Не удалось прочитать файл.');
    };
    reader.readAsText(file, 'utf-8');
  };

  App.prototype._importAsBlank = function (raw) {
    var title = raw && typeof raw === 'object' && raw.meta && raw.meta.title ? String(raw.meta.title).slice(0, 120) : 'Импортированная история';
    var blank = {
      meta: {
        id: Graph.makeMetaId('imported'),
        title: title,
        workAuthor: raw && raw.meta && raw.meta.workAuthor ? String(raw.meta.workAuthor).slice(0, 120) : '',
        type: raw && raw.meta && raw.meta.type ? String(raw.meta.type).slice(0, 40) : 'Импортированная история',
        year: raw && raw.meta && raw.meta.year ? String(raw.meta.year).slice(0, 20) : '',
        description: raw && raw.meta && raw.meta.description ? String(raw.meta.description).slice(0, 600) : '',
        insight: '',
        custom: true
      },
      nodes: [
        { id: 'v1', title: 'Начало', type: 'setup', chapter: '', characters: [], summary: '' },
        { id: 'v2', title: 'Событие', type: 'event', chapter: '', characters: [], summary: '' }
      ],
      edges: [{ from: 'v1', to: 'v2', kind: 'lead', label: '' }]
    };
    this._finishImport(new Graph.StoryGraph(blank).toJSON());
  };

  App.prototype._finishImport = function (data) {
    var meta = data.meta || {};
    meta.custom = true;
    if (!meta.id || this.stories.some(function (s) { return s.data.meta.id === meta.id; })) {
      meta.id = Graph.makeMetaId('imported');
    }
    data.meta = meta;
    var graph = new Graph.StoryGraph(data);
    this.stories.push({ data: graph.toJSON(), custom: true });
    var idx = this.stories.length - 1;
    this._persistCustomStories();
    this.selectStory(idx, true);
    this._toast('История «' + data.meta.title + '» импортирована: ' + data.nodes.length + ' ' +
      D.plural(data.nodes.length, ['сцена', 'сцены', 'сцен']) + ', ' + data.edges.length + ' ' +
      D.plural(data.edges.length, ['связь', 'связи', 'связей']) + '.');
  };

  /* ------------------------------------------------------------------ */
  /* Уведомления                                                         */
  /* ------------------------------------------------------------------ */

  App.prototype._toast = function (message) {
    var el = this.el.toast;
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 3400);
  };

  document.addEventListener('DOMContentLoaded', function () {
    var app = new App();
    app.init();
    SG.app = app;
  });
})(typeof window !== 'undefined' ? window : globalThis);
