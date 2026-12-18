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
const INST_FIACAO = /\bCABOS?\b|\bFIOS?\b|QUADRO|DISJUNTOR|\bDR\b|HASTE|MINI POSTE|\bRACK\b|ROLDANA|CAIXA D.?[ÁA]GUA|\bBOIA\b/;   // fiação, quadro, entrada e caixa d'água
const INST_ACAB = /TOMADA|INTERRUPTOR|TAMPA CEGA|PLAFON|LUMIN|L[ÂA]MPADA|ESPELHO/;                                         // acabamento elétrico
const AVISOS_COMPRA = [
  { cats: ['MATERIAL'], usa: 'FUNDAÇÃO', gatilho: 'SERVIÇOS PRELIMINARES' },
  { cats: ['IMPERMEABILIZANTES'], usa: 'IMPERMEABILIZAÇÃO', gatilho: 'SERVIÇOS PRELIMINARES' },
  { cats: ['PRÉ-MOLDADOS'], usa: 'ESTRUTURA E ALVENARIA - TÉRREO', gatilho: 'FUNDAÇÃO' },
  // Instalações em 3 etapas (pelo nome do material): embutidos logo após a fundação; fiação e quadro com a alvenaria superior;
  // acabamento elétrico com o reboco/gesso. so = só os materiais com esse nome | sem = tira os materiais com esse nome
  { cats: ['ELÉTRICA', 'HIDRÁULICA - ÁGUA', 'HIDRÁULICA - ESGOTO'], sem: INST_FIACAO, sem2: INST_ACAB, usa: 'INSTALAÇÕES', rot: 'Instalações (embutidos)', gatilho: 'FUNDAÇÃO' },
  { cats: ['ELÉTRICA', 'HIDRÁULICA - ÁGUA', 'HIDRÁULICA - ESGOTO'], so: INST_FIACAO, usa: 'INSTALAÇÕES', rot: 'Instalações (fiação e quadro)', gatilho: 'ESTRUTURA E ALVENARIA - SUPERIOR' },
  { cats: ['ELÉTRICA', 'HIDRÁULICA - ÁGUA', 'HIDRÁULICA - ESGOTO'], so: INST_ACAB, usa: 'INSTALAÇÕES', rot: 'Instalações (acabamento elétrico)', gatilho: 'ACABAMENTOS DE ESTRUTURAS E ALVENARIAS' },
  { cats: ['COBERTA', 'MADEIREIRA / FÔRMAS'], usa: 'COBERTURA', gatilho: 'ESTRUTURA E ALVENARIA - SUPERIOR' },
  { cats: ['ESQUADRIAS', 'LOUÇAS E METAIS', 'ACABAMENTOS'], usa: 'ACABAMENTOS', gatilho: 'ACABAMENTOS DE ESTRUTURAS E ALVENARIAS' },
  { cats: ['TINTAS'], usa: 'PINTURA', gatilho: 'ACABAMENTOS' },
  // materiais finais do item "Acabamentos" de EXTRAS: avisa já com EXTRAS em 25% (vale pelo nome, em qualquer categoria)
  { mats: /CHURRASQ|EXTINTOR/, usa: 'EXTRAS', gatilho: 'EXTRAS', pct: 25 }
];
// pct: % de cada setor da obra (0–100, na ordem de SETORES) | faltas: [{ material, cat, falta }]
function avisosCompra(pct, faltas) {
  const p = nome => pct[SETORES.findIndex(s => s.nome === nome)] || 0;
  return AVISOS_COMPRA.map(a => {
    const g = p(a.gatilho), u = p(a.usa);
    if (g < (a.pct ?? AVISO_PCT) || u >= 100) return null;
    if (a.mats) { const l = faltas.filter(x => a.mats.test(x.material) && x.falta > 0).map(x => ({ cat: x.material, n: x.falta })); return l.length ? { ...a, g, u, cats: l } : null; }
    const vale = x => x.falta > 0 && (!a.so || a.so.test(x.material)) && (!a.sem || !a.sem.test(x.material)) && (!a.sem2 || !a.sem2.test(x.material));
    const cats = a.cats.map(c => ({ cat: c, n: faltas.filter(x => x.cat === c && vale(x)).length })).filter(x => x.n);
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
  return `<b>${esc(a.rot || cap(a.usa))}</b>: falta ${a.cats.map(c => `${esc(c.cat.toLowerCase())} (${c.n})`).join(', ')}<small>${esc(cap(a.gatilho))} em ${Math.round(a.g)}%</small>`; };

// ----- Ordem das categorias de material = ordem em que a obra anda (Estoque, Compras, Modelo e Orçamentos) -----
const ORDEM_CATS = ['MATERIAL', 'FERRAMENTAS', 'PRÉ-MOLDADOS', 'HIDRÁULICA - ESGOTO', 'HIDRÁULICA - ÁGUA', 'ELÉTRICA', 'MADEIREIRA / FÔRMAS',
  'COBERTA', 'IMPERMEABILIZANTES', 'ACABAMENTOS', 'ESQUADRIAS', 'LOUÇAS E METAIS', 'OUTROS', 'TINTAS', 'EXTRAS'];
const posCat = c => { const i = ORDEM_CATS.indexOf(String(c || '').toUpperCase()); return i < 0 ? ORDEM_CATS.length : i; };
const ordemCat = (a, b) => posCat(a) - posCat(b) || String(a).localeCompare(String(b));     // categoria nova (fora da lista) vai para o fim
// ordena uma lista de itens pela categoria (mantém a ordem original dentro de cada categoria)
const porOrdemCat = (l, cat = x => x.cat) => l.map((x, i) => [x, i]).sort((a, b) => ordemCat(cat(a[0]), cat(b[0])) || a[1] - b[1]).map(x => x[0]);

// ----- Documentação da obra (página Documentação e Início): a ordem é a ordem em que os documentos são tirados -----
const DOCUMENTOS = ['Certidão resumida', 'ITBI', 'Numeração', 'Unificação', 'Escritura', 'Licença ambiental', 'Alvará', 'Quadro de áreas',
  'Manifestos', 'BCI', 'Água e energia', 'Habite-se', 'Certidão de averbação', 'Averbação da construção', 'Engenharia'];
// Dependências: um documento só libera depois dos que estão na lista dele (OK ou "não se aplica").
const DOC_DEPENDE = { 'ITBI': ['Certidão resumida'], 'Escritura': ['ITBI'], 'Unificação': ['Escritura'], 'BCI': ['Numeração'],
  'Alvará': ['Escritura', 'Licença ambiental'], 'Água e energia': ['Numeração', 'BCI'], 'Habite-se': ['Alvará', 'Água e energia'],
  'Certidão de averbação': ['Habite-se'], 'Averbação da construção': ['Certidão de averbação'] };
// Containers = itens da tabela de Locações com "CONTAINER" no nome (escritório, normal…: cada um com seu preço).
// Na obra nova (Cadastro ou Orçamento → Começar a obra) vira um pedido em Locações; o técnico marca a chegada lá.
const ehContainer = nome => /CONTAINER/i.test(nome);
async function pedirContainers(obra, qtds, itens, quem) {
  const l = itens.filter(i => ehContainer(i.nome) && +qtds[i.nome] > 0); if (!l.length) return 0;
  const p = ok(await sb.from('loc_pedidos').insert({ obra, criado_por: quem, obs: 'Containers do cadastro da obra' }).select().single());
  ok(await sb.from('loc_pedido_itens').insert(l.map(i => ({ pedido_id: p.id, item: i.nome, quantidade: +qtds[i.nome], valor_mensal: +i.valor_mensal }))));
  return l.reduce((a, i) => a + +qtds[i.nome], 0);
}
// Lotes (Cadastro da obra e Orçamento): 1 lote = Unificação "não se aplica"; 2 ou mais = Unificação precisa ser feita (volta para pendente se estava "não se aplica")
async function unificacao(obra, lotes, quem) {
  if (!(lotes > 0)) return '';
  try {
    const at = ok(await sb.from('docs_obra').select('status').eq('obra', obra).eq('doc', 'Unificação'))[0]?.status;
    const por = { atualizado_em: new Date().toISOString(), atualizado_por: quem };
    if (lotes === 1 && !at) { ok(await sb.from('docs_obra').upsert({ obra, doc: 'Unificação', status: 'na', obs: '1 lote: não precisa unificar', ...por }, { onConflict: 'obra,doc' })); return ' Unificação: não se aplica (1 lote).'; }
    if (lotes > 1 && at === 'na') { ok(await sb.from('docs_obra').update({ status: null, obs: '', ...por }).eq('obra', obra).eq('doc', 'Unificação')); }
    return lotes > 1 && at !== 'ok' ? ` ${lotes} lotes: a Unificação entra na Documentação.` : '';
  } catch (e) { return ' (A Documentação não foi atualizada: precisa poder editar a Documentação.)'; }
}
// Prazo médio de cada documento (dias), usado para sugerir a previsão ao marcar "Em andamento".
const DOC_PRAZO = { 'Certidão resumida': 7, 'ITBI': 14, 'Numeração': 21, 'Unificação': 30, 'Escritura': 30, 'Licença ambiental': 45, 'Alvará': 30,
  'Quadro de áreas': 7, 'Manifestos': 14, 'BCI': 30, 'Água e energia': 30, 'Habite-se': 30, 'Certidão de averbação': 15, 'Averbação da construção': 30, 'Engenharia': 15 };
// linhas: docs_obra da obra ({ doc, status: 'andamento' | 'ok' | 'na' | null }). Vários documentos correm ao mesmo tempo:
// andamento = os que estão correndo; liberados = pendentes que já podem ser pedidos; falta(d) = dependências ainda não concluídas.
// atual = primeiro em andamento (ou, se nenhum, o primeiro liberado); proxima = o próximo liberado que ainda não foi pedido.
function docsSituacao(linhas) {
  const porDoc = {}; (linhas || []).forEach(l => porDoc[l.doc] = l);
  const feito = d => ['ok', 'na'].includes(porDoc[d]?.status), falta = d => (DOC_DEPENDE[d] || []).filter(x => !feito(x));
  const abertos = DOCUMENTOS.filter(d => !feito(d)), andamento = abertos.filter(d => porDoc[d]?.status === 'andamento');
  const liberados = abertos.filter(d => !porDoc[d]?.status && !falta(d).length), atual = andamento[0] || liberados[0] || abertos[0] || null;
  const feitos = DOCUMENTOS.length - abertos.length, na = DOCUMENTOS.filter(d => porDoc[d]?.status === 'na').length;
  const hoje = hojeISO(), atrasados = andamento.filter(d => porDoc[d].previsao && porDoc[d].previsao < hoje);
  return { porDoc, feitos, na, total: DOCUMENTOS.length, pct: feitos / DOCUMENTOS.length * 100, andamento, liberados, falta, atual, atrasados,
    proxima: liberados.find(d => d !== atual) || abertos.find(d => d !== atual && !andamento.includes(d)) || null };
}

// ----- Locações: fechamento mensal (a cada 30 dias da primeira chegada o mês fecha e vai para pagamento) -----
const isoMais = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const locDias = (a, b) => Math.max(1, Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 864e5));
// custo das linhas do pedido contado até a data d (a devolução antes de d para a contagem)
const locCustoAte = (cobranca, linhas, d) => linhas.reduce((a, l) => { if (!l.chegou_em || l.chegou_em > d) return a;
  const dias = locDias(l.chegou_em, l.devolvido_em && l.devolvido_em < d ? l.devolvido_em : d); return a + +l.quantidade * +l.valor_mensal * (cobranca === 'dia' ? dias / 30 : Math.ceil(dias / 30)); }, 0);
// mês fechado e ainda não pago: { k (nº do mês), de, ate, valor, pago } | null. Pedido todo devolvido fica para o pagamento final.
function locFechamento(p, linhas, pags, hoje = hojeISO()) {
  const ch = linhas.filter(l => l.chegou_em && l.chegou_em <= hoje).map(l => l.chegou_em).sort();
  if (p.pago_em || !ch.length || linhas.every(l => l.devolvido_em && l.devolvido_em <= hoje)) return null;
  const k = Math.floor(locDias(ch[0], hoje) / 30); if (k < 1) return null;
  const ate = isoMais(ch[0], 30 * k), meus = pags.filter(x => x.pedido_id === p.id), ult = meus.reduce((m, x) => x.ate > m ? x.ate : m, ''), pago = meus.reduce((a, x) => a + +x.valor, 0);
  if (ult >= ate) return null;
  const valor = Math.round((locCustoAte(p.cobranca, linhas, ate) - pago) * 100) / 100;
  return valor > 0.009 ? { k, de: ult || ch[0], ate, valor, pago } : null;
}

// ----- Supabase -----
const ok = r => { if (r.error) throw r.error; return r.data; };
// Erros do navegador/banco (em inglês) viram frases simples
const ERROS = [[/failed to fetch|networkerror|load failed|network request failed|fetch failed/i, 'sem internet agora. Nada foi perdido: tente de novo quando a conexão voltar.'],
  [/jwt expired|invalid jwt|refresh token/i, 'sua sessão expirou. Saia e entre de novo.'],
  [/row-level security|permission denied/i, 'seu usuário não tem permissão para isso.'],
  [/duplicate key|already exists/i, 'esse registro já existe.'],
  [/foreign key/i, 'esse item está ligado a outro cadastro do sistema.'],
  [/does not exist|schema cache|could not find the (table|function)/i, 'falta atualizar o banco de dados: rode o banco_de_dados.sql no SQL Editor do Supabase e atualize a página.']];
const msg = e => { const t = (e && (e.message || (typeof e === 'string' ? e : ''))) || 'erro inesperado.'; return (ERROS.find(([r]) => r.test(t)) || [, t])[1]; };
// Busca todas as linhas. O Supabase devolve no máximo 1000 por vez: se a 1ª página vier cheia,
// as próximas são buscadas 4 de cada vez, ao mesmo tempo (em vez de uma depois da outra).
// LEVE: o banco já manda o estoque somado (1 linha por obra + material + tipo) e o último preço de cada material.
// Se o banco ainda não tem essas views (falta rodar o banco_de_dados.sql), usa a tabela inteira como antes.
const movsResumo = () => todos(() => sb.from('movimentos_resumo').select('obra,material,tipo,quantidade,preco'))
  .catch(() => todos(() => sb.from('movimentos').select('obra,material,tipo,quantidade,preco')));
const ultimosPrecos = () => todos(() => sb.from('material_ultimo_preco').select('material,preco'))
  .catch(() => todos(() => sb.from('movimentos').select('material,preco').eq('tipo', 'E').gt('preco', 0).order('id')));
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
function toast(m, tipo) {
  let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  const erro = tipo ? tipo === 'erro' : /^(não |nao |erro|informe|escolha|cadastre|digite|marque|selecione|o banco|a data|já existe|essa |esse |falta|preencha|sem |valor inválido|nome diferente)/i.test(m);
  t.textContent = m; t.className = 'show ' + (erro ? 'erro' : 'ok'); clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', erro ? 4500 : 2600);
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
// ===== PAINEL do sistema (no lugar das janelas do navegador: confirm/alert) =====
// painel({ tom: 'ok'|'at'|'mal', titulo, texto | html, botoes: [{ t, v, pri, fn }], modal }) → fecha com o valor do botão.
// modal = escurece a página e espera a resposta; sem modal = aviso no canto (não trava a página).
const PNL_IC = { ok: '<path d="M20 6 9 17l-5-5"/>', at: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  mal: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M10 11v6M14 11v6"/>' };
function painel({ tom = 'at', titulo, texto = '', html, botoes, modal = true, fim = () => {} }) {
  document.querySelector('.pnl-fundo')?.fechar?.();
  const fundo = document.createElement('dialog'); fundo.className = 'pnl-fundo' + (modal ? '' : ' solto');   // <dialog>: fica por cima das outras janelas abertas
  fundo.innerHTML = `<div class="pnl tom-${tom}" role="${modal ? 'alertdialog' : 'status'}" ${modal ? 'aria-modal="true"' : ''} aria-labelledby="pnlT">
    <span class="pnl-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${PNL_IC[tom] || PNL_IC.at}</svg></span>
    <div class="pnl-c"><h3 id="pnlT">${esc(titulo)}</h3>${html ?? texto.split('\n\n').filter(Boolean).map(t => `<p>${esc(t).replace(/\n/g, '<br>')}</p>`).join('')}</div>
    <div class="pnl-bt">${botoes.map((b, i) => `<button type="button" class="pnl-b ${b.pri ? 'pnl-pri' : ''} ${b.pri && tom === 'mal' ? 'pnl-perigo' : ''}" data-i="${i}">${esc(b.t)}</button>`).join('')}</div></div>`;
  let saiu = false;
  const sai = v => { if (saiu) return; saiu = true; document.removeEventListener('keydown', tecla, true); fundo.classList.add('sai'); setTimeout(() => { fundo.close(); fundo.remove(); }, 160); fim(v); };
  const tecla = e => {
    if (e.key === 'Escape') { e.preventDefault(); sai(botoes.find(b => !b.pri)?.v ?? null); }
    if (e.key === 'Tab' && modal) { const l = [...fundo.querySelectorAll('button')], i = l.indexOf(document.activeElement); e.preventDefault(); l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length].focus(); }
  };
  fundo.fechar = () => sai(null);
  fundo.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { const x = botoes[+b.dataset.i]; x.fn?.(); sai(x.v); } else if (modal && e.target === fundo) sai(botoes.find(b => !b.pri)?.v ?? null); });
  fundo.addEventListener('cancel', e => e.preventDefault());
  document.addEventListener('keydown', tecla, true); document.body.appendChild(fundo); modal ? fundo.showModal() : fundo.show();
  if (matchMedia('(pointer:fine)').matches) (fundo.querySelector(tom === 'mal' ? '.pnl-b:not(.pnl-pri)' : '.pnl-b.pnl-pri') || fundo.querySelector('.pnl-b')).focus({ preventScroll: true });
  return fundo;
}
// confirmar('Pergunta?\n\nDetalhes…') → true/false. A 1ª parte vira o título; "Excluir/Apagar/Remover…" vira botão vermelho.
const PNL_VERBO = /^(Excluir|Apagar|Remover|Tirar|Finalizar|Reabrir|Começar|Marcar|Diminuir|Desfazer|Sair sem salvar|Voltar)\b/i;
function confirmar(texto, o = {}) {
  const [cab, ...resto] = String(texto).replace(/^([^\n]*?\?) (?=\S)/, '$1\n\n').split('\n\n'), [t1, ...t2] = cab.split('\n');   // "Pergunta? Detalhe." → título + texto
  const pag = /^Confirmar o pagamento/i.test(t1), mesmo = /(\p{L}+) mesmo assim\?/u.exec(texto)?.[1];
  if (pag) o = { botao: 'Confirmar pagamento', tom: 'ok', ...o };
  else if (mesmo && !o.botao) o = { ...o, botao: mesmo.charAt(0).toUpperCase() + mesmo.slice(1).toLowerCase() + ' mesmo assim' };
  const verbo = PNL_VERBO.exec(t1)?.[1], perigo = o.perigo ?? /^(Excluir|Apagar|Remover|Tirar)$/i.test(verbo || '');
  const titulo = o.titulo || t1.replace(/^[^\p{L}\d]+/u, '').replace(/:$/, '');
  const corpo = (o.titulo ? [cab, ...resto] : [t2.join('\n'), ...resto]).filter(x => x.trim()).join('\n\n');
  return new Promise(res => painel({ tom: perigo ? 'mal' : o.tom || 'at', titulo, texto: corpo, fim: v => res(v === true),
    botoes: [{ t: 'Cancelar', v: false }, { t: o.botao || (verbo ? verbo.charAt(0).toUpperCase() + verbo.slice(1).toLowerCase() : 'Continuar'), v: true, pri: true }] }));
}
// localStorage protegido (navegador anônimo ou bloqueado não quebra a página)
const memoria = prefixo => (prefixo = TMC_S2 ? prefixo.replace(/^tmc_/, 'tmc_s2_') : prefixo, {
  ler(k, padrao = '') { try { return localStorage.getItem(prefixo + k) ?? padrao; } catch (e) { return padrao; } },
  gravar(k, v) { try { localStorage.setItem(prefixo + k, v); } catch (e) {} },
  lerJSON(k) { try { return JSON.parse(localStorage.getItem(prefixo + k)); } catch (e) { return null; } },
  gravarJSON(k, v) { try { localStorage.setItem(prefixo + k, JSON.stringify(v)); } catch (e) {} }
});

