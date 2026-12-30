// Grupo "Comparações entre simulações": compara as simulações gravadas
// marcadas em "Comparar" — parâmetros, resultados, matriz de decisão (com
// sentido e peso de cada indicador, configuração geral) e evolução do índice.
// Usa apenas o que foi gravado; não depende de executar a simulação.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AlertTriangle, Trophy } from 'lucide-react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { DESCRITIVOS, INDICADORES, formatar, valorPresente, type DefIndicador } from '../../resultadosSimulacao'
import { dataHora, type SimulacaoGravada } from './tipos'
import {
  formatarIndicador,
  lerChave,
  metricaDe,
  nomeMetrica,
  sentidoDe,
  unidadeDaMetrica,
  type IndicadorCadastro,
} from '../../indicadoresSimulacao'

type ConfigIndicador = { indicador: string; incluir: boolean; sentido: 'maior' | 'menor'; peso: number }

/** Critério da matriz: indicador do sistema (catálogo fixo) ou indicador para
 * simulação (cadastro), cujo sentido vem do cadastro. */
type Criterio = {
  codigo: string
  nome: string
  formatar: (v: number | null) => string
  extra?: { unidade: string | null; metrica: string; sentido: 'maior' | 'menor' }
}

const CORES = ['#2563eb', '#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0891b2', '#be185d', '#475569']
const SENTIDO_PADRAO: Record<string, 'maior' | 'menor'> = {
  vazao_media_distribuida: 'maior',
  indice_medio: 'maior',
  indice_minimo: 'maior',
  pct_meses_seguro: 'maior',
}

const valorDe = (s: SimulacaoGravada, indicador: string, idFonte: number | null = null) => {
  const r = s.simulacao_resultados?.find(
    (x) => x.indicador === indicador && (idFonte === null ? x.id_fonte === null : x.id_fonte === idFonte),
  )
  return r?.valor ?? null
}

// Escala de cores da matriz: verde escuro (1º) → verde quase branco (último).
// Escala de um só tom: lida também por quem tem daltonismo e não sugere que o
// último colocado seja "ruim" em termos absolutos — só o menos bem colocado.
const VERDE_ESCURO: [number, number, number] = [22, 101, 52] // green-800
const VERDE_CLARO: [number, number, number] = [240, 253, 244] // green-50

/** Cor de fundo e do texto da célula conforme a posição (1 = melhor) entre n simulações. */
function corPosicao(posicao: number | null, n: number, semValor = false): CSSProperties {
  if (semValor || posicao === null) return { backgroundColor: '#f1f5f9', color: '#64748b' }
  const t = n > 1 ? Math.min(1, Math.max(0, (posicao - 1) / (n - 1))) : 0
  const c = VERDE_ESCURO.map((v, i) => Math.round(v + (VERDE_CLARO[i] - v) * t))
  // Texto branco ou verde muito escuro, o que tiver mais contraste com o fundo
  const lin = (v: number) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)
  }
  const lum = 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
  const contrasteBranco = 1.05 / (lum + 0.05)
  const contrasteEscuro = (lum + 0.05) / (0.0194 + 0.05) // #052e16 (green-950)
  return { backgroundColor: `rgb(${c.join(',')})`, color: contrasteBranco >= contrasteEscuro ? '#ffffff' : '#052e16' }
}

/** Posição de cada simulação num indicador (1 = melhor; empates dividem a
 * posição; sem valor = última posição). */
function rankear(valores: (number | null)[], sentido: 'maior' | 'menor'): number[] {
  const n = valores.length
  return valores.map((v) => {
    if (v === null) return n
    const melhores = valores.filter((o) => o !== null && (sentido === 'maior' ? o > v : o < v)).length
    return melhores + 1
  })
}

