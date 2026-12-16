import { button, empty, failure, loading, node } from './dom.js';
import { commentForm, confirmForm, tagForm, taskForm } from './forms.js';
import { formatTimestamp } from './domain.js';
import { taskMetadata, thread } from './views.js';

export function createTaskDialog({ dialog, provider, user, onChange, onTags }) {
  async function open(id) {
    const screen = dialog.show('Tarefa', loading('Carregando a tarefa…'));
    try {
      const task = await provider().task(id);
      if (dialog.current(screen)) showDetails(task);
    } catch (error) {
      dialog.update(screen, failure(error, () => open(id)));
    }
  }

  function edit(task) {
    dialog.show('Editar tarefa', taskForm(task, user(), async (data) => {
      const saved = await provider().saveTask(task.project_id, task.id, data);
      showDetails(saved);
      onChange('Tarefa atualizada.');
    }, () => showDetails(task)));
  }

  function remove(task) {
    const form = confirmForm('Excluir “' + task.title + '” e seus comentários? Esta ação não pode ser desfeita.',
      'Excluir tarefa', async () => {
        await provider().deleteTask(task.id);
        dialog.close();
        onChange('Tarefa excluída.');
      }, () => showDetails(task));
    dialog.show('Excluir tarefa', form);
  }

  function showDetails(task) {
    const comments = node('div', {});
    const tags = node('div', {});
    const threadSection = node('section', { class: 'detail-section', 'aria-label': 'Comentários' },
      node('h3', {}, 'Comentários'),
      comments,
      commentForm(async (content) => {
        await provider().addComment(task.id, content);
        await refreshComments();
      }),
    );
    const content = node('div', { class: 'task-detail' },
      taskMetadata(task, user()),
      node('p', { class: 'detail-copy' }, task.description || 'Sem descrição.'),
      node('p', { class: 'record-id' }, 'Criada em ' + formatTimestamp(task.created_at)),
      node('div', { class: 'form-actions' },
        button('Editar tarefa', () => edit(task)),
        button('Excluir tarefa', () => remove(task), 'danger'),
      ),
      node('section', { class: 'detail-section', 'aria-label': 'Etiquetas' },
        node('h3', {}, 'Etiquetas'),
        tags,
        node('details', { class: 'tag-editor' }, node('summary', {}, 'Nova etiqueta'),
          tagForm(async (data) => {
            await provider().saveTag(data);
            onTags();
            await refreshTags();
          }),
        ),
      ),
      threadSection,
    );

    const screen = dialog.show(task.title, content);

    async function refreshComments(focus = false) {
      comments.replaceChildren(loading('Carregando comentários…'));
      try {
        const items = await provider().comments(task.id);
        if (!dialog.current(screen)) return;
        comments.replaceChildren(thread(items, user(), (comment) => {
          dialog.show('Excluir comentário', confirmForm(
            'Excluir este comentário da tarefa?',
            'Excluir comentário',
            async () => {
              await provider().deleteComment(task.id, comment.id);
              showDetails(task);
            },
            () => showDetails(task),
          ));
        }));
        if (focus) comments.querySelector('button')?.focus();
      } catch (error) {
        if (dialog.current(screen)) comments.replaceChildren(failure(error, () => refreshComments(true)));
      }
    }

    async function refreshTags() {
      tags.replaceChildren(loading('Carregando etiquetas…'));
      try {
        const choices = await provider().tags();
        if (dialog.current(screen)) renderTags(choices);
      } catch (error) {
        if (dialog.current(screen)) tags.replaceChildren(failure(error, refreshTags));
      }
    }

    function renderTags(choices, focusedId) {
      if (!choices.length) {
        tags.replaceChildren(empty('Sem etiquetas', 'Crie uma etiqueta para vinculá-la à tarefa.'));
        return;
      }
      const toggles = choices.map((tag) => {
        const active = task.tags.some((item) => item.id === tag.id);
        return button(tag.name, async (event) => {
          for (const toggle of toggles) toggle.disabled = true;
          error.hidden = true;
          try {
            task = await provider().taskTag(task.id, tag.id, !active);
            onChange('Etiquetas da tarefa atualizadas.');
            if (dialog.current(screen)) renderTags(choices, tag.id);
          } catch (cause) {
            error.textContent = cause.message;
            error.hidden = false;
          } finally {
            for (const toggle of toggles) toggle.disabled = false;
            if (error.isConnected) event.target.focus();
          }
        }, active ? 'primary' : 'outline', { 'aria-pressed': String(active), 'data-tag-id': tag.id });
      });
      const error = node('p', { class: 'form-error', hidden: true, role: 'alert' });
      tags.replaceChildren(node('div', { class: 'tag-toggles' }, toggles), error);
      if (focusedId) toggles.find((toggle) => Number(toggle.dataset.tagId) === focusedId)?.focus();
    }

    refreshTags();
    refreshComments();
  }

  return { open };
}
