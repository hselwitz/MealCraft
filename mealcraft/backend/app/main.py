"""MealCraft FastAPI application."""

import logging
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.db import init_db
from app.routers import (
    plans_router,
    recipes_router,
    leftovers_router,
    grocery_router,
    settings_router,
)
from app.routers.batches import router as batches_router
from app.routers.discovery import router as discovery_router
from app.routers.workflow import router as workflow_router

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting MealCraft backend...")
    await init_db()
    app.state.http_client = httpx.AsyncClient(
        base_url="https://openrouter.ai/api/v1/",
        headers={"X-Title": "MealCraft"},
        timeout=180.0,
    )
    logger.info("Database and HTTP client initialized.")
    yield
    await app.state.http_client.aclose()
    logger.info("Shutting down MealCraft backend.")


app = FastAPI(
    title="MealCraft API",
    version="0.1.0",
    description="AI-powered meal planning assistant",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# RFC 7807 Problem Details exception handler
@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled exception on %s %s", request.method, request.url)
    return JSONResponse(
        status_code=500,
        content={
            "type": "about:blank",
            "title": "Internal Server Error",
            "status": 500,
            "detail": "An unexpected error occurred.",
            "instance": str(request.url),
        },
    )


@app.exception_handler(404)
async def not_found_handler(request: Request, exc):
    detail = getattr(exc, "detail", None) or "The requested resource was not found."
    return JSONResponse(
        status_code=404,
        content={
            "type": "about:blank",
            "title": "Not Found",
            "status": 404,
            "detail": detail,
            "instance": str(request.url),
        },
    )


# Health check
@app.get("/health", tags=["health"])
async def health():
    return {"status": "ok"}


@app.get("/api/art/{filename}", include_in_schema=False)
async def serve_recipe_art(filename: str):
    from app.services.recipe_art import resolve_art_file

    path = resolve_art_file(filename)
    if not path:
        return JSONResponse(status_code=404, content={"detail": "Artwork not found"})
    return FileResponse(path, headers={"Cache-Control": "public, max-age=31536000, immutable"})


# Routers
app.include_router(batches_router, prefix="/api")
app.include_router(plans_router, prefix="/api")
app.include_router(recipes_router, prefix="/api")
app.include_router(leftovers_router, prefix="/api")
app.include_router(grocery_router, prefix="/api")
app.include_router(settings_router, prefix="/api")
app.include_router(discovery_router, prefix="/api")
app.include_router(workflow_router, prefix="/api")

# Serve frontend — only mounted when the built static files are present (i.e. in Docker)
_static_dir = Path("/app/static").resolve()
if _static_dir.exists():
    if (_static_dir / "assets").exists():
        app.mount("/assets", StaticFiles(directory=_static_dir / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_fallback(full_path: str, request: Request):
        if full_path == "api" or full_path.startswith("api/"):
            return JSONResponse(
                status_code=404,
                content={
                    "type": "about:blank",
                    "title": "Not Found",
                    "status": 404,
                    "detail": "The requested API endpoint was not found.",
                    "instance": str(request.url),
                },
            )
        candidate = (_static_dir / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(_static_dir):
            return FileResponse(candidate)
        return FileResponse(_static_dir / "index.html")
