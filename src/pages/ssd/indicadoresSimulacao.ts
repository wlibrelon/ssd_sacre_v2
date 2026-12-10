// Indicadores para simulação: cadastro (métrica, combinação entre fontes e
// sentido), leitura das séries importadas e cálculo dos resultados.
//
// Duas contas, em sequência:
//   1. Mês a mês, juntar as fontes num valor do sistema (campo "combinacao"),
//      usando só as fontes que têm dados do indicador. "por_fonte" não junta:
//      gera uma série para cada fonte.
//   2. Resumir o período a partir dessa série (campo "metrica").
//
// Gravação: cada série grava as sete métricas (chave "<base>|<metrica>"); a
// métrica escolhida no cadastro é aplicada na hora de exibir e comparar. Assim,
// mudar a métrica no cadastro vale também para as simulações já gravadas.
import { supabase } from '@/lib/supabase/client'
import type { ResultadoIndicador } from './resultadosSimulacao'

export type Metrica =
  | 'minimo'
  | 'media'
  | 'mediana'
  | 'maximo'
  | 'inicial'
  | 'final'
  | 'soma'
  | 'variacao'
  | 'taxa_anual'
  | 'meses_limite'
/** Lado em que o limite de referência é ultrapassado */
export type LadoLimite = 'acima' | 'abaixo'
export type Combinacao = 'soma' | 'media' | 'media_ponderada' | 'maximo' | 'minimo' | 'por_fonte'
export type Sentido = 'maior' | 'menor'

export type IndicadorCadastro = {
  id_indicador: number
  descricao: string | null
  unidade: string | null
  campo_extra: string | null
  metrica: Metrica | null
  combinacao: Combinacao | null
  sentido: Sentido | null
  limite: number | null
  limite_lado: LadoLimite | null
}

export const METRICAS: { valor: Metrica; nome: string }[] = [
  { valor: 'minimo', nome: 'Mínimo' },
  { valor: 'media', nome: 'Média' },
  { valor: 'mediana', nome: 'Mediana' },
  { valor: 'maximo', nome: 'Máximo' },
  { valor: 'inicial', nome: 'Valor inicial' },
  { valor: 'final', nome: 'Valor final' },
  { valor: 'soma', nome: 'Soma' },
  { valor: 'variacao', nome: 'Variação no período' },
  { valor: 'taxa_anual', nome: 'Taxa anual' },
  { valor: 'meses_limite', nome: 'Meses além do limite' },
]

/** Explicação curta de cada métrica (cadastro) */
export const AJUDA_METRICA: Partial<Record<Metrica, string>> = {
  variacao: 'valor final − valor inicial',
  taxa_anual: 'variação ÷ anos entre o primeiro e o último mês',
  meses_limite: 'meses em que o valor ultrapassa o limite de referência (exige limite)',
}

/** Sentido usado na comparação: "meses além do limite" é sempre menor-melhor;
 * as demais métricas seguem o sentido do indicador. */
export const sentidoDaMetrica = (i: IndicadorCadastro, metrica: string): Sentido =>
  metrica === 'meses_limite' ? 'menor' : i.sentido || 'menor'

/** Unidade do valor de uma métrica */
export const unidadeDaMetrica = (i: IndicadorCadastro, metrica: string): string | null =>
  metrica === 'meses_limite' ? 'meses' : metrica === 'taxa_anual' ? (i.unidade ? `${i.unidade}/ano` : 'por ano') : i.unidade

export const COMBINACOES: { valor: Combinacao; nome: string; exemplo: string }[] = [
  { valor: 'soma', nome: 'Soma', exemplo: 'quantidades que se somam, como carga de poluente (kg)' },
  { valor: 'media', nome: 'Média simples', exemplo: 'cada fonte conta igual, sem considerar o volume' },
  {
    valor: 'media_ponderada',
    nome: 'Média ponderada pela vazão',
    exemplo: 'concentrações da água misturada, como turbidez',
  },
  { valor: 'maximo', nome: 'Máximo', exemplo: 'critério conservador: a pior fonte' },
  { valor: 'minimo', nome: 'Mínimo', exemplo: 'a fonte com o menor valor' },
  {
    valor: 'por_fonte',
    nome: 'Por fonte (não combinar)',
    exemplo: 'grandezas próprias de cada fonte, como rebaixamento do nível freático',
  },
]

export const nomeMetrica = (m: string | null | undefined) => METRICAS.find((x) => x.valor === m)?.nome ?? '—'
export const nomeCombinacao = (c: string | null | undefined) => COMBINACOES.find((x) => x.valor === c)?.nome ?? '—'

/** Valores usados quando o cadastro ainda não foi completado (indicadores antigos). */
export const metricaDe = (i: IndicadorCadastro): Metrica => i.metrica || 'media'
export const combinacaoDe = (i: IndicadorCadastro): Combinacao => i.combinacao || 'media'
export const sentidoDe = (i: IndicadorCadastro): Sentido => sentidoDaMetrica(i, metricaDe(i))

