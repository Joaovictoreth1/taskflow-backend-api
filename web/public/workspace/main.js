import { createApi } from './api.js';
import { createDemo } from './demo.js';
import { $, button, createDialog, downloadCsv, empty, failure, loading, node, pagination } from './dom.js';
import { clearFilters, metricsOf, readFilters, tasksCsv } from './domain.js';
import { accountForm, assigneeFilterValue, authForm, confirmForm, passwordForm, projectForm, taskForm } from './forms.js';
import { createLatest } from './latest.js';
import { insightsView } from './insights-view.js';
import { readNavigation, writeNavigation } from './navigation.js';
import { scheduleView } from './schedule-view.js';
import { createTaskDialog } from './task-dialog.js';
import { metrics, projectDetails, projects, taskList } from './views.js';

const dialog = createDialog();
const jobs = {
  projects: createLatest(),
  tasks: createLatest(),
  summary: createLatest(),
  tags: createLatest(),
  selection: createLatest(),
};
const state = {
  mode: 'checking',
  provider: null,
  user: null,
  project: null,
  projectSearch: '',
  projectPage: 1,
  projectData: null,
  taskPage: 1,
  taskData: null,
  filters: clearFilters(),
  tags: [],
  view: 'list',
};
const labels = {
  checking: ['Verificando a API', 'Aguardando a resposta do FastAPI local.'],
  online: ['API conectada', 'Alterações são enviadas à API local.'],
  offline: ['Demonstração offline', 'Dados de exemplo neste navegador. Nenhuma alteração é enviada à API.'],
};
const api = createApi({ onExpired });
let demo;
let switching = false;

function notice(message) {
  $('#notice').textContent = message;
}

function updateLocation() {
  const url = new URL(window.location.href);
  url.search = writeNavigation(state);
  if (url.href !== window.location.href) window.history.replaceState(null, '', url);
}

function onExpired() {
  logout('Sua sessão terminou. Entre novamente para continuar.');
}

function syncIdentity() {
  const account = $('#account');
  const mine = $('#owner-filter');
  account.hidden = state.mode === 'offline';
  account.disabled = state.mode !== 'online';
  if (state.mode === 'online') account.removeAttribute('aria-hidden');
  else account.setAttribute('aria-hidden', 'true');
  account.textContent = state.user ? 'Conta: ' + state.user.username : 'Entrar';
  mine.hidden = !state.user;
}

function showMode() {
  $('#environment').dataset.mode = state.mode;
  const [title, description] = labels[state.mode];
  $('#mode').textContent = title;
  $('#mode-note').textContent = state.mode === 'online' && !state.user
    ? 'Entre para acessar seus projetos e tarefas.'
    : description;
  $('#connection').hidden = state.mode !== 'offline';
  $('#workspace').hidden = !state.provider;
  $('#workspace-footer').hidden = !state.provider;
  $('#refresh').disabled = !state.provider;
  syncIdentity();
}

async function connect({ initial = false } = {}) {
  if (switching) return;
  switching = true;
  const reconnect = $('#connection');
  reconnect.disabled = true;
  if (!initial) notice('Verificando a conexão…');
  try {
    const reachable = await api.healthy();
    if (!initial && !reachable) {
      notice('A API ainda não está disponível. Você continua na demonstração offline.');
      return;
    }
    await switchTo(reachable ? 'online' : 'offline', initial ? readNavigation(window.location.search) : null);
    if (!initial) (state.provider ? $('#tasks-title') : $('#account')).focus();
  } finally {
    reconnect.disabled = false;
    switching = false;
  }
}

