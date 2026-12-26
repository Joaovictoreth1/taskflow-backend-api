"""CRUD operations for all models (Students, Profiles, Projects, Tasks, Users)."""

from typing import Optional
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from sqlalchemy import case, func, or_

from app import models, schemas
from app.security import hash_password, verify_password


# ══════════════════════════════════════════════════════════════════════════════
# USER CRUD (Authentication & Security)
# ══════════════════════════════════════════════════════════════════════════════

def create_user(db: Session, user: schemas.UserCreate) -> models.User:
    """Create a new user with bcrypt-hashed password."""
    db_user = models.User(
        username=user.username.lower(),
        email=user.email.lower(),
        hashed_password=hash_password(user.password),
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user


def get_user(db: Session, user_id: int) -> models.User | None:
    return db.query(models.User).filter(models.User.id == user_id).first()


def get_user_by_username(db: Session, username: str) -> models.User | None:
    return db.query(models.User).filter(models.User.username == username.lower()).first()


def get_user_by_email(db: Session, email: str) -> models.User | None:
    return db.query(models.User).filter(models.User.email == email.lower()).first()


def authenticate_user(
    db: Session, username_or_email: str, password: str
) -> models.User | None:
    """Authenticate a user by username or email and plaintext password."""
    identifier = username_or_email.lower().strip()
    user = (
        db.query(models.User)
        .filter(or_(models.User.username == identifier, models.User.email == identifier))
        .first()
    )
    if not user:
        return None
    if not verify_password(password, user.hashed_password):
        return None
    return user


# ══════════════════════════════════════════════════════════════════════════════
# STUDENT CRUD
# ══════════════════════════════════════════════════════════════════════════════

def create_student(db: Session, student: schemas.StudentCreate, *, owner_id: int) -> models.Student:
    db_student = models.Student(name=student.name, email=student.email, owner_id=owner_id)
    db.add(db_student)
    db.flush()

    if student.profile:
        db_profile = models.Profile(
            student_id=db_student.id,
            bio=student.profile.bio,
            avatar_url=student.profile.avatar_url,
        )
        db.add(db_profile)

    db.commit()
    db.refresh(db_student)
    return db_student


def get_student(db: Session, student_id: int, *, owner_id: int) -> models.Student | None:
    return db.query(models.Student).filter_by(id=student_id, owner_id=owner_id).first()


def get_student_by_email(db: Session, email: str, *, owner_id: int) -> models.Student | None:
    return db.query(models.Student).filter_by(email=email.lower(), owner_id=owner_id).first()


def get_students(db: Session, *, owner_id: int, skip: int = 0, limit: int = 100) -> list[models.Student]:
    return db.query(models.Student).filter_by(owner_id=owner_id).order_by(models.Student.id).offset(skip).limit(limit).all()


def update_student(
    db: Session, student_id: int, student: schemas.StudentUpdate, *, owner_id: int
) -> models.Student | None:
    db_student = get_student(db, student_id, owner_id=owner_id)
    if not db_student:
        return None

    update_data = student.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_student, key, value)

    db.commit()
    db.refresh(db_student)
    return db_student


def delete_student(db: Session, student_id: int, *, owner_id: int) -> bool:
    db_student = get_student(db, student_id, owner_id=owner_id)
    if not db_student:
        return False
    db.delete(db_student)
    db.commit()
    return True


# ══════════════════════════════════════════════════════════════════════════════
# PROFILE CRUD
# ══════════════════════════════════════════════════════════════════════════════

def create_profile(
    db: Session, student: models.Student, profile: schemas.ProfileCreate
) -> models.Profile | None:
    if student.profile:
        return None  # Already has a profile (1:1)

    db_profile = models.Profile(
        student_id=student.id, bio=profile.bio, avatar_url=profile.avatar_url
    )
    db.add(db_profile)
    db.commit()
    db.refresh(db_profile)
    return db_profile


def update_profile(
    db: Session, student_id: int, profile: schemas.ProfileUpdate, *, owner_id: int
) -> models.Profile | None:
    db_student = get_student(db, student_id, owner_id=owner_id)
    if not db_student or not db_student.profile:
        return None

    update_data = profile.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_student.profile, key, value)

    db.commit()
    db.refresh(db_student.profile)
    return db_student.profile


