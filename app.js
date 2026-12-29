/* posts-amanda · Fase 1: feed, carrossel e histórico.
   Aprovar e pedir ajuste já funcionam, mas ficam guardados só neste aparelho (localStorage).
   O envio para a planilha (Apps Script) entra na Fase 2: basta preencher ENVIO_URL. */
const ENVIO_URL = 'https://script.google.com/macros/s/AKfycbxcDi0TGR85kLGL5o6TzT7msQ3nVa5jcWCrwD9qk45ikGTUKOOA_6kEoQoh-uxspCUPVw/exec';
const CHAVE = 'posts-amanda-v1';
const NOMES = { planejado: 'planejado', standby: 'stand-by', ajuste_pedido: 'ajuste pedido', ajustado: 'ajustado', aprovado: 'aprovado', no_ar: 'no ar' };
const QUEM = { mari: 'Mari', amanda: 'reels Amanda' };
const ICONES = {
  carrossel: 'M19 3H9a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2ZM5 7H4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2h11a1 1 0 0 0 1-1v-1H7a2 2 0 0 1-2-2V7Z',
  reels: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm6 6.2v6.6a.5.5 0 0 0 .76.43l5.4-3.3a.5.5 0 0 0 0-.86l-5.4-3.3a.5.5 0 0 0-.76.43Z'
};
let D = null, aba = 'feed', aberto = null, gravacao = null;
/* quem está usando o link: perguntado a cada vez que o link é aberto (vale para a aba aberta) */
const NOMES_FIXOS = ['Amanda', 'Mari'];
let autor = '';
try { autor = sessionStorage.getItem(CHAVE + '-quem') || ''; } catch { autor = ''; }

const $ = (s) => document.querySelector(s);
function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f);
  return e;
}
function svg(tipo) {
  if (!ICONES[tipo]) return null;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icone');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONES[tipo]); s.append(p); return s;
}
const dataCurta = (iso) => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
const fmtT = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
function lerT(txt) {
  const m = String(txt).trim().match(/^(?:(\d+):)?(\d+)$/); if (!m) return null;
  return (m[1] ? +m[1] * 60 : 0) + +m[2];
}
function quadroDoVideo(v) {
  try {
    if (v.readyState < 2) return '';
    const c = document.createElement('canvas'), w = 270;
    c.width = w; c.height = Math.round(w * (v.videoHeight || 16) / (v.videoWidth || 9));
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch { return ''; }
}
const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

/* ---------- estado local ---------- */
let remotas = [];
function lerLocal() { try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch { return []; } }
function lerTudo() {
  const vistos = new Set(remotas.map((a) => a.uid));
  return [...remotas, ...lerLocal().filter((a) => !vistos.has(a.uid)).map((a) => ({ ...a, local: true }))];
}
/* desfazer não apaga nada: grava uma ação 'desfazer' que anula a ação 'alvo' */
function desfeitas() { const m = new Map(); lerTudo().filter((a) => a.tipo === 'desfazer').forEach((a) => m.set(a.alvo, a)); return m; }
function ler() { const d = desfeitas(); return lerTudo().filter((a) => a.tipo !== 'desfazer' && !d.has(a.uid)); }
function historicoDe(id) { const d = desfeitas(); return lerTudo().filter((a) => mexeEm(a, id) && a.tipo !== 'desfazer').map((a) => (a.tipo === 'ordem' ? { ...a, para: a.datas[id], versao: achar(id).versao } : a)).map((a) => ({ ...a, desfeita: d.get(a.uid) })); }
const nomeDe = (a) => a.autor || 'sem nome';
function desfazer(a, depois) {
  if (!confirm('Desfazer isto?\n\n' + nomeDe(a) + ', ' + a.quando + ': ' + (a.id === 'ideias' ? (a.texto || 'mensagem') : textoDa(a)))) return;
  gravar({ id: a.id, tipo: 'desfazer', alvo: a.uid, versao: a.versao || 0, quando: agora(), texto: 'desfez: ' + (a.id === 'ideias' ? (a.texto || 'mensagem') : textoDa(a)) });
  avisar('Desfeito.'); if (depois) depois(); else { montarGrade(); if (aberto) desenhar(); }
}
function arquivoB64(blob) {
  return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => ok(''); r.readAsDataURL(blob); });
}
async function gravar(acao, extra = {}) {
  acao.uid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); acao.autor = autor;
  const lista = lerLocal(); lista.push(acao);
  try { localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* sem armazenamento: segue só na tela */ }
  if (!ENVIO_URL) return acao;
  const corpo = { ...acao, ...extra };
  if (extra.audioBlob) { corpo.audioB64 = await arquivoB64(extra.audioBlob); corpo.audioMime = extra.audioBlob.type; delete corpo.audioBlob; }
  fetch(ENVIO_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify(corpo) }).then(() => setTimeout(() => conferirSalvo(acao.uid), 2500)).catch(() => {});
  return acao;
}
/* o servidor recusa envios acima do limite por hora: se o pedido não apareceu na lista, avisa o cliente */
async function conferirSalvo(uid, vez = 1) {
  const antes = remotas; await carregarRemotas();
  if (remotas === antes || remotas.some((a) => a.uid === uid)) return;
  if (vez < 2) { setTimeout(() => conferirSalvo(uid, 2), 6000); return; }
  avisar('O app está cheio e seu último pedido não foi salvo. Avise a Mari para liberar o salvamento.');
  clearTimeout(avisar.t); $('#aviso').onclick = () => ($('#aviso').hidden = true);
}
function carregarRemotas() {
  if (!ENVIO_URL) return Promise.resolve();
  return fetch(ENVIO_URL + '?acoes=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
    remotas = j.acoes || []; if (D) { if (!(aba === 'ideias' && !aberto && ((gravacao) || ($('#c-texto') && $('#c-texto').value)))) montarGrade(); if (aberto) desenhar(); }
  }).catch(() => {});
}
const acoesDe = (id) => ler().filter((a) => a.id === id);
/* onde o post está e em que data, considerando os pedidos de stand-by e de nova data */
const ehDeFeed = (p) => D.posts.includes(p);
/* 'ordem' é uma ação só, do feed inteiro ({id: 'feed', datas: {post: data}}); para cada post ela vale como uma nova data */
const mexeEm = (a, id) => a.id === id || (a.tipo === 'ordem' && a.datas && a.datas[id]);
function agendaDe(p) {
  const a = ler().filter((x) => mexeEm(x, p.id) && ['standby', 'data', 'puxar', 'feed', 'ordem'].includes(x.tipo)).pop();
  return a && a.tipo === 'ordem' ? { ...a, tipo: 'data', dataIso: a.datas[p.id] } : a;
}
function lugarDe(p) {
  const ag = agendaDe(p);
  if (!ag) return ehDeFeed(p) ? 'feed' : 'standby';
  if (ag.tipo === 'standby') return 'standby';
  if (ag.tipo === 'feed') return 'feed';
  return 'feed';
}
function dataDe(p) { const ag = agendaDe(p); return ag && (ag.tipo === 'data' || ag.tipo === 'puxar') ? ag.dataIso : p.data; }
const todos = () => [...D.posts, ...D.standby];
function statusDe(p) {
  const ag = agendaDe(p); if (ag && ag.tipo === 'standby') return 'standby';
  const ult = acoesDe(p.id).filter((a) => a.versao === p.versao && (a.tipo === 'aprovar' || a.tipo === 'ajuste')).pop();
  if (!ult) return p.status;
  return ult.tipo === 'aprovar' ? 'aprovado' : 'ajuste_pedido';
}
function avisar(txt, acao) {
  const a = $('#aviso');
  a.replaceChildren(txt, ...(acao && acao.uid ? [el('button', { class: 'desfazer-aviso', onclick: () => { a.hidden = true; desfazerJa(acao); } }, 'Desfazer')] : []));
  a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(() => (a.hidden = true), acao ? 7000 : 3200);
}
/* desfazer pelo aviso logo depois da ação: sem pergunta, foi agora */
function desfazerJa(a) {
  gravar({ id: a.id, tipo: 'desfazer', alvo: a.uid, versao: a.versao || 0, quando: agora(), texto: 'desfez: ' + (a.id === 'ideias' ? (a.texto || 'mensagem') : textoDa(a)) });
  avisar('Desfeito.'); montarGrade(); if (aberto) desenhar();
}

