-- ============================================================================
-- SISTEMA TMC ENGENHARIA | Banco único (Supabase / PostgreSQL)
-- Prestação de Contas + Folha de Ponto + Cronograma + Estoque + Retrabalhos + Vistoria + Entrega de Chaves no mesmo projeto.
-- Cada módulo tem os seus dados; o Cronograma e o Estoque não mexem na Prestação de Contas.
-- Cole TUDO no SQL Editor e clique em RUN. Pode rodar de novo sem problema.
-- Nenhum dado já lançado (prestação, fotos, folha) é apagado.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) PRESTAÇÃO DE CONTAS
-- ----------------------------------------------------------------------------
create table if not exists obras (nome text primary key);
create table if not exists categorias (nome text primary key);
create table if not exists lancamentos (
  id bigint generated always as identity primary key,
  data date not null,
  obra text not null,                         -- nome da obra de Obras › Cadastro (crono_obras)
  fornecedor text not null default '',
  descricao text not null,
  categoria text not null references categorias(nome) on update cascade,
  valor numeric(12,2) not null check (valor >= 0),
  comprovante boolean not null default true,
  conferido boolean not null default false,
  criado_em timestamptz not null default now()
);
-- a obra do lançamento agora vem de Obras › Cadastro (crono_obras), e não mais da lista própria "obras"
alter table lancamentos drop constraint if exists lancamentos_obra_fkey;
create table if not exists caixa (
  id int primary key default 1 check (id = 1),
  recebido numeric(12,2) not null default 0
);
-- Fotos dos comprovantes. O código do lançamento segue o tipo que a tabela lancamentos já tem
-- no banco (número ou uuid, conforme a versão em que ela foi criada).
do $$ begin
  if to_regclass('public.comprovantes') is null then
    execute format('create table comprovantes (
      id bigint generated always as identity primary key,
      lancamento_id %s not null references lancamentos(id) on delete cascade,
      caminho text not null unique,
      criado_em timestamptz not null default now())',
      (select format_type(atttypid, atttypmod) from pg_attribute where attrelid = 'public.lancamentos'::regclass and attname = 'id'));
  end if;
end $$;
create index if not exists lancamentos_data_idx on lancamentos (data desc);
create index if not exists lancamentos_obra_idx on lancamentos (obra);
-- Prestações numeradas: sempre existe UMA aberta (fechada_em vazio), que recebe os lançamentos novos.
-- "Prestei contas" fecha a aberta numa data (os lançamentos escolhidos ficam presos a ela) e abre a seguinte.
-- Cada prestação tem os seus recebimentos (o que já entrou do que foi prestado): prestado − recebido = falta receber.
create table if not exists prestacoes (
  id bigint generated always as identity primary key,
  numero int not null unique,
  fechada_em date,                 -- data em que prestou contas (vazio = a aberta)
  fechada_por text,
  criado_em timestamptz not null default now()
);
create table if not exists prestacao_recebimentos (
  id bigint generated always as identity primary key,
  prestacao_id bigint not null references prestacoes(id) on delete cascade,
  data date not null,
  valor numeric(12,2) not null check (valor > 0),
  obs text not null default '',
  criado_por text,
  criado_em timestamptz not null default now()
);
alter table lancamentos add column if not exists prestacao_id bigint references prestacoes(id);   -- vazio = está na prestação aberta
create index if not exists lancamentos_prestacao_idx on lancamentos (prestacao_id);
-- primeira vez: cria a nº 1 (aberta)
do $$ begin
  if not exists (select 1 from prestacoes) then insert into prestacoes (numero) values (1); end if;
end $$;
-- FUNDO FIXO DE CAIXA (ex.: R$ 2.000): gasta, presta contas e recebe a REPOSIÇÃO (prestacao_recebimentos) para o caixa voltar ao fundo.
-- Saldo em caixa = fundo − o que falta repor das prestações fechadas − o que já gastou na aberta.
alter table caixa add column if not exists fundo numeric(12,2) not null default 2000;
insert into caixa (id, recebido, fundo) values (1, 0, 2000) on conflict (id) do nothing;
-- (correção) o "Recebido (caixa)" antigo NÃO é reposição: tira o recebimento que a 1ª versão criou com ele
delete from prestacao_recebimentos where obs = 'Recebido (caixa) de antes das prestações numeradas';
create index if not exists comprovantes_lanc_idx on comprovantes (lancamento_id);

-- Categorias iniciais: só entram na primeira vez (tabela vazia). O que você excluir pelo sistema não volta.
insert into categorias (nome) select v from unnest(array['Material','Ferramentas','Elétrica','Hidráulica','Acabamento','Transporte','Mão de obra','Outros']) v
where not exists (select 1 from categorias);
-- Caixa de uma versão antiga sem chave: tira as linhas repetidas (fica a de maior valor) e cria a chave
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.caixa'::regclass and contype = 'p') then
    delete from caixa where id is null;
    delete from caixa a using caixa b where a.id = b.id and (a.recebido, a.ctid) < (b.recebido, b.ctid);
    alter table caixa add primary key (id);
  end if;
end $$;
insert into caixa (id, recebido) values (1, 0) on conflict do nothing;


-- ----------------------------------------------------------------------------
-- 2) FOLHA DE PONTO
-- ----------------------------------------------------------------------------
create table if not exists quinzenas (
  id uuid primary key default gen_random_uuid(),
  obra text not null,
  data_inicio date not null,
  data_fim date not null,
  preco_almoco numeric(10,2) not null default 10,
  preco_pao numeric(10,2) not null default 0.70,
  paes_por_almoco numeric(4,1) not null default 2,
  ajuste_refeicoes jsonb not null default '{}',
  criado_em timestamptz default now()
);
create table if not exists funcionarios_quinzena (
  id uuid primary key default gen_random_uuid(),
  quinzena_id uuid not null references quinzenas on delete cascade,
  nome text not null,
  funcao text not null check (funcao in ('servente','pedreiro','outro')),
  valor_diaria numeric(10,2) not null default 0,
  criado_em timestamptz default clock_timestamp()
);
create table if not exists pontos (
  id uuid primary key default gen_random_uuid(),
  funcionario_id uuid not null references funcionarios_quinzena on delete cascade,
  data date not null,
  valor numeric(2,1) not null check (valor in (0,0.5,1)),
  unique (funcionario_id, data)
);
-- Cadastro de funcionários (histórico de quem trabalhou com a TMC). CPF só com números, sem repetir.
create table if not exists funcionarios (
  id uuid primary key default gen_random_uuid(),
  primeiro_nome text not null,
  segundo_nome text not null,
  cpf text not null unique check (cpf ~ '^[0-9]{11}$'),
  funcao text not null default 'servente' check (funcao in ('servente','pedreiro','outro')),
  valor_diaria numeric(10,2) not null default 0,   -- última diária usada (sugestão para a próxima quinzena)
  criado_em timestamptz not null default now()
);
-- cada linha da quinzena aponta para o cadastro (linhas antigas ficam sem, até completar o CPF)
alter table funcionarios_quinzena add column if not exists funcionario_id uuid references funcionarios(id) on delete set null;
create index if not exists funcionarios_quinzena_func_idx on funcionarios_quinzena (funcionario_id);
create index if not exists funcionarios_quinzena_q_idx on funcionarios_quinzena (quinzena_id);
create index if not exists quinzenas_obra_idx on quinzenas (obra, data_inicio);
-- função 'outro' (Outros funcionários: diária diferente de servente e pedreiro) também nos bancos já criados
alter table funcionarios_quinzena drop constraint if exists funcionarios_quinzena_funcao_check;
alter table funcionarios_quinzena add constraint funcionarios_quinzena_funcao_check check (funcao in ('servente','pedreiro','outro'));
alter table funcionarios drop constraint if exists funcionarios_funcao_check;
alter table funcionarios add constraint funcionarios_funcao_check check (funcao in ('servente','pedreiro','outro'));

-- 2b) TERCEIRIZADOS (aba da Folha de Ponto): bombeiro, gesseiro, carpinteiro, ceramista, instalador de esquadrias…
-- Cada serviço é de um apartamento (obra / bloco / apto), com andamento A–D igual ao Cronograma.
-- Em 100%: registra quem recebeu o serviço e o pagamento. Pendência fica aberta até resolver, contando as cobranças.
create table if not exists terceirizados (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  funcao text not null,
  telefone text not null default '',
  criado_em timestamptz not null default now()
);
create table if not exists terceiro_servicos (
  id uuid primary key default gen_random_uuid(),
  terceirizado_id uuid not null references terceirizados on delete restrict,
  obra text not null,
  bloco int not null check (bloco > 0),
  apto text not null,
  servico text not null default '',
  valor numeric(12,2),
  nivel text check (nivel in ('A','B','C','D')),
  concluido_em timestamptz,
  recebido_por text,
  recebido_em timestamptz,
  pago_em timestamptz,
  pago_por text,
  criado_por text,
  criado_em timestamptz not null default now()
);
create table if not exists terceiro_pendencias (
  id uuid primary key default gen_random_uuid(),
  servico_id uuid not null references terceiro_servicos on delete cascade,
  descricao text not null,
  criado_por text,
  criado_em timestamptz not null default now(),
  cobrancas int not null default 0,
  ultima_cobranca timestamptz,
  resolvida_em timestamptz,
  resolvida_por text
);
create index if not exists terceiro_servicos_obra_idx on terceiro_servicos (obra);
create index if not exists terceiro_pendencias_serv_idx on terceiro_pendencias (servico_id);
-- Terceirizados › 🔧 Bombeiros: contrato por obra (bombeiro + valor por apto). As 8 etapas e os percentuais ficam no site (bombeiros.js);
-- cada etapa é liberada em dinheiro quando o item do Cronograma chega a D (100%) naquele apto. Pagamentos guardam o que foi pago (itens).
create table if not exists bombeiro_contratos (
  obra text primary key,
  terceirizado_id uuid references terceirizados on delete set null,
  valor_apto numeric(12,2) not null default 2500 check (valor_apto >= 0),
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);
create table if not exists bombeiro_pagamentos (
  id bigint generated always as identity primary key,
  obra text not null,
  terceirizado_id uuid,
  valor numeric(12,2) not null check (valor >= 0),
  itens jsonb not null default '[]',          -- partes pagas: "apto|etapa|parte"
  descricao text not null default '',
  pago_em timestamptz not null default now(),
  pago_por text
);
create index if not exists bombeiro_pagamentos_obra_idx on bombeiro_pagamentos (obra);
-- pagar (ou desfazer) o bombeiro: só o admin e quem tem paga_entregas (Irisvan e Tiago); o nome de quem pagou é gravado pelo banco
create or replace function bombeiro_pagamento_quem() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false) then
    raise exception 'Só o Irisvan e o Tiago podem registrar pagamentos do bombeiro.';
  end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.pago_por := coalesce((select nome from perfis where id = auth.uid()), new.pago_por); end if;
    return new;
  end if;
  return old;
end $$;
drop trigger if exists bombeiro_pagamento_quem on bombeiro_pagamentos;
create trigger bombeiro_pagamento_quem before insert or delete on bombeiro_pagamentos for each row execute function bombeiro_pagamento_quem();

-- ----------------------------------------------------------------------------
-- 3) CRONOGRAMA (andamento por obra / bloco / apartamento)
--    Lista de obras PRÓPRIA do cronograma (não mexe na Prestação de Contas).
--    Cada bloco tem 4 aptos (101, 102, 201, 202). apto = número sequencial 0,1,2...
--    nivel: A = 25% | B = 50% | C = 75% | D = 100%
-- ----------------------------------------------------------------------------
create table if not exists crono_obras (
  nome text primary key,
  blocos int not null default 1 check (blocos > 0),
  criado_em timestamptz not null default now()
);
-- endereço e posição em relação ao poste: 'contrario' = cada bloco leva poste de 6 m, rack elétrico, barra roscada e 1 roldana a mais;
-- 'lado' = poste, rack e barra roscada não entram (a roldana fica com as do modelo)
alter table crono_obras add column if not exists endereco text not null default '';
alter table crono_obras add column if not exists poste text check (poste in ('lado', 'contrario'));
-- obra finalizada (Obras › Andamento › 🏁 Finalizar): sai das obras em andamento e vai para Obras › Entregues
alter table crono_obras add column if not exists finalizada_em timestamptz;
-- lote: tamanho (m²) e quantos lotes a obra ocupa (2 ou mais = precisa de Unificação na Documentação)
alter table crono_obras add column if not exists lote_m2 numeric(10,2);
alter table crono_obras add column if not exists lotes int check (lotes > 0);
alter table crono_obras add column if not exists finalizada_por text;
-- projeto do Todoist desta obra (nome do projeto, ex.: OBRA JABUTI GARDEN); vazio = compras desta obra não vão para o Todoist
alter table crono_obras add column if not exists todoist_projeto text;

-- Se já existir uma tabela crono_status de outra versão (sem as colunas ou a chave esperadas),
-- ela é renomeada para crono_status_antigo (os dados ficam guardados) e a tabela certa é criada.
do $$ declare nome_novo text; c record; begin
  if to_regclass('public.crono_status') is not null and (
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'crono_status'
          and column_name in ('obra','setor','item','apto','nivel')) < 5
       or not exists (select 1 from pg_constraint where conrelid = to_regclass('public.crono_status') and contype = 'p')) then
    nome_novo := case when to_regclass('public.crono_status_antigo') is null then 'crono_status_antigo'
                      else 'crono_status_antigo_' || to_char(now(), 'YYYYMMDDHH24MISS') end;
    for c in select conname from pg_constraint where conrelid = to_regclass('public.crono_status') loop
      execute format('alter table crono_status rename constraint %I to %I', c.conname, nome_novo || '_' || c.conname);
    end loop;
    execute format('alter table crono_status rename to %I', nome_novo);
    raise notice 'Tabela crono_status antiga renomeada para %', nome_novo;
  end if;
end $$;

-- Se uma versão anterior deste script ligou o cronograma/estoque à tabela da Prestação, desfaz:
alter table obras drop column if exists blocos;
alter table if exists crono_status drop constraint if exists crono_status_obra_fkey;
alter table if exists movimentos drop constraint if exists movimentos_obra_fkey;
do $$ begin
  if to_regclass('public.crono_status') is not null then
    update crono_status set obra = 'JABUTI GARDEN' where obra = 'Jabuti Gardem';
  end if;
end $$;

create table if not exists crono_status (
  obra text not null references crono_obras(nome) on update cascade on delete cascade,
  setor int not null,
  item int not null,
  apto int not null,
  nivel text not null check (nivel in ('A','B','C','D')),
  atualizado_por text,
  atualizado_em timestamptz not null default now(),
  primary key (obra, setor, item, apto)
);
alter table crono_status add column if not exists atualizado_por text;
alter table crono_status add column if not exists atualizado_em timestamptz not null default now();
create table if not exists crono_pesos (
  setor int primary key,
  peso numeric(6,2) not null default 0
);

-- Histórico de alterações (cronograma e estoque)
create table if not exists historico (
  id bigint generated always as identity primary key,
  modulo text not null check (modulo in ('cronograma','estoque')),
  usuario text,
  texto text not null,
  criado_em timestamptz not null default now()
);
create index if not exists historico_idx on historico (modulo, criado_em desc);
-- o histórico aceita registros de todas as páginas (antes só Cronograma e Estoque: os outros eram recusados)
alter table historico drop constraint if exists historico_modulo_check;
alter table historico add constraint historico_modulo_check
  check (modulo in ('cronograma','estoque','material','documentacao','folha','fisico','retrabalhos','vistoria','entrega','prestacao','locacoes','orcamentos','vendas'));

-- ----------------------------------------------------------------------------
-- 4) ESTOQUE (materiais, entradas e saídas, foto da nota fiscal)
-- ----------------------------------------------------------------------------
create table if not exists materiais (
  id bigint generated always as identity primary key,
  categoria text not null default 'OUTROS',
  nome text not null unique
);
-- como o material é comprado: unidade (UN, SACO, M…) e, para peça com tamanho (trilho), o tamanho em metros
-- (quando tem tamanho, o preço é por metro e a compra é em peças)
alter table materiais add column if not exists unidade text;
alter table materiais add column if not exists comprimento numeric(8,3) check (comprimento > 0);
create table if not exists movimentos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  usuario text,
  tipo text not null check (tipo in ('E','S')),           -- E = entrada (chegou), S = saída (usado)
  material text not null references materiais(nome) on update cascade,
  quantidade numeric(12,2) not null check (quantidade > 0),
  preco numeric(12,2) not null default 0,                   -- preço unitário (só entrada)
  fornecedor text not null default '',
  nota text not null default '',                            -- nº da nota fiscal
  obra text,                                                -- obra do cronograma para onde foi o material
  foto text                                                 -- caminho da foto no espaço "notas"
);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crono_status_obra_fkey') then
    -- andamento com nome de obra que não existe no cronograma vai para um backup (não trava o script)
    create table if not exists crono_status_sem_obra as select * from crono_status with no data;
    insert into crono_status_sem_obra select * from crono_status where obra not in (select nome from crono_obras);
    delete from crono_status where obra not in (select nome from crono_obras);
    alter table crono_status add constraint crono_status_obra_fkey foreign key (obra) references crono_obras(nome) on update cascade on delete cascade;
  end if;
  -- Estoque ligado às obras do cronograma: lançamentos antigos com nome de obra que não existe ficam sem obra
  update movimentos set obra = 'JABUTI GARDEN' where obra = 'Jabuti Gardem';
  update movimentos set obra = null where obra is not null and obra not in (select nome from crono_obras);
  if not exists (select 1 from pg_constraint where conname = 'movimentos_obra_fkey') then
    -- renomear a obra atualiza o estoque; obra com material lançado não pode ser excluída
    alter table movimentos add constraint movimentos_obra_fkey foreign key (obra) references crono_obras(nome) on update cascade on delete restrict;
  end if;
  -- todo lançamento novo precisa ter obra (os antigos sem obra continuam valendo)
  if not exists (select 1 from pg_constraint where conname = 'movimentos_obra_obrigatoria') then
    alter table movimentos add constraint movimentos_obra_obrigatoria check (obra is not null) not valid;
  end if;
