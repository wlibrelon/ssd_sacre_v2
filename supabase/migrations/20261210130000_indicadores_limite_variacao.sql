-- Indicadores para simulação: novas métricas (variação no período, taxa anual,
-- meses além do limite) e limite de referência com o lado em que é ultrapassado.

ALTER TABLE public.indicadores DROP CONSTRAINT IF EXISTS indicadores_metrica_check;
ALTER TABLE public.indicadores ADD CONSTRAINT indicadores_metrica_check
  CHECK (metrica IN ('minimo', 'media', 'mediana', 'maximo', 'inicial', 'final', 'soma',
                     'variacao', 'taxa_anual', 'meses_limite'));

ALTER TABLE public.indicadores
  ADD COLUMN IF NOT EXISTS limite DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS limite_lado VARCHAR CHECK (limite_lado IN ('acima', 'abaixo'));

-- "Meses além do limite" só faz sentido com um limite definido
ALTER TABLE public.indicadores DROP CONSTRAINT IF EXISTS indicadores_meses_limite_check;
ALTER TABLE public.indicadores ADD CONSTRAINT indicadores_meses_limite_check
  CHECK (metrica IS DISTINCT FROM 'meses_limite' OR limite IS NOT NULL);
