// ============================================================
// FOLHA DE PONTO › Terceirizados › 🔧 Bombeiros
// Contrato por obra (bombeiro + valor por apto). O valor do apto se divide em 9 etapas (percentuais fixos abaixo).
// Cada etapa é LIBERADA em dinheiro quando o item do Cronograma chega a D (100%) naquele apto.
// "Registrar pagamento" paga tudo o que está liberado e ainda não foi pago (só Irisvan e Tiago; o banco confere).
// Carrega DEPOIS do terceirizados.js (usa T, terDe, capT, registrarT, editor, perfil, SETORES).
// ============================================================
const ETAPAS_B = [   // [nome, %, [setor, item, parte da etapa]...]
  ['Contrapiso', 20, [['INSTALAÇÕES', 'INFRA HIDRÁULICA + DADOS PARA CONTRAPISO', 1]]],
  ['Laje', 8, [['INSTALAÇÕES', 'INFRA ELÉTRICA DA LAJE (ELETRODUTOS E CAIXAS DE LAJE)', 1]]],   // eletrodutos e caixas de laje (não é a montagem da laje)
  ['Infra elétrica', 20, [['INSTALAÇÕES', 'INFRA ELÉTRICA APTOS + CAIXINHAS', 1]]],
  ['Infra hidráulica', 20, [['INSTALAÇÕES', 'INFRA HIDRÁULICA APTOS', 1]]],
  ['Gás', 4, [['INSTALAÇÕES', 'INFRA GÁS', 1]]],
  ['Muros / guarita', 10, [['INSTALAÇÕES', 'INFRA ELÉTRICA MUROS', 1]]],
  ["Caixa d'água", 11, [['INSTALAÇÕES', "CAIXAS D'ÁGUA", 1]]],
  ['Louças e metais', 5, [['ACABAMENTOS', 'INSTALAÇÃO DE LOUÇAS E METAIS', 1]]],
  ['Verificações', 2, [['VERIFICAÇÕES', 'ÁGUA', 0.5], ['VERIFICAÇÕES', 'ENERGIA', 0.5]]]
];
const APTS_B = ['101', '102', '201', '202'], NIV_B = { A: 25, B: 50, C: 75, D: 100 };
const BB = { obra: null, contrato: null, pags: [], st: {}, carregando: false, erro: null, ed: false };
// índice de cada parte no Cronograma (setor e item pela posição em SETORES)
const PARTES_B = ETAPAS_B.map(([, , ps]) => ps.map(([s, i, peso]) => { const si = SETORES.findIndex(x => x.nome === s); return { si, ii: si < 0 ? -1 : SETORES[si].itens.indexOf(i), peso, nome: i }; }));
const podePagarB = () => !!(perfil?.admin || perfil?.paga_entregas);

