"""Synthetic demo workspace for the owner's staging preview. Never run against production.

Writes through the application's own API (validation, tenancy, audit) on a LOCAL PostgreSQL database that has already
been migrated; the resulting data is replayed on the isolated staging database by an operator. Every person, number,
email and message is invented: emails use the reserved example.test domain and phone numbers the +96650000xxxx range
used by the test fixtures. No provider is called (there are no channel tokens) and no message leaves the system.

Usage (local only):
    DATABASE_URL=postgresql://...@127.0.0.1/... LABBILY_DEMO_PASSWORD=... python scripts/seed_staging_demo.py
The script expects the baseline written before the 022-031 upgrade rehearsal: tenant demo-oasis with
admin@demo.example.test, sales@demo.example.test and a verified demo WhatsApp account (phone number id 900000000001).
"""
import os
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlparse

if urlparse(os.environ.get('DATABASE_URL', '')).hostname not in ('127.0.0.1', 'localhost'):
    sys.exit('seed_staging_demo: DATABASE_URL must be a local PostgreSQL database')
if os.getenv('VERCEL_ENV') or os.getenv('LABBILY_ENV') in ('staging', 'production'):
    sys.exit('seed_staging_demo: refuses to run inside a hosted environment')
PASSWORD = os.environ['LABBILY_DEMO_PASSWORD']
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.update(LABBILY_ENV='development', LABBILY_ORIGIN='http://127.0.0.1:8000')

from fastapi.testclient import TestClient  # noqa: E402
from labbily.db import transaction, now, one  # noqa: E402
from labbily.security import hash_password  # noqa: E402
from labbily.identity import create_account  # noqa: E402
import labbily.main  # noqa: E402
from labbily import service  # noqa: E402

TENANT, NUMBER_ID = 'demo-oasis', '900000000001'
DAY = 86400


def client_for(email):
    client = TestClient(labbily.main.app)
    client.headers['Origin'] = 'http://127.0.0.1:8000'
    r = client.post('/api/auth/login', json={'email': email, 'password': PASSWORD})
    assert r.status_code == 200, (email, r.text)
    client.headers['X-CSRF-Token'] = client.get('/api/me').json()['csrf']
    return client


def ok(response, *expected):
    assert response.status_code in (expected or (200, 201)), (response.request.method, response.request.url.path, response.status_code, response.text[:400])
    return response.json() if response.content else None


def inbound(sender, name, text, when, mid):
    service.persist_events('whatsapp', {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': {
        'metadata': {'phone_number_id': NUMBER_ID}, 'contacts': [{'wa_id': sender, 'profile': {'name': name}}],
        'messages': [{'id': mid, 'from': sender, 'timestamp': str(int(when)), 'type': 'text', 'text': {'body': text}}]}}]}]})


# More team members (the baseline has the owner and one sales agent).
with transaction() as db:
    hashed = hash_password(PASSWORD)
    for ident, address, name, role in [
            ('demo-supervisor', 'supervisor@demo.example.test', 'Layla Hassan', 'supervisor'),
            ('demo-sales-2', 'sales2@demo.example.test', 'خالد الزهراني', 'sales'),
            ('demo-marketing', 'marketing@demo.example.test', 'Maya Collins', 'marketing')]:
        if not one(db, 'SELECT id FROM users WHERE id=?', (ident,)):
            create_account(db, ident, TENANT, address, name, hashed, role, now())

# Conversations: customers write in over the last few days (Arabic and English).
people = [
    ('966500000101', 'نورة العتيبي', ['السلام عليكم، هل الطلب متوفر للتوصيل اليوم؟', 'وهل يمكن الدفع عند الاستلام؟']),
    ('966500000102', 'Daniel Brooks', ['Hi, I would like to book a fitting appointment this week.', 'Thursday afternoon works best for me.']),
    ('966500000103', 'فهد القحطاني', ['كم سعر الباقة الشهرية؟']),
    ('966500000105', 'Amira Saleh', ['My order #A-1043 arrived with the wrong size. Can I exchange it?']),
    ('966500000106', 'عبدالله الدوسري', ['أرغب في عرض سعر لطلب جملة لمتجري', 'الكمية التقريبية 200 قطعة']),
    ('966500000107', 'Sophie Martin', ['Do you ship to Dammam?']),
    ('966500000108', 'هيا الحربي', ['شكرًا لكم، وصل الطلب بحالة ممتازة 🌟']),
    ('966500000109', 'Yusuf Kareem', ['Is the store open during the weekend?']),
    ('966500000110', 'منيرة السبيعي', ['أحتاج تغيير عنوان التوصيل لطلبي الأخير']),
    ('966500000111', 'Lucas Ferreira', ['Can I get an invoice with my company VAT number?']),
]
start = time.time() - 4 * DAY
for i, (sender, name, lines) in enumerate(people):
    for j, text in enumerate(lines):
        inbound(sender, name, text, start + i * 7 * 3600 + j * 240, f'demo-in-{i}-{j}')
