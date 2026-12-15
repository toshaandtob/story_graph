/*
 * Минимальный DOM-шим для интеграционных тестов приложения без браузера.
 * Не полноценный jsdom: поддерживается ровно то, что использует «Сюжетный граф».
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');

var VOID_TAGS = {
  area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1,
  link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1
};

function decodeEntities(s) {
  return String(s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

function splitTopLevel(str, sep) {
  var out = [];
  var depth = 0;
  var quote = null;
  var cur = '';
  for (var i = 0; i < str.length; i++) {
    var ch = str[i];
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') { depth++; cur += ch; continue; }
    if (ch === ')' || ch === ']') { depth--; cur += ch; continue; }
    if (depth === 0 && (sep === ' ' ? /\s/.test(ch) : ch === sep)) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseSelectorPart(part) {
  var res = { tag: null, id: null, classes: [], attrs: [], pseudoChecked: false };
  var s = part;
  if (/:checked$/.test(s)) {
    res.pseudoChecked = true;
    s = s.replace(/:checked$/, '');
  }
  var m = /^([a-zA-Z][\w-]*)/.exec(s);
  if (m) {
    res.tag = m[1].toLowerCase();
    s = s.slice(m[0].length);
  }
  var re = /([#.])([\w-]+)|\[([\w-]+)(?:(\*?=)(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g;
  while ((m = re.exec(s))) {
    if (m[1] === '#') res.id = m[2];
    else if (m[1] === '.') res.classes.push(m[2]);
    else {
      res.attrs.push({
        name: m[3],
        op: m[4] || null,
        value: m[5] !== undefined ? m[5] : (m[6] !== undefined ? m[6] : (m[7] !== undefined ? m[7] : null))
      });
    }
  }
  return res;
}

function matchesSingle(el, part) {
  if (!el || el.nodeType !== 1) return false;
  var p = parseSelectorPart(part);
  if (p.tag && el._tag !== p.tag) return false;
  if (p.id && el._attrs.id !== p.id) return false;
  for (var i = 0; i < p.classes.length; i++) {
    if (!el.classList.contains(p.classes[i])) return false;
  }
  for (var j = 0; j < p.attrs.length; j++) {
    var a = p.attrs[j];
    var val = el.getAttribute(a.name);
    if (val === null) return false;
    if (a.op === '=' && val !== a.value) return false;
    if (a.op === '*=' && val.indexOf(a.value) === -1) return false;
  }
  if (p.pseudoChecked && !el.checked) return false;
  return true;
}

function matchesSelector(el, selector) {
  var groups = splitTopLevel(selector.trim(), ',');
  for (var g = 0; g < groups.length; g++) {
    var parts = splitTopLevel(groups[g], ' ');
    if (!parts.length) continue;
    if (!matchesSingle(el, parts[parts.length - 1])) continue;
    var node = el.parentNode;
    var idx = parts.length - 2;
    while (idx >= 0 && node && node.nodeType === 1) {
      if (matchesSingle(node, parts[idx])) idx--;
      node = node.parentNode;
    }
    if (idx < 0) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* События                                                             */
/* ------------------------------------------------------------------ */

function createEvent(type, props) {
  var ev = {
    type: type,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    _stopped: false,
    preventDefault: function () { ev.defaultPrevented = true; },
    stopPropagation: function () { ev._stopped = true; },
    stopImmediatePropagation: function () { ev._stopped = true; ev._immediateStopped = true; }
  };
  if (props) Object.keys(props).forEach(function (k) { ev[k] = props[k]; });
  return ev;
}

function EventTargetShim() {}

EventTargetShim.prototype.addEventListener = function (type, fn, opts) {
  if (!this._listeners) this._listeners = {};
  if (!this._listeners[type]) this._listeners[type] = [];
  this._listeners[type].push({ fn: fn, capture: !!(opts === true || (opts && opts.capture)) });
};

EventTargetShim.prototype.removeEventListener = function (type, fn) {
  if (!this._listeners || !this._listeners[type]) return;
  this._listeners[type] = this._listeners[type].filter(function (l) { return l.fn !== fn; });
};

EventTargetShim.prototype._invoke = function (ev, capture) {
  if (!this._listeners || !this._listeners[ev.type]) return;
  var ls = this._listeners[ev.type].slice();
  for (var i = 0; i < ls.length; i++) {
    if (ls[i].capture !== capture) continue;
    ls[i].fn.call(this, ev);
    if (ev._stopped || ev._immediateStopped) break;
  }
};

