// ============================================================
// UTILIDADES COMUNS A TODAS AS PÁGINAS (carregar depois do config.js)
// ============================================================

// ----- DOM e texto -----
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UP = t => String(t ?? '').toLocaleUpperCase('pt-BR');
const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const nomeArquivo = (...partes) => semAcento(partes.join('_')).replace(/[^\w-]+/g, '_').replace(/_+/g, '_') + '.pdf';

// ----- números e datas -----
const brl = n => (+n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = n => (+n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const metros = n => (+n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });   // tamanho de peça: 5,50
// aceita "1.234,5", "2,5" e "2.5"
const lerNum = v => { v = String(v).trim(); return parseFloat(v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v); };
const hojeISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const fmtData = d => d ? d.split('-').reverse().join('/') : '';
const fmtDH = d => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

// ----- CPF: só números, máscara 000.000.000-00 e conferência dos dígitos verificadores -----
const soDig = s => String(s).replace(/\D/g, '').slice(0, 11);
const mascaraCpf = s => { const d = soDig(s); return d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/(\d{3})\.(\d{3})\.(\d{3})(\d{1,2})$/, '$1.$2.$3-$4'); };
function cpfValido(s) {
  const d = soDig(s); if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = n => { let t = 0; for (let i = 0; i < n; i++) t += +d[i] * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === +d[9] && dv(10) === +d[10];
}

// ----- Modelo de 1 bloco conforme a posição da obra em relação ao poste (por bloco) -----
// Contrário ao poste: entram 1 poste de 6 m, 1 rack elétrico e 1 barra roscada por bloco, e 1 roldana a mais.
// Do lado do poste: poste, rack e barra roscada não entram (a roldana fica com as do modelo). Sem informar: modelo normal.
const ITENS_POSTE = [/^POSTE\b.*\b6/, /^RACK EL/, /^BARRAS? ROSCADA/], ROLDANA = /^ROLDANA/;
function modeloDaObra(modelo, obra, materiais = []) {
  if (!obra?.poste || !modelo) return modelo;
  const doPoste = n => ITENS_POSTE.some(r => r.test(n));
  if (obra.poste === 'lado') return modelo.filter(x => !doPoste(x.material));
  const l = modelo.map(x => doPoste(x.material) ? { ...x, quantidade: 1, perda: 0 } : ROLDANA.test(x.material) ? { ...x, quantidade: +x.quantidade + 1 } : x);
  [...ITENS_POSTE, ROLDANA].forEach(r => {                 // item do poste que não está no modelo: entra 1 por bloco
    if (l.some(x => r.test(x.material))) return;
    const m = materiais.find(y => r.test(y.nome));
    if (m) l.push({ material: m.nome, quantidade: 1, unidade: m.comprimento ? 'UN' : (m.unidade || 'UN'), preco_ref: null, comprimento: m.comprimento || null, perda: r === ROLDANA ? null : 0, ordem: 9999 });
  });
  return l;
}
const textoPoste = p => p === 'contrario' ? 'contrário ao poste' : p === 'lado' ? 'do lado do poste' : 'poste não informado';

// ----- Avisos de compra: quando o setor "gatilho" chega a 70%, avisa o que falta comprar para o setor que vem -----
// Cada linha: categorias de material (Estoque) → setor onde são usadas ← setor que dispara o aviso.
// O aviso some quando o setor de uso chega a 100% ou quando não falta mais nada daquelas categorias.
const AVISO_PCT = 70;
const AVISOS_COMPRA = [
  { cats: ['MATERIAL'], usa: 'FUNDAÇÃO', gatilho: 'SERVIÇOS PRELIMINARES' },
  { cats: ['IMPERMEABILIZANTES'], usa: 'IMPERMEABILIZAÇÃO', gatilho: 'SERVIÇOS PRELIMINARES' },
  { cats: ['PRÉ-MOLDADOS'], usa: 'ESTRUTURA E ALVENARIA - TÉRREO', gatilho: 'FUNDAÇÃO' },
  { cats: ['ELÉTRICA', 'HIDRÁULICA - ÁGUA', 'HIDRÁULICA - ESGOTO'], usa: 'INSTALAÇÕES', gatilho: 'FUNDAÇÃO' },
  { cats: ['COBERTA', 'MADEIREIRA / FÔRMAS'], usa: 'COBERTURA', gatilho: 'ESTRUTURA E ALVENARIA - SUPERIOR' },
  { cats: ['ESQUADRIAS', 'LOUÇAS E METAIS', 'ACABAMENTOS'], usa: 'ACABAMENTOS', gatilho: 'ACABAMENTOS DE ESTRUTURAS E ALVENARIAS' },
  { cats: ['TINTAS'], usa: 'PINTURA', gatilho: 'ACABAMENTOS' }
];
// pct: % de cada setor da obra (0–100, na ordem de SETORES) | faltas: [{ material, cat, falta }]
function avisosCompra(pct, faltas) {
  const p = nome => pct[SETORES.findIndex(s => s.nome === nome)] || 0;
  return AVISOS_COMPRA.map(a => {
    const g = p(a.gatilho), u = p(a.usa);
    if (g < AVISO_PCT || u >= 100) return null;
    const cats = a.cats.map(c => ({ cat: c, n: faltas.filter(x => x.cat === c && x.falta > 0).length })).filter(x => x.n);
    return cats.length ? { ...a, g, u, cats } : null;
  }).filter(Boolean);
}
// o que falta comprar de cada material do modelo numa obra (mesma conta da Lista de compras)
function faltasDaObra(modelo, obra, materiais, movs, perdaPadrao) {
  const cat = {}, comp = {};
  materiais.forEach(m => cat[m.nome] = m.categoria);
  movs.forEach(m => { if (m.obra === obra.nome && m.tipo === 'E') comp[m.material] = (comp[m.material] || 0) + +m.quantidade; });
  return modeloDaObra(modelo, obra, materiais).map(it => ({ material: it.material, cat: cat[it.material] || 'OUTROS',
    falta: Math.max(0, Math.ceil(it.quantidade * obra.blocos * (1 + (it.perda ?? perdaPadrao) / 100) - 1e-9) - (comp[it.material] || 0)) }));
}
const textoAviso = a => { const cap = t => t.charAt(0) + t.slice(1).toLowerCase();
  return `<b>${esc(cap(a.usa))}</b>: falta ${a.cats.map(c => `${esc(c.cat.toLowerCase())} (${c.n})`).join(', ')}<small>${esc(cap(a.gatilho))} em ${Math.round(a.g)}%</small>`; };

// ----- Ordem das categorias de material = ordem em que a obra anda (Estoque, Compras, Modelo e Orçamentos) -----
const ORDEM_CATS = ['MATERIAL', 'FERRAMENTAS', 'PRÉ-MOLDADOS', 'HIDRÁULICA - ESGOTO', 'HIDRÁULICA - ÁGUA', 'ELÉTRICA', 'MADEIREIRA / FÔRMAS',
  'COBERTA', 'IMPERMEABILIZANTES', 'ACABAMENTOS', 'ESQUADRIAS', 'LOUÇAS E METAIS', 'OUTROS', 'TINTAS'];
const posCat = c => { const i = ORDEM_CATS.indexOf(String(c || '').toUpperCase()); return i < 0 ? ORDEM_CATS.length : i; };
const ordemCat = (a, b) => posCat(a) - posCat(b) || String(a).localeCompare(String(b));     // categoria nova (fora da lista) vai para o fim
// ordena uma lista de itens pela categoria (mantém a ordem original dentro de cada categoria)
const porOrdemCat = (l, cat = x => x.cat) => l.map((x, i) => [x, i]).sort((a, b) => ordemCat(cat(a[0]), cat(b[0])) || a[1] - b[1]).map(x => x[0]);

// ----- Documentação da obra (página Documentação e Início): a ordem é a ordem em que os documentos são tirados -----
const DOCUMENTOS = ['Certidão resumida', 'ITBI', 'Numeração', 'Unificação', 'Escritura', 'Licença ambiental', 'Alvará', 'Quadro de áreas',
  'Manifestos', 'BCI', 'Água e energia', 'Habite-se', 'Certidão de averbação', 'Averbação da construção', 'Engenharia'];
// linhas: docs_obra da obra ({ doc, status: 'andamento' | 'ok' | 'na' | null }). Atual = primeiro que não está OK nem "não se aplica".
function docsSituacao(linhas) {
  const porDoc = {}; (linhas || []).forEach(l => porDoc[l.doc] = l);
  const feito = d => ['ok', 'na'].includes(porDoc[d]?.status);
  const falta = DOCUMENTOS.filter(d => !feito(d));
  const feitos = DOCUMENTOS.length - falta.length, na = DOCUMENTOS.filter(d => porDoc[d]?.status === 'na').length;
  return { porDoc, feitos, na, total: DOCUMENTOS.length, pct: feitos / DOCUMENTOS.length * 100, atual: falta[0] || null, proxima: falta[1] || null };
}

// ----- Supabase -----
const ok = r => { if (r.error) throw r.error; return r.data; };
const msg = e => (e && e.message) || 'Erro inesperado.';
// Busca todas as linhas. O Supabase devolve no máximo 1000 por vez: se a 1ª página vier cheia,
// as próximas são buscadas 4 de cada vez, ao mesmo tempo (em vez de uma depois da outra).
async function todos(consulta) {
  const pagina = i => consulta().range(i, i + 999).then(ok);
  let r = await pagina(0);
  for (let i = 1000; r.length === i; i += 4000) r = r.concat(...await Promise.all([0, 1, 2, 3].map(k => pagina(i + k * 1000))));
  return r;
}
// Abre um arquivo guardado (PDF, foto) numa aba nova. A aba é aberta já no clique: o celular bloqueia se abrir depois.
async function abrirArquivo(espaco, caminho) {
  const aba = window.open('', '_blank');
  try { const d = ok(await sb.storage.from(espaco).createSignedUrl(caminho, 600)); if (aba) aba.location = d.signedUrl; else location.href = d.signedUrl; }
  catch (e) { aba?.close(); toast('Não consegui abrir o arquivo: ' + msg(e)); }
}

// ----- avisos e memória do aparelho -----
function toast(m) {
  let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.textContent = m; t.className = 'show'; clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 3500);
}
// Campo na própria página, no lugar da janela do navegador (prompt): abre logo abaixo de "ancora"
// e devolve o texto digitado, ou null se cancelar. Enter confirma, Esc cancela. Ancora pode ser uma linha de tabela (TR).
function campoNaPagina(ancora, { rotulo, valor = '', placeholder = '', botao = 'Salvar', tipo = 'text', perigo = false }) {
  document.querySelectorAll('.campoPg').forEach(x => x.cancelar?.());          // só um campo aberto por vez
  return new Promise(res => {
    const linha = ancora.tagName === 'TR', box = document.createElement(linha ? 'tr' : 'div');
    box.className = 'campoPg';
    const corpo = `<label>${rotulo}</label><input type="${tipo}" ${tipo === 'number' ? 'step="0.01" inputmode="decimal"' : ''} placeholder="${esc(placeholder)}" value="${esc(String(valor ?? ''))}">
      <div class="campoPgBt"><button type="button" class="sim ${perigo ? 'perigo' : ''}">${botao}</button><button type="button" class="nao">Cancelar</button></div>`;
    box.innerHTML = linha ? `<td colspan="${ancora.cells.length}">${corpo}</td>` : corpo;
    ancora.after(box);
    const inp = box.querySelector('input'), fim = v => { box.remove(); res(v); };
    box.cancelar = () => fim(null);
    box.addEventListener('click', e => e.stopPropagation());                   // não aciona os cliques da página
    box.querySelector('.sim').onclick = () => fim(inp.value.trim());
    box.querySelector('.nao').onclick = () => fim(null);
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); fim(inp.value.trim()); } else if (e.key === 'Escape') fim(null); };
    inp.focus(); try { inp.select(); } catch (e) {}                              // data/número: select() não se aplica
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}
// localStorage protegido (navegador anônimo ou bloqueado não quebra a página)
const memoria = prefixo => ({
  ler(k, padrao = '') { try { return localStorage.getItem(prefixo + k) ?? padrao; } catch (e) { return padrao; } },
  gravar(k, v) { try { localStorage.setItem(prefixo + k, v); } catch (e) {} },
  lerJSON(k) { try { return JSON.parse(localStorage.getItem(prefixo + k)); } catch (e) { return null; } },
  gravarJSON(k, v) { try { localStorage.setItem(prefixo + k, JSON.stringify(v)); } catch (e) {} }
});

