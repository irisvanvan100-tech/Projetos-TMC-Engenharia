// ============================================================
// COMPRAS: aba 🛒 Lista de compras (previsto da obra pelo modelo de 1 bloco + lista para o fornecedor)
// Carrega ANTES do script do material.html; usa de lá (só na hora de rodar): st.obra, obras, editor, perfil
// O modelo de 1 bloco e os movimentos são do Estoque; aqui só são lidos.
// ============================================================
let modelo, materiais = [], movs = [], ULT = {}, perdaPadrao = 5, listas = [], andamento = [], fora = [];   // fora: comprado fora do sistema (não entra no estoque)      // modelo: undefined = carregando, null = sem acesso
const memC = memoria('tmc_compras_');
const cp = { sel: {}, listaId: null, nome: '', comPrecos: memC.ler('comPrecos', '1') === '1', cat: 'TODAS', busca: '', soFalta: false, prev: null, obra: '' };
const registrarC = texto => sb.from('historico').insert({ modulo: 'material', usuario: perfil.nome, texto }).then(() => {}, () => {});

async function carregarCompras() {
  try {
    let p;
    let up;
    [modelo, listas, materiais, movs, p, up] = await Promise.all([
      todos(() => sb.from('modelo_bloco').select('*').order('ordem')),
      todos(() => sb.from('listas_compra').select('*').order('criado_em', { ascending: false })),
      todos(() => sb.from('materiais').select('nome,categoria,unidade,comprimento')),
      movsResumo(),                                                  // estoque já somado pelo banco
      sb.from('parametros').select('valor').eq('chave', 'perda_padrao').maybeSingle().then(ok),
      ultimosPrecos()
    ]);
    ULT = {}; up.forEach(x => ULT[x.material] = +x.preco);
    andamento = await todos(() => sb.from('crono_status').select('obra,setor,item,apto,nivel')).catch(() => []);   // para os avisos de compra
    fora = await todos(() => sb.from('compras_fora').select('*')).catch(() => []);
    if (p) perdaPadrao = +p.valor;
  } catch (e) { modelo = null; }   // sem acesso ao estoque ou banco ainda sem as tabelas
}

// ----- cálculo: previsto, comprado, usado, saldo, falta e preço de cada material da obra -----
const obraCompra = () => obras.find(o => o.nome === st.obra && o.blocos > 0);
const previsto = (it, blocos) => Math.ceil(it.quantidade * blocos * (1 + (it.perda ?? perdaPadrao) / 100) - 1e-9);
const mesmaObraC = (a, b) => semAcento(String(a || '').trim().toUpperCase()) === semAcento(String(b || '').trim().toUpperCase());
function planejamento() {
  const o = obraCompra(); if (!o || !modelo) return [];
  const ult = { ...ULT }, mov = {}, cat = {}, fo = {};
  fora.filter(f => mesmaObraC(f.obra, o.nome)).forEach(f => fo[f.material] = +f.quantidade);
  movs.forEach(m => {
    if (!mesmaObraC(m.obra, o.nome)) return;
    const r = (mov[m.material] ??= { e: 0, s: 0 }); if (m.tipo === 'E') r.e += +m.quantidade; else r.s += +m.quantidade;
  });
  materiais.forEach(m => cat[m.nome] = m.categoria);
  return modeloDaObra(modelo, o, materiais).map(it => {
    const r = mov[it.material] || { e: 0, s: 0 }, prev = previsto(it, o.blocos), f = fo[it.material] || 0, comp = r.e + f;
    const tam = it.comprimento ? +it.comprimento : null;                     // peça com tamanho: preco_ref é por metro
    const preco = ult[it.material] ?? (it.preco_ref != null ? +it.preco_ref * (tam || 1) : null);   // sempre por peça/unidade
    const precoM = tam && preco != null ? preco / tam : null;
    return { ...it, cat: cat[it.material] || 'OUTROS', prev, comp, fora: f, usado: r.s, saldo: r.e - r.s, falta: Math.max(0, prev - comp),
             preco, tam, precoM, fonte: ult[it.material] != null ? 'último pago' : it.preco_ref != null ? 'planilha' : '' };
  });
}
const itensSelecionados = plano => porOrdemCat(plano).filter(x => cp.sel[x.material] != null)
  .map(x => ({ material: x.material, unidade: x.unidade, quantidade: cp.sel[x.material], preco: x.preco, tam: x.tam, precoM: x.precoM }));
