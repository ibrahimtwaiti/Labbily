"""R12.2: what each channel can carry, by media kind and MIME type, and how a file's first bytes prove its type.

One table drives the composer (what to offer), the upload authorization (what to accept) and dispatch (what to send).
Provider limits verified 2026-12-11 against Meta's documentation (ROLLOUT-REPORT §R12.2):
- WhatsApp Cloud API: images JPEG/PNG 5 MB; audio AAC, AMR, MP3, M4A, Ogg (Opus only) 16 MB; video MP4, 3GPP 16 MB
  (H.264 + AAC); documents PDF, TXT, DOC(X), XLS(X), PPT(X) 100 MB; captions on image, video and document.
- Instagram messaging: images PNG/JPEG 8 MB; audio AAC, M4A, WAV, MP4 25 MB; video MP4, MOV, WebM 25 MB; PDF 25 MB;
  no caption with an attachment (text goes as its own message).
- Messenger: the Send API page names attachment types but not sizes or formats, so no attachment is offered; Webchat
  has no visitor download path. Both stay text-only.
Internal notes never leave the team; they take any type the platform can verify and scan, up to 100 MB."""

MB = 1024 * 1024
DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
DOCUMENTS = ['application/pdf', 'text/plain', 'application/msword', DOCX, 'application/vnd.ms-excel', XLSX,
             'application/vnd.ms-powerpoint', PPTX]

CHANNEL_MEDIA = {
    'whatsapp': {
        'image': {'image/jpeg': 5 * MB, 'image/png': 5 * MB},
        'video': {'video/mp4': 16 * MB, 'video/3gpp': 16 * MB},
        'audio': {m: 16 * MB for m in ['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg']},
        'document': {m: 100 * MB for m in DOCUMENTS},
    },
    'instagram': {
        'image': {'image/jpeg': 8 * MB, 'image/png': 8 * MB},
        'video': {m: 25 * MB for m in ['video/mp4', 'video/quicktime', 'video/webm']},
        'audio': {m: 25 * MB for m in ['audio/aac', 'audio/mp4', 'audio/wav']},
        'document': {'application/pdf': 25 * MB},
    },
}
CAPTION_KINDS = {'whatsapp': ['image', 'video', 'document'], 'instagram': []}

INTERNAL_MEDIA = {
    'image': {'image/jpeg': 16 * MB, 'image/png': 16 * MB},
    'video': {m: 100 * MB for m in ['video/mp4', 'video/3gpp', 'video/quicktime', 'video/webm']},
    'audio': {m: 16 * MB for m in ['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm']},
    'document': {m: 100 * MB for m in DOCUMENTS},
}
# The largest object any path accepts; the scanner must be configured for at least this size.
CEILING = 100 * MB


def kind_of(mime):
    for kind in ('image', 'video', 'audio'):
        if mime.startswith(kind + '/'):
            return kind
    return 'document'


def rules(channel, purpose):
    """MIME type -> byte limit, grouped by kind, for a reply on this channel or an internal note."""
    return INTERNAL_MEDIA if purpose == 'note' else CHANNEL_MEDIA.get(channel, {})


def limit(channel, purpose, mime):
    """Byte limit for this MIME type, or None when the channel does not carry it."""
    return rules(channel, purpose).get(kind_of(mime), {}).get(mime)


def inbound_limit(mime):
    """Customers' files are received up to the internal limits; anything else is not stored."""
    return INTERNAL_MEDIA.get(kind_of(mime), {}).get(mime)


# Content signatures, checked on the first bytes of the stored object (never on the declared type alone).
ZIP = b'PK\x03\x04'
OLE = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1'
EBML = b'\x1a\x45\xdf\xa3'
MP4_AUDIO_BRANDS = {b'M4A ', b'M4B ', b'mp41', b'mp42', b'isom', b'iso2', b'iso5', b'iso6', b'dash'}
IMAGE_BRANDS = {b'heic', b'heix', b'mif1', b'msf1', b'avif', b'avis'}
HEAD_BYTES = 4096


def mpeg_frame(raw):
    # An MPEG audio frame header: 11 sync bits, then version, layer, bitrate and sample rate fields that must not hold
    # their reserved values. This rejects look-alikes such as a UTF-16 byte-order mark (FF FE) or a JPEG (FF D8).
    if len(raw) < 4 or raw[0] != 0xff or raw[1] & 0xe0 != 0xe0:
        return False
    version, layer = (raw[1] >> 3) & 3, (raw[1] >> 1) & 3
    bitrate, rate = raw[2] >> 4, (raw[2] >> 2) & 3
    return version != 1 and layer != 0 and bitrate not in (0, 15) and rate != 3


def plain_text(raw):
    if not raw or b'\x00' in raw:
        return False
    try:
        raw.decode('utf-8')
    except UnicodeDecodeError as exc:
        # Only the head of the file is read: a character cut at the end is not an encoding error.
        return exc.start >= len(raw) - 3
    return True


def ftyp(raw):
    return raw[4:8] == b'ftyp'


SIGNATURES = {
    'image/png': lambda r: r.startswith(b'\x89PNG\r\n\x1a\n'),
    'image/jpeg': lambda r: r.startswith(b'\xff\xd8\xff'),
    'application/pdf': lambda r: r.startswith(b'%PDF-'),
    'text/plain': plain_text,
    'application/msword': lambda r: r.startswith(OLE),
    'application/vnd.ms-excel': lambda r: r.startswith(OLE),
    'application/vnd.ms-powerpoint': lambda r: r.startswith(OLE),
    DOCX: lambda r: r.startswith(ZIP),
    XLSX: lambda r: r.startswith(ZIP),
    PPTX: lambda r: r.startswith(ZIP),
    # WhatsApp plays Ogg only with the Opus codec; the Opus header sits in the first page.
    'audio/ogg': lambda r: r.startswith(b'OggS') and b'OpusHead' in r[:96],
    'audio/webm': lambda r: r.startswith(EBML),
    # ISO-BMFF is shared by images (HEIC) and video, so audio/mp4 also needs an audio or generic MP4 major brand.
    'audio/mp4': lambda r: ftyp(r) and r[8:12] in MP4_AUDIO_BRANDS,
    'audio/mpeg': lambda r: r.startswith(b'ID3') or mpeg_frame(r),
    'audio/aac': lambda r: len(r) > 1 and r[0] == 0xff and r[1] & 0xf6 == 0xf0,
    'audio/amr': lambda r: r.startswith(b'#!AMR'),
    'audio/wav': lambda r: r[:4] == b'RIFF' and r[8:12] == b'WAVE',
    'video/mp4': lambda r: ftyp(r) and r[8:12] not in IMAGE_BRANDS and r[8:12] != b'qt  ',
    'video/3gpp': lambda r: ftyp(r) and r[8:11] == b'3gp',
    'video/quicktime': lambda r: ftyp(r) and r[8:12] == b'qt  ',
    'video/webm': lambda r: r.startswith(EBML),
}


def signature_ok(head, mime):
    check = SIGNATURES.get(mime)
    return bool(check and head and check(head))


def public_rules(channel):
    """The composer's copy of the table: kinds -> {mime: bytes}, captions, and the internal-note table."""
    return {'reply': rules(channel, 'reply'), 'note': INTERNAL_MEDIA, 'caption': CAPTION_KINDS.get(channel, [])}
