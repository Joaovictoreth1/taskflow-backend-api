# 🚀 TaskFlow Backend API

![CI](https://github.com/Joaovictoreth1/taskflow-backend-api/actions/workflows/ci.yml/badge.svg)
![Python](https://img.shields.io/badge/Python-3.11%20%7C%203.12-blue?logo=python)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-red?logo=sqlalchemy)
![Pydantic](https://img.shields.io/badge/Pydantic-v2-E92063?logo=pydantic)
![JWT Auth](https://img.shields.io/badge/Auth-JWT%20%2B%20Bcrypt-orange?logo=jsonwebtokens)
![License](https://img.shields.io/badge/License-MIT-green)

A production-ready RESTful API for task and project management, built with **FastAPI**, **SQLAlchemy 2.0**, **Pydantic v2**, **JWT Authentication (OAuth2 Bearer)**, **Alembic migrations**, and **Docker**.

---

## 📐 Architecture

```text
taskflow-backend-api/
├── alembic/                 # Database migrations with Alembic
│   ├── versions/            # Migration revisions
│   └── env.py               # Migration runtime configuration
├── app/
│   ├── __init__.py          # Package init
│   ├── main.py              # FastAPI app, CORS, SlowAPI rate limiting, routes
│   ├── database.py          # SQLAlchemy engine & session (SQLite / PostgreSQL)
│   ├── models.py            # Relational ORM models (User, Student, Profile, Project, Task)
│   ├── schemas.py           # Pydantic v2 schemas with strict validation & pagination
│   ├── crud.py              # Isolated database operations
│   ├── security.py          # Password hashing (bcrypt) & JWT token lifecycle
│   └── dependencies.py      # OAuth2 Bearer user authentication dependencies
├── tests/
│   ├── conftest.py          # Shared test fixtures & SQLite in-memory test database
│   ├── test_api.py          # Base CRUD & relational integration tests (42 tests)
│   ├── test_auth.py         # JWT registration, login, protected routes (14 tests)
│   ├── test_tasks_advanced.py # Priorities, due dates, filtering & envelope pagination (15 tests)
│   ├── test_analytics_and_comments.py # Analytics, task comments, CSV export & password updates (16 tests)
│   └── test_tags_and_assignment.py # Tags many-to-many, task assignment, /tasks/my-tasks (14 tests)
├── .github/workflows/
│   └── ci.yml               # Automated matrix CI testing across Python 3.11 & 3.12
├── seed.py                  # Database seeder for demo users, projects, tasks, and tags
├── Dockerfile               # Multi-stage production container image
├── docker-compose.yml       # Full stack: FastAPI + PostgreSQL 16
├── requirements.txt         # Pinned production & test dependencies
├── alembic.ini              # Alembic environment configuration
├── .env.example             # Example environment variables
├── .gitignore               # Strict git ignore patterns
└── README.md                # Project documentation
```

---

## 🗃️ Data Models & Relationships

| Relationship | Models | Cardinality | Key Fields |
|---|---|---|---|
| User ➔ Projects | `users` ➔ `projects` | **One-to-Many** | `username`, `email`, `hashed_password`, `is_active` |
| Student ↔ Profile | `students` ↔ `profiles` | **One-to-One** | `name`, `email`, `bio`, `avatar_url` |
| Project ➔ Tasks | `projects` ➔ `tasks` | **One-to-Many** | `name`, `description`, `owner_id` |
| Task ➔ Comments | `tasks` ➔ `task_comments` | **One-to-Many** | `author_name`, `content`, `user_id` |
| Task ↔ Tags | `tasks` ↔ `tags` | **Many-to-Many** | `name`, `color` via `task_tags` table |
| User ➔ Assigned Tasks | `users` ➔ `tasks` | **One-to-Many** | `assignee_id` |

### Task Attributes
- **Status:** `todo` (default), `in_progress`, `done`
- **Priority:** `low`, `medium` (default), `high`, `urgent`
- **Due Date:** Optional ISO 8601 datetime (`due_date`). An explicit offset is converted to UTC; values without an offset are treated as UTC. Send `null` in a task PATCH to clear the deadline.

---

## 🔐 Authentication & Security

- **Password Hashing:** Native `bcrypt` with automatic 12-round salt and 72-byte truncation safeguard.
- **Access Tokens:** Signed HMAC-SHA256 (HS256) JSON Web Tokens with configurable expiration.
- **Route Protection:** `Depends(get_current_active_user)` dependency enforcing valid Bearer tokens.
- **Rate Limiting:** `SlowAPI` integration protecting public and auth endpoints against brute force attacks.

---

## 🛠️ Quickstart

### 1. Local Environment Setup

```bash
# Clone the repository
git clone https://github.com/Joaovictoreth1/taskflow-backend-api.git
cd taskflow-backend-api

# Create & activate virtual environment
python -m venv venv
venv\Scripts\activate       # Windows
source venv/bin/activate    # Linux / macOS

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
python -c 'import secrets; print(secrets.token_hex(32))'
```

Cole a chave gerada em `SECRET_KEY` no seu `.env`. Mantenha esse arquivo fora do Git.

### 2. Database Migrations

Em um banco existente já na revisão `204f57baebb7`, faça backup e execute a migração antes de iniciar a nova API. Exporte `DATABASE_URL` para a sessão que executa o Alembic.

```bash
# Apply migrations to head
alembic upgrade head
```

Projetos legados sem proprietário, além de alunos e etiquetas anteriores à migração, ficam ocultos da API até revisão administrativa da titularidade. A migração preserva esses registros e não atribui donos automaticamente. Verifique os vínculos de etiquetas antes de reatribuir registros legados. Em banco local vazio, o startup da API cria o esquema atual.

### 3. Run Development Server

```bash
uvicorn app.main:app --env-file .env --reload --port 8000
```

- Interactive OpenAPI Swagger UI: `http://localhost:8000/docs`
- ReDoc Documentation: `http://localhost:8000/redoc`

---

## Painel web TaskFlow

Depois de instalar `requirements.txt` e configurar o banco conforme o Quickstart,
inicie o FastAPI e abra **<http://localhost:8000/web/>**. Não é necessário Node.js
para rodar o painel: o FastAPI serve HTML, CSS e JavaScript locais em `/web/`.
A API e a documentação continuam em `/` e `/docs`.

- Crie e edite projetos, selecione um projeto para incluir tarefas e abra uma tarefa
  para editar o status, a prioridade e o prazo ou comentar e gerenciar etiquetas.
- Use os filtros pelo título ou descrição, status, prioridade, etiqueta e ID de
  responsável. A lista, o quadro e a agenda de prazos mostram a mesma página de
  resultados. A URL conserva a seleção e os filtros, mas não inclui credenciais.
  Os indicadores mostram a distribuição por prioridade e status da sua conta.
- Crie uma conta ou entre para acessar o painel conectado e seus dados. O token
  fica somente em memória; ao recarregar a página, entre novamente para restaurar
  a seleção e os filtros da URL. No menu da conta, você pode atualizar o e-mail ou
  alterar a senha.
- A API não tem um diretório de usuários. Para atribuir a outra pessoa, use o
  ID de uma conta existente. O painel não modifica as permissões da API.
- O prazo escolhido vale até o fim da data em UTC. O CSV exporta a página
  atual, não todos os resultados.

Para exportar todas as tarefas de um projeto, use a rota autenticada
`GET /projects/{id}/export/csv` da API. Diferentemente do botão do painel,
essa rota não usa os filtros ou a paginação da interface.

Se a API estiver indisponível, o painel mostra **Demonstração offline** e usa
dados de exemplo, separados dos dados reais. As alterações da demo ficam no
navegador, nunca são sincronizadas e não exigem credenciais. **Reconectar API**
volta à tela de entrada quando a sondagem de saúde responde. Para testar a demo sem
FastAPI, rode `python -m http.server 8000 --directory web/public` na raiz (com
a porta livre) e abra <http://localhost:8000/>. Uma aba já aberta também
permite verificar a conexão e trocar para a demo se o servidor parar.

### Validação do painel

Com Node.js 24 e as dependências Python instaladas, a partir de `web/`:

```bash
npm ci
npx playwright install chromium
npm run check
npm test
npm run test:e2e
```

O Playwright inicia o FastAPI em `127.0.0.1:8317` com um banco SQLite descartável;
se o Python do ambiente virtual não estiver no PATH, defina
`TASKFLOW_PYTHON=../.venv/bin/python`. Para medir o Lighthouse mobile, com
o FastAPI iniciado e Chrome/Chromium instalado:

```bash
npm run lighthouse -- http://localhost:8000/web/ --only-categories=performance,accessibility --output=html --output-path=taskflow-lighthouse.html
```

## 🐳 Docker & Docker Compose

Para iniciar a API com PostgreSQL 16 via Docker Compose, defina `SECRET_KEY` e `POSTGRES_PASSWORD` no `.env`. Gere um valor hexadecimal diferente para cada uma usando o comando do início rápido. Se já houver um volume PostgreSQL, informe a senha desse banco ou atualize-a no PostgreSQL antes de alterar a configuração.

```bash
docker compose up -d --build
```

The API will be available at `http://localhost:8000` with PostgreSQL connected on port `5433`.

Use `GET /health` as a process liveness check. It does not query PostgreSQL
and should not be used alone to confirm database readiness.

---

## 🧪 Automated Testing

The integration suite covers CRUD, authentication, relational cascades, and pagination. Install `requirements.txt`, then run the suite from the repository root with an isolated SQLite URL so application startup does not connect to a configured deployment database:

```bash
DATABASE_URL=sqlite:// python -m pytest tests/ -v
```

Test fixtures use a separate in-memory SQLite database and reset its tables between tests. They disable request throttling so the CRUD and authentication tests are not affected by the rate limiter.

Na exportação CSV, títulos e descrições que uma planilha poderia interpretar como fórmulas recebem um apóstrofo inicial. A API não altera o texto salvo.

Projetos, tarefas, comentários, etiquetas, alunos, perfis, relatórios e exportações exigem `Authorization: Bearer <token>`. A API retorna **401** sem autenticação e **404** para IDs inexistentes ou de outra conta. Listagens, contagens e buscas mostram somente os recursos da conta autenticada. Tarefas e comentários herdam o dono do projeto; atribuir uma tarefa a outro usuário não concede acesso.

---

## 📡 API Reference Summary

### Authentication
- `POST /auth/register` — Register a new account (`username`, `email`, `password`)
- `POST /auth/login` — Login and receive a JWT Bearer token
- `GET /auth/me` — Retrieve current authenticated user profile

### Projects & Pagination
- `POST /projects` — Create a project owned by the authenticated user (Bearer token required).
- `GET /projects` — List projects (with search query `?search=keyword`)
- `GET /projects/paginated` — Paginated envelope (`?page=1&size=10`)
- `GET /projects/{id}` — Get project details including associated tasks
- `PATCH /projects/{id}` — Update project
- `DELETE /projects/{id}` — Delete project (cascades to associated tasks)

### Tasks & Filtering
- `POST /projects/{id}/tasks` — Create task with status, priority, and due date
- `GET /projects/{id}/tasks` — List tasks by ascending ID, with `skip` and `limit`
- `GET /tasks` — Multi-criteria filter (`?status=done&priority=urgent&search=auth&page=1&size=10`)
- `GET /tasks/{id}` — Get single task
- `PATCH /tasks/{id}` — Update task status, priority, or due date
- `DELETE /tasks/{id}` — Delete task

### Students & Profiles (1:1)
- `POST /students` — Create student (optional nested profile)
- `GET /students` — List students
- `GET /students/{id}` — Get student with profile
- `POST /students/{id}/profile` — Create profile for student
- `PATCH /students/{id}/profile` — Update profile

---

## 📄 License
This project is open-sourced under the MIT License.
