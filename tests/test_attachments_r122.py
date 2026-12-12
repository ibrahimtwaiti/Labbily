"""R12.2: direct-to-storage attachments. A fake private bucket stands in for R2; every check the server makes (size, type,
signature, SHA-256, active content, tenant, conversation, purpose, single use) runs for real. Owner decision 2026-12-12:
there is no malware scanner, and no state claims a file is clean."""
import hashlib
import json
import os
import time
import unittest
from unittest.mock import patch
import httpx
from fastapi import HTTPException
from labbily.db import transaction, one, rows
from labbily import service as s
import test_service_v2 as v2

MB = 1024 * 1024
PDF = b'%PDF-1.7\n' + b'synthetic document ' * 200
PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 400
MP4 = b'\x00\x00\x00\x18ftypmp42' + b'\x00' * 400


class Bucket:
    """Enough of the S3 API for the upload path, with ETag preconditions."""
    def __init__(self):
        self.objects = {}; self.presigned = []; self.deleted = []

    def put(self, key, raw, mime):
        self.objects[key] = {'raw': raw, 'mime': mime, 'etag': '"' + hashlib.md5(raw).hexdigest() + '"'}

    def generate_presigned_url(self, op, Params, ExpiresIn):
        self.presigned.append((op, Params, ExpiresIn))
        return 'https://acct.r2.cloudflarestorage.com/isolated-test/' + Params['Key'] + '?X-Amz-Signature=synthetic'

    def _get(self, key, etag=None):
        if key not in self.objects:
            raise Exception('NoSuchKey')
        item = self.objects[key]
        if etag and etag != item['etag']:
            raise Exception('PreconditionFailed')
        return item

    def head_object(self, Bucket, Key):
        item = self._get(Key)
        return {'ContentLength': len(item['raw']), 'ContentType': item['mime'], 'ETag': item['etag']}

    def get_object(self, Bucket, Key, IfMatch=None, Range=None):
        raw = self._get(Key, IfMatch)['raw']
        if Range:
            start, end = Range.split('=')[1].split('-'); raw = raw[int(start):int(end) + 1]
        class Body:
            def read(self): return raw
            def iter_chunks(self, size): return (raw[i:i + size] for i in range(0, len(raw), size))
        return {'Body': Body()}

    def copy_object(self, Bucket, Key, CopySource, CopySourceIfMatch, **extra):
        item = self._get(CopySource['Key'], CopySourceIfMatch)
        self.objects[Key] = dict(item, **({'Metadata': extra['Metadata']} if extra.get('MetadataDirective') == 'REPLACE' else {}))

    def delete_object(self, Bucket, Key):
        self.deleted.append(Key); self.objects.pop(Key, None)