end $$;
create index if not exists movimentos_mat_idx on movimentos (material);
create index if not exists movimentos_obra_idx on movimentos (obra, material);
-- LEVE E RÁPIDO: o banco soma os movimentos e manda só o resumo (1 linha por obra + material + tipo),
-- em vez de o celular baixar todos os movimentos. preco = valor médio (soma de quantidade × preço ÷ quantidade).
-- security_invoker: a view respeita as mesmas permissões (RLS) da tabela movimentos.
create or replace view movimentos_resumo with (security_invoker = true) as
  select obra, material, tipo, sum(quantidade) as quantidade,
         case when sum(quantidade) > 0 then round(sum(quantidade * coalesce(preco, 0)) / sum(quantidade), 4) else 0 end as preco,
         sum(case when preco > 0 then quantidade else 0 end) as qtd_preco      -- quantidade que entrou com preço (custo médio)
  from movimentos group by obra, material, tipo;
-- último preço pago de cada material (qualquer obra): base da lista de compras e do orçamento
create or replace view material_ultimo_preco with (security_invoker = true) as
  select distinct on (material) material, preco from movimentos where tipo = 'E' and preco > 0 order by material, id desc;
grant select on movimentos_resumo, material_ultimo_preco to authenticated;

-- Modelo de 1 bloco (4 apartamentos): quanto de cada material um bloco gasta.
-- Previsto da obra = quantidade × blocos da obra × (1 + perda%), arredondado para cima.
create table if not exists modelo_bloco (
  material text primary key references materiais(nome) on update cascade on delete cascade,
  quantidade numeric(12,2) not null check (quantidade > 0),
  unidade text not null default 'UN',
  preco_ref numeric(12,4),                    -- preço da planilha (usado quando ainda não há compra registrada)
  perda numeric(5,2) check (perda >= 0),      -- % de perda só deste material (vazio = usa a perda padrão)
  ordem int
);
alter table modelo_bloco add column if not exists comprimento numeric(8,3) check (comprimento > 0);   -- peça com tamanho: preco_ref é por metro
-- Ajustes gerais (ex.: perda_padrao = 5 → 5%)
create table if not exists parametros (
  chave text primary key,
  valor numeric not null
);
-- Listas de compras guardadas
create table if not exists listas_compra (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  criado_por text,
  obra text not null,
  nome text not null,
  com_precos boolean not null default true,
  itens jsonb not null default '[]',          -- [{"material": "LAJE", "unidade": "M²", "quantidade": 20, "preco": 85}, ...]
  total numeric(14,2) not null default 0
);
-- lista marcada como comprada: os itens entram como entrada no estoque da obra (uma vez só)
alter table listas_compra add column if not exists comprada_em timestamptz;
alter table listas_compra add column if not exists comprada_por text;
alter table listas_compra add column if not exists fornecedor text not null default '';
-- TODOIST: cada lista marcada como comprada entra nesta fila; o banco envia ao Todoist (ver o fim do arquivo)
create table if not exists todoist_fila (
  id bigint generated always as identity primary key,
  lista_id bigint,
  obra text not null,
  projeto text not null,                 -- nome do projeto no Todoist (do cadastro da obra)
  titulo text not null,
  descricao text not null default '',
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  task_id text,
  tentativas int not null default 0,
  erro text
);
create table if not exists todoist_destinos (       -- projeto e seção já encontrados no Todoist (evita procurar toda vez)
  projeto text primary key,
  project_id text not null,
  section_id text not null,
  atualizado_em timestamptz not null default now()
);
alter table todoist_destinos enable row level security;   -- sem regras: o site não lê nem altera
alter table todoist_fila add column if not exists req_id bigint;              -- pedido enviado (pg_net), confirmado no minuto seguinte
alter table todoist_destinos alter column section_id drop not null;           -- seção sendo criada
alter table todoist_destinos add column if not exists sec_req bigint;
alter table todoist_fila add column if not exists entrega_id bigint;          -- entrega de material (Compras › Entregas)

-- ----------------------------------------------------------------------------
-- 4b-2) FORNECEDORES E COTAÇÕES (menu Obras › Cotações)
--     A lista de compras vai para 3 a 5 fornecedores (link ou WhatsApp). Cada um responde preço e prazo
--     por item numa página própria, sem login (cotacao_resposta.html, pelo código secreto do link).
--     O sistema monta o quadro comparativo; ao fechar, os itens entram no estoque com o preço escolhido.
-- ----------------------------------------------------------------------------
create table if not exists fornecedores (
  id bigint generated always as identity primary key,
  nome text not null unique,
  telefone text not null default '',          -- WhatsApp com DDD
  email text not null default '',
  contato text not null default '',
  categorias text not null default '',        -- o que vende (texto livre)
  obs text not null default '',
  criado_em timestamptz not null default now()
);
alter table fornecedores add column if not exists removido_em timestamptz;   -- apagado (tinha cotação): some das listas, o histórico continua
create table if not exists cotacoes (
  id bigint generated always as identity primary key,
  obra text not null,
  nome text not null,
  itens jsonb not null default '[]',          -- [{"material": "CIMENTO", "unidade": "SACO", "quantidade": 50}, ...]
  lista_id bigint references listas_compra(id) on delete set null,
  prazo_resposta date,
  status text not null default 'aberta' check (status in ('aberta', 'fechada', 'cancelada')),
  escolhas jsonb,                             -- {"CIMENTO": id do fornecedor escolhido, ...}
  criado_por text,
  criado_em timestamptz not null default now(),
  fechada_em timestamptz,
  fechada_por text
);
create index if not exists cotacoes_idx on cotacoes (criado_em desc);
alter table cotacoes add column if not exists valores jsonb;        -- {"CIMENTO": 39.9, ...} valor a pagar digitado (quando é diferente do preço do fornecedor)
alter table cotacoes add column if not exists compra jsonb;         -- foto da compra fechada: [{material, unidade, quantidade, base, preco, fornecedor}], frete
alter table listas_compra add column if not exists entregue_em timestamptz;   -- Compras › Comprados: material chegou
alter table listas_compra add column if not exists entregue_por text;
create table if not exists cotacao_fornecedores (
  id bigint generated always as identity primary key,
  cotacao_id bigint not null references cotacoes on delete cascade,
  fornecedor_id bigint not null references fornecedores on delete restrict,
  token uuid not null unique default gen_random_uuid(),   -- código secreto do link do fornecedor
  enviado_em timestamptz,
  respondido_em timestamptz,
  respondido_por text,                        -- vazio = o próprio fornecedor pelo link
  respostas jsonb not null default '{}',      -- {"CIMENTO": {"preco": 38.5, "prazo": 2, "obs": ""}, ...}
  frete numeric(12,2) not null default 0,
  pagamento text not null default '',
  obs text not null default '',
  unique (cotacao_id, fornecedor_id)
);
create index if not exists cotacao_fornecedores_cot_idx on cotacao_fornecedores (cotacao_id);
create index if not exists listas_compra_idx on listas_compra (criado_em desc);

-- "Apelidos" aprendidos na lista de materiais: o que foi digitado -> material do cadastro
create table if not exists material_apelidos (
  texto text primary key,
  material text not null references materiais(nome) on update cascade on delete cascade,
  atualizado_em timestamptz not null default now()
);


-- ----------------------------------------------------------------------------
-- 4a) MATERIAL (areia, arisco, brita, pedra, aterro): chegada por obra e pagamento ao fornecedor
-- ----------------------------------------------------------------------------
create table if not exists material_precos (
  material text primary key,
  preco numeric(12,2) not null check (preco >= 0),   -- preço por carrada
  ordem int
);
create table if not exists material_entregas (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),       -- data e hora da chegada (sempre a do momento do registro)
  criado_por text,
  obra text not null,
  fornecedor text not null,
  material text not null,
  quantidade numeric(10,2) not null check (quantidade > 0),   -- carradas
  preco numeric(12,2) not null check (preco >= 0),            -- preço do dia (não muda se a tabela mudar)
  observacao text not null default '',
  pago_em timestamptz,
  pago_por text
);
-- unidade do preço: 'carrada' (areia, brita…) ou saco, milheiro, m², lata… (cimento, gesso, telha, tijolo, cerâmica, tinta)
alter table material_entregas add column if not exists unidade text not null default 'carrada';
create index if not exists material_entregas_idx on material_entregas (obra, criado_em desc);
-- Pedido → chegada → pagamento: a entrega nasce como SOLICITADA (criado_em = data do pedido, chegada_em vazio).
-- Quando o material chega, clica em "Chegou": chegada_em = agora, entra no estoque e vai para Compras › Pagamentos.
-- Entregas registradas antes desta regra já tinham chegado: chegada = data do registro (feito uma vez só, ao criar a coluna).
-- vários itens no mesmo pedido: as linhas do pedido têm o mesmo "pedido" (chegam juntas ou item por item)
alter table material_entregas add column if not exists pedido text;
create index if not exists material_entregas_pedido_idx on material_entregas (pedido);
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'material_entregas' and column_name = 'chegada_em') then
    alter table material_entregas add column chegada_em timestamptz, add column chegada_por text;
    update material_entregas set chegada_em = criado_em, chegada_por = criado_por;
  end if;
end $$;

-- Compras: o material entra no estoque da obra JÁ NA CHEGADA (quando a entrega é registrada), porque já está na obra.
-- Vale para carradas (areia, brita, arisco…) e outros fornecedores (cimento, gesso, telha…). Pagar controla só o dinheiro.
-- Entrega excluída: a entrada no estoque sai junto. Entrega corrigida: a entrada acompanha.
-- Cada entrada leva a nota "Compras: entrega nº X" (é assim que uma não entra duas vezes).
drop trigger if exists entrega_paga_no_estoque on material_entregas;
drop function if exists entrega_paga_no_estoque();
create or replace function entrega_no_estoque() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- só entra no estoque o que CHEGOU (chegada_em preenchido); pedido ainda não chegou = nada no estoque
  if tg_op = 'DELETE' then
    delete from movimentos where nota = 'Compras: entrega nº ' || old.id;
    return null;
  end if;
  if new.chegada_em is null then
    delete from movimentos where nota = 'Compras: entrega nº ' || new.id;
    return null;
  end if;
  insert into materiais (nome, categoria) values (new.material, 'MATERIAL') on conflict (nome) do nothing;
  if tg_op = 'INSERT' or old.chegada_em is null then
    insert into movimentos (tipo, material, quantidade, preco, fornecedor, nota, obra, usuario, criado_em)
    values ('E', new.material, new.quantidade, new.preco, new.fornecedor, 'Compras: entrega nº ' || new.id, new.obra,
            coalesce(new.chegada_por, new.criado_por, 'Compras'), new.chegada_em);
  else
    update movimentos set material = new.material, quantidade = new.quantidade, preco = new.preco, fornecedor = new.fornecedor, obra = new.obra, criado_em = new.chegada_em
    where nota = 'Compras: entrega nº ' || new.id;
  end if;
  return null;
end $$;
-- "Chegou": data e hora vêm do banco (não do celular) e o nome de quem clicou também
create or replace function entrega_chegada_quem() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.chegada_em is not null and old.chegada_em is null then
    new.chegada_em := now();
    if auth.uid() is not null then new.chegada_por := coalesce((select nome from perfis where id = auth.uid()), new.chegada_por); end if;
  elsif new.chegada_em is null then
    if old.pago_em is not null then raise exception 'Entrega já paga: desfaça o pagamento antes.'; end if;
    new.chegada_por := null;
  end if;
  return new;
end $$;
drop trigger if exists entrega_chegada_quem on material_entregas;
create trigger entrega_chegada_quem before update of chegada_em on material_entregas for each row execute function entrega_chegada_quem();
-- Marcar entrega como paga (ou desfazer): só o admin e quem tem paga_entregas (Irisvan e Tiago). O nome de quem marcou é gravado pelo banco.
create or replace function entrega_pagamento_quem() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pago_em is distinct from old.pago_em and auth.uid() is not null
     and not coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false) then
    raise exception 'Só o Irisvan e o Tiago podem marcar entregas como pagas.';
  end if;
  if new.pago_em is not null and old.pago_em is null and auth.uid() is not null then
    new.pago_por := coalesce((select nome from perfis where id = auth.uid()), new.pago_por);
  end if;
  return new;
end $$;
drop trigger if exists entrega_pagamento_quem on material_entregas;
create trigger entrega_pagamento_quem before update of pago_em on material_entregas for each row execute function entrega_pagamento_quem();
-- Fornecedores: só o Irisvan e o Tiago (admin ou paga_entregas) apagam (de vez ou marcando removido_em)
create or replace function fornecedor_apagar_quem() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false)
     and (tg_op = 'DELETE' or new.removido_em is distinct from old.removido_em) then
    raise exception 'Só o Irisvan e o Tiago podem apagar fornecedores.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists fornecedor_apagar_quem on fornecedores;
create trigger fornecedor_apagar_quem before update of removido_em or delete on fornecedores for each row execute function fornecedor_apagar_quem();
-- ↩ Desfazer uma compra feita pela cotação (Irisvan e Tiago): tira as entradas do estoque, a cotação volta a "aberta"
-- (com os valores e escolhas guardados) e a lista volta a "não comprada". A tarefa já criada no Todoist não é apagada.
create or replace function desfazer_compra(p_cotacao bigint) returns text
language plpgsql security definer set search_path = public as $$
declare c cotacoes; n int; td boolean := false;
begin
  if not coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false) then
    raise exception 'Só o Irisvan e o Tiago podem desfazer uma compra.';
  end if;
  select * into c from cotacoes where id = p_cotacao for update;
  if c.id is null or c.status <> 'fechada' then raise exception 'Esta cotação não está como comprada.'; end if;
  delete from movimentos where tipo = 'E' and obra = c.obra and nota = 'Cotação: ' || c.nome
    and criado_em between coalesce(c.fechada_em, now()) - interval '15 minutes' and coalesce(c.fechada_em, now()) + interval '15 minutes';
  get diagnostics n = row_count;
  update cotacoes set status = 'aberta', compra = null, fechada_em = null, fechada_por = null where id = c.id;
  if c.lista_id is not null then
    update listas_compra set comprada_em = null, comprada_por = null, fornecedor = '', entregue_em = null, entregue_por = null where id = c.lista_id;
    select exists (select 1 from todoist_fila where lista_id = c.lista_id and (enviado_em is not null or req_id is not null)) into td;
    delete from todoist_fila where lista_id = c.lista_id and enviado_em is null and req_id is null;   -- ainda não foi: não vai mais
  end if;
  return n || ' itens tirados do estoque' || case when td then '; a tarefa do Todoist já tinha sido criada (apague lá se quiser)' else '' end;
end $$;
revoke all on function desfazer_compra(bigint) from public, anon;
grant execute on function desfazer_compra(bigint) to authenticated;
-- ↩ Desfazer compra marcada direto na lista (antes da cotação): tira as entradas lançadas na hora e a lista volta a "não comprada"
create or replace function desfazer_compra_lista(p_lista bigint) returns text
language plpgsql security definer set search_path = public as $$
declare l listas_compra; n int; td boolean;
begin
  if not coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false) then
    raise exception 'Só o Irisvan e o Tiago podem desfazer uma compra.';
  end if;
  select * into l from listas_compra where id = p_lista for update;
  if l.id is null or l.comprada_em is null then raise exception 'Esta lista não está como comprada.'; end if;
  if exists (select 1 from cotacoes where lista_id = l.id and status = 'fechada') then raise exception 'Esta compra foi feita pela cotação: use "Voltar p/ cotação".'; end if;
  delete from movimentos m where m.tipo = 'E' and m.obra = l.obra and m.nota = '' and m.usuario is not distinct from l.comprada_por
    and m.material in (select i->>'material' from jsonb_array_elements(l.itens) i)
    and m.criado_em between l.comprada_em - interval '15 minutes' and l.comprada_em + interval '15 minutes';
  get diagnostics n = row_count;
  update listas_compra set comprada_em = null, comprada_por = null, fornecedor = '', entregue_em = null, entregue_por = null where id = l.id;
  select exists (select 1 from todoist_fila where lista_id = l.id and (enviado_em is not null or req_id is not null)) into td;
  delete from todoist_fila where lista_id = l.id and enviado_em is null and req_id is null;
  return n || ' itens tirados do estoque' || case when td then '; a tarefa do Todoist já tinha sido criada (apague lá se quiser)' else '' end;
end $$;
revoke all on function desfazer_compra_lista(bigint) from public, anon;
grant execute on function desfazer_compra_lista(bigint) to authenticated;

drop trigger if exists entrega_no_estoque on material_entregas;
create trigger entrega_no_estoque after insert or update or delete on material_entregas
  for each row execute function entrega_no_estoque();

-- materiais que entraram pelas compras ficam na categoria MATERIAL (antes era COMPRAS)
update materiais set categoria = 'MATERIAL' where categoria = 'COMPRAS';

