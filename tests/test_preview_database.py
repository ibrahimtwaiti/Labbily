import os
import unittest
from unittest.mock import patch

from labbily.db import pg_url


class PreviewDatabaseTests(unittest.TestCase):
    def test_preview_allows_the_limited_staging_connection(self):
        url = ('postgresql://labbily_preview_runtime@ep-holy-breeze-b98rfxye-pooler'
               '.c-7.eu-central-1.aws.neon.tech/wasla_staging?sslmode=require')
        with patch.dict(os.environ, {'VERCEL_ENV': 'preview', 'DATABASE_URL': url}, clear=True):
            self.assertEqual(pg_url(), url)

    def test_preview_rejects_unapproved_connection_before_network(self):
        for url in ('', 'invalid', 'postgresql://owner@production.example/wasla',
                    'postgresql://owner@ep-holy-breeze-b98rfxye.c-7.eu-central-1.aws.neon.tech/wasla_staging',
                    'postgresql://labbily_preview_runtime@ep-holy-breeze-b98rfxye.c-7.eu-central-1.aws.neon.tech/wasla_staging?hostaddr=127.0.0.1'):
            with self.subTest(url=url), patch.dict(os.environ, {'VERCEL_ENV': 'preview', 'DATABASE_URL': url}, clear=True):
                with self.assertRaisesRegex(RuntimeError, 'isolated staging'):
                    pg_url()