EventTargetShim.prototype.dispatchEvent = function (ev) {
  ev.target = this;
  var pathNodes = [];
  var cur = this;
  while (cur) {
    pathNodes.push(cur);
    cur = cur.parentNode || (cur._isDocument ? null : cur._ownerDocument || null);
  }
  // У окна (window) событий DOM нет — цепочка заканчивается документом.
  var captureOrder = pathNodes.slice().reverse();
  for (var i = 0; i < captureOrder.length; i++) {
    if (captureOrder[i]._invoke) captureOrder[i]._invoke(ev, true);
    if (ev._stopped) return !ev.defaultPrevented;
  }
  for (var j = 0; j < pathNodes.length; j++) {
    if (pathNodes[j]._invoke) pathNodes[j]._invoke(ev, false);
    if (ev._stopped) break;
  }
  return !ev.defaultPrevented;
};

/* ------------------------------------------------------------------ */
/* Элемент                                                             */
/* ------------------------------------------------------------------ */

function ClassList(el) { this._el = el; }
ClassList.prototype._arr = function () {
  var v = this._el._attrs['class'];
  return v ? v.split(/\s+/).filter(Boolean) : [];
};
ClassList.prototype._set = function (arr) { this._el._attrs['class'] = arr.join(' '); };
ClassList.prototype.contains = function (c) { return this._arr().indexOf(c) !== -1; };
ClassList.prototype.add = function () {
  var arr = this._arr();
  for (var i = 0; i < arguments.length; i++) if (arr.indexOf(arguments[i]) === -1) arr.push(arguments[i]);
  this._set(arr);
};
ClassList.prototype.remove = function () {
  var arr = this._arr();
  for (var i = 0; i < arguments.length; i++) {
    var idx = arr.indexOf(arguments[i]);
    if (idx !== -1) arr.splice(idx, 1);
  }
  this._set(arr);
};
ClassList.prototype.toggle = function (c, force) {
  var has = this.contains(c);
  var want = force === undefined ? !has : !!force;
  if (want && !has) this.add(c);
  else if (!want && has) this.remove(c);
  return want;
};

function NodeShim(doc) {
  EventTargetShim.call(this);
  this.nodeType = 1;
  this._ownerDocument = doc;
  this._tag = 'div';
  this._attrs = {};
  this.childNodes = [];
  this.parentNode = null;
  this.style = {};
  this._value = undefined;
  this._checked = undefined;
  this._selected = undefined;
  this._textContent = '';
  this._listeners = {};
}
NodeShim.prototype = Object.create(EventTargetShim.prototype);
NodeShim.prototype.constructor = NodeShim;

Object.defineProperties(NodeShim.prototype, {
  className: {
    get: function () { return this._attrs['class'] || ''; },
    set: function (v) { this._attrs['class'] = String(v); }
  },
  children: {
    get: function () {
      return this.childNodes.filter(function (n) { return n.nodeType === 1; });
    }
  },
  firstChild: { get: function () { return this.childNodes[0] || null; } },
  parentElement: { get: function () { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; } },
  tagName: { get: function () { return this._tag.toUpperCase(); } },
  id: {
    get: function () { return this._attrs.id || ''; },
    set: function (v) { this._attrs.id = String(v); }
  },
  value: {
    get: function () {
      if (this._value !== undefined) return this._value;
      if (this._tag === 'select') {
        var opts = this.querySelectorAll('option');
        for (var i = 0; i < opts.length; i++) if (opts[i].selected) return opts[i].value;
        return opts.length ? opts[0].value : '';
      }
      if (this._tag === 'textarea') return this._textContent || '';
      return this._attrs.value !== undefined ? this._attrs.value : '';
    },
    set: function (v) { this._value = String(v); }
  },
  checked: {
    get: function () {
      if (this._checked !== undefined) return this._checked;
      return this._attrs.checked !== undefined;
    },
    set: function (v) {
      this._checked = !!v;
      // Радиокнопки с одинаковым name в одной форме взаимно исключают друг друга.
      if (v && this._tag === 'input' && this._attrs.type === 'radio' && this._attrs.name) {
        var top = this;
        while (top.parentNode) top = top.parentNode;
        var radios = top.querySelectorAll('input');
        for (var i = 0; i < radios.length; i++) {
          var r = radios[i];
          if (r !== this && r._attrs.type === 'radio' && r._attrs.name === this._attrs.name) {
            r._checked = false;
          }
        }
      }
    }
  },
  selected: {
    get: function () {
      if (this._selected !== undefined) return this._selected;
      return this._attrs.selected !== undefined;
    },
    set: function (v) { this._selected = !!v; }
  },
  hidden: {
    get: function () { return this._attrs.hidden !== undefined; },
    set: function (v) { if (v) this._attrs.hidden = ''; else delete this._attrs.hidden; }
  },
  classList: {
    get: function () {
      if (!this._classList) this._classList = new ClassList(this);
      return this._classList;
    }
  },
  innerHTML: {
    get: function () { return this.childNodes.map(serialize).join(''); },
    set: function (html) {
      this.childNodes = [];
      this._textContent = '';
      parseHTMLInto(this, String(html), this._ownerDocument);
    }
  },
  textContent: {
    get: function () {
      if (this._tag === 'textarea' || this._tag === 'script' || this._tag === 'style') return this._textContent || '';
      var out = '';
      this.childNodes.forEach(function (ch) {
        out += ch.nodeType === 3 ? ch.textContent : ch.textContent;
      });
      return out;
    },
    set: function (v) {
      this.childNodes = [];
      this._textContent = String(v);
      if (this._tag !== 'textarea' && this._tag !== 'script' && this._tag !== 'style') {
        var t = new TextShim(String(v), this._ownerDocument);
        t.parentNode = this;
        this.childNodes.push(t);
      }
    }
  },
  innerText: {
    get: function () { return this.textContent; },
    set: function (v) { this.textContent = v; }
  }
});