-- entregas registradas antes desta regra (pagas ou não): entram no estoque uma vez só
insert into materiais (nome, categoria) select distinct material, 'MATERIAL' from material_entregas on conflict (nome) do nothing;
insert into movimentos (tipo, material, quantidade, preco, fornecedor, nota, obra, usuario, criado_em)
select 'E', e.material, e.quantidade, e.preco, e.fornecedor, 'Compras: entrega nº ' || e.id, e.obra, coalesce(e.criado_por, 'Compras'), e.chegada_em
from material_entregas e
where e.chegada_em is not null and not exists (select 1 from movimentos m where m.nota = 'Compras: entrega nº ' || e.id);
insert into material_precos (material, preco, ordem) select * from (values
  ('AREIA GROSSA', 1000, 1), ('ARISCO', 600, 2), ('BRITA 1/2', 1350, 3), ('BRITA 5/8', 1250, 4), ('PEDRA', 1100, 5), ('ATERRO', 300, 6)
) v where not exists (select 1 from material_precos)
on conflict (material) do nothing;

-- Lista de compras: material que JÁ FOI COMPRADO FORA DO SISTEMA (antes de usar o app, ou sem registrar).
-- Conta como comprado na lista de compras da obra, mas NÃO entra no estoque.
create table if not exists compras_fora (
  obra text not null,
  material text not null,
  quantidade numeric(12,2) not null check (quantidade > 0),
  criado_por text,
  criado_em timestamptz not null default now(),
  primary key (obra, material)
);

-- ----------------------------------------------------------------------------
-- 4b) VISTORIA (termo de vistoria de unidade, com assinaturas e PDF guardado)
-- ----------------------------------------------------------------------------
create table if not exists vistorias (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  criado_por text,
  obra text not null,                         -- empreendimento (texto livre)
  unidade text not null,
  cliente text not null,
  data date not null,
  marcacoes jsonb not null default '{}',      -- {"Sala|Elétrica": "C", "WC|Hidráulica": "NC", ...}
  observacoes jsonb not null default '{}',    -- {"WC|Hidráulica": "REGISTRO PINGANDO", ...}
  total_nc int not null default 0,
  assinatura_cliente text,                    -- imagem da assinatura (PNG)
  assinatura_responsavel text,
  pdf text,                                   -- caminho do PDF no espaço "vistorias"
  enviado_retrabalhos_em timestamptz
);
create index if not exists vistorias_idx on vistorias (criado_em desc);


-- ----------------------------------------------------------------------------
-- 4b2) ENTREGA DE CHAVES (termo de recebimento ligado a uma vistoria guardada)
--      Nome do cliente, unidade e data da vistoria vêm da vistoria (não são copiados).
-- ----------------------------------------------------------------------------
create table if not exists entregas_chaves (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  criado_por text,
  vistoria_id bigint not null references vistorias(id) on delete restrict,
  obra text not null,                         -- para achar a versão mais nova da vistoria da mesma unidade
  unidade text not null,
  cpf text not null,
  endereco text not null,
  cidade text not null default 'Itaitinga',
  data_entrega date not null
);
create index if not exists entregas_idx on entregas_chaves (criado_em desc);

-- ----------------------------------------------------------------------------
-- 4c) RETRABALHOS (lista de pendências da obra)
-- ----------------------------------------------------------------------------
create table if not exists pendencias (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  criado_por text,
  obra text not null,
  local text not null default '',             -- Bloco 1 • Apto 101 / Área comum
  comodo text not null,
  descricao text not null,
  responsavel text not null default '',       -- pode ficar vazio só quando vem da vistoria ("a completar")
  material text not null default '',
  origem text not null default 'manual' check (origem in ('manual','vistoria')),
  vistoria_id bigint references vistorias(id) on delete set null
);
create index if not exists pendencias_obra_idx on pendencias (obra);
-- Retrabalho resolvido: data e quem resolveu (vazio = aberta). O Início e a lista contam só as abertas.
alter table pendencias add column if not exists resolvido_em timestamptz;
alter table pendencias add column if not exists resolvido_por text;

-- ----------------------------------------------------------------------------
-- 4d) FÍSICO-FINANCEIRO (contrato de mão de obra × andamento do Cronograma)
--     Contrato = valor por unidade × apartamentos da obra (blocos × 4).
--     Pesos = % de cada etapa do contrato, na ordem do arquivo fisico.js.
-- ----------------------------------------------------------------------------
create table if not exists ff_contratos (
  obra text primary key references crono_obras(nome) on update cascade on delete cascade,
  valor_unidade numeric(12,2) not null default 0 check (valor_unidade >= 0),
  pesos jsonb not null default '[3,10,15,15,10,5,15,15,5,5,2]',
  atualizado_em timestamptz not null default now()
);
create table if not exists ff_medicoes (
  id bigint generated always as identity primary key,
  obra text not null references crono_obras(nome) on update cascade on delete cascade,
  data date not null default current_date,
  descricao text not null default '',
  etapa int not null check (etapa between 0 and 10),
  valor numeric(12,2) not null check (valor > 0),
  usuario text,
  criado_em timestamptz not null default now()
);

-- Pesos do Cronograma = pesos do contrato da obra (Físico-Financeiro). O banco recalcula sozinho a cada mudança no contrato.
-- As 11 etapas do contrato viram os 13 setores do Cronograma; etapa com 2 setores divide o peso pela quantidade de itens de cada setor.
-- Obra sem contrato: pesos padrão do contrato (3/10/15/15/10/5/15/15/5/5/2). (A tabela antiga crono_pesos não é mais usada.)
create table if not exists crono_pesos_obra (
  obra text not null references crono_obras(nome) on update cascade on delete cascade,
  setor int not null,
  peso numeric(8,4) not null default 0,
  primary key (obra, setor)
);
create or replace function sincronizar_pesos_obra(p_obra text) returns void
language plpgsql security definer set search_path = public as $$
declare
  mapa   constant jsonb := '[[0],[1],[2],[3],[5],[6],[9,10],[4,8],[11],[7],[12]]';   -- etapa do contrato -> setores (ordem do fisico.js)
  itens  constant jsonb := '[6,11,8,4,5,4,7,9,6,7,2,2,4]';                          -- itens de cada setor (ordem do setores.js)
  padrao constant jsonb := '[3,10,15,15,10,5,15,15,5,5,2]';
  pes jsonb; i int; s jsonb; tot numeric;
begin
  delete from crono_pesos_obra where obra = p_obra;
  if not exists (select 1 from crono_obras where nome = p_obra) then return; end if;
  select pesos into pes from ff_contratos where obra = p_obra;
  if pes is null or jsonb_typeof(pes) <> 'array' or jsonb_array_length(pes) <> 11 then pes := padrao; end if;
  for i in 0..10 loop
    select sum((itens ->> (x::int))::numeric) into tot from jsonb_array_elements_text(mapa -> i) x;
    for s in select * from jsonb_array_elements(mapa -> i) loop
      insert into crono_pesos_obra (obra, setor, peso)
      values (p_obra, (s::text)::int, coalesce((pes ->> i)::numeric, 0) * (itens ->> ((s::text)::int))::numeric / tot)
      on conflict (obra, setor) do update set peso = crono_pesos_obra.peso + excluded.peso;
    end loop;
  end loop;
end $$;
create or replace function contrato_pesos_no_cronograma() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform sincronizar_pesos_obra(case when tg_op = 'DELETE' then old.obra else new.obra end);
  return null;
end $$;
drop trigger if exists contrato_pesos_no_cronograma on ff_contratos;
create trigger contrato_pesos_no_cronograma after insert or update of pesos or delete on ff_contratos
  for each row execute function contrato_pesos_no_cronograma();
create or replace function obra_nova_pesos() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform sincronizar_pesos_obra(new.nome); return null; end $$;
drop trigger if exists obra_nova_pesos on crono_obras;
create trigger obra_nova_pesos after insert on crono_obras for each row execute function obra_nova_pesos();
-- obras que já existem: calcula agora (sem mostrar resultado no SQL Editor)
do $$ begin perform sincronizar_pesos_obra(nome) from crono_obras; end $$;
create index if not exists ff_medicoes_obra_idx on ff_medicoes (obra, data);

-- ----------------------------------------------------------------------------
-- 4e) DOCUMENTAÇÃO DA OBRA (certidão, ITBI, alvará, habite-se…). A lista e a ordem ficam no comum.js (DOCUMENTOS).
--     Uma linha por obra + documento; sem linha = pendente. status: andamento | ok | na (não se aplica).
--     Dependências entre documentos e prazo médio de cada um: DOC_DEPENDE e DOC_PRAZO no comum.js.
-- ----------------------------------------------------------------------------
create table if not exists docs_obra (
  obra text not null,
  doc text not null,
  status text check (status in ('andamento','ok','na')),
  obs text not null default '',
  atualizado_em timestamptz not null default now(),
  atualizado_por text,
  primary key (obra, doc)
);
-- previsão de sair (data), preenchida ao marcar "Em andamento"; o sino do Início avisa quando passa da data
alter table docs_obra add column if not exists previsao date;
-- valor gasto com o documento (taxas, guias, cartório…), lançado na Documentação
alter table docs_obra add column if not exists valor numeric(12,2) check (valor >= 0);
-- despachante: valor por bloco de cada obra (sem linha = padrão R$ 2.000,00); total = valor por bloco × blocos da obra
create table if not exists docs_despachante (
  obra text primary key,
  valor_bloco numeric(12,2) not null default 2000 check (valor_bloco >= 0),
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);
-- serviços extras da documentação (topografia, sondagem, cópias…): nome + valor, somam no total da Documentação
create table if not exists docs_extras (
  id bigint generated always as identity primary key,
  obra text not null,
  servico text not null,
  valor numeric(12,2) not null check (valor >= 0),
  criado_em timestamptz not null default now(),
  criado_por text
);
create index if not exists docs_extras_obra_idx on docs_extras (obra);

-- ----------------------------------------------------------------------------
-- 4f) LOCAÇÕES (andaimes, plataformas, escoras, betoneira… alugados por mês)
--     Pedido → chegada de cada item (começa a contar) → devolução (para de contar) → valor a pagar → pago.
--     cobranca: 'mes' = cada 30 dias iniciados conta 1 mês inteiro | 'dia' = proporcional aos dias (valor ÷ 30 × dias).
-- ----------------------------------------------------------------------------
create table if not exists loc_itens (
  id bigint generated always as identity primary key,
  nome text not null unique,
  valor_mensal numeric(12,2) not null default 0,
  ordem int not null default 0
);
create table if not exists loc_pedidos (
  id bigint generated always as identity primary key,
  obra text not null,
  fornecedor text not null default 'GALPÃO DA CONSTRUÇÃO',
  cobranca text not null default 'mes' check (cobranca in ('mes','dia')),
  obs text not null default '',
  criado_em timestamptz not null default now(),
  criado_por text,
  pago_em timestamptz,
  pago_por text
);
create table if not exists loc_pedido_itens (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references loc_pedidos on delete cascade,
  item text not null,
  quantidade numeric(10,2) not null check (quantidade > 0),
  valor_mensal numeric(12,2) not null default 0,    -- preço do dia do pedido (mudar a tabela não muda pedidos antigos)
  chegou_em date,
  devolvido_em date
);
create index if not exists loc_pedido_itens_ped_idx on loc_pedido_itens (pedido_id);
-- Cobrança mensal: a cada 30 dias da primeira chegada o mês do pedido fecha e vai para pagamento.
-- Cada linha = um fechamento pago (até a data "ate"); o valor do próximo = custo até o novo fechamento − o que já foi pago.
create table if not exists loc_pagamentos (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references loc_pedidos on delete cascade,
  ate date not null,
  valor numeric(12,2) not null check (valor >= 0),
  pago_em timestamptz not null default now(),
  pago_por text,
  unique (pedido_id, ate)
);
create index if not exists loc_pedidos_obra_idx on loc_pedidos (obra);
-- tabela do Galpão da Construção (valores mensais por unidade); só entra o que ainda não existe
insert into loc_itens (nome, valor_mensal, ordem) values
  ('ANDAIME 1,00 M', 9, 1), ('ANDAIME 1,50 M', 9, 2), ('PLATAFORMA 1,00 M', 9, 3), ('PLATAFORMA 1,50 M', 9, 4),
  ('ESCORA P3', 9, 5), ('BETONEIRA 400 L', 350, 6), ('PENEIRA ELÉTRICA', 250, 7)
on conflict (nome) do nothing;

-- ----------------------------------------------------------------------------
-- 4g) ORÇAMENTOS (previsão do custo da obra antes de começar: terreno, documentação, material, mão de obra,
--     locações, containers, ferramentas…). Tudo o que foi digitado fica em "dados"; "total" é o valor calculado.
-- ----------------------------------------------------------------------------
-- ----------------------------------------------------------------------------
-- VENDAS (menu Vendas): obra entregue (Obras › Entregues) entra para venda, unidade por unidade.
-- Preço de tabela, comissão do corretor, sinal/entrada; ao vender: preço de fato, comprador (nome e CPF).
-- O comprador já aparece na Vistoria (cliente) e na Entrega de chaves (CPF).
-- ----------------------------------------------------------------------------
create table if not exists vendas (
  id bigint generated always as identity primary key,
  obra text not null references crono_obras(nome) on update cascade on delete cascade,
  unidade text not null,                      -- "Bloco 1 • Apto 101" (o mesmo nome da Vistoria e da Entrega de chaves)
  preco_tabela numeric(14,2),
  comissao_pct numeric(5,2) not null default 0 check (comissao_pct between 0 and 100),
  corretor text not null default '',
  tem_sinal boolean not null default false,
  sinal numeric(14,2) not null default 0,
  sinal_em date,
  vendido boolean not null default false,
  preco_venda numeric(14,2),
  vendido_em date,
  comprador text not null default '',
  cpf text not null default '' check (cpf = '' or cpf ~ '^[0-9]{11}$'),
  telefone text not null default '',
  obs text not null default '',
  atualizado_em timestamptz not null default now(),
  atualizado_por text,
  unique (obra, unidade)
);
-- Vendas › Disponibilidade (tabela que vai para os corretores): situação de cada unidade, laudo, sinal da tabela, tipologia e área.
-- status (quando não vendida): disp = disponível | res = reservada | breve = ainda não liberada. vendido = true manda sobre o status.
alter table vendas add column if not exists status text;
update vendas set status = case when tem_sinal and not vendido then 'res' else 'disp' end where status is null;
alter table vendas alter column status set default 'disp';
alter table vendas alter column status set not null;
do $$ begin alter table vendas add constraint vendas_status_check check (status in ('disp', 'res', 'breve')); exception when duplicate_object then null; end $$;
alter table vendas add column if not exists laudo numeric(14,2);            -- valor de avaliação do banco (financiamento)
alter table vendas add column if not exists sinal_tabela numeric(14,2);     -- sinal pedido para reservar/vender (o da tabela)
alter table vendas add column if not exists tipologia text;                 -- vazio = 101/102 Térreo, 201/202 Superior
alter table vendas add column if not exists area numeric(8,2);              -- vazio = área padrão do empreendimento
alter table vendas add column if not exists reservado_ate date;             -- reserva vencida: o sino do Início avisa
-- Vendas › Vendas (a planilha de vendas): pagamento de cada unidade vendida. Total a receber = entradas + financiamento + taxa.
alter table vendas add column if not exists entrada1 numeric(14,2);
alter table vendas add column if not exists entrada2 numeric(14,2);
alter table vendas add column if not exists entrada3 numeric(14,2);
alter table vendas add column if not exists financiamento numeric(14,2);
alter table vendas add column if not exists taxa numeric(14,2);
alter table vendas add column if not exists contrato_ok boolean not null default false;      -- contrato assinado
alter table vendas add column if not exists recebido boolean not null default false;         -- dinheiro recebido ("ok" da planilha)
alter table vendas add column if not exists valor_lim_credito boolean not null default false; -- valor da venda = limite de crédito aprovado
alter table vendas add column if not exists obs_pagto text not null default '';               -- ex.: "descontar 1 mil da comissão do corretor"
-- Dados do empreendimento para a tabela dos corretores: cabeçalho, observações, logo, fotos e plantas (espaço de arquivos "vendas", público)
-- token = código do link dos corretores (sem login, só leitura, sem dados de comprador)
create table if not exists vendas_emp (
  obra text primary key references crono_obras(nome) on update cascade on delete cascade,
  nome_blocos text not null default '',
  bairro text not null default '',
  cidade text not null default '',
  loteamento text not null default '',
  entrega text not null default '',
  area_padrao numeric(8,2),
  obs text not null default '',
  logo text,
  fotos jsonb not null default '[]',
  plantas jsonb not null default '[]',
  token uuid unique,
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);
alter table vendas_emp add column if not exists blocos_letra boolean not null default false;   -- blocos com letra (BLOCO A, B, C…)
create table if not exists orcamentos (
  id bigint generated always as identity primary key,
  nome text not null,
  dados jsonb not null default '{}',
  total numeric(14,2) not null default 0,
  obra_criada text,                       -- quando o orçamento virou obra (Obras › Cadastro)
  criado_em timestamptz not null default now(),
  criado_por text,
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);

