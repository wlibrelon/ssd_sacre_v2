// Arquivos do sistema: séries mensais que valem para todas as fontes (demanda,
// perdas e OPEX do sistema; o CAPEX de perdas é um valor global informado
// nos Parâmetros da simulação). Pode haver vários arquivos de um
// mesmo tipo — são alternativas; cada usuário escolhe um na simulação.
import { supabase } from '@/lib/supabase/client'
import { mesesEntre, normalizarMes } from './perdasSimulacao'

export type TipoArquivoSistema = 'demanda' | 'perdas' | 'opex' | 'capex'

export const TIPOS_ARQUIVO_SISTEMA: { valor: TipoArquivoSistema; nome: string; unidade: string; pasta: string }[] = [
  { valor: 'demanda', nome: 'Demanda', unidade: 'm³/mês', pasta: 'demandas' },
  { valor: 'perdas', nome: 'Perdas', unidade: '%', pasta: 'perdas' },
  { valor: 'opex', nome: 'OPEX do sistema', unidade: 'R$/mês', pasta: 'opex' },
  { valor: 'capex', nome: 'CAPEX do sistema', unidade: 'R$', pasta: 'capex' },
]

export const nomeTipoArquivo = (t: string) => TIPOS_ARQUIVO_SISTEMA.find((x) => x.valor === t)?.nome ?? t

export type ArquivoSistema = {
  id: number
  tipo: TipoArquivoSistema
  descricao: string
  arquivo: string
  coluna: string
  coluna_pop: string | null
  /** 'serie' (tempo + valor) ou 'itens' (uma linha por investimento/custo) */
  formato: 'serie' | 'itens'
  itens: ItemSistema[] | null
  meses: number | null
  primeiro: string | null
  ultimo: string | null
  importado_em: string | null
}

export async function listarArquivosSistema(): Promise<ArquivoSistema[]> {
  const { data, error } = await supabase
    .from('arquivos_sistema')
    .select('id, tipo, descricao, arquivo, coluna, coluna_pop, formato, itens, meses, primeiro, ultimo, importado_em')
    .order('tipo')
    .order('descricao')
  if (error) throw error
  return (data as ArquivoSistema[]) || []
}

// ── Formato "itens" (CAPEX e OPEX do sistema) ─────────────────────────────────
//   CAPEX: descricao,valor,inicio,fim        valor global em parcelas mensais
//          iguais de inicio a fim (inclusive); sem fim = desembolso único
//   OPEX:  descricao,valor_mensal,inicio,fim valor por mês; sem fim = até o fim
//          do período simulado
export type ItemSistema = { descricao: string; valor: number; inicio: string; fim: string | null }

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

/** Colunas do formato "itens" no cabeçalho (ou null se o arquivo não está nesse formato) */
export function colunasItens(cabecalho: string[], tipo: string) {
  if (tipo !== 'capex' && tipo !== 'opex') return null
  const h = cabecalho.map(semAcento)
  const iDesc = h.findIndex((c) => c === 'descricao')
  const iIni = h.findIndex((c) => c === 'inicio')
  const iFim = h.findIndex((c) => c === 'fim')
  const iValor =
    tipo === 'opex'
      ? h.findIndex((c) => c === 'valor_mensal') >= 0
        ? h.findIndex((c) => c === 'valor_mensal')
        : h.findIndex((c) => c === 'valor')
      : h.findIndex((c) => c === 'valor')
  if (iDesc < 0 || iIni < 0 || iValor < 0) return null
  return { iDesc, iValor, iIni, iFim }
}

/** Lê e valida as linhas do formato "itens"; erros indicam a linha do arquivo */
export function lerItens(
  dados: string[][],
  cols: NonNullable<ReturnType<typeof colunasItens>>,
  lerNumero: (v: string) => number | null,
): { itens: ItemSistema[]; erros: string[] } {
  const itens: ItemSistema[] = []
  const erros: string[] = []
  const limpa = (v: string | undefined) => (v ?? '').trim().replace(/^["']+|["']+$/g, '')
  dados.forEach((partes, k) => {
    const linha = k + 2 // linha 1 = cabeçalho
    const descricao = limpa(partes[cols.iDesc])
    const valorTxt = limpa(partes[cols.iValor])
    const iniTxt = limpa(partes[cols.iIni])
    const fimTxt = cols.iFim >= 0 ? limpa(partes[cols.iFim]) : ''
    if (!descricao && !valorTxt && !iniTxt && !fimTxt) return // linha vazia
    const valor = lerNumero(valorTxt)
    const inicio = normalizarMes(iniTxt)
    const fim = fimTxt ? normalizarMes(fimTxt) : null
    if (!descricao) erros.push(`Linha ${linha}: descrição vazia.`)
    if (valor === null || valor < 0) erros.push(`Linha ${linha}: valor inválido ("${valorTxt}").`)
    if (!inicio) erros.push(`Linha ${linha}: início inválido ("${iniTxt}") — use AAAA/MM.`)
    if (fimTxt && !fim) erros.push(`Linha ${linha}: fim inválido ("${fimTxt}") — use AAAA/MM ou deixe vazio.`)
    if (inicio && fim && mesesEntre(inicio, fim) < 0) erros.push(`Linha ${linha}: o fim (${fim}) é anterior ao início (${inicio}).`)
    if (descricao && valor !== null && valor >= 0 && inicio && (!fimTxt || fim) && !(fim && mesesEntre(inicio, fim) < 0))
      itens.push({ descricao, valor, inicio, fim })
  })
  return { itens, erros }
}

/** Série mensal (tempo → valor) de uma lista de itens, para os meses simulados */
export function serieDeItens(tipo: string, itens: ItemSistema[], tempos: string[]): Record<string, number> {
  const mapa: Record<string, number> = {}
  const ultimo = tempos[tempos.length - 1]
  tempos.forEach((t) => (mapa[t] = 0))
  itens.forEach((it) => {
    if (tipo === 'capex') {
      const fim = it.fim ?? it.inicio
      const parcela = it.valor / (mesesEntre(it.inicio, fim) + 1)
      tempos.forEach((t) => {
        if (mesesEntre(it.inicio, t) >= 0 && mesesEntre(t, fim) >= 0) mapa[t] += parcela
      })
    } else {
      const fim = it.fim ?? ultimo
      tempos.forEach((t) => {
        if (mesesEntre(it.inicio, t) >= 0 && mesesEntre(t, fim) >= 0) mapa[t] += it.valor
      })
    }
  })
  return mapa
}

/** Parte de cada item (CAPEX) fora dos meses simulados (R$) */
export function capexItensForaDoPeriodo(itens: ItemSistema[], tempos: string[]): number {
  const serie = serieDeItens('capex', itens, tempos)
  const dentro = Object.values(serie).reduce((a, b) => a + b, 0)
  return itens.reduce((a, it) => a + it.valor, 0) - dentro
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
  a.formato === 'itens'
    ? `${a.descricao} (${a.itens?.length ?? 0} ${a.tipo === 'capex' ? 'investimentos' : 'itens'})`
    : `${a.descricao}${a.primeiro && a.ultimo ? ` (${a.primeiro} a ${a.ultimo})` : ''}`
