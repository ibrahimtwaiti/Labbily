"""Authenticated private ClamAV gateway. Run behind HTTPS; never expose clamd TCP.

R12.2: the body is spooled to a temporary file while it is hashed (bounded memory) and streamed to clamd in chunks.
The size limit comes from LABBILY_MEDIA_SCANNER_MAX_BYTES (default 100 MB, the largest attachment Labbily accepts);
clamd's StreamMaxLength must be at least as large, otherwise clamd answers "size limit exceeded" and the file is
refused (no clean verdict without a complete scan)."""
import hashlib
import tempfile
import hmac
import os
import socket
import struct
from fastapi import FastAPI, Request, HTTPException
from starlette.concurrency import run_in_threadpool

app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
DEFAULT_MAX_BYTES=100*1024*1024

def max_bytes():
    try:return int(os.getenv('LABBILY_MEDIA_SCANNER_MAX_BYTES',DEFAULT_MAX_BYTES))
    except ValueError:return DEFAULT_MAX_BYTES

def scan_bytes(raw):
    import io
    return scan_file(io.BytesIO(raw))

def scan_file(handle):
    path=os.getenv('LABBILY_CLAMD_SOCKET','/run/clamav/clamd.sock')
    handle.seek(0)
    with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as sock:
        sock.settimeout(120);sock.connect(path);sock.sendall(b'zINSTREAM\0')
        while True:
            part=handle.read(65536)
            if not part:break
            sock.sendall(struct.pack('!I',len(part))+part)
        sock.sendall(b'\0\0\0\0');reply=b''
        while b'\0' not in reply and len(reply)<4096:
            part=sock.recv(1024)
            if not part:break
            reply+=part
    response=reply.split(b'\0',1)[0]
    if response==b'stream: OK':return 'clean'
    if response.endswith(b' FOUND'):return 'infected'
    raise RuntimeError('scanner_no_definitive_verdict')

@app.post('/scan')
async def scan(request:Request):
    token=os.getenv('LABBILY_MEDIA_SCANNER_TOKEN','')
    if len(token)<32:raise HTTPException(503,'scanner_secret_not_configured')
    if not hmac.compare_digest(request.headers.get('authorization','').encode(),('Bearer '+token).encode()):raise HTTPException(401,'unauthorized')
    limit=max_bytes();size=0;digest=hashlib.sha256()
    with tempfile.SpooledTemporaryFile(max_size=8*1024*1024) as spool:
        async for part in request.stream():
            size+=len(part)
            if size>limit:raise HTTPException(413,'size_limit')
            digest.update(part);spool.write(part)
        if not size:raise HTTPException(422,'empty_file')
        checksum=digest.hexdigest()
        if not hmac.compare_digest(checksum,request.headers.get('x-content-sha256','')):raise HTTPException(422,'checksum_mismatch')
        try:verdict=await run_in_threadpool(scan_file,spool)
        except Exception:raise HTTPException(503,'scanner_unavailable')
    return {'verdict':verdict,'sha256':checksum}
