// Arquivos do sistema: séries mensais que valem para todas as fontes (demanda,
// perdas, OPEX, CAPEX e CAPEX de perdas). Pode haver vários arquivos de um
// mesmo tipo — são alternativas; cada usuário escolhe um na simulação.
import { supabase } from '@/lib/supabase/client'

export type TipoArquivoSistema = 'demanda' | 'perdas' | 'opex' | 'capex' | 'capex_perdas'

export const TIPOS_ARQUIVO_SISTEMA: { valor: TipoArquivoSistema; nome: string; unidade: string; pasta: string }[] = [
  { valor: 'demanda', nome: 'Demanda', unidade: 'm³/mês', pasta: 'demandas' },
  { valor: 'perdas', nome: 'Perdas', unidade: '%', pasta: 'perdas' },
  { valor: 'opex', nome: 'OPEX do sistema', unidade: 'R$/mês', pasta: 'opex' },
  { valor: 'capex', nome: 'CAPEX do sistema', unidade: 'R$/mês', pasta: 'capex' },
  { valor: 'capex_perdas', nome: 'CAPEX de perdas', unidade: 'R$/mês', pasta: 'capex_perdas' },
]

export const nomeTipoArquivo = (t: string) => TIPOS_ARQUIVO_SISTEMA.find((x) => x.valor === t)?.nome ?? t

export type ArquivoSistema = {
  id: number
  tipo: TipoArquivoSistema
  descricao: string
  arquivo: string
  coluna: string
  coluna_pop: string | null
  meses: number | null
  primeiro: string | null
  ultimo: string | null
  importado_em: string | null
}

export async function listarArquivosSistema(): Promise<ArquivoSistema[]> {
  const { data, error } = await supabase
    .from('arquivos_sistema')
    .select('id, tipo, descricao, arquivo, coluna, coluna_pop, meses, primeiro, ultimo, importado_em')
    .order('tipo')
    .order('descricao')
  if (error) throw error
  return (data as ArquivoSistema[]) || []
}

/** Série de um arquivo do sistema como mapa tempo → valor (em páginas: o
 * PostgREST devolve no máximo 1000 linhas por consulta). */
export async function carregarSerieSistema(idArquivo: number): Promise<Record<string, number>> {
  const mapa: Record<string, number> = {}
  const pagina = 1000
  for (let de = 0; ; de += pagina) {
    const { data, error } = await supabase
      .from('dados_sistema')
      .select('tempo, valor')
      .eq('id_arquivo', idArquivo)
      .order('tempo')
      .range(de, de + pagina - 1)
    if (error) throw error
    ;((data as any[]) || []).forEach((r) => {
      if (r.valor !== null && r.valor !== undefined && Number.isFinite(Number(r.valor))) mapa[r.tempo] = Number(r.valor)
    })
    if (!data || data.length < pagina) break
  }
  return mapa
}

/** População (hab.) de um arquivo de demanda, como mapa tempo → população. */
export async function carregarPopulacaoSistema(idArquivo: number): Promise<Record<string, number>> {
  const mapa: Record<string, number> = {}
  const pagina = 1000
  for (let de = 0; ; de += pagina) {
    const { data, error } = await supabase
      .from('dados_sistema')
      .select('tempo, populacao')
      .eq('id_arquivo', idArquivo)
      .not('populacao', 'is', null)
      .order('tempo')
      .range(de, de + pagina - 1)
    if (error) throw error
    ;((data as any[]) || []).forEach((r) => {
      if (Number.isFinite(Number(r.populacao)) && Number(r.populacao) > 0) mapa[r.tempo] = Number(r.populacao)
    })
    if (!data || data.length < pagina) break
  }
  return mapa
}

/** Rótulo de um arquivo com o período que cobre */
export const rotuloArquivo = (a: ArquivoSistema) =>
  `${a.descricao}${a.primeiro && a.ultimo ? ` (${a.primeiro} a ${a.ultimo})` : ''}`
