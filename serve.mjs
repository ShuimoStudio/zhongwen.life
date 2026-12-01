// 中文生活本地预览服务器 —— 支持 HTTP Range（音频拖动/断点续播必需）
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fs.realpathSync(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 8791);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.map': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
  '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.flac': 'audio/flac', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.pdf': 'application/pdf'
};

function inside(root, file) {
  return file === root || file.startsWith(root + path.sep);
}

function send(req, res, status, headers = {}) {
  res.writeHead(status, headers);
  return req.method === 'HEAD' ? res.end() : res.end();
}

http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(req, res, 405);
  }

  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return send(req, res, 400);
  }

  let decoded;
  try {
    decoded = decodeURIComponent(url.pathname);
  } catch {
    return send(req, res, 400);
  }
  if (decoded.includes('\0')) return send(req, res, 400);

  let fp = path.resolve(ROOT, '.' + decoded);
  if (!inside(ROOT, fp)) return send(req, res, 403);

  try {
    let st = fs.statSync(fp);
    if (st.isDirectory()) {
      if (!url.pathname.endsWith('/')) {
        res.writeHead(301, { Location: url.pathname.replace(/\/?$/, '/') + url.search });
        return res.end();
      }
      fp = path.join(fp, 'index.html');
      st = fs.statSync(fp);
    }
    if (!st.isFile()) return send(req, res, 404);

    const real = fs.realpathSync(fp);
    if (!inside(ROOT, real)) return send(req, res, 403);

    const type = MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream';
    const size = st.size;
    const common = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };

    if (req.method === 'HEAD') return send(req, res, 200, { ...common, 'Content-Length': size });

    if (req.headers.range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range).trim());
      if (!m || (!m[1] && !m[2])) {
        return send(req, res, 416, { ...common, 'Content-Range': `bytes */${size}` });
      }
      let start;
      let end;
      if (m[1]) {
        start = Number(m[1]);
        end = m[2] ? Number(m[2]) : size - 1;
      } else {
        const suffix = Number(m[2]);
        if (!Number.isSafeInteger(suffix) || suffix <= 0) {
          return send(req, res, 416, { ...common, 'Content-Range': `bytes */${size}` });
        }
        start = Math.max(0, size - suffix);
        end = size - 1;
      }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
        return send(req, res, 416, { ...common, 'Content-Range': `bytes */${size}` });
      }
      end = Math.min(end, size - 1);
      res.writeHead(206, {
        ...common,
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': end - start + 1
      });
      const stream = fs.createReadStream(fp, { start, end });
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      return;
    }

    res.writeHead(200, { ...common, 'Content-Length': size });
    const stream = fs.createReadStream(fp);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (e) {
    const status = e.code === 'ENOENT' || e.code === 'ENOTDIR' ? 404 : e.code === 'EACCES' ? 403 : 500;
    send(req, res, status);
  }
}).listen(PORT, () => console.log(`Zhong Wen preview → http://localhost:${PORT}  (root: ${ROOT})`));