class Attachments(unittest.TestCase):
    tearDown = v2.ServiceV2.tearDown
    login = v2.ServiceV2.login
    account = v2.ServiceV2.account
    incoming = v2.ServiceV2.incoming
    enqueue = v2.ServiceV2.enqueue

    def setUp(self):
        v2.ServiceV2.setUp(self)
        self.bucket = Bucket()
        self.env = patch.dict(os.environ, {'LABBILY_MEDIA_ENDPOINT': 'https://acct.r2.cloudflarestorage.com', 'LABBILY_MEDIA_BUCKET': 'isolated-test',
                                           'LABBILY_MEDIA_ACCESS_KEY_ID': 'synthetic', 'LABBILY_MEDIA_SECRET_ACCESS_KEY': 'synthetic'})
        self.env.start(); self.addCleanup(self.env.stop)
        storage = patch('labbily.service_media.client', return_value=self.bucket); storage.start(); self.addCleanup(storage.stop)

    def authorize(self, t, raw, mime, purpose='reply', size=None):
        return self.client.post('/api/v2/tickets/' + t['id'] + '/uploads', json={'mime_type': mime, 'size_bytes': size or len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'purpose': purpose})

    def upload(self, t, raw, mime, purpose='reply', stored=None):
        r = self.authorize(t, raw, mime, purpose); self.assertEqual(r.status_code, 201, r.text)
        grant = r.json(); key = self.bucket.presigned[-1][1]['Key']
        self.bucket.put(key, stored if stored is not None else raw, mime)
        done = self.client.post('/api/v2/uploads/' + grant['id'] + '/complete', json={})
        return grant['id'], done

    def ticket(self):
        _, t, *_ = self.incoming()
        return t

    def fresh(self, t):
        with transaction() as db:
            return one(db, 'SELECT * FROM service_tickets WHERE id=?', (t['id'],))

    def test_upload_grant_is_bound_to_one_quarantine_key_size_type_and_checksum(self):
        t = self.ticket(); r = self.authorize(t, PDF, 'application/pdf'); self.assertEqual(r.status_code, 201, r.text)
        grant = r.json(); op, params, ttl = self.bucket.presigned[-1]
        self.assertEqual((op, ttl, grant['method'], grant['expires_in']), ('put_object', 300, 'PUT', 300))
        self.assertEqual(params['Key'], 'quarantine/a/' + grant['id'])
        self.assertEqual((params['ContentType'], params['ContentLength']), ('application/pdf', len(PDF)))
        self.assertEqual(grant['headers']['x-amz-checksum-sha256'], params['ChecksumSHA256'])
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT scan_state FROM service_media WHERE id=?', (grant['id'],))['scan_state'], 'pending')
        # Nothing is downloadable or sendable before validation.
        self.assertEqual(self.client.get('/api/v2/attachments/' + grant['id'] + '/download').status_code, 409)

    def test_channel_and_type_limits_replace_the_2mb_cap(self):
        t = self.ticket()
        cases = [('image/png', 5 * MB, 201), ('image/png', 5 * MB + 1, 413), ('image/jpeg', 5 * MB, 201),
                 ('video/mp4', 16 * MB, 201), ('video/mp4', 16 * MB + 1, 413), ('audio/ogg', 16 * MB, 201),
                 ('application/pdf', 100 * MB, 201), ('application/pdf', 100 * MB + 1, 413),
                 ('image/svg+xml', 1000, 415), ('application/x-msdownload', 1000, 415), ('audio/webm', 1000, 415)]
        for mime, size, code in cases:
            r = self.authorize(t, PDF, mime, size=size); self.assertEqual(r.status_code, code, (mime, size, r.text))
            if code == 201:
                self.client.request('DELETE', '/api/v2/uploads/' + r.json()['id'], json={})
        # Internal notes take what the team can open (a Chrome voice recording), up to the platform ceiling.
        self.assertEqual(self.authorize(t, PDF, 'audio/webm', 'note', size=1000).status_code, 201)
        for bad in [{'size_bytes': 0}, {'size_bytes': '12'}, {'sha256': 'not-a-digest'}, {'purpose': 'public'}]:
            body = {'mime_type': 'application/pdf', 'size_bytes': 10, 'sha256': '0' * 64, **bad}
            self.assertEqual(self.client.post('/api/v2/tickets/' + t['id'] + '/uploads', json=body).status_code, 422, bad)

    def test_messenger_and_webchat_advertise_and_accept_no_attachments(self):
        for channel in ['messenger', 'webchat']:
            self.assertEqual(s.capabilities(channel)['types'], ['text'])
        from labbily.media_policy import public_rules, limit
        self.assertEqual(public_rules('messenger')['reply'], {})
        self.assertIsNone(limit('messenger', 'reply', 'image/png'))
        self.assertEqual(limit('instagram', 'reply', 'image/png'), 8 * MB)
        self.assertEqual(public_rules('instagram')['caption'], [])

    def test_no_scanner_is_needed_and_missing_storage_is_a_real_error(self):
        t = self.ticket()
        # The owner removed the scanner: storage alone is enough, and no scanner setting is read.
        r = self.authorize(t, PDF, 'application/pdf'); self.assertEqual(r.status_code, 201, r.text)
        self.client.request('DELETE', '/api/v2/uploads/' + r.json()['id'], json={})
        with patch('labbily.service_media.client', side_effect=HTTPException(503, 'private_media_storage_not_configured')):
            r = self.authorize(t, PDF, 'application/pdf'); self.assertEqual((r.status_code, r.json()['detail']), (503, 'private_media_storage_not_configured'))
        with transaction() as db:
            self.assertIsNone(one(db, 'SELECT id FROM service_media WHERE ticket_id=?', (t['id'],)))

    def test_valid_file_is_hashed_as_a_stream_and_released_once_without_claiming_clean(self):
        t = self.ticket()
        r = self.authorize(t, PDF, 'application/pdf'); grant = r.json(); key = self.bucket.presigned[-1][1]['Key']
        self.bucket.put(key, PDF, 'application/pdf')
        with patch('labbily.service_media.httpx.post') as outbound:
            done = self.client.post('/api/v2/uploads/' + grant['id'] + '/complete', json={})
            self.assertEqual(done.status_code, 200, done.text); self.assertEqual(done.json()['state'], 'ready')
            # Completing again is answered from the stored state, without a second check.
            self.assertEqual(self.client.post('/api/v2/uploads/' + grant['id'] + '/complete', json={}).json()['state'], 'ready')
        outbound.assert_not_called()  # no file leaves for an external service
        released = 'tenants/a/attachments/' + grant['id']
        self.assertNotIn(key, self.bucket.objects); self.assertIn(released, self.bucket.objects)
        metadata = self.bucket.objects[released].get('Metadata', {})
        self.assertEqual(metadata.get('malware-scan'), 'not-performed'); self.assertNotIn('scan', metadata)
        with transaction() as db:
            row = one(db, 'SELECT * FROM service_media WHERE id=?', (grant['id'],))
        self.assertEqual((row['scan_state'], row['object_key']), ('ready', released))
        # Sending attaches it; the state is "attached", never "clean".
        sent = self.enqueue(self.fresh(t), body='', kind='text', attachment_id=grant['id']); self.assertEqual(sent.status_code, 201, sent.text)
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT scan_state FROM service_media WHERE id=?', (grant['id'],))['scan_state'], 'attached')
        url = self.client.get('/api/v2/attachments/' + grant['id'] + '/download')
        self.assertEqual(url.status_code, 200, url.text)
        op, params, ttl = self.bucket.presigned[-1]
        self.assertEqual((op, ttl, params['ResponseContentDisposition'], params['ResponseCacheControl']), ('get_object', 120, 'attachment', 'private, no-store'))

    def test_rejections_delete_the_quarantined_object(self):
        t = self.ticket()
        vorbis = b'OggS' + b'\x00' * 200
        swapped = b'%PDF-1.7\n' + b'x' * (len(PDF) - 9)
        script_pdf = b'%PDF-1.7\n1 0 obj <</OpenAction <</S /JavaScript /JS (app.alert(1))>> >>\n' + b' ' * 50
        launch_pdf = b'%PDF-1.7\n1 0 obj <</A <</S /Launch /F (cmd.exe)>> >>\n' + b' ' * 50
        for raw, stored, mime, code in [(PDF, b'MZ' + b'x' * (len(PDF) - 2), 'application/pdf', 'unsupported_or_mismatched_attachment_type'),
                                        (PDF, PDF + b'extra', 'application/pdf', 'attachment_size_or_type_mismatch'),
                                        (PDF, swapped, 'application/pdf', 'attachment_checksum_mismatch'),
                                        (script_pdf, script_pdf, 'application/pdf', 'attachment_active_content_rejected'),
                                        (launch_pdf, launch_pdf, 'application/pdf', 'attachment_active_content_rejected'),
                                        (vorbis, vorbis, 'audio/ogg', 'unsupported_or_mismatched_attachment_type')]:
            mid, done = self.upload(t, raw, mime, stored=stored)
            self.assertEqual((done.status_code, done.json()['detail']), (422, code), code)
            self.assertNotIn('quarantine/a/' + mid, self.bucket.objects)
            with transaction() as db:
                self.assertEqual(one(db, 'SELECT scan_state FROM service_media WHERE id=?', (mid,))['scan_state'], 'rejected')

    def test_executables_scripts_and_macro_documents_are_refused(self):
        from labbily import media_policy as p
        import io, zipfile
        for head in [b'MZ\x90\x00', b'\x7fELF\x02', b'\xcf\xfa\xed\xfe', b'\xca\xfe\xba\xbe', b'\x00asm\x01']:
            for mime in ['text/plain', 'application/pdf', 'image/png']:
                self.assertFalse(p.signature_ok(head + b'\0' * 32, mime), (head, mime))
        for text in [b'#!/bin/sh\nrm -rf /', b'<script>alert(1)</script>', b'<?php system($_GET[1]);', b'<svg onload=alert(1)>', b'\xef\xbb\xbf  #!/usr/bin/env python']:
            self.assertFalse(p.signature_ok(text, 'text/plain'), text)
        self.assertTrue(p.signature_ok('ملاحظة عادية: الطلب رقم 7'.encode(), 'text/plain'))
        def ooxml(extra):
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, 'w') as z:
                z.writestr('[Content_Types].xml', '<Types/>'); z.writestr('word/document.xml', '<w:document/>')
                for name in extra: z.writestr(name, 'x')
            return buf
        self.assertEqual(p.content_problem(ooxml([]), p.DOCX), '')
        self.assertEqual(p.content_problem(ooxml(['word/vbaProject.bin']), p.DOCX), 'attachment_active_content_rejected')
        self.assertEqual(p.content_problem(ooxml([]), p.XLSX), 'unsupported_or_mismatched_attachment_type')  # a docx named xlsx
        self.assertEqual(p.content_problem(io.BytesIO(b'PK\x03\x04 not a zip'), p.DOCX), 'unsupported_or_mismatched_attachment_type')
        ole = p.OLE + b'\0' * 100 + '_VBA_PROJECT'.encode('utf-16-le')
        self.assertEqual(p.content_problem(io.BytesIO(ole), 'application/msword'), 'attachment_active_content_rejected')
        self.assertEqual(p.content_problem(io.BytesIO(b'%PDF-1.7 /JSON /AAPL ok'), 'application/pdf'), '')

    def test_storage_outage_keeps_the_upload_retryable_and_never_releases_it(self):
        t = self.ticket(); r = self.authorize(t, PDF, 'application/pdf'); mid = r.json()['id']
        self.bucket.put(self.bucket.presigned[-1][1]['Key'], PDF, 'application/pdf')
        with patch.object(self.bucket, 'copy_object', side_effect=OSError('storage offline')):
            done = self.client.post('/api/v2/uploads/' + mid + '/complete', json={})
        self.assertEqual((done.status_code, done.json()['detail']), (503, 'attachment_storage_failed'))
        self.assertFalse([k for k in self.bucket.objects if k.startswith('tenants/')])
        self.assertEqual(self.client.post('/api/v2/uploads/' + mid + '/complete', json={}).json()['state'], 'ready')
        # Completing before the browser finished the PUT is "incomplete", and also retryable.
        r = self.authorize(t, PDF, 'application/pdf'); other = r.json()['id']
        self.assertEqual(self.client.post('/api/v2/uploads/' + other + '/complete', json={}).json()['detail'], 'upload_incomplete')
        with transaction() as db:
            self.assertEqual(one(db, 'SELECT scan_state FROM service_media WHERE id=?', (other,))['scan_state'], 'pending')

    def test_cancel_during_validation_releases_nothing(self):
        t = self.ticket(); r = self.authorize(t, PDF, 'application/pdf'); mid = r.json()['id']
        self.bucket.put(self.bucket.presigned[-1][1]['Key'], PDF, 'application/pdf')
        from labbily import media_policy
        real = media_policy.content_problem
        def cancel_then_check(*args, **kwargs):
            # The member cancels while the file is being checked (the cancel endpoint deletes the row).
            with transaction() as db:
                db.execute('DELETE FROM service_media WHERE id=?', (mid,))
            return real(*args, **kwargs)
        with patch('labbily.media_policy.content_problem', side_effect=cancel_then_check):
            done = self.client.post('/api/v2/uploads/' + mid + '/complete', json={})
        self.assertEqual(done.json()['detail'], 'upload_cancelled')
        self.assertFalse(self.bucket.objects)

    def test_attachment_only_message_takes_its_kind_from_the_file_and_sends_once(self):
        t = self.ticket(); mid, done = self.upload(t, MP4, 'video/mp4'); self.assertEqual(done.status_code, 200, done.text)
        # The client says "text" and sends no words: the stored file decides the kind, there is no caption.
        r = self.enqueue(self.fresh(t), body='', kind='text', attachment_id=mid); self.assertEqual(r.status_code, 201, r.text)
        self.assertEqual(r.json()['version'], self.fresh(t)['version'])
        again = self.enqueue(self.fresh(t), body='', attachment_id=mid)
        self.assertEqual((again.status_code, again.json()['detail']), (409, 'attachment_unavailable'))
        with patch('labbily.service.provider_request', return_value=httpx.Response(200, json={'messages': [{'id': 'sent-video'}]})) as provider:
            self.assertTrue(s.send_outbox())
        body = provider.call_args.args[3]
        self.assertEqual(body['type'], 'video'); self.assertNotIn('caption', body['video']); self.assertIn('link', body['video'])
        self.assertEqual(self.client.request('DELETE', '/api/v2/uploads/' + mid, json={}).json()['detail'], 'attachment_in_use')

    def test_caption_goes_with_a_document(self):
        t = self.ticket(); mid, _ = self.upload(t, PDF, 'application/pdf')
        self.assertEqual(self.enqueue(self.fresh(t), body='Your invoice', attachment_id=mid).status_code, 201)
        with patch('labbily.service.provider_request', return_value=httpx.Response(200, json={'messages': [{'id': 'sent-doc'}]})) as provider:
            s.send_outbox()
        body = provider.call_args.args[3]
        self.assertEqual((body['type'], body['document']['caption']), ('document', 'Your invoice'))

    def test_internal_note_files_never_reach_the_customer(self):
        t = self.ticket(); mid, done = self.upload(t, PDF, 'application/pdf', purpose='note'); self.assertEqual(done.status_code, 200)
        self.assertIn('tenants/a/notes/' + mid, self.bucket.objects)
        out = self.enqueue(self.fresh(t), body='', attachment_id=mid)
        self.assertEqual((out.status_code, out.json()['detail']), (422, 'internal_attachment_not_sendable'))
        note = self.enqueue(self.fresh(t), body='For the team', direction='note', attachment_id=mid); self.assertEqual(note.status_code, 201, note.text)
        with patch('labbily.service.provider_request') as provider:
            self.assertFalse(s.send_outbox()); provider.assert_not_called()
        # Even a row forced back to "attached" for a reply is refused at dispatch by its private prefix.
        with transaction() as db:
            row = one(db, 'SELECT * FROM service_media WHERE id=?', (mid,))
            from labbily.service_media import sendable
            self.assertFalse(sendable(row))

    def test_other_tenants_and_conversations_cannot_use_or_see_an_upload(self):
        t = self.ticket(); mid, _ = self.upload(t, PDF, 'application/pdf')
        self.login('admin-b')
        self.assertEqual(self.client.post('/api/v2/uploads/' + mid + '/complete', json={}).status_code, 404)
        self.assertEqual(self.client.request('DELETE', '/api/v2/uploads/' + mid, json={}).status_code, 404)
        self.assertEqual(self.authorize(t, PDF, 'application/pdf').status_code, 404)
        self.login('sales-a'); self.assertEqual(self.authorize(t, PDF, 'application/pdf').status_code, 403)
        self.login()
        # Another conversation of the same tenant, or another tenant, cannot claim this conversation's file.
        from labbily.service_media import claim
        with transaction() as db:
            with self.assertRaises(HTTPException):
                claim(db, mid, {'id': 'other-ticket', 'tenant_id': 'a'}, 'out')
            with self.assertRaises(HTTPException):
                claim(db, mid, {'id': t['id'], 'tenant_id': 'b'}, 'out')

    def test_open_uploads_are_rate_limited_per_conversation(self):
        t = self.ticket()
        for _ in range(10):
            self.assertEqual(self.authorize(t, PDF, 'application/pdf').status_code, 201)
        r = self.authorize(t, PDF, 'application/pdf'); self.assertEqual((r.status_code, r.json()['detail']), (429, 'too_many_pending_uploads'))

    def test_sweep_removes_abandoned_rejected_and_unsent_files_only(self):
        t = self.ticket(); old = int(time.time()) - 8 * 86400
        sent, _ = self.upload(t, PDF, 'application/pdf'); self.enqueue(self.fresh(t), body='', attachment_id=sent)
        unsent, _ = self.upload(t, PDF, 'application/pdf'); r = self.authorize(t, PDF, 'application/pdf'); abandoned = r.json()['id']
        self.bucket.put('quarantine/a/' + abandoned, PDF, 'application/pdf')
        with transaction() as db:
            db.execute('UPDATE service_media SET created_at=? WHERE ticket_id=?', (old, t['id']))
        from labbily.service_media import sweep_uploads
        while sweep_uploads():
            pass
        with transaction() as db:
            left = {r['id'] for r in rows(db, 'SELECT id FROM service_media WHERE ticket_id=?', (t['id'],))}
        self.assertEqual(left, {sent})
        self.assertNotIn('quarantine/a/' + abandoned, self.bucket.objects); self.assertNotIn('tenants/a/attachments/' + unsent, self.bucket.objects)
        self.assertIn('tenants/a/attachments/' + sent, self.bucket.objects)

    def test_instagram_sends_attachments_by_url_without_caption(self):
        aid = self.account('instagram', '17841400000000000'); _, t, *_ = self.incoming()
        with transaction() as db:
            db.execute("UPDATE service_identities SET account_id=? WHERE id=?", (aid, t['identity_id']))
            account = one(db, 'SELECT * FROM service_accounts WHERE id=?', (aid,))
        self.assertEqual(account['channel'], 'instagram')
        mid, _ = self.upload(t, PDF, 'application/pdf'); self.assertEqual(self.enqueue(self.fresh(t), body='', attachment_id=mid).status_code, 201)
        with patch('labbily.service.provider_request', return_value=httpx.Response(200, json={'message_id': 'ig-sent'})) as provider:
            s.send_outbox()
        body = provider.call_args.args[3]
        self.assertEqual(body['message']['attachment']['type'], 'file'); self.assertNotIn('text', body['message'])
        # A type Instagram does not carry is refused when the upload is requested.
        self.assertEqual(self.authorize(t, PDF, 'application/msword', size=1000).status_code, 415)

    def test_workspace_csp_allows_only_the_configured_bucket_origin(self):
        from labbily import service_media
        service_media._ORIGIN['at'] = None
        # A machine up for under a minute (fresh CI runner, cold serverless instance) must still read the origin.
        with patch('labbily.service_media.time.monotonic', return_value=5.0):
            policy = self.client.get('/app/inbox').headers['content-security-policy']
        self.assertIn("connect-src 'self' https://acct.r2.cloudflarestorage.com", policy)
        self.assertNotIn('r2.cloudflarestorage.com', self.client.get('/').headers['content-security-policy'])
        service_media._ORIGIN['at'] = None

    def test_signatures_cover_every_advertised_type(self):
        from labbily import media_policy as p
        advertised = {m for table in [p.INTERNAL_MEDIA, *p.CHANNEL_MEDIA.values()] for kind in table.values() for m in kind}
        self.assertEqual(advertised - set(p.SIGNATURES), set())
        self.assertTrue(p.signature_ok(b'OggS' + b'\x00' * 24 + b'OpusHead', 'audio/ogg'))
        self.assertFalse(p.signature_ok(b'OggS' + b'\x00' * 24 + b'vorbis', 'audio/ogg'))
        self.assertTrue(p.signature_ok('نص عربي'.encode()[:5], 'text/plain'))
        self.assertFalse(p.signature_ok(b'text\x00binary', 'text/plain'))
        self.assertFalse(p.signature_ok(b'\x00\x00\x00\x18ftypheic', 'video/mp4'))
        self.assertTrue(p.signature_ok(b'\x00\x00\x00\x18ftyp3gp5', 'video/3gpp'))

