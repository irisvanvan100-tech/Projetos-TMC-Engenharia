// ============================================================
// FOLHA DE PONTO › aba TERCEIRIZADOS
// Serviço de cada terceirizado por apartamento (Bloco / Apto), com o andamento A–D igual ao Cronograma.
// Em 100%: aviso para pagar e registro de QUEM RECEBEU o serviço (se der pendência, cobra-se dessa pessoa).
// Pendência: fica embaixo do serviço até resolver, com o controle de cobranças ao terceirizado.
// Usa da página: editor, perfil (folha_ponto.html) e os auxiliares do comum.js.
// ============================================================
const FUNCOES_TERC = ['BOMBEIRO', 'GESSEIRO', 'CARPINTEIRO', 'CERAMISTA', 'INSTALADOR DE ESQUADRIAS'];
const PCT_T = { A: 25, B: 50, C: 75, D: 100 }, APTOS_T = ['101', '102', '201', '202'];
const memT = memoria('tmc_terc_');
const T = { obra: memT.ler('obra'), sub: memT.ler('sub', 'serv'), funcao: 'TODOS', obras: [], ter: [], serv: [], pend: [], erro: null, carregado: false, salvar: null };

const DBT = {
  carregar: () => Promise.all([
    todos(() => sb.from('crono_obras').select('nome,blocos').order('nome')),
    todos(() => sb.from('terceirizados').select('*').order('nome')),
    todos(() => sb.from('terceiro_servicos').select('*').order('criado_em')),
    todos(() => sb.from('terceiro_pendencias').select('*').order('criado_em'))]),
  salvarTerc: (id, d) => (id ? sb.from('terceirizados').update(d).eq('id', id) : sb.from('terceirizados').insert(d)).select().then(ok),
  novosServ: l => sb.from('terceiro_servicos').insert(l).select().then(ok),
  editarServ: (id, d) => sb.from('terceiro_servicos').update(d).eq('id', id).select().then(ok),
  excluirServ: id => sb.from('terceiro_servicos').delete().eq('id', id).then(ok),
  novaPend: d => sb.from('terceiro_pendencias').insert(d).select().then(ok),
  editarPend: (id, d) => sb.from('terceiro_pendencias').update(d).eq('id', id).select().then(ok)
};
const registrarT = texto => sb.from('historico').insert({ modulo: 'folha', usuario: perfil.nome, texto }).then(() => {}, () => {});
const agoraISO = () => new Date().toISOString();
const dataDe = ts => ts ? fmtData(String(ts).slice(0, 10)) : '';
const capT = t => t.charAt(0) + t.slice(1).toLowerCase();
const terDe = id => T.ter.find(x => String(x.id) === String(id)) || { nome: '(terceirizado apagado)', funcao: '', telefone: '' };
const pendAbertas = s => T.pend.filter(p => p.servico_id === s.id && !p.resolvida_em);
const emAberto = s => !s.pago_em || pendAbertas(s).length > 0;     // sai da lista quando está pago e sem pendência
const funcoesT = () => [...new Set([...FUNCOES_TERC, ...T.ter.map(x => x.funcao)])];
const local = s => `Bloco ${s.bloco} • Apto ${s.apto}`;
const ordemT = (a, b) => terDe(a.terceirizado_id).nome.localeCompare(terDe(b.terceirizado_id).nome) || a.bloco - b.bloco || String(a.apto || '').localeCompare(String(b.apto || ''));
const mesmaObraT = (a, b) => semAcento(String(a || '').trim().toUpperCase()) === semAcento(String(b || '').trim().toUpperCase());
// Folha da quinzena: serviços de terceirizados da obra concluídos até o fim da quinzena e ainda a pagar, ou pagos dentro dela
function tercDaQuinzena(q) {
  const d = ts => String(ts || '').slice(0, 10);
  return T.serv.filter(s => s.nivel === 'D' && mesmaObraT(s.obra, q.obra) && d(s.concluido_em || s.criado_em) <= q.data_fim
    && (!s.pago_em || (d(s.pago_em) >= q.data_inicio && d(s.pago_em) <= q.data_fim))).sort(ordemT);
}
// lê terceirizados e serviços sem desenhar a aba (para a folha da quinzena); sem as tabelas ainda, fica vazio
async function carregarTercFolha() { try { [T.obras, T.ter, T.serv, T.pend] = await DBT.carregar(); T.carregado = true; } catch (e) { T.serv = T.serv || []; } }

