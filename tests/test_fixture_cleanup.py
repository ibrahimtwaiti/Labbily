"""Browser scenarios must release the synthetic database on runner shutdown."""
import os
from pathlib import Path
import selectors
import socket
import time
import subprocess
import sys
import tempfile
import unittest


class BrowserShutdown(unittest.TestCase):
    def test_sigterm_releases_database(self):
        with tempfile.TemporaryDirectory() as tmp:
            with subprocess.Popen(
                [sys.executable, '-m', 'scripts.browser_server'],
                stdout=subprocess.PIPE, text=True,
                env=dict(os.environ, TMPDIR=tmp, LABBILY_BROWSER_PORT='0')
            ) as server, selectors.DefaultSelector() as selector:
                try:
                    selector.register(server.stdout, selectors.EVENT_READ)
                    self.assertTrue(selector.select(20))
                    prefix, _, port = server.stdout.readline().partition('=')
                    self.assertEqual(prefix, 'BROWSER_FIXTURE_PORT')
                    deadline = time.monotonic() + 10
                    while True:
                        try:
                            with socket.create_connection(('127.0.0.1', int(port)), timeout=1):
                                break
                        except ConnectionRefusedError:
                            if time.monotonic() >= deadline:
                                raise
                            time.sleep(.05)
                    self.assertEqual(len(list(Path(tmp).glob('labbily-browser-*/test.sqlite3'))), 1)
                    server.terminate()
                    server.wait(timeout=15)
                    self.assertFalse(list(Path(tmp).glob('labbily-browser-*')))
                finally:
                    if server.poll() is None:
                        server.kill()