/* ---------- perfil e grade ---------- */
function montarPerfil() {
  const p = D.perfil;
  $('#usuario').textContent = p.usuario; $('#avatar').src = p.avatar;
  $('#n-posts').textContent = p.posts; $('#n-seguidores').textContent = p.seguidores; $('#n-seguindo').textContent = p.seguindo;
  $('#nome').textContent = p.nome; $('#categoria').textContent = p.categoria; $('#link').textContent = p.link;
  $('#bio').replaceChildren(...p.bio.map((l) => el('div', {}, l)));
  $('#destaques').replaceChildren(...p.destaques.map((d) => el('div', { class: 'destaque' }, el('img', { src: d.img, alt: '' }), el('span', {}, d.nome))));
}
function quadroPost(p) {
  const st = statusDe(p);
  const ag = agendaDe(p), mudou = ag && (ag.tipo === 'data' || ag.tipo === 'puxar');
  const rotulo = (dataDe(p) ? (mudou ? '→ ' : '') + dataCurta(dataDe(p)) + ' ' : '') + (p.tipo === 'reels' && p.quem === 'mari' ? 'reels Mari' : QUEM[p.quem]);
  const org = { 'data-post': ehDeOrdem(p) ? p.id : null, 'data-sufixo': p.tipo === 'reels' && p.quem === 'mari' ? 'reels Mari' : QUEM[p.quem] };
  const aqui = p.link ? { class: 'quadro', href: p.link, target: '_blank', rel: 'noopener' } : { class: 'quadro', onclick: () => abrir(p.id) };
  return el(p.link ? 'a' : 'button', { ...aqui, ...org, 'aria-label': p.titulo + ', ' + NOMES[st] },
    el('img', { src: p.capa, alt: '', loading: 'lazy', draggable: 'false' }),
    p.previa && el('span', { class: 'tarja-previa' }, 'prévia'),
    svg(p.tipo),
    el('span', { class: 'tarja' }, el('i', { class: 'ponto s-' + st }), rotulo));
}
function quadroNoAr(n) {
  return el('a', { class: 'quadro no-ar', href: n.link, target: '_blank', rel: 'noopener' },
    el('img', { src: n.capa, alt: 'Post no ar no Instagram', loading: 'lazy' }),
    el('span', { class: 'tarja' }, el('i', { class: 'ponto s-no_ar' }), n.fixado ? 'fixado' : 'no ar'));
}
function pendentes() { return todos().filter((p) => lugarDe(p) === 'feed' && p.quem === 'mari' && statusDe(p) !== 'aprovado').sort((x, y) => (dataDe(x) || '').localeCompare(dataDe(y) || '')); }
function montarGrade() {
  if (ORG.ativo) return;  /* não redesenha no meio da organização */
  const g = $('#grade'); let itens = [], legenda = true;
  if (aba === 'ideias') {
    legenda = false; itens = chatView();
  } else if (aba === 'feed') {
    itens = [...D.no_ar.filter((n) => n.fixado).map(quadroNoAr), ...todos().filter((p) => lugarDe(p) === 'feed' && dataDe(p)).sort((x, y) => dataDe(y).localeCompare(dataDe(x))).map(quadroPost), ...D.no_ar.filter((n) => !n.fixado).map(quadroNoAr)];
  } else if (aba === 'aprovar') {
    itens = pendentes().map(quadroPost);
    if (!itens.length) itens = [el('p', { class: 'vazio' }, 'Tudo aprovado por aqui. 🧡')];
  } else {
    itens = todos().filter((p) => lugarDe(p) === 'standby').map(quadroPost); legenda = false;
    if (!itens.length) itens = [el('p', { class: 'vazio' }, 'Nenhum post em stand-by.')];
  }
  g.replaceChildren(...itens);
  $('#organizar').hidden = aba !== 'feed'; if (aba === 'feed') barraOrganizar();
  $('#legenda-status').replaceChildren(...(aba === 'ideias' ? [el('span', {}, 'Mande ideias de post e referências para a Mari. Pode ser áudio, texto ou link.')] : legenda ? Object.keys(NOMES).map((k) => el('span', {}, el('i', { class: 'ponto s-' + k }), NOMES[k])) : [el('span', {}, 'Posts guardados, fora do feed por enquanto. Abra um para puxar para uma data.')]));
  $('#conta-aprovar').textContent = pendentes().length || '';
  $('#conta-standby').textContent = todos().filter((p) => lugarDe(p) === 'standby').length || '';
  document.querySelectorAll('.abas button').forEach((b) => { const on = b.dataset.aba === aba; b.classList.toggle('ativa', on); b.setAttribute('aria-selected', on); });
  $('#rodape').textContent = 'Atualizado em ' + dataCurta(D.atualizado) + '. Toque num post para ver, aprovar ou pedir ajuste.';
}

