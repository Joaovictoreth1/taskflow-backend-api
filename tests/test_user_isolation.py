"""Owner-scoped access to private projects and their tasks."""

from types import SimpleNamespace

import pytest

from tests.conftest import client


def register(username):
    credentials = {"username": username, "password": "TestPassword123!"}
    registration = client.post(
        "/auth/register", json={**credentials, "email": f"{username}@example.com"}
    )
    assert registration.status_code == 201
    login = client.post("/auth/login", json=credentials)
    assert login.status_code == 200
    token = login.json()["access_token"]
    return registration.json()["id"], {"Authorization": f"Bearer {token}"}


@pytest.fixture
def workspace():
    viewer_id, viewer = register("viewer")
    _, owner = register("owner")
    project = client.post("/projects", headers=owner, json={"name": "Private project"})
    assert project.status_code == 201
    project_url = f"/projects/{project.json()['id']}"
    task = client.post(
        f"{project_url}/tasks", headers=owner,
        json={"title": "Private task", "assignee_id": viewer_id, "priority": "urgent", "due_date": "2000-01-01T00:00:00Z"},
    )
    assert task.status_code == 201
    task_url = f"/tasks/{task.json()['id']}"
    return SimpleNamespace(viewer=viewer, owner=owner, project=project_url, task=task_url)


@pytest.mark.parametrize(
    ("method", "resource", "suffix", "payload"),
    [
        ("GET", "project", "", None),
        ("PATCH", "project", "", {"name": "Changed"}),
        ("DELETE", "project", "", None),
        ("GET", "project", "/tasks", None),
        ("POST", "project", "/tasks", {"title": "New task"}),
        ("GET", "project", "/stats", None),
        ("GET", "project", "/export/csv", None),
        ("GET", "task", "", None),
        ("PATCH", "task", "", {"title": "Changed"}),
        ("DELETE", "task", "", None),
        ("GET", "task", "/comments", None),
        ("POST", "task", "/comments", {"content": "New comment"}),
        ("DELETE", "task", "/comments/1", None),
        ("POST", "task", "/tags/1", None),
        ("DELETE", "task", "/tags/1", None),
    ],
)
def test_private_routes_reject_non_owner(workspace, method, resource, suffix, payload):
    url = getattr(workspace, resource)
    response = client.request(method, url + suffix, headers=workspace.viewer, json=payload)
    assert response.status_code == 404
    assert client.get(url).status_code == 404
    assert client.get(workspace.project, headers=workspace.owner).json()["name"] == "Private project"
    assert client.get(workspace.task, headers=workspace.owner).json()["title"] == "Private task"


def test_private_resources_are_excluded_from_lists_and_analytics(workspace):
    for headers, total in [(workspace.viewer, 0), (workspace.owner, 1), ({}, 0)]:
        assert len(client.get("/projects", headers=headers).json()) == total
        for url in ("/projects/paginated", "/tasks"):
            response = client.get(url, headers=headers).json()
            assert response["total"] == len(response["items"]) == total
        analytics = client.get("/analytics/overview", headers=headers).json()
        assert analytics["total_projects"] == analytics["total_tasks"] == total
        assert analytics["overdue_tasks"] == total
        assert analytics["tasks_by_priority"]["urgent"] == total
    assert client.get("/tasks/my-tasks", headers=workspace.viewer).json()["total"] == 0


def test_owner_can_update_and_delete_private_resources(workspace):
    for url, changes in [
        (workspace.task, {"title": "Changed"}),
        (workspace.project, {"name": "Changed"}),
    ]:
        response = client.patch(url, headers=workspace.owner, json=changes)
        assert response.status_code == 200
        assert response.json()[next(iter(changes))] == "Changed"
        assert client.delete(url, headers=workspace.owner).status_code == 204


def test_global_tag_cannot_be_deleted_while_used_by_private_task(workspace):
    tag = client.post("/tags", json={"name": "private-task-tag"}).json()
    tag_url = f"/tags/{tag['id']}"
    task_tag_url = workspace.task + tag_url
    assert client.post(task_tag_url, headers=workspace.owner).status_code == 200
    assert client.delete(tag_url, headers=workspace.viewer).status_code == 404
    assert client.delete(task_tag_url, headers=workspace.owner).status_code == 200
    assert client.delete(tag_url, headers=workspace.viewer).status_code == 204


def test_shared_task_comment_can_only_be_deleted_by_author(workspace):
    project = client.post("/projects", json={"name": "Shared project"}).json()
    task = client.post(f"/projects/{project['id']}/tasks", json={"title": "Shared task"}).json()
    url = f"/tasks/{task['id']}/comments"
    comment = client.post(url, headers=workspace.owner, json={"content": "Shared comment"}).json()
    assert client.delete(f"{url}/{comment['id']}", headers=workspace.viewer).status_code == 404
    assert client.delete(f"{url}/{comment['id']}", headers=workspace.owner).status_code == 204
