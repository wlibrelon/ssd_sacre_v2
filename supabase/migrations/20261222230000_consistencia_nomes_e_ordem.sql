-- 1) Consistência de nomes de cenários, tipos de cenário e ações (estratégias)
--
-- As combinações dos modelos e das listas de simulação são gravadas pelo NOME:
--   cenário    → "<tipo de cenário>: <cenário>"  (ex.: "Cenários Climáticos: Pessimista")
--   estratégia → "<ação>"                        (ex.: "Instalar Barraginhas")
-- em modelos.cenario/estrategia, selecao_cenarios.cenarios/estrategias e
-- simulacao_modelos.cenarios/estrategias (JSONB, listas de textos).
--
-- Ao renomear, os gatilhos abaixo atualizam esses textos em todas as tabelas,
-- para que modelos, listas e simulações gravadas continuem reconhecidos.
-- Também impedem:
--   • renomear para um nome que já existe (as combinações ficariam ambíguas);
--   • nome vazio;
--   • excluir um cenário, tipo de cenário ou ação usado em algum modelo ou
--     lista de simulação (os modelos ficariam órfãos).
--
-- 2) Ordem de montagem da simulação (pergunta do gestor)
--   simulacao_ssd.ordem_montagem_padrao : padrão geral ('cenarios' | 'estrategias')
--   simulacao_usuario.ordem_montagem    : escolha do usuário (nulo = padrão geral)

-- ─── Funções auxiliares ──────────────────────────────────────────────────────

-- Troca, numa lista JSONB de textos, cada elemento igual a p_antigo por p_novo
-- (mantém a ordem; outros tipos de JSON voltam sem mudança).
CREATE OR REPLACE FUNCTION public.jsonb_lista_trocar(p_lista JSONB, p_antigo TEXT, p_novo TEXT)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_lista IS NULL OR jsonb_typeof(p_lista) <> 'array' THEN p_lista
    ELSE COALESCE(
      (SELECT jsonb_agg(CASE WHEN e.valor = p_antigo THEN to_jsonb(p_novo) ELSE to_jsonb(e.valor) END ORDER BY e.ord)
         FROM jsonb_array_elements_text(p_lista) WITH ORDINALITY AS e(valor, ord)),
      '[]'::jsonb)
  END
$$;

-- Troca o prefixo "<antigo>: " por "<novo>: " nos elementos de uma lista JSONB
CREATE OR REPLACE FUNCTION public.jsonb_lista_trocar_prefixo(p_lista JSONB, p_antigo TEXT, p_novo TEXT)
RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_lista IS NULL OR jsonb_typeof(p_lista) <> 'array' THEN p_lista
    ELSE COALESCE(
      (SELECT jsonb_agg(
                CASE WHEN left(e.valor, length(p_antigo) + 2) = p_antigo || ': '
                     THEN to_jsonb(p_novo || ': ' || substr(e.valor, length(p_antigo) + 3))
                     ELSE to_jsonb(e.valor) END
                ORDER BY e.ord)
         FROM jsonb_array_elements_text(p_lista) WITH ORDINALITY AS e(valor, ord)),
      '[]'::jsonb)
  END
$$;

-- Lista JSONB contém algum elemento com o prefixo "<p>: "?
CREATE OR REPLACE FUNCTION public.jsonb_lista_tem_prefixo(p_lista JSONB, p_prefixo TEXT)
RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT p_lista IS NOT NULL AND jsonb_typeof(p_lista) = 'array' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(p_lista) e(valor)
     WHERE left(e.valor, length(p_prefixo) + 2) = p_prefixo || ': ')
$$;