while service.process_event():
    pass

admin = client_for('admin@demo.example.test')

# Workspace setup: tags, saved replies, a website chat widget.
for name, color in [('VIP', 'amber'), ('Lead', 'blue'), ('Wholesale', 'green'), ('Complaint', 'red')]:
    ok(admin.post('/api/v2/workspace/tags', json={'name': name, 'color': color}), 200, 201, 409)
for title, body in [('ترحيب', 'أهلًا بك في متجر الواحة! كيف نقدر نخدمك اليوم؟'),
                    ('Shipping times', 'Orders inside Riyadh arrive in 1-2 days; other cities in 2-4 days.'),
                    ('سياسة الاستبدال', 'يمكن الاستبدال خلال 14 يومًا مع الفاتورة والتغليف الأصلي.'),
                    ('Opening hours', 'We are open Saturday to Thursday, 10 am to 10 pm.')]:
    ok(admin.post('/api/v2/replies', json={'title': title, 'body': body}))
ok(admin.post('/api/v2/webchat-widgets', json={'name': 'Website chat (demo)', 'origins': ['https://demo.example.test'],
                                               'greeting': 'Hi! Ask us anything about your order.', 'color': '#2948c7'}), 200, 201, 422)

# Contacts: the CRM directory, with stages, tags and email.
contacts = [
    ('Amira Saleh', '+966500000105', 'Complaint'), ('عبدالله الدوسري', '+966500000106', 'Wholesale,Lead'),
    ('Sophie Martin', '+966500000107', 'Lead'), ('هيا الحربي', '+966500000108', 'VIP'),
    ('Yusuf Kareem', '+966500000109', ''), ('منيرة السبيعي', '+966500000110', ''),
    ('Lucas Ferreira', '+966500000111', 'Wholesale'), ('فهد القحطاني', '+966500000103', 'Lead'),
    ('Hannah Lee', '+966500000112', ''), ('ماجد العنزي', '+966500000113', 'VIP'),
    ('Priya Nair', '+966500000114', 'Lead'), ('لمى الغامدي', '+966500000115', ''),
    ('Ethan Walker', '+966500000116', ''), ('سلطان المطيري', '+966500000117', 'Wholesale'),
    ('Chloe Dubois', '+966500000118', 'Lead'), ('جواهر الشمري', '+966500000119', 'VIP'),
]
for name, phone, tags in contacts:
    ok(admin.post('/api/contacts', json={'name': name, 'phone': phone, 'tags': tags}), 201, 409, 422)
directory = {c['phone']: c for c in ok(admin.get('/api/v2/crm/contacts', params={'limit': 100}))['items']}
stage_for = ['customer', 'interested', 'payment', 'new', 'uninterested']
for n, (phone, contact) in enumerate(sorted(directory.items())):
    profile = {'stage': stage_for[n % len(stage_for)], 'revision': contact.get('revision', 0),
               'email': f'customer{n + 1}@demo.example.test', 'tags': contact.get('tags') or ''}
    ok(admin.put(f"/api/v2/crm/contacts/{contact['id']}", json=profile))
for phone, text in [('+966500000106', 'طلب عرض سعر جملة 200 قطعة؛ أرسلنا الكتالوج.'),
                    ('+966500000105', 'Exchange approved, courier pickup booked for Sunday.')]:
    if phone in directory:
        ok(admin.post(f"/api/v2/crm/contacts/{directory[phone]['id']}/notes", json={'body': text}))

