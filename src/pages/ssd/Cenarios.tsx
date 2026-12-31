import { useState, useEffect, useCallback, useMemo } from 'react'
import { useSsdData } from '@/hooks/use-ssd-data'
import { NativeSelect } from './components/NativeSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase/client'
import {
  DadosGeraisTab,
  DadosPorFonteTab,
  CaptacaoDistribuicaoTab,
  FinanceiroTab,
} from './components/CenariosDashboard'
import { ProjecaoPopulacional } from './ProjecaoPopulacional'
import { ExibicaoMapa } from './components/mapa/ExibicaoMapa'
import {
  QuadroSimulacoes,
  GravarSimulacaoDialog,
  type SimulacaoCarregada,
} from './components/simulacoes/QuadroSimulacoes'
import { ComparacoesSimulacoes } from './components/simulacoes/ComparacoesSimulacoes'
import { PARAMETROS_GERAIS, conjunto, type SimulacaoGravada } from './components/simulacoes/tipos'
import { FluxoSimulacao } from './components/FluxoSimulacao'
import {
  carregarSerieSistema,
  serieDeItens,
  capexItensForaDoPeriodo,
  carregarPopulacaoSistema,
  listarArquivosSistema,
  rotuloArquivo,
  type ArquivoSistema,
  type TipoArquivoSistema,
} from './arquivosSistema'
import { agregarPorTempo, calcularIndicadores, mediaComValor, serieParaGravar } from './resultadosSimulacao'
import { distribuirCapexPerdas, mesesEntre, normalizarMes, perdasNoMes } from './perdasSimulacao'
import { formatarValorBR, lerValorBR } from './numeroBR'
import {
  METRICAS,
  calcularSeriesIndicadores,
  carregarDadosIndicador,
  formatarIndicador,
  metricaDe,
  nomeCombinacao,
  nomeMetrica,
  resultadosDosIndicadores,
  unidadeDaMetrica,
  type IndicadorCadastro,
  type SerieIndicador,
} from './indicadoresSimulacao'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import { Trash2, Plus } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceArea,
} from 'recharts'

// Seleção de meses desativada temporariamente — a simulação passa a
// considerar todos os meses por padrão. Mantido comentado (em vez de
// removido) para facilitar o retorno futuro desse recurso.
// const MONTHS = [
//   { v: '1', l: 'Janeiro' },
//   { v: '2', l: 'Fevereiro' },
//   { v: '3', l: 'Março' },
//   { v: '4', l: 'Abril' },
//   { v: '5', l: 'Maio' },
//   { v: '6', l: 'Junho' },
//   { v: '7', l: 'Julho' },
//   { v: '8', l: 'Agosto' },
//   { v: '9', l: 'Setembro' },
//   { v: '10', l: 'Outubro' },
//   { v: '11', l: 'Novembro' },
//   { v: '12', l: 'Dezembro' },
// ]

const LINE_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#be185d']

// ── Textos explicativos exibidos abaixo do título de cada aba de configuração ──
const TEXTO_SELECAO_SIMULACAO =
  'Selecione as fontes de água que farão parte da simulação, combinando cenários (climáticos, ocupação da terra e outros) ou de demanda com estratégias de intervenção. Cada combinação corresponde a um conjunto de dados previamente importado na base. Só é possível adicionar combinações que já possuam dados de simulação disponíveis.'

const TEXTO_INDICE_SEGURANCA =
  'O Índice de Segurança Hídrica é a razão entre o volume distribuído e a demanda, de 0 a 1 (1 = demanda totalmente atendida). Esse índice auxilia a avaliar o desempenho do sistema de abastecimento de água. Os limiares definem as faixas que classificam cada mês da simulação. Devem obedecer à ordem Alerta > Crise > Colapso.'

const TEXTO_DEMANDA_AUTOMATICA =
  'A demanda de cada mês é calculada pelo sistema: a população inicial cresce a cada ano conforme o cenário de demanda e é multiplicada pelo consumo per capita do cenário de consumo.'
const TEXTO_PERDAS_AUTOMATICAS =
  'O percentual de perdas é calculado pelo sistema: fica no valor inicial até o início da redução, varia de forma linear até atingir a meta no mês final da redução e depois se mantém na meta. Sem mês final, a meta é atingida no fim do período simulado.'

// ── Textos de ajuda exibidos abaixo dos campos da aba "Parâmetros da simulação" ──
const AJUDA_POP_INICIAL = 'População atendida no início do período simulado.'
const AJUDA_PERC_INICIAL_PERDAS = 'Perdas na distribuição no início do período.'
const AJUDA_INICIO_PERDAS = 'AAAA/MM. Antes dele, as perdas ficam no percentual inicial.'
const AJUDA_FIM_PERDAS = 'AAAA/MM em que a meta é atingida. Vazio = fim do período simulado.'
const AJUDA_CAPEX_PERDAS =
  'Investimento total (R$) para reduzir as perdas, distribuído em parcelas mensais iguais entre o início e o mês final da redução.'
const AJUDA_LIMIAR_ALERTA = 'Abaixo deste valor: Alerta. Igual ou acima: Seguro.'
const AJUDA_LIMIAR_CRISE = 'Abaixo deste valor: Crise.'
const AJUDA_TAXA_DESCONTO =
  'Taxa anual usada para trazer CAPEX e OPEX a valor presente (VPL dos custos), convertida na taxa mensal equivalente.'
const AJUDA_LIMIAR_COLAPSO = 'Abaixo deste valor: Colapso.'

type StatusSeg = 'seguro' | 'alerta' | 'crise' | 'colapso'
type OrdemMontagem = 'cenarios' | 'estrategias'

// Escolhas próprias de cada usuário (tabela simulacao_usuario)
type Escolhas = {
  id_cd: number | null
  id_cc: number | null
  id_cp: number | null
  demanda_modo: 'calculada' | 'importada'
  id_arq_demanda: number | null
  perdas_modo: 'calculada' | 'importada'
  id_arq_perdas: number | null
  id_arq_opex: number | null
  /** CAPEX do sistema (outros investimentos, fora das estratégias) */
  id_arq_capex: number | null
  /** Perdas (desde 29/12/2026): início e fim da redução (AAAA/MM), origem e
   * valor da meta, CAPEX de perdas global (R$) */
  perdas_inicio: string | null
  perdas_fim: string | null
  perdas_meta_origem: 'cenario' | 'valor'
  perdas_meta_valor: number | null
  capex_perdas_global: number | null
  /** Ordem de montagem (pergunta do gestor); nulo = padrão geral */
  ordem_montagem: OrdemMontagem | null
}
const ESCOLHAS_VAZIAS: Escolhas = {
  id_cd: null,
  id_cc: null,
  id_cp: null,
  demanda_modo: 'calculada',
  id_arq_demanda: null,
  perdas_modo: 'calculada',
  id_arq_perdas: null,
  id_arq_opex: null,
  id_arq_capex: null,
  perdas_inicio: null,
  perdas_fim: null,
  perdas_meta_origem: 'cenario',
  perdas_meta_valor: null,
  capex_perdas_global: null,
  ordem_montagem: null,
}

// Rótulo de um cenário de demanda, consumo ou perdas: o nome, se houver; senão
// um rótulo gerado pelo valor (o nome e a descrição são opcionais).
function rotuloCenario(tipo: 'demanda' | 'consumo' | 'perdas', c: any): string {
  const n = (v: any, d = 2) =>
    v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: d })
  const nome =
    tipo === 'demanda' ? c?.nome_cenario_demanda : tipo === 'consumo' ? c?.nome_cenario_consumo : c?.nome_cenario_perdas
  if (nome && String(nome).trim()) return String(nome).trim()
  return tipo === 'demanda'
    ? `Crescimento de ${n(c?.percentual)} % a.a.`
    : tipo === 'consumo'
      ? `Consumo de ${n(c?.vol_hab, 1)} L/hab./dia`
      : `Meta de ${n(c?.percentual)} %`
}

type SelecaoCenario = {
  id: string
  id_fonte: number
  selecionado: boolean
  criado_at: string
  id_usuario: string
  cenarios: string[]
  estrategias: string[]
  fonte_agua?: { nome_fonte: string }
  _userLabel?: string
}

function getStatus(
  indice: number,
  limiarAlerta: number,
  limiarCrise: number,
  limiarColapso: number,
): StatusSeg {
  if (indice >= limiarAlerta) return 'seguro'
  if (indice >= limiarCrise) return 'alerta'
  if (indice >= limiarColapso) return 'crise'
  return 'colapso'
}

const STATUS_LABEL: Record<StatusSeg, string> = {
  seguro: 'Seguro',
  alerta: 'Alerta',
  crise: 'Crise',
  colapso: 'Colapso',
}

const STATUS_COLORS: Record<StatusSeg, { bg: string; text: string; border: string }> = {
  seguro: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  alerta: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  crise: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
  colapso: { bg: 'bg-rose-100', text: 'text-rose-900', border: 'border-rose-400' },
}

const STATUS_BADGE: Record<StatusSeg, string> = {
  seguro: 'bg-emerald-100 text-emerald-700',
  alerta: 'bg-amber-100 text-amber-700',
  crise: 'bg-red-100 text-red-700',
  colapso: 'bg-rose-200 text-rose-900',
}

interface ChartWrapperProps {
  title: string
  chartData: any[]
  children: React.ReactNode
  height?: number
}

function ChartWrapper({ title, chartData, children, height = 340 }: ChartWrapperProps) {
  const [expanded, setExpanded] = useState(false)

  const downloadCsv = useCallback(() => {
    if (!chartData || chartData.length === 0) return
    const keys = Object.keys(chartData[0])
    const header = keys.join(';')
    const rows = chartData.map((row) =>
      keys
        .map((k) => {
          const v = row[k]
          if (v == null) return ''
          if (typeof v === 'number') return v.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
          return String(v)
        })
        .join(';'),
    )
    const csv = [header, ...rows].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.replace(/\s+/g, '_')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }, [chartData, title])

  const chartContent = (
    <ResponsiveContainer width="100%" height={expanded ? '100%' : height}>
      {children as React.ReactElement}
    </ResponsiveContainer>
  )

  const DownloadIcon = () => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="w-4 h-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )

  return (
    <>
      <div className="bg-white p-5 shadow-sm rounded-xl border border-slate-200">
        <div className="flex items-center justify-between border-b pb-3 mb-4">
          <h3 className="font-semibold text-primary text-sm uppercase tracking-wider">{title}</h3>
          <div className="flex gap-2">
            <button
              onClick={downloadCsv}
              title="Download CSV"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-primary transition-colors"
            >
              <DownloadIcon />
            </button>
            <button
              onClick={() => setExpanded(true)}
              title="Ampliar"
              className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-primary transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="15 3 21 3 21 9" />
                <polyline points="9 21 3 21 3 15" />
                <line x1="21" y1="3" x2="14" y2="10" />
                <line x1="3" y1="21" x2="10" y2="14" />
              </svg>
            </button>
          </div>
        </div>
        {chartContent}
      </div>
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setExpanded(false)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl w-full max-w-6xl flex flex-col"
            style={{ height: '85vh' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="font-semibold text-primary text-sm uppercase tracking-wider">
                {title}
              </h3>
              <div className="flex gap-2">
                <button
                  onClick={downloadCsv}
                  title="Download CSV"
                  className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-primary transition-colors"
                >
                  <DownloadIcon />
                </button>
                <button
                  onClick={() => setExpanded(false)}
                  title="Fechar"
                  className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-primary transition-colors"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="flex-1 p-6">{chartContent}</div>
          </div>
        </div>
      )}
    </>
  )
}

