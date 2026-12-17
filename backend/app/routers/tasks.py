from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.audit_log import AuditLog
from app.models.task import Task
from app.models.user import User
from app.language import request_language
from app.scheduling import occurrence_times, schedule_reminder
from app.schemas.task import PersonalTaskInput, TaskCreate, TaskOut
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
    payload: TaskCreate,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    series = uuid4() if payload.repeat else None
    fields = payload.model_dump(exclude={"start", "end", "repeat", "occurrences", "time_zone"})
    created = []
    language = request_language(request)
    for start, end in occurrence_times(payload.start, payload.end, payload.repeat,
                                       payload.occurrences, payload.time_zone):
        task = Task(**fields, id=uuid4(), user_id=current_user.id, start=start, end=end,
                    series_id=series)
        schedule_reminder(task, language)
        db.add(task)
        add_task_audit(db, task, "TASK_CREATED")
        created.append(task)
    db.commit()
    return created[0]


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
    payload: PersonalTaskInput,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_task(db, current_user.id, task_id, lock=True)
    before = task.start, task.completed, task.reminder_minutes
    fields = payload.model_dump()
    if "reminder_minutes" not in payload.model_fields_set:
        fields.pop("reminder_minutes")
    for key, value in fields.items():
        setattr(task, key, value)
    if before != (task.start, task.completed, task.reminder_minutes):
        schedule_reminder(task, request_language(request))
    add_task_audit(db, task, "TASK_UPDATED")
    db.commit()
    return task


@router.delete("/{task_id}", status_code=204)
def delete_task(
    task_id: UUID,
    following: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = owned_task(db, current_user.id, task_id, lock=True)
    targets = [task]
    if following and task.series_id:
        targets = db.scalars(select(Task).where(
            Task.user_id == current_user.id, Task.series_id == task.series_id, Task.start >= task.start,
        ).order_by(Task.id).with_for_update()).all()
    for target in targets:
        add_task_audit(db, target, "TASK_DELETED")
        db.delete(target)
    db.commit()
