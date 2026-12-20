/**
 * What was decided about each video: verdicts, notes, chosen cover and title, and where and when it is scheduled.
 * One JSON file (data/estado.json), written whole through a temp file, so a crash never leaves it half written.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { HERE } from './config.mjs';

const DIR = `${HERE}/data/`;
const FILE = DIR + 'estado.json';
export const NETWORKS = ['youtube', 'instagram', 'tiktok', 'facebook'];

export async function loadState() {
  mkdirSync(DIR, { recursive: true });
  const saved = existsSync(FILE) ? JSON.parse(await readFile(FILE, 'utf8')) : {};
  return { itens: saved.itens || {} };
}

let writing = Promise.resolve();
export function saveState(state) {
  writing = writing.then(async () => {
    await writeFile(FILE + '.tmp', JSON.stringify(state, null, 1));
    await rename(FILE + '.tmp', FILE);
  });
  return writing;
}

/** Applies a partial change from the panel, keeping only known fields. */
export function patchItem(state, id, patch) {
  const item = (state.itens[id] ||= {});
  if ('notas' in patch) item.notas = String(patch.notas).slice(0, 4000);
  if ('capaEscolhida' in patch) item.capaEscolhida = /^[A-Z]$/.test(patch.capaEscolhida || '') ? patch.capaEscolhida : null;
  if ('tituloEscolhido' in patch) item.tituloEscolhido = String(patch.tituloEscolhido || '').trim().slice(0, 200) || null;
  if (Array.isArray(patch.agendamentos)) {
    item.agendamentos = patch.agendamentos
      .filter((a) => NETWORKS.includes(a.rede) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(a.quando))
      .map((a) => ({ rede: a.rede, quando: a.quando, link: String(a.link || '').slice(0, 500), status: a.status === 'publicado' ? 'publicado' : 'agendado' }))
      .sort((a, b) => a.quando.localeCompare(b.quando));
  }
  item.atualizado = new Date().toISOString();
  return item;
}

/** Validates notes from either a draft or a submitted review. */
export function normalizeAudioNotes(notasTempo) {
  return Array.isArray(notasTempo) ? notasTempo.slice(0, 50).filter((nota) =>
    nota && Number.isFinite(nota.tempo) && nota.tempo >= 0 && nota.tempo <= 86400 && typeof nota.texto === 'string' && nota.texto.trim())
    .map(({ tempo, palavra, texto }) => ({ tempo: Math.round(tempo * 1000) / 1000, palavra: String(palavra || '').slice(0, 100), texto: texto.trim().slice(0, 500) })) : [];
}

/**
 * One verdict from the approval queue. `versao` is the file's mtime when it was judged: a new render of the same
 * video goes back to the queue, and the history keeps every verdict with its comment.
 */
export function reviewItem(state, id, { decisao, comentario = '', motivos = [], notasTempo = [] }, versao, validMotivos) {
  if (!['aprovado', 'reprovado'].includes(decisao)) throw new Error('decisão inválida');
  comentario = String(comentario).trim().slice(0, 4000);
  notasTempo = normalizeAudioNotes(notasTempo);
  if (decisao === 'reprovado' && !comentario && !notasTempo.length) throw new Error('diga o motivo da reprovação');
  const item = (state.itens[id] ||= {});
  const revisao = { quando: new Date().toISOString(), decisao, comentario, motivos: motivos.filter((m) => validMotivos.includes(m)), versao, ...(notasTempo.length ? { notasTempo } : {}) };
  (item.revisoes ||= []).push(revisao);
  if (item.rascunhoAudio?.versao === versao) delete item.rascunhoAudio;
  item.atualizado = revisao.quando;
  return revisao;
}

/** Where a video stands: judged on its current render, or back in the queue. */
export function verdictOf(saved, modificado) {
  const last = saved?.revisoes?.at(-1);
  if (!last || (modificado && last.versao < modificado)) return 'pendente';
  return last.decisao;
}
