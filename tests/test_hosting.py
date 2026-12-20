import io
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from viewer import DashboardHandler


class HostingTest(unittest.TestCase):
    def test_only_local_dashboard_enables_server_api(self):
        static = Path('static/index.html').read_bytes()
        marker = b'data-viewer-server'
        self.assertNotIn(marker, static)
        for path in ('/', '/index.html', '/?demo=1'):
            with self.subTest(path=path):
                sock = Mock()
                sock.makefile.return_value = io.BytesIO(f'GET {path} HTTP/1.0\r\n\r\n'.encode())
                with patch.object(DashboardHandler, 'log_message'):
                    DashboardHandler(sock, ('127.0.0.1', 1234), Mock())
                response = b''.join(call.args[0] for call in sock.sendall.call_args_list)
                headers, body = response.split(b'\r\n\r\n', 1)
                self.assertIn(b'200 OK', headers)
                self.assertIn(b'<html data-viewer-server ', body)
                self.assertEqual(body.replace(marker + b' ', b'', 1), static)
