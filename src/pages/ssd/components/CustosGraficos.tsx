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

// ── Linha do tempo dos investimentos ───────────────────────────────────────────

type BarraLinhaTempo = {
  grupo: 'Estratégias' | 'Sistema' | 'Perdas'
  rotulo: string
  inicio: string
  fim: string
  valor: number
}

const COR_GRUPO: Record<BarraLinhaTempo['grupo'], string> = {
  Estratégias: '#7f1d1d',
  Sistema: '#b91c1c',
  Perdas: '#e11d48',
}

/** Trechos contínuos de meses com valor > 0 numa série mensal */
function trechos(serie: { tempo: string; valor: number }[]) {
  const out: { inicio: string; fim: string; valor: number }[] = []
  let atual: { inicio: string; fim: string; valor: number } | null = null
  serie.forEach(({ tempo, valor }) => {
    if (valor > 0.005) {
      if (atual && mesesEntre(atual.fim, tempo) === 1) {
        atual.fim = tempo
        atual.valor += valor
      } else {
        if (atual) out.push(atual)
        atual = { inicio: tempo, fim: tempo, valor }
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
}: {
  data: any[]
  fontesMap: Record<string, string>
  /** Itens do arquivo de CAPEX do sistema (formato de itens), se houver */
  itensCapexSistema?: ItemSistema[] | null
}) {
  const meses = useMemo(() => agregarPorTempo(data), [data])
  const tempos = meses.map((m) => m.tempo)

  const barras = useMemo<BarraLinhaTempo[]>(() => {
    if (tempos.length === 0) return []
    const lista: BarraLinhaTempo[] = []
    // CAPEX das estratégias: por fonte + estratégias, trechos com valor
    const grupos: Record<string, { rotulo: string; porTempo: Record<string, number[]> }> = {}
    data.forEach((r) => {
      const v = Number(r.capex_estrategia) || 0
      const est = nomesEstrategias(r.estrategias)
      const chave = `${r.id_fonte}|${est}`
      const g = (grupos[chave] ||= {
        rotulo: `${fontesMap[String(r.id_fonte)] ?? `Fonte ${r.id_fonte}`}${est ? ` — ${est}` : ''}`,
        porTempo: {},
      })
      ;(g.porTempo[r.tempo] ||= []).push(v)
    })
    Object.values(grupos).forEach((g) => {
      const serie = tempos.map((t) => {
        const vs = g.porTempo[t] || []
        return { tempo: t, valor: vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : 0 }
      })
      trechos(serie).forEach((tr) => lista.push({ grupo: 'Estratégias', rotulo: g.rotulo, ...tr }))
    })
    // CAPEX do sistema: itens do arquivo (com nome e período completo) ou trechos da série
    if (itensCapexSistema && itensCapexSistema.length > 0) {
      itensCapexSistema.forEach((it) =>
        lista.push({ grupo: 'Sistema', rotulo: it.descricao, inicio: it.inicio, fim: it.fim ?? it.inicio, valor: it.valor }),
      )
    } else {
      trechos(meses.map((m) => ({ tempo: m.tempo, valor: m.custos.capexSistema }))).forEach((tr) =>
        lista.push({ grupo: 'Sistema', rotulo: 'CAPEX do sistema', ...tr }),
      )
    }
    // CAPEX de perdas: janela do valor global
    trechos(meses.map((m) => ({ tempo: m.tempo, valor: m.custos.capexPerdas }))).forEach((tr) =>
      lista.push({ grupo: 'Perdas', rotulo: 'CAPEX de perdas', ...tr }),
    )
    return lista
  }, [data, meses, fontesMap, itensCapexSistema])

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
  const grupos: BarraLinhaTempo['grupo'][] = ['Estratégias', 'Sistema', 'Perdas']

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">Linha do tempo dos investimentos (CAPEX)</CardTitle>
        <p className="text-[11px] text-slate-500">
          Cada barra é um investimento no seu período. Barras com seta passam do período simulado ({ini} a {fimPeriodo}) — só a
          parte dentro dele entra nos resultados.
        </p>
      </CardHeader>
      <CardContent>
        {barras.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">Nenhum investimento (CAPEX) nesta simulação.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              {/* Régua de anos */}
              <div className="grid grid-cols-[260px_1fr_130px] text-[10px] text-slate-500">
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
              {grupos.map((g) => {
                const doGrupo = barras.filter((b) => b.grupo === g).sort((a, b) => a.inicio.localeCompare(b.inicio))
                if (doGrupo.length === 0) return null
                return (
                  <div key={g} className="mt-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: COR_GRUPO[g] }}>
                      {g === 'Estratégias' ? 'Estratégias' : g === 'Sistema' ? 'Sistema (outros investimentos)' : 'Perdas'}
                    </p>
                    {doGrupo.map((b, k) => {
                      const esq = Math.max(0, pos(b.inicio))
                      const dir = Math.min(100, pos(b.fim) + 100 / total)
                      const antes = pos(b.inicio) < 0
                      const depois = pos(b.fim) + 100 / total > 100
                      const fora = dir <= 0 || esq >= 100
                      const dica = `${b.rotulo}\n${brl(b.valor, 2)}\n${b.inicio}${b.fim !== b.inicio ? ` a ${b.fim}` : ' (desembolso único)'}`
                      return (
                        <div key={k} className="grid grid-cols-[260px_1fr_130px] items-center py-0.5 text-xs hover:bg-slate-50">
                          <div className="truncate pr-2 text-slate-700" title={b.rotulo}>
                            {b.rotulo}
                          </div>
                          <div className="relative h-5">
                            {marcas.map((a) => (
                              <span
                                key={a}
                                className="absolute top-0 h-full border-l border-dashed border-slate-200"
                                style={{ left: `${pos(`${a}/01`)}%` }}
                              />
                            ))}
                            {fora ? (
                              <span className="absolute inset-y-0 left-0 text-[10px] italic text-slate-400">fora do período</span>
                            ) : (
                              <div
                                title={dica}
                                className="absolute top-1 h-3 rounded-sm"
                                style={{
                                  left: `${esq}%`,
                                  width: `max(4px, ${dir - esq}%)`,
                                  background: COR_GRUPO[b.grupo],
                                  clipPath: depois
                                    ? 'polygon(0 0, calc(100% - 6px) 0, 100% 50%, calc(100% - 6px) 100%, 0 100%)'
                                    : antes
                                      ? 'polygon(6px 0, 100% 0, 100% 100%, 6px 100%, 0 50%)'
                                      : undefined,
                                }}
                              />
                            )}
                          </div>
                          <div className="pl-3 text-right font-mono text-slate-700">{brl(b.valor)}</div>
                        </div>
                      )
                    })}
                  </div>
                )
              })}
              <div className="mt-2 grid grid-cols-[260px_1fr_130px] border-t pt-1 text-xs font-semibold">
                <div>Total</div>
                <div />
                <div className="pl-3 text-right font-mono">{brl(barras.reduce((s, b) => s + b.valor, 0))}</div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