-- ----------------------------------------------------------------------------
-- 5) USUÁRIOS E PERMISSÕES
--    Cada usuário criado em Authentication > Users ganha uma linha em "perfis".
--    Níveis por página: 'nenhum' (não entra) | 'ver' (só visualiza) | 'editar'
-- ----------------------------------------------------------------------------
create table if not exists perfis (
  id uuid primary key references auth.users on delete cascade,
  email text,
  nome text,
  nome text
);
-- uma coluna de permissão por módulo (para um módulo novo, basta acrescentar o nome na lista)
do $$ declare m text; begin
  foreach m in array array['folha','prestacao','cronograma','estoque','retrabalhos','vistoria','entrega','material','fisico','documentacao','locacoes','orcamentos','vendas'] loop
    execute format('alter table perfis add column if not exists %I text not null default ''nenhum'' check (%I in (''nenhum'',''ver'',''editar''))', m, m);
  end loop;
end $$;

-- administrador do sistema: só ele renomeia ou apaga materiais do Estoque
alter table perfis add column if not exists admin boolean not null default false;
-- quem pode marcar as entregas de material como pagas (Compras › Entregas): o admin e quem tiver paga_entregas = true
alter table perfis add column if not exists paga_entregas boolean not null default false;

create or replace function novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis (id, email, nome) values (new.id, new.email, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function novo_usuario();

-- usuários que já existiam antes deste script
insert into perfis (id, email, nome) select id, email, split_part(email, '@', 1) from auth.users on conflict (id) do nothing;

create or replace function nivel_modulo(modulo text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select n from (select to_jsonb(p) ->> modulo as n from perfis p where p.id = auth.uid()) x
                   where n in ('nenhum','ver','editar')), 'nenhum') $$;
create or replace function pode_ver_modulo(modulo text) returns boolean
language sql stable security definer set search_path = public as $$ select nivel_modulo(modulo) <> 'nenhum' $$;
create or replace function eh_admin() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce((select admin from perfis where id = auth.uid()), false) $$;
create or replace function pode_editar_modulo(modulo text) returns boolean
language sql stable security definer set search_path = public as $$ select nivel_modulo(modulo) = 'editar' $$;

-- ----------------------------------------------------------------------------
-- 6) SEGURANÇA (RLS): o próprio banco barra quem não tem permissão
-- ----------------------------------------------------------------------------
-- Segurança (RLS) ligada em todas as tabelas, uma por uma (o Supabase só reconhece assim e deixa de mostrar o aviso de RLS)
alter table obras enable row level security;
alter table categorias enable row level security;
alter table lancamentos enable row level security;
alter table caixa enable row level security;
alter table quinzenas enable row level security;
alter table funcionarios_quinzena enable row level security;
alter table pontos enable row level security;
alter table funcionarios enable row level security;
alter table terceirizados enable row level security;
alter table terceiro_servicos enable row level security;
alter table terceiro_pendencias enable row level security;
alter table crono_obras enable row level security;
alter table crono_status enable row level security;
alter table crono_pesos enable row level security;
alter table historico enable row level security;
alter table materiais enable row level security;
alter table movimentos enable row level security;
alter table modelo_bloco enable row level security;
alter table parametros enable row level security;
alter table listas_compra enable row level security;
alter table fornecedores enable row level security;
alter table cotacoes enable row level security;
alter table cotacao_fornecedores enable row level security;
alter table material_apelidos enable row level security;
alter table material_precos enable row level security;
alter table material_entregas enable row level security;
alter table compras_fora enable row level security;
alter table vistorias enable row level security;
alter table entregas_chaves enable row level security;
alter table pendencias enable row level security;
alter table ff_contratos enable row level security;
alter table ff_medicoes enable row level security;
alter table crono_pesos_obra enable row level security;
alter table docs_obra enable row level security;
alter table docs_despachante enable row level security;
alter table docs_extras enable row level security;
alter table loc_itens enable row level security;
alter table loc_pedidos enable row level security;
alter table loc_pedido_itens enable row level security;
alter table loc_pagamentos enable row level security;
alter table vendas enable row level security;
alter table vendas_emp enable row level security;
alter table bombeiro_contratos enable row level security;
alter table bombeiro_pagamentos enable row level security;
alter table todoist_fila enable row level security;
alter table orcamentos enable row level security;
alter table perfis enable row level security;

-- Tabela -> módulo que dá acesso. Ver: nível 'ver' ou 'editar'. Alterar: só 'editar'.
-- (select pode_...()) faz o banco conferir a permissão uma vez por consulta, e não uma vez por linha.
do $$ declare
  -- tabela -> módulo que dá acesso
  acesso constant jsonb := '{
    "quinzenas": "folha", "funcionarios_quinzena": "folha", "pontos": "folha", "funcionarios": "folha",
    "terceirizados": "folha", "terceiro_servicos": "folha", "terceiro_pendencias": "folha", "bombeiro_contratos": "folha", "bombeiro_pagamentos": "folha",
    "obras": "prestacao", "categorias": "prestacao", "lancamentos": "prestacao", "caixa": "prestacao", "comprovantes": "prestacao", "prestacoes": "prestacao", "prestacao_recebimentos": "prestacao",
    "crono_obras": "cronograma", "crono_status": "cronograma", "crono_pesos": "cronograma", "crono_pesos_obra": "cronograma",
    "materiais": "estoque", "movimentos": "estoque", "material_apelidos": "estoque",
    "modelo_bloco": "estoque", "parametros": "estoque", "listas_compra": "material", "compras_fora": "material",
    "material_precos": "material", "material_entregas": "material",
    "fornecedores": "material", "cotacoes": "material", "cotacao_fornecedores": "material", "todoist_fila": "material",
    "ff_contratos": "fisico", "ff_medicoes": "fisico",
    "vistorias": "vistoria", "entregas_chaves": "entrega", "pendencias": "retrabalhos",
    "docs_obra": "documentacao", "docs_despachante": "documentacao", "docs_extras": "documentacao",
    "loc_itens": "locacoes", "loc_pedidos": "locacoes", "loc_pedido_itens": "locacoes", "loc_pagamentos": "locacoes",
    "orcamentos": "orcamentos", "vendas": "vendas", "vendas_emp": "vendas"}';
  p record; t text;
begin
  -- apaga as regras antigas destas tabelas e das fotos/PDFs, e cria de novo
  for p in select schemaname, tablename, policyname from pg_policies
           where (schemaname = 'public' and (acesso ? tablename or tablename in ('perfis', 'historico')))
              or (schemaname = 'storage' and tablename = 'objects' and (policyname like 'tmc %' or policyname like 'logado %' or policyname like 'entrega %'
                                                                         or policyname in ('envia comprovantes', 'apaga comprovantes')))
  loop execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename); end loop;

  for t in select jsonb_object_keys(acesso) loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "ver %1$s" on %1$I for select to authenticated using ((select pode_ver_modulo(%2$L)))', t, acesso ->> t);
    execute format('create policy "alterar %1$s" on %1$I for all to authenticated using ((select pode_editar_modulo(%2$L))) with check ((select pode_editar_modulo(%2$L)))', t, acesso ->> t);
  end loop;
end $$;

-- Tabelas de cópia de segurança (crono_status_sem_obra, crono_status_antigo…): RLS ligado e sem regras,
-- assim o site não lê nem altera; só dá para consultar pelo SQL Editor do Supabase.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public'
           and (tablename = 'crono_status_sem_obra' or tablename like 'crono_status_antigo%') loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

alter table perfis enable row level security;
create policy "ver proprio perfil" on perfis for select to authenticated using (id = (select auth.uid()));

-- Materiais do Estoque: editores cadastram; renomear e apagar só o administrador
-- Modelo do bloco: todos que usam leem (Estoque, Compras, Orçamentos); só o Irisvan e o Tiago (admin ou paga_entregas) alteram
drop policy "alterar modelo_bloco" on modelo_bloco;
create policy "admin altera modelo" on modelo_bloco for all to authenticated
  using ((select coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false)))
  with check ((select coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false)));
-- perda padrão do modelo (parametros): o Tiago também altera
drop policy if exists "tiago altera parametros" on parametros;
create policy "tiago altera parametros" on parametros for all to authenticated
  using ((select coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false)))
  with check ((select coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false)));
drop policy "alterar materiais" on materiais;
create policy "cadastrar materiais" on materiais for insert to authenticated with check ((select pode_editar_modulo('estoque')));
create policy "admin altera materiais" on materiais for update to authenticated using ((select eh_admin())) with check ((select eh_admin()));
create policy "admin apaga materiais" on materiais for delete to authenticated using ((select eh_admin()));

-- Acessos de leitura entre módulos
-- Orçamentos usa o modelo do bloco, os preços (Estoque e Compras) e a tabela de locações
create policy "orcamentos ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve modelo" on modelo_bloco for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve parametros" on parametros for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve materiais" on materiais for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve movimentos" on movimentos for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve precos" on material_precos for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve entregas" on material_entregas for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "orcamentos ve locacoes" on loc_itens for select to authenticated using ((select pode_ver_modulo('orcamentos')));
create policy "locacoes ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('locacoes')));   -- obra do pedido de locação
create policy "documentacao ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('documentacao')));   -- lista de obras da Documentação
create policy "folha ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('folha')));
create policy "folha ve andamento" on crono_status for select to authenticated using ((select pode_ver_modulo('folha')));   -- Bombeiros: etapa liberada pelo Cronograma        -- terceirizados: obra e blocos
create policy "estoque ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('estoque')));      -- campo "obra" do lançamento
create policy "fisico ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('fisico')));      -- físico-financeiro usa o andamento
create policy "fisico ve andamento" on crono_status for select to authenticated using ((select pode_ver_modulo('fisico')));
create policy "fisico ve pesos" on crono_pesos for select to authenticated using ((select pode_ver_modulo('fisico')));
create policy "fisico ve pesos da obra" on crono_pesos_obra for select to authenticated using ((select pode_ver_modulo('fisico')));
-- página Compras (coluna "material" do perfil): lista de compras usa o modelo, os materiais e as entradas do Estoque
create policy "compras ve modelo" on modelo_bloco for select to authenticated using ((select pode_ver_modulo('material')));
create policy "compras ve parametros" on parametros for select to authenticated using ((select pode_ver_modulo('material')));
create policy "compras ve materiais" on materiais for select to authenticated using ((select pode_ver_modulo('material')));
create policy "compras ve movimentos" on movimentos for select to authenticated using ((select pode_ver_modulo('material')));
drop policy if exists "compras ve andamento" on crono_status;
create policy "compras ve andamento" on crono_status for select to authenticated using ((select pode_ver_modulo('material')));   -- avisos de compra
create policy "compras lanca entradas" on movimentos for insert to authenticated with check (tipo = 'E' and (select pode_editar_modulo('material')));
-- só o administrador apaga lançamentos do estoque (o estoquista lança, mas não apaga). Entregas apagadas em Compras
-- continuam tirando a entrada sozinhas (a função do gatilho roda como dono do banco).
drop policy if exists "so admin apaga movimentos" on movimentos;
create policy "so admin apaga movimentos" on movimentos as restrictive for delete to authenticated using ((select eh_admin()));
create policy "material ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('material')));    -- obra da entrega de material
create policy "prestacao ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('prestacao')));  -- obra do lançamento da Prestação de contas
create policy "vendas ve obras" on crono_obras for select to authenticated using ((select pode_ver_modulo('vendas')));          -- obras entregues e blocos
create policy "vistoria ve vendas" on vendas for select to authenticated using ((select pode_ver_modulo('vistoria')));        -- cliente da unidade
create policy "entrega ve vendas" on vendas for select to authenticated using ((select pode_ver_modulo('entrega')));          -- CPF do comprador
create policy "entrega ve vistorias" on vistorias for select to authenticated using ((select pode_ver_modulo('entrega')));    -- nome do cliente, data e PDF

-- Histórico: cada um vê o histórico dos módulos que acessa; registra quem edita
alter table historico enable row level security;
create policy "ver historico" on historico for select to authenticated using (pode_ver_modulo(modulo));
create policy "registrar historico" on historico for insert to authenticated with check (pode_editar_modulo(modulo));

-- Espaços de arquivos (privados) e quem pode ver / enviar / apagar em cada um
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('comprovantes', 'comprovantes', false, 5242880,  array['image/jpeg','image/png','image/webp']),   -- fotos da prestação de contas
  ('notas',        'notas',        false, 5242880,  array['image/jpeg','image/png','image/webp']),   -- fotos das notas do estoque
  ('vistorias',    'vistorias',    false, 10485760, array['application/pdf']),                       -- PDFs assinados das vistorias
  ('vendas',       'vendas',       true,  5242880,  array['image/jpeg','image/png','image/webp'])    -- fotos, plantas e logo dos empreendimentos (públicas: vão para os corretores)
on conflict (id) do nothing;

do $$ declare b record; begin
  for b in select * from (values ('comprovantes','prestacao'), ('notas','estoque'), ('vistorias','vistoria'), ('vendas','vendas')) v(espaco, modulo) loop
    execute format('create policy %I on storage.objects for select to authenticated using (bucket_id = %L and (select pode_ver_modulo(%L)))', 'tmc le ' || b.espaco, b.espaco, b.modulo);
    execute format('create policy %I on storage.objects for insert to authenticated with check (bucket_id = %L and (select pode_editar_modulo(%L)))', 'tmc envia ' || b.espaco, b.espaco, b.modulo);
    execute format('create policy %I on storage.objects for delete to authenticated using (bucket_id = %L and (select pode_editar_modulo(%L)))', 'tmc apaga ' || b.espaco, b.espaco, b.modulo);
  end loop;
end $$;
create policy "entrega le vistorias" on storage.objects for select to authenticated using (bucket_id = 'vistorias' and (select pode_ver_modulo('entrega')));

-- ----------------------------------------------------------------------------
-- 7) QUEM PODE O QUÊ
--    Níveis: 'nenhum' | 'ver' | 'editar'. Ajuste e rode este bloco de novo quando quiser.
-- ----------------------------------------------------------------------------
update perfis set nome = 'Irisvan',   folha = 'editar', prestacao = 'editar', cronograma = 'editar', estoque = 'editar',
                      retrabalhos = 'editar', vistoria = 'editar', entrega = 'editar', material = 'editar', fisico = 'editar', documentacao = 'editar', locacoes = 'editar', orcamentos = 'editar', vendas = 'editar', admin = true, paga_entregas = true where lower(email) = lower('irisvan.van100@gmail.com');
update perfis set nome = 'Antônio',   folha = 'ver',    prestacao = 'nenhum', cronograma = 'nenhum', estoque = 'nenhum', retrabalhos = 'nenhum', vistoria = 'nenhum', entrega = 'nenhum', material = 'nenhum', fisico = 'nenhum', documentacao = 'nenhum', locacoes = 'nenhum', orcamentos = 'nenhum', vendas = 'nenhum', admin = false, paga_entregas = false where lower(email) = lower('antonio@tmc.com');     -- só acompanha a Folha de ponto
update perfis set nome = 'Tatiane',   folha = 'editar', prestacao = 'nenhum', cronograma = 'nenhum', estoque = 'nenhum', retrabalhos = 'nenhum', vistoria = 'nenhum', entrega = 'nenhum', material = 'nenhum', fisico = 'nenhum', documentacao = 'nenhum', locacoes = 'nenhum', orcamentos = 'nenhum', vendas = 'nenhum', admin = false, paga_entregas = false where lower(email) = lower('tatiane@tmc.com');   -- lança e edita só a Folha de ponto
update perfis set nome = 'Tiago',     folha = 'editar', prestacao = 'ver', cronograma = 'editar', estoque = 'editar',
                      retrabalhos = 'editar', vistoria = 'editar', entrega = 'editar', material = 'editar', fisico = 'editar', documentacao = 'editar', locacoes = 'editar', orcamentos = 'editar', vendas = 'editar', admin = false, paga_entregas = true where lower(email) = lower('tiago@tmc.com');   -- edita tudo, menos a Prestação de Contas (só vê); admin é só o Irisvan
update perfis set nome = 'Carlos',    estoque = 'editar', folha = 'nenhum', prestacao = 'nenhum', cronograma = 'nenhum', retrabalhos = 'nenhum', vistoria = 'nenhum', entrega = 'nenhum', material = 'nenhum', fisico = 'nenhum', documentacao = 'nenhum', locacoes = 'nenhum', orcamentos = 'nenhum', vendas = 'nenhum', admin = false, paga_entregas = false where lower(email) = lower('carlos@tmc.com');   -- estoquista: só o Estoque (lança as saídas)
update perfis set nome = 'Dona Clea', folha = 'nenhum', prestacao = 'ver'     where lower(email) = lower('donaclea@tmc.com');
-- Exemplos para liberar os módulos novos (tire o "--" do começo e ajuste):
-- update perfis set cronograma = 'ver'                       where lower(email) = lower('antonio@tmc.com');   -- chefe só acompanha
-- update perfis set estoque = 'editar', cronograma = 'nenhum' where lower(email) = lower('EMAIL_DO_ALMOXARIFE');

-- Conferir quem tem acesso:  select nome, email, folha, prestacao, cronograma, estoque from perfis order by nome;

