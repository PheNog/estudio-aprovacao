import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { mediaFile, parseSrt, scanCatalog } from '../catalog.mjs';
import { loadConfig } from '../config.mjs';
import { normalizeAudioNotes, patchItem, reviewItem, verdictOf } from '../state.mjs';

const config = loadConfig(resolve(import.meta.dirname, '../estudio.config.json'));
const MOTIVOS = ['Voz', 'Texto'];

test('catálogo lê os vídeos do canal de exemplo', async () => {
  const items = await scanCatalog(config.canais);
  assert.equal(items.length, 2);
  const [first] = items.sort((a, b) => a.nome.localeCompare(b.nome));
  assert.equal(first.titulo, 'Como montar um canal do zero');
  assert.equal(first.postagem, 1);
  assert.equal(first.capas.length, 2);
  assert.equal(first.titulos.length, 2);
  assert.equal(first.marcadores.length, 3);
});

test('mídia fora da pasta do canal é recusada', () => {
  assert.ok(mediaFile(config.canais, '@canal-demo/video-01-primeiro-teste/video.mp4'));
  assert.equal(mediaFile(config.canais, '@canal-demo/../../config.mjs'), null);
  assert.equal(mediaFile(config.canais, '@outro/x.mp4'), null);
});

test('reprovar exige motivo; render novo volta para pendente', () => {
  const state = { itens: {} };
  assert.throws(() => reviewItem(state, 'a', { decisao: 'reprovado' }, 100, MOTIVOS), /motivo/);
  reviewItem(state, 'a', { decisao: 'reprovado', comentario: 'voz errada', motivos: ['Voz', 'Inventado'] }, 100, MOTIVOS);
  assert.equal(state.itens.a.revisoes[0].motivos.length, 1);
  assert.equal(verdictOf(state.itens.a, 100), 'reprovado');
  assert.equal(verdictOf(state.itens.a, 200), 'pendente');
  reviewItem(state, 'a', { decisao: 'aprovado' }, 200, MOTIVOS);
  assert.equal(verdictOf(state.itens.a, 200), 'aprovado');
});

test('notas e agendamentos inválidos são descartados', () => {
  assert.equal(normalizeAudioNotes([{ tempo: -1, texto: 'x' }, { tempo: 3, texto: ' ok ' }]).length, 1);
  const state = { itens: {} };
  patchItem(state, 'a', { agendamentos: [{ rede: 'youtube', quando: '2026-12-25T11:00' }, { rede: 'orkut', quando: '2026-12-25T11:00' }, { rede: 'youtube', quando: 'amanhã' }] });
  assert.equal(state.itens.a.agendamentos.length, 1);
});

test('SRT vira trechos em segundos', () => {
  const [a] = parseSrt('1\n00:00:01,500 --> 00:00:03,000\nOlá <i>mundo</i>\n');
  assert.deepEqual(a, { inicio: 1.5, fim: 3, texto: 'Olá mundo' });
});
