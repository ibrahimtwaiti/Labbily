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

    def test_modernization_qa_requires_exact_branch_database_and_role(self):
        base = 'postgresql://labbily_release_qa_runtime@ep-holy-breeze-b98rfxye-pooler.c-7.eu-central-1.aws.neon.tech/labbily_release_qa?sslmode=require'
        for branch in ('release/modernization-qa', 'release/modernization-infra-integration'):
            with patch.dict(os.environ, {'VERCEL_ENV': 'preview', 'VERCEL_GIT_COMMIT_REF': branch, 'DATABASE_URL': base}, clear=True):
                self.assertEqual(pg_url(), base)
        for branch, url in (('', base), ('feature/unrelated', base),
                            ('release/modernization-infra-integration', base.replace('labbily_release_qa_runtime', 'owner')),
                            ('release/modernization-infra-integration', base.replace('/labbily_release_qa?', '/wasla_staging?')),
                            ('release/modernization-infra-integration', base + '&hostaddr=127.0.0.1')):
            with self.subTest(branch=branch), patch.dict(os.environ, {'VERCEL_ENV': 'preview', 'VERCEL_GIT_COMMIT_REF': branch, 'DATABASE_URL': url}, clear=True):
                with self.assertRaisesRegex(RuntimeError, 'isolated staging'):
                    pg_url()

    def test_p9_acceptance_preview_requires_exact_branch_database_and_role(self):
        base = 'postgresql://labbily_p9_runtime@ep-holy-breeze-b98rfxye-pooler.c-7.eu-central-1.aws.neon.tech/labbily_p9_preview?sslmode=require'
        with patch.dict(os.environ, {'VERCEL_ENV': 'preview', 'VERCEL_GIT_COMMIT_REF': 'docs/blueprint-v1.0', 'DATABASE_URL': base}, clear=True):
            self.assertEqual(pg_url(), base)
        for branch, url in (('', base), ('release/modernization-qa', base), ('docs/blueprint-v1.0-x', base),
                            ('docs/blueprint-v1.0', base.replace('labbily_p9_runtime', 'wasla_staging_owner')),
                            ('docs/blueprint-v1.0', base.replace('/labbily_p9_preview?', '/wasla_staging?')),
                            ('docs/blueprint-v1.0', base.replace('ep-holy-breeze-b98rfxye-pooler', 'ep-other'))):
            with self.subTest(branch=branch, url=url), patch.dict(os.environ, {'VERCEL_ENV': 'preview', 'VERCEL_GIT_COMMIT_REF': branch, 'DATABASE_URL': url}, clear=True):
                with self.assertRaisesRegex(RuntimeError, 'isolated staging'):
                    pg_url()
