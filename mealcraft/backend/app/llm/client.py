"""OpenRouter client using structured function calls."""

import json
import logging
import re
from pathlib import Path
from typing import AsyncGenerator, Callable, TypeVar

import httpx
from fastapi import Depends, HTTPException, Request
from jinja2 import Environment, FileSystemLoader
from pydantic import ValidationError
from rapidfuzz import fuzz, process
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.llm.schemas import (
    GroceryListOutput,
    LeftoverSuggestionOutput,
    RecipeOutput,
    WeeklyPlanOutput,
)
from app.llm.tools import (
    CREATE_WEEKLY_PLAN_TOOL,
    GENERATE_GROCERY_LIST_TOOL,
    GENERATE_RECIPE_TOOL,
    SUGGEST_LEFTOVER_USE_TOOL,
)
from app.models.settings import AppSettings
from app.schemas.discovery import DinnerIdeas

logger = logging.getLogger(__name__)

PROMPTS_DIR = Path(__file__).parent / "prompts"

_jinja_env = Environment(loader=FileSystemLoader(str(PROMPTS_DIR)))

# Remember per-model whether OpenRouter supports the `reasoning` parameter.
_MODEL_SUPPORTS_REASONING: dict[str, bool] = {}

T = TypeVar("T")


def _render(template_name: str, **kwargs) -> str:
    tmpl = _jinja_env.get_template(template_name)
    return tmpl.render(**kwargs)


