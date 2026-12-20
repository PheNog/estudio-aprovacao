const NETS = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
const SHORT = { youtube: 'YT', instagram: 'IG', tiktok: 'TT', facebook: 'FB' };

let full = { projetos: [], itens: [], motivos: [] };
let data = full;
let byId = new Map();
const ui = JSON.parse(localStorageGet('estudio-ui') || '{}');
ui.videos ||= { status: 'todos', q: '' };
ui.projeto ||= '';

function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function remember() { try { localStorage.setItem('estudio-ui', JSON.stringify(ui)); } catch { /* private mode */ } }

/** Tiny element builder: h('div.cls', {attrs}, ...children). */
function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const icon = (d) => h('span', { html: `<svg viewBox="0 0 24 24">${d}</svg>` }).firstChild;
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>', trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
};

function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: opts.body && !(opts.body instanceof Blob) ? { 'Content-Type': 'application/json' } : undefined });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.erro || `Erro ${r.status}`);
  return out;
}

// The panel checks for new renders every 30 s and redraws only when something changed and you are not typing or
// looking at an item, so it never pulls the page out from under you.
let signature = '';
const signOf = (d) => d.itens.map((i) => `${i.id}:${i.modificado}:${i.atualizado || ''}`).join('|');
const watching = () => [...document.querySelectorAll('#view video')].some((v) => !v.paused || (v.currentTime > 0 && !v.ended));
const unsentReview = () => [...document.querySelectorAll('#view .review textarea')].some((t) => t.value.trim()) || !!document.querySelector('#view .review .chip[aria-pressed="true"]');
const busyEditing = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || drawer.getAttribute('aria-hidden') === 'false' || watching() || unsentReview();

async function load() {
  full = await api('/api/conteudo');
  const sig = signOf(full);
  if (sig !== signature && (!signature || !busyEditing())) {
    signature = sig;
    applyProject();
    badge();
    render();
  }
  clearTimeout(load.auto);
  load.auto = setTimeout(() => document.visibilityState === 'visible' ? load().catch(() => {}) : (load.auto = setTimeout(load, 30000)), 30000);
}

/** Every view works on one project: its items and its references. */
function applyProject() {
  if (!full.projetos.some((p) => p.id === ui.projeto)) ui.projeto = full.projetos[0]?.id || '';
  data = { ...full, itens: full.itens.filter((x) => x.projeto === ui.projeto) };
  byId = new Map(data.itens.map((i) => [i.id, i]));
  document.getElementById('marca').textContent = full.nome || 'Estúdio';
  document.title = `${full.nome || 'Estúdio'} · ${full.projetos.find((p) => p.id === ui.projeto)?.nome || ''}`;
  const pick = document.getElementById('projeto');
  pick.replaceChildren(...full.projetos.map((p) => h('option', { value: p.id, selected: p.id === ui.projeto }, p.nome)));
}
document.getElementById('projeto').addEventListener('change', (e) => { ui.projeto = e.target.value; remember(); applyProject(); badge(); closeDrawer(); render(); });

const media = (p) => '/midia/' + p.split('/').map(encodeURIComponent).join('/');
const mediaV = (i) => media(i.video) + (i.modificado ? '?v=' + encodeURIComponent(i.modificado) : '');
const cover = (p) => '/capa/' + p.split('/').map(encodeURIComponent).join('/');
const now = () => new Date();
const isPast = (a) => new Date(a.quando) < now() || a.status === 'publicado';
const sched = (i) => i.agendamentos || [];
const future = (i) => sched(i).filter((a) => !isPast(a));
function statusOf(i) {
  if (future(i).length) return 'agendado';
  if (sched(i).length) return 'publicado';
  return 'livre';
}
const fmtDay = (d) => d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtTime = (s) => s.slice(11, 16);
const titleOf = (i) => i.titulo;

function netChips(i, compact) {
  const s = sched(i);
  if (!s.length) return h('span.none', 'Sem agendamento');
  const seen = new Map();
  for (const a of s) { const k = a.rede; const prev = seen.get(k); if (!prev || (!isPast(a) && isPast(prev))) seen.set(k, a); }
  return [...seen.values()].map((a) => h(`span.net.${a.rede}${isPast(a) ? '.done' : ''}`, { title: `${NETS[a.rede]} · ${a.quando.replace('T', ' ')}` }, h('span', compact ? SHORT[a.rede] : `${SHORT[a.rede]} ${a.quando.slice(8, 10)}/${a.quando.slice(5, 7)}`)));
}

