"""Per-recipe custom gouache food art generation via OpenRouter image models."""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import uuid
from pathlib import Path

import httpx
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app.db import AsyncSessionLocal
from app.models.ingredient import RecipeIngredient
from app.models.recipe import Recipe
from app.models.settings import AppSettings
from app.routers.settings import DEFAULT_SETTINGS, SETTINGS_ID

logger = logging.getLogger(__name__)

_BG_SEMAPHORE = asyncio.Semaphore(2)
_BG_TASKS: set[asyncio.Task] = set()

_DATA_URI_RE = re.compile(
    r"data:image/(?P<mime>[a-zA-Z0-9.+-]+);base64,(?P<b64>[A-Za-z0-9+/=\s]+)"
)
_SAFE_FILENAME_RE = re.compile(r"^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$")


def get_art_dir() -> Path:
    art_dir = Path(settings.art_dir).resolve()
    art_dir.mkdir(parents=True, exist_ok=True)
    return art_dir


def resolve_art_file(filename: str) -> Path | None:
    if not _SAFE_FILENAME_RE.match(filename):
        return None
    art_dir = get_art_dir()
    candidate = (art_dir / filename).resolve()
    if not candidate.is_relative_to(art_dir) or not candidate.is_file():
        return None
    return candidate


def build_art_prompt(recipe: Recipe) -> str:
    ing_names = [
        ri.ingredient.canonical_name
        for ri in (recipe.recipe_ingredients or [])
        if getattr(ri, "ingredient", None) and ri.ingredient.canonical_name
    ][:8]
    tags = [str(t) for t in (recipe.tags or [])[:5]]
    desc = (recipe.description or "").strip()

    details: list[str] = []
    if desc:
        details.append(desc)
    if ing_names:
        details.append(f"Visible ingredients: {', '.join(ing_names)}")
    if tags:
        details.append(f"Style/vibe: {', '.join(tags)}")

    detail_block = " ".join(details)
    return (
        f"Warm editorial gouache food illustration of \"{recipe.title}\". "
        f"{detail_block} "
        "Plated appetizingly in a speckled ceramic bowl, skillet, or serving dish "
        "seen from a 3/4 overhead angle on a warm sunlit cream linen table (#fffdf7), "
        "with subtle hand-painted gouache brush textures, vibrant fresh herbs and garnishes, "
        "cheerful modern cookbook magazine art style, inviting natural light. "
        "Strictly no text, no letters, no numbers, no labels, no watermarks, no hands."
    )