def _normalize_ingredient_name(name: str) -> str:
    """Lowercase, strip parenthetical/comma prep notes, and collapse whitespace."""
    cleaned = name.strip().lower()
    cleaned = re.sub(r"\s*[\(,].*", "", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def _singularize_word(word: str) -> str:
    """Lightweight English singularizer for ingredient deduplication."""
    if len(word) <= 3 or word.endswith(("ss", "us", "is")):
        return word
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if word.endswith(("oes", "ches", "shes", "xes", "zes")):
        return word[:-2]
    if word.endswith("s"):
        return word[:-1]
    return word


def _singularize_phrase(phrase: str) -> str:
    parts = phrase.split()
    if not parts:
        return phrase
    parts[-1] = _singularize_word(parts[-1])
    return " ".join(parts)


def _extract_tool_input(response: dict, tool_name: str) -> dict:
    choices = response.get("choices", [])
    if not choices:
        raise ValueError("OpenRouter returned no completion.")
    if choices[0].get("finish_reason") == "length":
        raise ValueError("OpenRouter response was truncated even after retrying with more output space. Please try again.")
    for call in choices[0].get("message", {}).get("tool_calls", []):
        function = call.get("function", {})
        if function.get("name") == tool_name:
            try:
                return json.loads(function["arguments"])
            except json.JSONDecodeError as exc:
                raise ValueError(f"OpenRouter returned malformed JSON for '{tool_name}'.") from exc
    raise ValueError(f"OpenRouter did not return the expected '{tool_name}' function call.")


class LLMClient:
    def __init__(
        self,
        api_key: str,
        model: str,
        http_client: httpx.AsyncClient | None = None,
    ):
        self.model = model
        self._api_key = api_key
        self._owns_client = http_client is None
        self._client = http_client or httpx.AsyncClient(
            base_url="https://openrouter.ai/api/v1/",
            headers={"Authorization": f"Bearer {api_key}", "X-Title": "MealCraft"},
            timeout=180.0,
        )

    def _request_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._api_key}", "X-Title": "MealCraft"}

    def _payload(self, *, model, max_tokens, tools, messages, stream=False, reasoning=None):
        payload = {
            "model": model,
            "max_tokens": max_tokens,
            "tools": [{"type": "function", "function": {
                "name": tool["name"], "description": tool["description"],
                "parameters": tool["input_schema"],
            }} for tool in tools],
            # Some OpenRouter providers reject forced/named tool_choice with 404.
            # Prompts request the single available tool; parsing still requires it.
            "tool_choice": "auto",
            "messages": messages,
            "provider": {"require_parameters": True},
            "stream": stream,
        }
        if reasoning is not None:
            payload["reasoning"] = reasoning
        return payload

    @staticmethod
    def _check_response(response):
        if response.is_error:
            # Do not expose upstream response bodies or credentials in user-facing errors.
            messages = {
                401: "OpenRouter rejected the API key. Update it in Settings.",
                402: "OpenRouter credits are insufficient. Check your OpenRouter account.",
                404: "OpenRouter found no compatible endpoint. Check the model ID and your OpenRouter provider settings.",
                429: "OpenRouter rate limit reached. Try again shortly.",
            }
            raise ValueError(messages.get(response.status_code,
                f"OpenRouter request failed (HTTP {response.status_code}). Check the model and try again."))

    async def _create(self, retry_truncated=True, **kwargs):
        # Apply learned reasoning cap for reasoning models so they don't exhaust max_tokens on thinking.
        model_id = kwargs.get("model", self.model)
        if "reasoning" not in kwargs and _MODEL_SUPPORTS_REASONING.get(model_id) is True:
            kwargs["reasoning"] = {"effort": "low"}

        # Restart a cut-off completion once; never parse or save partial tool JSON.
        for attempt in range(2 if retry_truncated else 1):
            response = await self._client.post(
                "chat/completions",
                json=self._payload(**kwargs),
                headers=self._request_headers(),
            )
            # If a provider rejects `reasoning` with 404/400, remember and retry without it.
            if response.status_code in (400, 404) and kwargs.get("reasoning") is not None:
                _MODEL_SUPPORTS_REASONING[model_id] = False
                kwargs.pop("reasoning", None)
                response = await self._client.post(
                    "chat/completions",
                    json=self._payload(**kwargs),
                    headers=self._request_headers(),
                )
            self._check_response(response)
            data = response.json()
            if "error" in data:
                raise ValueError("OpenRouter could not complete the request. Check the model and try again.")
            choices = data.get("choices", [])
            usage = data.get("usage") or {}
            details = usage.get("completion_tokens_details") or {}
            msg = (choices[0].get("message") or {}) if choices else {}
            reasoning_tokens = details.get("reasoning_tokens", 0) or (1 if msg.get("reasoning") else 0)
            if reasoning_tokens:
                _MODEL_SUPPORTS_REASONING[model_id] = True

            if choices and choices[0].get("finish_reason") == "length":
                tool_calls = msg.get("tool_calls") or []
                arg_len = sum(len((tc.get("function") or {}).get("arguments", "")) for tc in tool_calls)
                logger.warning(
                    "OpenRouter completion truncated (attempt=%s, max_tokens=%s, completion_tokens=%s, reasoning_tokens=%s, tool_arg_chars=%s, native_finish=%s)",
                    attempt + 1,
                    kwargs.get("max_tokens"),
                    usage.get("completion_tokens"),
                    reasoning_tokens,
                    arg_len,
                    choices[0].get("native_finish_reason"),
                )
                if retry_truncated and attempt == 0:
                    kwargs["max_tokens"] = min(kwargs["max_tokens"] * 2, 32768)
                    if reasoning_tokens and _MODEL_SUPPORTS_REASONING.get(model_id) is not False:
                        kwargs["reasoning"] = {"effort": "low"}
                    logger.warning("OpenRouter completion truncated; retrying with max_tokens=%s", kwargs["max_tokens"])
                    continue
            return data

    async def _call_tool_validated(
        self,
        *,
        max_tokens: int,
        tool: dict,
        prompt: str,
        validator: Callable[[dict], T],
        max_attempts: int = 2,
        reasoning: dict | None = None,
    ) -> T:
        """Call an OpenRouter tool and retry once with validation feedback on schema/constraint errors."""
        messages: list[dict] = [{"role": "user", "content": prompt}]
        tool_name = tool["name"]
        for attempt in range(max_attempts):
            extra = {"reasoning": reasoning} if reasoning is not None else {}
            response = await self._create(
                model=self.model,
                max_tokens=max_tokens,
                tools=[tool],
                messages=messages,
                **extra,
            )
            data = _extract_tool_input(response, tool_name)
            try:
                return validator(data)
            except (ValidationError, ValueError) as exc:
                if attempt + 1 >= max_attempts:
                    raise
                logger.warning("%s validation failed, retrying: %s", tool_name, exc)
                messages = [
                    *messages,
                    {"role": "assistant", "content": json.dumps(data)},
                    {
                        "role": "user",
                        "content": (
                            f"Validation error: {exc}. "
                            f"Please fix the issue and call `{tool_name}` again with valid arguments."
                        ),
                    },
                ]
        raise ValueError(f"OpenRouter failed to produce a valid '{tool_name}' response.")

    async def suggest_dinners(self, request, repertoire, user_settings, selected=None):
        prompt = _render("discovery.j2", request=request, repertoire=repertoire,
                         settings=user_settings, selected=selected)
        tool = {"name": "suggest_dinners", "description": "Suggest three convenient, distinct dinners.",
                "input_schema": DinnerIdeas.model_json_schema()}

        def _validate(data: dict) -> DinnerIdeas:
            ideas = DinnerIdeas.model_validate(data)
            if any(idea.active_time_min > request.max_active_min for idea in ideas.ideas):
                raise ValueError("Ideas exceeded your hands-on budget. Please try again.")
            return ideas

        return await self._call_tool_validated(
            max_tokens=3000, tool=tool, prompt=prompt, validator=_validate
        )

    async def suggest_prep_menus(self, request, repertoire, user_settings, selected=None):
        from app.schemas.batch import PrepMenuIdeas

        prompt = _render(
            "menu_ideas.j2",
            request=request,
            repertoire=repertoire,
            settings=user_settings,
            selected=selected,
        )
        tool = {
            "name": "suggest_prep_menus",
            "description": "Suggest two cohesive, efficient multi-dish prep menus.",
            "input_schema": PrepMenuIdeas.model_json_schema(),
        }

        def _validate(data: dict) -> PrepMenuIdeas:
            ideas = PrepMenuIdeas.model_validate(data)
            for menu in ideas.menus:
                if len(menu.dishes) != request.dish_count:
                    raise ValueError(
                        f"Each menu must include exactly {request.dish_count} dishes (got {len(menu.dishes)})."
                    )
                if menu.estimated_session_active_min > request.max_session_active_min + 10:
                    raise ValueError(
                        f"Menu '{menu.menu_title}' exceeds the {request.max_session_active_min}-minute hands-on budget."
                    )
            return ideas

        return await self._call_tool_validated(
            max_tokens=4500, tool=tool, prompt=prompt, validator=_validate
        )

    async def conduct_batch_prep(self, batch, meals, preferences, target_days: int):
        from app.schemas.batch import BatchPrepSession

        has_assembly = any("batch-assembly" in (m.get("tags") or []) for m in meals)
        prompt = _render(
            "batch_prep.j2",
            batch=batch,
            meals=meals,
            preferences=preferences,
            target_days=target_days,
            has_assembly=has_assembly,
        )
        schema = BatchPrepSession.model_json_schema()
        if not has_assembly:
            schema.get("properties", {}).pop("grocery_ingredients", None)
            if "required" in schema:
                schema["required"] = [r for r in schema["required"] if r != "grocery_ingredients"]
        tool = {
            "name": "conduct_batch_prep",
            "description": "Create a concise, chronological Kitchen Conductor prep session with parallel stations, timers, and portioning.",
            "input_schema": schema,
        }
        expected_recipe_ids = {m["recipe_id"] for m in meals}
        id_by_title = {m["title"].strip().casefold(): m["recipe_id"] for m in meals}

        def _validate(data: dict) -> BatchPrepSession:
            session = BatchPrepSession.model_validate(data)
            # Reconcile any slightly mangled UUIDs by matching title cleanly
            for guide in session.portioning:
                if guide.recipe_id not in expected_recipe_ids:
                    matched = id_by_title.get(guide.title.strip().casefold())
                    if matched:
                        guide.recipe_id = matched
            if {p.recipe_id for p in session.portioning} != expected_recipe_ids:
                raise ValueError("Portioning must cover every selected recipe_id in the batch.")
            step_ids = [s.id for s in session.timeline]
            if len(step_ids) != len(set(step_ids)):
                raise ValueError("Timeline step IDs must be unique.")
            id_set = set(step_ids)
            for step in session.timeline:
                for dep in step.depends_on:
                    if dep not in id_set or dep == step.id:
                        raise ValueError(f"Step '{step.id}' references invalid dependency '{dep}'.")
            # Detect cycles via DFS
            adj = {s.id: s.depends_on for s in session.timeline}
            state: dict[str, int] = {}

            def _has_cycle(node: str) -> bool:
                state[node] = 1
                for nxt in adj.get(node, []):
                    st = state.get(nxt, 0)
                    if st == 1 or (st == 0 and _has_cycle(nxt)):
                        return True
                state[node] = 2
                return False

            if any(state.get(sid, 0) == 0 and _has_cycle(sid) for sid in step_ids):
                raise ValueError("Timeline step dependencies contain a cycle.")
            # Sort chronologically by start_min while preserving relative order for ties
            session.timeline.sort(key=lambda s: s.start_min)
            return session

        return await self._call_tool_validated(
            max_tokens=16384,
            tool=tool,
            prompt=prompt,
            validator=_validate,
            reasoning={"effort": "low"} if _MODEL_SUPPORTS_REASONING.get(self.model) is not False else None,
        )

    async def generate_recipe(self, concept: str, constraints: dict) -> RecipeOutput:
        _excluded = {"target_servings", "max_difficulty", "dietary_restrictions", "calorie_target"}
        prompt = _render(
            "recipe.j2",
            concept=concept,
            target_servings=constraints.get("target_servings", 4),
            max_difficulty=constraints.get("max_difficulty", "medium"),
            dietary_restrictions=constraints.get("dietary_restrictions", []),
            constraints={k: v for k, v in constraints.items() if k not in _excluded},
            calorie_target=constraints.get("calorie_target"),
        )
        return await self._call_tool_validated(
            max_tokens=8192,
            tool=GENERATE_RECIPE_TOOL,
            prompt=prompt,
            validator=RecipeOutput.model_validate,
        )

    async def generate_assembly_recipe(self, concept: str, constraints: dict, batch_components: list[str]) -> RecipeOutput:
        """Generate an assembly-only serving guide using pre-cooked batch components."""
        prompt = _render(
            "assembly.j2",
            concept=concept,
            target_servings=constraints.get("target_servings", 2),
            dietary_restrictions=constraints.get("dietary_restrictions", []),
            calorie_target=constraints.get("calorie_target"),
            batch_components=batch_components,
            prefer_store_bought=constraints.get("prefer_store_bought", True),
        )

        def _validate(data: dict) -> RecipeOutput:
            # Hard enforcement — not left to LLM judgment
            normalized = dict(data)
            normalized["cook_time_min"] = min(normalized.get("cook_time_min", 0), 3)
            normalized["difficulty"] = "easy"
            tags = list(normalized.get("tags", []))
            if "batch-assembly" not in tags:
                tags.append("batch-assembly")
            normalized["tags"] = tags
            return RecipeOutput.model_validate(normalized)

        return await self._call_tool_validated(
            max_tokens=2048,
            tool=GENERATE_RECIPE_TOOL,
            prompt=prompt,
            validator=_validate,
        )

    async def generate_recipe_stream(
        self, concept: str, constraints: dict
    ) -> AsyncGenerator[str, None]:
        """Stream recipe generation as SSE events."""
        prompt = _render(
            "recipe.j2",
            concept=concept,
            target_servings=constraints.get("target_servings", 4),
            max_difficulty=constraints.get("max_difficulty", "medium"),
            dietary_restrictions=constraints.get("dietary_restrictions", []),
            constraints={},
            calorie_target=constraints.get("calorie_target"),
        )

        accumulated = ""
        payload = self._payload(
            model=self.model, max_tokens=8192, tools=[GENERATE_RECIPE_TOOL],
            messages=[{"role": "user", "content": prompt}], stream=True,
        )
        names = {}
        arguments = {}
        truncated = False
        async with self._client.stream(
            "POST", "chat/completions", json=payload, headers=self._request_headers()
        ) as response:
            if response.is_error:
                await response.aread()
                self._check_response(response)
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                raw = line[5:].strip()
                if raw == "[DONE]":
                    break
                event = json.loads(raw)
                if "error" in event:
                    raise ValueError("OpenRouter interrupted recipe generation. Try again.")
                for choice in event.get("choices", []):
                    truncated |= choice.get("finish_reason") == "length"
                    for call in choice.get("delta", {}).get("tool_calls", []):
                        index = call.get("index", 0)
                        function = call.get("function", {})
                        if function.get("name"):
                            names[index] = function["name"]
                        partial = function.get("arguments", "")
                        arguments[index] = arguments.get(index, "") + partial
                        if partial:
                            yield f"data: {json.dumps({'partial': partial})}\n\n"
        if truncated:
            response = await self._create(
                retry_truncated=False, model=self.model, max_tokens=16384, tools=[GENERATE_RECIPE_TOOL],
                messages=[{"role": "user", "content": prompt}],
            )
            recipe = RecipeOutput.model_validate(_extract_tool_input(response, "generate_recipe"))
            yield f"data: {json.dumps({'complete': True, 'recipe': recipe.model_dump()})}\n\n"
            return
        accumulated = next((arguments[i] for i, name in names.items()
                            if name == "generate_recipe"), "")

        # Final: parse and emit complete recipe
        try:
            data = json.loads(accumulated)
            recipe = RecipeOutput.model_validate(data)
            yield f"data: {json.dumps({'complete': True, 'recipe': recipe.model_dump()})}\n\n"
        except Exception as e:
            logger.error(f"Failed to parse streamed recipe: {e}")
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    async def generate_weekly_plan(
        self,
        preferences: dict,
        schedule: dict,
        leftovers: list,
        pantry: list,
    ) -> WeeklyPlanOutput:
        prompt = _render(
            "weekly_plan.j2",
            start_date=preferences.get("start_date", ""),
            end_date=preferences.get("end_date", ""),
            calorie_target=preferences.get("calorie_target", 2500),
            max_difficulty=preferences.get("max_difficulty", "medium"),
            ingredient_overlap=preferences.get("ingredient_overlap", "medium"),
            household_size=preferences.get("household_size", 2),
            dietary_restrictions=preferences.get("dietary_restrictions", []),
            cuisine_preferences=preferences.get("cuisine_preferences", []),
            schedule_notes=schedule,
            available_leftovers=leftovers,
            pantry_staples=pantry,
            slots_to_fill=preferences.get("slots_to_fill", []),
            meal_prep_focus=preferences.get("meal_prep_focus", True),
            prefer_store_bought=preferences.get("prefer_store_bought", True),
        )
        return await self._call_tool_validated(
            max_tokens=4096,
            tool=CREATE_WEEKLY_PLAN_TOOL,
            prompt=prompt,
            validator=WeeklyPlanOutput.model_validate,
        )

    async def coordinate_meals(self, meals, preferences, window):
        from app.schemas.workflow import CoordinatedPrep
        prompt = _render("coordinated_prep.j2", meals=meals, preferences=preferences, window=window)
        tool = {"name": "coordinate_meals", "description": "Coordinate selected meals into a batch prep session and complete raw shopping requirements.",
                "input_schema": CoordinatedPrep.model_json_schema()}
        expected_recipe_ids = {m["recipe_id"] for m in meals}

        def _validate(data: dict) -> CoordinatedPrep:
            result = CoordinatedPrep.model_validate(data)
            if not result.tasks or not result.grocery_ingredients:
                raise ValueError("The prep session was incomplete. Please try again.")
            if {m.recipe_id for m in result.meal_finishes} != expected_recipe_ids:
                raise ValueError("The prep session did not cover every selected recipe. Please try again.")
            names = [task.task_name for task in result.tasks]
            if len(names) != len(set(names)) or any(dep not in names for task in result.tasks for dep in task.depends_on):
                raise ValueError("The prep tasks had invalid dependencies. Please try again.")
            return result

        return await self._call_tool_validated(
            max_tokens=8096, tool=tool, prompt=prompt, validator=_validate
        )

    async def generate_grocery_list(
        self, ingredients: list, pantry: list, leftovers: list, ingredient_overlap: str = "medium",
    ) -> GroceryListOutput:
        # Strip heavy fields before sending to reduce prompt size while preserving prep/cut notes
        slim_ingredients = [
            {
                "ingredient_name": i["ingredient_name"],
                "quantity": i["quantity"],
                "unit": i["unit"],
                **({"notes": i["notes"]} if i.get("notes") else {}),
            }
            for i in ingredients
        ]
        prompt = _render(
            "grocery.j2",
            ingredients=slim_ingredients,
            pantry_items=pantry,
            leftover_inventory=leftovers,
            ingredient_overlap=ingredient_overlap,
        )
        return await self._call_tool_validated(
            max_tokens=8096,
            tool=GENERATE_GROCERY_LIST_TOOL,
            prompt=prompt,
            validator=GroceryListOutput.model_validate,
        )

    async def suggest_leftover_use(
        self, leftovers: list, empty_slots: list
    ) -> LeftoverSuggestionOutput:
        leftover_desc = "\n".join(
            f"- {lv.get('recipe_title', 'Unknown')}: {lv.get('remaining_servings', 0)} servings, "
            f"expires {lv.get('expiry_date', 'unknown')}"
            for lv in leftovers
        )
        slot_desc = (
            "\n".join(f"- {s}" for s in empty_slots)
            if empty_slots
            else "- No specific slots, general suggestions welcome"
        )

        prompt = (
            f"I have the following leftovers:\n{leftover_desc}\n\n"
            f"Available meal slots to fill:\n{slot_desc}\n\n"
            "Please suggest creative, practical ways to use these leftovers. "
            "Consider combining multiple leftovers, repurposing them into new dishes, "
            "and prioritizing items expiring soonest. "
            "Use the `suggest_leftover_use` tool to return your suggestions."
        )
        return await self._call_tool_validated(
            max_tokens=1000,
            tool=SUGGEST_LEFTOVER_USE_TOOL,
            prompt=prompt,
            validator=LeftoverSuggestionOutput.model_validate,
        )

    async def canonicalize_ingredient(self, name: str, existing: list[str]) -> str:
        """Canonicalize an ingredient name safely without merging distinct ingredients."""
        canonical = _normalize_ingredient_name(name)
        if not canonical or not existing:
            return canonical

        # 1. Exact normalized match
        existing_by_norm = {_normalize_ingredient_name(item): item for item in existing}
        if canonical in existing_by_norm:
            return existing_by_norm[canonical]

        # 2. Singular/plural match (e.g. "chicken breasts" <-> "chicken breast")
        singular = _singularize_phrase(canonical)
        existing_by_singular = {_singularize_phrase(norm): orig for norm, orig in existing_by_norm.items()}
        if singular in existing_by_singular:
            return existing_by_singular[singular]

        # 3. High-threshold fuzzy match ONLY among same-word-count candidates
        # (never WRatio/partial_ratio, which collapses "brown rice" -> "rice" or "garlic powder" -> "garlic")
        word_count = len(canonical.split())
        same_length_candidates = [item for item in existing if len(item.split()) == word_count]
        if same_length_candidates:
            result = process.extractOne(
                canonical,
                same_length_candidates,
                scorer=fuzz.token_sort_ratio,
                score_cutoff=94,
            )
            if result:
                matched_name, score, _ = result
                logger.debug("Canonical match: '%s' -> '%s' (score=%s)", name, matched_name, score)
                return matched_name

        logger.debug("Local canonicalization: '%s' -> '%s'", name, canonical)
        return canonical


async def get_llm_client(db: AsyncSession = Depends(get_db), request: Request = None):
    result = await db.execute(select(AppSettings).where(AppSettings.id == "default"))
    row = result.scalar_one_or_none()
    data = row.data if row else {}
    api_key = data.get("openRouterApiKey") or settings.openrouter_api_key
    model = data.get("openRouterModel") or settings.openrouter_model
    if not api_key:
        raise HTTPException(status_code=503, detail="Add your OpenRouter API key in Settings to generate meals.")
    shared_http = (
        getattr(request.app.state, "http_client", None)
        if request is not None and hasattr(request, "app")
        else None
    )
    client = LLMClient(api_key=api_key, model=model, http_client=shared_http)
    try:
        yield client
    finally:
        if client._owns_client:
            await client._client.aclose()
