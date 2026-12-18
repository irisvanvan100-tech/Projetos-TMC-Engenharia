// ============================================================
// O FINANCEIRO 2 (Desenvolvimento • ambiente de teste) — versão com as melhorias F1 a F20 da simulação.
// Tudo fica em teste_dados (aba "financeiro2"). Nada do sistema é lido nem alterado.
// Coleções: contas • obras • socios • lanc (pagar / receber / transf) • fontes (automáticos) • cfg
// ============================================================
const ABA = 'financeiro2';
const hoje = () => hojeISO();
const lerV = v => { const t = String(v ?? '').replace(/R\$\s*/i, '').trim(); if (!t) return NaN; return /^-?\d{1,3}(\.\d{3})+$/.test(t) ? +t.replace(/\./g, '') : lerNum(t); };
const vf = v => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Campos de dinheiro (data-rs): o valor aparece formatado ENQUANTO digita — "1000000" vira "R$ 1.000.000"; a vírgula abre os centavos
const fmtRS = t => { t = String(t ?? ''); const neg = /^\s*-/.test(t); let s = t.replace(/[^\d,]/g, ''); const i = s.indexOf(',');
  let int = i < 0 ? s : s.slice(0, i); const dec = i < 0 ? null : s.slice(i + 1).replace(/,/g, '').slice(0, 2);
  int = int.replace(/^0+(?=\d)/, ''); if (!int && dec === null) return neg ? '-' : '';
  return (neg ? '-' : '') + 'R$ ' + (int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec !== null ? ',' + dec : ''); };
const vrs = v => v === '' || v == null ? '' : fmtRS(vf(v));   // valor salvo → "R$ 1.234,56"
document.addEventListener('input', e => {
  const el = e.target; if (!el.matches?.('input[data-rs]')) return;
  const ate = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/[^\d,]/g, '').length;   // quantos números antes do cursor
  el.value = fmtRS(el.value);
  let k = 0, n = 0; while (k < el.value.length && n < ate) { if (/[\d,]/.test(el.value[k])) n++; k++; }
  if (!ate) k = el.value.length; try { el.setSelectionRange(k, k); } catch (er) {}
}, true);
const r2 = v => Math.round(v * 100) / 100;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = m => MESES[+m.slice(5, 7) - 1] + ' de ' + m.slice(0, 4);
const mesCurto = m => MESES[+m.slice(5, 7) - 1].slice(0, 3) + '/' + m.slice(2, 4);
const somaMes = (m, k) => { const d = new Date(m + '-01T12:00'); d.setMonth(d.getMonth() + k); return d.toISOString().slice(0, 7); };
const somaDias = (d, k) => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + k); return x.toISOString().slice(0, 10); };
const diaDoMes = (m, dia) => { const ult = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate(); return `${m}-${String(Math.min(dia, ult)).padStart(2, '0')}`; };

// ---------- F5: plano de contas da construção (categoria › subcategorias). "Capital" não é custo nem receita ----------
const PLANO = {
  pagar: {   // as 6 que aparecem em Pagamentos (nesta ordem) + as internas (sócios e custos de venda), que não aparecem na lista
    'Administrativo': ['Contador', 'Escritório', 'Combustível e veículos', 'Telefone e internet', 'Impostos e taxas', 'Juros e tarifas bancárias', 'Imprevistos', 'Outros administrativos'],
    'Mão de obra': ['Folha própria', 'Empreiteiros e terceirizados', 'Encargos'],
    'Material': ['Básico (cimento, areia, brita)', 'Estrutura (aço, laje)', 'Alvenaria', 'Instalações', 'Acabamento', 'Outros materiais'],
    'Terreno': ['Compra do terreno', 'ITBI e escritura'],
    'Documentação': ['Cartório', 'Projetos', 'Alvará e licenças', 'Habite-se'],
    'Locações': ['Containers', 'Andaimes e equipamentos', 'Máquinas'],
    'Comissão de venda': ['Corretor / imobiliária'],
    'Impostos sobre venda': ['RET 4%', 'Outros impostos de venda'],
    'Capital (sócios)': ['Devolução de capital', 'Distribuição de lucro']
  },
  receber: {
    'Clientes': ['Entrada / sinal', 'Parcela', 'Financiamento (banco)', 'Venda à vista', 'Aluguel', 'Reembolso'],
    'Capital (sócios)': ['Aporte de capital', 'Empréstimo de sócio'],
    'Financeiro': ['Rendimento de aplicação', 'Outras receitas']
  }
};
const CAP = 'Capital (sócios)';
const CUSTO_VENDA = ['Comissão de venda', 'Impostos sobre venda'];
const cap = x => x.categoria === CAP;
const CATS_PAGAR = ['Administrativo', 'Mão de obra', 'Material', 'Terreno', 'Documentação', 'Locações'];   // as que aparecem na lista de Pagamentos
const CATS_ORC = [...CATS_PAGAR, ...CUSTO_VENDA];   // orçamento da obra
// categorias antigas → novas (lançamentos e orçamentos de antes continuam certos)
const NORM_CAT = { 'Documentação e projetos': ['Documentação'], 'Locações e containers': ['Locações'], 'Impostos da obra': ['Administrativo', 'Impostos e taxas'], 'Imprevistos': ['Administrativo', 'Imprevistos'], 'Juros e tarifas': ['Administrativo', 'Juros e tarifas bancárias'] };
const normLanc = x => { const n = x.tipo === 'pagar' && NORM_CAT[x.categoria]; if (n) { x.categoria = n[0]; if (n[1]) x.sub = n[1]; } return x; };
const normOrc = o => { const r = {}; Object.entries(o || {}).forEach(([c, v]) => { const k = NORM_CAT[c]?.[0] || c; r[k] = (r[k] || 0) + (+v || 0); }); return r; };
const TIPO_CONTA = { corrente: 'Corrente', poupanca: 'Poupança', cartao: 'Cartão de Crédito', dinheiro: 'Caixa/Dinheiro' };
const TIPO_ANTIGO = { aplicacao: 'Aplicação' };   // contas cadastradas antes continuam mostrando o tipo delas
const nomeTipo = k => TIPO_CONTA[k] || TIPO_ANTIGO[k] || 'Corrente';
const CORES = ['#2a6fdb', '#8a3fd1', '#d97706', '#0f8a8a', '#c2410c', '#4d7c0f'];

// ---------- dados ----------
let D = { contas: [], obras: [], socios: [], lanc: [], fontes: [], cfg: null };
const CFG0 = { limite: 20000, alerta: 100000, fechados: [] };
const cfg = () => D.cfg || CFG0;
const F = { aba: memoria('tmc_fin2_').ler('aba') || 'painel', mes: hoje().slice(0, 7), obra: '', sit: 'abertos', rec: 'Clientes', busca: '', de: '', ate: '', sel: new Set(), conta: null, obraSel: null, edita: null, form: null, abre: null };
const memF2 = memoria('tmc_fin2_');
const eu = () => perfilDev?.nome || '—';
const ehAdmin = () => !!perfilDev?.admin;
const dtEf = x => x.pago_em ? String(x.pago_em).slice(0, 10) : null;          // F1: data real do pagamento/recebimento
const vEf = x => x.valor_pago != null ? +x.valor_pago : +x.valor;              // F1: valor real pago (com juros/desconto)
const efetivado = x => !!x.pago_em;
const nomeConta = id => D.contas.find(c => c.id === id)?.nome || '—';
const nomeSocio = id => D.socios.find(s => s.id === id)?.nome || '';
const mesFechado = m => cfg().fechados.includes(m);
const travado = x => mesFechado(String(dtEf(x) || x.vencimento).slice(0, 7));   // F16: mês fechado não muda
const precisaAprov = x => x.tipo === 'pagar' && !cap(x) && (!x.origem || x.origem === 'manual') && +x.valor > +cfg().limite;   // automáticos já foram aprovados ao cadastrar
const aprovado = x => !precisaAprov(x) || !!x.aprovado_em;
const hist = (x, o) => { (x.hist ??= []).push({ em: new Date().toISOString(), por: eu(), o }); };

async function salvarLanc(x) { const pagoAntes = !!x._pagoSync; const r = await TESTE.salvar(ABA, 'lanc', x, x.id); Object.assign(x, r);
  if (x.locacao && pagoAntes !== efetivado(x)) { await syncLocacao(x); x._pagoSync = efetivado(x); } return x; }
async function novoLanc(d) { hist(d, 'criou'); const r = await TESTE.salvar(ABA, 'lanc', d); D.lanc.push(r); return r; }
async function salvarCfg() { const c = cfg(); D.cfg = await TESTE.salvar(ABA, 'cfg', c, D.cfg?.id); }

// ---------- saldos ----------
// F14: transferência tira de uma conta e põe na outra (não é gasto nem receita)
function movConta(x, cid) {
  if (!efetivado(x)) return 0;
  if (x.tipo === 'transf') return (x.conta_dest === cid ? 1 : 0) * vEf(x) - (x.conta === cid ? 1 : 0) * vEf(x);
  if (x.conta !== cid) return 0;
  return (x.tipo === 'receber' ? 1 : -1) * vEf(x);
}
const saldoConta = (c, ate) => r2(+c.saldo_inicial + D.lanc.filter(x => efetivado(x) && dtEf(x) >= (c.data_inicial || '') && (!ate || dtEf(x) <= ate)).reduce((a, x) => a + movConta(x, c.id), 0));
const saldoTotal = ate => r2(D.contas.reduce((a, c) => a + saldoConta(c, ate), 0));

// ---------- F6: fluxo de caixa (passado realizado + futuro previsto) ----------
function fluxo(nMeses = 12, antes = 3) {
  const m0 = somaMes(hoje().slice(0, 7), -antes), out = [];
  let saldo = saldoTotal(somaDias(m0 + '-01', -1));
  for (let k = 0; k < nMeses + antes; k++) {
    const m = somaMes(m0, k), passado = m < hoje().slice(0, 7);
    const doMes = D.lanc.filter(x => x.tipo !== 'transf' && (efetivado(x) ? dtEf(x).slice(0, 7) === m : (passado ? false : (x.vencimento < hoje() ? m === hoje().slice(0, 7) : x.vencimento.slice(0, 7) === m))));
    const ent = doMes.filter(x => x.tipo === 'receber').reduce((a, x) => a + (efetivado(x) ? vEf(x) : +x.valor), 0);
    const sai = doMes.filter(x => x.tipo === 'pagar').reduce((a, x) => a + (efetivado(x) ? vEf(x) : +x.valor), 0);
    saldo = r2(saldo + ent - sai); out.push({ m, ent: r2(ent), sai: r2(sai), saldo, futuro: m >= hoje().slice(0, 7) });
  }
  return out;
}

// ---------- F7 / F17: resultado da obra (com o administrativo rateado entre as obras ativas de cada mês) ----------
const ativaNoMes = (o, m) => (!o.inicio || o.inicio.slice(0, 7) <= m) && (!o.entrega || o.entrega.slice(0, 7) >= m || o.situacao !== 'entregue');
function rateioAdm(o) {
  let t = 0;
  D.lanc.filter(x => x.tipo === 'pagar' && !x.obra && x.categoria === 'Administrativo').forEach(x => {
    const m = (dtEf(x) || x.vencimento).slice(0, 7), at = D.obras.filter(ob => ativaNoMes(ob, m));
    if (at.some(ob => ob.id === o.id)) t += (efetivado(x) ? vEf(x) : +x.valor) / at.length;
  });
  return r2(t);
}
function resultado(o) {
  const l = D.lanc.filter(x => x.obra === o.nome && x.tipo !== 'transf'), val = x => efetivado(x) ? vEf(x) : +x.valor;
  const porCat = {}; l.filter(x => x.tipo === 'pagar' && !cap(x)).forEach(x => { const r = (porCat[x.categoria] ??= { pago: 0, aberto: 0 }); r[efetivado(x) ? 'pago' : 'aberto'] += val(x); });
  const venda = l.filter(x => x.tipo === 'receber' && x.categoria === 'Clientes'), recV = venda.filter(efetivado).reduce((a, x) => a + vEf(x), 0), aRec = venda.filter(x => !efetivado(x)).reduce((a, x) => a + +x.valor, 0);
  const outras = l.filter(x => x.tipo === 'receber' && x.categoria === 'Financeiro').reduce((a, x) => a + val(x), 0);
  const custoObra = Object.entries(porCat).filter(([c]) => !CUSTO_VENDA.includes(c)).reduce((a, [, r]) => a + r.pago + r.aberto, 0);
  const custoVenda = CUSTO_VENDA.reduce((a, c) => a + (porCat[c] ? porCat[c].pago + porCat[c].aberto : 0), 0);
  const adm = rateioAdm(o), receita = recV + aRec + outras, lucro = receita - custoObra - custoVenda - adm;
  const aportes = l.filter(x => x.tipo === 'receber' && cap(x) && efetivado(x)), devol = l.filter(x => x.tipo === 'pagar' && cap(x) && efetivado(x));
  const capital = aportes.reduce((a, x) => a + vEf(x), 0);
  return { porCat, recV, aRec, outras, receita, custoObra, custoVenda, adm, lucro, margem: receita ? lucro / receita * 100 : 0, capital, devolvido: devol.reduce((a, x) => a + vEf(x), 0), retorno: capital ? lucro / capital * 100 : 0,
    orc: o.orcamento || {}, orcTotal: Object.values(o.orcamento || {}).reduce((a, v) => a + (+v || 0), 0),
    gasto: custoObra + custoVenda, pago: Object.values(porCat).reduce((a, r) => a + r.pago, 0) };
}
// F3: participação de cada sócio numa obra = proporção dos aportes nela (sem aporte: % do cadastro)
// Sócio é de obras específicas, cada uma com a sua %: s.obras = { 'RESIDENCIAL X': 50 }. (Cadastro antigo sem obras = em todas, com a % geral.)
const pctNa = (s, nome) => s.obras ? (s.obras[nome] ?? null) : (+s.participacao || 0);
const obrasDoSocio = s => s.obras ? Object.entries(s.obras) : D.obras.map(o => [o.nome, +s.participacao || 0]);
function partObra(o) {
  const ap = {}; D.lanc.filter(x => x.obra === o.nome && x.tipo === 'receber' && cap(x) && efetivado(x) && x.socio).forEach(x => ap[x.socio] = (ap[x.socio] || 0) + vEf(x));
  const tot = Object.values(ap).reduce((a, v) => a + v, 0);
  return D.socios.filter(s => pctNa(s, o.nome) !== null || ap[s.id]).map(s => ({ s, pct: +pctNa(s, o.nome) || (tot ? (ap[s.id] || 0) / tot * 100 : 0), aporte: ap[s.id] || 0 }));
}