// texto da metragem de peça com tamanho: "26 × 5,50 m = 143 m • R$ 10,98/m"
const metragem = x => x.tam ? `${num(x.quantidade)} × ${metros(x.tam)} m = ${num(x.quantidade * x.tam)} m${x.precoM != null ? ` • ${brl(x.precoM)}/m` : ''}` : '';
const totalItens = itens => itens.reduce((a, x) => a + (x.preco != null ? x.quantidade * x.preco : 0), 0);
const filtraCat = (l, cat, busca) => l.filter(x => (cat === 'TODAS' || x.cat === cat) && x.material.toLowerCase().includes(busca.toLowerCase()));
const chipsCat = (l, atual, attr) => `<div class="chips">${['TODAS', ...[...new Set(l.map(x => x.cat))].sort(ordemCat)].map(c => `<button class="${c === atual ? 'on' : ''}" ${attr}="${esc(c)}">${esc(c === 'TODAS' ? 'Todas' : bonito(c))}</button>`).join('')}</div>`;
const SEM_TABELAS = '<div class="card">Não foi possível abrir a lista de compras. Rode o <b>banco_de_dados.sql</b> novo no Supabase.</div>';

// ----- aba 🛒 Compras -----
function rC() {
  if (modelo === undefined) return '<div class="card">Carregando…</div>';
  if (!modelo) return SEM_TABELAS;
  const o = obraCompra();
  if (cp.obra !== st.obra) { cp.obra = st.obra; cp.sel = {}; cp.listaId = null; cp.nome = ''; }   // trocou de obra: começa outra lista
  if (!o) return '<div class="card">Cadastre a quantidade de blocos desta obra em <b>Obras › Cadastro</b>.</div>';
  const plano = planejamento(), vale = k => plano.reduce((a, x) => a + (x.preco != null ? x[k] * x.preco : 0), 0);
  const semPreco = plano.filter(x => x.preco == null).length;
  const lista = porOrdemCat(filtraCat(plano, cp.cat, cp.busca).filter(x => !cp.soFalta || x.falta > 0));
  const av = avisosCompra(setoresPct(andamento.filter(s => s.obra === o.nome), o.blocos * 4), plano);
  return (av.length ? `<div class="avisos"><h3>⚠️ Hora de comprar</h3>${av.map(a => `<p>${textoAviso(a)}</p>`).join('')}</div>` : '') + `<div class="card"><p class="muted" style="margin:0">${o.poste ? `🔌 Obra <b>${textoPoste(o.poste)}</b>: ${o.poste === 'contrario' ? 'poste de 6 m, rack, barra roscada e +1 roldana por bloco incluídos' : 'sem poste, rack e barra roscada'}.<br>` : '⚠️ Posição do poste não informada (Obras › Cadastro › ✏️ Editar): previsto pelo modelo normal.<br>'}${o.blocos} ${o.blocos === 1 ? 'bloco' : 'blocos'} = ${o.blocos * 4} apartamentos • previsto = quantidade de 1 bloco × ${o.blocos} + ${num(perdaPadrao)}% de perda (padrão), arredondado para cima.</p></div>
  <div class="resumo"><div>Previsto da obra<b>${brl(vale('prev'))}</b></div><div>Já comprado<b>${brl(vale('comp'))}</b></div><div>Falta comprar<b>${brl(vale('falta'))}</b></div></div>
  <div class="card"><input id="cBusca" placeholder="🔍 Buscar material" value="${esc(cp.busca)}" autocomplete="off">
    ${chipsCat(plano, cp.cat, 'data-ccat')}
    <div class="cfiltro"><label class="ck"><input type="checkbox" id="cSoFalta" ${cp.soFalta ? 'checked' : ''}> Mostrar só o que falta comprar</label>
      ${lista.some(x => x.falta > 0 && cp.sel[x.material] == null) ? `<button class="pq editor tudo" id="cTudo" type="button">☑ Selecionar tudo (${lista.filter(x => x.falta > 0 && cp.sel[x.material] == null).length})</button>` : ''}
      ${Object.keys(cp.sel).length ? `<button class="pq editor" id="cZerar" type="button">✕ Zerar seleção (${Object.keys(cp.sel).length})</button>` : ''}</div>
    <div class="cl" id="cLista">${lista.map(linhaCompra).join('') || '<p class="muted">Nenhum material.</p>'}</div></div>
  ${rPorQue(o, plano)}${rListas()}`;
}
// 🔎 por que ainda falta? compras desta obra com nome que não está no modelo + itens do modelo sem nenhuma compra
function rPorQue(o, plano) {
  const falta = plano.filter(x => x.falta > 0); if (!falta.length) return '';
  const noModelo = new Set(plano.map(x => x.material)), outros = {};
  movs.filter(m => m.tipo === 'E' && mesmaObraC(m.obra, o.nome) && !noModelo.has(m.material)).forEach(m => { const r = (outros[m.material] ??= { q: 0, v: 0 }); r.q += +m.quantidade; r.v += +m.quantidade * (+m.preco || 0); });
  const lo = Object.entries(outros).sort((a, b) => b[1].v - a[1].v), nada = falta.filter(x => !x.comp), vNada = nada.reduce((a, x) => a + (x.preco != null ? x.falta * x.preco : 0), 0);
  return `<details class="card porque"><summary><b>🔎 Por que ainda falta comprar?</b> <small class="muted">${falta.length} itens</small></summary>
    <p class="muted" style="margin:8px 0">A lista só conta como comprado o que foi <b>registrado no sistema com o mesmo nome do modelo</b> (Compras › Entregas, lista marcada como comprada ou entrada no Estoque). Compras feitas antes do sistema não aparecem.</p>
    <p style="margin:8px 0"><b>${nada.length}</b> itens do modelo <b>não têm nenhuma compra registrada</b>${vNada ? ` (${brl(vNada)})` : ''}. Se eles já foram comprados antes do sistema, use <b>✔ Já comprado</b> em cada item ou o botão abaixo.</p>
    ${editor ? `<button class="pq" id="cForaTudo" type="button">✔ Marcar tudo o que falta como já comprado (fora do sistema)</button>` : ''}
    ${lo.length ? `<p style="margin:12px 0 6px"><b>${lo.length}</b> compras desta obra têm um nome que <b>não está no modelo</b> (por isso não contam). Se for o mesmo material com outro nome, acerte o nome em <a href="estoque.html">Estoque</a> (✏️ Renomear) ou no Modelo:</p>
      <div class="porqueL">${lo.slice(0, 25).map(([m, r]) => `<span>${esc(m)}</span><span>${num(r.q)}</span><span>${r.v ? brl(r.v) : '—'}</span>`).join('')}</div>${lo.length > 25 ? `<p class="muted">… e mais ${lo.length - 25}.</p>` : ''}` : ''}
  </details>`;
}
function linhaCompra(x) {
  const q = cp.sel[x.material], on = q != null;
  return `<div class="ci ${on ? 'on' : ''}">
    <label class="ck"><input type="checkbox" class="editor" data-sel="${esc(x.material)}" ${on ? 'checked' : ''}><span><b>${esc(bonito(x.material))}</b><small>${esc(bonito(x.cat))} • ${esc(x.unidade)}</small></span></label>
    <div class="nums"><span>Previsto<b>${num(x.prev)}</b></span><span>Comprado<b>${num(x.comp)}</b>${x.fora ? `<small class="fora">${num(x.fora)} fora do sistema${editor ? ` <a href="#" data-desfora="${esc(x.material)}">desfazer</a>` : ''}</small>` : ''}</span><span>Usado<b>${num(x.usado)}</b></span><span>Saldo<b>${num(x.saldo)}</b></span><span class="${x.falta ? 'fx' : ''}">Falta<b>${num(x.falta)}</b></span></div>
    <div class="pr">${x.preco == null ? '<small>sem preço</small>' : x.tam ? `${brl(x.precoM)}/m • peça de ${metros(x.tam)} m = ${brl(x.preco)} <small>(${x.fonte})</small>` : `${brl(x.preco)}/${esc(x.unidade)} <small>(${x.fonte})</small>`}
      ${editor && x.falta > 0 && !on ? `<button class="pq jaComp" type="button" data-fora="${esc(x.material)}" title="Já foi comprado antes do sistema (não entra no estoque)">✔ Já comprado</button>` : ''}
      ${on ? `<span class="qt">Comprar <input data-qtd="${esc(x.material)}" value="${num(q)}" inputmode="decimal" aria-label="Quantidade a comprar"> <b data-tt="${esc(x.material)}">${x.preco != null ? brl(q * x.preco) : ''}</b>${x.tam ? ` <small data-tm="${esc(x.material)}">= ${num(q * x.tam)} m</small>` : ''}</span>` : ''}</div></div>`;
}
function rListas() {
  return `<div class="card"><b>Listas guardadas</b>${cp.listaId ? ` <button class="pq editor" id="cNova">+ Nova lista</button>` : ''}
    <table>${listas.map(l => `<tr><td><b>${esc(l.nome)}</b><div class="muted">${esc(l.obra)} • ${fmtDH(l.criado_em)} • ${l.itens.length} itens${l.com_precos ? ' • ' + brl(l.total) : ''}</div>${l.comprada_em ? `<div class="comprada">✅ Comprada em ${fmtData(l.comprada_em.slice(0, 10))}${l.fornecedor ? ' • ' + esc(l.fornecedor) : ''} • lançada no estoque</div>` : ''}</td>
      <td class="n">${!l.comprada_em ? `<a class="pq editor" href="cotacao.html?lista=${l.id}" title="Mandar esta lista para fornecedores cotarem">📨 Cotar</a> ` : ''}<button class="pq" data-labrir="${l.id}">Abrir</button> <button class="pq" data-lpdf="${l.id}">📄</button> <button class="pq editor" data-ldel="${l.id}" aria-label="Excluir lista">🗑</button></td></tr>`).join('')
      || '<tr><td class="muted">Nenhuma lista guardada ainda.</td></tr>'}</table></div>`;
}
// barra fixa com o resumo da seleção
function atualizaBarra() {
  const itens = itensSelecionados(planejamento()), n = itens.length;
  $('fabC').hidden = st.aba !== 'compras' || !n;
  $('fabC').querySelector('button').textContent = `🛒 ${n} ${n === 1 ? 'item' : 'itens'} • ${brl(totalItens(itens))} — Ver prévia`;
}

