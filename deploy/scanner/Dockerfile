# Labbily media scanner: ClamAV (clamd + freshclam) behind the authenticated gateway in scripts/media_scanner.py.
# Build from the repository root:  docker build -f deploy/scanner/Dockerfile -t labbily-media-scanner .
# clamd listens on a local Unix socket only; the container exposes just the HTTPS-terminated gateway port.
FROM clamav/clamav:stable@sha256:cc5dfc094ba3afcec914ce00a860e9263d24ac6625131fc69c943cdd2bae5f56

RUN apk add --no-cache python3 py3-pip \
 && python3 -m venv /opt/scanner \
 && /opt/scanner/bin/pip install --no-cache-dir fastapi==0.141.1 starlette==1.6.0 uvicorn==0.52.1

COPY scripts/media_scanner.py /opt/scanner/app/media_scanner.py
COPY deploy/scanner/start.sh /usr/local/bin/labbily-scanner
RUN chmod 0755 /usr/local/bin/labbily-scanner

# clamd limits match the largest attachment Labbily accepts (100 MB). TCPSocket is disabled: the only
# network entry point is the gateway, which requires LABBILY_MEDIA_SCANNER_TOKEN (at least 32 characters).
ENV CLAMD_CONF_StreamMaxLength=100M \
    CLAMD_CONF_MaxFileSize=100M \
    CLAMD_CONF_MaxScanSize=400M \
    FRESHCLAM_CHECKS=12 \
    LABBILY_CLAMD_SOCKET=/run/clamav/clamd.sock \
    LABBILY_MEDIA_SCANNER_MAX_BYTES=104857600 \
    PORT=8080

EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=10s --start-period=120s --retries=3 CMD ["/usr/local/bin/labbily-scanner","healthcheck"]
ENTRYPOINT ["/usr/local/bin/labbily-scanner"]
