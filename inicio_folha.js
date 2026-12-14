// ============================================================
// INÍCIO de quem só tem a Folha de ponto (ex.: Antônio e Tatiane): números e gráficos da folha e dos terceirizados.
// Mesmo visual do Início (kpis + quadros .pc); usa P, tela, kpi, ola, reais, esc e $ do index.html.
// ============================================================
const FUNC_NOME = { pedreiro: 'Pedreiros', servente: 'Serventes', outro: 'Outros' };
const curtoObra = n => bonito(String(n || '').replace(/^RESIDENCIAL\s+/i, ''), true);
const ddmm = d => fmtData(String(d).slice(0, 10)).slice(0, 5);
// barras horizontais no padrão do Início: [rótulo, valor, texto]
const barras = (l, cor = 'var(--exec)') => { const mx = Math.max(1, ...l.map(x => x[1]));
  return `<div class="hb" style="grid-template-columns:minmax(100px,170px) 1fr auto;align-content:start">${l.map(([n, v, t]) => `<span class="n" title="${esc(n)}">${esc(n)}</span><span class="t" title="${esc(n)}: ${esc(t)}"><span style="width:${Math.max(1.5, v / mx * 100)}%;background:${cor}"></span></span><span class="v" style="white-space:nowrap">${esc(t)}</span>`).join('')}</div>`; };
const quadro = (tipo, titulo, sub, corpo) => `<section class="pc ${tipo}"><h2>${titulo}</h2><p class="sub2">${sub}</p>${corpo}</section>`;

