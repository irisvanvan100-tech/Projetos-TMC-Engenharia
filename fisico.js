// ============================================================
// FÍSICO-FINANCEIRO: andamento da obra (Cronograma) × dinheiro pago (medições)
// Usado pela página Físico-Financeiro e pela página principal (carregar depois do setores.js)
// ============================================================

// Etapas do contrato de mão de obra (planilha FINANCEIRO MESTRE) e os setores do Cronograma de cada uma
const FF_ETAPAS = [
  { nome: 'Serviços preliminares',            setores: [0] },
  { nome: 'Fundação',                         setores: [1] },
  { nome: 'Estrutura e alvenaria - térreo',   setores: [2] },
  { nome: 'Estrutura e alvenaria - superior', setores: [3] },
  { nome: 'Coberta',                          setores: [5] },
  { nome: 'Impermeabilizações',               setores: [6] },
  { nome: 'Instalações',                      setores: [9, 10] },   // hidráulica, elétrica, gás + verificações
  { nome: 'Acabamentos',                      setores: [4, 8] },    // pisos, revestimentos, forros, portas
  { nome: 'Pintura',                          setores: [11] },
  { nome: 'Áreas externas',                   setores: [7] },
  { nome: 'Extras',                           setores: [12] }       // limpeza final, paisagismo, ajustes
];
const FF_PESOS = [3, 10, 15, 15, 10, 5, 15, 15, 5, 5, 2];          // % de cada etapa no contrato (soma 100)
const FF_NIVEL = { A: 25, B: 50, C: 75, D: 100 };

// Pesos dos setores do Cronograma (tabela crono_pesos); sem pesos cadastrados, todos iguais
function pesosSetores(ps) {
  const p = SETORES.map((_, i) => +((ps || []).find(x => x.setor === i)?.peso || 0));
  return p.some(Boolean) ? p : SETORES.map(() => 1);
}

// % de cada setor de uma obra: média dos itens; cada item = média dos apartamentos
function setoresPct(linhas, aptos) {
  const m = {}; linhas.forEach(r => { m[r.setor + '|' + r.item + '|' + r.apto] = FF_NIVEL[r.nivel] || 0; });
  return SETORES.map((s, si) => s.itens.reduce((a, _, ii) => {
    let x = 0; for (let ap = 0; ap < aptos; ap++) x += m[si + '|' + ii + '|' + ap] || 0;
    return a + x / aptos;
  }, 0) / s.itens.length);
}

// Físico-financeiro de uma obra.
//   blocos: da obra | linhas: crono_status da obra | ps: crono_pesos
//   contrato: { valor_unidade, pesos } ou null | medicoes: [{ etapa, valor }]
function fisicoFinanceiro({ blocos, linhas, ps, contrato, medicoes }) {
  const aptos = Math.max(1, blocos || 1) * 4, sp = setoresPct(linhas, aptos), pw = pesosSetores(ps);
  const fis = sp.reduce((a, v, i) => a + v * pw[i], 0) / pw.reduce((a, b) => a + b, 0);   // mesma conta do Cronograma
  const total = (+contrato?.valor_unidade || 0) * aptos, pesos = contrato?.pesos || FF_PESOS;
  const pago = medicoes.reduce((a, m) => a + +m.valor, 0);
  const etapas = FF_ETAPAS.map((e, i) => {
    const vale = total * (+pesos[i] || 0) / 100;
    const f = e.setores.reduce((a, s) => a + sp[s], 0) / e.setores.length;
    const p = medicoes.filter(m => m.etapa === i).reduce((a, m) => a + +m.valor, 0);
    return { ...e, i, peso: +pesos[i] || 0, vale, fis: f, pago: p, fin: vale ? p / vale * 100 : 0, exec: vale * f / 100 };
  });
  const fin = total ? pago / total * 100 : 0, exec = total * fis / 100;
  return { aptos, setores: sp, fis, fin, total, pago, exec, folga: exec - pago, frente: fis >= fin, etapas };
}