['clientWidth', 'offsetWidth'].forEach(function (prop) {
  Object.defineProperty(NodeShim.prototype, prop, {
    get: function () { return this._fixedWidth || 900; },
    set: function (v) { this._fixedWidth = v; }
  });
});
['clientHeight', 'offsetHeight'].forEach(function (prop) {
  Object.defineProperty(NodeShim.prototype, prop, {
    get: function () { return this._fixedHeight || 560; },
    set: function (v) { this._fixedHeight = v; }
  });
});

NodeShim.prototype.getAttribute = function (name) {
  return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null;
};
NodeShim.prototype.setAttribute = function (name, val) {
  this._attrs[name] = String(val);
};
NodeShim.prototype.removeAttribute = function (name) { delete this._attrs[name]; };
NodeShim.prototype.hasAttribute = function (name) { return Object.prototype.hasOwnProperty.call(this._attrs, name); };

NodeShim.prototype.appendChild = function (child) {
  if (child.parentNode) child.parentNode.removeChild(child);
  child.parentNode = this;
  this.childNodes.push(child);
  return child;
};
NodeShim.prototype.removeChild = function (child) {
  var idx = this.childNodes.indexOf(child);
  if (idx !== -1) {
    this.childNodes.splice(idx, 1);
    child.parentNode = null;
  }
  return child;
};
NodeShim.prototype.contains = function (other) {
  var cur = other;
  while (cur) {
    if (cur === this) return true;
    cur = cur.parentNode;
  }
  return false;
};
NodeShim.prototype.closest = function (selector) {
  var cur = this;
  while (cur && cur.nodeType === 1) {
    if (matchesSelector(cur, selector)) return cur;
    cur = cur.parentNode;
  }
  return null;
};
NodeShim.prototype.querySelectorAll = function (selector) {
  var out = [];
  (function walk(node) {
    node.childNodes.forEach(function (ch) {
      if (ch.nodeType !== 1) return;
      if (matchesSelector(ch, selector)) out.push(ch);
      walk(ch);
    });
  })(this);
  return out;
};
NodeShim.prototype.querySelector = function (selector) {
  return this.querySelectorAll(selector)[0] || null;
};
NodeShim.prototype.focus = function () {
  if (this._ownerDocument) this._ownerDocument.activeElement = this;
};
NodeShim.prototype.blur = function () {};
NodeShim.prototype.click = function () {
  this.dispatchEvent(createEvent('click'));
};
NodeShim.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, width: 900, height: 560, right: 900, bottom: 560 };
};
NodeShim.prototype.setPointerCapture = function () {};
NodeShim.prototype.releasePointerCapture = function () {};
NodeShim.prototype.scrollIntoView = function () {};

function TextShim(text, doc) {
  this.nodeType = 3;
  this._textContent = String(text);
  this.parentNode = null;
  this._ownerDocument = doc;
}
Object.defineProperty(TextShim.prototype, 'textContent', {
  get: function () { return this._textContent; },
  set: function (v) { this._textContent = String(v); }
});

