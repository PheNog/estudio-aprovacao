/**
 * Estúdio de aprovação: app local para assistir, aprovar, reprovar com notas no tempo e agendar os vídeos dos canais.
 * `npm start` e abrir http://127.0.0.1:4600. Serve o painel, a mídia direto das pastas (com byte ranges, para o vídeo
 * pular) e uma API JSON. Sem login: só abra para a rede (HOST=0.0.0.0) em rede de casa.
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { appendFileSync, closeSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { HERE, loadConfig } from './config.mjs';
import { folderOf, mediaFile, parseSrt, scanCatalog } from './catalog.mjs';
import { loadState, normalizeAudioNotes, patchItem, reviewItem, saveState, verdictOf } from './state.mjs';

const config = loadConfig();
const PORT = Number(process.env.PORT || config.porta);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC = join(HERE, 'public');
const CACHE = join(HERE, 'data', '.cache');
const run = promisify(execFile);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.txt': 'text/plain; charset=utf-8',
};

let catalog = await scanCatalog(config.canais);
let scannedAt = Date.now();
const state = await loadState();

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function serveFile(req, res, file, cache = 'no-cache') {
  if (!file || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, { erro: 'não encontrado' });
  const { size, mtime } = statSync(file);
  const modified = mtime.toUTCString();
  if (!req.headers.range && req.headers['if-modified-since'] === modified) { res.writeHead(304, { 'Last-Modified': modified, 'Cache-Control': cache }); return res.end(); }
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream';
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    const start = range[1] ? Number(range[1]) : size - Number(range[2]);
    // 2 MB pieces, file closed at once: a paused video must not keep the file open (Windows refuses to replace it then).
    const end = Math.min(range[1] && range[2] ? Number(range[2]) : size - 1, size - 1, start + 2 ** 21 - 1);
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    const piece = Buffer.alloc(end - start + 1);
    const fd = openSync(file, 'r');
    try { readSync(fd, piece, 0, piece.length, start); } finally { closeSync(fd); }
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': piece.length, 'Cache-Control': cache });
    return res.end(piece);
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Last-Modified': modified, 'Accept-Ranges': 'bytes', 'Cache-Control': cache });
  createReadStream(file).pipe(res);
}

async function body(req, limit = 2_000_000) {
  const chunks = [];
  let total = 0;
  for await (const c of req) { total += c.length; if (total > limit) throw new Error('corpo grande demais'); chunks.push(c); }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

/** A frame cut from a video and cached; images are themselves. Needs ffmpeg on the PATH, else the panel shows the video's own first frame. */
async function posterFor(file) {
  if (!file || !existsSync(file)) return null;
  if (/\.(jpe?g|png|webp)$/i.test(file)) return file;
  mkdirSync(CACHE, { recursive: true });
  const out = join(CACHE, createHash('sha1').update(file).digest('hex').slice(0, 16) + '.jpg');
  if (!existsSync(out)) await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '0.6', '-i', file, '-frames:v', '1', '-vf', 'scale=405:-2', '-q:v', '4', out]).catch(() => {});
  return existsSync(out) ? out : null;
}

const media = (path) => mediaFile(config.canais, decodeURIComponent(path));

function view() {
  return {
    nome: config.nome,
    motivos: config.motivos,
    projetos: config.canais.map(({ id, nome }) => ({ id, nome })),
    itens: catalog.map((item) => ({ ...item, ...(state.itens[item.id] || {}), id: item.id, fila: verdictOf(state.itens[item.id], item.modificado) })),
  };
}

/** The chosen cover and title also go to escolha.json in the video folder, where the publishing scripts read them. */
function saveChoice(item, saved) {
  const dir = folderOf(config.canais, item);
  if (!existsSync(dir)) return;
  writeFileSync(join(dir, 'escolha.json'), JSON.stringify({ capa: saved.capaEscolhida || null, titulo: saved.tituloEscolhido || null, quando: saved.atualizado }, null, 1));
}

