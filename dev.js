// ============================================================
// AMBIENTE DE DESENVOLVIMENTO (aba Desenvolvimento): abas novas sendo criadas, sem mexer no sistema.
// • Só o Irisvan e o Tiago entram (admin ou paga_entregas).
// • Faixa "AMBIENTE DE TESTE" em cima de toda página em construção.
// • TESTE.*: os dados ficam SÓ na tabela teste_dados (separada de tudo). Ao publicar a aba, ela passa a usar tabelas reais.
// ============================================================
const TESTE = {
  async listar(aba, colecao) {
    return (await todos(() => sb.from('teste_dados').select('*').eq('aba', aba).eq('colecao', colecao).order('criado_em')))
      .map(r => ({ ...r.dados, id: r.id, _em: r.criado_em, _por: r.criado_por }));
  },
  async salvar(aba, colecao, dados, id) {   // sem id = novo
    const d = { ...dados }; delete d.id; delete d._em; delete d._por;
    if (id) { ok(await sb.from('teste_dados').update({ dados: d, atualizado_em: new Date().toISOString() }).eq('id', id)); return { ...d, id }; }
    const r = ok(await sb.from('teste_dados').insert({ aba, colecao, dados: d, criado_por: perfilDev?.nome }).select().single());
    return { ...r.dados, id: r.id, _em: r.criado_em, _por: r.criado_por };
  },
  async salvarVarios(aba, colecao, lista) {   // vários de uma vez (um pedido só)
    if (!lista.length) return [];
    const rs = ok(await sb.from('teste_dados').insert(lista.map(d => { const x = { ...d }; delete x.id; delete x._em; delete x._por; return { aba, colecao, dados: x, criado_por: perfilDev?.nome }; })).select());
    return rs.map(r => ({ ...r.dados, id: r.id, _em: r.criado_em, _por: r.criado_por }));
  },
  async apagarVarios(ids) { if (ids.length) ok(await sb.from('teste_dados').delete().in('id', ids)); },
  async apagar(id) { ok(await sb.from('teste_dados').delete().eq('id', id)); },
  async limpar(aba) { ok(await sb.from('teste_dados').delete().eq('aba', aba)); }
};
let perfilDev = null;
const podeDev = p => !!(p && (p.admin || p.paga_entregas));
// abre uma página do ambiente: confere o acesso, monta o cabeçalho/menu e coloca a faixa de teste
async function abrirDev() {
  const p = await TMC.perfil(); if (!podeDev(p)) { location.replace('index.html'); return new Promise(() => {}); }
  perfilDev = p; TMC.cabecalho(p, true);
  const h = document.querySelector('header.topo');
  if (h && !TMC_S2 && !document.querySelector('.faixaDev'))   // no Sistema 2 já tem a faixa verde: uma só
    h.insertAdjacentHTML('afterend', `<div class="faixaDev" style="background:repeating-linear-gradient(45deg,#fff3d6,#fff3d6 12px,#ffeab8 12px,#ffeab8 24px);border-bottom:1px solid #e3b85a;color:#6b4a00;padding:8px 16px;font-size:13.5px;text-align:center">
    🧪 <b>AMBIENTE DE TESTE</b> — esta aba está em construção. O que você lançar aqui fica separado e <b>não mexe no sistema</b>. <a href="desenvolvimento.html" style="color:#6b4a00;font-weight:700">‹ Voltar ao Desenvolvimento</a></div>`);
  return p;
}
