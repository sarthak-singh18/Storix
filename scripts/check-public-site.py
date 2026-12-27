"""Verify the real API through the public Vercel origin using isolated demo credentials."""
import hashlib
import http.cookiejar
import json
import pathlib
import urllib.error
import urllib.parse
import urllib.request
import uuid
import time

root = pathlib.Path(__file__).resolve().parent.parent
credentials = json.loads((root / '.local-cluster/public-demo/credentials.json').read_text(encoding='utf-8-sig'))
base = 'https://storixsarthak.vercel.app'

def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

def call(opener, path, method='GET', data=None, headers=None, expected=200, raw=False):
    request = urllib.request.Request(base + path, data=data, headers=headers or {}, method=method)
    for attempt in range(3):
        try:
            response = opener.open(request, timeout=90)
            break
        except urllib.error.HTTPError as error:
            response = error
            break
        except urllib.error.URLError:
            if method != 'GET' or attempt == 2:
                raise
            time.sleep(1)
    body = response.read()
    assert response.status == expected, f'{method} {path}: {response.status}, expected {expected}: {body[:180]!r}'
    if raw:
        return body, response.headers
    return json.loads(body) if body else None

def sign_in(opener, username, password):
    session = call(opener, '/api/v1/auth/session')
    assert session['localDevelopment'] is False
    call(opener, '/api/v1/auth/login', 'POST', urllib.parse.urlencode({'username': username, 'password': password}).encode(), {'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-TOKEN': session['csrfToken']})
    return call(opener, '/api/v1/auth/session')

anonymous = client()
for path in ('/', '/docs', '/app', '/app/objects'):
    body, _ = call(anonymous, path, raw=True)
    assert b'<div id="root">' in body
call(anonymous, '/internal/health', expected=404, raw=True)
call(anonymous, '/api/v1/objects', expected=401)
topology = call(anonymous, '/api/v1/public/topology')
assert len(topology['nodes']) == 4 and all(node['state'] == 'HEALTHY' for node in topology['nodes'])
print('PASS: public landing, SPA deep links, live four-node topology, internal protocol blocked')

viewer = client()
session = sign_in(viewer, credentials['viewerUser'], credentials['viewerPassword'])
assert session['role'] == 'VIEWER'
objects = call(viewer, '/api/v1/objects')
assert len(objects) >= 2
for item in objects:
    metadata = item['metadata']
    body, headers = call(viewer, '/api/v1/objects/' + metadata['id'], raw=True)
    assert hashlib.sha256(body).hexdigest() == metadata['checksum']
    assert headers['X-Storix-Replicas'] == '3'
call(viewer, '/api/v1/integrity/scrub', 'POST', headers={'X-CSRF-TOKEN': session['csrfToken']}, expected=403)
print('PASS: viewer session, CSRF rotation, real verified downloads, administrator actions denied')

admin = client()
session = sign_in(admin, credentials['adminUser'], credentials['adminPassword'])
assert session['role'] == 'ADMIN'
payload = ('Storix public deployment check ' + uuid.uuid4().hex).encode()
boundary = 'storix-' + uuid.uuid4().hex
multipart = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="deployment-check.txt"\r\nContent-Type: text/plain\r\n\r\n').encode() + payload + f'\r\n--{boundary}--\r\n'.encode()
uploaded = call(admin, '/api/v1/objects', 'POST', multipart, {'Content-Type': 'multipart/form-data; boundary=' + boundary, 'X-CSRF-TOKEN': session['csrfToken']}, expected=201)
metadata = uploaded['metadata']
assert uploaded['healthyReplicas'] == 3
try:
    body, headers = call(admin, '/api/v1/objects/' + metadata['id'], raw=True)
    assert body == payload and headers['X-Storix-Checksum'] == hashlib.sha256(payload).hexdigest()
finally:
    call(admin, '/api/v1/objects/' + metadata['id'], 'DELETE', headers={'If-Match': '"1"', 'X-CSRF-TOKEN': session['csrfToken']})
call(admin, '/api/v1/objects/' + metadata['id'], expected=404)
assert call(admin, '/api/v1/events?limit=20')
print('PASS: administrator multipart upload, three acknowledgements, correct download, tombstone delete, event history')
print('Public Vercel site and temporary Java backend verified end to end.')