async function inicioFolha() {
  $('ola').innerHTML = `${ola()}, ${esc(P.nome)}<small>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</small>`;
  tela('painel'); TMC.menuLateral(P);
  document.querySelector('.obrasW').hidden = true; ['atencao', 'avisos', 'cont', 'sino'].forEach(id => { if ($(id)) $(id).hidden = true; });
  $('kpis').innerHTML = ['Folha das últimas quinzenas', 'Funcionários', 'Diárias', 'Terceirizados a pagar', 'Pendências abertas'].map(t => kpi(t, '…')).join('');
  $('graficos').innerHTML = '';
  try {
    const [qs, ter, serv, pend, pags] = await Promise.all([
      todos(() => sb.from('quinzenas').select('id,obra,data_inicio,data_fim').order('data_inicio', { ascending: false })),
      todos(() => sb.from('terceirizados').select('id,nome,funcao')).catch(() => []),
      todos(() => sb.from('terceiro_servicos').select('id,terceirizado_id,obra,bloco,apto,servico,valor,nivel,pago_em')).catch(() => []),
      todos(() => sb.from('terceiro_pendencias').select('servico_id,descricao,criado_em,resolvida_em').is('resolvida_em', null)).catch(() => []),
      todos(() => sb.from('bombeiro_pagamentos').select('obra,valor,pago_em')).catch(() => [])]);
    qs.sort((a, b) => String(b.data_inicio).localeCompare(String(a.data_inicio)));
    const ult = qs.slice(0, 12);                                              // as 12 quinzenas mais recentes (todas as obras)
    const fs = ult.length ? await todos(() => sb.from('funcionarios_quinzena').select('id,quinzena_id,nome,funcao,valor_diaria').in('quinzena_id', ult.map(q => q.id))) : [];
    const pts = fs.length ? await todos(() => sb.from('pontos').select('funcionario_id,valor').in('funcionario_id', fs.map(f => f.id))) : [];
    const fId = Object.fromEntries(fs.map(f => [f.id, f])), porQ = {};
    ult.forEach(q => porQ[q.id] = { q, total: 0, diarias: 0, func: new Set(), funcoes: {} });
    fs.forEach(f => { const r = porQ[f.quinzena_id]; r.func.add(String(f.nome).trim().toUpperCase()); r.funcoes[f.funcao] = (r.funcoes[f.funcao] || 0) + 1; });
    pts.forEach(p => { const f = fId[p.funcionario_id]; if (!f) return; const r = porQ[f.quinzena_id]; r.total += +p.valor * +f.valor_diaria; r.diarias += +p.valor; });
    // última quinzena de cada obra = a "folha atual"
    const atual = [], vistas = new Set(); ult.forEach(q => { const k = String(q.obra).trim().toUpperCase(); if (!vistas.has(k)) { vistas.add(k); atual.push(porQ[q.id]); } });
    const totAtual = atual.reduce((a, r) => a + r.total, 0), funcAtual = new Set(atual.flatMap(r => [...r.func])).size, diarAtual = atual.reduce((a, r) => a + r.diarias, 0);
    const aPagar = serv.filter(s => s.nivel === 'D' && !s.pago_em), vPagar = aPagar.reduce((a, s) => a + (+s.valor || 0), 0);
    const terDe = id => ter.find(t => t.id === id) || { nome: '—', funcao: '' }, servDe = id => serv.find(s => s.id === id);
    $('kpis').innerHTML = kpi('Folha das últimas quinzenas', reais(totAtual), atual.length ? `${atual.length} ${atual.length === 1 ? 'obra' : 'obras'} • a última de cada obra` : 'nenhuma quinzena ainda')
      + kpi('Funcionários', String(funcAtual), 'nas últimas quinzenas') + kpi('Diárias', num(diarAtual), 'nas últimas quinzenas')
      + kpi('Terceirizados a pagar', reais(vPagar), `${aPagar.length} ${aPagar.length === 1 ? 'serviço concluído' : 'serviços concluídos'}`, vPagar > 0)
      + kpi('Pendências abertas', String(pend.length), 'de terceirizados', pend.length > 0);
    const cards = [];
    // 1) custo de cada quinzena (as mais recentes, todas as obras)
    const lq = ult.slice(0, 8).map(q => porQ[q.id]).reverse();
    cards.push(quadro('g', 'Folha por quinzena', 'Custo de mão de obra de cada quinzena (diárias × valor da diária), das mais antigas às mais recentes',
      lq.length ? barras(lq.map(r => [`${ddmm(r.q.data_inicio)} a ${ddmm(r.q.data_fim)} • ${curtoObra(r.q.obra)}`, r.total, reais(r.total)])) : '<p class="vazio2">Nenhuma quinzena lançada.</p>'));
    // 2) folha atual por obra
    cards.push(quadro('g', 'Folha atual por obra', 'Última quinzena de cada obra',
      atual.length ? barras(atual.sort((a, b) => b.total - a.total).map(r => [curtoObra(r.q.obra), r.total, `${reais(r.total)} • ${r.func.size} func.`])) : '<p class="vazio2">Nenhuma quinzena lançada.</p>'));
    // 3) equipe por função (últimas quinzenas)
    const fn = {}; atual.forEach(r => Object.entries(r.funcoes).forEach(([k, v]) => fn[k] = (fn[k] || 0) + v));
    cards.push(quadro('p', 'Equipe por função', 'Funcionários nas últimas quinzenas de cada obra',
      Object.keys(fn).length ? barras(Object.entries(fn).sort((a, b) => b[1] - a[1]).map(([k, v]) => [FUNC_NOME[k] || bonito(k), v, String(v)]), 'var(--oliva)') : '<p class="vazio2">Sem funcionários lançados.</p>'));
    // 4) terceirizados por situação
    const sit = [['Em andamento', serv.filter(s => s.nivel !== 'D')], ['Concluídos a pagar', aPagar], ['Pagos', serv.filter(s => s.pago_em)], ['Com pendência', serv.filter(s => pend.some(p => p.servico_id === s.id))]];
    cards.push(quadro('p', 'Terceirizados', 'Serviços por situação (todas as obras)',
      serv.length ? barras(sit.map(([n, l]) => [n, l.length, `${l.length}${l.length && l.some(s => s.valor != null) ? ' • ' + reais(l.reduce((a, s) => a + (+s.valor || 0), 0)) : ''}`]), 'var(--pago)') : '<p class="vazio2">Nenhum serviço de terceirizado lançado.</p>'));
    // 5) a pagar por obra
    const pObra = {}; aPagar.forEach(s => pObra[s.obra] = (pObra[s.obra] || 0) + (+s.valor || 0));
    cards.push(quadro('p', 'Terceirizados a pagar', 'Serviços 100% concluídos e ainda não pagos, por obra',
      Object.keys(pObra).length ? barras(Object.entries(pObra).sort((a, b) => b[1] - a[1]).map(([o, v]) => [curtoObra(o), v, reais(v)]), '#d99a00') : '<p class="vazio2">Nada a pagar agora ✅</p>'));
    // 6) pendências abertas
    cards.push(quadro('p', 'Pendências abertas', 'Serviços de terceirizados com algo para corrigir',
      pend.length ? `<ul class="compra">${pend.slice(0, 6).map(p => { const s = servDe(p.servico_id); return `<li><b>${esc(terDe(s?.terceirizado_id).nome)}</b>: ${esc(p.descricao)}<small>${s ? esc(curtoObra(s.obra)) + ' • Bloco ' + s.bloco + ' • Apto ' + esc(s.apto) : ''}</small></li>`; }).join('')}</ul>${pend.length > 6 ? `<p class="sub2">… e mais ${pend.length - 6}</p>` : ''}` : '<p class="vazio2">Nenhuma pendência aberta ✅</p>'));
    // 7) bombeiro: pago por obra
    const bo = {}; pags.forEach(p => bo[p.obra] = (bo[p.obra] || 0) + +p.valor);
    if (Object.keys(bo).length) cards.push(quadro('p', 'Bombeiro: já pago', 'Pagamentos registrados na sub-aba Bombeiros, por obra',
      barras(Object.entries(bo).sort((a, b) => b[1] - a[1]).map(([o, v]) => [curtoObra(o), v, reais(v)]), 'var(--pago)')));
    cards.push(`<section class="pc p"><h2>Atalhos</h2><p class="sub2">Abrir direto na Folha de ponto</p><p><a class="mais" href="folha_ponto.html">🗓 Folha da quinzena ›</a></p><p><a class="mais" href="folha_ponto.html#terc">🔧 Terceirizados e bombeiros ›</a></p></section>`);
    const nG = cards.filter(c => c.includes('class="pc g"')).length, nP = cards.length - nG;
    $('graficos').innerHTML = cards.map(c => c.replace(/^<section class="pc (g|p)"/, (m, t) => `${m} style="--sp:${t === 'g' ? 6 / Math.min(2, nG) : 6 / Math.min(3, nP)}"`)).join(''); $('graficos').hidden = false;
  } catch (e) {
    $('graficos').innerHTML = `<section class="pc g"><h2>Não foi possível carregar</h2><p class="sub2">${esc(msg(e))}</p><a class="mais" href="folha_ponto.html">Abrir a Folha de ponto ›</a></section>`;
  }
}
