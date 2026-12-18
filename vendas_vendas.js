// ============================================================
// VENDAS › 💰 Vendas: a planilha de vendas (cliente, corretor, contrato, entradas, financiamento, taxa, total a receber).
// Usa as MESMAS linhas da Disponibilidade (tabela vendas): vender/reservar aqui muda a cor lá e vice-versa.
// Carrega DEPOIS do script do vendas.html (usa st, vendas, obras, emps, editor, perfil, gravaLinhas, ob, empDe, porUn…).
// ============================================================
const VC = ['entrada1', 'entrada2', 'entrada3', 'financiamento', 'taxa'];
// SISTEMA 2 (em teste, até aprovar): a coluna "Taxa" da planilha é a COMISSÃO DO CORRETOR — dinheiro que SAI, então não entra no total a receber.
const COMISSAO = typeof TMC_S2 !== 'undefined' && TMC_S2;
const VROT = { entrada1: 'Entrada 1', entrada2: 'Entrada 2', entrada3: 'Entrada 3', financiamento: 'Financiamento', taxa: COMISSAO ? 'Comissão do corretor' : 'Taxa' };
const VREC = COMISSAO ? VC.filter(k => k !== 'taxa') : VC;   // o que o cliente paga
const vTotal = v => VREC.reduce((a, k) => a + (+v?.[k] || 0), 0) - (COMISSAO ? (+v?.taxa || 0) : 0);   // Sistema 2: já desconta a comissão do corretor
const vR = n => +n ? (+n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
const vst = { f: 'todas', un: null, rasc: null };
const naVenda = v => { const s = fvSit(v); return s === 'vend' || s === 'res'; };

function vKpis(o, pu) {
  const l = Object.values(pu).filter(naVenda), vend = l.filter(v => v.vendido), res = l.filter(v => !v.vendido);
  const tot = l.reduce((a, v) => a + vTotal(v), 0), rec = l.filter(v => v.recebido).reduce((a, v) => a + vTotal(v), 0);
  return `<div class="kp"><div style="--c:var(--vend)"><small>Vendidas</small><b>${vend.length} de ${o.blocos * 4}</b><i>${res.length ? res.length + ' reservada' + (res.length > 1 ? 's' : '') : ''}</i></div>
    <div style="--c:var(--marca)"><small>Total a receber</small><b>${brl(tot)}</b></div>
    <div style="--c:var(--disp)"><small>✅ Recebido</small><b>${brl(rec)}</b><i>${l.filter(v => v.recebido).length} unid.</i></div>
    <div style="--c:var(--res)"><small>Falta receber</small><b>${brl(tot - rec)}</b></div>
    <div style="--c:var(--breve)"><small>Contratos assinados</small><b>${l.filter(v => v.contrato_ok).length} de ${l.length}</b></div>
    ${COMISSAO ? `<div style="--c:#b4532a"><small>Comissões dos corretores</small><b>${brl(l.reduce((a, v) => a + (+v.taxa || 0), 0))}</b><i>a pagar (sai)</i></div>` : ''}</div>`;
}
function vEditor(o, u, a) {
  const r = vst.rasc, ent = (+r.entrada1 || 0) + (+r.entrada2 || 0) + (+r.entrada3 || 0), finAuto = COMISSAO && r.financiamento == null && +r.preco_venda > 0 ? Math.max(0, r.preco_venda - ent) : null;
  const din = k => `<div><label for="v_${k}">${VROT[k] || k}</label><input id="v_${k}" data-vf="${k}" data-dinheiro="1" inputmode="decimal" value="${reais(r[k])}" placeholder="${k === 'financiamento' && finAuto ? brl(finAuto) + ' (automático)' : 'R$'}"></div>`;
  const txt = (k, rot, extra = '', cls = '') => `<div class="${cls}"><label for="v_${k}">${rot}</label><input id="v_${k}" data-vf="${k}" value="${esc(r[k] ?? '')}" ${extra}></div>`;
  const ck = (k, rot) => `<label class="ckv"><input type="checkbox" data-vf="${k}" ${r[k] ? 'checked' : ''}> ${rot}</label>`;
  return `<div class="vedit"><div class="seg" role="group" aria-label="Situação">${[['res', '🟡 Reservado'], ['vend', '🔴 Vendido'], ...(vendaDe(o.nome, u).vendido || vendaDe(o.nome, u).status === 'res' ? [['disp', '🟢 Voltar a disponível']] : [])]
      .map(([s, t]) => `<button type="button" data-vsit="${s}" aria-pressed="${r.sit === s}">${t}</button>`).join('')}</div>
    ${txt('comprador', 'Cliente', 'placeholder="Nome completo" autocapitalize="words"', 'l2')}${txt('cpf', 'CPF', 'inputmode="numeric" placeholder="000.000.000-00"')}${txt('telefone', 'Telefone', 'inputmode="tel" placeholder="(85) 9…"')}
    ${txt('corretor', 'Corretor', '', 'l2')}<div><label for="v_preco_venda">Valor da venda</label><input id="v_preco_venda" data-vf="preco_venda" data-dinheiro="1" inputmode="decimal" value="${reais(r.preco_venda)}" placeholder="R$"></div>
    <div><label for="v_vendido_em">Data da venda</label><input id="v_vendido_em" type="date" data-vf="vendido_em" value="${r.vendido_em || ''}"></div>
    <div class="tudo cks">${ck('valor_lim_credito', 'Valor = limite de crédito')}${ck('contrato_ok', 'Contrato assinado')}${ck('recebido', '✅ Recebido (dinheiro na conta)')}</div>
    ${VC.map(din).join('')}<div class="totV"><small>Total a receber${COMISSAO ? ' (já descontada a comissão)' : ''}</small><b id="vTot">${brl(vTotal(finAuto != null ? { ...r, financiamento: finAuto } : r))}</b></div>
    ${txt('obs_pagto', 'Observação do pagamento', 'placeholder="Ex.: descontar 1 mil da comissão do corretor"', 'tudo')}
    <div class="acts"><button type="button" class="bt" data-vac="fecha">Cancelar</button><button type="button" class="bt pri" data-vac="salva">Salvar</button></div></div>`;
}
function rVendas(o, e, pu) {
  const filtros = [['todas', 'Todas'], ['vend', '🔴 Vendidas'], ['res', '🟡 Reservadas'], ['areceber', 'A receber'], ['recebidas', '✅ Recebidas'], ['semcontrato', 'Sem contrato']];
  const passa = v => ({ todas: true, vend: !!v.vendido, res: fvSit(v) === 'res', areceber: naVenda(v) && !v.recebido, recebidas: naVenda(v) && v.recebido, semcontrato: naVenda(v) && !v.contrato_ok })[vst.f];
  const cel = matchMedia('(max-width:700px)').matches;
  let html = '', totG = 0;
  for (let b = 1; b <= o.blocos; b++) {
    const us = FV_APTS.map(a => ({ a, u: fvUnidade(b, a), v: pu[fvUnidade(b, a)] || vendaDe(o.nome, fvUnidade(b, a)) })).filter(x => passa(x.v)); if (!us.length) continue;
    const totB = us.filter(x => naVenda(x.v)).reduce((a, x) => a + vTotal(x.v), 0); totG += totB;
    const linha = x => { const v = x.v, s = fvSit(v), nv = naVenda(v), ed = vst.un === x.u;
      const valor = v.valor_lim_credito ? '<small>lim. crédito</small>' + (+v.preco_venda ? vR(v.preco_venda) : '') : vR(v.preco_venda);
      return cel ? `<button type="button" class="vcard ${s}" data-vu="${esc(x.u)}" aria-current="${ed}"><span class="pill ${s}">${FV_NOME[s]}</span><b>Apto ${x.a}</b>${nv ? `<span>${esc(bonito(v.comprador || '—', true))}</span>
          <small>${v.corretor ? 'Corretor: ' + esc(bonito(v.corretor, true)) + ' • ' : ''}${v.contrato_ok ? '📝 contrato ok' : '📝 sem contrato'}${v.recebido ? ' • ✅ recebido' : ''}</small><b class="vt">${brl(vTotal(v))}</b>` : '<small>sem venda</small>'}</button>${ed ? vEditor(o, x.u, x.a) : ''}`
        : `<tr class="${s}" data-vu="${esc(x.u)}" aria-current="${ed}"><td><b>${x.a}</b></td><td>${esc(fvTip(v, x.a))}</td><td class="n">${nv ? valor : ''}</td><td>${nv ? esc(v.comprador || '') : `<span class="pill ${s}">${FV_NOME[s]}</span>`}</td>
          <td>${nv ? esc(v.corretor || '') : ''}</td><td class="c">${nv && v.contrato_ok ? '✅' : ''}</td>${VC.map(k => `<td class="n">${nv ? vR(v[k]) : ''}${k === 'entrada1' && v.obs_pagto ? `<small title="${esc(v.obs_pagto)}">📝</small>` : ''}</td>`).join('')}
          <td class="n tot">${nv && vTotal(v) ? brl(vTotal(v)) : ''}</td><td>${nv && v.vendido_em ? fmtData(v.vendido_em).slice(0, 5) : ''}</td><td class="c">${nv && v.recebido ? '✅' : ''}</td></tr>`; };
    html += cel ? `<div class="vbl"><h4>${esc(fvBloco(e, o.nome, b))}<small>${brl(totB)}</small></h4>${us.map(linha).join('')}</div>`
      : `<tr class="vbh"><td colspan="15">${esc(fvBloco(e, o.nome, b))}</td></tr>${us.map(linha).join('')}<tr class="vsub"><td colspan="12" class="n">Subtotal ${esc(fvBloco(e, o.nome, b))}</td><td class="n">${brl(totB)}</td><td colspan="2"></td></tr>`;
  }
  return `<section class="hero hv"><div><h2>${esc(bonito(o.nome, true))} • Vendas</h2><div class="meta"><span>Cliente, corretor, contrato, entradas, financiamento e o que falta receber. Vender ou reservar aqui muda a Disponibilidade também.</span></div></div>
      ${editor ? '<div class="env"><label class="bt" style="cursor:pointer">📥 Importar planilha (Excel)<input type="file" accept=".xlsx,.xls" id="vImp" hidden></label></div>' : ''}</section>
    ${vKpis(o, pu)}
    <section class="cx"><div class="filtro">${filtros.map(([k, t]) => `<button type="button" data-vfil="${k}" aria-pressed="${vst.f === k}">${t}</button>`).join('')}</div>
      ${html ? (cel ? `<div class="vcards">${html}</div>` : `<div class="tw"><table class="tb vtb"><thead><tr><th>Unid.</th><th>Tipologia</th><th class="n">Valor</th><th>Cliente</th><th>Corretor</th><th>Contrato</th>${VC.map(k => `<th class="n">${VROT[k]}</th>`).join('')}<th class="n">Total a receber</th><th>Data</th><th>Recebido</th></tr></thead><tbody>${html}</tbody>
        <tfoot><tr><td colspan="12" class="n">TOTAL A RECEBER</td><td class="n">${brl(totG)}</td><td colspan="2"></td></tr></tfoot></table></div>`) : '<p class="vazio">Nenhuma unidade neste filtro.</p>'}
      ${vst.un && !cel ? (() => { const a = vst.un.slice(-3), bl = +vst.un.match(/Bloco (\d+)/)[1];
        return `<div class="vfundo" data-vac="fecha"></div><div class="vmodal" role="dialog" aria-modal="true" aria-label="Venda"><h3>${esc(fvBloco(e, o.nome, bl))} • Apto ${a}</h3>${vEditor(o, vst.un, a)}</div>`; })() : ''}
      <p class="dica">${editor ? 'Toque numa unidade para lançar o cliente, o contrato, as entradas e o financiamento. ' : ''}Total a receber = entradas + financiamento${COMISSAO ? ' − comissão do corretor' : ' + taxa'} (reservadas entram no total).</p></section>`;
}
// ===== edição =====
function vRasc(v) {
  const r = { sit: v.vendido ? 'vend' : 'res' };
  ['comprador', 'cpf', 'telefone', 'corretor', 'preco_venda', 'vendido_em', 'valor_lim_credito', 'contrato_ok', 'recebido', 'obs_pagto', ...VC].forEach(k => r[k] = v[k] ?? (k === 'preco_venda' ? v.preco_tabela : null));
  if (r.cpf) r.cpf = mascaraCpf(r.cpf);
  if (!r.vendido_em) r.vendido_em = hojeISO();
  return r;
}
function vLer() {
  const r = vst.rasc; if (!r) return;
  document.querySelectorAll('[data-vf]').forEach(i => { const k = i.dataset.vf; r[k] = i.type === 'checkbox' ? i.checked : i.dataset.dinheiro ? lerReais(i.value) : i.value; });
  // SISTEMA 2 (em teste): o valor da venda é o total. Financiamento vazio = o que falta (valor da venda − entradas), calculado sozinho
  const fi = document.getElementById('v_financiamento');
  if (COMISSAO && fi) { const ent = (+r.entrada1 || 0) + (+r.entrada2 || 0) + (+r.entrada3 || 0), auto = +r.preco_venda > 0 ? Math.max(0, Math.round((r.preco_venda - ent) * 100) / 100) : null;
    if (!fi.value.trim()) { r.financiamento = auto || null; fi.placeholder = auto ? `${brl(auto)} (automático)` : 'R$'; } }
}
async function vSalvar() {
  vLer();
  const r = vst.rasc, o = ob(), u = vst.un, v = vendaDe(o.nome, u), cpf = soDig(r.cpf || '');
  if ([...VC, 'preco_venda'].some(k => r[k] != null && !(r[k] >= 0))) return toast('Valor inválido. Exemplo: 168.935,37');
  if (cpf && !cpfValido(cpf)) return toast('CPF inválido. Deixe vazio se ainda não tiver.');
  if (r.sit === 'disp') {
    if (!await confirmar(`Voltar ${u} para disponível?\n\nApaga o cliente e os valores de pagamento desta unidade.`, { botao: 'Voltar a disponível', perigo: true })) return;
    await gravaLinhas([{ obra: o.nome, unidade: u, status: 'disp', vendido: false, reservado_ate: null, comprador: '', cpf: '', telefone: '', corretor: '', preco_venda: null, vendido_em: null,
      contrato_ok: false, recebido: false, valor_lim_credito: false, obs_pagto: '', ...Object.fromEntries(VC.map(k => [k, null])) }]);
    registrar(`${o.nome} • ${u}: voltou a disponível (venda/reserva desfeita)`);
  } else {
    if (r.sit === 'vend' && !String(r.comprador || '').trim()) return toast('Coloque o nome do cliente para marcar como vendido.');
    const dados = { obra: o.nome, unidade: u, vendido: r.sit === 'vend', status: r.sit === 'vend' ? (v.status === 'breve' ? 'disp' : v.status || 'disp') : 'res',
      comprador: String(r.comprador || '').trim().toUpperCase(), cpf, telefone: String(r.telefone || '').trim(), corretor: String(r.corretor || '').trim(), preco_venda: r.preco_venda,
      vendido_em: r.vendido_em || null, valor_lim_credito: !!r.valor_lim_credito, contrato_ok: !!r.contrato_ok, recebido: !!r.recebido, obs_pagto: String(r.obs_pagto || '').trim(),
      ...Object.fromEntries(VC.map(k => [k, r[k]])), ...(r.sit === 'vend' ? { reservado_ate: null } : {}) };
    await gravaLinhas([dados]);
    registrar(`${o.nome} • ${u}: ${r.sit === 'vend' ? 'VENDIDO' : 'reservado'}${dados.comprador ? ' — ' + dados.comprador : ''}; total a receber ${brl(vTotal(dados))}${dados.contrato_ok ? ', contrato ok' : ''}${dados.recebido ? ', recebido' : ''}`);
  }
  vst.un = vst.rasc = null; render(); toast('Venda salva.');
}
// ===== importar a planilha de vendas (Excel) =====
const LIB_XLSX = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const vNorm = t => semAcento(String(t ?? '')).toUpperCase().replace(/\s+/g, ' ').trim();
const vNum = x => typeof x === 'number' ? x : (String(x ?? '').trim() && !/[A-Z]/i.test(String(x)) ? lerReais(String(x).replace(/R\$\s*/, '')) : null);
function vLerPlanilha(linhas) {
  let bloco = 0, cols = null; const out = [], obs = [];
  for (const l of linhas) {
    const txt = l.map(vNorm), ib = txt.findIndex(t => /^BLOCO\s+([A-Z]|\d+)$/.test(t));
    if (ib >= 0 && txt.filter(Boolean).length <= 2) { const m = /^BLOCO\s+([A-Z]|\d+)$/.exec(txt[ib])[1]; bloco = /\d/.test(m) ? +m : m.charCodeAt(0) - 64; continue; }
    const iu = txt.indexOf('UNIDADE');
    if (iu >= 0) {                                                // cabeçalho do bloco: acha cada coluna pelo nome
      cols = { ok: iu - 1, un: iu, fin: [] }; txt.forEach((t, i) => {
        if (t === 'TIPOLOGIA') cols.tip = i; else if (t === 'VALOR') cols.valor = i; else if (t === 'CLIENTE') cols.cli = i; else if (t === 'CORRETOR') cols.cor = i;
        else if (t === 'CONTRATO') cols.con = i; else if (t === 'ENTRADA 1') cols.e1 = i; else if (t === 'ENTRADA 2') cols.e2 = i; else if (t === 'ENTRADA 3') cols.e3 = i;
        else if (t === 'FINANCIAMENTO') cols.fin.push(i); else if (t === 'TAXA') cols.tx = i; else if (t.startsWith('TOTAL')) cols.tot = i; });
      if (!bloco) bloco = 1; continue;
    }
    if (!cols || !bloco) continue;
    const ap = String(l[cols.un] ?? '').trim(); if (!/^\d{3}$/.test(ap) || !FV_APTS.includes(ap)) continue;
    const g = i => i == null || i < 0 ? null : l[i], n = i => vNum(g(i)), t = i => String(g(i) ?? '').trim();
    const r = { bloco, ap, comprador: t(cols.cli).toUpperCase(), corretor: t(cols.cor).toUpperCase(), contrato_ok: /^OK$/i.test(t(cols.con)), recebido: /^OK$/i.test(t(cols.ok)),
      entrada1: n(cols.e1), entrada2: n(cols.e2), entrada3: n(cols.e3), financiamento: cols.fin.reduce((a, i) => n(i) != null ? (a || 0) + n(i) : a, null), taxa: n(cols.tx), obs_pagto: '' };
    const vv = g(cols.valor); if (typeof vv === 'number') r.preco_venda = vv; else if (/LIM/i.test(String(vv ?? ''))) { r.valor_lim_credito = true; r.preco_venda = null; } else r.preco_venda = vNum(vv);
    ['e1', 'e2', 'e3'].forEach(c => { const x = g(cols[c]); if (x != null && typeof x !== 'number' && vNum(x) == null && String(x).trim()) r.obs_pagto += (r.obs_pagto ? '; ' : '') + String(x).trim().replace(/^\(|\)$/g, ''); });
    if (r.entrada2 >= 50000 && r.financiamento == null) { r.financiamento = r.entrada2; r.entrada2 = null; obs.push(`${String.fromCharCode(64 + bloco)} ${ap}`); }   // "entrada 2" de 170 mil = financiamento
    const d = l.slice((cols.tot ?? cols.tx ?? 0) + 1).find(x => x instanceof Date); if (d) r.vendido_em = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const tem = r.comprador || r.contrato_ok || VC.some(k => r[k] != null);
    if (!tem) continue;
    r.vendido = !!(r.comprador && (r.financiamento != null || r.contrato_ok));
    out.push(r);
  }
  return { linhas: out, movidas: obs };
}
async function vImportar(arq) {
  const o = ob(); await carregarScript(LIB_XLSX);
  const wb = XLSX.read(await arq.arrayBuffer(), { cellDates: true }), ws = wb.Sheets[wb.SheetNames[0]];
  const { linhas, movidas } = vLerPlanilha(XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }));
  if (!linhas.length) return toast('Não achei vendas na planilha (precisa das linhas "BLOCO A" e do cabeçalho com UNIDADE, CLIENTE…).');
  const maxB = Math.max(...linhas.map(r => r.bloco)), letras = linhas.some(r => r.bloco > 0), fora = linhas.filter(r => r.bloco > o.blocos);
  const vend = linhas.filter(r => r.vendido).length, tot = linhas.reduce((a, r) => a + vTotal(r), 0);
  const ok = await confirmar(`Importar a planilha em ${bonito(o.nome, true)}?\n\n• ${linhas.length} unidades com venda ou reserva (${vend} vendidas, ${linhas.length - vend} reservadas), em ${maxB} ${maxB === 1 ? 'bloco' : 'blocos'}\n• Total a receber: ${brl(tot)}`
    + (movidas.length ? `\n• Valor de ~170 mil na coluna "Entrada 2" entra como financiamento (${movidas.join(', ')})` : '') + (fora.length ? `\n• ⚠️ ${fora.length} unidades estão em blocos que a obra não tem (ela tem ${o.blocos}): ficam de fora` : '')
    + `\n\nCliente, corretor, contrato, entradas, financiamento, taxa, data e recebido destas unidades são substituídos pelos da planilha. Preço de tabela, laudo e sinal da Disponibilidade continuam.`, { botao: 'Importar' });
  if (!ok) return;
  const novas = linhas.filter(r => r.bloco <= o.blocos).map(r => ({ obra: o.nome, unidade: fvUnidade(r.bloco, r.ap), vendido: r.vendido, ...(r.vendido ? { reservado_ate: null } : { status: 'res' }),
    comprador: r.comprador, corretor: r.corretor, preco_venda: r.preco_venda ?? null, valor_lim_credito: !!r.valor_lim_credito, vendido_em: r.vendido_em || null, contrato_ok: r.contrato_ok, recebido: r.recebido,
    obs_pagto: r.obs_pagto, ...Object.fromEntries(VC.map(k => [k, r[k] ?? null])) }));
  await gravaLinhas(novas);
  if (letras && !empDe(o.nome).blocos_letra) await salvarEmp({ blocos_letra: true }).catch(() => {});
  registrar(`${o.nome}: planilha de vendas importada (${novas.length} unidades, ${brl(tot)} a receber)`); render(); toast(`Planilha importada: ${novas.length} unidades.`);
}
// ===== eventos da aba =====
$('app').addEventListener('input', e => { if (e.target.closest('.vedit')) { if (e.target.id === 'v_cpf') e.target.value = mascaraCpf(e.target.value); vLer(); const t = $('vTot'); if (t) t.textContent = brl(vTotal(vst.rasc)); } });
$('app').addEventListener('change', async e => {
  if (e.target.id === 'vImp' && e.target.files[0]) { try { await vImportar(e.target.files[0]); } catch (err) { toast('Não foi possível importar: ' + msg(err)); } e.target.value = ''; }
  if (e.target.closest('.vedit') && e.target.type === 'checkbox') vLer();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && st.aba === 'vendas' && vst.un) { vst.un = vst.rasc = null; render(); } });
$('app').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.vedit') && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); $('app').querySelector('[data-vac="salva"]').click(); } });
$('app').addEventListener('click', async e => {
  if (st.aba !== 'vendas') return;
  if (e.target.classList.contains('vfundo')) { vst.un = vst.rasc = null; return render(); }
  const b = e.target.closest('button,[data-vu]'); if (!b) return;
  const d = b.dataset;
  try {
    if (d.vfil) { vLer(); vst.f = d.vfil; return render(); }
    if (!editor) return;
    if (d.vu && !b.closest('.vedit')) { if (vst.un === d.vu) vst.un = vst.rasc = null; else { vst.un = d.vu; vst.rasc = vRasc(vendaDe(st.obra, d.vu)); } render(); if (matchMedia('(max-width:700px)').matches) document.querySelector('.vedit')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); else document.querySelector('.vmodal input')?.focus(); return; }
    if (d.vsit) { vLer(); vst.rasc.sit = d.vsit; return render(); }
    if (d.vac === 'fecha') { vst.un = vst.rasc = null; return render(); }
    if (d.vac === 'salva') { b.disabled = true; await vSalvar().finally(() => { b.disabled = false; }); }
  } catch (err) { toast('Não foi possível salvar: ' + msg(err)); }
});
