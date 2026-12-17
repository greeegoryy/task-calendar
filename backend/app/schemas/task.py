from datetime import datetime
from uuid import UUID
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class TaskInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    start: datetime
    end: datetime
    color: str = Field(
        default="#6366f1",
        pattern=r"^#[0-9a-fA-F]{6}$"
    )
    completed: bool = False

    @model_validator(mode="after")
    def validate_times(self):
        if self.start.tzinfo is None or self.end.tzinfo is None:
            raise ValueError("Dates must include a timezone offset")

        if self.end <= self.start:
            raise ValueError("End must be after start")

        return self


class PersonalTaskInput(TaskInput):
    reminder_minutes: Literal[5, 15, 30, 60, 1440] | None = None


class TaskCreate(PersonalTaskInput):
    repeat: Literal["daily", "weekly", "monthly"] | None = None
    occurrences: int = Field(default=1, ge=1, le=52)
    time_zone: str = Field(default="UTC", max_length=64)

    @model_validator(mode="after")
    def validate_series(self):
        if bool(self.repeat) != (self.occurrences > 1):
            raise ValueError("A series requires a frequency and at least two occurrences.")
        return self


class TaskOut(PersonalTaskInput):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    series_id: UUID | None