function tile(i) {
  const img = h('img', { src: i.capa ? (/\.(jpe?g|png|webp)$/i.test(i.capa) ? media(i.capa) : cover(i.capa)) : '', alt: '', loading: 'lazy', decoding: 'async' });
  const thumb = h('div.thumb', img,
    h('div.flags', i.fila === 'aprovado' ? h('span.flag.ok', 'Aprovado') : i.fila === 'reprovado' ? h('span.flag.bad', 'Reprovado') : null,
      i.postagem ? h('span.flag.n', `nº ${i.postagem}`) : null));
  const el = h(`button.tile${i.fila === 'aprovado' ? '.ok' : ''}`, { type: 'button', onclick: () => openItem(i.id) }, thumb,
    h('div.meta', h('div.t', titleOf(i)), h('div.s', i.serie), h('div.nets', netChips(i, false))));
  const src = i.video;
  if (src && matchMedia('(hover: hover)').matches) {
    let v;
    el.addEventListener('mouseenter', () => {
      v ||= thumb.insertBefore(h('video', { muted: true, loop: true, playsinline: true, preload: 'none', src: media(src) }), thumb.querySelector('.flags'));
      v.muted = true;
      v.play().then(() => v.classList.add('ready')).catch(() => {});
    });
    el.addEventListener('mouseleave', () => v?.pause());
  }
  return el;
}

function seg(options, value, onpick) {
  return h('div.seg', { role: 'group' }, options.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => onpick(v) }, label)));
}

function filtered(list, f) {
  const q = (f.q || '').toLowerCase();
  return sorted(list.filter((i) => (f.status === 'todos' || (f.status === 'aprovado' ? i.fila === 'aprovado' : f.status === 'nao-agendado' ? statusOf(i) !== 'agendado' : statusOf(i) === f.status))
    && (!q || `${i.titulo} ${i.nome} ${i.legenda} ${i.notas || ''}`.toLowerCase().includes(q))), f.ordem);
}

// "Updated" counts both a new render of the file and a change made in the panel (approval, notes, schedule).
function sorted(list, ordem) {
  if (ordem === 'recentes') return [...list].sort((a, b) => (b.criado || 0) - (a.criado || 0));
  if (ordem === 'atualizados') return [...list].sort((a, b) => touched(b) - touched(a));
  return list;
}

function toolbar(f, onchange) {
  const search = h('input', { type: 'search', placeholder: 'Buscar por título, legenda, nota…', value: f.q, 'aria-label': 'Buscar' });
  search.addEventListener('input', () => { f.q = search.value; onchange(true); });
  const ordem = h('select.pick', { 'aria-label': 'Ordem', onchange: (e) => { f.ordem = e.target.value; onchange(); } },
    [['padrao', 'Ordem padrão'], ['recentes', 'Mais recentes'], ['atualizados', 'Atualizados por último']].map(([v, l]) => h('option', { value: v, selected: v === (f.ordem || 'padrao') }, l)));
  return h('div.toolbar', h('label.search', icon(ICONS.search), search), ordem,
    seg([['todos', 'Todos'], ['agendado', 'Agendados'], ['nao-agendado', 'Não agendados'], ['publicado', 'Já saíram'], ['aprovado', 'Aprovados']], f.status, (v) => { f.status = v; onchange(); }));
}

/* ---------- Views ---------- */

function viewAgenda() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const all = data.itens.flatMap((i) => sched(i).map((a) => ({ a, i })));
  const upcoming = all.filter(({ a }) => !isPast(a));
  const nets = Object.keys(NETS).map((n) => [n, upcoming.filter(({ a }) => a.rede === n).length]).filter(([, c]) => c);
  const lastDay = upcoming.reduce((m, { a }) => (a.quando > m ? a.quando : m), '');
  const days = [];
  for (let d = -1; d < 21; d++) {
    const day = new Date(start); day.setDate(day.getDate() + d);
    const key = day.toLocaleDateString('sv-SE');
    const items = all.filter(({ a }) => a.quando.startsWith(key)).sort((x, y) => x.a.quando.localeCompare(y.a.quando));
    if (!items.length && d > 0) continue;
    const groups = new Map();
    for (const { a, i } of items) { const k = `${fmtTime(a.quando)}|${i.id}`; groups.set(k, [...(groups.get(k) || []), a]); }
    days.push(h(`section.day${d === 0 ? '.today' : ''}`,
      h('div.day-label', h('b', String(day.getDate()).padStart(2, '0')), h('span', d === 0 ? 'hoje' : day.toLocaleDateString('pt-BR', { weekday: 'long' }))),
      items.length ? h('div.slots', [...groups.entries()].map(([k, as]) => {
        const i = byId.get(k.split('|')[1]);
        return h(`button.slot${as.every(isPast) ? '.past' : ''}`, { type: 'button', onclick: () => openItem(i.id) },
          h('img', { src: /\.(jpe?g|png|webp)$/i.test(i.capa) ? media(i.capa) : cover(i.capa), alt: '', loading: 'lazy' }),
          h('div', h('div.when', `${k.split('|')[0]} · ${i.serie}`), h('div.t', titleOf(i)), h('div.nets', as.map((a) => h(`span.net.${a.rede}${isPast(a) ? '.done' : ''}`, h('span', SHORT[a.rede]))))));
      })) : h('div.none', 'Nada agendado.')));
  }
  return [
    h('div.head', h('div', h('h1', 'Agenda de ', h('em', 'conteúdo')), h('p.sub', 'Tudo o que está agendado, dia a dia. Clique num vídeo para ver, mudar o agendamento ou a legenda.'))),
    h('div.stats',
      h('div.stat', h('b', upcoming.length), h('span', 'publicações agendadas')),
      ...nets.map(([n, c]) => h('div.stat', h('b', c), h('span', `no ${NETS[n]}`))),
      h('div.stat', h('b', lastDay ? `${lastDay.slice(8, 10)}/${lastDay.slice(5, 7)}` : '—'), h('span', 'último dia com post')),
      h('div.stat', h('b', data.itens.filter((i) => !sched(i).length).length), h('span', 'vídeos sem agendamento'))),
    days,
  ];
}