function serialize(node) {
  if (node.nodeType === 3) return node.textContent;
  var attrs = '';
  Object.keys(node._attrs).forEach(function (k) {
    attrs += ' ' + k + '="' + String(node._attrs[k]).replace(/"/g, '&quot;') + '"';
  });
  if (node._tag === 'script' || node._tag === 'style') {
    return '<' + node._tag + attrs + '>' + (node._textContent || '') + '</' + node._tag + '>';
  }
  if (VOID_TAGS[node._tag]) return '<' + node._tag + attrs + '>';
  return '<' + node._tag + attrs + '>' + node.childNodes.map(serialize).join('') + '</' + node._tag + '>';
}

/* ------------------------------------------------------------------ */
/* HTML-парсер                                                         */
/* ------------------------------------------------------------------ */

var TAG_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
var ATTR_RE = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function applyAttrs(el, attrStr) {
  ATTR_RE.lastIndex = 0;
  var m;
  while ((m = ATTR_RE.exec(attrStr))) {
    var name = m[1];
    var val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
    el.setAttribute(name, decodeEntities(val));
  }
}

function parseHTMLInto(rootEl, html, doc) {
  var stack = [rootEl];
  var lastIndex = 0;
  var m;
  var lower = html.toLowerCase();

  function addText(chunk) {
    if (!chunk) return;
    var parent = stack[stack.length - 1];
    if (!parent) return;
    if (parent._tag === 'textarea' || parent._tag === 'script' || parent._tag === 'style') {
      parent._textContent = (parent._textContent || '') + (parent._tag === 'textarea' ? decodeEntities(chunk) : chunk);
      return;
    }
    var t = new TextShim(decodeEntities(chunk), doc);
    t.parentNode = parent;
    parent.childNodes.push(t);
  }

  while (lastIndex < html.length) {
    var top = stack[stack.length - 1];
    if (top && (top._tag === 'script' || top._tag === 'style')) {
      var endIdx = lower.indexOf('</' + top._tag, lastIndex);
      if (endIdx === -1) {
        top._textContent += html.slice(lastIndex);
        lastIndex = html.length;
        break;
      }
      top._textContent += html.slice(lastIndex, endIdx);
      lastIndex = html.indexOf('>', endIdx);
      if (lastIndex === -1) lastIndex = html.length; else lastIndex += 1;
      stack.pop();
      continue;
    }

    TAG_RE.lastIndex = lastIndex;
    m = TAG_RE.exec(html);
    if (!m) {
      addText(html.slice(lastIndex));
      break;
    }
    addText(html.slice(lastIndex, m.index));
    lastIndex = TAG_RE.lastIndex;

    if (m[0].slice(0, 4) === '<!--') continue;

    if (m[1]) {
      var closeTag = m[1].toLowerCase();
      for (var i = stack.length - 1; i > 0; i--) {
        if (stack[i]._tag === closeTag) { stack.length = i; break; }
      }
      continue;
    }

    var tag = m[2].toLowerCase();
    var el = new NodeShim(doc);
    el._tag = tag;
    applyAttrs(el, m[3] || '');
    var parent = stack[stack.length - 1] || rootEl;
    el.parentNode = parent;
    parent.childNodes.push(el);
    var selfClosing = !!m[4] || !!VOID_TAGS[tag];
    if (!selfClosing) stack.push(el);
  }
}

/* ------------------------------------------------------------------ */
/* Документ и страница                                                 */
/* ------------------------------------------------------------------ */

function createDocument() {
  var doc = new EventTargetShim();
  doc._isDocument = true;
  doc.nodeType = 9;
  doc.activeElement = null;
  doc._listeners = {};
  doc.documentElement = null;
  doc.head = null;
  doc.body = null;

  doc.createElement = function (tag) {
    var el = new NodeShim(doc);
    el._tag = String(tag).toLowerCase();
    return el;
  };
  doc.createElementNS = function (ns, tag) {
    var el = new NodeShim(doc);
    el._tag = String(tag).toLowerCase();
    el._ns = ns;
    return el;
  };
  doc.createTextNode = function (text) { return new TextShim(text, doc); };
  doc.getElementById = function (id) {
    return doc.documentElement ? doc.documentElement.querySelector('#' + id) : null;
  };
  doc.querySelector = function (sel) {
    if (!doc.documentElement) return null;
    if (matchesSelector(doc.documentElement, sel)) return doc.documentElement;
    return doc.documentElement.querySelector(sel);
  };
  doc.querySelectorAll = function (sel) {
    if (!doc.documentElement) return [];
    var out = [];
    if (matchesSelector(doc.documentElement, sel)) out.push(doc.documentElement);
    return out.concat(doc.documentElement.querySelectorAll(sel));
  };
  return doc;
}

function SimpleStorage(initial) {
  var data = {};
  if (initial) Object.keys(initial).forEach(function (k) { data[k] = String(initial[k]); });
  this._data = data;
}
SimpleStorage.prototype.getItem = function (k) {
  return Object.prototype.hasOwnProperty.call(this._data, k) ? this._data[k] : null;
};
SimpleStorage.prototype.setItem = function (k, v) { this._data[k] = String(v); };
SimpleStorage.prototype.removeItem = function (k) { delete this._data[k]; };
SimpleStorage.prototype.clear = function () { this._data = {}; };
SimpleStorage.prototype.dump = function () { return JSON.parse(JSON.stringify(this._data)); };

/**
 * Загружает HTML-страницу в песочницу vm вместе со скриптами.
 * options: { hash, localStorage }
 * Возвращает { window, document, localStorage, lastBlob }.
 */
function loadPage(htmlPath, options) {
  options = options || {};
  htmlPath = path.resolve(htmlPath);
  var baseDir = path.dirname(htmlPath);
  var html = fs.readFileSync(htmlPath, 'utf8');

  var doc = createDocument();
  var htmlEl = doc.createElement('html');
  htmlEl._tag = 'html';
  htmlEl.parentNode = doc;
  parseHTMLInto(htmlEl, html, doc);
  doc.documentElement = htmlEl;
  doc.head = htmlEl.querySelector('head') || doc.createElement('head');
  doc.body = htmlEl.querySelector('body') || doc.createElement('body');

  var storage = new SimpleStorage(options.localStorage);
  var location = { hash: options.hash || '', href: 'http://localhost/', pathname: '/' + path.basename(htmlPath) };
  var winListeners = {};

  var sandbox = {
    document: doc,
    console: console,
    localStorage: storage,
    location: location,
    history: {
      replaceState: function (a, b, url) {
        if (typeof url === 'string' && url.charAt(0) === '#') location.hash = url;
      }
    },
    navigator: { userAgent: 'story-graph-test' },
    CSS: { escape: function (s) { return String(s).replace(/["\\]/g, '\\$&'); } },
    requestAnimationFrame: function (fn) { return setTimeout(function () { fn(Date.now()); }, 0); },
    cancelAnimationFrame: function (id) { clearTimeout(id); },
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    print: function () {},
    addEventListener: function (type, fn) {
      if (!winListeners[type]) winListeners[type] = [];
      winListeners[type].push(fn);
    },
    removeEventListener: function (type, fn) {
      if (!winListeners[type]) return;
      winListeners[type] = winListeners[type].filter(function (f) { return f !== fn; });
    },
    dispatchWindowEvent: function (type) {
      (winListeners[type] || []).slice().forEach(function (fn) { fn(createEvent(type)); });
    }
  };

  sandbox.Blob = function Blob(parts, opts) {
    this.parts = parts || [];
    this.type = (opts && opts.type) || '';
    this._content = this.parts.join('');
  };
  var lastBlob = { value: null };
  sandbox.URL = {
    createObjectURL: function (blob) { lastBlob.value = blob; return 'blob:test'; },
    revokeObjectURL: function () {}
  };
  sandbox.FileReader = function FileReader() {
    var reader = this;
    reader.onload = null;
    reader.onerror = null;
    reader.readAsText = function (file) {
      reader.result = file && file._content !== undefined ? file._content : '';
      if (reader.onload) reader.onload();
    };
  };

  var ctx = vm.createContext(sandbox);
  vm.runInContext('window = globalThis; self = globalThis;', ctx, { filename: 'boot.js' });

  // Выполняем внешние и встроенные скрипты в порядке появления в документе.
  var scripts = doc.querySelectorAll('script');
  scripts.forEach(function (sc, i) {
    var src = sc.getAttribute('src');
    if (src) {
      var file = path.resolve(baseDir, src);
      var code = fs.readFileSync(file, 'utf8');
      vm.runInContext(code, ctx, { filename: file });
    } else if (sc.textContent && sc.textContent.trim()) {
      vm.runInContext(sc.textContent, ctx, { filename: path.basename(htmlPath) + '#inline' + i });
    }
  });

  doc.dispatchEvent(createEvent('DOMContentLoaded'));

  return {
    window: ctx,
    document: doc,
    localStorage: storage,
    lastBlob: lastBlob,
    createEvent: createEvent
  };
}

module.exports = {
  loadPage: loadPage,
  loadHTML: parseHTMLInto,
  createEvent: createEvent
};
