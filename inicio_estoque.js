// ============================================================
// INÍCIO de quem só tem o Estoque (estoquista): números e gráficos do estoque, só com QUANTIDADES (sem valores em R$).
// Mesmo visual do Início; usa os auxiliares do inicio_folha.js (barras, quadro, curtoObra, ddmm) e P, tela, kpi, ola do index.html.
// ============================================================
async function inicioEstoque() {
  $('ola').innerHTML = `${ola()}, ${esc(P.nome)}<small>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</small>`;
  tela('painel'); TMC.menuLateral(P);
  document.querySelector('.obrasW').hidden = true; ['atencao', 'avisos', 'cont', 'sino'].forEach(id => { if ($(id)) $(id).hidden = true; });
  $('kpis').innerHTML = ['Saídas (7 dias)', 'Entradas (7 dias)', 'Materiais com saldo', 'Saldo negativo', 'Obras'].map(t => kpi(t, '…')).join('');
  $('graficos').innerHTML = '';
  try {
    const desde = new Date(Date.now() - 30 * 864e5).toISOString();
    const [obras, mats, res, movs] = await Promise.all([
      todos(() => sb.from('crono_obras').select('nome,finalizada_em').order('nome')).catch(() => []),
      todos(() => sb.from('materiais').select('nome,categoria,unidade')).catch(() => []),
      movsResumo(),
      todos(() => sb.from('movimentos').select('tipo,material,quantidade,obra,usuario,criado_em').gte('criado_em', desde).order('criado_em', { ascending: false }))]);
    const ativas = obras.filter(o => !o.finalizada_em), un = Object.fromEntries(mats.map(m => [m.nome, m.unidade || 'UN']));
    // saldo por obra e material (entradas − saídas)
    const sal = {}; res.forEach(r => { const k = r.obra + '|' + r.material; sal[k] = (sal[k] || 0) + (r.tipo === 'E' ? 1 : -1) * +r.quantidade; });
    const linhas = Object.entries(sal).map(([k, v]) => { const [obra, material] = k.split('|'); return { obra, material, v: Math.round(v * 100) / 100 }; });
    const comSaldo = linhas.filter(x => x.v > 0), neg = linhas.filter(x => x.v < 0);
    const h7 = Date.now() - 7 * 864e5, s7 = movs.filter(m => m.tipo === 'S' && Date.parse(m.criado_em) >= h7), e7 = movs.filter(m => m.tipo === 'E' && Date.parse(m.criado_em) >= h7);
    $('kpis').innerHTML = kpi('Saídas (7 dias)', String(s7.length), 'lançamentos de material usado') + kpi('Entradas (7 dias)', String(e7.length), 'chegadas das compras')
      + kpi('Materiais com saldo', String(new Set(comSaldo.map(x => x.material)).size), 'em todas as obras') + kpi('Saldo negativo', String(neg.length), neg.length ? 'conferir: saiu mais do que entrou' : 'tudo certo', neg.length > 0)
      + kpi('Obras', String(ativas.length), 'em andamento');
    const cards = [];
    // 1) saídas por dia (14 dias)
    const dias = Array.from({ length: 14 }, (_, i) => { const d = new Date(Date.now() - (13 - i) * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
    const porDia = Object.fromEntries(dias.map(d => [d, 0])); movs.filter(m => m.tipo === 'S').forEach(m => { const d = new Date(m.criado_em), iso = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); if (iso in porDia) porDia[iso]++; });
    cards.push(quadro('g', 'Saídas por dia', 'Lançamentos de material usado nos últimos 14 dias',
      barras(dias.slice().reverse().map(d => [`${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(d + 'T12:00').getDay()]} ${ddmm(d)}`, porDia[d], String(porDia[d])]), 'var(--oliva)')));
    // 2) materiais mais usados (30 dias)
    const uso = {}; movs.filter(m => m.tipo === 'S').forEach(m => uso[m.material] = (uso[m.material] || 0) + +m.quantidade);
    const top = Object.entries(uso).sort((a, b) => b[1] - a[1]).slice(0, 10);
    cards.push(quadro('g', 'Materiais mais usados', 'Quantidade que saiu do estoque nos últimos 30 dias (todas as obras)',
      top.length ? barras(top.map(([m, q]) => [bonito(m), q, `${num(q)} ${String(un[m] || '').toLowerCase()}`])) : '<p class="vazio2">Nenhuma saída nos últimos 30 dias.</p>'));
    // 3) materiais com saldo por obra
    const pob = {}; comSaldo.forEach(x => pob[x.obra] = (pob[x.obra] || 0) + 1);
    cards.push(quadro('p', 'Estoque por obra', 'Quantos materiais têm saldo em cada obra',
      Object.keys(pob).length ? barras(Object.entries(pob).sort((a, b) => b[1] - a[1]).map(([o, n]) => [curtoObra(o), n, `${n} ${n === 1 ? 'material' : 'materiais'}`]), 'var(--pago)') : '<p class="vazio2">Sem saldo lançado.</p>').replace('</section>', '<p style="margin:12px 0 0"><a class="mais" href="estoque.html">📦 Lançar saída / ver saldo ›</a><br><a class="mais" href="estoque.html#m">🔁 Movimentos ›</a></p></section>'));
    // 4) saldo negativo (conferir)
    cards.push(quadro('p', 'Conferir: saldo negativo', 'Saiu mais do que entrou: confira o lançamento ou a entrega',
      neg.length ? `<ul class="compra">${neg.sort((a, b) => a.v - b.v).slice(0, 6).map(x => `<li><b>${esc(bonito(x.material))}</b>: ${num(x.v)} ${esc(String(un[x.material] || '').toLowerCase())}<small>${esc(curtoObra(x.obra))}</small></li>`).join('')}</ul>${neg.length > 6 ? `<p class="sub2">… e mais ${neg.length - 6}</p>` : ''}` : '<p class="vazio2">Nenhum saldo negativo ✅</p>'));
    // 5) últimas entradas (chegaram das compras)
    const ent = movs.filter(m => m.tipo === 'E').slice(0, 6);
    cards.push(quadro('p', 'Últimas entradas', 'Material que chegou das compras',
      ent.length ? `<ul class="compra">${ent.map(m => `<li><b>${num(m.quantidade)} ${esc(String(un[m.material] || '').toLowerCase())}</b> ${esc(bonito(m.material))}<small>${esc(curtoObra(m.obra))} • ${ddmm(m.criado_em)}</small></li>`).join('')}</ul>` : '<p class="vazio2">Nenhuma entrada nos últimos 30 dias.</p>'));
    const nG = cards.filter(c => c.includes('class="pc g"')).length, nP = cards.length - nG;
    $('graficos').innerHTML = cards.map(c => c.replace(/^<section class="pc (g|p)"/, (m, t) => `${m} style="--sp:${t === 'g' ? 6 / Math.min(2, nG) : 6 / Math.min(3, nP)}"`)).join(''); $('graficos').hidden = false;
  } catch (e) {
    $('graficos').innerHTML = `<section class="pc g"><h2>Não foi possível carregar</h2><p class="sub2">${esc(msg(e))}</p><a class="mais" href="estoque.html">Abrir o Estoque ›</a></section>`;
  }
}
