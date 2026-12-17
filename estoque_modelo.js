// ============================================================
// ESTOQUE: aba 📐 Modelo (quantidade de cada material para 1 bloco = 4 aptos)
// Carrega ANTES do script do estoque.html; usa (só na hora de rodar) materiais, st, editor, render e registrar de lá
// A lista de compras que usa este modelo fica na página Compras (compras.js).
// ============================================================
let modelo = null, perdaPadrao = 5;
const cp = { catMod: 'TODAS', buscaMod: '', semPreco: false };

async function carregarModelo() {
  try {
    let p;
    [modelo, p] = await Promise.all([
      todos(() => sb.from('modelo_bloco').select('*').order('ordem')),
      sb.from('parametros').select('valor').eq('chave', 'perda_padrao').maybeSingle().then(ok)
    ]);
    if (p) perdaPadrao = +p.valor;
  } catch (e) { modelo = null; }   // banco ainda sem as tabelas novas
}
const filtraCat = (l, cat, busca) => l.filter(x => (cat === 'TODAS' || x.cat === cat) && x.material.toLowerCase().includes(busca.toLowerCase()));
const chipsCat = (l, atual, attr) => `<div class="chips">${['TODAS', ...[...new Set(l.map(x => x.cat))].sort(ordemCat)].map(c => `<button class="${c === atual ? 'on' : ''}" ${attr}="${esc(c)}">${esc(c === 'TODAS' ? 'Todas' : bonito(c))}</button>`).join('')}</div>`;
const SEM_TABELAS = '<div class="card">Rode o <b>banco_de_dados.sql</b> novo no Supabase para usar o modelo de 1 bloco.</div>';

// ----- aba 📐 Modelo de 1 bloco -----
function rP() {
  if (!modelo) return SEM_TABELAS;
  const cat = {}; materiais.forEach(m => cat[m.nome] = m.categoria);
  const itens = modelo.map(x => ({ ...x, cat: cat[x.material] || 'OUTROS' }));
  const semPreco = itens.filter(x => x.preco_ref == null).length;
  const lista = porOrdemCat(filtraCat(itens, cp.catMod, cp.buscaMod).filter(x => !cp.semPreco || x.preco_ref == null));
  const fora = materiais.filter(m => !modelo.some(x => x.material === m.nome));
  const pode = editor || !!(perfil?.admin || perfil?.paga_entregas), dis = pode ? '' : 'disabled';   // Irisvan e Tiago alteram o modelo
  return `<div class="card"><b>Modelo de 1 bloco (4 apartamentos)</b>
    <p class="muted">Quantidade de cada material para 1 bloco. O previsto de cada obra é calculado com estes números. O preço daqui só é usado enquanto o material não tiver compra registrada no estoque. A lista de compras fica na página <b>Compras</b>.</p>
    <label class="muted" for="perdaPad">Perda padrão (%)</label><input id="perdaPad" inputmode="decimal" value="${num(perdaPadrao)}" ${dis} style="max-width:120px"></div>
  ${pode ? `<div class="card"><b>Acrescentar material ao modelo</b>
    <div class="row"><select id="mNovo"><option value="">— material —</option>${fora.map(m => `<option>${esc(m.nome)}</option>`).join('')}</select>
    <input id="mNovoQ" inputmode="decimal" placeholder="Qtd./bloco" style="max-width:120px"></div>
    <button class="btn" id="mAdd">Acrescentar</button></div>` : ''}
  <div class="card"><input id="mBusca" placeholder="🔍 Buscar material" value="${esc(cp.buscaMod)}" autocomplete="off">
    ${chipsCat(itens, cp.catMod, 'data-mcat')}
    <label class="ck"><input type="checkbox" id="mSemPreco" ${cp.semPreco ? 'checked' : ''}> Mostrar só os sem preço (${semPreco})</label>
    <div class="cl">${lista.map(x => `<div class="mi"><b>${esc(x.material)}</b> <small class="muted">${esc(x.cat)}</small>${x.preco_ref == null ? ' <small class="fx">sem preço</small>' : ''}
      <div class="mg"><label>Qtd./bloco<input data-mod="${esc(x.material)}" data-campo="quantidade" value="${num(x.quantidade)}" inputmode="decimal" ${dis}></label>
      <label>Unid.<input data-mod="${esc(x.material)}" data-campo="unidade" value="${esc(x.unidade)}" ${dis}></label>
      <label>Tam. m<input data-mod="${esc(x.material)}" data-campo="comprimento" value="${x.comprimento ? num(x.comprimento) : ''}" inputmode="decimal" placeholder="—" title="Só para peça com tamanho (trilho): o preço passa a ser por metro" ${dis}></label>
      <label>Preço R$${x.comprimento ? '/m' : ''}<input data-mod="${esc(x.material)}" data-campo="preco_ref" value="${x.preco_ref != null ? num(x.preco_ref) : ''}" inputmode="decimal" placeholder="—" ${dis}></label>
      <label>Perda %<input data-mod="${esc(x.material)}" data-campo="perda" value="${x.perda != null ? num(x.perda) : ''}" inputmode="decimal" placeholder="${num(perdaPadrao)}" ${dis}></label>
      ${pode ? `<button class="pq" data-mdel="${esc(x.material)}" aria-label="Tirar do modelo">✕</button>` : ''}</div></div>`).join('') || '<p class="muted">Nenhum material.</p>'}</div></div>
`;
}
async function salvaCampoModelo(material, campo, valor) {
  const it = modelo.find(x => x.material === material); let v;
  if (campo === 'unidade') v = UP(valor.trim()) || 'UN';
  else { v = valor.trim() === '' ? null : lerNum(valor); if (v != null && (isNaN(v) || v < 0)) return toast('Valor inválido.'); }
  if (campo === 'comprimento' && !v) v = null;                       // vazio ou 0 = não é peça com tamanho
  if (campo === 'quantidade' && !(v > 0)) return toast('A quantidade precisa ser maior que zero.');
  try { ok(await sb.from('modelo_bloco').update({ [campo]: v }).eq('material', material)); it[campo] = v; registrar(`Modelo: ${material} • ${campo} = ${v ?? 'vazio'}`); if (campo === 'comprimento') redesenha(); }
  catch (e) { toast('Não foi possível salvar: ' + msg(e)); render(); }
}

