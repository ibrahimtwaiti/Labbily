"""P13 owner review: simulation may run locally or on the one isolated review Preview, never elsewhere."""
import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from labbily import followup_dispatch, service, simulation, zernio

DB = ('postgresql://labbily_p9_runtime@ep-holy-breeze-b98rfxye-pooler.c-7.eu-central-1.aws.neon.tech'
      '/labbily_p9_preview?sslmode=require')
REVIEW = {'VERCEL_ENV': 'preview', 'LABBILY_ENV': 'staging', 'ZERNIO_API_KEY': 'not-a-real-key', 'VERCEL_GIT_COMMIT_REF': 'docs/blueprint-v1.0',
          'LABBILY_PREVIEW_SIMULATION': '1', 'DATABASE_URL': DB}


def env(**changes):
    values = dict(REVIEW)
    for key, value in changes.items():
        if value is None:
            values.pop(key, None)
        else:
            values[key] = value
    return patch.dict(os.environ, values, clear=True)


class PreviewSimulationGate(unittest.TestCase):
    def test_local_and_review_preview_are_the_only_allowed_places(self):
        with patch.dict(os.environ, {'LABBILY_LOCAL_ONLY': '1'}, clear=True):
            self.assertTrue(simulation.allowed())
            self.assertFalse(simulation.preview())
        with env():
            self.assertTrue(simulation.preview())
            self.assertTrue(simulation.allowed())
            zernio.local_only()
        with env(DATABASE_URL=None, LABBILY_DATABASE_URL=DB):
            self.assertTrue(simulation.allowed())
        with env(LABBILY_ENV=None):
            self.assertTrue(simulation.allowed())

    def test_everything_else_is_refused_before_any_simulation(self):
        refused = {
            'nothing set': None,
            'production with every other match': env(VERCEL_ENV='production'),
            'development deployment': env(VERCEL_ENV='development'),
            'local flag inside Vercel': env(LABBILY_PREVIEW_SIMULATION=None, LABBILY_LOCAL_ONLY='1'),
            'flag missing': env(LABBILY_PREVIEW_SIMULATION=None),
            'flag not exactly 1': env(LABBILY_PREVIEW_SIMULATION='true'),
            'other branch': env(VERCEL_GIT_COMMIT_REF='main'),
            'branch prefix': env(VERCEL_GIT_COMMIT_REF='docs/blueprint-v1.0-x'),
            'no branch': env(VERCEL_GIT_COMMIT_REF=None),
            'staging callback deployment': env(DATABASE_URL=DB.replace('/labbily_p9_preview?', '/labbily_staging?')),
            'production label': env(LABBILY_ENV='production'),
            'development label': env(LABBILY_ENV='development'),
            'shared staging database': env(DATABASE_URL=DB.replace('/labbily_p9_preview?', '/wasla_staging?')),
            'owner role': env(DATABASE_URL=DB.replace('labbily_p9_runtime', 'wasla_staging_owner')),
            'other host': env(DATABASE_URL=DB.replace('ep-holy-breeze-b98rfxye-pooler', 'ep-other')),
            'host override in URL': env(DATABASE_URL=DB + '&hostaddr=127.0.0.1'),
            'host override in env': env(PGHOSTADDR='127.0.0.1'),
            'service file': env(PGSERVICE='prod'),
            'no database': env(DATABASE_URL=None),
            'unparsable database': env(DATABASE_URL='not a dsn ='),
        }
        for name, context in refused.items():
            with self.subTest(name), (context or patch.dict(os.environ, {}, clear=True)):
                self.assertFalse(simulation.allowed())
                with self.assertRaises(HTTPException) as denied:
                    zernio.local_only()
                self.assertEqual(denied.exception.status_code, 403)
                self.assertEqual(zernio.decision({'enabled': 1}, 'dm.read'), 'forbidden')
                self.assertFalse(followup_dispatch.process_due())

    def test_review_preview_never_reaches_a_live_provider(self):
        meta = {'id': 'a1', 'channel': 'whatsapp', 'provider_id': '123', 'api_version': 'v20.0'}
        relay = {'id': 'a2', 'channel': 'x', 'provider_id': 'z:fixture'}
        with env(), patch.object(service, 'token') as secret, patch.object(service.httpx, 'request') as transport:
            for account in (meta, relay):
                with self.subTest(account=account['id']), self.assertRaises(HTTPException) as refused:
                    service.provider_request(account, 'POST', '/messages', {})
                self.assertEqual(refused.exception.status_code, 503)
                self.assertEqual(refused.exception.detail, 'provider_disabled_locally')
            secret.assert_not_called()
            transport.assert_not_called()


if __name__ == '__main__':
    unittest.main()
