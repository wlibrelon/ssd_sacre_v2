// Aba "População" dos resultados da simulação. A população vem da demanda
// calculada (população inicial × crescimento do cenário) ou do arquivo de
// demanda importada (coluna de população). Mostra a população, o consumo per
// capita resultante (demanda ÷ população), a população não atendida
// ((1 − índice) × população) e o custo por habitante (VPL ÷ população média).
import { useMemo } from 'react'
import {
  ComposedChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'
import { agregarPorTempo, anoDe, calcularIndicadores, consumoPcAnual, formatar } from './resultadosSimulacao'

interface ProjecaoPopulacionalProps {
  data: any[]
  /** Origem da população, exibida no cabeçalho (ex.: "Calculada — cenário X / consumo Y") */
  origem: string
  taxaDesconto: number | null | undefined
}

const fmt = (v: number | null | undefined, d = 0) =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: d })

function Cartao({ titulo, valor, detalhe, cor }: { titulo: string; valor: string; detalhe?: string; cor?: string }) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <p className="text-[11px] font-medium text-muted-foreground">{titulo}</p>
      <p className={`text-lg font-bold ${cor ?? 'text-slate-800'}`}>{valor}</p>
      {detalhe && <p className="text-[11px] text-slate-500">{detalhe}</p>}
    </div>
  )
}

export function ProjecaoPopulacional({ data, origem, taxaDesconto }: ProjecaoPopulacionalProps) {
  const meses = useMemo(() => agregarPorTempo(data), [data])
  const comPop = meses.length > 0 && meses.every((m) => m.populacao !== null && m.populacao > 0)

  const resumo = useMemo(() => {
    if (!comPop) return null
    const ind = calcularIndicadores(meses, { limiarAlerta: 0, limiarCrise: 0, limiarColapso: 0, taxaDesconto })
    const v = (c: string) => ind.find((r) => r.indicador === c && r.id_fonte === null)?.valor ?? null
    const pior = meses.reduce((a, m) => ((m.naoAtendida ?? 0) > (a.naoAtendida ?? 0) ? m : a), meses[0])
    const mesesComFalta = meses.filter((m) => (m.naoAtendida ?? 0) > 0.5).length
    return {
      popIni: meses[0].populacao,
      popFim: meses[meses.length - 1].populacao,
      popMedia: v('populacao_media'),
      pcIni: v('consumo_pc_inicial'),
      pcFim: v('consumo_pc_final'),
      maxNao: v('pop_nao_atendida_max'),
      piorMes: pior,
      acum: v('pop_nao_atendida_acum'),
      mesesComFalta,
      custoHab: v('custo_hab'),
    }
  }, [meses, comPop, taxaDesconto])

  const chartData = useMemo(() => {
    // Consumo per capita: média do ano (não oscila com o tamanho do mês)
    const pcAnual = consumoPcAnual(meses)
    return meses.map((m) => ({
      tempo: m.tempo,
      populacao: m.populacao,
      consumo: pcAnual[anoDe(m.tempo)] ?? null,
      nao_atendida: m.naoAtendida,
    }))
  }, [meses])

  if (!comPop || !resumo) {
    return (
      <p className="text-xs text-muted-foreground py-4 text-center">
        Sem população nesta execução. Ela vem da demanda calculada (Parâmetros da simulação → Demandas e perdas →
        "Demanda calculada") ou de um arquivo de demanda importada que tenha a coluna de população.
      </p>
    )
  }

  const compacto = (v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact' }).format(v)
  const pctPior =
    resumo.piorMes.populacao && resumo.maxNao !== null ? (resumo.maxNao / resumo.piorMes.populacao) * 100 : null
  const taxa = `${fmt(taxaDesconto ?? 0, 2)} % a.a.`

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-500">
        População: <span className="font-semibold text-slate-700">{origem}</span>
      </p>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Cartao
          titulo="População"
          valor={`${fmt(resumo.popIni)} → ${fmt(resumo.popFim)}`}
          detalhe={`média de ${fmt(resumo.popMedia)} hab.`}
        />
        <Cartao
          titulo="Consumo per capita resultante"
          valor={`${fmt(resumo.pcIni, 1)} → ${fmt(resumo.pcFim, 1)}`}
          detalhe="L/hab./dia, média do 1º e do último ano (demanda ÷ população)"
        />
        <Cartao
          titulo="Maior população não atendida"
          valor={formatar(resumo.maxNao, 'hab')}
          detalhe={
            resumo.maxNao && resumo.maxNao > 0.5
              ? `em ${resumo.piorMes.tempo} (${fmt(pctPior, 1)} % da população)`
              : 'toda a população atendida em todos os meses'
          }
          cor={resumo.maxNao && resumo.maxNao > 0.5 ? 'text-red-600' : 'text-emerald-600'}
        />
        <Cartao
          titulo="População não atendida acumulada"
          valor={formatar(resumo.acum, 'habMes')}
          detalhe={`${resumo.mesesComFalta} meses com falta; média de ${fmt((resumo.acum ?? 0) / meses.length)} hab. por mês`}
          cor={resumo.acum && resumo.acum > 0.5 ? 'text-red-600' : 'text-emerald-600'}
        />
        <Cartao
          titulo="Custo por habitante"
          valor={formatar(resumo.custoHab, 'brlHab')}
          detalhe={`VPL dos custos (${taxa}) ÷ população média`}
        />
      </div>

      <div className="bg-white p-4 rounded-xl border">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-primary mb-3">
          População e consumo per capita resultante
        </h4>
        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="tempo" tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis
                yAxisId="pop"
                tick={{ fontSize: 11 }}
                tickFormatter={compacto}
                domain={['auto', 'auto']}
                label={{ value: 'habitantes', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }}
              />
              <YAxis
                yAxisId="consumo"
                orientation="right"
                tick={{ fontSize: 11 }}
                domain={[0, (max: number) => Math.ceil((max || 1) * 1.2)]}
                label={{ value: 'L/hab./dia', angle: 90, position: 'insideRight', style: { fontSize: 12 } }}
              />
              <Tooltip
                formatter={(value: number, name: string) =>
                  name === 'Consumo per capita' ? `${fmt(value, 1)} L/hab./dia` : `${fmt(value)} hab.`
                }
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line yAxisId="pop" type="monotone" dataKey="populacao" name="População" stroke="#2563eb" strokeWidth={2} dot={false} />
              <Line
                yAxisId="consumo"
                type="stepAfter"
                dataKey="consumo"
                name="Consumo per capita"
                stroke="#16a34a"
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">População não atendida</h4>
        <p className="text-[11px] text-slate-500 mb-3">
          (1 − índice de segurança hídrica) × população: habitantes equivalentes sem atendimento no mês.
        </p>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="tempo" tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickFormatter={compacto}
                label={{ value: 'habitantes', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }}
              />
              <Tooltip formatter={(value: number) => `${fmt(value)} hab.`} />
              <Bar dataKey="nao_atendida" name="População não atendida" fill="#dc2626" />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}