function viewVideos() {
  const f = ui.videos;
  const pool = data.itens;
  const grid = h('div.grid');
  const count = h('span.count');
  const fill = () => { const list = filtered(pool, f); grid.replaceChildren(...(list.length ? list.map(tile) : [h('p.empty', 'Nenhum vídeo neste filtro.')])); count.textContent = `${list.length} de ${pool.length}`; remember(); };
  const bar = toolbar(f, (soft) => (soft ? fill() : render()));
  bar.append(count);
  fill();
  return [
    h('div.head', h('div', h('h1', 'Vídeos'), h('p.sub', 'Todos os vídeos do canal. Passe o mouse para ver; clique para agendar, ver a legenda ou anotar.'))),
    bar, grid,
  ];
}

const fmtDate = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
function viewAprovacao() {
  const f = (ui.fila ||= { aba: 'pendente' });
  const pool = data.itens;
  const list = pool.filter((i) => i.fila === f.aba).sort((a, b) => (a.postagem ?? 999) - (b.postagem ?? 999) || a.nome.localeCompare(b.nome, 'pt', { numeric: true })
    || (f.aba === 'pendente' ? (a.modificado || 0) - (b.modificado || 0) : touched(b) - touched(a)));
  const n = (k) => pool.filter((i) => i.fila === k).length;
  return [
    h('div.head', h('div', h('h1', 'Aprovação'), h('p.sub', 'Cada vídeo passa por aqui antes de ir ao ar. Reprovar pede o motivo: o comentário e as notas no tempo ficam salvos para quem for corrigir.')),
      seg([['pendente', `Pendentes · ${n('pendente')}`], ['reprovado', `Reprovados · ${n('reprovado')}`], ['aprovado', `Aprovados · ${n('aprovado')}`]], f.aba, (v) => { f.aba = v; remember(); render(); })),
    list.length ? h('div.reviews', list.map(reviewCard)) : h('p.empty', f.aba === 'pendente' ? 'Nada esperando aprovação.' : 'Nenhum aqui.'),
  ];
}

const TAB_LABEL = { pendente: 'Pendentes', reprovado: 'Reprovados', aprovado: 'Aprovados' };
function bumpTab(fila, by) {
  const label = TAB_LABEL[fila];
  const tab = [...document.querySelectorAll('#view .head button')].find((b) => b.textContent.startsWith(`${label} · `));
  if (tab) tab.textContent = `${label} · ${Math.max(0, Number(tab.textContent.split(' · ')[1]) + by)}`;
}

const reviewTime = (time) => `${Math.floor(time / 60)}:${(time % 60).toFixed(2).padStart(5, '0')}`;