# Link each conversation to its contact, assign, add a team note; resolve one.
tickets = ok(admin.get('/api/v2/tickets'))
team = {u['email']: u['id'] for u in ok(admin.get('/api/team'))}
owners = [team.get('sales@demo.example.test'), team.get('sales2@demo.example.test'), team.get('admin@demo.example.test')]
for n, ticket in enumerate(tickets):
    detail = ok(admin.get('/api/v2/tickets/' + ticket['id']))
    phone = '+' + (detail.get('identity', {}).get('external_id') or detail.get('identity', {}).get('provider_user_id') or '').lstrip('+')
    if phone in directory and not detail.get('contact'):
        ok(admin.post(f"/api/v2/identities/{detail['identity_id']}/crm", json={'customer_id': directory[phone]['id'], 'evidence': 'Synthetic demo: number matches the contact record'}))
    owner = owners[n % len(owners)]
    if owner:
        version = ok(admin.get('/api/v2/tickets/' + ticket['id']))['version']
        ok(admin.post('/api/v2/inbox-actions', json={'action': 'assign', 'assignee_id': owner, 'tickets': [{'id': ticket['id'], 'version': version}]}))
    if n % 3 == 0:
        version = ok(admin.get('/api/v2/tickets/' + ticket['id']))['version']
        ok(admin.post(f"/api/v2/tickets/{ticket['id']}/messages", json={'body': 'Demo note: check stock before confirming.', 'direction': 'note', 'version': version},
                      headers={'Idempotency-Key': str(uuid.uuid4())}))

# Tasks on the calendar.
for n, (title, days, priority) in enumerate([('Call back about the wholesale quote', 1, 'high'), ('Confirm Thursday fitting', 2, 'normal'),
                                              ('Send exchange courier details', 0, 'high'), ('Weekly VIP check-in', 5, 'low'),
                                              ('Prepare Ramadan offer list', 9, 'normal')]):
    due = time.strftime('%Y-%m-%dT10:00:00+03:00', time.gmtime(time.time() + days * DAY))
    ok(admin.post('/api/tasks', json={'title': title, 'owner_id': owners[n % len(owners)] or 'demo-admin', 'due_at': due, 'priority': priority}), 200, 201)

# Growth: a segment and two draft campaigns (no approved template, so nothing can be launched or sent).
segment = ok(admin.post('/api/v2/crm/segments', json={'name': 'VIP customers', 'filters': {'q': ''}}))
for name, body in [('Ramadan offer (draft)', 'Ramadan Kareem! 15% off for our VIP customers this week.'),
                   ('Restock alert (draft)', 'Good news: your favourite items are back in stock.')]:
    ok(admin.post('/api/v2/campaigns', json={'name': name, 'channel': 'whatsapp', 'segment_id': segment['id'], 'body': body}))

# Automation: graph workflows from the built-in templates (drafts).
for name, template in [('Welcome new conversations', 'welcome'), ('Round-robin assignment', 'round_robin'),
                       ('Follow up after 24 hours', 'follow_up'), ('Lead routing', 'lead_routing'), ('Booking handoff', 'booking_handoff')]:
    ok(admin.post('/api/v2/workflow-imports', json={'name': name, 'template': template}))

# AI agent: a draft receptionist with answers the test chat can use (no model provider is configured).
ok(admin.post('/api/v2/agents', json={'name': 'Store receptionist', 'sources': [
    {'title': 'Opening hours', 'answer': 'We are open Saturday to Thursday, 10 am to 10 pm.'},
    {'title': 'ساعات العمل', 'answer': 'نعمل من السبت إلى الخميس، من العاشرة صباحًا حتى العاشرة مساءً.'},
    {'title': 'Delivery', 'answer': 'Riyadh 1-2 days, other cities 2-4 days. Free delivery above 300 SAR.'}], 'tools': ['followup']}))

# Help desk: one support ticket to the provider.
ok(admin.post('/api/v2/support/tickets', json={'kind': 'improvement', 'subject': 'How do I connect Instagram?',
                                               'body': 'Demo ticket: we want to add our Instagram account next month.'}))
linked = sum(1 for t in ok(admin.get('/api/v2/tickets')) if ok(admin.get('/api/v2/tickets/' + t['id'])).get('contact'))
print('demo workspace ready:', len(tickets), 'conversations,', linked, 'linked to contacts,', len(directory), 'contacts')