-- ----------------------------------------------------------------------------
-- 8) CARGA INICIAL (lista de materiais e pesos)
--    Só entra na primeira vez (tabela vazia): o que você alterar ou excluir pelo sistema não volta.
-- ----------------------------------------------------------------------------
insert into materiais (categoria, nome) select * from (values
  ('PRÉ-MOLDADOS','LAJE'),
  ('PRÉ-MOLDADOS','CHAPIM'),
  ('PRÉ-MOLDADOS','VERGAS 1M'),
  ('PRÉ-MOLDADOS','VERGAS 1,5M'),
  ('PRÉ-MOLDADOS','VERGAS 2,5M'),
  ('PRÉ-MOLDADOS','TAMPA + SUBTAMPA 60X60 FURADA ÁGUA'),
  ('PRÉ-MOLDADOS','TAMPA + SUBTAMPA 60X60 ESGOTO'),
  ('PRÉ-MOLDADOS','TAMPA + SUBTAMPA 70X70 FOSSA'),
  ('PRÉ-MOLDADOS','TAMPA + SUBTAMPA 60X60 FILTRO'),
  ('PRÉ-MOLDADOS','TAMPA + SUBTAMPA 60X60 SUMIDOURO'),
  ('PRÉ-MOLDADOS','TAMPA + SUBTAMPA 40X40'),
  ('PRÉ-MOLDADOS','ANÉIS DE 1,2M'),
  ('PRÉ-MOLDADOS','TAMPA PERFURADA 1,2M'),
  ('PRÉ-MOLDADOS','TAMPA 1,2M'),
  ('PRÉ-MOLDADOS','ESCADA'),
  ('PRÉ-MOLDADOS','CASA DE GÁS DUPLA'),
  ('HIDRÁULICA - ÁGUA','JOELHO 25MM'),
  ('HIDRÁULICA - ÁGUA','TÊ 25MM'),
  ('HIDRÁULICA - ÁGUA','JOELHO 25MM X 1/2 LATÃO'),
  ('HIDRÁULICA - ÁGUA','TÊ 25MM X 1/2 LATÃO'),
  ('HIDRÁULICA - ÁGUA','JOELHO 25MM X 45°'),
  ('HIDRÁULICA - ÁGUA','ADAPTADOR 25MM X 3/4'),
  ('HIDRÁULICA - ÁGUA','REGISTRO DE PRESSÃO'),
  ('HIDRÁULICA - ÁGUA','REDUÇÃO 32X25MM'),
  ('HIDRÁULICA - ÁGUA','REGISTRO GAVETA'),
  ('HIDRÁULICA - ÁGUA','BUJÃO 1/2'),
  ('HIDRÁULICA - ÁGUA','REDUÇÃO 40X25MM'),
  ('HIDRÁULICA - ÁGUA','FLANGE 50MM'),
  ('HIDRÁULICA - ÁGUA','FLANGE 32MM'),
  ('HIDRÁULICA - ÁGUA','FLANGE 25MM X 3/4'),
  ('HIDRÁULICA - ÁGUA','TÊ 50MM (ÁGUA)'),
  ('HIDRÁULICA - ÁGUA','JOELHO 50MM (ÁGUA)'),
  ('HIDRÁULICA - ÁGUA','TÊ 32MM'),
  ('HIDRÁULICA - ÁGUA','JOELHO 32MM'),
  ('HIDRÁULICA - ÁGUA','REDUÇÃO 50X32MM'),
  ('HIDRÁULICA - ÁGUA','BOIA'),
  ('HIDRÁULICA - ÁGUA','CANO 25MM'),
  ('HIDRÁULICA - ÁGUA','CANO 32MM'),
  ('HIDRÁULICA - ÁGUA','CANO 50MM (ÁGUA)'),
  ('HIDRÁULICA - ÁGUA','CAIXA D''ÁGUA'),
  ('HIDRÁULICA - ÁGUA','REGISTRO FECHO RÁPIDO 50MM'),
  ('HIDRÁULICA - ÁGUA','REGISTRO FECHO RÁPIDO 32MM'),
  ('HIDRÁULICA - ÁGUA','JOELHO 32MM X 45°'),
  ('HIDRÁULICA - ÁGUA','CAP 32MM'),
  ('HIDRÁULICA - ÁGUA','CAP 25MM'),
  ('HIDRÁULICA - ÁGUA','LUVA 32MM'),
  ('LOUÇAS E METAIS','SANITÁRIO COM CAIXA ACOPLADA DUPLO ACIONAMENTO'),
  ('LOUÇAS E METAIS','ANEL DE VEDAÇÃO'),
  ('LOUÇAS E METAIS','KIT PARAFUSOS SANITÁRIO'),
  ('LOUÇAS E METAIS','ENGATE 60CM'),
  ('LOUÇAS E METAIS','SIFÃO'),
  ('LOUÇAS E METAIS','TORNEIRA BANCADA WC'),
  ('LOUÇAS E METAIS','VÁLVULA PIA'),
  ('LOUÇAS E METAIS','CHUVEIRO WC'),
  ('LOUÇAS E METAIS','TORNEIRA BANCADA COZINHA PAREDE'),
  ('LOUÇAS E METAIS','VÁLVULA TANQUE COZINHA'),
  ('LOUÇAS E METAIS','TANQUE LAVA-ROUPAS 0,50 X 0,50'),
  ('LOUÇAS E METAIS','VÁLVULA PARA TANQUE'),
  ('LOUÇAS E METAIS','TORNEIRA TANQUE PAREDE'),
  ('LOUÇAS E METAIS','CHUVEIRÃO'),
  ('LOUÇAS E METAIS','BANCADA COZINHA 1,20M'),
  ('LOUÇAS E METAIS','BANCADA WC'),
  ('HIDRÁULICA - ESGOTO','JOELHO 50MM (ESGOTO)'),
  ('HIDRÁULICA - ESGOTO','JOELHO 40MM'),
  ('HIDRÁULICA - ESGOTO','TÊ 50MM (ESGOTO)'),
  ('HIDRÁULICA - ESGOTO','TÊ 40MM'),
  ('HIDRÁULICA - ESGOTO','JOELHO 45° 40MM'),
  ('HIDRÁULICA - ESGOTO','JOELHO 45° 50MM'),
  ('HIDRÁULICA - ESGOTO','REDUÇÃO 50X40MM'),
  ('HIDRÁULICA - ESGOTO','LUVA 50MM'),
  ('HIDRÁULICA - ESGOTO','JOELHO 100MM'),
  ('HIDRÁULICA - ESGOTO','JUNÇÃO 100X50MM'),
  ('HIDRÁULICA - ESGOTO','LUVA 100MM'),
  ('HIDRÁULICA - ESGOTO','CAIXA SIFONADA 150MM'),
  ('HIDRÁULICA - ESGOTO','CAIXA SIFONADA 100MM'),
  ('HIDRÁULICA - ESGOTO','LUVA 40MM'),
  ('HIDRÁULICA - ESGOTO','TÊ 100MM'),
  ('HIDRÁULICA - ESGOTO','JOELHO 45° 100MM'),
  ('HIDRÁULICA - ESGOTO','CANO 100MM'),
  ('HIDRÁULICA - ESGOTO','CANO 75MM'),
  ('HIDRÁULICA - ESGOTO','CANO 50MM (ESGOTO)'),
  ('HIDRÁULICA - ESGOTO','CANO 40MM'),
  ('HIDRÁULICA - ESGOTO','COLA 900ML'),
  ('HIDRÁULICA - ESGOTO','VEDA ROSCA'),
  ('HIDRÁULICA - ESGOTO','CAIXA DE GORDURA'),
  ('HIDRÁULICA - ESGOTO','CAIXA DE SABÃO'),
  ('HIDRÁULICA - ESGOTO','JUNÇÃO 50X50MM'),
  ('HIDRÁULICA - ESGOTO','TUBO 150MM'),
  ('IMPERMEABILIZANTES','LONA'),
  ('IMPERMEABILIZANTES','FRIO ASFALTO'),
  ('IMPERMEABILIZANTES','ARGAMASSA POLIMÉRICA'),
  ('IMPERMEABILIZANTES','VEDAPREN PAREDE'),
  ('IMPERMEABILIZANTES','BROCHAS'),
  ('ESQUADRIAS','JANELA 60X60 ALUMÍNIO MAXIM-AR'),
  ('ESQUADRIAS','JANELA 100X60 ALUMÍNIO CORRER'),
  ('ESQUADRIAS','JANELA 120X100 ALUMÍNIO CORRER'),
  ('ESQUADRIAS','PORTA 60X210 ALUMÍNIO ABRIR'),
  ('ESQUADRIAS','PORTA 70X210 ALUMÍNIO ABRIR'),
  ('ESQUADRIAS','PORTA 90X210 ALUMÍNIO ABRIR'),
  ('ESQUADRIAS','PORTA 200X210 VIDRO + ALUMÍNIO CORRER'),
  ('ESQUADRIAS','JANELA MAXIM AR SPP 060X060 VM BR'),
  ('ESQUADRIAS','JANELA TROPICAL SLIM 2F 060X100 VL BR'),
  ('ESQUADRIAS','JANELA TROPICAL SLIM 2F 100X120 VL BR'),
  ('ESQUADRIAS','PORTA BALCAO SPP 4F 200X210 VL BR'),
  ('ESQUADRIAS','PORTA VENEZIANA SPP 060X210 BR DIR'),
  ('ESQUADRIAS','PORTA VENEZIANA SPP 060X210 BR ESQ'),
  ('ESQUADRIAS','PORTA VENEZIANA SPP 070X210 BR DIR'),
  ('ESQUADRIAS','PORTA VENEZIANA SPP 070X210 BR ESQ'),
  ('ESQUADRIAS','PORTA VENEZIANA SPP 090X210 BR DIR'),
  ('ESQUADRIAS','PORTA VENEZIANA SPP 090X210 BR ESQ'),
  ('ESQUADRIAS','PORTÃO GARAGEM 240X210 CORRER'),
  ('ESQUADRIAS','PORTA GUARITA 90X210 ABRIR'),
  ('ESQUADRIAS','PORTÃO GÁS 70X60 ABRIR'),
  ('ESQUADRIAS','CORRIMÃO ESCADA 420'),
  ('ESQUADRIAS','CORRIMÃO VARANDA 350'),
  ('ELÉTRICA','CAIXINHA PARA LAJE'),
  ('ELÉTRICA','ELETRODUTO FLEXÍVEL 3/4'),
  ('ELÉTRICA','LUVA DE PRESSÃO 3/4'),
  ('ELÉTRICA','CAIXINHA 4X2'),
  ('ELÉTRICA','CABO 2,5MM AZUL'),
  ('ELÉTRICA','CABO 2,5MM VERDE'),
  ('ELÉTRICA','CABO 2,5MM VERMELHO'),
  ('ELÉTRICA','CABO 1,5MM BRANCO'),
  ('ELÉTRICA','CABO 1,5MM PRETO'),
  ('ELÉTRICA','CABO 6MM AZUL'),
  ('ELÉTRICA','CABO 6MM VERDE'),
  ('ELÉTRICA','CABO 6MM VERMELHO'),
  ('ELÉTRICA','TOMADA DUPLA'),
  ('ELÉTRICA','TOMADA SIMPLES'),
  ('ELÉTRICA','PLAFON SOQUETE'),
  ('ELÉTRICA','INTERRUPTOR + TOMADA (1+1)'),
  ('ELÉTRICA','INTERRUPTOR DUPLO'),
  ('ELÉTRICA','INTERRUPTOR THREE-WAY'),
  ('ELÉTRICA','INTERRUPTOR SIMPLES'),
  ('ELÉTRICA','LUMINÁRIA TIPO TARTARUGA'),
  ('ELÉTRICA','TAMPA CEGA'),
  ('ELÉTRICA','DR 40A'),
  ('ELÉTRICA','DISJUNTOR 10A'),
  ('ELÉTRICA','DISJUNTOR 16A'),
  ('ELÉTRICA','DISJUNTOR 20A'),
  ('ELÉTRICA','DISJUNTOR 32A'),
  ('ELÉTRICA','QUADRO ELÉTRICO 8 DISJUNTORES'),
  ('ELÉTRICA','QUADRO ENEL'),
  ('ELÉTRICA','TUBO RÍGIDO 3/4'),
  ('ELÉTRICA','CURVA ELETRODUTO 3/4'),
  ('ELÉTRICA','LUVA 3/4'),
  ('ELÉTRICA','MINI POSTE'),
  ('ELÉTRICA','ROLDANA DE LOUÇA'),
  ('ELÉTRICA','HASTE DE ATERRAMENTO'),
  ('ELÉTRICA','RACK ELÉTRICO'),
  ('ELÉTRICA','TUBO RÍGIDO 1 1/2'),
  ('ELÉTRICA','LUVA 1 1/2'),
  ('ACABAMENTOS','CERÂMICA CERBRAS AURORA'),
  ('ACABAMENTOS','ARGAMASSA AC2'),
  ('ACABAMENTOS','REJUNTE PLATINA'),
  ('ACABAMENTOS','SOLEIRA 0,65X0,05'),
  ('ACABAMENTOS','SOLEIRA 1,00X0,05'),
  ('ACABAMENTOS','SOLEIRA 1,80X0,20'),
  ('ACABAMENTOS','SOLEIRA 1,20X0,05'),
  ('ACABAMENTOS','PEITORIL 1,05X0,18'),
  ('ACABAMENTOS','PEITORIL 0,65X0,18'),
  ('ACABAMENTOS','PEITORIL 1,25X0,18'),
  ('ACABAMENTOS','PEITORIL 0,90X0,10'),
  ('ACABAMENTOS','BALCÃO 1,05X0,35'),
  ('TINTAS','TINTA LÁTEX BRANCO NEVE'),
  ('TINTAS','TEXTURA BRANCO GELO INTERNO'),
  ('TINTAS','TEXTURA CINZA CLARO EXTERNO'),
  ('TINTAS','TEXTURA VERDE EXTERNO'),
  ('TINTAS','TEXTURA BRANCO NEVE'),
  ('TINTAS','SELADOR'),
  ('TINTAS','LIXA'),
  ('TINTAS','MASSA CORRIDA'),
  ('TINTAS','IGLOFLEX'),
  ('MADEIREIRA / FÔRMAS','PREGO 2,5 X 10'),
  ('MADEIREIRA / FÔRMAS','ARAME RECOZIDO'),
  ('MADEIREIRA / FÔRMAS','TÁBUA 20CM'),
  ('MADEIREIRA / FÔRMAS','TÁBUA 30CM'),
  ('MADEIREIRA / FÔRMAS','BARROTE'),
  ('COBERTA','LINHA 7,50M MAÇARANDUBA'),
  ('COBERTA','LINHA 5,50M MISTA'),
  ('COBERTA','CAIBRO 5M MISTO'),
  ('COBERTA','RIPA MISTA (METRO)'),
  ('COBERTA','BEIRAL 6M MISTO'),
  ('HIDRÁULICA - ÁGUA', 'LUVA 25MM'),
  ('HIDRÁULICA - ESGOTO', 'JOELHO 75MM (ESGOTO)'),
  ('HIDRÁULICA - ESGOTO', 'TÊ 75X50MM (ESGOTO)'),
  ('OUTROS', 'PORTA CARTA')
) v where not exists (select 1 from materiais)
on conflict (nome) do nothing;

-- pesos iguais aos da planilha: média de 11 setores (Estrutura Superior e Extras com peso 0)
insert into crono_pesos (setor, peso) select g, case when g in (3, 12) then 0 else 9.09 end from generate_series(0, 12) g on conflict do nothing;

-- Materiais do modelo que bancos antigos ainda não tinham (só junto com a primeira carga do modelo)
insert into materiais (categoria, nome) select * from (values
  ('HIDRÁULICA - ÁGUA', 'LUVA 25MM'),
  ('HIDRÁULICA - ESGOTO', 'JOELHO 75MM (ESGOTO)'),
  ('HIDRÁULICA - ESGOTO', 'TÊ 75X50MM (ESGOTO)'),
  ('OUTROS', 'PORTA CARTA')
) v where not exists (select 1 from modelo_bloco)
on conflict (nome) do nothing;