// PDF: serviços concluídos (100%) da obra escolhida que ainda não foram pagos, por terceirizado, com o total
async function relatorioPagamento() {
  const l = T.serv.filter(s => s.obra === T.obra && s.nivel === 'D' && !s.pago_em).sort(ordemT);
  if (!l.length) return toast('Nenhum serviço concluído esperando pagamento nesta obra.');
  const jsPDF = await libsPdf('jspdf', 'autotable'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), M = 12;
  try { doc.addImage(await logoPdf(), 'JPEG', M, 10, 34, 21); } catch (e) {}
  doc.setFontSize(14); doc.setFont(undefined, 'bold'); doc.text('RELATÓRIO DE PAGAMENTO — TERCEIRIZADOS', 52, 17);
  doc.setFontSize(10); doc.setFont(undefined, 'normal');
  doc.text('Obra: ' + T.obra, 52, 23); doc.text('Serviços concluídos (100%) que ainda não foram pagos • ' + new Date().toLocaleDateString('pt-BR'), 52, 28);
  const corpo = [], porT = {};
  l.forEach(s => (porT[s.terceirizado_id] ??= []).push(s));
  Object.values(porT).forEach(ls => {
    const t = terDe(ls[0].terceirizado_id), sub = ls.reduce((a, s) => a + (+s.valor || 0), 0);
    corpo.push([{ content: `${t.nome} — ${capT(t.funcao)}${t.telefone ? '  •  ' + t.telefone : ''}`, colSpan: 5, styles: { fontStyle: 'bold', fillColor: [231, 238, 221] } }, { content: brl(sub), styles: { fontStyle: 'bold', fillColor: [231, 238, 221], halign: 'right' } }]);
    ls.forEach(s => corpo.push([local(s), s.servico || '—', dataDe(s.concluido_em), s.recebido_por || 'FALTA INFORMAR', s.recebido_em ? dataDe(s.recebido_em) : '—', s.valor != null ? brl(s.valor) : 'sem valor']));
  });
  const total = l.reduce((a, s) => a + (+s.valor || 0), 0);
  corpo.push([{ content: 'TOTAL A PAGAR', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold' } }, { content: brl(total), styles: { fontStyle: 'bold', halign: 'right' } }]);
  doc.autoTable({ startY: 36, margin: { left: M, right: M }, styles: { fontSize: 8.5, cellPadding: 1.6 }, headStyles: { fillColor: [122, 139, 111] },
    head: [['Local', 'Serviço', 'Concluído', 'Recebido por', 'Em', { content: 'Valor', styles: { halign: 'right' } }]], body: corpo, columnStyles: { 5: { halign: 'right', cellWidth: 26 } } });
  let y = doc.lastAutoTable.finalY + 8;
  const semValor = l.filter(s => s.valor == null).length, semRec = l.filter(s => !s.recebido_por).length;
  doc.setFontSize(9);
  if (semValor) { doc.text(`• ${semValor} serviço(s) sem valor combinado não entram no total.`, M, y); y += 5; }
  if (semRec) { doc.text(`• ${semRec} serviço(s) ainda sem o nome de quem recebeu: confira antes de pagar.`, M, y); y += 5; }
  if (y > 260) { doc.addPage(); y = 20; }
  y += 12; doc.line(M, y, M + 80, y); doc.text('Conferido por', M, y + 5);
  doc.line(115, y, 198, y); doc.text('Autorizado por', 115, y + 5);
  const pags = doc.getNumberOfPages();
  for (let i = 1; i <= pags; i++) { doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110); doc.text('TMC Engenharia • Pagamento de terceirizados • ' + T.obra, M, 290); doc.text(`Página ${i} de ${pags}`, 198, 290, { align: 'right' }); doc.setTextColor(0); }
  doc.save(nomeArquivo('pagamento_terceirizados', T.obra, hojeISO()));
  registrarT(`Relatório de pagamento de terceirizados: ${T.obra}, ${l.length} serviço(s), ${brl(total)}`);
}
const trocaItem = (lista, novo) => { const i = lista.findIndex(x => x.id === novo.id); if (i >= 0) lista[i] = novo; else lista.push(novo); };

async function carregarTerc() {
  if (!T.carregado) $('telaTerc').innerHTML = '<div class="vazio">Carregando…</div>';
  try { [T.obras, T.ter, T.serv, T.pend] = await DBT.carregar(); T.erro = null; T.carregado = true; }
  catch (e) { T.erro = msg(e); }
  desenharTerc();
}

function desenharTerc() {
  const el = $('telaTerc');
  if (T.erro) { el.innerHTML = `<div class="vazio">Não foi possível abrir os terceirizados. Rode o <b>banco_de_dados.sql</b> novo no Supabase.<br><small>${esc(T.erro)}</small></div>`; return; }
  if (!T.obras.some(o => o.nome === T.obra)) T.obra = T.obras[0]?.nome || '';
  const sub = `<div class="tsub"><button type="button" data-tsub="serv" aria-pressed="${T.sub !== 'bomb'}">Serviços</button><button type="button" data-tsub="bomb" aria-pressed="${T.sub === 'bomb'}">🔧 Bombeiros</button></div>`;
  if (T.sub === 'bomb' && typeof rBomb === 'function') { el.innerHTML = sub + rBomb(); return; }
  const daObra = T.serv.filter(s => s.obra === T.obra);
  const l = daObra.filter(s => T.funcao === 'TODOS' || terDe(s.terceirizado_id).funcao === T.funcao)
    .sort((a, b) => a.bloco - b.bloco || a.apto.localeCompare(b.apto) || terDe(a.terceirizado_id).funcao.localeCompare(terDe(b.terceirizado_id).funcao));
  const ativos = l.filter(emAberto), feitos = l.filter(s => !emAberto(s));
  const nAnd = daObra.filter(s => s.nivel !== 'D').length, aPagar = daObra.filter(s => s.nivel === 'D' && !s.pago_em);
  const nPend = daObra.reduce((a, s) => a + pendAbertas(s).length, 0);
  const somaPagar = aPagar.reduce((a, s) => a + (+s.valor || 0), 0);
  el.innerHTML = sub + `
  <div class="tbarra"><select id="tObra" aria-label="Obra">${T.obras.map(o => `<option ${o.nome === T.obra ? 'selected' : ''}>${esc(o.nome)}</option>`).join('') || '<option value="">Nenhuma obra no Cronograma</option>'}</select>
    ${editor ? '<button id="tNovoServ" type="button">+ Novo serviço</button><button id="tNovoTerc" class="sec" type="button">+ Novo terceirizado</button>' : ''}</div>
  <div class="hres"><div>Em andamento<b>${nAnd}</b></div><div>A pagar<b>${aPagar.length}</b>${somaPagar ? `<small>${brl(somaPagar)}</small>` : ''}</div><div class="${nPend ? 'rpend' : ''}">Pendências<b>${nPend}</b></div></div>
  ${aPagar.length ? `<div class="trel"><span>💰 <b>${aPagar.length} ${aPagar.length === 1 ? 'serviço concluído espera' : 'serviços concluídos esperam'} pagamento</b> • total <b>${brl(somaPagar)}</b>${aPagar.some(s => s.valor == null) ? ' <small>(há serviço sem valor)</small>' : ''}</span><button type="button" id="tRelatorio">📄 Gerar relatório de pagamento</button></div>` : ''}
  <div class="tchips">${['TODOS', ...funcoesT()].map(f => `<button type="button" data-tfunc="${esc(f)}" aria-pressed="${f === T.funcao}">${f === 'TODOS' ? 'Todos' : esc(capT(f))}</button>`).join('')}</div>
  ${ativos.map(cardServ).join('') || `<div class="vazio">Nenhum serviço em aberto${T.funcao === 'TODOS' ? '' : ' de ' + esc(capT(T.funcao).toLowerCase())} nesta obra.${editor ? ' Toque em “+ Novo serviço”.' : ''}</div>`}
  ${feitos.length ? `<details class="func"><summary><span class="n"><b>✅ Concluídos e pagos (${feitos.length})</b></span></summary><div class="det">${feitos.map(cardServ).join('')}</div></details>` : ''}
  <details class="func"><summary><span class="n"><b>👷 Terceirizados cadastrados (${T.ter.length})</b></span></summary><div class="det">
    ${T.ter.map(t => `<div class="tpess"><span><b>${esc(t.nome)}</b><small>${esc(capT(t.funcao))}${t.telefone ? ' • ' + esc(t.telefone) : ''}</small></span>${editor ? `<button class="sec pq" type="button" data-tedterc="${t.id}">✏️ Editar</button>` : ''}</div>`).join('') || '<p class="nota">Nenhum terceirizado cadastrado.</p>'}</div></details>`;
}

function cardServ(s) {
  const t = terDe(s.terceirizado_id), p = PCT_T[s.nivel] || 0, pend = pendAbertas(s), valor = s.valor != null ? brl(s.valor) : '';
  let fim = '';
  if (s.nivel === 'D' && !s.recebido_por) fim = `<div class="tok">✅ <b>Serviço 100% concluído.</b> Efetuar o pagamento${valor ? ' de <b>' + valor + '</b>' : ''}.
      ${editor ? `<label for="tRec${s.id}">Quem recebeu o serviço?</label><div class="tlinha"><input id="tRec${s.id}" placeholder="Nome de quem conferiu e recebeu"><button type="button" data-trec="${s.id}">Confirmar</button></div>` : '<br>Falta informar quem recebeu o serviço.'}</div>`;
  else if (s.nivel === 'D') fim = `<div class="tok">✅ Recebido por <b>${esc(s.recebido_por)}</b> em ${dataDe(s.recebido_em)}.<br>
      ${s.pago_em ? `💰 Pago em ${dataDe(s.pago_em)}${s.pago_por ? ' (' + esc(s.pago_por) + ')' : ''}.` : `💰 <b>Falta pagar</b>${valor ? ' ' + valor : ''}. ${editor ? `<button type="button" class="pq" data-tpagar="${s.id}">Marcar como pago</button>` : ''}`}</div>`;
  return `<div class="tcard ${pend.length ? 'comPend' : ''}">
    <div class="tcab"><span class="tfun">${esc(capT(t.funcao))}</span><b>${esc(t.nome)}</b>${t.telefone ? `<a href="tel:${soDig(t.telefone)}" aria-label="Ligar">📞</a>` : ''}</div>
    <div class="tloc">${local(s)}${s.servico ? ' — ' + esc(s.servico) : ''}${valor ? ' • ' + valor : ''}</div>
    <div class="tniv"><div class="lt">${['', 'A', 'B', 'C', 'D'].map(L => `<button type="button" class="${(s.nivel || '') === L && L ? 'on c' + L : ''}" ${editor ? `data-tniv="${s.id}|${L}"` : 'disabled'} aria-label="${L || 'zerar'}">${L || '–'}</button>`).join('')}</div>
      <div class="tprog"><span style="width:${p}%"></span></div><b>${p}%</b></div>
    ${fim}${pend.map(x => cardPend(x, s, t)).join('')}
    ${editor ? `<div class="tacoes">${s.nivel === 'D' ? `<button type="button" class="sec pq" data-tnovapend="${s.id}">⚠️ Abrir pendência</button>` : ''}<button type="button" class="sec pq" data-tedserv="${s.id}">✏️ Editar</button><button type="button" class="perigo pq" data-tdelserv="${s.id}" aria-label="Excluir serviço">🗑</button></div>` : ''}
  </div>`;
}

function cardPend(x, s, t) {
  const dias = Math.max(0, Math.floor((Date.now() - new Date(x.criado_em)) / 864e5));
  const fone = soDig(t.telefone || ''), texto = `Olá ${t.nome}, aqui é da TMC Engenharia. Ficou uma pendência no seu serviço${s.servico ? ' (' + s.servico + ')' : ''} na obra ${s.obra}, ${local(s)}: ${x.descricao}. Quando você pode voltar para terminar?`;
  return `<div class="tpend">⚠️ <b>Pendência</b> aberta ${dias === 0 ? 'hoje' : `há ${dias} dia${dias > 1 ? 's' : ''}`}: ${esc(x.descricao)}
    ${s.recebido_por ? `<br>👤 Serviço recebido por <b>${esc(s.recebido_por)}</b>: cobrar dele também.` : ''}
    <br>🔁 Cobranças ao terceirizado: <b>${x.cobrancas || 0}</b>${x.ultima_cobranca ? ` (última em ${dataDe(x.ultima_cobranca)})` : ''}
    ${editor ? `<div class="tacoes">${fone.length >= 10 ? `<a class="tzap" href="https://wa.me/55${fone}?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener" data-tcobrar="${x.id}">💬 Cobrar no WhatsApp</a>` : ''}<button type="button" class="sec pq" data-tcobrar="${x.id}">📞 Cobrei</button><button type="button" class="pq" data-tresolver="${x.id}">✅ Resolvida</button></div>` : ''}</div>`;
}

// ----- janela (cadastro de terceirizado, serviço e pendência) -----
function janelaT(titulo, corpo, salvar, botao = 'Salvar') {
  $('dlgTTitulo').textContent = titulo; $('dlgTCorpo').innerHTML = corpo; $('erroT').textContent = ''; $('btnSalvarT').textContent = botao;
  T.salvar = salvar; $('dlgT').showModal();
}
$('btnSalvarT').onclick = async () => {
  const b = $('btnSalvarT'); b.disabled = true; $('erroT').textContent = '';
  try { if (await T.salvar() !== false) { $('dlgT').close(); desenharTerc(); } }
  catch (e) { $('erroT').textContent = 'Não foi possível salvar: ' + msg(e); }
  b.disabled = false;
};
const erroT = m => { $('erroT').textContent = m; return false; };

function janelaTerc(t) {
  const fs = funcoesT();
  janelaT(t ? 'Editar terceirizado' : 'Novo terceirizado', `
    <label for="tcNome">Nome</label><input id="tcNome" autocapitalize="words" value="${esc(t?.nome || '')}">
    <label for="tcFunc">Função</label><select id="tcFunc">${fs.map(f => `<option ${t?.funcao === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}<option value="__outra">+ Outra função…</option></select>
    <input id="tcOutra" placeholder="Nome da nova função (ex.: ELETRICISTA)" hidden style="margin-top:6px">
    <label for="tcFone">Telefone / WhatsApp</label><input id="tcFone" inputmode="tel" placeholder="(85) 99999-9999" value="${esc(t?.telefone || '')}">`,
  async () => {
    const nome = $('tcNome').value.trim(), funcao = ($('tcFunc').value === '__outra' ? $('tcOutra').value : $('tcFunc').value).trim().toUpperCase();
    if (!nome || !funcao) return erroT('Informe o nome e a função.');
    const [r] = await DBT.salvarTerc(t?.id, { nome, funcao, telefone: $('tcFone').value.trim() });
    trocaItem(T.ter, r); T.ter.sort((a, b) => a.nome.localeCompare(b.nome));
    registrarT(`Terceirizado ${t ? 'alterado' : 'cadastrado'}: ${nome} (${funcao})`); toast(t ? 'Terceirizado alterado.' : 'Terceirizado cadastrado.');
  });
  $('tcFunc').onchange = () => { $('tcOutra').hidden = $('tcFunc').value !== '__outra'; if (!$('tcOutra').hidden) $('tcOutra').focus(); };
}

function janelaServ(s) {
  if (!T.ter.length) return toast('Cadastre primeiro um terceirizado (+ Novo terceirizado).');
  const o = T.obras.find(x => x.nome === (s?.obra || T.obra)); if (!o?.blocos) return toast('Cadastre a quantidade de blocos desta obra em Obras › Cadastro.');
  janelaT(s ? 'Editar serviço' : 'Novo serviço — ' + o.nome, `
    <label for="tsTer">Terceirizado</label><select id="tsTer">${T.ter.map(t => `<option value="${t.id}" ${s?.terceirizado_id === t.id ? 'selected' : ''}>${esc(t.nome)} — ${esc(capT(t.funcao))}</option>`).join('')}</select>
    <label for="tsBloco">Bloco</label><select id="tsBloco">${Array.from({ length: o.blocos }, (_, i) => `<option ${s?.bloco === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>
    <label>Apartamento${s ? '' : 's'}</label><div class="taptos">${APTOS_T.map(a => `<label class="chk"><input type="${s ? 'radio' : 'checkbox'}" name="tsApto" value="${a}" ${s?.apto === a ? 'checked' : ''}> ${a}</label>`).join('')}</div>
    ${s ? '' : '<p class="nota">Marque um ou mais: cada apartamento vira um serviço separado.</p>'}
    <label for="tsServ">Serviço</label><input id="tsServ" placeholder="Ex.: gesso do teto, instalação das portas" value="${esc(s?.servico || '')}">
    <label for="tsValor">Valor combinado por apartamento (R$)</label><input id="tsValor" type="number" min="0" step="0.01" value="${s?.valor ?? ''}">`,
  async () => {
    const aptos = [...document.querySelectorAll('[name=tsApto]:checked')].map(x => x.value), v = $('tsValor').value;
    if (!aptos.length) return erroT('Marque o apartamento.');
    const d = { terceirizado_id: $('tsTer').value, bloco: +$('tsBloco').value, servico: $('tsServ').value.trim(), valor: v === '' ? null : +v };
    const t = terDe(d.terceirizado_id);
    if (s) { const [r] = await DBT.editarServ(s.id, { ...d, apto: aptos[0] }); trocaItem(T.serv, r); registrarT(`Serviço alterado: ${t.nome}, ${s.obra} ${local(r)}`); toast('Serviço alterado.'); return; }
    const dup = aptos.filter(a => T.serv.some(x => x.obra === o.nome && x.bloco === d.bloco && x.apto === a && String(x.terceirizado_id) === String(d.terceirizado_id) && emAberto(x)));
    if (dup.length && !await confirmar(`${t.nome} já tem serviço em aberto no Bloco ${d.bloco}, apto ${dup.join(', ')}. Cadastrar mesmo assim?`)) return false;
    (await DBT.novosServ(aptos.map(apto => ({ ...d, obra: o.nome, apto, criado_por: perfil.nome })))).forEach(r => T.serv.push(r));
    registrarT(`Serviço de ${t.nome} (${t.funcao}) em ${o.nome}, Bloco ${d.bloco}, apto ${aptos.join(', ')}`);
    toast(aptos.length > 1 ? `${aptos.length} serviços cadastrados.` : 'Serviço cadastrado.');
  }, s ? 'Salvar' : 'Cadastrar');
}

function janelaPend(s) {
  const t = terDe(s.terceirizado_id);
  janelaT('Abrir pendência', `<p class="nota" style="margin-top:0">${esc(t.nome)} • ${esc(s.obra)} • ${local(s)}${s.recebido_por ? `<br>Recebido por <b>${esc(s.recebido_por)}</b>` : ''}</p>
    <label for="tpDesc">O que ficou pendente?</label><input id="tpDesc" placeholder="Ex.: faltou acabamento da sanca da sala">`,
  async () => {
    const descricao = $('tpDesc').value.trim(); if (!descricao) return erroT('Escreva o que ficou pendente.');
    const [r] = await DBT.novaPend({ servico_id: s.id, descricao, criado_por: perfil.nome }); T.pend.push(r);
    registrarT(`Pendência aberta para ${t.nome} (${s.obra} ${local(s)}): ${descricao}`); toast('Pendência aberta. Ela fica embaixo do serviço até ser resolvida.');
  }, 'Abrir pendência');
}

// ----- ações da aba -----
async function acaoT(f) { try { await f(); desenharTerc(); } catch (e) { toast('Não foi possível salvar: ' + msg(e)); } }
$('telaTerc').addEventListener('change', e => { if (e.target.id === 'tObra') { T.obra = e.target.value; memT.gravar('obra', T.obra); desenharTerc(); } });
$('telaTerc').addEventListener('click', async e => {
  const b = e.target.closest('button,a[data-tcobrar]'); if (!b) return;
  const d = b.dataset, serv = id => T.serv.find(x => String(x.id) === id), pend = id => T.pend.find(x => String(x.id) === id);
  if (b.id === 'tNovoServ') return janelaServ();
  if (b.id === 'tNovoTerc') return janelaTerc();
  if (b.id === 'tRelatorio') return relatorioPagamento().catch(e => toast('Não foi possível gerar o PDF: ' + msg(e)));
  if (d.tfunc) { T.funcao = d.tfunc; return desenharTerc(); }
  if (d.tedterc) return janelaTerc(T.ter.find(x => String(x.id) === d.tedterc));
  if (d.tedserv) return janelaServ(serv(d.tedserv));
  if (d.tnovapend) return janelaPend(serv(d.tnovapend));
  if (d.tniv) {
    const [id, L] = d.tniv.split('|'), s = serv(id), nivel = L || null;
    if ((s.nivel || null) === nivel) return;
    if (s.pago_em && nivel !== 'D') return toast('Serviço já pago. Se ficou algo por fazer, abra uma pendência.');
    if (s.recebido_por && nivel !== 'D' && !await confirmar(`Este serviço já foi recebido por ${s.recebido_por}. Voltar para ${nivel ? PCT_T[nivel] + '%' : '0%'} apaga o recebimento. Continuar?`)) return;
    const dados = nivel === 'D' ? { nivel, concluido_em: agoraISO() } : { nivel, concluido_em: null, recebido_por: null, recebido_em: null };
    return acaoT(async () => { const [r] = await DBT.editarServ(s.id, dados); trocaItem(T.serv, r);
      registrarT(`${terDe(s.terceirizado_id).nome}: ${s.obra} ${local(s)} em ${PCT_T[nivel] || 0}%`);
      if (nivel === 'D') toast('100% concluído: informe quem recebeu o serviço e efetue o pagamento.'); });
  }
  if (d.trec) {
    const s = serv(d.trec), nome = $('tRec' + d.trec).value.trim();
    if (!nome) { toast('Escreva o nome de quem recebeu o serviço.'); return $('tRec' + d.trec).focus(); }
    return acaoT(async () => { const [r] = await DBT.editarServ(s.id, { recebido_por: nome, recebido_em: agoraISO() }); trocaItem(T.serv, r);
      registrarT(`${s.obra} ${local(s)}: serviço de ${terDe(s.terceirizado_id).nome} recebido por ${nome}`); toast('Recebimento registrado. Agora é só efetuar o pagamento.'); });
  }
  if (d.tpagar) {
    const s = serv(d.tpagar), t = terDe(s.terceirizado_id);
    if (!await confirmar(`Confirmar o pagamento${s.valor != null ? ' de ' + brl(s.valor) : ''} a ${t.nome} (${s.obra}, ${local(s)})?`)) return;
    return acaoT(async () => { const [r] = await DBT.editarServ(s.id, { pago_em: agoraISO(), pago_por: perfil.nome }); trocaItem(T.serv, r);
      registrarT(`Pago ${s.valor != null ? brl(s.valor) + ' ' : ''}a ${t.nome}: ${s.obra} ${local(s)}`); toast(pendAbertas(r).length ? 'Pagamento registrado. A pendência continua aberta.' : 'Pagamento registrado. O serviço foi para “Concluídos e pagos”.'); });
  }
  if (d.tcobrar) {
    const p = pend(d.tcobrar);       // o link do WhatsApp abre normalmente; aqui só conta a cobrança
    return acaoT(async () => { const [r] = await DBT.editarPend(p.id, { cobrancas: (p.cobrancas || 0) + 1, ultima_cobranca: agoraISO() }); trocaItem(T.pend, r); if (b.tagName !== 'A') toast('Cobrança registrada.'); });
  }
  if (d.tresolver) {
    const p = pend(d.tresolver), s = serv(String(p.servico_id));
    if (!await confirmar(`A pendência “${p.descricao}” foi resolvida?`)) return;
    return acaoT(async () => { const [r] = await DBT.editarPend(p.id, { resolvida_em: agoraISO(), resolvida_por: perfil.nome }); trocaItem(T.pend, r);
      registrarT(`Pendência resolvida (${terDe(s.terceirizado_id).nome}, ${s.obra} ${local(s)}): ${p.descricao}`); toast('Pendência resolvida.'); });
  }
  if (d.tdelserv) {
    const s = serv(d.tdelserv), t = terDe(s.terceirizado_id);
    if (!await confirmar(`Excluir o serviço de ${t.nome} (${s.obra}, ${local(s)})?${pendAbertas(s).length ? '\n\nAs pendências dele também saem.' : ''}`)) return;
    return acaoT(async () => { await DBT.excluirServ(s.id); T.serv = T.serv.filter(x => x.id !== s.id); T.pend = T.pend.filter(x => x.servico_id !== s.id);
      registrarT(`Serviço excluído: ${t.nome}, ${s.obra} ${local(s)}`); toast('Serviço excluído.'); });
  }
});
