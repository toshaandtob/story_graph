/*
 * Сюжетный граф — SVG-сцена графа: отрисовка, масштабирование, перетаскивание.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});
  var NS = 'http://www.w3.org/2000/svg';
  var MIN_SCALE = 0.25;
  var MAX_SCALE = 2.6;

  function svgEl(tag, attrs) {
    var el = document.createElementNS(NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (attrs[k] !== undefined && attrs[k] !== null) el.setAttribute(k, attrs[k]);
      });
    }
    return el;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function wrapTitle(text, maxChars, maxLines) {
    var words = String(text).trim().split(/\s+/);
    var lines = [];
    var cur = '';
    words.forEach(function (w) {
      if (!cur) cur = w;
      else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
      else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      var rest = lines.slice(maxLines - 1).join(' ');
      if (rest.length > maxChars) rest = rest.slice(0, maxChars - 1).trim() + '…';
      lines = lines.slice(0, maxLines - 1).concat([rest]);
    }
    return lines.length ? lines : [''];
  }

  /**
   * Сцена графа в контейнере.
   * options: { onSelect(id), onSelectEdge(edge), onBackgroundClick(), onNodeMove(id, x, y) }
   */
  function GraphScene(container, options) {
    this.container = container;
    this.options = options || {};
    this.graph = null;
    this.layout = null;
    this.selection = null; // { type: 'node'|'edge', id }
    this.showLabels = true;
    this._highlightNodes = null;
    this._highlightEdges = null;
    this._scale = 1;
    this._tx = 0;
    this._ty = 0;
    this._raf = 0;
    this._drag = null;
    this._pan = null;
    this._edgeDown = null;
    this._userInteraction = false;
    this._buildDom();
    this._bindEvents();
  }

  GraphScene.prototype._buildDom = function () {
    var self = this;
    var host = this.container;
    host.classList.add('sg-canvas-host');
    host.innerHTML = '';

    var svg = svgEl('svg', { class: 'sg-svg', role: 'img', 'aria-label': 'Сюжетный граф' });
    var defs = svgEl('defs');

    // Стрелки-маркеры для каждого вида связи.
    ['cause', 'lead', 'parallel', 'loop'].forEach(function (kind) {
      var style = root.Domain.edgeKind(kind);
      var marker = svgEl('marker', {
        id: 'sg-arrow-' + kind,
        viewBox: '0 0 10 10',
        refX: '8.6',
        refY: '5',
        markerWidth: '7',
        markerHeight: '7',
        orient: 'auto-start-reverse'
      });
      marker.appendChild(svgEl('path', { d: 'M 0 1 L 9 5 L 0 9 z', fill: style.color }));
      defs.appendChild(marker);
      var markerSel = svgEl('marker', {
        id: 'sg-arrow-sel-' + kind,
        viewBox: '0 0 10 10',
        refX: '8.6',
        refY: '5',
        markerWidth: '7.4',
        markerHeight: '7.4',
        orient: 'auto-start-reverse'
      });
      markerSel.appendChild(svgEl('path', { d: 'M 0 1 L 9 5 L 0 9 z', fill: '#0f172a' }));
      defs.appendChild(markerSel);
    });

    var viewport = svgEl('g', { class: 'sg-viewport' });
    var edgesRoot = svgEl('g', { class: 'sg-edges' });
    var edgeLabels = svgEl('g', { class: 'sg-edge-labels' });
    var nodesRoot = svgEl('g', { class: 'sg-nodes' });
    viewport.appendChild(edgesRoot);
    viewport.appendChild(edgeLabels);
    viewport.appendChild(nodesRoot);

    svg.appendChild(defs);
    svg.appendChild(viewport);

    var zoomBox = document.createElement('div');
    zoomBox.className = 'sg-zoom';
    zoomBox.innerHTML =
      '<button type="button" class="sg-zoom-btn" data-zoom="in" title="Приблизить" aria-label="Приблизить">+</button>' +
      '<button type="button" class="sg-zoom-btn" data-zoom="out" title="Отдалить" aria-label="Отдалить">−</button>' +
      '<button type="button" class="sg-zoom-btn" data-zoom="fit" title="Показать весь граф" aria-label="Показать весь граф">⤢</button>';

    var hint = document.createElement('div');
    hint.className = 'sg-canvas-hint';
    hint.textContent = 'Колесо мыши — масштаб · перетаскивание фона — сдвиг · вершины можно двигать';

    host.appendChild(svg);
    host.appendChild(zoomBox);
    host.appendChild(hint);

    this.svg = svg;
    this.viewport = viewport;
    this.edgesRoot = edgesRoot;
    this.edgeLabelsRoot = edgeLabels;
    this.nodesRoot = nodesRoot;

    zoomBox.addEventListener('click', function (ev) {
      var btn = ev.target.closest('[data-zoom]');
      if (!btn) return;
      var action = btn.getAttribute('data-zoom');
      if (action === 'in') self.zoomBy(1.25);
      else if (action === 'out') self.zoomBy(1 / 1.25);
      else self.fit();
    });
  };

  GraphScene.prototype._bindEvents = function () {
    var self = this;
    var svg = this.svg;

    // Масштабирование колесом мыши (включая трекпадные жесты с ctrlKey).
    svg.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var rect = svg.getBoundingClientRect();
      var cx = ev.clientX - rect.left;
      var cy = ev.clientY - rect.top;
      var factor = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0016));
      self.zoomAt(cx, cy, factor);
    }, { passive: false });

    svg.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      var edgeEl = ev.target.closest ? ev.target.closest('[data-edge-key]') : null;
      var nodeEl = ev.target.closest ? ev.target.closest('[data-node-id]') : null;

      if (nodeEl) {
        var id = nodeEl.getAttribute('data-node-id');
        var node = self.layout && self.layout.byId[id];
        if (!node) return;
        var pos = self._clientToGraph(ev.clientX, ev.clientY);
        self._drag = {
          id: id,
          dx: pos.x - node.x,
          dy: pos.y - node.y,
          moved: false,
          startX: ev.clientX,
          startY: ev.clientY,
          pointerId: ev.pointerId
        };
        if (svg.setPointerCapture) svg.setPointerCapture(ev.pointerId);
        ev.preventDefault();
        return;
      }

      if (edgeEl) {
        self._edgeDown = { key: edgeEl.getAttribute('data-edge-key'), x: ev.clientX, y: ev.clientY };
        return;
      }

      self._pan = {
        pointerId: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        tx: self._tx,
        ty: self._ty,
        moved: false
      };
      svg.classList.add('is-panning');
      if (svg.setPointerCapture) svg.setPointerCapture(ev.pointerId);
    });

    svg.addEventListener('pointermove', function (ev) {
      if (self._drag) {
        var d = self._drag;
        if (Math.abs(ev.clientX - d.startX) + Math.abs(ev.clientY - d.startY) > 3) {
          d.moved = true;
          self._userInteraction = true;
        }
        if (!d.moved) return;
        var pos = self._clientToGraph(ev.clientX, ev.clientY);
        var node = self.layout.byId[d.id];
        if (!node) return;
        node.x = clamp(pos.x - d.dx, 40, self.layout.width - 40);
        node.y = clamp(pos.y - d.dy, 40, self.layout.height - 40);
        if (!self._raf) {
          self._raf = requestAnimationFrame(function () {
            self._raf = 0;
            self._syncNodePosition(d.id);
            self._redrawEdges(d.id);
            if (self.options.onNodeMove) self.options.onNodeMove(d.id, node.x, node.y);
          });
        }
        return;
      }

      if (self._pan) {
        var p = self._pan;
        if (Math.abs(ev.clientX - p.startX) + Math.abs(ev.clientY - p.startY) > 4) p.moved = true;
        if (p.moved) {
          self._userInteraction = true;
          self._tx = p.tx + (ev.clientX - p.startX);
          self._ty = p.ty + (ev.clientY - p.startY);
          self._applyTransform();
        }
      }
    });

    function finishPointer(ev) {
      if (self._drag) {
        var d = self._drag;
        self._drag = null;
        if (!d.moved) {
          self.selection = { type: 'node', id: d.id };
          self._applySelection();
          if (self.options.onSelect) self.options.onSelect(d.id);
        } else {
          // После отпускания вершины пересчитываем маршруты всех дуг.
          if (self._raf) {
            cancelAnimationFrame(self._raf);
            self._raf = 0;
          }
          self._redrawEdges();
          if (self.options.onNodeMoveEnd) self.options.onNodeMoveEnd(d.id);
        }
      }
      if (self._edgeDown) {
        var ed = self._edgeDown;
        self._edgeDown = null;
        if (Math.abs(ev.clientX - ed.x) + Math.abs(ev.clientY - ed.y) < 6) {
          var edge = self._findEdge(ed.key);
          if (edge) {
            self.selection = { type: 'edge', id: ed.key };
            self._applySelection();
            if (self.options.onSelectEdge) self.options.onSelectEdge(edge);
          }
        }
      }
      if (self._pan) {
        var p = self._pan;
        self._pan = null;
        svg.classList.remove('is-panning');
        if (!p.moved) {
          self.selection = null;
          self._applySelection();
          if (self.options.onBackgroundClick) self.options.onBackgroundClick();
        }
      }
    }

    svg.addEventListener('pointerup', finishPointer);
    svg.addEventListener('pointercancel', function () {
      self._drag = null;
      self._pan = null;
      self._edgeDown = null;
      svg.classList.remove('is-panning');
    });

    // Двойной клик по фону — показать весь граф.
    svg.addEventListener('dblclick', function (ev) {
      if (!ev.target.closest || !ev.target.closest('[data-node-id]')) self.fit();
    });

    // При изменении размеров контейнера: первый показ — вписать граф,
    // дальнейшие изменения — только если пользователь не двигал граф сам.
    if (typeof ResizeObserver !== 'undefined') {
      var lastW = svg.clientWidth;
      var lastH = svg.clientHeight;
      this._resizeObserver = new ResizeObserver(function () {
        var w = svg.clientWidth;
        var h = svg.clientHeight;
        if (!w || !h || (w === lastW && h === lastH)) return;
        var first = lastW === 0 || lastH === 0;
        lastW = w;
        lastH = h;
        if (first || !self._userInteraction) self.fit();
      });
      this._resizeObserver.observe(svg);
    }
  };

  GraphScene.prototype._clientToGraph = function (clientX, clientY) {
    var rect = this.svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this._tx) / this._scale,
      y: (clientY - rect.top - this._ty) / this._scale
    };
  };

  GraphScene.prototype._applyTransform = function () {
    this.viewport.setAttribute('transform',
      'translate(' + Math.round(this._tx * 10) / 10 + ' ' + Math.round(this._ty * 10) / 10 + ') scale(' + Math.round(this._scale * 1000) / 1000 + ')');
  };

  GraphScene.prototype.zoomBy = function (factor) {
    var rect = this.svg.getBoundingClientRect();
    this.zoomAt(rect.width / 2, rect.height / 2, factor);
  };

  GraphScene.prototype.zoomAt = function (cx, cy, factor) {
    this._userInteraction = true;
    var next = clamp(this._scale * factor, MIN_SCALE, MAX_SCALE);
    var k = next / this._scale;
    this._tx = cx - (cx - this._tx) * k;
    this._ty = cy - (cy - this._ty) * k;
    this._scale = next;
    this._applyTransform();
  };

  GraphScene.prototype.fit = function () {
    this._userInteraction = false;
    if (!this.layout) return;
    var w = this.svg.clientWidth || this.container.clientWidth || 800;
    var h = this.svg.clientHeight || this.container.clientHeight || 520;
    if (!w || !h) return;
    var lw = Math.max(this.layout.width, 200);
    var lh = Math.max(this.layout.height, 160);
    var scale = Math.min(w / lw, h / lh, 1.15);
    scale = Math.max(scale, 0.2);
    this._scale = scale;
    this._tx = (w - lw * scale) / 2;
    this._ty = (h - lh * scale) / 2;
    this._applyTransform();
  };

  GraphScene.prototype._findEdge = function (key) {
    if (!this.layout) return null;
    for (var i = 0; i < this.layout.edges.length; i++) {
      if (this.layout.edges[i].key === key) return this.layout.edges[i];
    }
    return null;
  };

  /* ------------------------------------------------------------------ */
  /* Отрисовка                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Устанавливает граф и раскладку. fitView — вписать граф в экран.
   */
  GraphScene.prototype.setGraph = function (graph, layout, fitView) {
    this.graph = graph;
    this.layout = layout;
    if (fitView !== false) this._userInteraction = false;
    this.selection = null;
    this._highlightNodes = null;
    this._highlightEdges = null;
    this._render();
    if (fitView !== false) this.fit();
    else this._applyTransform();
  };

  GraphScene.prototype._render = function () {
    this.edgesRoot.innerHTML = '';
    this.edgeLabelsRoot.innerHTML = '';
    this.nodesRoot.innerHTML = '';
    if (!this.layout) return;

    var self = this;
    var layout = this.layout;

    layout.edges.forEach(function (ed) {
      var style = root.Domain.edgeKind(ed.kind);
      var isBack = !!(ed.isLoop || ed.isBack);

      var hit = svgEl('path', {
        d: ed.d,
        class: 'sg-edge-hit',
        'data-edge-key': ed.key,
        fill: 'none'
      });
      self.edgesRoot.appendChild(hit);

      var path = svgEl('path', {
        d: ed.d,
        class: 'sg-edge sg-edge--' + ed.kind + (isBack ? ' sg-edge--back' : ''),
        'data-edge-key': ed.key,
        fill: 'none',
        stroke: style.color,
        'stroke-width': style.width,
        'stroke-dasharray': style.dash.length ? style.dash.join(' ') : null,
        'marker-end': 'url(#sg-arrow-' + ed.kind + ')'
      });
      self.edgesRoot.appendChild(path);

      if (ed.label && self.showLabels) {
        var text = svgEl('text', {
          x: Math.round(ed.lx * 10) / 10,
          y: Math.round(ed.ly * 10) / 10,
          class: 'sg-edge-label',
          'text-anchor': ed.la || 'middle',
          'data-edge-key': ed.key
        });
        text.textContent = ed.label;
        self.edgeLabelsRoot.appendChild(text);
      }
    });

    layout.nodes.forEach(function (nd) {
      var g = svgEl('g', {
        class: 'sg-node',
        'data-node-id': nd.id,
        transform: 'translate(' + Math.round(nd.x * 10) / 10 + ' ' + Math.round(nd.y * 10) / 10 + ')'
      });
      var info = self.graph.node(nd.id) || { title: nd.id, type: 'event' };
      var style = root.Domain.nodeType(info.type);
      var lines = wrapTitle(info.title || nd.id, 19, 2);
      var boxH = nd.h;
      var titleStartY = lines.length > 1 ? -6 : 3;

      g.appendChild(svgEl('rect', {
        class: 'sg-node-box',
        x: -nd.w / 2,
        y: -boxH / 2,
        width: nd.w,
        height: boxH,
        rx: 12,
        ry: 12,
        fill: style.soft,
        stroke: style.color
      }));
      g.appendChild(svgEl('rect', {
        class: 'sg-node-accent',
        x: -nd.w / 2,
        y: -boxH / 2,
        width: 7,
        height: boxH,
        rx: 3.5,
        ry: 3.5,
        fill: style.color
      }));

      var badge = svgEl('text', {
        class: 'sg-node-index',
        x: -nd.w / 2 + 29,
        y: 4,
        fill: style.color
      });
      badge.textContent = String(self.graph.nodeIndex(nd.id));
      g.appendChild(badge);

      var titleEl = svgEl('text', {
        class: 'sg-node-title',
        x: -nd.w / 2 + 43,
        y: titleStartY
      });
      lines.forEach(function (line, i) {
        var tspan = svgEl('tspan', { x: -nd.w / 2 + 43, dy: i === 0 ? 0 : 14 });
        tspan.textContent = line;
        titleEl.appendChild(tspan);
      });
      g.appendChild(titleEl);

      var typeLabel = svgEl('text', {
        class: 'sg-node-type',
        x: nd.w / 2 - 10,
        y: boxH / 2 - 8,
        'text-anchor': 'end',
        fill: style.color
      });
      typeLabel.textContent = style.label;
      g.appendChild(typeLabel);

      g.appendChild(svgEl('rect', {
        class: 'sg-node-hit',
        x: -nd.w / 2,
        y: -boxH / 2,
        width: nd.w,
        height: boxH,
        rx: 12,
        fill: 'transparent'
      }));
      self.nodesRoot.appendChild(g);
    });

    this._applySelection();
    this._applyHighlight();
  };

  GraphScene.prototype._syncNodePosition = function (id) {
    var nd = this.layout && this.layout.byId[id];
    if (!nd) return;
    var nodes = this.nodesRoot.children;
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('data-node-id') === id) {
        nodes[i].setAttribute('transform', 'translate(' + Math.round(nd.x * 10) / 10 + ' ' + Math.round(nd.y * 10) / 10 + ')');
        break;
      }
    }
  };

  GraphScene.prototype._redrawEdges = function (draggedId) {
    if (!this.layout) return;
    if (draggedId) root.Layout.refreshEdges(this.layout, draggedId);
    else root.Layout.refreshEdges(this.layout);
    var byKey = Object.create(null);
    this.layout.edges.forEach(function (ed) { byKey[ed.key] = ed; });

    var paths = this.edgesRoot.children;
    for (var i = 0; i < paths.length; i++) {
      var key = paths[i].getAttribute('data-edge-key');
      if (byKey[key]) paths[i].setAttribute('d', byKey[key].d);
    }
    var labels = this.edgeLabelsRoot.children;
    for (var j = 0; j < labels.length; j++) {
      var key2 = labels[j].getAttribute('data-edge-key');
      var ed = byKey[key2];
      if (ed) {
        labels[j].setAttribute('x', Math.round(ed.lx * 10) / 10);
        labels[j].setAttribute('y', Math.round(ed.ly * 10) / 10);
        labels[j].setAttribute('text-anchor', ed.la || 'middle');
      }
    }
  };

  GraphScene.prototype._applySelection = function () {
    var sel = this.selection;
    var nodes = this.nodesRoot.children;
    for (var i = 0; i < nodes.length; i++) {
      var isSel = !!(sel && sel.type === 'node' && sel.id === nodes[i].getAttribute('data-node-id'));
      nodes[i].classList.toggle('is-selected', isSel);
    }
    var paths = this.edgesRoot.children;
    for (var j = 0; j < paths.length; j++) {
      var el = paths[j];
      var key = el.getAttribute('data-edge-key');
      var cls = el.getAttribute('class') || '';
      if (cls.indexOf('sg-edge-hit') !== -1) continue;
      var isSelEdge = !!(sel && sel.type === 'edge' && sel.id === key);
      el.classList.toggle('is-selected', isSelEdge);
      var m = cls.match(/sg-edge--(\w+)/);
      var kind = m ? m[1] : 'lead';
      el.setAttribute('marker-end', 'url(#sg-arrow-' + (isSelEdge ? 'sel-' : '') + kind + ')');
    }
  };

  GraphScene.prototype.selectNode = function (id) {
    if (!id || !this.layout || !this.layout.byId[id]) {
      this.selection = null;
    } else {
      this.selection = { type: 'node', id: id };
    }
    this._applySelection();
  };

  GraphScene.prototype.selectEdge = function (key) {
    if (!key || !this._findEdge(key)) {
      this.selection = null;
    } else {
      this.selection = { type: 'edge', id: key };
    }
    this._applySelection();
  };

  /**
   * Подсветка: setNodes — массив id вершин, setEdges — массив ключей дуг.
   * Всё остальное приглушается. null снимает подсветку.
   */
  GraphScene.prototype.setHighlight = function (setNodes, setEdges) {
    if (!setNodes && !setEdges) {
      this._highlightNodes = null;
      this._highlightEdges = null;
    } else {
      var hn = Object.create(null);
      var he = Object.create(null);
      (setNodes || []).forEach(function (id) { hn[id] = true; });
      (setEdges || []).forEach(function (k) { he[k] = true; });
      this._highlightNodes = hn;
      this._highlightEdges = he;
    }
    this._applyHighlight();
  };

  GraphScene.prototype._applyHighlight = function () {
    var show = !!(this._highlightNodes || this._highlightEdges);
    var hn = this._highlightNodes || {};
    var he = this._highlightEdges || {};

    var nodes = this.nodesRoot.children;
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute('data-node-id');
      nodes[i].classList.toggle('is-dim', show && !hn[id]);
      nodes[i].classList.toggle('is-hot', show && !!hn[id]);
    }
    var paths = this.edgesRoot.children;
    for (var j = 0; j < paths.length; j++) {
      var el = paths[j];
      var cls = el.getAttribute('class') || '';
      var key = el.getAttribute('data-edge-key');
      if (cls.indexOf('sg-edge-hit') !== -1) {
        el.style.pointerEvents = show ? (he[key] ? 'stroke' : 'none') : '';
        continue;
      }
      el.classList.toggle('is-dim', show && !he[key]);
      el.classList.toggle('is-hot', show && !!he[key]);
    }
    var labels = this.edgeLabelsRoot.children;
    for (var k = 0; k < labels.length; k++) {
      var lk = labels[k].getAttribute('data-edge-key');
      labels[k].classList.toggle('is-dim', show && !he[lk]);
    }
  };

  GraphScene.prototype.destroy = function () {
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this.container.innerHTML = '';
  };

  root.Scene = { GraphScene: GraphScene, wrapTitle: wrapTitle };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.Scene;
  }
})(typeof window !== 'undefined' ? window : globalThis);
