import { button, handleForm, inlineError, node, selectField, submit, textarea, textField } from './dom.js';
import { positiveId, PRIORITIES, projectData, STATUSES, taskData } from './domain.js';

function formWith({ fields, action, label, side, cancellation }) {
  const error = inlineError();
  const form = node('form', { class: 'editor' }, fields, error,
    node('div', { class: 'form-actions' },
      submit(label),
      side,
      button('Cancelar', cancellation, 'quiet'),
    ),
  );
  handleForm(form, error, action);
  return form;
}

function requireText(value, name, text) {
  if (value) return;
  throw Object.assign(new Error(text), { fields: { [name]: text } });
}

export function projectForm(project, save, close) {
  return formWith({
    fields: [
      textField('Nome', 'name', project?.name, { required: true, maxlength: 200 }),
      textarea('Descrição', 'description', project?.description, { maxlength: 5000 }),
    ],
    action: (values) => {
      const data = projectData(values);
      requireText(data.name, 'name', 'Indique um nome para o projeto.');
      return save(data);
    },
    label: project ? 'Salvar projeto' : 'Criar projeto',
    cancellation: close,
  });
}

export function taskForm(task, user, save, close) {
  const assigneeHint = user
    ? 'Use um ID de usuário existente, deixe em branco para remover ou use seu ID #' + user.id + '.'
    : 'Use o ID de um usuário existente. Não há diretório de usuários na API.';
  const assignee = textField('ID do responsável', 'assignee_id', task?.assignee_id ?? '', {
    inputmode: 'numeric', pattern: '[0-9]+', maxlength: 15,
  }, assigneeHint);
  const field = assignee.querySelector('input');
  return formWith({
    fields: [
      textField('Título', 'title', task?.title, { required: true, maxlength: 300 }),
      textarea('Descrição', 'description', task?.description, { maxlength: 5000 }),
      node('div', { class: 'editor-grid' },
        selectField('Status', 'status', Object.entries(STATUSES), task?.status ?? 'todo'),
        selectField('Prioridade', 'priority', Object.entries(PRIORITIES), task?.priority ?? 'medium'),
        textField('Prazo (UTC)', 'due_date', task?.due_date?.slice(0, 10), { type: 'date', max: '9999-12-31' }),
        node('div', { class: 'owner-editor' }, assignee,
          user && button('Atribuir a mim', () => { field.value = user.id; field.focus(); }, 'quiet'),
        ),
      ),
    ],
    label: task ? 'Salvar tarefa' : 'Criar tarefa',
    cancellation: close,
    action: (values) => {
      const data = taskData(values);
      requireText(data.title, 'title', 'Indique um título para a tarefa.');
      if (values.get('assignee_id') && !data.assignee_id) {
        throw Object.assign(new Error('Use um ID de usuário positivo.'), { fields: { assignee_id: 'Informe um ID maior que zero.' } });
      }
      return save(data);
    },
  });
}

export function authForm(mode, save, changeMode, cancel) {
  const registering = mode === 'register';
  return formWith({
    fields: [
      node('p', { class: 'form-intro' }, registering
        ? 'Crie uma conta na API local para identificar tarefas e comentários.'
        : 'Entre com a conta da API local. A sessão termina ao recarregar esta página.'),
      textField(registering ? 'Usuário' : 'Usuário ou e-mail', 'username', '', {
        required: true, maxlength: registering ? 50 : 255, autocomplete: 'username',
        ...(registering ? { minlength: 3, pattern: '[A-Za-z0-9_\\-]+' } : {}),
      }),
      registering && textField('E-mail', 'email', '', { type: 'email', required: true, maxlength: 255, autocomplete: 'email' }),
      textField('Senha', 'password', '', {
        type: 'password', required: true, maxlength: 128,
        autocomplete: registering ? 'new-password' : 'current-password',
        ...(registering ? { minlength: 6 } : {}),
      }),
    ],
    action: (values) => save(Object.fromEntries(values)),
    label: registering ? 'Criar conta' : 'Entrar',
    side: button(registering ? 'Já tenho conta' : 'Criar uma conta', changeMode, 'outline'),
    cancellation: cancel,
  });
}

