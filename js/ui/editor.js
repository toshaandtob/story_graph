/*
 * Сюжетный граф — модальные диалоги редактирования: сцена, связь, история, подтверждение.
 * Разработчик: Пархоменко Антон, ИИТО, 2 курс.
 */
(function (global) {
  'use strict';

  var root = (global.SG = global.SG || {});
  var D = root.Domain;

  function esc(v) { return D.esc(v); }

  function getRoot() {
    var el = document.getElementById('sg-modal-root') || document.getElementById('modal-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sg-modal-root';
      document.body.appendChild(el);
    }
    return el;
  }

  function closeModal() {
    var el = getRoot();
    el.innerHTML = '';
    document.removeEventListener('keydown', onDocKey);
    document.body.classList.remove('sg-modal-open');
  }

  var currentKeyHandler = null;
  function onDocKey(ev) {
    if (ev.key === 'Escape' && currentKeyHandler) currentKeyHandler();
  }

  /**
   * Открывает модальное окно с заданной разметкой и возвращает объект с элементами.
   */
  function openModal(opts) {
    var rootEl = getRoot();
    var previouslyFocused = document.activeElement;
    rootEl.innerHTML = '';
    document.body.classList.add('sg-modal-open');

    var overlay = document.createElement('div');
    overlay.className = 'sg-modal-overlay';
    overlay.innerHTML =
      '<div class="sg-modal' + (opts.wide ? ' sg-modal--wide' : '') + '" role="dialog" aria-modal="true" aria-labelledby="sg-modal-title">' +
      '  <div class="sg-modal-head">' +
      '    <h3 id="sg-modal-title">' + esc(opts.title) + '</h3>' +
      '    <button type="button" class="sg-modal-close" data-modal-close aria-label="Закрыть" title="Закрыть (Esc)">✕</button>' +
      '  </div>' +
      '  <div class="sg-modal-body">' + opts.body + '</div>' +
      '  <div class="sg-modal-error" role="alert" hidden></div>' +
      '  <div class="sg-modal-foot">' + opts.footer + '</div>' +
      '</div>';

    rootEl.appendChild(overlay);

    var close = function () {
      document.removeEventListener('keydown', onDocKey);
      currentKeyHandler = null;
      rootEl.innerHTML = '';
      document.body.classList.remove('sg-modal-open');
      if (opts.onCancel) opts.onCancel();
      if (previouslyFocused && previouslyFocused.focus) {
        try { previouslyFocused.focus(); } catch (e) { /* ignore */ }
      }
    };

    var attemptCancel = function () {
      if (opts.onCancel) close();
      else close();
    };
    currentKeyHandler = attemptCancel;
    document.addEventListener('keydown', onDocKey);

    overlay.addEventListener('mousedown', function (ev) {
      if (ev.target === overlay) attemptCancel();
    });
    overlay.querySelector('[data-modal-close]').addEventListener('click', attemptCancel);

    var modal = overlay.querySelector('.sg-modal');
    var errorEl = overlay.querySelector('.sg-modal-error');

    function showError(msg) {
      errorEl.textContent = msg;
      errorEl.hidden = !msg;
    }

    var firstField = modal.querySelector('input:not([type=hidden]), select, textarea');
    if (firstField) {
      setTimeout(function () { firstField.focus(); }, 30);
    }

    return { modal: modal, overlay: overlay, showError: showError, close: close };
  }

  /* ------------------------------------------------------------------ */
  /* Форма сцены                                                         */
  /* ------------------------------------------------------------------ */

  function nodeTypeOptions(current) {
    return Object.keys(D.NODE_TYPES).map(function (key) {
      var t = D.NODE_TYPES[key];
      return '<label class="sg-type-option" style="--opt:' + t.color + '">' +
        '<input type="radio" name="sg-node-type" value="' + key + '"' + (key === current ? ' checked' : '') + '>' +
        '<span class="sg-type-chip"><i></i>' + esc(t.label) + '</span>' +
        '</label>';
    }).join('');
  }

  /**
   * opts: { graph, node (или null), onSave(data), onCancel }
   * onSave получает { title, type, chapter, characters, summary }.
   */
  function openNodeForm(opts) {
    var node = opts.node || null;
    var body =
      '<div class="sg-form">' +
      '  <label class="sg-field">' +
      '    <span>Название сцены <i>*</i></span>' +
      '    <input type="text" name="title" maxlength="80" required placeholder="Например: Встреча с драконом" value="' + esc(node ? node.title : '') + '">' +
      '  </label>' +
      '  <div class="sg-field">' +
      '    <span>Тип сцены</span>' +
      '    <div class="sg-type-options">' + nodeTypeOptions(node ? node.type : 'event') + '</div>' +
      '  </div>' +
      '  <div class="sg-form-row">' +
      '    <label class="sg-field">' +
      '      <span>Глава / акт</span>' +
      '      <input type="text" name="chapter" maxlength="60" placeholder="Например: Глава 5" value="' + esc(node ? node.chapter : '') + '">' +
      '    </label>' +
      '    <label class="sg-field">' +
      '      <span>Персонажи (через запятую)</span>' +
      '      <input type="text" name="characters" maxlength="200" placeholder="Гарри, Рон, Гермиона" value="' + esc(node ? node.characters.join(', ') : '') + '">' +
      '    </label>' +
      '  </div>' +
      '  <label class="sg-field">' +
      '    <span>Что происходит в сцене</span>' +
      '    <textarea name="summary" rows="3" maxlength="600" placeholder="Краткое описание события">' + esc(node ? node.summary : '') + '</textarea>' +
      '  </label>' +
      '</div>';
    var footer =
      '<button type="button" class="sg-btn" data-modal-cancel>Отмена</button>' +
      '<button type="button" class="sg-btn sg-btn--primary" data-modal-save>' + (node ? 'Сохранить' : 'Добавить сцену') + '</button>';

    var ui = openModal({ title: node ? 'Редактирование сцены' : 'Новая сцена', body: body, footer: footer, onCancel: opts.onCancel });
    var form = ui.modal.querySelector('.sg-form');

    ui.modal.querySelector('[data-modal-cancel]').addEventListener('click', function () { ui.close(); });
    ui.modal.querySelector('[data-modal-save]').addEventListener('click', save);
    form.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.tagName !== 'TEXTAREA') {
        ev.preventDefault();
        save();
      }
    });

    function save() {
      var title = form.querySelector('[name=title]').value.replace(/\s+/g, ' ').trim();
      if (!title) {
        ui.showError('Укажите название сцены.');
        form.querySelector('[name=title]').focus();
        return;
      }
      var typeEl = form.querySelector('[name=sg-node-type]:checked');
      var data = {
        title: title,
        type: typeEl ? typeEl.value : 'event',
        chapter: form.querySelector('[name=chapter]').value.trim(),
        characters: form.querySelector('[name=characters]').value,
        summary: form.querySelector('[name=summary]').value.trim()
      };
      try {
        opts.onSave(data);
        ui.close();
      } catch (err) {
        ui.showError(err.message || String(err));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Форма связи                                                         */
  /* ------------------------------------------------------------------ */

  function nodeSelect(graph, name, selected, locked) {
    var options = graph.nodes.map(function (n) {
      var idx = graph.nodeIndex(n.id);
      var title = n.title.length > 38 ? n.title.slice(0, 37).trim() + '…' : n.title;
      return '<option value="' + esc(n.id) + '"' + (n.id === selected ? ' selected' : '') + '>' + idx + '. ' + esc(title) + '</option>';
    }).join('');
    return '<select name="' + name + '"' + (locked ? ' disabled' : '') + '>' + options + '</select>';
  }

  function edgeKindOptions(current) {
    return Object.keys(D.EDGE_KINDS).map(function (key) {
      var k = D.EDGE_KINDS[key];
      return '<label class="sg-type-option" style="--opt:' + k.color + '">' +
        '<input type="radio" name="sg-edge-kind" value="' + key + '"' + (key === current ? ' checked' : '') + '>' +
        '<span class="sg-type-chip"><i></i>' + esc(k.label) + '</span>' +
        '</label>';
    }).join('');
  }

  /**
   * opts: { graph, edge (или null), from, to, lockedFrom, lockedTo, onSave({from,to,kind,label}), onCancel }
   */
  function openEdgeForm(opts) {
    var graph = opts.graph;
    var edge = opts.edge || null;
    if (graph.nodes.length < 2 && !edge) {
      // Разрешаем петлю, если есть хотя бы одна вершина — просто предупредим.
    }
    var from = edge ? edge.from : (opts.from || (graph.nodes[0] && graph.nodes[0].id));
    var to = edge ? edge.to : (opts.to || (graph.nodes[Math.min(1, graph.nodes.length - 1)] && graph.nodes[Math.min(1, graph.nodes.length - 1)].id));
    var lockedFrom = !!edge || !!opts.lockedFrom;
    var lockedTo = !!edge || !!opts.lockedTo;

    var body =
      '<div class="sg-form">' +
      '  <div class="sg-form-row">' +
      '    <label class="sg-field">' +
      '      <span>Откуда (причина)</span>' +
      nodeSelect(graph, 'from', from, lockedFrom) +
      '    </label>' +
      '    <label class="sg-field">' +
      '      <span>Куда (следствие)</span>' +
      nodeSelect(graph, 'to', to, lockedTo) +
      '    </label>' +
      '  </div>' +
      '  <div class="sg-field">' +
      '    <span>Вид связи</span>' +
      '    <div class="sg-type-options sg-type-options--grid">' + edgeKindOptions(edge ? edge.kind : 'lead') + '</div>' +
      '    <p class="sg-note">Если выбрать одну и ту же сцену с двух сторон — получится петля (цикл длины 1).</p>' +
      '  </div>' +
      '  <label class="sg-field">' +
      '    <span>Подпись на стрелке (необязательно)</span>' +
      '    <input type="text" name="label" maxlength="60" placeholder="Например: после ссоры" value="' + esc(edge ? edge.label : '') + '">' +
      '  </label>' +
      '</div>';
    var footer =
      '<button type="button" class="sg-btn" data-modal-cancel>Отмена</button>' +
      '<button type="button" class="sg-btn sg-btn--primary" data-modal-save>' + (edge ? 'Сохранить' : 'Добавить связь') + '</button>';

    var ui = openModal({ title: edge ? 'Редактирование связи' : 'Новая связь', body: body, footer: footer, onCancel: opts.onCancel });
    var form = ui.modal.querySelector('.sg-form');

    ui.modal.querySelector('[data-modal-cancel]').addEventListener('click', function () { ui.close(); });
    ui.modal.querySelector('[data-modal-save]').addEventListener('click', save);
    form.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        save();
      }
    });

    function save() {
      var kindEl = form.querySelector('[name=sg-edge-kind]:checked');
      var data = {
        from: form.querySelector('[name=from]').value,
        to: form.querySelector('[name=to]').value,
        kind: kindEl ? kindEl.value : 'lead',
        label: form.querySelector('[name=label]').value.trim()
      };
      try {
        opts.onSave(data);
        ui.close();
      } catch (err) {
        ui.showError(err.message || String(err));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Форма истории                                                       */
  /* ------------------------------------------------------------------ */

  /**
   * opts: { meta, onSave(metaPatch), onCancel }
   */
  function openMetaForm(opts) {
    var m = opts.meta || {};
    var body =
      '<div class="sg-form">' +
      '  <label class="sg-field">' +
      '    <span>Название истории <i>*</i></span>' +
      '    <input type="text" name="title" maxlength="120" value="' + esc(m.title || '') + '">' +
      '  </label>' +
      '  <div class="sg-form-row">' +
      '    <label class="sg-field">' +
      '      <span>Автор произведения</span>' +
      '      <input type="text" name="workAuthor" maxlength="120" placeholder="Например: А. С. Пушкин" value="' + esc(m.workAuthor || '') + '">' +
      '    </label>' +
      '    <label class="sg-field">' +
      '      <span>Тип</span>' +
      '      <input type="text" name="type" maxlength="40" placeholder="Роман, сказка, фильм…" value="' + esc(m.type || '') + '">' +
      '    </label>' +
      '    <label class="sg-field sg-field--narrow">' +
      '      <span>Год / эпоха</span>' +
      '      <input type="text" name="year" maxlength="20" value="' + esc(m.year || '') + '">' +
      '    </label>' +
      '  </div>' +
      '  <label class="sg-field">' +
      '    <span>Краткое описание</span>' +
      '    <textarea name="description" rows="2" maxlength="600">' + esc(m.description || '') + '</textarea>' +
      '  </label>' +
      '  <label class="sg-field">' +
      '    <span>«Что показывает граф» — вывод для панели истории</span>' +
      '    <textarea name="insight" rows="3" maxlength="600" placeholder="Например: граф содержит цикл, который обозначает кольцевую композицию">' + esc(m.insight || '') + '</textarea>' +
      '  </label>' +
      '</div>';
    var footer =
      '<button type="button" class="sg-btn" data-modal-cancel>Отмена</button>' +
      '<button type="button" class="sg-btn sg-btn--primary" data-modal-save>Сохранить</button>';

    var ui = openModal({ title: 'Параметры истории', body: body, footer: footer, onCancel: opts.onCancel });
    var form = ui.modal.querySelector('.sg-form');

    ui.modal.querySelector('[data-modal-cancel]').addEventListener('click', function () { ui.close(); });
    ui.modal.querySelector('[data-modal-save]').addEventListener('click', save);
    form.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && ev.target.tagName !== 'TEXTAREA') {
        ev.preventDefault();
        save();
      }
    });

    function save() {
      var title = form.querySelector('[name=title]').value.replace(/\s+/g, ' ').trim();
      if (!title) {
        ui.showError('Укажите название истории.');
        form.querySelector('[name=title]').focus();
        return;
      }
      var data = {
        title: title,
        workAuthor: form.querySelector('[name=workAuthor]').value.trim(),
        type: form.querySelector('[name=type]').value.trim() || 'История',
        year: form.querySelector('[name=year]').value.trim(),
        description: form.querySelector('[name=description]').value.trim(),
        insight: form.querySelector('[name=insight]').value.trim()
      };
      try {
        opts.onSave(data);
        ui.close();
      } catch (err) {
        ui.showError(err.message || String(err));
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Подтверждение                                                       */
  /* ------------------------------------------------------------------ */

  /**
   * opts: { title, message, confirmLabel, cancelLabel, danger, onConfirm, onCancel }
   */
  function confirm(opts) {
    var body = '<p class="sg-confirm-text">' + esc(opts.message) + '</p>';
    var footer =
      '<button type="button" class="sg-btn" data-modal-cancel>' + esc(opts.cancelLabel || 'Отмена') + '</button>' +
      '<button type="button" class="sg-btn ' + (opts.danger ? 'sg-btn--danger-solid' : 'sg-btn--primary') + '" data-modal-save>' + esc(opts.confirmLabel || 'Подтвердить') + '</button>';
    var ui = openModal({ title: opts.title || 'Подтвердите действие', body: body, footer: footer, onCancel: opts.onCancel });
    ui.modal.querySelector('[data-modal-cancel]').addEventListener('click', function () { ui.close(); });
    ui.modal.querySelector('[data-modal-save]').addEventListener('click', function () {
      try {
        opts.onConfirm();
        ui.close();
      } catch (err) {
        ui.showError(err.message || String(err));
      }
    });
    setTimeout(function () {
      var btn = ui.modal.querySelector('[data-modal-save]');
      if (btn) btn.focus();
    }, 30);
  }

  root.Dialogs = {
    openNodeForm: openNodeForm,
    openEdgeForm: openEdgeForm,
    openMetaForm: openMetaForm,
    confirm: confirm,
    closeModal: closeModal
  };
})(typeof window !== 'undefined' ? window : globalThis);