/** Timeline and audio transcript for the same render reviewed by the card. */
function detailedReview(item, video, notes, saveDraft) {
  let target = null;
  const stamp = h('span', reviewTime(0));
  const input = h('textarea.in', { rows: 2, maxlength: 500, 'aria-label': 'Nota de áudio', placeholder: 'O que a voz errou neste ponto?' });
  const timeline = h('input', { type: 'range', min: 0, max: 0, step: 0.01, value: 0, 'aria-label': 'Tempo do vídeo' });
  const showTarget = ({ tempo, palavra }) => {
    stamp.textContent = reviewTime(tempo) + (palavra ? ' · ' + palavra : '');
  };
  const mark = (tempo, palavra = cueAt(tempo)) => {
    target = { tempo, palavra };
    video.pause();
    video.currentTime = tempo;
    showTarget(target);
    input.focus();
  };
  timeline.addEventListener('change', () => mark(Number(timeline.value)));
  const pins = h('div.timeline-pins');
  const pinTipo = (m) => (['atencao', 'corrigido'].includes(m.tipo) ? m.tipo : 'insercao');
  const pinIcone = (m) => ({ atencao: '!', corrigido: '✓' })[m.tipo] || '★';
  const pinNome = (m) => ({ atencao: 'Ponto de atenção', corrigido: 'Corrigido' })[m.tipo] || 'Inserção';
  const drawPins = () => {
    const total = video.duration;
    if (!Number.isFinite(total) || !total) return;
    // corrigido (dono, 15/12): balão verde no ponto e faixa verde na barra cobrindo a cena corrigida (t até fim)
    const faixas = (item.marcadores || []).filter((m) => m.tipo === 'corrigido' && m.t <= total).map((m) => h('span.timeline-range', {
      style: `left:${(m.t / total) * 100}%;width:${Math.max(((Math.min(m.fim ?? m.t + 3, total) - m.t) / total) * 100, 0.4)}%`,
    }));
    pins.replaceChildren(...faixas, ...(item.marcadores || []).filter((m) => m.t <= total).map((m) => h('button.timeline-pin.' + pinTipo(m), {
      type: 'button', style: `left:${(m.t / total) * 100}%`, title: reviewTime(m.t) + ' · ' + m.texto,
      'aria-label': pinNome(m) + ' em ' + reviewTime(m.t) + ': ' + m.texto,
      onclick: () => mark(m.t),
    }, pinIcone(m))));
  };
  video.addEventListener('loadedmetadata', drawPins);
  const pinList = (item.marcadores || []).length ? h('div.timeline-legend', ...item.marcadores.map((m) => h('button.chip.' + pinTipo(m), {
    type: 'button', onclick: () => mark(m.t),
  }, pinIcone(m) + ' ' + reviewTime(m.t).replace(/\.\d+$/, '') + ' ' + m.texto))) : null;
  const clock = h('span.audio-clock', '0:00.00 / —');
  let transcript = [];
  let active = -1;
  const cueIndex = (tempo) => {
    // Find the current word after normal playback or a jump in either direction.
    let low = 0, high = transcript.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (transcript[mid].inicio <= tempo) low = mid + 1;
      else high = mid;
    }
    let current = low - 1;
    if (transcript[current]?.fim !== undefined) {
      while (current > 0 && transcript[current - 1].fim > tempo) current--;
      if (transcript[current].fim <= tempo) current = -1;
    }
    return current;
  };
  const cueAt = (tempo) => transcript[cueIndex(tempo)]?.texto;
  const sync = () => {
    if (!panel.open) return;
    timeline.max = Number.isFinite(video.duration) ? video.duration : 0;
    timeline.value = video.currentTime;
    if (!pins.children.length) drawPins();
    clock.textContent = reviewTime(video.currentTime) + ' / ' + (video.duration ? reviewTime(video.duration) : '—');
    const current = cueIndex(video.currentTime);
    if (!target) showTarget({ tempo: video.currentTime, palavra: transcript[current]?.texto });
    if (current === active) return;
    words.children[active]?.removeAttribute('aria-current');
    active = current;
    const word = words.children[active];
    if (!word) return;
    word.setAttribute('aria-current', 'true');
    const visible = words.getBoundingClientRect();
    const bounds = word.getBoundingClientRect();
    if (bounds.top < visible.top || bounds.bottom > visible.bottom) {
      words.scrollTop += bounds.top - visible.top - words.clientHeight / 3;
    }
  };
  video.addEventListener('loadedmetadata', sync);
  video.addEventListener('timeupdate', sync);
  const list = h('div');
  const draw = () => list.replaceChildren(...notes.map((note, index) => h('div.row.audio-note',
    h('button.chip', { type: 'button', onclick: () => mark(note.tempo, note.palavra) }, reviewTime(note.tempo)),
    h('span', note.palavra ? note.palavra + ' · ' + note.texto : note.texto),
    h('button.btn.ghost', { type: 'button', onclick: () => {
      Object.assign(note, { tempo: video.currentTime, palavra: cueAt(video.currentTime) });
      saveDraft(); draw();
    } }, 'Mover para o tempo atual'),
    h('button.btn.ghost', { type: 'button', 'aria-label': 'Remover nota em ' + reviewTime(note.tempo), onclick: () => {
      notes.splice(index, 1); saveDraft(); draw();
    } }, 'Remover'))));
  draw();
  const words = h('div.audio-words');
  const script = h('div.audio-script');
  const transcriptButton = h('button.btn', { type: 'button', onclick: async () => {
    transcriptButton.disabled = true;
    words.textContent = 'Carregando a legenda…';
    try {
      const result = await api('/api/transcricao?id=' + encodeURIComponent(item.id));
      transcript = result.trechos || result.palavras || [];
      if (result.trechos) transcriptButton.hidden = true;
      words.replaceChildren(...transcript.map((word) => h('button.audio-word', {
        type: 'button', title: reviewTime(word.inicio), onclick: () => mark(word.inicio, word.texto),
      }, word.texto)));
      if (!words.children.length) words.textContent = 'Legenda vazia.';
      sync();
    } catch (error) {
      words.textContent = error.message;
      transcriptButton.disabled = false;
    }
  } }, 'Carregar legenda');
  const addNote = () => {
    if (notes.length >= 50) { toast('Limite de 50 notas por revisão'); return false; }
    const tempo = target?.tempo ?? video.currentTime;
    notes.push({ tempo, palavra: target?.palavra || cueAt(tempo), texto: input.value.trim() });
    target = null;
    sync();
    input.value = '';
    saveDraft(); draw();
    return true;
  };
  const panel = h('details.falas.audio-review', h('summary', 'Aprovação detalhada'),
    h('div.row.audio-timeline', h('div.timeline-wrap', pins, timeline), clock, h('button.btn', { type: 'button', onclick: () => mark(video.currentTime) }, 'Marcar tempo atual')),
    pinList,
    h('div.row', transcriptButton), words, script,
    h('div.field', h('span.label', 'Nota de áudio', stamp), input,
      h('button.btn', { type: 'button', onclick: () => { if (input.value.trim()) addNote(); else input.focus(); } }, 'Adicionar nota')), list);
  panel.keepTyped = () => !input.value.trim() || addNote();
  panel.open = true;
  panel.addEventListener('toggle', () => {
    if (!panel.open) return;
    if (video.preload === 'none') video.preload = 'metadata';
    active = -2;
    sync();
    if (!transcriptButton.disabled) transcriptButton.click();
  });
  return panel;
}

