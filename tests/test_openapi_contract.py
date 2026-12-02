import json
import unittest
from pathlib import Path

from labbily.main import app
from labbily.api_docs import schema


class OpenAPIContract(unittest.TestCase):
    def test_published_contract_matches_repeated_exports(self):
        path = Path(__file__).resolve().parents[1] / 'docs' / 'openapi.json'
        published = json.loads(path.read_text(encoding='utf-8'))
        # A second call exercises the same FastAPI cache used by the HTTP endpoint.
        for attempt in (1, 2):
            with self.subTest(attempt=attempt):
                self.assertTrue(
                    published == schema(),
                    'Contract differs from the running app. Regenerate with '
                    'python -m scripts.export_openapi and review the diff.',
                )
