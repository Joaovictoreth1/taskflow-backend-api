export const $ = (selector, root = document) => root.querySelector(selector);

export function node(tag, props = {}, ...content) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value == null) continue;
    if (key === 'class') element.className = value;
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
    else if (key === 'value') element.value = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...content.flat(Infinity).filter((value) => value !== null && value !== undefined && value !== false));
  return element;
}

export function button(label, action, kind = 'outline', extra = {}) {
  return node('button', {
    class: 'button button-' + kind,
    type: 'button',
    onclick: action,
    ...extra,
  }, label);
}

export function submit(label, kind = 'primary') {
  return node('button', { class: 'button button-' + kind, type: 'submit' }, label);
}

export function describedField(label, control, hint) {
  return node('label', { class: 'field' }, label, control, hint && node('small', {}, hint));
}

export function input(name, value = '', props = {}) {
  return node('input', { name, value, ...props });
}

export function textField(label, name, value, props, hint) {
  return describedField(label, input(name, value, props), hint);
}

export function textarea(label, name, value = '', props = {}) {
  return describedField(label, node('textarea', { name, rows: 4, ...props }, value));
}

export function selectField(label, name, entries, value = '') {
  const select = node('select', { name });
  for (const [key, title] of entries) {
    select.append(node('option', { value: key }, title));
  }
  select.value = value;
  return describedField(label, select);
}

export function inlineError() {
  return node('p', { class: 'form-error', role: 'alert', hidden: true });
}

export function loading(text) {
  return node('p', { class: 'message', role: 'status' }, text);
}

export function empty(title, description, action) {
  return node('div', { class: 'empty' },
    node('span', { class: 'empty-mark', 'aria-hidden': 'true' }, '◇'),
    node('strong', {}, title),
    node('p', {}, description),
    action,
  );
}

export function failure(error, retry) {
  return node('div', { class: 'message message-error' },
    node('p', { role: 'alert' }, error.message || 'Não foi possível carregar os dados.'),
    retry && button('Tentar novamente', retry, 'outline'),
  );
}

export function pagination(page, onPage, label) {
  const max = Math.max(1, page.pages);
  if (max === 1) return null;
  return node('nav', { class: 'pagination', 'aria-label': label },
    button('Anterior', () => onPage(page.page - 1, true), 'outline', { disabled: page.page <= 1 }),
    node('span', {}, 'Página ' + page.page + ' de ' + max),
    button('Próxima', () => onPage(page.page + 1, true), 'outline', { disabled: page.page >= max }),
  );
}

function fieldErrors(form, errors) {
  for (const control of form.querySelectorAll('[aria-invalid="true"]')) {
    control.removeAttribute('aria-invalid');
  }
  for (const note of form.querySelectorAll('[data-field-error]')) note.remove();
  for (const [name, text] of Object.entries(errors ?? {})) {
    const control = form.elements.namedItem(name);
    const label = control?.closest?.('label');
    if (!label) continue;
    control.setAttribute('aria-invalid', 'true');
    label.append(node('small', { 'data-field-error': true }, text));
  }
}

export function handleForm(form, errorNote, run) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.dataset.busy) return;
    const values = new FormData(form);
    const enabled = [...form.elements].filter((item) => !item.disabled);
    form.dataset.busy = 'true';
    form.setAttribute('aria-busy', 'true');
    fieldErrors(form);
    errorNote.hidden = true;
    for (const item of enabled) item.disabled = true;
    try {
      await run(values);
    } catch (error) {
      fieldErrors(form, error.fields);
      errorNote.textContent = error.message || 'Não foi possível guardar os dados.';
      errorNote.hidden = false;
    } finally {
      for (const item of enabled) item.disabled = false;
      form.removeAttribute('aria-busy');
      delete form.dataset.busy;
    }
  });
}

export function downloadCsv(csv) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = node('a', { href: url, download: 'taskflow-tarefas.csv', hidden: true });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createDialog() {
  const element = $('#dialog');
  const heading = $('#dialog-title', element);
  const body = $('#dialog-body', element);
  let returnFocus;
  let sequence = 0;

  function dismiss() {
    if (!body.querySelector('[data-busy]')) element.close();
  }

  $('#dialog-close').addEventListener('click', dismiss);
  element.addEventListener('cancel', (event) => {
    if (body.querySelector('[data-busy]')) event.preventDefault();
  });
  element.addEventListener('close', () => {
    body.replaceChildren();
    const opener = returnFocus?.isConnected ? returnFocus : document.getElementById(returnFocus?.id);
    opener?.focus();
    if (!opener || document.activeElement !== opener) $('#tasks-title').focus();
    returnFocus = null;
  });

  return {
    show(title, content) {
      if (!element.open) returnFocus = document.activeElement;
      heading.textContent = title;
      body.replaceChildren(content);
      if (!element.open) element.showModal();
      heading.focus();
      return ++sequence;
    },
    update(id, content) {
      if (!element.open || sequence !== id) return false;
      body.replaceChildren(content);
      return true;
    },
    close: () => element.close(),
    current: (id) => element.open && sequence === id,
  };
}
