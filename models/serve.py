#!/usr/bin/env python3
"""Статический сервер для 3D-моделей: отдаёт репозиторий без кеширования.

Нужен, чтобы после правок lib.js/build.js браузер не показывал старую модель.
Запуск из корня репозитория: python3 models/serve.py 8080
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    srv = ThreadingHTTPServer(("0.0.0.0", port), NoCacheHandler)
    print(f"serving {ROOT} on http://0.0.0.0:{port}/models/")
    srv.serve_forever()
