// ============================================================
// COMPRAS: aba ✅ Comprados — histórico de tudo o que foi comprado (lista marcada como comprada ou cotação fechada),
// com o valor pago de cada item, a economia em relação à base (modelo / último pago), a entrega e o PDF.
// Carrega depois do compras.js; usa do material.html: perfil, editor, $, st.
// ============================================================
const CP = { carregado: false, carregando: false, lista: [], obra: '', mes: null, forn: '', aberto: null, erro: null };

async function carregarComprados() {
  CP.carregando = true;
  try {
    const [ls, cs] = await Promise.all([
      todos(() => sb.from('listas_compra').select('id,obra,nome,itens,total,fornecedor,comprada_em,comprada_por,entregue_em,entregue_por').not('comprada_em', 'is', null)),
      todos(() => sb.from('cotacoes').select('id,obra,nome,itens,lista_id,compra,escolhas,valores,fechada_em,fechada_por').eq('status', 'fechada'))]);
    // cotação fechada antes desta versão (sem a foto da compra): refaz a conta com as respostas dos fornecedores
    const velhas = cs.filter(c => !c.compra), vs = velhas.length ? await todos(() => sb.from('cotacao_fornecedores').select('cotacao_id,fornecedor_id,respostas,frete').in('cotacao_id', velhas.map(c => c.id))) : [];
    const fs = velhas.length ? await todos(() => sb.from('fornecedores').select('id,nome')) : [];
    const base = (c, m) => c.itens.find(i => i.material === m)?.preco ?? ls.find(l => l.id === c.lista_id)?.itens?.find(i => i.material === m)?.preco ?? null;
    const daCot = c => {
      if (c.compra) return { itens: c.compra.itens, frete: +c.compra.frete || 0, fechado: c.compra.total ?? null };
      const itens = [], usados = new Set();
      c.itens.forEach(i => { const f = +c.escolhas?.[i.material], v = vs.find(x => x.cotacao_id === c.id && x.fornecedor_id === f), p = c.valores?.[i.material] ?? v?.respostas?.[i.material]?.preco;
        if (p > 0) { itens.push({ material: i.material, unidade: i.unidade || '', quantidade: +i.quantidade, base: base(c, i.material), preco: +p, fornecedor: fs.find(x => x.id === f)?.nome || '' }); if (v) usados.add(v); } });
      return { itens, frete: [...usados].reduce((a, v) => a + +v.frete, 0) };
    };
    const comCot = new Set(cs.map(c => c.lista_id).filter(Boolean)), l = [];
    cs.forEach(c => { const k = daCot(c), li = ls.find(x => x.id === c.lista_id); l.push({ chave: 'C' + c.id, data: c.fechada_em, por: c.fechada_por, obra: c.obra, nome: c.nome, ...k, lista: li || null, cotacao: true }); });
    ls.filter(x => !comCot.has(x.id)).forEach(x => l.push({ chave: 'L' + x.id, data: x.comprada_em, por: x.comprada_por, obra: x.obra, nome: x.nome, lista: x, cotacao: false, frete: 0,
      itens: (x.itens || []).filter(i => +i.quantidade > 0).map(i => ({ material: i.material, unidade: i.unidade || '', quantidade: +i.quantidade, base: i.preco ?? null, preco: i.preco ?? null, fornecedor: x.fornecedor || '' })) }));
    l.forEach(c => { c.total = c.fechado != null ? +c.fechado : c.itens.reduce((a, i) => a + (i.preco || 0) * i.quantidade, 0) + c.frete;   // fechado = valor total combinado
      c.eco = c.fechado != null ? c.itens.reduce((a, i) => a + (i.base != null ? i.base * i.quantidade : 0), 0) - c.fechado
        : c.itens.reduce((a, i) => a + (i.base != null && i.preco != null ? (i.base - i.preco) * i.quantidade : 0), 0);
      c.forns = [...new Set(c.itens.map(i => i.fornecedor).filter(Boolean))]; if (!c.forns.length && c.lista?.fornecedor) c.forns = [c.lista.fornecedor]; });
    CP.lista = l.sort((a, b) => String(b.data).localeCompare(String(a.data)));
    CP.carregado = true; CP.erro = null;
    if (CP.mes == null) { const m = hojeISO().slice(0, 7); CP.mes = CP.lista.some(c => mesC(c) === m) ? m : ''; }
  } catch (e) { CP.erro = msg(e); }
  CP.carregando = false;
}
const mesC = c => String(c.data).slice(0, 7);
const nomeMes = m => { const [a, n] = m.split('-'); return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][+n - 1] + '/' + a; };
const filtrados = () => CP.lista.filter(c => (!CP.obra || c.obra === CP.obra) && (!CP.mes || mesC(c) === CP.mes) && (!CP.forn || c.forns.includes(CP.forn)));
const ecoTxt = e => Math.abs(e) < 0.005 ? '<span class="cpz">igual à base</span>' : e > 0 ? `<span class="cpe">economizou ${brl(e)}</span>` : `<span class="cpc">pagou ${brl(-e)} a mais</span>`;