// ----- cópia dos dados no aparelho: a página abre na hora com a última cópia e se atualiza em seguida -----
// Só a do usuário logado vale, e o botão Sair apaga todas. Não guardar CPF nem valores da Prestação de Contas.
const COPIA = TMC_S2 ? 'tmc_s2_copia_' : 'tmc_copia_';   // Sistema 2 tem a sua própria cópia (não mistura com o real)
const copia = {
  async ler(nome) {
    const s = await TMC.sessao(); if (!s) return null;
    try { const c = JSON.parse(localStorage.getItem(COPIA + nome)); return c?.uid === s.user.id ? c : null; } catch (e) { return null; }
  },
  gravar(nome, perfil, dados) { try { localStorage.setItem(COPIA + nome, JSON.stringify({ uid: perfil.id, em: Date.now(), perfil, dados })); } catch (e) {} },
  // grava um instante depois da última mudança (vários cliques seguidos = uma gravação só)
  gravarDepois(nome, perfil, guardar) { clearTimeout(this.t); this.t = setTimeout(() => this.gravar(nome, perfil, guardar()), 800); },
  apagarTudo() { try { Object.keys(localStorage).filter(k => k.startsWith('tmc_copia_') || k.startsWith('tmc_s2_copia_')).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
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
// Ícones de traço do sistema (24×24, stroke = cor do texto). Desenhados aqui: nenhuma imagem para baixar.
const ICONE = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  casa: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
  obra: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2"/>',
  compras: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3h3l2.5 12h11l2-8H6.5"/>',
  estoque: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  regua: '<path d="M3 17 17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  chave: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
  codigo: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  ferramenta: '<path d="M14.7 6.3a4 4 0 0 0 5 5L13 18l-3 3-4-4 3-3 6.7-6.7a4 4 0 0 0-1-1"/>',
  doc: '<path d="M14 3H6a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5V8.5z"/><path d="M14 3v5.5h5.5M9 14l2 2 4-4"/>',
  financeiro: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>',
  vendas: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  locacoes: '<path d="M2 17V7h12v10M14 10h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  guia: '<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="15.5" cy="10" r="1.2"/><path d="M12 21a2.5 2.5 0 0 1 0-5h1.5a2.5 2.5 0 0 0 2.5-2.5"/>',
  lua: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
};
const icone = (k, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONE[k] || ''}</svg>`;
// nome guardado em MAIÚSCULAS no banco → "Areia grossa" na tela (siglas, números e medidas continuam como estão)
const SIGLAS = new Set(['ITBI', 'BCI', 'PVC', 'CP', 'CPII', 'LED', 'TMC', 'CE', 'II', 'III', 'IV', 'TV', 'WC', 'PPR', 'CPVC', 'PEX', 'DR', 'IPTU', 'CNPJ', 'CPF', 'ART', 'RRT', 'SPP']);
// titulo = true (nome de obra): cada palavra com a primeira maiúscula, menos de/da/do/e ("Jabuti Garden Fase 2")
const MIUDAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'a', 'o', 'com', 'para']);
function bonito(t, titulo = false) {
  const s = String(t ?? ''); if (!s || s !== s.toUpperCase()) return s;          // já tem minúsculas: deixa como está
  let primeira = true;
  return s.split(/(\s+|\/|-|\(|\))/).map(p => {
    if (!/[A-ZÀ-Ú]/.test(p)) return p;
    const ini = primeira; primeira = false;
    if (/\d/.test(p) || SIGLAS.has(p)) return /^\d+X\d+$/.test(p) ? p.replace('X', ' × ') : p;
    const m = p.toLowerCase();
    return ini || (titulo && !MIUDAS.has(m)) ? m.charAt(0).toUpperCase() + m.slice(1) : m;
  }).join('').replace(/(\d)(MM|CM|M|KG|L)\b/g, (x, n, u) => n + ' ' + u.toLowerCase());   // 2,5MM → 2,5 mm
}

// Página aberta dentro de outra (aba da página Obras): sem menu lateral nem cabeçalho; links abrem na janela inteira
const EMBED = new URLSearchParams(location.search).has('embed');
if (EMBED) { document.documentElement.classList.add('embed'); document.head.insertAdjacentHTML('beforeend', '<base target="_top">'); }
TMC.MENU = [
  { t: 'Início', ic: 'casa', p: 'index.html', sempre: true },
  { t: 'Obras', ic: 'obra', sub: [
    { t: 'Orçamentos', p: 'obras.html?aba=orcamentos', m: 'orcamentos' },   // Obras: uma página só, com abas (obras.html?aba=…)
    { t: 'Cadastro', p: 'obras.html?aba=cadastro', m: 'cronograma' },
    { t: 'Andamento', p: 'obras.html', m: 'cronograma' },
    { t: 'Entregues', p: 'obras.html?aba=entregues', m: 'cronograma' },
    { t: 'Fornecedores', p: 'cotacao.html', m: 'material' }] },
  { t: 'Compras', ic: 'compras', p: 'material.html', m: 'material', sub: [   // o próprio "Compras" abre a página de compras; Estoque fica embaixo (página própria)
    { t: 'Estoque', p: 'estoque.html', m: 'estoque' }] },
  { t: 'Medições', ic: 'regua', sub: [
    { t: 'Medição', p: 'cronograma.html', m: 'cronograma' },
    { t: 'Físico-financeiro', p: 'fisico_financeiro.html', m: 'fisico' },
    { t: 'Mão de obra', p: 'folha_ponto.html', m: 'folha' }] },
  { t: 'Entregas', ic: 'chave', sub: [
    { t: 'Vistorias', p: 'vistoria.html', m: 'vistoria' },
    { t: 'Entrega das chaves', p: 'entrega_chaves.html', m: 'entrega' }] },
  { t: 'Retrabalhos', ic: 'ferramenta', p: 'retrabalhos.html', m: 'retrabalhos' },
  { t: 'Documentação', ic: 'doc', p: 'documentacao.html', m: 'documentacao' },
  { t: 'Financeiro', ic: 'financeiro', sub: [{ t: 'Prestação de contas', p: 'prestacao_contas.html', m: 'prestacao' },
    { t: 'Financeiro 2', p: 'dev_financeiro2.html', dev: true, s2: true }] },   // s2 = só aparece no Sistema 2
  { t: 'Vendas', ic: 'vendas', p: 'vendas.html', m: 'vendas' },
  { t: 'Locações', ic: 'locacoes', p: 'locacoes.html', m: 'locacoes' },
  { t: 'Desenvolvimento', ic: 'codigo', p: 'desenvolvimento.html', dev: true },   // pedidos de melhoria: Irisvan e Tiago
];
TMC.menuLateral = function (perfil) {
  if (!perfil || EMBED) return;
  document.querySelector('nav.lat')?.remove(); document.querySelector('.latFundo')?.remove();
  const ve = x => x.s2 && !TMC_S2 ? false : x.sempre || (x.dev ? !!(perfil.admin || perfil.paga_entregas) : x.novo || x.soAdmin ? !!perfil.admin : ['ver', 'editar'].includes(perfil[x.m]));
  if (TMC_S2) {   // Sistema 2: só o Irisvan e o Tiago; faixa em todas as telas para nunca confundir com o real
    if (!(perfil.admin || perfil.paga_entregas)) { TMC.sistema2(false); return; }
    document.querySelector('.faixaS2')?.remove();
    const f = `<div class="faixaS2" style="background:#3d4a35;color:#fff;padding:8px 16px;font-size:13.5px;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;text-align:center">
      <span style="background:#e3b85a;color:#3d2a00;font-weight:800;border-radius:999px;padding:2px 10px;font-size:12px">SISTEMA 2</span>
      <span>Cópia de teste • dados <b>separados</b> do sistema real</span><a href="#" class="sairS2" style="color:#fff;font-weight:700;text-decoration:underline">‹ Voltar ao sistema real</a></div>`;
    const cab = document.querySelector('header.topo, header.topo2'), m = document.querySelector('#painel, main');
    if (cab) cab.insertAdjacentHTML('afterend', f); else if (m) { m.insertAdjacentHTML('afterbegin', f); m.firstElementChild.style.cssText += ';border-radius:10px;margin:0 0 14px'; }
    else document.body.insertAdjacentHTML('afterbegin', f);
    document.querySelector('.sairS2').onclick = e => { e.preventDefault(); TMC.sistema2(false, 'desenvolvimento.html'); };
  }
  const aqui = location.pathname.split('/').pop() || 'index.html', busca = location.search;
  const ativo = x => { const [arq, q] = x.p.split('?'); return arq === aqui && (q ? busca.includes(q) : !/tela=|p=|ver=|aba=/.test(busca)); };
  const link = (x, cls = '') => `<a class="${cls} ${ativo(x) ? 'on' : ''}" href="${x.p}">${x.ic ? `<span class="ic">${icone(x.ic)}</span>` : ''}<span class="tx">${esc(x.t)}</span>${x.novo ? '<span class="novo">NOVO</span>' : ''}</a>`;
  const html = TMC.MENU.map(g => {
    if (!g.sub) return ve(g) ? link(g) : '';
    const l = g.sub.filter(ve), pg = g.p && ve(g); if (!l.length && !pg) return '';
    return `<div class="grupo"><a href="${pg ? g.p : l[0].p}" class="${pg && ativo(g) ? 'on' : l.some(ativo) ? 'dentro' : ''}"><span class="ic">${icone(g.ic)}</span><span class="tx">${esc(g.t)}</span></a><div class="sub">${l.map(x => link(x)).join('')}</div></div>`;
  }).join('');
  document.body.insertAdjacentHTML('afterbegin', `<nav class="lat" aria-label="Menu do sistema"><a class="latMarca" href="index.html"><img class="lg" src="logo.jpg" alt="TMC Engenharia"><img class="mi" src="icone.png" alt=""></a>${html}
    <div class="latPe"><span class="tx">${esc(perfil.nome)}${perfil.admin ? ' (admin)' : ''}</span><button type="button" class="latTema"></button><button type="button" class="latPin"></button><button type="button" class="latSair">Sair</button></div></nav><div class="latFundo"></div>`);
  document.body.classList.add('comLat');
  document.querySelector('.latSair').onclick = () => this.sair();
  // celular: barra de atalhos embaixo — Início, os 3 primeiros do menu que a pessoa vê e "Mais" (abre o menu)
  document.querySelector('.barraBaixo')?.remove();
  const atalhos = TMC.MENU.filter(g => !g.sempre).map(g => { const l = g.sub ? g.sub.filter(ve) : []; const p = g.sub ? (g.p && ve(g) ? g.p : l[0]?.p) : ve(g) ? g.p : null;
    return p ? { t: g.t, ic: g.ic, p, on: g.sub ? (g.p && ve(g) && ativo(g)) || l.some(ativo) : ativo(g) } : null; }).filter(Boolean).slice(0, 3);
  document.body.insertAdjacentHTML('beforeend', `<nav class="barraBaixo" aria-label="Atalhos">${[{ t: 'Início', ic: 'casa', p: 'index.html', on: aqui === 'index.html' }, ...atalhos].map(x => `<a href="${x.p}" class="${x.on ? 'on' : ''}"><span class="ic">${icone(x.ic)}</span>${esc(x.t)}</a>`).join('')}<button type="button" class="barraMais"><span class="ic">${icone('menu')}</span>Mais</button></nav>`);
  document.body.classList.add('comBarra');
  document.querySelector('.barraMais').onclick = () => document.body.classList.toggle('menuAberto');
  // computador: o painel fica recolhido (só ícones) e abre ao passar o mouse; 📌 deixa fixo aberto (lembrado no aparelho)
  const memLat = memoria('tmc_lat_'), pin = document.querySelector('.latPin');
  const aplica = () => { const fixo = memLat.ler('fixo') === '1'; document.body.classList.toggle('latMini', !fixo);
    pin.textContent = fixo ? '📌' : '📍'; pin.title = fixo ? 'Recolher o menu automaticamente' : 'Deixar o menu sempre aberto'; pin.setAttribute('aria-pressed', fixo); };
  pin.onclick = () => { memLat.gravar('fixo', memLat.ler('fixo') === '1' ? '0' : '1'); aplica(); pin.blur(); };   // sem o foco, recolhe ao tirar o mouse
  aplica();
  // modo escuro (lembrado no aparelho; a linha no <head> de cada página aplica antes de desenhar)
  const tema = document.querySelector('.latTema'), raiz = document.documentElement;
  const pinta = () => { const esc = raiz.classList.contains('escuro'); tema.innerHTML = icone(esc ? 'sol' : 'lua'); tema.title = esc ? 'Modo claro' : 'Modo escuro'; };
  tema.onclick = () => { raiz.classList.toggle('escuro'); try { localStorage.setItem('tmc_tema', raiz.classList.contains('escuro') ? 'escuro' : 'claro'); } catch (e) {} pinta(); tema.blur(); };
  pinta();
  document.querySelector('.latFundo').onclick = () => document.body.classList.remove('menuAberto');
  // botão ☰ (celular) no começo do cabeçalho da página
  const cab = document.querySelector('header.topo, header.topo2 .lim');
  if (cab && !cab.querySelector('.menuBtn')) {
    cab.insertAdjacentHTML('afterbegin', '<button type="button" class="menuBtn" aria-label="Abrir o menu">☰</button>');
    cab.querySelector('.menuBtn').onclick = () => document.body.classList.toggle('menuAberto');
  }
};
// Liga/desliga o Sistema 2 neste aparelho e recarrega (vai para a página indicada)
TMC.sistema2 = function (ligar, pagina = 'index.html') {
  try { ligar ? localStorage.setItem('tmc_sistema', '2') : localStorage.removeItem('tmc_sistema'); } catch (e) {}
  location.href = pagina;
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