// ----- prévia, PDF e guardar -----
function abrePrevia(dados) {
  cp.prev = dados;
  $('cNome').value = dados.nome; $('cPrecos').checked = dados.comPrecos; $('cGuardar').hidden = !dados.daSelecao || !editor;
  $('cGuardar').textContent = cp.listaId ? '💾 Atualizar lista' : '💾 Guardar lista';
  const lista = listas.find(l => l.id === dados.listaId);
  $('cComprar').hidden = !editor || !!lista?.comprada_em;           // lista já comprada não lança de novo
  $('cForn').value = lista?.fornecedor || ''; $('cForn').hidden = $('cComprar').hidden;
  abrirJanela($('ovC')); desenhaFolha();   // abre antes, para a folha saber a largura da tela
}
function desenhaFolha() {
  const d = cp.prev, p = $('cPrecos').checked, tot = totalItens(d.itens);
  $('paperC').innerHTML = `<div class="fc-cab"><img src="logo.jpg" alt="TMC Engenharia"><div><h3>LISTA DE COMPRAS</h3><div>${esc($('cNome').value || d.nome)}</div></div></div>
    <div class="fc-info"><span><small>Obra</small>${esc(d.obra)}</span><span><small>Data</small>${new Date().toLocaleDateString('pt-BR')}</span><span><small>Itens</small>${d.itens.length}</span>${p ? `<span><small>Total</small>${brl(tot)}</span>` : ''}</div>
    <table><thead><tr><th>Nº</th><th>Material</th><th>Unid.</th><th class="n">Qtd.</th>${p ? '<th class="n">Preço un.</th><th class="n">Total</th>' : ''}</tr></thead>
    <tbody>${d.itens.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.material)}${x.tam ? `<div class="fc-nota">${esc(metragem(x))}</div>` : ''}</td><td>${esc(x.unidade)}</td><td class="n">${num(x.quantidade)}</td>${p ? `<td class="n">${x.preco != null ? brl(x.preco) : '—'}</td><td class="n">${x.preco != null ? brl(x.quantidade * x.preco) : '—'}</td>` : ''}</tr>`).join('')}</tbody>
    ${p ? `<tfoot><tr><td colspan="5">TOTAL</td><td class="n">${brl(tot)}</td></tr></tfoot>` : ''}</table>
    ${p && d.itens.some(x => x.preco == null) ? '<p class="fc-nota">— item sem preço cadastrado (não entra no total).</p>' : ''}`;
  encaixarFolha($('scaleBoxC'), $('scalerC'), 794);
}
async function pdfCompras() {
  const d = cp.prev, p = $('cPrecos').checked, nome = $('cNome').value.trim() || d.nome;
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), OLIVA = [122, 139, 111], M = 14;
  try { doc.addImage(await logoPdf(), 'JPEG', M, 10, 34, 21); } catch (e) {}
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('LISTA DE COMPRAS', 54, 19);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(nome, 54, 25);
  doc.text(`Obra: ${d.obra}   •   Data: ${new Date().toLocaleDateString('pt-BR')}   •   Itens: ${d.itens.length}`, M, 38);
  const head = ['Nº', 'Material', 'Unid.', 'Qtd.', ...(p ? ['Preço un.', 'Total'] : [])];
  const body = d.itens.map((x, i) => [i + 1, x.tam ? `${x.material}\n${metragem(x)}` : x.material, x.unidade, num(x.quantidade), ...(p ? [x.preco != null ? brl(x.preco) : '—', x.preco != null ? brl(x.quantidade * x.preco) : '—'] : [])]);
  doc.autoTable({ startY: 42, margin: { left: M, right: M, bottom: 16 }, head: [head], body,
    foot: p ? [[{ content: 'TOTAL', colSpan: 5, styles: { halign: 'right' } }, brl(totalItens(d.itens))]] : undefined,
    styles: { fontSize: 9, cellPadding: 1.8 }, headStyles: { fillColor: OLIVA }, footStyles: { fillColor: [239, 232, 220], textColor: 20, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 10 }, 2: { cellWidth: 16 }, 3: { halign: 'right', cellWidth: 18 }, 4: { halign: 'right', cellWidth: 26 }, 5: { halign: 'right', cellWidth: 28 } } });
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110); doc.text('TMC Engenharia • Lista de compras • ' + d.obra, M, 290); doc.text(`Página ${i} de ${n}`, 196, 290, { align: 'right' }); }
  doc.save(nomeArquivo('lista_compras', d.obra, nome));
}
// grava a lista da prévia (nova ou atualizando a aberta) e devolve o id
async function gravaLista(nome) {
  const d = cp.prev, dados = { obra: d.obra, nome, com_precos: $('cPrecos').checked, itens: d.itens, total: totalItens(d.itens) };
  if (cp.listaId) { ok(await sb.from('listas_compra').update(dados).eq('id', cp.listaId)); Object.assign(listas.find(l => l.id === cp.listaId), dados); }
  else { const l = ok(await sb.from('listas_compra').insert({ ...dados, criado_por: perfil.nome }).select().single()); listas.unshift(l); cp.listaId = l.id; }
  cp.nome = nome; return cp.listaId;
}
// PDF com os materiais do modelo que ainda não têm preço (nem compra registrada), por categoria, para cotar
async function pdfSemPreco() {
  const o = obraCompra(), l = planejamento().filter(x => x.preco == null).sort((a, b) => a.cat.localeCompare(b.cat) || a.material.localeCompare(b.material));
  if (!l.length) return toast('Todos os materiais já têm preço.');
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), OLIVA = [122, 139, 111], M = 14;
  try { doc.addImage(await logoPdf(), 'JPEG', M, 10, 34, 21); } catch (e) {}
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('MATERIAIS SEM PREÇO', 54, 18);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90);
  doc.text('Modelo de 1 bloco (4 apartamentos): itens ainda sem preço cadastrado', 54, 24); doc.setTextColor(20);
  doc.text(`Obra: ${o.nome} (${o.blocos} ${o.blocos === 1 ? 'bloco' : 'blocos'})   •   Data: ${new Date().toLocaleDateString('pt-BR')}   •   Itens: ${l.length}`, M, 38);
  const porCat = {}; l.forEach(x => (porCat[x.cat] ??= []).push(x));
  const body = []; let n = 0;
  Object.entries(porCat).sort((a, b) => ordemCat(a[0], b[0])).forEach(([c, itens]) => {
    body.push([{ content: `${c} (${itens.length})`, colSpan: 6, styles: { fillColor: [239, 232, 220], fontStyle: 'bold' } }]);
    itens.forEach(x => body.push([++n, x.tam ? `${x.material} (peça de ${metros(x.tam)} m)` : x.material, x.unidade, num(x.quantidade), num(x.prev), x.tam ? 'R$          /m' : '']));
  });
  doc.autoTable({ startY: 42, margin: { left: M, right: M, bottom: 16 }, head: [['Nº', 'Material', 'Unid.', 'Qtd./bloco', 'Previsto na obra', 'Preço un. (preencher)']], body,
    styles: { fontSize: 8.5, cellPadding: 1.6 }, headStyles: { fillColor: OLIVA },
    columnStyles: { 0: { cellWidth: 9 }, 2: { cellWidth: 14 }, 3: { halign: 'right', cellWidth: 20 }, 4: { halign: 'right', cellWidth: 26 }, 5: { cellWidth: 34 } } });
  const pags = doc.getNumberOfPages();
  for (let i = 1; i <= pags; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110); doc.text('TMC Engenharia • Materiais sem preço • ' + o.nome, M, 290); doc.text(`Página ${i} de ${pags}`, 196, 290, { align: 'right' }); }
  doc.save(nomeArquivo('materiais_sem_preco', o.nome, hojeISO()));
}
async function guardarLista() {
  const d = cp.prev, nome = $('cNome').value.trim();
  if (!nome) return toast('Dê um nome para a lista.');
  try {
    await gravaLista(nome); registrarC(`Lista de compras guardada: ${nome} (${d.obra}, ${d.itens.length} itens)`);
    toast('Lista guardada.'); fecharJanela($('ovC')); renderC();
  } catch (e) { toast('Não foi possível guardar: ' + msg(e)); }
}
// Comprado: os itens entram como ENTRADA no estoque da obra e a lista fica marcada (não lança duas vezes)
async function marcarComprado() {
  const d = cp.prev, itens = d.itens.filter(x => +x.quantidade > 0), fornecedor = UP($('cForn').value.trim()), nome = $('cNome').value.trim() || d.nome;
  if (!itens.length) return toast('A lista não tem itens com quantidade.');
  // compra repetida: item que já está todo comprado, ou quantidade maior do que o que falta
  const pl = Object.fromEntries(planejamento().map(x => [x.material, x]));
  const ja = itens.filter(x => pl[x.material] && pl[x.material].falta <= 0), acima = itens.filter(x => pl[x.material]?.falta > 0 && +x.quantidade > pl[x.material].falta + 1e-9);
  if ((ja.length || acima.length) && !await confirmar(`⚠️ Atenção, compra repetida:\n${ja.length ? `\n• Já comprados por completo nesta obra (${ja.length}): ${ja.slice(0, 8).map(x => x.material).join(', ')}${ja.length > 8 ? '…' : ''}` : ''}${acima.length ? `\n• Acima do que falta (${acima.length}): ${acima.slice(0, 8).map(x => `${x.material} (falta ${num(pl[x.material].falta)}, na lista ${num(x.quantidade)})`).join(', ')}${acima.length > 8 ? '…' : ''}` : ''}\n\nComprar assim mesmo?`)) return;
  if (!await confirmar(`Marcar "${nome}" como COMPRADA?\n\nOs ${itens.length} itens entram como entrada no estoque de ${d.obra}${totalItens(itens) ? `, total ${brl(totalItens(itens))}` : ''}.`)) return;
  const b = $('cComprar'); b.disabled = true;
  let id, marcou = false;
  try {
    id = d.daSelecao ? await gravaLista(nome) : d.listaId;
    const agora = new Date().toISOString();
    ok(await sb.from('listas_compra').update({ comprada_em: agora, comprada_por: perfil.nome, fornecedor }).eq('id', id)); marcou = true;
    const novos = ok(await sb.from('movimentos').insert(itens.map(x => ({ tipo: 'E', material: x.material, quantidade: +x.quantidade, preco: x.preco ?? 0,
      fornecedor, nota: '', obra: d.obra, usuario: perfil.nome }))).select());
    movs.push(...novos); novos.forEach(m => { if (+m.preco > 0) ULT[m.material] = +m.preco; });
    Object.assign(listas.find(l => l.id === id), { comprada_em: agora, comprada_por: perfil.nome, fornecedor });
    registrarC(`Lista comprada: ${nome} (${d.obra}, ${itens.length} itens${fornecedor ? ', ' + fornecedor : ''}) — lançada no estoque`);
    cp.sel = {}; cp.listaId = null; cp.nome = '';
    toast(`✅ ${itens.length} itens lançados no estoque de ${d.obra}.`); fecharJanela($('ovC')); renderC();
  } catch (e) {
    if (marcou) await sb.from('listas_compra').update({ comprada_em: null, comprada_por: null }).eq('id', id).then(() => {}, () => {});   // nada foi para o estoque: desfaz a marca
    toast('Não foi possível lançar no estoque: ' + msg(e));
  }
  b.disabled = false;
}

// ----- eventos -----
const redesenha = () => { const y = scrollY; renderC(); scrollTo(0, y); };
// comprado fora do sistema: soma o que falta do item (não mexe no estoque)
async function marcarFora(itens) {
  const o = obraCompra(); if (!o || !itens.length) return;
  const linhas = itens.map(x => ({ obra: o.nome, material: x.material, quantidade: (x.fora || 0) + x.falta, criado_por: perfil.nome }));
  try {
    ok(await sb.from('compras_fora').upsert(linhas, { onConflict: 'obra,material' }));
    linhas.forEach(l => { const f = fora.find(y => mesmaObraC(y.obra, l.obra) && y.material === l.material); if (f) f.quantidade = l.quantidade; else fora.push(l); });
    registrarC(`${o.nome}: ${itens.length} ${itens.length === 1 ? 'item marcado' : 'itens marcados'} como já comprado fora do sistema${itens.length <= 5 ? ' (' + itens.map(x => x.material).join(', ') + ')' : ''}`);
    redesenha(); toast(itens.length === 1 ? `${itens[0].material}: marcado como já comprado.` : `${itens.length} itens marcados como já comprados.`);
  } catch (e) { toast('Não foi possível salvar: ' + msg(e) + (/compras_fora/.test(msg(e)) ? ' (rode o banco_de_dados.sql novo)' : '')); }
}
$('appC').addEventListener('click', async e => {
  const fo = e.target.closest('[data-fora],#cForaTudo,[data-desfora]');
  if (fo) {
    e.preventDefault(); if (!editor) return;
    const pl = planejamento();
    if (fo.dataset.fora) return marcarFora(pl.filter(x => x.material === fo.dataset.fora && x.falta > 0));
    if (fo.dataset.desfora) {
      const o = obraCompra(), m = fo.dataset.desfora; if (!await confirmar(`Desfazer "já comprado fora do sistema" de ${m}?`)) return;
      try { ok(await sb.from('compras_fora').delete().eq('obra', o.nome).eq('material', m)); fora = fora.filter(y => !(mesmaObraC(y.obra, o.nome) && y.material === m)); registrarC(`${o.nome}: ${m} voltou a faltar (desfeito "já comprado")`); redesenha(); }
      catch (err) { toast('Não foi possível desfazer: ' + msg(err)); }
      return;
    }
    const l = pl.filter(x => x.falta > 0), v = l.reduce((a, x) => a + (x.preco != null ? x.falta * x.preco : 0), 0);
    if (!await confirmar(`Marcar os ${l.length} itens que faltam como JÁ COMPRADOS (fora do sistema)${v ? `, ${brl(v)}` : ''}?\n\nEles saem do "Falta comprar". O estoque não muda. Dá para desfazer em cada item.`)) return;
    return marcarFora(l);
  }
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.ccat) { cp.cat = d.ccat; redesenha(); }
  else if (b.id === 'cTudo') {   // marca o que está na tela e ainda falta comprar, com a quantidade que falta
    const l = filtraCat(planejamento(), cp.cat, cp.busca).filter(x => (!cp.soFalta || x.falta > 0) && x.falta > 0 && cp.sel[x.material] == null);
    l.forEach(x => { cp.sel[x.material] = x.falta; }); redesenha(); toast(`${l.length} ${l.length === 1 ? 'item selecionado' : 'itens selecionados'}.`);
  }
  else if (b.id === 'cSemPreco') {
    b.disabled = true; b.textContent = 'Gerando…';
    try { await pdfSemPreco(); } catch (err) { toast('Não foi possível gerar o PDF: ' + msg(err)); }
    renderC();
  }
  else if (b.id === 'cNova' || b.id === 'cZerar') { cp.sel = {}; cp.listaId = null; cp.nome = ''; redesenha(); if (b.id === 'cZerar') toast('Seleção zerada.'); }
  else if (d.labrir) {
    const l = listas.find(x => x.id == d.labrir); if (l.obra !== st.obra) { st.obra = l.obra; mem.gravar('obra', st.obra); render(); } cp.obra = l.obra; cp.listaId = l.id; cp.nome = l.nome; cp.comPrecos = l.com_precos;
    cp.sel = Object.fromEntries(l.itens.map(x => [x.material, +x.quantidade])); renderC(); scrollTo(0, 0); toast(`Lista "${l.nome}" aberta.`);
  }
  else if (d.lpdf) { const l = listas.find(x => x.id == d.lpdf); abrePrevia({ obra: l.obra, nome: l.nome, comPrecos: l.com_precos, itens: l.itens, daSelecao: false, listaId: l.id }); }
  else if (d.ldel) {
    const l = listas.find(x => x.id == d.ldel); if (!await confirmar(`Excluir a lista "${l.nome}"?`)) return;
    try { ok(await sb.from('listas_compra').delete().eq('id', l.id)); listas = listas.filter(x => x.id !== l.id); if (cp.listaId === l.id) cp.listaId = null; redesenha(); }
    catch (err) { toast('Não foi possível excluir: ' + msg(err)); }
  }
});
$('appC').addEventListener('change', async e => {
  const t = e.target; 
  if (t.id === 'cSoFalta') { cp.soFalta = t.checked; redesenha(); }
  else if (t.dataset.sel) {
    const x = planejamento().find(p => p.material === t.dataset.sel);
    if (t.checked) cp.sel[x.material] = x.falta; else delete cp.sel[x.material];
    redesenha();
  }
});
$('appC').addEventListener('input', e => {
  const t = e.target; 
  if (t.id === 'cBusca') { cp.busca = t.value; $('cLista').innerHTML = filtraCat(planejamento(), cp.cat, cp.busca).filter(x => !cp.soFalta || x.falta > 0).map(linhaCompra).join('') || '<p class="muted">Nenhum material.</p>'; }
  else if (t.dataset.qtd) {
    const q = lerNum(t.value) || 0, x = planejamento().find(p => p.material === t.dataset.qtd);
    cp.sel[x.material] = q;
    const tt = document.querySelector(`[data-tt="${CSS.escape(x.material)}"]`); if (tt && x.preco != null) tt.textContent = brl(q * x.preco);
    const tm = document.querySelector(`[data-tm="${CSS.escape(x.material)}"]`); if (tm && x.tam) tm.textContent = `= ${num(q * x.tam)} m`;
    atualizaBarra();
  }
});
$('fabC').querySelector('button').onclick = () => {
  const itens = itensSelecionados(planejamento()).filter(x => x.quantidade > 0);
  if (!itens.length) return toast('Coloque a quantidade dos itens selecionados.');
  abrePrevia({ obra: st.obra, nome: cp.nome || `Lista de compras ${new Date().toLocaleDateString('pt-BR')}`, comPrecos: cp.comPrecos, itens, daSelecao: true, listaId: cp.listaId });
};
$('cPrecos').onchange = () => { cp.comPrecos = $('cPrecos').checked; memC.gravar('comPrecos', cp.comPrecos ? '1' : '0'); desenhaFolha(); };
$('cNome').oninput = () => desenhaFolha();
$('cFechar').onclick = () => fecharJanela($('ovC'));
$('cGuardar').onclick = guardarLista;
$('cComprar').onclick = marcarComprado;
$('cBaixar').onclick = async () => {
  const b = $('cBaixar'); b.disabled = true; b.textContent = 'Gerando…';
  try { await pdfCompras(); } catch (e) { toast('Não foi possível gerar o PDF: ' + msg(e)); }
  b.disabled = false; b.textContent = '⬇ Baixar PDF';
};
addEventListener('resize', () => { if (!$('ovC').hidden) encaixarFolha($('scaleBoxC'), $('scalerC'), 794); });

function renderC() { $('appC').innerHTML = rC(); atualizaBarra(); }
