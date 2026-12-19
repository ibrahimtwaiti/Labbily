import json
from pathlib import Path
p=Path(__file__).resolve().parent
load=lambda f:json.loads((p/f).read_text(encoding='utf-8'))
tasks=load('workpacks.json')['tasks']; reqs=load('REQUIREMENTS-MATRIX.json')['requirements']; ctx=load('context-map.json')['tasks']
byid={r['id']:r for r in reqs}; assert len(byid)==len(reqs)==53
seen=set();covered=set()
for t in tasks:
    i=t['id'];assert i not in seen and set(t['deps'])<=seen
    assert (p/t['file']).is_file() and t['gates']
    for r in t['requirements']:
        assert r not in covered and byid[r]['workpack']==i
        assert set(byid[r]['gates'])<=set(t['gates']), (r,byid[r]['gates'],t['gates'])
        covered.add(r)
    for f in ctx[i]['read']:assert (p/f).is_file(),f
    seen.add(i)
assert len(seen)==13 and set(ctx)==seen and covered==set(byid)
assert all(r['status']=='not_started' and not r['evidence'] for r in reqs)
assert not load('PROGRESS-TEMPLATE.json')['checkpoints']
assert len(list((p/'reports').glob('*.md')))==6
print('PASS: 13 ordered workpacks, 53 mapped requirements, 6 report specs, 8 QA gate groups; all context paths and gate mappings valid. No product tests executed.')

gate_text=(p/'QA-GATES.md').read_text(encoding='utf-8')
assert all(f'Q{i:02d}:' in gate_text for i in range(1,9))
assert all('Q08' in byid[f'R{i}']['gates'] for i in range(36,54) if i!=37)
assert (p/'reference/OWNER-NOTES-AR.md').is_file()
assert (p/'reference/PARITY-EVIDENCE.md').is_file()
assert load('PROGRESS-TEMPLATE.json')['revision']==3