async function rComprados() {
  const t = $('telaComp');
  if (!CP.carregado || CP.recarregar) { CP.recarregar = false; t.innerHTML = '<div class="card">Carregando as compras…</div>'; await carregarComprados(); }
  if (CP.erro) return t.innerHTML = `<div class="card">Não foi possível abrir as compras. Rode o <b>banco_de_dados.sql</b> novo no Supabase.<br><small>${esc(CP.erro)}</small></div>`;
  const l = filtrados(), meses = [...new Set(CP.lista.map(mesC))].sort().reverse(), obrasL = [...new Set(CP.lista.map(c => c.obra))].sort(), fornsL = [...new Set(CP.lista.flatMap(c => c.forns))].sort();
  const tot = l.reduce((a, c) => a + c.total, 0), eco = l.reduce((a, c) => a + c.eco, 0), aguard = l.filter(c => c.lista && !c.lista.entregue_em).length;
  const sel = (id, v, ops, todos) => `<select id="${id}"><option value="">${todos}</option>${ops.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  t.innerHTML = `<div class="cpF">${sel('cpObra', CP.obra, obrasL.map(o => [o, o]), 'Todas as obras')}${sel('cpMes', CP.mes, meses.map(m => [m, nomeMes(m)]), 'Todos os meses')}${sel('cpForn', CP.forn, fornsL.map(f => [f, f]), 'Todos os fornecedores')}
      <button type="button" class="pq" id="cpPdf" ${l.length ? '' : 'disabled'}>📄 PDF ${CP.mes ? 'do mês' : 'da lista'}</button></div>
    <div class="cpK"><div><small>Comprado${CP.mes ? ' em ' + nomeMes(CP.mes).split('/')[0] : ''}</small><b>${brl(tot)}</b></div><div class="${eco >= 0 ? 'g' : 'r'}"><small>${eco >= 0 ? 'Economia vs base' : 'Acima da base'}</small><b>${brl(Math.abs(eco))}</b></div>
      <div><small>Compras</small><b>${l.length}</b></div><div><small>Aguardando entrega</small><b>${aguard}</b></div></div>
    <div class="card"><b>Histórico de compras</b><p class="muted" style="margin:2px 0 6px">Cada compra guarda os itens, o fornecedor e o valor pago. A base é o preço do modelo / último pago na hora da lista.</p>
    ${l.length ? l.map(c => { const d = new Date(c.data), ab = CP.aberto === c.chave, ent = c.lista?.entregue_em;
      return `<div class="cpR"><div class="cpD"><b>${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}</b>${d.getFullYear()}</div>
        <div class="cpN"><b>${esc(c.obra)}</b>${c.lista ? (ent ? `<span class="cpT ok" ${editor ? `data-cpdesent="${c.lista.id}" title="Desfazer"` : ''}>✅ entregue ${fmtData(String(ent).slice(0, 10))}</span>` : `<span class="cpT at">🚚 aguardando entrega</span>`) : ''}
          <small>${esc(c.nome)} • ${c.forns.length ? esc(c.forns.join(', ')) : 'sem fornecedor'} • ${c.itens.length} ${c.itens.length === 1 ? 'item' : 'itens'}${c.cotacao ? ' • 📨 por cotação' : ''}${c.por ? ' • ' + esc(c.por) : ''}</small></div>
        <div class="cpV"><b>${brl(c.total)}</b>${ecoTxt(c.eco)}</div>
        <div class="cpA">${editor && c.lista && !ent ? `<button type="button" class="pq" data-cpent="${c.lista.id}">🚚 Chegou</button>` : ''}${perfil?.admin || perfil?.paga_entregas ? (c.cotacao ? `<button type="button" class="pq" data-cpdesf="${c.chave.slice(1)}" title="Voltar esta compra para a cotação">↩ Voltar p/ cotação</button>` : `<button type="button" class="pq" data-cpdesl="${c.lista.id}" title="Desfazer: a lista volta para Lista de compras">↩ Desfazer compra</button>`) : ''}<button type="button" class="pq" data-cppdf="${c.chave}">📄 PDF</button><button type="button" class="pq" data-cpver="${c.chave}">${ab ? 'Fechar' : 'Ver itens'}</button></div>
        ${ab ? `<div class="cpI"><table><thead><tr><th>Material</th><th class="n">Qtd</th><th class="n">Base</th><th class="n">Pago</th><th class="n">Total</th><th>Fornecedor</th></tr></thead><tbody>${c.itens.map(i => `<tr><td>${esc(i.material)}</td><td class="n">${num(i.quantidade)} ${esc(i.unidade)}</td><td class="n muted">${i.base != null ? brl(i.base) : '—'}</td><td class="n"><b>${i.preco != null ? brl(i.preco) : '—'}</b></td><td class="n">${i.preco != null ? brl(i.preco * i.quantidade) : '—'}</td><td>${esc(i.fornecedor || '—')}</td></tr>`).join('')}
          ${c.frete ? `<tr><td colspan="4">Frete</td><td class="n">${brl(c.frete)}</td><td></td></tr>` : ''}</tbody></table></div>` : ''}</div>`; }).join('')
      : `<p class="muted">Nenhuma compra ${CP.obra || CP.mes || CP.forn ? 'com estes filtros' : 'ainda'}. Quando uma lista for marcada como comprada (direto ou pela cotação), ela aparece aqui.</p>`}</div>`;
}
async function pdfCompra(c) {
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), M = 14, r = { halign: 'right' };
  try { doc.addImage(await logoPdf(), 'JPEG', M, 10, 34, 21); } catch (e) {}
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('COMPRA DE MATERIAL', 54, 18); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`${c.nome} • Obra: ${c.obra}`, 54, 24); doc.text(`Comprado em ${fmtData(String(c.data).slice(0, 10))}${c.por ? ' por ' + c.por : ''}${c.cotacao ? ' • por cotação' : ''}${c.lista?.entregue_em ? ' • entregue em ' + fmtData(String(c.lista.entregue_em).slice(0, 10)) : ''}`, 54, 29);
  doc.autoTable({ startY: 38, margin: { left: M, right: M, bottom: 16 }, styles: { fontSize: 8.5, cellPadding: 1.6 }, headStyles: { fillColor: [95, 111, 85] },
    head: [['Nº', 'Material', { content: 'Qtd', styles: r }, 'Un', 'Fornecedor', { content: 'Base', styles: r }, { content: 'Pago/un', styles: r }, { content: 'Total', styles: r }]],
    body: [...c.itens.map((i, k) => [k + 1, i.material, { content: num(i.quantidade), styles: r }, i.unidade, i.fornecedor || '—', { content: i.base != null ? brl(i.base) : '—', styles: r }, { content: i.preco != null ? brl(i.preco) : '—', styles: r }, { content: i.preco != null ? brl(i.preco * i.quantidade) : '—', styles: r }]),
      ...(c.frete ? [['', 'Frete', '', '', '', '', '', { content: brl(c.frete), styles: r }]] : [])],
    foot: [[{ content: 'TOTAL PAGO', colSpan: 7, styles: r }, { content: brl(c.total), styles: r }], [{ content: c.eco >= 0 ? 'ECONOMIA VS BASE' : 'ACIMA DA BASE', colSpan: 7, styles: r }, { content: brl(Math.abs(c.eco)), styles: r }]],
    footStyles: { fillColor: [239, 232, 220], textColor: 20, fontStyle: 'bold' }, showFoot: 'lastPage', columnStyles: { 0: { cellWidth: 8 }, 3: { cellWidth: 12 } } });
  rodapePdf(doc, 'Compra • ' + c.obra); doc.save(nomeArquivo('compra', c.obra, String(c.data).slice(0, 10)));
}
async function pdfPeriodo() {
  const l = filtrados(); if (!l.length) return toast('Nenhuma compra para o PDF.');
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), M = 14, r = { halign: 'right' };
  try { doc.addImage(await logoPdf(), 'JPEG', M, 10, 34, 21); } catch (e) {}
  const tot = l.reduce((a, c) => a + c.total, 0), eco = l.reduce((a, c) => a + c.eco, 0), titulo = CP.mes ? nomeMes(CP.mes) : 'todos os meses';
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('COMPRAS — ' + titulo.toUpperCase(), 54, 18); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`${CP.obra || 'Todas as obras'}${CP.forn ? ' • ' + CP.forn : ''} • ${l.length} ${l.length === 1 ? 'compra' : 'compras'} • gerado em ${new Date().toLocaleDateString('pt-BR')}`, 54, 24);
  doc.text(`Total pago: ${brl(tot)}   •   ${eco >= 0 ? 'Economia vs base' : 'Acima da base'}: ${brl(Math.abs(eco))}`, 54, 29);
  const body = [];
  l.forEach(c => { body.push([{ content: `${fmtData(String(c.data).slice(0, 10))} • ${c.obra} • ${c.nome}${c.forns.length ? ' • ' + c.forns.join(', ') : ''}`, colSpan: 5, styles: { fillColor: [239, 232, 220], fontStyle: 'bold' } }, { content: brl(c.total), styles: { ...r, fillColor: [239, 232, 220], fontStyle: 'bold' } }]);
    c.itens.forEach(i => body.push([i.material, { content: `${num(i.quantidade)} ${i.unidade}`, styles: r }, i.fornecedor || '—', { content: i.base != null ? brl(i.base) : '—', styles: r }, { content: i.preco != null ? brl(i.preco) : '—', styles: r }, { content: i.preco != null ? brl(i.preco * i.quantidade) : '—', styles: r }]));
    if (c.frete) body.push(['Frete', '', '', '', '', { content: brl(c.frete), styles: r }]); });
  doc.autoTable({ startY: 36, margin: { left: M, right: M, bottom: 16 }, styles: { fontSize: 8, cellPadding: 1.4 }, headStyles: { fillColor: [95, 111, 85] },
    head: [['Material', { content: 'Qtd', styles: r }, 'Fornecedor', { content: 'Base', styles: r }, { content: 'Pago/un', styles: r }, { content: 'Total', styles: r }]], body,
    foot: [[{ content: 'TOTAL PAGO', colSpan: 5, styles: r }, { content: brl(tot), styles: r }]], footStyles: { fillColor: [95, 111, 85], textColor: 255, fontStyle: 'bold' }, showFoot: 'lastPage' });
  rodapePdf(doc, 'Compras • ' + titulo); doc.save(nomeArquivo('compras', CP.obra || 'todas_obras', CP.mes || 'todos'));
}
function rodapePdf(doc, txt) { const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110); doc.text('TMC Engenharia • ' + txt, 14, 290); doc.text(`Página ${i} de ${n}`, 196, 290, { align: 'right' }); doc.setTextColor(20); } }

$('telaComp').addEventListener('change', e => {
  const id = e.target.id; if (!['cpObra', 'cpMes', 'cpForn'].includes(id)) return;
  CP[{ cpObra: 'obra', cpMes: 'mes', cpForn: 'forn' }[id]] = e.target.value; CP.aberto = null; rComprados();
});
$('telaComp').addEventListener('click', async e => {
  const b = e.target.closest('button,[data-cpdesent]'); if (!b) return; const d = b.dataset;
  try {
    if (d.cpver) { CP.aberto = CP.aberto === d.cpver ? null : d.cpver; return rComprados(); }
    if (d.cppdf) return await pdfCompra(CP.lista.find(c => c.chave === d.cppdf));
    if (b.id === 'cpPdf') return await pdfPeriodo();
    if (d.cpdesl) {   // compra marcada direto na lista (sem cotação): sai do estoque e a lista volta a "não comprada"
      const c = CP.lista.find(x => x.chave === 'L' + d.cpdesl);
      if (!await confirmar(`Desfazer a compra "${c.nome}" (${c.obra})?\n\n• Os ${c.itens.length} itens saem do estoque da obra (se algum já foi usado, o saldo pode ficar negativo)\n• A lista volta a não comprada e já abre a Nova cotação com ela\n• Se a tarefa já foi para o Todoist, apague lá`, { botao: 'Desfazer compra', perigo: true })) return;
      const r = ok(await sb.rpc('desfazer_compra_lista', { p_lista: +d.cpdesl }));
      sb.from('historico').insert({ modulo: 'material', usuario: perfil.nome, texto: `Compra desfeita: ${c.nome} (${c.obra}) — ${r}` }).then(() => {}, () => {});
      toast('Compra desfeita: ' + r + '. Agora escolha os fornecedores da cotação.'); CP.recarregar = true;
      if (typeof listas !== 'undefined') { const l = listas.find(x => x.id === +d.cpdesl); if (l) Object.assign(l, { comprada_em: null, comprada_por: null, fornecedor: '' }); }
      return irParaCotacao({ lista: d.cpdesl });   // já abre a Nova cotação com esta lista
    }
    if (d.cpdesf) {   // ↩ desfaz a compra: sai do estoque, a cotação volta a aberta (com os valores) e a lista a "não comprada"
      const c = CP.lista.find(x => x.chave === 'C' + d.cpdesf);
      if (!await confirmar(`Voltar a compra "${c.nome}" (${c.obra}) para a cotação?\n\n• Os ${c.itens.length} itens saem do estoque da obra (se algum já foi usado, o saldo pode ficar negativo)\n• A cotação volta a ficar aberta, com os valores que você tinha escolhido\n• Se a tarefa já foi para o Todoist, apague lá`, { botao: 'Voltar para cotação', perigo: true })) return;
      const r = ok(await sb.rpc('desfazer_compra', { p_cotacao: +d.cpdesf }));
      sb.from('historico').insert({ modulo: 'material', usuario: perfil.nome, texto: `Compra desfeita (voltou para cotação): ${c.nome} (${c.obra}) — ${r}` }).then(() => {}, () => {});
      toast('Voltou para a cotação: ' + r + '.'); CP.recarregar = true; return irParaCotacao({ id: d.cpdesf });
    }
    if (d.cpent || d.cpdesent) {
      if (!editor) return; const id = +(d.cpent || d.cpdesent), c = CP.lista.find(x => x.lista?.id === id), chegou = !!d.cpent;
      if (!await confirmar(chegou ? `Marcar a compra "${c.nome}" (${c.obra}) como entregue?` : `Desfazer a entrega da compra "${c.nome}"?`, { botao: chegou ? 'Marcar entregue' : 'Desfazer', tom: chegou ? 'ok' : 'at' })) return;
      const dados = chegou ? { entregue_em: new Date().toISOString(), entregue_por: perfil.nome } : { entregue_em: null, entregue_por: null };
      ok(await sb.from('listas_compra').update(dados).eq('id', id)); Object.assign(c.lista, dados);
      sb.from('historico').insert({ modulo: 'material', usuario: perfil.nome, texto: `${chegou ? 'Compra entregue' : 'Entrega desfeita'}: ${c.nome} (${c.obra})` }).then(() => {}, () => {});
      rComprados(); toast(chegou ? 'Marcada como entregue.' : 'Entrega desfeita.');
    }
  } catch (err) { toast('Não foi possível: ' + msg(err)); }
});
