"""Freeze Z-Q21 with the repository selectors plus all mandatory local suites.

Generate P12 baselines from f244ae8 with the candidate visual spec before use.
Run from the project root with LABBILY_LOCAL_ONLY=1, a disposable local PG server
and the three browsers of the locked Playwright release. No downloads here.
"""
import json
import os
import shlex
from pathlib import Path
import subprocess
import sys

LTEES=[sys.executable,'tools/ai-engineering/ltees.py']
PHASE=Path('docs/blueprint/v1.0/P13')
ENGINES=('chromium-desktop','firefox-tablet','webkit-mobile')
JOURNEYS='p13-connect p13-delay p13-tiktok p13-eligibility p13-social p13-handoff p13-usage p13-operator'


def chromium_covered(selected):
    """Only reuse LTEES shards when they cover the complete browser directory."""
    commands=next((s['commands'] for s in selected if s['name']=='browser'),[])
    if not commands:
        return False
    specs={p.name for p in Path('tests/browser').rglob('*.spec.cjs')}
    for i,command in enumerate(commands,1):
        args=shlex.split(command)
        if args[:4]!=['npx','playwright','test','--project=chromium-desktop']:
            return False
        filters=args[4:]
        if len(commands)>1:
            if not filters or filters.pop()!=f'--shard={i}/{len(commands)}':
                return False
        if not specs.issubset(filters) or any(f.startswith('-') for f in filters):
            return False
    return True


def freeze():
    if os.getenv('LABBILY_LOCAL_ONLY')!='1' or os.getenv('VERCEL_ENV') or not __debug__:
        raise SystemExit('Local verification only')
    records=json.loads((PHASE/'progress.json').read_text())['completed']
    for i in range(20):
        task='P13.'+str(i)
        evidence=(PHASE/'evidence'/(task+'.md')).read_text()
        if not records[task]['verified_reports'] or records[task]['sha'] not in evidence:
            raise SystemExit('Check evidence for '+task)
    if len(list(Path('tests/visual/__screenshots__').glob('*/*.png')))!=192:
        raise SystemExit('Expected 192 P12 snapshots')
    base=records['P13.19']['sha']
    args=['candidate','--base',base]
    selected=json.loads(subprocess.check_output([*LTEES,'select','--closure','--base',base]))['suites']
    def add(label,command):
        if not any(command in suite['commands'] for suite in selected):
            args.extend(['--add',label+'::'+command])
    add('python-full','python -m unittest discover -s tests')
    add('node-full','node --test tests/test_*.cjs')
    add('i18n','node scripts/i18n/check.cjs')
    add('check','npm run check')
    add('postgres','PYTHONPATH=.:tests python -m scripts.qa.p13_postgres')
    for case in ('phone','tiktok','review'):
        add('pg-'+case,'python -m scripts.p13_'+case+'_race')
    for case in ('channel','followup'):
        add('load-'+case,'python -m scripts.p13_'+case+'_load')
    for project in ENGINES:
        engine=project.split('-')[0]
        # Missing binaries fail the gate without recording hundreds of fictitious browser failures.
        probe="const fs=require('node:fs'); const path="+("process.env.PW_CHROMIUM_PATH||" if engine=='chromium' else '')
        probe+=f"require('playwright').{engine}.executablePath(); if(!fs.existsSync(path))throw Error('Missing '+path)"
        command='node -e "'+probe+'"'
        add(engine+'-installed',command)
        if subprocess.run(['node','-e',probe],capture_output=True).returncode:
            raise SystemExit(f'Install {project} before freezing the gate')
        # File-based shards keep every original test and Playwright's original per-test deadlines.
        if engine!='chromium' or not chromium_covered(selected):
            for shard in range(1,7):
                add(engine+str(shard),f'npx playwright test --project={project} --shard={shard}/6')
        motion=f'P13_MATRIX=1 npx playwright test --project={project} {JOURNEYS} -g "D0[1-9] |D10 "'
        if engine=='webkit':
            # Full-density mobile emulation also exercises the 1440px journeys.
            for shard in (1,2):
                add(f'{engine}-motion{shard}',f'{motion} --shard={shard}/2')
        else:
            add(engine+'-motion',motion)
    add('a11y','npm run qa:a11y')
    add('visual','npm run qa:visual -- --update-snapshots=none')
    subprocess.run([*LTEES,*args],check=True)


if __name__=='__main__':
    freeze()