async function switchTo(mode, navigation = null, user = null) {
  for (const job of Object.values(jobs)) job.cancel();
  if (!user) api.logout();
  state.mode = mode;
  if (mode === 'offline') demo ??= createDemo();
  state.provider = mode === 'offline' ? demo : user ? api : null;
  state.user = mode === 'offline' ? demo.user : user;
  state.project = null;
  state.projectSearch = navigation?.projectSearch ?? '';
  state.projectPage = navigation?.projectPage ?? 1;
  state.taskPage = navigation?.taskPage ?? 1;
  state.projectData = null;
  state.taskData = null;
  state.filters = navigation?.filters ?? clearFilters();
  state.tags = [];
  for (const id of ['summary', 'insights', 'projects', 'project-pagination', 'tasks', 'task-pagination', 'task-count']) {
    $('#' + id).replaceChildren();
  }
  $('#overview').removeAttribute('aria-busy');
  $('#distribution').hidden = true;
  $('#export-page').hidden = true;
  $('#project-search').reset();
  $('#task-filters').reset();
  $('#project-query').value = state.projectSearch;
  updateTags();
  for (const [name, value] of Object.entries(state.filters)) {
    $('#task-filters').elements.namedItem(name).value = value;
  }
  changeView(navigation?.view ?? 'list', false);
  updateContext();
  showMode();
  if (!state.provider) {
    if (!navigation) updateLocation();
    notice('');
    return;
  }
  if (navigation?.projectId) {
    try {
      const project = await state.provider.project(navigation.projectId);
      if (user && state.user !== user) return;
      state.project = project;
    } catch (error) {
      if (user && state.user !== user) return;
      state.taskPage = 1;
      notice(error.status === 404 ? 'O projeto do link não existe.' : error.message);
    }
  }
  updateContext();
  showMode();
  if (mode === 'offline') notice('API indisponível. Você está editando apenas dados de demonstração.');
  else if (!navigation?.projectId || state.project) notice('');
  updateLocation();
  refresh();
}

function queryFailure(error, retry) {
  const container = failure(error, retry);
  if (state.mode === 'online' && (error.status === 0 || error.status >= 500)) {
    container.append(button('Verificar conexão', async (event) => {
      const trigger = event.currentTarget;
      trigger.disabled = true;
      try {
        if (await api.healthy()) notice('A API responde. Tente carregar novamente.');
        else {
          await switchTo('offline');
          $('#tasks-title').focus();
        }
      } finally {
        trigger.disabled = false;
      }
    }, 'quiet'));
  }
  return container;
}

async function refreshSummary() {
  const job = jobs.summary.begin();
  const region = $('#summary');
  const overview = $('#overview');
  overview.setAttribute('aria-busy', 'true');
  $('#distribution').hidden = true;
  if (!region.querySelector('.metrics')) region.replaceChildren(loading('Carregando indicadores…'));
  try {
    const data = await state.provider.analytics(job.signal);
    if (!job.current()) return;
    region.replaceChildren(metrics(data));
    $('#insights').replaceChildren(insightsView(data, selectInsight));
    $('#distribution').hidden = false;
  } catch (error) {
    if (!job.current()) return;
    region.replaceChildren(queryFailure(error, refreshSummary));
  } finally {
    if (job.current()) overview.removeAttribute('aria-busy');
  }
}

function selectInsight(filter) {
  state.project = null;
  jobs.selection.cancel();
  state.filters = { ...clearFilters(), [filter.metric]: filter.key };
  const form = $('#task-filters');
  form.reset();
  form.elements.namedItem(filter.metric).value = filter.key;
  renderProjectPage();
  updateContext();
  refreshTasks(1, true);
  notice('Filtro aplicado: ' + filter.label + '.');
}

function updateTags() {
  const select = $('#tag-filter');
  const chosen = select.value || state.filters.tag;
  select.replaceChildren(node('option', { value: '' }, 'Todas'),
    ...state.tags.map((tag) => node('option', { value: tag.name }, tag.name)));
  if (chosen && !state.tags.some((tag) => tag.name === chosen)) {
    select.append(node('option', { value: chosen }, chosen));
  }
  select.value = chosen;
}

async function refreshTags() {
  const job = jobs.tags.begin();
  try {
    const tags = await state.provider.tags(job.signal);
    if (job.current()) {
      state.tags = tags;
      updateTags();
    }
  } catch {
    // Task details expose their own explicit retry for tags.
  }
}

function renderProjectPage() {
  if (!state.projectData) return;
  $('#projects').replaceChildren(projects(state.projectData, state.project, selectProject, state.projectSearch, clearProjectSearch));
  $('#project-pagination').replaceChildren(pagination(state.projectData, refreshProjects, 'Páginas de projetos') ?? '');
}

async function refreshProjects(page = state.projectPage, focus = false) {
  const job = jobs.projects.begin();
  const region = $('#projects');
  state.projectPage = page;
  state.projectData = null;
  $('#project-pagination').replaceChildren();
  region.replaceChildren(loading('Carregando projetos…'));
  try {
    const data = await state.provider.projects({ page, search: state.projectSearch }, job.signal);
    if (!job.current()) return;
    if (page > Math.max(1, data.pages)) return refreshProjects(Math.max(1, data.pages), focus);
    state.projectData = data;
    renderProjectPage();
    updateLocation();
    if (focus) $('#projects-title').focus();
  } catch (error) {
    if (job.current()) region.replaceChildren(queryFailure(error, () => refreshProjects(page)));
  }
}

