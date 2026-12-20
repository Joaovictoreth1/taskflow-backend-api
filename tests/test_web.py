from tests.conftest import client


def test_web_serves_landing_and_local_modules_without_replacing_api():
    landing = client.get("/web/")
    assert landing.status_code == 200
    assert "text/html" in landing.headers["content-type"]
    assert "<title>TaskFlow" in landing.text

    workspace = client.get("/web/workspace.html")
    assert workspace.status_code == 200
    assert 'id="task-filters"' in workspace.text

    module = client.get("/web/workspace/main.js")
    assert module.status_code == 200
    assert "javascript" in module.headers["content-type"]

    assert client.get("/").json()["status"] == "ok"
    assert client.get("/health").json() == {"status": "healthy"}
    assert client.get("/docs").status_code == 200


def test_web_mount_does_not_serve_test_tooling_or_backend_files():
    for path in (
        "/web/package.json",
        "/web/tests/test_web.py",
        "/web/.env",
        "/web/%2e%2e/app/main.py",
    ):
        assert client.get(path).status_code == 404