-- Modelo de 1 bloco (4 apartamentos): planilha LEVANTAMENTO; preço de referência: planilha do PEDIDO.
-- Não sobrescreve o que você já alterou no sistema.
insert into modelo_bloco (material, quantidade, unidade, preco_ref, ordem) select * from (values
  ('LONA', 1, 'RL', null, 1),
  ('ARGAMASSA POLIMÉRICA', 30, 'CX', 94.29, 2),
  ('VEDAPREN PAREDE', 4, 'BALDE', null, 3),
  ('BROCHAS', 10, 'UN', 6.15, 4),
  ('JANELA MAXIM AR SPP 060X060 VM BR', 4, 'UN', 130.32, 5),
  ('JANELA TROPICAL SLIM 2F 060X100 VL BR', 4, 'UN', 141.31, 6),
  ('JANELA TROPICAL SLIM 2F 100X120 VL BR', 8, 'UN', 192.44, 7),
  ('PORTA VENEZIANA SPP 060X210 BR DIR', 4, 'UN', 343.26, 8),
  ('PORTA VENEZIANA SPP 060X210 BR ESQ', 4, 'UN', 343.26, 8),
  ('PORTA VENEZIANA SPP 070X210 BR DIR', 4, 'UN', 350.51, 9),
  ('PORTA VENEZIANA SPP 070X210 BR ESQ', 4, 'UN', 350.51, 9),
  ('PORTA VENEZIANA SPP 090X210 BR DIR', 1, 'UN', 410.73, 10),
  ('PORTA VENEZIANA SPP 090X210 BR ESQ', 1, 'UN', 410.73, 10),
  ('PORTA BALCAO SPP 4F 200X210 VL BR', 4, 'UN', 1058.99, 11),
  ('PORTÃO GARAGEM 240X210 CORRER', 4, 'UN', null, 12),
  ('PORTA GUARITA 90X210 ABRIR', 1, 'UN', null, 13),
  ('PORTÃO GÁS 70X60 ABRIR', 4, 'UN', null, 14),
  ('CORRIMÃO ESCADA 420', 2, 'UN', null, 15),
  ('CORRIMÃO VARANDA 350', 2, 'UN', null, 16),
  ('CAIXINHA PARA LAJE', 34, 'UN', 2.584, 17),
  ('ELETRODUTO FLEXÍVEL 3/4', 16, 'UN', 72.38, 18),
  ('LUVA DE PRESSÃO 3/4', 60, 'UN', 0.71, 19),
  ('CAIXINHA 4X2', 167, 'UN', 0.61, 20),
  ('CABO 2,5MM AZUL', 4, 'UN', null, 21),
  ('CABO 2,5MM VERDE', 4, 'UN', null, 22),
  ('CABO 2,5MM VERMELHO', 4, 'UN', null, 23),
  ('CABO 1,5MM BRANCO', 4, 'UN', null, 24),
  ('CABO 1,5MM PRETO', 4, 'UN', null, 25),
  ('CABO 6MM AZUL', 2, 'UN', null, 26),
  ('CABO 6MM VERDE', 2, 'UN', null, 27),
  ('CABO 6MM VERMELHO', 2, 'UN', null, 28),
  ('TOMADA DUPLA', 50, 'UN', null, 29),
  ('TOMADA SIMPLES', 27, 'UN', null, 30),
  ('PLAFON SOQUETE', 37, 'UN', null, 31),
  ('INTERRUPTOR + TOMADA (1+1)', 7, 'UN', null, 32),
  ('INTERRUPTOR DUPLO', 5, 'UN', null, 33),
  ('INTERRUPTOR THREE-WAY', 2, 'UN', null, 34),
  ('INTERRUPTOR SIMPLES', 20, 'UN', null, 35),
  ('LUMINÁRIA TIPO TARTARUGA', 8, 'UN', null, 36),
  ('TAMPA CEGA', 54, 'UN', null, 37),
  ('DR 40A', 5, 'UN', null, 38),
  ('DISJUNTOR 10A', 5, 'UN', null, 39),
  ('DISJUNTOR 16A', 9, 'UN', null, 40),
  ('DISJUNTOR 20A', 12, 'UN', null, 41),
  ('QUADRO ELÉTRICO 8 DISJUNTORES', 5, 'UN', 26.13, 42),
  ('QUADRO ENEL', 5, 'UN', 37.99, 43),
  ('TUBO RÍGIDO 3/4', 87, 'UN', 12.02, 44),
  ('CURVA ELETRODUTO 3/4', 27, 'UN', 2.08, 45),
  ('LUVA 3/4', 80, 'UN', 0.62, 46),
  ('MINI POSTE', 5, 'UN', 19.32, 47),
  ('DISJUNTOR 32A', 2, 'UN', null, 48),
  ('ROLDANA DE LOUÇA', 6, 'UN', 4.96, 49),
  ('HASTE DE ATERRAMENTO', 9, 'UN', 8.26, 50),
  ('RACK ELÉTRICO', 1, 'UN', null, 51),
  ('TUBO RÍGIDO 1 1/2', 5, 'UN', 25.47, 52),
  ('LUVA 1 1/2', 4, 'UN', 3.88, 53),
  ('LAJE', 267, 'M²', null, 54),
  ('CHAPIM', 45, 'UN', null, 55),
  ('VERGAS 1M', 14, 'UN', null, 56),
  ('VERGAS 1,5M', 24, 'UN', null, 57),
  ('VERGAS 2,5M', 8, 'UN', null, 58),
  ('TAMPA + SUBTAMPA 60X60 FURADA ÁGUA', 4, 'UN', null, 59),
  ('TAMPA + SUBTAMPA 60X60 ESGOTO', 4, 'UN', null, 60),
  ('TAMPA + SUBTAMPA 70X70 FOSSA', 1, 'UN', null, 61),
  ('TAMPA + SUBTAMPA 60X60 FILTRO', 1, 'UN', null, 62),
  ('TAMPA + SUBTAMPA 60X60 SUMIDOURO', 1, 'UN', null, 63),
  ('TAMPA + SUBTAMPA 40X40', 4, 'UN', null, 64),
  ('ANÉIS DE 1,2M', 6, 'UN', null, 65),
  ('TAMPA PERFURADA 1,2M', 1, 'UN', null, 66),
  ('TAMPA 1,2M', 2, 'UN', null, 67),
  ('JOELHO 25MM', 76, 'UN', 0.57, 68),
  ('TÊ 25MM', 44, 'UN', 0.85, 69),
  ('JOELHO 25MM X 1/2 LATÃO', 20, 'UN', 4.3, 70),
  ('TÊ 25MM X 1/2 LATÃO', 12, 'UN', 7.21, 71),
  ('JOELHO 25MM X 45°', 12, 'UN', null, 72),
  ('ADAPTADOR 25MM X 3/4', 16, 'UN', 0.6, 73),
  ('REGISTRO DE PRESSÃO', 5, 'UN', 8.97, 74),
  ('REDUÇÃO 32X25MM', 12, 'UN', 0.96, 75),
  ('REGISTRO GAVETA', 8, 'UN', 46.84, 76),
  ('BUJÃO 1/2', 16, 'UN', 0.66, 77),
  ('REDUÇÃO 40X25MM', 4, 'UN', 3.37, 78),
  ('FLANGE 50MM', 4, 'UN', 8.56, 79),
  ('FLANGE 32MM', 8, 'UN', 6.38, 80),
  ('FLANGE 25MM X 3/4', 4, 'UN', 4.97, 81),
  ('TÊ 50MM (ÁGUA)', 12, 'UN', 6.89, 82),
  ('JOELHO 50MM (ÁGUA)', 8, 'UN', 3.27, 83),
  ('TÊ 32MM', 8, 'UN', 3.59, 84),
  ('JOELHO 32MM', 20, 'UN', 1.82, 85),
  ('REDUÇÃO 50X32MM', 8, 'UN', 4.51, 86),
  ('BOIA', 4, 'UN', 8.25, 87),
  ('CANO 25MM', 36, 'UN', 18.05, 88),
  ('CANO 32MM', 14, 'UN', 41.38, 89),
  ('CANO 50MM (ÁGUA)', 4, 'UN', 69.3, 90),
  ('CAIXA D''ÁGUA', 4, 'UN', null, 91),
  ('REGISTRO FECHO RÁPIDO 50MM', 4, 'UN', 19.42, 92),
  ('REGISTRO FECHO RÁPIDO 32MM', 4, 'UN', 10.06, 93),
  ('JOELHO 32MM X 45°', 4, 'UN', 3.71, 94),
  ('CAP 32MM', 9, 'UN', 1.97, 95),
  ('CAP 25MM', 9, 'UN', 1.16, 96),
  ('LUVA 32MM', 9, 'UN', 2.13, 97),
  ('LUVA 25MM', 9, 'UN', 0.61, 98),
  ('JOELHO 50MM (ESGOTO)', 16, 'UN', 2.06, 99),
  ('JOELHO 40MM', 48, 'UN', 1.0, 100),
  ('TÊ 50MM (ESGOTO)', 4, 'UN', 4.94, 101),
  ('TÊ 40MM', 12, 'UN', 2.22, 102),
  ('JOELHO 45° 40MM', 24, 'UN', null, 103),
  ('JOELHO 45° 50MM', 16, 'UN', 2.52, 104),
  ('REDUÇÃO 50X40MM', 32, 'UN', 1.66, 105),
  ('LUVA 50MM', 16, 'UN', 2.25, 106),
  ('JOELHO 100MM', 12, 'UN', 4.41, 107),
  ('JUNÇÃO 100X50MM', 8, 'UN', 12.97, 108),
  ('LUVA 100MM', 12, 'UN', 4.08, 109),
  ('CAIXA SIFONADA 150MM', 4, 'UN', 14.35, 110),
  ('CAIXA SIFONADA 100MM', 12, 'UN', 8.92, 111),
  ('LUVA 40MM', 7, 'UN', 1.27, 112),
  ('TÊ 100MM', 9, 'UN', 10.35, 113),
  ('JOELHO 45° 100MM', 8, 'UN', 6.4, 114),
  ('CANO 100MM', 16, 'UN', 68.9, 115),
  ('CANO 75MM', 4, 'UN', 69.15, 116),
  ('CANO 50MM (ESGOTO)', 9, 'UN', 54.25, 117),
  ('CANO 40MM', 12, 'UN', 30.55, 118),
  ('COLA 900ML', 4, 'UN', 40.36, 119),
  ('VEDA ROSCA', 4, 'UN', 2.11, 120),
  ('CAIXA DE GORDURA', 4, 'UN', 104.47, 121),
  ('CAIXA DE SABÃO', 4, 'UN', 113.15, 122),
  ('JUNÇÃO 50X50MM', 12, 'UN', 6.98, 123),
  ('TUBO 150MM', 1, 'UN', 172.93, 124),
  ('SANITÁRIO COM CAIXA ACOPLADA DUPLO ACIONAMENTO', 4, 'UN', null, 125),
  ('ANEL DE VEDAÇÃO', 4, 'UN', null, 126),
  ('KIT PARAFUSOS SANITÁRIO', 8, 'UN', null, 127),
  ('ENGATE 60CM', 13, 'UN', null, 128),
  ('SIFÃO', 13, 'UN', null, 129),
  ('TORNEIRA BANCADA WC', 4, 'UN', null, 130),
  ('VÁLVULA PIA', 4, 'UN', null, 131),
  ('CHUVEIRO WC', 4, 'UN', null, 132),
  ('TORNEIRA BANCADA COZINHA PAREDE', 5, 'UN', null, 133),
  ('VÁLVULA TANQUE COZINHA', 5, 'UN', null, 134),
  ('TANQUE LAVA-ROUPAS 0,50 X 0,50', 4, 'UN', null, 135),
  ('VÁLVULA PARA TANQUE', 4, 'UN', null, 136),
  ('TORNEIRA TANQUE PAREDE', 4, 'UN', null, 137),
  ('CHUVEIRÃO', 1, 'UN', null, 138),
  ('BANCADA COZINHA 1,20M', 5, 'UN', null, 139),
  ('BANCADA WC', 4, 'UN', null, 140),
  ('CERÂMICA CERBRAS AURORA', 410, 'M²', null, 141),
  ('ARGAMASSA AC2', 200, 'PCT', null, 142),
  ('REJUNTE PLATINA', 47, 'KG', null, 143),
  ('SOLEIRA 0,65X0,05', 8, 'UN', null, 144),
  ('SOLEIRA 1,00X0,05', 16, 'UN', null, 145),
  ('SOLEIRA 1,80X0,20', 4, 'UN', null, 146),
  ('SOLEIRA 1,20X0,05', 4, 'UN', null, 147),
  ('PEITORIL 1,05X0,18', 4, 'UN', null, 148),
  ('PEITORIL 0,65X0,18', 4, 'UN', null, 149),
  ('PEITORIL 1,25X0,18', 8, 'UN', null, 150),
  ('PEITORIL 0,90X0,10', 2, 'UN', null, 151),
  ('BALCÃO 1,05X0,35', 4, 'UN', null, 152),
  ('TINTA LÁTEX BRANCO NEVE', 5, 'UN', null, 153),
  ('TEXTURA BRANCO GELO INTERNO', 25, 'UN', null, 154),
  ('TEXTURA CINZA CLARO EXTERNO', 25, 'UN', null, 155),
  ('TEXTURA VERDE EXTERNO', 5, 'UN', null, 156),
  ('TEXTURA BRANCO NEVE', 4, 'UN', null, 157),
  ('SELADOR', 10, 'UN', null, 158),
  ('LIXA', 4, 'PCT', null, 159),
  ('MASSA CORRIDA', 4, 'PCT', null, 160),
  ('IGLOFLEX', 4, 'UN', null, 161),
  ('PREGO 2,5 X 10', 5, 'KG', 14.64, 162),
  ('ARAME RECOZIDO', 7, 'KG', 11.47, 163),
  ('TÁBUA 20CM', 10, 'UN', null, 164),
  ('TÁBUA 30CM', 7, 'UN', null, 165),
  ('BARROTE', 27, 'UN', null, 166),
  ('LINHA 7,50M MAÇARANDUBA', 4, 'UN', null, 167),
  ('LINHA 5,50M MISTA', 20, 'UN', null, 168),
  ('CAIBRO 5M MISTO', 127, 'UN', null, 169),
  ('RIPA MISTA (METRO)', 634, 'M', null, 170),
  ('BEIRAL 6M MISTO', 10, 'UN', null, 171),
  ('JOELHO 75MM (ESGOTO)', 4, 'UN', 4.1, 172),
  ('PORTA CARTA', 5, 'UN', 15.56, 173),
  ('TÊ 75X50MM (ESGOTO)', 4, 'UN', 13.21, 174)
) v where not exists (select 1 from modelo_bloco)
on conflict (material) do nothing;

-- EXTRAS › Acabamentos: churrasqueira e extintor já estão no modelo (categoria OUTROS). O aviso "Hora de comprar" acha os dois
-- pelo nome quando o setor EXTRAS chega a 25%. Limpeza: tira as cópias que uma versão anterior deste arquivo criou.
delete from modelo_bloco b where b.material in ('CHURRASQUEIRA', 'EXTINTOR DE INCÊNDIO')
  and exists (select 1 from modelo_bloco o where o.material <> b.material and o.material ~ (case when b.material = 'CHURRASQUEIRA' then 'CHURRASQ' else 'EXTINTOR' end));
delete from materiais m where m.categoria = 'EXTRAS' and m.nome in ('CHURRASQUEIRA', 'EXTINTOR DE INCÊNDIO')
  and not exists (select 1 from modelo_bloco b where b.material = m.nome) and not exists (select 1 from movimentos v where v.material = m.nome);

insert into parametros (chave, valor) values ('perda_padrao', 5) on conflict (chave) do nothing;

-- ----------------------------------------------------------------------------
-- 9) PLANILHA GOOGLE DO CRONOGRAMA (o app atualiza a planilha sozinho)
--    A cada marcação no Cronograma, o banco manda o andamento da obra para o programa
--    (Apps Script) da planilha, que escreve as letras A/B/C/D nas células.
--    A ligação de cada obra (endereço + chave secreta) é cadastrada à parte, fora deste arquivo.
-- ----------------------------------------------------------------------------
do $$ begin create extension if not exists pg_net;              -- permite ao banco chamar um endereço da internet
exception when others then raise notice 'pg_net indisponível: a planilha não será atualizada'; end $$;

create table if not exists planilhas_obra (
  obra text primary key references crono_obras(nome) on update cascade on delete cascade,
  url text not null,                      -- endereço do Apps Script publicado como "App da Web"
  segredo text not null,                  -- mesma chave escrita no Apps Script
  ativo boolean not null default true
);
alter table planilhas_obra enable row level security;           -- sem regras de acesso: o site não lê a chave

-- Envia o andamento completo da(s) obra(s) para a planilha (o programa da planilha usa os blocos que ela tiver)
create or replace function sincronizar_planilhas(so_obra text default null) returns int
language plpgsql security definer set search_path = public as $$
declare p record; n int := 0;
begin
  for p in select * from planilhas_obra where ativo and (so_obra is null or obra = so_obra) loop
    perform net.http_post(
      url := p.url,
      body := jsonb_build_object('segredo', p.segredo, 'obra', p.obra,
        'marcas', coalesce((select jsonb_agg(jsonb_build_array(setor, item, apto, nivel)) from crono_status where obra = p.obra), '[]'::jsonb)),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 30000);
    n := n + 1;
  end loop;
  return n;
end $$;
-- só o próprio banco chama esta função (o site não consegue)
do $$ declare r text; begin
  revoke all on function sincronizar_planilhas(text) from public;
  for r in select rolname from pg_roles where rolname in ('anon', 'authenticated') loop
    execute format('revoke all on function sincronizar_planilhas(text) from %I', r);
  end loop;
end $$;

-- Depois de cada marcação (uma vez por gravação, mesmo marcando vários aptos de uma vez).
-- Se a planilha falhar, a marcação no app continua valendo normalmente.
create or replace function crono_status_planilha() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin perform sincronizar_planilhas(); exception when others then raise warning 'planilha: %', sqlerrm; end;
  return null;
end $$;
drop trigger if exists crono_status_planilha on crono_status;
create trigger crono_status_planilha after insert or update or delete on crono_status
  for each statement execute function crono_status_planilha();