function clearProjectSearch() {
  $('#project-search').reset();
  state.projectSearch = '';
  refreshProjects(1, true);
}

function updateContext(stats) {
  const heading = $('#tasks-title');
  const details = $('#project-details');
  const project = state.project;
  heading.textContent = project?.name ?? 'Tarefas';
  $('#new-task').hidden = !project;
  details.hidden = !project;
  details.replaceChildren(project
    ? projectDetails(project, stats, { edit: () => editProject(project), remove: () => removeProject(project) })
    : '');
}

async function refreshSelection(project = state.project, { focus = false } = {}) {
  const job = jobs.selection.begin();
  if (!project) return;
  const provider = state.provider;
  try {
    const current = await provider.project(project.id, job.signal);
    if (!job.current()) return;
    state.project = current;
    updateContext(metricsOf(current.tasks));
    if (focus) $('#tasks-title').focus();
  } catch (error) {
    if (!job.current()) return;
    if (error.status === 404) {
      selectProject(null);
      notice('Este projeto não está mais disponível.');
    }
  }
}

function selectProject(project) {
  state.project = project;
  renderProjectPage();
  updateContext(project && metricsOf(project.tasks));
  refreshSelection(project);
  refreshTasks(1);
  updateLocation();
  $('#tasks-title').focus();
}

function renderTaskPage() {
  const data = state.taskData;
  const region = $('#tasks');
  const active = document.activeElement?.closest('#tasks .task-link');
  const count = $('#task-count');
  if (!data) return;
  count.textContent = data.total === 1 ? '1 tarefa' : data.total + ' tarefas';
  $('#export-page').hidden = !data.items.length;
  const filtered = Object.values(state.filters).some(Boolean);
  region.replaceChildren(data.items.length
    ? state.view === 'schedule'
      ? scheduleView(data.items, state.user, taskDialog.open)
      : taskList(data.items, state.view, state.user, taskDialog.open)
    : empty(
      filtered ? 'Nenhuma tarefa corresponde aos filtros' : 'Nenhuma tarefa nesta seleção',
      filtered ? 'Remova filtros para ver mais resultados.' : 'Selecione um projeto ou crie uma tarefa no projeto atual.',
      filtered ? button('Limpar filtros', resetTaskFilters, 'outline') : null,
    ));
  if (active) (document.getElementById(active.id) ?? $('#tasks-title')).focus();
  $('#task-pagination').replaceChildren(pagination(data, refreshTasks, 'Páginas de tarefas') ?? '');
}

async function refreshTasks(page = state.taskPage, focus = false, keepVisible = false) {
  const job = jobs.tasks.begin();
  state.taskPage = page;
  state.taskData = null;
  const region = $('#tasks');
  $('#export-page').hidden = true;
  if (!keepVisible) {
    $('#task-count').textContent = '';
    $('#task-pagination').replaceChildren();
    region.replaceChildren(loading('Carregando tarefas…'));
  }
  try {
    const data = await state.provider.tasks({
      ...state.filters,
      project_id: state.project?.id,
      page,
    }, job.signal);
    if (!job.current()) return;
    if (page > Math.max(1, data.pages)) return refreshTasks(Math.max(1, data.pages), focus, keepVisible);
    state.taskData = data;
    renderTaskPage();
    updateLocation();
    if (focus) $('#tasks-title').focus();
  } catch (error) {
    if (job.current()) {
      const hadTaskFocus = document.activeElement?.matches('#tasks .task-link');
      region.replaceChildren(queryFailure(error, () => refreshTasks(page)));
      $('#task-count').textContent = '';
      $('#export-page').hidden = true;
      $('#task-pagination').replaceChildren();
      if (hadTaskFocus) $('#tasks-title').focus();
    }
  }
}

function refresh() {
  if (!state.provider) return;
  refreshSummary();
  refreshProjects();
  refreshTasks();
  refreshTags();
  refreshSelection();
}

