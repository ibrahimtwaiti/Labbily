"""R12.2: provider-only verification of this environment's private media bucket and file validation (no malware scanner,
by owner decision 2026-12-12)."""
import os
import unittest
from unittest.mock import patch, MagicMock
from botocore.exceptions import ClientError
from cryptography.fernet import Fernet
import test_acceptance as base
from labbily import provider_console as console

MEDIA_ENV = {'LABBILY_MEDIA_ENDPOINT': 'https://acct.r2.cloudflarestorage.com', 'LABBILY_MEDIA_BUCKET': 'staging-media',
             'LABBILY_MEDIA_ACCESS_KEY_ID': 'AKIDSECRETVALUE', 'LABBILY_MEDIA_SECRET_ACCESS_KEY': 'SECRETKEYVALUE',
             'LABBILY_MEDIA_UPLOAD_ORIGINS': 'https://staging.example.test'}


def no_cors():
    return ClientError({'Error': {'Code': 'NoSuchCORSConfiguration'}}, 'GetBucketCors')


class MediaAdmin(unittest.TestCase):
    setUp = base.Acceptance.setUp
    tearDown = base.Acceptance.tearDown
    login = base.Acceptance.login

    def provider(self):
        os.environ['LABBILY_TOKEN_ENCRYPTION_KEY'] = Fernet.generate_key().decode(); self.login('provider')

    def test_only_the_provider_can_verify_or_change_cors(self):
        for role in ['admin-a', 'sales-a', 'reader-a', 'admin-b']:
            self.login(role)
            self.assertEqual(self.client.post('/api/admin/integrations/media/verify', json={}).status_code, 403)
            self.assertEqual(self.client.post('/api/admin/integrations/media/cors', json={}).status_code, 403)

    def test_unconfigured_environment_reports_blocked_without_simulating(self):
        self.provider()
        with patch.dict(os.environ, {k: '' for k in MEDIA_ENV}):
            body = self.client.post('/api/admin/integrations/media/verify', json={}).json()
        self.assertFalse(body['ready'])
        self.assertEqual(body['storage']['error'], 'private_media_storage_not_configured')
        self.assertNotIn('scanner', body)
        # Validation runs in the process and is honest about not being a malware scan.
        self.assertEqual(body['validation']['malware_scan'], 'not_performed')

    def test_full_verification_never_returns_secrets(self):
        self.provider(); storage = MagicMock()
        storage.get_bucket_cors.return_value = {'CORSRules': [{'AllowedOrigins': ['https://staging.example.test'], 'AllowedMethods': ['PUT'], 'AllowedHeaders': ['Content-Type', 'x-amz-checksum-sha256']}]}
        with patch.dict(os.environ, MEDIA_ENV), patch('labbily.service_media.client', return_value=storage), \
             patch('labbily.service_media.httpx.post') as outbound:
            r = self.client.post('/api/admin/integrations/media/verify', json={})
        body = r.json(); self.assertTrue(body['ready'], body); outbound.assert_not_called()
        self.assertNotIn('scanner', body)
        self.assertEqual(body['validation'], {'valid_image_accepted': True, 'executable_rejected': True, 'script_rejected': True,
                                              'active_pdf_rejected': True, 'malware_scan': 'not_performed'})
        self.assertEqual(body['upload_origins'], ['https://staging.example.test'])
        probe = storage.put_object.call_args.kwargs['Key']
        self.assertTrue(probe.startswith('quarantine/_health/')); storage.delete_object.assert_called_once_with(Bucket='staging-media', Key=probe)
        for secret in ['AKIDSECRETVALUE', 'SECRETKEYVALUE']: self.assertNotIn(secret, r.text)
        self.assertEqual(body['limits']['channels']['whatsapp']['image']['image/png'], 5 * 1024 * 1024)

    def test_cors_must_name_the_origin_and_wildcards_fail(self):
        storage = MagicMock(); origins = ['https://staging.example.test']
        storage.get_bucket_cors.return_value = {'CORSRules': [{'AllowedOrigins': ['*'], 'AllowedMethods': ['PUT'], 'AllowedHeaders': console.UPLOAD_HEADERS}]}
        self.assertEqual(console._cors_status(storage, 'b', origins)['status'], 'wildcard')
        storage.get_bucket_cors.side_effect = no_cors()
        self.assertEqual(console._cors_status(storage, 'b', origins), {'status': 'missing', 'missing': origins})

    def test_apply_cors_is_narrow_and_keeps_other_rules(self):
        self.provider(); storage = MagicMock(); other = {'AllowedOrigins': ['https://other.example'], 'AllowedMethods': ['GET'], 'AllowedHeaders': []}
        storage.get_bucket_cors.return_value = {'CORSRules': [other, {'AllowedOrigins': ['https://old.example'], 'AllowedMethods': ['PUT'], 'AllowedHeaders': console.UPLOAD_HEADERS}]}
        with patch.dict(os.environ, MEDIA_ENV), patch('labbily.service_media.client', return_value=storage):
            self.assertEqual(self.client.post('/api/admin/integrations/media/cors', json={}).status_code, 200)
        rules = storage.put_bucket_cors.call_args.kwargs['CORSConfiguration']['CORSRules']
        self.assertEqual(rules, [other, {'AllowedOrigins': ['https://staging.example.test'], 'AllowedMethods': ['PUT'], 'AllowedHeaders': console.UPLOAD_HEADERS, 'MaxAgeSeconds': 3600}])

    def test_upload_origins_accept_exact_https_origins_only(self):
        self.assertEqual(console.upload_origins('https://a.example.com, https://b.example.com:8443/'), ['https://a.example.com', 'https://b.example.com:8443'])
        for bad in ['https://*.example.com', 'http://a.example.com', 'https://a.example.com/path', 'https://a.example.com,javascript:x']:
            self.assertEqual(console.upload_origins(bad), [], bad)
        self.provider()
        r = self.client.put('/api/admin/integrations/configuration', json={'values': {'LABBILY_MEDIA_UPLOAD_ORIGINS': 'https://*.example.com'}})
        self.assertEqual(r.status_code, 422)
        # The scanner settings are gone from the console: they cannot be saved.
        for key in ['LABBILY_MEDIA_SCANNER_URL', 'LABBILY_MEDIA_SCANNER_TOKEN']:
            self.assertNotIn(key, console.FIELDS)


if __name__ == '__main__':
    unittest.main()
