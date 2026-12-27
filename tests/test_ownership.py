"""Verify private resources through the same API used by authenticated clients."""

from fastapi.testclient import TestClient

from tests.conftest import app


def sign_in(client, username):
    credentials = {"username": username, "password": "FixturePassword123"}
    user = create(client, "/auth/register", {"email": f"{username}@example.com", **credentials})
    login = client.post("/auth/login", json=credentials)
    assert login.status_code == 200
    client.headers["Authorization"] = f"Bearer {login.json()['access_token']}"
    return user["id"]


def create(client, path, data):
    response = client.post(path, json=data)
    assert response.status_code == 201, response.text
    return response.json()


def test_non_owner_cannot_access_resources_or_mutate_relationships():
    with TestClient(app) as alice, TestClient(app) as bob, TestClient(app) as guest:
        sign_in(alice, "alice")
        bob_id = sign_in(bob, "bob")
        alice_project = create(alice, "/projects", {"name": "Shared title"})["id"]
        bob_project = create(bob, "/projects", {"name": "Shared title"})["id"]
        alice_tag = create(alice, "/tags", {"name": "private"})["id"]
        bob_tag = create(bob, "/tags", {"name": "private"})["id"]
        alice_task = create(alice, f"/projects/{alice_project}/tasks", {
            "title": "Alice task", "assignee_id": bob_id, "tag_ids": [alice_tag],
        })["id"]
        bob_task_path = f"/tasks/{create(bob, f'/projects/{bob_project}/tasks', {'title': 'Bob task'})['id']}"
        alice_task_path = f"/tasks/{alice_task}"
        comment = create(alice, f"{alice_task_path}/comments", {"content": "Alice comment"})["id"]
        other_task = create(alice, f"/projects/{alice_project}/tasks", {"title": "Other task"})["id"]
        student_data = {"name": "Test Student", "email": "student@example.com"}
        alice_student = create(alice, "/students", student_data)["id"]
        bob_student = create(bob, "/students", student_data)["id"]
        create(alice, f"/students/{alice_student}/profile", {"bio": "Alice profile"})
        project_path = f"/projects/{alice_project}"
        student_path = f"/students/{alice_student}"

        requests = [
            ("GET", project_path, None),
            ("PATCH", project_path, {"name": "Not changed"}),
            ("DELETE", project_path, None),
            ("GET", f"{project_path}/tasks", None),
            ("POST", f"{project_path}/tasks", {"title": "Not inserted"}),
            ("GET", f"/tasks?project_id={alice_project}", None),
            ("GET", f"{project_path}/stats", None),
            ("GET", f"{project_path}/export/csv", None),
            ("GET", alice_task_path, None),
            ("PATCH", alice_task_path, {"title": "Not changed"}),
            ("DELETE", alice_task_path, None),
            ("GET", f"{alice_task_path}/comments", None),
            ("POST", f"{alice_task_path}/comments", {"content": "Not inserted"}),
            ("DELETE", f"{alice_task_path}/comments/{comment}", None),
            ("DELETE", f"{bob_task_path}/comments/{comment}", None),
            ("POST", f"{alice_task_path}/tags/{bob_tag}", None),
            ("DELETE", f"{alice_task_path}/tags/{bob_tag}", None),
            ("POST", f"{bob_task_path}/tags/{alice_tag}", None),
            ("DELETE", f"{bob_task_path}/tags/{alice_tag}", None),
            ("DELETE", f"/tags/{alice_tag}", None),
            ("POST", f"/projects/{bob_project}/tasks", {"title": "Not inserted", "tag_ids": [alice_tag]}),
            ("GET", student_path, None),
            ("PATCH", student_path, {"name": "Not changed"}),
            ("DELETE", student_path, None),
            ("POST", f"{student_path}/profile", {"bio": "Not inserted"}),
            ("PATCH", f"{student_path}/profile", {"bio": "Not changed"}),
        ]
        for method, path, payload in requests:
            kwargs = {} if payload is None else {"json": payload}
            assert bob.request(method, path, **kwargs).status_code == 404, (method, path)
            assert guest.request(method, path, **kwargs).status_code == 401, (method, path)

        assert alice.delete(f"/tasks/{other_task}/comments/{comment}").status_code == 404
        assert [project["id"] for project in bob.get("/projects").json()] == [bob_project]
        projects = bob.get("/projects/paginated?search=Shared").json()
        assert projects["total"] == 1
        assert [project["id"] for project in projects["items"]] == [bob_project]
        assert [tag["id"] for tag in bob.get("/tags").json()] == [bob_tag]
        assert [student["id"] for student in bob.get("/students").json()] == [bob_student]
        tasks = bob.get("/tasks").json()
        assert tasks["total"] == 1
        assert [task["title"] for task in tasks["items"]] == ["Bob task"]
        assert bob.get("/tasks/my-tasks").json()["total"] == 0
        assert bob.get("/tasks?tag=private").json()["total"] == 0
        analytics = bob.get("/analytics/overview").json()
        assert (analytics["total_projects"], analytics["total_tasks"]) == (1, 1)
        assert alice.get(alice_task_path).json()["title"] == "Alice task"
        assert alice.get(f"{alice_task_path}/comments").json()[0]["content"] == "Alice comment"
        assert alice.get(student_path).json()["profile"]["bio"] == "Alice profile"
        assert "Alice task" in alice.get(f"{project_path}/export/csv").text
        bob_csv = bob.get(f"/projects/{bob_project}/export/csv")
        assert bob_csv.status_code == 200
        assert "Bob task" in bob_csv.text
        assert "Alice task" not in bob_csv.text
