// Cálculo único dos resultados de uma execução da simulação. Usado pelas abas
// de Resultados (Dados Gerais, Captação e Distribuição, Financeiro) e pela
// gravação de simulações, para que o número exibido na tela seja sempre o
// mesmo número gravado e comparado.
//
// Definições por mês (todas as linhas de dados_simulacao daquele mês):
//   captado / distribuído : soma das linhas (volumes são aditivos entre fontes)
//   demanda               : regional — média das linhas que têm valor (cada
//                           modelo traz a mesma demanda da região; um modelo
//                           sem o dado não puxa a média para baixo) — mesma
//                           definição usada no Índice de Segurança Hídrica
//   índice                : min(1, distribuído ÷ demanda)
//   CAPEX                 : CAPEX das estratégias (de cada fonte: somado entre
//                           fontes, média das linhas de uma mesma fonte) +
//                           CAPEX do sistema (arquivo, regional) +
//                           CAPEX de perdas (valor global dos Parâmetros,
//                           em parcelas mensais entre o início e o fim da
//                           redução; todas as linhas do mês trazem o mesmo
//                           valor: média das linhas que têm valor)
//   OPEX                  : OPEX das estratégias (de cada fonte, como o CAPEX
//                           das estratégias) + OPEX do sistema (do sistema)
//   população             : calculada (demanda calculada) ou do arquivo de
//                           demanda importada (coluna de população); null se não há
//   consumo per capita    : demanda ÷ população, em L/hab./dia (dias reais do
//                           mês); nos indicadores e no gráfico, média do ano —
//                           assim não oscila com o tamanho do mês (arquivos
//                           calculados com 30,4 dias por mês, por exemplo)
//   população não atendida: (1 − índice) × população — habitantes equivalentes
//                           sem atendimento no mês

export type MesSimulacao = {
  tempo: string
  captado: number
  distribuido: number
  demanda: number
  saldo: number // distribuído − demanda (negativo = déficit)
  indice: number
  capex: number
  opex: number
  /** Custos por componente (somam capex e opex) */
  custos: CustosMes
  perdas: number // % médio no mês
  populacao: number | null
  /** Consumo per capita resultante (L/hab./dia) = demanda ÷ população */
  consumoPc: number | null
  /** População não atendida (hab.) = (1 − índice) × população */
  naoAtendida: number | null
  captadoPorFonte: Record<string, number>
}

export type CustosMes = {
  capexEstrategias: number
  capexSistema: number
  capexPerdas: number
  opexEstrategias: number
  opexSistema: number
}

const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)
/** Média só dos valores diferentes de zero (variáveis regionais) */
export const mediaComValor = (v: number[]) => media(v.filter((x) => x !== 0))
const num = (v: any) => (v === null || v === undefined || Number.isNaN(Number(v)) ? 0 : Number(v))

/** Dias do mês de um tempo AAAA/MM (ou AAAA-MM); 30 se não reconhecido */
export function diasDoMes(tempo: string): number {
  const [a, m] = (tempo || '').split(/[-/]/).map((x) => parseInt(x))
  return a && m ? new Date(a, m, 0).getDate() : 30
}

export const anoDe = (tempo: string) => (tempo || '').slice(0, 4)

/** Consumo per capita médio de cada ano (L/hab./dia): Σ demanda ÷ Σ (população × dias) */
export function consumoPcAnual(meses: MesSimulacao[]): Record<string, number> {
  const acc: Record<string, { dem: number; popDias: number }> = {}
  meses.forEach((m) => {
    if (!m.populacao || m.demanda <= 0) return
    const a = (acc[anoDe(m.tempo)] ||= { dem: 0, popDias: 0 })
    a.dem += m.demanda * 1000
    a.popDias += m.populacao * diasDoMes(m.tempo)
  })
  const out: Record<string, number> = {}
  Object.entries(acc).forEach(([ano, a]) => {
    if (a.popDias > 0) out[ano] = a.dem / a.popDias
  })
  return out
}