/** Chave da série: "ind_<id>" ou, por fonte, "ind_<id>_f<id_fonte>". */
export const chaveIndicador = (idIndicador: number, idFonte: number | null) =>
  idFonte === null ? `ind_${idIndicador}` : `ind_${idIndicador}_f${idFonte}`

/** Lê "ind_5" / "ind_5_f2" (com ou sem "|metrica"). */
export function lerChave(chave: string): { base: string; id_indicador: number; id_fonte: number | null; metrica: string | null } | null {
  const m = /^ind_(\d+)(?:_f(\d+))?(?:\|(\w+))?$/.exec(chave)
  if (!m) return null
  return {
    base: m[2] ? `ind_${m[1]}_f${m[2]}` : `ind_${m[1]}`,
    id_indicador: Number(m[1]),
    id_fonte: m[2] ? Number(m[2]) : null,
    metrica: m[3] ?? null,
  }
}

/** Normaliza a data de um CSV para o mês "AAAA/MM", qualquer que seja o
 * formato: AAAA-MM, AAAA/MM, AAAA-MM-DD, AAAA/MM/DD (com ou sem hora),
 * DD/MM/AAAA, DD-MM-AAAA e MM/AAAA. Antes, "2026-01" e "2026-01-01" viravam
 * meses diferentes e duplicavam o período de um modelo. */