-- Avisa o Supabase para recarregar a lista de tabelas (evita o erro "schema cache")
notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- COTAÇÃO: o fornecedor abre e responde pelo link, sem login. Só enxerga a cotação do código dele
-- e só consegue responder enquanto ela estiver aberta.
-- ----------------------------------------------------------------------------
create or replace function cotacao_por_token(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('fornecedor', f.nome, 'cotacao', c.nome, 'obra', c.obra, 'itens', c.itens, 'status', c.status,
    'prazo', c.prazo_resposta, 'respostas', cf.respostas, 'frete', cf.frete, 'pagamento', cf.pagamento, 'obs', cf.obs, 'respondido_em', cf.respondido_em)
  from cotacao_fornecedores cf join cotacoes c on c.id = cf.cotacao_id join fornecedores f on f.id = cf.fornecedor_id
  where cf.token = p_token
$$;
create or replace function responder_cotacao(p_token uuid, p_respostas jsonb, p_frete numeric, p_pagamento text, p_obs text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_respostas is null or jsonb_typeof(p_respostas) <> 'object' or length(p_respostas::text) > 100000 then return false; end if;
  update cotacao_fornecedores cf set respostas = p_respostas, frete = greatest(coalesce(p_frete, 0), 0),
    pagamento = left(coalesce(p_pagamento, ''), 200), obs = left(coalesce(p_obs, ''), 1000), respondido_em = now(), respondido_por = null
  from cotacoes c where cf.token = p_token and c.id = cf.cotacao_id and c.status = 'aberta';
  return found;
end $$;
revoke all on function cotacao_por_token(uuid) from public;
revoke all on function responder_cotacao(uuid, jsonb, numeric, text, text) from public;
grant execute on function cotacao_por_token(uuid) to anon, authenticated;
grant execute on function responder_cotacao(uuid, jsonb, numeric, text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- VENDAS: link dos corretores (sem login). Só mostra a tabela do empreendimento do código do link;
-- unidade vendida ou "em breve" vai sem preço, e nunca vai nome, CPF ou telefone de comprador.
-- ----------------------------------------------------------------------------
create or replace function vendas_publica(p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('obra', e.obra, 'blocos', o.blocos, 'emp', to_jsonb(e) - 'token' - 'atualizado_por' - 'atualizado_em',
    'unidades', coalesce((select jsonb_agg(jsonb_build_object('unidade', v.unidade, 'tipologia', v.tipologia, 'area', v.area,
        'status', case when v.vendido then 'vend' else v.status end,
        'preco_tabela', case when not v.vendido and v.status <> 'breve' then v.preco_tabela end,
        'laudo', case when not v.vendido and v.status <> 'breve' then v.laudo end,
        'sinal_tabela', case when not v.vendido and v.status <> 'breve' then v.sinal_tabela end)) from vendas v where v.obra = e.obra), '[]'::jsonb),
    'atualizado', greatest(e.atualizado_em, (select max(v.atualizado_em) from vendas v where v.obra = e.obra)))
  from vendas_emp e join crono_obras o on o.nome = e.obra
  where e.token = p_token and o.finalizada_em is not null   -- só obra entregue está à venda
$$;
revoke all on function vendas_publica(uuid) from public;
grant execute on function vendas_publica(uuid) to anon, authenticated;
notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- TODOIST (equipe TMC ENGENHARIA): lista de compras marcada como COMPRADA (em Compras ou ao fechar a Cotação)
-- vira a tarefa "🛒 Receber material — OBRA (lista)" no projeto da obra (Obras › Cadastro › Projeto no Todoist),
-- na seção "Entregas aguardadas" (criada sozinha se não existir), sem data.
-- A compra entra na fila (todoist_fila) e o banco envia em até 1 minuto (pg_cron + http); erro = tenta de novo (até 5 vezes).
-- A chave do Todoist fica no Vault do Supabase (nunca no site):
--    select vault.create_secret('SUA_CHAVE_DO_TODOIST', 'todoist_token');
-- Enviar agora (teste): select todoist_processar();     Ver a fila: select * from todoist_fila order by id desc;
-- Sem a chave, nada é enviado; erro no Todoist nunca atrapalha a compra.
-- ----------------------------------------------------------------------------
do $$ begin create extension if not exists http with schema extensions; exception when others then raise notice 'http indisponível: %', sqlerrm; end $$;
do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net indisponível: %', sqlerrm; end $$;
do $$ begin create extension if not exists pg_cron; exception when others then raise notice 'pg_cron indisponível: %', sqlerrm; end $$;

-- 1) compra marcada → entra na fila (só se a obra tiver projeto do Todoist)
create or replace function todoist_lista_comprada() returns trigger
language plpgsql security definer set search_path = public as $$
declare proj text; itens jsonb; forns text; linhas text;
begin
  select nullif(trim(todoist_projeto), '') into proj from crono_obras where upper(trim(nome)) = upper(trim(new.obra)) limit 1;
  if proj is null then return new; end if;
  -- comprada pela cotação: itens e fornecedores escolhidos lá (a cotação é fechada antes de marcar a lista)
  select c.compra->'itens' into itens from cotacoes c where c.lista_id = new.id and c.status = 'fechada' and c.compra is not null order by c.fechada_em desc limit 1;
  itens := coalesce(itens, new.itens, '[]'::jsonb);
  select string_agg(distinct f, ', ') into forns from (select nullif(trim(i->>'fornecedor'), '') f from jsonb_array_elements(itens) i) x where f is not null;
  forns := coalesce(forns, nullif(trim(new.fornecedor), ''));
  select string_agg('• ' || regexp_replace(translate(to_char(coalesce((i->>'quantidade')::numeric, 0), 'FM999,999,990.99'), ',.', '.,'), ',$', '')
      || ' ' || coalesce(nullif(i->>'unidade', ''), 'UN') || ' ' || coalesce(i->>'material', ''), E'\n' order by o)
    into linhas from jsonb_array_elements(itens) with ordinality as t(i, o) where coalesce((i->>'quantidade')::numeric, 0) > 0;
  insert into todoist_fila (lista_id, obra, projeto, titulo, descricao) values (new.id, new.obra, proj,
    '🛒 Receber' || coalesce(' de ' || forns, '') || ' — ' || initcap(new.obra), coalesce(linhas, '—'));
  return new;
exception when others then return new;   -- nunca atrapalha a compra
end $$;
drop trigger if exists todoist_lista_comprada on listas_compra;
create trigger todoist_lista_comprada after update of comprada_em on listas_compra for each row
  when (old.comprada_em is null and new.comprada_em is not null) execute function todoist_lista_comprada();

-- 1b) material solicitado (Compras › Entregas) → uma tarefa por entrega em "Entregas aguardadas" (você conclui no Todoist)
create or replace function todoist_entrega() returns trigger
language plpgsql security definer set search_path = public as $$
declare proj text; linhas text; tot numeric; n int;
begin
  -- pedido com vários itens: UMA tarefa por pedido (a primeira linha do pedido monta a tarefa com todos os itens)
  if new.pedido is not null and exists (select 1 from material_entregas where pedido = new.pedido and id < new.id) then return new; end if;
  select nullif(trim(todoist_projeto), '') into proj from crono_obras where upper(trim(nome)) = upper(trim(new.obra)) limit 1;
  if proj is null then return new; end if;
  select string_agg('• ' || regexp_replace(translate(to_char(e.quantidade, 'FM999,999,990.99'), ',.', '.,'), ',$', '') || ' '
           || case when e.quantidade <> 1 and coalesce(nullif(e.unidade, ''), 'carrada') in ('carrada', 'saco', 'milheiro', 'lata') then coalesce(nullif(e.unidade, ''), 'carrada') || 's' else coalesce(nullif(e.unidade, ''), 'carrada') end
           || ' de ' || e.material
           || case when e.preco > 0 then ' — R$ ' || translate(to_char(e.quantidade * e.preco, 'FM999,999,990.00'), ',.', '.,') else '' end, E'\n' order by e.id),
         sum(e.quantidade * e.preco), count(*)
    into linhas, tot, n
    from material_entregas e where (new.pedido is not null and e.pedido = new.pedido) or e.id = new.id;
  insert into todoist_fila (entrega_id, obra, projeto, titulo, descricao) values (new.id, new.obra, proj,
    '🚚 ' || new.fornecedor || ' — ' || case when n = 1 then regexp_replace(substr(linhas, 3), ' — R\$.*$', '') else n || ' itens' end || ' (' || new.obra || ')',
    'Pedido solicitado no sistema TMC em ' || to_char(new.criado_em at time zone 'America/Fortaleza', 'DD/MM/YYYY "às" HH24:MI')
    || coalesce(' por ' || nullif(new.criado_por, ''), '') || E'\nObra: ' || new.obra || E'\nFornecedor: ' || new.fornecedor
    || E'\n\n' || linhas || case when n > 1 and tot > 0 then E'\nTotal: R$ ' || translate(to_char(tot, 'FM999,999,990.00'), ',.', '.,') else '' end
    || coalesce(E'\nObs.: ' || nullif(trim(new.observacao), ''), ''));
  return new;
exception when others then return new;   -- nunca atrapalha a entrega
end $$;
drop trigger if exists todoist_entrega on material_entregas;
create trigger todoist_entrega after insert on material_entregas for each row execute function todoist_entrega();

-- 2) chamada à API do Todoist (v1) → { status, json }
-- buscas (GET) pela extensão http: resposta na hora
create or replace function todoist_api(p_metodo text, p_caminho text, p_corpo jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare tk text; r record;
begin
  select decrypted_secret into tk from vault.decrypted_secrets where name = 'todoist_token' limit 1;
  if coalesce(tk, '') = '' then raise exception 'sem a chave do Todoist (todoist_token no Vault)'; end if;
  perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000');
  select * into r from http(('GET', 'https://api.todoist.com/api/v1/' || p_caminho, array[http_header('Authorization', 'Bearer ' || regexp_replace(tk, '\s', '', 'g'))], null, null)::http_request);
  return jsonb_build_object('status', r.status, 'json', case when r.content ~ '^\s*[\[{]' then r.content::jsonb else to_jsonb(r.content) end);
end $$;
-- envios (POST) pelo pg_net: o pedido sai quando a rodada termina; a resposta é lida na rodada seguinte
create or replace function todoist_post(p_caminho text, p_corpo jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare tk text;
begin
  select decrypted_secret into tk from vault.decrypted_secrets where name = 'todoist_token' limit 1;
  if coalesce(tk, '') = '' then raise exception 'sem a chave do Todoist (todoist_token no Vault)'; end if;
  return net.http_post(url := 'https://api.todoist.com/api/v1/' || p_caminho, body := p_corpo,
    headers := jsonb_build_object('Authorization', 'Bearer ' || regexp_replace(tk, '\s', '', 'g'), 'Content-Type', 'application/json'), timeout_milliseconds := 15000);
end $$;
-- resposta de um envio: null = ainda não chegou | { status, json }
create or replace function todoist_resp(p_req bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record;
begin
  select status_code, content, error_msg into x from net._http_response where id = p_req;
  if not found then return null; end if;
  return jsonb_build_object('status', coalesce(x.status_code, 0), 'json',
    case when x.content ~ '^\s*[\[{]' then x.content::jsonb else to_jsonb(coalesce(x.content, x.error_msg, 'sem resposta')) end);
end $$;
-- lista paginada (results + next_cursor) ou lista simples
create or replace function todoist_lista(p_caminho text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tudo jsonb := '[]'; r jsonb; cur text; pag int := 0;
begin
  loop
    r := todoist_api('GET', p_caminho || case when cur is null then '' else (case when p_caminho like '%?%' then '&' else '?' end) || 'cursor=' || cur end);
    if (r->>'status')::int >= 300 then raise exception 'Todoist % em %: %', r->>'status', p_caminho, left((r->'json')::text, 200); end if;
    if jsonb_typeof(r->'json') = 'array' then return r->'json'; end if;
    tudo := tudo || coalesce(r->'json'->'results', '[]');
    cur := r->'json'->>'next_cursor'; pag := pag + 1;
    exit when cur is null or pag >= 20;
  end loop;
  return tudo;
end $$;
-- projeto (pelo nome, sem ligar para maiúsculas/acentos) e seção "Entregas aguardadas" (cria se faltar)
create or replace function todoist_destino(p_projeto text) returns todoist_destinos
language plpgsql security definer set search_path = public as $$
declare d todoist_destinos; pid text; sid text; r jsonb; chave text := upper(trim(p_projeto));
begin
  select * into d from todoist_destinos where projeto = chave;
  if found and d.section_id is not null then return d; end if;
  if found and d.sec_req is not null then                      -- seção pedida na rodada anterior
    r := todoist_resp(d.sec_req);
    if r is null then return d; end if;                         -- ainda não respondeu
    if (r->>'status')::int between 200 and 299 then
      update todoist_destinos set section_id = r->'json'->>'id', sec_req = null, atualizado_em = now() where projeto = chave returning * into d; return d;
    end if;
    delete from todoist_destinos where projeto = chave;
    raise exception 'não consegui criar a seção: % %', r->>'status', left((r->'json')::text, 200);
  end if;
  delete from todoist_destinos where projeto = chave;
  select x->>'id' into pid from jsonb_array_elements(todoist_lista('projects')) x
    where upper(translate(trim(x->>'name'), 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeiooouc' || 'AAAAEEIOOOUC')) = upper(translate(chave, 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeiooouc' || 'AAAAEEIOOOUC'))
      and coalesce((x->>'is_archived')::boolean, false) = false limit 1;
  if pid is null then raise exception 'projeto "%" não encontrado no Todoist', p_projeto; end if;
  select x->>'id' into sid from jsonb_array_elements(todoist_lista('sections?project_id=' || pid)) x
    where upper(trim(x->>'name')) = 'ENTREGAS AGUARDADAS' limit 1;
  insert into todoist_destinos (projeto, project_id, section_id, sec_req) values (chave, pid, sid,
    case when sid is null then todoist_post('sections', jsonb_build_object('name', 'Entregas aguardadas', 'project_id', pid)) end)
    returning * into d;
  return d;
end $$;
-- 3) envia o que está na fila (o pg_cron chama a cada minuto; dá para chamar na mão: select todoist_processar();)
create or replace function todoist_processar() returns text
language plpgsql security definer set search_path = public as $$
declare f todoist_fila; d todoist_destinos; r jsonb; ok int := 0; env int := 0; er int := 0; esp int := 0;
begin
  begin if not exists (select 1 from vault.decrypted_secrets where name = 'todoist_token') then return 'sem a chave do Todoist'; end if;
  exception when others then return 'sem o cofre (Vault) do Supabase'; end;
  for f in select * from todoist_fila where enviado_em is null and tentativas < 5 order by id limit 20 for update skip locked loop
    begin
      if f.req_id is not null then                               -- tarefa enviada na rodada anterior: confere a resposta
        r := todoist_resp(f.req_id);
        if r is null then esp := esp + 1; continue; end if;
        if (r->>'status')::int between 200 and 299 then
          update todoist_fila set enviado_em = now(), task_id = r->'json'->>'id', erro = null where id = f.id; ok := ok + 1; continue;
        end if;
        if (r->>'status')::int in (400, 404) then delete from todoist_destinos where projeto = upper(trim(f.projeto)); end if;
        update todoist_fila set req_id = null where id = f.id;
        raise exception 'Todoist %: %', r->>'status', left((r->'json')::text, 300);
      end if;
      d := todoist_destino(f.projeto);
      if d.section_id is null then esp := esp + 1; continue; end if;   -- seção sendo criada: na próxima rodada
      update todoist_fila set req_id = todoist_post('tasks', jsonb_build_object('content', left(f.titulo, 500), 'description', left(f.descricao, 15000),
        'project_id', d.project_id, 'section_id', d.section_id)), tentativas = tentativas + 1 where id = f.id;
      env := env + 1;
    exception when others then
      update todoist_fila set tentativas = tentativas + 1, erro = left(sqlerrm, 500) where id = f.id; er := er + 1;
    end;
  end loop;
  return ok || ' confirmada(s), ' || env || ' enviada(s) agora, ' || esp || ' aguardando, ' || er || ' com erro';
end $$;
revoke all on function todoist_api(text, text, jsonb) from public, anon, authenticated;
update todoist_fila set tentativas = 0, erro = null, req_id = null where enviado_em is null and (erro is not null or tentativas >= 5);   -- compras que ficaram com erro: tenta de novo
revoke all on function todoist_lista(text) from public, anon, authenticated;
revoke all on function todoist_destino(text) from public, anon, authenticated;
revoke all on function todoist_processar() from public, anon, authenticated;
revoke all on function todoist_post(text, jsonb) from public, anon, authenticated;
revoke all on function todoist_resp(bigint) from public, anon, authenticated;
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'todoist';
  perform cron.schedule('todoist', '* * * * *', 'select todoist_processar()');
exception when others then raise notice 'pg_cron: %', sqlerrm; end $$;

-- Diagnóstico do envio (não mexe no Todoist): manda um texto com acento e emoji para um site de eco e mostra o que chegou.
-- Rodar 2 vezes com alguns segundos entre elas:  select todoist_teste();
create table if not exists todoist_diag (id bigint generated always as identity primary key, req bigint, criado_em timestamptz not null default now());
alter table todoist_diag enable row level security;
create or replace function todoist_teste() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare r record; x record; t text; corpo jsonb := '{"texto": "Ação 🛒 — teste"}'; ult bigint;
begin
  begin
    select * into r from http(('POST', 'https://postman-echo.com/post', array[http_header('X-Teste', '1')], 'application/json', corpo::text)::http_request);
    t := 'HTTP: status ' || r.status || ' | json que chegou: ' || coalesce((r.content::jsonb->'json')::text, 'nada') || ' | bytes: ' || coalesce(r.content::jsonb->'headers'->>'content-length', '?');
  exception when others then t := 'HTTP: erro ' || sqlerrm; end;
  select req into ult from todoist_diag order by id desc limit 1;
  if ult is not null then
    select status_code, content into x from net._http_response where id = ult;
    t := t || E'\nPG_NET (teste anterior): ' || case when x is null then 'ainda sem resposta' else 'status ' || x.status_code || ' | json que chegou: ' || coalesce((x.content::jsonb->'json')::text, 'nada')
      || ' | bytes: ' || coalesce(x.content::jsonb->'headers'->>'content-length', '?') || ' | texto bruto: ' || coalesce(x.content::jsonb->>'data', '?') end;
  end if;
  begin
    insert into todoist_diag (req) values (net.http_post(url := 'https://postman-echo.com/post', body := corpo, headers := '{"Content-Type": "application/json"}'::jsonb));
    t := t || E'\nPG_NET: teste enviado agora — rode de novo em alguns segundos para ver o resultado.';
  exception when others then t := t || E'\nPG_NET: erro ' || sqlerrm; end;
  return t || E'\nEsperado: {"texto": "Ação 🛒 — teste"} com 34 bytes.';
end $$;
revoke all on function todoist_teste() from public, anon, authenticated;

-- Diagnóstico 2: manda 4 tarefas de teste ao Todoist, cada uma com um campo a mais, e mostra qual o Todoist recusa.
-- Rodar 2 vezes com alguns segundos entre elas:  select todoist_teste2();   (as tarefas "TESTE TMC" podem ser apagadas)
create table if not exists todoist_diag2 (id bigint generated always as identity primary key, caso text, req bigint, criado_em timestamptz not null default now());
alter table todoist_diag2 enable row level security;
create or replace function todoist_teste2() returns text
language plpgsql security definer set search_path = public as $$
declare f todoist_fila; d todoist_destinos; t text := ''; x record; c record;
begin
  if exists (select 1 from todoist_diag2 where criado_em > now() - interval '30 minutes') then   -- já mandou: mostra o resultado
    for c in select * from todoist_diag2 where criado_em > now() - interval '30 minutes' order by id loop
      select status_code, content into x from net._http_response where id = c.req;
      t := t || c.caso || ': ' || case when x is null then 'ainda sem resposta' else 'status ' || x.status_code || ' ' || left(coalesce(x.content, ''), 220) end || E'\n';
    end loop;
    return t;
  end if;
  select * into f from todoist_fila order by id desc limit 1;
  if f.id is null then return 'fila vazia'; end if;
  d := todoist_destino(f.projeto);
  if d.section_id is null then return 'seção ainda sendo criada: rode de novo em alguns segundos'; end if;
  insert into todoist_diag2 (caso, req) values
    ('1 título simples + projeto', todoist_post('tasks', jsonb_build_object('content', 'TESTE TMC 1 (pode apagar)', 'project_id', d.project_id))),
    ('2 + seção', todoist_post('tasks', jsonb_build_object('content', 'TESTE TMC 2 (pode apagar)', 'project_id', d.project_id, 'section_id', d.section_id))),
    ('3 título real + seção', todoist_post('tasks', jsonb_build_object('content', 'TESTE TMC 3 ' || f.titulo, 'project_id', d.project_id, 'section_id', d.section_id))),
    ('4 + descrição', todoist_post('tasks', jsonb_build_object('content', 'TESTE TMC 4 (pode apagar)', 'description', f.descricao, 'project_id', d.project_id, 'section_id', d.section_id)));
  return 'Enviado. Projeto ' || d.project_id || ', seção ' || d.section_id || '. Rode de novo em alguns segundos para ver o resultado.';
end $$;
revoke all on function todoist_teste2() from public, anon, authenticated;
-- testes anteriores do Todoist: limpa para poder testar de novo
delete from todoist_diag2;
update todoist_fila set tentativas = 0, erro = null, req_id = null where enviado_em is null and erro is not null;

-- ============================================================================
-- DESENVOLVIMENTO: ambiente para criar abas novas sem mexer no sistema (só Irisvan e Tiago).
-- As abas em construção gravam SÓ em teste_dados (separado de tudo); ao publicar, passam a usar tabelas reais.
-- ============================================================================
create or replace function pode_dev() returns boolean
language sql stable security definer set search_path = public as $$ select coalesce((select admin or paga_entregas from perfis where id = auth.uid()), false) $$;
create table if not exists teste_dados (
  id bigint generated always as identity primary key,
  aba text not null,                 -- qual aba em construção (ex.: financeiro)
  colecao text not null,             -- o "tipo" do dado dentro da aba (ex.: contas)
  dados jsonb not null default '{}',
  criado_em timestamptz not null default now(),
  criado_por text,
  atualizado_em timestamptz not null default now()
);
create index if not exists teste_dados_idx on teste_dados (aba, colecao);
alter table teste_dados enable row level security;
drop policy if exists "dev ve teste" on teste_dados;
drop policy if exists "dev grava teste" on teste_dados;
drop policy if exists "dev altera teste" on teste_dados;
drop policy if exists "dev apaga teste" on teste_dados;
create policy "dev ve teste" on teste_dados for select to authenticated using ((select pode_dev()));
create policy "dev grava teste" on teste_dados for insert to authenticated with check ((select pode_dev()));
create policy "dev altera teste" on teste_dados for update to authenticated using ((select pode_dev()));
create policy "dev apaga teste" on teste_dados for delete to authenticated using ((select pode_dev()));
-- 💬 Pedidos: o Tiago (ou o Irisvan) escreve o que quer mudar no sistema, como numa conversa, com prints.
-- O Irisvan lê, copia para o Claude e muda a situação (novo → fazendo → pronto para testar → feito).
create table if not exists dev_pedidos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  criado_por text,
  titulo text not null,                                     -- 1ª linha do texto (resumo)
  descricao text not null default '',                       -- o texto inteiro
  pagina text not null default '',                          -- onde no sistema (Compras, Obras, nova aba…)
  prioridade text not null default 'media' check (prioridade in ('alta', 'media', 'baixa')),
  status text not null default 'novo' check (status in ('novo', 'andamento', 'testar', 'feito', 'descartado')),
  fotos text[] not null default '{}',                       -- prints no espaço "dev"
  resposta text not null default '',                        -- resposta do Irisvan / o que foi feito
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);
alter table dev_pedidos enable row level security;
drop policy if exists "dev ve" on dev_pedidos;
drop policy if exists "dev cria" on dev_pedidos;
drop policy if exists "dev altera" on dev_pedidos;
drop policy if exists "dev apaga" on dev_pedidos;
create policy "dev ve" on dev_pedidos for select to authenticated using ((select pode_dev()));
create policy "dev cria" on dev_pedidos for insert to authenticated with check ((select pode_dev()));
create policy "dev altera" on dev_pedidos for update to authenticated using ((select pode_dev()));
create policy "dev apaga" on dev_pedidos for delete to authenticated using ((select pode_dev()));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dev', 'dev', false, 5242880, array['image/jpeg','image/png','image/webp']) on conflict (id) do nothing;
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'], file_size_limit = 10485760 where id = 'dev';   -- anexos do Financeiro 2: boleto, nota e comprovante (foto ou PDF)
drop policy if exists "dev le prints" on storage.objects;
drop policy if exists "dev envia prints" on storage.objects;
drop policy if exists "dev apaga prints" on storage.objects;
create policy "dev le prints" on storage.objects for select to authenticated using (bucket_id = 'dev' and (select pode_dev()));
create policy "dev envia prints" on storage.objects for insert to authenticated with check (bucket_id = 'dev' and (select pode_dev()));
create policy "dev apaga prints" on storage.objects for delete to authenticated using (bucket_id = 'dev' and (select pode_dev()));

-- ============================================================================
-- SISTEMA 2: cópia do sistema inteiro para testar, numa "gaveta" separada (schema sistema2) do mesmo banco.
-- Só o Irisvan e o Tiago (pode_dev). Mesmo login e mesmas permissões (a tabela perfis é a do sistema real).
-- Começa zerado; vêm copiados só os cadastros de base: materiais, modelo de 1 bloco, preços das carradas,
-- perda padrão, pesos das etapas, itens de locação, apelidos e categorias.
-- Todoist e planilha do Google ficam DESLIGADOS lá (as funções viram "não faz nada").
-- Rodar este arquivo de novo atualiza a estrutura do Sistema 2 sem apagar os dados dele.
-- Para começar do zero: botão "Zerar" no Desenvolvimento (função sistema2.zerar()).
-- No Supabase, uma vez só: Project Settings › Data API › Exposed schemas → acrescentar sistema2.
-- ============================================================================
create schema if not exists sistema2;
grant usage on schema sistema2 to authenticated, service_role;
revoke all on schema sistema2 from anon;

do $s2$
declare
  r record; d text; novo boolean := false;
  externo constant text := '^(todoist_.*|sincronizar_planilhas|crono_status_planilha|novo_usuario)$';   -- falam com o mundo de fora (ou com o login)
begin
  perform set_config('search_path', 'public', true);
  -- 1) tabelas (todas, menos perfis)
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'perfis' order by 1 loop
    if to_regclass('sistema2.' || quote_ident(r.relname)) is null then
      execute format('create table sistema2.%I (like public.%I including all)', r.relname, r.relname);
      novo := true;
    end if;
  end loop;
  -- 2) colunas novas do sistema real que o Sistema 2 ainda não tem
  for r in select c.relname, a.attname, format_type(a.atttypid, a.atttypmod) tp, pg_get_expr(ad.adbin, ad.adrelid) def, a.attnotnull nn
      from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef ad on ad.adrelid = a.attrelid and ad.adnum = a.attnum
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'perfis' and a.attnum > 0 and not a.attisdropped
        and not exists (select 1 from pg_attribute b where b.attrelid = to_regclass('sistema2.' || quote_ident(c.relname)) and b.attname = a.attname and not b.attisdropped) loop
    execute format('alter table sistema2.%I add column %I %s%s%s', r.relname, r.attname, r.tp,
      case when r.def is not null and r.def not like 'nextval(%' then ' default ' || r.def else '' end,
      case when r.nn and r.def is not null and r.def not like 'nextval(%' then ' not null' else '' end);
  end loop;
  -- 3) contadores (serial) que ainda apontam para o sistema real → contador próprio
  for r in select c.relname, a.attname, substring(pg_get_expr(ad.adbin, ad.adrelid) from 'nextval\(''([^''.]+)''') seq
      from pg_attrdef ad join pg_class c on c.oid = ad.adrelid join pg_attribute a on a.attrelid = ad.adrelid and a.attnum = ad.adnum
      where c.relnamespace = 'sistema2'::regnamespace and pg_get_expr(ad.adbin, ad.adrelid) ~ '^nextval\(''[^''.]+''' loop
    execute format('create sequence if not exists sistema2.%I owned by sistema2.%I.%I', r.seq, r.relname, r.attname);
    execute format('select setval(''sistema2.%I'', greatest(1, coalesce((select max(%I) from sistema2.%I), 0)))', r.seq, r.attname, r.relname);
    execute format('alter table sistema2.%I alter column %I set default nextval(''sistema2.%I'')', r.relname, r.attname, r.seq);
  end loop;
  -- 4) LÊ TODAS as definições do sistema real AGORA (com a gaveta "public" ativa: os nomes saem sem gaveta)
  --    e só depois cria dentro do Sistema 2 — assim nada aponta para as tabelas reais.
  drop table if exists pg_temp.s2_def;
  create temp table s2_def (ordem int, tipo text, nome text, tabela text, def text, a1 text, a2 text, a3 text);
  insert into s2_def select 1, 'fk', k.conname, c.relname, pg_get_constraintdef(k.oid), null, null, null
    from pg_constraint k join pg_class c on c.oid = k.conrelid
    where k.contype = 'f' and c.relnamespace = 'public'::regnamespace and c.relname <> 'perfis'
      and not exists (select 1 from pg_constraint z where z.conrelid = to_regclass('sistema2.' || quote_ident(c.relname)) and z.conname = k.conname);
  insert into s2_def select 2, case when p.proname ~ externo then 'stub' else 'fn' end, p.proname, null,
      case when p.proname ~ externo then null else regexp_replace(pg_get_functiondef(p.oid), 'FUNCTION public\.', 'FUNCTION sistema2.') end,
      pg_get_function_arguments(p.oid), pg_get_function_identity_arguments(p.oid), pg_get_function_result(p.oid)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f';
  insert into s2_def select 3, 'view', c.relname, null, pg_get_viewdef(c.oid), array_to_string(c.reloptions, ', '), null, null
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v';
  insert into s2_def select 4, 'trig', t.tgname, c.relname,
      regexp_replace(regexp_replace(pg_get_triggerdef(t.oid), ' ON public\.', ' ON sistema2.'), 'EXECUTE FUNCTION public\.', 'EXECUTE FUNCTION sistema2.'), null, null, null
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
    where not t.tgisinternal and c.relnamespace = 'public'::regnamespace and c.relname <> 'perfis' and p.proname !~ externo;
  -- trava de segurança: nenhuma definição lida pode citar "public." (senão apontaria para o sistema real)
  if exists (select 1 from s2_def where tipo in ('view', 'trig', 'fk') and def ~ '\mpublic\.') then
    raise exception 'Sistema 2: definição apontando para o sistema real — nada foi criado. %', (select string_agg(nome, ', ') from s2_def where tipo in ('view', 'trig', 'fk') and def ~ '\mpublic\.');
  end if;
  -- 5) cria dentro do Sistema 2 (procurando primeiro as tabelas do Sistema 2)
  perform set_config('search_path', 'sistema2, public', true);
  for r in select * from s2_def order by ordem, nome loop
    begin
      if r.tipo = 'fk' then
        execute format('alter table sistema2.%I add constraint %I %s', r.tabela, r.nome, r.def);
      elsif r.tipo in ('fn', 'stub') then
        if r.tipo = 'stub' then   -- Todoist / planilha / login: no Sistema 2 não faz nada
          execute format('create or replace function sistema2.%I(%s) returns %s language plpgsql as %L', r.nome, r.a1, r.a3,
            case when r.a3 = 'trigger' then 'begin if tg_op = ''DELETE'' then return old; end if; return new; end'
                 when r.a3 = 'void' or r.a3 like 'SETOF %' or r.a3 like 'TABLE(%' then 'begin return; end' else 'begin return null; end' end);
        else
          execute r.def;
        end if;
        execute format('alter function sistema2.%I(%s) set search_path = sistema2, public', r.nome, r.a2);
        execute format('revoke execute on function sistema2.%I(%s) from anon, public', r.nome, r.a2);
        execute format('grant execute on function sistema2.%I(%s) to authenticated', r.nome, r.a2);
      elsif r.tipo = 'view' then
        execute format('drop view if exists sistema2.%I', r.nome);
        execute format('create view sistema2.%I%s as %s', r.nome, coalesce(' with (' || nullif(r.a1, '') || ')', ''), r.def);
      elsif r.tipo = 'trig' then
        execute format('drop trigger if exists %I on sistema2.%I', r.nome, r.tabela);
        execute r.def;
      end if;
    exception when others then raise notice 'Sistema 2 (% %): %', r.tipo, r.nome, sqlerrm;
    end;
  end loop;
  drop table if exists pg_temp.s2_def;
  -- 6) quem acessa: só o Irisvan e o Tiago, em tudo
  for r in select c.relname from pg_class c where c.relnamespace = 'sistema2'::regnamespace and c.relkind = 'r' loop
    execute format('alter table sistema2.%I enable row level security', r.relname);
    if not exists (select 1 from pg_policies where schemaname = 'sistema2' and tablename = r.relname and policyname = 'sistema 2') then
      execute format('create policy "sistema 2" on sistema2.%I for all to authenticated using ((select public.pode_dev())) with check ((select public.pode_dev()))', r.relname);
    end if;
  end loop;
  grant select, insert, update, delete on all tables in schema sistema2 to authenticated;
  grant usage, select on all sequences in schema sistema2 to authenticated;
  revoke all on all tables in schema sistema2 from anon;
  if novo then raise notice 'Sistema 2: tabelas criadas.'; end if;