/** Caption chunks for the review: legenda.srt in the video's folder, or legendas/<nome>.json written by the render ({ versao, trechos }). */
function captionsOf(item) {
  const dir = folderOf(config.canais, item);
  const srt = join(dir, 'legenda.srt');
  if (existsSync(srt)) return parseSrt(readFileSync(srt, 'utf8'));
  const canal = config.canais.find((c) => c.id === item.projeto);
  const sidecar = join(canal.raiz, 'legendas', item.nome + '.json');
  if (existsSync(sidecar)) {
    const captions = JSON.parse(readFileSync(sidecar, 'utf8'));
    if (captions.versao === item.modificado) return captions.trechos;
  }
  return null;
}

const find = (id) => catalog.find((i) => i.id === id);

const routes = {
  'GET /api/conteudo': async (req, res) => {
    // Renders keep landing while the panel is open, so the folders are read again (at most every 10 s).
    if (Date.now() - scannedAt > 10_000) { catalog = await scanCatalog(config.canais); scannedAt = Date.now(); }
    send(res, 200, view());
  },
  'PATCH /api/item': async (req, res, q) => {
    const id = q.get('id');
    const item = find(id);
    if (!item) return send(res, 404, { erro: 'item desconhecido' });
    const patch = await body(req);
    const saved = patchItem(state, id, patch);
    await saveState(state);
    if ('capaEscolhida' in patch || 'tituloEscolhido' in patch) saveChoice(item, saved);
    send(res, 200, { ok: true, item: state.itens[id] });
  },
  'PUT /api/notas-audio': async (req, res, q) => {
    const item = find(q.get('id'));
    if (!item) return send(res, 404, { erro: 'Vídeo desconhecido.' });
    const draft = await body(req);
    if (draft.versao !== item.modificado) return send(res, 409, { erro: 'O vídeo mudou. Reabra a revisão.' });
    (state.itens[item.id] ||= {}).rascunhoAudio = { versao: item.modificado, video: item.video, atualizado: new Date().toISOString(), notasTempo: normalizeAudioNotes(draft.notasTempo) };
    await saveState(state);
    send(res, 200, { ok: true });
  },
  'POST /api/revisao': async (req, res, q) => {
    const item = find(q.get('id'));
    if (!item) return send(res, 404, { erro: 'item desconhecido' });
    const input = await body(req);
    if (input.versao !== undefined && input.versao !== item.modificado) return send(res, 409, { erro: 'O vídeo mudou. Reabra a revisão.' });
    let revisao;
    try { revisao = reviewItem(state, item.id, input, item.modificado, config.motivos); } catch (e) { return send(res, 400, { erro: e.message }); }
    await saveState(state);
    // Whoever fixes the videos reads the verdicts from here, one JSON per line (scripts/ler-notas.mjs prints them).
    appendFileSync(join(config.canais.find((c) => c.id === item.projeto).raiz, 'revisoes.jsonl'), JSON.stringify({ slug: item.nome, video: item.video, ...revisao }) + '\n');
    send(res, 200, { ok: true, item: { ...state.itens[item.id], fila: revisao.decisao } });
  },
  'GET /api/transcricao': async (req, res, q) => {
    const item = find(q.get('id'));
    if (!item) return send(res, 404, { erro: 'Vídeo desconhecido.' });
    const trechos = captionsOf(item);
    if (!trechos) return send(res, 404, { erro: 'Sem legenda para este render. Ponha um legenda.srt na pasta do vídeo.' });
    send(res, 200, { trechos });
  },
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    const handler = routes[`${req.method} ${url.pathname}`];
    if (handler) return await handler(req, res, url.searchParams);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { erro: 'método' });
    // covers are replaced in place under the same name: images revalidate so a new cover shows at once
    if (url.pathname.startsWith('/midia/')) return serveFile(req, res, media(url.pathname.slice(7)), /\.(jpe?g|png|webp)$/i.test(url.pathname) ? 'private, no-cache' : 'private, max-age=3600');
    if (url.pathname.startsWith('/capa/')) return serveFile(req, res, await posterFor(media(url.pathname.slice(6))), 'private, max-age=86400');
    const file = url.pathname === '/' ? join(PUBLIC, 'index.html') : resolve(PUBLIC, '.' + decodeURIComponent(url.pathname));
    return serveFile(req, res, file.startsWith(PUBLIC + sep) ? file : null);
  } catch (e) {
    send(res, 500, { erro: String(e.message || e) });
  }
}).listen(PORT, HOST, () => console.log(`${config.nome} em http://${HOST}:${PORT} · ${catalog.length} vídeo(s)`));