export function agregarPorTempo(rows: any[]): MesSimulacao[] {
  const porTempo: Record<string, any[]> = {}
  rows.forEach((r) => {
    if (!r?.tempo) return
    ;(porTempo[r.tempo] ||= []).push(r)
  })
  return Object.keys(porTempo)
    .sort((a, b) => a.localeCompare(b))
    .map((tempo) => {
      const linhas = porTempo[tempo]
      const porFonte: Record<string, any[]> = {}
      linhas.forEach((r) => (porFonte[String(r.id_fonte)] ||= []).push(r))
      const captado = linhas.reduce((s, r) => s + num(r.volume_captado), 0)
      const distribuido = linhas.reduce(
        (s, r) =>
          s +
          (r.volume_distribuido !== undefined
            ? num(r.volume_distribuido)
            : num(r.volume_captado) * (1 - num(r.perdas) / 100)),
        0,
      )
      const demanda = mediaComValor(linhas.map((r) => num(r.demanda)))
      const capexEstrategias = Object.values(porFonte).reduce(
        (s, ls) => s + media(ls.map((r) => num(r.capex_estrategia))),
        0,
      )
      const capexPerdas = mediaComValor(linhas.map((r) => num(r.capex_perdas)))
      const capexSistema = mediaComValor(linhas.map((r) => num(r.capex_sistema)))
      const opexEstrategias = Object.values(porFonte).reduce(
        (s, ls) => s + media(ls.map((r) => num(r.opex_estrategia))),
        0,
      )
      const opexSistema = mediaComValor(linhas.map((r) => num(r.opex_sistema)))
      const captadoPorFonte: Record<string, number> = {}
      Object.entries(porFonte).forEach(([f, ls]) => {
        captadoPorFonte[f] = ls.reduce((s, r) => s + num(r.volume_captado), 0)
      })
      const pop = linhas.find((r) => num(r.populacao_calculada) > 0)?.populacao_calculada
      const populacao = pop ? Number(pop) : null
      const indice = demanda > 0 ? Math.min(1, distribuido / demanda) : 1
      return {
        tempo,
        captado,
        distribuido,
        demanda,
        saldo: distribuido - demanda,
        indice,
        capex: capexEstrategias + capexSistema + capexPerdas,
        opex: opexEstrategias + opexSistema,
        custos: { capexEstrategias, capexSistema, capexPerdas, opexEstrategias, opexSistema },
        perdas: media(linhas.map((r) => num(r.perdas))),
        populacao,
        consumoPc: populacao && demanda > 0 ? (demanda * 1000) / populacao / diasDoMes(tempo) : null,
        naoAtendida: populacao ? (1 - indice) * populacao : null,
        captadoPorFonte,
      }
    })
}

/** Valor presente de uma série mensal, com taxa anual (%) convertida na taxa
 * mensal equivalente; o primeiro mês do período não é descontado. */
export function valorPresente(valores: number[], taxaAnualPct: number | null | undefined): number {
  const i = num(taxaAnualPct) / 100
  const r = Math.pow(1 + i, 1 / 12) - 1
  return valores.reduce((s, v, k) => s + v / Math.pow(1 + r, k), 0)
}

// ── Catálogo de indicadores ─────────────────────────────────────────────────
export type Formato = 'vol' | 'volTotal' | 'meses' | 'indice' | 'pct' | 'brl' | 'brlM3' | 'hab' | 'habMes' | 'brlHab' | 'lhd'
export type DefIndicador = {
  codigo: string
  nome: string
  formato: Formato
  /** Pode entrar na matriz de decisão (tem um sentido de "melhor") */
  naMatriz: boolean
}