# ══════════════════════════════════════════════════════════════════════════════
# PROJECT CRUD
# ══════════════════════════════════════════════════════════════════════════════

def create_project(
    db: Session, project: schemas.ProjectCreate, *, owner_id: int
) -> models.Project:
    db_project = models.Project(
        name=project.name,
        description=project.description,
        owner_id=owner_id,
    )
    db.add(db_project)
    db.commit()
    db.refresh(db_project)
    return db_project


def get_project(db: Session, project_id: int, *, owner_id: int) -> models.Project | None:
    return db.query(models.Project).filter_by(id=project_id, owner_id=owner_id).first()


def get_projects(
    db: Session,
    *,
    owner_id: int,
    skip: int = 0,
    limit: int = 100,
    search: Optional[str] = None,
) -> list[models.Project]:
    query = db.query(models.Project).filter_by(owner_id=owner_id)
    if search:
        query = query.filter(models.Project.name.ilike(f"%{search}%"))
    return query.order_by(models.Project.id).offset(skip).limit(limit).all()


def count_projects(db: Session, *, owner_id: int, search: Optional[str] = None) -> int:
    query = db.query(models.Project).filter_by(owner_id=owner_id)
    if search:
        query = query.filter(models.Project.name.ilike(f"%{search}%"))
    return query.count()


def update_project(
    db: Session, project_id: int, project: schemas.ProjectUpdate, *, owner_id: int
) -> models.Project | None:
    db_project = get_project(db, project_id, owner_id=owner_id)
    if not db_project:
        return None

    update_data = project.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_project, key, value)

    db.commit()
    db.refresh(db_project)
    return db_project


def delete_project(db: Session, project_id: int, *, owner_id: int) -> bool:
    db_project = get_project(db, project_id, owner_id=owner_id)
    if not db_project:
        return False
    db.delete(db_project)
    db.commit()
    return True


# ══════════════════════════════════════════════════════════════════════════════
# TASK CRUD
# ══════════════════════════════════════════════════════════════════════════════

def create_task(
    db: Session, project_id: int, task: schemas.TaskCreate, *, owner_id: int
) -> models.Task | None:
    db_project = get_project(db, project_id, owner_id=owner_id)
    if not db_project:
        return None

    db_task = models.Task(
        project_id=project_id,
        assignee_id=task.assignee_id,
        title=task.title,
        description=task.description,
        status=models.TaskStatus(task.status),
        priority=models.TaskPriority(task.priority),
        due_date=_utc_due_date(task.due_date),
    )

    if task.tag_ids:
        tag_ids = set(task.tag_ids)
        tags = db.query(models.Tag).filter(models.Tag.owner_id == owner_id, models.Tag.id.in_(tag_ids)).all()
        if len(tags) != len(tag_ids):
            return None
        db_task.linked_tags = tags

    db.add(db_task)
    db.commit()
    db.refresh(db_task)
    return db_task


def owned_tasks(db: Session, owner_id: int):
    return db.query(models.Task).filter(models.Task.project.has(owner_id=owner_id))


def get_task(db: Session, task_id: int, *, owner_id: int) -> models.Task | None:
    return owned_tasks(db, owner_id).filter(models.Task.id == task_id).first()


def get_tasks_by_project(
    db: Session, project_id: int, *, owner_id: int, skip: int = 0, limit: int = 100
) -> list[models.Task]:
    return (
        owned_tasks(db, owner_id)
        .filter(models.Task.project_id == project_id)
        .order_by(models.Task.id)
        .offset(skip)
        .limit(limit)
        .all()
    )


def filter_tasks(
    db: Session,
    *,
    owner_id: int,
    project_id: Optional[int] = None,
    assignee_id: Optional[int] = None,
    status: Optional[models.TaskStatus] = None,
    priority: Optional[models.TaskPriority] = None,
    search: Optional[str] = None,
    tag: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
) -> tuple[list[models.Task], int]:
    """Filter tasks with multiple criteria and return both items and total count."""
    query = owned_tasks(db, owner_id)

    if project_id is not None:
        query = query.filter(models.Task.project_id == project_id)
    if assignee_id is not None:
        query = query.filter(models.Task.assignee_id == assignee_id)
    if status is not None:
        query = query.filter(models.Task.status == status)
    if priority is not None:
        query = query.filter(models.Task.priority == priority)
    if tag:
        query = query.join(models.Task.linked_tags).filter(
            models.Tag.owner_id == owner_id, models.Tag.name == tag.lower().strip()
        )
    if search:
        query = query.filter(
            or_(
                models.Task.title.ilike(f"%{search}%"),
                models.Task.description.ilike(f"%{search}%"),
            )
        )

    total = query.distinct().count()
    items = query.order_by(models.Task.id.desc()).offset(skip).limit(limit).all()
    return items, total


