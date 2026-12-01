#!/usr/bin/env node
// SnapEdit — local server. Zero dependencies: needs only Node 18+.
// Serves the editor, stores projects on disk (so Claude Code can edit them),
// streams media with Range support, and converts exports to MP4 when ffmpeg exists.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');

const VERSION = require('./package.json').version;
const PORT = Number(process.env.PORT) || 7788;
const HOST = process.env.HOST || '127.0.0.1';
const APP_DIR = path.join(__dirname, 'public');
const WORK_DIR = path.resolve(process.env.SNAPEDIT_DIR || process.cwd());
const PROJECTS_DIR = path.join(WORK_DIR, 'projects');
const FILMS_DIR = fs.existsSync(path.join(WORK_DIR, 'films'))
  ? path.join(WORK_DIR, 'films')
  : path.join(__dirname, 'films');

const HAS_FFMPEG = (() => {
  try { return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; }
  catch { return false; }
})();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.m4v': 'video/mp4',
  '.mov': 'video/quicktime', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
  '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.aac': 'audio/aac', '.ico': 'image/x-icon'
};

const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

function safeJoin(base, rel) {
  const p = path.resolve(base, '.' + path.sep + rel);
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function serveFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: 'Not found' });
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (range) {
      let start = range[1] ? parseInt(range[1], 10) : st.size - parseInt(range[2], 10);
      let end = range[1] && range[2] ? parseInt(range[2], 10) : st.size - 1;
      if (isNaN(start) || start < 0 || start >= st.size || end >= st.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, {
        'Content-Type': type, 'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1
      });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, {
      'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes',
      'Cache-Control': type.startsWith('text/') || type.includes('javascript') ? 'no-cache' : 'max-age=60'
    });
    fs.createReadStream(file).pipe(res);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('Body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function listDirs(dir) {
  try { return fs.readdirSync(dir).filter(f => fs.statSync(path.join(dir, f)).isDirectory()).sort(); }
  catch { return []; }
}

function uniqueName(dir, wanted) {
  const ext = path.extname(wanted).toLowerCase().replace(/[^.a-z0-9]/g, '');
  const stem = path.basename(wanted, path.extname(wanted)).replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'media';
  let name = stem + ext, i = 1;
  while (fs.existsSync(path.join(dir, name))) name = `${stem}-${i++}${ext}`;
  return name;
}

async function handleApi(req, res, parts) {
  // parts: ['api', ...]
  const [, a, b, c] = parts;

  if (a === 'info' && req.method === 'GET') {
    return send(res, 200, { app: 'SnapEdit', version: VERSION, server: true, ffmpeg: HAS_FFMPEG });
  }

  if (a === 'films' && req.method === 'GET') return send(res, 200, listDirs(FILMS_DIR).filter(n => fs.existsSync(path.join(FILMS_DIR, n, 'film.html'))));

  if (a === 'projects' && !b && req.method === 'GET') {
    return send(res, 200, listDirs(PROJECTS_DIR).filter(n => fs.existsSync(path.join(PROJECTS_DIR, n, 'project.json'))));
  }

  if (a === 'projects' && b) {
    if (!NAME_RE.test(b)) return send(res, 400, { error: 'Bad project name' });
    const dir = path.join(PROJECTS_DIR, b);
    const file = path.join(dir, 'project.json');

    if (!c && req.method === 'GET') {
      if (!fs.existsSync(file)) return send(res, 404, { error: 'No such project' });
      return send(res, 200, fs.readFileSync(file, 'utf8'));
    }
    if (!c && req.method === 'PUT') {
      const body = (await readBody(req, 5 * 1024 * 1024)).toString('utf8');
      try { JSON.parse(body); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, body);
      return send(res, 200, { ok: true, mtime: fs.statSync(file).mtimeMs });
    }
    if (c === 'version' && req.method === 'GET') {
      const mtime = fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0;
      return send(res, 200, { mtime });
    }
    if (c === 'media' && req.method === 'POST') {
      const url = new URL(req.url, 'http://x');
      const mediaDir = path.join(dir, 'media');
      fs.mkdirSync(mediaDir, { recursive: true });
      const name = uniqueName(mediaDir, url.searchParams.get('file') || 'media.mp4');
      const out = fs.createWriteStream(path.join(mediaDir, name));
      req.pipe(out);
      out.on('finish', () => send(res, 200, { src: `media/${name}` }));
      out.on('error', e => send(res, 500, { error: e.message }));
      return;
    }
  }

  if (a === 'convert' && req.method === 'POST') {
    if (!HAS_FFMPEG) return send(res, 501, { error: 'ffmpeg not installed on this machine' });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'snapedit-'));
    const input = path.join(tmp, 'in.webm'), output = path.join(tmp, 'out.mp4');
    const ws = fs.createWriteStream(input);
    req.pipe(ws);
    ws.on('finish', () => {
      const ff = spawn('ffmpeg', ['-y', '-i', input, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
        '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output],
        { stdio: 'ignore' });
      ff.on('close', code => {
        if (code !== 0 || !fs.existsSync(output)) {
          fs.rmSync(tmp, { recursive: true, force: true });
          return send(res, 500, { error: 'ffmpeg failed' });
        }
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': fs.statSync(output).size });
        const rs = fs.createReadStream(output);
        rs.pipe(res);
        rs.on('close', () => fs.rmSync(tmp, { recursive: true, force: true }));
      });
    });
    return;
  }

  send(res, 404, { error: 'Unknown API route' });
}

const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const parts = pathname.split('/').filter(Boolean);

    if (parts[0] === 'api') return await handleApi(req, res, parts);

    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });

    if (parts[0] === 'projects') {
      const f = safeJoin(PROJECTS_DIR, parts.slice(1).join('/'));
      return f ? serveFile(req, res, f) : send(res, 403, { error: 'Forbidden' });
    }
    if (parts[0] === 'films') {
      const f = safeJoin(FILMS_DIR, parts.slice(1).join('/'));
      return f ? serveFile(req, res, f) : send(res, 403, { error: 'Forbidden' });
    }
    const f = safeJoin(APP_DIR, parts.length ? parts.join('/') : 'index.html');
    if (!f) return send(res, 403, { error: 'Forbidden' });
    serveFile(req, res, f);
  } catch (e) {
    if (!res.headersSent) send(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => {
  const shown = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`\n  SnapEdit ${VERSION}  →  http://${shown}:${PORT}\n`);
  console.log(`  Projects: ${PROJECTS_DIR}`);
  console.log(`  ffmpeg:   ${HAS_FFMPEG ? 'found (MP4 export on)' : 'not found (exports stay WebM/MP4 from the browser)'}\n`);
});
