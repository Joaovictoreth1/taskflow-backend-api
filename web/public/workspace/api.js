import { PAGE_SIZE, queryString } from './domain.js';

export class ApiError extends Error {
  constructor(message, { status = 0, fields = {}, cause } = {}) {
    super(message, { cause });
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
  }
}

const errorText = {
  400: 'A API não aceitou os dados enviados.',
  401: 'Entre novamente para continuar.',
  403: 'Você não tem permissão para esta ação.',
  404: 'O item não existe ou não está disponível.',
  409: 'Os dados entram em conflito com um registro existente.',
  422: 'Revise os campos indicados.',
  429: 'Há muitas solicitações. Aguarde um momento e tente novamente.',
};

const detailText = new Map([
  ['Username already taken', 'Esse nome de usuário já está em uso.'],
  ['Email already registered', 'Esse e-mail já está cadastrado.'],
  ['Username and password are required', 'Informe o usuário e a senha.'],
  ['Invalid username/email or password', 'Usuário, e-mail ou senha inválidos.'],
  ['User account is deactivated', 'Esta conta está desativada.'],
  ['Inactive user account', 'Esta conta está desativada.'],
  ['Email already in use', 'Esse e-mail já está em uso.'],
  ['Incorrect old password', 'A senha atual está incorreta.'],
  ['Tag already exists', 'Essa etiqueta já existe.'],
]);

function fieldMessage(item) {
  switch (item.type) {
    case 'missing': return 'Preencha este campo.';
    case 'string_too_short':
      if (Number.isInteger(item.ctx?.min_length)) return 'Use pelo menos ' + item.ctx.min_length + ' caracteres.';
      break;
    case 'string_too_long':
      if (Number.isInteger(item.ctx?.max_length)) return 'Use no máximo ' + item.ctx.max_length + ' caracteres.';
      break;
    case 'int_parsing':
    case 'int_type': return 'Informe um número inteiro.';
  }
  return 'Confira o valor deste campo.';
}

function failure(status, data) {
  const detail = data?.detail;
  const fields = {};
  if (Array.isArray(detail)) {
    for (const item of detail) {
      const key = Array.isArray(item?.loc) && item.loc.length > 1 ? item.loc.at(-1) : null;
      if (typeof key === 'string' && !Object.hasOwn(Object.prototype, key)) {
        fields[key] = fieldMessage(item);
      }
    }
  }
  const known = status >= 400 && status < 500 && status !== 429 ? detailText.get(detail) : undefined;
  const message = known ?? errorText[status] ?? 'A API não conseguiu concluir esta ação.';
  return new ApiError(message, { status, fields });
}

export function createApi({ fetcher = globalThis.fetch, timeout = 10000, onExpired = () => {} } = {}) {
  let token = null;
  let session = 0;

  function logout() {
    token = null;
    session++;
  }

  async function request(path, { method = 'GET', body, signal, authenticate = true, deadline = timeout } = {}) {
    const timer = AbortSignal.timeout(deadline);
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const authorization = authenticate ? token : null;
    const requestSession = session;
    if (authorization) headers.Authorization = 'Bearer ' + authorization;
    let response;
    let data;
    try {
      response = await fetcher(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timer]) : timer,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
      });
      if (response.status !== 204 && response.headers.get('content-type')?.includes('application/json')) {
        try {
          data = await response.json();
        } catch (error) {
          if (response.ok) throw error;
        }
      }
    } catch (cause) {
      if (signal?.aborted) throw cause;
      const uncertain = method === 'GET' ? '' : ' A operação pode ter sido concluída; atualize antes de tentar novamente.';
      throw new ApiError('Não foi possível receber uma resposta da API.' + uncertain, { cause });
    }
    if (!response.ok) {
      if (response.status === 401 && authorization && requestSession === session) {
        logout();
        onExpired();
      }
      throw failure(response.status, data);
    }
    if (authorization && requestSession !== session) {
      throw new DOMException('A sessão mudou enquanto a solicitação estava em andamento.', 'AbortError');
    }
    if (response.status === 204) return null;
    if (data === undefined) throw new ApiError('A origem não retornou uma resposta JSON da API.');
    return data;
  }

  async function login(body) {
    const data = await request('/auth/login', { method: 'POST', body, authenticate: false });
    if (typeof data?.access_token !== 'string' || !data.user?.id) throw new ApiError('Sessão inválida.');
    token = data.access_token;
    session++;
    return data.user;
  }

  function write(path, method, body) {
    return request(path, { method, body });
  }

  return {
    async healthy() {
      try {
        const response = await request('/health', { authenticate: false, deadline: 1800 });
        return response?.status === 'healthy';
      } catch {
        return false;
      }
    },
    login,
    register: (body) => request('/auth/register', { method: 'POST', body, authenticate: false }),
    logout,
    me: () => request('/auth/me'),
    updateEmail: (email) => write('/auth/me', 'PATCH', { email }),
    changePassword: (body) => write('/auth/change-password', 'POST', body),
    projects: (filters, signal) => request('/projects/paginated' + queryString({ size: PAGE_SIZE, ...filters }), { signal }),
    project: (id, signal) => request('/projects/' + id, { signal }),
    saveProject: (id, body) => id ? write('/projects/' + id, 'PATCH', body) : write('/projects', 'POST', body),
    deleteProject: (id) => write('/projects/' + id, 'DELETE'),
    tasks: (filters, signal) => request('/tasks' + queryString({ size: PAGE_SIZE, ...filters }), { signal }),
    task: (id, signal) => request('/tasks/' + id, { signal }),
    saveTask: (projectId, id, body) => id
      ? write('/tasks/' + id, 'PATCH', body)
      : write('/projects/' + projectId + '/tasks', 'POST', body),
    deleteTask: (id) => write('/tasks/' + id, 'DELETE'),
    tags: (signal) => request('/tags', { signal }),
    saveTag: (body) => write('/tags', 'POST', body),
    taskTag: (id, tagId, on) => write('/tasks/' + id + '/tags/' + tagId, on ? 'POST' : 'DELETE'),
    comments: (id, signal) => request('/tasks/' + id + '/comments', { signal }),
    addComment: (id, content) => write('/tasks/' + id + '/comments', 'POST', { content }),
    deleteComment: (id, commentId) => write('/tasks/' + id + '/comments/' + commentId, 'DELETE'),
    analytics: (signal) => request('/analytics/overview', { signal }),
  };
}