def _ext_from_bytes(data: bytes, mime_hint: str = "") -> str:
    hint = mime_hint.lower()
    if "png" in hint or data.startswith(b"\x89PNG"):
        return "png"
    if "webp" in hint or (data[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        return "webp"
    return "jpg"


async def _extract_image_bytes(
    payload: dict, http_client: httpx.AsyncClient
) -> tuple[bytes, str]:
    choices = payload.get("choices") or []
    if not choices:
        raise ValueError("Image model returned no choices.")
    message = choices[0].get("message") or {}

    candidate_urls: list[str] = []

    # 1. OpenRouter standard multimodal image output: message.images
    for img in message.get("images") or []:
        if isinstance(img, dict):
            url = (img.get("image_url") or {}).get("url") or img.get("url")
            if isinstance(url, str) and url:
                candidate_urls.append(url)
        elif isinstance(img, str) and img:
            candidate_urls.append(img)

    # 2. Multipart content array with image_url blocks
    content = message.get("content")
    if isinstance(content, list):
        for part in content:
            if not isinstance(part, dict):
                continue
            url = (part.get("image_url") or {}).get("url") or part.get("url")
            if isinstance(url, str) and url:
                candidate_urls.append(url)
            elif part.get("type") == "text" and isinstance(part.get("text"), str):
                m = _DATA_URI_RE.search(part["text"])
                if m:
                    candidate_urls.append(m.group(0))
    elif isinstance(content, str):
        m = _DATA_URI_RE.search(content)
        if m:
            candidate_urls.append(m.group(0))

    if not candidate_urls:
        raise ValueError(
            "Model response did not include an image. Try an image-capable OpenRouter model such as google/gemini-2.5-flash-image."
        )

    url = candidate_urls[0].strip()
    m = _DATA_URI_RE.match(url)
    if m:
        raw = base64.b64decode(m.group("b64"))
        return raw, _ext_from_bytes(raw, m.group("mime"))

    if url.startswith("http://") or url.startswith("https://"):
        resp = await http_client.get(url, timeout=60.0)
        resp.raise_for_status()
        raw = resp.content
        return raw, _ext_from_bytes(raw, resp.headers.get("content-type", ""))

    # Fallback: raw base64 without data: prefix
    raw = base64.b64decode(url)
    return raw, _ext_from_bytes(raw)


def _delete_old_art_file(old_url: str | None) -> None:
    if not old_url or not old_url.startswith("/api/art/"):
        return
    old_name = old_url.removeprefix("/api/art/")
    old_path = resolve_art_file(old_name)
    if old_path:
        try:
            old_path.unlink(missing_ok=True)
        except OSError:
            pass


async def resolve_art_settings(db: AsyncSession) -> tuple[str, str, bool]:
    """Return (api_key, image_model, auto_generate_art)."""
    row = await db.get(AppSettings, SETTINGS_ID)
    data = {**DEFAULT_SETTINGS, **(row.data if row else {})}
    api_key = (data.get("openRouterApiKey") or settings.openrouter_api_key or "").strip()
    image_model = (
        data.get("imageModel") or settings.openrouter_image_model or "google/gemini-2.5-flash-image"
    ).strip()
    auto_gen = bool(data.get("autoGenerateArt", True))
    return api_key, image_model, auto_gen


async def generate_recipe_art(
    recipe: Recipe,
    db: AsyncSession,
    http_client: httpx.AsyncClient,
    api_key: str | None = None,
    image_model: str | None = None,
) -> str:
    """Generate bespoke gouache artwork for a recipe via OpenRouter and save it locally."""
    resolved_key, resolved_model, _ = await resolve_art_settings(db)
    key = (api_key or resolved_key).strip()
    model = (image_model or resolved_model).strip()
    if not key:
        raise HTTPException(
            status_code=400,
            detail="Add your OpenRouter API key in Settings to generate custom recipe art.",
        )

    prompt = build_art_prompt(recipe)
    body = {
        "model": model,
        "modalities": ["image", "text"],
        "image_config": {"aspect_ratio": "16:9"},
        "messages": [{"role": "user", "content": prompt}],
    }
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }

    try:
        resp = await http_client.post(
            "chat/completions", json=body, headers=headers, timeout=90.0
        )
        # Some image models reject image_config — retry once cleanly without it
        if resp.status_code == 400 and "image_config" in body:
            retry_body = {k: v for k, v in body.items() if k != "image_config"}
            resp = await http_client.post(
                "chat/completions", json=retry_body, headers=headers, timeout=90.0
            )
        resp.raise_for_status()
        payload = resp.json()
    except httpx.HTTPStatusError as exc:
        detail = exc.response.text[:300]
        logger.warning("OpenRouter image generation HTTP %s: %s", exc.response.status_code, detail)
        raise HTTPException(
            status_code=502,
            detail=f"Image generation failed ({exc.response.status_code}). Check your image model in Settings.",
        ) from exc
    except Exception as exc:
        logger.exception("OpenRouter image generation request failed")
        raise HTTPException(
            status_code=502, detail=f"Image generation failed: {exc}"
        ) from exc

    try:
        img_bytes, ext = await _extract_image_bytes(payload, http_client)
    except Exception as exc:
        logger.warning("Could not parse generated image for recipe %s: %s", recipe.id, exc)
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    art_dir = get_art_dir()
    short_id = uuid.uuid4().hex[:8]
    filename = f"{recipe.id}_{short_id}.{ext}"
    dest = art_dir / filename
    tmp = art_dir / f".{filename}.tmp"
    tmp.write_bytes(img_bytes)
    tmp.replace(dest)

    old_url = recipe.image_url
    recipe.image_url = f"/api/art/{filename}"
    await db.flush()
    _delete_old_art_file(old_url)
    logger.info("Generated custom art for recipe %s -> %s", recipe.id, recipe.image_url)
    return recipe.image_url


async def _bg_generate_for_recipe(recipe_id: str, http_client: httpx.AsyncClient) -> None:
    async with _BG_SEMAPHORE:
        try:
            async with AsyncSessionLocal() as session:
                api_key, image_model, auto_gen = await resolve_art_settings(session)
                if not auto_gen or not api_key:
                    return
                result = await session.execute(
                    select(Recipe)
                    .where(Recipe.id == recipe_id)
                    .options(
                        selectinload(Recipe.recipe_ingredients).selectinload(
                            RecipeIngredient.ingredient
                        )
                    )
                )
                recipe = result.scalar_one_or_none()
                if not recipe or recipe.image_url:
                    return
                await generate_recipe_art(
                    recipe, session, http_client, api_key=api_key, image_model=image_model
                )
                await session.commit()
        except Exception as exc:
            logger.warning("Background recipe art generation skipped for %s: %s", recipe_id, exc)


def schedule_recipe_art_background(
    recipe_ids: list[str], http_client: httpx.AsyncClient | None
) -> None:
    """Kick off background art generation for newly created recipes without blocking the response."""
    if http_client is None:
        return
    for rid in recipe_ids:
        task = asyncio.create_task(_bg_generate_for_recipe(rid, http_client))
        _BG_TASKS.add(task)
        task.add_done_callback(_BG_TASKS.discard)
