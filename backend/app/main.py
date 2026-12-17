from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.config import ALLOWED_ORIGINS
from app.csrf import check_csrf
from app.database import engine
from app.language import request_language
from app.scheduling import lifespan
from app.routers import admin, auth, tasks

app = FastAPI(title="Planoriva API", version="1.1.0", lifespan=lifespan)


@app.middleware("http")
async def csrf_middleware(request: Request, call_next):
    try:
        check_csrf(request)
    except HTTPException as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(ALLOWED_ORIGINS),
    allow_credentials=True,
    allow_methods=["GET", "PATCH", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)


@app.get("/api/language")
async def language(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"language": request_language(request)}


@app.get("/live")
async def live():
    """Liveness must stay independent of the database and the worker thread pool."""
    return {"status": "ok"}


@app.get("/health")
def health():
    try:
        with engine.connect() as conn:
            conn.exec_driver_sql("SELECT 1")
    except SQLAlchemyError:
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return {"status": "ok"}


app.include_router(tasks.router)
app.include_router(auth.router)
app.include_router(admin.router)
