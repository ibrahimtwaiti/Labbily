#!/bin/sh
# Starts freshclam (signature updates every 2 h by default) and clamd through the image's own /init,
# waits for clamd, then runs the gateway in the foreground. Exits if clamd dies so the platform restarts it.
set -eu
if [ "${1:-}" = "healthcheck" ]; then
  exec /opt/scanner/bin/python3 - <<'PY'
import os,sys,urllib.request
req=urllib.request.Request('http://127.0.0.1:%s/health'%os.environ.get('PORT','8080'),headers={'Authorization':'Bearer '+os.environ.get('LABBILY_MEDIA_SCANNER_TOKEN','')})
try:sys.exit(0 if urllib.request.urlopen(req,timeout=8).status==200 else 1)
except Exception:sys.exit(1)
PY
fi
token="${LABBILY_MEDIA_SCANNER_TOKEN:-}"
if [ "${#token}" -lt 32 ]; then echo "LABBILY_MEDIA_SCANNER_TOKEN must be at least 32 characters" >&2; exit 64; fi
# clamd listens on one local socket and never on the network (TCPSocket commented out).
sed -i -e 's/^TCPSocket /#TCPSocket /' -e "s|^LocalSocket .*|LocalSocket $LABBILY_CLAMD_SOCKET|" /etc/clamav/clamd.conf
/init &
init_pid=$!
i=0
until [ -S "$LABBILY_CLAMD_SOCKET" ]; do
  i=$((i+1)); [ "$i" -gt 300 ] && { echo "clamd did not start" >&2; exit 70; }
  kill -0 "$init_pid" 2>/dev/null || { echo "clamd exited" >&2; exit 70; }
  sleep 1
done
cd /opt/scanner/app
/opt/scanner/bin/uvicorn media_scanner:app --host 0.0.0.0 --port "${PORT:-8080}" --no-server-header --proxy-headers &
app_pid=$!
# Whichever stops first ends the container.
while kill -0 "$init_pid" 2>/dev/null && kill -0 "$app_pid" 2>/dev/null; do sleep 5; done
kill "$init_pid" "$app_pid" 2>/dev/null || true
exit 1
