"""CH-14: Meta Cloud API error codes mapped to actionable categories.

The mapping follows the reference error list in the blueprint (S1). Provider meanings change,
so the table is a reference to verify against current Meta documentation before release; an
unknown code is never treated as success and is never retried blindly.
"""

# code -> (category, transient, hint key)
CODES = {
    131051: ('unsupported_message_type', False, 'meta_hint_unsupported_type'),
    131060: ('unsupported_message_type', False, 'meta_hint_unsupported_type'),
    131026: ('recipient_unreachable', False, 'meta_hint_recipient_unreachable'),
    131031: ('account_restricted', False, 'meta_hint_account_restricted'),
    131042: ('payment_issue', False, 'meta_hint_payment_issue'),
    131049: ('marketing_limit', False, 'meta_hint_marketing_limit'),
    130472: ('recipient_experiment', False, 'meta_hint_recipient_experiment'),
    131047: ('reply_window_closed', False, 'meta_hint_window_closed'),
    132000: ('template_parameters', False, 'meta_hint_template_parameters'),
    132001: ('template_missing', False, 'meta_hint_template_missing'),
    131056: ('pair_rate_limit', True, 'meta_hint_slow_down'),
    130429: ('throughput_limit', True, 'meta_hint_slow_down'),
    131048: ('spam_rate_limit', False, 'meta_hint_spam_limit'),
}


def classify(payload):
    """Return (category, transient, code) from a Graph error response body."""
    error = (payload or {}).get('error') if isinstance(payload, dict) else None
    if not isinstance(error, dict):
        return 'provider_rejected', False, None
    try:
        code = int(error.get('code'))
    except (TypeError, ValueError):
        return 'provider_rejected', False, None
    category, transient, _ = CODES.get(code, ('provider_rejected', False, ''))
    return category, transient, code
