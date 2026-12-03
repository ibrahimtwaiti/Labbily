#!/usr/bin/env python3
"""Deterministic package checks; this does not test the Labbily application."""
from pathlib import Path
import json, re
root = Path(__file__).resolve().parents[1]
features = []
for f in sorted((root / 'specs').glob('*.md')):
    for m in re.finditer(r'^\| ((?:WS|IN|CRM|CH|AI|AU|CA|RP|BL|SU)-\d+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|', f.read_text(encoding='utf-8'), re.M):
        features.append({'id':m[1], 'title':m[2].strip(), 'spec':str(f.relative_to(root)), 'behavior':m[3].strip(), 'acceptance':m[4].strip(), 'status':'Not verified — blueprint only'})
ids = {x['id'] for x in features}
assert len(ids) == len(features) == 99, 'feature catalog mismatch'
nodes = json.loads((root/'contracts/node-registry.json').read_text())['nodes']
assert len(nodes)==61 and len({n['id'] for n in nodes})==61 and len({n['type'] for n in nodes})==61
for n in nodes:
    assert set(n['config_schema']['required']) <= set(n['config_schema']['properties'])
    assert n['inputs'] and n['outputs'] and n['errors'] and n['acceptance']
api=json.loads((root/'contracts/api-catalog.json').read_text())['operations']
assert len({(n['method'],n['logical_path']) for n in api}) == len(api)
assert all(n['feature_id'] in ids for n in api)
events=json.loads((root/'contracts/events.json').read_text())
assert len(set(events['reference_public_events']))==17
assert len({e['type'] for e in events['internal_events']})==31
s=json.loads((root/'reference/evidence-summary.json').read_text())
assert s['help_articles_indexed']==70 and s['help_pdf_pages']==274 and s['public_api']=={'operations':42,'paths':28,'schemas':45}
assert all(x['traceEvents_key_present'] for x in s['trace_files'])
(root/'contracts/feature-catalog.json').write_text(json.dumps({'version':'1.0','status':'proposed','features':features},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'PASS package consistency: {len(features)} feature groups; {len(nodes)} nodes; {len(api)} proposed routes; {len(events["internal_events"])} internal events; 17 reference events; 70 articles. No repository tests performed.')
