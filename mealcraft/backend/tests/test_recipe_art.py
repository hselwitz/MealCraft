"""Run with: python -m unittest discover -s tests -v (from backend)."""
import base64
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, patch

import httpx
from fastapi import HTTPException

from app.services import recipe_art


def recipe(title, *ingredients, description=""):
    return NS(
        id="r1", title=title, description=description, image_url=None, tags=["high-protein"],
        recipe_ingredients=[
            NS(ingredient=NS(canonical_name=name), prep_note=note, is_optional=optional)
            for name, note, optional in ingredients
        ],
    )


FAJITAS = recipe(
    "Sheet Pan Chipotle Chicken Fajita Batch",
    ("shredded cheese", "optional topping", True),
    ("chicken thighs", "boneless, skinless, cut into 1-inch pieces", False),
    ("bell pepper", "cut into strips", False),
    ("olive oil", None, False),
    ("chipotle in adobo", "minced, plus 1 tsp adobo sauce", False),
    ("ground cumin", None, False),
    ("kosher salt", "divided", False),
    description="Stores well in the fridge for 4 days.",
)


class PromptTests(unittest.TestCase):
    def test_lists_only_visible_foods_with_required_first(self):
        foods, coatings = recipe_art._visible_ingredients(FAJITAS)
        self.assertEqual(foods, [
            "chicken thighs (skinless, cut into pieces)", "bell pepper (cut into strips)",
            "shredded cheese",
        ])
        self.assertEqual(coatings, ["chipotle in adobo"])

    def test_keeps_visible_foods_that_resemble_seasonings(self):
        names = ["ground beef", "red bell pepper", "butternut squash", "frozen peas",
                 "gochujang-honey glaze", "store-bought teriyaki sauce", "soy sauce", "butter"]
        foods, coatings = recipe_art._visible_ingredients(
            recipe("Dinner", *[(n, None, False) for n in names]))
        self.assertEqual(foods, ["ground beef", "red bell pepper", "butternut squash", "peas"])
        self.assertEqual(coatings, ["gochujang-honey glaze", "teriyaki sauce"])

    def test_prompt_skips_tags_and_storage_notes(self):
        prompt = recipe_art.build_art_prompt(FAJITAS)
        self.assertIn("One metal sheet pan", prompt)
        self.assertIn("coated in chipotle in adobo", prompt)
        self.assertNotIn("fridge", prompt)
        self.assertNotIn("high-protein", prompt)

    def test_grill_marks_only_for_grilled_dishes(self):
        self.assertIn("no grill marks", recipe_art.build_art_prompt(FAJITAS))
        self.assertIn("chargrilled", recipe_art.build_art_prompt(recipe("Grilled Chicken")))

    def test_surface_varies_by_recipe_but_is_stable(self):
        self.assertEqual(recipe_art._surface("r1"), recipe_art._surface("r1"))
        self.assertEqual({recipe_art._surface(str(n)) for n in range(100)}, set(recipe_art._SURFACES))

    def test_prompt_keeps_only_the_serving_sentence(self):
        prompt = recipe_art.build_art_prompt(recipe(
            "Beef Bowl", ("ground beef", None, False),
            description="Beef over rice with crisp slaw. Portions into four containers."))
        self.assertIn("Beef over rice with crisp slaw.", prompt)
        self.assertNotIn("containers", prompt)

    def test_vessels(self):
        for title, vessel in [
            ("Sheet-Pan Gochujang Chicken Rice Bowls", "bowl"), ("Chickpea Curry", "deep"),
            ("Chicken Fried Rice", "skillet"), ("Baked Salmon", "plate"),
            ("Stuffed Bell Peppers", "baking dish"),
        ]:
            self.assertIn(vessel, recipe_art._vessel(title))

    def test_description_is_used_when_there_are_no_ingredients(self):
        self.assertIn("A cozy stew", recipe_art.build_art_prompt(recipe("Stew", description="A cozy stew.")))


PNG = b"\x89PNG\r\n\x1a\nimage"


class RequestTests(unittest.IsolatedAsyncioTestCase):
    async def generate(self, *responses):
        """Run a generation against canned responses; return (url, saved files, requests)."""
        sent, queue = [], list(responses)

        def handler(request):
            sent.append((str(request.url), json.loads(request.content)))
            status, payload = queue.pop(0)
            return httpx.Response(status, json=payload)

        settings = AsyncMock(return_value=("test-key", "some/model", True))
        with tempfile.TemporaryDirectory() as tmp:
            async with httpx.AsyncClient(
                base_url="https://openrouter.ai/api/v1/", transport=httpx.MockTransport(handler)
            ) as client:
                with patch.object(recipe_art, "resolve_art_settings", settings), \
                     patch.object(recipe_art, "get_art_dir", lambda: Path(tmp)):
                    url = await recipe_art.generate_recipe_art(
                        recipe("Stew"), NS(flush=AsyncMock()), client)
            files = {f.name: f.read_bytes() for f in Path(tmp).iterdir()}
        return url, files, sent

    async def test_uses_images_endpoint_and_saves_the_result(self):
        ok = (200, {"data": [{"b64_json": base64.b64encode(PNG).decode()}]})
        url, files, sent = await self.generate(ok)
        self.assertEqual(sent[0][0], "https://openrouter.ai/api/v1/images")
        self.assertEqual(sent[0][1]["aspect_ratio"], "16:9")
        self.assertEqual(sent[0][1]["output_format"], "jpeg")
        self.assertEqual(files, {url.removeprefix("/api/art/"): PNG})
        self.assertTrue(url.endswith(".png"))

    async def test_retries_without_options_when_rejected(self):
        ok = (200, {"data": [{"b64_json": base64.b64encode(PNG).decode()}]})
        _, files, sent = await self.generate((400, {"error": {"message": "bad ratio"}}), ok)
        self.assertEqual(len(files), 1)
        self.assertEqual(set(sent[1][1]), {"model", "prompt"})

    async def test_reports_missing_or_unsupported_images(self):
        svg = base64.b64encode(b"<svg/>").decode()
        for payload in ({"data": []}, {"data": [{"b64_json": svg}]}):
            with self.assertRaises(HTTPException) as caught:
                await self.generate((200, payload))
            self.assertEqual(caught.exception.status_code, 502)


if __name__ == "__main__":
    unittest.main()
