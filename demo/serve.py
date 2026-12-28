#!/usr/bin/env python3
"""Статический сервер для демо REDLINE с запретом кэширования
(Cache-Control: no-store) — чтобы прокси/браузер не отдавали устаревшие файлы."""
import http.server
import os
import socketserver

os.chdir(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def version_string(self):
        return 'REDLINE-dev'

    def log_message(self, fmt, *args):
        print(fmt % args, flush=True)


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


if __name__ == '__main__':
    with Server(('0.0.0.0', 8000), Handler) as srv:
        print('REDLINE demo on http://0.0.0.0:8000', flush=True)
        srv.serve_forever()
