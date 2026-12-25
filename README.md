# 🍽 MealCraft

**Cook once. Eat well all week.** MealCraft is a batch-first meal prep studio. Build a small menu of dishes
that share ingredients and oven time, shop from one combined list, then follow a coordinated timeline
that runs your oven, stove, and counter prep in parallel.

Menus, recipes, prep timelines, and dish artwork are generated through OpenRouter with the models you choose.

## A look inside

### Build a batch

![Batch home with two illustrated dishes, portion steppers, shared ingredients, and shopping and cooking progress](docs/screenshots/batch.jpg)

### Discover a menu that preps together

![Discover with batch size presets, craving chips, adventure level, and a hands-on time budget](docs/screenshots/discover.jpg)

### Shop once

![Shopping list grouped by aisle, showing which dishes need each ingredient and cart progress](docs/screenshots/shop.jpg)

### Cook in parallel

![Kitchen Conductor timeline with overlapping oven, stove, prep, and pack steps](docs/screenshots/cook.jpg)

<details>
  <summary>See Focus Cook, the recipe library, and the mobile layout</summary>

### Focus Cook

![Full-screen cooking step with a chef tip, a one-tap timer, and a button for the next step](docs/screenshots/focus-cook.jpg)

### Recipe library

![Recipe library grid with illustrated cards, search, and difficulty filters](docs/screenshots/library.jpg)

### On your phone

<p>
  <img src="docs/screenshots/batch-mobile.jpg" width="250" alt="Mobile batch screen with bottom navigation">
  <img src="docs/screenshots/shop-mobile.jpg" width="250" alt="Mobile shopping list with aisle filters">
  <img src="docs/screenshots/focus-cook-mobile.jpg" width="250" alt="Mobile Focus Cook step with timer">
</p>

</details>

## What it does

| Feature | Description |
|---------|-------------|
| **Batch** | Collect the dishes for one prep session, set portions for each, and choose how many days the batch should cover. See shared ingredients plus shopping and cooking progress. Keep several batches, rename them, and archive finished ones. |
| **Discover** | Get two coordinated prep menus for your dish count, portions, and hands-on budget, then build every recipe in the one you pick. Or ask for three single dishes that pair with your current batch. |
| **Shop** | A combined list, scaled to your portions and grouped by aisle, that updates as the batch changes. Add extras, skip what you have, copy the list, or open items in Amazon Fresh. **Smart Round** optionally uses AI to merge near-duplicates and round to package sizes. |
| **Cook** | **Kitchen Conductor** turns the batch into one timeline across oven, stove, microwave, prep, and packing, with timers, equipment, storage, and reheating guidance. **Focus Cook** shows one step at a time, full screen. |
| **Library** | Search and filter recipes, generate a new one, write or edit your own, and list the "usuals" you already cook. Save favorites and record whether a dish is worth repeating; Discover uses that feedback. |
| **Recipe images** | New recipes get a photorealistic image, which you can regenerate. Dishes without one use bundled artwork. |
| **Settings** | Choose your OpenRouter models and set servings, difficulty, pantry staples, and dietary preferences. |

---

## Stack

```
Frontend   React 18 + TypeScript + Vite + Tailwind CSS + Framer Motion
Backend    Python 3.12 + FastAPI + SQLAlchemy 2.0 (async)
Database   SQLite (file-based, zero config)
AI         OpenRouter (configurable text model via function calling, plus an image model)
```

---

## Getting started

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) — easiest path
- Or: Python 3.12+ and Node 20+ for local dev

### With Docker

```bash
# From the repository root
cd mealcraft

cp .env.example .env
# Optionally add OPENROUTER_API_KEY to .env, or enter it in Settings after startup

docker compose up --build
```

Open **http://localhost:3080** — that's it.

### Local development

**Backend**

