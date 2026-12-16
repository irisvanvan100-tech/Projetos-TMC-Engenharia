// Abas em construção na aba Desenvolvimento. O Claude acrescenta uma linha aqui para cada aba nova.
// id = nome usado nos dados de teste • pagina = arquivo da aba • situacao: 'construcao' ou 'pronta' (pronta para publicar)
const ABAS_DEV = [
  { id: 'financeiro2', nome: 'O Financeiro 2', icone: '💼', pagina: 'dev_financeiro2.html', situacao: 'construcao',
    descricao: 'Versão com as 20 melhorias da simulação (F1 a F20): painel e fluxo de caixa futuro, sócios e capital, orçamento por categoria, resultado da obra, automáticos, anexos, conciliação, aprovação, mês fechado e relatórios.' },
  { id: 'financeiro', nome: 'O Financeiro', icone: '💰', pagina: 'dev_financeiro.html', situacao: 'construcao',
    descricao: 'Sub-abas Pagamentos, Recebimentos (clientes e investidores), Contas (bancos) e Obras (cadastro de teste): lançamentos por obra com vencimento e baixa, saldo das contas, extrato e resumos.' },
  { id: 'exemplo', nome: 'Aba de exemplo', icone: '🧪', pagina: 'dev_exemplo.html', situacao: 'construcao',
    descricao: 'Mostra como funciona uma aba em construção: lançamentos de teste que não vão para o sistema. Pode apagar quando quiser.' },
];
