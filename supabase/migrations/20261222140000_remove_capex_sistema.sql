-- Sem CAPEX do sistema (decisão de 2026-12-22): qualquer CAPEX extra entra
-- como CAPEX de estratégia, no arquivo do modelo. Remove os arquivos do tipo
-- 'capex' (as escolhas dos usuários ficam nulas pelo ON DELETE SET NULL) e
-- retira o tipo da lista permitida. A coluna simulacao_usuario.id_arq_capex
-- fica, sem uso.

DELETE FROM public.arquivos_sistema WHERE tipo = 'capex';

ALTER TABLE public.arquivos_sistema DROP CONSTRAINT IF EXISTS arquivos_sistema_tipo_check;
ALTER TABLE public.arquivos_sistema ADD CONSTRAINT arquivos_sistema_tipo_check
  CHECK (tipo IN ('demanda', 'perdas', 'opex', 'capex_perdas'));
