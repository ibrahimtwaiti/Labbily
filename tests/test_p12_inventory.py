import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts.qa.p12_inventory import idle_tick, inventory


class InventoryTest(unittest.TestCase):
    def test_handler_map_without_importing_app(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'sample.py').write_text("""from . import policy
@router.patch('/api/sample')
async def sample(data: dict, u=Depends(user)):
    with transaction() as db:
        policy.check(db, u)
""")
            result = inventory(root)
        self.assertEqual(result['imports'], {'sample': ['policy']})
        self.assertEqual(result['routes']['PATCH /api/sample'], {
            'handler': 'sample.sample', 'dependencies': ['Depends(user)'],
            'dict_body': True, 'transactions': 1,
        })

    def test_idle_probe_ignores_inherited_database(self):
        with patch.dict(os.environ, {'DATABASE_URL': 'invalid', 'LABBILY_DB': '/no/such/path'}):
            result = idle_tick()
            self.assertEqual(os.environ['DATABASE_URL'], 'invalid')
        self.assertIn('outbound', result['queues'])
        self.assertGreater(result['last_counts']['connections'], 0)