end $s2$;

-- cadastros de base copiados do sistema real (só enche o que estiver vazio no Sistema 2)
create or replace function sistema2.copiar_base() returns text
language plpgsql security definer set search_path = sistema2, public as $$
declare t text; cols text; n int; feitos text := '';
begin
  foreach t in array array['materiais', 'modelo_bloco', 'material_precos', 'parametros', 'crono_pesos', 'loc_itens', 'material_apelidos', 'categorias'] loop
    if to_regclass('sistema2.' || t) is null or to_regclass('public.' || t) is null then continue; end if;
    execute format('select count(*) from sistema2.%I', t) into n;
    if n > 0 then continue; end if;
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols from information_schema.columns
      where table_schema = 'sistema2' and table_name = t and is_generated = 'NEVER'
        and column_name in (select column_name from information_schema.columns where table_schema = 'public' and table_name = t);
    execute format('insert into sistema2.%I (%s) overriding system value select %s from public.%I', t, cols, cols, t);
    get diagnostics n = row_count; feitos := feitos || t || ' (' || n || ') ';
  end loop;
  -- contadores dos ids continuam depois dos copiados
  for t, cols in select c.relname, a.attname from pg_attribute a join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'sistema2'::regnamespace and c.relkind = 'r' and a.attidentity <> '' loop
    execute format('select setval(pg_get_serial_sequence(''sistema2.%I'', %L), greatest(1, coalesce((select max(%I) from sistema2.%I), 0)))', t, cols, cols, t);
  end loop;
  return trim(feitos);
end $$;
revoke all on function sistema2.copiar_base() from public, anon, authenticated;

-- "Zerar" (botão no Desenvolvimento): apaga TUDO do Sistema 2 e copia de novo os cadastros de base. Não toca no sistema real.
create or replace function sistema2.zerar() returns text
language plpgsql security definer set search_path = sistema2, public as $$
declare l text;
begin
  if auth.uid() is not null and not public.pode_dev() then raise exception 'Só o Irisvan e o Tiago podem zerar o Sistema 2.'; end if;
  select string_agg(format('sistema2.%I', c.relname), ', ') into l from pg_class c where c.relnamespace = 'sistema2'::regnamespace and c.relkind = 'r';
  execute 'truncate ' || l || ' restart identity cascade';
  return sistema2.copiar_base();
end $$;
revoke all on function sistema2.zerar() from public, anon;
grant execute on function sistema2.zerar() to authenticated;
select sistema2.copiar_base();
notify pgrst, 'reload schema';