function reviewCard(i) {
  const draftKey = 'estudio-audio:' + i.id + ':' + i.modificado;
  const localDraft = localStorageGet(draftKey);
  let notesTempo = i.rascunhoAudio && i.rascunhoAudio.versao === i.modificado ? (i.rascunhoAudio.notasTempo || []).slice() : [];
  try { if (localDraft) notesTempo = JSON.parse(localDraft); } catch { /* stale draft */ }
  if (!Array.isArray(notesTempo)) notesTempo = [];
  let savingDraft = Promise.resolve();
  const saveDraft = () => {
    const snapshot = JSON.stringify(notesTempo);
    try { localStorage.setItem(draftKey, snapshot); } catch { /* private mode */ }
    savingDraft = savingDraft.then(() => api('/api/notas-audio?id=' + encodeURIComponent(i.id), {
      method: 'PUT', body: JSON.stringify({ versao: i.modificado, notasTempo: JSON.parse(snapshot) }),
    })).then(() => {
      i.rascunhoAudio = { versao: i.modificado, notasTempo: JSON.parse(snapshot) };
      try { if (localStorageGet(draftKey) === snapshot) localStorage.removeItem(draftKey); } catch { /* private mode */ }
    }).catch((error) => toast('Rascunho local. ' + error.message));
  };
  if (localDraft) saveDraft();
  const picked = new Set();
  const chips = h('div.chips', { role: 'group', 'aria-label': 'Motivos' }, (data.motivos || []).map((m) => h('button.chip', { type: 'button', 'aria-pressed': 'false',
    onclick: (e) => { picked.has(m) ? picked.delete(m) : picked.add(m); e.currentTarget.setAttribute('aria-pressed', String(picked.has(m))); } }, m)));
  const note = h('textarea.in', { rows: 3, placeholder: 'Por que aprovou, ou o que corrigir. Ex.: "a voz errou o nome aqui", "o corte ficou brusco"…', 'aria-label': 'Comentário' });
  const decide = async (decisao) => {
    if (detailed && !detailed.keepTyped()) return;
    if (decisao === 'reprovado' && !note.value.trim() && !notesTempo.length) { note.focus(); return toast('Diga o motivo da reprovação'); }
    try {
      await savingDraft;
      const out = await api('/api/revisao?id=' + encodeURIComponent(i.id), { method: 'POST', body: JSON.stringify({ decisao, comentario: note.value, motivos: [...picked], versao: i.modificado, notasTempo: notesTempo }) });
      try { localStorage.removeItem(draftKey); } catch { /* private mode */ }
      const from = i.fila;
      Object.assign(i, out.item);
      toast(decisao === 'aprovado' ? 'Aprovado' : 'Reprovado, o motivo ficou salvo');
      badge();
      // Only this card leaves: redrawing the list would restart the other videos and wipe comments being written.
      const list = card.parentElement;
      card.remove();
      if (list && !list.children.length) list.replaceWith(h('p.empty', 'Nenhum aqui.'));
      bumpTab(from, -1); bumpTab(i.fila, 1);
    } catch (e) { toast(e.message); }
  };
  const history = (i.revisoes || []).slice().reverse().map((r) => h(`div.rv-hist.${r.decisao}`,
    h('b', r.decisao === 'aprovado' ? 'Aprovado' : 'Reprovado'), ` em ${new Date(r.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`,
    r.motivos?.length ? ` · ${r.motivos.join(', ')}` : '', r.comentario ? h('div', r.comentario) : null,
    ...(r.notasTempo || []).map((nota) => h('div', reviewTime(nota.tempo), ' · ', nota.palavra ? nota.palavra + ' · ' : '', nota.texto))));
  const video = i.video ? h('video', {
    src: mediaV(i), controls: true, playsinline: true, preload: 'none',
    poster: /\.(jpe?g|png)$/i.test(i.capa) ? media(i.capa) : cover(i.capa),
  }) : null;
  const detailed = video ? detailedReview(i, video, notesTempo, saveDraft) : null;
  const card = h(video ? 'article.review.review-wide' : 'article.review',
    reviewTop(i),
    h('div.rv-video', video),
    h('div.rv-body',
      h('div', h('h3', titleOf(i)), h('div.rv-meta', [i.serie, i.postagem ? `nº ${i.postagem} a postar${i.formato ? ' · ' + i.formato : ''}` : null].filter(Boolean).join(' · '))),
      refCompare(i),
      h('div.field', h('span.label', 'Motivos'), chips),
      h('div.field', h('span.label', 'Comentário'), note),
      h('div.row.rv-actions', i.fila !== 'reprovado' ? h('button.btn.bad', { type: 'button', onclick: () => decide('reprovado') }, 'Reprovar') : null,
        i.fila !== 'aprovado' ? h('button.btn.primary', { type: 'button', onclick: () => decide('aprovado') }, 'Aprovar') : null),
      history.length ? h('div.field', h('span.label', 'Histórico'), history) : null),
    detailed);
  video?.addEventListener('loadedmetadata', () => {
    card.classList.toggle('review-wide', video.videoWidth > video.videoHeight);
  });
  return card;
}

