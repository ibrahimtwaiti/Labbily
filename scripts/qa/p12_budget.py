"""Matched local browser runs. Retain failures and never overwrite prior measurement batches."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def measure(label):
    if not re.fullmatch(r'[a-z0-9-]+', label) or os.getenv('LABBILY_LOCAL_ONLY') != '1':
        raise ValueError('Expected local-only mode and a unique run label')
    target = Path('qa-reports/p12') / label
    target.mkdir(parents=True)
    env = dict(os.environ, PYTHONPATH='.', LH_RUNS='3')
    summaries = []
    for name, cmd in [
        ('resources', 'node scripts/qa/p12_resources.cjs'),
        ('inventory', 'python -m scripts.qa.p12_inventory'),
        ('profile', 'node tools/ai-engineering/request_profile_drive.cjs home inbox contacts tasks reports settings'),
        ('latency', 'node tools/ai-engineering/route_latency.cjs --rounds 20')
    ]:
        with (target / (name + '.json')).open('x') as out:
            subprocess.run(cmd.split(), stdout=out, check=True, env=env)
    for i in [1, 2]:
        batch = f'{label}-{i}'
        result = Path('qa-reports/lighthouse') / (batch + '.json')
        if result.exists():
            raise FileExistsError(result)
        subprocess.run(['node', 'scripts/qa/lighthouse.mjs', batch, 'home', 'reports'], env=env, check=True)
        data = json.loads(result.read_text())
        if data['runs'] != 3 or [r['screen'] for r in data['results']] != ['home', 'reports']:
            raise ValueError('Incomplete batch')
        summaries.extend(data['results'])
    for row in summaries:
        if not (row['lcp_ms'] <= 2500 and row['tbt_ms'] <= 200 and row['cls'] <= .1):
            raise ValueError(row)
    assets = json.loads((target / 'resources.json').read_text())
    if len(assets) != 8 or not all(r['js'] and r['css'] for r in assets):
        raise ValueError('Incomplete resource samples')
    print('Matched browser budgets passed', label)


if __name__ == '__main__':
    measure(sys.argv[1])
