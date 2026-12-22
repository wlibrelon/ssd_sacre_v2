-- População associada aos arquivos de demanda do sistema
--
--   arquivos_sistema.coluna_pop : coluna de população do arquivo (opcional;
--                                 só para arquivos do tipo demanda)
--   dados_sistema.populacao     : população do mês (hab.), importada junto
--                                 com a demanda
--
-- Usada quando o usuário escolhe "Demanda importada": preenche a população da
-- simulação (aba População, população inicial/final), o consumo per capita
-- resultante, a população não atendida e o custo por habitante.

ALTER TABLE public.arquivos_sistema ADD COLUMN IF NOT EXISTS coluna_pop VARCHAR;
ALTER TABLE public.dados_sistema ADD COLUMN IF NOT EXISTS populacao DOUBLE PRECISION;
