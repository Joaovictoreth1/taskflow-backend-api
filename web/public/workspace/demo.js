import { PAGE_SIZE, matchesTask, metricsOf, pageOf } from './domain.js';
import { ApiError } from './api.js';

const user = { id: 1, username: 'operador-demo', email: 'demo@example.invalid' };
const storageKey = 'taskflow-offline-v1';
const stamp = () => new Date().toISOString();
const dateOffset = (days) => new Date(Date.now() + days * 86400000).toISOString();

const labels = [
  { id: 1, name: 'interface', color: '#aaef66' },
  { id: 2, name: 'revisao', color: '#ffc277' },
  { id: 3, name: 'infra', color: '#93c7ff' },
];

const sampleProjects = [
  [1, 'Operação Aurora', 'Planejamento do próximo ciclo da equipe de produto.'],
  [2, 'Estação de pesquisa', 'Uma rotina para validar hipóteses e registrar descobertas.'],
  [3, 'Observabilidade', 'Acompanhar sinais da aplicação e organizar respostas operacionais.'],
];

const sampleTasks = [
  [1, 1, 'Mapear o fluxo de entrada', 'Registre cada etapa até a primeira ação concluída.', 'done', 'high', -3, 1, [1]],
  [2, 1, 'Prototipar a revisão semanal', 'Preparar uma primeira versão com os principais indicadores.', 'in_progress', 'urgent', 2, 1, [1, 2]],
  [3, 1, 'Revisar estados vazios', 'Validar instruções e próximos passos para uma nova equipe.', 'todo', 'medium', 4, null, [1]],
  [4, 1, 'Consolidar decisões do ciclo', 'Separar decisões aprovadas das hipóteses ainda abertas.', 'todo', 'low', null, 2, []],
  [5, 2, 'Preparar roteiro de entrevistas', 'Incluir perguntas abertas e reservar tempo para anotações.', 'in_progress', 'high', -1, 2, [2]],
  [6, 2, 'Agrupar sinais recorrentes', 'Relacionar observações com os critérios da pesquisa.', 'todo', 'medium', 5, 1, [2]],
  [7, 2, 'Revisar amostra de participantes', 'Identificar lacunas antes do próximo convite.', 'done', 'low', -4, 2, []],
  [8, 3, 'Validar a sonda de saúde', 'Conferir respostas em estado normal e durante indisponibilidade.', 'done', 'high', -1, 1, [3]],
  [9, 3, 'Projetar escala de alertas', 'Definir quando observar, notificar ou escalar.', 'todo', 'urgent', 3, null, [3]],
  [10, 3, 'Documentar o procedimento de retorno', 'Registrar a ordem de recuperação e a verificação final.', 'in_progress', 'medium', 7, 2, [2, 3]],
];

function seed() {
  return {
    version: 1,
    next: { projects: 4, tasks: 11, tags: 4, comments: 3 },
    tags: structuredClone(labels),
    projects: sampleProjects.map(([id, name, description]) => ({
      id, name, description, owner_id: user.id, created_at: stamp(),
    })),
    tasks: sampleTasks.map(([id, project_id, title, description, status, priority, days, assignee_id, tags]) => ({
      id, project_id, title, description, status, priority, assignee_id,
      created_at: stamp(), due_date: days === null ? null : dateOffset(days), tags,
    })),
    comments: [
      { id: 1, task_id: 2, user_id: 2, author_name: 'lia-demo', content: 'A revisão deve separar o que está em execução do que ainda depende de decisão.', created_at: stamp() },
      { id: 2, task_id: 5, user_id: 1, author_name: user.username, content: 'Incluí espaço para anotar hipóteses que surgirem nas entrevistas.', created_at: stamp() },
    ],
  };
}

function load(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) ?? 'null');
    if (saved?.version === 1
      && ['projects', 'tasks', 'tags', 'comments'].every((name) => Array.isArray(saved[name]) && Number.isSafeInteger(saved.next?.[name]))) {
      return saved;
    }
  } catch {
    // Private browsing and malformed demo data are both recoverable.
  }
  return seed();
}

function defaultStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function createDemo({ storage = defaultStorage() } = {}) {
  let state = load(storage);

  function persist() {
    try {
      storage?.setItem(storageKey, JSON.stringify(state));
    } catch {
      // The current demo session still works with an in-memory store.
    }
  }

  function find(name, id) {
    const item = state[name].find((entry) => entry.id === Number(id));
    if (!item) throw new ApiError('Este item não está na demonstração.', { status: 404 });
    return item;
  }

  function next(name) {
    return state.next[name]++;
  }

  function taskView(task) {
    return structuredClone({
      ...task,
      tags: state.tags.filter((tag) => task.tags.includes(tag.id)),
    });
  }

  function projectView(project) {
    return {
      ...project,
      tasks: state.tasks.filter((task) => task.project_id === project.id).map(taskView),
    };
  }

  function removeTask(id) {
    state.tasks = state.tasks.filter((task) => task.id !== id);
    state.comments = state.comments.filter((comment) => comment.task_id !== id);
  }

  return {
    user: { ...user },
    async projects({ page = 1, search = '' } = {}) {
      const query = search.toLowerCase();
      return pageOf(state.projects.filter((project) => project.name.toLowerCase().includes(query)).map(projectView), page);
    },
    async project(id) {
      return projectView(find('projects', id));
    },
    async saveProject(id, body) {
      const project = id ? find('projects', id) : { id: next('projects'), owner_id: user.id, created_at: stamp() };
      Object.assign(project, body);
      if (!id) state.projects.push(project);
      persist();
      return projectView(project);
    },
    async deleteProject(id) {
      const project = find('projects', id);
      const tasks = state.tasks.filter((task) => task.project_id === project.id);
      for (const task of tasks) removeTask(task.id);
      state.projects = state.projects.filter((entry) => entry.id !== project.id);
      persist();
    },
    async tasks({ page = 1, ...filters } = {}) {
      return pageOf(state.tasks.map(taskView).filter((task) => matchesTask(task, filters)), page, PAGE_SIZE);
    },
    async task(id) {
      return taskView(find('tasks', id));
    },
    async saveTask(projectId, id, body) {
      const task = id ? find('tasks', id) : {
        id: next('tasks'), project_id: find('projects', projectId).id, created_at: stamp(), tags: [],
      };
      Object.assign(task, body);
      if (!id) state.tasks.push(task);
      persist();
      return taskView(task);
    },
    async deleteTask(id) {
      removeTask(find('tasks', id).id);
      persist();
    },
    async comments(id) {
      const task = find('tasks', id);
      return structuredClone(state.comments.filter((comment) => comment.task_id === task.id));
    },
    async addComment(id, content) {
      const task = find('tasks', id);
      const comment = { id: next('comments'), task_id: task.id, user_id: user.id, author_name: user.username, content, created_at: stamp() };
      state.comments.push(comment);
      persist();
      return { ...comment };
    },
    async deleteComment(id, commentId) {
      const comment = find('comments', commentId);
      if (comment.task_id !== Number(id)) throw new ApiError('Comentário indisponível.', { status: 404 });
      state.comments = state.comments.filter((entry) => entry.id !== comment.id);
      persist();
    },
    async tags() {
      return structuredClone(state.tags);
    },
    async saveTag(body) {
      if (state.tags.some(({ name }) => name === body.name)) throw new ApiError('A etiqueta já existe.', { status: 400 });
      const tag = { id: next('tags'), ...body };
      state.tags.push(tag);
      persist();
      return { ...tag };
    },
    async taskTag(id, tagId, on) {
      const task = find('tasks', id);
      const tag = find('tags', tagId);
      task.tags = on ? [...new Set([...task.tags, tag.id])] : task.tags.filter((value) => value !== tag.id);
      persist();
      return taskView(task);
    },
    async analytics() {
      return { ...metricsOf(state.tasks), total_projects: state.projects.length };
    },
  };
}