const TooltipSeguranca = ({
  active,
  payload,
  label,
  limiarAlerta,
  limiarCrise,
  limiarColapso,
}: any) => {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-lg p-3 text-xs space-y-1 min-w-[200px]">
      <p className="font-semibold text-slate-700 border-b pb-1 mb-1">{label}</p>
      {payload.map((entry: any) => {
        const indice = typeof entry.value === 'number' ? entry.value : null
        if (indice == null) return null
        const status = getStatus(indice, limiarAlerta, limiarCrise, limiarColapso)
        const vol = entry.payload['__vol_total']
        const dem = entry.payload['__dem_total']
        return (
          <div key={entry.dataKey} className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                style={{ background: entry.color }}
              />
              <span className="font-medium text-slate-600">{entry.dataKey}</span>
            </div>
            <div className="pl-4 space-y-0.5 text-slate-500">
              <div>
                Índice:{' '}
                <span className={`font-bold ${STATUS_COLORS[status].text}`}>
                  {indice.toLocaleString('pt-BR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>{' '}
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${STATUS_BADGE[status]}`}
                >
                  {STATUS_LABEL[status]}
                </span>
              </div>
              {vol != null && (
                <div>
                  Vol. total distribuído:{' '}
                  {vol.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m³
                </div>
              )}
              {dem != null && (
                <div>
                  Demanda regional: {dem.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m³
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Campos do Quadro de Parâmetros do Modelo ────────────────────────────────────
// Declarados FORA do componente Cenarios para preservar o foco do <Input>
// entre re-renders.
// Exibe, abaixo de um combobox de cenário, a descrição (premissa) cadastrada
// para o cenário selecionado. Não renderiza nada se não houver descrição.
// Faixa colorida com as quatro classes do índice, conforme os limiares atuais.
function FaixasIndice({ alerta, crise, colapso }: { alerta: number; crise: number; colapso: number }) {
  const lim = (v: number) => Math.min(1, Math.max(0, v))
  const [a, c, k] = [lim(alerta), lim(crise), lim(colapso)]
  const f = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  const faixas: { st: StatusSeg; w: number; txt: string }[] = [
    { st: 'colapso', w: k, txt: `< ${f(k)}` },
    { st: 'crise', w: c - k, txt: `${f(k)}–${f(c)}` },
    { st: 'alerta', w: a - c, txt: `${f(c)}–${f(a)}` },
    { st: 'seguro', w: 1 - a, txt: `≥ ${f(a)}` },
  ]
  return (
    <div className="space-y-1">
      <div className="flex h-3 w-full overflow-hidden rounded-full border">
        {faixas.map((x) => (
          <div key={x.st} className={STATUS_BADGE[x.st].split(' ')[0]} style={{ width: `${x.w * 100}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {faixas.map((x) => (
          <span key={x.st} className="inline-flex items-center gap-1">
            <span className={`inline-block h-2 w-2 rounded-full ${STATUS_BADGE[x.st].split(' ')[0]}`} />
            <span className="font-medium">{STATUS_LABEL[x.st]}</span>
            <span className="text-muted-foreground">{x.txt}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function DescricaoCenario({ item }: { item?: any }) {
  if (!item?.descricao) return null
  return <p className="text-xs text-muted-foreground -mt-1">{item.descricao}</p>
}

// ── Selos "geral" / "sua escolha" (aba Parâmetros da simulação) ──
function SeloGeral() {
  return (
    <span
      className="inline-block rounded border border-slate-300 bg-slate-50 px-1.5 py-0 text-[10px] font-medium text-slate-600"
      title="Vale para todos os usuários; passa a valer depois de Salvar Configuração"
    >
      geral
    </span>
  )
}
function SeloSua() {
  return (
    <span
      className="inline-block rounded border border-primary/30 bg-primary/5 px-1.5 py-0 text-[10px] font-medium text-primary"
      title="Vale só para você; gravado automaticamente"
    >
      sua escolha
    </span>
  )
}

/** Botões de opção "calculada" / "importada" (demanda e perdas) */
function EscolhaModo({
  nome,
  valor,
  rotulos,
  importadaDisponivel,
  semArquivo,
  onChange,
}: {
  nome: string
  valor: 'calculada' | 'importada'
  rotulos: [string, string]
  importadaDisponivel: boolean
  semArquivo: string
  onChange: (m: 'calculada' | 'importada') => void
}) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-4" role="radiogroup">
        {(['calculada', 'importada'] as const).map((m, k) => {
          const desabilitada = m === 'importada' && !importadaDisponivel && valor !== 'importada'
          return (
            <label
              key={m}
              className={`flex items-center gap-2 text-sm ${desabilitada ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                type="radio"
                name={nome}
                value={m}
                checked={valor === m}
                disabled={desabilitada}
                onChange={() => onChange(m)}
                className="h-4 w-4 accent-[hsl(var(--primary))]"
              />
              {rotulos[k]}
            </label>
          )
        })}
      </div>
      {!importadaDisponivel && <p className="text-[11px] text-muted-foreground">{semArquivo}</p>}
    </div>
  )
}

/** Lista de arquivos do sistema de um tipo, com resumo e aviso de cobertura */
function EscolhaArquivo({
  rotulo,
  arquivos,
  valor,
  anoInicio,
  anoFim,
  permiteNenhum = false,
  onChange,
}: {
  rotulo: string
  arquivos: ArquivoSistema[]
  valor: number | null
  anoInicio?: string | number
  anoFim?: string | number
  permiteNenhum?: boolean
  onChange: (id: number | null) => void
}) {
  const sel = arquivos.find((a) => a.id === valor)
  const ini = anoInicio ? `${anoInicio}/01` : null
  const fim = anoFim ? `${anoFim}/12` : null
  const naoCobre =
    !!sel && !!sel.primeiro && !!sel.ultimo && ((ini && sel.primeiro > ini) || (fim && sel.ultimo < fim))
  return (
    <div className="space-y-1">
      <label className="text-xs font-semibold text-muted-foreground">{rotulo}</label>
      <NativeSelect
        className="w-full"
        options={arquivos.map((a) => ({ value: a.id, label: rotuloArquivo(a) }))}
        value={valor ?? ''}
        onChange={(v: any) => onChange(v === '' || v === null ? null : parseInt(v))}
        placeholder={permiteNenhum ? 'Nenhum' : 'Escolha o arquivo…'}
      />
      {arquivos.length === 0 && (
        <p className="text-[11px] text-muted-foreground">Nenhum arquivo deste tipo importado.</p>
      )}
      {sel && sel.formato !== 'itens' && (
        <p className="text-[11px] text-muted-foreground">
          {sel.descricao} · {sel.primeiro} a {sel.ultimo} ({sel.meses} meses)
        </p>
      )}
      {sel && sel.formato === 'itens' && (
        <div className="rounded border bg-slate-50 max-h-40 overflow-auto">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-100 sticky top-0">
              <tr>
                <th className="px-2 py-1 text-left font-semibold">Item</th>
                <th className="px-2 py-1 text-right font-semibold">{sel.tipo === 'capex' ? 'Valor (R$)' : 'R$/mês'}</th>
                <th className="px-2 py-1 text-left font-semibold whitespace-nowrap">Período</th>
              </tr>
            </thead>
            <tbody>
              {(sel.itens || []).map((it, k) => (
                <tr key={k} className="border-t">
                  <td className="px-2 py-0.5">{it.descricao}</td>
                  <td className="px-2 py-0.5 text-right font-mono">{formatarValorBR(it.valor)}</td>
                  <td className="px-2 py-0.5 whitespace-nowrap">
                    {it.inicio}
                    {' → '}
                    {it.fim ?? (sel.tipo === 'capex' ? it.inicio + ' (único)' : 'fim do período')}
                  </td>
                </tr>
              ))}
            </tbody>
            {sel.tipo === 'capex' && (
              <tfoot>
                <tr className="border-t font-semibold">
                  <td className="px-2 py-1">Total</td>
                  <td className="px-2 py-1 text-right font-mono">
                    {formatarValorBR((sel.itens || []).reduce((a, i) => a + i.valor, 0))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {naoCobre && sel?.formato !== 'itens' && (
        <p className="text-[11px] font-medium text-amber-700">
          O arquivo não cobre todo o período da simulação ({anoInicio}–{anoFim}); os meses sem dado entram com 0.
        </p>
      )}
    </div>
  )
}

// Campo de valor em R$ (CAPEX, OPEX): ao sair do campo, fica formatado com
// milhar e 2 casas decimais (1.234.567,89). Aceita digitar com ou sem pontos.
function CampoValorBR({
  valor,
  onChange,
  placeholder,
  className = '',
}: {
  valor: number | null
  onChange: (v: number | null) => void
  placeholder?: string
  className?: string
}) {
  const [texto, setTexto] = useState(formatarValorBR(valor))
  const [focado, setFocado] = useState(false)
  useEffect(() => {
    if (!focado) setTexto(formatarValorBR(valor))
  }, [valor, focado])
  const invalido = texto.trim() !== '' && lerValorBR(texto) === null
  return (
    <div className="space-y-1">
      <div className={`relative ${className}`}>
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">R$</span>
        <Input
          inputMode="decimal"
          className={`pl-9 text-right font-mono ${invalido ? 'border-red-400' : ''}`}
          placeholder={placeholder}
          value={texto}
          onFocus={() => setFocado(true)}
          onChange={(e) => setTexto(e.target.value.replace(/[^\d.,\s]/g, ''))}
          onBlur={() => {
            setFocado(false)
            const n = lerValorBR(texto)
            if (texto.trim() === '') onChange(null)
            else if (n !== null) {
              const v = Math.max(0, n)
              onChange(v)
              setTexto(formatarValorBR(v))
            }
          }}
        />
      </div>
      {invalido && <p className="text-[11px] text-red-600">Valor inválido. Ex.: 1.234.567,89</p>}
    </div>
  )
}

// Campo de mês (AAAA/MM). Aceita "2027", "2027-3", "2027/03"; normaliza ao sair
function CampoMes({
  label,
  valor,
  onChange,
  ajuda,
  selo,
  placeholder = 'AAAA/MM',
}: {
  label: string
  valor: string | null
  onChange: (v: string | null) => void
  ajuda?: string
  selo?: React.ReactNode
  placeholder?: string
}) {
  const [texto, setTexto] = useState(valor ?? '')
  useEffect(() => setTexto(valor ?? ''), [valor])
  const invalido = texto.trim() !== '' && normalizarMes(texto) === null
  return (
    <div className="space-y-1">
      <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
        {label}
        {selo}
      </label>
      <Input
        value={texto}
        placeholder={placeholder}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => {
          const n = normalizarMes(texto)
          if (texto.trim() === '') onChange(null)
          else if (n) {
            setTexto(n)
            onChange(n)
          }
        }}
        className={invalido ? 'border-red-400' : ''}
      />
      {invalido ? (
        <p className="text-[11px] text-red-600">Use o formato AAAA/MM (ex.: 2027/01).</p>
      ) : (
        ajuda && <p className="text-[11px] text-muted-foreground">{ajuda}</p>
      )}
    </div>
  )
}

function SimField({
  label,
  field,
  type = 'text',
  simEdit,
  setSimEdit,
  min,
  max,
  step,
  ajuda,
  selo,
}: {
  label: string
  field: string
  type?: string
  simEdit: any
  setSimEdit: React.Dispatch<React.SetStateAction<any>>
  min?: number
  max?: number
  step?: number
  ajuda?: string
  /** Selo opcional ao lado do rótulo ("geral" / "sua escolha") */
  selo?: React.ReactNode
}) {
  return (
    <div className="space-y-1">
      <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
        {label}
        {selo}
      </label>
      <Input
        type={type}
        min={min}
        max={max}
        step={step}
        value={simEdit?.[field] ?? ''}
        className="h-8 text-sm"
        onChange={(e) =>
          setSimEdit((prev: any) => {
            let valor: any =
              type === 'number'
                ? e.target.value === ''
                  ? ''
                  : Number(e.target.value)
                : e.target.value
            // Limita o valor ao intervalo [min, max] quando informado —
            // usado pelos limiares de segurança hídrica, restritos a 0–1.
            if (type === 'number' && valor !== '' && !Number.isNaN(valor)) {
              if (min !== undefined && valor < min) valor = min
              if (max !== undefined && valor > max) valor = max
            }
            return { ...prev, [field]: valor }
          })
        }
      />
      {ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}
    </div>
  )
}

export default function Cenarios() {
  const { cenario_demanda, cenario_consumo, cenario_perdas } = useSsdData()

  const [selecoes, setSelecoes] = useState<SelecaoCenario[]>([])
  const [selecaoLoading, setSelecaoLoading] = useState(true)
  // Combinações de todos os usuários (visão "Todos") e nome de quem criou.
  // `selecoes` continua sendo só a lista do usuário — é ela que a simulação usa.
  const [todasSelecoes, setTodasSelecoes] = useState<SelecaoCenario[]>([])
  const [nomesUsuarios, setNomesUsuarios] = useState<Record<string, string>>({})
  const [usuarioAtualId, setUsuarioAtualId] = useState<string | null>(null)
  const [verModelos, setVerModelos] = useState<'meus' | 'todos'>(() => {
    try {
      return localStorage.getItem('ssd_ver_modelos') === 'todos' ? 'todos' : 'meus'
    } catch {
      return 'meus'
    }
  })
  // Modelos da fonte escolhida em "Adicionar nova fonte" (guia de montagem)
  // Todos os modelos cadastrados: identificam (pelo ID) cada combinação da
  // tabela de modelos para simulação
  const [modelosCadastrados, setModelosCadastrados] = useState<
    { id_mod: number; id_fonte: number; cenario: string[]; estrategia: string[] }[]
  >([])
  // Recarregada ao abrir a tela, ao voltar para a aba do navegador e ao
  // adicionar uma fonte — um modelo criado depois de abrir a tela (ex.: em
  // Configurações) aparecia sem ID até recarregar a página.
  const carregarModelosCadastrados = useCallback(() => {
    supabase
      .from('modelos')
      .select('id_mod, id_fonte, cenario, estrategia')
      .order('id_mod')
      .then(({ data }) => setModelosCadastrados((data as any[]) || []))
  }, [])
  useEffect(() => {
    carregarModelosCadastrados()
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') carregarModelosCadastrados()
    }
    window.addEventListener('focus', carregarModelosCadastrados)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      window.removeEventListener('focus', carregarModelosCadastrados)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [carregarModelosCadastrados])
  const idsModelos = (idFonte: number, cenarios: string[], estrategias: string[]) =>
    modelosCadastrados
      .filter(
        (m) =>
          m.id_fonte === idFonte &&
          conjunto(m.cenario) === conjunto(cenarios) &&
          conjunto(m.estrategia) === conjunto(estrategias),
      )
      .map((m) => m.id_mod)
  const [modelosFonte, setModelosFonte] = useState<
    { id_mod: number; cenario: string[]; estrategia: string[]; comDados: boolean }[]
  >([])
  const [carregandoModelosFonte, setCarregandoModelosFonte] = useState(false)

  const [idFonte, setIdFonte] = useState('')
  const [idTc, setIdTc] = useState('')
  const [idC, setIdC] = useState('')
  const [idAcao, setIdAcao] = useState('')

  const [draftCenarios, setDraftCenarios] = useState<string[]>([])
  const [draftEstrategias, setDraftEstrategias] = useState<string[]>([])
  // Indica que está verificando se a combinação de cenários/estratégias
  // possui dados importados em dados_simulacao antes de salvar a seleção.
  const [verificandoFonte, setVerificandoFonte] = useState(false)

  const [refData, setRefData] = useState<any>({
    fontes: [],
    tiposCenario: [],
    cenariosBd: [],
    acoesBd: [],
    cenariosFonte: [],
    tcCenario: [],
    acoesFonte: [],
  })

  const [simObj, setSimObj] = useState<any>(null)
  const [simEdit, setSimEdit] = useState<any>(null)
  const [simSaving, setSimSaving] = useState(false)

  const [filters, setFilters] = useState<any>({})
  const [data, setData] = useState<any[]>([])
  const [groupedData, setGroupedData] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [ran, setRan] = useState(false)

  const [segurancaHidrica, setSegurancaHidrica] = useState<{
    indicesMes: { tempo: string; indice: number; volTotal: number; demTotal: number }[]
    chartData: any[]
    criticos: { tempo: string; indice: number; status: StatusSeg; deficit: number }[]
  } | null>(null)

  // Séries dos indicadores para simulação na última execução (aba Indicadores)
  const [seriesIndicadores, setSeriesIndicadores] = useState<SerieIndicador[]>([])
  // Indicadores "por fonte": fontes no mesmo gráfico (true) ou um gráfico por fonte
  const [fontesJuntasGrafico, setFontesJuntasGrafico] = useState(true)

  // ── Escolhas próprias do usuário: cenários de demanda, consumo e perdas e o
  // período. Ficam em simulacao_usuario e não alteram a configuração geral.
  const [usuarioId, setUsuarioId] = useState<string | null>(null)
  // Também são do usuário: o modo da demanda e das perdas (calculada pelo
  // sistema ou importada de um arquivo do sistema) e os arquivos do sistema
  // escolhidos (demanda, perdas, OPEX e CAPEX de perdas).
  const [escolhas, setEscolhas] = useState<Escolhas>(ESCOLHAS_VAZIAS)
  const [escolhasCarregadas, setEscolhasCarregadas] = useState(false)
  const [arquivosSistema, setArquivosSistema] = useState<ArquivoSistema[]>([])
  // Recarregada ao abrir, ao voltar para a aba do navegador e a cada execução:
  // um arquivo reimportado em Configurações (ex.: lista de itens de CAPEX)
  // ficava com os dados antigos até recarregar a página.
  const carregarArquivosSistema = useCallback(async () => {
    try {
      const lista = await listarArquivosSistema()
      setArquivosSistema(lista)
      return lista
    } catch (e: any) {
      console.warn('[Cenarios] arquivos do sistema:', e?.message ?? e)
      return null
    }
  }, [])
  useEffect(() => {
    carregarArquivosSistema()
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') carregarArquivosSistema()
    }
    window.addEventListener('focus', carregarArquivosSistema)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      window.removeEventListener('focus', carregarArquivosSistema)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [carregarArquivosSistema])
  const arquivosDoTipo = (t: TipoArquivoSistema) => arquivosSistema.filter((a) => a.tipo === t && a.importado_em)
  const arquivoPorId = (id: number | null) => (id == null ? undefined : arquivosSistema.find((a) => a.id === id))

  // ── Simulações gravadas ─────────────────────────────────────────────────────
  const [simulacoes, setSimulacoes] = useState<SimulacaoGravada[]>([])
  const [simulacoesLoading, setSimulacoesLoading] = useState(true)
  const [importacaoModelos, setImportacaoModelos] = useState<Record<number, string | null>>({})
  const [carregada, setCarregada] = useState<SimulacaoCarregada | null>(null)
  // Fotografia da última execução (modelos, parâmetros, série e indicadores),
  // pronta para ser gravada; `assinatura` detecta mudanças depois da execução.
  const [ultimaExecucao, setUltimaExecucao] = useState<any | null>(null)
  const [gravarAberto, setGravarAberto] = useState(false)

  const fetchSelecoes = useCallback(async () => {
    setSelecaoLoading(true)
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setSelecaoLoading(false)
      return
    }

    const { data: rows, error } = await supabase
      .from('selecao_cenarios')
      .select(
        `id, id_fonte, selecionado, criado_at, id_usuario, cenarios, estrategias, fonte_agua ( nome_fonte )`,
      )
      .order('criado_at', { ascending: false })

    if (error) {
      toast.error(`Erro ao carregar seleções: ${error.message}`)
      setSelecaoLoading(false)
      return
    }

    const todas = (rows ?? []) as any[]
    setUsuarioAtualId(user.id)
    setTodasSelecoes(todas)
    setSelecoes(todas.filter((r) => r.id_usuario === user.id))
    // Nome de quem criou cada combinação (perfis_usuarios)
    const ids = Array.from(new Set(todas.map((r) => r.id_usuario).filter(Boolean)))
    if (ids.length > 0) {
      const { data: perfis } = await supabase.from('perfis_usuarios').select('id, nome, email').in('id', ids)
      setNomesUsuarios(
        Object.fromEntries(((perfis as any[]) || []).map((u) => [u.id, u.nome || u.email || 'usuário'])),
      )
    }
    setSelecaoLoading(false)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('ssd_ver_modelos', verModelos)
    } catch {
      // armazenamento indisponível — a preferência vale só nesta visita
    }
  }, [verModelos])

  // Modelos da fonte escolhida: permitem guiar a montagem da combinação
  // (opções sem dados ficam desabilitadas) e listar as combinações prontas.
  useEffect(() => {
    if (!idFonte) {
      setModelosFonte([])
      return
    }
    let ativo = true
    setCarregandoModelosFonte(true)
    supabase
      .from('modelos')
      .select('id_mod, cenario, estrategia, importado_em')
      .eq('id_fonte', Number(idFonte))
      .then(({ data }) => {
        if (!ativo) return
        const lista = ((data as any[]) || []).map((m) => ({
          id_mod: m.id_mod,
          cenario: Array.isArray(m.cenario) ? m.cenario.map(String) : [],
          estrategia: Array.isArray(m.estrategia) ? m.estrategia.map(String) : [],
          comDados: !!m.importado_em,
        }))
        setModelosFonte(lista)
        // Mantém os IDs da tabela de modelos em dia com os modelos desta fonte
        setModelosCadastrados((prev) =>
          [
            ...prev.filter((m) => m.id_fonte !== Number(idFonte)),
            ...lista.map((m) => ({ id_mod: m.id_mod, id_fonte: Number(idFonte), cenario: m.cenario, estrategia: m.estrategia })),
          ].sort((a, b) => a.id_mod - b.id_mod),
        )
        setCarregandoModelosFonte(false)
      })
    return () => {
      ativo = false
    }
  }, [idFonte])

  const fetchSimulacoes = useCallback(async () => {
    setSimulacoesLoading(true)
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setSimulacoesLoading(false)
      return
    }
    const { data: rows, error } = await supabase
      .from('simulacoes')
      .select('*, simulacao_modelos(*), simulacao_resultados(indicador, id_fonte, valor)')
      .eq('id_usuario', user.id)
      .order('gravado_em', { ascending: false })
    if (error) toast.error(`Erro ao carregar simulações gravadas: ${error.message}`)
    const sims = ((rows as any[]) || []) as SimulacaoGravada[]
    setSimulacoes(sims)
    // Data da última importação de cada modelo, para avisar reimportações
    const ids = Array.from(
      new Set(sims.flatMap((s) => (s.simulacao_modelos || []).map((m) => m.id_mod).filter((x): x is number => !!x))),
    )
    if (ids.length > 0) {
      const { data: mods } = await supabase.from('modelos').select('id_mod, importado_em').in('id_mod', ids)
      setImportacaoModelos(Object.fromEntries(((mods as any[]) || []).map((m) => [m.id_mod, m.importado_em])))
    }
    setSimulacoesLoading(false)
  }, [])

  useEffect(() => {
    fetchSimulacoes()
  }, [fetchSimulacoes])

  useEffect(() => {
    fetchSelecoes()
    supabase
      .from('simulacao_ssd')
      .select('*')
      // Sempre o mesmo registro (o de menor id): sem ordem, o banco pode
      // devolver outro registro depois de cada gravação dos parâmetros.
      .order('id_s')
      .limit(1)
      .single()
      .then(({ data: row }) => {
        if (row) {
          setSimObj(row)
          setSimEdit({ ...row })
        }
      })
    Promise.all([
      supabase.from('fonte_agua').select('*'),
      supabase.from('tipos_cenarios').select('*'),
      supabase.from('cenarios').select('*'),
      supabase.from('acoes').select('*'),
      supabase.from('cenarios_fonte').select('*'),
      supabase.from('tipo_cenario_cenario').select('*'),
      supabase.from('acoes_fonte').select('*'),
    ]).then((res) =>
      setRefData({
        fontes: res[0].data || [],
        tiposCenario: res[1].data || [],
        cenariosBd: res[2].data || [],
        acoesBd: res[3].data || [],
        cenariosFonte: res[4].data || [],
        tcCenario: res[5].data || [],
        acoesFonte: res[6].data || [],
      }),
    )
  }, [fetchSelecoes])

  // Escolhas do usuário: carrega uma vez (na primeira vez, parte dos valores da
  // configuração geral) e grava automaticamente a cada alteração.
  useEffect(() => {
    if (!simObj || escolhasCarregadas) return
    ;(async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return
      setUsuarioId(user.id)
      const { data: row } = await supabase
        .from('simulacao_usuario')
        .select('*')
        .eq('id_usuario', user.id)
        .maybeSingle()
      setEscolhas({
        id_cd: row ? row.id_cd : (simObj.id_cd ?? null),
        id_cc: row ? row.id_cc : (simObj.id_cc ?? null),
        id_cp: row ? row.id_cp : (simObj.id_cp ?? null),
        demanda_modo: row?.demanda_modo === 'importada' ? 'importada' : 'calculada',
        id_arq_demanda: row?.id_arq_demanda ?? null,
        perdas_modo: row?.perdas_modo === 'importada' ? 'importada' : 'calculada',
        id_arq_perdas: row?.id_arq_perdas ?? null,
        id_arq_opex: row?.id_arq_opex ?? null,
        id_arq_capex: row?.id_arq_capex ?? null,
        // Início da redução: escolha do usuário; na primeira vez, o valor que
        // era o parâmetro geral
        perdas_inicio: normalizarMes(row?.perdas_inicio) ?? normalizarMes(simObj.inicio_perdas),
        perdas_fim: normalizarMes(row?.perdas_fim),
        perdas_meta_origem: row?.perdas_meta_origem === 'valor' ? 'valor' : 'cenario',
        perdas_meta_valor: row?.perdas_meta_valor ?? null,
        capex_perdas_global: row?.capex_perdas_global ?? null,
        ordem_montagem:
          row?.ordem_montagem === 'estrategias' || row?.ordem_montagem === 'cenarios' ? row.ordem_montagem : null,
      })
      if (row && (row.ano_inicio || row.ano_fim))
        setFilters((f: any) => ({ ...f, ano_inicio: row.ano_inicio ?? undefined, ano_fim: row.ano_fim ?? undefined }))
      setEscolhasCarregadas(true)
    })()
  }, [simObj, escolhasCarregadas])

  useEffect(() => {
    if (!escolhasCarregadas || !usuarioId) return
    const t = setTimeout(() => {
      supabase
        .from('simulacao_usuario')
        .upsert({
          id_usuario: usuarioId,
          ...escolhas,
          ano_inicio: filters.ano_inicio ? Number(filters.ano_inicio) : null,
          ano_fim: filters.ano_fim ? Number(filters.ano_fim) : null,
          atualizado_at: new Date().toISOString(),
        })
        .then(({ error }) => {
          if (error) console.warn('[Cenarios] Não foi possível gravar as escolhas do usuário:', error.message)
        })
    }, 600)
    return () => clearTimeout(t)
  }, [escolhas, filters.ano_inicio, filters.ano_fim, escolhasCarregadas, usuarioId])

  // Ordem de montagem: escolha do usuário ou, sem escolha, o padrão geral
  const ordemPadrao: OrdemMontagem = simObj?.ordem_montagem_padrao === 'estrategias' ? 'estrategias' : 'cenarios'
  const ordemMontagem: OrdemMontagem = escolhas.ordem_montagem ?? ordemPadrao
  const estrategiasPrimeiro = ordemMontagem === 'estrategias'
  const escolherOrdem = (o: OrdemMontagem) => setEscolhas((p) => ({ ...p, ordem_montagem: o }))
  const definirOrdemPadrao = async (o: OrdemMontagem) => {
    if (!simObj?.id_s) return
    const { error } = await supabase.from('simulacao_ssd').update({ ordem_montagem_padrao: o } as any).eq('id_s', simObj.id_s)
    if (error) return toast.error(`Não foi possível definir o padrão: ${error.message}`)
    setSimObj((p: any) => ({ ...p, ordem_montagem_padrao: o }))
    setSimEdit((p: any) => (p ? { ...p, ordem_montagem_padrao: o } : p))
    toast.success('Padrão geral atualizado (vale para quem ainda não escolheu)')
  }
  // Exemplos do próprio cadastro para a explicação do módulo (3 de cada)
  const exemplosFluxo = useMemo(() => {
    const porId = (a: any[], k: string) => [...(a || [])].sort((x, y) => (x[k] ?? 0) - (y[k] ?? 0))
    const tipos = new Map((refData.tiposCenario || []).map((t: any) => [t.id_tc, t.descricao]))
    const cens = new Map((refData.cenariosBd || []).map((c: any) => [c.id_cenarios, c.cenarios]))
    const cenarios = porId(refData.tcCenario, 'id_tcc')
      .map((x: any) => (tipos.get(x.id_tc) && cens.get(x.id_c) ? `${tipos.get(x.id_tc)}: ${cens.get(x.id_c)}` : null))
      .filter(Boolean)
      .slice(0, 3) as string[]
    const configuracoes = [
      ...[...(cenario_demanda || [])].slice(0, 1).map((c: any) => `Crescimento da demanda — ${rotuloCenario('demanda', c)}`),
      ...[...(cenario_consumo || [])].slice(0, 1).map((c: any) => `Consumo — ${rotuloCenario('consumo', c)}`),
      ...[...(cenario_perdas || [])].slice(0, 1).map((c: any) => `Perdas — ${rotuloCenario('perdas', c)}`),
    ]
    return {
      fontes: porId(refData.fontes, 'id_fonte').map((f: any) => f.nome_fonte).filter(Boolean).slice(0, 3),
      cenarios,
      estrategias: porId(refData.acoesBd, 'id_acao').map((a: any) => a.descricao).filter(Boolean).slice(0, 3),
      configuracoes,
    }
  }, [refData, cenario_demanda, cenario_consumo, cenario_perdas])

  const filteredTipos = refData.tiposCenario.filter((tc: any) =>
    refData.cenariosFonte.some(
      (cf: any) => cf.id_fonte === Number(idFonte) && cf.id_tc === tc.id_tc,
    ),
  )
  const filteredCenarios = refData.cenariosBd.filter((c: any) =>
    refData.tcCenario.some((tcc: any) => tcc.id_tc === Number(idTc) && tcc.id_c === c.id_cenarios),
  )
  const filteredAcoes = refData.acoesBd.filter((a: any) =>
    refData.acoesFonte.some(
      (af: any) => af.id_fonte === Number(idFonte) && af.id_acao === a.id_acao,
    ),
  )

  // ── Guia de montagem da combinação ──────────────────────────────────────
  // Os dados existem para a combinação completa; a cada escolha, verifica se
  // ainda há algum modelo com dados que contenha tudo o que já foi escolhido.
  const contemTodos = (lista: string[], itens: string[]) => itens.every((i) => lista.includes(i))
  const guiaAtiva = !!idFonte && !carregandoModelosFonte
  const modelosComDados = modelosFonte.filter((m) => m.comDados)
  const modelosCompativeis = modelosComDados.filter(
    (m) => contemTodos(m.cenario, draftCenarios) && contemTodos(m.estrategia, draftEstrategias),
  )
  const combinacaoCompleta = modelosCompativeis.some(
    (m) => conjunto(m.cenario) === conjunto(draftCenarios) && conjunto(m.estrategia) === conjunto(draftEstrategias),
  )
  const tipoDisponivel = (t: any) =>
    !guiaAtiva ||
    modelosCompativeis.some((m) => m.cenario.some((c) => c.startsWith(`${t.descricao}: `) && !draftCenarios.includes(c)))
  const cenarioDisponivel = (c: any) => {
    if (!guiaAtiva) return true
    const t = refData.tiposCenario.find((x: any) => x.id_tc.toString() === idTc)
    if (!t) return false
    const label = `${t.descricao}: ${c.cenarios}`
    return !draftCenarios.includes(label) && modelosCompativeis.some((m) => m.cenario.includes(label))
  }
  const acaoDisponivel = (a: any) =>
    !guiaAtiva || (!draftEstrategias.includes(a.descricao) && modelosCompativeis.some((m) => m.estrategia.includes(a.descricao)))
  const combinacoesDisponiveis = Array.from(
    new Map(modelosComDados.map((m) => [`${conjunto(m.cenario)}|${conjunto(m.estrategia)}`, m])).values(),
  )
  const combinacaoNaMinhaLista = (cenarios: string[], estrategias: string[]) =>
    selecoes.some(
      (s) =>
        s.id_fonte === Number(idFonte) &&
        conjunto(s.cenarios) === conjunto(cenarios) &&
        conjunto(s.estrategias) === conjunto(estrategias),
    )

  const handleFonteChange = (novaFonte: string) => {
    setIdFonte(novaFonte)
    setIdTc('')
    setIdC('')
    setIdAcao('')
    setDraftCenarios([])
    setDraftEstrategias([])
  }

  const handleConfirmarFonte = async () => {
    if (!idFonte) return toast.error('Selecione uma fonte de água')
    if (draftCenarios.length === 0) return toast.error('Adicione ao menos um cenário')
    if (draftEstrategias.length === 0) return toast.error('Adicione ao menos uma estratégia')

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return toast.error('Usuário não autenticado')

    setVerificandoFonte(true)

    // ── Verifica se essa combinação de cenários/estratégias existe em
    // dados_simulacao ANTES de gravar a seleção. Usa os mesmos operadores
    // cs (@>) e cd (<@) de applyFinancialMetrics — comparação por CONTEÚDO
    // do array, independente da ordem dos elementos.
    const cenarioJson = JSON.stringify(draftCenarios)
    const estrategiaJson = JSON.stringify(draftEstrategias)

    const { data: existentes, error: checkError } = await supabase
      .from('dados_simulacao')
      .select('id_ds')
      .eq('id_fonte', Number(idFonte))
      .filter('cenarios', 'cs', cenarioJson)
      .filter('cenarios', 'cd', cenarioJson)
      .filter('estrategias', 'cs', estrategiaJson)
      .filter('estrategias', 'cd', estrategiaJson)
      .limit(1)

    setVerificandoFonte(false)

    if (checkError) {
      return toast.error(`Erro ao verificar dados existentes: ${checkError.message}`)
    }

    if (!existentes || existentes.length === 0) {
      toast.error(
        'Esta combinação de cenários e estratégias não possui dados importados para esta fonte. Verifique a importação antes de adicionar esta seleção.',
        { duration: 8000 },
      )
      return
    }

    const { error } = await supabase.from('selecao_cenarios').insert({
      id_fonte: Number(idFonte),
      cenarios: draftCenarios,
      estrategias: draftEstrategias,
      selecionado: true,
      id_usuario: user.id,
    })

    if (error) toast.error(`Erro ao salvar seleção: ${error.message}`)
    else {
      toast.success('Configuração salva com sucesso')
      setIdFonte('')
      setDraftCenarios([])
      setDraftEstrategias([])
      setIdTc('')
      setIdC('')
      setIdAcao('')
      fetchSelecoes()
      carregarModelosCadastrados()
    }
  }

  const handleToggleSelecao = async (id: string, selecionado: boolean) => {
    if (selecionado) {
      const atual = selecoes.find((s) => s.id === id)
      const jaExisteOutraAtiva =
        atual && selecoes.some((s) => s.id !== id && s.id_fonte === atual.id_fonte && s.selecionado)
      if (jaExisteOutraAtiva) {
        toast.error(
          'Já existe uma configuração ativa para esta fonte. Desmarque-a antes de selecionar outra.',
        )
        return
      }
    }
    setSelecoes((prev) => prev.map((s) => (s.id === id ? { ...s, selecionado } : s)))
    const { error } = await supabase.from('selecao_cenarios').update({ selecionado }).eq('id', id)
    if (error) {
      toast.error('Erro ao atualizar seleção')
      fetchSelecoes()
    }
  }

  // Linhas da tabela de modelos: na visão "Meus", a lista do usuário; na visão
  // "Todos", uma linha por combinação (fonte + cenários + estratégias), com
  // quem a criou e a cópia do usuário, se houver.
  type LinhaModelo = {
    chave: string
    id_fonte: number
    nome_fonte: string
    cenarios: string[]
    estrategias: string[]
    criado_at: string | null
    criadores: string[]
    minha: SelecaoCenario | null
  }
  const linhasModelos: LinhaModelo[] = (() => {
    const nomeFonte = (s: SelecaoCenario) => s.fonte_agua?.nome_fonte ?? `Fonte ${s.id_fonte}`
    if (verModelos === 'meus')
      return selecoes.map((s) => ({
        chave: s.id,
        id_fonte: s.id_fonte,
        nome_fonte: nomeFonte(s),
        cenarios: Array.isArray(s.cenarios) ? s.cenarios : [],
        estrategias: Array.isArray(s.estrategias) ? s.estrategias : [],
        criado_at: s.criado_at,
        criadores: [s.id_usuario],
        minha: s,
      }))
    const grupos = new Map<string, LinhaModelo>()
    todasSelecoes.forEach((s) => {
      const chave = `${s.id_fonte}|${conjunto(s.cenarios)}|${conjunto(s.estrategias)}`
      const g = grupos.get(chave)
      const minhaRow = s.id_usuario === usuarioAtualId ? selecoes.find((x) => x.id === s.id) || s : null
      if (!g) {
        grupos.set(chave, {
          chave,
          id_fonte: s.id_fonte,
          nome_fonte: nomeFonte(s),
          cenarios: Array.isArray(s.cenarios) ? s.cenarios : [],
          estrategias: Array.isArray(s.estrategias) ? s.estrategias : [],
          criado_at: s.criado_at,
          criadores: [s.id_usuario],
          minha: minhaRow,
        })
        return
      }
      if (!g.criadores.includes(s.id_usuario)) g.criadores.push(s.id_usuario)
      if (s.criado_at && (!g.criado_at || s.criado_at < g.criado_at)) g.criado_at = s.criado_at
      // Com mais de uma cópia do próprio usuário, prioriza a que está marcada
      if (minhaRow && (!g.minha || (!g.minha.selecionado && minhaRow.selecionado))) g.minha = minhaRow
    })
    return Array.from(grupos.values())
  })()

  // Copia para a lista do usuário uma combinação criada por outro usuário e a
  // marca para a simulação (a seleção de cada usuário é independente).
  const usarCombinacao = async (l: LinhaModelo) => {
    if (selecoes.some((s) => s.id_fonte === l.id_fonte && s.selecionado)) {
      toast.error('Já existe uma configuração ativa para esta fonte. Desmarque-a antes de selecionar outra.')
      return
    }
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return toast.error('Usuário não autenticado')
    const { error } = await supabase.from('selecao_cenarios').insert({
      id_fonte: l.id_fonte,
      cenarios: l.cenarios,
      estrategias: l.estrategias,
      selecionado: true,
      id_usuario: user.id,
    })
    if (error) return toast.error(`Erro ao usar a combinação: ${error.message}`)
    toast.success('Combinação copiada para a sua lista e marcada para a simulação')
    fetchSelecoes()
  }

  const handleDeleteSelecao = async (id: string) => {
    // Só remove combinações do próprio usuário (a cópia dele)
    if (!usuarioAtualId) return
    const { error } = await supabase
      .from('selecao_cenarios')
      .delete()
      .eq('id', id)
      .eq('id_usuario', usuarioAtualId)
    if (error) toast.error('Erro ao remover seleção')
    else fetchSelecoes()
  }

  const handleSaveSim = async () => {
    if (!simEdit || !simObj) return
    setSimSaving(true)
    const { id_s, descricao, ...editableFields } = simEdit
    const { error } = await supabase
      .from('simulacao_ssd')
      .update(editableFields)
      .eq('id_s', simObj.id_s)
    if (error) toast.error(`Erro ao salvar: ${error.message}`)
    else {
      setSimObj({ ...simObj, ...editableFields })
      toast.success('Configuração salva com sucesso')
    }
    setSimSaving(false)
  }

  // Número de dias do mês de um `tempo` no formato AAAA/MM[/DD] (ou com '-').
  // Se o mês não puder ser identificado, usa a média de 365/12 dias.
  const diasNoMes = (tempo: string): number => {
    const [a, m] = (tempo || '').split(/[-/]/).map((x) => parseInt(x))
    if (!a || !m || m < 1 || m > 12) return 365 / 12
    return new Date(a, m, 0).getDate()
  }

  /** Meta de perdas (%): o cenário do cadastro ou o valor digitado */
  const metaPerdas = (cp?: any): number | null => {
    if (escolhas.perdas_meta_origem === 'valor')
      return escolhas.perdas_meta_valor != null && Number.isFinite(Number(escolhas.perdas_meta_valor))
        ? Number(escolhas.perdas_meta_valor)
        : null
    const c = cp ?? cenario_perdas.find((x: any) => x.id_cp === escolhas.id_cp)
    return c?.percentual != null ? Number(c.percentual) : null
  }

  const aplicarCalculosModulares = (data: any[], sim: any, cd: any, cc: any, cp: any) => {
    const tempos = Array.from(new Set(data.map((d) => d.tempo))).sort()
    const pop_inicial = sim?.pop_inicial || 0
    const vol_hab = cc?.vol_hab || 0
    const perc_demanda = cd?.percentual || 0
    // Perdas: inicial (geral) → meta, entre o início e o mês final da redução
    // (escolhas do usuário; sem mês final, o último mês simulado)
    const perc_inicial_perdas = Number(sim?.perc_inicial_perdas) || 0
    const curvaPerdas = {
      inicial: perc_inicial_perdas,
      meta: metaPerdas(cp) ?? perc_inicial_perdas,
      inicio: escolhas.perdas_inicio || tempos[0] || '',
      fim: escolhas.perdas_fim || tempos[tempos.length - 1] || '',
    }
    return data.map((row) => {
      let rowDemanda = row.demanda || 0
      let rowPerdas = row.perdas || 0
      // Demanda importada: mantém a população do arquivo (se houver)
      let populacao_calculada = row.populacao_calculada || 0
      if (escolhas.demanda_modo === 'calculada' && cd && cc) {
        const ano_inicial = parseInt((tempos[0] || '0').split(/[-/]/)[0])
        const row_ano = parseInt((row.tempo || '0').split(/[-/]/)[0])
        const popAtual = pop_inicial * Math.pow(1 + perc_demanda / 100, row_ano - ano_inicial)
        populacao_calculada = popAtual
        // vol_hab está cadastrado em L/hab./dia; a demanda é mensal (m³/mês).
        // Conversão: L/hab./dia × dias do mês ÷ 1000 = m³/hab./mês.
        rowDemanda = popAtual * ((vol_hab * diasNoMes(row.tempo)) / 1000)
      }
      if (escolhas.perdas_modo === 'calculada') {
        rowPerdas = perdasNoMes(row.tempo, curvaPerdas)
      }
      return { ...row, demanda: rowDemanda, perdas: rowPerdas, populacao_calculada }
    })
  }

  const applyFinancialMetrics = async () => {
    const activeSelecoes = selecoes.filter((s) => s.selecionado)
    if (activeSelecoes.length === 0) return []

    let allRows: any[] = []

    for (const sel of activeSelecoes) {
      const cenarioArr = sel.cenarios as string[]
      const estrategiaArr = sel.estrategias as string[]

      const cenarioJson = JSON.stringify(cenarioArr)
      const estrategiaJson = JSON.stringify(estrategiaArr)

      let q = supabase
        .from('dados_simulacao')
        .select('*')
        .eq('id_fonte', sel.id_fonte)
        .filter('cenarios', 'cs', cenarioJson)
        .filter('cenarios', 'cd', cenarioJson)
        .filter('estrategias', 'cs', estrategiaJson)
        .filter('estrategias', 'cd', estrategiaJson)

      if (filters.ano_inicio) q = q.gte('tempo', `${filters.ano_inicio}/01`)
      if (filters.ano_fim) q = q.lte('tempo', `${filters.ano_fim}/12`)
      if (filters.meses && filters.meses.length > 0) {
        const orString = filters.meses
          .map((m: string) => `tempo.ilike.%/${m.padStart(2, '0')}`)
          .join(',')
        q = q.or(orString)
      }

      const { data: rows, error } = await q
      if (error) {
        console.error(`Erro fonte ${sel.id_fonte}:`, error)
        toast.error(`Erro ao buscar dados (fonte ${sel.id_fonte}): ${error.message}`)
        continue
      }
      if (rows && rows.length > 0) allRows = [...allRows, ...rows]
    }

    if (allRows.length === 0) return []

    // CAPEX e OPEX das estratégias vêm de cada modelo; demanda, perdas, OPEX
    // do sistema e CAPEX de perdas vêm dos arquivos do sistema escolhidos pelo
    // usuário (não há CAPEX do sistema: um CAPEX extra entra como CAPEX de
    // estratégia) (aplicados em handleSimulate). As antigas tabelas de referência
    // (capex_acao, capex_perdas, opex) não são mais usadas.
    return allRows
  }

  const handleSimulate = async () => {
    if (!simObj) return toast.error('Configuração de simulação não carregada')
    if (selecoes.length === 0) return toast.error('Configure ao menos uma fonte para simular')
    if (!selecoes.some((s) => s.selecionado))
      return toast.error('Selecione ao menos uma configuração para simular')

    if (erroEscolhas) return toast.error(erroEscolhas)

    setLoading(true)
    setUltimaExecucao(null)
    setSeriesIndicadores([])
    const assinaturaExecucao = assinaturaAtual
    let resData = await applyFinancialMetrics()

    if (resData.length === 0) {
      toast.error(
        'Nenhum dado encontrado. Verifique se a importação foi realizada com as mesmas chaves de cenário e estratégia.',
      )
      setRan(true)
      setData([])
      setLoading(false)
      return
    }

    // ── Arquivos do sistema escolhidos pelo usuário ──
    // Cada série é a mesma para todas as linhas (fontes) do mês. Meses que o
    // arquivo não cobre ficam com 0 (e um aviso).
    const seriesSistema: Partial<Record<'demanda' | 'perdas' | 'opex' | 'capex' | 'capex_perdas', Record<string, number>>> = {}
    // Lista atualizada dos arquivos do sistema (pega reimportações recentes)
    const listaArquivos = (await carregarArquivosSistema()) ?? arquivosSistema
    const arquivoAtual = (id: number | null) => (id == null ? undefined : listaArquivos.find((a) => a.id === id))
    const temposExec = (Array.from(new Set(resData.map((r: any) => r.tempo))) as string[]).sort()
    // População do arquivo de demanda importada (se o arquivo tiver a coluna)
    let popSistema: Record<string, number> | null = null
    try {
      if (escolhas.demanda_modo === 'importada' && escolhas.id_arq_demanda != null) {
        const pop = await carregarPopulacaoSistema(escolhas.id_arq_demanda)
        if (Object.keys(pop).length > 0) popSistema = pop
      }
      const pedir: [keyof typeof seriesSistema, number | null][] = [
        ['demanda', escolhas.demanda_modo === 'importada' ? escolhas.id_arq_demanda : null],
        ['perdas', escolhas.perdas_modo === 'importada' ? escolhas.id_arq_perdas : null],
        ['opex', escolhas.id_arq_opex],
        ['capex', escolhas.id_arq_capex],
      ]
      await Promise.all(
        pedir
          .filter(([, id]) => id != null)
          .map(async ([chave, id]) => {
            const arq = arquivoAtual(id as number)
            // Lista de itens (CAPEX/OPEX): a série é montada para os meses simulados
            if (arq?.formato === 'itens') seriesSistema[chave] = serieDeItens(chave, arq.itens || [], temposExec)
            else seriesSistema[chave] = await carregarSerieSistema(id as number)
          }),
      )
    } catch (e: any) {
      toast.error(`Erro ao carregar os arquivos do sistema: ${e?.message ?? e}`)
      setLoading(false)
      return
    }
    // Arquivos no formato de itens não têm "cobertura": fora dos itens o valor é 0
    const ehItens = (chave: string) =>
      arquivoAtual(
        chave === 'opex' ? escolhas.id_arq_opex : chave === 'capex' ? escolhas.id_arq_capex : null,
      )?.formato === 'itens'
    const capexItens = arquivoAtual(escolhas.id_arq_capex)
    if (capexItens?.formato === 'itens') {
      const fora = capexItensForaDoPeriodo(capexItens.itens || [], temposExec)
      if (fora > 0.5)
        toast.warning(
          `CAPEX do sistema: ${fora.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} dos investimentos ficam fora do período simulado.`,
          { duration: 8000 },
        )
    }
    const semCobertura = (Object.entries(seriesSistema) as [string, Record<string, number>][])
      .filter(([chave]) => !ehItens(chave))
      .filter(([, mapa]) => temposExec.some((t) => !(t in mapa)))
      .map(([chave]) => ({ demanda: 'demanda', perdas: 'perdas', opex: 'OPEX', capex: 'CAPEX', capex_perdas: 'CAPEX de perdas' })[chave])
    // CAPEX de perdas: valor global em parcelas mensais entre o início e o fim
    // da redução (só os meses dentro do período simulado entram)
    const capexPerdas = distribuirCapexPerdas(
      temposExec,
      Number(escolhas.capex_perdas_global) || 0,
      escolhas.perdas_inicio || temposExec[0] || '',
      escolhas.perdas_fim || temposExec[temposExec.length - 1] || '',
    )
    if (capexPerdas.foraDoPeriodo > 0.5 && (Number(escolhas.capex_perdas_global) || 0) > 0)
      toast.warning(
        `CAPEX de perdas: ${capexPerdas.mesesNoPeriodo} de ${capexPerdas.mesesJanela} parcelas estão no período simulado; ${capexPerdas.foraDoPeriodo.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} ficam fora da simulação.`,
        { duration: 8000 },
      )
    if (semCobertura.length > 0)
      toast.warning(
        `Os arquivos de ${semCobertura.join(', ')} não cobrem todo o período simulado; os meses sem dado entram com 0.`,
        { duration: 8000 },
      )
    resData = resData.map((row: any) => ({
      ...row,
      demanda: seriesSistema.demanda ? (seriesSistema.demanda[row.tempo] ?? 0) : 0,
      perdas: seriesSistema.perdas ? (seriesSistema.perdas[row.tempo] ?? 0) : 0,
      capex_perdas: capexPerdas.porTempo[row.tempo] ?? 0,
      opex_sistema: seriesSistema.opex ? (seriesSistema.opex[row.tempo] ?? 0) : 0,
      capex_sistema: seriesSistema.capex ? (seriesSistema.capex[row.tempo] ?? 0) : 0,
      opex_estrategia: Number(row.opex_estrategia) || 0,
      populacao_calculada: popSistema ? (popSistema[row.tempo] ?? 0) : 0,
    }))

    // Demanda e perdas calculadas pelo sistema (quando é esse o modo escolhido)
    if (escolhas.demanda_modo === 'calculada' || escolhas.perdas_modo === 'calculada') {
      const cd = cenario_demanda.find((c: any) => c.id_cd === escolhas.id_cd)
      const cc = cenario_consumo.find((c: any) => c.id_cc === escolhas.id_cc)
      const cp = cenario_perdas.find((c: any) => c.id_cp === escolhas.id_cp)
      resData = aplicarCalculosModulares(resData, simObj, cd, cc, cp)
    }

    const processedData = resData.map((row: any) => {
      const volume_captado = row.volume_captado || 0
      const perdas_percentual = row.perdas || 0
      const volume_distribuido = volume_captado * (1 - perdas_percentual / 100)
      const demanda = row.demanda || 0
      // Por fonte (aba Dados por Fonte): só os custos das estratégias da fonte.
      // Os totais (com os custos do sistema) saem de agregarPorTempo.
      const capex = row.capex_estrategia || 0
      return {
        ...row,
        capex,
        opex: row.opex_estrategia || 0,
        volume_distribuido,
        distribuicao_total: volume_distribuido,
        deficit: demanda - volume_distribuido,
      }
    })

    const groupedMap = processedData.reduce((acc: any, row: any) => {
      const key = `${row.tempo}_${row.id_fonte}`
      if (!acc[key])
        acc[key] = {
          tempo: row.tempo,
          id_fonte: row.id_fonte,
          volume_distribuido: 0,
          demanda: 0,
          deficit: 0,
          capex: 0,
          opex: 0,
          count: 0,
        }
      acc[key].volume_distribuido += row.volume_distribuido || 0
      acc[key].demanda += row.demanda || 0
      acc[key].deficit += row.deficit || 0
      acc[key].capex += row.capex || 0
      acc[key].opex += row.opex || 0
      acc[key].count += 1
      return acc
    }, {})

    const groupedArray = Object.values(groupedMap)
      .map((g: any) => ({
        tempo: g.tempo,
        id_fonte: g.id_fonte,
        volume_distribuido: g.volume_distribuido,
        demanda: g.demanda / g.count,
        deficit: g.deficit,
        capex: g.capex / g.count,
        opex: g.opex / g.count,
      }))
      .sort((a: any, b: any) => a.tempo.localeCompare(b.tempo))

    const limiarAlerta = simObj?.limiar_alerta ?? 0.8
    const limiarCrise = simObj?.limiar_crise ?? 0.6
    const limiarColapso = simObj?.limiar_colapso ?? 0.4

    // Demanda regional: média das linhas que têm valor (mesma regra de agregarPorTempo)
    const porTempo: Record<string, { volTotal: number; demandas: number[] }> = {}
    processedData.forEach((row: any) => {
      const t = row.tempo
      if (!porTempo[t]) porTempo[t] = { volTotal: 0, demandas: [] }
      porTempo[t].volTotal += row.volume_distribuido || 0
      porTempo[t].demandas.push(Number(row.demanda) || 0)
    })

    const temposUnicos = Object.keys(porTempo).sort()
    const indicesMes = temposUnicos.map((tempo) => {
      const { volTotal, demandas } = porTempo[tempo]
      const demRegional = mediaComValor(demandas)
      const indice = demRegional > 0 ? Math.min(1, volTotal / demRegional) : 1
      return { tempo, indice, volTotal, demTotal: demRegional }
    })

    const chartDataSeg = indicesMes.map(({ tempo, indice, volTotal, demTotal }) => ({
      tempo,
      Região: parseFloat(indice.toFixed(4)),
      __vol_total: volTotal,
      __dem_total: demTotal,
    }))

    const criticos = indicesMes
      .map(({ tempo, indice, volTotal, demTotal }) => ({
        tempo,
        indice,
        status: getStatus(indice, limiarAlerta, limiarCrise, limiarColapso),
        deficit: Math.max(0, demTotal - volTotal),
      }))
      .filter((r) => r.status !== 'seguro')

    setSegurancaHidrica({ indicesMes, chartData: chartDataSeg, criticos })

    // ── Fotografia desta execução, pronta para ser gravada ──
    const meses = agregarPorTempo(processedData)
    const modelosExec = new Map<number, any>()
    processedData.forEach((r: any) => {
      if (r.id_mod == null || modelosExec.has(r.id_mod)) return
      modelosExec.set(r.id_mod, {
        id_mod: r.id_mod,
        id_fonte: r.id_fonte,
        nome_fonte: fontesMap[r.id_fonte] || `Fonte ${r.id_fonte}`,
        cenarios: Array.isArray(r.cenarios) ? r.cenarios : [],
        estrategias: Array.isArray(r.estrategias) ? r.estrategias : [],
      })
    })
    const cdSel: any = cenario_demanda.find((c: any) => c.id_cd === escolhas.id_cd)
    const ccSel: any = cenario_consumo.find((c: any) => c.id_cc === escolhas.id_cc)
    const cpSel: any = cenario_perdas.find((c: any) => c.id_cp === escolhas.id_cp)
    const fontesExec = Array.from(new Set(processedData.map((r: any) => r.id_fonte)))

    // Indicadores para simulação dos modelos executados (só as fontes com dados)
    let series: SerieIndicador[] = []
    try {
      const [{ data: cad, error: eCad }, dadosInd] = await Promise.all([
        supabase.from('indicadores').select('id_indicador, descricao, unidade, campo_extra, metrica, combinacao, sentido, limite, limite_lado'),
        carregarDadosIndicador(Array.from(modelosExec.keys())),
      ])
      if (eCad) throw eCad
      series = calcularSeriesIndicadores(processedData, dadosInd, (cad as IndicadorCadastro[]) || [])
    } catch (e: any) {
      toast.error(`Erro ao carregar os indicadores da simulação: ${e?.message ?? e}`)
    }
    setSeriesIndicadores(series)

    setUltimaExecucao({
      assinatura: assinaturaExecucao,
      gravadaComo: null,
      parametros: {
        globais: Object.fromEntries(PARAMETROS_GERAIS.map((p) => [p.campo, simObj?.[p.campo] ?? null])),
        cenarios: {
          id_cd: escolhas.id_cd,
          nome_cd: cdSel?.nome_cenario_demanda?.trim() || null,
          percentual_cd: cdSel?.percentual ?? null,
          id_cc: escolhas.id_cc,
          nome_cc: ccSel?.nome_cenario_consumo?.trim() || null,
          vol_hab: ccSel?.vol_hab ?? null,
          id_cp: escolhas.id_cp,
          nome_cp: cpSel?.nome_cenario_perdas?.trim() || null,
          percentual_cp: cpSel?.percentual ?? null,
          perdas_meta_origem: escolhas.perdas_meta_origem,
          perdas_meta: escolhas.perdas_modo === 'calculada' ? metaPerdas(cpSel) : null,
          perdas_inicio: escolhas.perdas_inicio,
          perdas_fim: escolhas.perdas_fim,
          capex_perdas_global: Number(escolhas.capex_perdas_global) || null,
          demanda_modo: escolhas.demanda_modo,
          id_arq_demanda: escolhas.demanda_modo === 'importada' ? escolhas.id_arq_demanda : null,
          arq_demanda: escolhas.demanda_modo === 'importada' ? (arquivoPorId(escolhas.id_arq_demanda)?.descricao ?? null) : null,
          perdas_modo: escolhas.perdas_modo,
          id_arq_perdas: escolhas.perdas_modo === 'importada' ? escolhas.id_arq_perdas : null,
          arq_perdas: escolhas.perdas_modo === 'importada' ? (arquivoPorId(escolhas.id_arq_perdas)?.descricao ?? null) : null,
          id_arq_opex: escolhas.id_arq_opex,
          arq_opex: arquivoPorId(escolhas.id_arq_opex)?.descricao ?? null,
          id_arq_capex: escolhas.id_arq_capex,
          arq_capex: arquivoPorId(escolhas.id_arq_capex)?.descricao ?? null,
        },
        periodo: {
          ano_inicio: filters.ano_inicio ? Number(filters.ano_inicio) : null,
          ano_fim: filters.ano_fim ? Number(filters.ano_fim) : null,
          primeiro: meses[0]?.tempo ?? null,
          ultimo: meses[meses.length - 1]?.tempo ?? null,
          meses: meses.length,
        },
        fontes: Object.fromEntries(fontesExec.map((f: any) => [String(f), fontesMap[f] || `Fonte ${f}`])),
      },
      serie: serieParaGravar(meses),
      modelos: Array.from(modelosExec.values()),
      resultados: [
        ...calcularIndicadores(meses, {
          limiarAlerta,
          limiarCrise,
          limiarColapso,
          taxaDesconto: simObj?.taxa_desconto,
        }),
        ...resultadosDosIndicadores(series),
      ],
    })

    setData(processedData)
    setGroupedData(groupedArray)
    setRan(true)
    setLoading(false)
  }

  const fontesMap = refData.fontes.reduce(
    (acc: any, f: any) => ({ ...acc, [f.id_fonte]: f.nome_fonte }),
    {},
  )
  const limiarAlerta = simObj?.limiar_alerta ?? 0.8
  const limiarCrise = simObj?.limiar_crise ?? 0.6
  const limiarColapso = simObj?.limiar_colapso ?? 0.4

  // Gráficos da aba Indicadores: um por indicador (escala e unidade próprias),
  // todos com o mesmo eixo de tempo (o período simulado). Nos indicadores "por
  // fonte", as fontes ficam no mesmo gráfico ou em gráficos separados, conforme
  // a escolha do usuário. Cada gráfico traz a linha do limite (se houver) e a
  // da métrica escolhida no cadastro, quando ela está na escala do indicador.
  const METRICAS_NA_ESCALA = ['minimo', 'media', 'mediana', 'maximo', 'inicial', 'final']
  const nomeSerieIndicador = (s: SerieIndicador) =>
    s.id_fonte !== null
      ? fontesMap[s.id_fonte] || `Fonte ${s.id_fonte}`
      : s.indicador.descricao || `Indicador ${s.indicador.id_indicador}`
  const temIndicadorPorFonte = (() => {
    const cont: Record<number, number> = {}
    seriesIndicadores.forEach((s) => {
      if (s.id_fonte !== null) cont[s.indicador.id_indicador] = (cont[s.indicador.id_indicador] || 0) + 1
    })
    return Object.values(cont).some((n) => n > 1)
  })()
  // Escala do eixo Y calculada aqui: com a escala automática, o gráfico não se
  // estende até o limite quando ele está fora da faixa dos dados (a linha do
  // limite ficava invisível). Inclui dados, limite e métrica; marcas regulares.
  const escalaIndicador = (valores: number[]) => {
    const v = valores.filter((x) => Number.isFinite(x))
    if (v.length === 0) return { domain: ['auto', 'auto'] as any, ticks: undefined as number[] | undefined }
    let lo = v.reduce((a, b) => (b < a ? b : a), v[0])
    let hi = v.reduce((a, b) => (b > a ? b : a), v[0])
    // Série (quase) constante: diferenças da ordem do arredondamento contam
    // como iguais — senão o passo das marcas fica menor que a precisão do
    // número e o laço abaixo nunca termina (travava a página).
    const escalaRef = Math.max(Math.abs(lo), Math.abs(hi), 1e-12)
    if (hi - lo <= escalaRef * 1e-9) {
      const folga = escalaRef * 0.1 || 1
      lo -= folga
      hi += folga
    }
    const bruto = (hi - lo) / 4
    const pot = Math.pow(10, Math.floor(Math.log10(bruto)))
    const passo = ([1, 2, 2.5, 5, 10].find((f) => f * pot >= bruto) || 10) * pot
    if (!Number.isFinite(passo) || passo <= 0) return { domain: [lo, hi] as [number, number], ticks: undefined }
    const ini = Math.floor(lo / passo) * passo
    const fim = Math.ceil(hi / passo) * passo
    const ticks: number[] = []
    // No máximo 12 marcas, calculadas por índice (sem acumular erro)
    for (let k = 0; k <= 12; k++) {
      const t = ini + k * passo
      if (t > fim + passo / 2) break
      ticks.push(Number(t.toPrecision(12)))
    }
    return { domain: [ini, fim] as [number, number], ticks }
  }

  const graficosIndicadores = (() => {
    if (!ran || seriesIndicadores.length === 0) return []
    try {
      return montarGraficosIndicadores()
    } catch (e) {
      // Um erro nos gráficos de indicadores não pode derrubar a página
      console.error('Erro ao montar os gráficos de indicadores:', e)
      return []
    }
  })()
  function montarGraficosIndicadores() {
    const tempos = Array.from(new Set(data.map((d: any) => d.tempo))).sort() as string[]
    // Grupos na ordem da tabela de métricas
    const grupos: SerieIndicador[][] = []
    seriesIndicadores.forEach((s) => {
      const juntar = s.id_fonte !== null && fontesJuntasGrafico
      const g = juntar ? grupos.find((x) => x[0].indicador.id_indicador === s.indicador.id_indicador) : undefined
      if (g) g.push(s)
      else grupos.push([s])
    })
    return grupos.map((lista) => {
      const ind = lista[0].indicador
      const metrica = metricaDe(ind)
      const linhas = lista.map(nomeSerieIndicador)
      const chartData = tempos.map((tempo) => {
        const ponto: any = { tempo }
        lista.forEach((s, k) => {
          const p = s.serie.find((x) => x.tempo === tempo)
          ponto[linhas[k]] = p ? p.valor : null
        })
        return ponto
      })
      const fonteUnica = lista.length === 1 && lista[0].id_fonte !== null ? ` – ${linhas[0]}` : ''
      return {
        chave: lista.length === 1 ? lista[0].chave : `ind_${ind.id_indicador}`,
        chaves: lista.map((s) => s.chave),
        titulo: `${ind.descricao || `Indicador ${ind.id_indicador}`}${fonteUnica}`,
        unidade: ind.unidade || '',
        chartData,
        linhas,
        legenda: lista.length > 1 || lista[0].id_fonte !== null,
        limite:
          ind.limite !== null && ind.limite !== undefined && Number.isFinite(Number(ind.limite))
            ? { valor: Number(ind.limite), lado: ind.limite_lado || 'acima' }
            : null,
        metrica,
        metricaNaEscala: METRICAS_NA_ESCALA.includes(metrica),
        valoresMetrica: lista.map((s) => s.metricas[metrica]),
        escala: escalaIndicador([
          ...lista.flatMap((s) => s.serie.map((p) => p.valor)),
          ...(ind.limite !== null && ind.limite !== undefined && Number.isFinite(Number(ind.limite))
            ? [Number(ind.limite)]
            : []),
        ]),
      }
    })
  }
  const irParaGrafico = (chave: string, idIndicador: number) => {
    const el =
      document.getElementById(`graf-ind-${chave}`) || document.getElementById(`graf-ind-ind_${idIndicador}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const segCard = segurancaHidrica
    ? (() => {
        const { indicesMes } = segurancaHidrica
        const indicesMedio = indicesMes.reduce((s, m) => s + m.indice, 0) / (indicesMes.length || 1)
        const mesesAlerta = indicesMes.filter(
          (m) => getStatus(m.indice, limiarAlerta, limiarCrise, limiarColapso) === 'alerta',
        ).length
        const mesesCrise = indicesMes.filter(
          (m) => getStatus(m.indice, limiarAlerta, limiarCrise, limiarColapso) === 'crise',
        ).length
        const mesesColapso = indicesMes.filter(
          (m) => getStatus(m.indice, limiarAlerta, limiarCrise, limiarColapso) === 'colapso',
        ).length
        const statusGeral = getStatus(indicesMedio, limiarAlerta, limiarCrise, limiarColapso)
        return { indicesMedio, mesesAlerta, mesesCrise, mesesColapso, statusGeral }
      })()
    : null

  const segChart = segurancaHidrica && (
    <LineChart data={segurancaHidrica.chartData} margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
      <ReferenceArea
        y1={0}
        y2={limiarColapso}
        fill="#9f1239"
        fillOpacity={0.12}
        ifOverflow="hidden"
      />
      <ReferenceArea
        y1={limiarColapso}
        y2={limiarCrise}
        fill="#ef4444"
        fillOpacity={0.07}
        ifOverflow="hidden"
      />
      <ReferenceArea
        y1={limiarCrise}
        y2={limiarAlerta}
        fill="#f59e0b"
        fillOpacity={0.07}
        ifOverflow="hidden"
      />
      <XAxis dataKey="tempo" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
      <YAxis
        domain={[0, 1]}
        tick={{ fontSize: 11 }}
        tickFormatter={(v) => v.toFixed(1)}
        label={{
          value: 'Índice (0–1)',
          angle: -90,
          position: 'insideLeft',
          offset: 10,
          style: { fontSize: 11 },
        }}
      />
      <Tooltip
        content={
          <TooltipSeguranca
            limiarAlerta={limiarAlerta}
            limiarCrise={limiarCrise}
            limiarColapso={limiarColapso}
          />
        }
      />
      <Legend wrapperStyle={{ fontSize: 12 }} />
      <ReferenceLine y={limiarAlerta} stroke="#f59e0b" strokeDasharray="6 3" strokeWidth={1.5} />
      <ReferenceLine y={limiarCrise} stroke="#ef4444" strokeDasharray="6 3" strokeWidth={1.5} />
      <ReferenceLine y={limiarColapso} stroke="#9f1239" strokeDasharray="6 3" strokeWidth={1.5} />
      <Line
        type="monotone"
        dataKey="Região"
        stroke={LINE_COLORS[0]}
        dot={false}
        strokeWidth={2}
        connectNulls
      />
    </LineChart>
  )

  const fmtNum = (v: any, casas = 2) =>
    v === null || v === undefined || v === ''
      ? '–'
      : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: casas })

  // Há alterações nos parâmetros ainda não salvas? A simulação usa sempre a
  // configuração salva (simObj), então a execução fica bloqueada até salvar.
  const simAlterada = (() => {
    if (!simEdit || !simObj) return false
    const norm = (v: any) => (v === undefined || v === null ? '' : String(v))
    return Object.keys(simEdit).some(
      (k) => k !== 'id_s' && k !== 'descricao' && norm(simEdit[k]) !== norm(simObj[k]),
    )
  })()

  // Os campos de demanda/perdas reagem ao que está marcado na tela (rascunho);
  // a execução só é liberada depois de salvar, o que garante coerência.
  // Resultados refletem a configuração salva (a que foi usada na simulação)
  // A aba de projeção populacional depende da demanda calculada pelo sistema
  // (vale o modo da última execução; antes de executar, a escolha atual)
  const temAutomaticoSalvo = (ultimaExecucao?.parametros?.cenarios?.demanda_modo ?? escolhas.demanda_modo) === 'calculada'
  // Há população na execução (demanda calculada ou arquivo de demanda com população)
  const temPopulacao = useMemo(() => data.some((r: any) => Number(r?.populacao_calculada) > 0), [data])

  // Validação dos limiares: valores entre 0 e 1, em ordem Alerta > Crise > Colapso
  const erroLimiares = (() => {
    if (!simEdit) return null
    const vals = [simEdit.limiar_alerta, simEdit.limiar_crise, simEdit.limiar_colapso]
    if (vals.some((v) => v === '' || v === null || v === undefined || Number.isNaN(Number(v))))
      return 'Preencha os três limiares.'
    const [a, c, k] = vals.map(Number)
    if (!(a > c && c > k))
      return 'Os limiares devem obedecer à ordem Alerta > Crise > Colapso.'
    return null
  })()

  // Campos obrigatórios quando o cálculo automático está marcado
  const erroAuto = (() => {
    if (!simEdit) return null
    const vazio = (v: any) => v === '' || v === null || v === undefined
    if (escolhas.demanda_modo === 'calculada' && vazio(simEdit.pop_inicial))
      return 'Demanda calculada: informe a população inicial.'
    if (escolhas.perdas_modo === 'calculada' && vazio(simEdit.perc_inicial_perdas))
      return 'Perdas calculadas: informe o percentual inicial.'
    return null
  })()
  const erroParametros = erroLimiares || erroAuto

  // Cenários de demanda/consumo/perdas são escolha de cada usuário (não fazem
  // parte da configuração geral) — exigidos para executar quando o cálculo
  // automático correspondente está ligado na configuração salva.
  const erroEscolhas = (() => {
    if (!simObj) return null
    if (escolhas.demanda_modo === 'calculada' && (!escolhas.id_cd || !escolhas.id_cc))
      return 'Demanda calculada: escolha os cenários de crescimento populacional e de consumo em Parâmetros da simulação → Demandas e perdas.'
    if (escolhas.demanda_modo === 'importada' && !arquivoPorId(escolhas.id_arq_demanda))
      return 'Demanda importada: escolha o arquivo de demanda em Parâmetros da simulação → Demandas e perdas.'
    if (escolhas.perdas_modo === 'calculada' && !escolhas.perdas_inicio)
      return 'Perdas calculadas: informe o início da redução (AAAA/MM) em Parâmetros da simulação → Demandas e perdas.'
    if (escolhas.perdas_modo === 'calculada' && metaPerdas() === null)
      return escolhas.perdas_meta_origem === 'valor'
        ? 'Perdas calculadas: digite a meta de perdas (%) em Parâmetros da simulação → Demandas e perdas.'
        : 'Perdas calculadas: escolha o cenário de meta de perdas em Parâmetros da simulação → Demandas e perdas.'
    if (escolhas.perdas_inicio && escolhas.perdas_fim && mesesEntre(escolhas.perdas_inicio, escolhas.perdas_fim) <= 0)
      return 'Perdas: o mês final da redução deve ser posterior ao início.'
    if ((Number(escolhas.capex_perdas_global) || 0) > 0 && !escolhas.perdas_inicio)
      return 'CAPEX de perdas: informe o início da redução (AAAA/MM) — o valor é distribuído entre o início e o fim da redução.'
    if (escolhas.perdas_modo === 'importada' && !arquivoPorId(escolhas.id_arq_perdas))
      return 'Perdas importadas: escolha o arquivo de perdas em Parâmetros da simulação → Demandas e perdas.'
    return null
  })()

  // ── Gravação de simulações ─────────────────────────────────────────────────
  // Assinatura do que define uma execução: modelos marcados, escolhas do
  // usuário, período e parâmetros gerais. Se mudar depois de executar, a
  // execução fica desatualizada e não pode ser gravada.
  const assinaturaAtual = JSON.stringify({
    sel: selecoes
      .filter((s) => s.selecionado)
      .map((s) => s.id)
      .sort(),
    escolhas,
    anos: [filters.ano_inicio ?? '', filters.ano_fim ?? ''],
    gerais: PARAMETROS_GERAIS.map((p) => simObj?.[p.campo] ?? null),
  })
  const execucaoAtual = !!ultimaExecucao && ultimaExecucao.assinatura === assinaturaAtual && data.length > 0
  const podeGravar = execucaoAtual && !ultimaExecucao?.gravadaComo
  const motivoNaoGravar = !ultimaExecucao
    ? 'Execute a simulação para poder gravá-la.'
    : !execucaoAtual
      ? 'A seleção de modelos, os cenários, o período ou os parâmetros mudaram desde a execução. Execute novamente para gravar.'
      : ''

  const avisosSimulacoes = useMemo(() => {
    const r: Record<number, string[]> = {}
    simulacoes.forEach((s) => {
      const a: string[] = []
      const mods = s.simulacao_modelos || []
      const excluidos = mods.filter((m) => m.id_mod === null)
      if (excluidos.length > 0)
        a.push(
          `Modelo(s) excluído(s) depois da gravação: ${excluidos
            .map((m) => `${m.nome_fonte || 'fonte'} (modelo nº ${m.id_mod_original})`)
            .join(', ')}. A simulação não pode mais ser carregada por completo.`,
        )
      const reimportados = mods.filter((m) => {
        const imp = m.id_mod !== null ? importacaoModelos[m.id_mod] : null
        return !!imp && !!s.gravado_em && new Date(imp) > new Date(s.gravado_em)
      })
      if (reimportados.length > 0)
        a.push(
          `Modelo(s) reimportado(s) depois da gravação: ${reimportados
            .map((m) => `${m.nome_fonte || 'fonte'} (modelo nº ${m.id_mod})`)
            .join(', ')}. Executar de novo pode dar resultados diferentes dos gravados.`,
        )
      if (simObj) {
        const g: any = s.parametros?.globais || {}
        const norm = (v: any) => (v === null || v === undefined ? '' : String(v))
        // A taxa de desconto não entra no aviso: nas comparações o VPL é
        // recalculado com uma taxa única para todas as simulações.
        const mudou = PARAMETROS_GERAIS.filter(
          (p) => p.campo !== 'taxa_desconto' && norm(g[p.campo]) !== norm(simObj[p.campo]),
        ).map((p) => p.nome)
        if (mudou.length > 0)
          a.push(
            `Parâmetros gerais alterados desde a gravação: ${mudou.join(', ')}. Executar de novo dará resultados diferentes dos gravados.`,
          )
      }
      r[s.id_simulacao] = a
    })
    return r
  }, [simulacoes, importacaoModelos, simObj])

  const simulacoesComparar = simulacoes
    .filter((s) => s.comparar)
    .sort((a, b) => (a.gravado_em || '').localeCompare(b.gravado_em || ''))

  const gravarSimulacao = async ({
    titulo,
    descricao,
    substituirId,
  }: {
    titulo: string
    descricao: string
    substituirId: number | null
  }) => {
    const ue = ultimaExecucao
    if (!ue || !execucaoAtual) {
      toast.error(motivoNaoGravar || 'Execute a simulação antes de gravar.')
      return false
    }
    const { data: id, error } = await supabase.rpc('gravar_simulacao', {
      p_id_simulacao: substituirId,
      p_titulo: titulo.trim(),
      p_descricao: descricao.trim() || null,
      p_parametros: ue.parametros,
      p_serie: ue.serie,
      p_modelos: ue.modelos,
      p_resultados: ue.resultados,
    })
    if (error) {
      toast.error(`Erro ao gravar a simulação: ${error.message}`)
      return false
    }
    setUltimaExecucao({ ...ue, gravadaComo: titulo.trim() })
    setCarregada({
      id_simulacao: Number(id),
      titulo: titulo.trim(),
      descricao: descricao.trim() || null,
      gravado_em: new Date().toISOString(),
    })
    await fetchSimulacoes()
    toast.success(substituirId ? 'Simulação substituída' : 'Simulação gravada')
    return true
  }

  const carregarSimulacao = async (s: SimulacaoGravada) => {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return toast.error('Usuário não autenticado')
    // Marca na lista do usuário as combinações (fonte + cenários + estratégias)
    // dos modelos da simulação; as que não estiverem na lista são adicionadas.
    const lista: any[] = [...selecoes]
    const alvo: string[] = []
    let adicionadas = 0
    for (const m of s.simulacao_modelos || []) {
      if (m.id_fonte == null) continue
      const existente = lista.find(
        (x) =>
          x.id_fonte === m.id_fonte &&
          conjunto(x.cenarios) === conjunto(m.cenarios) &&
          conjunto(x.estrategias) === conjunto(m.estrategias),
      )
      if (existente) {
        if (!alvo.includes(existente.id)) alvo.push(existente.id)
        continue
      }
      const { data: nova, error } = await supabase
        .from('selecao_cenarios')
        .insert({
          id_fonte: m.id_fonte,
          cenarios: m.cenarios,
          estrategias: m.estrategias,
          selecionado: true,
          id_usuario: user.id,
        })
        .select('id')
        .single()
      if (error || !nova) {
        toast.error(`Não foi possível adicionar a combinação de ${m.nome_fonte || 'uma fonte'}: ${error?.message}`)
        continue
      }
      lista.push({ id: nova.id, id_fonte: m.id_fonte, cenarios: m.cenarios, estrategias: m.estrategias, selecionado: true })
      alvo.push(nova.id)
      adicionadas++
    }
    const desmarcar = lista.filter((x) => x.selecionado && !alvo.includes(x.id)).map((x) => x.id)
    const marcar = alvo.filter((id) => !lista.find((x) => x.id === id)?.selecionado)
    if (desmarcar.length > 0) await supabase.from('selecao_cenarios').update({ selecionado: false }).in('id', desmarcar)
    if (marcar.length > 0) await supabase.from('selecao_cenarios').update({ selecionado: true }).in('id', marcar)

    const c: any = s.parametros?.cenarios || {}
    const existe = (id: any) => (id != null && arquivosSistema.some((a) => a.id === id) ? id : null)
    // A ordem de montagem é preferência do usuário: não vem da simulação gravada
    setEscolhas((prev) => ({
      ordem_montagem: prev.ordem_montagem,
      id_cd: c.id_cd ?? null,
      id_cc: c.id_cc ?? null,
      id_cp: c.id_cp ?? null,
      // Sem o modo gravado (antes dos arquivos do sistema), vale "calculada":
      // a demanda importada por modelo deixou de existir.
      demanda_modo: c.demanda_modo === 'importada' && existe(c.id_arq_demanda) ? 'importada' : 'calculada',
      id_arq_demanda: existe(c.id_arq_demanda),
      perdas_modo: c.perdas_modo === 'importada' && existe(c.id_arq_perdas) ? 'importada' : 'calculada',
      id_arq_perdas: existe(c.id_arq_perdas),
      id_arq_opex: existe(c.id_arq_opex),
      id_arq_capex: existe(c.id_arq_capex),
      perdas_inicio: normalizarMes(c.perdas_inicio) ?? normalizarMes(s.parametros?.globais?.inicio_perdas) ?? prev.perdas_inicio,
      perdas_fim: normalizarMes(c.perdas_fim),
      perdas_meta_origem: c.perdas_meta_origem === 'valor' ? 'valor' : 'cenario',
      perdas_meta_valor: c.perdas_meta_origem === 'valor' ? (c.perdas_meta ?? null) : prev.perdas_meta_valor,
      capex_perdas_global: c.capex_perdas_global ?? null,
    }))
    const per: any = s.parametros?.periodo || {}
    setFilters((f: any) => ({ ...f, ano_inicio: per.ano_inicio ?? undefined, ano_fim: per.ano_fim ?? undefined }))
    setCarregada({ id_simulacao: s.id_simulacao, titulo: s.titulo, descricao: s.descricao, gravado_em: s.gravado_em })
    await fetchSelecoes()
    toast.success(
      `Simulação "${s.titulo}" carregada${
        adicionadas > 0 ? ` — ${adicionadas} combinação(ões) adicionada(s) à sua lista de modelos` : ''
      }.`,
    )
    if ((avisosSimulacoes[s.id_simulacao] || []).length > 0)
      toast.warning('Esta simulação tem avisos — veja o quadro Gravação de simulações.', { duration: 6000 })
  }

  const toggleComparar = async (s: SimulacaoGravada, v: boolean) => {
    setSimulacoes((p) => p.map((x) => (x.id_simulacao === s.id_simulacao ? { ...x, comparar: v } : x)))
    const { error } = await supabase.from('simulacoes').update({ comparar: v }).eq('id_simulacao', s.id_simulacao)
    if (error) {
      toast.error(`Erro ao atualizar: ${error.message}`)
      fetchSimulacoes()
    }
  }

  const editarSimulacao = async (id: number, titulo: string, descricao: string) => {
    if (!titulo.trim()) {
      toast.error('O título é obrigatório.')
      return false
    }
    const upd = { titulo: titulo.trim(), descricao: descricao.trim() || null }
    const { data: ok, error } = await supabase.from('simulacoes').update(upd).eq('id_simulacao', id).select('id_simulacao')
    if (error || !ok || ok.length === 0) {
      toast.error(`Erro ao salvar: ${error?.message || 'sem permissão'}`)
      return false
    }
    setSimulacoes((p) => p.map((x) => (x.id_simulacao === id ? { ...x, ...upd } : x)))
    if (carregada?.id_simulacao === id) setCarregada({ ...carregada, ...upd })
    toast.success('Simulação atualizada')
    return true
  }

  const excluirSimulacao = async (s: SimulacaoGravada) => {
    if (!window.confirm(`Excluir a simulação "${s.titulo}"? Os resultados gravados serão perdidos.`)) return
    const { data: ok, error } = await supabase
      .from('simulacoes')
      .delete()
      .eq('id_simulacao', s.id_simulacao)
      .select('id_simulacao')
    if (error || !ok || ok.length === 0) return toast.error(`Erro ao excluir: ${error?.message || 'sem permissão'}`)
    setSimulacoes((p) => p.filter((x) => x.id_simulacao !== s.id_simulacao))
    if (carregada?.id_simulacao === s.id_simulacao) setCarregada(null)
    toast.success('Simulação excluída')
  }

  return (
    <div className="p-6 space-y-6 max-w-[1400px] mx-auto">
      <div>
        <h1 className="text-3xl font-bold text-primary mb-2">
          Sistema de Suporte à Decisão para Abastecimento de Água
        </h1>
        <p className="text-muted-foreground">
          Esse sistema permite avaliar estratégias de abastecimento de água a partir de diversas fontes de água, intervenções e cenários de disponibilidade e demanda hídrica.
        </p>
        <FluxoSimulacao
          exemplos={exemplosFluxo}
          ordem={ordemMontagem}
          ordemPadrao={ordemPadrao}
          escolhaPropria={escolhas.ordem_montagem !== null}
          onOrdem={escolherOrdem}
          onDefinirPadrao={definirOrdemPadrao}
        />
      </div>

      {/* ════════════════════════════════════════════════════════════════════
          ACCORDION: Configurações
      ════════════════════════════════════════════════════════════════════ */}
      <Accordion type="multiple" defaultValue={['configuracoes']} className="space-y-4">
        <AccordionItem value="configuracoes" className="border rounded-xl bg-white shadow-sm">
          <AccordionTrigger className="px-5 py-4 hover:no-underline">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-primary text-base">Configurações</span>
            </div>
          </AccordionTrigger>
          <AccordionContent className="px-5 pb-5">
            <Tabs defaultValue="fontes" className="w-full">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="fontes">Seleção da Simulação</TabsTrigger>
                <TabsTrigger value="parametros">Parâmetros da simulação</TabsTrigger>
                <TabsTrigger value="periodo">Período</TabsTrigger>
                <TabsTrigger value="mapa">Mapa</TabsTrigger>
              </TabsList>

              {/* ── TAB: Seleção da Simulação ── */}
              <TabsContent value="fontes" className="space-y-4 pt-4">
                <p className="text-xs text-muted-foreground -mt-1 mb-2">
                  {TEXTO_SELECAO_SIMULACAO}
                </p>
                <div className="space-y-4 border border-slate-200 rounded-lg p-4 bg-slate-50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Adicionar nova fonte à simulação
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      Montagem: <strong>{estrategiasPrimeiro ? 'Estratégias → Cenários' : 'Cenários → Estratégias'}</strong>
                      {' · '}
                      <button
                        type="button"
                        className="text-primary underline-offset-2 hover:underline"
                        onClick={() =>
                          document.getElementById('pergunta-gestor')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        }
                      >
                        mudar
                      </button>
                    </span>
                  </div>
                  <div className="max-w-xs space-y-1">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Fonte de Água
                    </label>
                    <Select value={idFonte} onValueChange={handleFonteChange}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione a fonte..." />
                      </SelectTrigger>
                      <SelectContent>
                        {refData.fontes.map((f: any) => (
                          <SelectItem key={f.id_fonte} value={f.id_fonte.toString()}>
                            {f.nome_fonte}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {idFonte && (
                    <div className="border rounded-lg bg-white p-3 space-y-2">
                      <h4 className="text-xs font-semibold text-slate-700">
                        Combinações com dados disponíveis para esta fonte
                      </h4>
                      {carregandoModelosFonte ? (
                        <p className="text-xs text-muted-foreground">Carregando…</p>
                      ) : combinacoesDisponiveis.length === 0 ? (
                        <p className="text-xs text-red-600">Nenhum modelo com dados importados para esta fonte.</p>
                      ) : (
                        <>
                          <p className="text-[11px] text-muted-foreground">
                            Clique numa linha para preencher a combinação de uma vez, ou monte abaixo item por item.
                          </p>
                          {(() => {
                            const foraDaLista = combinacoesDisponiveis.filter(
                              (m) => !combinacaoNaMinhaLista(m.cenario, m.estrategia),
                            )
                            const naLista = combinacoesDisponiveis.filter((m) =>
                              combinacaoNaMinhaLista(m.cenario, m.estrategia),
                            )
                            const chips = (lista: string[], cor: string) => (
                              <div className="flex flex-wrap gap-1">
                                {lista.map((t) => (
                                  <span key={t} className={`rounded border px-1.5 py-0.5 text-[11px] ${cor}`}>
                                    {t}
                                  </span>
                                ))}
                              </div>
                            )
                            const tabela = (grupo: typeof combinacoesDisponiveis, vazio: string) =>
                              grupo.length === 0 ? (
                                <p className="px-1 py-2 text-xs text-muted-foreground">{vazio}</p>
                              ) : (
                                <div className="overflow-hidden rounded-md border">
                                  <table className="w-full text-xs">
                                    <thead className="bg-slate-100">
                                      <tr>
                                        <th
                                          className="px-3 py-2 text-left font-semibold text-slate-600 w-14"
                                          title="Identificador do modelo cadastrado (Construção de modelos para simulação)"
                                        >
                                          ID
                                        </th>
                                        {(() => {
                                          const cen = (
                                            <th key="c" className="px-3 py-2 text-left font-semibold text-slate-600">Cenários</th>
                                          )
                                          const est = (
                                            <th key="e" className="px-3 py-2 text-left font-semibold text-slate-600">
                                              Estratégias
                                            </th>
                                          )
                                          return estrategiasPrimeiro ? [est, cen] : [cen, est]
                                        })()}
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                      {grupo.map((m) => {
                                        const ativa =
                                          conjunto(m.cenario) === conjunto(draftCenarios) &&
                                          conjunto(m.estrategia) === conjunto(draftEstrategias)
                                        return (
                                          <tr
                                            key={m.id_mod}
                                            onClick={() => {
                                              setDraftCenarios([...m.cenario])
                                              setDraftEstrategias([...m.estrategia])
                                              setIdTc('')
                                              setIdC('')
                                              setIdAcao('')
                                            }}
                                            title="Preencher esta combinação"
                                            className={`cursor-pointer align-top hover:bg-slate-50 ${
                                              ativa ? 'bg-primary/5 outline outline-1 outline-primary' : ''
                                            }`}
                                          >
                                            <td className="px-3 py-2 font-mono text-slate-500 whitespace-nowrap">
                                              {modelosComDados
                                                .filter(
                                                  (x) =>
                                                    conjunto(x.cenario) === conjunto(m.cenario) &&
                                                    conjunto(x.estrategia) === conjunto(m.estrategia),
                                                )
                                                .map((x) => x.id_mod)
                                                .sort((a, b) => a - b)
                                                .join(', ')}
                                            </td>
                                            {(() => {
                                              const cen = (
                                                <td key="c" className="px-3 py-2">
                                                  {chips(m.cenario, 'bg-blue-50 border-blue-200 text-blue-700')}
                                                </td>
                                              )
                                              const est = (
                                                <td key="e" className="px-3 py-2">
                                                  {chips(m.estrategia, 'bg-emerald-50 border-emerald-200 text-emerald-700')}
                                                </td>
                                              )
                                              return estrategiasPrimeiro ? [est, cen] : [cen, est]
                                            })()}
                                          </tr>
                                        )
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )
                            return (
                              // key: ao trocar de fonte, volta ao estado inicial (1º aberto, 2º fechado)
                              <Accordion key={idFonte} type="multiple" defaultValue={['fora-da-lista']} className="w-full">
                                <AccordionItem value="fora-da-lista">
                                  <AccordionTrigger className="py-2 text-xs font-semibold hover:no-underline">
                                    Ainda não estão na sua lista ({foraDaLista.length})
                                  </AccordionTrigger>
                                  <AccordionContent>
                                    {tabela(foraDaLista, 'Todas as combinações com dados já estão na sua lista.')}
                                  </AccordionContent>
                                </AccordionItem>
                                <AccordionItem value="na-lista" className="border-b-0">
                                  <AccordionTrigger className="py-2 text-xs font-semibold hover:no-underline">
                                    Já estão na sua lista ({naLista.length})
                                  </AccordionTrigger>
                                  <AccordionContent>
                                    {tabela(naLista, 'Nenhuma destas combinações está na sua lista.')}
                                  </AccordionContent>
                                </AccordionItem>
                              </Accordion>
                            )
                          })()}
                        </>
                      )}
                      {!carregandoModelosFonte && modelosFonte.length > modelosComDados.length && (
                        <p className="text-[11px] text-muted-foreground">
                          {modelosFonte.length - modelosComDados.length} modelo(s) desta fonte cadastrado(s) sem dados
                          importados.
                        </p>
                      )}
                    </div>
                  )}

                  {idFonte && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className={`border p-4 rounded-lg bg-white space-y-3 ${estrategiasPrimeiro ? 'order-2' : 'order-1'}`}>
                        <h4 className="font-semibold text-sm">Cenários</h4>
                        <Select value={idTc} onValueChange={setIdTc}>
                          <SelectTrigger>
                            <SelectValue placeholder="Tipo de cenário..." />
                          </SelectTrigger>
                          <SelectContent>
                            {filteredTipos.map((t: any) => (
                              <SelectItem key={t.id_tc} value={t.id_tc.toString()} disabled={!tipoDisponivel(t)}>
                                {t.descricao}
                                {!tipoDisponivel(t) ? ' (sem dados)' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select value={idC} onValueChange={setIdC}>
                          <SelectTrigger>
                            <SelectValue placeholder="Cenário..." />
                          </SelectTrigger>
                          <SelectContent>
                            {filteredCenarios.map((c: any) => (
                              <SelectItem
                                key={c.id_cenarios}
                                value={c.id_cenarios.toString()}
                                disabled={!cenarioDisponivel(c)}
                              >
                                {c.cenarios}
                                {!cenarioDisponivel(c) ? ' (sem dados)' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {idC &&
                          (() => {
                            const cenarioSelecionado = refData.cenariosBd.find(
                              (x: any) => x.id_cenarios.toString() === idC,
                            )
                            return cenarioSelecionado?.obs_cenario ? (
                              <p className="text-xs text-muted-foreground bg-slate-50 border rounded-md p-2">
                                {cenarioSelecionado.obs_cenario}
                              </p>
                            ) : null
                          })()}
                        <Button
                          className="w-full"
                          size="sm"
                          disabled={!idTc || !idC}
                          onClick={() => {
                            const t = refData.tiposCenario.find(
                              (x: any) => x.id_tc.toString() === idTc,
                            )
                            const c = refData.cenariosBd.find(
                              (x: any) => x.id_cenarios.toString() === idC,
                            )
                            if (t && c) {
                              const label = `${t.descricao}: ${c.cenarios}`
                              if (draftCenarios.includes(label))
                                return toast.error('Este cenário já foi adicionado.')
                              setDraftCenarios((p) => [...p, label])
                              setIdTc('')
                              setIdC('')
                            }
                          }}
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Adicionar Cenário
                        </Button>
                        <ul className="space-y-1.5">
                          {draftCenarios.map((c, i) => (
                            <li
                              key={i}
                              className="flex justify-between items-center bg-slate-50 px-3 py-1.5 rounded border text-xs"
                            >
                              <span>{c}</span>
                              <button
                                onClick={() =>
                                  setDraftCenarios((p) => p.filter((_, idx) => idx !== i))
                                }
                                className="text-destructive hover:text-red-700 ml-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className={`border p-4 rounded-lg bg-white space-y-3 ${estrategiasPrimeiro ? 'order-1' : 'order-2'}`}>
                        <h4 className="font-semibold text-sm">Estratégias</h4>
                        <Select value={idAcao} onValueChange={setIdAcao}>
                          <SelectTrigger>
                            <SelectValue placeholder="Escolha a ação..." />
                          </SelectTrigger>
                          <SelectContent>
                            {filteredAcoes.map((a: any) => (
                              <SelectItem key={a.id_acao} value={a.id_acao.toString()} disabled={!acaoDisponivel(a)}>
                                {a.descricao}
                                {!acaoDisponivel(a) ? ' (sem dados)' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {idAcao &&
                          (() => {
                            const acaoSelecionada = refData.acoesBd.find(
                              (x: any) => x.id_acao.toString() === idAcao,
                            )
                            return acaoSelecionada?.obs ? (
                              <p className="text-xs text-muted-foreground bg-slate-50 border rounded-md p-2">
                                {acaoSelecionada.obs}
                              </p>
                            ) : null
                          })()}
                        <Button
                          className="w-full"
                          size="sm"
                          disabled={!idAcao}
                          onClick={() => {
                            const a = refData.acoesBd.find(
                              (x: any) => x.id_acao.toString() === idAcao,
                            )
                            if (a) {
                              if (draftEstrategias.includes(a.descricao))
                                return toast.error('Esta ação já foi adicionada.')
                              setDraftEstrategias((p) => [...p, a.descricao])
                              setIdAcao('')
                            }
                          }}
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" /> Adicionar Ação
                        </Button>
                        <ul className="space-y-1.5">
                          {draftEstrategias.map((e, i) => (
                            <li
                              key={i}
                              className="flex justify-between items-center bg-slate-50 px-3 py-1.5 rounded border text-xs"
                            >
                              <span>{e}</span>
                              <button
                                onClick={() =>
                                  setDraftEstrategias((p) => p.filter((_, idx) => idx !== i))
                                }
                                className="text-destructive hover:text-red-700 ml-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  {guiaAtiva && (draftCenarios.length > 0 || draftEstrategias.length > 0) && (
                    <p
                      className={`text-xs font-medium ${
                        combinacaoCompleta
                          ? 'text-emerald-700'
                          : modelosCompativeis.length > 0
                            ? 'text-amber-700'
                            : 'text-red-600'
                      }`}
                    >
                      {combinacaoCompleta
                        ? 'Combinação completa — há dados importados para ela.'
                        : modelosCompativeis.length > 0
                          ? `Combinação incompleta — ${modelosCompativeis.length} combinação(ões) com dados contém(êm) estas escolhas. Continue escolhendo cenários e estratégias, ou use a lista de combinações acima.`
                          : 'Nenhuma combinação com dados contém estas escolhas. Remova algum item ou use a lista de combinações acima.'}
                    </p>
                  )}
                  <div className="flex justify-end pt-2">
                    <Button
                      onClick={handleConfirmarFonte}
                      disabled={
                        !idFonte ||
                        draftCenarios.length === 0 ||
                        draftEstrategias.length === 0 ||
                        verificandoFonte
                      }
                      className="gap-2"
                    >
                      <Plus className="w-4 h-4" />
                      {verificandoFonte ? 'Verificando dados...' : 'Adicionar Fonte à Simulação'}
                    </Button>
                  </div>
                </div>
                {selecaoLoading && (
                  <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                    <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                    </svg>
                    Carregando configurações…
                  </div>
                )}

                {!selecaoLoading && (
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Modelos para simulação
                    </h4>
                    <div className="inline-flex rounded-md border bg-white p-0.5 text-xs">
                      {(['meus', 'todos'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVerModelos(v)}
                          className={`rounded px-3 py-1 ${
                            verModelos === v ? 'bg-primary text-primary-foreground' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {v === 'meus' ? 'Meus modelos' : 'Todos os modelos'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {!selecaoLoading && verModelos === 'todos' && (
                  <p className="text-xs text-muted-foreground -mt-2">
                    Mostra as combinações criadas por todos os usuários. Ao marcar uma combinação que não está na sua
                    lista, ela é copiada para a sua lista — a seleção de cada usuário continua independente. Só é
                    possível remover as combinações da sua própria lista.
                  </p>
                )}

                {!selecaoLoading && linhasModelos.length === 0 && (
                  <div className="text-center py-8 border border-dashed rounded-lg">
                    <p className="text-sm text-muted-foreground font-medium">
                      {verModelos === 'meus' ? 'Nenhuma configuração salva ainda.' : 'Nenhuma combinação cadastrada.'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Use o quadro acima para adicionar fontes à simulação
                      {verModelos === 'meus' ? ', ou veja "Todos os modelos" para usar combinações de outros usuários.' : '.'}
                    </p>
                  </div>
                )}

                {!selecaoLoading && linhasModelos.length > 0 && (
                  <div className="border rounded-lg overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-100 sticky top-0 z-10">
                          <tr>
                            <th className="px-3 py-2.5 text-center font-semibold text-slate-600 w-10">
                              {verModelos === 'meus' && (
                              <Checkbox
                                checked={
                                  selecoes.length > 0 && selecoes.every((s) => s.selecionado)
                                }
                                onCheckedChange={(v) => {
                                  if (v) {
                                    const fontesUsadas = new Set<number>()
                                    let puladas = 0
                                    selecoes.forEach((s) => {
                                      if (fontesUsadas.has(s.id_fonte)) {
                                        if (!s.selecionado) puladas += 1
                                        return
                                      }
                                      fontesUsadas.add(s.id_fonte)
                                      if (!s.selecionado) handleToggleSelecao(s.id, true)
                                    })
                                    if (puladas > 0) {
                                      toast.error(
                                        `${puladas} configuração(ões) não foram marcadas porque já existe uma seleção ativa para a mesma fonte.`,
                                      )
                                    }
                                  } else {
                                    selecoes.forEach((s) => {
                                      if (s.selecionado) handleToggleSelecao(s.id, false)
                                    })
                                  }
                                }}
                                title="Marcar / desmarcar todos"
                              />
                              )}
                            </th>
                            <th
                              className="px-3 py-2.5 text-center font-semibold text-slate-600 whitespace-nowrap"
                              title="Identificador do modelo cadastrado (Construção de modelos para simulação)"
                            >
                              ID
                            </th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600 whitespace-nowrap">
                              Data
                            </th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600 whitespace-nowrap">
                              Fonte
                            </th>
                            {(() => {
                              const cen = (
                                <th key="c" className="px-3 py-2.5 text-left font-semibold text-slate-600">
                                  Cenários
                                </th>
                              )
                              const est = (
                                <th key="e" className="px-3 py-2.5 text-left font-semibold text-slate-600">
                                  Estratégias
                                </th>
                              )
                              return estrategiasPrimeiro ? [est, cen] : [cen, est]
                            })()}
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600 whitespace-nowrap">
                              Criado por
                            </th>
                            <th className="px-3 py-2.5 w-10" />
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {linhasModelos.map((l) => (
                            <tr
                              key={l.chave}
                              className={`hover:bg-slate-50 transition-colors ${l.minha?.selecionado ? 'bg-blue-50/40' : ''}`}
                            >
                              <td className="px-3 py-2.5 text-center">
                                <Checkbox
                                  checked={!!l.minha?.selecionado}
                                  onCheckedChange={(v) =>
                                    l.minha ? handleToggleSelecao(l.minha.id, !!v) : v && usarCombinacao(l)
                                  }
                                  title={
                                    l.minha
                                      ? 'Marcar para a simulação'
                                      : 'Copiar para a sua lista e marcar para a simulação'
                                  }
                                />
                              </td>
                              <td className="px-3 py-2.5 text-center font-mono text-slate-500 whitespace-nowrap">
                                {(() => {
                                  const ids = idsModelos(l.id_fonte, l.cenarios, l.estrategias)
                                  return ids.length > 0 ? (
                                    ids.join(', ')
                                  ) : (
                                    <span className="text-slate-300" title="Nenhum modelo cadastrado com esta combinação">
                                      —
                                    </span>
                                  )
                                })()}
                              </td>
                              <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                                {l.criado_at
                                  ? new Date(l.criado_at).toLocaleString('pt-BR', {
                                      day: '2-digit',
                                      month: '2-digit',
                                      year: '2-digit',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })
                                  : '-'}
                              </td>
                              <td className="px-3 py-2.5 font-medium text-slate-700 whitespace-nowrap">
                                {l.nome_fonte}
                              </td>
                              {(() => {
                                const cen = (
                              <td key="c" className="px-3 py-2.5 text-slate-600 max-w-[260px]">
                                {l.cenarios.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {l.cenarios.map((t: string) => (
                                      <span
                                        key={t}
                                        className="inline-block bg-blue-50 border border-blue-200 text-blue-700 rounded px-1.5 py-0.5 text-[11px]"
                                      >
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                                )
                                const est = (
                              <td key="e" className="px-3 py-2.5 text-slate-600 max-w-[260px]">
                                {l.estrategias.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {l.estrategias.map((t: string) => (
                                      <span
                                        key={t}
                                        className="inline-block bg-emerald-50 border border-emerald-200 text-emerald-700 rounded px-1.5 py-0.5 text-[11px]"
                                      >
                                        {t}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                                )
                                return estrategiasPrimeiro ? [est, cen] : [cen, est]
                              })()}
                              <td className="px-3 py-2.5 text-slate-600">
                                {l.criadores
                                  .map((id) => (id === usuarioAtualId ? 'você' : nomesUsuarios[id] || 'usuário'))
                                  .join(', ')}
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                {l.minha && (
                                  <button
                                    onClick={() => handleDeleteSelecao(l.minha!.id)}
                                    className="text-destructive hover:text-red-700 transition-colors"
                                    title="Remover da sua lista"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <QuadroSimulacoes
                  simulacoes={simulacoes}
                  carregando={simulacoesLoading}
                  carregada={carregada}
                  avisos={avisosSimulacoes}
                  onCarregar={carregarSimulacao}
                  onToggleComparar={toggleComparar}
                  onEditar={editarSimulacao}
                  onExcluir={excluirSimulacao}
                  podeGravar={podeGravar}
                  motivoNaoGravar={motivoNaoGravar}
                  gravadaComo={execucaoAtual ? ultimaExecucao?.gravadaComo ?? null : null}
                  onAbrirGravar={() => setGravarAberto(true)}
                />
              </TabsContent>

              {/* ── TAB: Parâmetros da simulação ── */}
              <TabsContent value="parametros" className="space-y-4 pt-4">
                <p className="text-xs text-muted-foreground -mt-1 mb-2">
                  Os campos marcados como <SeloGeral /> valem para todos os usuários e só passam a valer depois de
                  "Salvar Configuração". Os marcados como <SeloSua /> valem só para você e são gravados
                  automaticamente.
                </p>
                {simEdit && (
                  <Tabs defaultValue="demandas_perdas" className="w-full">
                    <TabsList className="flex-wrap h-auto">
                      {(
                        [
                          ['demandas_perdas', 'Demandas e perdas', ['pop_inicial', 'perc_inicial_perdas']],
                          ['custos', 'CAPEX e OPEX', ['taxa_desconto']],
                          ['seguranca', 'Segurança hídrica', ['limiar_alerta', 'limiar_crise', 'limiar_colapso']],
                        ] as [string, string, string[]][]
                      ).map(([v, rotulo, campos]) => {
                        const norm = (x: any) => (x === null || x === undefined ? '' : String(x))
                        const alterada = !!simObj && campos.some((c) => norm(simEdit[c]) !== norm(simObj[c]))
                        return (
                          <TabsTrigger key={v} value={v} className="gap-1.5">
                            {rotulo}
                            {alterada && (
                              <span
                                className="inline-block h-2 w-2 rounded-full bg-amber-500"
                                title="Alterações não salvas nesta aba"
                              />
                            )}
                          </TabsTrigger>
                        )
                      })}
                    </TabsList>

                    {/* ── Demandas e perdas ── */}
                    <TabsContent value="demandas_perdas" className="pt-4">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Demanda */}
                        <div className="rounded-lg border p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-primary">Demanda</h3>
                            <SeloSua />
                          </div>
                          <EscolhaModo
                            nome="demanda_modo"
                            valor={escolhas.demanda_modo}
                            rotulos={['Demanda calculada', 'Demanda importada']}
                            importadaDisponivel={arquivosDoTipo('demanda').length > 0}
                            semArquivo="Nenhum arquivo de demanda importado — cadastre em Configurações → Dados do sistema para simulação."
                            onChange={(m) => setEscolhas((p) => ({ ...p, demanda_modo: m }))}
                          />
                          {escolhas.demanda_modo === 'calculada' ? (
                            <div className="space-y-3 pt-3 border-t">
                              <p className="text-xs text-muted-foreground">{TEXTO_DEMANDA_AUTOMATICA}</p>
                              <SimField
                                label="População Inicial (hab.)"
                                field="pop_inicial"
                                type="number"
                                ajuda={AJUDA_POP_INICIAL}
                                selo={<SeloGeral />}
                                simEdit={simEdit}
                                setSimEdit={setSimEdit}
                              />
                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                                  Cenário de crescimento populacional (% a.a.) <SeloSua />
                                </label>
                                <NativeSelect
                                  className="w-full"
                                  options={cenario_demanda.map((o: any) => ({
                                    value: o.id_cd,
                                    label: o.nome_cenario_demanda?.trim()
                                      ? `${o.nome_cenario_demanda} (${fmtNum(o.percentual)} % a.a.)`
                                      : rotuloCenario('demanda', o),
                                  }))}
                                  value={escolhas.id_cd ?? ''}
                                  onChange={(v: any) =>
                                    setEscolhas((prev) => ({ ...prev, id_cd: v === '' || v === null ? null : parseInt(v) }))
                                  }
                                  placeholder="Cenário Demanda"
                                />
                                <DescricaoCenario
                                  item={cenario_demanda.find((o: any) => String(o.id_cd) === String(escolhas.id_cd))}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                                  Cenário de consumo per capita (L/hab./dia) <SeloSua />
                                </label>
                                <NativeSelect
                                  className="w-full"
                                  options={cenario_consumo.map((o: any) => ({
                                    value: o.id_cc,
                                    label: o.nome_cenario_consumo?.trim()
                                      ? `${o.nome_cenario_consumo} (${fmtNum(o.vol_hab)} L/hab./dia)`
                                      : rotuloCenario('consumo', o),
                                  }))}
                                  value={escolhas.id_cc ?? ''}
                                  onChange={(v: any) =>
                                    setEscolhas((prev) => ({ ...prev, id_cc: v === '' || v === null ? null : parseInt(v) }))
                                  }
                                  placeholder="Cenário Consumo"
                                />
                                <DescricaoCenario
                                  item={cenario_consumo.find((o: any) => String(o.id_cc) === String(escolhas.id_cc))}
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <EscolhaArquivo
                                rotulo="Arquivo de demanda"
                                arquivos={arquivosDoTipo('demanda')}
                                valor={escolhas.id_arq_demanda}
                                anoInicio={filters.ano_inicio}
                                anoFim={filters.ano_fim}
                                onChange={(id) => setEscolhas((p) => ({ ...p, id_arq_demanda: id }))}
                              />
                              {(() => {
                                const arq = arquivoPorId(escolhas.id_arq_demanda)
                                if (!arq) return null
                                return arq.coluna_pop ? (
                                  <p className="text-[11px] text-emerald-700">
                                    Com população (coluna "{arq.coluna_pop}"): aba População, consumo per capita,
                                    população não atendida e custo por habitante disponíveis.
                                  </p>
                                ) : (
                                  <p className="text-[11px] text-amber-700">
                                    Este arquivo não tem população: a aba População e os indicadores por habitante
                                    ficam sem valor. Para incluir, reimporte o arquivo em Configurações com uma coluna
                                    de população.
                                  </p>
                                )
                              })()}
                            </div>
                          )}
                        </div>

                        {/* Perdas */}
                        <div className="rounded-lg border p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold text-primary">Perdas</h3>
                            <SeloSua />
                          </div>
                          <EscolhaModo
                            nome="perdas_modo"
                            valor={escolhas.perdas_modo}
                            rotulos={['Perdas calculadas', 'Perdas importadas']}
                            importadaDisponivel={arquivosDoTipo('perdas').length > 0}
                            semArquivo="Nenhum arquivo de perdas importado — cadastre em Configurações → Dados do sistema para simulação."
                            onChange={(m) => setEscolhas((p) => ({ ...p, perdas_modo: m }))}
                          />
                          {escolhas.perdas_modo === 'calculada' ? (
                            <div className="space-y-3 pt-3 border-t">
                              <p className="text-xs text-muted-foreground">{TEXTO_PERDAS_AUTOMATICAS}</p>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <SimField
                                  label="Perc. Inicial de Perdas (%)"
                                  field="perc_inicial_perdas"
                                  type="number"
                                  ajuda={AJUDA_PERC_INICIAL_PERDAS}
                                  selo={<SeloGeral />}
                                  simEdit={simEdit}
                                  setSimEdit={setSimEdit}
                                />
                                <CampoMes
                                  label="Início da redução"
                                  valor={escolhas.perdas_inicio}
                                  onChange={(v) => setEscolhas((p) => ({ ...p, perdas_inicio: v }))}
                                  ajuda={AJUDA_INICIO_PERDAS}
                                  selo={<SeloSua />}
                                />
                                <CampoMes
                                  label="Mês final da redução"
                                  valor={escolhas.perdas_fim}
                                  onChange={(v) => setEscolhas((p) => ({ ...p, perdas_fim: v }))}
                                  ajuda={AJUDA_FIM_PERDAS}
                                  selo={<SeloSua />}
                                  placeholder={filters.ano_fim ? `${filters.ano_fim}/12 (fim do período)` : 'fim do período'}
                                />
                              </div>
                              <div className="space-y-2">
                                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                                  Meta de perdas (percentual final) <SeloSua />
                                </label>
                                <div className="flex flex-wrap gap-4 text-sm">
                                  {(
                                    [
                                      ['cenario', 'Cenário do cadastro'],
                                      ['valor', 'Outro valor'],
                                    ] as const
                                  ).map(([v, r]) => (
                                    <label key={v} className="flex items-center gap-1.5 cursor-pointer">
                                      <input
                                        type="radio"
                                        name="perdas_meta_origem"
                                        checked={escolhas.perdas_meta_origem === v}
                                        onChange={() => setEscolhas((p) => ({ ...p, perdas_meta_origem: v }))}
                                      />
                                      {r}
                                    </label>
                                  ))}
                                </div>
                                {escolhas.perdas_meta_origem === 'cenario' ? (
                                  <>
                                    <NativeSelect
                                      className="w-full"
                                      options={cenario_perdas.map((o: any) => ({
                                        value: o.id_cp,
                                        label: o.nome_cenario_perdas?.trim()
                                          ? `${o.nome_cenario_perdas} (${fmtNum(o.percentual)} %)`
                                          : rotuloCenario('perdas', o),
                                      }))}
                                      value={escolhas.id_cp ?? ''}
                                      onChange={(v: any) =>
                                        setEscolhas((prev) => ({ ...prev, id_cp: v === '' || v === null ? null : parseInt(v) }))
                                      }
                                      placeholder="Cenário Perdas"
                                    />
                                    <DescricaoCenario
                                      item={cenario_perdas.find((o: any) => String(o.id_cp) === String(escolhas.id_cp))}
                                    />
                                  </>
                                ) : (
                                  <Input
                                    type="number"
                                    step="0.1"
                                    min={0}
                                    max={100}
                                    className="max-w-[200px]"
                                    placeholder="Meta (%)"
                                    value={escolhas.perdas_meta_valor ?? ''}
                                    onChange={(e) =>
                                      setEscolhas((p) => ({
                                        ...p,
                                        perdas_meta_valor: e.target.value === '' ? null : Number(e.target.value),
                                      }))
                                    }
                                  />
                                )}
                              </div>
                              {(() => {
                                // Resumo da curva de perdas
                                const ini = Number(simEdit?.perc_inicial_perdas)
                                const meta = metaPerdas()
                                const inicio = escolhas.perdas_inicio
                                const fimPeriodo = filters.ano_fim ? `${filters.ano_fim}/12` : null
                                const fim = escolhas.perdas_fim || fimPeriodo
                                if (!Number.isFinite(ini) || meta === null || !inicio || !fim) return null
                                const total = mesesEntre(inicio, fim)
                                if (total <= 0) return null
                                const passo = (meta - ini) / total
                                const alem = fimPeriodo && escolhas.perdas_fim && mesesEntre(fimPeriodo, escolhas.perdas_fim) > 0
                                const noFim = alem
                                  ? perdasNoMes(fimPeriodo!, { inicial: ini, meta, inicio, fim })
                                  : null
                                return (
                                  <p className={`text-[11px] ${alem ? 'text-amber-700' : 'text-slate-600'}`}>
                                    Perdas: {fmtNum(ini, 1)} % até {inicio} → {fmtNum(meta, 1)} % em {fim} (
                                    {passo <= 0 ? '−' : '+'}
                                    {fmtNum(Math.abs(passo), 3)} p.p. por mês, {total} meses)
                                    {alem
                                      ? `. O mês final é posterior ao período simulado: no fim do período (${fimPeriodo}) as perdas estarão em ${fmtNum(noFim, 1)} %.`
                                      : '; depois, constante na meta.'}
                                  </p>
                                )
                              })()}
                            </div>
                          ) : (
                            <div className="space-y-3 pt-3 border-t">
                              <EscolhaArquivo
                                rotulo="Arquivo de perdas"
                                arquivos={arquivosDoTipo('perdas')}
                                valor={escolhas.id_arq_perdas}
                                anoInicio={filters.ano_inicio}
                                anoFim={filters.ano_fim}
                                onChange={(id) => setEscolhas((p) => ({ ...p, id_arq_perdas: id }))}
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <CampoMes
                                  label="Início do investimento em perdas"
                                  valor={escolhas.perdas_inicio}
                                  onChange={(v) => setEscolhas((p) => ({ ...p, perdas_inicio: v }))}
                                  ajuda="AAAA/MM. Usado para distribuir o CAPEX de perdas."
                                  selo={<SeloSua />}
                                />
                                <CampoMes
                                  label="Fim do investimento em perdas"
                                  valor={escolhas.perdas_fim}
                                  onChange={(v) => setEscolhas((p) => ({ ...p, perdas_fim: v }))}
                                  ajuda="AAAA/MM. Vazio = fim do período simulado."
                                  selo={<SeloSua />}
                                  placeholder={filters.ano_fim ? `${filters.ano_fim}/12 (fim do período)` : 'fim do período'}
                                />
                              </div>
                            </div>
                          )}

                          {/* CAPEX de perdas: valor global distribuído no período da redução */}
                          <div className="space-y-1 pt-3 border-t">
                            <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                              CAPEX de perdas — valor global (R$) <SeloSua />
                            </label>
                            <CampoValorBR
                              className="max-w-[260px]"
                              placeholder="0,00 = sem CAPEX de perdas"
                              valor={escolhas.capex_perdas_global}
                              onChange={(v) => setEscolhas((p) => ({ ...p, capex_perdas_global: v }))}
                            />
                            {(() => {
                              const g = Number(escolhas.capex_perdas_global) || 0
                              if (g <= 0) return <p className="text-[11px] text-muted-foreground">{AJUDA_CAPEX_PERDAS}</p>
                              const inicio = escolhas.perdas_inicio
                              const fim = escolhas.perdas_fim || (filters.ano_fim ? `${filters.ano_fim}/12` : null)
                              if (!inicio || !fim)
                                return <p className="text-[11px] text-amber-700">Informe o início da redução para distribuir o valor.</p>
                              const meses = mesesEntre(inicio, fim) + 1
                              if (meses <= 0) return null
                              const brl = (v: number) =>
                                v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 })
                              return (
                                <p className="text-[11px] text-slate-600">
                                  {brl(g / meses)} por mês em {meses} meses ({inicio} a {fim}).
                                </p>
                              )
                            })()}
                          </div>
                        </div>
                      </div>
                    </TabsContent>

                    {/* ── CAPEX e OPEX ── */}
                    <TabsContent value="custos" className="pt-4 space-y-4">
                      <div className="rounded-lg border p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-primary">Custos do sistema</h3>
                          <SeloSua />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Arquivos que valem para todas as fontes. Escolha "Nenhum" para simular sem aquele custo. O CAPEX e
                          o OPEX das estratégias vêm dos arquivos de cada modelo e entram sempre; o CAPEX de perdas é
                          informado em Demandas e perdas. O CAPEX do sistema é para investimentos que não pertencem a uma
                          fonte nem a uma estratégia (ETA, reservatórios, adutoras…): entra só nos custos, sem alterar a
                          água disponível.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <EscolhaArquivo
                            rotulo="CAPEX do sistema (outros investimentos)"
                            arquivos={arquivosDoTipo('capex')}
                            valor={escolhas.id_arq_capex}
                            anoInicio={filters.ano_inicio}
                            anoFim={filters.ano_fim}
                            permiteNenhum
                            onChange={(id) => setEscolhas((p) => ({ ...p, id_arq_capex: id }))}
                          />
                          <EscolhaArquivo
                            rotulo="OPEX do sistema"
                            arquivos={arquivosDoTipo('opex')}
                            valor={escolhas.id_arq_opex}
                            anoInicio={filters.ano_inicio}
                            anoFim={filters.ano_fim}
                            permiteNenhum
                            onChange={(id) => setEscolhas((p) => ({ ...p, id_arq_opex: id }))}
                          />
                        </div>
                      </div>
                      <div className="rounded-lg border p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-primary">Parâmetros financeiros</h3>
                          <SeloGeral />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <SimField
                            label="Taxa de desconto (% a.a.)"
                            field="taxa_desconto"
                            type="number"
                            min={0}
                            step={0.1}
                            ajuda={AJUDA_TAXA_DESCONTO}
                            simEdit={simEdit}
                            setSimEdit={setSimEdit}
                          />
                        </div>
                      </div>
                    </TabsContent>

                    {/* ── Segurança hídrica ── */}
                    <TabsContent value="seguranca" className="pt-4">
                      <div className="rounded-lg border p-4 space-y-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-primary">
                              Parâmetros para índice de segurança hídrica
                            </h3>
                            <p className="text-xs text-muted-foreground mt-1">{TEXTO_INDICE_SEGURANCA}</p>
                          </div>
                          <SeloGeral />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <SimField
                            label="Limiar de Alerta (0–1)"
                            field="limiar_alerta"
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            ajuda={AJUDA_LIMIAR_ALERTA}
                            simEdit={simEdit}
                            setSimEdit={setSimEdit}
                          />
                          <SimField
                            label="Limiar de Crise (0–1)"
                            field="limiar_crise"
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            ajuda={AJUDA_LIMIAR_CRISE}
                            simEdit={simEdit}
                            setSimEdit={setSimEdit}
                          />
                          <SimField
                            label="Limiar de Colapso (0–1)"
                            field="limiar_colapso"
                            type="number"
                            min={0}
                            max={1}
                            step={0.01}
                            ajuda={AJUDA_LIMIAR_COLAPSO}
                            simEdit={simEdit}
                            setSimEdit={setSimEdit}
                          />
                        </div>
                        {erroLimiares ? (
                          <p className="text-xs text-red-600 font-medium">{erroLimiares}</p>
                        ) : (
                          <FaixasIndice
                            alerta={Number(simEdit.limiar_alerta)}
                            crise={Number(simEdit.limiar_crise)}
                            colapso={Number(simEdit.limiar_colapso)}
                          />
                        )}
                      </div>
                    </TabsContent>
                  </Tabs>
                )}
              </TabsContent>

              {/* ── TAB: Período ── */}
              <TabsContent value="periodo" className="space-y-4 pt-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Ano Início
                    </label>
                    <NativeSelect
                      className="w-full"
                      options={[
                        2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036, 2037,
                        2038, 2039, 2040, 2041, 2042, 2043, 2044, 2045, 2046, 2047, 2048, 2049,
                        2050,
                      ].map((y) => ({ value: y, label: y.toString() }))}
                      value={filters.ano_inicio || ''}
                      onChange={(v: any) => setFilters({ ...filters, ano_inicio: v })}
                      placeholder="Início"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-muted-foreground">Ano Fim</label>
                    <NativeSelect
                      className="w-full"
                      options={[
                        2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036, 2037,
                        2038, 2039, 2040, 2041, 2042, 2043, 2044, 2045, 2046, 2047, 2048, 2049,
                        2050,
                      ].map((y) => ({ value: y, label: y.toString() }))}
                      value={filters.ano_fim || ''}
                      onChange={(v: any) => setFilters({ ...filters, ano_fim: v })}
                      placeholder="Fim"
                    />
                  </div>
                </div>
                {/* Seleção de meses desativada temporariamente — a simulação passa a
                    considerar todos os meses por padrão (filters.meses nunca é
                    definido, então o filtro condicional em applyFinancialMetrics
                    não é aplicado). Bloco mantido comentado para facilitar o
                    retorno futuro desse recurso. */}
                {/*
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-muted-foreground">
                      Meses (Múltipla Seleção)
                    </label>
                    <div className="space-x-2">
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline"
                        onClick={() => setFilters({ ...filters, meses: MONTHS.map((m) => m.v) })}
                      >
                        Marcar todos
                      </button>
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline"
                        onClick={() => setFilters({ ...filters, meses: [] })}
                      >
                        Desmarcar todos
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {MONTHS.map((m) => (
                      <label
                        key={m.v}
                        className="flex items-center space-x-2 border p-2 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                          checked={filters.meses?.includes(m.v) || false}
                          onChange={(e) => {
                            const current = filters.meses || []
                            setFilters({
                              ...filters,
                              meses: e.target.checked
                                ? [...current, m.v]
                                : current.filter((x: string) => x !== m.v),
                            })
                          }}
                        />
                        <span className="text-xs font-medium">{m.l}</span>
                      </label>
                    ))}
                  </div>
                </div>
                */}
              </TabsContent>

              {/* ── TAB: Mapa — mapas (shape/raster) associados aos modelos ── */}
              <TabsContent value="mapa" forceMount className="pt-4 data-[state=inactive]:hidden">
                <ExibicaoMapa selecoes={selecoes.filter((s) => s.selecionado)} />
              </TabsContent>
            </Tabs>

            {/* Botão Executar Simulação — fixo dentro do accordion de Configurações */}
            <div className="pt-6 border-t mt-6 space-y-3">
              {/* Salvar Configuração — antes da execução; a simulação usa a configuração salva */}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                <p
                  className={`text-xs font-medium ${erroParametros ? 'text-red-600' : 'text-amber-600'}`}
                >
                  {erroParametros && simAlterada
                    ? `Parâmetros da simulação: ${erroParametros}`
                    : simAlterada
                      ? 'Há alterações não salvas. Salve a configuração para executar a simulação.'
                      : ''}
                </p>
                <Button
                  variant="outline"
                  onClick={handleSaveSim}
                  disabled={simSaving || !simAlterada || !!erroParametros}
                  className="self-end sm:self-auto shrink-0"
                >
                  {simSaving ? 'Salvando...' : simAlterada ? 'Salvar Configuração' : 'Configuração salva'}
                </Button>
              </div>
              <Button
                onClick={handleSimulate}
                disabled={loading || !simObj || selecoes.length === 0 || simAlterada || !!erroEscolhas}
                className="w-full h-11 shadow-sm text-base disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? 'Processando...' : 'Executar Simulação'}
              </Button>
              {erroEscolhas && !simAlterada && (
                <p className="text-xs text-red-500 text-center font-medium mt-2">{erroEscolhas}</p>
              )}
              {!selecaoLoading && selecoes.length === 0 && (
                <p className="text-xs text-red-500 text-center font-medium mt-2">
                  Configure ao menos uma fonte para executar a simulação.
                </p>
              )}
              {!selecaoLoading && selecoes.length > 0 && !selecoes.some((s) => s.selecionado) && (
                <p className="text-xs text-amber-500 text-center font-medium mt-2">
                  Selecione pelo menos uma configuração ativa para executar.
                </p>
              )}
            </div>
          </AccordionContent>
        </AccordionItem>

        {/* ════════════════════════════════════════════════════════════════
            ACCORDION: Resultados (só aparece após executar com dados)
        ════════════════════════════════════════════════════════════════ */}
        {ran && data.length > 0 && (
          <AccordionItem value="resultados" className="border rounded-xl bg-white shadow-sm">
            <AccordionTrigger className="px-5 py-4 hover:no-underline">
              <span className="font-semibold text-primary text-base">Resultados</span>
            </AccordionTrigger>
            <AccordionContent className="px-5 pb-5">
              {ultimaExecucao && (
                <div
                  className={`mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-md border px-3 py-2 text-xs ${
                    ultimaExecucao.gravadaComo && execucaoAtual
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  <span>
                    {ultimaExecucao.gravadaComo && execucaoAtual
                      ? `Execução gravada como "${ultimaExecucao.gravadaComo}".`
                      : execucaoAtual
                        ? 'Esta execução não foi gravada.'
                        : 'A configuração mudou desde a execução: os resultados abaixo não correspondem mais à seleção atual.'}
                  </span>
                  {podeGravar && (
                    <Button size="sm" variant="outline" onClick={() => setGravarAberto(true)}>
                      Gravar simulação…
                    </Button>
                  )}
                </div>
              )}
              <Tabs defaultValue="dados_gerais" className="w-full">
                <TabsList className="flex-wrap h-auto">
                  <TabsTrigger value="dados_gerais">Dados Gerais</TabsTrigger>
                  <TabsTrigger value="seguranca_hidrica">Índice de Segurança Hídrica</TabsTrigger>
                  <TabsTrigger value="por_fonte">Dados por Fonte</TabsTrigger>
                  <TabsTrigger value="captacao_distribuicao">Captação e Distribuição</TabsTrigger>
                  <TabsTrigger value="indicadores" disabled={graficosIndicadores.length === 0}>
                    Indicadores
                  </TabsTrigger>
                  <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
                  <TabsTrigger value="projecao_populacional" disabled={!temPopulacao}>
                    População
                  </TabsTrigger>
                </TabsList>

                {/* ── TAB: Dados Gerais ── */}
                <TabsContent value="dados_gerais" className="pt-4">
                  <DadosGeraisTab data={data} fontesMap={fontesMap} />
                </TabsContent>

                {/* ── TAB: Índice de Segurança Hídrica ── */}
                <TabsContent value="seguranca_hidrica" className="space-y-6 pt-4">
                  {segurancaHidrica && segCard && (
                    <div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {(() => {
                          const {
                            indicesMedio,
                            mesesAlerta,
                            mesesCrise,
                            mesesColapso,
                            statusGeral,
                          } = segCard
                          const c = STATUS_COLORS[statusGeral]
                          return (
                            <div className={`rounded-xl border p-4 space-y-3 ${c.bg} ${c.border}`}>
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-sm font-semibold text-slate-700 leading-tight">
                                  Região (todas as fontes)
                                </span>
                                <span
                                  className={`shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUS_BADGE[statusGeral]}`}
                                >
                                  {STATUS_LABEL[statusGeral]}
                                </span>
                              </div>
                              <div className={`text-3xl font-bold ${c.text}`}>
                                {indicesMedio.toLocaleString('pt-BR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}
                              </div>
                              <p className="text-[11px] text-slate-500 -mt-2">
                                índice médio do período
                              </p>
                              <div className="flex flex-wrap gap-3 text-xs pt-1 border-t border-slate-200">
                                <div>
                                  <span className="font-bold text-amber-600">{mesesAlerta}</span>
                                  <span className="text-slate-500 ml-1">
                                    {mesesAlerta === 1 ? 'mês em alerta' : 'meses em alerta'}
                                  </span>
                                </div>
                                <div>
                                  <span className="font-bold text-red-600">{mesesCrise}</span>
                                  <span className="text-slate-500 ml-1">
                                    {mesesCrise === 1 ? 'mês em crise' : 'meses em crise'}
                                  </span>
                                </div>
                                <div>
                                  <span className="font-bold text-rose-900">{mesesColapso}</span>
                                  <span className="text-slate-500 ml-1">
                                    {mesesColapso === 1 ? 'mês em colapso' : 'meses em colapso'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    </div>
                  )}

                  {segurancaHidrica && segurancaHidrica.chartData.length > 0 && (
                    <div>
                      <div className="flex flex-wrap gap-6 text-xs text-slate-500 mb-2 px-1">
                        <div className="flex items-center gap-1.5">
                          <span className="w-7 border-t-2 border-dashed border-amber-400 inline-block" />
                          <span>
                            Limiar de Alerta (
                            {limiarAlerta.toLocaleString('pt-BR', { minimumFractionDigits: 1 })})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-7 border-t-2 border-dashed border-red-400 inline-block" />
                          <span>
                            Limiar de Crise (
                            {limiarCrise.toLocaleString('pt-BR', { minimumFractionDigits: 1 })})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-7 border-t-2 border-dashed border-rose-800 inline-block" />
                          <span>
                            Limiar de Colapso (
                            {limiarColapso.toLocaleString('pt-BR', { minimumFractionDigits: 1 })})
                          </span>
                        </div>
                      </div>
                      <ChartWrapper
                        title="Série Temporal – Índice de Segurança Hídrica Regional"
                        chartData={segurancaHidrica.chartData}
                        height={340}
                      >
                        {segChart as React.ReactElement}
                      </ChartWrapper>
                    </div>
                  )}

                  {segurancaHidrica &&
                    segurancaHidrica.criticos.length > 0 &&
                    (() => {
                      const MONTH_LABELS = [
                        'Jan',
                        'Fev',
                        'Mar',
                        'Abr',
                        'Mai',
                        'Jun',
                        'Jul',
                        'Ago',
                        'Set',
                        'Out',
                        'Nov',
                        'Dez',
                      ]
                      const MONTH_LABELS_FULL = [
                        'Janeiro',
                        'Fevereiro',
                        'Março',
                        'Abril',
                        'Maio',
                        'Junho',
                        'Julho',
                        'Agosto',
                        'Setembro',
                        'Outubro',
                        'Novembro',
                        'Dezembro',
                      ]
                      const MESES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                      type Cell = { status: StatusSeg; deficit: number }
                      const criMap: Record<string, Record<number, Cell>> = {}
                      segurancaHidrica.criticos.forEach(({ tempo, status, deficit }) => {
                        const parts = tempo.split(/[-/]/)
                        const ano = parts[0]
                        const mes = parseInt(parts[1], 10)
                        if (!criMap[ano]) criMap[ano] = {}
                        criMap[ano][mes] = { status, deficit }
                      })
                      const anos = Object.keys(criMap).sort()
                      const fmt = (v: number) =>
                        v >= 1_000_000
                          ? `${(v / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M m³`
                          : v >= 1_000
                            ? `${(v / 1_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k m³`
                            : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m³`
                      const cellCss: Record<StatusSeg, { bg: string; dot: string }> = {
                        seguro: { bg: '#ecfdf5', dot: '#10b981' },
                        alerta: { bg: '#fffbeb', dot: '#f59e0b' },
                        crise: { bg: '#fee2e2', dot: '#ef4444' },
                        colapso: { bg: '#ffe4e6', dot: '#9f1239' },
                      }
                      const downloadCsv = () => {
                        const headerRow = [
                          'Ano',
                          ...MONTH_LABELS_FULL.map((m) => `${m} - Status`),
                          ...MONTH_LABELS_FULL.map((m) => `${m} - Déficit (m³)`),
                        ].join(';')
                        const rows = anos.map((ano) =>
                          [
                            ano,
                            ...MESES.map((m) =>
                              criMap[ano]?.[m] ? STATUS_LABEL[criMap[ano][m].status] : '',
                            ),
                            ...MESES.map((m) =>
                              criMap[ano]?.[m]
                                ? criMap[ano][m].deficit.toLocaleString('pt-BR', {
                                    maximumFractionDigits: 0,
                                  })
                                : '',
                            ),
                          ].join(';'),
                        )
                        const csv = [headerRow, ...rows].join('\n')
                        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = 'periodos_criticos_matriz.csv'
                        a.click()
                        URL.revokeObjectURL(url)
                      }
                      return (
                        <div className="bg-white p-5 shadow-sm rounded-xl border border-slate-200">
                          <div className="flex items-center justify-between border-b pb-3 mb-4">
                            <div>
                              <h3 className="font-semibold text-primary text-sm uppercase tracking-wider">
                                Cronograma de Períodos Críticos
                              </h3>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Células marcadas indicam meses com déficit hídrico — passe o mouse
                                para ver o valor
                              </p>
                            </div>
                            <button
                              onClick={downloadCsv}
                              title="Download CSV"
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-primary transition-colors shrink-0 ml-4"
                            >
                              <svg
                                xmlns="http://www.w3.org/2000/svg"
                                className="w-4 h-4"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                <polyline points="7 10 12 15 17 10" />
                                <line x1="12" y1="15" x2="12" y2="3" />
                              </svg>
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-4 text-xs mb-4">
                            {(['alerta', 'crise', 'colapso'] as StatusSeg[]).map((s) => (
                              <div key={s} className="flex items-center gap-1.5">
                                <span
                                  className="w-3.5 h-3.5 rounded-sm inline-block border"
                                  style={{
                                    backgroundColor: cellCss[s].bg,
                                    borderColor: cellCss[s].dot,
                                  }}
                                />
                                <span className="text-slate-600">{STATUS_LABEL[s]}</span>
                              </div>
                            ))}
                            <div className="flex items-center gap-1.5">
                              <span className="w-3.5 h-3.5 rounded-sm inline-block bg-slate-100 border border-slate-200" />
                              <span className="text-slate-400">Sem ocorrência</span>
                            </div>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="border-collapse text-xs w-full">
                              <thead>
                                <tr>
                                  <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2.5 text-left font-semibold text-slate-600 border border-slate-200 whitespace-nowrap min-w-[60px]">
                                    Ano
                                  </th>
                                  {MONTH_LABELS.map((m) => (
                                    <th
                                      key={m}
                                      className="bg-slate-100 px-0 py-2.5 text-center font-semibold text-slate-600 border border-slate-200 whitespace-nowrap w-[52px]"
                                    >
                                      {m}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {anos.map((ano) => (
                                  <tr key={ano} className="group">
                                    <td className="sticky left-0 z-10 bg-slate-50 group-hover:bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 border border-slate-200 whitespace-nowrap transition-colors">
                                      {ano}
                                    </td>
                                    {MESES.map((m) => {
                                      const cell = criMap[ano]?.[m]
                                      if (!cell)
                                        return (
                                          <td
                                            key={m}
                                            className="border border-slate-100 w-[52px] py-1.5"
                                            style={{ backgroundColor: '#f8fafc' }}
                                          />
                                        )
                                      const css = cellCss[cell.status]
                                      return (
                                        <td
                                          key={m}
                                          className="border border-slate-200 w-[52px] py-1.5 text-center cursor-default"
                                          style={{ backgroundColor: css.bg }}
                                          title={`${MONTH_LABELS_FULL[m - 1]}/${ano} · ${STATUS_LABEL[cell.status]} · Déficit: ${fmt(cell.deficit)}`}
                                        >
                                          <div
                                            className="mx-auto rounded-sm flex items-center justify-center font-bold leading-none"
                                            style={{
                                              width: 32,
                                              height: 22,
                                              backgroundColor: css.dot,
                                              color: '#fff',
                                              fontSize: 9,
                                            }}
                                          >
                                            {STATUS_LABEL[cell.status].slice(0, 3).toUpperCase()}
                                          </div>
                                        </td>
                                      )
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )
                    })()}
                </TabsContent>

                {/* ── TAB: Dados por Fonte ── */}
                <TabsContent value="por_fonte" className="pt-4">
                  <DadosPorFonteTab data={data} fontesMap={fontesMap} />
                </TabsContent>

                {/* ── TAB: Captação e Distribuição ── */}
                <TabsContent value="captacao_distribuicao" className="pt-4">
                  <CaptacaoDistribuicaoTab data={data} fontesMap={fontesMap} />
                </TabsContent>

                {/* ── TAB: Indicadores ── */}
                <TabsContent value="indicadores" className="space-y-6 pt-4">
                  {seriesIndicadores.length > 0 && (
                    <div className="space-y-2">
                      <div className="border rounded-lg overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-100">
                            <tr>
                              <th className="px-3 py-2 text-left font-semibold text-slate-600 min-w-[200px]">
                                Indicador
                              </th>
                              <th className="px-3 py-2 text-left font-semibold text-slate-600">Combinação</th>
                              {METRICAS.map((m) => (
                                <th key={m.valor} className="px-3 py-2 text-right font-semibold text-slate-600 whitespace-nowrap">
                                  {m.nome}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {seriesIndicadores.map((s) => {
                              const usada = metricaDe(s.indicador)
                              return (
                                <tr
                                  key={s.chave}
                                  onClick={() => irParaGrafico(s.chave, s.indicador.id_indicador)}
                                  className="cursor-pointer hover:bg-slate-50"
                                  title="Ir para o gráfico"
                                >
                                  <td className="px-3 py-2 align-top">
                                    <span className="font-medium text-slate-700">
                                      {s.indicador.descricao || `Indicador ${s.indicador.id_indicador}`}
                                      {s.id_fonte !== null && ` – ${fontesMap[s.id_fonte] || `Fonte ${s.id_fonte}`}`}
                                    </span>
                                    {s.indicador.unidade && (
                                      <span className="text-muted-foreground"> ({s.indicador.unidade})</span>
                                    )}
                                    <span className="block text-[10px] text-muted-foreground">
                                      {s.serie.length} meses com dados
                                      {s.id_fonte === null &&
                                        ` · fontes: ${s.fontesComDados.map((f) => fontesMap[f] || `Fonte ${f}`).join(', ')}`}
                                    </span>
                                    {s.indicador.limite !== null && s.indicador.limite !== undefined && (
                                      <span className="block text-[10px] text-muted-foreground">
                                        limite: {s.indicador.limite_lado === 'abaixo' ? 'abaixo de' : 'acima de'}{' '}
                                        {formatarIndicador(Number(s.indicador.limite), s.indicador.unidade)}
                                      </span>
                                    )}
                                    {s.fontesSemDados.length > 0 && (
                                      <span className="block text-[10px] text-amber-700">
                                        sem dados: {s.fontesSemDados.map((f) => fontesMap[f] || `Fonte ${f}`).join(', ')}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 align-top text-slate-600 whitespace-nowrap">
                                    {nomeCombinacao(s.indicador.combinacao)}
                                  </td>
                                  {METRICAS.map((m) => (
                                    <td
                                      key={m.valor}
                                      className={`px-3 py-2 align-top text-right whitespace-nowrap ${
                                        m.valor === usada ? 'bg-primary/10 font-semibold text-primary' : 'text-slate-700'
                                      }`}
                                      title={m.valor === usada ? 'Métrica usada nos resultados e na matriz de decisão' : undefined}
                                    >
                                      {formatarIndicador(
                                        s.metricas[m.valor],
                                        m.valor === 'taxa_anual' || m.valor === 'meses_limite'
                                          ? unidadeDaMetrica(s.indicador, m.valor)
                                          : null,
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Em destaque, a métrica definida no cadastro do indicador — é a usada na comparação e na matriz
                        de decisão. Em cada mês, as fontes são combinadas conforme o cadastro, usando só as fontes que
                        têm dados do indicador.
                      </p>
                    </div>
                  )}
                  {graficosIndicadores.length > 0 ? (
                    <div className="space-y-3">
                      {temIndicadorPorFonte && (
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer w-fit">
                          <Checkbox
                            checked={fontesJuntasGrafico}
                            onCheckedChange={(v) => setFontesJuntasGrafico(!!v)}
                          />
                          Nos indicadores calculados por fonte, mostrar as fontes no mesmo gráfico
                        </label>
                      )}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {graficosIndicadores.map((g) => (
                          <div key={g.chave} id={`graf-ind-${g.chave}`} className="scroll-mt-24 space-y-1">
                            <ChartWrapper
                              title={g.unidade ? `${g.titulo} (${g.unidade})` : g.titulo}
                              chartData={g.chartData}
                              height={280}
                            >
                              <LineChart data={g.chartData} margin={{ top: 8, right: 24, left: 8, bottom: 4 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                                <XAxis dataKey="tempo" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                                <YAxis
                                  tick={{ fontSize: 11 }}
                                  domain={g.escala.domain}
                                  ticks={g.escala.ticks}
                                  label={
                                    g.unidade
                                      ? {
                                          value: g.unidade,
                                          angle: -90,
                                          position: 'insideLeft',
                                          offset: 10,
                                          style: { fontSize: 11 },
                                        }
                                      : undefined
                                  }
                                />
                                <Tooltip
                                  contentStyle={{ fontSize: 12 }}
                                  formatter={(value: any) =>
                                    typeof value === 'number'
                                      ? value.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
                                      : value
                                  }
                                />
                                {g.legenda && <Legend wrapperStyle={{ fontSize: 12 }} />}
                                {g.limite && (
                                  <ReferenceLine
                                    y={g.limite.valor}
                                    stroke="#dc2626"
                                    strokeDasharray="6 3"
                                    strokeWidth={1.5}
                                    label={{
                                      value: `limite: ${formatarIndicador(g.limite.valor, g.unidade)}`,
                                      position: 'insideTopRight',
                                      fill: '#dc2626',
                                      fontSize: 11,
                                    }}
                                  />
                                )}
                                {g.metricaNaEscala &&
                                  g.valoresMetrica.map((v, k) =>
                                    v === null || v === undefined ? null : (
                                      <ReferenceLine
                                        key={`m-${k}`}
                                        y={v}
                                        stroke={LINE_COLORS[k % LINE_COLORS.length]}
                                        strokeDasharray="2 4"
                                        strokeWidth={1.5}
                                        label={{
                                          value: `${nomeMetrica(g.metrica).toLowerCase()}${
                                            g.linhas.length > 1 ? ` (${g.linhas[k]})` : ''
                                          }: ${formatarIndicador(v)}`,
                                          position: 'insideBottomLeft',
                                          fill: LINE_COLORS[k % LINE_COLORS.length],
                                          fontSize: 11,
                                        }}
                                      />
                                    ),
                                  )}
                                {g.linhas.map((linha, idx) => (
                                  <Line
                                    key={linha}
                                    type="monotone"
                                    dataKey={linha}
                                    stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                                    dot={false}
                                    strokeWidth={2}
                                    connectNulls
                                  />
                                ))}
                              </LineChart>
                            </ChartWrapper>
                            {!g.metricaNaEscala && (
                              <p className="text-[11px] text-muted-foreground px-1">
                                A métrica do cadastro ({nomeMetrica(g.metrica).toLowerCase()}) não está na escala do
                                gráfico; o valor está na tabela acima.
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Linha vermelha tracejada: limite de referência do cadastro. Linha pontilhada: valor da métrica
                        escolhida no cadastro. Clique numa linha da tabela para ir ao gráfico do indicador.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground py-4 text-center">
                      Nenhum dos modelos desta simulação tem indicadores importados.
                    </p>
                  )}
                </TabsContent>

                {/* ── TAB: Financeiro ── */}
                <TabsContent value="financeiro" className="pt-4">
                  <FinanceiroTab
                    data={data}
                    fontesMap={fontesMap}
                    itensCapexSistema={(() => {
                      // Itens do CAPEX do sistema usados na execução (formato de itens)
                      const id = ultimaExecucao?.parametros?.cenarios?.id_arq_capex ?? escolhas.id_arq_capex
                      const arq = arquivoPorId(id ?? null)
                      return arq?.formato === 'itens' ? arq.itens : null
                    })()}
                    itensOpexSistema={(() => {
                      // Itens do OPEX do sistema usados na execução (formato de itens)
                      const id = ultimaExecucao?.parametros?.cenarios?.id_arq_opex ?? escolhas.id_arq_opex
                      const arq = arquivoPorId(id ?? null)
                      return arq?.formato === 'itens' ? arq.itens : null
                    })()}
                    taxaDesconto={ultimaExecucao?.parametros?.globais?.taxa_desconto ?? simObj?.taxa_desconto}
                  />
                </TabsContent>

                {/* ── TAB: Projeção Populacional ── */}
                <TabsContent value="projecao_populacional" className="pt-4">
                  {(() => {
                    const cenExec = ultimaExecucao?.parametros?.cenarios || escolhas
                    let origem: string
                    if (temAutomaticoSalvo) {
                      const cdObj = cenario_demanda?.find((c: any) => c.id_cd === cenExec.id_cd)
                      const ccObj = cenario_consumo?.find((c: any) => c.id_cc === cenExec.id_cc)
                      origem = `Calculada — ${cdObj ? rotuloCenario('demanda', cdObj) : '—'} / ${ccObj ? rotuloCenario('consumo', ccObj) : '—'}`
                    } else {
                      const desc =
                        (cenExec as any).arq_demanda ?? arquivoPorId((cenExec as any).id_arq_demanda ?? null)?.descricao
                      origem = `Arquivo de demanda importada${desc ? ` — ${desc}` : ''}`
                    }
                    return (
                      <ProjecaoPopulacional
                        data={data}
                        origem={origem}
                        taxaDesconto={ultimaExecucao?.parametros?.globais?.taxa_desconto ?? simObj?.taxa_desconto}
                      />
                    )
                  })()}
                </TabsContent>
              </Tabs>
            </AccordionContent>
          </AccordionItem>
        )}

        {/* ════════════════════════════════════════════════════════════════
            ACCORDION: Comparações entre simulações (2+ simulações gravadas
            marcadas em "Comparar")
        ════════════════════════════════════════════════════════════════ */}
        {simulacoesComparar.length >= 2 && (
          <AccordionItem value="comparacoes" className="border rounded-xl bg-white shadow-sm">
            <AccordionTrigger className="px-5 py-4 hover:no-underline">
              <span className="font-semibold text-primary text-base">
                Comparações entre simulações
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  ({simulacoesComparar.length} simulações)
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="px-5 pb-5">
              <ComparacoesSimulacoes simulacoes={simulacoesComparar} taxaAtual={simObj?.taxa_desconto} />
            </AccordionContent>
          </AccordionItem>
        )}
      </Accordion>

      <GravarSimulacaoDialog
        aberto={gravarAberto}
        onFechar={() => setGravarAberto(false)}
        carregada={carregada}
        resumo={`Serão gravados os ${ultimaExecucao?.modelos?.length ?? 0} modelo(s) desta execução, os parâmetros usados, o período (${
          ultimaExecucao?.parametros?.periodo?.primeiro ?? '—'
        } a ${ultimaExecucao?.parametros?.periodo?.ultimo ?? '—'}) e os resultados calculados.`}
        onGravar={gravarSimulacao}
      />

      {ran && data.length === 0 && (
        <div className="text-center p-12 bg-white rounded-lg border border-dashed">
          <p className="text-muted-foreground font-medium">
            Nenhum dado encontrado para os filtros selecionados.
          </p>
          <p className="text-xs text-muted-foreground mt-2">
            Verifique se a importação foi realizada com as mesmas chaves de cenário e estratégia.
          </p>
        </div>
      )}
    </div>
  )
}
