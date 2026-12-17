from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.audit_log import AuditLog
from app.models.task import Task
from app.models.user import User
from app.schemas.task import TaskInput, TaskOut
from app.session_auth import get_current_user

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


def owned_task(db: Session, user_id: UUID, task_id: UUID, *, lock: bool = False) -> Task:
    query = select(Task).where(Task.id == task_id, Task.user_id == user_id)
    task = db.scalar(query.with_for_update() if lock else query)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


def add_task_audit(db: Session, task: Task, action: str) -> None:
    db.add(AuditLog(
        user_id=task.user_id,
        action=action,
        resource_type="task",
        resource_id=task.id,
        details={"result": "success"},
    ))


@router.get("", response_model=list[TaskOut])
def list_tasks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.scalars(
        select(Task).where(Task.user_id == current_user.id).order_by(Task.start)
    ).all()


@router.post("", response_model=TaskOut, status_code=201)
def create_task(
    payload: TaskInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = Task(**payload.model_dump(), user_id=current_user.id)
    db.add(task)
    db.flush()  # Generate the task ID before recording the event.
    add_task_audit(db, task, "TASK_CREATED")
    db.commit()
    return task


@router.get("/{task_id}", response_model=TaskOut)
def get_task(
    task_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return owned_task(db, current_user.id, task_id)


@router.put("/{task_id}", response_model=TaskOut)
def update_task(
    task_id: UUID,
    payload: TaskInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_task(db, current_user.id, task_id, lock=True)
    for key, value in payload.model_dump().items():
        setattr(task, key, value)
    add_task_audit(db, task, "TASK_UPDATED")
    db.commit()
    return task


@router.delete("/{task_id}", status_code=204)
def delete_task(
    task_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_task(db, current_user.id, task_id, lock=True)
    add_task_audit(db, task, "TASK_DELETED")
    db.delete(task)
    db.commit()