// ----- eventos -----
const redesenha = () => { const y = scrollY; render(); scrollTo(0, y); };
$('app').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || st.tela !== 'p') return;
  const d = b.dataset;
  if (d.mcat) { cp.catMod = d.mcat; redesenha(); }
  else if (d.mdel) {
    if (!await confirmar(`Tirar "${d.mdel}" do modelo de 1 bloco?`)) return;
    try { ok(await sb.from('modelo_bloco').delete().eq('material', d.mdel)); modelo = modelo.filter(x => x.material !== d.mdel); redesenha(); }
    catch (err) { toast('Não foi possível tirar: ' + msg(err)); }
  }
  else if (b.id === 'mAdd') {
    const material = $('mNovo').value, q = lerNum($('mNovoQ').value);
    if (!material || !(q > 0)) return toast('Escolha o material e a quantidade por bloco.');
    const m = materiais.find(x => x.nome === material);                // unidade e tamanho vêm do cadastro do material
    try { modelo.push(ok(await sb.from('modelo_bloco').insert({ material, quantidade: q, unidade: unidadeMat(m), comprimento: m?.comprimento || null, ordem: modelo.length + 1 }).select().single()));
      cp.buscaMod = material; redesenha(); toast(`${material} acrescentado: ${num(q)} ${m?.comprimento ? 'peças de ' + metros(m.comprimento) + ' m' : unidadeMat(m)} por bloco. Coloque o preço${m?.comprimento ? ' por metro' : ''}.`); }
    catch (err) { toast('Não foi possível acrescentar: ' + msg(err)); }
  }
});
$('app').addEventListener('change', async e => {
  const t = e.target; if (st.tela !== 'p') return;
  if (t.id === 'mSemPreco') { cp.semPreco = t.checked; redesenha(); }
  else if (t.dataset.mod) salvaCampoModelo(t.dataset.mod, t.dataset.campo, t.value);
  else if (t.id === 'perdaPad') {
    const v = lerNum(t.value); if (isNaN(v) || v < 0) return toast('Perda inválida.');
    try { ok(await sb.from('parametros').upsert({ chave: 'perda_padrao', valor: v })); perdaPadrao = v; registrar(`Perda padrão: ${v}%`); toast('Perda padrão salva.'); redesenha(); }
    catch (err) { toast('Não foi possível salvar: ' + msg(err)); }
  }
});
$('app').addEventListener('input', e => {
  const t = e.target; if (st.tela !== 'p') return;
  if (t.id === 'mBusca') { cp.buscaMod = t.value; clearTimeout(t._t); t._t = setTimeout(() => { redesenha(); const b = $('mBusca'); b.focus(); b.setSelectionRange(99, 99); }, 350); }

});
