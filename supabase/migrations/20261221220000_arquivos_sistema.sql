-- Arquivos do sistema (todas as fontes) e OPEX das estratégias
--
--   arquivos_sistema : arquivos de demanda, perdas, OPEX, CAPEX e CAPEX de
--                      perdas, que valem para o sistema inteiro (não por fonte).
--                      Pode haver vários arquivos de um mesmo tipo: são
--                      alternativas, e cada usuário escolhe uma na simulação.
--   dados_sistema    : série mensal importada de cada arquivo do sistema
--   modelos.arq_opex_estrategia / dados_simulacao.opex_estrategia :
--                      OPEX das estratégias, por modelo (fonte + cenário + estratégia)
--   simulacao_usuario: modo da demanda e das perdas (calculada ou importada) e
--                      os arquivos do sistema escolhidos — escolha de cada usuário
--
-- As colunas antigas por modelo (arq_demanda, arq_perdas, arq_capex_perdas,
-- arq_opex; dados_simulacao.demanda/perdas/capex_perdas/opex) e as tabelas de
-- referência capex_acao, capex_perdas e opex deixam de ser usadas pela
-- aplicação; nada é apagado aqui. simulacao_ssd.demanda_auto/perdas_auto
-- também deixam de ser usadas (o modo passa a ser escolha de cada usuário).

CREATE TABLE IF NOT EXISTS public.arquivos_sistema (
    id SERIAL PRIMARY KEY,
    tipo VARCHAR NOT NULL CHECK (tipo IN ('demanda', 'perdas', 'opex', 'capex', 'capex_perdas')),
    descricao VARCHAR NOT NULL CHECK (btrim(descricao) <> ''),
    arquivo VARCHAR NOT NULL,
    coluna VARCHAR NOT NULL,
    meses INTEGER,
    primeiro VARCHAR,
    ultimo VARCHAR,
    importado_em TIMESTAMPTZ,
    criado_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_arquivos_sistema_tipo ON public.arquivos_sistema(tipo);

CREATE TABLE IF NOT EXISTS public.dados_sistema (
    id_arquivo INTEGER NOT NULL REFERENCES public.arquivos_sistema(id) ON DELETE CASCADE,
    tempo VARCHAR NOT NULL,
    valor DOUBLE PRECISION,
    PRIMARY KEY (id_arquivo, tempo)
);

ALTER TABLE public.modelos ADD COLUMN IF NOT EXISTS arq_opex_estrategia VARCHAR;
ALTER TABLE public.dados_simulacao ADD COLUMN IF NOT EXISTS opex_estrategia DOUBLE PRECISION;

ALTER TABLE public.simulacao_usuario
  ADD COLUMN IF NOT EXISTS demanda_modo VARCHAR NOT NULL DEFAULT 'calculada'
    CHECK (demanda_modo IN ('calculada', 'importada')),
  ADD COLUMN IF NOT EXISTS id_arq_demanda INTEGER REFERENCES public.arquivos_sistema(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS perdas_modo VARCHAR NOT NULL DEFAULT 'calculada'
    CHECK (perdas_modo IN ('calculada', 'importada')),
  ADD COLUMN IF NOT EXISTS id_arq_perdas INTEGER REFERENCES public.arquivos_sistema(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS id_arq_opex INTEGER REFERENCES public.arquivos_sistema(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS id_arq_capex INTEGER REFERENCES public.arquivos_sistema(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS id_arq_capex_perdas INTEGER REFERENCES public.arquivos_sistema(id) ON DELETE SET NULL;

-- Mesmo padrão das demais tabelas do SSD: leitura pública, escrita autenticada
ALTER TABLE public.arquivos_sistema ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_read_arquivos_sistema" ON public.arquivos_sistema;
CREATE POLICY "anon_read_arquivos_sistema" ON public.arquivos_sistema FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_all_arquivos_sistema" ON public.arquivos_sistema;
CREATE POLICY "auth_all_arquivos_sistema" ON public.arquivos_sistema FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE public.dados_sistema ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_read_dados_sistema" ON public.dados_sistema;
CREATE POLICY "anon_read_dados_sistema" ON public.dados_sistema FOR SELECT USING (true);
DROP POLICY IF EXISTS "auth_all_dados_sistema" ON public.dados_sistema;
CREATE POLICY "auth_all_dados_sistema" ON public.dados_sistema FOR ALL TO authenticated USING (true) WITH CHECK (true);

GRANT ALL ON public.arquivos_sistema, public.dados_sistema TO anon, authenticated, service_role;
GRANT ALL ON SEQUENCE public.arquivos_sistema_id_seq TO anon, authenticated, service_role;

-- Quantos usuários escolheram cada arquivo (aviso antes de excluir um arquivo
-- em uso). simulacao_usuario só é visível ao dono pela RLS; esta função
-- devolve apenas a contagem, sem expor as escolhas de ninguém.
CREATE OR REPLACE FUNCTION public.uso_arquivo_sistema(p_id INTEGER) RETURNS INTEGER
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM public.simulacao_usuario
   WHERE id_arq_demanda = p_id OR id_arq_perdas = p_id OR id_arq_opex = p_id
      OR id_arq_capex = p_id OR id_arq_capex_perdas = p_id;
$$;
GRANT EXECUTE ON FUNCTION public.uso_arquivo_sistema(INTEGER) TO authenticated;