// ----- cópia dos dados no aparelho: a página abre na hora com a última cópia e se atualiza em seguida -----
// Só a do usuário logado vale, e o botão Sair apaga todas. Não guardar CPF nem valores da Prestação de Contas.
const COPIA = 'tmc_copia_';
const copia = {
  async ler(nome) {
    const s = await TMC.sessao(); if (!s) return null;
    try { const c = JSON.parse(localStorage.getItem(COPIA + nome)); return c?.uid === s.user.id ? c : null; } catch (e) { return null; }
  },
  gravar(nome, perfil, dados) { try { localStorage.setItem(COPIA + nome, JSON.stringify({ uid: perfil.id, em: Date.now(), perfil, dados })); } catch (e) {} },
  // grava um instante depois da última mudança (vários cliques seguidos = uma gravação só)
  gravarDepois(nome, perfil, guardar) { clearTimeout(this.t); this.t = setTimeout(() => this.gravar(nome, perfil, guardar()), 800); },
  apagarTudo() { try { Object.keys(localStorage).filter(k => k.startsWith(COPIA)).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
};
// Faixa logo abaixo do cabeçalho ("Atualizando…", "Sem conexão…"); texto vazio tira a faixa
function avisoCopia(texto) {
  let a = $('avisoCopia');
  if (!texto) return a?.remove();
  if (!a) { a = document.createElement('div'); a.id = 'avisoCopia'; a.setAttribute('role', 'status'); document.querySelector('header')?.after(a); }
  a.textContent = texto;
}

// ----- janelas por cima da tela (prévia, assinatura, avisos) -----
function abrirJanela(el) { el.hidden = false; document.body.style.overflow = 'hidden'; }
function fecharJanela(el) { el.hidden = true; if (!document.querySelector('.overlay:not([hidden])')) document.body.style.overflow = ''; }
// Encaixa uma folha (A4) na largura disponível
function encaixarFolha(caixa, escala, largura, altura) {
  const w = caixa.clientWidth; if (!w) return;
  const s = Math.min(1, w / largura);
  escala.style.transform = `scale(${s})`;
  caixa.style.height = ((altura || escala.firstElementChild.offsetHeight) * s) + 'px';
}

// ----- PDF: as bibliotecas só carregam quando alguém gera um PDF (página abre mais rápido) -----
const LIBS_PDF = {
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  html2canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
};
const scriptsCarregados = {};
function carregarScript(src) {
  return scriptsCarregados[src] ??= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res;
    s.onerror = () => { delete scriptsCarregados[src]; rej(new Error('Sem internet para gerar o PDF. Tente de novo.')); };
    document.head.appendChild(s);
  });
}
async function libsPdf(...nomes) { for (const n of nomes) await carregarScript(LIBS_PDF[n]); return window.jspdf.jsPDF; }