// ============================================================ TELAS ============================================================
const ABAS = [['painel', '📊 Painel'], ['pagar', '⬆ Pagamentos'], ['receber', '⬇ Recebimentos'], ['contas', '🏦 Contas'], ['obras', '🏗 Obras'], ['socios', '👥 Sócios']];   // Automáticos e Relatórios saíram: os lançamentos vêm dos módulos e os relatórios ficam no menu de cada aba
const situ = x => efetivado(x) ? 'ef' : x.vencimento < hoje() ? 'venc' : x.vencimento === hoje() ? 'hoje' : 'ab';
function render() {
  const venc = t => D.lanc.filter(x => x.tipo === t && !efetivado(x) && x.vencimento < hoje()).length, pend = D.lanc.filter(x => !aprovado(x) && !efetivado(x)).length;
  $('abas').innerHTML = ABAS.map(([k, t]) => `<button type="button" role="tab" data-aba="${k}" class="${F.aba === k ? 'on' : ''}">${t}${k === 'pagar' && venc('pagar') ? `<small>${venc('pagar')}</small>` : k === 'receber' && venc('receber') ? `<small>${venc('receber')}</small>` : k === 'painel' && pend ? `<small style="background:#efe3fb;color:#6a2fa8">${pend} p/ aprovar</small>` : ''}</button>`).join('');
  const T = { painel: tPainel, pagar: tLista, receber: tLista, contas: tContas, obras: tObras, socios: tSocios }; if (!T[F.aba]) F.aba = 'painel';
  $('tela').innerHTML = T[F.aba]();
}
const kp = l => `<div class="kp">${l.map(([t, v, i, c]) => `<div style="--c:${c || '#5f6f55'}"><small>${t}</small><b>${v}</b>${i ? `<i>${i}</i>` : ''}</div>`).join('')}</div>`;
const selObra = (id, v, vazio = 'Escritório / geral', novo = false) => `<select id="${id}"><option value="">${vazio}</option>${D.obras.map(o => `<option ${o.nome === v ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}${novo ? '<option value="__nova">➕ Criar obra…</option>' : ''}</select>`;
const selConta = (id, v, vazio = 'Escolha a conta…') => `<select id="${id}">${D.contas.length ? `<option value="">${vazio}</option>` : '<option value="">Cadastre uma conta em 🏦 Contas</option>'}${D.contas.map(c => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(c.nome)} — ${brl(saldoConta(c))}</option>`).join('')}</select>`;
const selSocio = (id, v) => `<select id="${id}"><option value="">—</option>${D.socios.map(s => `<option value="${s.id}" ${s.id === v ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>`;

// ---------- 📊 PAINEL ----------
function svgFluxo(fl) {
  const W = 760, H = 230, pL = 58, pB = 30, pT = 12, mx = Math.max(1, ...fl.map(x => Math.max(x.ent, x.sai, Math.abs(x.saldo)))), mn = Math.min(0, ...fl.map(x => x.saldo), ...fl.map(x => -x.sai));
  const y = v => pT + (mx - v) / (mx - mn) * (H - pT - pB), bw = (W - pL - 10) / fl.length, x = i => pL + i * bw + bw / 2;
  const lim = +cfg().alerta, ticks = [mn, 0, mx / 2, mx].filter((v, i, a) => a.indexOf(v) === i);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Fluxo de caixa">
    ${ticks.map(v => `<line x1="${pL}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#eee"/><text x="${pL - 6}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="#888">${Math.round(v / 1000)} mil</text>`).join('')}
    ${lim ? `<line x1="${pL}" x2="${W - 6}" y1="${y(lim)}" y2="${y(lim)}" stroke="#d97706" stroke-dasharray="5 4"/><text x="${W - 8}" y="${y(lim) - 4}" font-size="10" text-anchor="end" fill="#b45309">alerta: ${brl(lim)}</text>` : ''}
    ${fl.map((f, i) => `<rect x="${x(i) - bw * .32}" y="${y(f.ent)}" width="${bw * .3}" height="${Math.max(0, y(0) - y(f.ent))}" fill="${f.futuro ? '#c7dfc2' : '#8fbf87'}"/><rect x="${x(i) + bw * .02}" y="${y(0)}" width="${bw * .3}" height="${Math.max(0, y(-f.sai) - y(0))}" fill="${f.futuro ? '#f0c6b8' : '#d9826a'}"/>
      <text x="${x(i)}" y="${H - 10}" font-size="10" text-anchor="middle" fill="${f.m === hoje().slice(0, 7) ? '#2f352b' : '#888'}" font-weight="${f.m === hoje().slice(0, 7) ? 700 : 400}">${mesCurto(f.m)}</text>`).join('')}
    <polyline fill="none" stroke="#3f4d36" stroke-width="2.5" points="${fl.map((f, i) => `${x(i)},${y(f.saldo)}`).join(' ')}"/>
    ${fl.map((f, i) => `<circle cx="${x(i)}" cy="${y(f.saldo)}" r="3.5" fill="${f.saldo < lim ? '#c2410c' : '#3f4d36'}"><title>${nomeMes(f.m)}: saldo ${brl(f.saldo)} • entra ${brl(f.ent)} • sai ${brl(f.sai)}</title></circle>`).join('')}
    <line x1="${x(fl.findIndex(f => f.futuro)) - bw / 2}" x2="${x(fl.findIndex(f => f.futuro)) - bw / 2}" y1="${pT}" y2="${H - pB}" stroke="#999" stroke-dasharray="2 3"/><text x="${x(fl.findIndex(f => f.futuro)) - bw / 2 + 4}" y="${pT + 10}" font-size="10" fill="#888">previsto →</text></svg>`;
}
function tPainel() {
  if (!D.contas.length && !D.lanc.length) return `<div class="cx" style="text-align:center"><h2>💰 O Financeiro 2</h2><p class="sub">Está vazio. Você pode começar do zero (cadastre uma conta em 🏦 Contas) ou carregar a simulação do PDF para ver tudo funcionando.</p>
    <div class="rodF" style="justify-content:center"><button type="button" class="bt go" data-a="seed">✨ Carregar a simulação (Residencial Girassol, 2 sócios)</button></div></div>`;
  const fl = fluxo(), baixo = fl.filter(f => f.futuro).find(f => f.saldo < +cfg().alerta), venc = D.lanc.filter(x => !efetivado(x) && x.vencimento < hoje() && x.tipo !== 'transf');
  const prox = D.lanc.filter(x => x.tipo === 'pagar' && !efetivado(x) && x.vencimento <= somaDias(hoje(), 7)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const pend = D.lanc.filter(x => !aprovado(x) && !efetivado(x)), aRec = D.lanc.filter(x => x.tipo === 'receber' && !efetivado(x) && x.vencimento <= somaDias(hoje(), 30));
  const capital = D.lanc.filter(x => cap(x) && efetivado(x)).reduce((a, x) => a + (x.tipo === 'receber' ? 1 : -1) * vEf(x), 0);
  // ⏰ lembrete: o que vence hoje e amanhã (1 dia antes de pagar)
  const amanha = somaDias(hoje(), 1), lemb = d => D.lanc.filter(x => x.tipo === 'pagar' && !efetivado(x) && x.vencimento === d);
  const avisoDia = (l, rot) => l.length ? `<div class="alerta lemb"><b>⏰ ${rot} ${l.length === 1 ? 'vence' : 'vencem'} ${l.length} ${l.length === 1 ? 'pagamento' : 'pagamentos'} • ${brl(l.reduce((a, x) => a + +x.valor, 0))}</b>
      ${l.map(x => `<div class="mini"><span class="dt">${x.forma === 'Boleto' ? '🧾' : '💳'}</span><div class="tx"><b>${esc(x.descricao)}</b><small>${esc(x.pessoa || '')}${x.forma ? ' • ' + esc(x.forma) : ''}${x.boleto ? ' • linha digitável no lançamento' : ''}</small></div><b class="v">${brl(x.valor)}</b><button type="button" class="pq" data-a="baixa" data-id="${x.id}">✓ Pagar</button></div>`).join('')}</div>` : '';
  return `${avisoDia(lemb(hoje()), 'Hoje')}${avisoDia(lemb(amanha), 'Amanhã')}${baixo ? `<div class="alerta">⚠️ <b>Caixa baixo à vista:</b> em <b>${nomeMes(baixo.m)}</b> o saldo previsto fica em <b>${brl(baixo.saldo)}</b> (abaixo do alerta de ${brl(cfg().alerta)}). Antecipe recebimentos, adie pagamentos ou programe um aporte.</div>` : `<div class="alerta ok">✅ Caixa previsto acima de ${brl(cfg().alerta)} nos próximos 12 meses.</div>`}
    ${pend.length ? `<div class="alerta at">👍 <b>${pend.length} ${pend.length === 1 ? 'pagamento aguarda' : 'pagamentos aguardam'} aprovação</b> (acima de ${brl(cfg().limite)}): ${pend.slice(0, 4).map(x => `${esc(x.descricao)} (${brl(x.valor)})`).join(' • ')}. Abra em ⬆ Pagamentos.</div>` : ''}
    ${kp([['Saldo nas contas hoje', brl(saldoTotal()), `${D.contas.length} ${D.contas.length === 1 ? 'conta' : 'contas'}`, '#1f5fa8'], ['A pagar nos próximos 7 dias', brl(prox.reduce((a, x) => a + +x.valor, 0)), `${prox.length} contas`, '#d9826a'],
      ['A receber em 30 dias', brl(aRec.reduce((a, x) => a + +x.valor, 0)), `${aRec.length} recebimentos`, '#5f9f55'], ['Vencidos', brl(venc.reduce((a, x) => a + +x.valor, 0)), venc.length ? `${venc.length} lançamentos` : 'nada vencido 👍', '#8f3418'],
      ['Capital dos sócios na empresa', brl(capital), 'aportes − devoluções (não é receita)', '#8a3fd1']])}
    <div class="cx"><h2>Fluxo de caixa</h2><p class="sub">3 meses atrás e 12 à frente • verde entra, vermelho sai, linha = saldo • depois do tracejado é previsão</p>${svgFluxo(fl)}</div>
    <div class="duas"><div class="cx"><h2>Vencem nos próximos 7 dias</h2>${prox.length ? prox.slice(0, 10).map(x => `<div class="mini"><span class="dt ${x.vencimento < hoje() ? 'venc' : ''}" title="${x.vencimento < hoje() ? 'vencido' : 'vence'} ${fmtData(x.vencimento)}">${fmtData(x.vencimento).slice(0, 5)}</span><div class="tx"><b>${esc(x.descricao)}</b><small>${esc(x.obra || 'Escritório')}${x.pessoa ? ' • ' + esc(x.pessoa) : ''}</small></div><b class="v">${brl(x.valor)}</b><button type="button" class="pq" data-a="baixa" data-id="${x.id}">✓ Pagar</button></div>`).join('') : '<p class="vazio">Nada a pagar nos próximos 7 dias. 👍</p>'}</div>
      <div class="cx"><h2>Resultado das obras</h2>${D.obras.length ? `<table class="t"><thead><tr><th>Obra</th><th class="n">Receita</th><th class="n">Custos</th><th class="n">Lucro</th><th class="n">Margem</th></tr></thead><tbody>${D.obras.map(o => { const r = resultado(o);
        return `<tr><td><a href="#" data-a="verObra" data-id="${o.id}">${esc(o.nome)}</a></td><td class="n">${brl(r.receita)}</td><td class="n">${brl(r.custoObra + r.custoVenda + r.adm)}</td><td class="n" style="color:${r.lucro >= 0 ? '#2f7a3f' : '#b4532a'};font-weight:700">${brl(r.lucro)}</td><td class="n">${num(Math.round(r.margem * 10) / 10)}%</td></tr>`; }).join('')}</tbody></table>` : '<p class="vazio">Nenhuma obra.</p>'}</div></div>
    <details class="cx ajustes"><summary><h2>⚙️ Ajustes</h2><small>aprovação, alerta de caixa e meses fechados</small></summary><div class="form"><div><label for="cfL">Pagamento precisa de aprovação acima de</label><input id="cfL" inputmode="decimal" data-rs value="${vrs(cfg().limite)}" placeholder="R$ 0"></div>
      <div><label for="cfA">Avisar quando o caixa previsto ficar abaixo de</label><input id="cfA" inputmode="decimal" data-rs value="${vrs(cfg().alerta)}" placeholder="R$ 0"></div>
      <div class="l2"><label>Meses fechados — lançamentos desses meses não mudam</label><div style="display:flex;gap:6px;flex-wrap:wrap">${cfg().fechados.sort().map(m => `<span class="pq">🔒 ${mesCurto(m)}${ehAdmin() ? ` <a href="#" data-a="reabre" data-m="${m}">reabrir</a>` : ''}</span>`).join('') || '<span class="sub">nenhum</span>'}<button type="button" class="pq" data-a="fechaMes">🔒 Fechar ${mesCurto(somaMes(hoje().slice(0, 7), -1))}</button></div></div></div>
      <div class="rodF"><button type="button" class="bt" data-a="zera" style="color:#b4532a">🧹 Apagar tudo do Financeiro 2</button><button type="button" class="bt go" data-a="salvaCfg">💾 Salvar ajustes</button></div></details>`;
}

// ---------- ⬆ PAGAMENTOS / ⬇ RECEBIMENTOS ----------
function filtrados() {
  const t = F.aba, q = semAcento(F.busca).toUpperCase();
  return D.lanc.filter(x => x.tipo === t && (t !== 'receber' || x.categoria === F.rec)
    && (q ? true : F.de || F.ate ? ((!F.de || x.vencimento >= F.de) && (!F.ate || x.vencimento <= F.ate)) : x.vencimento.slice(0, 7) === F.mes)   // buscando: todos os meses
    && (!F.obra || x.obra === F.obra) && (F.sit === 'todos' || (F.sit === 'efetivados' ? efetivado(x) : !efetivado(x)))
    && (!q || semAcento([x.descricao, x.pessoa, x.obra, x.categoria, x.sub, nomeSocio(x.socio)].join(' ')).toUpperCase().includes(q)));
}
function linha(x, ck = true) {
  const s = situ(x), auto = x.origem && x.origem !== 'manual', dif = efetivado(x) && Math.abs(vEf(x) - x.valor) >= 0.01;
  return `<div class="ln ${x.tipo} ${cap(x) ? 'cap' : ''} ${efetivado(x) ? 'ef' : ''}">${ck ? `<input type="checkbox" data-sel="${x.id}" ${F.sel.has(x.id) ? 'checked' : ''} aria-label="Selecionar">` : '<span></span>'}<span class="cor"></span>
    <div><b>${esc(x.descricao)}</b>${s === 'venc' ? '<span class="st venc">vencido</span>' : s === 'hoje' ? '<span class="st hoje">vence hoje</span>' : s === 'ef' ? `<span class="st ok">${x.tipo === 'pagar' ? 'pago' : 'recebido'} ${fmtData(dtEf(x))}</span>` : ''}
      ${!aprovado(x) ? '<span class="st ap">aguarda aprovação</span>' : x.aprovado_em && precisaAprov(x) ? `<span class="st ok">aprovado por ${esc(x.aprovado_por)}</span>` : ''}${auto ? `<span class="st au">automático: ${esc(x.origem)}</span>` : ''}${x.conferido ? '<span class="st cf">✓ no extrato</span>' : ''}${travado(x) ? '<span class="st">🔒</span>' : ''}
      <small>${fmtData(x.vencimento)} • ${esc(x.obra || 'Escritório / geral')} • ${esc(x.categoria)}${x.sub ? ' › ' + esc(x.sub) : ''}${x.pessoa ? ' • ' + esc(x.pessoa) : ''}${x.socio ? ' • 👤 ' + esc(nomeSocio(x.socio)) : ''}${x.conta ? ' • 🏦 ' + esc(nomeConta(x.conta)) : ''}${x.parcela ? ' • ' + esc(x.parcela) : ''}${x.anexos?.length ? ` • 📎 ${x.anexos.length}` : ''}</small></div>
    <div class="v">${x.tipo === 'pagar' ? '−' : '+'} ${brl(efetivado(x) ? vEf(x) : x.valor)}${dif ? `<small style="font-weight:400">previsto ${brl(x.valor)} • ${vEf(x) > x.valor ? 'juros/multa' : 'desconto'} ${brl(Math.abs(vEf(x) - x.valor))}</small>` : ''}</div>
    <div class="ac">${!travado(x) ? (efetivado(x) ? `<button type="button" class="pq" data-a="estorna" data-id="${x.id}" title="Voltar para em aberto">↩</button>` : !aprovado(x) ? (x.hist?.[0]?.por !== eu() || ehAdmin() ? `<button type="button" class="pq" data-a="aprova" data-id="${x.id}">👍 Aprovar</button>` : '<span class="sub">outro sócio aprova</span>') : `<button type="button" class="pq" data-a="baixa" data-id="${x.id}">✓ ${x.tipo === 'pagar' ? 'Pagar' : 'Receber'}</button>`) : ''}
      <button type="button" class="pq" data-a="edita" data-id="${x.id}" aria-label="Abrir">✏️</button><button type="button" class="pq" data-a="duplica" data-id="${x.id}" title="Duplicar">⧉</button>${!travado(x) ? `<button type="button" class="pq" data-a="apaga" data-id="${x.id}" aria-label="Apagar">🗑</button>` : ''}</div></div>`;
}
function tLista() {
  const t = F.aba, l = filtrados().sort((a, b) => a.vencimento.localeCompare(b.vencimento)), periodo = F.de || F.ate;
  const base = D.lanc.filter(x => x.tipo === t && (t !== 'receber' || x.categoria === F.rec) && (!F.obra || x.obra === F.obra)), doMes = base.filter(x => x.vencimento.slice(0, 7) === F.mes);
  const s = a => a.reduce((v, x) => v + (efetivado(x) ? vEf(x) : +x.valor), 0), venc = base.filter(x => !efetivado(x) && x.vencimento < hoje());
  const nome = t === 'pagar' ? 'Pagamentos' : 'Recebimentos', fe = t === 'pagar' ? 'Pago' : 'Recebido';
  let dia = '', h = '';
  l.forEach(x => { if (x.vencimento !== dia) { dia = x.vencimento; h += `<div class="dia">${new Date(dia + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}</div>`; } h += linha(x); });
  const sel = [...F.sel].map(id => D.lanc.find(x => x.id === id)).filter(Boolean);
  const dt = v => v ? fmtData(v).slice(0, 5) : '…';
  return `${t === 'receber' ? `<nav class="subt">${Object.keys(PLANO.receber).map(c => `<button type="button" data-a="rec" data-c="${esc(c)}" class="${F.rec === c ? 'on' : ''}">${{ Clientes: 'Clientes', [CAP]: 'Investidores / sócios', Financeiro: 'Rendimentos' }[c]}</button>`).join('')}</nav>` : ''}
    <div class="barra">
      ${periodo ? `<div class="mesNav per"><span>📅 ${dt(F.de)} a ${dt(F.ate)}</span><button type="button" data-a="limpaPer" title="Voltar ao mês" aria-label="Voltar ao mês">✕</button></div>`
        : `<div class="mesNav"><button type="button" data-a="mes" data-k="-1" aria-label="Mês anterior">‹</button><input type="month" id="fMes" value="${F.mes}" aria-label="Mês"><button type="button" data-a="mes" data-k="1" aria-label="Próximo mês">›</button></div>`}
      <details class="rel perDd"><summary class="bt2" title="Escolher um período (de / até)">📅 Período</summary><div class="dd"><label>De<input type="date" id="fDe" value="${F.de}"></label><label>Até<input type="date" id="fAte" value="${F.ate}"></label></div></details>
      <div class="seg">${[['abertos', 'Em aberto'], ['efetivados', t === 'pagar' ? 'Pagos' : 'Recebidos'], ['todos', 'Todos']].map(([k, n]) => `<button type="button" data-a="sit" data-k="${k}" class="${F.sit === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <span class="esp"></span>
      <details class="rel"><summary class="bt2">📄 Relatórios ▾</summary><div class="dd">
        <button type="button" data-a="relLista">📄 ${nome}</button><button type="button" data-a="relGrupo">📄 ${nome} agrupados por categoria</button>
        ${t === 'pagar' ? `<button type="button" data-a="relForn">📄 Pagamentos por fornecedor (pagos)</button><hr><button type="button" data-a="relApagar" data-d="7">📄 Contas a pagar — próximos 7 dias</button><button type="button" data-a="relApagar" data-d="30">📄 Contas a pagar — próximos 30 dias</button>` : ''}
        <hr><button type="button" data-a="relExcel">⬇ Excel da lista</button></div></details>
      <button type="button" class="bt go" data-a="novo">+ Novo ${t === 'pagar' ? 'pagamento' : 'recebimento'}</button>
    </div>
    <div class="barra2"><input id="fBusca" placeholder="🔍 Buscar por descrição, ${t === 'pagar' ? 'fornecedor' : 'cliente'}, obra…" value="${esc(F.busca)}">${selObra('fObra', F.obra, 'Todas as obras', false)}</div>
    ${kp([[`${t === 'pagar' ? 'A pagar' : 'A receber'} em ${MESES[+F.mes.slice(5) - 1]}`, brl(s(doMes.filter(x => !efetivado(x)))), `${doMes.filter(x => !efetivado(x)).length} em aberto`, t === 'pagar' ? '#d9826a' : '#5f9f55'],
      [`${fe} em ${MESES[+F.mes.slice(5) - 1]}`, brl(s(doMes.filter(efetivado))), `total do mês ${brl(s(doMes))}`, '#2a6fdb'],
      [t === 'pagar' ? 'Vencidos' : 'Atrasados', brl(s(venc)), venc.length ? venc.length + ' lançamentos' : 'nada vencido 👍', '#8f3418'],
      ...(t === 'pagar' ? [['Aguardando aprovação', String(base.filter(x => !aprovado(x) && !efetivado(x)).length), `acima de ${brl(cfg().limite)}`, '#8a3fd1']] : [])])}
    ${t === 'receber' && F.rec === 'Clientes' && l.some(x => x.rateio) ? `<div class="destinos">${DESTINOS.map(([k, n]) => `<div><small>${n}</small><b>${brl(l.reduce((a, x) => a + (x.rateio?.valores?.[k] || 0), 0))}</b></div>`).join('')}<span class="sub">divisão dos recebimentos da lista</span></div>` : ''}
    <div class="cx"><h2>${nome}${t === 'receber' ? ' — ' + ({ Clientes: 'clientes', [CAP]: 'investidores / sócios', Financeiro: 'rendimentos' })[F.rec] : ''} • ${F.busca.trim() ? `busca "${esc(F.busca.trim())}" em todos os meses` : periodo ? `${F.de ? fmtData(F.de) : '…'} a ${F.ate ? fmtData(F.ate) : '…'}` : nomeMes(F.mes)} (${l.length})</h2>
      ${l.length ? `<label class="sub" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" data-a="todosSel"> selecionar todos</label>${h}` : `<p class="vazio">Nada aqui${F.sit === 'abertos' ? ' em aberto' : ''}. Toque em <b>+ Novo</b>.</p>`}
      ${sel.length ? `<div class="lote"><span>${sel.length} selecionados • ${brl(sel.reduce((a, x) => a + +x.valor, 0))}</span><span style="display:flex;gap:6px"><button type="button" class="bt" data-a="baixaLote">✓ ${t === 'pagar' ? 'Pagar' : 'Receber'} selecionados</button><button type="button" class="bt" data-a="limpaSel">✕</button></span></div>` : ''}</div>`;
}

// ---------- 🏦 CONTAS (F14 transferências e tipos • F15 conferir com o extrato) ----------
function tContas() {
  if (!F.conta || !D.contas.some(c => c.id === F.conta)) F.conta = D.contas[0]?.id ?? null;
  const c = D.contas.find(x => x.id === F.conta), ini = F.mes + '-01', fim = diaDoMes(F.mes, 31);
  const ext = c ? D.lanc.filter(x => efetivado(x) && dtEf(x) >= ini && dtEf(x) <= fim && movConta(x, c.id) !== 0 && dtEf(x) >= (c.data_inicial || '')).sort((a, b) => dtEf(a).localeCompare(dtEf(b))) : [];
  const conc = F.conc && F.conc.conta === F.conta ? F.conc : null;
  return `<div class="barra"><div class="mesNav"><button type="button" data-a="mes" data-k="-1" aria-label="Mês anterior">‹</button><input type="month" id="fMes" value="${F.mes}" aria-label="Mês"><button type="button" data-a="mes" data-k="1" aria-label="Próximo mês">›</button></div>
      <span class="esp"></span><span class="acoes"><button type="button" class="bt2" data-a="transf" ${D.contas.length < 2 ? 'disabled title="Cadastre 2 contas"' : ''}>🔁 Transferir</button>${c ? `<label class="bt2" title="Arquivo do extrato do banco (CSV ou OFX)">📄 Conferir com o extrato<input type="file" id="fExt" accept=".csv,.ofx,.txt" hidden></label><button type="button" class="bt2" data-a="pdfExtrato">🖨 Extrato em PDF</button>` : ''}<button type="button" class="bt go" data-a="novaConta">+ Nova conta</button></span></div>
    ${kp([['Saldo total hoje', brl(saldoTotal()), `${D.contas.length} contas`, '#1f5fa8'], ...[...new Set(D.contas.map(x => x.tipo || 'corrente'))].map(k => { const l = D.contas.filter(x => (x.tipo || 'corrente') === k), v = l.reduce((a, x) => a + saldoConta(x), 0);
      return [nomeTipo(k), brl(v), k === 'cartao' ? (v < 0 ? 'em aberto na fatura' : 'nada em aberto') : `${l.length} ${l.length === 1 ? 'conta' : 'contas'}`, { corrente: '#2a6fdb', poupanca: '#0f8a8a', cartao: '#b4532a', dinheiro: '#d97706' }[k] || '#6b7163']; })])}
    ${D.contas.length ? `<div class="ct">${D.contas.map((x, i) => `<div style="--c:${CORES[i % CORES.length]}" class="${x.id === F.conta ? 'on' : ''}" data-a="conta" data-id="${x.id}" role="button" tabindex="0"><small>${nomeTipo(x.tipo)}${x.banco ? ' • ' + esc(x.banco) : ''}</small><span style="font-weight:700;display:block">${esc(x.nome)}</span><b style="color:${saldoConta(x) < 0 ? '#b4532a' : 'inherit'}">${brl(saldoConta(x))}</b>
      <span class="pq" data-a="editaConta" data-id="${x.id}">✏️ editar</span></div>`).join('')}</div>` : '<div class="cx vazio">Nenhuma conta. Toque em <b>+ Nova conta</b>.</div>'}
    ${conc ? tConc(conc) : ''}
    ${c ? `<div class="cx"><h2>Extrato de ${esc(c.nome)} — ${nomeMes(F.mes)}</h2><div class="dia">Saldo no início do mês: ${brl(saldoConta(c, somaDias(ini, -1)))}</div>
      ${ext.map(x => { const v = movConta(x, c.id); return `<div class="ln ${v > 0 ? 'receber' : ''} ${x.tipo === 'transf' ? 'transf' : ''}"><span></span><span class="cor"></span><div><b>${esc(x.descricao)}</b>${x.conferido ? '<span class="st cf">✓ no extrato</span>' : ''}<small>${fmtData(dtEf(x))} • ${x.tipo === 'transf' ? `transferência ${x.conta === c.id ? 'para ' + esc(nomeConta(x.conta_dest)) : 'de ' + esc(nomeConta(x.conta))}` : esc(x.obra || 'Escritório / geral') + ' • ' + esc(x.categoria)}</small></div><div class="v" style="color:${v > 0 ? '#2f7a3f' : 'inherit'}">${v > 0 ? '+' : '−'} ${brl(Math.abs(v))}</div><div class="ac">${x.tipo === 'transf' && !travado(x) ? `<button type="button" class="pq" data-a="apaga" data-id="${x.id}">🗑</button>` : ''}</div></div>`; }).join('') || '<p class="vazio">Nada entrou nem saiu desta conta no mês.</p>'}
      <div class="dia">Saldo no fim do mês: ${brl(saldoConta(c, fim))}</div></div>` : ''}`;
}
// F15: lê o extrato do banco (CSV ou OFX) e confere com o que foi lançado na conta (valor igual, data até 3 dias de diferença)
function lerExtrato(txt) {
  const out = [];
  if (/<STMTTRN>/i.test(txt)) {
    txt.split(/<STMTTRN>/i).slice(1).forEach(b => { const g = k => (new RegExp('<' + k + '>([^<\\r\\n]+)', 'i').exec(b) || [])[1]?.trim();
      const d = g('DTPOSTED'), v = +String(g('TRNAMT')).replace(',', '.'); if (d && !isNaN(v)) out.push({ data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, valor: v, desc: g('MEMO') || g('NAME') || '' }); });
    return out;
  }
  txt.split(/\r?\n/).forEach(l => {
    const sep = (l.match(/;/g) || []).length >= (l.match(/,/g) || []).length ? ';' : ',', cs = l.split(sep).map(x => x.replace(/^"|"$/g, '').trim());
    const id = cs.findIndex(x => /^\d{2}\/\d{2}\/\d{4}$|^\d{4}-\d{2}-\d{2}$/.test(x)); if (id < 0) return;
    const d = cs[id].includes('/') ? cs[id].split('/').reverse().join('-') : cs[id];
    const iv = cs.map((x, i) => i !== id && /^-?\s*(R\$\s*)?-?[\d.]+(,\d{1,2})?$/.test(x.replace(/\s/g, '')) ? i : -1).filter(i => i >= 0).pop(); if (iv == null) return;
    const v = lerV(cs[iv].replace(/\s/g, '')); if (isNaN(v) || !v) return;
    out.push({ data: d, valor: v, desc: cs.filter((x, i) => i !== id && i !== iv).join(' ').trim() });
  });
  return out;
}
function conciliar(cid, linhas) {
  const usados = new Set(), res = linhas.map(e => { const m = D.lanc.find(x => !usados.has(x.id) && efetivado(x) && Math.abs(Math.abs(movConta(x, cid)) - Math.abs(e.valor)) < 0.01 && Math.sign(movConta(x, cid)) === Math.sign(e.valor) && Math.abs(new Date(dtEf(x)) - new Date(e.data)) <= 3 * 864e5);
    if (m) usados.add(m.id); return { ...e, lanc: m || null }; });
  const de = linhas.reduce((a, e) => !a || e.data < a ? e.data : a, ''), ate = linhas.reduce((a, e) => e.data > a ? e.data : a, '');
  const faltam = D.lanc.filter(x => efetivado(x) && movConta(x, cid) !== 0 && dtEf(x) >= de && dtEf(x) <= ate && !usados.has(x.id));
  return { conta: cid, res, faltam };
}
function tConc(c) {
  const ok2 = c.res.filter(r => r.lanc), so = c.res.filter(r => !r.lanc);
  return `<div class="cx"><h2>📄 Conferência com o extrato</h2>
    ${kp([['Bateram', String(ok2.length), 'marcados como "no extrato"', '#2f7a3f'], ['Só no extrato', String(so.length), 'o banco tem, o sistema não', '#d97706'], ['Só no sistema', String(c.faltam.length), 'lançado, mas não está no extrato', '#8f3418']])}
    ${so.length ? `<h3>Só no extrato do banco</h3>${so.map((r, i) => `<div class="ln ${r.valor > 0 ? 'receber' : ''}"><span></span><span class="cor"></span><div><b>${esc(r.desc || '(sem descrição)')}</b><small>${fmtData(r.data)}</small></div><div class="v">${r.valor > 0 ? '+' : '−'} ${brl(Math.abs(r.valor))}</div><div class="ac"><button type="button" class="pq" data-a="criaDoExt" data-i="${c.res.indexOf(r)}">+ Lançar</button></div></div>`).join('')}` : ''}
    ${c.faltam.length ? `<h3>Lançado no sistema, mas não está no extrato</h3>${c.faltam.map(x => linha(x, false)).join('')}` : ''}
    <div class="rodF"><button type="button" class="bt" data-a="fechaConc">Fechar</button>${ok2.length ? `<button type="button" class="bt go" data-a="marcaConc">✓ Marcar os ${ok2.length} que bateram</button>` : ''}</div></div>`;
}

// ---------- 🏗 OBRAS (F4 orçamento por categoria • F7 resultado • F17 rateio • F20 físico × financeiro) ----------
function svgFisFin(o) {
  const m0 = (o.inicio || hoje()).slice(0, 7), m1 = (o.entrega || somaMes(m0, 12)).slice(0, 7), ms = []; for (let m = m0; m <= m1 && ms.length < 36; m = somaMes(m, 1)) ms.push(m);
  const orc = Object.values(o.orcamento || {}).reduce((a, v) => a + (+v || 0), 0); if (!orc || !ms.length) return '<p class="sub">Coloque o orçamento e as datas da obra para ver a curva.</p>';
  let acc = 0; const fin = ms.map(m => { acc += D.lanc.filter(x => x.obra === o.nome && x.tipo === 'pagar' && !cap(x) && !CUSTO_VENDA.includes(x.categoria) && efetivado(x) && dtEf(x).slice(0, 7) === m).reduce((a, x) => a + vEf(x), 0); return m <= hoje().slice(0, 7) ? acc / orc * 100 : null; });
  let ult = 0; const fis = ms.map(m => { if (o.fisico?.[m] != null) ult = +o.fisico[m]; return m <= hoje().slice(0, 7) ? ult : null; });
  const W = 640, H = 200, pL = 36, pB = 26, x = i => pL + i * (W - pL - 10) / Math.max(1, ms.length - 1), y = v => 10 + (110 - Math.min(110, v)) / 110 * (H - 10 - pB);
  const pl = (a, cor) => `<polyline fill="none" stroke="${cor}" stroke-width="2.5" points="${a.map((v, i) => v == null ? '' : `${x(i)},${y(v)}`).join(' ')}"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${[0, 25, 50, 75, 100].map(v => `<line x1="${pL}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#eee"/><text x="${pL - 4}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="#888">${v}%</text>`).join('')}
    ${ms.map((m, i) => i % Math.ceil(ms.length / 12) === 0 ? `<text x="${x(i)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="#888">${mesCurto(m)}</text>` : '').join('')}${pl(fin, '#d9826a')}${pl(fis, '#2a6fdb')}
    <text x="${W - 8}" y="16" font-size="11" text-anchor="end" fill="#d9826a">— % do orçamento gasto</text><text x="${W - 8}" y="30" font-size="11" text-anchor="end" fill="#2a6fdb">— % da obra pronta (físico)</text></svg>`;
}
function tObras() {
  if (!F.obraSel || !D.obras.some(o => o.id === F.obraSel)) F.obraSel = D.obras[0]?.id ?? null;
  const o = D.obras.find(x => x.id === F.obraSel);
  return `<div class="barra"><select id="fObraSel" class="selP">${D.obras.map(x => `<option value="${x.id}" ${x.id === F.obraSel ? 'selected' : ''}>${esc(x.nome)}${x.situacao === 'entregue' ? ' (entregue)' : ''}</option>`).join('') || '<option>Nenhuma obra</option>'}</select>
      <span class="esp"></span><span class="acoes">${o ? `<button type="button" class="bt2" data-a="pdfResultado">🖨 Resultado em PDF</button>` : ''}<a class="bt2" href="obras.html?aba=cadastro" title="As obras vêm de Obras › Cadastro">🏗 Cadastro de obras ›</a></span></div>
    ${o ? tObra(o) : '<div class="cx vazio">Nenhuma obra cadastrada. As obras vêm de <b>Obras › Cadastro</b> — <a href="obras.html?aba=cadastro">cadastrar a primeira obra ›</a></div>'}`;
}
function tObra(o) {
  const r = resultado(o), pt = partObra(o), maxV = Math.max(1, ...CATS_ORC.map(c => Math.max(+r.orc[c] || 0, r.porCat[c] ? r.porCat[c].pago + r.porCat[c].aberto : 0)));
  const linhas = CATS_ORC.map(c => { const prev = +r.orc[c] || 0, real = (r.porCat[c] ? r.porCat[c].pago + r.porCat[c].aberto : 0) + (c === 'Administrativo' ? r.adm : 0), p = prev ? real / prev * 100 : (real ? 999 : 0);
    return { c, prev, real, p, pago: r.porCat[c]?.pago || 0 }; });
  const meses = []; for (let m = (o.inicio || hoje()).slice(0, 7); m <= hoje().slice(0, 7) && meses.length < 36; m = somaMes(m, 1)) meses.push(m);
  return `<div class="cx"><h2>${esc(o.nome)}</h2><p class="sub">${[o.endereco ? '📍 ' + esc(o.endereco) : '', o.blocos ? `${o.blocos} blocos • ${o.blocos * 4} aptos` : '', o.inicio ? 'início ' + fmtData(o.inicio) : '', o.entrega ? 'entrega ' + fmtData(o.entrega) : '', o.situacao === 'entregue' ? '✅ entregue' : '🛠 em andamento'].filter(Boolean).join(' • ')}</p>
    ${kp([['Vendas', brl(r.recV + r.aRec), `recebido ${brl(r.recV)} • a receber ${brl(r.aRec)}${r.outras ? ` • + ${brl(r.outras)} de rendimentos` : ''}`, '#5f9f55'], ['Custos (obra + venda + adm.)', brl(r.custoObra + r.custoVenda + r.adm), `orçamento ${brl(r.orcTotal)}`, '#d9826a'],
      ['Lucro', brl(r.lucro), `margem ${num(Math.round(r.margem * 10) / 10)}%`, r.lucro >= 0 ? '#2f7a3f' : '#b4532a'], ['Capital dos sócios na obra', brl(r.capital), `devolvido ${brl(r.devolvido)} • retorno ${num(Math.round(r.retorno * 10) / 10)}%`, '#8a3fd1']])}</div>
    <div class="cx"><h2>Previsto × realizado por categoria</h2><p class="sub">Previsto = orçamento da obra (digite nos campos). Realizado = pago + em aberto. Alerta em 90% (amarelo) e acima de 100% (vermelho).</p>
      <table class="t"><thead><tr><th>Categoria</th><th class="n" style="width:140px">Previsto (R$)</th><th class="n">Realizado</th><th style="width:30%"></th><th class="n">%</th></tr></thead><tbody>${linhas.map(l => `<tr><td>${esc(l.c)}</td>
        <td class="n"><input data-orc="${esc(l.c)}" inputmode="decimal" data-rs value="${l.prev ? vrs(l.prev) : ''}" placeholder="R$ 0" style="width:150px;text-align:right;padding:5px;border:1px solid var(--borda);border-radius:7px"></td><td class="n">${brl(l.real)}</td>
        <td><div style="position:relative;height:10px;background:#f1efe8;border-radius:6px"><i style="position:absolute;left:0;top:0;bottom:0;width:${Math.min(100, l.real / maxV * 100)}%;background:${l.p > 100 ? '#d9826a' : l.p >= 90 ? '#e3b85a' : '#8fbf87'};border-radius:6px"></i>${l.prev ? `<b style="position:absolute;top:-3px;bottom:-3px;width:2px;background:#2f352b;left:${l.prev / maxV * 100}%"></b>` : ''}</div></td>
        <td class="n" style="color:${l.p > 100 ? '#b4532a' : l.p >= 90 ? '#b45309' : '#2f6b2a'};font-weight:700">${l.prev ? Math.round(l.p) + '%' : l.real ? 'não orçado' : '—'}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="n">${brl(r.orcTotal)}</td><td class="n">${brl(r.custoObra + r.custoVenda + r.adm)}</td><td></td><td class="n">${r.orcTotal ? Math.round((r.custoObra + r.custoVenda + r.adm) / r.orcTotal * 100) + '%' : '—'}</td></tr></tfoot></table><p class="sub" style="margin-top:6px">Administrativo = o que foi lançado na obra + a parte dela no administrativo do escritório (rateio, F17).</p>
      <div class="rodF"><button type="button" class="bt go" data-a="salvaOrc">💾 Salvar orçamento</button></div></div>
    <div class="duas"><div class="cx"><h2>Resultado da obra</h2><table class="t"><tbody>
        <tr><td>Vendas (recebido + a receber)</td><td class="n">${brl(r.recV + r.aRec)}</td></tr>${r.outras ? `<tr><td>Outras receitas</td><td class="n">${brl(r.outras)}</td></tr>` : ''}
        <tr><td>(−) Custos da obra</td><td class="n">${brl(r.custoObra)}</td></tr><tr><td>(−) Custos de venda (comissão e impostos)</td><td class="n">${brl(r.custoVenda)}</td></tr>
        <tr><td>(−) Administrativo rateado entre as obras ativas</td><td class="n">${brl(r.adm)}</td></tr></tbody><tfoot><tr><td>(=) Lucro • margem ${num(Math.round(r.margem * 10) / 10)}%</td><td class="n" style="color:${r.lucro >= 0 ? '#2f7a3f' : '#b4532a'}">${brl(r.lucro)}</td></tr></tfoot></table>
      <h3>Para cada sócio</h3><table class="t"><thead><tr><th>Sócio</th><th class="n">%</th><th class="n">Aportou</th><th class="n">Lucro</th></tr></thead><tbody>${pt.map(p => `<tr><td>${esc(p.s.nome)}</td><td class="n">${num(Math.round(p.pct * 10) / 10)}%</td><td class="n">${brl(p.aporte)}</td><td class="n">${brl(r.lucro * p.pct / 100)}</td></tr>`).join('') || '<tr><td colspan="4" class="sub">Cadastre os sócios em 👥 Sócios.</td></tr>'}</tbody></table></div>
      <div class="cx"><h2>Físico × financeiro</h2>${svgFisFin(o)}<h3>% da obra pronta no fim de cada mês</h3><div style="display:flex;gap:6px;flex-wrap:wrap">${meses.map(m => `<label class="sub" style="display:flex;flex-direction:column;align-items:center;margin:0">${mesCurto(m)}<input data-fis="${m}" inputmode="decimal" value="${o.fisico?.[m] ?? ''}" style="width:54px;text-align:center;padding:4px;border:1px solid var(--borda);border-radius:6px"></label>`).join('')}</div>
        <div class="rodF"><button type="button" class="bt" data-a="salvaFis">💾 Salvar andamento</button></div><p class="sub">Quando publicar, o andamento vem sozinho da Medição (cronograma).</p></div></div>`;
}

// ---------- 👥 SÓCIOS ----------
function tSocios() {
  const lin = D.socios.map(s => { const l = D.lanc.filter(x => x.socio === s.id && cap(x) && efetivado(x)), ap = l.filter(x => x.tipo === 'receber').reduce((a, x) => a + vEf(x), 0);
    const dev = l.filter(x => x.tipo === 'pagar' && x.sub === 'Devolução de capital').reduce((a, x) => a + vEf(x), 0), luc = l.filter(x => x.tipo === 'pagar' && x.sub === 'Distribuição de lucro').reduce((a, x) => a + vEf(x), 0);
    return { s, ap, dev, luc, saldo: ap - dev }; });
  const somas = D.obras.map(o => ({ o, t: D.socios.reduce((a, s) => a + (+pctNa(s, o.nome) || 0), 0) })).filter(x => x.t && Math.abs(x.t - 100) > 0.01);
  return `<div class="barra"><span class="esp"></span><span class="acoes"><button type="button" class="bt2" data-a="novoCap" data-t="receber">+ Aporte</button><button type="button" class="bt2" data-a="novoCap" data-t="pagar" data-s="Devolução de capital">↩ Devolver capital</button><button type="button" class="bt2" data-a="novoCap" data-t="pagar" data-s="Distribuição de lucro">💸 Distribuir lucro</button><button type="button" class="bt go" data-a="novoSocio">+ Novo sócio</button></span></div>
    ${somas.length ? `<div class="alerta">A soma das participações não fecha 100%: ${somas.map(x => `<b>${esc(x.o.nome)}</b> ${num(x.t)}%`).join(' • ')}.</div>` : ''}
    <div class="cx"><h2>Sócios</h2>${D.socios.length ? `<table class="t"><thead><tr><th>Sócio</th><th>Obras (participação)</th><th class="n">Aportou</th><th class="n">Capital devolvido</th><th class="n">Lucro recebido</th><th class="n">Capital na empresa</th><th></th></tr></thead><tbody>${lin.map(l => `<tr><td><b>${esc(l.s.nome)}</b></td><td class="sub" style="margin:0">${obrasDoSocio(l.s).map(([n, p]) => `${esc(n)} <b>${num(+p || 0)}%</b>`).join('<br>') || '<i>nenhuma obra</i>'}</td><td class="n">${brl(l.ap)}</td><td class="n">${brl(l.dev)}</td><td class="n">${brl(l.luc)}</td><td class="n"><b>${brl(l.saldo)}</b></td><td class="n"><button type="button" class="pq" data-a="editaSocio" data-id="${l.s.id}">✏️</button> <button type="button" class="pq" data-a="pdfInvestidor" data-id="${l.s.id}">🖨 Relatório</button></td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td></td><td class="n">${brl(lin.reduce((a, l) => a + l.ap, 0))}</td><td class="n">${brl(lin.reduce((a, l) => a + l.dev, 0))}</td><td class="n">${brl(lin.reduce((a, l) => a + l.luc, 0))}</td><td class="n">${brl(lin.reduce((a, l) => a + l.saldo, 0))}</td><td></td></tr></tfoot></table>` : '<p class="vazio">Nenhum sócio. Toque em <b>+ Novo sócio</b>.</p>'}</div>
    <div class="cx"><h2>Por obra</h2>${D.obras.map(o => { const r = resultado(o), pt = partObra(o); return `<h3>${esc(o.nome)} — lucro ${brl(r.lucro)}</h3><table class="t"><thead><tr><th>Sócio</th><th class="n">% na obra</th><th class="n">Aportou na obra</th><th class="n">Parte do lucro</th></tr></thead><tbody>${pt.map(p => `<tr><td>${esc(p.s.nome)}</td><td class="n">${num(Math.round(p.pct * 10) / 10)}%</td><td class="n">${brl(p.aporte)}</td><td class="n">${brl(r.lucro * p.pct / 100)}</td></tr>`).join('')}</tbody></table>
      ${r.lucro > 0 && ehAdmin() ? `<div class="rodF"><button type="button" class="bt2" data-a="distribui" data-id="${o.id}">💸 Programar a distribuição do lucro de ${esc(o.nome)}</button></div>` : ''}`; }).join('') || '<p class="vazio">Nenhuma obra.</p>'}</div>
    <p class="nota">💡 Dinheiro de sócio <b>não é receita</b> e devolução de capital <b>não é custo</b>. Aqui fica a conta de cada sócio: quanto colocou, quanto já voltou e o lucro distribuído.</p>`;
}

// ---------- ⚙️ AUTOMÁTICOS (F8 compras • F9 folha • F10 locações • F11 vendas • F12 parcelas) ----------
const AUTO = {
  locacao: { t: '🏠 Locação mensal', d: 'Container, andaime ou máquina: gera a conta de cada mês. Quando publicar, vem sozinho de Locações.' },
  folha: { t: '👷 Folha da quinzena', d: 'Gera os 2 pagamentos de cada mês (dia 5 e 20). Quando publicar, vem sozinho de Mão de obra.' },
  compra: { t: '🛒 Compra parcelada', d: 'Uma compra em vários boletos (valores podem ser diferentes). Quando publicar, vem sozinho de Compras › Comprados.' },
  venda: { t: '🔑 Venda de unidade', d: 'Gera entrada, parcelas e financiamento do cliente, mais a comissão e o RET de cada recebimento. Quando publicar, vem sozinho de Vendas.' }
};
// gera os lançamentos de um automático
function gerar(k, f) {
  const L = [], base = { origem: { locacao: 'Locações', folha: 'Mão de obra', compra: 'Compras', venda: 'Vendas' }[k], obra: f.obra, conta: f.conta || null, hist: [{ em: new Date().toISOString(), por: eu(), o: 'gerado automaticamente' }] };
  if (k === 'locacao') for (let m = f.de; m <= f.ate; m = somaMes(m, 1)) L.push({ ...base, tipo: 'pagar', descricao: f.nome, valor: f.valor, vencimento: diaDoMes(m, f.dia || 10), categoria: 'Locações', sub: f.sub, pessoa: f.pessoa, forma: 'Boleto' });
  if (k === 'folha') for (let m = f.de; m <= f.ate; m = somaMes(m, 1)) [5, 20].forEach((d, i) => L.push({ ...base, tipo: 'pagar', descricao: `${f.nome} — ${i + 1}ª quinzena`, valor: f.valor, vencimento: diaDoMes(m, d), categoria: 'Mão de obra', sub: 'Folha própria', pessoa: f.pessoa || 'Equipe própria', forma: 'Pix' }));
  if (k === 'compra') f.parcelas.forEach((v, i) => L.push({ ...base, tipo: 'pagar', descricao: `${f.nome}${f.parcelas.length > 1 ? ` (${i + 1}/${f.parcelas.length})` : ''}`, valor: v, vencimento: somaDias(f.venc, i * (f.intervalo || 30)), categoria: 'Material', sub: f.sub, pessoa: f.pessoa, forma: 'Boleto', parcela: f.parcelas.length > 1 ? `${i + 1}/${f.parcelas.length}` : '' }));
  if (k === 'venda') {
    const ent = r2(f.valor * f.entrada / 100), np = +f.nparc || 0, vp = np ? r2(f.valor * f.pparc / 100 / np) : 0, fin = r2(f.valor - ent - vp * np), rec = [];
    rec.push({ descricao: `Entrada / sinal — ${f.unidade}`, sub: 'Entrada / sinal', valor: ent, vencimento: f.data });
    for (let i = 1; i <= np; i++) rec.push({ descricao: `Parcela ${i}/${np} — ${f.unidade}`, sub: 'Parcela', valor: vp, vencimento: somaDias(f.data, 30 * i) });
    if (fin > 0) rec.push({ descricao: `Financiamento (banco) — ${f.unidade}`, sub: 'Financiamento (banco)', valor: fin, vencimento: f.fin });
    rec.forEach(r => { L.push({ ...base, tipo: 'receber', categoria: 'Clientes', pessoa: f.pessoa, forma: 'Transferência', ...r });
      if (f.ret) L.push({ ...base, tipo: 'pagar', categoria: 'Impostos sobre venda', sub: 'RET 4%', descricao: `RET ${num(f.ret)}% — ${r.descricao.split(' — ')[0].toLowerCase()} ${f.unidade}`, valor: r2(r.valor * f.ret / 100), vencimento: diaDoMes(somaMes(r.vencimento.slice(0, 7), 1), 20), pessoa: 'Receita Federal', forma: 'Boleto' }); });
    if (f.comissao) L.push({ ...base, tipo: 'pagar', categoria: 'Comissão de venda', sub: 'Corretor / imobiliária', descricao: `Comissão ${num(f.comissao)}% — ${f.unidade}`, valor: r2(f.valor * f.comissao / 100), vencimento: somaDias(f.data, 5), pessoa: f.corretor || 'Corretor', forma: 'Pix' });
  }
  return L;
}

// ---------- 📑 RELATÓRIOS e BUSCA ----------

// ============================================================ JANELAS (formulários) ============================================================
function janela(html) {
  document.querySelector('.modal')?.remove();
  const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div role="dialog" aria-modal="true">${html}</div>`; document.body.append(m);
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-x]')) m.remove(); });
  setTimeout(() => m.querySelector('input,select')?.focus(), 30); return m;
}
const fecha = () => document.querySelector('.modal')?.remove();
const opts = (l, v) => l.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('');
const cab = t => `<div style="display:flex;justify-content:space-between;align-items:center;margin:0 0 10px"><h2 style="margin:0;font-size:17px">${t}</h2><button type="button" class="pq" data-x aria-label="Fechar">✕</button></div>`;

// lançamento (novo / editar) — F5 categorias e subcategorias • F13 anexos • F16 histórico
// 🔍 Buscar dados do boleto: a linha digitável (47 números) ou o código de barras (44) trazem o banco, o valor e o vencimento
const BANCOS = { '001': 'Banco do Brasil', '104': 'Caixa', '237': 'Bradesco', '341': 'Itaú', '033': 'Santander', '756': 'Sicoob', '748': 'Sicredi', '077': 'Inter', '260': 'Nubank', '336': 'C6 Bank', '212': 'Original', '422': 'Safra', '041': 'Banrisul', '004': 'Banco do Nordeste', '070': 'BRB', '655': 'Votorantim', '208': 'BTG Pactual', '389': 'Mercantil' };
function lerBoleto(txt) {
  let n = String(txt || '').replace(/\D/g, ''); if (![44, 47, 48].includes(n.length)) return null;
  if (n[0] === '8') {   // conta de consumo / imposto (arrecadação)
    if (n.length === 48) n = n.slice(0, 11) + n.slice(12, 23) + n.slice(24, 35) + n.slice(36, 47);
    return { tipo: 'arrecadacao', banco: '', valor: ['6', '8'].includes(n[2]) ? +n.slice(4, 15) / 100 : 0, vencimento: '' };
  }
  const fator = n.length === 47 ? +n.slice(33, 37) : +n.slice(5, 9), valor = (n.length === 47 ? +n.slice(37) : +n.slice(9, 19)) / 100, banco = n.slice(0, 3);
  let venc = '';
  if (fator >= 1000) {   // fator de vencimento: dias desde 07/10/1997; recomeçou em 1000 no dia 22/02/2025 — fica a data mais perto de hoje
    const d1 = new Date(Date.UTC(1997, 9, 7) + fator * 864e5), d2 = new Date(Date.UTC(2025, 1, 22) + (fator - 1000) * 864e5), h = Date.now();
    venc = (Math.abs(d1 - h) < Math.abs(d2 - h) ? d1 : d2).toISOString().slice(0, 10);
  }
  return { tipo: 'bancario', banco: BANCOS[banco] || 'banco ' + banco, valor, vencimento: venc };
}
// Seletor de nome (favorecido, cliente, vendedor): igual ao de categoria; "➕ Novo…" abre um campo para digitar. O valor fica no campo #id.
const selNome = (id, nomes, v, novo) => `<select data-nome="${id}"><option value="">Selecione</option>${nomes.map(n => `<option ${n === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}${v && !nomes.includes(v) ? `<option selected>${esc(v)}</option>` : ''}<option value="__novo">➕ ${novo}</option></select>
  <input id="${id}" value="${esc(v || '')}" hidden placeholder="Digite o nome" style="margin-top:6px">`;
document.addEventListener('change', e => { const sel = e.target.closest?.('select[data-nome]'); if (!sel) return; const i = document.getElementById(sel.dataset.nome);
  if (sel.value === '__novo') { i.hidden = false; i.value = ''; i.focus(); } else { i.hidden = true; i.value = sel.value; } });
// ===== Pagamento ligado a Locações: o mês que fechou (a cada 30 dias da chegada) e o pagamento final (tudo devolvido) =====
function locPendentes() {
  const L = D.loc || { ped: [], lin: [], pag: [] }, hj = hoje(), out = [];
  L.ped.forEach(p => { const lin = L.lin.filter(l => l.pedido_id === p.id); if (!lin.length || p.pago_em) return;
    const f = locFechamento(p, lin, L.pag, hj);
    if (f) out.push({ tipo: 'mes', pedido: p.id, obra: p.obra, fornecedor: p.fornecedor, de: f.de, ate: f.ate, valor: f.valor, rot: `mês ${f.k} (${fmtData(f.de).slice(0, 5)} a ${fmtData(f.ate).slice(0, 5)})` });
    else if (lin.every(l => l.devolvido_em && l.devolvido_em <= hj)) { const ult = lin.map(l => l.devolvido_em).sort().at(-1), pago = L.pag.filter(x => x.pedido_id === p.id).reduce((a, x) => a + +x.valor, 0), v = r2(locCustoAte(p.cobranca, lin, ult) - pago);
      if (v > 0.009) out.push({ tipo: 'final', pedido: p.id, obra: p.obra, fornecedor: p.fornecedor, ate: ult, valor: v, rot: `pagamento final (devolvido em ${fmtData(ult).slice(0, 5)})` }); }
  });
  return out.map(x => ({ ...x, chave: `${x.pedido}|${x.ate}`, lanc: D.lanc.find(l => l.locacao && `${l.locacao.pedido}|${l.locacao.ate}` === `${x.pedido}|${x.ate}`) }));
}
async function syncLocacao(x) {   // pagou no Financeiro 2 → o mês fica pago em Locações (desfez → volta a ficar em aberto)
  const lo = x.locacao; if (!lo) return;
  try {
    if (lo.tipo === 'final') ok(await sb.from('loc_pedidos').update(efetivado(x) ? { pago_em: new Date().toISOString(), pago_por: eu() } : { pago_em: null, pago_por: null }).eq('id', lo.pedido));
    else if (efetivado(x)) ok(await sb.from('loc_pagamentos').upsert({ pedido_id: lo.pedido, ate: lo.ate, valor: vEf(x), pago_por: eu() }, { onConflict: 'pedido_id,ate' }));
    else ok(await sb.from('loc_pagamentos').delete().eq('pedido_id', lo.pedido).eq('ate', lo.ate));
  } catch (e) { toast('Pago no Financeiro, mas não consegui marcar em Locações: ' + msg(e)); }
}
// ===== Recebimento ligado a Vendas e dividido em 3 destinos =====
const PARTES = [['entrada1', 'Entrada 1', 'Entrada / sinal'], ['entrada2', 'Entrada 2', 'Parcela'], ['entrada3', 'Entrada 3', 'Parcela'], ['financiamento', 'Financiamento', 'Financiamento (banco)']];
const totalVenda = v => PARTES.reduce((a, [k]) => a + (+v[k] || 0), 0);
const partesVenda = v => [...PARTES.filter(([k]) => +v[k] > 0).map(([k, t, sub]) => ({ k, t, sub, valor: +v[k] })), { k: 'total', t: 'Total da venda', sub: 'Venda à vista', valor: totalVenda(v) }];
const recDaParte = (vid, k) => D.lanc.filter(x => x.tipo === 'receber' && x.venda?.id === vid && x.venda?.parte === k);
const DESTINOS = [['obra', '🏗 Centro de custo'], ['func', '👷 Provisionamento de funcionários'], ['esc', '🏢 Escritório']];
const rateioPadrao = () => ({ obra: 70, func: 10, esc: 20, ...(cfg().rateio || {}) });
function formLanc(tipo, x, pre = {}) {
  const e = x || {}, pg = tipo === 'pagar', cat = e.categoria || pre.categoria || (tipo === 'receber' ? F.rec : 'Material'), sub = e.sub || pre.sub || '';
  // categoria e subcategoria num campo só (como "Material › Acabamento")
  const subsDe = c => PLANO[tipo][c]?.length ? PLANO[tipo][c] : [''];
  const escolhida = x || pre.categoria || pre.sub ? cat + '|' + (subsDe(cat).includes(sub) ? sub : subsDe(cat)[0]) : '';
  const visiveis = tipo === 'pagar' ? [...CATS_PAGAR, ...(cat && !CATS_PAGAR.includes(cat) && (x || pre.categoria) ? [cat] : [])] : Object.keys(PLANO[tipo]);
  const selCat = `<select id="lCS"><option value="">Selecione</option>${visiveis.map(c => [c]).map(([c]) => `<optgroup label="${esc(c)}">${subsDe(c).map(sb_ => `<option value="${esc(c + '|' + sb_)}" ${c + '|' + sb_ === escolhida ? 'selected' : ''}>${esc(sb_ ? `${c} › ${sb_}` : c)}</option>`).join('')}</optgroup>`).join('')}</select>`;
  const nomes = [...new Set([...(D.forn || []), ...D.lanc.filter(l => l.tipo === tipo).map(l => l.pessoa)].filter(Boolean))].sort();
  const pag = e.pagador ?? pre.pagador ?? 'empresa';
  const vendedores = [...new Set(D.lanc.map(l => l.vendedor).filter(Boolean))].sort();
  const ccv = x ? (e.obra || '') : (pre.obra ?? '__sel');   // centro de custo: obra ou escritório (no recebimento é obrigatório escolher)
  const selCC = `<select id="lO"><option value="__sel" ${ccv === '__sel' ? 'selected' : ''} disabled>Selecione</option><option value="" ${ccv === '' ? 'selected' : ''}>Escritório / geral</option>${D.obras.map(o => `<option ${o.nome === ccv ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select>`;
  const vSel = e.venda?.id ?? pre.venda?.id ?? null, rat = e.rateio?.pct || rateioPadrao();
  const pends = pg ? locPendentes().filter(p => !p.lanc || p.lanc.id === e.id) : [], locSel = e.locacao ? `${e.locacao.pedido}|${e.locacao.ate}` : '';
  const blocoLoc = pg && (pends.length || e.locacao) ? `<div class="l4 vendaBox"><label for="lLoc">🔧 Locação a pagar (vem de Locações)</label><select id="lLoc"><option value="">— não é de locação —</option>${pends.map(p => `<option value="${p.chave}" ${p.chave === locSel ? 'selected' : ''}>${esc(p.fornecedor)} • ${esc(p.obra)} • pedido nº ${p.pedido} • ${p.rot} — ${brl(p.valor)}${p.ate < hoje() ? ' (vencido)' : ''}</option>`).join('')}</select></div>` : '';
  const blocoVenda = !pg && D.vendas?.length ? `<div class="l4 vendaBox"><label for="lUn">🏠 Unidade vendida (vem de Vendas)</label><select id="lUn"><option value="">— não é de venda —</option>${D.vendas.map(v => `<option value="${v.id}" ${v.id === vSel ? 'selected' : ''}>${esc(v.obra)} • ${esc(v.unidade)} — ${esc(v.comprador || 'sem cliente')}${v.corretor ? ' (corretor ' + esc(v.corretor) + ')' : ''} — ${brl(totalVenda(v))}</option>`).join('')}</select>
      <div id="lPartes" class="partes"></div></div>` : '';
  const blocoRateio = !pg ? `<div class="l4 ratBox" id="lRat"><b>Divisão do recebimento</b> <small id="lRatSub"></small>
      <table>${DESTINOS.map(([k, n]) => `<tr><td>${n}<span data-ratn="${k}"></span></td><td class="pc"><input data-rat="${k}" inputmode="decimal" value="${num(+rat[k] || 0)}"> %</td><td class="n" data-ratv="${k}"></td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td class="pc" id="lRatPct"></td><td class="n" id="lRatTot"></td></tr></table><small class="sub">As porcentagens ficam guardadas como padrão para os próximos recebimentos.</small></div>` : '';
  const campos = {
    valor: `<div><label for="lV">Valor *</label><input id="lV" inputmode="decimal" data-rs value="${e.valor ? vrs(e.valor) : ''}" placeholder="R$ 0,00" style="text-align:right;font-weight:700">${pg ? '<a href="#" class="busca" data-a="buscaBol">🔍 Buscar dados</a>' : ''}</div>`,
    desc: `<div class="l2"><label for="lD">Descrição</label><input id="lD" value="${esc(e.descricao || pre.descricao || '')}" placeholder="Digite uma descrição para o ${pg ? 'pagamento' : 'recebimento'}"></div>`,
    bol: `<div class="l4" id="lBolW" ${e.boleto ? '' : 'hidden'}><label for="lBol">Linha digitável do boleto (cole aqui: valor, vencimento e banco vêm sozinhos)</label><input id="lBol" inputmode="numeric" value="${esc(e.boleto || '')}" placeholder="00000.00000 00000.000000 00000.000000 0 00000000000000"><small id="lBolInfo" class="sub"></small></div>`,
    pessoa: `<div><label>${pg ? 'Favorecido' : 'Cliente'}</label>${selNome('lP', nomes, e.pessoa || pre.pessoa || '', pg ? 'Novo favorecido…' : 'Novo cliente…')}</div>`,
    cat: `<div><label for="lCS">${pg ? 'Categoria' : 'Natureza'} *</label>${selCat}</div>`,
    comp: `<div><label for="lCp">Competência *</label><input type="date" id="lCp" value="${e.competencia || pre.competencia || e.vencimento || pre.vencimento || hoje()}"></div>`,
    venc: `<div><label for="lVe">Vencimento *</label><input type="date" id="lVe" value="${e.vencimento || pre.vencimento || hoje()}"></div>`,
    pagador: `<div><label for="lPg" title="Quem paga: a empresa ou um sócio do próprio bolso">Pagador * ⓘ</label><select id="lPg"><option value="empresa">Empresa</option>${D.socios.map(s_ => `<option value="${s_.id}" ${String(s_.id) === String(pag) ? 'selected' : ''}>${esc(s_.nome)}</option>`).join('')}</select></div>`,
    conta: `<div><label for="lCt">Conta *</label>${selConta('lCt', e.conta ?? (D.contas.length === 1 ? D.contas[0].id : F.ultConta), 'Selecione')}</div>`,
    doc: `<div><label for="lNd">Número documento</label><input id="lNd" value="${esc(e.documento || '')}" placeholder="${pg ? 'NF, boleto, recibo…' : 'Contrato, recibo, NF…'}"></div>`,
    forma: `<div><label for="lF">Forma de ${pg ? 'pagamento' : 'recebimento'}</label><select id="lF"><option value="">Selecione</option>${opts(['Boleto', 'Pix', 'Transferência', 'Cartão', 'Dinheiro', 'Cheque', ...(pg ? [] : ['Financiamento bancário'])], e.forma)}</select></div>`,
    resto: `<div class="l2" id="lSocW" ${cat === CAP ? '' : 'hidden'}><label for="lSoc">Sócio</label>${selSocio('lSoc', e.socio ?? pre.socio)}</div>
      ${x ? '' : '<div><label for="lR">Repetir (meses)</label><input id="lR" type="number" min="1" max="36" value="1"></div>'}
      <div class="${x ? 'l4' : 'l3'}"><label for="lOb">Observação</label><input id="lOb" value="${esc(e.obs || '')}"></div>
      <div class="l4"><label>📎 Anexos — ${pg ? 'boleto, nota fiscal, comprovante' : 'contrato, recibo, comprovante'} (foto ou PDF)</label><input type="file" id="lA" accept="image/*,application/pdf" multiple>
        <div class="anx">${(e.anexos || []).map((a, i) => `<span><a href="#" data-a="verAnexo" data-c="${esc(a.caminho)}">📄 ${esc(a.nome)}</a> <a href="#" data-a="tiraAnexo" data-i="${i}" aria-label="Tirar">✕</a></span>`).join('')}</div></div>` };
  const m = janela(`${cab(x ? '✏️ ' + esc(x.descricao) : pg ? '⬆ Novo pagamento' : '⬇ Novo recebimento')}
    ${x && travado(x) ? '<div class="alerta">🔒 Mês fechado: este lançamento não pode ser alterado.</div>' : ''}
    ${pg ? `<div class="form">${blocoLoc}${campos.valor}${campos.desc}<div><label for="lO">Obra</label>${selObra('lO', e.obra ?? pre.obra ?? '')}</div>${campos.bol}
      ${campos.pessoa}${campos.cat}${campos.comp}${campos.venc}
      ${campos.pagador}${campos.conta}${campos.doc}${campos.forma}
      ${campos.resto}</div>`
    : `<div class="form">${blocoVenda}${campos.valor}${campos.desc}${campos.pessoa}
      ${campos.cat}${campos.comp}${campos.venc}<div><label for="lO">Centro de custo *</label>${selCC}</div>
      ${campos.conta}${campos.doc}${campos.forma}<div><label>Vendedor</label>${selNome('lVd', vendedores, e.vendedor || pre.vendedor || '', 'Novo vendedor…')}</div>
      ${campos.resto}${blocoRateio}</div>`}
    ${x?.hist?.length ? `<div class="hist">🕘 ${x.hist.map(h => `${fmtDH(h.em)} • ${esc(h.por)} • ${esc(h.o)}`).join('<br>🕘 ')}</div>` : ''}
    <div class="rodF"><button type="button" class="bt" data-x>Cancelar</button>${!x || !travado(x) ? `<button type="button" class="bt go" data-a="salvaLanc">💾 Salvar</button>` : ''}</div>`);
  m.firstElementChild.style.width = 'min(940px, 100%)';   // lançamento: janela larga, 4 campos por linha
  m.dataset.tipo = tipo; m.dataset.id = x?.id || ''; m._anexos = [...(e.anexos || [])];
  m.querySelector('#lCS').onchange = () => { m.querySelector('#lSocW').hidden = m.querySelector('#lCS').value.split('|')[0] !== CAP; };
  const venc = m.querySelector('#lVe'), comp = m.querySelector('#lCp'); let compMexeu = !!e.competencia;
  comp.addEventListener('input', () => compMexeu = true); venc.addEventListener('input', () => { if (!compMexeu) comp.value = venc.value; });   // competência acompanha o vencimento até você mudar
  if (!pg) ligaVendaRateio(m, e);
  if (e.locacao) m._loc = e.locacao;
  m.querySelector('#lLoc')?.addEventListener('change', () => { const q = s => m.querySelector(s), p = pends.find(x => x.chave === q('#lLoc').value); m._loc = null; if (!p) return;
    m._loc = { tipo: p.tipo, pedido: p.pedido, ate: p.ate };
    q('#lV').value = vrs(p.valor); q('#lVe').value = p.ate; q('#lCp').value = p.ate; q('#lCS').value = 'Locações|Andaimes e equipamentos';
    const sel = q('select[data-nome="lP"]'), i = q('#lP'); if (![...sel.options].some(o => o.value === p.fornecedor)) sel.insertAdjacentHTML('afterbegin', `<option>${esc(p.fornecedor)}</option>`); sel.value = p.fornecedor; i.value = p.fornecedor; i.hidden = true;
    if ([...q('#lO').options].some(o => (o.value || o.textContent) === p.obra)) q('#lO').value = p.obra;
    q('#lD').value = `Locação ${p.fornecedor} — pedido nº ${p.pedido}, ${p.rot}`; });
  const bol = m.querySelector('#lBol');
  if (bol) bol.addEventListener('input', () => { const r = lerBoleto(bol.value), info = m.querySelector('#lBolInfo');
    if (!r) { info.textContent = bol.value.replace(/\D/g, '').length ? `${bol.value.replace(/\D/g, '').length} números — a linha digitável tem 47 (ou 48 nas contas de consumo)` : ''; return; }
    if (r.valor > 0) m.querySelector('#lV').value = vrs(r.valor);
    if (r.vencimento) { venc.value = r.vencimento; if (!compMexeu) comp.value = r.vencimento; }
    if (!m.querySelector('#lF').value) m.querySelector('#lF').value = 'Boleto';
    if (r.banco && !m.querySelector('#lOb').value) m.querySelector('#lOb').value = 'Boleto ' + r.banco;
    info.textContent = `✔ ${r.tipo === 'arrecadacao' ? 'Conta de consumo / imposto' : 'Boleto ' + r.banco}${r.valor > 0 ? ' • ' + brl(r.valor) : ''}${r.vencimento ? ' • vence ' + fmtData(r.vencimento) : ''}`; });
  if (bol?.value) bol.dispatchEvent(new Event('input'));
}
function ligaVendaRateio(m, e) {
  const q = s => m.querySelector(s), setNome = (id, v) => { const sel = q(`select[data-nome="${id}"]`), i = q('#' + id); if (!sel || !v) return;
    if (![...sel.options].some(o => o.value === v)) sel.insertAdjacentHTML('afterbegin', `<option>${esc(v)}</option>`); sel.value = v; i.value = v; i.hidden = true; };
  const calc = () => { const v = lerV(q('#lV').value) || 0, ob = q('#lO')?.value; let soma = 0;
    DESTINOS.forEach(([k]) => { const pc = lerNum(q(`[data-rat="${k}"]`).value) || 0; soma += pc; q(`[data-ratv="${k}"]`).textContent = brl(v * pc / 100); });
    q('[data-ratn="obra"]').textContent = ob && ob !== '__sel' ? ' — ' + ob : ob === '' ? ' — Escritório / geral' : '';
    q('#lRatSub').textContent = `— para onde vai cada parte dos ${brl(v)}`; q('#lRatTot').textContent = brl(v);
    const ok_ = Math.abs(soma - 100) < 0.01; q('#lRatPct').innerHTML = `<b style="color:${ok_ ? '#2f6b2a' : '#b4532a'}">${num(Math.round(soma * 100) / 100)}% ${ok_ ? '✅' : '(tem que dar 100%)'}</b>`;
    q('#lRat').hidden = !(q('#lCS')?.value || '').startsWith('Clientes'); };
  const partes = () => { const un = q('#lUn'), box = q('#lPartes'); if (!un || !box) return; const v = D.vendas.find(x => x.id === +un.value);
    box.innerHTML = v ? `<label>O que está recebendo agora?</label><div>${partesVenda(v).map(pt => { const ja = recDaParte(v.id, pt.k).filter(efetivado).length && e.venda?.parte !== pt.k;
      return `<button type="button" class="pt ${e.venda?.id === v.id && e.venda?.parte === pt.k ? 'on' : ''} ${ja ? 'ja' : ''}" data-pt="${pt.k}"><b>${pt.t}</b> ${brl(pt.valor)}<small>${ja ? '✅ já recebida' : recDaParte(v.id, pt.k).length && e.venda?.parte !== pt.k ? 'já lançada' : 'em aberto'}</small></button>`; }).join('')}</div>` : ''; };
  q('#lUn')?.addEventListener('change', () => { const v = D.vendas.find(x => x.id === +q('#lUn').value); m._venda = null; partes(); if (!v) return calc();
    setNome('lP', v.comprador); setNome('lVd', v.corretor);
    if ([...q('#lO').options].some(o => o.value === v.obra || o.textContent === v.obra)) q('#lO').value = v.obra; calc(); });
  q('#lPartes')?.addEventListener('click', ev => { const b = ev.target.closest('[data-pt]'); if (!b) return; const v = D.vendas.find(x => x.id === +q('#lUn').value), pt = partesVenda(v).find(x => x.k === b.dataset.pt);
    m._venda = { id: v.id, unidade: v.unidade, obra: v.obra, parte: pt.k };
    q('#lPartes').querySelectorAll('.pt').forEach(x => x.classList.toggle('on', x === b));
    q('#lV').value = vrs(pt.valor); q('#lCS').value = 'Clientes|' + pt.sub; if (!q('#lD').value || m._descAuto) { q('#lD').value = `${pt.t} — ${v.unidade}`; m._descAuto = true; } calc(); });
  if (e.venda) m._venda = e.venda;
  m.addEventListener('input', ev => { if (ev.target.matches('#lV,[data-rat]')) calc(); });
  m.addEventListener('change', ev => { if (ev.target.matches('#lO,#lCS')) calc(); });
  partes(); calc();
}
async function salvaLanc(m) {
  const tipo = m.dataset.tipo, id = +m.dataset.id || null, x = id ? D.lanc.find(l => l.id === id) : null, g = s => m.querySelector(s);
  if (g('#lO').value === '__sel') return toast('Escolha o centro de custo (a obra ou Escritório).');
  const [categoria, sub] = (g('#lCS').value || '|').split('|'), pgd = g('#lPg')?.value || 'empresa';
  const d = { tipo, descricao: g('#lD').value.trim(), valor: r2(lerV(g('#lV').value)), vencimento: g('#lVe').value, competencia: g('#lCp').value || g('#lVe').value, obra: g('#lO').value === '__nova' ? '' : g('#lO').value, categoria, sub: sub || '',
    socio: categoria === CAP ? (+g('#lSoc').value || null) : null, pessoa: g('#lP').value.trim(), conta: +g('#lCt').value || null, forma: g('#lF').value, obs: g('#lOb').value.trim(),
    pagador: pgd === 'empresa' ? 'empresa' : +pgd, documento: g('#lNd').value.trim(), boleto: g('#lBol')?.value.replace(/\D/g, '') || '', vendedor: g('#lVd')?.value.trim() || '' };
  if (!(d.valor > 0)) return toast('Coloque o valor.'); if (!categoria) return toast('Escolha a categoria.'); if (!d.vencimento) return toast('Coloque o vencimento.');
  if (!d.conta && D.contas.length) return toast('Escolha a conta.');
  if (!d.descricao) d.descricao = [d.sub || d.categoria, d.pessoa].filter(Boolean).join(' — ');
  if (tipo === 'pagar') d.locacao = m._loc || null;
  if (tipo === 'receber') {
    d.venda = m._venda || null;
    if (categoria === 'Clientes') { const pct = Object.fromEntries(DESTINOS.map(([k]) => [k, lerNum(g(`[data-rat="${k}"]`).value) || 0]));
      if (Math.abs(Object.values(pct).reduce((a, v) => a + v, 0) - 100) > 0.01) return toast('A divisão do recebimento tem que dar 100%.');
      d.rateio = { pct, valores: Object.fromEntries(DESTINOS.map(([k]) => [k, r2(d.valor * pct[k] / 100)])) };
      if (JSON.stringify(pct) !== JSON.stringify(rateioPadrao())) { D.cfg = await TESTE.salvar(ABA, 'cfg', { ...cfg(), rateio: pct }, D.cfg?.id); } }
    else d.rateio = null;
  }   // sem descrição: "Acabamento — GORDIM"
  if (d.categoria === CAP && !d.socio) return toast('Escolha o sócio.');
  if (mesFechado(d.vencimento.slice(0, 7))) return toast(`🔒 ${nomeMes(d.vencimento.slice(0, 7))} está fechado.`);
  F.ultConta = d.conta;
  const arqs = [...g('#lA').files], anexos = [...m._anexos];
  for (const a of arqs) { const ext = (a.name.split('.').pop() || 'jpg').toLowerCase(), c = `fin2/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    ok(await sb.storage.from('dev').upload(c, a, { contentType: a.type || (ext === 'pdf' ? 'application/pdf' : 'image/jpeg') })); anexos.push({ caminho: c, nome: a.name }); }
  d.anexos = anexos;
  if (x) { const mudouV = +x.valor !== d.valor; Object.assign(x, d); if (mudouV && precisaAprov(x)) { x.aprovado_em = null; x.aprovado_por = null; } hist(x, 'alterou'); await salvarLanc(x); toast('Salvo.'); }
  else { const n = Math.max(1, Math.min(36, parseInt(g('#lR')?.value) || 1)), novos = [];
    for (let k = 0; k < n; k++) { const v = new Date(d.vencimento + 'T12:00'); v.setMonth(v.getMonth() + k); novos.push({ ...d, vencimento: v.toISOString().slice(0, 10), parcela: n > 1 ? `${k + 1}/${n}` : '', origem: 'manual', hist: [{ em: new Date().toISOString(), por: eu(), o: 'criou' }] }); }
    D.lanc.push(...await TESTE.salvarVarios(ABA, 'lanc', novos)); toast(n > 1 ? `${n} lançamentos criados.` : precisaAprov(novos[0]) ? 'Lançado. Acima do limite: precisa da aprovação de outro sócio.' : 'Lançado.'); F.mes = d.vencimento.slice(0, 7); }
  fecha(); render();
}
// F1: baixa com a data e o valor reais (juros / multa / desconto) • F12: baixa em lote
// ✓ Pagar / ✓ Receber DIRETO: hoje, valor previsto e a conta do lançamento — com "Desfazer" (e "Outra data/valor…" para abrir a tela completa)
async function baixaDireta(ids) {
  const l = ids.map(id => D.lanc.find(x => x.id === id)).filter(x => x && !efetivado(x)); if (!l.length) return;
  const pend = l.filter(x => !aprovado(x)); if (pend.length) return toast(`${pend.length} ainda ${pend.length === 1 ? 'aguarda' : 'aguardam'} aprovação de outro sócio.`);
  const conta1 = D.contas.length === 1 ? D.contas[0].id : null;
  if (mesFechado(hoje().slice(0, 7)) || l.some(x => !x.conta && !conta1)) return formBaixa(l.map(x => x.id));   // sem conta definida (ou mês fechado): abre a tela para escolher
  const antes = l.map(x => ({ x, conta: x.conta, hist: (x.hist || []).length })), t = l[0].tipo;
  for (const x of l) { x.pago_em = hoje(); x.valor_pago = null; if (!x.conta) x.conta = conta1; hist(x, `${x.tipo === 'pagar' ? 'pagou' : 'recebeu'} em ${fmtData(hoje())}`); await salvarLanc(x); }
  F.sel.clear(); render();
  avisoDesfazer(`✓ ${l.length === 1 ? `"${l[0].descricao}"` : l.length + ' lançamentos'} ${t === 'pagar' ? (l.length === 1 ? 'pago' : 'pagos') : (l.length === 1 ? 'recebido' : 'recebidos')} hoje • ${brl(l.reduce((a, x) => a + +x.valor, 0))}`,
    async outra => { for (const a of antes) { a.x.pago_em = null; a.x.valor_pago = null; a.x.conta = a.conta; a.x.hist = (a.x.hist || []).slice(0, a.hist); await salvarLanc(a.x); }
      render(); if (outra) formBaixa(antes.map(a => a.x.id)); else toast('Desfeito: voltou para em aberto.'); });
}
function avisoDesfazer(txt, desfazer) {
  document.querySelector('.desfz')?.remove(); clearTimeout(avisoDesfazer.t);
  const b = document.createElement('div'); b.className = 'desfz'; b.setAttribute('role', 'status');
  b.innerHTML = `<span>${esc(txt)}</span><button type="button" data-d="1">Outra data/valor…</button><button type="button" data-d="0" class="fz">Desfazer</button>`;
  document.body.append(b);
  b.onclick = async e => { const k = e.target.closest('[data-d]'); if (!k) return; b.remove(); await desfazer(k.dataset.d === '1'); };
  avisoDesfazer.t = setTimeout(() => b.remove(), 10000);
}
function formBaixa(ids) {
  const l = ids.map(id => D.lanc.find(x => x.id === id)).filter(Boolean), um = l.length === 1 ? l[0] : null, t = l[0].tipo;
  const pend = l.filter(x => !aprovado(x)); if (pend.length) return toast(`${pend.length} ainda ${pend.length === 1 ? 'aguarda' : 'aguardam'} aprovação de outro sócio.`);
  const m = janela(`${cab(um ? `✓ ${t === 'pagar' ? 'Pagar' : 'Receber'}: ${esc(um.descricao)}` : `✓ ${t === 'pagar' ? 'Pagar' : 'Receber'} ${l.length} lançamentos`)}
    <p class="sub">${um ? `Previsto: ${brl(um.valor)}, vencimento ${fmtData(um.vencimento)}` : `Total previsto: ${brl(l.reduce((a, x) => a + +x.valor, 0))}`}</p>
    <div class="form"><div class="l2"><label for="bD">Data em que ${t === 'pagar' ? 'pagou' : 'recebeu'}</label><input type="date" id="bD" value="${hoje()}"></div><div class="l2"><label for="bC">Conta</label>${selConta('bC', um?.conta ?? (l.every(x => x.conta === l[0].conta) ? l[0].conta : null), um ? 'Escolha…' : 'A conta de cada lançamento')}</div>
      ${um ? `<div class="l2"><label for="bV">Valor ${t === 'pagar' ? 'pago' : 'recebido'}</label><input id="bV" inputmode="decimal" data-rs value="${vrs(um.valor)}" style="text-align:right;font-weight:700"></div><div class="l2" id="bDif" style="align-self:end;font-size:13px"></div>` : ''}</div>
    <div class="rodF"><button type="button" class="bt" data-x>Cancelar</button><button type="button" class="bt go" data-a="confBaixa">✓ Confirmar</button></div>`);
  m._ids = ids;
  const dif = () => { const d = m.querySelector('#bDif'); if (!d) return; const v = lerV(m.querySelector('#bV').value) - um.valor; d.innerHTML = Math.abs(v) < 0.01 ? '' : v > 0 ? `<b style="color:#b4532a">+ ${brl(v)} de juros/multa</b>` : `<b style="color:#2f7a3f">− ${brl(-v)} de desconto</b>`; };
  m.querySelector('#bV')?.addEventListener('input', dif);
}
async function confBaixa(m) {
  const data = m.querySelector('#bD').value, ct = +m.querySelector('#bC').value || null, um = m._ids.length === 1;
  if (!data) return toast('Coloque a data.'); if (mesFechado(data.slice(0, 7))) return toast(`🔒 ${nomeMes(data.slice(0, 7))} está fechado.`);
  for (const id of m._ids) { const x = D.lanc.find(l => l.id === id); if (!x || efetivado(x)) continue; if (!ct && !x.conta) return toast('Escolha a conta.');
    x.pago_em = data; if (ct) x.conta = ct; x.valor_pago = um ? r2(lerV(m.querySelector('#bV').value)) : null; if (x.valor_pago != null && Math.abs(x.valor_pago - x.valor) < 0.005) x.valor_pago = null;
    hist(x, `${x.tipo === 'pagar' ? 'pagou' : 'recebeu'} em ${fmtData(data)}${x.valor_pago != null ? ' • ' + brl(x.valor_pago) : ''}`); await salvarLanc(x); }
  F.sel.clear(); fecha(); render(); toast('Baixa registrada.');
}
function formConta(c) {
  janela(`${cab(c ? '✏️ Editar conta' : '🏦 Nova conta')}<div class="form"><div class="l2"><label for="cN">Nome</label><input id="cN" value="${esc(c?.nome || '')}" placeholder="Ex.: Itaú — conta da construtora"></div>
    <div class="l2"><label for="cT">Tipo de conta *</label><select id="cT"><option value="">Selecione</option>${Object.entries({ ...TIPO_CONTA, ...(c && TIPO_ANTIGO[c.tipo] ? { [c.tipo]: TIPO_ANTIGO[c.tipo] } : {}) }).map(([k, t]) => `<option value="${k}" ${c && k === (c.tipo || 'corrente') ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="l2"><label for="cB">Banco</label><input id="cB" value="${esc(c?.banco || '')}"></div><div class="l2"><label for="cA">Agência / conta</label><input id="cA" value="${esc(c?.numero || '')}"></div>
    <div class="l2"><label for="cS">Saldo inicial</label><input id="cS" inputmode="decimal" data-rs value="${c ? vrs(c.saldo_inicial) : ''}" placeholder="R$ 0,00"></div><div class="l2"><label for="cDt">Saldo na data</label><input type="date" id="cDt" value="${c?.data_inicial || hoje()}"></div></div>
    <div class="rodF">${c ? `<button type="button" class="bt" data-a="apagaConta" data-id="${c.id}" style="color:#b4532a;margin-right:auto">🗑 Apagar</button>` : ''}<button type="button" class="bt" data-x>Cancelar</button><button type="button" class="bt go" data-a="salvaConta" data-id="${c?.id || ''}">💾 Salvar</button></div>`);
}
function formSocio(s) {
  const ob = s ? Object.fromEntries(obrasDoSocio(s)) : {};
  janela(`${cab(s ? '✏️ Editar sócio' : '👤 Novo sócio')}<div class="form"><div class="l4"><label for="sN">Nome</label><input id="sN" value="${esc(s?.nome || '')}" placeholder="Nome do sócio ou investidor"></div></div>
    <h3 style="margin:14px 0 4px">Em quais obras ele é sócio?</h3><p class="sub" style="margin:0 0 8px">Marque as obras e coloque a participação dele em cada uma.</p>
    <div class="obrasS">${D.obras.map((o, i) => `<label class="oS"><input type="checkbox" data-so="${i}" ${ob[o.nome] != null ? 'checked' : ''}><span>${esc(o.nome)}${o.situacao === 'entregue' ? ' <small>(entregue)</small>' : ''}</span>
        <input data-sp="${i}" inputmode="decimal" value="${ob[o.nome] != null ? num(+ob[o.nome] || 0) : ''}" placeholder="0" ${ob[o.nome] != null ? '' : 'disabled'}><em>%</em></label>`).join('') || '<p class="vazio">Nenhuma obra cadastrada. Cadastre em <a href="obras.html?aba=cadastro">Obras › Cadastro</a>.</p>'}</div>
    <div class="rodF">${s ? `<button type="button" class="bt" data-a="apagaSocio" data-id="${s.id}" style="color:#b4532a;margin-right:auto">🗑 Apagar</button>` : ''}<button type="button" class="bt" data-x>Cancelar</button><button type="button" class="bt go" data-a="salvaSocio" data-id="${s?.id || ''}">💾 Salvar</button></div>`);
}
function formTransf() {
  janela(`${cab('🔁 Transferir entre contas')}<p class="sub">Não é gasto nem receita: só muda o dinheiro de conta.</p><div class="form"><div class="l2"><label for="tDe">De</label>${selConta('tDe', F.conta)}</div><div class="l2"><label for="tPa">Para</label>${selConta('tPa', null)}</div>
    <div class="l2"><label for="tV">Valor</label><input id="tV" inputmode="decimal" data-rs placeholder="R$ 0,00" style="text-align:right;font-weight:700"></div><div class="l2"><label for="tD">Data</label><input type="date" id="tD" value="${hoje()}"></div><div class="l4"><label for="tO">Descrição</label><input id="tO" value="Transferência entre contas"></div></div>
    <div class="rodF"><button type="button" class="bt" data-x>Cancelar</button><button type="button" class="bt go" data-a="salvaTransf">🔁 Transferir</button></div>`);
}
function formFonte(k) {
  const mesI = hoje().slice(0, 7), c = selConta('fCt', D.contas[0]?.id), ob = selObra('fO', D.obras[0]?.nome || '', 'Escritório / geral', false);
  const campos = {
    locacao: `<div class="l2"><label for="fN">Descrição</label><input id="fN" value="Aluguel de 2 containers"></div><div class="l2"><label for="fO">Obra</label>${ob}</div><div class="l2"><label for="fS">Tipo</label><select id="fS">${opts(PLANO.pagar['Locações e containers'])}</select></div><div class="l2"><label for="fP">Fornecedor</label><input id="fP"></div>
      <div><label for="fV">Valor por mês</label><input id="fV" inputmode="decimal" data-rs placeholder="R$ 0,00"></div><div><label for="fDia">Dia do vencimento</label><input id="fDia" type="number" min="1" max="31" value="10"></div><div><label for="fDe">De (mês)</label><input type="month" id="fDe" value="${mesI}"></div><div><label for="fAte">Até (mês)</label><input type="month" id="fAte" value="${somaMes(mesI, 11)}"></div>`,
    folha: `<div class="l2"><label for="fN">Descrição</label><input id="fN" value="Folha"></div><div class="l2"><label for="fO">Obra</label>${ob}</div><div class="l2"><label for="fV">Valor por quinzena</label><input id="fV" inputmode="decimal" data-rs placeholder="R$ 0,00"></div><div></div><div></div><div><label for="fDe">De (mês)</label><input type="month" id="fDe" value="${mesI}"></div><div><label for="fAte">Até (mês)</label><input type="month" id="fAte" value="${somaMes(mesI, 11)}"></div>`,
    compra: `<div class="l2"><label for="fN">Descrição</label><input id="fN" placeholder="Ex.: Esquadrias de alumínio"></div><div class="l2"><label for="fP">Fornecedor</label><input id="fP"></div><div class="l2"><label for="fO">Obra</label>${ob}</div><div class="l2"><label for="fS">Tipo de material</label><select id="fS">${opts(PLANO.pagar.Material)}</select></div>
      <div><label for="fV">Total da compra</label><input id="fV" inputmode="decimal" data-rs placeholder="R$ 0,00"></div><div><label for="fNp">Parcelas</label><input id="fNp" type="number" min="1" max="24" value="3"></div><div><label for="fVe">1º vencimento</label><input type="date" id="fVe" value="${somaDias(hoje(), 30)}"></div><div><label for="fInt">A cada (dias)</label><input id="fInt" type="number" min="1" value="30"></div>
      <div class="l4"><label for="fPar">Valor de cada parcela (separe por ;) — pode mudar</label><input id="fPar" placeholder="preenche sozinho ao colocar o total"></div>`,
    venda: `<div class="l2"><label for="fO">Obra</label>${ob}</div><div><label for="fU">Unidade</label><input id="fU" placeholder="Ex.: Bloco 1 apto 101"></div><div><label for="fV">Valor da venda</label><input id="fV" inputmode="decimal" data-rs placeholder="R$ 0,00"></div>
      <div class="l2"><label for="fP">Cliente</label><input id="fP"></div><div><label for="fDv">Data da venda</label><input type="date" id="fDv" value="${hoje()}"></div><div><label for="fEn">Entrada (%)</label><input id="fEn" inputmode="decimal" value="10"></div>
      <div><label for="fNp">Parcelas mensais</label><input id="fNp" type="number" min="0" value="0"></div><div><label for="fPp">% em parcelas</label><input id="fPp" inputmode="decimal" value="0"></div><div class="l2"><label for="fFi">Financiamento (data prevista)</label><input type="date" id="fFi" value="${somaDias(hoje(), 180)}"></div>
      <div><label for="fCo">Comissão (%)</label><input id="fCo" inputmode="decimal" value="5"></div><div><label for="fCr">Corretor</label><input id="fCr"></div><div><label for="fRet">RET (%)</label><input id="fRet" inputmode="decimal" value="4"></div><div></div>` };
  const m = janela(`${cab(AUTO[k].t)}<p class="sub">${AUTO[k].d}</p><div class="form">${campos[k]}<div class="l2"><label for="fCt">Conta</label>${c}</div></div>
    <div class="rodF"><button type="button" class="bt" data-x>Cancelar</button><button type="button" class="bt go" data-a="salvaFonte" data-k="${k}">⚙️ Gerar lançamentos</button></div>`);
  if (k === 'compra') { const pr = () => { const t = lerV(m.querySelector('#fV').value), n = Math.max(1, parseInt(m.querySelector('#fNp').value) || 1); if (t > 0) { const v = r2(t / n); m.querySelector('#fPar').value = Array.from({ length: n }, (_, i) => vf(i < n - 1 ? v : r2(t - v * (n - 1)))).join('; '); } };
    m.querySelector('#fV').addEventListener('input', pr); m.querySelector('#fNp').addEventListener('input', pr); }
}
async function salvaFonte(m, k) {
  const g = s => m.querySelector(s)?.value ?? '', f = { k, nome: g('#fN').trim() || (k === 'venda' ? `Venda ${g('#fU')}` : ''), obra: g('#fO'), conta: +g('#fCt') || null, pessoa: g('#fP').trim(), sub: g('#fS'), valor: r2(lerV(g('#fV'))) };
  if (!(f.valor > 0)) return toast('Coloque o valor.');
  if (k === 'locacao' || k === 'folha') { Object.assign(f, { de: g('#fDe'), ate: g('#fAte'), dia: +g('#fDia') || 10 }); if (!f.de || !f.ate || f.ate < f.de) return toast('Confira os meses.'); }
  if (k === 'compra') { f.parcelas = g('#fPar').split(';').map(v => r2(lerV(v))).filter(v => v > 0); f.venc = g('#fVe'); f.intervalo = +g('#fInt') || 30;
    if (!f.parcelas.length) return toast('Coloque as parcelas.'); if (Math.abs(f.parcelas.reduce((a, v) => a + v, 0) - f.valor) > 0.05) return toast(`As parcelas somam ${brl(f.parcelas.reduce((a, v) => a + v, 0))}, diferente do total.`); }
  if (k === 'venda') { Object.assign(f, { unidade: g('#fU').trim(), data: g('#fDv'), entrada: lerV(g('#fEn')) || 0, nparc: +g('#fNp') || 0, pparc: lerV(g('#fPp')) || 0, fin: g('#fFi'), comissao: lerV(g('#fCo')) || 0, corretor: g('#fCr').trim(), ret: lerV(g('#fRet')) || 0 });
    if (!f.unidade) return toast('Coloque a unidade.'); if (f.entrada + f.pparc > 100) return toast('Entrada + parcelas passam de 100%.'); }
  const fo = await TESTE.salvar(ABA, 'fontes', f); D.fontes.push(fo);
  const L = gerar(k, f).map(x => ({ ...x, fonte: fo.id })); D.lanc.push(...await TESTE.salvarVarios(ABA, 'lanc', L));
  fecha(); render(); toast(`${L.length} lançamentos gerados.`);
}

// ============================================================ PDFs e Excel ============================================================
async function pdfBase(titulo, sub) {
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' });
  try { doc.addImage(await logoPdf(), 'JPEG', 14, 10, 34, 21); } catch (e) {}
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(titulo, 54, 17); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text(sub, 54, 23, { maxWidth: 142 });
  return doc;
}
const tbl = (doc, y, head, body, foot, extra = {}) => doc.autoTable({ startY: y, margin: { left: 14, right: 14, bottom: 16 }, styles: { fontSize: 8.5, cellPadding: 1.6 }, headStyles: { fillColor: [95, 111, 85] }, footStyles: { fillColor: [239, 232, 220], textColor: 20, fontStyle: 'bold' }, head: [head], body, foot: foot ? [foot] : undefined, showFoot: 'lastPage', ...extra });
const R = v => ({ content: brl(v), styles: { halign: 'right' } });
function fimPdf(doc, txt, nome) { const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110); doc.text('TMC Engenharia • ' + txt + ' • AMBIENTE DE TESTE', 14, 290); doc.text(`Página ${i} de ${n}`, 196, 290, { align: 'right' }); } doc.save(nomeArquivo(...nome)); }
async function pdfExtrato(cid, de, ate) {
  const c = D.contas.find(x => x.id === cid); if (!c) return toast('Escolha a conta.');
  const l = D.lanc.filter(x => efetivado(x) && dtEf(x) >= de && dtEf(x) <= ate && movConta(x, cid) !== 0).sort((a, b) => dtEf(a).localeCompare(dtEf(b)));
  let s = saldoConta(c, somaDias(de, -1)); const s0 = s;
  const doc = await pdfBase('EXTRATO DA CONTA', `${c.nome} (${nomeTipo(c.tipo)}) • ${fmtData(de)} a ${fmtData(ate)}`);
  tbl(doc, 36, ['Data', 'Descrição', 'Obra / categoria', { content: 'Valor', styles: { halign: 'right' } }, { content: 'Saldo', styles: { halign: 'right' } }],
    [['', 'Saldo anterior', '', '', R(s0)], ...l.map(x => { const v = movConta(x, cid); s += v; return [fmtData(dtEf(x)), x.descricao + (x.conferido ? ' (conferido)' : ''), x.tipo === 'transf' ? 'Transferência' : `${x.obra || 'Escritório'} • ${x.categoria}`, R(v), R(s)]; })], ['', 'Saldo final', '', '', R(s)]);
  fimPdf(doc, 'Extrato ' + c.nome, ['extrato', c.nome, de, ate]);
}
async function pdfFornec(de, ate) {
  const l = D.lanc.filter(x => x.tipo === 'pagar' && !cap(x) && efetivado(x) && dtEf(x) >= de && dtEf(x) <= ate), g = {};
  l.forEach(x => { const k = x.pessoa || '(sem fornecedor)'; (g[k] ??= []).push(x); });
  const doc = await pdfBase('PAGAMENTOS POR FORNECEDOR', `${fmtData(de)} a ${fmtData(ate)} • ${l.length} pagamentos • ${brl(l.reduce((a, x) => a + vEf(x), 0))}`), body = [];
  Object.entries(g).sort((a, b) => b[1].reduce((s, x) => s + vEf(x), 0) - a[1].reduce((s, x) => s + vEf(x), 0)).forEach(([f, xs]) => {
    body.push([{ content: `${f} — ${xs.length} pagamentos`, colSpan: 3, styles: { fontStyle: 'bold', fillColor: [239, 232, 220] } }, { ...R(xs.reduce((a, x) => a + vEf(x), 0)), styles: { halign: 'right', fontStyle: 'bold', fillColor: [239, 232, 220] } }]);
    xs.forEach(x => body.push([fmtData(dtEf(x)), x.descricao, `${x.obra || 'Escritório'} • ${x.categoria}`, R(vEf(x))])); });
  tbl(doc, 36, ['Data', 'Descrição', 'Obra / categoria', { content: 'Valor', styles: { halign: 'right' } }], body, ['', 'Total', '', R(l.reduce((a, x) => a + vEf(x), 0))]);
  fimPdf(doc, 'Pagamentos por fornecedor', ['pagamentos_fornecedor', de, ate]);
}
// 📄 Relatórios de Pagamentos / Recebimentos: exatamente o que está na tela (mês ou período, obra, situação, busca)
async function pdfLista(agrupado) {
  const t = F.aba, nome = t === 'pagar' ? 'Pagamentos' : 'Recebimentos', fe = t === 'pagar' ? 'Pago' : 'Recebido';
  const l = filtrados().sort((a, b) => a.vencimento.localeCompare(b.vencimento)); if (!l.length) return toast('Nada na lista para o relatório.');
  const val = x => efetivado(x) ? vEf(x) : +x.valor, soma = a => a.reduce((v, x) => v + val(x), 0);
  const sit = x => efetivado(x) ? `${fe} ${fmtData(dtEf(x))}` : x.vencimento < hoje() ? (t === 'pagar' ? 'Vencido' : 'Atrasado') : 'Em aberto';
  const per = F.de || F.ate ? `${F.de ? fmtData(F.de) : '…'} a ${F.ate ? fmtData(F.ate) : '…'}` : nomeMes(F.mes);
  const filtro = [per, F.obra || 'todas as obras', { abertos: 'só em aberto', efetivados: t === 'pagar' ? 'só pagos' : 'só recebidos', todos: 'todos' }[F.sit], F.busca ? `busca "${F.busca}"` : '',
    t === 'receber' ? ({ Clientes: 'clientes', [CAP]: 'investidores / sócios', Financeiro: 'rendimentos' })[F.rec] : ''].filter(Boolean).join(' • ');
  const ef = l.filter(efetivado), ab = l.filter(x => !efetivado(x));
  const doc = await pdfBase(`${nome.toUpperCase()}${agrupado ? ' AGRUPADOS POR CATEGORIA' : ''}`, `${filtro}\n${l.length} lançamentos • ${fe.toLowerCase()}s ${brl(soma(ef))} • em aberto ${brl(soma(ab))} • total ${brl(soma(l))}`);
  const H = ['Vencimento', 'Descrição', t === 'pagar' ? 'Fornecedor' : 'Cliente / pessoa', 'Obra', ...(agrupado ? [] : ['Categoria']), 'Situação', { content: 'Valor', styles: { halign: 'right' } }];
  const lin = x => [fmtData(x.vencimento), x.descricao, x.pessoa || '', x.obra || 'Escritório', ...(agrupado ? [] : [x.sub ? `${x.categoria} › ${x.sub}` : x.categoria]), sit(x), R(val(x))];
  let body;
  if (!agrupado) body = l.map(lin);
  else { const g = {}; l.forEach(x => (g[x.sub ? `${x.categoria} › ${x.sub}` : x.categoria || '(sem categoria)'] ??= []).push(x)); body = [];
    Object.entries(g).sort((a, b) => soma(b[1]) - soma(a[1])).forEach(([c, xs]) => {
      const fundo = { fontStyle: 'bold', fillColor: [239, 232, 220] };
      body.push([{ content: `${c} — ${xs.length} ${xs.length === 1 ? 'lançamento' : 'lançamentos'}${xs.some(efetivado) && xs.some(x => !efetivado(x)) ? ` (${fe.toLowerCase()} ${brl(soma(xs.filter(efetivado)))} • em aberto ${brl(soma(xs.filter(x => !efetivado(x))))})` : ''}`, colSpan: H.length - 1, styles: fundo }, { content: brl(soma(xs)), styles: { ...fundo, halign: 'right' } }]);
      xs.forEach(x => body.push(lin(x))); }); }
  const pe = Array(H.length - 2).fill(''); pe[1] = 'Total';
  tbl(doc, 40, H, body, [...pe, '', R(soma(l))], { styles: { fontSize: 8, cellPadding: 1.4 }, columnStyles: { 0: { cellWidth: 19 }, [H.length - 2]: { cellWidth: 21 }, [H.length - 1]: { cellWidth: 27, halign: 'right' } } });
  fimPdf(doc, nome + (agrupado ? ' agrupados' : ''), [nome.toLowerCase() + (agrupado ? '_agrupados' : ''), F.de || F.mes, F.ate || '']);
}
async function pdfApagar(dias) {
  const ate = somaDias(hoje(), dias), l = D.lanc.filter(x => x.tipo === 'pagar' && !efetivado(x) && x.vencimento <= ate).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const doc = await pdfBase('CONTAS A PAGAR', `Até ${fmtData(ate)} (próximos ${dias} dias, incluindo vencidas) • ${l.length} contas • saldo nas contas hoje ${brl(saldoTotal())}`);
  tbl(doc, 36, ['Vencimento', 'Descrição', 'Fornecedor', 'Obra', 'Conta', { content: 'Valor', styles: { halign: 'right' } }],
    l.map(x => [fmtData(x.vencimento) + (x.vencimento < hoje() ? ' (vencida)' : ''), x.descricao + (!aprovado(x) ? ' • aguarda aprovação' : ''), x.pessoa || '', x.obra || 'Escritório', nomeConta(x.conta), R(x.valor)]), ['', 'Total', '', '', '', R(l.reduce((a, x) => a + +x.valor, 0))]);
  fimPdf(doc, 'Contas a pagar', ['contas_a_pagar', hoje()]);
}
async function pdfResultado(o) {
  const r = resultado(o), doc = await pdfBase('RESULTADO DA OBRA', `${o.nome} • ${o.blocos || '?'} blocos • ${o.inicio ? fmtData(o.inicio) : ''} a ${o.entrega ? fmtData(o.entrega) : ''} • gerado em ${new Date().toLocaleDateString('pt-BR')}`);
  tbl(doc, 36, ['Resultado', { content: 'Valor', styles: { halign: 'right' } }], [['Vendas (recebido + a receber)', R(r.recV + r.aRec)], ...(r.outras ? [['Outras receitas', R(r.outras)]] : []), ['(-) Custos da obra', R(-r.custoObra)], ['(-) Custos de venda (comissão e impostos)', R(-r.custoVenda)], ['(-) Administrativo rateado', R(-r.adm)]],
    [`(=) Lucro • margem ${num(Math.round(r.margem * 10) / 10)}% • retorno sobre o capital ${num(Math.round(r.retorno * 10) / 10)}%`, R(r.lucro)], { columnStyles: { 1: { cellWidth: 40 } } });
  tbl(doc, doc.lastAutoTable.finalY + 6, ['Categoria', { content: 'Previsto', styles: { halign: 'right' } }, { content: 'Realizado', styles: { halign: 'right' } }, { content: '%', styles: { halign: 'right' } }],
    CATS_ORC.map(c => { const p = +r.orc[c] || 0, re = (r.porCat[c] ? r.porCat[c].pago + r.porCat[c].aberto : 0) + (c === 'Administrativo' ? r.adm : 0); return [c, R(p), R(re), { content: p ? Math.round(re / p * 100) + '%' : re ? 'não orçado' : '—', styles: { halign: 'right' } }]; }), ['Total', R(r.orcTotal), R(r.custoObra + r.custoVenda + r.adm), { content: r.orcTotal ? Math.round((r.custoObra + r.custoVenda + r.adm) / r.orcTotal * 100) + '%' : '—', styles: { halign: 'right' } }]);
  tbl(doc, doc.lastAutoTable.finalY + 6, ['Sócio', { content: '% na obra', styles: { halign: 'right' } }, { content: 'Aportou', styles: { halign: 'right' } }, { content: 'Parte do lucro', styles: { halign: 'right' } }],
    partObra(o).map(p => [p.s.nome, { content: num(Math.round(p.pct * 10) / 10) + '%', styles: { halign: 'right' } }, R(p.aporte), R(r.lucro * p.pct / 100)]));
  fimPdf(doc, 'Resultado ' + o.nome, ['resultado', o.nome]);
}
async function pdfInvestidor(s) {
  const l = D.lanc.filter(x => x.socio === s.id && cap(x) && efetivado(x)).sort((a, b) => dtEf(a).localeCompare(dtEf(b)));
  const doc = await pdfBase('RELATÓRIO DO SÓCIO / INVESTIDOR', `${s.nome} • ${obrasDoSocio(s).map(([n, p]) => `${n} ${num(+p || 0)}%`).join(', ') || 'sem obra'} • gerado em ${new Date().toLocaleDateString('pt-BR')}`);
  tbl(doc, 36, ['Data', 'Movimento', 'Obra', { content: 'Valor', styles: { halign: 'right' } }], l.map(x => [fmtData(dtEf(x)), x.tipo === 'receber' ? `Aporte (${x.sub})` : x.sub, x.obra || 'Empresa', R((x.tipo === 'receber' ? 1 : -1) * vEf(x))]),
    ['', 'Capital na empresa (aportes - devoluções - lucros pagos)', '', R(l.reduce((a, x) => a + (x.tipo === 'receber' ? 1 : -1) * vEf(x), 0))]);
  tbl(doc, doc.lastAutoTable.finalY + 6, ['Obra', { content: '% na obra', styles: { halign: 'right' } }, { content: 'Lucro da obra', styles: { halign: 'right' } }, { content: 'Parte do sócio', styles: { halign: 'right' } }],
    D.obras.filter(o => partObra(o).some(x => x.s.id === s.id)).map(o => { const r = resultado(o), p = partObra(o).find(x => x.s.id === s.id); return [o.nome, { content: num(Math.round((p?.pct || 0) * 10) / 10) + '%', styles: { halign: 'right' } }, R(r.lucro), R(r.lucro * (p?.pct || 0) / 100)]; }));
  fimPdf(doc, 'Relatório de ' + s.nome, ['relatorio_socio', s.nome]);
}
async function excel(l) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const rows = l.map(x => ({ Tipo: x.tipo === 'pagar' ? 'Pagamento' : x.tipo === 'receber' ? 'Recebimento' : 'Transferência', Vencimento: x.vencimento, 'Data efetiva': dtEf(x) || '', Descrição: x.descricao, Obra: x.obra || 'Escritório', Categoria: x.categoria || '', Subcategoria: x.sub || '', 'Fornecedor/cliente': x.pessoa || '', Sócio: nomeSocio(x.socio), Conta: nomeConta(x.conta), Previsto: +x.valor, Efetivo: efetivado(x) ? vEf(x) : '', Situação: efetivado(x) ? 'efetivado' : 'em aberto' }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Lançamentos'); XLSX.writeFile(wb, 'financeiro2_' + hoje() + '.xlsx');
}

// ============================================================ EVENTOS ============================================================
// Obras = as de Obras › Cadastro (crono_obras do Sistema 2). O que é só do financeiro (orçamento por categoria e andamento) fica em "obras_fin".
const obraDe = (c, x = {}) => ({ id: c.nome, nome: c.nome, endereco: c.endereco || '', blocos: c.blocos || 0, inicio: (c.criado_em || '').slice(0, 10) || hoje(),
  entrega: c.finalizada_em ? c.finalizada_em.slice(0, 10) : null, situacao: c.finalizada_em ? 'entregue' : 'andamento', orcamento: normOrc(x.orcamento), fisico: x.fisico || {}, _fin: x.id || null });
async function salvaFin(o) { const r = await TESTE.salvar(ABA, 'obras_fin', { obra: o.nome, orcamento: o.orcamento || {}, fisico: o.fisico || {} }, o._fin || undefined); o._fin = r.id; }
document.addEventListener('click', e => { document.querySelectorAll('details.rel[open]').forEach(d => { if (!d.contains(e.target)) d.removeAttribute('open'); }); });   // fecha o menu de relatórios ao clicar fora
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-a],[data-aba]'); if (!b) return; const d = b.dataset, a = d.a, m = b.closest('.modal'), id = +d.id;
  if (d.aba) { F.aba = d.aba; memF2.gravar('aba', F.aba); F.sel.clear(); return render(); }
  if (b.tagName === 'A' || b.tagName === 'SPAN') e.preventDefault();
  try {
    if (a === 'mes') { F.mes = somaMes(F.mes, +d.k); F.sel.clear(); return render(); }
    if (a === 'sit') { F.sit = d.k; return render(); } if (a === 'rec') { F.rec = d.c; F.sel.clear(); return render(); }
    if (a === 'limpaPer') { F.de = F.ate = ''; return render(); } if (a === 'limpaSel') { F.sel.clear(); return render(); }
    if (a === 'todosSel') { const on = b.checked; filtrados().filter(x => !efetivado(x)).forEach(x => on ? F.sel.add(x.id) : F.sel.delete(x.id)); return render(); }
    if (a === 'novo') return formLanc(F.aba);
    if (a === 'edita') { const x = D.lanc.find(l => l.id === id); return x.tipo === 'transf' ? toast('Transferência: apague e faça de novo.') : formLanc(x.tipo, x); }
    if (a === 'duplica') { const x = D.lanc.find(l => l.id === id); return formLanc(x.tipo, null, { ...x, descricao: x.descricao + ' (cópia)', vencimento: x.vencimento }); }
    if (a === 'salvaLanc') return await salvaLanc(m);
    if (a === 'baixa') return await baixaDireta([id]); if (a === 'baixaLote') return await baixaDireta([...F.sel]); if (a === 'confBaixa') return await confBaixa(m);
    if (a === 'estorna') { const x = D.lanc.find(l => l.id === id); if (!await confirmar(`Voltar "${x.descricao}" para em aberto?`)) return; x.pago_em = null; x.valor_pago = null; x.conferido = false; hist(x, 'estornou'); await salvarLanc(x); return render(); }
    if (a === 'aprova') { const x = D.lanc.find(l => l.id === id); x.aprovado_em = new Date().toISOString(); x.aprovado_por = eu(); hist(x, 'aprovou'); await salvarLanc(x); toast('Aprovado.'); return render(); }
    if (a === 'apaga') { const x = D.lanc.find(l => l.id === id); if (!await confirmar(`Apagar "${x.descricao}" (${brl(x.valor)})?`)) return; await TESTE.apagar(x.id); D.lanc = D.lanc.filter(l => l !== x); return render(); }
    if (a === 'verAnexo') { const r = ok(await sb.storage.from('dev').createSignedUrl(d.c, 600)); return window.open(r.signedUrl, '_blank'); }
    if (a === 'tiraAnexo') { m._anexos.splice(+d.i, 1); b.closest('span').remove(); return; }
    // contas
    if (a === 'conta') { if (e.target.closest('[data-a="editaConta"]')) return; F.conta = id; F.conc = null; return render(); }
    if (a === 'editaConta') { e.stopPropagation(); return formConta(D.contas.find(c => c.id === id)); }
    if (a === 'novaConta') return formConta(null);
    if (a === 'salvaConta') { const g = s => m.querySelector(s).value, c = { nome: g('#cN').trim(), tipo: g('#cT'), banco: g('#cB').trim(), numero: g('#cA').trim(), saldo_inicial: r2(lerV(g('#cS')) || 0), data_inicial: g('#cDt') || hoje() };
      if (!c.nome) return toast('Coloque o nome.'); if (!c.tipo) return toast('Escolha o tipo de conta.'); const ex = D.contas.find(x => x.id === id);
      if (ex) Object.assign(ex, await TESTE.salvar(ABA, 'contas', { ...ex, ...c }, ex.id)); else { const n = await TESTE.salvar(ABA, 'contas', c); D.contas.push(n); F.conta = n.id; } fecha(); return render(); }
    if (a === 'apagaConta') { const c = D.contas.find(x => x.id === id), n = D.lanc.filter(x => x.conta === id || x.conta_dest === id).length; if (n) return toast(`${n} lançamentos usam esta conta. Mude-os antes.`);
      if (!await confirmar(`Apagar a conta "${c.nome}"?`)) return; await TESTE.apagar(id); D.contas = D.contas.filter(x => x !== c); fecha(); return render(); }
    if (a === 'transf') return formTransf();
    if (a === 'salvaTransf') { const g = s => m.querySelector(s).value, t = { tipo: 'transf', conta: +g('#tDe'), conta_dest: +g('#tPa'), valor: r2(lerV(g('#tV'))), vencimento: g('#tD'), pago_em: g('#tD'), descricao: g('#tO').trim() || 'Transferência', categoria: 'Transferência', origem: 'manual' };
      if (!t.conta || !t.conta_dest || t.conta === t.conta_dest) return toast('Escolha duas contas diferentes.'); if (!(t.valor > 0)) return toast('Coloque o valor.'); if (mesFechado(t.vencimento.slice(0, 7))) return toast('🔒 Mês fechado.');
      await novoLanc(t); fecha(); render(); return toast('Transferência feita.'); }
    if (a === 'pdfExtrato') return await pdfExtrato(F.conta, F.mes + '-01', diaDoMes(F.mes, 31));
    if (a === 'fechaConc') { F.conc = null; return render(); }
    if (a === 'marcaConc') { for (const r of F.conc.res.filter(r => r.lanc)) { r.lanc.conferido = true; hist(r.lanc, 'conferido com o extrato'); await salvarLanc(r.lanc); } toast('Marcados como conferidos.'); F.conc = null; return render(); }
    if (a === 'criaDoExt') { const r = F.conc.res[+d.i]; return formLanc(r.valor < 0 ? 'pagar' : 'receber', null, { descricao: r.desc, vencimento: r.data, categoria: r.valor < 0 ? 'Administrativo' : 'Financeiro', sub: r.valor < 0 ? 'Juros e tarifas bancárias' : 'Outras receitas' }) || setTimeout(() => { const mm = document.querySelector('.modal'); mm.querySelector('#lV').value = vrs(Math.abs(r.valor)); mm.querySelector('#lCt').value = F.conta; }, 40); }
    // obras
    if (a === 'verObra') { F.aba = 'obras'; F.obraSel = d.id; return render(); }
    if (a === 'salvaOrc') { const o = D.obras.find(x => x.id === F.obraSel); o.orcamento = {}; document.querySelectorAll('[data-orc]').forEach(i => { const v = lerV(i.value); if (v > 0) o.orcamento[i.dataset.orc] = r2(v); }); await salvaFin(o); toast('Orçamento salvo.'); return render(); }
    if (a === 'salvaFis') { const o = D.obras.find(x => x.id === F.obraSel); o.fisico = {}; document.querySelectorAll('[data-fis]').forEach(i => { const v = lerV(i.value); if (!isNaN(v)) o.fisico[i.dataset.fis] = Math.max(0, Math.min(100, v)); }); await salvaFin(o); toast('Andamento salvo.'); return render(); }
    if (a === 'buscaBol') { e.preventDefault(); const w = m.querySelector('#lBolW'); w.hidden = false; return w.querySelector('input').focus(); }
    if (['relForn', 'relApagar', 'relExcel'].includes(a)) { b.closest('details')?.removeAttribute('open');
      if (a === 'relApagar') return await pdfApagar(+d.d);
      if (a === 'relExcel') { const l = filtrados(); return l.length ? await excel(l) : toast('Nada na lista.'); }
      return await pdfFornec(F.de || (F.ate ? '0000-01-01' : F.mes + '-01'), F.ate || (F.de ? '9999-12-31' : diaDoMes(F.mes, 31))); }
    if (a === 'relLista' || a === 'relGrupo') { b.closest('details')?.removeAttribute('open'); return await pdfLista(a === 'relGrupo'); }
    if (a === 'pdfResultado') return await pdfResultado(D.obras.find(o => o.id === F.obraSel));
    // sócios
    if (a === 'novoSocio') return formSocio(null); if (a === 'editaSocio') return formSocio(D.socios.find(s => s.id === id));
    if (a === 'salvaSocio') { const obras = {}; m.querySelectorAll('[data-so]:checked').forEach(c => { obras[D.obras[+c.dataset.so].nome] = lerV(m.querySelector(`[data-sp="${c.dataset.so}"]`).value) || 0; });
      const s = { nome: m.querySelector('#sN').value.trim(), obras, participacao: 0 }; if (!s.nome) return toast('Coloque o nome.');
      if (D.obras.length && !Object.keys(obras).length) return toast('Marque pelo menos uma obra.');
      if (Object.values(obras).some(v => !(v > 0) || v > 100)) return toast('Coloque a participação (%) de cada obra marcada.');
      const ex = D.socios.find(x => x.id === id);
      if (ex) Object.assign(ex, await TESTE.salvar(ABA, 'socios', { ...ex, ...s }, ex.id)); else D.socios.push(await TESTE.salvar(ABA, 'socios', s)); fecha(); return render(); }
    if (a === 'apagaSocio') { if (D.lanc.some(x => x.socio === id)) return toast('Este sócio tem lançamentos.'); await TESTE.apagar(id); D.socios = D.socios.filter(x => x.id !== id); fecha(); return render(); }
    if (a === 'novoCap') return formLanc(d.t, null, { categoria: CAP, sub: d.s || 'Aporte de capital', descricao: d.t === 'receber' ? 'Aporte de capital' : d.s });
    if (a === 'pdfInvestidor') return await pdfInvestidor(D.socios.find(s => s.id === id));
    if (a === 'distribui') { const o = D.obras.find(x => x.id === id), r = resultado(o), pt = partObra(o).filter(p => p.pct > 0);
      if (!await confirmar(`Programar a distribuição do lucro de ${o.nome} (${brl(r.lucro)})?\n\n${pt.map(p => `• ${p.s.nome}: ${brl(r.lucro * p.pct / 100)} (${num(Math.round(p.pct * 10) / 10)}%)`).join('\n')}\n\nFicam como pagamentos em aberto (Capital › Distribuição de lucro), para você pagar quando quiser.`, { botao: 'Programar', tom: 'ok' })) return;
      D.lanc.push(...await TESTE.salvarVarios(ABA, 'lanc', pt.map(p => ({ tipo: 'pagar', descricao: `Distribuição de lucro — ${o.nome} — ${p.s.nome}`, valor: r2(r.lucro * p.pct / 100), vencimento: somaDias(hoje(), 7), obra: o.nome, categoria: CAP, sub: 'Distribuição de lucro', socio: p.s.id, origem: 'manual', hist: [{ em: new Date().toISOString(), por: eu(), o: 'programou a distribuição' }] }))));
      toast('Distribuição programada em ⬆ Pagamentos.'); return render(); }
    // automáticos
    if (a === 'novaFonte') return formFonte(d.k); if (a === 'salvaFonte') return await salvaFonte(m, d.k);
    if (a === 'apagaFonte') { const f = D.fontes.find(x => x.id === id), ab = D.lanc.filter(x => x.fonte === id && !efetivado(x));
      if (!await confirmar(`Apagar "${f.nome}" e os ${ab.length} lançamentos dele ainda em aberto? Os já pagos/recebidos ficam.`)) return;
      await TESTE.apagarVarios(ab.map(x => x.id)); await TESTE.apagar(id); D.lanc = D.lanc.filter(x => !ab.includes(x)); D.fontes = D.fontes.filter(x => x !== f); return render(); }
    // relatórios
    if (a === 'pdfExtrato2') return await pdfExtrato(+$('rConta').value, $('rDe').value, $('rAte').value);
    // painel
    if (a === 'salvaCfg') { const c = { ...cfg(), limite: lerV($('cfL').value) || 0, alerta: lerV($('cfA').value) || 0 }; D.cfg = { ...(D.cfg || {}), ...c }; await salvarCfg(); toast('Ajustes salvos.'); return render(); }
    if (a === 'fechaMes') { const ms = somaMes(hoje().slice(0, 7), -1); if (!await confirmar(`Fechar ${nomeMes(ms)}?\n\nOs lançamentos desse mês não poderão mais ser alterados (só o administrador reabre).`, { botao: 'Fechar o mês', tom: 'at' })) return;
      D.cfg = { ...cfg(), ...(D.cfg || {}), fechados: [...new Set([...cfg().fechados, ms])] }; await salvarCfg(); return render(); }
    if (a === 'reabre') { D.cfg = { ...cfg(), ...(D.cfg || {}), fechados: cfg().fechados.filter(x => x !== d.m) }; await salvarCfg(); return render(); }
    if (a === 'seed') { b.disabled = true; b.textContent = 'Carregando a simulação…'; await seed(); toast('Simulação carregada.'); return render(); }
    if (a === 'zera') { if (!await confirmar('Apagar TUDO do Financeiro 2 (só os dados de teste desta aba)?', { botao: 'Apagar tudo', perigo: true })) return; await TESTE.limpar(ABA); D = { contas: [], obras: [], socios: [], lanc: [], fontes: [], cfg: null }; return render(); }
  } catch (err) { console.error(err); toast('Não foi possível: ' + msg(err)); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.sel) { t.checked ? F.sel.add(+t.dataset.sel) : F.sel.delete(+t.dataset.sel); return render(); }
  if (t.dataset?.so !== undefined) { const i = document.querySelector(`[data-sp="${t.dataset.so}"]`); i.disabled = !t.checked; if (t.checked) i.focus(); else i.value = ''; return; }   // sócio: marcou a obra → libera a %
  if (t.id === 'fMes' && t.value) { F.mes = t.value; return render(); }
  if (t.id === 'fDe' || t.id === 'fAte') { F[t.id === 'fDe' ? 'de' : 'ate'] = t.value; return render(); }
  if (t.id === 'fObra') { F.obra = t.value; return render(); }
  if (t.id === 'fObraSel') { F.obraSel = t.value; return render(); }
  if (t.id === 'fExt' && t.files[0]) { const lin = lerExtrato(await t.files[0].text()); if (!lin.length) return toast('Não consegui ler o extrato (use CSV ou OFX do banco).'); F.conc = conciliar(F.conta, lin); return render(); }
});
let tB; document.addEventListener('input', e => { if (e.target.id === 'fBusca') { clearTimeout(tB); tB = setTimeout(() => { const p = e.target.selectionStart; F.busca = e.target.value; render(); const i = $('fBusca'); i.focus(); i.setSelectionRange(p, p); }, 250); } });

// ============================================================ SIMULAÇÃO DE EXEMPLO (a mesma do PDF, com as datas até hoje) ============================================================
async function seed() {
  const M = k => somaMes(hoje().slice(0, 7), k - 10), dt = (k, d) => diaDoMes(M(k), d), O = 'RESIDENCIAL GIRASSOL';
  const [pedro, marcos] = await TESTE.salvarVarios(ABA, 'socios', [{ nome: 'Pedro (sócio engenheiro)', participacao: 0, obras: { [O]: 50 } }, { nome: 'Marcos', participacao: 0, obras: { [O]: 50 } }]);
  const [cc, apl] = await TESTE.salvarVarios(ABA, 'contas', [{ nome: 'Itaú — conta da construtora', tipo: 'corrente', banco: 'Itaú', numero: '0987 / 11223-4', saldo_inicial: 0, data_inicial: dt(0, 1) }, { nome: 'Itaú — poupança', tipo: 'poupanca', banco: 'Itaú', numero: 'CDB', saldo_inicial: 0, data_inicial: dt(0, 1) }]);
  const fis = {}; [3, 7, 12, 18, 26, 35, 44, 53, 62, 70, 76].forEach((v, k) => { if (M(k) <= hoje().slice(0, 7)) fis[M(k)] = v; });
  let cro = (await sb.from('crono_obras').select('*').eq('nome', O))?.data?.[0];
  if (!cro) cro = ok(await sb.from('crono_obras').insert({ nome: O, endereco: 'Rua das Acácias, 120 — Messejana', blocos: 2, criado_em: dt(0, 1) + 'T08:00:00-03:00' }).select().single());
  const ob = obraDe(cro, { fisico: fis, orcamento: { 'Terreno': 280000, 'Documentação e projetos': 55000, 'Material': 760000, 'Mão de obra': 520000, 'Locações e containers': 48000, 'Administrativo': 36000, 'Impostos da obra': 61000, 'Imprevistos': 40000, 'Comissão de venda': 114000, 'Impostos sobre venda': 91200 } }); await salvaFin(ob);
  const fontes = [
    { k: 'folha', nome: 'Folha', obra: O, conta: cc.id, valor: 24930, de: M(2), ate: M(12) },
    { k: 'locacao', nome: 'Aluguel de 2 containers', obra: O, conta: cc.id, sub: 'Containers', pessoa: 'Loc Container CE', valor: 2400, dia: 10, de: M(1), ate: M(12) },
    { k: 'locacao', nome: 'Aluguel de andaimes', obra: O, conta: cc.id, sub: 'Andaimes e equipamentos', pessoa: 'Andaimes Forte', valor: 4400, dia: 15, de: M(4), ate: M(11) },
    { k: 'compra', nome: 'Esquadrias de alumínio', obra: O, conta: cc.id, sub: 'Acabamento', pessoa: 'Alumínio Nordeste', valor: 64000, parcelas: [24000, 20000, 20000], venc: dt(9, 12), intervalo: 30 },
    ...['101', '102', '201', '202', 'B2-101', 'B2-102', 'B2-201', 'B2-202'].map((u, i) => ({ k: 'venda', nome: `Venda apto ${u}`, obra: O, conta: cc.id, unidade: `apto ${u}`, pessoa: `Cliente apto ${u}`, valor: 285000, data: dt(4 + i, 10), entrada: 10, nparc: 0, pparc: 0, fin: dt(i < 6 ? 12 : 14, 18), comissao: 5, corretor: 'Imobiliária Lar', ret: 4 }))];
  const fs = await TESTE.salvarVarios(ABA, 'fontes', fontes); D.fontes = fs;
  const L = fs.flatMap(f => gerar(f.k, f).map(x => ({ ...x, fonte: f.id })));
  const P = (k, d, desc, v, cat, sub, pessoa, obra = O, forma = 'Pix') => L.push({ tipo: 'pagar', descricao: desc, valor: v, vencimento: dt(k, d), obra, categoria: cat, sub, pessoa, forma, conta: cc.id, origem: 'manual' });
  const Rc = (k, d, desc, v, cat, sub, extra) => L.push({ tipo: 'receber', descricao: desc, valor: v, vencimento: dt(k, d), obra: O, categoria: cat, sub, conta: cc.id, origem: 'manual', ...extra });
  Rc(0, 2, 'Aporte inicial — Pedro', 500000, CAP, 'Aporte de capital', { socio: pedro.id }); Rc(0, 2, 'Aporte inicial — Marcos', 500000, CAP, 'Aporte de capital', { socio: marcos.id });
  Rc(6, 1, 'Novo aporte — Pedro', 500000, CAP, 'Aporte de capital', { socio: pedro.id }); Rc(6, 1, 'Novo aporte — Marcos', 500000, CAP, 'Aporte de capital', { socio: marcos.id });
  P(0, 8, 'Compra do terreno (escritura)', 280000, 'Terreno', 'Compra do terreno', 'Vendedor do terreno', O, 'Transferência'); P(0, 12, 'Cartório — escritura e registro', 18400, 'Documentação e projetos', 'Cartório', 'Cartório 2º Ofício');
  P(1, 15, 'Projetos arquitetônico e complementares', 26000, 'Documentação e projetos', 'Projetos', 'Arq. Lima Projetos'); P(2, 6, 'Alvará de construção', 9800, 'Documentação e projetos', 'Alvará e licenças', 'Prefeitura', O, 'Boleto');
  P(13, 20, 'Habite-se e averbação', 8200, 'Documentação e projetos', 'Habite-se', 'Prefeitura', O, 'Boleto');
  const mat = [0, 0, 64200, 91800, 103500, 96400, 88700, 92300, 84600, 79900, 61250, 49700], forn = ['GORDIM', 'KING CIMENTOS', 'DEP. SÃO JOSÉ', 'CERÂMICA BOA VISTA', 'AÇO NORTE'], subs = ['Básico (cimento, areia, brita)', 'Estrutura (aço, laje)', 'Alvenaria', 'Acabamento'];
  mat.forEach((v, k) => v && [0.38, 0.27, 0.21, 0.14].forEach((p, i) => P(k, 5 + i * 6, `Material — ${forn[(k + i) % 5]}`, r2(v * p), 'Material', subs[i], forn[(k + i) % 5], O, 'Boleto')));
  for (let k = 0; k <= 13; k++) { P(k, 10, 'Contador', 1500, 'Administrativo', 'Contador', 'Contabilidade Silva', ''); P(k, 25, 'Escritório, combustível e telefone', 1500, 'Administrativo', 'Escritório', 'Diversos', '', 'Cartão'); }
  [[3, 6200], [5, 7400], [7, 8100], [9, 9300], [11, 10100], [13, 15600]].forEach(([k, v]) => P(k, 20, 'INSS e ISS da obra', v, 'Impostos da obra', 'INSS e ISS', 'Receita Federal / Prefeitura', O, 'Boleto'));
  P(6, 18, 'Conserto de vazamento na laje', 7400, 'Imprevistos', 'Consertos', 'Hidro Fix'); P(9, 12, 'Troca de 120 m² de cerâmica com defeito', 11300, 'Imprevistos', 'Retrabalho', 'CERÂMICA BOA VISTA');
  P(10, 14, 'Elevador de carga — locação e montagem', 45000, 'Locações e containers', 'Máquinas', 'Elevamax', O, 'Boleto');   // acima do limite: precisa de aprovação
  L.push({ tipo: 'transf', descricao: 'Aplicação do caixa parado', valor: 300000, vencimento: dt(0, 3), pago_em: dt(0, 3), conta: cc.id, conta_dest: apl.id, categoria: 'Transferência', origem: 'manual' });
  L.push({ tipo: 'transf', descricao: 'Resgate da aplicação', valor: 300000, vencimento: dt(5, 28), pago_em: dt(5, 28), conta: apl.id, conta_dest: cc.id, categoria: 'Transferência', origem: 'manual' });
  for (let k = 1; k <= 5; k++) L.push({ tipo: 'receber', descricao: 'Rendimento do CDB', valor: 2850, vencimento: dt(k, 28), obra: O, categoria: 'Financeiro', sub: 'Rendimento de aplicação', conta: apl.id, origem: 'manual' });
  // o que já venceu fica pago na data do vencimento (deixa 2 vencidos e o elevador para mostrar os avisos)
  const deixa = new Set(['INSS e ISS da obra@' + dt(9, 20)]);
  L.forEach(x => { x.hist ??= [{ em: new Date().toISOString(), por: 'Simulação', o: 'criou' }];
    if (x.tipo !== 'transf' && x.vencimento < hoje() && !deixa.has(x.descricao + '@' + x.vencimento) && !(x.descricao.startsWith('Material') && x.vencimento.slice(0, 7) === hoje().slice(0, 7) && x.vencimento > somaDias(hoje(), -5))) { x.pago_em = x.vencimento; x.conta ??= cc.id; } });
  const pg = L.find(x => x.descricao === 'Alvará de construção'); if (pg) { pg.valor_pago = 10290; pg.hist.push({ em: new Date().toISOString(), por: 'Simulação', o: 'pagou com 5% de multa (atraso)' }); }
  const ds = L.find(x => x.descricao.startsWith('Material — AÇO NORTE')); if (ds) ds.valor_pago = r2(ds.valor * 0.97);
  L.forEach(normLanc); D.lanc = await TESTE.salvarVarios(ABA, 'lanc', L);
  D.socios = [pedro, marcos]; D.contas = [cc, apl]; D.obras = [ob]; F.conta = cc.id; F.obraSel = ob.id;
  D.cfg = await TESTE.salvar(ABA, 'cfg', { limite: 20000, alerta: 150000, fechados: [M(0), M(1)] });
}

// ============================================================ ABRIR ============================================================
(async () => {
  await abrirDev();
  if (!TMC_S2) {   // o Financeiro 2 usa as obras e compras do Sistema 2 — fora dele, não abre (para nunca mexer no sistema real)
    document.querySelector('main').innerHTML = `<div class="cx vazio" style="margin-top:20px">💼 O <b>Financeiro 2</b> agora funciona <b>dentro do Sistema 2</b>, usando as obras de lá (Obras › Cadastro).<br><br><button type="button" class="bt go" onclick="TMC.sistema2(true, 'dev_financeiro2.html')">Entrar no Sistema 2 e abrir o Financeiro 2 ›</button></div>`;
    return TMC.mostrarPagina();
  }
  try {
    const [cron, forn, loc, vend, fin, contas, socios, lanc, fontes, cf] = await Promise.all([todos(() => sb.from('crono_obras').select('*').order('nome')),
      todos(() => sb.from('fornecedores').select('nome,removido_em')).catch(() => []),
      Promise.all(['loc_pedidos', 'loc_pedido_itens', 'loc_pagamentos'].map(t => todos(() => sb.from(t).select('*')))).catch(() => [[], [], []]),
      todos(() => sb.from('vendas').select('id,obra,unidade,comprador,corretor,preco_venda,entrada1,entrada2,entrada3,financiamento,vendido,status')).catch(() => []),
      ...['obras_fin', 'contas', 'socios', 'lanc', 'fontes', 'cfg'].map(c => TESTE.listar(ABA, c))]);
    lanc.forEach(normLanc);
    D = { contas, obras: cron.map(c => obraDe(c, fin.find(x => x.obra === c.nome))), socios, lanc, fontes, cfg: cf[0] || null, forn: forn.filter(f => !f.removido_em).map(f => f.nome), loc: { ped: loc[0], lin: loc[1], pag: loc[2] }, vendas: vend.filter(v => v.vendido || v.status === 'vend' || v.status === 'res').sort((a, b) => (a.obra + a.unidade).localeCompare(b.obra + b.unidade, 'pt-BR', { numeric: true })) };
  } catch (e) { toast('Rode o banco_de_dados.sql novo no Supabase: ' + msg(e)); }
  render(); TMC.mostrarPagina();
})().catch(TMC.falhaAoAbrir);
