"""Presentation of server decisions. Never grant a permission from the view."""
from dataclasses import dataclass

# State, remedy and copy. Unknown codes never carry provider text to the client.
_REASONS = {
    'eligible': ('allowed', 'continue', 'متاح', 'Available'),
    'partial_history': ('limited', 'review', 'السجل غير مكتمل', 'Partial history'),
    'missing_grant': ('denied', 'authorize', 'إذن مطلوب', 'Permission required'),
    'oauth_denied': ('denied', 'restart', 'رُفض التفويض', 'Consent declined'),
    'expired': ('denied', 'reconnect', 'انتهت صلاحية الاتصال', 'Connection expired'),
    'invalid_session': ('denied', 'restart', 'جلسة غير صالحة', 'Invalid session'),
    'twitter_passthrough': ('denied', 'billing', 'مراجعة الفوترة مطلوبة', 'Billing review required'),
    'insufficient_balance': ('denied', 'balance', 'الرصيد غير كافٍ', 'Insufficient balance'),
    'usage_limit_reached': ('denied', 'limit', 'بلغت حد الاستخدام', 'Usage limit reached'),
    'forbidden': ('denied', 'ask', 'لا تملك الصلاحية', 'Access denied'),
    'loading': ('unknown', 'wait', 'جارٍ التحقق', 'Checking access'),
    'unverified': ('unknown', 'verify', 'لم تُؤكّد الأهلية', 'Eligibility unverified'),
}
_ICONS = {'allowed': 'check', 'limited': 'help-center', 'denied': 'privacy-lock', 'unknown': 'clock'}
_ACTIONS = {
    'continue': ('متابعة', 'Continue'), 'review': ('عرض القيود', 'Review limits'),
    'authorize': ('مراجعة الأذونات', 'Review permissions'), 'restart': ('بدء جلسة جديدة', 'Start a new session'),
    'reconnect': ('إعادة الربط', 'Reconnect'), 'billing': ('مراجعة الفوترة', 'Review billing'),
    'balance': ('مراجعة الرصيد', 'Review balance'), 'limit': ('مراجعة الحد', 'Review limit'),
    'ask': ('تواصل مع المسؤول', 'Contact an administrator'), 'wait': ('انتظر نتيجة التحقق', 'Wait for verification'),
    'verify': ('إعادة التحقق', 'Check again'),
}


@dataclass(frozen=True)
class Scope:
    tenant: str
    account: str
    revision: int
    operation: str


@dataclass(frozen=True)
class Decision:
    scope: Scope
    reason: str
    verified_at: int | None = None


def capability_view(scope, decision, *, lang, manage=False, billing=False):
    """Publish only the current scope. A late result cannot enable a different account."""
    current = decision if decision and decision.scope == scope else None
    key = current.reason if current else 'loading'
    if key not in _REASONS or (key == 'eligible' and not current.verified_at):
        key = 'unverified'
    state, action, ar, en = _REASONS[key]
    if ((action in {'billing', 'balance', 'limit'} and not billing)
            or (action in {'authorize', 'restart', 'reconnect', 'verify'} and not manage)):
        action = 'ask'
    return dict(state=state, reason=key, label=ar if lang == 'ar' else en,
                icon=_ICONS[state], action=action, next=_ACTIONS[action][lang != 'ar'],
                enabled=state == 'allowed', verified_at=current.verified_at if current else None)
