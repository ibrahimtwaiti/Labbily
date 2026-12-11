# Labbily media scanner

ClamAV (`clamd` and `freshclam`) behind the authenticated gateway in `scripts/media_scanner.py`.
Labbily streams every attachment here before it releases it. The scan fails closed: without a clean verdict for the
exact bytes, the file is never sent or downloaded.

## What the image does
- Base: the official `clamav/clamav:stable` image, pinned by digest (ClamAV 1.5.5, Alpine). Python, FastAPI and
  uvicorn are added at the versions in `requirements.txt`.
- `clamd` listens on one local Unix socket (`/run/clamav/clamd.sock`). The script comments out `TCPSocket` at
  start, so `clamd` never listens on the network.
- Limits: `StreamMaxLength 100M` and `MaxFileSize 100M` (the largest attachment Labbily accepts), and `MaxScanSize 400M`
  for archives. The gateway refuses anything over `LABBILY_MEDIA_SCANNER_MAX_BYTES` (104857600) with 413 before it
  scans.
- Signatures: `freshclam` runs as a daemon, `FRESHCLAM_CHECKS=12` (every 2 hours), from `database.clamav.net`. The
  image ships a signature set, so a new container can scan before its first update.
- Endpoints, both requiring `Authorization: Bearer <LABBILY_MEDIA_SCANNER_TOKEN>` (at least 32 characters; the
  container refuses to start without it):
  - `GET /health`: `clamd` PING plus engine, signature version and date. Returns 401 without the token and 503 if
    `clamd` is down.
  - `POST /scan`: the body is the file, plus `X-Content-SHA256`. It returns `{verdict: clean|infected, sha256}`. A
    wrong checksum gets 422, an oversized file 413, and `scanner_unavailable` (no verdict) 503.
- The Docker `HEALTHCHECK` calls `/health` with the token. The container exits if `clamd` or the gateway stops, so the
  platform restarts it.

## Build and run
```bash
docker build -f deploy/scanner/Dockerfile -t labbily-media-scanner .
```
```bash
docker run -d --name labbily-media-scanner -p 8080:8080 --memory 3g -e LABBILY_MEDIA_SCANNER_TOKEN="$TOKEN" labbily-media-scanner
```
Put HTTPS in front of port 8080: a platform TLS endpoint, or Caddy or nginx on the host. Labbily accepts only an
`https://` scanner URL. Then, in the Provider Console under Storage and scanning, set:
- File scanner URL: `https://<host>/scan`
- File scanner token

Use **Verify storage and scanning** to confirm the scanner: it runs a health check, a clean sample and the EICAR test
file against the live service.

## Requirements
| Item | Value |
|---|---|
| Memory | 1.2–1.6 GB resident with the full signature set. Plan for at least 2 GB; 3–4 GB is comfortable during signature reloads. |
| CPU | Under 5% of one vCPU when idle. A scan uses one core for roughly 0.1–2 s per file. |
| Disk | About 1 GB: the image plus the signature database in `/var/lib/clamav`. A volume avoids re-downloading signatures after a restart. |
| Cold start | 20–60 s while `clamd` loads signatures. Run it always-on, not scale-to-zero. |
| Egress | `database.clamav.net` (signature updates) only. |
| Ingress | HTTPS to the gateway only. Never publish port 3310. |

## Verified locally (2026-12-11, R12.2)
These checks used the official image with the same `clamd` settings and the real gateway. They exercise the socket,
limits, verdicts, auth and health contract:

| Check | Result |
|---|---|
| Clean text file | `clean` |
| Clean 60 MB file | `clean` |
| Clean file of exactly 100 MB | `clean` |
| EICAR test file | `infected`; Labbily rejects and deletes it |
| Over 100 MB | 413 `size_limit` |
| Wrong checksum | 422 |
| Wrong token | 401 |
| Health without a token | 401 |
| Health with the token | `ClamAV 1.5.5`, signatures `28196` |
| Listeners | No TCP listener inside the container |

Two steps could not run in this sandbox:
- the `apk add python3` build step, because the Alpine package mirror is blocked;
- a live `freshclam` update, because `database.clamav.net` is blocked.

Both work on any normal build host or server. Run the first scanner deployment's `/health` twice, a few hours apart,
to see the signature version advance.