/* ---------- organizar o feed: arrastar um post troca a ordem, e as datas já previstas se redistribuem ---------- */
const ORG = { ativo: false, datas: [], antes: {}, arrasto: null, timer: 0, inicio: null };
const ehDeOrdem = (p) => aba === 'feed' && !p.link && !p.fixado && dataDe(p) && statusDe(p) !== 'no_ar';
const quadrosOrdem = () => [...document.querySelectorAll('#grade [data-post]')];
function mudancas() { const m = {}; quadrosOrdem().forEach((q, i) => { const id = q.dataset.post; if (ORG.datas[i] !== ORG.antes[id]) m[id] = ORG.datas[i]; }); return m; }
function barraOrganizar() {
  const b = $('#organizar');
  if (!ORG.ativo) return b.replaceChildren(el('button', { class: 'botao', onclick: entrarOrdem }, '⇅ Organizar o feed'), el('span', { class: 'dica' }, 'ou segure um post e arraste'));
  const n = Object.keys(mudancas()).length;
  b.replaceChildren(el('span', { class: 'dica' }, n ? n + (n === 1 ? ' post muda' : ' posts mudam') + ' de data' : 'Segure um post e arraste para outro lugar'),
    el('button', { class: 'botao', onclick: () => sairOrdem() }, 'Cancelar'),
    el('button', { class: 'botao primario', disabled: !n, onclick: salvarOrdem }, 'Salvar ordem'));
}
function entrarOrdem() {
  if (ORG.ativo) return; const qs = quadrosOrdem(); if (qs.length < 2) return avisar('Não há posts para reorganizar.');
  ORG.antes = Object.fromEntries(qs.map((q) => [q.dataset.post, dataDe(achar(q.dataset.post))]));
  ORG.datas = qs.map((q) => ORG.antes[q.dataset.post]);  /* as datas ficam no lugar; quem muda são os posts */
  ORG.ativo = true; document.body.classList.add('organizando'); barraOrganizar();
}
function sairOrdem() { soltar(); ORG.ativo = false; document.body.classList.remove('organizando'); montarGrade(); }
async function salvarOrdem() {
  const datas = mudancas(), ids = Object.keys(datas); if (!ids.length) return sairOrdem();
  const linhas = ids.sort((x, y) => datas[x].localeCompare(datas[y])).map((id) => dataCurta(datas[id]) + ' ' + achar(id).titulo + ' (era ' + dataCurta(ORG.antes[id]) + ')');
  const a = await gravar({ id: 'feed', tipo: 'ordem', versao: 0, quando: agora(), datas, texto: 'Nova ordem do feed: ' + linhas.join('; ') });
  sairOrdem(); avisar('Nova ordem salva.', a);
}
function pintarDatas() {
  quadrosOrdem().forEach((q, i) => { const mudou = ORG.datas[i] !== ORG.antes[q.dataset.post];
    q.classList.toggle('mudou', mudou); q.querySelector('.tarja').lastChild.textContent = (mudou ? '→ ' : '') + dataCurta(ORG.datas[i]) + ' ' + q.dataset.sufixo; });
}
function pegar(q, x, y) {
  entrarOrdem(); if (!ORG.ativo) return;
  const r = q.getBoundingClientRect(), copia = q.cloneNode(true); copia.removeAttribute('data-post'); copia.className = 'quadro arrastado';
  copia.style.width = r.width + 'px'; copia.style.height = r.height + 'px'; document.body.append(copia); q.classList.add('vaga');
  ORG.arrasto = { q, copia, dx: x - r.left, dy: y - r.top, x, y }; if (navigator.vibrate) navigator.vibrate(15);
  mover(x, y); rolar();
}
function mover(x, y) {
  const a = ORG.arrasto; if (!a) return; a.x = x; a.y = y;
  a.copia.style.transform = 'translate(' + (x - a.dx) + 'px,' + (y - a.dy) + 'px) scale(1.05)';
  const sob = document.elementFromPoint(x, Math.max(52, Math.min(y, innerHeight - 90))), alvo = sob && sob.closest('#grade [data-post]');
  if (!alvo || alvo === a.q) return;
  const qs = quadrosOrdem(); qs.indexOf(alvo) > qs.indexOf(a.q) ? alvo.after(a.q) : alvo.before(a.q);
  pintarDatas();
}
function rolar() {  /* perto da borda de cima ou de baixo, a página anda sozinha */
  const a = ORG.arrasto; if (!a) return; const zona = 110, h = innerHeight;
  const v = a.y < zona ? (a.y - zona) / 8 : a.y > h - zona ? (a.y - h + zona) / 8 : 0;
  if (v) { scrollBy(0, v); mover(a.x, a.y); } requestAnimationFrame(rolar);
}
function soltar() {
  clearTimeout(ORG.timer); ORG.inicio = null; const a = ORG.arrasto; if (!a) return;
  ORG.arrasto = null; a.copia.remove(); a.q.classList.remove('vaga'); ORG.solto = Date.now(); barraOrganizar();
}
function ligarArrasto() {
  const g = $('#grade'), quadro = (e) => e.target.closest && e.target.closest('[data-post]');
  const comecar = (q, x, y) => { clearTimeout(ORG.timer); if (!q || ORG.arrasto) return; ORG.inicio = { x, y }; ORG.timer = setTimeout(() => pegar(q, ORG.inicio.x, ORG.inicio.y), ORG.ativo ? 180 : 420); };
  const longe = (x, y) => ORG.inicio && Math.hypot(x - ORG.inicio.x, y - ORG.inicio.y) > 9;
  g.addEventListener('touchstart', (e) => { if (e.touches.length > 1) return soltar(); comecar(quadro(e), e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  g.addEventListener('touchmove', (e) => { const d = e.touches[0]; if (ORG.arrasto) { e.preventDefault(); mover(d.clientX, d.clientY); } else if (longe(d.clientX, d.clientY)) clearTimeout(ORG.timer); }, { passive: false });
  g.addEventListener('touchend', (e) => { if (ORG.arrasto) e.preventDefault(); soltar(); }); g.addEventListener('touchcancel', soltar);
  g.addEventListener('mousedown', (e) => { if (e.button === 0) comecar(quadro(e), e.clientX, e.clientY); });
  addEventListener('mousemove', (e) => { if (ORG.arrasto) mover(e.clientX, e.clientY); else if (longe(e.clientX, e.clientY)) clearTimeout(ORG.timer); });
  addEventListener('mouseup', soltar);
  g.addEventListener('dragstart', (e) => { if (quadro(e)) e.preventDefault(); });
  g.addEventListener('contextmenu', (e) => { if (quadro(e)) e.preventDefault(); });
  g.addEventListener('click', (e) => { if (ORG.ativo || Date.now() - (ORG.solto || 0) < 400) { e.preventDefault(); e.stopPropagation(); } }, true);
}

/* ---------- folha do post ---------- */
const achar = (id) => todos().find((p) => p.id === id);
function abrir(id, empurrar = true) {
  const p = achar(id); if (!p) return;
  aberto = p; alternarForm.quadro = ''; pararGravacao(true);
  $('#p-titulo').textContent = p.titulo;
  $('#p-sub').textContent = [dataDe(p) && dataCurta(dataDe(p)), p.tipo, p.slides.length > 1 && p.slides.length + ' slides'].filter(Boolean).join(' · ');
  desenhar();
  $('#folha').hidden = false; $('#folha').scrollTop = 0; document.body.style.overflow = 'hidden';
  if (empurrar) history.pushState({ id }, '', '#' + id);
}
function fechar() {
  pararGravacao(true); document.querySelectorAll('#folha video').forEach((v) => v.pause());
  aberto = null; $('#folha').hidden = true; document.body.style.overflow = ''; montarGrade();
}
function carrossel(p) {
  const midias = p.video ? [el('video', { src: p.video, poster: p.capa, controls: true, playsinline: true, preload: 'metadata' })]
    : p.slides.map((s, i) => el('img', { src: s, alt: 'Slide ' + (i + 1), loading: i ? 'lazy' : 'eager' }));
  const trilho = el('div', { class: 'trilho' }, midias);
  const n = midias.length, contador = el('span', { class: 'contador' }, '1/' + n);
  const pontos = el('div', { class: 'pontos' }, midias.map((_, i) => el('i', { class: i ? '' : 'atual' })));
  const ir = (d) => trilho.scrollBy({ left: d * trilho.clientWidth, behavior: 'smooth' });
  trilho.addEventListener('scroll', () => {
    const i = Math.round(trilho.scrollLeft / trilho.clientWidth);
    if (i === trilho.atual) return; trilho.atual = i;
    contador.textContent = i + 1 + '/' + n; [...pontos.children].forEach((x, k) => x.classList.toggle('atual', k === i));
    const sel = $('#f-slide'); if (sel && !sel.dataset.fixo) sel.value = String(i + 1);  // acompanha o slide da tela, salvo se ela escolheu o post inteiro
  }, { passive: true });
  trilho.atual = 0; carrossel.trilho = trilho; carrossel.video = p.video ? midias[0] : null;
  if (n === 1) return [el('div', { class: 'carrossel' }, trilho)];
  return [el('div', { class: 'carrossel' }, trilho, contador,
    el('button', { class: 'seta esq', 'aria-label': 'Slide anterior', onclick: () => ir(-1) }, '‹'),
    el('button', { class: 'seta dir', 'aria-label': 'Próximo slide', onclick: () => ir(1) }, '›')), pontos];
}
function desenhar() {
  const p = aberto, st = statusDe(p), minhas = acoesDe(p.id);
  const doCliente = p.quem === 'amanda';
  const escolhida = minhas.filter((a) => a.tipo === 'opcao').pop();
  const corpo = [...carrossel(p)];

  corpo.push(el('div', { class: 'bloco' },
    el('div', { class: 'estado' },
      el('span', { class: 'pilula' }, el('i', { class: 'ponto s-' + st }), NOMES[st]),
      el('span', { class: 'pilula' }, 'versão ' + p.versao),
      el('span', { class: 'pilula' }, p.quem === 'mari' ? 'feito pela Mari' : 'você grava e posta')),
    p.nota && el('div', { class: 'nota' }, p.nota),
    !doCliente && el('div', { class: 'acoes' },
      el('button', { class: 'botao primario', disabled: st === 'aprovado', onclick: aprovar }, st === 'aprovado' ? 'Aprovado ✓' : 'Aprovar versão ' + p.versao),
      el('button', { class: 'botao', onclick: () => alternarForm(true) }, 'Pedir ajuste'),
      p.video && el('button', { class: 'botao', onclick: ajusteNoMomento }, '⏸ Pedir ajuste neste momento')),
    p.drive && el('div', { class: 'acoes' }, el('a', { class: 'botao', href: p.drive, target: '_blank', rel: 'noopener' }, 'Ver / baixar o original (Drive)')),
    p.video && el('p', { class: 'dica' }, 'Para pedir ajuste num ponto do vídeo: pause nele e toque em "Pedir ajuste neste momento". Este vídeo é uma versão leve, só para aprovar.'),
    doCliente && el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: () => alternarForm(true) }, 'Deixar um recado')),
    ''));
  const noStandby = lugarDe(p) === 'standby', ag = agendaDe(p);
  corpo.push(el('div', { class: 'bloco' }, el('h3', {}, 'Data e stand-by'),
    el('p', { class: 'dica' }, noStandby ? 'Este post está guardado em stand-by. Escolha uma data para ele voltar ao feed.' : 'Quer que este post fique guardado ou saia em outro dia? Peça aqui, a Mari confirma.'),
    el('div', { class: 'gravador' }, el('input', { id: 'f-data', type: 'date', min: '2026-12-19', value: dataDe(p) || '' }),
      el('button', { class: 'botao azul', onclick: () => mudarData(noStandby ? 'puxar' : 'data') }, noStandby ? 'Puxar para esta data' : 'Postar nesta data')),
    !noStandby && el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: pedirStandby }, 'Deixar em stand-by')),
    ag && ag.tipo === 'standby' && ehDeFeed(p) && el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: voltarFeed }, 'Voltar ao feed na data original ('+ dataCurta(p.data) +')'))));

  if (p.opcoes) corpo.push(el('div', { class: 'bloco' }, el('h3', {}, p.opcoes.pergunta),
    el('div', { class: 'opcoes' }, p.opcoes.itens.map((o) => el('button', { class: 'opcao' + (escolhida && escolhida.texto === o.rotulo ? ' escolhida' : ''), onclick: () => escolher(o.rotulo) },
      el('img', { src: o.img, alt: o.rotulo }), el('span', {}, o.rotulo + (escolhida && escolhida.texto === o.rotulo ? ' ✓' : '')))))));

  corpo.push(el('div', { class: 'bloco form', id: 'form', hidden: true },
    el('h3', {}, doCliente ? 'Recado para a Mari' : 'Pedir ajuste'),
    p.video && el('label', { for: 'f-momento' }, 'Em que momento? (minuto:segundo; deixe vazio para o vídeo inteiro)'),
    p.video && el('div', { class: 'gravador' }, el('input', { id: 'f-momento', type: 'text', inputmode: 'numeric', placeholder: '0:07', style: 'width:6em' }),
      el('button', { class: 'botao', onclick: usarPontoAtual }, 'Usar o ponto atual do vídeo')),
    p.video && el('div', { id: 'f-quadro' }),
    p.slides.length > 1 && !p.video && el('label', { for: 'f-slide' }, 'Em qual slide?'),
    p.slides.length > 1 && !p.video && el('select', { id: 'f-slide', onchange: (e) => slideEscolhido(e.target.value) }, el('option', { value: '' }, 'O post inteiro'), p.slides.map((_, i) => el('option', { value: i + 1 }, 'Slide ' + (i + 1)))),
    p.slides.length > 1 && !p.video && el('button', { type: 'button', class: 'botao inteiro', id: 'f-inteiro', onclick: () => slideEscolhido('') }, 'Ajuste no post inteiro'),
    el('label', {}, 'Fale (áudio)'),
    el('div', { class: 'gravador' }, el('button', { class: 'gravar', id: 'gravar', onclick: alternarGravacao }, '🎙 Gravar áudio'), el('span', { id: 'tempo', class: 'dica' })),
    el('label', { for: 'f-texto' }, 'Ou escreva'),
    el('textarea', { id: 'f-texto', placeholder: 'O que você quer mudar?' }),
    el('label', { for: 'f-ref' }, 'Link de um post de referência (opcional)'),
    el('input', { id: 'f-ref', type: 'url', inputmode: 'url', placeholder: 'https://www.instagram.com/p/...' }),
    !doCliente && el('label', { for: 'f-fundo' }, 'Trocar a foto de fundo: cole o link (opcional)'),
    !doCliente && el('input', { id: 'f-fundo', type: 'url', inputmode: 'url', placeholder: 'Link da foto ou do álbum' }),
    el('div', { class: 'acoes' }, el('button', { class: 'botao', onclick: () => alternarForm(false) }, 'Cancelar'), el('button', { class: 'botao azul', onclick: enviarAjuste }, 'Enviar')),
    !ENVIO_URL && el('p', { class: 'dica' }, 'Versão de teste: por enquanto o pedido fica guardado só neste aparelho.')));

  corpo.push(el('div', { class: 'bloco' }, el('h3', {}, 'Legenda'),
    el('div', { class: 'legenda-post' + (p.legenda ? '' : ' vazia') }, p.legenda || (doCliente ? 'A legenda é sua.' : 'Legenda ainda a definir.'))));

  const linhas = [...(p.historico || []).map((h) => ({ ...h, classe: h.quem === 'Amanda' ? 'amanda' : '' })),
    ...historicoDe(p.id).map((a) => ({ versao: a.versao, quando: a.quando, quem: nomeDe(a), classe: (a.autor === 'Amanda' ? 'amanda' : 'outro') + (a.desfeita ? ' desfeita' : ''), pendente: !!a.local, texto: textoDa(a), momento: a.momento, quadro: a.quadro, acao: a }))];
  corpo.push(el('div', { class: 'bloco' }, el('h3', {}, 'Histórico deste post'),
    linhas.length ? el('ul', { class: 'historico' }, linhas.map((h) => el('li', { class: h.classe },
      el('div', { class: 'cab' }, el('b', {}, h.quem), ' · ' + h.quando + ' · v' + h.versao, h.pendente && el('span', { class: 'pendente' }, 'só neste aparelho')),
      h.momento != null && el('button', { class: 'botao', style: 'margin:4px 0', onclick: () => irPara(h.momento) }, '▶ ir para ' + fmtT(h.momento)),
      h.quadro && el('img', { src: h.quadro, alt: 'Quadro do vídeo em ' + fmtT(h.momento || 0), style: 'width:64px;display:block;margin:4px 0;border-radius:6px' }),
      el('div', { class: 'texto-h' }, h.texto),
      h.acao && h.acao.desfeita && el('div', { class: 'dica' }, 'Desfeito por ' + nomeDe(h.acao.desfeita) + ' · ' + h.acao.desfeita.quando),
      h.acao && !h.acao.desfeita && el('button', { class: 'link-desfazer', onclick: () => desfazer(h.acao) }, 'Desfazer')))) : el('div', { class: 'dica' }, 'Ainda sem pedidos.')));

  $('#folha-corpo').replaceChildren(...corpo.filter(Boolean));
}
function textoDa(a) {
  if (a.tipo === 'aprovar') return 'Aprovou a versão ' + a.versao + '.';
  if (a.tipo === 'opcao') return 'Escolheu: ' + a.texto + '.';
  if (a.tipo === 'puxar') return 'Pediu para puxar do stand-by para ' + a.texto + '.';
  if (a.tipo === 'ordem') return a.para ? 'Reorganizou o feed: este post foi para ' + dataCurta(a.para) + '. Desfazer volta a ordem de todos os posts movidos juntos.' : a.texto;
  if (a.tipo === 'data') return 'Pediu para postar em ' + a.texto + '.';
  if (a.tipo === 'standby') return 'Pediu para deixar em stand-by.';
  if (a.tipo === 'feed') return 'Pediu para voltar ao feed.';
  return [a.momento != null && fmtT(a.momento) + ':', a.slide && 'Slide ' + a.slide + ':', a.texto, a.audio && '🎙 áudio de ' + a.audio + ' s', a.ref && 'Referência: ' + a.ref, a.fundo && 'Foto de fundo: ' + a.fundo].filter(Boolean).join(' ');
}
const base = (tipo, extra = {}) => ({ id: aberto.id, tipo, versao: aberto.versao, quando: agora(), ...extra });
async function aprovar() { const a = await gravar(base('aprovar')); desenhar(); avisar('Versão ' + aberto.versao + ' aprovada.', a); }
async function escolher(rotulo) { const a = await gravar(base('opcao', { texto: rotulo })); desenhar(); avisar(rotulo + ' escolhida.', a); }
async function mudarData(tipo) {
  const iso = $('#f-data').value; if (!iso) return avisar('Escolha uma data.');
  const a = await gravar(base(tipo, { dataIso: iso, texto: dataCurta(iso) })); desenhar(); avisar('Pedido anotado: ' + dataCurta(iso) + '. A Mari confirma.', a);
}
async function pedirStandby() { const a = await gravar(base('standby')); desenhar(); avisar('Pedido anotado: o post vai para o stand-by.', a); }
async function voltarFeed() { const a = await gravar(base('feed')); desenhar(); avisar('Pedido anotado: o post volta ao feed.', a); }
function alternarForm(mostrar) {
  const f = $('#form'); f.hidden = !mostrar; if (mostrar) alternarForm.quadro = alternarForm.quadro || '';
  if (mostrar) { const s = $('#f-slide'); if (s) { delete s.dataset.fixo; s.value = String((carrossel.trilho.atual || 0) + 1); marcarInteiro(); } f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  else pararGravacao(true);
}
// "Ajuste no post inteiro" trava a escolha; escolher um slide no campo leva o carrossel até ele e volta a acompanhar a tela
function slideEscolhido(v) {
  const s = $('#f-slide'); if (!s) return; s.value = v;
  if (v) { delete s.dataset.fixo; const t = carrossel.trilho; if (t) t.scrollTo({ left: (+v - 1) * t.clientWidth, behavior: 'smooth' }); }
  else s.dataset.fixo = '1';
  marcarInteiro();
}
function marcarInteiro() { const s = $('#f-slide'), b = $('#f-inteiro'); if (s && b) b.classList.toggle('escolhido', !!s.dataset.fixo); }
function usarPontoAtual() {
  const vd = carrossel.video; if (!vd) return;
  vd.pause(); $('#f-momento').value = fmtT(vd.currentTime);
  alternarForm.quadro = quadroDoVideo(vd);
  const q = $('#f-quadro'); q.replaceChildren(...(alternarForm.quadro ? [el('img', { src: alternarForm.quadro, alt: 'Quadro pausado', style: 'width:90px;border-radius:6px' })] : []));
}
function ajusteNoMomento() { alternarForm(true); usarPontoAtual(); }
function irPara(t) {
  const vd = carrossel.video; if (!vd) return;
  $('#folha').scrollTo({ top: 0, behavior: 'smooth' }); vd.currentTime = t; vd.pause();
}
function enviarAjuste() {
  const v = (id) => ($(id) ? $(id).value.trim() : '');
  const mt = v('#f-momento'), mom = mt ? lerT(mt) : null;
  if (mt && mom == null) return avisar('Escreva o momento assim: 0:07.');
  const acao = base('ajuste', { slide: v('#f-slide'), momento: mom, quadro: mom != null ? (alternarForm.quadro || '') : '', texto: v('#f-texto'), ref: v('#f-ref'), fundo: v('#f-fundo'), audio: gravacao && gravacao.pronto ? gravacao.segundos : 0 });
  if (!acao.texto && !acao.audio && !acao.ref && !acao.fundo) return avisar('Escreva, grave um áudio ou cole um link.');
  const blob = gravacao && gravacao.pronto ? gravacao.blob : null;
  gravar(acao, { audioBlob: blob, quadroB64: acao.quadro }); alternarForm.quadro = ''; pararGravacao(true); desenhar(); avisar('Pedido enviado.', acao);
}

/* ---------- ideias (chat) ---------- */
let modoNova = false;
const PERGUNTA = 'É referência pra um novo post ou inspiração pra outra coisa?';
const OPCOES_TIPO = [['novo-post', 'Referência pra um novo post'], ['inspiracao', 'Inspiração pra outra coisa']];
function linkar(txt) {
  const partes = String(txt || '').split(/(https?:\/\/\S+)/g);
  return partes.map((x) => (/^https?:\/\//.test(x) ? el('a', { href: x, target: '_blank', rel: 'noopener' }, x) : x));
}
const bolhaEu = (a) => el('div', { class: 'bolha eu' }, ...linkar(a.texto), a.audio ? el('div', {}, '🎙 áudio de ' + a.audio + ' s') : null,
  el('span', { class: 'quando' }, nomeDe(a) + ' · ' + a.quando, ' · ', el('a', { href: '#', class: 'link-desfazer', onclick: (e) => { e.preventDefault(); desfazer(a); } }, 'apagar')));
const bolhaBot = (...c) => el('div', { class: 'bolha bot' }, ...c);
function pendenteExplicar(ac) {
  const resp = ac.filter((a) => a.tipo === 'ideia_tipo').map((a) => a.ideia), exp = new Set(ac.filter((a) => a.tipo === 'ideia_explica').map((a) => a.ideia));
  return ac.find((a) => a.tipo === 'ideia' && resp.includes(a.uid) && !exp.has(a.uid));
}
function chatView() {
  const ac = acoesDe('ideias').filter((a) => ['ideia', 'ideia_tipo', 'ideia_explica'].includes(a.tipo));
  const respondida = (uid) => ac.find((a) => a.tipo === 'ideia_tipo' && a.ideia === uid);
  const explicada = (uid) => ac.find((a) => a.tipo === 'ideia_explica' && a.ideia === uid);
  const msgs = [bolhaBot('Oi! Mande aqui suas ideias de post e referências (link, texto ou áudio). A Mari vê tudo por aqui. 🧡')];
  for (const a of ac) {
    if (a.tipo === 'ideia') {
      msgs.push(bolhaEu(a));
      if (!respondida(a.uid)) msgs.push(bolhaBot(PERGUNTA, el('div', { class: 'escolhas' }, OPCOES_TIPO.map(([k, r]) => el('button', { class: 'botao', onclick: () => responderTipo(a, k, r) }, r)))));
    } else if (a.tipo === 'ideia_tipo') {
      msgs.push(el('div', { class: 'bolha eu' }, a.texto, el('span', { class: 'quando' }, nomeDe(a) + ' · ' + a.quando)));
      if (!explicada(a.ideia)) msgs.push(bolhaBot('Me explica essa referência: o que você gostou nela e o que quer aproveitar? Pode mandar por áudio. 🎙'));
    } else {
      msgs.push(bolhaEu(a));
      msgs.push(bolhaBot('Anotado! A Mari vai ver e te responde por aqui ou no WhatsApp. 🧡'));
    }
  }
  const pend = pendenteExplicar(ac), explicando = pend && !modoNova;
  const comp = el('div', { class: 'composer' },
    pend && el('p', { class: 'dica' }, explicando ? 'Você está explicando a referência acima. ' : 'Nova ideia. ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); modoNova = !modoNova; montarGrade(); } }, explicando ? 'Mandar outra ideia em vez disso' : 'Voltar a explicar a referência')),
    el('textarea', { id: 'c-texto', placeholder: explicando ? 'Explique a referência (ou grave um áudio)' : 'Cole um link, escreva a ideia ou grave um áudio' }),
    el('div', { class: 'linha' }, el('button', { class: 'gravar', id: 'c-gravar', onclick: alternarGravacao }, '🎙 Gravar áudio'), el('span', { id: 'c-tempo', class: 'dica' }),
      el('button', { class: 'enviar', onclick: () => enviarIdeia(explicando ? pend : null) }, 'Enviar')));
  setTimeout(() => { const t = document.querySelector('#grade .bolha:last-of-type'); if (t && aba === 'ideias' && ac.length) t.scrollIntoView({ block: 'nearest' }); }, 0);
  return [el('div', { class: 'chat' }, msgs), comp];
}
const baseIdeia = (tipo, extra = {}) => ({ id: 'ideias', tipo, versao: 0, quando: agora(), ...extra });
function responderTipo(ideia, chave, rotulo) { gravar(baseIdeia('ideia_tipo', { ideia: ideia.uid, resposta: chave, texto: rotulo })); montarGrade(); }
function enviarIdeia(pend) {
  const texto = $('#c-texto').value.trim(), blob = gravacao && gravacao.pronto ? gravacao.blob : null, seg = blob ? gravacao.segundos : 0;
  if (!texto && !blob) return avisar('Escreva, cole um link ou grave um áudio.');
  gravar(baseIdeia(pend ? 'ideia_explica' : 'ideia', { texto, audio: seg, ...(pend ? { ideia: pend.uid } : {}) }), { audioBlob: blob });
  pararGravacao(true); modoNova = false; montarGrade(); avisar('Enviado.');
}

/* ---------- áudio ---------- */
async function alternarGravacao(ev) {
  const pf = ev && ev.currentTarget && ev.currentTarget.id.startsWith('c-') ? 'c-' : '';
  if (gravacao && gravacao.rec && gravacao.rec.state === 'recording') return pararGravacao(false);
  if (!navigator.mediaDevices || !window.MediaRecorder) return avisar('Este navegador não grava áudio. Escreva o pedido.');
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return avisar('Preciso da permissão do microfone para gravar.'); }
  const rec = new MediaRecorder(fluxo), partes = [], inicio = Date.now();
  const g = gravacao = { rec, fluxo, pronto: false, segundos: 0 };
  rec.ondataavailable = (e) => partes.push(e.data);
  rec.onstop = () => {
    fluxo.getTracks().forEach((t) => t.stop()); clearInterval(g.relogio);
    if (g.descartar) return;
    g.blob = new Blob(partes, { type: rec.mimeType }); g.pronto = true;
    g.segundos = Math.max(1, Math.round((Date.now() - inicio) / 1000));
    const b = $('#' + pf + 'gravar'); if (!b) return;
    b.classList.remove('gravando'); b.textContent = '🎙 Gravar de novo'; $('#' + pf + 'tempo').textContent = '';
    const antigo = b.parentNode.querySelector('audio'); if (antigo) antigo.remove();
    b.parentNode.append(el('audio', { controls: true, src: URL.createObjectURL(g.blob) }));
  };
  rec.start();
  $('#' + pf + 'gravar').classList.add('gravando'); $('#' + pf + 'gravar').textContent = '■ Parar';
  g.relogio = setInterval(() => { const t = $('#' + pf + 'tempo'); if (t) t.textContent = Math.round((Date.now() - inicio) / 1000) + ' s'; }, 500);
}
function pararGravacao(descartar) {
  if (!gravacao) return;
  gravacao.descartar = descartar;
  if (gravacao.rec && gravacao.rec.state === 'recording') gravacao.rec.stop();
  if (descartar) gravacao = null;
}

/* ---------- início ---------- */
document.querySelectorAll('.abas button').forEach((b) => b.addEventListener('click', () => { if (ORG.ativo) return avisar('Salve ou cancele a nova ordem primeiro.'); if (aba === 'ideias') pararGravacao(true); aba = b.dataset.aba; montarGrade(); }));
$('#voltar').addEventListener('click', () => { if (history.state && history.state.id) history.back(); else { history.replaceState(null, '', location.pathname); fechar(); } });
window.addEventListener('popstate', () => { const id = decodeURIComponent(location.hash.slice(1)); if (id && achar(id)) abrir(id, false); else fechar(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && aberto) $('#voltar').click(); });
function telaDeNome() {
  return new Promise((ok) => {
    let ultimo = ''; try { ultimo = localStorage.getItem(CHAVE + '-ultimo') || ''; } catch { /* */ }
    const t = $('#entrada'), outro = $('#e-outro');
    const entrar = (nome) => {
      nome = String(nome || '').trim(); if (!nome) return avisar('Escreva o seu nome.');
      autor = nome; try { sessionStorage.setItem(CHAVE + '-quem', nome); localStorage.setItem(CHAVE + '-ultimo', nome); } catch { /* */ }
      t.hidden = true; document.body.style.overflow = ''; $('#quem-sou').textContent = nome; ok();
    };
    $('#e-nomes').replaceChildren(...NOMES_FIXOS.map((n) => el('button', { class: 'botao' + (n === ultimo ? ' primario' : ''), onclick: () => entrar(n) }, n)));
    outro.value = NOMES_FIXOS.includes(ultimo) ? '' : ultimo;
    $('#e-entrar').onclick = () => entrar(outro.value);
    outro.onkeydown = (e) => { if (e.key === 'Enter') entrar(outro.value); };
    if (autor) return entrar(autor);
    t.hidden = false; document.body.style.overflow = 'hidden';
  });
}
ligarArrasto();
$('#trocar-quem').addEventListener('click', () => { try { sessionStorage.removeItem(CHAVE + '-quem'); } catch { /* */ } autor = ''; telaDeNome().then(() => { montarGrade(); if (aberto) desenhar(); }); });
fetch('posts.json', { cache: 'no-store' }).then((r) => r.json()).then((d) => {
  D = d; montarPerfil(); montarGrade(); carregarRemotas();
  return telaDeNome();
}).then(() => {
  $('#quem-sou').textContent = autor;
  const id = decodeURIComponent(location.hash.slice(1)); if (id && achar(id)) abrir(id, false);
}).catch(() => { $('#grade').replaceChildren(el('p', { class: 'vazio' }, 'Não consegui carregar os posts. Atualize a página.')); });
