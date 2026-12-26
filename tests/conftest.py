"""Pytest configuration and shared fixtures for TaskFlow API."""

import os
from secrets import token_urlsafe

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

os.environ["SECRET_KEY"] = token_urlsafe(32)

from app.database import Base, get_db
from app.main import app
from app import crud, schemas
from app.security import create_access_token

# Shared test database
TEST_DB_URL = "sqlite:///:memory:"

test_engine = create_engine(
    TEST_DB_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(
    autocommit=False, autoflush=False, bind=test_engine
)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


# Disable rate limiter during automated testing so rapid test runs are not throttled
app.state.limiter.enabled = False

# Apply dependency override once for the test session
app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def setup_database():
    """Create fresh tables before each test and drop them afterwards."""
    Base.metadata.create_all(bind=test_engine)
    yield
    Base.metadata.drop_all(bind=test_engine)


client = TestClient(app)


@pytest.fixture
def authenticate_owner(setup_database):
    with TestingSessionLocal() as db:
        owner = crud.create_user(db, schemas.UserCreate(
            username="fixture_owner", email="fixture@example.com", password=token_urlsafe(16),
        ))
        token = create_access_token({"sub": owner.username})
    client.headers["Authorization"] = f"Bearer {token}"
    try:
        yield
    finally:
        del client.headers["Authorization"]