function reviewTop(i) {
  const r = i.referencia;
  const dia = h(`b${i.dataPensada ? '' : '.vazio'}`, i.dataPensada || 'sem data');
  return h('header.rv-topo',
    h('div', h('span.label', 'Título da referência'),
      r?.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.titulo) : h('b', r?.titulo || 'sem referência')),
    h('div.rv-data', h('span.label', 'Data pensada'), dia));
}

/** Reference cover and title beside ours, so the episode is judged against what it was modelled on. */
function refCompare(i) {
  const r = i.referencia;
  const side = (rotulo, capa, titulo, extra) => h('figure.rv-ref-side',
    h('span.label', rotulo),
    capa ? h('img', { src: media(capa), alt: `Capa: ${titulo}`, loading: 'lazy' }) : h('div.rv-ref-empty', 'sem capa'),
    h('figcaption', titulo ? h('b', titulo) : null, extra ? h('span.rv-meta', extra) : null));
  const atual = i.legenda?.split('\n')[0]?.trim();
  const titulos = [...new Set([atual, ...(i.titulos || [])].map((t) => t?.trim()).filter(Boolean))];
  const box = h('div.field.rv-ref');
  const escolher = async (campo, valor, aviso) => {
    const novo = i[campo] === valor ? null : valor;
    try { await patch(i.id, { [campo]: novo }); i[campo] = novo; toast(novo ? aviso : 'Escolha desfeita'); draw(); } catch (e) { toast(e.message); }
  };
  const botao = (on, texto, onclick) => h(`button.btn.rv-pick${on ? '.primary' : ''}`, { type: 'button', 'aria-pressed': String(on), onclick }, texto);
  let digitando = false;
  const outroTitulo = () => {
    const meu = i.tituloEscolhido && !titulos.includes(i.tituloEscolhido) ? i.tituloEscolhido : null;
    if (!digitando) {
      return h(`div.rv-titulo${meu ? '.on' : ''}`, h('b', meu || 'OUTRO'), h('div.row',
        meu ? botao(false, 'Editar', () => abrir()) : null,
        botao(!!meu, meu ? '✓ Título escolhido' : 'Digitar outro título', () => (meu ? escolher('tituloEscolhido', meu) : abrir()))));
    }
    const campo = h('input.in', { type: 'text', maxlength: 200, value: meu || '', placeholder: 'Digite o título', 'aria-label': 'Outro título' });
    const conta = h('span.rv-meta');
    const contar = () => { conta.textContent = `${campo.value.trim().length} de 100 caracteres`; };
    campo.addEventListener('input', contar);
    contar();
    const fechar = () => { digitando = false; draw(); };
    const salvar = () => {
      const t = campo.value.trim();
      if (!t) return campo.focus();
      if (t.length > 100) return toast('O YouTube aceita até 100 caracteres no título');
      digitando = false;
      if (t === i.tituloEscolhido) return draw();
      escolher('tituloEscolhido', t, 'Título escolhido');
    };
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); salvar(); } if (e.key === 'Escape') fechar(); });
    return h('div.rv-titulo.rv-outro', h('div.rv-campo', campo, conta), h('div.row', h('button.btn.ghost', { type: 'button', onclick: fechar }, 'Cancelar'), h('button.btn.primary', { type: 'button', onclick: salvar }, 'Usar este título')));
  };
  const abrir = () => { digitando = true; draw(); box.querySelector('.rv-outro input')?.focus(); };
  const draw = () => {
    const nossas = i.capas?.length > 1
      ? i.capas.map((c) => {
        const on = i.capaEscolhida === c.opcao;
        const fig = side(`Capa ${c.opcao}`, c.capa, null, botao(on, on ? `✓ Capa ${c.opcao} escolhida` : `Escolher a capa ${c.opcao}`, () => escolher('capaEscolhida', c.opcao, `Capa ${c.opcao} escolhida`)));
        fig.classList.toggle('on', on);
        return fig;
      })
      : [side('Nosso', /\.(jpe?g|png)$/i.test(i.capa) ? i.capa : null, titleOf(i))];
    box.replaceChildren(
      r ? side('Referência', r.capa, r.titulo, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, r.canal || 'abrir no YouTube') : r.canal)
        : h('figure.rv-ref-side', h('span.label', 'Referência'), h('div.rv-ref-empty', 'sem referencia.json na pasta do episódio')),
      ...nossas,
      i.capas?.length > 1 || titulos.length ? h('div.rv-titulos', h('span.label', 'Título'), titulos.map((t) => {
        const on = i.tituloEscolhido === t;
        return h(`div.rv-titulo${on ? '.on' : ''}`, h('b', t), botao(on, on ? '✓ Título escolhido' : 'Escolher este título', () => escolher('tituloEscolhido', t, 'Título escolhido')));
      }), outroTitulo()) : '');
  };
  draw();
  return box;
}

