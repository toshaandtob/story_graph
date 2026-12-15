/*
 * Сюжетный граф — учебный проект по дискретным моделям в информатике.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 *
 * Модуль ядра: структура данных «сюжетный граф» (ориентированный граф сцен).
 * Работает и в браузере (window.SG.Graph), и в Node.js (module.exports) для тестов.
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});

  var NODE_TYPE_KEYS = ['setup', 'event', 'conflict', 'twist', 'climax', 'resolution', 'epilogue'];
  var EDGE_KIND_KEYS = ['cause', 'lead', 'parallel', 'loop'];
  var ID_RE = /^[\w\u0400-\u04FF-]+$/;
  var EDGE_SEP = '->';

  function edgeKey(from, to) {
    return from + EDGE_SEP + to;
  }

  function normalizeNodeType(type) {
    return NODE_TYPE_KEYS.indexOf(type) !== -1 ? type : 'event';
  }

  function normalizeEdgeKind(kind) {
    return EDGE_KIND_KEYS.indexOf(kind) !== -1 ? kind : 'lead';
  }

  function cleanLine(value, max) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/\s+/g, ' ').trim().slice(0, max || 400);
  }

  function cleanTitle(value) {
    return cleanLine(value, 80);
  }

  function cleanId(value) {
    var id = cleanLine(value, 64);
    return ID_RE.test(id) ? id : '';
  }

  function cleanList(value, maxItem) {
    var list = [];
    if (Array.isArray(value)) list = value;
    else if (typeof value === 'string') list = value.split(',');
    var seen = {};
    list.forEach(function (item) {
      var s = cleanLine(item, maxItem || 40);
      if (s && !seen[s]) {
        seen[s] = true;
      }
    });
    var out = [];
    list.forEach(function (item) {
      var s = cleanLine(item, maxItem || 40);
      if (s && out.indexOf(s) === -1) out.push(s);
    });
    return out;
  }

  function makeMetaId(prefix) {
    var rand = Math.floor(Math.random() * 46656).toString(36);
    return (prefix || 'story') + '-' + Date.now().toString(36) + '-' + rand;
  }

  /* ------------------------------------------------------------------ */
  /* StoryGraph                                                          */
  /* ------------------------------------------------------------------ */

  function StoryGraph(data) {
    data = data || {};
    var metaIn = data.meta && typeof data.meta === 'object' ? data.meta : {};
    this.meta = {
      id: cleanLine(metaIn.id, 64) || makeMetaId('story'),
      title: cleanLine(metaIn.title, 120) || 'Без названия',
      workAuthor: cleanLine(metaIn.workAuthor, 120),
      type: cleanLine(metaIn.type, 40) || 'История',
      year: cleanLine(metaIn.year, 20),
      description: cleanLine(metaIn.description, 600),
      insight: cleanLine(metaIn.insight, 600),
      custom: !!metaIn.custom
    };
    // Сохраняем необязательные дополнительные поля метаданных (например, ссылку на источник).
    var self = this;
    Object.keys(metaIn).forEach(function (k) {
      if (!(k in self.meta) && (typeof metaIn[k] === 'string' || typeof metaIn[k] === 'number' || typeof metaIn[k] === 'boolean')) {
        self.meta[k] = metaIn[k];
      }
    });

    this.nodes = [];
    this.edges = [];
    this._nodeCounter = 0;

    var srcNodes = Array.isArray(data.nodes) ? data.nodes : [];
    srcNodes.forEach(function (n) {
      self._pushRawNode(n);
    });
    var srcEdges = Array.isArray(data.edges) ? data.edges : [];
    srcEdges.forEach(function (e) {
      self._pushRawEdge(e);
    });
  }

  StoryGraph.prototype._pushRawNode = function (n) {
    n = n || {};
    var id = cleanId(n.id) || this._nextNodeId();
    if (this.hasNode(id)) {
      id = this._nextNodeId();
    }
    this.nodes.push({
      id: id,
      title: cleanTitle(n.title) || 'Сцена ' + (this.nodes.length + 1),
      summary: cleanLine(n.summary, 600),
      type: normalizeNodeType(n.type),
      characters: cleanList(n.characters, 40),
      chapter: cleanLine(n.chapter, 60)
    });
  };

  StoryGraph.prototype._pushRawEdge = function (e) {
    e = e || {};
    var from = String(e.from === undefined || e.from === null ? '' : e.from);
    var to = String(e.to === undefined || e.to === null ? '' : e.to);
    if (!this.hasNode(from) || !this.hasNode(to)) {
      throw new Error('Дуга ссылается на несуществующую сцену: ' + from + ' → ' + to);
    }
    if (this.getEdge(from, to)) {
      throw new Error('В графе уже есть дуга ' + from + ' → ' + to + ' (повторяющиеся дуги не поддерживаются).');
    }
    this.edges.push({
      from: from,
      to: to,
      kind: normalizeEdgeKind(e.kind),
      label: cleanLine(e.label, 60)
    });
  };

  StoryGraph.prototype._nextNodeId = function () {
    var id;
    do {
      this._nodeCounter += 1;
      id = 'n' + this._nodeCounter;
    } while (this.hasNode(id));
    return id;
  };

  StoryGraph.prototype.hasNode = function (id) {
    return this.node(id) !== null;
  };

  StoryGraph.prototype.node = function (id) {
    for (var i = 0; i < this.nodes.length; i++) {
      if (this.nodes[i].id === id) return this.nodes[i];
    }
    return null;
  };

  StoryGraph.prototype.nodeIndex = function (id) {
    for (var i = 0; i < this.nodes.length; i++) {
      if (this.nodes[i].id === id) return i + 1;
    }
    return -1;
  };

  StoryGraph.prototype.getEdge = function (from, to) {
    for (var i = 0; i < this.edges.length; i++) {
      if (this.edges[i].from === from && this.edges[i].to === to) return this.edges[i];
    }
    return null;
  };

  StoryGraph.prototype.hasEdge = function (from, to) {
    return this.getEdge(from, to) !== null;
  };

  /**
   * Добавляет сцену. Возвращает созданный объект вершины.
   */
  StoryGraph.prototype.addNode = function (data) {
    data = data || {};
    var title = cleanTitle(data.title);
    if (!title) throw new Error('У сцены должно быть название.');
    var id = cleanId(data.id);
    if (!id || this.hasNode(id)) id = this._nextNodeId();
    var node = {
      id: id,
      title: title,
      summary: cleanLine(data.summary, 600),
      type: normalizeNodeType(data.type),
      characters: cleanList(data.characters, 40),
      chapter: cleanLine(data.chapter, 60)
    };
    this.nodes.push(node);
    return node;
  };

  StoryGraph.prototype.updateNode = function (id, patch) {
    var node = this.node(id);
    if (!node) throw new Error('Сцена не найдена: ' + id);
    patch = patch || {};
    if ('title' in patch) {
      var t = cleanTitle(patch.title);
      if (!t) throw new Error('У сцены должно быть название.');
      node.title = t;
    }
    if ('summary' in patch) node.summary = cleanLine(patch.summary, 600);
    if ('type' in patch) node.type = normalizeNodeType(patch.type);
    if ('characters' in patch) node.characters = cleanList(patch.characters, 40);
    if ('chapter' in patch) node.chapter = cleanLine(patch.chapter, 60);
    return node;
  };

  /**
   * Удаляет сцену вместе со всеми инцидентными дугами.
   */
  StoryGraph.prototype.removeNode = function (id) {
    var idx = -1;
    for (var i = 0; i < this.nodes.length; i++) {
      if (this.nodes[i].id === id) { idx = i; break; }
    }
    if (idx === -1) return null;
    this.nodes.splice(idx, 1);
    var removedEdges = 0;
    var self = this;
    var kept = this.edges.filter(function (e) {
      if (e.from === id || e.to === id) { removedEdges += 1; return false; }
      return true;
    });
    this.edges = kept;
    return { removedEdges: removedEdges };
  };

  /**
   * Добавляет дугу from → to. Бросает понятную ошибку при конфликте.
   */
  StoryGraph.prototype.addEdge = function (from, to, kind, label) {
    if (!this.hasNode(from) || !this.hasNode(to)) {
      throw new Error('Нельзя создать связь: сцена не найдена.');
    }
    if (this.hasEdge(from, to)) {
      throw new Error('Такая связь уже существует.');
    }
    var edge = {
      from: from,
      to: to,
      kind: normalizeEdgeKind(kind),
      label: cleanLine(label, 60)
    };
    this.edges.push(edge);
    return edge;
  };

  StoryGraph.prototype.updateEdge = function (from, to, patch) {
    var edge = this.getEdge(from, to);
    if (!edge) throw new Error('Связь не найдена.');
    patch = patch || {};
    if ('kind' in patch) edge.kind = normalizeEdgeKind(patch.kind);
    if ('label' in patch) edge.label = cleanLine(patch.label, 60);
    return edge;
  };

  StoryGraph.prototype.removeEdge = function (from, to) {
    for (var i = 0; i < this.edges.length; i++) {
      if (this.edges[i].from === from && this.edges[i].to === to) {
        this.edges.splice(i, 1);
        return true;
      }
    }
    return false;
  };

  StoryGraph.prototype.removeEdgeByKey = function (key) {
    for (var i = 0; i < this.edges.length; i++) {
      if (edgeKey(this.edges[i].from, this.edges[i].to) === key) {
        this.edges.splice(i, 1);
        return true;
      }
    }
    return false;
  };

  /**
   * Входящие и исходящие дуги вершины. Петля входит в оба списка.
   */
  StoryGraph.prototype.edgesOf = function (id) {
    var incoming = [];
    var outgoing = [];
    for (var i = 0; i < this.edges.length; i++) {
      var e = this.edges[i];
      if (e.from === id) outgoing.push(e);
      if (e.to === id) incoming.push(e);
    }
    return { incoming: incoming, outgoing: outgoing };
  };

  StoryGraph.prototype.outDegree = function (id) {
    var c = 0;
    for (var i = 0; i < this.edges.length; i++) if (this.edges[i].from === id) c++;
    return c;
  };

  StoryGraph.prototype.inDegree = function (id) {
    var c = 0;
    for (var i = 0; i < this.edges.length; i++) if (this.edges[i].to === id) c++;
    return c;
  };

  /**
   * Степень вершины в ориентированном графе: deg = deg⁻ + deg⁺.
   * Петля добавляет по единице к полустепени захода и исхода (итого +2).
   */
  StoryGraph.prototype.degree = function (id) {
    return this.inDegree(id) + this.outDegree(id);
  };

  StoryGraph.prototype.predecessors = function (id) {
    var out = [];
    for (var i = 0; i < this.edges.length; i++) {
      if (this.edges[i].to === id) out.push(this.edges[i].from);
    }
    return out;
  };

  StoryGraph.prototype.successors = function (id) {
    var out = [];
    for (var i = 0; i < this.edges.length; i++) {
      if (this.edges[i].from === id) out.push(this.edges[i].to);
    }
    return out;
  };

  StoryGraph.prototype.toJSON = function () {
    var meta = {};
    var self = this;
    Object.keys(this.meta).forEach(function (k) { meta[k] = self.meta[k]; });
    return {
      meta: meta,
      nodes: this.nodes.map(function (n) {
        return {
          id: n.id,
          title: n.title,
          summary: n.summary,
          type: n.type,
          characters: n.characters.slice(),
          chapter: n.chapter
        };
      }),
      edges: this.edges.map(function (e) {
        return { from: e.from, to: e.to, kind: e.kind, label: e.label };
      })
    };
  };

  StoryGraph.prototype.clone = function () {
    return StoryGraph.fromJSON(this.toJSON());
  };

  /**
   * Строгая загрузка из JSON с понятными сообщениями об ошибках.
   */
  StoryGraph.fromJSON = function (raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('Ожидается JSON-объект с полями meta, nodes, edges.');
    }
    var nodesIn = raw.nodes;
    if (!Array.isArray(nodesIn) || nodesIn.length === 0) {
      throw new Error('В файле нет сцен: массив "nodes" пуст или отсутствует.');
    }
    if (nodesIn.length > 200) {
      throw new Error('Слишком много сцен (больше 200) — для учебного графа это перебор.');
    }
    var metaIn = raw.meta && typeof raw.meta === 'object' && !Array.isArray(raw.meta) ? raw.meta : {};
    var meta = {
      id: cleanLine(metaIn.id, 64),
      title: cleanLine(metaIn.title, 120),
      workAuthor: cleanLine(metaIn.workAuthor, 120),
      type: cleanLine(metaIn.type, 40),
      year: cleanLine(metaIn.year, 20),
      description: cleanLine(metaIn.description, 600),
      insight: cleanLine(metaIn.insight, 600),
      custom: !!metaIn.custom
    };

    var seen = {};
    var nodes = nodesIn.map(function (n, i) {
      if (!n || typeof n !== 'object' || Array.isArray(n)) {
        throw new Error('Сцена №' + (i + 1) + ': ожидается объект.');
      }
      var id = cleanId(n.id);
      if (n.id !== undefined && n.id !== null && String(n.id).trim() !== '' && !id) {
        throw new Error('Сцена №' + (i + 1) + ': недопустимый идентификатор "' + String(n.id).slice(0, 24) +
          '". Можно использовать буквы, цифры, дефис и подчёркивание.');
      }
      if (!id || seen[id]) id = 'v' + (i + 1);
      while (seen[id]) id = id + '_';
      seen[id] = true;
      var title = cleanTitle(n.title);
      if (!title) {
        throw new Error('Сцена №' + (i + 1) + ': не указано название (поле "title").');
      }
      return {
        id: id,
        title: title,
        summary: cleanLine(n.summary, 600),
        type: normalizeNodeType(n.type),
        characters: cleanList(n.characters, 40),
        chapter: cleanLine(n.chapter, 60)
      };
    });

    var edgesIn = raw.edges === undefined || raw.edges === null ? [] : raw.edges;
    if (!Array.isArray(edgesIn)) {
      throw new Error('Поле "edges" должно быть массивом связей.');
    }
    var edgeSeen = {};
    var edges = edgesIn.map(function (e, i) {
      if (!e || typeof e !== 'object' || Array.isArray(e)) {
        throw new Error('Связь №' + (i + 1) + ': ожидается объект {from, to, kind, label}.');
      }
      var from = String(e.from === undefined || e.from === null ? '' : e.from);
      var to = String(e.to === undefined || e.to === null ? '' : e.to);
      if (!seen[from] || !seen[to]) {
        throw new Error('Связь №' + (i + 1) + ': указана несуществующая сцена (' + from + ' → ' + to + ').');
      }
      var key = edgeKey(from, to);
      if (edgeSeen[key]) {
        throw new Error('Связь №' + (i + 1) + ': дуга ' + from + ' → ' + to + ' уже встречалась.');
      }
      edgeSeen[key] = true;
      return {
        from: from,
        to: to,
        kind: normalizeEdgeKind(e.kind),
        label: cleanLine(e.label, 60)
      };
    });

    var graph = new StoryGraph({ meta: meta, nodes: [], edges: [] });
    graph.meta = Object.assign(graph.meta, meta, {
      id: meta.id || makeMetaId('story'),
      title: meta.title || 'Без названия',
      type: meta.type || 'История'
    });
    graph.nodes = nodes;
    graph.edges = edges;
    return graph;
  };

  root.Graph = {
    StoryGraph: StoryGraph,
    NODE_TYPE_KEYS: NODE_TYPE_KEYS,
    EDGE_KIND_KEYS: EDGE_KIND_KEYS,
    edgeKey: edgeKey,
    normalizeNodeType: normalizeNodeType,
    normalizeEdgeKind: normalizeEdgeKind,
    makeMetaId: makeMetaId
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.Graph;
  }
})(typeof window !== 'undefined' ? window : globalThis);