-- Troca um rótulo (cenário ou estratégia) em todas as tabelas de combinações
CREATE OR REPLACE FUNCTION public.ssd_trocar_rotulo(p_campo TEXT, p_antigo TEXT, p_novo TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_antigo IS NULL OR p_novo IS NULL OR p_antigo = p_novo THEN RETURN; END IF;
  IF p_campo = 'cenario' THEN
    UPDATE modelos SET cenario = jsonb_lista_trocar(cenario, p_antigo, p_novo) WHERE cenario ? p_antigo;
    UPDATE selecao_cenarios SET cenarios = jsonb_lista_trocar(cenarios, p_antigo, p_novo) WHERE cenarios ? p_antigo;
    UPDATE simulacao_modelos SET cenarios = jsonb_lista_trocar(cenarios, p_antigo, p_novo) WHERE cenarios ? p_antigo;
  ELSE
    UPDATE modelos SET estrategia = jsonb_lista_trocar(estrategia, p_antigo, p_novo) WHERE estrategia ? p_antigo;
    UPDATE selecao_cenarios SET estrategias = jsonb_lista_trocar(estrategias, p_antigo, p_novo) WHERE estrategias ? p_antigo;
    UPDATE simulacao_modelos SET estrategias = jsonb_lista_trocar(estrategias, p_antigo, p_novo) WHERE estrategias ? p_antigo;
  END IF;
END $$;

-- Rótulo usado em algum modelo ou lista de simulação?
CREATE OR REPLACE FUNCTION public.ssd_rotulo_em_uso(p_campo TEXT, p_rotulo TEXT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN p_campo = 'cenario' THEN
    EXISTS (SELECT 1 FROM modelos WHERE cenario ? p_rotulo)
    OR EXISTS (SELECT 1 FROM selecao_cenarios WHERE cenarios ? p_rotulo)
  ELSE
    EXISTS (SELECT 1 FROM modelos WHERE estrategia ? p_rotulo)
    OR EXISTS (SELECT 1 FROM selecao_cenarios WHERE estrategias ? p_rotulo)
  END
$$;

-- ─── Ações (estratégias) ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.trg_acoes_nome()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF public.ssd_rotulo_em_uso('estrategia', OLD.descricao) THEN
      RAISE EXCEPTION 'A ação "%" é usada em modelos ou listas de simulação e não pode ser excluída. Exclua ou altere esses modelos antes.', OLD.descricao;
    END IF;
    RETURN OLD;
  END IF;
  NEW.descricao := btrim(NEW.descricao);
  IF COALESCE(NEW.descricao, '') = '' THEN
    RAISE EXCEPTION 'O nome da ação não pode ficar vazio.';
  END IF;
  IF EXISTS (SELECT 1 FROM acoes WHERE lower(btrim(descricao)) = lower(NEW.descricao)
              AND id_acao IS DISTINCT FROM NEW.id_acao) THEN
    RAISE EXCEPTION 'Já existe uma ação chamada "%".', NEW.descricao;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.descricao IS DISTINCT FROM OLD.descricao THEN
    PERFORM public.ssd_trocar_rotulo('estrategia', OLD.descricao, NEW.descricao);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_acoes_nome ON public.acoes;
CREATE TRIGGER trg_acoes_nome BEFORE INSERT OR UPDATE OF descricao OR DELETE ON public.acoes
  FOR EACH ROW EXECUTE FUNCTION public.trg_acoes_nome();

-- ─── Cenários ────────────────────────────────────────────────────────────────
-- Um cenário pode estar ligado a vários tipos (tipo_cenario_cenario): o rótulo
-- muda em cada um deles.

CREATE OR REPLACE FUNCTION public.trg_cenarios_nome()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t RECORD;
BEGIN
  IF TG_OP = 'DELETE' THEN
    FOR t IN SELECT tc.descricao FROM tipo_cenario_cenario tcc JOIN tipos_cenarios tc ON tc.id_tc = tcc.id_tc
              WHERE tcc.id_c = OLD.id_cenarios LOOP
      IF public.ssd_rotulo_em_uso('cenario', t.descricao || ': ' || OLD.cenarios) THEN
        RAISE EXCEPTION 'O cenário "%: %" é usado em modelos ou listas de simulação e não pode ser excluído. Exclua ou altere esses modelos antes.', t.descricao, OLD.cenarios;
      END IF;
    END LOOP;
    RETURN OLD;
  END IF;
  NEW.cenarios := btrim(NEW.cenarios);
  IF COALESCE(NEW.cenarios, '') = '' THEN
    RAISE EXCEPTION 'O nome do cenário não pode ficar vazio.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.cenarios IS DISTINCT FROM OLD.cenarios THEN
    FOR t IN SELECT tc.id_tc, tc.descricao FROM tipo_cenario_cenario tcc JOIN tipos_cenarios tc ON tc.id_tc = tcc.id_tc
              WHERE tcc.id_c = NEW.id_cenarios LOOP
      -- Outro cenário do mesmo tipo já tem esse nome?
      IF EXISTS (SELECT 1 FROM tipo_cenario_cenario x JOIN cenarios c ON c.id_cenarios = x.id_c
                  WHERE x.id_tc = t.id_tc AND c.id_cenarios <> NEW.id_cenarios
                    AND lower(btrim(c.cenarios)) = lower(NEW.cenarios)) THEN
        RAISE EXCEPTION 'Já existe o cenário "%" no tipo "%".', NEW.cenarios, t.descricao;
      END IF;
      PERFORM public.ssd_trocar_rotulo('cenario', t.descricao || ': ' || OLD.cenarios, t.descricao || ': ' || NEW.cenarios);
    END LOOP;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_cenarios_nome ON public.cenarios;
CREATE TRIGGER trg_cenarios_nome BEFORE INSERT OR UPDATE OF cenarios OR DELETE ON public.cenarios
  FOR EACH ROW EXECUTE FUNCTION public.trg_cenarios_nome();

-- ─── Tipos de cenário ────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.trg_tipos_cenarios_nome()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM modelos WHERE jsonb_lista_tem_prefixo(cenario, OLD.descricao))
       OR EXISTS (SELECT 1 FROM selecao_cenarios WHERE jsonb_lista_tem_prefixo(cenarios, OLD.descricao)) THEN
      RAISE EXCEPTION 'O tipo de cenário "%" é usado em modelos ou listas de simulação e não pode ser excluído. Exclua ou altere esses modelos antes.', OLD.descricao;
    END IF;
    RETURN OLD;
  END IF;
  NEW.descricao := btrim(NEW.descricao);
  IF COALESCE(NEW.descricao, '') = '' THEN
    RAISE EXCEPTION 'O nome do tipo de cenário não pode ficar vazio.';
  END IF;
  IF EXISTS (SELECT 1 FROM tipos_cenarios WHERE lower(btrim(descricao)) = lower(NEW.descricao)
              AND id_tc IS DISTINCT FROM NEW.id_tc) THEN
    RAISE EXCEPTION 'Já existe um tipo de cenário chamado "%".', NEW.descricao;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.descricao IS DISTINCT FROM OLD.descricao THEN
    UPDATE modelos SET cenario = jsonb_lista_trocar_prefixo(cenario, OLD.descricao, NEW.descricao)
     WHERE jsonb_lista_tem_prefixo(cenario, OLD.descricao);
    UPDATE selecao_cenarios SET cenarios = jsonb_lista_trocar_prefixo(cenarios, OLD.descricao, NEW.descricao)
     WHERE jsonb_lista_tem_prefixo(cenarios, OLD.descricao);
    UPDATE simulacao_modelos SET cenarios = jsonb_lista_trocar_prefixo(cenarios, OLD.descricao, NEW.descricao)
     WHERE jsonb_lista_tem_prefixo(cenarios, OLD.descricao);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_tipos_cenarios_nome ON public.tipos_cenarios;
CREATE TRIGGER trg_tipos_cenarios_nome BEFORE INSERT OR UPDATE OF descricao OR DELETE ON public.tipos_cenarios
  FOR EACH ROW EXECUTE FUNCTION public.trg_tipos_cenarios_nome();

-- ─── Ordem de montagem ───────────────────────────────────────────────────────

ALTER TABLE public.simulacao_ssd ADD COLUMN IF NOT EXISTS ordem_montagem_padrao VARCHAR NOT NULL DEFAULT 'cenarios';
ALTER TABLE public.simulacao_ssd DROP CONSTRAINT IF EXISTS simulacao_ssd_ordem_montagem_padrao_check;
ALTER TABLE public.simulacao_ssd ADD CONSTRAINT simulacao_ssd_ordem_montagem_padrao_check
  CHECK (ordem_montagem_padrao IN ('cenarios', 'estrategias'));

ALTER TABLE public.simulacao_usuario ADD COLUMN IF NOT EXISTS ordem_montagem VARCHAR;
ALTER TABLE public.simulacao_usuario DROP CONSTRAINT IF EXISTS simulacao_usuario_ordem_montagem_check;
ALTER TABLE public.simulacao_usuario ADD CONSTRAINT simulacao_usuario_ordem_montagem_check
  CHECK (ordem_montagem IS NULL OR ordem_montagem IN ('cenarios', 'estrategias'));
