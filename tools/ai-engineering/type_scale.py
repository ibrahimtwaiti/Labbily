#!/usr/bin/env python3
"""Fold literal px font sizes and control heights in the workspace stylesheets onto the P10.2 tokens.

Font sizes go to the type scale (--fs-*); 38-40px heights of interactive controls go to
--control-default (36px on fine pointers, 44px on touch). Rules whose selector touches a public
or marketing surface are left alone, display numbers of 24px and above stay literal, and
avatars, icon tiles and calendar days keep their sizes. `--check` reports what would change and exits 1
when any literal size on the scale's range remains (the gate keeps the scale from drifting).
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / 'labbily' / 'static'
FILES = ['workspace-controls.css', 'workspace.css', 'studio.css', 'service.css']
PUBLIC = re.compile(r'public|marketing|hero|brand-|landing|pricing|footer|faq|\.site-|language-link')
STEPS = [(11.5, '--fs-2xs'), (12.75, '--fs-xs'), (13.75, '--fs-sm'), (14.75, '--fs-md'),
         (15.75, '--fs-lg'), (18.5, '--fs-xl'), (21.5, '--fs-2xl'), (24, '--fs-3xl')]
RULE = re.compile(r'([^{}]+)\{([^{}]*)\}')
SIZE = re.compile(r'(font-size:\s*)(\d+(?:\.\d+)?)px')
HEIGHT = re.compile(r'((?:min-)?(?:height|block-size):\s*)(?:38|40)px')
VISUAL = re.compile(r'avatar|icon|v3-day|showcase')
SHORT = re.compile(r'(font:\s*(?:[\w-]+\s+)*?)(\d+(?:\.\d+)?)px(?=\s*(?:/|\s))')


def token(px):
    for limit, name in STEPS:
        if px < limit:
            return f'var({name})'
    return None


def fold(text):
    changes = []

    def body(match):
        selector, declarations = match.group(1), match.group(2)
        if PUBLIC.search(selector.replace(':not(:has(.public-site))', '')) or selector.strip().startswith('@'):
            return match.group(0)

        def swap(m):
            value = token(float(m.group(2)))
            if value is None:
                return m.group(0)
            changes.append(m.group(2))
            return m.group(1) + value
        declarations = SHORT.sub(swap, SIZE.sub(swap, declarations))
        if not VISUAL.search(selector):
            def height(m):
                changes.append('h')
                return m.group(1) + 'var(--control-default)'
            declarations = HEIGHT.sub(height, declarations)
        return selector + '{' + declarations + '}'
    return RULE.sub(body, text), changes


def main(check):
    remaining = 0
    for name in FILES:
        path = ROOT / name
        text, changes = fold(path.read_text(encoding='utf-8'))
        remaining += len(changes)
        print(f'{name}: {len(changes)} literal sizes and heights' + (' to fold' if check else ' folded'))
        if not check and changes:
            path.write_text(text, encoding='utf-8')
    return 1 if check and remaining else 0


if __name__ == '__main__':
    sys.exit(main('--check' in sys.argv))
