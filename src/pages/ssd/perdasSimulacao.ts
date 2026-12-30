// Perdas calculadas e CAPEX de perdas (valor global) da simulação.
//
// Curva de perdas (modo "Perdas calculadas"):
//   • até o mês de início da redução: percentual inicial;
//   • do início até o mês final da redução: queda (ou subida) linear, com o
//     mesmo passo a cada mês;
//   • depois do mês final: constante na meta.
//   Sem mês final, vale o último mês do período simulado. Se o mês final for
//   posterior ao período, a curva segue a mesma inclinação e a meta não chega
//   a ser atingida dentro da simulação.
//
// CAPEX de perdas (valor global, R$): distribuído em parcelas mensais iguais
// entre o início e o mês final da redução (inclusive). Só as parcelas dos
// meses dentro do período simulado entram na simulação.

/** Normaliza um mês para AAAA/MM ("2027" → "2027/01"; "2027-3" → "2027/03"); null se inválido */
export function normalizarMes(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const m = s.match(/^(\d{4})(?:[-/.](\d{1,2}))?(?:[-/.]\d{1,2})?$/)
  if (!m) return null
  const mes = m[2] ? parseInt(m[2]) : 1
  if (mes < 1 || mes > 12) return null
  return `${m[1]}/${String(mes).padStart(2, '0')}`
}

/** Meses de a até b (b − a), com a e b em AAAA/MM (ou formatos aceitos por normalizarMes) */
export function mesesEntre(a: string, b: string): number {
  const na = normalizarMes(a)
  const nb = normalizarMes(b)
  if (!na || !nb) return 0
  const [ya, ma] = na.split('/').map(Number)
  const [yb, mb] = nb.split('/').map(Number)
  return (yb - ya) * 12 + (mb - ma)
}

export type ParametrosCurvaPerdas = {
  inicial: number
  meta: number
  inicio: string // AAAA/MM
  fim: string // AAAA/MM (já resolvido: o informado ou o fim do período)
}

/** Percentual de perdas no mês `tempo` */
export function perdasNoMes(tempo: string, p: ParametrosCurvaPerdas): number {
  const total = mesesEntre(p.inicio, p.fim)
  const decorridos = mesesEntre(p.inicio, tempo)
  if (decorridos <= 0 || total <= 0) return decorridos > 0 && total <= 0 ? p.meta : p.inicial
  if (decorridos >= total) return p.meta
  return p.inicial + (p.meta - p.inicial) * (decorridos / total)
}

export type DistribuicaoCapexPerdas = {
  /** Parcela mensal (R$) */
  parcela: number
  /** Meses da janela de investimento (início → fim, inclusive) */
  mesesJanela: number
  /** Meses da janela que estão dentro do período simulado */
  mesesNoPeriodo: number
  /** Valor que fica fora do período simulado (R$) */
  foraDoPeriodo: number
  /** Parcela por mês simulado (0 fora da janela) */
  porTempo: Record<string, number>
}

/** Distribui o CAPEX de perdas (valor global) entre o início e o fim da redução */
export function distribuirCapexPerdas(
  tempos: string[],
  global: number,
  inicio: string,
  fim: string,
): DistribuicaoCapexPerdas {
  const porTempo: Record<string, number> = {}
  const mesesJanela = mesesEntre(inicio, fim) + 1
  if (!(global > 0) || mesesJanela <= 0) {
    tempos.forEach((t) => (porTempo[t] = 0))
    return { parcela: 0, mesesJanela: Math.max(0, mesesJanela), mesesNoPeriodo: 0, foraDoPeriodo: global > 0 ? global : 0, porTempo }
  }
  const parcela = global / mesesJanela
  let mesesNoPeriodo = 0
  tempos.forEach((t) => {
    const dentro = mesesEntre(inicio, t) >= 0 && mesesEntre(t, fim) >= 0
    porTempo[t] = dentro ? parcela : 0
    if (dentro) mesesNoPeriodo++
  })
  return { parcela, mesesJanela, mesesNoPeriodo, foraDoPeriodo: global - parcela * mesesNoPeriodo, porTempo }
}
