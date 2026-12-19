from dataclasses import replace
import json
from pathlib import Path
import unittest

from labbily.channel_capabilities import Scope, Decision, capability_view


class CapabilityTests(unittest.TestCase):
    x = Scope('tenant-a', 'fixture-x', 2, 'dm.reply')
    fixture = json.loads((Path(__file__).parents[1] / 'docs/blueprint/v1.0/P13/evidence/twitter-v1.json').read_text())

    def test_x01_no_payment_or_provider_action(self):
        for _, body, remedy in self.fixture['refusals']:
            result = Decision(self.x, body.get('code') or body['reason'], 123)
            for lang in ('ar', 'en'):
                admin = capability_view(self.x, result, lang=lang, manage=True, billing=True)
                employee = capability_view(self.x, result, lang=lang)
                self.assertEqual((admin['action'], employee['action']), (remedy, 'ask'))
                self.assertFalse(admin['enabled'] or employee['enabled'])
                self.assertEqual(employee['verified_at'], 123)

    def test_x02_late_callback_and_replay_never_enable(self):
        for change in [dict(tenant='tenant-b'), dict(revision=1), dict(account='other'), dict(operation='public.reply')]:
            late = Decision(replace(self.x, **change), 'eligible', 456)
            self.assertEqual(capability_view(self.x, late, lang='en'),
                             capability_view(self.x, None, lang='en'))
        for reason, remedy in [('oauth_denied','restart'), ('invalid_session','restart'), ('expired','reconnect')]:
            result = capability_view(self.x, Decision(self.x, reason), lang='ar', manage=True)
            self.assertEqual((result['enabled'],result['action']), (False,remedy))

    def test_scoped_snapshot_is_stable(self):
        for lang, labels in [('ar', ['جارٍ التحقق','متاح','السجل غير مكتمل','إذن مطلوب','لم تُؤكّد الأهلية']),
                             ('en', ['Checking access','Available','Partial history','Permission required','Eligibility unverified'])]:
            reasons = ['loading','eligible','partial_history','missing_grant','unverified']
            for key, label in zip(reasons, labels):
                result = Decision(self.x, key, 123)
                view = capability_view(self.x, result, lang=lang)
                self.assertEqual((view['reason'],view['label'],view['enabled']), (key,label,key=='eligible'))
                self.assertEqual(view, capability_view(self.x, result, lang=lang))
                self.assertTrue(view['icon'] and view['next'])
            for key in ['eligible', 'untrusted text']:
                view = capability_view(self.x, Decision(self.x,key), lang=lang)
                self.assertEqual(view['reason'], 'unverified')
                self.assertFalse(view['enabled'])