def update_task(
    db: Session, task_id: int, task: schemas.TaskUpdate, *, owner_id: int
) -> models.Task | None:
    db_task = get_task(db, task_id, owner_id=owner_id)
    if not db_task:
        return None

    update_data = task.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        if key == "status" and value is not None:
            value = models.TaskStatus(value)
        elif key == "priority" and value is not None:
            value = models.TaskPriority(value)
        elif key == "due_date":
            value = _utc_due_date(value)
        setattr(db_task, key, value)

    db.commit()
    db.refresh(db_task)
    return db_task


def _utc_due_date(value: datetime | None) -> datetime | None:
    if value is None or value.tzinfo is None:
        return value
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def delete_task(db: Session, task_id: int, *, owner_id: int) -> bool:
    db_task = get_task(db, task_id, owner_id=owner_id)
    if not db_task:
        return False
    db.delete(db_task)
    db.commit()
    return True


# ══════════════════════════════════════════════════════════════════════════════
# USER PROFILE & PASSWORD CRUD
# ══════════════════════════════════════════════════════════════════════════════

def change_user_password(db: Session, user: models.User, new_password: str) -> None:
    """Update user password with new bcrypt hash."""
    user.hashed_password = hash_password(new_password)
    db.commit()
    db.refresh(user)


def update_user_email(db: Session, user: models.User, new_email: str) -> models.User:
    """Update user email address."""
    user.email = new_email.lower().strip()
    db.commit()
    db.refresh(user)
    return user


# ══════════════════════════════════════════════════════════════════════════════
# TASK COMMENTS CRUD
# ══════════════════════════════════════════════════════════════════════════════

def create_task_comment(
    db: Session,
    task_id: int,
    comment: schemas.TaskCommentCreate,
    *,
    user: models.User,
) -> models.TaskComment | None:
    """Create a new comment on a task."""
    task = get_task(db, task_id, owner_id=user.id)
    if not task:
        return None

    db_comment = models.TaskComment(
        task_id=task_id,
        user_id=user.id,
        author_name=user.username,
        content=comment.content.strip(),
    )
    db.add(db_comment)
    db.commit()
    db.refresh(db_comment)
    return db_comment


def get_task_comments(db: Session, task_id: int, *, owner_id: int) -> list[models.TaskComment]:
    """Retrieve all comments for a task ordered chronologically."""
    return (
        db.query(models.TaskComment)
        .filter(models.TaskComment.task_id == task_id, models.TaskComment.task.has(
            models.Task.project.has(owner_id=owner_id)
        ))
        .order_by(models.TaskComment.id.asc())
        .all()
    )


def delete_task_comment(db: Session, task_id: int, comment_id: int, *, owner_id: int) -> bool:
    """Delete a comment by ID on the specified task."""
    comment = db.query(models.TaskComment).filter_by(id=comment_id, task_id=task_id).filter(
        models.TaskComment.task.has(models.Task.project.has(owner_id=owner_id))
    ).first()
    if not comment:
        return False
    db.delete(comment)
    db.commit()
    return True


# ══════════════════════════════════════════════════════════════════════════════
# TAG CRUD
# ══════════════════════════════════════════════════════════════════════════════

def create_tag(db: Session, tag: schemas.TagCreate, *, owner_id: int) -> models.Tag:
    """Create a new tag."""
    db_tag = models.Tag(name=tag.name.lower().strip(), color=tag.color.lower().strip(), owner_id=owner_id)
    db.add(db_tag)
    db.commit()
    db.refresh(db_tag)
    return db_tag


def get_tags(db: Session, *, owner_id: int) -> list[models.Tag]:
    return db.query(models.Tag).filter_by(owner_id=owner_id).order_by(models.Tag.name.asc()).all()