export function ComparacoesSimulacoes({
  simulacoes,
  taxaAtual,
}: {
  simulacoes: SimulacaoGravada[]
  /** Taxa de desconto geral atual (% a.a.), dos Parâmetros da simulação */
  taxaAtual: number | null | undefined
}) {
  // ── Taxa usada no VPL das comparações ─────────────────────────────────────
  // O VPL é recalculado aqui, a partir da série mensal gravada de CAPEX e OPEX,
  // com uma única taxa para todas as simulações (comparáveis entre si). Começa
  // na taxa geral atual e pode ser alterada para análise de sensibilidade —
  // nada é gravado.
  const taxaGeral = Number(taxaAtual ?? 0)
  const [taxaTexto, setTaxaTexto] = useState(String(taxaGeral))
  const [taxaEditada, setTaxaEditada] = useState(false)
  useEffect(() => {
    if (!taxaEditada) setTaxaTexto(String(taxaGeral))
  }, [taxaGeral, taxaEditada])
  const taxaVpl = Number.isFinite(Number(taxaTexto)) && taxaTexto.trim() !== '' ? Math.max(0, Number(taxaTexto)) : taxaGeral
  const taxaFmt = taxaVpl.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

  const vplPorSimulacao = useMemo(() => {
    const m = new Map<number, number | null>()
    simulacoes.forEach((s) => {
      const serie = Array.isArray(s.serie_mensal) ? s.serie_mensal : []
      m.set(
        s.id_simulacao,
        serie.length > 0
          ? valorPresente(
              serie.map((x: any) => Number(x.capex || 0) + Number(x.opex || 0)),
              taxaVpl,
            )
          : null,
      )
    })
    return m
  }, [simulacoes, taxaVpl])

  /** Valor de um indicador; o VPL usa a taxa escolhida acima. */
  const valor = (s: SimulacaoGravada, indicador: string) => {
    if (indicador === 'vpl_custos') return vplPorSimulacao.get(s.id_simulacao) ?? null
    // Custo por habitante acompanha a taxa do VPL escolhida aqui
    if (indicador === 'custo_hab') {
      const vpl = vplPorSimulacao.get(s.id_simulacao)
      const pop = valorDe(s, 'populacao_media')
      return vpl != null && pop ? vpl / pop : null
    }
    return valorDe(s, indicador)
  }
  const nomeIndicador = (d: DefIndicador) =>
    d.codigo === 'vpl_custos' || d.codigo === 'custo_hab' ? `${d.nome} — ${taxaFmt} % a.a.` : d.nome

  // ── Indicadores para simulação (cadastro) ─────────────────────────────────
  // As simulações gravam as sete métricas de cada indicador; a métrica e o
  // sentido usados aqui são os do cadastro atual.
  const [cadastro, setCadastro] = useState<IndicadorCadastro[]>([])
  useEffect(() => {
    supabase
      .from('indicadores')
      .select('id_indicador, descricao, unidade, campo_extra, metrica, combinacao, sentido, limite, limite_lado')
      .then(({ data }) => setCadastro((data as IndicadorCadastro[]) || []))
  }, [])

  const nomesFontes = useMemo(() => {
    const m = new Map<number, string>()
    simulacoes.forEach((s) =>
      (s.simulacao_modelos || []).forEach((mod) => {
        if (mod.id_fonte !== null && !m.has(mod.id_fonte)) m.set(mod.id_fonte, mod.nome_fonte || `Fonte ${mod.id_fonte}`)
      }),
    )
    return m
  }, [simulacoes])

  const criteriosExtras: Criterio[] = useMemo(() => {
    const bases = new Map<string, { id_indicador: number; id_fonte: number | null }>()
    simulacoes.forEach((s) =>
      (s.simulacao_resultados || []).forEach((r) => {
        const k = lerChave(r.indicador)
        if (k && !bases.has(k.base)) bases.set(k.base, { id_indicador: k.id_indicador, id_fonte: k.id_fonte })
      }),
    )
    const lista: Criterio[] = []
    bases.forEach((b, base) => {
      const ind = cadastro.find((c) => c.id_indicador === b.id_indicador)
      if (!ind) return // indicador excluído do cadastro
      const fonte = b.id_fonte !== null ? ` – ${nomesFontes.get(b.id_fonte) || `Fonte ${b.id_fonte}`}` : ''
      lista.push({
        codigo: base,
        nome: `${ind.descricao || `Indicador ${ind.id_indicador}`}${fonte}${ind.unidade ? ` (${ind.unidade})` : ''}`,
        formatar: (v) => formatarIndicador(v, unidadeDaMetrica(ind, metricaDe(ind))),
        extra: { unidade: ind.unidade, metrica: metricaDe(ind), sentido: sentidoDe(ind) },
      })
    })
    return lista.sort((a, b) => a.nome.localeCompare(b.nome))
  }, [simulacoes, cadastro, nomesFontes])

  const criteriosBase: Criterio[] = INDICADORES.filter((d) => d.naMatriz).map((d) => ({
    codigo: d.codigo,
    nome: nomeIndicador(d),
    formatar: (v) => formatar(v, d.formato),
  }))
  const criterios = [...criteriosBase, ...criteriosExtras]

  /** Valor de um critério: indicador do sistema ou métrica atual do indicador para simulação. */
  const valorCriterio = (s: SimulacaoGravada, c: Criterio) => {
    if (!c.extra) return valor(s, c.codigo)
    const r = s.simulacao_resultados?.find((x) => x.indicador === `${c.codigo}|${c.extra!.metrica}`)
    return r?.valor ?? null
  }

  // ── Configuração geral da matriz de decisão ───────────────────────────────
  const [config, setConfig] = useState<Record<string, ConfigIndicador>>({})
  const [configSalva, setConfigSalva] = useState<Record<string, ConfigIndicador>>({})
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    supabase
      .from('matriz_decisao_config')
      .select('indicador, incluir, sentido, peso')
      .then(({ data, error }) => {
        if (error) toast.error(`Erro ao carregar a configuração da matriz: ${error.message}`)
        const c: Record<string, ConfigIndicador> = {}
        // Indicadores para simulação já configurados
        ;(data || []).forEach((r: any) => {
          if (lerChave(r.indicador))
            c[r.indicador] = {
              indicador: r.indicador,
              incluir: !!r.incluir,
              sentido: r.sentido === 'maior' ? 'maior' : 'menor',
              peso: Number(r.peso) || 0,
            }
        })
        INDICADORES.filter((d) => d.naMatriz).forEach((d) => {
          const r: any = (data || []).find((x: any) => x.indicador === d.codigo)
          c[d.codigo] = r
            ? { indicador: d.codigo, incluir: !!r.incluir, sentido: r.sentido === 'maior' ? 'maior' : 'menor', peso: Number(r.peso) || 0 }
            : { indicador: d.codigo, incluir: false, sentido: SENTIDO_PADRAO[d.codigo] || 'menor', peso: 1 }
        })
        setConfig(c)
        setConfigSalva(c)
      })
  }, [])

  /** Configuração de um critério; indicadores para simulação ainda sem
   * configuração entram com peso 0 (aparecem, mas não mudam a classificação). */
  const cfg = (c: Criterio): ConfigIndicador =>
    c.extra
      ? {
          ...(config[c.codigo] || { indicador: c.codigo, incluir: true, peso: 0 }),
          sentido: c.extra.sentido,
        }
      : config[c.codigo]

  const configAlterada = JSON.stringify(config) !== JSON.stringify(configSalva)
  const salvarConfig = async () => {
    setSalvando(true)
    const agora = new Date().toISOString()
    const linhas = (Object.values(config) as ConfigIndicador[]).map((c) => {
      // Indicador para simulação: o sentido gravado acompanha o cadastro
      const extra = criteriosExtras.find((x) => x.codigo === c.indicador)?.extra
      return { ...c, sentido: extra ? extra.sentido : c.sentido, atualizado_at: agora }
    })
    const { data, error } = await supabase.from('matriz_decisao_config').upsert(linhas).select('indicador')
    setSalvando(false)
    if (error) return toast.error(`Erro ao salvar: ${error.message}`)
    if (!data || data.length === 0) return toast.error('A configuração não foi gravada: sem permissão.')
    setConfigSalva(config)
    toast.success('Configuração da matriz salva (vale para todos os usuários)')
  }

  const setItem = (codigo: string, p: Partial<ConfigIndicador>) =>
    setConfig((prev) => {
      const extra = criteriosExtras.find((x) => x.codigo === codigo)?.extra
      const atual = prev[codigo] || { indicador: codigo, incluir: true, sentido: extra?.sentido || 'menor', peso: 0 }
      return { ...prev, [codigo]: { ...atual, ...p } }
    })

  // ── Dados derivados ───────────────────────────────────────────────────────
  const fontes = useMemo(() => {
    const m = new Map<number, string>()
    simulacoes.forEach((s) =>
      (s.simulacao_modelos || []).forEach((mod) => {
        if (mod.id_fonte !== null && !m.has(mod.id_fonte)) m.set(mod.id_fonte, mod.nome_fonte || `Fonte ${mod.id_fonte}`)
      }),
    )
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]))
  }, [simulacoes])

  const matriz = useMemo(() => {
    const incluidos = criterios.filter((c) => cfg(c)?.incluir)
    const linhas = incluidos.map((c) => {
      const conf = cfg(c)
      const valores = simulacoes.map((s) => valorCriterio(s, c))
      // Critério sem valor em alguma simulação não entra na pontuação (as
      // simulações não seriam comparáveis nele) — ex.: indicador para simulação
      // ausente, ou indicador de população em simulação sem população.
      const faltando = valores.filter((v) => v === null).length
      return {
        def: c,
        valores,
        ranks: rankear(valores, conf.sentido),
        peso: conf.peso,
        sentido: conf.sentido,
        faltando,
        pesoEfetivo: faltando > 0 ? 0 : conf.peso,
      }
    })
    const somaPesos = linhas.reduce((s, l) => s + l.pesoEfetivo, 0)
    const pontuacao = simulacoes.map((_, j) =>
      somaPesos > 0 ? linhas.reduce((s, l) => s + l.pesoEfetivo * l.ranks[j], 0) / somaPesos : null,
    )
    const classificacao = rankear(pontuacao, 'menor')
    return { linhas, pontuacao, classificacao, somaPesos }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulacoes, config, vplPorSimulacao, criteriosExtras])

  const serieIndice = useMemo(() => {
    const porTempo: Record<string, any> = {}
    simulacoes.forEach((s) =>
      (s.serie_mensal || []).forEach((m: any) => {
        ;(porTempo[m.tempo] ||= { tempo: m.tempo })[`s${s.id_simulacao}`] = m.indice
      }),
    )
    return Object.values(porTempo).sort((a: any, b: any) => a.tempo.localeCompare(b.tempo))
  }, [simulacoes])

  // ── Auxiliares de tabela ──────────────────────────────────────────────────
  const Tabela = ({ children }: { children: ReactNode }) => (
    <div className="border rounded-lg overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="bg-slate-100">
          <tr>
            <th className="px-3 py-2.5 text-left font-semibold text-slate-600 min-w-[220px] sticky left-0 bg-slate-100" />
            {simulacoes.map((s) => (
              <th key={s.id_simulacao} className="px-3 py-2.5 text-left font-semibold text-slate-700 min-w-[180px]">
                {s.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  )
  const Linha = ({
    rotulo,
    celulas,
    secao,
    estilos,
  }: {
    rotulo: ReactNode
    celulas?: ReactNode[]
    secao?: boolean
    estilos?: (CSSProperties | undefined)[]
  }) =>
    secao ? (
      <tr className="bg-slate-50">
        <td colSpan={simulacoes.length + 1} className="px-3 py-1.5 font-semibold text-primary text-[11px] uppercase tracking-wide">
          {rotulo}
        </td>
      </tr>
    ) : (
      <tr>
        <td className="px-3 py-2 font-medium text-slate-600 sticky left-0 bg-white">{rotulo}</td>
        {celulas!.map((c, i) => (
          <td key={i} className="px-3 py-2 align-top" style={estilos?.[i]}>
            {c}
          </td>
        ))}
      </tr>
    )

  const destaque = (d: DefIndicador, valores: (number | null)[]) =>
    destaqueValores(valores, config[d.codigo]?.sentido, (v) => formatar(v, d.formato))
  const destaqueValores = (
    valores: (number | null)[],
    sentido: 'maior' | 'menor' | undefined,
    fmt: (v: number | null) => string,
  ) => {
    if (!sentido) return valores.map((v) => fmt(v))
    const c = { sentido }
    const validos = valores.filter((v): v is number => v !== null)
    const melhor = validos.length > 1 ? (c.sentido === 'maior' ? Math.max(...validos) : Math.min(...validos)) : null
    const pior = validos.length > 1 ? (c.sentido === 'maior' ? Math.min(...validos) : Math.max(...validos)) : null
    return valores.map((v) => (
      <span className={v !== null && melhor !== pior && v === melhor ? 'font-semibold text-emerald-700' : v !== null && melhor !== pior && v === pior ? 'text-red-600' : ''}>
        {fmt(v)}
      </span>
    ))
  }

  const chips = (itens: string[], cor: 'azul' | 'verde') => (
    <div className="flex flex-wrap gap-1">
      {itens.map((t) => (
        <span
          key={t}
          className={`rounded px-1 py-0.5 text-[10px] border ${
            cor === 'azul' ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          {t}
        </span>
      ))}
    </div>
  )

  /** Modo da demanda/perdas gravado; nas simulações antigas, o que estava nos
   * parâmetros gerais da época (demanda/perdas automáticas). */
  const modoDe = (s: SimulacaoGravada, qual: 'demanda' | 'perdas'): 'calculada' | 'importada' => {
    const c: any = s.parametros?.cenarios || {}
    const m = qual === 'demanda' ? c.demanda_modo : c.perdas_modo
    if (m === 'calculada' || m === 'importada') return m
    const g: any = s.parametros?.globais || {}
    return (qual === 'demanda' ? g.demanda_auto : g.perdas_auto) ? 'calculada' : 'importada'
  }

  const fmtNum = (v: any, d = 2) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: d }))

  return (
    <div className="space-y-4">
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-md border bg-slate-50 px-3 py-2 text-xs">
      <label className="font-semibold text-slate-700" htmlFor="taxa-vpl-comparacao">
        Taxa de desconto para o VPL:
      </label>
      <div className="flex items-center gap-2">
        <Input
          id="taxa-vpl-comparacao"
          type="number"
          min={0}
          step={0.1}
          className="h-7 w-24 text-xs bg-white"
          value={taxaTexto}
          onChange={(e) => {
            setTaxaTexto(e.target.value)
            setTaxaEditada(true)
          }}
        />
        <span>% a.a.</span>
        {taxaVpl !== taxaGeral ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => {
              setTaxaTexto(String(taxaGeral))
              setTaxaEditada(false)
            }}
          >
            Voltar à taxa geral ({taxaGeral.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} % a.a.)
          </Button>
        ) : (
          <span className="text-muted-foreground">(taxa geral atual)</span>
        )}
      </div>
      <span className="text-muted-foreground sm:ml-auto max-w-md">
        O VPL de todas as simulações é recalculado com esta taxa, a partir da série mensal gravada. Altere para testar a
        sensibilidade do ranking; nada é gravado.
      </span>
    </div>
    <Tabs defaultValue="parametros" className="w-full">
      <TabsList className="flex-wrap h-auto">
        <TabsTrigger value="parametros">Parâmetros</TabsTrigger>
        <TabsTrigger value="resultados">Resultados</TabsTrigger>
        <TabsTrigger value="matriz">Matriz de decisão</TabsTrigger>
        <TabsTrigger value="indice">Evolução do índice</TabsTrigger>
      </TabsList>

      {/* ── Parâmetros ── */}
      <TabsContent value="parametros" className="pt-4">
        <Tabela>
          <Linha rotulo="Gravada em" celulas={simulacoes.map((s) => dataHora(s.gravado_em))} />
          <Linha rotulo="Descrição" celulas={simulacoes.map((s) => <span className="text-slate-600">{s.descricao || '—'}</span>)} />
          <Linha secao rotulo="Fontes, cenários e estratégias" />
          {fontes.map(([id, nome]) => (
            <Linha
              key={id}
              rotulo={nome}
              celulas={simulacoes.map((s) => {
                const mods = (s.simulacao_modelos || []).filter((m) => m.id_fonte === id)
                if (mods.length === 0) return <span className="text-muted-foreground">não participa</span>
                return (
                  <div className="space-y-1.5">
                    {mods.map((m, k) => (
                      <div key={k} className="space-y-1">
                        {chips(m.cenarios || [], 'azul')}
                        {chips(m.estrategias || [], 'verde')}
                        {m.id_mod === null && (
                          <span className="text-[10px] text-amber-700 flex gap-1">
                            <AlertTriangle className="w-3 h-3" /> modelo nº {m.id_mod_original} excluído
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )
              })}
            />
          ))}
          <Linha secao rotulo="Período" />
          <Linha
            rotulo="Período simulado"
            celulas={simulacoes.map((s) => {
              const p = s.parametros?.periodo
              return p?.primeiro ? `${p.primeiro} a ${p.ultimo} (${p.meses} meses)` : '—'
            })}
          />
          <Linha secao rotulo="Demanda" />
          <Linha
            rotulo="Demanda"
            celulas={simulacoes.map((s) =>
              modoDe(s, 'demanda') === 'calculada'
                ? 'Calculada'
                : `Importada${s.parametros?.cenarios?.arq_demanda ? ` — ${s.parametros.cenarios.arq_demanda}` : ''}`,
            )}
          />
          <Linha
            rotulo="Cenário de crescimento populacional"
            celulas={simulacoes.map((s) => {
              const c = s.parametros?.cenarios
              if (modoDe(s, 'demanda') !== 'calculada' || c?.percentual_cd == null) return '—'
              return c.nome_cd ? `${c.nome_cd} (${fmtNum(c.percentual_cd)} % a.a.)` : `${fmtNum(c.percentual_cd)} % a.a.`
            })}
          />
          <Linha
            rotulo="Cenário de consumo per capita"
            celulas={simulacoes.map((s) => {
              const c = s.parametros?.cenarios
              if (modoDe(s, 'demanda') !== 'calculada' || c?.vol_hab == null) return '—'
              return c.nome_cc ? `${c.nome_cc} (${fmtNum(c.vol_hab, 1)} L/hab./dia)` : `${fmtNum(c.vol_hab, 1)} L/hab./dia`
            })}
          />
          {DESCRITIVOS.filter((d) => d.codigo.startsWith('populacao') || d.codigo.startsWith('consumo_pc')).map((d) => (
            <Linha key={d.codigo} rotulo={d.nome} celulas={simulacoes.map((s) => formatar(valorDe(s, d.codigo), d.formato))} />
          ))}
          <Linha secao rotulo="Perdas" />
          <Linha
            rotulo="Perdas"
            celulas={simulacoes.map((s) =>
              modoDe(s, 'perdas') === 'calculada'
                ? 'Calculadas'
                : `Importadas${s.parametros?.cenarios?.arq_perdas ? ` — ${s.parametros.cenarios.arq_perdas}` : ''}`,
            )}
          />
          <Linha
            rotulo="Meta de perdas"
            celulas={simulacoes.map((s) => {
              const c = s.parametros?.cenarios
              if (modoDe(s, 'perdas') !== 'calculada') return '—'
              if (c?.perdas_meta_origem === 'valor') return c.perdas_meta != null ? `Valor livre: ${fmtNum(c.perdas_meta)} %` : '—'
              if (c?.percentual_cp == null) return '—'
              return c.nome_cp ? `${c.nome_cp} (${fmtNum(c.percentual_cp)} %)` : `Meta de ${fmtNum(c.percentual_cp)} %`
            })}
          />
          <Linha
            rotulo="Período da redução"
            celulas={simulacoes.map((s) => {
              const c = s.parametros?.cenarios
              // Antes de 29/12/2026: início geral e meta no fim do período
              const inicio = c?.perdas_inicio ?? s.parametros?.globais?.inicio_perdas ?? null
              const fim = c?.perdas_fim ?? null
              if (!inicio) return '—'
              return `${inicio} → ${fim ?? `fim do período (${s.parametros?.periodo?.ultimo ?? '—'})`}`
            })}
          />
          <Linha
            rotulo="CAPEX de perdas (valor global)"
            celulas={simulacoes.map((s) => {
              const c: any = s.parametros?.cenarios || {}
              if ('capex_perdas_global' in c)
                return c.capex_perdas_global
                  ? formatar(c.capex_perdas_global, 'brl')
                  : <span className="text-muted-foreground">nenhum</span>
              // Gravadas antes: CAPEX de perdas vinha de arquivo
              if (c.arq_capex_perdas) return `Arquivo — ${c.arq_capex_perdas}`
              return <span className="text-muted-foreground">—</span>
            })}
          />
          {DESCRITIVOS.filter((d) => d.codigo.startsWith('perdas')).map((d) => (
            <Linha key={d.codigo} rotulo={d.nome} celulas={simulacoes.map((s) => formatar(valorDe(s, d.codigo), d.formato))} />
          ))}
          <Linha secao rotulo="Custos do sistema" />
          {(
            [
              ['CAPEX do sistema', 'arq_capex'],
              ['OPEX do sistema', 'arq_opex'],
            ] as const
          ).map(([rotulo, campo]) => (
            <Linha
              key={campo}
              rotulo={rotulo}
              celulas={simulacoes.map((s) => {
                const c: any = s.parametros?.cenarios || {}
                // Gravadas antes dos arquivos do sistema não têm a informação
                if (!('demanda_modo' in c)) return <span className="text-muted-foreground">—</span>
                return c[campo] || <span className="text-muted-foreground">nenhum</span>
              })}
            />
          ))}
          <Linha secao rotulo="Parâmetros gerais" />
          <Linha
            rotulo="Limiares (alerta / crise / colapso)"
            celulas={simulacoes.map((s) => {
              const g = s.parametros?.globais
              return g ? `${fmtNum(g.limiar_alerta)} / ${fmtNum(g.limiar_crise)} / ${fmtNum(g.limiar_colapso)}` : '—'
            })}
          />
          <Linha rotulo="Taxa de desconto (na gravação)" celulas={simulacoes.map((s) => `${fmtNum(s.parametros?.globais?.taxa_desconto ?? 0)} % a.a.`)} />
        </Tabela>
      </TabsContent>

      {/* ── Resultados ── */}
      <TabsContent value="resultados" className="pt-4 space-y-2">
        <Tabela>
          {INDICADORES.map((d) => (
            <Linha key={d.codigo} rotulo={nomeIndicador(d)} celulas={destaque(d, simulacoes.map((s) => valor(s, d.codigo)))} />
          ))}
          {criteriosExtras.length > 0 && <Linha secao rotulo="Indicadores para simulação" />}
          {criteriosExtras.map((c) => (
            <Linha
              key={c.codigo}
              rotulo={
                <span>
                  {c.nome}
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    {nomeMetrica(c.extra!.metrica)} · {c.extra!.sentido === 'maior' ? 'maior é melhor' : 'menor é melhor'}
                  </span>
                </span>
              }
              celulas={destaqueValores(simulacoes.map((s) => valorCriterio(s, c)), c.extra!.sentido, c.formatar)}
            />
          ))}
          <Linha secao rotulo="Participação de cada fonte na captação (último mês)" />
          {fontes.map(([id, nome]) => (
            <Linha key={id} rotulo={nome} celulas={simulacoes.map((s) => formatar(valorDe(s, 'participacao_final', id), 'pct'))} />
          ))}
        </Tabela>
        <p className="text-xs text-muted-foreground">
          Em verde, o melhor valor de cada indicador; em vermelho, o pior — conforme o sentido definido na matriz de
          decisão. Volumes são médias mensais (m³/mês), exceto o déficit acumulado (m³ no período).
        </p>
      </TabsContent>

      {/* ── Matriz de decisão ── */}
      <TabsContent value="matriz" className="pt-4 space-y-5">
        {matriz.linhas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Inclua ao menos um indicador na configuração abaixo.</p>
        ) : (
          <>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>1º lugar</span>
              <span
                className="h-3 w-40 rounded border"
                style={{
                  background: `linear-gradient(to right, rgb(${VERDE_ESCURO.join(',')}), rgb(${VERDE_CLARO.join(',')}))`,
                }}
              />
              <span>último lugar</span>
              <span className="ml-3 inline-block h-3 w-5 rounded border" style={{ backgroundColor: '#f1f5f9' }} />
              <span>sem valor</span>
            </div>
            <Tabela>
              {matriz.linhas.map((l) => (
                <Linha
                  key={l.def.codigo}
                  rotulo={
                    <span>
                      {l.def.nome}
                      <span className="block text-[10px] font-normal text-muted-foreground">
                        {l.def.extra && `${nomeMetrica(l.def.extra.metrica)} · `}
                        {l.sentido === 'maior' ? 'maior é melhor' : 'menor é melhor'} · peso {fmtNum(l.peso)}
                      </span>
                      {l.faltando > 0 && (
                        <span className="block text-[10px] font-normal text-amber-700">
                          não entra na pontuação: sem valor em {l.faltando} simulação(ões)
                        </span>
                      )}
                    </span>
                  }
                  estilos={l.ranks.map((r, j) => corPosicao(r, simulacoes.length, l.valores[j] === null))}
                  celulas={l.ranks.map((r, j) => (
                    <div>
                      <span className="font-semibold">{l.valores[j] === null ? 'sem valor' : `${r}º`}</span>
                      <span className="block text-[10px] opacity-80">{l.def.formatar(l.valores[j])}</span>
                    </div>
                  ))}
                />
              ))}
              <tr className="bg-slate-50 border-t-2">
                <td className="px-3 py-2 font-semibold sticky left-0 bg-slate-50">
                  Pontuação ponderada
                  <span className="block text-[10px] font-normal text-muted-foreground">média das posições pelos pesos (menor é melhor)</span>
                </td>
                {matriz.pontuacao.map((p, j) => (
                  <td key={j} className="px-3 py-2 font-semibold">
                    {fmtNum(p)}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-50">
                <td className="px-3 py-2 font-semibold sticky left-0 bg-slate-50">Classificação final</td>
                {matriz.classificacao.map((c, j) => (
                  <td
                    key={j}
                    className="px-3 py-2"
                    style={corPosicao(c, simulacoes.length, matriz.pontuacao[j] === null)}
                  >
                    <span className="inline-flex items-center gap-1 font-bold">
                      {c === 1 && <Trophy className="w-4 h-4" />}
                      {c}º
                    </span>
                  </td>
                ))}
              </tr>
            </Tabela>
            <p className="text-xs text-muted-foreground">
              Cada célula mostra a posição da simulação no indicador (1º = melhor) e o valor; quanto mais escuro o verde,
              melhor a posição. Simulações empatadas recebem a mesma posição e a mesma cor. Simulações sem valor (em cinza)
              contam como última posição na pontuação. A classificação final ordena a média das posições ponderada pelos
              pesos. Indicadores para simulação usam a métrica e o sentido do cadastro; os que faltam em alguma das
              simulações comparadas ficam fora da pontuação.
            </p>
          </>
        )}

        <div className="border rounded-lg p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-primary">Configuração da matriz</h4>
              <p className="text-xs text-muted-foreground">
                Configuração geral: vale para todos os usuários do SSD. Defina quais indicadores entram, o sentido de cada
                um e o peso na pontuação. Indicadores para simulação novos entram com peso 0: aparecem na matriz, mas só
                mudam a classificação depois que alguém definir um peso.
              </p>
            </div>
            <Button size="sm" onClick={salvarConfig} disabled={salvando || !configAlterada}>
              {salvando ? 'Salvando…' : configAlterada ? 'Salvar configuração' : 'Configuração salva'}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-3 py-2 text-center w-16">Incluir</th>
                  <th className="px-3 py-2 text-left">Indicador</th>
                  <th className="px-3 py-2 text-left w-48">Sentido</th>
                  <th className="px-3 py-2 text-left w-28">Peso</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {criterios.filter((d) => cfg(d)).map((d) => {
                  const c = cfg(d)
                  return (
                    <tr key={d.codigo}>
                      <td className="px-3 py-1.5 text-center">
                        <Checkbox checked={c.incluir} onCheckedChange={(v) => setItem(d.codigo, { incluir: !!v })} />
                      </td>
                      <td className="px-3 py-1.5">
                        {d.nome}
                        {d.extra && (
                          <span className="block text-[10px] text-muted-foreground">
                            Indicador para simulação · {nomeMetrica(d.extra.metrica)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        {d.extra ? (
                          <span className="text-slate-600" title="Definido no cadastro do indicador">
                            {c.sentido === 'maior' ? 'Maior é melhor' : 'Menor é melhor'}
                            <span className="block text-[10px] text-muted-foreground">definido no cadastro</span>
                          </span>
                        ) : (
                        <select
                          className="border rounded px-2 py-1 text-xs bg-white"
                          value={c.sentido}
                          onChange={(e) => setItem(d.codigo, { sentido: e.target.value as 'maior' | 'menor' })}
                        >
                          <option value="maior">Maior é melhor</option>
                          <option value="menor">Menor é melhor</option>
                        </select>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <Input
                          type="number"
                          min={0}
                          step={0.5}
                          className="h-7 text-xs w-20"
                          value={c.peso}
                          onChange={(e) => setItem(d.codigo, { peso: Math.max(0, Number(e.target.value) || 0) })}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </TabsContent>

      {/* ── Evolução do índice ── */}
      <TabsContent value="indice" className="pt-4">
        <div className="h-[380px] w-full border rounded-lg p-3">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={serieIndice} margin={{ top: 8, right: 24, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="tempo" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
              <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} label={{ value: 'Índice', angle: -90, position: 'insideLeft', style: { fontSize: 12 } }} />
              <Tooltip formatter={(v: number) => v?.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {simulacoes.map((s, i) => (
                <Line
                  key={s.id_simulacao}
                  type="monotone"
                  dataKey={`s${s.id_simulacao}`}
                  name={s.titulo}
                  stroke={CORES[i % CORES.length]}
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </TabsContent>
    </Tabs>
    </div>
  )
}