// Transforma um HTML (folha A4 desenhada na página) em PDF com a mesma aparência
async function pdfDaFolha(html, classe, paisagem) {
  const jsPDF = await libsPdf('jspdf', 'html2canvas');
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-20000px;top:0';
  box.innerHTML = `<article class="${classe}">${html}</article>`; document.body.appendChild(box);
  try {
    await Promise.all([...box.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    const canvas = await html2canvas(box.firstElementChild, { scale: 2, backgroundColor: '#ffffff', logging: false });
    const doc = new jsPDF({ orientation: paisagem ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, paisagem ? 297 : 210, paisagem ? 210 : 297);
    return doc;
  } finally { box.remove(); }
}
// Logo em base64 para os PDFs feitos com jsPDF
let logoBase64 = null;
async function logoPdf() {
  if (logoBase64) return logoBase64;
  const b = await (await fetch('logo.jpg')).blob();
  return logoBase64 = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
}

// ----- abertura padrão de cada página -----
TMC.sair = async function () { copia.apagarTudo(); await sb.auth.signOut(); location.replace('index.html'); };
// Cabeçalho: nome, nível de acesso, Início e Sair
// ----- Painel lateral (todas as páginas): grupos e páginas; cada pessoa vê só o que tem permissão -----
// m = módulo que libera o item | novo = ainda em construção (aparece só para o administrador)
TMC.MENU = [
  { t: 'Início', ic: '🏠', p: 'index.html', sempre: true },
  { t: 'Obras', ic: '🏗', sub: [
    { t: 'Cadastro', p: 'cronograma.html?tela=o', m: 'cronograma' },
    { t: 'Andamento', p: 'obras.html', m: 'cronograma' },
    { t: 'Entregues', p: 'obras.html?ver=entregues', m: 'cronograma' },
    { t: 'Orçamentos', p: 'orcamentos.html', m: 'orcamentos' }] },
  { t: 'Compras', ic: '🛒', p: 'material.html', m: 'material' },
  { t: 'Estoque', ic: '📦', sub: [
    { t: 'Materiais', p: 'estoque.html', m: 'estoque' },
    { t: 'Ferramentas', p: 'construcao.html?p=ferramentas', novo: true }] },
  { t: 'Medições', ic: '📏', sub: [
    { t: 'Cronograma', p: 'cronograma.html', m: 'cronograma' },
    { t: 'Físico-financeiro', p: 'fisico_financeiro.html', m: 'fisico' },
    { t: 'Folha de ponto', p: 'folha_ponto.html', m: 'folha' }] },
  { t: 'Entregas', ic: '🔑', sub: [
    { t: 'Vistorias', p: 'vistoria.html', m: 'vistoria' },
    { t: 'Entrega das chaves', p: 'entrega_chaves.html', m: 'entrega' }] },
  { t: 'Retrabalhos', ic: '🔧', p: 'retrabalhos.html', m: 'retrabalhos' },
  { t: 'Documentação', ic: '📄', p: 'documentacao.html', m: 'documentacao' },
  { t: 'Financeiro', ic: '💵', sub: [{ t: 'Prestação de contas', p: 'prestacao_contas.html', m: 'prestacao' }] },
  { t: 'Vendas', ic: '💰', p: 'construcao.html?p=vendas', novo: true },
  { t: 'Locações', ic: '🏘', p: 'locacoes.html', m: 'locacoes' }
];
TMC.menuLateral = function (perfil) {
  if (!perfil) return;
  document.querySelector('nav.lat')?.remove(); document.querySelector('.latFundo')?.remove();
  const ve = x => x.sempre || (x.novo ? !!perfil.admin : ['ver', 'editar'].includes(perfil[x.m]));
  const aqui = location.pathname.split('/').pop() || 'index.html', busca = location.search;
  const ativo = x => { const [arq, q] = x.p.split('?'); return arq === aqui && (q ? busca.includes(q) : !/tela=|p=|ver=/.test(busca)); };
  const link = (x, cls = '') => `<a class="${cls} ${ativo(x) ? 'on' : ''}" href="${x.p}">${x.ic ? `<span class="ic">${x.ic}</span>` : ''}<span class="tx">${esc(x.t)}</span>${x.novo ? '<span class="novo">NOVO</span>' : ''}</a>`;
  const html = TMC.MENU.map(g => {
    if (!g.sub) return ve(g) ? link(g) : '';
    const l = g.sub.filter(ve); if (!l.length) return '';
    return `<div class="grupo"><a href="${l[0].p}" class="${l.some(ativo) ? 'dentro' : ''}"><span class="ic">${g.ic}</span><span class="tx">${esc(g.t)}</span></a><div class="sub">${l.map(x => link(x)).join('')}</div></div>`;
  }).join('');
  document.body.insertAdjacentHTML('afterbegin', `<nav class="lat" aria-label="Menu do sistema"><a class="latMarca" href="index.html"><img class="lg" src="logo.jpg" alt="TMC Engenharia"><img class="mi" src="icone.png" alt=""></a>${html}
    <div class="latPe"><span class="tx">${esc(perfil.nome)}${perfil.admin ? ' (admin)' : ''}</span><button type="button" class="latPin"></button><button type="button" class="latSair">Sair</button></div></nav><div class="latFundo"></div>`);
  document.body.classList.add('comLat');
  document.querySelector('.latSair').onclick = () => this.sair();
  // computador: o painel fica recolhido (só ícones) e abre ao passar o mouse; 📌 deixa fixo aberto (lembrado no aparelho)
  const memLat = memoria('tmc_lat_'), pin = document.querySelector('.latPin');
  const aplica = () => { const fixo = memLat.ler('fixo') === '1'; document.body.classList.toggle('latMini', !fixo);
    pin.textContent = fixo ? '📌' : '📍'; pin.title = fixo ? 'Recolher o menu automaticamente' : 'Deixar o menu sempre aberto'; pin.setAttribute('aria-pressed', fixo); };
  pin.onclick = () => { memLat.gravar('fixo', memLat.ler('fixo') === '1' ? '0' : '1'); aplica(); pin.blur(); };   // sem o foco, recolhe ao tirar o mouse
  aplica();
  document.querySelector('.latFundo').onclick = () => document.body.classList.remove('menuAberto');
  // botão ☰ (celular) no começo do cabeçalho da página
  const cab = document.querySelector('header.topo, header.topo2 .lim');
  if (cab && !cab.querySelector('.menuBtn')) {
    cab.insertAdjacentHTML('afterbegin', '<button type="button" class="menuBtn" aria-label="Abrir o menu">☰</button>');
    cab.querySelector('.menuBtn').onclick = () => document.body.classList.toggle('menuAberto');
  }
};
TMC.cabecalho = function (perfil, editor, nivel = editor ? 'editor' : 'somente visualização') {
  this.menuLateral(perfil);
  document.body.classList.toggle('view', !editor);
  if ($('quem')) $('quem').textContent = `${perfil.nome} (${nivel})`;
  if ($('linkInicio')) $('linkInicio').hidden = this.modulos(perfil).length < 2;
  if ($('btnSair')) $('btnSair').onclick = () => this.sair();
};
// Confere login e permissão e preenche o cabeçalho.
// carregar (opcional): busca os dados da página AO MESMO TEMPO que a conferência de acesso.
TMC.iniciarPagina = async function (modulo, carregar) {
  const dados = carregar?.(); dados?.catch(() => {});        // sem acesso, a página volta para o início antes de usar os dados
  const perfil = await this.exigirAcesso(modulo), editor = perfil[modulo] === 'editar';
  this.cabecalho(perfil, editor);
  await dados;
  return { perfil, editor };
};
// Igual ao iniciarPagina, mas mostra na hora a cópia guardada no aparelho (só para ver: editar fica travado)
// e troca pelos dados do banco assim que chegam. guardar() devolve o que copiar; restaurar(d) usa a cópia;
// desenhar({ perfil, editor }, aoVivo) desenha a página (aoVivo = false enquanto mostra a cópia).
TMC.abrirComCopia = async function (modulo, { carregar, guardar, restaurar, desenhar }) {
  const c = await copia.ler(modulo);
  if (c) {
    restaurar(c.dados); this.cabecalho(c.perfil, false, 'atualizando…');
    this.mostrarPagina(); avisoCopia('🔄 Atualizando…'); desenhar({ perfil: c.perfil, editor: false }, false);
  }
  let r;
  try { r = await this.iniciarPagina(modulo, carregar); }
  catch (e) {
    if (!c) throw e;
    avisoCopia(`⚠️ Sem conexão: mostrando os dados de ${fmtDH(c.em)}. Para marcar ou editar, abra de novo com internet.`);
    return new Promise(() => {});
  }
  this.mostrarPagina(); avisoCopia(''); desenhar(r, true);
  copia.gravar(modulo, r.perfil, guardar());
  return r;
};
TMC.mostrarPagina = function () { $('carregando')?.remove(); ($('sistema') || $('app'))?.classList.remove('oculto', 'hide'); };
TMC.falhaAoAbrir = e => { const c = $('carregando'); if (c) c.textContent = 'Erro ao carregar: ' + msg(e); else toast(msg(e)); };