export const INDICADORES: DefIndicador[] = [
  { codigo: 'vazao_media_distribuida', nome: 'Vazão média distribuída', formato: 'vol', naMatriz: true },
  { codigo: 'demanda_media', nome: 'Demanda média', formato: 'vol', naMatriz: true },
  { codigo: 'meses_deficit', nome: 'Meses com déficit', formato: 'meses', naMatriz: true },
  { codigo: 'indice_medio', nome: 'Índice médio no período', formato: 'indice', naMatriz: true },
  { codigo: 'indice_minimo', nome: 'Índice mínimo', formato: 'indice', naMatriz: true },
  { codigo: 'pct_meses_seguro', nome: 'Meses seguros', formato: 'pct', naMatriz: true },
  { codigo: 'pct_meses_alerta', nome: 'Meses em alerta', formato: 'pct', naMatriz: false },
  { codigo: 'pct_meses_crise', nome: 'Meses em crise', formato: 'pct', naMatriz: false },
  { codigo: 'pct_meses_colapso', nome: 'Meses em colapso', formato: 'pct', naMatriz: true },
  { codigo: 'deficit_acumulado', nome: 'Déficit acumulado', formato: 'volTotal', naMatriz: true },
  { codigo: 'maior_sequencia_deficit', nome: 'Maior sequência de meses com déficit', formato: 'meses', naMatriz: true },
  { codigo: 'capex_total', nome: 'CAPEX (total)', formato: 'brl', naMatriz: true },
  { codigo: 'opex_total', nome: 'OPEX (total)', formato: 'brl', naMatriz: true },
  { codigo: 'custo_m3', nome: 'Custo por m³ distribuído', formato: 'brlM3', naMatriz: true },
  { codigo: 'vpl_custos', nome: 'Valor presente dos custos (VPL)', formato: 'brl', naMatriz: true },
  // Dependem da população (demanda calculada ou arquivo de demanda com população)
  { codigo: 'pop_nao_atendida_max', nome: 'Maior população não atendida', formato: 'hab', naMatriz: true },
  { codigo: 'pop_nao_atendida_acum', nome: 'População não atendida acumulada', formato: 'habMes', naMatriz: true },
  { codigo: 'custo_hab', nome: 'Custo por habitante (VPL ÷ população média)', formato: 'brlHab', naMatriz: true },
]

/** Indicadores descritivos (parâmetros resultantes), exibidos na comparação de parâmetros */
export const DESCRITIVOS: DefIndicador[] = [
  { codigo: 'populacao_inicial', nome: 'População inicial', formato: 'hab', naMatriz: false },
  { codigo: 'populacao_final', nome: 'População final', formato: 'hab', naMatriz: false },
  { codigo: 'populacao_media', nome: 'População média', formato: 'hab', naMatriz: false },
  { codigo: 'consumo_pc_inicial', nome: 'Consumo per capita inicial', formato: 'lhd', naMatriz: false },
  { codigo: 'consumo_pc_final', nome: 'Consumo per capita final', formato: 'lhd', naMatriz: false },
  { codigo: 'perdas_inicial', nome: 'Perdas iniciais', formato: 'pct', naMatriz: false },
  { codigo: 'perdas_final', nome: 'Perdas finais', formato: 'pct', naMatriz: false },
  { codigo: 'meses_total', nome: 'Total de meses', formato: 'meses', naMatriz: false },
]

export function formatar(valor: number | null | undefined, formato: Formato): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—'
  const n = (v: number, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d })
  switch (formato) {
    case 'vol':
      return `${n(valor)} m³/mês`
    case 'volTotal':
      return `${n(valor)} m³`
    case 'meses':
      return n(valor)
    case 'indice':
      return n(valor, 3)
    case 'pct':
      return `${n(valor, 1)} %`
    case 'brl':
      return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
    case 'brlM3':
      return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 })
    case 'hab':
      return `${n(valor)} hab.`
    case 'habMes':
      return `${n(valor)} hab.·mês`
    case 'brlHab':
      return `${valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 })}/hab.`
    case 'lhd':
      return `${n(valor, 1)} L/hab./dia`
  }
}

export type ResultadoIndicador = { indicador: string; id_fonte: number | null; valor: number | null }