async function carregarBomb() {
  BB.obra = T.obra; BB.carregando = true; BB.erro = null; BB.ed = false; desenharTerc();
  try {
    const [c, p, s] = await Promise.all([
      sb.from('bombeiro_contratos').select('*').eq('obra', T.obra).maybeSingle().then(ok),
      todos(() => sb.from('bombeiro_pagamentos').select('*').eq('obra', T.obra).order('pago_em')),
      todos(() => sb.from('crono_status').select('setor,item,apto,nivel').eq('obra', T.obra))]);
    BB.contrato = c; BB.pags = p; BB.st = {}; s.forEach(r => BB.st[r.setor + '|' + r.item + '|' + r.apto] = r.nivel);
  } catch (e) { BB.erro = msg(e); }
  BB.carregando = false; desenharTerc();
}
// situação de cada apto (coluna c do Cronograma) em cada etapa
// situação de cada apto (coluna c do Cronograma) em cada etapa. PAGA PELO ANDAMENTO: A 25%, B 50%, C 75%, D 100% do valor da parte.
// Cada pagamento guarda, por parte, até quanto foi pago ("apto|etapa|parte:75"); o próximo paga só a diferença.
function celulasB(blocos, valor) {
  const pagoAte = {}, out = [];
  BB.pags.forEach(p => (p.itens || []).forEach(k => { const [ch, f] = String(k).split(':'), v = f == null ? 100 : +f; if (v > (pagoAte[ch] || 0)) pagoAte[ch] = v; }));
  for (let c = 0; c < blocos * 4; c++) out.push(ETAPAS_B.map(([, pct], e) => {
    let lib = 0, pago = 0, menor = 100, chaves = [];
    PARTES_B[e].forEach((pt, k) => {
      const nv = BB.st[pt.si + '|' + pt.ii + '|' + c], f = NIV_B[nv] || 0, v = valor * pct / 100 * pt.peso, chave = `${c}|${e}|${k}`, pf = pagoAte[chave] || 0;
      lib += v * f / 100; pago += v * Math.min(pf, f) / 100; if (f < menor) menor = f;
      if (f > pf) chaves.push({ chave: chave + ':' + f, v: v * (f - pf) / 100 });
    });
    const nivel = PARTES_B[e].length === 1 ? (BB.st[PARTES_B[e][0].si + '|' + PARTES_B[e][0].ii + '|' + c] || null) : null;
    return { lib, pago, aPagar: chaves.reduce((a, x) => a + x.v, 0), chaves, todas: menor === 100, algum: lib > 0, nivel, pct: Math.round(lib / (valor * pct / 100) * 100) };
  }));
  return out;
}
const brlC = v => brl(v).replace(',00', '');
function rBomb() {
  if (BB.obra !== T.obra && !BB.carregando) { carregarBomb(); return '<div class="vazio">Carregando…</div>'; }
  if (BB.carregando) return '<div class="vazio">Carregando…</div>';
  if (BB.erro) return `<div class="vazio">Não foi possível abrir os bombeiros. Rode o <b>banco_de_dados.sql</b> novo no Supabase.<br><small>${esc(BB.erro)}</small></div>`;
  const o = T.obras.find(x => x.nome === T.obra); if (!o) return '<div class="vazio">Escolha uma obra.</div>';
  const bombs = T.ter.filter(t => /BOMBEIRO/i.test(t.funcao)), ct = BB.contrato, valor = +(ct?.valor_apto ?? 2500), terc = ct?.terceirizado_id ? terDe(ct.terceirizado_id) : null;
  const obraSel = `<select id="tObra" aria-label="Obra">${T.obras.map(x => `<option ${x.nome === T.obra ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>`;
  if (!ct || BB.ed) return `<div class="tbarra">${obraSel}</div><div class="bbcx"><b>🔧 Contrato do bombeiro — ${esc(bonito(o.nome, true))}</b>
      ${editor ? `<div class="bblin"><div><label for="bbT">Bombeiro</label><select id="bbT"><option value="">Escolha…</option>${bombs.map(t => `<option value="${t.id}" ${t.id === ct?.terceirizado_id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></div>
        <div><label for="bbV">Valor por apartamento</label><input id="bbV" inputmode="decimal" value="${reaisB(valor)}"></div><div style="flex:0 0 auto"><button type="button" data-bac="salvaCt">Salvar contrato</button>${ct ? ' <button type="button" class="sec" data-bac="cancelaCt">Cancelar</button>' : ''}</div></div>
        ${bombs.length ? '' : '<p class="nota">Cadastre o bombeiro em <b>Serviços › + Novo terceirizado</b> com a função BOMBEIRO.</p>'}
        <p class="nota">${o.blocos * 4} aptos × valor por apto. O valor se divide nas 9 etapas: ${ETAPAS_B.map(([n, p]) => `${n} ${p}%`).join(' • ')}.</p>`
        : '<p class="nota">Esta obra ainda não tem contrato de bombeiro.</p>'}</div>`;
  const cel = celulasB(o.blocos, valor), tot = valor * o.blocos * 4, lib = cel.flat().reduce((a, x) => a + x.lib, 0), pago = BB.pags.reduce((a, p) => a + +p.valor, 0);
  // O bombeiro pode pedir menos do que o liberado: o que ficou para trás continua como saldo (a pagar = liberado − já pago)
  const novos = cel.flat().reduce((a, x) => a + x.aPagar, 0), aPagar = Math.round((lib - pago) * 100) / 100, saldoAnt = Math.round((aPagar - novos) * 100) / 100;
  let tb = '';
  for (let b = 1; b <= o.blocos; b++) {
    tb += `<tr><td class="bh" colspan="${ETAPAS_B.length + 2}">BLOCO ${b}</td></tr>`;
    APTS_B.forEach((ap, a) => { const c = (b - 1) * 4 + a, l = cel[c];
      tb += `<tr><td>Apto ${ap}</td>${l.map(x => `<td>${!x.algum ? '<span class="c no">—</span>'
        : x.aPagar >= 0.005 ? `<span class="c ok" title="${x.pct}% da etapa liberado">✓ ${brlC(x.aPagar)}${x.todas ? '' : `<small>${x.pct}%</small>`}</span>`
        : `<span class="c pg">✓ medido${x.todas ? '' : ` ${x.pct}%`}</span>`}</td>`).join('')}
        <td class="tot">${brl(l.reduce((s, x) => s + x.lib, 0))}</td></tr>`; });
  }
  const faltaIdx = PARTES_B.flat().filter(p => p.ii < 0).map(p => p.nome);
  return `<div class="tbarra">${obraSel}${editor ? '<button type="button" class="sec" data-bac="editaCt">✏️ Contrato</button>' : ''}<button type="button" class="sec" data-bac="pdf">📄 PDF da medição</button></div>
    <div class="bbcab">🔧 <b>${esc(terc?.nome || 'Bombeiro não escolhido')}</b> • ${brl(valor)} por apto • ${o.blocos * 4} aptos</div>
    <div class="bbkp"><div style="--c:#5f6f55"><small>Contrato</small><b>${brl(tot)}</b></div><div style="--c:#2e8b4e"><small>Liberado pelo cronograma</small><b>${brl(lib)}</b><i>${tot ? Math.round(lib / tot * 100) : 0}% do contrato</i></div>
      <div style="--c:#2a6fdb"><small>Já pago</small><b>${brl(pago)}</b><i>${BB.pags.length} ${BB.pags.length === 1 ? 'pagamento' : 'pagamentos'}</i></div><div style="--c:#d99a00"><small>A pagar agora</small><b>${brl(Math.max(0, aPagar))}</b><i>${aPagar < -0.005 ? `adiantado ${brl(-aPagar)}` : saldoAnt >= 0.01 ? `inclui ${brl(saldoAnt)} de saldo` : 'liberado e não pago'}</i></div></div>
    ${aPagar >= 0.01 ? `<div class="trel"><span>💰 <b>${brl(aPagar)} liberados</b> para o bombeiro${saldoAnt >= 0.01 ? ` (${novos >= 0.01 ? `${brl(novos)} do andamento novo + ` : ''}<b>${brl(saldoAnt)} de saldo</b> que ficou de pagamentos anteriores)` : ' (andamento do Cronograma que ainda não foi pago)'}.</span>
      ${podePagarB() ? `<div class="bbpg"><label for="bbPg">Valor pago</label><input id="bbPg" inputmode="decimal" value="${reaisB(aPagar)}"><button type="button" data-bac="pagar">💰 Registrar pagamento</button></div>
      <small style="flex-basis:100%">Se o bombeiro pedir menos, coloque o valor que ele pediu: a diferença fica de saldo para o próximo pagamento.</small>` : ''}</div>`
    : aPagar < -0.005 ? `<div class="trel"><span>⚠️ Foi pago <b>${brl(-aPagar)} a mais</b> do que o Cronograma liberou (adiantamento). Será descontado do próximo andamento.</span></div>` : ''}
    <div class="bbcx"><b>Etapas por apartamento</b><p class="nota" style="margin:2px 0 8px">O dinheiro é liberado pelo andamento do Cronograma em cada apto: <b>A 25% • B 50% • C 75% • D 100%</b> do valor da etapa.</p>
      <div class="bbtw"><table class="bbt"><thead><tr><th>Unidade</th>${ETAPAS_B.map(([n, p]) => `<th>${n}<small>${p}% • ${brlC(valor * p / 100)}</small></th>`).join('')}<th>Liberado</th></tr></thead><tbody>${tb}</tbody></table></div>
      <div class="bbleg"><span><span class="c ok">✓ R$</span> liberado</span><span><span class="c pg">✓ medido</span> já entrou num pagamento</span><span><span class="c ok">✓ R$<small>75%</small></span> liberado pelo andamento</span><span><span class="c no">—</span> não começou</span></div>
      ${faltaIdx.length ? `<p class="nota">⚠️ Itens não encontrados no Cronograma: ${faltaIdx.map(esc).join(', ')}.</p>` : ''}</div>
    <div class="bbcx"><b>💰 Pagamentos ao bombeiro</b>${BB.pags.length ? BB.pags.slice().reverse().map((p, i) => `<div class="bbh"><span>${dataDe(p.pago_em)}</span><span>${esc(p.descricao)}<small> • marcado por ${esc(p.pago_por || '—')}</small></span><b>${brl(p.valor)}</b>${i === 0 && perfil?.admin ? `<button type="button" class="sec pq" data-bac="desfaz" data-id="${p.id}" title="Desfazer o último pagamento">↩</button>` : ''}</div>`).join('') : '<p class="nota">Nenhum pagamento registrado.</p>'}</div>`;
}
const lerValB = v => { const t = String(v ?? '').trim(); return /^\d{1,3}(\.\d{3})+$/.test(t) ? +t.replace(/\./g, '') : lerNum(t); };   // 3.000 = três mil
const reaisB = v => v == null ? '' : (+v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// resumo do que será pago agora: por etapa, quantos aptos e valor
function aPagarAgora() {
  const o = T.obras.find(x => x.nome === T.obra), ct = BB.contrato, cel = celulasB(o.blocos, +ct.valor_apto), porE = ETAPAS_B.map(() => ({ aptos: new Set(), v: 0 })), itens = [];
  cel.forEach((l, c) => l.forEach((x, e) => x.chaves.forEach(k => { porE[e].aptos.add(c); porE[e].v += k.v; itens.push(k.chave); })));
  const linhas = porE.map((r, e) => ({ etapa: ETAPAS_B[e][0], aptos: [...r.aptos].sort((a, b) => a - b).map(c => `${Math.floor(c / 4) + 1}-${APTS_B[c % 4]}`), v: Math.round(r.v * 100) / 100 })).filter(r => r.v > 0);
  const novos = Math.round(linhas.reduce((a, r) => a + r.v, 0) * 100) / 100, lib = cel.flat().reduce((a, x) => a + x.lib, 0), pago = BB.pags.reduce((a, p) => a + +p.valor, 0),
    total = Math.round((lib - pago) * 100) / 100, saldo = Math.round((total - novos) * 100) / 100;
  return { linhas, itens, novos, saldo, total, o, ct };
}
async function pdfMedicaoB() {
  const { linhas, total, saldo, o, ct } = aPagarAgora(); if (total < 0.01) return toast('Nada liberado para pagar agora.');
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), M = 12;
  try { doc.addImage(await logoPdf(), 'JPEG', M, 10, 34, 21); } catch (e) {}
  doc.setFontSize(14); doc.setFont(undefined, 'bold'); doc.text('MEDIÇÃO DO BOMBEIRO', 52, 17); doc.setFontSize(10); doc.setFont(undefined, 'normal');
  doc.text(`Obra: ${o.nome} • Bombeiro: ${terDe(ct.terceirizado_id).nome}`, 52, 23); doc.text(`${brl(+ct.valor_apto)} por apto • valor liberado pelo andamento do Cronograma (A 25%, B 50%, C 75%, D 100%) e ainda não pago • ${new Date().toLocaleDateString('pt-BR')}`, 52, 28, { maxWidth: 146 });
  doc.autoTable({ startY: 38, margin: { left: M, right: M }, styles: { fontSize: 9, cellPadding: 1.8 }, headStyles: { fillColor: [122, 139, 111] },
    head: [['Etapa', 'Aptos (bloco-apto)', { content: 'Valor', styles: { halign: 'right' } }]], body: [...linhas.map(r => [r.etapa, r.aptos.join(', '), brl(r.v)]), ...(Math.abs(saldo) >= 0.01 ? [[saldo > 0 ? 'Saldo de pagamentos anteriores' : 'Desconto (pago a mais antes)', saldo > 0 ? 'liberado antes e ainda não pago' : 'adiantamento', brl(saldo)]] : [])],
    foot: [[{ content: 'TOTAL A PAGAR', colSpan: 2, styles: { halign: 'right' } }, brl(total)]], footStyles: { fillColor: [239, 232, 220], textColor: 20, fontStyle: 'bold' }, columnStyles: { 2: { halign: 'right', cellWidth: 30 } } });
  const y = Math.max(doc.lastAutoTable.finalY + 24, 250); doc.line(M, y, M + 80, y); doc.text('TMC Engenharia', M, y + 5); doc.line(115, y, 198, y); doc.text('Bombeiro', 115, y + 5);
  doc.setFontSize(7); doc.setTextColor(110); doc.text('TMC Engenharia • Medição do bombeiro • ' + o.nome, M, 290);
  doc.save(nomeArquivo('medicao_bombeiro', o.nome, hojeISO()));
}
$('telaTerc').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tsub) { T.sub = d.tsub; memT.gravar('sub', T.sub); BB.ed = false; return desenharTerc(); }
  if (!d.bac) return;
  try {
    if (d.bac === 'pdf') return await pdfMedicaoB();
    if (d.bac === 'editaCt') { BB.ed = true; return desenharTerc(); }
    if (d.bac === 'cancelaCt') { BB.ed = false; return desenharTerc(); }
    if (d.bac === 'salvaCt') {
      const t = $('bbT').value, v = lerNum($('bbV').value);
      if (!t) return toast('Escolha o bombeiro.'); if (!(v > 0)) return toast('Valor por apto inválido. Exemplo: 2.500,00');
      const [r] = ok(await sb.from('bombeiro_contratos').upsert({ obra: T.obra, terceirizado_id: t, valor_apto: v, atualizado_em: new Date().toISOString(), atualizado_por: perfil.nome }, { onConflict: 'obra' }).select());
      BB.contrato = r; BB.ed = false; registrarT(`Bombeiro ${terDe(t).nome} na obra ${T.obra}: ${brl(v)} por apto`); desenharTerc(); return toast('Contrato salvo.');
    }
    if (d.bac === 'pagar') {
      if (!podePagarB()) return toast('Só o Irisvan e o Tiago podem registrar pagamentos do bombeiro.');
      const { linhas, itens, total, saldo, ct } = aPagarAgora(), v = Math.round((lerValB($('bbPg')?.value) || 0) * 100) / 100;
      if (total < 0.01) return toast('Nada liberado para pagar agora.');
      if (!(v > 0)) return toast('Coloque o valor pago. Exemplo: 3.000,00');
      const fica = Math.round((total - v) * 100) / 100, nome = terDe(ct.terceirizado_id).nome;
      const desc = [linhas.map(r => `${r.etapa}: ${r.aptos.length} ${r.aptos.length === 1 ? 'apto' : 'aptos'}`).join('; '), saldo >= 0.01 ? `saldo anterior ${brl(saldo)}` : ''].filter(Boolean).join('; ') + (fica >= 0.01 ? ` • ficou saldo de ${brl(fica)}` : fica <= -0.01 ? ` • ${brl(-fica)} adiantado` : '');
      if (!await confirmar(`Registrar o pagamento de ${brl(v)} ao bombeiro ${nome}?\n\nLiberado: ${brl(total)}${linhas.length ? '\n' + linhas.map(r => `• ${r.etapa}: ${r.aptos.length} ${r.aptos.length === 1 ? 'apto' : 'aptos'} — ${brl(r.v)}`).join('\n') : ''}${saldo >= 0.01 ? `\n• Saldo de pagamentos anteriores — ${brl(saldo)}` : ''}\n\n${fica >= 0.01 ? `Fica de saldo para o próximo pagamento: ${brl(fica)}.` : fica <= -0.01 ? `⚠️ ${brl(-fica)} acima do liberado (adiantamento): será descontado do próximo andamento.` : 'Paga tudo o que foi liberado.'}`, { botao: 'Registrar pagamento', tom: fica <= -0.01 ? 'at' : 'ok' })) return;
      const r = ok(await sb.from('bombeiro_pagamentos').insert({ obra: T.obra, terceirizado_id: ct.terceirizado_id, valor: v, itens, descricao: desc, pago_por: perfil.nome }).select().single());
      BB.pags.push(r); registrarT(`Pagamento ao bombeiro ${nome} (${T.obra}): ${brl(v)} de ${brl(total)} liberados — ${desc} — marcado por ${perfil.nome}`); desenharTerc(); return toast(`Pagamento de ${brl(v)} registrado.${fica >= 0.01 ? ` Ficou ${brl(fica)} de saldo.` : ''}`);
    }
    if (d.bac === 'desfaz') {
      const p = BB.pags.find(x => String(x.id) === d.id); if (!p) return;
      if (!await confirmar(`Desfazer o pagamento de ${brl(p.valor)} de ${dataDe(p.pago_em)}?\n\nAs etapas voltam a aparecer como "a pagar".`, { botao: 'Desfazer pagamento', perigo: true })) return;
      ok(await sb.from('bombeiro_pagamentos').delete().eq('id', p.id)); BB.pags = BB.pags.filter(x => x !== p);
      registrarT(`Pagamento ao bombeiro desfeito (${T.obra}): ${brl(p.valor)} de ${dataDe(p.pago_em)}`); desenharTerc(); return toast('Pagamento desfeito.');
    }
  } catch (err) { toast('Não foi possível: ' + msg(err)); }
});
