"""Per-recipe photorealistic food image generation via OpenRouter image models."""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import uuid
import zlib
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

# The most detailed models can take over a minute per image.
_REQUEST_TIMEOUT = 180.0

_BG_SEMAPHORE = asyncio.Semaphore(2)
_BG_TASKS: set[asyncio.Task] = set()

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


# Things that go into a dish but can't be seen on the plate.
_UNSEEN_RE = re.compile(
    r"\b(salt|black pepper|white pepper|peppercorns?|water|broth|stock|oil|vinegar|wine|garlic"
    r"|paprika|cumin|coriander|turmeric|cinnamon|cardamom|cayenne|nutmeg|oregano|seasoning|powder"
    r"|bay lea(?:f|ves)|cornstarch|flour|sugar|baking soda|yeast|extract|honey|soy sauce"
    r"|fish sauce|worcestershire|tomato paste)\b|^dried |^(?:un)?salted butter$|^butter$",
    re.IGNORECASE,
)
# Sauces are described as a coating; listed as foods they turn up as blobs on the side.
_COATING_RE = re.compile(
    r"\b(glaze|sauce|paste|adobo|pesto|marinade|coconut milk|crushed tomatoes|heavy cream)\b",
    re.IGNORECASE,
)
_SHAPE_RE = re.compile(
    r"\b(cut|sliced?|diced?|halved|cubed|shredded|wedges|strips|crumbled|skin-on|skinless)\b",
    re.IGNORECASE,
)
_INCHES_RE = re.compile(r"\b[\d./-]+-inch\s+", re.IGNORECASE)
_LABEL_RE = re.compile(r"\b(store-bought|frozen)\s+", re.IGNORECASE)
_MAX_VISIBLE = 8

_SURFACES = (
    "dark walnut table",
    "worn pale oak table",
    "matte blue-gray stone surface",
    "charcoal slate surface",
    "warm cream linen tablecloth",
)
_STORAGE_RE = re.compile(r"\b(stores?|fridge|refrigerat\w*|freez\w*|leftovers?|reheats?)\b", re.I)

_VESSELS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bbowls?\b", re.I), "handmade ceramic bowl"),
    (re.compile(r"\bsheet[- ]pan\b", re.I), "metal sheet pan"),
    (re.compile(r"\b(soup|stew|curry|chili|chowder)\b", re.I), "deep ceramic bowl"),
    (re.compile(r"\b(stuffed|casserole|lasagna|gratin)\b", re.I), "ceramic baking dish"),
    (re.compile(r"\b(skillet|one-pan|stir[- ]fry|fried rice)\b", re.I), "skillet"),
]


def _visible_ingredients(recipe: Recipe) -> tuple[list[str], list[str]]:
    """Return (foods, coatings) a viewer would actually see, required ones first."""
    foods: dict[str, None] = {}
    coatings: dict[str, None] = {}
    for ri in sorted(recipe.recipe_ingredients or [], key=lambda ri: bool(ri.is_optional)):
        name = ri.ingredient.canonical_name if ri.ingredient else ""
        if not name:
            continue
        coating = _COATING_RE.search(name)
        if _UNSEEN_RE.search(name) and not (coating and "glaze" in name.lower()):
            continue
        name = _LABEL_RE.sub("", name)
        if coating:
            coatings.setdefault(name)
            continue
        # Keep only how the food is cut; exact inches make the model draw neat cubes
        parts = re.split(r"[;,(]| with ", ri.prep_note or "")
        cuts = [_INCHES_RE.sub("", part).strip() for part in parts if _SHAPE_RE.search(part)]
        foods.setdefault(f"{name} ({', '.join(cuts)})" if cuts else name)
    return list(foods)[:_MAX_VISIBLE], list(coatings)[:2]


def _vessel(title: str) -> str:
    return next((v for pattern, v in _VESSELS if pattern.search(title)), "handmade ceramic plate")


def _surface(recipe_id: str) -> str:
    """Vary the table across the library while keeping it the same when an image is remade."""
    return _SURFACES[zlib.adler32(recipe_id.encode()) % len(_SURFACES)]


def _serving_note(description: str) -> str:
    """First sentence of the description: how the dish is served, e.g. "with crisp slaw"."""
    first = re.split(r"(?<=[.!?])\s", description.strip())[0]
    return "" if _STORAGE_RE.search(first) else first


def build_art_prompt(recipe: Recipe) -> str:
    foods, coatings = _visible_ingredients(recipe)
    food = [_serving_note(recipe.description or "")]
    if foods:
        food.append(f"The only foods are {', '.join(foods)}.")
        if coatings:
            food.append(f"The cooked food is coated in {' and '.join(coatings)}.")
        food.append("No other food, garnish, or sauce appears.")
    grilled = re.search(r"\bgrill", f"{recipe.title} {recipe.description or ''}", re.IGNORECASE)
    browning = "chargrilled" if grilled else "browned and caramelized, with no grill marks"
    return (
        f'A mouthwatering editorial food photograph of "{recipe.title}" for the cover of a '
        "modern cookbook. Real food, styled by a professional, shot on a full-frame camera with "
        "an 85mm lens at f/3.5 from a 3/4 overhead angle, close enough to make you hungry.\n"
        f"{' '.join(part for part in food if part)}\n"
        "Warm, low sunlight comes from behind and to the left: it rims the food, makes the sauce "
        "glisten, and leaves soft, warm shadows. Rich, true color with deep contrast. Tack-sharp "
        "on the front of the food, melting softly out of focus behind.\n"
        "Everything is cooked to its most delicious point: meat and fish cooked through and "
        f"{browning}, never gray; vegetables bright and tender; any sauce glossy and clinging; "
        "any rice fluffy with separate grains. Heaped generously and naturally, with irregular "
        "pieces and small imperfections that prove it is real.\n"
        f"One {_vessel(recipe.title)} is centered, fully visible, and nearly fills the frame. "
        f"Behind and around it there is only a {_surface(recipe.id)}, softly blurred, filling the "
        "whole background: no walls, windows, props, or cutlery.\n"
        "It must be indistinguishable from a real photograph, not an illustration, 3D render, or "
        "computer-generated image. No text, logos, watermark, or hands."
    )


def _ext_from_bytes(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"\xff\xd8"):
        return "jpg"
    return None


def _decode_image(payload: dict) -> tuple[bytes, str]:
    """Return (bytes, extension) from an Images API response."""
    encoded = next((d["b64_json"] for d in payload.get("data") or [] if d.get("b64_json")), None)
    if not encoded:
        raise ValueError("The image model did not return an image. Please try again.")
    raw = base64.b64decode(encoded)
    ext = _ext_from_bytes(raw)
    if ext is None:
        raise ValueError(
            "The image model returned an unsupported format. Choose a photo model in Settings."
        )
    return raw, ext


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
        data.get("imageModel") or settings.openrouter_image_model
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
    """Generate a photorealistic image for a recipe via OpenRouter and save it locally."""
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
        "prompt": prompt,
        "aspect_ratio": "16:9",
        "output_format": "jpeg",  # PNGs from the same models are several times larger
    }
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
    }

    try:
        resp = await http_client.post(
            "images", json=body, headers=headers, timeout=_REQUEST_TIMEOUT
        )
        # Some image models reject these options — retry once cleanly without them
        if resp.status_code == 400:
            resp = await http_client.post(
                "images",
                json={"model": model, "prompt": prompt},
                headers=headers,
                timeout=_REQUEST_TIMEOUT,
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
        img_bytes, ext = _decode_image(payload)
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
