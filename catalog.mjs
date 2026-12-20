/**
 * Reads the channels' folders. One folder per video ("video-23-tema/") holding video.mp4 and, optionally:
 *   legenda.txt (first line = title), capa.jpg | capa-final.jpg, capa-A.jpg / capa-B.jpg (options to pick from),
 *   titulos.json ({ "opcoes": [...] }), referencia.json + referencia.jpg, marcadores.json, rotulo.txt, legenda.srt.
 * In the channel root: ordem-postagem.json and fora-do-painel.json (both optional).
 * The catalog is rebuilt from disk on every scan; decisions live apart (state.mjs), keyed by the ids made here.
 */

import { existsSync, statSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

const read = async (file) => (existsSync(file) ? (await readFile(file, 'utf8')).trim() : '');
const json = async (file, fallback) => { try { return JSON.parse((await read(file)) || 'null') ?? fallback; } catch { return fallback; } };
const titled = (name) => name.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const files = async (dir, ext) => (existsSync(dir) ? (await readdir(dir)).filter((f) => ext.test(f)).sort() : []);

/** The URL-style media path the panel uses: "@<channel>/<path inside its folder>". */
export const at = (canal, file) => `@${canal.id}/${relative(canal.raiz, file).split(sep).join('/')}`;

/** Resolves a panel media path to a file inside its channel's folder, refusing anything that climbs out of it. */
export function mediaFile(canais, path) {
  const m = /^@([\w-]+)\/(.+)$/.exec(path);
  const canal = m && canais.find((c) => c.id === m[1]);
  if (!canal) return null;
  const full = resolve(canal.raiz, m[2]);
  return full.startsWith(canal.raiz + sep) ? full : null;
}

async function scanCanal(canal) {
  if (!existsSync(canal.raiz)) return [];
  const pattern = new RegExp(canal.pastaPadrao);
  const postagem = (await json(join(canal.raiz, 'ordem-postagem.json'), {})).ordem || [];
  const fora = (await json(join(canal.raiz, 'fora-do-painel.json'), {})).pastas || [];
  const out = [];
  for (const folder of await readdir(canal.raiz, { withFileTypes: true })) {
    const dir = join(canal.raiz, folder.name);
    const isDir = folder.isDirectory() || (folder.isSymbolicLink() && statSync(dir, { throwIfNoEntry: false })?.isDirectory());
    if (!isDir || !pattern.test(folder.name) || fora.includes(folder.name)) continue;
    const video = join(dir, 'video.mp4');
    if (!existsSync(video)) continue;
    const stat = statSync(video);
    const legenda = await read(join(dir, 'legenda.txt'));
    const capaFile = ['capa-final.jpg', 'capa.jpg', 'capa.png'].map((n) => join(dir, n)).find(existsSync);
    const refImg = join(dir, 'referencia.jpg');
    const referencia = await json(join(dir, 'referencia.json'), null);
    const rotulo = await read(join(dir, 'rotulo.txt'));
    const titulo = legenda.split('\n')[0]?.trim() || titled(folder.name);
    const num = folder.name.split('-')[1];
    const vez = postagem.findIndex((p) => String(p.video) === num);
    out.push({
      id: `${canal.id}:video/${folder.name}`, projeto: canal.id, tipo: 'video', nome: folder.name, serie: canal.nome,
      titulo: rotulo ? `${rotulo} · ${titulo}` : titulo, legenda, video: at(canal, video), capa: at(canal, capaFile || video),
      referencia: referencia ? { ...referencia, capa: existsSync(refImg) ? at(canal, refImg) : null } : null,
      marcadores: await json(join(dir, 'marcadores.json'), []),
      postagem: vez < 0 ? null : vez + 1, formato: vez < 0 ? null : postagem[vez].formato || null,
      dataPensada: vez >= 0 && /\d/.test(postagem[vez].data || '') ? postagem[vez].data : null,
      titulos: (await json(join(dir, 'titulos.json'), {})).opcoes || [],
      capas: (await files(dir, /^capa-[A-Z]\.(jpe?g|png)$/i)).map((f) => ({ opcao: f.slice(5, 6).toUpperCase(), capa: at(canal, join(dir, f)) })),
      criado: Math.round(Math.min(stat.birthtimeMs || stat.mtimeMs, stat.mtimeMs)), modificado: Math.round(stat.mtimeMs),
    });
  }
  return out;
}

export async function scanCatalog(canais) {
  return (await Promise.all(canais.map(scanCanal))).flat();
}

/** Folder of an item inside its channel. */
export const folderOf = (canais, item) => join(canais.find((c) => c.id === item.projeto)?.raiz || '', item.nome);

/** SRT cues as caption chunks: [{ inicio, fim, texto }] in seconds. */
export function parseSrt(text) {
  const time = (s) => { const [h, m, rest] = s.trim().replace(',', '.').split(':'); return +h * 3600 + +m * 60 + parseFloat(rest); };
  return text.replace(/\r/g, '').split(/\n\n+/).flatMap((block) => {
    const lines = block.split('\n').filter(Boolean);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) return [];
    const [a, b] = lines[at].split('-->');
    return [{ inicio: time(a), fim: time(b), texto: lines.slice(at + 1).join(' ').replace(/<[^>]+>/g, '').trim() }];
  }).filter((c) => c.texto);
}
