import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]$/, '');

const DEFAULTS = {
  nome: 'Estúdio de aprovação',
  porta: 4600,
  motivos: ['Voz', 'Texto', 'Visual', 'Ritmo', 'Som', 'Identidade do canal'],
  canais: [],
};

/** Reads estudio.config.json (or the file named by ESTUDIO_CONFIG); relative `raiz` paths resolve from the config's folder. */
export function loadConfig(file = process.env.ESTUDIO_CONFIG || resolve(HERE, 'estudio.config.json')) {
  if (!existsSync(file)) throw new Error(`Config não encontrada: ${file}`);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  const base = dirname(file);
  const canais = (saved.canais || []).map((c) => {
    if (!c.id || !/^[\w-]+$/.test(c.id)) throw new Error(`Canal com id inválido: ${JSON.stringify(c.id)}`);
    return { pastaPadrao: '^video-\\d+-', ...c, nome: c.nome || c.id, raiz: resolve(base, c.raiz) };
  });
  if (new Set(canais.map((c) => c.id)).size !== canais.length) throw new Error('Há canais com o mesmo id.');
  return { ...DEFAULTS, ...saved, canais };
}
