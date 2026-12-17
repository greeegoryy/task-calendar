import asyncio
import calendar
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException
from sqlalchemy import select

from app import email_service
from app.database import SessionLocal
from app.models.task import Task
from app.models.user import User

logger = logging.getLogger(__name__)


def occurrence_times(start, end, repeat, count, zone):
    """Anchor each occurrence to the first local date, including month-end and DST."""
    yield start, end
    if not repeat:
        return
    try:
        local = start.astimezone(ZoneInfo(zone))
    except (ValueError, ZoneInfoNotFoundError):
        raise HTTPException(422, "Unknown time zone.")
    duration = end.astimezone(timezone.utc) - start.astimezone(timezone.utc)
    for index in range(1, count):
        try:
            if repeat == "monthly":
                year, month = divmod(local.month - 1 + index, 12)
                year += local.year
                day = min(local.day, calendar.monthrange(year, month + 1)[1])
                occurrence = local.replace(year=year, month=month + 1, day=day)
            else:
                occurrence = local + timedelta(days=index * (7 if repeat == "weekly" else 1))
            instant = occurrence.astimezone(timezone.utc)
            yield instant, instant + duration
        except (OverflowError, ValueError):
            raise HTTPException(422, "Series exceeds supported date range.")


def schedule_reminder(task: Task, language: str) -> None:
    task.reminder_language = language
    task.remind_at = None
    if task.reminder_minutes is not None and not task.completed:
        task.remind_at = task.start - timedelta(minutes=task.reminder_minutes)


def send_due():
    # The lock covers one SMTP delivery. Other replicas skip this row.
    for _ in range(20):
        with SessionLocal() as db:
            now = datetime.now(timezone.utc)
            row = db.execute(
                select(Task, User.email).join(User, User.id == Task.user_id)
                .where(Task.remind_at <= now, Task.start > now, User.is_active, ~Task.completed)
                .order_by(Task.remind_at).limit(1).with_for_update(of=Task, skip_locked=True)
            ).first()
            if not row:
                return
            task, email = row
            try:
                email_service.send_reminder(email, task.title, task.reminder_language)
                task.remind_at = None
            except OSError:
                logger.error("Reminder delivery failed. Retrying in two minutes.")
                task.remind_at = now + timedelta(minutes=2)
            db.commit()


async def _reminders():
    while True:
        try:
            await asyncio.to_thread(send_due)
        except Exception:
            logger.error("Reminder worker could not process the queue.")
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(app):
    if os.getenv("ENABLE_REMINDERS") != "true":
        yield
        return
    worker = asyncio.create_task(_reminders())
    try:
        yield
    finally:
        worker.cancel()
        await asyncio.gather(worker, return_exceptions=True)