export function accountForm(user, save, logout, changePassword, cancel) {
  return formWith({
    fields: [
      node('p', { class: 'form-intro' }, 'Usuário ' + user.username + ' · ID #' + user.id),
      textField('E-mail', 'email', user.email, { type: 'email', required: true, maxlength: 255, autocomplete: 'email' }),
    ],
    action: (values) => save(String(values.get('email')).trim()),
    label: 'Salvar e-mail',
    side: [
      button('Alterar senha', changePassword),
      button('Sair da conta', logout, 'danger'),
    ],
    cancellation: cancel,
  });
}

export function passwordForm(save, cancel) {
  return formWith({
    fields: [
      node('p', { class: 'form-intro' }, 'Confirme sua senha atual e escolha uma nova. O painel encerra a sessão após a alteração.'),
      textField('Senha atual', 'old_password', '', {
        type: 'password', required: true, maxlength: 128, autocomplete: 'current-password',
      }),
      textField('Nova senha', 'new_password', '', {
        type: 'password', required: true, minlength: 6, maxlength: 128, autocomplete: 'new-password',
      }),
      textField('Confirme a nova senha', 'repeat_password', '', {
        type: 'password', required: true, minlength: 6, maxlength: 128, autocomplete: 'new-password',
      }),
    ],
    action: (values) => {
      const [oldPassword, newPassword, repeated] = ['old_password', 'new_password', 'repeat_password']
        .map((name) => values.get(name));
      if (newPassword !== repeated) {
        throw Object.assign(new Error('As novas senhas não coincidem.'), {
          fields: { repeat_password: 'Repita a senha escolhida acima.' },
        });
      }
      return save({ old_password: oldPassword, new_password: newPassword });
    },
    label: 'Salvar nova senha',
    cancellation: cancel,
  });
}

export function confirmForm(description, label, action, cancel) {
  const error = inlineError();
  const form = node('form', { class: 'editor' },
    node('p', { class: 'form-intro' }, description),
    error,
    node('div', { class: 'form-actions' }, button('Cancelar', cancel, 'outline'), submit(label, 'danger')),
  );
  handleForm(form, error, action);
  return form;
}

export function commentForm(post) {
  const error = inlineError();
  const form = node('form', { class: 'editor comment-form' },
    textarea('Novo comentário', 'content', '', { required: true, maxlength: 2000, rows: 3 }),
    error,
    node('div', { class: 'form-actions' }, submit('Publicar comentário', 'outline')),
  );
  handleForm(form, error, async (values) => {
    const content = String(values.get('content')).trim();
    requireText(content, 'content', 'Escreva uma mensagem para publicar.');
    await post(content);
    form.reset();
  });
  return form;
}

export function tagForm(save) {
  const error = inlineError();
  const form = node('form', { class: 'editor tag-form' },
    node('div', { class: 'editor-grid' },
      textField('Nome da etiqueta', 'name', '', { required: true, maxlength: 50, pattern: '[A-Za-z0-9_\\-]+' }),
      textField('Cor da etiqueta', 'color', '#cbfa65', { type: 'color' }),
    ),
    error,
    node('div', { class: 'form-actions' }, submit('Criar etiqueta', 'outline')),
  );
  handleForm(form, error, async (values) => {
    const name = String(values.get('name')).trim().toLowerCase();
    const color = String(values.get('color'));
    await save({ name, color });
    form.reset();
  });
  return form;
}

export function assigneeFilterValue(field) {
  if (!field.value || positiveId(field.value)) {
    field.setCustomValidity('');
    return true;
  }
  field.setCustomValidity('Informe um ID maior que zero.');
  field.reportValidity();
  field.setCustomValidity('');
  return false;
}
