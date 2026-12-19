#!/usr/bin/env python3
"""Offline check of the authored plan only. No native runner or product tests."""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PHASE = 'P13_REVISION'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--checksums', action='store_true', help='also verify the original delivery manifest')
args = parser.parse_args()

def check(condition, message):
    if not condition:
        raise SystemExit('FAIL: ' + message)

def read(path):
    target = ROOT / path
    check(target.is_file() and ROOT in target.resolve().parents, 'missing or invalid file '+path)
    return target.read_text(encoding='utf-8')

def load(path):
    item = json.loads(read(path))
    check(item['phase_name'] == PHASE and item['revision'] == '1.2', 'phase in '+path)
    return item

def cases(path, prefix, n):
    found = re.findall(r'^\| ('+prefix+r'\d\d) \|', read(path), re.M)
    check(found == [f'{prefix}{i:02d}' for i in range(1,n+1)], 'scenario inventory '+path)
    return set(found)

tasks = load('workpacks.json')['tasks']
requirements = load('REQUIREMENTS-MATRIX.json')['requirements']
context = load('context-map.json')['tasks']
progress = load('PROGRESS-TEMPLATE.json')
check(progress['active'] is False and not progress['completed'] and progress['p12_closure_sha'] is None
      and progress['next']=='P13.0' and progress['status']=='PLAN_READY_NOT_STARTED','inactive template')
check(len(tasks)==22 and len(requirements)==118, 'inventory')
by_id = {r['id']:r for r in requirements}
check(set(by_id)=={f'Z{i:03}' for i in range(1,119)}, 'requirement IDs')
check(len({by_id[f'Z{i:03}']['description'] for i in range(97,119)})==22, 'distinct experience requirements')
x_cases = cases('CHANNEL-TEST-MATRIX.md','X',14)
d_cases = cases('EXPERIENCE-TESTS.md','D',10)
gates = read('QUALITY-GATES.md').splitlines()
check(len([r for r in gates if r.startswith('| Z-Q')])==22,'gate count')
check('GET /v1/connect/twitter' in read('X-TWITTER.md') and 'X / Twitter | D/C' in read('CAPABILITIES.md'),'X connection')
check('X (Twitter)' in read('CHANNEL-EXPANSION.md') and 'X-TWITTER.md' in read('API-CONTRACT.md'),'X scope')
for path in ['COEXISTENCE','TIKTOK-BUSINESS','GOOGLE-REVIEWS','SMART-FOLLOWUPS','FOLLOWUP-POLICY',
             'FOLLOWUP-UX','FOLLOWUP-ANALYTICS','FOLLOWUP-TEST-MATRIX','evidence/TEMPLATE']:
    check(read(path+'.md').strip(),'empty '+path)
for path in ['README-AR.md','START-AR.txt','START.md','MASTER.md']:
    check(PHASE in read(path) and '118' in read(path), 'entry point '+path)
covered = set()
x_owners = [1,3,4,7,7,8,10,20]
for i,task in enumerate(tasks):
    key = f'P13.{i}'
    gate = f'Z-Q{i+1:02}'
    check(task['id']==key and task['deps']==([f'P13.{i-1}'] if i else []),'dependency '+key)
    check(task['file']==f'workpacks/{key}.md' and task['gates']==[gate], 'file/gate '+key)
    body = read(task['file'])
    check(gate in body and task['title'] in body,'workpack heading '+key)
    check(key in context,'missing context '+key)
    c = context[key]
    refs = set(c['read'])
    check({task['file'],'UX-CONTRACT.md','MOTION-DESIGN.md','EXPERIENCE-TESTS.md'} <= refs,'experience references '+key)
    for ref in refs:
        if not ref.startswith('../P12/'):
            read(ref)
    lines = [r for r in gates if r.startswith(f'| {gate} | {key} |')]
    check(len(lines)==1, 'gate row '+key)
    row = lines[0]
    ux = f'Z{97+i:03}'
    check(ux in task['requirements'] and ux in row and f'## {ux} ' in body,'experience owner '+key)
    parts = re.findall(r'^- \*\*(?:UI|UX|Motion)\*\* — (.+)$',body,re.M)
    check(len(parts)==3 and ' '.join(parts)==by_id[ux]['description'],'experience content '+key)
    d = set(c['experience_cases'])
    x = set(c.get('x_cases',[]))
    check(d and d<=d_cases and x<=x_cases, 'scenario references '+key)
    if i in x_owners:
        check(x and {'X-TWITTER.md','CHANNEL-TEST-MATRIX.md'}<=refs, 'X references '+key)
    for case in d|x:
        check(case in body and case in row, 'missing case '+case+' in '+key)
    if i==20:
        check(d==d_cases and x==x_cases,'integrated coverage')
    for rid in task['requirements']:
        check(rid in by_id and rid not in covered, 'duplicate or unknown '+rid)
        r=by_id[rid]
        check(r['workpack']==key and r['gates']==[gate] and rid in body, 'mapping '+rid)
        check(r['status']=='not_started' and r['evidence']==[], 'unexpected evidence '+rid)
        if 89<=int(rid[1:])<=96:
            check(i==x_owners[int(rid[1:])-89] and r['description'] in body,'X requirement '+rid)
        covered.add(rid)
check(covered==set(by_id) and set(context)=={t['id'] for t in tasks},'complete mapping')
for path in ROOT.rglob('*'):
    if path.is_file() and path.suffix in {'.md','.json','.txt','.py'}:
        check(not re.search(r'(?i)sk_(?:live|test)_[a-z0-9]{20,}',path.read_text(encoding='utf-8')),'possible key '+path.name)
if args.checksums:
    hashes = read('SHA256SUMS.txt').splitlines()
    expected = {line.split('  ',1)[1]:line.split('  ',1)[0] for line in hashes}
    actual = {f.relative_to(ROOT).as_posix():hashlib.sha256(f.read_bytes()).hexdigest()
              for f in ROOT.rglob('*') if f.is_file() and f!=ROOT/'SHA256SUMS.txt' and '__pycache__' not in f.parts}
    check(len(hashes)==len(expected) and expected==actual,'delivery manifest mismatch')
    print('PASS: verified',len(actual),'file checksums.')
print(PHASE)
print('PASS: 22 workpacks, 118 requirements, 22 gates, complete authoring coverage.')
print('PASS: 8 X requirements, 14 X scenarios, 22 UI/UX/Motion requirements, 10 experience scenarios.')
print('PLAN_READY_NOT_STARTED. Native LTEES, application, browser and live tests are outside this package check.')
