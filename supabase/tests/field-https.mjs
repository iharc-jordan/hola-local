// Real loopback HTTPS lets both browsers set and return the HttpOnly cookie.
// The certificate is disposable and never installed. Only isolated Playwright
// profiles bypass the trust check. External page requests are blocked.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { bridge } from '../../web/api/desk.mjs';
import config from '../../web/config.json' with { type: 'json' };
import deployment from '../../web/vercel.json' with { type: 'json' };

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const policy = Object.fromEntries(deployment.headers[0].headers.map(({ key, value }) => [key, value]));

async function certificate() {
  if (process.platform === 'win32') {
    const script = [
      "$ErrorActionPreference='Stop'",
      '$key=[Security.Cryptography.RSA]::Create(2048)',
      "$request=[Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=localhost',$key," +
        '[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)',
      '$now=[DateTimeOffset]::UtcNow',
      '$cert=$request.CreateSelfSigned($now.AddMinutes(-1),$now.AddMinutes(20))',
      '$cert.ExportCertificatePem()', '$key.ExportPkcs8PrivateKeyPem()', '$cert.Dispose()', '$key.Dispose()'
    ].join(';');
    const pem = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    const at = pem.indexOf('-----BEGIN ', pem.indexOf('-----END CERTIFICATE-----'));
    assert.ok(at > 0);
    return { cert: pem.slice(0, at), key: pem.slice(at) };
  }
  const dir = await mkdtemp(join(tmpdir(), 'hola-https-'));
  const key = join(dir, 'fixture.key');
  try {
    const cert = execFileSync('openssl', ['req', '-new', '-x509', '-nodes', '-newkey', 'rsa:2048',
      '-subj', '/CN=localhost', '-days', '1', '-keyout', key], { timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
    return { cert, key: await readFile(key) };
  } finally {
    await unlink(key).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await rmdir(dir);
  }
}

export async function fixtureServer(handle, errors) {
  let origin;
  const nonce = randomUUID();
  const server = createServer(await certificate(), async (req, res) => {
    try {
      if (req.headers.host !== new URL(origin).host || req.headers['x-field-test'] !== nonce) {
        res.writeHead(403).end();
        return;
      }
      const url = new URL(req.url, origin);
      assert.equal(url.origin, origin);
      if (url.pathname === '/api/desk') {
        assert.equal(req.method, 'POST');
        assert.equal(req.headers.origin, origin);
        const data = [];
        for await (const chunk of req) data.push(chunk);
        const headers = { ...req.headers, origin: config.site };
        delete headers['x-field-test'];
        const incoming = new Request(config.site + url.pathname, {
          method: 'POST', headers, body: Buffer.concat(data)
        });
        const response = await bridge(incoming, (_, init) => handle(new Request('http://127.0.0.1', init)));
        const body = await response.text();
        assert.ok(!body.includes('"_session"'));
        const cookie = response.headers.get('set-cookie');
        if (cookie) {
          const flags = cookie.split(';').slice(1).map(part => part.trim().toLowerCase());
          assert.ok(cookie.startsWith('__Host-hola-desk='));
          assert.ok(['secure', 'httponly', 'samesite=strict', 'path=/'].every(flag => flags.includes(flag)));
          assert.ok(!flags.some(flag => flag.startsWith('domain=')));
        }
        res.writeHead(response.status, Object.fromEntries(response.headers)).end(body);
        return;
      }
      assert.equal(req.method, 'GET');
      if (url.pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
      assert.match(url.pathname, /^\/(?:(?:art|vendor)\/)?[A-Za-z0-9-]+\.(html|js|css|png|woff2|json)$/);
      const file = await readFile(new URL('../../web' + url.pathname, import.meta.url));
      res.writeHead(200, { 'content-type': types[extname(url.pathname)], ...policy }).end(file);
    } catch (error) {
      errors.push(error.name);
      res.writeHead(400).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = 'https://127.0.0.1:' + server.address().port;
  const close = () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  return { origin, nonce, close };
}
