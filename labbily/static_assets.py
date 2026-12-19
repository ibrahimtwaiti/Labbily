"""Build browser asset URLs once per deployed package and serve their exact bytes."""
import hashlib
import html
import json
import re
from pathlib import Path

from starlette.responses import RedirectResponse
from starlette.staticfiles import StaticFiles


class ApplicationAssets(StaticFiles):
    def __init__(self, directory: Path):
        super().__init__(directory=directory)
        self.versioned = {}
        self.original = {}
        chunks = {}
        for path in sorted(directory.rglob('*')):
            if path.suffix not in {'.js', '.css', '.svg', '.woff2'}:
                continue
            relative = path.relative_to(directory)
            digest = hashlib.sha256(path.read_bytes()).hexdigest()[:20]
            alias = relative.with_name(f'{path.stem}.{digest}{path.suffix}').as_posix()
            name = relative.as_posix()
            self.original[alias] = name
            self.versioned[name] = '/static/' + alias
            if path.suffix == '.js' and path.parent == directory:
                chunks[path.stem] = self.versioned[name]

        template = (directory / 'index.html').read_text(encoding='utf-8')
        template = template.replace('data-assets="{}"', 'data-report-href="/static/analytics.css" data-assets="' + html.escape(
            json.dumps(chunks, separators=(',', ':')), quote=True) + '"')
        self.template = re.sub(
            r'((?:src|href)=")/static/([^"?]+)"',
            lambda match: match[1] + self.versioned[match[2]] + '"',
            template,
        )
        english = '<script src="' + self.versioned['en.js'] + '" defer></script>'
        self.arabic_template = self.template.replace(english, '')

    async def get_response(self, path, scope):
        if path == 'index.html':
            return RedirectResponse('/', status_code=307, headers={'Cache-Control': 'no-store'})
        versioned = path in self.original
        response = await super().get_response(self.original.get(path, path), scope)
        if response.status_code in {200, 206, 304}:
            response.headers['Cache-Control'] = ('public, max-age=31536000, immutable'
                                                  if versioned else 'public, no-cache')
        return response
