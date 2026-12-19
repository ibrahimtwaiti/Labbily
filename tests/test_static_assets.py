import hashlib
import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

from fastapi.testclient import TestClient

from labbily.main import app


class ShellAssets(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.scripts = []
        self.manifest = {}
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and 'src' in attrs:
            self.scripts.append(attrs['src'])
            if 'data-assets' in attrs:
                self.manifest = json.loads(attrs['data-assets'])


class StaticCacheTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_public_stylesheet_is_only_omitted_on_app_documents(self):
        for lang in ('ar', 'en'):
            for path in ('/', '/pricing', '/login', '/app', '/app/inbox', '/app/tenants'):
                html = self.client.get(f'{path}?lang={lang}').text
                self.assertIn('/static/workspace-controls.', html)
                self.assertEqual('href="/static/marketing.' in html, path in ('/', '/pricing', '/login'))

    def test_workspace_documents_are_marked_before_any_script_runs(self):
        # P10.2-3: the workspace type and density system is scoped to this attribute, so
        # sign-in and workspace documents carry it and no public page does.
        marked = re.compile(r'<html data-surface="workspace" lang="(ar|en)" dir="(rtl|ltr)">')
        for path in ['/app', '/app/inbox', '/login', '/signup', '/reset-password', '/accept-invite',
                     '/verify-email', '/setup']:
            for lang in ['ar', 'en']:
                with self.subTest(path=path, lang=lang):
                    match = marked.search(self.client.get(f'{path}?lang={lang}').text)
                    self.assertIsNotNone(match)
                    self.assertEqual(match.group(1), lang)
        for path in ['/', '/services', '/pricing', '/about', '/privacy', '/terms', '/request', '/applications']:
            with self.subTest(path=path):
                self.assertNotIn('data-surface', self.client.get(path + '?lang=ar').text)

    def test_route_manifest_and_initial_bundle_match_contents(self):
        response = self.client.get('/login?lang=en')
        self.assertEqual(response.headers['cache-control'], 'no-store')
        assets = ShellAssets(response.text)
        self.assertIn(assets.manifest['en'], assets.scripts)
        self.assertIn(assets.manifest['route-loader'], assets.scripts)
        self.assertLess(assets.scripts.index(assets.manifest['ui-components']),
                        assets.scripts.index(assets.manifest['app']))
        for name, url in assets.manifest.items():
            with self.subTest(asset=name):
                result = self.client.get(url)
                self.assertEqual(result.status_code, 200)
                self.assertIn(hashlib.sha256(result.content).hexdigest()[:20], url)
                self.assertIn('immutable', result.headers['cache-control'])
        for lazy in ('agents', 'service', 'workflows', 'customers', 'provider-console', 'projects',
                     'provider-records', 'workspace-activity', 'account-center'):
            self.assertNotIn(assets.manifest[lazy], assets.scripts)
        arabic = ShellAssets(self.client.get('/login?lang=ar').text)
        self.assertNotIn(assets.manifest['en'], arabic.scripts)
        self.client.cookies.set('labbily_lang', 'en')
        fallback = ShellAssets(self.client.get('/login?lang=invalid').text)
        self.assertIn(assets.manifest['en'], fallback.scripts)

    def test_component_gallery_is_exclusive_to_the_browser_fixture(self):
        for path in ('/__test__/components', '/__test__/component-gallery.js', '/static/component-gallery.js'):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 404)
                self.assertNotIn('src="/__test__/component-gallery.js"', response.text)

    def test_conditional_request_and_unversioned_compatibility(self):
        assets = ShellAssets(self.client.get('/login').text)
        url = assets.manifest['app']
        current = self.client.get(url)
        cached = self.client.get(url, headers={'If-None-Match': current.headers['etag']})
        self.assertEqual(cached.status_code, 304)
        self.assertIn('immutable', cached.headers['cache-control'])
        legacy = self.client.get('/static/app.js')
        self.assertEqual(current.content, legacy.content)
        self.assertEqual(legacy.headers['cache-control'], 'public, no-cache')
        unknown = re.sub(r'\.[0-9a-f]{20}\.', '.00000000000000000000.', url)
        self.assertEqual(self.client.get(unknown).status_code, 404)

    def test_route_dependency_lists_reference_packaged_scripts(self):
        root = Path(__file__).resolve().parents[1] / 'labbily' / 'static'
        loader = (root / 'route-loader.js').read_text().split('const routeScripts =', 1)[1]
        routes = loader.split('const chunkFiles', 1)[0]
        for group in re.findall(r'\[([^\]]+)\]', routes):
            for name in re.findall(r"'([\w-]+)'", group):
                self.assertTrue((root / (name + '.js')).is_file(), name)