function badge() {
  const n = data.itens.filter((i) => i.fila === 'pendente').length;
  const b = document.getElementById('fila-n');
  b.hidden = !n;
  b.textContent = n;
}

const drawer = document.getElementById('drawer');
const drawerBody = document.getElementById('drawer-body');
let lastFocus = null;
function openDrawer(content, title) {
  lastFocus = document.activeElement;
  drawerBody.replaceChildren(h('div.dhead', h('h3#drawer-title', title), h('button.btn.icon.ghost', { type: 'button', 'aria-label': 'Fechar', 'data-close': true }, icon(ICONS.x))), content);
  drawer.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  drawerBody.querySelector('[data-close]').focus();
}
function closeDrawer() {
  if (drawer.getAttribute('aria-hidden') === 'true') return;
  drawerBody.querySelectorAll('video,audio').forEach((m) => m.pause());
  drawer.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (location.hash.includes('/')) history.replaceState(null, '', '#' + location.hash.slice(1).split('/')[0]);
  lastFocus?.focus?.();
}
drawer.addEventListener('click', (e) => e.target.closest('[data-close]') && closeDrawer());
addEventListener('keydown', (e) => e.key === 'Escape' && closeDrawer());

async function patch(id, body) {
  const out = await api('/api/item?id=' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify(body) });
  Object.assign(byId.get(id), out.item);
  return out.item;
}

