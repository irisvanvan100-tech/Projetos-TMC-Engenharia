// ============================================================
// CONFIGURAÇÃO ÚNICA DO SISTEMA TMC (usada por todas as páginas)
// ============================================================
const TMC_CONFIG = {
  SUPABASE_URL: "https://aaajvihtdhpootilcgll.supabase.co",
  SUPABASE_KEY: "sb_publishable_Qc3dWQs2NjcrePWpmrGnTQ_Z2YxAduq",
  LEITOR_EMAIL: "leitor@prestacao-obras.com" // acesso "só com senha" da Dona Clea
};
// SISTEMA 2 (Desenvolvimento): cópia do sistema para testar, na gaveta "sistema2" do mesmo banco — só Irisvan e Tiago.
// Ligado neste aparelho = todas as páginas leem e gravam no Sistema 2, e os arquivos vão para a pasta "s2/" de cada espaço.
const TMC_S2 = (() => { try { return localStorage.getItem('tmc_sistema') === '2'; } catch (e) { return false; } })();
const sb = supabase.createClient(TMC_CONFIG.SUPABASE_URL, TMC_CONFIG.SUPABASE_KEY, TMC_S2 ? { db: { schema: 'sistema2' } } : {});
sb.storage.real = sb.storage.from.bind(sb.storage);          // espaço de arquivos do sistema real (usado pelos Pedidos do Desenvolvimento)
if (TMC_S2) {
  const P = p => 's2/' + String(p ?? '').replace(/^\/+/, ''), tira = p => typeof p === 'string' ? p.replace(/^s2\//, '') : p;
  const limpa = r => { const d = r?.data; if (d) { if (Array.isArray(d)) d.forEach(x => { if (x?.path) x.path = tira(x.path); }); else { if (d.path) d.path = tira(d.path); if (d.fullPath) d.fullPath = d.fullPath.replace(/\/s2\//, '/'); } } return r; };
  sb.storage.from = espaco => { const e = sb.storage.real(espaco); return {
    upload: (p, ...r) => e.upload(P(p), ...r).then(limpa), update: (p, ...r) => e.update(P(p), ...r).then(limpa),
    remove: ps => e.remove(ps.map(P)), list: (p, ...r) => e.list(p ? P(p) : 's2', ...r),
    createSignedUrl: (p, ...r) => e.createSignedUrl(P(p), ...r), createSignedUrls: (ps, ...r) => e.createSignedUrls(ps.map(P), ...r).then(limpa),
    download: (p, ...r) => e.download(P(p), ...r), getPublicUrl: (p, ...r) => e.getPublicUrl(P(p), ...r),
    move: (a, b, ...r) => e.move(P(a), P(b), ...r), copy: (a, b, ...r) => e.copy(P(a), P(b), ...r) }; };
}

const TMC = {
  // Módulos do sistema: chave = coluna na tabela "perfis"
  MODULOS: {
    folha:      { pagina: 'folha_ponto.html',      titulo: 'Mão de obra' },
    cronograma: { pagina: 'cronograma.html',       titulo: 'Medição' },
    estoque:    { pagina: 'estoque.html',          titulo: 'Estoque' },
    vistoria:   { pagina: 'vistoria.html',         titulo: 'Vistoria' },
    retrabalhos:{ pagina: 'retrabalhos.html',      titulo: 'Retrabalhos' },
    entrega:    { pagina: 'entrega_chaves.html',   titulo: 'Entrega de Chaves' },
    material:   { pagina: 'material.html',         titulo: 'Compras' },
    fisico:     { pagina: 'fisico_financeiro.html', titulo: 'Físico-Financeiro' },
    prestacao:  { pagina: 'prestacao_contas.html', titulo: 'Prestação de Contas' },
    documentacao: { pagina: 'documentacao.html',   titulo: 'Documentação' },
    locacoes:   { pagina: 'locacoes.html',         titulo: 'Locações' },
    orcamentos: { pagina: 'orcamentos.html',       titulo: 'Orçamentos' },
    vendas:     { pagina: 'vendas.html',           titulo: 'Vendas' }
  },
  async sessao() { return (await sb.auth.getSession()).data.session; },
  // Perfil do usuário logado: { nome, folha, prestacao, cronograma, estoque, retrabalhos, vistoria, entrega, material, fisico } com níveis 'nenhum' | 'ver' | 'editar'
  async perfil() {
    const s = await this.sessao(); if (!s) return null;
    const { data, error } = await (TMC_S2 ? sb.schema('public') : sb).from('perfis').select('*').eq('id', s.user.id).maybeSingle();   // usuários: sempre os do sistema real
    if (error) throw error; return data;
  },
  // Módulos que o usuário pode abrir
  modulos(p) { return p ? Object.keys(this.MODULOS).filter(m => p[m] && p[m] !== 'nenhum') : []; },
  // Chamada no início de cada módulo: sem login ou sem permissão volta para a página central
  async exigirAcesso(modulo) {
    const p = await this.perfil();
    if (!p || !p[modulo] || p[modulo] === 'nenhum') { location.replace('index.html'); return new Promise(() => {}); }
    return p;
  }
};
