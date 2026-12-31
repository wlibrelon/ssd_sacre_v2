// Gráficos da aba Financeiro. Vermelho = despesa: CAPEX em vermelho-escuro com
// linha contínua (barras sólidas); OPEX em vermelho-claro com linha tracejada
// (barras hachuradas):
//   • Mensal          — CAPEX e OPEX em degraus (valores constantes por período
//                       aparecem como linhas horizontais, sem rampas falsas)
//   • Anual           — barras empilhadas por componente (CAPEX das estratégias,
//                       do sistema e de perdas; OPEX das estratégias e do sistema)
//   • Acumulado       — total gasto até cada mês, nominal e em valor presente
//   • Linha do tempo  — cada investimento (CAPEX) como uma barra no seu período
import { useMemo, useState } from 'react'
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { agregarPorTempo, anoDe, type MesSimulacao } from '../resultadosSimulacao'
import { mesesEntre } from '../perdasSimulacao'
import type { ItemSistema } from '../arquivosSistema'

const brl = (v: number, casas = 0) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas })
const compacto = (v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(v)

const COMPONENTES = [
  { chave: 'capexEstrategias', nome: 'CAPEX das estratégias', cor: '#7f1d1d', hachura: false },
  { chave: 'capexSistema', nome: 'CAPEX do sistema', cor: '#b91c1c', hachura: false },
  { chave: 'capexPerdas', nome: 'CAPEX de perdas', cor: '#e11d48', hachura: false },
  { chave: 'opexEstrategias', nome: 'OPEX das estratégias', cor: '#ef4444', hachura: true },
  { chave: 'opexSistema', nome: 'OPEX do sistema', cor: '#fca5a5', hachura: true },
] as const

type Visao = 'mensal' | 'anual' | 'acumulado'

/** Fator de desconto do mês k (taxa anual → mensal equivalente; k = 0 sem desconto) */
const fatorDesconto = (taxaAnualPct: number, k: number) =>
  1 / Math.pow(Math.pow(1 + (Number(taxaAnualPct) || 0) / 100, 1 / 12), k)

export function GraficoCustos({ data, taxaDesconto }: { data: any[]; taxaDesconto: number | null | undefined }) {
  const [visao, setVisao] = useState<Visao>('mensal')
  const meses = useMemo(() => agregarPorTempo(data), [data])

  // Mês sem custo fica vazio (null): nada é desenhado, nem a descida até o zero
  const mensal = useMemo(
    () => meses.map((m) => ({ tempo: m.tempo, capex: m.capex > 0 ? m.capex : null, opex: m.opex > 0 ? m.opex : null })),
    [meses],
  )

  const anual = useMemo(() => {
    const porAno: Record<string, any> = {}
    meses.forEach((m) => {
      const a = (porAno[anoDe(m.tempo)] ||= { ano: anoDe(m.tempo), ...Object.fromEntries(COMPONENTES.map((c) => [c.chave, 0])) })
      COMPONENTES.forEach((c) => (a[c.chave] += m.custos[c.chave as keyof MesSimulacao['custos']]))
    })
    return Object.values(porAno).sort((x: any, y: any) => x.ano.localeCompare(y.ano))
  }, [meses])
  // Só mostra os componentes que têm algum valor
  const componentesAtivos = COMPONENTES.filter((c) => anual.some((a: any) => a[c.chave] > 0))

  const acumulado = useMemo(() => {
    let nominal = 0
    let presente = 0
    let capex = 0
    return meses.map((m, k) => {
      const total = m.capex + m.opex
      nominal += total
      presente += total * fatorDesconto(Number(taxaDesconto) || 0, k)
      capex += m.capex
      return { tempo: m.tempo, nominal, presente, capex }
    })
  }, [meses, taxaDesconto])

  const taxaTxt = `${Number(taxaDesconto || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} % a.a.`
  const VISOES: { v: Visao; r: string }[] = [
    { v: 'mensal', r: 'Mensal' },
    { v: 'anual', r: 'Anual por componente' },
    { v: 'acumulado', r: 'Acumulado' },
  ]

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="text-lg">Evolução de CAPEX e OPEX</CardTitle>
        <div className="inline-flex rounded-md border bg-slate-50 p-0.5" role="tablist">
          {VISOES.map(({ v, r }) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={visao === v}
              onClick={() => setVisao(v)}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                visao === v ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <p className="mb-2 text-[11px] text-slate-500">
          {visao === 'mensal' &&
            'Valor de cada mês como um traço horizontal: períodos com valor constante formam uma linha contínua; meses sem o custo ficam em branco.'}
          {visao === 'anual' &&
            'Soma de cada ano, separada por componente: mostra de onde vem o custo e deixa o OPEX visível mesmo quando há investimentos concentrados.'}
          {visao === 'acumulado' &&
            `Total gasto até cada mês. A distância entre as curvas nominal e em valor presente (${taxaTxt}) mostra o efeito de gastar mais cedo ou mais tarde.`}
        </p>
        <div className="h-[360px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {visao === 'mensal' ? (
              // Cada mês é um traço horizontal na largura do mês (barra sem corpo,
              // só o topo). Sem linhas verticais entre valores e sem descer a zero.
              // Dois eixos X iguais (um oculto) para os traços de CAPEX e OPEX
              // ocuparem o mês inteiro, sobrepostos, em vez de lado a lado.
              <BarChart data={mensal} margin={{ top: 5, right: 30, left: 20, bottom: 5 }} barCategoryGap={0} barGap={0}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.4} vertical={false} />
                <XAxis xAxisId="capex" dataKey="tempo" minTickGap={24} />
                <XAxis xAxisId="opex" dataKey="tempo" hide />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={compacto} domain={[0, 'auto']} label={{ value: 'R$/mês', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }} />
                <Tooltip cursor={{ fill: '#94a3b8', fillOpacity: 0.12 }} formatter={(v: number) => brl(v, 2)} />
                <Legend
                  payload={[
                    { value: 'CAPEX', type: 'line', color: '#991b1b' },
                    { value: 'OPEX', type: 'plainline', color: '#f87171', payload: { strokeDasharray: '7 4' } as any },
                  ]}
                />
                <Bar
                  xAxisId="capex"
                  dataKey="capex"
                  name="CAPEX"
                  fill="#991b1b"
                  isAnimationActive={false}
                  shape={(p: any) =>
                    p.value == null || !(p.width > 0) ? <g /> : (
                      // meio pixel a mais de cada lado: emenda os meses sem falhas
                      <line x1={p.x - 0.5} x2={p.x + p.width + 0.5} y1={p.y} y2={p.y} stroke="#991b1b" strokeWidth={2.5} />
                    )
                  }
                />
                <Bar
                  xAxisId="opex"
                  dataKey="opex"
                  name="OPEX"
                  fill="#f87171"
                  isAnimationActive={false}
                  shape={(p: any) =>
                    p.value == null || !(p.width > 0) ? <g /> : (
                      // tracejado alinhado à posição absoluta: continua de um mês para o outro
                      <line
                        x1={p.x}
                        x2={p.x + p.width}
                        y1={p.y}
                        y2={p.y}
                        stroke="#f87171"
                        strokeWidth={2.5}
                        strokeDasharray="7 4"
                        strokeDashoffset={p.x % 11}
                      />
                    )
                  }
                />
              </BarChart>
            ) : visao === 'anual' ? (
              <BarChart data={anual} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <defs>
                  {COMPONENTES.filter((c) => c.hachura).map((c) => (
                    <pattern key={c.chave} id={`hachura-${c.chave}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill="#fff" />
                      <rect width="3.5" height="6" fill={c.cor} />
                    </pattern>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.4} vertical={false} />
                <XAxis dataKey="ano" minTickGap={8} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={compacto} label={{ value: 'R$/ano', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Legend />
                {componentesAtivos.map((c) => (
                  <Bar
                    key={c.chave}
                    dataKey={c.chave}
                    name={c.nome}
                    stackId="custos"
                    fill={c.hachura ? `url(#hachura-${c.chave})` : c.cor}
                    stroke={c.hachura ? c.cor : undefined}
                    strokeWidth={c.hachura ? 0.5 : 0}
                  />
                ))}
              </BarChart>
            ) : (
              <LineChart data={acumulado} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.4} />
                <XAxis dataKey="tempo" minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={compacto} label={{ value: 'R$', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }} />
                <Tooltip formatter={(v: number) => brl(v)} />
                <Legend />
                <Line type="monotone" dataKey="nominal" name="CAPEX + OPEX acumulado" stroke="#991b1b" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="presente" name={`Em valor presente (${taxaTxt})`} stroke="#475569" strokeWidth={2.5} dot={false} />
                <Line type="stepAfter" dataKey="capex" name="Só CAPEX acumulado" stroke="#991b1b" strokeWidth={1.5} strokeDasharray="2 3" dot={false} />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}

// ── Linha do tempo dos investimentos e custos de operação ──────────────────────
// Organizada por origem (cada estratégia por fonte, o sistema, as perdas): a
// barra do investimento (CAPEX, sólida) fica logo acima da barra de operação
// (OPEX, hachurada). OPEX que muda de valor aparece em trechos consecutivos na
// mesma linha. Coluna de valor: CAPEX = total; OPEX = valor mensal (o total no
// período fica no balão).

type Segmento = { inicio: string; fim: string; valor: number; total: number }
type LinhaTempo = { rotulo: string; tipo: 'capex' | 'opex'; segmentos: Segmento[] }
type Origem = { titulo: string; linhas: LinhaTempo[] }
type GrupoTempo = { nome: string; cor: string; origens: Origem[] }

const COR_CAPEX = '#991b1b'
const COR_OPEX = '#f87171'

/** Trechos contínuos de meses com valor > 0 (valor = soma do trecho) — CAPEX */
function trechosCapex(serie: { tempo: string; valor: number }[]): Segmento[] {
  const out: Segmento[] = []
  let atual: Segmento | null = null
  serie.forEach(({ tempo, valor }) => {
    if (valor > 0.005) {
      if (atual && mesesEntre(atual.fim, tempo) === 1) {
        atual.fim = tempo
        atual.total += valor
        atual.valor = atual.total
      } else {
        if (atual) out.push(atual)
        atual = { inicio: tempo, fim: tempo, valor, total: valor }
      }
    } else if (atual) {
      out.push(atual)
      atual = null
    }
  })
  if (atual) out.push(atual)
  return out
}

/** Trechos de valor mensal constante (valor = R$/mês; total = soma) — OPEX */
function trechosOpex(serie: { tempo: string; valor: number }[]): Segmento[] {
  const out: Segmento[] = []
  let atual: Segmento | null = null
  const igual = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.5, Math.abs(a) * 0.001)
  serie.forEach(({ tempo, valor }) => {
    if (valor > 0.005) {
      if (atual && mesesEntre(atual.fim, tempo) === 1 && igual(atual.valor, valor)) {
        atual.fim = tempo
        atual.total += valor
      } else {
        if (atual) out.push(atual)
        atual = { inicio: tempo, fim: tempo, valor, total: valor }
      }
    } else if (atual) {
      out.push(atual)
      atual = null
    }
  })
  if (atual) out.push(atual)
  return out
}

const nomesEstrategias = (v: any): string => {
  try {
    const a = typeof v === 'string' ? JSON.parse(v) : v
    return Array.isArray(a) && a.length > 0 ? a.join(' + ') : ''
  } catch {
    return ''
  }
}

export function LinhaDoTempoInvestimentos({
  data,
  fontesMap,
  itensCapexSistema,
  itensOpexSistema,
}: {
  data: any[]
  fontesMap: Record<string, string>
  /** Itens dos arquivos de CAPEX/OPEX do sistema (formato de itens), se houver */
  itensCapexSistema?: ItemSistema[] | null
  itensOpexSistema?: ItemSistema[] | null
}) {
  const [comOpex, setComOpex] = useState(true)
  const meses = useMemo(() => agregarPorTempo(data), [data])
  const tempos = meses.map((m) => m.tempo)

  const grupos = useMemo<GrupoTempo[]>(() => {
    if (tempos.length === 0) return []
    const ultimo = tempos[tempos.length - 1]
    // Estratégias: por fonte + estratégias, média das linhas do mesmo mês
    const porOrigem: Record<string, { titulo: string; capex: Record<string, number[]>; opex: Record<string, number[]> }> = {}
    data.forEach((r) => {
      const est = nomesEstrategias(r.estrategias)
      const chave = `${r.id_fonte}|${est}`
      const o = (porOrigem[chave] ||= {
        titulo: `${fontesMap[String(r.id_fonte)] ?? `Fonte ${r.id_fonte}`}${est ? ` — ${est}` : ''}`,
        capex: {},
        opex: {},
      })
      ;(o.capex[r.tempo] ||= []).push(Number(r.capex_estrategia) || 0)
      ;(o.opex[r.tempo] ||= []).push(Number(r.opex_estrategia) || 0)
    })
    const mediaMes = (m: Record<string, number[]>, t: string) => {
      const v = m[t] || []
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0
    }
    const estrategias: Origem[] = Object.values(porOrigem)
      .map((o) => ({
        titulo: o.titulo,
        linhas: [
          { rotulo: 'Investimento (CAPEX)', tipo: 'capex' as const, segmentos: trechosCapex(tempos.map((t) => ({ tempo: t, valor: mediaMes(o.capex, t) }))) },
          { rotulo: 'Operação (OPEX)', tipo: 'opex' as const, segmentos: trechosOpex(tempos.map((t) => ({ tempo: t, valor: mediaMes(o.opex, t) }))) },
        ],
      }))
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'))

    // Sistema: itens com nome (período completo) ou trechos da série
    const sistema: Origem[] = []
    if (itensCapexSistema && itensCapexSistema.length > 0)
      itensCapexSistema.forEach((it) => {
        const fim = it.fim ?? it.inicio
        sistema.push({
          titulo: it.descricao,
          linhas: [{ rotulo: 'Investimento (CAPEX)', tipo: 'capex', segmentos: [{ inicio: it.inicio, fim, valor: it.valor, total: it.valor }] }],
        })
      })
    else {
      const seg = trechosCapex(meses.map((m) => ({ tempo: m.tempo, valor: m.custos.capexSistema })))
      if (seg.length) sistema.push({ titulo: 'CAPEX do sistema', linhas: [{ rotulo: 'Investimento (CAPEX)', tipo: 'capex', segmentos: seg }] })
    }
    if (itensOpexSistema && itensOpexSistema.length > 0)
      itensOpexSistema.forEach((it) => {
        const fim = it.fim ?? ultimo
        const meses = Math.max(0, mesesEntre(it.inicio, fim) + 1)
        // Item com o mesmo nome de um investimento: a operação fica logo abaixo dele
        const par = sistema.find((o) => o.titulo.toLowerCase() === it.descricao.toLowerCase())
        const linha: LinhaTempo = {
          rotulo: 'Operação (OPEX)',
          tipo: 'opex',
          segmentos: [{ inicio: it.inicio, fim, valor: it.valor, total: it.valor * meses }],
        }
        if (par) par.linhas.push(linha)
        else sistema.push({ titulo: it.descricao, linhas: [linha] })
      })
    else {
      const seg = trechosOpex(meses.map((m) => ({ tempo: m.tempo, valor: m.custos.opexSistema })))
      if (seg.length) sistema.push({ titulo: 'OPEX do sistema', linhas: [{ rotulo: 'Operação (OPEX)', tipo: 'opex', segmentos: seg }] })
    }

    // Perdas: só investimento
    const segPerdas = trechosCapex(meses.map((m) => ({ tempo: m.tempo, valor: m.custos.capexPerdas })))
    const perdas: Origem[] = segPerdas.length
      ? [{ titulo: 'Redução de perdas', linhas: [{ rotulo: 'Investimento (CAPEX)', tipo: 'capex', segmentos: segPerdas }] }]
      : []

    return [
      { nome: 'Estratégias', cor: '#7f1d1d', origens: estrategias },
      { nome: 'Sistema (outros investimentos e custos)', cor: '#b91c1c', origens: sistema },
      { nome: 'Perdas', cor: '#e11d48', origens: perdas },
    ]
  }, [data, meses, fontesMap, itensCapexSistema, itensOpexSistema])

  if (tempos.length === 0) return null
  const ini = tempos[0]
  const fimPeriodo = tempos[tempos.length - 1]
  const total = mesesEntre(ini, fimPeriodo) + 1
  const pos = (t: string) => (mesesEntre(ini, t) / total) * 100
  const anoIni = parseInt(ini.slice(0, 4))
  const anoFim = parseInt(fimPeriodo.slice(0, 4))
  const passoAno = anoFim - anoIni > 30 ? 10 : anoFim - anoIni > 12 ? 5 : anoFim - anoIni > 6 ? 2 : 1
  const marcas: number[] = []
  for (let a = anoIni; a <= anoFim; a++) if ((a - anoIni) % passoAno === 0) marcas.push(a)

  // Só linhas com algum trecho; OPEX some quando a caixa está desmarcada
  const visiveis = grupos
    .map((g) => ({
      ...g,
      origens: g.origens
        .map((o) => ({ ...o, linhas: o.linhas.filter((l) => l.segmentos.length > 0 && (comOpex || l.tipo === 'capex')) }))
        .filter((o) => o.linhas.length > 0),
    }))
    .filter((g) => g.origens.length > 0)
  const todasLinhas = visiveis.flatMap((g) => g.origens.flatMap((o) => o.linhas))
  const totalCapex = todasLinhas.filter((l) => l.tipo === 'capex').reduce((s, l) => s + l.segmentos.reduce((a, x) => a + x.total, 0), 0)
  const totalOpex = todasLinhas
    .filter((l) => l.tipo === 'opex')
    .reduce(
      (s, l) =>
        s +
        l.segmentos.reduce((a, x) => {
          // Só a parte dentro do período simulado
          const i0 = mesesEntre(ini, x.inicio) < 0 ? ini : x.inicio
          const f0 = mesesEntre(x.fim, fimPeriodo) < 0 ? fimPeriodo : x.fim
          const n = mesesEntre(i0, f0) + 1
          return a + (n > 0 ? n * x.valor : 0)
        }, 0),
      0,
    )

  const valorLinha = (l: LinhaTempo) => {
    if (l.tipo === 'capex') return brl(l.segmentos.reduce((a, x) => a + x.total, 0))
    const vs = l.segmentos.map((x) => x.valor)
    const mn = Math.min(...vs)
    const mx = Math.max(...vs)
    return Math.abs(mx - mn) < 0.5 ? `${brl(mn)}/mês` : `${brl(mn)} a ${brl(mx)}/mês`
  }
  const dica = (titulo: string, l: LinhaTempo, x: Segmento) =>
    l.tipo === 'capex'
      ? `${titulo} — investimento\n${brl(x.total, 2)}\n${x.inicio}${x.fim !== x.inicio ? ` a ${x.fim}` : ' (desembolso único)'}`
      : `${titulo} — operação\n${brl(x.valor, 2)}/mês\n${x.inicio} a ${x.fim}\nTotal no trecho: ${brl(x.total, 2)}`

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">
            Linha do tempo dos investimentos{comOpex ? ' e custos de operação' : ' (CAPEX)'}
          </CardTitle>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={comOpex} onChange={(e) => setComOpex(e.target.checked)} />
            Incluir OPEX
          </label>
        </div>
        <p className="text-[11px] text-slate-500">
          Cada barra mostra um custo no seu período: investimento (CAPEX, barra sólida) e, logo abaixo, a operação (OPEX, barra
          hachurada). Barras com seta passam do período simulado ({ini} a {fimPeriodo}) — só a parte dentro dele entra nos
          resultados. Passe o mouse sobre uma barra para ver valores e totais.
        </p>
      </CardHeader>
      <CardContent>
        {visiveis.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">Nenhum custo nesta simulação.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              {/* Régua de anos */}
              <div className="grid grid-cols-[300px_1fr_170px] text-[10px] text-slate-500">
                <div />
                <div className="relative h-5 border-b">
                  {marcas.map((a) => {
                    const l = pos(`${a}/01`)
                    return l >= 0 && l <= 100 ? (
                      <span key={a} className="absolute -translate-x-1/2" style={{ left: `${l}%` }}>
                        {a}
                      </span>
                    ) : null
                  })}
                </div>
                <div className="pl-3 text-right font-semibold">Valor</div>
              </div>
              {visiveis.map((g) => (
                <div key={g.nome} className="mt-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: g.cor }}>
                    {g.nome}
                  </p>
                  {g.origens.map((o, ko) => (
                    <div key={ko} className="border-b border-slate-100 py-0.5 last:border-b-0">
                      {o.linhas.map((l, kl) => (
                        <div key={kl} className="grid grid-cols-[300px_1fr_170px] items-center py-0.5 text-xs hover:bg-slate-50">
                          <div className="flex min-w-0 items-baseline gap-1.5 pr-2">
                            {kl === 0 ? (
                              <span className="truncate text-slate-700" title={o.titulo}>
                                {o.titulo}
                              </span>
                            ) : (
                              <span className="w-3 shrink-0" />
                            )}
                            <span className={`shrink-0 text-[10px] ${l.tipo === 'capex' ? 'text-red-800' : 'text-red-400'}`}>
                              {kl === 0 ? `· ${l.tipo === 'capex' ? 'CAPEX' : 'OPEX'}` : `↳ ${l.rotulo}`}
                            </span>
                          </div>
                          <div className="relative h-5">
                            {marcas.map((a) => (
                              <span
                                key={a}
                                className="absolute top-0 h-full border-l border-dashed border-slate-200"
                                style={{ left: `${pos(`${a}/01`)}%` }}
                              />
                            ))}
                            {l.segmentos.map((x, kx) => {
                              const esq = Math.max(0, pos(x.inicio))
                              const dir = Math.min(100, pos(x.fim) + 100 / total)
                              if (dir <= 0 || esq >= 100) return null
                              const antes = pos(x.inicio) < 0
                              const depois = pos(x.fim) + 100 / total > 100
                              return (
                                <div
                                  key={kx}
                                  title={dica(o.titulo, l, x)}
                                  className="absolute top-1 h-3 rounded-sm"
                                  style={{
                                    left: `${esq}%`,
                                    width: `max(4px, ${dir - esq}%)`,
                                    background:
                                      l.tipo === 'capex'
                                        ? COR_CAPEX
                                        : `repeating-linear-gradient(45deg, ${COR_OPEX} 0 2px, rgba(248, 113, 113, 0.25) 2px 5px)`,
                                    boxShadow: l.tipo === 'opex' ? `inset 0 0 0 1px ${COR_OPEX}` : undefined,
                                    clipPath: depois
                                      ? 'polygon(0 0, calc(100% - 6px) 0, 100% 50%, calc(100% - 6px) 100%, 0 100%)'
                                      : antes
                                        ? 'polygon(6px 0, 100% 0, 100% 100%, 6px 100%, 0 50%)'
                                        : undefined,
                                  }}
                                />
                              )
                            })}
                          </div>
                          <div className={`pl-3 text-right font-mono ${l.tipo === 'capex' ? 'text-slate-800' : 'text-slate-500'}`}>
                            {valorLinha(l)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
              <div className="mt-2 grid grid-cols-[300px_1fr_170px] border-t pt-1 text-xs font-semibold">
                <div>Total de investimentos (CAPEX)</div>
                <div />
                <div className="pl-3 text-right font-mono">{brl(totalCapex)}</div>
              </div>
              {comOpex && totalOpex > 0 && (
                <div className="grid grid-cols-[300px_1fr_170px] text-xs font-semibold text-slate-600">
                  <div>Total de operação no período (OPEX)</div>
                  <div />
                  <div className="pl-3 text-right font-mono">{brl(totalOpex)}</div>
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