export function calcularIndicadores(
  meses: MesSimulacao[],
  opcoes: {
    limiarAlerta: number
    limiarCrise: number
    limiarColapso: number
    taxaDesconto: number | null | undefined
  },
): ResultadoIndicador[] {
  const n = meses.length
  const out: ResultadoIndicador[] = []
  const add = (indicador: string, valor: number | null, id_fonte: number | null = null) =>
    out.push({ indicador, id_fonte, valor: valor === null || !Number.isFinite(valor) ? null : valor })
  if (n === 0) return out

  const classe = (i: number) =>
    i >= opcoes.limiarAlerta ? 'seguro' : i >= opcoes.limiarCrise ? 'alerta' : i >= opcoes.limiarColapso ? 'crise' : 'colapso'
  const pctClasse = (c: string) => (meses.filter((m) => classe(m.indice) === c).length / n) * 100

  let seq = 0
  let maiorSeq = 0
  meses.forEach((m) => {
    seq = m.saldo < 0 ? seq + 1 : 0
    maiorSeq = Math.max(maiorSeq, seq)
  })

  const capexTotal = meses.reduce((s, m) => s + m.capex, 0)
  const opexTotal = meses.reduce((s, m) => s + m.opex, 0)
  const distTotal = meses.reduce((s, m) => s + m.distribuido, 0)

  add('vazao_media_distribuida', media(meses.map((m) => m.distribuido)))
  add('demanda_media', media(meses.map((m) => m.demanda)))
  add('meses_deficit', meses.filter((m) => m.saldo < 0).length)
  add('indice_medio', media(meses.map((m) => m.indice)))
  add('indice_minimo', Math.min(...meses.map((m) => m.indice)))
  add('pct_meses_seguro', pctClasse('seguro'))
  add('pct_meses_alerta', pctClasse('alerta'))
  add('pct_meses_crise', pctClasse('crise'))
  add('pct_meses_colapso', pctClasse('colapso'))
  add('deficit_acumulado', meses.reduce((s, m) => s + Math.max(0, -m.saldo), 0))
  add('maior_sequencia_deficit', maiorSeq)
  add('capex_total', capexTotal)
  add('opex_total', opexTotal)
  add('custo_m3', distTotal > 0 ? (capexTotal + opexTotal) / distTotal : null)
  add('vpl_custos', valorPresente(meses.map((m) => m.capex + m.opex), opcoes.taxaDesconto))
  add('vpl_capex', valorPresente(meses.map((m) => m.capex), opcoes.taxaDesconto))
  add('vpl_opex', valorPresente(meses.map((m) => m.opex), opcoes.taxaDesconto))

  add('populacao_inicial', meses[0].populacao)
  add('populacao_final', meses[n - 1].populacao)
  // População: só quando todos os meses têm população (senão, os indicadores
  // ficam sem valor — e fora da pontuação da matriz)
  const comPop = meses.every((m) => m.populacao !== null && m.populacao > 0)
  const popMedia = comPop ? media(meses.map((m) => m.populacao as number)) : null
  add('populacao_media', popMedia)
  const pcAnual = consumoPcAnual(meses)
  add('consumo_pc_inicial', comPop ? (pcAnual[anoDe(meses[0].tempo)] ?? null) : null)
  add('consumo_pc_final', comPop ? (pcAnual[anoDe(meses[n - 1].tempo)] ?? null) : null)
  add('pop_nao_atendida_max', comPop ? Math.max(...meses.map((m) => m.naoAtendida as number)) : null)
  add('pop_nao_atendida_acum', comPop ? meses.reduce((s, m) => s + (m.naoAtendida as number), 0) : null)
  add(
    'custo_hab',
    popMedia ? valorPresente(meses.map((m) => m.capex + m.opex), opcoes.taxaDesconto) / popMedia : null,
  )
  add('perdas_inicial', meses[0].perdas)
  add('perdas_final', meses[n - 1].perdas)
  add('meses_total', n)

  // Participação de cada fonte na captação do último mês do período
  const ultimo = meses[n - 1]
  Object.entries(ultimo.captadoPorFonte).forEach(([f, v]) =>
    add('participacao_final', ultimo.captado > 0 ? (v / ultimo.captado) * 100 : null, Number(f)),
  )
  return out
}

/** Série mensal reduzida gravada com a simulação (para gráficos comparativos). */
export const serieParaGravar = (meses: MesSimulacao[]) =>
  meses.map((m) => ({
    tempo: m.tempo,
    captado: m.captado,
    distribuido: m.distribuido,
    demanda: m.demanda,
    indice: m.indice,
    capex: m.capex,
    opex: m.opex,
    perdas: m.perdas,
    populacao: m.populacao,
    captado_por_fonte: m.captadoPorFonte,
  }))
