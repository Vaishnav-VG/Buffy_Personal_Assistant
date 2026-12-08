#!/usr/bin/env python3
"""Buffy launcher: serves the app on http://localhost:8765, proxies Ollama (no CORS headaches),
and opens Buffy in its own app-style window. Python 3 standard library only."""
import http.client, http.server, os, shutil, socket, socketserver, subprocess, sys, threading, time, webbrowser

PORT = int(os.environ.get("BUFFY_PORT", "8765"))
OLLAMA = os.environ.get("OLLAMA_HOST", "127.0.0.1:11434").replace("http://", "").rstrip("/")
ROOT = os.path.dirname(os.path.abspath(__file__))
URL = f"http://localhost:{PORT}/index.html"


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.0"          # lets us stream proxied responses and close at the end

    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def proxy(self):
        path = self.path[len("/ollama"):] or "/"
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        try:
            conn = http.client.HTTPConnection(OLLAMA, timeout=900)
            conn.request(self.command, path, body, {"Content-Type": self.headers.get("Content-Type", "application/json")})
            r = conn.getresponse()
            self.send_response(r.status)
            self.send_header("Content-Type", r.getheader("Content-Type", "application/json"))
            self.end_headers()
            while True:
                chunk = r.read1(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:                # Ollama not running etc.
            try:
                self.send_response(502)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(('{"error":"Ollama is not reachable: %s"}' % str(e).replace('"', "'")).encode())
            except Exception:
                pass

    def do_GET(self):
        self.proxy() if self.path.startswith("/ollama") else super().do_GET()

    def do_POST(self):
        self.proxy() if self.path.startswith("/ollama") else self.send_error(405)

    do_DELETE = do_POST


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def open_window():
    """Prefer a Chromium-style --app window (looks like a real desktop app); fall back to the default browser."""
    cands = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"]
    if sys.platform == "win32":
        pf = [os.environ.get("ProgramFiles", r"C:\Program Files"), os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), os.environ.get("LocalAppData", "")]
        cands += [os.path.join(p, s) for p in pf for s in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe")]
    elif sys.platform == "darwin":
        for app in ("Google Chrome", "Microsoft Edge", "Brave Browser"):
            if os.path.exists(f"/Applications/{app}.app"):
                subprocess.Popen(["open", "-na", app, "--args", f"--app={URL}"]); return
    for c in cands:
        exe = shutil.which(c) or (c if os.path.isabs(c) and os.path.exists(c) else None)
        if exe:
            subprocess.Popen([exe, f"--app={URL}", "--window-size=1320,860"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return
    webbrowser.open(URL)


def already_running():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0


if __name__ == "__main__":
    if already_running():
        open_window(); sys.exit(0)
    srv = Server(("127.0.0.1", PORT), Handler)
    print(f"Buffy is running at {URL}  (Ctrl+C to stop)")
    threading.Thread(target=lambda: (time.sleep(0.6), open_window()), daemon=True).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
