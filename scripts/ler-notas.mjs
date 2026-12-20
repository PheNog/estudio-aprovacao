// node scripts/ler-notas.mjs <canal-id> [pasta-do-video]: imprime as notas da última reprovação de cada vídeo reprovado
// (ou só do vídeo pedido), para quem for corrigir. Lê o revisoes.jsonl que o painel grava na pasta do canal.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig } from '../config.mjs';

const [canalId, only] = process.argv.slice(2);
const config = loadConfig();
const canal = config.canais.find((c) => c.id === canalId);
if (!canal) { console.error(`Uso: node scripts/ler-notas.mjs <canal-id> [pasta-do-video]\nCanais: ${config.canais.map((c) => c.id).join(', ')}`); process.exit(1); }
const log = join(canal.raiz, 'revisoes.jsonl');
if (!existsSync(log)) { console.log('Nenhuma revisão ainda.'); process.exit(0); }

const last = new Map();
for (const line of readFileSync(log, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(line); last.set(r.slug, r); }
const time = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let shown = 0;
for (const [slug, r] of last) {
  if (only ? slug !== only : r.decisao !== 'reprovado') continue;
  shown++;
  console.log(`\n${slug} · ${r.decisao.toUpperCase()} em ${r.quando}${r.motivos?.length ? ` · ${r.motivos.join(', ')}` : ''}`);
  if (r.comentario) console.log(`  ${r.comentario}`);
  for (const n of r.notasTempo || []) console.log(`  ${time(n.tempo)}${n.palavra ? ` "${n.palavra}"` : ''}: ${n.texto}`);
}
if (!shown) console.log(only ? 'Esse vídeo não tem revisão.' : 'Nenhum vídeo reprovado.');
