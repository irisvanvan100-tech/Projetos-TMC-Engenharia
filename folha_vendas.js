// Tabela de disponibilidade (a "planilha" que vai para os corretores). Usada em Vendas (PDF / imagem) e no link dos corretores.
// Mesmas cores da planilha: verde disponível, amarelo reservado, vermelho vendido, branco em breve.
const FV_APTS = ['101', '102', '201', '202'];
const FV_NOME = { disp: 'Disponível', res: 'Reservado', vend: 'Vendido', breve: 'Em breve' };
const fvUnidade = (b, a) => `Bloco ${b} • Apto ${a}`;
const fvSit = v => v?.vendido || v?.status === 'vend' ? 'vend' : v?.status || 'disp';
const fvTip = (v, a) => v?.tipologia || (a.startsWith('1') ? 'Térreo' : 'Superior');
const fvArea = (v, emp) => +v?.area || +emp?.area_padrao || 0;
const fvFoto = p => p ? `${TMC_CONFIG.SUPABASE_URL}/storage/v1/object/public/vendas/${p.split('/').map(encodeURIComponent).join('/')}` : '';
// nome do bloco na tabela: "JABUTI PARK 01" ou, com letras, "BLOCO A"
const fvBloco = (emp, obra, b) => `${String(emp?.nome_blocos || (emp?.blocos_letra ? 'BLOCO' : bonito(obra))).toUpperCase()} ${emp?.blocos_letra ? String.fromCharCode(64 + b) : String(b).padStart(2, '0')}`;
const fvR = n => +n ? (+n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }) : '';
// contagem por situação ({ disp, res, vend, breve })
function fvContar(blocos, porUn) {
  const c = { disp: 0, res: 0, vend: 0, breve: 0 };
  for (let b = 1; b <= blocos; b++) FV_APTS.forEach(a => c[fvSit(porUn[fvUnidade(b, a)])]++);
  return c;
}
const FV_CSS = `.fv{width:1000px;background:#fff;color:#000;font-family:Calibri,Carlito,Arial,sans-serif}
.fv .fh{display:flex;align-items:center;justify-content:space-between;background:#000;padding:10px 18px;gap:12px}.fv .fh img{height:90px;max-width:200px;object-fit:contain}
.fv .fh .t{color:#fff;text-align:center;flex:1}.fv .fh .t b{display:block;font-size:30px;letter-spacing:.08em}.fv .fh .t span{font-size:13px;letter-spacing:.2em}
.fv .fm{display:grid;grid-template-columns:repeat(3,1fr);background:#a8d08d;font-weight:700;font-size:13px}.fv .fm div{padding:6px 10px;border:1px solid #6a9a50}
.fv .fb{display:grid;grid-template-columns:600px 1fr}.fv .fb.so{grid-template-columns:1fr}
.fv .tv{background:#c5e0b3;text-align:center;font-weight:800;font-size:20px;padding:8px;border:1px solid #6a9a50}
.fv table{width:100%;border-collapse:collapse;font-size:13px}.fv th,.fv td{border:1px solid #333;padding:4px 6px;text-align:center;height:24px}.fv th{background:#c5e0b3;font-size:12px}
.fv td{color:#000}.fv td.lb{background:#c5e0b3;font-weight:800}.fv .fv-disp td:not(.lb){background:#00b050}.fv .fv-vend td:not(.lb){background:#ff0000}.fv .fv-res td:not(.lb){background:#ffc000}.fv .fv-breve td:not(.lb){background:#fff}
.fv .fi{display:flex;flex-direction:column;gap:4px;padding:4px}.fv .fi img{width:100%;display:block}
.fv .fo{display:grid;grid-template-columns:1fr 260px;font-size:12px;border-top:1px solid #333}.fv .fo ol{margin:6px 0;padding-left:20px;line-height:1.6;columns:2}
.fv .fl{border-left:1px solid #333}.fv .fl div{display:flex;gap:6px;align-items:center;padding:3px 8px}.fv .fl i{width:60px;height:16px;border:1px solid #333}
.fv .fp{background:#a8d08d;text-align:center;font-weight:800;padding:6px;border-top:1px solid #333}.fv .fpl{display:grid;grid-template-columns:1fr 1fr}.fv .fpl.um{grid-template-columns:1fr}.fv .fpl img{width:100%;display:block}
.fv .obsl{padding:4px 0 6px 18px;display:flex;flex-direction:column;gap:3px}.fv .atu{font-size:11px;text-align:right;padding:4px 8px;color:#333}`;
function fvEstilo() { if (!document.getElementById('fvCss')) document.head.insertAdjacentHTML('beforeend', `<style id="fvCss">${FV_CSS}</style>`); }
// d = { obra, blocos, emp, porUn: { 'Bloco 1 • Apto 101': linha de vendas }, atualizado }
function folhaVendas(d) {
  fvEstilo();
  const e = d.emp || {}, c = fvContar(d.blocos, d.porUn), img = p => `<img src="${esc(fvFoto(p))}" crossorigin="anonymous" alt="">`;
  const obs = String(e.obs || '').split('\n').map(x => x.trim()).filter(Boolean), fotos = (e.fotos || []).slice(0, 3), plantas = e.plantas || [];
  let linhas = '';
  for (let b = 1; b <= d.blocos; b++) FV_APTS.forEach((a, i) => {
    const v = d.porUn[fvUnidade(b, a)], s = fvSit(v), pr = s === 'disp' || s === 'res', ar = fvArea(v, e);
    linhas += `<tr class="fv-${s}">${i ? '' : `<td class="lb" rowspan="4">${esc(fvBloco(e, d.obra, b))}</td>`}<td>${a}</td><td>${esc(fvTip(v, a).toUpperCase())}</td><td>${ar ? String(ar).replace('.', ',') + 'M²' : ''}</td>
      <td>${pr ? fvR(v?.preco_tabela) : ''}</td><td>${pr ? fvR(v?.laudo) : ''}</td><td>${pr ? fvR(v?.sinal_tabela) : ''}</td></tr>`;
  });
  return `<div class="fv"><div class="fh"><img src="logo.jpg" alt=""><div class="t"><b>${esc(bonito(d.obra).toUpperCase())}</b><span>TABELA DE DISPONIBILIDADE</span></div>${e.logo ? img(e.logo) : '<span style="width:90px"></span>'}</div>
    ${e.bairro || e.cidade || e.loteamento ? `<div class="fm"><div>BAIRRO: ${esc(String(e.bairro).toUpperCase())}</div><div>CIDADE: ${esc(String(e.cidade).toUpperCase())}</div><div>LOTEAMENTO: ${esc(String(e.loteamento).toUpperCase())}</div></div>` : ''}
    <div class="fb ${fotos.length ? '' : 'so'}"><div><div class="tv">TABELA DE VENDAS</div><table><tr><th>LANÇAMENTOS</th><th>AP</th><th>TIPOLOGIA</th><th>ÁREA</th><th>VENDA</th><th>LAUDOS</th><th>SINAL</th></tr>${linhas}</table></div>
      ${fotos.length ? `<div class="fi">${fotos.map(img).join('')}</div>` : ''}</div>
    <div class="fo"><div style="padding:4px 10px"><b>OBSERVAÇÕES:</b><div class="obsl">${[...(e.entrega ? [`ENTREGAS: ${String(e.entrega).toUpperCase()}`] : []), ...obs.map(o => o.toUpperCase()), `UNIDADES HABITACIONAIS: ${d.blocos * 4}`].map((t, i) => `<div>${i + 1}. ${esc(t)}</div>`).join('')}</div></div>
      <div class="fl"><b style="display:block;padding:4px 8px">QUADRO DE LEGENDA</b>${[['disp', '#00b050'], ['res', '#ffc000'], ['vend', '#ff0000'], ['breve', '#fff']].map(([s, cor]) => `<div><i style="background:${cor}"></i>${FV_NOME[s].toUpperCase()} (${c[s]})</div>`).join('')}</div></div>
    ${plantas.length ? `<div class="fp">${esc(plantas.map(p => String(p.titulo || 'Planta').toUpperCase()).join(' • '))}</div><div class="fpl ${plantas.length === 1 ? 'um' : ''}">${plantas.slice(0, 2).map(p => img(p.path)).join('')}</div>` : ''}
    <div class="atu">Atualizado em ${fmtDH(d.atualizado || new Date())} • TMC Engenharia</div></div>`;
}
// Desenha a folha fora da tela e devolve o canvas (para PDF ou imagem)
async function fvCanvas(html) {
  await carregarScript(LIBS_PDF.html2canvas);
  // A folha fica no canto (0,0), atrás da página, e a "foto" é tirada com a LARGURA DA FOLHA — não a da janela.
  // (No celular e no Safari, com a janela estreita, a foto saía cortada pela metade.)
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;z-index:-1;pointer-events:none'; box.innerHTML = html; document.body.appendChild(box);
  try {
    await Promise.all([...box.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    const el = box.firstElementChild, w = el.offsetWidth, h = el.offsetHeight;
    return await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false, width: w, height: h, windowWidth: w + 40, windowHeight: Math.max(h, innerHeight), x: 0, y: 0, scrollX: 0, scrollY: 0 });
  } finally { box.remove(); }
}
async function fvPdf(html, nome) {
  const canvas = await fvCanvas(html), jsPDF = await libsPdf('jspdf'), h = 210 * canvas.height / canvas.width;
  // página do tamanho do desenho: 210 mm de largura. Se o desenho for mais largo que alto, a página é "deitada"
  // (marcada como "em pé", o PDF virava a página para ficar em pé e cortava o desenho pela metade).
  const ph = Math.max(h, 100), doc = new jsPDF({ orientation: ph > 210 ? 'portrait' : 'landscape', unit: 'mm', format: [210, ph], compress: true });
  doc.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, 210, h); doc.save(nome);
}
// Imagem: no celular abre o "compartilhar" (WhatsApp); no computador baixa o arquivo
async function fvImagem(html, nome) {
  const canvas = await fvCanvas(html), blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9)), f = new File([blob], nome, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ files: [f], title: nome }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
