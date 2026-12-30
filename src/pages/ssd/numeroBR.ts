// Números no formato brasileiro (milhar com ponto, decimal com vírgula) para
// campos de valores monetários (CAPEX, OPEX).

/** Formata com separador de milhar e 2 casas decimais: 1234567.8 → "1.234.567,80" */
export const formatarValorBR = (v: number | null | undefined, casas = 2) =>
  v === null || v === undefined || !Number.isFinite(v)
    ? ''
    : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })

/**
 * Lê um valor digitado: aceita "1.234.567,89", "1234567,89", "1234567.89",
 * "1.234.567" e "R$ 1.234,50". Com vírgula, os pontos são milhar e a vírgula é
 * decimal; sem vírgula, vários pontos são milhar e um ponto só é decimal, a
 * menos que venha seguido de exatamente 3 dígitos (milhar: "1.500" = 1500).
 * Devolve null se vazio ou inválido.
 */
export function lerValorBR(texto: string): number | null {
  let t = String(texto ?? '')
    .replace(/[R$\s]/g, '')
    .trim()
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else {
    const pontos = (t.match(/\./g) || []).length
    if (pontos > 1 || /^\d{1,3}\.\d{3}$/.test(t)) t = t.replace(/\./g, '')
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}
