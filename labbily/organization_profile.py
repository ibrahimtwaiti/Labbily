"""UX reset pilot: the organization profile (Settings > Organization > General).

One source for the options the form offers and the API accepts. Country names are not stored: the browser shows
them in the reader's language from the ISO 3166 code (Intl.DisplayNames). Dial codes come from the ITU E.164
assignments; countries that share a plan (+1, +7, +44 ...) keep the shared code.
"""
from urllib.parse import urlsplit

INDUSTRIES = ('retail', 'store', 'food', 'health', 'beauty', 'education', 'property', 'travel', 'automotive',
              'finance', 'technology', 'logistics', 'professional', 'nonprofit', 'government', 'other')
TEAM_SIZES = ('1', '2-10', '11-50', '51+')

_DIAL = """AE971 AF93 AL355 AM374 AO244 AR54 AT43 AU61 AZ994 BA387 BD880 BE32 BF226 BG359 BH973 BI257 BJ229 BN673
BO591 BR55 BT975 BW267 BY375 BZ501 CA1 CD243 CF236 CG242 CH41 CI225 CL56 CM237 CN86 CO57 CR506 CU53 CV238 CY357
CZ420 DE49 DJ253 DK45 DO1 DZ213 EC593 EE372 EG20 ER291 ES34 ET251 FI358 FJ679 FR33 GA241 GB44 GE995 GH233 GM220
GN224 GQ240 GR30 GT502 GW245 GY592 HK852 HN504 HR385 HT509 HU36 ID62 IE353 IL972 IN91 IQ964 IR98 IS354 IT39 JM1
JO962 JP81 KE254 KG996 KH855 KM269 KR82 KW965 KZ7 LA856 LB961 LK94 LR231 LS266 LT370 LU352 LV371 LY218 MA212 MC377
MD373 ME382 MG261 MK389 ML223 MM95 MN976 MO853 MR222 MT356 MU230 MV960 MW265 MX52 MY60 MZ258 NA264 NE227 NG234
NI505 NL31 NO47 NP977 NZ64 OM968 PA507 PE51 PG675 PH63 PK92 PL48 PS970 PT351 PY595 QA974 RO40 RS381 RU7 RW250 SA966
SC248 SD249 SE46 SG65 SI386 SK421 SL232 SN221 SO252 SR597 SS211 SV503 SY963 SZ268 TD235 TG228 TH66 TJ992 TL670
TM993 TN216 TR90 TT1 TW886 TZ255 UA380 UG256 US1 UY598 UZ998 VE58 VN84 YE967 ZA27 ZM260 ZW263"""
COUNTRIES = {entry[:2]: entry[2:] for entry in _DIAL.split()}


def options():
    return {'industries': list(INDUSTRIES), 'team_sizes': list(TEAM_SIZES),
            'countries': [[code, dial] for code, dial in sorted(COUNTRIES.items())]}


def website(value):
    """An optional public http(s) address, normalized to a full URL; anything else is refused (422 by the caller)."""
    value = value.strip()
    if not value:
        return ''
    if '://' not in value:
        value = 'https://' + value
    parts = urlsplit(value)
    host = parts.hostname or ''
    if parts.scheme not in ('http', 'https') or parts.username or parts.password or '.' not in host \
            or host.startswith('.') or host.endswith('.') or any(c in value for c in ' <>"\'\\') or len(value) > 200:
        raise ValueError('website')
    return value
