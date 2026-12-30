-- CAPEX do sistema de volta (decisão de 2026-12-29) e arquivos em dois formatos
--
-- CAPEX do sistema: investimentos que não pertencem a uma fonte nem a uma
-- estratégia (ETA, reservatórios, adutoras, setorização…). Só entram nos
-- custos — não alteram a água disponível. Escolha de cada usuário em
-- simulacao_usuario.id_arq_capex (coluna já existente).
--
-- Formatos dos arquivos de CAPEX e OPEX do sistema:
--   'serie' : série mensal (tempo + valor), como os demais arquivos do sistema
--   'itens' : uma linha por investimento/custo:
--             CAPEX → descricao,valor,inicio,fim        (valor global, dividido
--                     em parcelas mensais iguais de inicio a fim; sem fim =
--                     desembolso único no mês de início)
--             OPEX  → descricao,valor_mensal,inicio,fim (valor por mês; sem
--                     fim = até o fim do período simulado)
--             A série mensal é montada na simulação, para o período escolhido.
--   arquivos_sistema.itens guarda a lista (JSONB) dos arquivos 'itens'.

ALTER TABLE public.arquivos_sistema ADD COLUMN IF NOT EXISTS formato VARCHAR NOT NULL DEFAULT 'serie';
ALTER TABLE public.arquivos_sistema ADD COLUMN IF NOT EXISTS itens JSONB;
ALTER TABLE public.arquivos_sistema DROP CONSTRAINT IF EXISTS arquivos_sistema_formato_check;
ALTER TABLE public.arquivos_sistema ADD CONSTRAINT arquivos_sistema_formato_check
  CHECK (formato IN ('serie', 'itens'));

ALTER TABLE public.arquivos_sistema DROP CONSTRAINT IF EXISTS arquivos_sistema_tipo_check;
ALTER TABLE public.arquivos_sistema ADD CONSTRAINT arquivos_sistema_tipo_check
  CHECK (tipo IN ('demanda', 'perdas', 'opex', 'capex'));
