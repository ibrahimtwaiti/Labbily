---
name: labbily-widget-engineering
description: Labbily WhatsApp website widget builder and site tools (widget config, interactive live preview, embeddable async script with Shadow DOM, allowed domains, visitor phone validation E.164, multilingual messages, theme, page attribution, privacy-safe analytics, CRM dedup, rate limiting). Use whenever the WhatsApp button/widget, its embed script, public widget endpoints or its analytics change. Not for Webchat.
---
# Labbily widget engineering
Reference implementation for public embeds: `labbily/webchat.py` and `labbily/static/webchat.js` (Shadow DOM, domain checks, rate limits). Reuse the patterns, keep the WhatsApp widget separate (own tables, endpoints and script).
- Preview and live widget render from the same function so they cannot drift; preview never posts events or contacts.
- Public endpoints: look the widget up by an unguessable public key, enforce active flag and allowed origins, rate-limit per IP+widget, accept no tenant id from the client, return minimal data, no secrets in the script.
- Visitor phone is required and validated as E.164 before the wa.me link opens; it is not verified and not marketing consent.
- `{{page_link}}`: strip query/fragment keys that look like sessions, tokens, emails or UTM-free secrets; URL-encode the whole message.
- Analytics: count impressions, opens, clicks, phone completions, WhatsApp redirects, contacts created. A redirect is not a sent message or a conversion. Aggregate per day; no polling.
- CRM: dedupe on normalized phone within the tenant; record source widget and page.
Security review via `labbily-saas-security` before commit.