```bash
# From the repository root
cd mealcraft/backend
python -m venv .venv
source .venv/bin/activate  # macOS/Linux
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -e .
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

**Frontend**

```bash
# In a second terminal, from the repository root
cd mealcraft/frontend
npm install
npm run dev        # → http://localhost:5173
```

Enter your OpenRouter key in **Settings** (the sliders icon, top right) after startup, or set `OPENROUTER_API_KEY`
in the backend environment before launching the server.

The Vite dev server proxies `/api` to `localhost:8000` automatically.

---

## From menu to mealtime

1. Open **Discover** and pick a batch size and a few cravings. Build one of the two suggested menus, or add dishes from **Library**.
2. In **Batch**, adjust the portions for each dish and the number of days to cover.
3. Open **Shop**. The list is calculated locally from your recipes, with no AI call needed. Tap **Have it** to skip an item this trip or add it to your pantry staples.
4. Open **Cook** and generate the Kitchen Conductor timeline. Check off steps there or launch **Focus Cook**. Timers keep running as you move between screens.
5. Later in the week, use **Cook → Mealtime & Reheat** for finishing instructions and to log how each dish turned out.

Changing dishes, portions, or days marks an existing timeline out of date so you can refresh it, and returns a
Smart Rounded list to exact amounts. Checked groceries stay checked only while the quantity you
checked off still covers what the batch needs.

### Upgrading an existing installation

Run `alembic upgrade head` from `mealcraft/backend` before starting the server. Docker runs migrations automatically.
Migrations 008 and 009 add prep batches and recipe artwork. Existing recipes and saved meals appear in **Library**.
The calendar planner and leftovers screens have been removed, and their old links redirect to **Batch**.

---

## Verification

From `mealcraft/backend`: `python -m unittest discover -s tests -v`.
From `mealcraft/frontend`: `npm run build`.
Tests use isolated databases and mocked model responses; live OpenRouter generation requires a configured key.

---

## Settings

Enter your OpenRouter API key and a model ID under **Settings → OpenRouter**, then click **Save**.
The text model must support tool calling, and the recipe image model must support image output.
Keys are stored in the server SQLite database (including its backups), never returned by the settings API,
and can be replaced or removed in Settings. An environment key is used when no saved key exists.
Without a key, you can still write recipes, build batches, and use the exact shopping list.

| Setting | Options | Effect |
|---------|---------|--------|
| **Model** | OpenRouter model ID | Generates menus, recipes, timelines, and Smart Round lists |
| **Recipe Image Model** | OpenRouter model ID | Creates recipe images |
| **Automatic images** | On / Off | Creates an image whenever a recipe is generated; turn it off to avoid the extra image requests |
| **Recipe Complexity** | Easy / Medium / Hard | Difficulty ceiling for generated menus and recipes. Single dishes added from Discover are always easy |
| **Ingredient Variety** | More variety / Balanced / Minimal | Guides how Smart Round consolidates the shopping list |
| **Default servings** | 1–6 people | Sets starting portions; dishes added from Library start at double this |
| **Daily calorie target** | 1500–4000 kcal | Soft guide for menus and recipes, aiming for about a third of it per serving |
| **Pantry Staples** | Free tags | Left off the shopping list |
| **Condiments & Sauces** | On / Off | Prefers store-bought sauces over homemade in prep menus |
| **Cuisine preferences** | Free tags | Steers Discover, e.g. Mediterranean, Japanese, Mexican |
| **Dietary restrictions** | Free tags | Applied to menus, recipes, and timelines, e.g. gluten-free, no pork, dairy-free |

---

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   React SPA     │────▶│  FastAPI Server │────▶│  SQLite DB      │
│                 │ REST│                 │     │  + recipe art   │
└─────────────────┘ SSE └────────┬────────┘     └─────────────────┘
                                 │
                         ┌───────▼───────┐
                         │  OpenRouter   │
                         │  Chat API     │
                         └───────────────┘
```

With Docker, FastAPI serves the built frontend and the API together on port 3080. In local development,
Vite runs on 5173 and proxies to the API on 8000.

**LLM integration** sends function schemas to OpenRouter and validates returned tool arguments with
Pydantic before using them. The application handles portion scaling, shopping aggregation, progress, and
out-of-date checks locally.

Generation tasks include:

- `suggest_prep_menus` → two coordinated menus sized to your portions and hands-on budget
- `suggest_dinners` → three single dishes that pair with the current batch
- `generate_recipe` → a full recipe with ingredients, timed steps, and estimated nutrition
- `conduct_batch_prep` → the Kitchen Conductor timeline, equipment, portioning, and reheating guide
- `generate_grocery_list` → Smart Round consolidation of the shopping list

Cut-off completions automatically retry once with a larger output allowance. Partial recipe output is never saved.

**Menu building** generates up to three recipes at once and streams progress over SSE. Dishes are added to the batch
only after every recipe succeeds. **Recipe images** are then created in the background.

The API still includes the older calendar plan, workflow, grocery list, and leftovers endpoints, but the current UI does not use them.

---

## Project structure

```
mealcraft/
├── backend/
│   └── app/
│       ├── models/        # SQLAlchemy ORM models
│       ├── schemas/       # Pydantic request/response schemas
│       ├── routers/       # FastAPI route handlers
│       ├── services/      # Shopping, recipe saving, and recipe art
│       └── llm/
│           ├── client.py  # OpenRouter API wrapper
│           ├── tools.py   # Function schema definitions
│           ├── schemas.py # Pydantic models for LLM output
│           └── prompts/   # Jinja2 prompt templates
├── frontend/
│   ├── public/art/        # Bundled illustrations
│   └── src/
│       ├── views/         # Batch, Discover, Shop, Cook, Library, Recipe, Settings
│       ├── components/    # Reusable UI
│       ├── hooks/         # React Query hooks, active batch, kitchen timers
│       └── api/           # Typed fetch wrappers
└── docker-compose.yml
```

---

## Backup

For local development, the database is `mealcraft/backend/data/mealcraft.db` and generated recipe art is in
`mealcraft/backend/data/art/`. Stop the backend before copying them. Backups include any saved OpenRouter key.
Docker keeps both in the `mealcraft_data` volume.

```bash
# From the repository root
cp -R mealcraft/backend/data ~/mealcraft-backup
```

---

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENROUTER_API_KEY` | *(empty)* | Fallback key; you can enter one in Settings instead |
| `OPENROUTER_MODEL` | `anthropic/claude-sonnet-5.6` | Default text model; can be changed in Settings |
| `OPENROUTER_IMAGE_MODEL` | `openai/gpt-image-2.5-sunburst` | Default recipe image model; can be changed in Settings |
| `CALORIE_TARGET` | `2500` | Default daily calorie target, used until one is saved in Settings |
| `MAX_DIFFICULTY` | `medium` | Default recipe complexity (`easy`, `medium`, or `hard`), used until one is saved in Settings |
| `DATABASE_URL` | `sqlite+aiosqlite:///./data/mealcraft.db` | SQLAlchemy connection string |
| `ART_DIR` | `./data/art` | Where generated recipe art is stored |
| `CORS_ORIGINS` | localhost ports 5173 and 3080 | Comma-separated origins allowed to call the API |
| `LOG_LEVEL` | `INFO` | Application log level |

`docker-compose.yml` passes through all of these except `ART_DIR` and `CORS_ORIGINS`, which the single-container setup does not need to change.