function editProject(project) {
  dialog.show(project ? 'Editar projeto' : 'Novo projeto', projectForm(project, async (data) => {
    const result = await state.provider.saveProject(project?.id, data);
    jobs.selection.cancel();
    dialog.close();
    state.project = result;
    updateContext(metricsOf(result.tasks));
    refreshSummary();
    refreshProjects(project ? state.projectPage : 1);
    refreshTasks(1);
    notice(project ? 'Projeto atualizado.' : 'Projeto criado.');
  }, dialog.close));
}

function removeProject(project) {
  dialog.show('Excluir projeto', confirmForm(
    'Excluir “' + project.name + '” também exclui as tarefas e comentários do projeto. Esta ação não pode ser desfeita.',
    'Excluir definitivamente',
    async () => {
      await state.provider.deleteProject(project.id);
      dialog.close();
      selectProject(null);
      refreshProjects();
      refreshSummary();
      notice('Projeto excluído.');
    },
    dialog.close,
  ));
}

function openAuth(mode = 'login') {
  dialog.show(mode === 'register' ? 'Criar conta' : 'Entrar', authForm(mode, async (data) => {
    if (mode === 'register') {
      await api.register(data);
      openAuth();
      notice('Conta criada. Entre com seu usuário e senha.');
      return;
    }
    const user = await api.login(data);
    dialog.close();
    const navigation = readNavigation(window.location.search);
    await switchTo('online', navigation, user);
    if (state.user === user && !$('#notice').textContent) notice('Sessão iniciada para ' + user.username + '.');
  }, () => openAuth(mode === 'login' ? 'register' : 'login'), dialog.close));
}

function openAccount() {
  if (!state.user) return openAuth();
  dialog.show('Conta', accountForm(state.user, async (email) => {
    state.user = await api.updateEmail(email);
    dialog.close();
    syncIdentity();
    notice('E-mail atualizado.');
  }, () => logout('Sessão encerrada.'), changePassword, dialog.close));
}

function logout(message) {
  dialog.close();
  void switchTo('online');
  $('#account').focus();
  notice(message);
}

function changePassword() {
  dialog.show('Alterar senha', passwordForm(async (data) => {
    await api.changePassword(data);
    logout('Senha alterada. Entre novamente para continuar.');
  }, openAccount));
}

function resetTaskFilters() {
  $('#task-filters').reset();
  state.filters = clearFilters();
  refreshTasks(1, true);
}

function changeView(mode, sync = true) {
  state.view = mode;
  $('#list-view').setAttribute('aria-pressed', String(mode === 'list'));
  $('#board-view').setAttribute('aria-pressed', String(mode === 'board'));
  $('#schedule-view').setAttribute('aria-pressed', String(mode === 'schedule'));
  renderTaskPage();
  if (sync) updateLocation();
}

const taskDialog = createTaskDialog({
  dialog,
  provider: () => state.provider,
  user: () => state.user,
  onChange(message) {
    if (message) notice(message);
    refreshTasks(state.taskPage, false, true);
    refreshSummary();
    refreshProjects();
    refreshSelection();
  },
  onTags: refreshTags,
});

$('#connection').addEventListener('click', () => connect());
$('#account').addEventListener('click', openAccount);
$('#refresh').addEventListener('click', refresh);
$('#new-project').addEventListener('click', () => editProject(null));
$('#new-task').addEventListener('click', () => {
  const project = state.project;
  if (!project) return;
  dialog.show('Nova tarefa', taskForm(null, state.user, async (data) => {
    await state.provider.saveTask(project.id, null, data);
    dialog.close();
    refresh();
    notice('Tarefa criada.');
  }, dialog.close));
});
$('#project-search').addEventListener('submit', (event) => {
  event.preventDefault();
  state.projectSearch = String(new FormData(event.currentTarget).get('search')).trim();
  refreshProjects(1, true);
});
$('#task-filters').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!assigneeFilterValue(form.elements.assignee_id)) return;
  state.filters = readFilters(new FormData(form));
  refreshTasks(1, true);
});
$('#owner-filter').addEventListener('click', () => {
  if (!state.user) return;
  const form = $('#task-filters');
  form.elements.assignee_id.value = state.user.id;
  form.requestSubmit();
});
$('#clear-filters').addEventListener('click', resetTaskFilters);
$('#list-view').addEventListener('click', () => changeView('list'));
$('#board-view').addEventListener('click', () => changeView('board'));
$('#schedule-view').addEventListener('click', () => changeView('schedule'));
$('#export-page').addEventListener('click', () => {
  if (state.taskData?.items.length) downloadCsv(tasksCsv(state.taskData.items));
});

connect({ initial: true });
