-- Indicadores para simulação
--
--   indicadores        : passa a ser geral (a fonte vem do modelo) e ganha
--                        métrica do período, combinação entre fontes e sentido
--   modelo_indicadores : arquivos de indicador de cada modelo (vários por modelo;
--                        um mesmo arquivo pode alimentar vários indicadores,
--                        uma coluna para cada)
--   dados_indicador    : série mensal importada (modelo × indicador × mês),
--                        separada de dados_simulacao — importar ou reimportar
--                        um indicador não mexe nos dados principais e vice-versa
--
-- O modelo antigo (modelos.arq_indicador, dados_simulacao.valores_extras e
-- indicadores_aplicado) deixa de ser usado pela aplicação; nada é apagado aqui.

ALTER TABLE public.indicadores
  ADD COLUMN IF NOT EXISTS metrica VARCHAR
    CHECK (metrica IN ('minimo', 'media', 'mediana', 'maximo', 'inicial', 'final', 'soma')),
  ADD COLUMN IF NOT EXISTS combinacao VARCHAR
    CHECK (combinacao IN ('soma', 'media', 'media_ponderada', 'maximo', 'minimo', 'por_fonte')),
  ADD COLUMN IF NOT EXISTS sentido VARCHAR
    CHECK (sentido IN ('maior', 'menor'));

CREATE TABLE IF NOT EXISTS public.modelo_indicadores (
    id SERIAL PRIMARY KEY,
    id_mod INTEGER NOT NULL REFERENCES public.modelos(id_mod) ON DELETE CASCADE,
    id_indicador INTEGER NOT NULL REFERENCES public.indicadores(id_indicador) ON DELETE CASCADE,
    arquivo VARCHAR NOT NULL,
    coluna VARCHAR NOT NULL,
    meses INTEGER,
    importado_em TIMESTAMPTZ,
    criado_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (id_mod, id_indicador)
);
CREATE INDEX IF NOT EXISTS idx_modelo_indicadores_mod ON public.modelo_indicadores(id_mod);

CREATE TABLE IF NOT EXISTS public.dados_indicador (
    id_mod INTEGER NOT NULL,
    id_indicador INTEGER NOT NULL,
    tempo VARCHAR NOT NULL,
    valor DOUBLE PRECISION,
    PRIMARY KEY (id_mod, id_indicador, tempo),
    FOREIGN KEY (id_mod, id_indicador)
      REFERENCES public.modelo_indicadores(id_mod, id_indicador) ON DELETE CASCADE
);

-- Mesmo padrão das demais tabelas do SSD: leitura pública, escrita autenticada
ALTER TABLE public.modelo_indicadores ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_read_modelo_indicadores" ON public.modelo_indicadores;
CREATE POLICY "anon_read_modelo_indicadores" ON public.modelo_indicadores FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_all_modelo_indicadores" ON public.modelo_indicadores;
CREATE POLICY "auth_all_modelo_indicadores" ON public.modelo_indicadores FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.dados_indicador ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_read_dados_indicador" ON public.dados_indicador;
CREATE POLICY "anon_read_dados_indicador" ON public.dados_indicador FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_all_dados_indicador" ON public.dados_indicador;
CREATE POLICY "auth_all_dados_indicador" ON public.dados_indicador FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON public.modelo_indicadores, public.dados_indicador TO anon, authenticated, service_role;
GRANT ALL ON SEQUENCE public.modelo_indicadores_id_seq TO anon, authenticated, service_role;

-- Ao excluir um indicador, remove também a sua linha na configuração da matriz
CREATE OR REPLACE FUNCTION public.remover_indicador_da_matriz() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.matriz_decisao_config
   WHERE indicador = 'ind_' || OLD.id_indicador
      OR indicador LIKE 'ind\_' || OLD.id_indicador || '\_f%';
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_remover_indicador_da_matriz ON public.indicadores;
CREATE TRIGGER trg_remover_indicador_da_matriz AFTER DELETE ON public.indicadores
  FOR EACH ROW EXECUTE FUNCTION public.remover_indicador_da_matriz();