def get_tag(db: Session, tag_id: int, *, owner_id: int) -> models.Tag | None:
    return db.query(models.Tag).filter_by(id=tag_id, owner_id=owner_id).first()


def get_tag_by_name(db: Session, name: str, *, owner_id: int) -> models.Tag | None:
    return db.query(models.Tag).filter_by(name=name.lower().strip(), owner_id=owner_id).first()


def delete_tag(db: Session, tag_id: int, *, owner_id: int) -> bool:
    db_tag = get_tag(db, tag_id, owner_id=owner_id)
    if not db_tag:
        return False
    db.delete(db_tag)
    db.commit()
    return True


def add_tag_to_task(db: Session, task_id: int, tag_id: int, *, owner_id: int) -> models.Task | None:
    task = get_task(db, task_id, owner_id=owner_id)
    tag = get_tag(db, tag_id, owner_id=owner_id)
    if not task or not tag:
        return None
    if tag not in task.linked_tags:
        task.linked_tags.append(tag)
        db.commit()
        db.refresh(task)
    return task


def remove_tag_from_task(db: Session, task_id: int, tag_id: int, *, owner_id: int) -> models.Task | None:
    task = get_task(db, task_id, owner_id=owner_id)
    tag = get_tag(db, tag_id, owner_id=owner_id)
    if not task or not tag:
        return None
    if tag in task.linked_tags:
        task.linked_tags.remove(tag)
        db.commit()
        db.refresh(task)
    return task


# ══════════════════════════════════════════════════════════════════════════════
# ANALYTICS & STATISTICS CRUD
# ══════════════════════════════════════════════════════════════════════════════

def get_analytics_overview(db: Session, *, owner_id: int) -> dict:
    total_projects = count_projects(db, owner_id=owner_id)
    tasks_by_status = {"todo": 0, "in_progress": 0, "done": 0}
    tasks_by_priority = {"low": 0, "medium": 0, "high": 0, "urgent": 0}

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    overdue = (models.Task.status != models.TaskStatus.DONE) & (models.Task.due_date < now)
    groups = owned_tasks(db, owner_id).with_entities(
        models.Task.status,
        models.Task.priority,
        func.count(models.Task.id),
        func.count(case((overdue, 1))),
    ).group_by(models.Task.status, models.Task.priority).all()
    total_tasks = 0
    overdue_count = 0

    for task_status, priority, count, overdue_in_group in groups:
        tasks_by_status[task_status.value] += count
        tasks_by_priority[priority.value] += count
        total_tasks += count
        overdue_count += overdue_in_group

    completed = tasks_by_status["done"]
    in_progress = tasks_by_status["in_progress"]
    todo = tasks_by_status["todo"]
    completion_rate = round((completed / total_tasks) * 100, 2) if total_tasks > 0 else 0.0

    return {
        "total_projects": total_projects,
        "total_tasks": total_tasks,
        "completed_tasks": completed,
        "in_progress_tasks": in_progress,
        "todo_tasks": todo,
        "overdue_tasks": overdue_count,
        "completion_rate_percent": completion_rate,
        "tasks_by_priority": tasks_by_priority,
        "tasks_by_status": tasks_by_status,
    }


def get_project_stats(db: Session, project_id: int, *, owner_id: int) -> dict | None:
    """Compute metrics for a specific project."""
    project = get_project(db, project_id, owner_id=owner_id)
    if not project:
        return None

    tasks = project.tasks
    total = len(tasks)
    completed = sum(1 for t in tasks if (t.status.value if hasattr(t.status, "value") else str(t.status)) == "done")
    in_progress = sum(1 for t in tasks if (t.status.value if hasattr(t.status, "value") else str(t.status)) == "in_progress")
    todo = sum(1 for t in tasks if (t.status.value if hasattr(t.status, "value") else str(t.status)) == "todo")
    rate = round((completed / total) * 100, 2) if total > 0 else 0.0

    return {
        "project_id": project.id,
        "project_name": project.name,
        "total_tasks": total,
        "completed_tasks": completed,
        "in_progress_tasks": in_progress,
        "todo_tasks": todo,
        "completion_rate_percent": rate,
    }
