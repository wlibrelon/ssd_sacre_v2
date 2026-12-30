-- Perdas: meta livre, mês final da redução e CAPEX de perdas como valor global
-- (decisões de 2026-12-29)
--
-- Passam a ser escolhas de cada usuário (simulacao_usuario):
--   perdas_inicio       : mês de início da redução (AAAA/MM) — antes era o
--                         parâmetro geral simulacao_ssd.inicio_perdas (que fica
--                         só como valor inicial para quem ainda não escolheu)
--   perdas_fim          : mês final da redução (AAAA/MM); nulo = fim do
--                         período simulado
--   perdas_meta_origem  : 'cenario' (cenário de perdas do cadastro, id_cp) ou
--                         'valor' (percentual digitado em perdas_meta_valor)
--   perdas_meta_valor   : meta digitada (%)
--   capex_perdas_global : CAPEX de perdas (R$) para todo o período da redução,
--                         distribuído em parcelas mensais iguais entre o início
--                         e o fim da redução
-- O percentual inicial de perdas continua geral (simulacao_ssd).
--
-- O CAPEX de perdas deixa de vir de arquivo: os arquivos do sistema do tipo
-- 'capex_perdas' são removidos (as escolhas ficam nulas pelo ON DELETE SET
-- NULL) e o tipo sai da lista permitida. A coluna id_arq_capex_perdas fica,
-- sem uso.

ALTER TABLE public.simulacao_usuario ADD COLUMN IF NOT EXISTS perdas_inicio VARCHAR;
ALTER TABLE public.simulacao_usuario ADD COLUMN IF NOT EXISTS perdas_fim VARCHAR;
ALTER TABLE public.simulacao_usuario ADD COLUMN IF NOT EXISTS perdas_meta_origem VARCHAR NOT NULL DEFAULT 'cenario';
ALTER TABLE public.simulacao_usuario ADD COLUMN IF NOT EXISTS perdas_meta_valor DOUBLE PRECISION;
ALTER TABLE public.simulacao_usuario ADD COLUMN IF NOT EXISTS capex_perdas_global DOUBLE PRECISION;

ALTER TABLE public.simulacao_usuario DROP CONSTRAINT IF EXISTS simulacao_usuario_perdas_meta_origem_check;
ALTER TABLE public.simulacao_usuario ADD CONSTRAINT simulacao_usuario_perdas_meta_origem_check
  CHECK (perdas_meta_origem IN ('cenario', 'valor'));
ALTER TABLE public.simulacao_usuario DROP CONSTRAINT IF EXISTS simulacao_usuario_capex_perdas_global_check;
ALTER TABLE public.simulacao_usuario ADD CONSTRAINT simulacao_usuario_capex_perdas_global_check
  CHECK (capex_perdas_global IS NULL OR capex_perdas_global >= 0);

DELETE FROM public.arquivos_sistema WHERE tipo = 'capex_perdas';
ALTER TABLE public.arquivos_sistema DROP CONSTRAINT IF EXISTS arquivos_sistema_tipo_check;
ALTER TABLE public.arquivos_sistema ADD CONSTRAINT arquivos_sistema_tipo_check
  CHECK (tipo IN ('demanda', 'perdas', 'opex'));