function openItem(id) {
  const i = byId.get(id);
  if (!i) return;
  const player = h('div', h('div.player', h('video', { src: mediaV(i), controls: true, playsinline: true, preload: 'metadata', poster: /\.(jpe?g|png)$/i.test(i.capa) ? media(i.capa) : cover(i.capa) })),
    h('div.row', { style: 'margin-top:8px' }, h('a.btn', { href: media(i.video), download: '' }, 'Baixar vídeo'), /\.(jpe?g|png)$/i.test(i.capa) ? h('a.btn.ghost', { href: media(i.capa), download: '' }, 'Capa') : null));
  const notes = h('textarea.in', { placeholder: 'Ideias, o que mudar, lembretes…' }, i.notas || '');
  notes.addEventListener('change', async () => { await patch(id, { notas: notes.value }); toast('Nota salva'); });

  const rows = h('div.sched');
  const list = sched(i).map((a) => ({ ...a }));
  const save = async () => { await patch(id, { agendamentos: list.filter((a) => a.quando) }); toast('Agendamento salvo'); render(); };
  const drawRows = () => rows.replaceChildren(...list.map((a, n) => {
    const net = h('select.in', { 'aria-label': 'Rede', onchange: (e) => { a.rede = e.target.value; save(); } }, Object.entries(NETS).map(([k, v]) => h('option', { value: k, selected: k === a.rede }, v)));
    const when = h('input.in.when-in', { type: 'datetime-local', value: a.quando, 'aria-label': 'Data e hora', onchange: (e) => { a.quando = e.target.value; save(); } });
    const st = h('select.in', { 'aria-label': 'Situação', onchange: (e) => { a.status = e.target.value; save(); } }, h('option', { value: 'agendado', selected: a.status !== 'publicado' }, 'Agendado'), h('option', { value: 'publicado', selected: a.status === 'publicado' }, 'Publicado'));
    const del = h('button.btn.icon.ghost', { type: 'button', 'aria-label': 'Remover', onclick: () => { list.splice(n, 1); drawRows(); save(); } }, icon(ICONS.trash));
    const link = h('input.in.link', { type: 'url', placeholder: 'Link do post (opcional)', value: a.link || '', onchange: (e) => { a.link = e.target.value.trim(); save(); } });
    return h('div.srow', net, when, st, del, a.link ? h('div.link.row', link, h('a.btn.icon.ghost', { href: a.link, target: '_blank', rel: 'noopener', 'aria-label': 'Abrir post' }, icon(ICONS.link))) : link);
  }));
  drawRows();
  const addSched = h('button.btn', { type: 'button', onclick: () => { const d = new Date(Date.now() + 86_400_000); list.push({ rede: 'youtube', quando: d.toLocaleDateString('sv-SE') + 'T11:00', status: 'agendado', link: '' }); drawRows(); save(); } }, icon(ICONS.plus), list.length ? 'Agendar em outra rede' : 'Agendar');

  const verdict = { aprovado: 'Aprovado', reprovado: 'Reprovado', pendente: 'Pendente de aprovação' }[i.fila];
  const info = h('div',
    h('div.toggles', h(`span.flag${i.fila === 'aprovado' ? '.ok' : i.fila === 'reprovado' ? '.bad' : ''}`, verdict), h('a.btn.ghost', { href: '#aprovacao' }, 'Ir para a aprovação')),
    h('div.field', h('span.label', 'Agendamentos', h('span', `${future(i).length} por vir`)), rows, h('div', addSched)),
    i.legenda ? h('div.field', h('span.label', 'Legenda', h('button.btn.ghost', { type: 'button', style: 'height:26px;padding:0 8px', onclick: () => copy(i.legenda) }, icon(ICONS.copy), 'Copiar')), h('div.caption', i.legenda)) : null,
    h('div.field', h('span.label', 'Notas'), notes),
    h('div.field', h('span.label', 'Arquivo'), h('div.caption', i.video)),
  );
  openDrawer(h('div.dbody', player, info), titleOf(i));
  history.replaceState(null, '', `#${location.hash.slice(1).split('/')[0] || 'agenda'}/${encodeURIComponent(id)}`);
}

function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast('Copiado'), () => toast('Não foi possível copiar'));
}


const VIEWS = { agenda: viewAgenda, aprovacao: viewAprovacao, videos: viewVideos };
function render() {
  const [name, id] = location.hash.slice(1).split('/');
  const view = VIEWS[name] ? name : 'agenda';
  for (const a of document.querySelectorAll('.side a')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const main = document.getElementById('view');
  const y = render.view === view ? scrollY : 0;
  main.replaceChildren(...[VIEWS[view]()].flat(Infinity).filter((x) => x != null && x !== false));
  render.view = view;
  scrollTo(0, y);
  if (id && drawer.getAttribute('aria-hidden') === 'true' && byId.has(decodeURIComponent(id))) openItem(decodeURIComponent(id));
}
addEventListener('hashchange', () => { if (!location.hash.includes('/')) closeDrawer(); render(); });
load().catch((e) => { document.getElementById('view').replaceChildren(h('p.empty', 'O servidor do estúdio não respondeu: ' + e.message)); });