export function normalizarTempo(bruto: string): string {
  const t = (bruto || '').trim().replace(/^["']+|["']+$/g, '').trim()
  const mes = (a: string, m: string) => `${a}/${m.padStart(2, '0')}`
  let r = /^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?(?:[ T].*)?$/.exec(t)
  if (r) return mes(r[1], r[2])
  r = /^\d{1,2}[-/.](\d{1,2})[-/.](\d{4})(?:[ T].*)?$/.exec(t)
  if (r) return mes(r[2], r[1])
  r = /^(\d{1,2})[-/.](\d{4})$/.exec(t)
  if (r) return mes(r[2], r[1])
  return t.replace(/-/g, '/')
}

/** Mês como número contínuo (ano × 12 + mês) a partir de "AAAA/MM…" */
const mesContinuo = (tempo: string) => {
  const m = /^(\d{4})\D(\d{1,2})/.exec(tempo || '')
  return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null
}

export function calcularMetricas(
  serie: { tempo: string; valor: number }[],
  limite?: { valor: number | null; lado: LadoLimite | null },
): Record<Metrica, number | null> {
  const valores = serie.map((p) => p.valor)
  const n = valores.length
  const vazio = Object.fromEntries(METRICAS.map((m) => [m.valor, null])) as Record<Metrica, number | null>
  if (n === 0) return vazio
  const ord = [...valores].sort((a, b) => a - b)
  const soma = valores.reduce((s, v) => s + v, 0)
  const variacao = valores[n - 1] - valores[0]
  // Anos entre o primeiro e o último mês com dado (pelo tempo; senão, pela contagem)
  const a = mesContinuo(serie[0].tempo)
  const b = mesContinuo(serie[n - 1].tempo)
  const meses = a !== null && b !== null ? b - a : n - 1
  const temLimite = limite && limite.valor !== null && limite.valor !== undefined && Number.isFinite(Number(limite.valor))
  return {
    minimo: ord[0],
    media: soma / n,
    mediana: n % 2 ? ord[(n - 1) / 2] : (ord[n / 2 - 1] + ord[n / 2]) / 2,
    maximo: ord[n - 1],
    inicial: valores[0],
    final: valores[n - 1],
    soma,
    variacao,
    taxa_anual: meses > 0 ? variacao / (meses / 12) : null,
    meses_limite: temLimite
      ? valores.filter((v) => (limite!.lado === 'abaixo' ? v < Number(limite!.valor) : v > Number(limite!.valor))).length
      : null,
  }
}

export type SerieIndicador = {
  chave: string
  indicador: IndicadorCadastro
  id_fonte: number | null // preenchido quando a combinação é "por fonte"
  serie: { tempo: string; valor: number }[]
  metricas: Record<Metrica, number | null>
  fontesComDados: number[]
  fontesSemDados: number[]
}

/** Lê as séries de indicadores dos modelos (em páginas: o PostgREST devolve no
 * máximo 1000 linhas por consulta). */
export async function carregarDadosIndicador(idsMod: number[]) {
  const linhas: { id_mod: number; id_indicador: number; tempo: string; valor: number | null }[] = []
  if (idsMod.length === 0) return linhas
  const pagina = 1000
  for (let de = 0; ; de += pagina) {
    const { data, error } = await supabase
      .from('dados_indicador')
      .select('id_mod, id_indicador, tempo, valor')
      .in('id_mod', idsMod)
      .order('id_mod')
      .order('id_indicador')
      .order('tempo')
      .range(de, de + pagina - 1)
    if (error) throw error
    linhas.push(...((data as any[]) || []))
    if (!data || data.length < pagina) break
  }
  return linhas
}

/**
 * Séries de indicadores de uma execução.
 * @param execucao  linhas da execução (tempo, id_fonte, id_mod, volume_distribuido)
 * @param dados     linhas de dados_indicador dos modelos executados
 * @param cadastro  indicadores cadastrados
 */
export function calcularSeriesIndicadores(
  execucao: any[],
  dados: { id_mod: number; id_indicador: number; tempo: string; valor: number | null }[],
  cadastro: IndicadorCadastro[],
): SerieIndicador[] {
  // Fonte de cada modelo executado e vazão distribuída de cada fonte em cada mês
  const fonteDoModelo = new Map<number, number>()
  const vazao: Record<string, Record<number, number>> = {}
  execucao.forEach((r) => {
    if (r?.id_mod != null) fonteDoModelo.set(r.id_mod, r.id_fonte)
    if (!r?.tempo) return
    const v = (vazao[r.tempo] ||= {})
    v[r.id_fonte] = (v[r.id_fonte] || 0) + (Number(r.volume_distribuido) || 0)
  })
  const tempos = Object.keys(vazao).sort((a, b) => a.localeCompare(b))
  const fontesExec = Array.from(new Set(Array.from(fonteDoModelo.values())))

  // valor[indicador][tempo][fonte] = valores dos modelos daquela fonte
  const valores = new Map<number, Record<string, Record<number, number[]>>>()
  dados.forEach((d) => {
    if (d.valor === null || d.valor === undefined || !Number.isFinite(Number(d.valor))) return
    if (!vazao[d.tempo]) return // fora do período simulado
    const f = fonteDoModelo.get(d.id_mod)
    if (f === undefined) return
    const porTempo = valores.get(d.id_indicador) || {}
    valores.set(d.id_indicador, porTempo)
    ;((porTempo[d.tempo] ||= {})[f] ||= []).push(Number(d.valor))
  })

  const media = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length
  const saida: SerieIndicador[] = []

  cadastro.forEach((ind) => {
    const porTempo = valores.get(ind.id_indicador)
    if (!porTempo) return
    const comb = combinacaoDe(ind)
    const fontesComDados = fontesExec.filter((f) => tempos.some((t) => porTempo[t]?.[f]?.length))
    if (fontesComDados.length === 0) return
    const fontesSemDados = fontesExec.filter((f) => !fontesComDados.includes(f))

    const montar = (id_fonte: number | null, serie: { tempo: string; valor: number }[]) => {
      if (serie.length === 0) return
      saida.push({
        chave: chaveIndicador(ind.id_indicador, id_fonte),
        indicador: ind,
        id_fonte,
        serie,
        metricas: calcularMetricas(serie, { valor: ind.limite, lado: ind.limite_lado }),
        fontesComDados: id_fonte === null ? fontesComDados : [id_fonte],
        fontesSemDados: id_fonte === null ? fontesSemDados : [],
      })
    }

    if (comb === 'por_fonte') {
      fontesComDados.forEach((f) =>
        montar(
          f,
          tempos.filter((t) => porTempo[t]?.[f]?.length).map((t) => ({ tempo: t, valor: media(porTempo[t][f]) })),
        ),
      )
      return
    }

    const serie: { tempo: string; valor: number }[] = []
    tempos.forEach((t) => {
      const fontesMes = Object.entries(porTempo[t] || {}).map(([f, vs]) => ({ f: Number(f), v: media(vs) }))
      if (fontesMes.length === 0) return
      const vs = fontesMes.map((x) => x.v)
      let valor: number
      switch (comb) {
        case 'soma':
          valor = vs.reduce((s, x) => s + x, 0)
          break
        case 'maximo':
          valor = Math.max(...vs)
          break
        case 'minimo':
          valor = Math.min(...vs)
          break
        case 'media_ponderada': {
          const pesos = fontesMes.map((x) => vazao[t]?.[x.f] || 0)
          const somaPesos = pesos.reduce((s, p) => s + p, 0)
          valor = somaPesos > 0 ? fontesMes.reduce((s, x, i) => s + x.v * pesos[i], 0) / somaPesos : media(vs)
          break
        }
        default:
          valor = media(vs)
      }
      serie.push({ tempo: t, valor })
    })
    montar(null, serie)
  })

  return saida.sort(
    (a, b) =>
      (a.indicador.descricao || '').localeCompare(b.indicador.descricao || '') || (a.id_fonte ?? 0) - (b.id_fonte ?? 0),
  )
}

/** Linhas gravadas em simulacao_resultados: as sete métricas de cada série. */
export const resultadosDosIndicadores = (series: SerieIndicador[]): ResultadoIndicador[] =>
  series.flatMap((s) =>
    METRICAS.map((m) => ({
      indicador: `${s.chave}|${m.valor}`,
      id_fonte: s.id_fonte,
      valor: s.metricas[m.valor],
    })),
  )

/** Formata o valor de um indicador com a unidade. */
export const formatarIndicador = (v: number | null | undefined, unidade?: string | null) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `${v.toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(v) >= 100 ? 1 : 3 })}${unidade ? ` ${unidade}` : ''}`
