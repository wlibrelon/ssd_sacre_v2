// Janela "Indicadores" de um modelo (Importação): associa arquivos CSV ao
// modelo e importa as séries mensais em dados_indicador. Um arquivo pode
// trazer uma ou várias colunas de indicador; cada coluna é ligada a um
// indicador do cadastro. Importar ou reimportar um indicador não mexe nos
// dados principais do modelo.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { RefreshCw, Trash2 } from 'lucide-react'
import { FileSelectDialog, lerNumero } from './Importacao'
import { normalizarTempo } from '../indicadoresSimulacao'

type Cadastro = { id_indicador: number; descricao: string | null; unidade: string | null; campo_extra: string | null }
type Associacao = {
  id: number
  id_indicador: number
  arquivo: string
  coluna: string
  meses: number | null
  importado_em: string | null
}

const limparCaminho = (p: string) => p.trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '')
const limparCelula = (v: string) => (v ?? '').trim().replace(/^["'\r]+|["'\r]+$/g, '')

/** Lê o CSV: separador detectado pelo cabeçalho, coluna de tempo e demais colunas. */
async function lerCSV(arquivo: string) {
  const { data, error } = await supabase.storage.from('dados_brutos').download(limparCaminho(arquivo))
  if (error || !data) throw new Error(`Não foi possível abrir o arquivo (${error?.message ?? 'não encontrado'})`)
  const linhas = (await data.text())
    .replace(/^﻿/, '')
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim())
  if (linhas.length < 2) throw new Error('O arquivo não tem dados')
  const pv = (linhas[0].match(/;/g) || []).length
  const v = (linhas[0].match(/,/g) || []).length
  const sep = pv >= v ? ';' : ','
  const cabecalho = linhas[0].split(sep).map(limparCelula)
  const iTempo = cabecalho.findIndex((h) => h.toLowerCase().includes('tempo'))
  if (iTempo < 0) throw new Error(`Coluna "tempo" não encontrada. Colunas: ${cabecalho.join(', ')}`)
  return { sep, cabecalho, iTempo, dados: linhas.slice(1).map((l) => l.split(sep)) }
}

/** Importa uma coluna do arquivo como série do indicador (substitui a anterior). */
async function importarColuna(id_mod: number, id_indicador: number, arquivo: string, coluna: string) {
  const csv = await lerCSV(arquivo)
  const iCol = csv.cabecalho.findIndex((h) => h.toLowerCase() === coluna.toLowerCase())
  if (iCol < 0) throw new Error(`Coluna "${coluna}" não encontrada no arquivo`)
  const porTempo = new Map<string, number | null>()
  csv.dados.forEach((partes) => {
    const tempo = normalizarTempo(partes[csv.iTempo] || '')
    if (tempo) porTempo.set(tempo, lerNumero(partes[iCol]))
  })
  if (porTempo.size === 0) throw new Error('Nenhum mês válido na coluna de tempo')

  const { error: eDel } = await supabase
    .from('dados_indicador')
    .delete()
    .eq('id_mod', id_mod)
    .eq('id_indicador', id_indicador)
  if (eDel) throw eDel
  const linhas = Array.from(porTempo.entries()).map(([tempo, valor]) => ({ id_mod, id_indicador, tempo, valor }))
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabase.from('dados_indicador').insert(linhas.slice(i, i + 500))
    if (error) throw error
  }
  const meses = linhas.filter((l) => l.valor !== null).length
  const { error: eUpd } = await supabase
    .from('modelo_indicadores')
    .update({ meses, importado_em: new Date().toISOString() })
    .eq('id_mod', id_mod)
    .eq('id_indicador', id_indicador)
  if (eUpd) throw eUpd
  return meses
}

export function IndicadoresModeloDialog({
  modelo,
  onClose,
  onAlterado,
}: {
  modelo: { id_mod: number; titulo: string } | null
  onClose: () => void
  /** Avisa a tabela de modelos do novo número de indicadores do modelo */
  onAlterado: (id_mod: number, quantidade: number) => void
}) {
  const [cadastro, setCadastro] = useState<Cadastro[]>([])
  const [lista, setLista] = useState<Associacao[]>([])
  const [carregando, setCarregando] = useState(false)
  const [ocupado, setOcupado] = useState<string | null>(null) // texto da operação em andamento

  // Novo arquivo: colunas lidas e indicador escolhido para cada uma
  const [arquivo, setArquivo] = useState('')
  const [colunas, setColunas] = useState<string[]>([])
  const [ligacao, setLigacao] = useState<Record<string, string>>({}) // coluna → id_indicador
  const [erroArquivo, setErroArquivo] = useState('')

  const carregar = async (id_mod: number) => {
    setCarregando(true)
    const [{ data: cad, error: e1 }, { data: assoc, error: e2 }] = await Promise.all([
      supabase.from('indicadores').select('id_indicador, descricao, unidade, campo_extra').order('descricao'),
      supabase
        .from('modelo_indicadores')
        .select('id, id_indicador, arquivo, coluna, meses, importado_em')
        .eq('id_mod', id_mod)
        .order('id'),
    ])
    setCarregando(false)
    if (e1 || e2) return toast.error(`Erro ao carregar indicadores: ${(e1 || e2)?.message}`)
    setCadastro((cad as Cadastro[]) || [])
    setLista((assoc as Associacao[]) || [])
    onAlterado(id_mod, (assoc || []).length)
  }

  useEffect(() => {
    setArquivo('')
    setColunas([])
    setLigacao({})
    setErroArquivo('')
    if (modelo) carregar(modelo.id_mod)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelo?.id_mod])

  const nomeIndicador = (id: number) => {
    const c = cadastro.find((x) => x.id_indicador === id)
    return c ? `${c.descricao || `Indicador ${id}`}${c.unidade ? ` (${c.unidade})` : ''}` : `Indicador ${id}`
  }

  // Ao escolher um arquivo, lista as colunas e já liga as que têm o nome da
  // "coluna padrão" de algum indicador.
  const escolherArquivo = async (caminho: string) => {
    setArquivo(caminho)
    setColunas([])
    setLigacao({})
    setErroArquivo('')
    if (!caminho) return
    try {
      const csv = await lerCSV(caminho)
      const cols = csv.cabecalho.filter((_, i) => i !== csv.iTempo && _ !== '')
      setColunas(cols)
      const auto: Record<string, string> = {}
      cols.forEach((c) => {
        const ind = cadastro.find((x) => x.campo_extra && x.campo_extra.toLowerCase() === c.toLowerCase())
        if (ind) auto[c] = String(ind.id_indicador)
      })
      setLigacao(auto)
    } catch (e: any) {
      setErroArquivo(e?.message ?? 'Erro ao ler o arquivo')
    }
  }

  const escolhidos = Object.entries(ligacao).filter(([, id]) => id)
  const repetidos = escolhidos.map(([, id]) => id).filter((id, i, arr) => arr.indexOf(id) !== i)

  const adicionar = async () => {
    if (!modelo || escolhidos.length === 0) return
    if (repetidos.length > 0) return toast.error('O mesmo indicador foi ligado a mais de uma coluna.')
    const jaExistem = escolhidos.filter(([, id]) => lista.some((a) => String(a.id_indicador) === id))
    if (
      jaExistem.length > 0 &&
      !confirm(
        `${jaExistem.map(([, id]) => nomeIndicador(Number(id))).join(', ')} já ${
          jaExistem.length === 1 ? 'tem arquivo' : 'têm arquivo'
        } neste modelo. Substituir pelo novo arquivo?`,
      )
    )
      return
    let ok = 0
    const erros: string[] = []
    for (const [coluna, id] of escolhidos) {
      setOcupado(`Importando ${nomeIndicador(Number(id))}…`)
      try {
        const { error } = await supabase
          .from('modelo_indicadores')
          .upsert(
            { id_mod: modelo.id_mod, id_indicador: Number(id), arquivo: limparCaminho(arquivo), coluna },
            { onConflict: 'id_mod,id_indicador' },
          )
        if (error) throw error
        await importarColuna(modelo.id_mod, Number(id), arquivo, coluna)
        ok++
      } catch (e: any) {
        erros.push(`${nomeIndicador(Number(id))}: ${e?.message ?? 'erro'}`)
      }
    }
    setOcupado(null)
    if (ok > 0) toast.success(`${ok} indicador(es) importado(s)`)
    erros.forEach((m) => toast.error(m, { duration: 10000 }))
    setArquivo('')
    setColunas([])
    setLigacao({})
    carregar(modelo.id_mod)
  }

  const reimportar = async (a: Associacao) => {
    if (!modelo) return
    setOcupado(`Reimportando ${nomeIndicador(a.id_indicador)}…`)
    try {
      const meses = await importarColuna(modelo.id_mod, a.id_indicador, a.arquivo, a.coluna)
      toast.success(`${nomeIndicador(a.id_indicador)}: ${meses} meses importados`)
    } catch (e: any) {
      toast.error(`${nomeIndicador(a.id_indicador)}: ${e?.message ?? 'erro'}`, { duration: 10000 })
    }
    setOcupado(null)
    carregar(modelo.id_mod)
  }

  const reimportarTodos = async () => {
    if (!modelo) return
    for (const a of lista) {
      setOcupado(`Reimportando ${nomeIndicador(a.id_indicador)}…`)
      try {
        await importarColuna(modelo.id_mod, a.id_indicador, a.arquivo, a.coluna)
      } catch (e: any) {
        toast.error(`${nomeIndicador(a.id_indicador)}: ${e?.message ?? 'erro'}`, { duration: 10000 })
      }
    }
    setOcupado(null)
    toast.success('Reimportação concluída')
    carregar(modelo.id_mod)
  }

  const remover = async (a: Associacao) => {
    if (!modelo) return
    if (!confirm(`Remover ${nomeIndicador(a.id_indicador)} deste modelo? Os dados importados dele também serão excluídos.`))
      return
    const { error } = await supabase.from('modelo_indicadores').delete().eq('id', a.id)
    if (error) return toast.error(`Erro ao remover: ${error.message}`)
    toast.success('Indicador removido do modelo')
    carregar(modelo.id_mod)
  }

  const fmtData = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null

  return (
    <Dialog open={!!modelo} onOpenChange={(o) => !o && !ocupado && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Indicadores do modelo — {modelo?.titulo}</DialogTitle>
        </DialogHeader>
        <div className="space-y-5">
          <p className="text-xs text-muted-foreground">
            Arquivos CSV com a coluna <span className="font-mono">tempo</span> e uma ou mais colunas de indicador. Cada
            coluna é ligada a um indicador do cadastro (Parâmetros → Indicadores). Importar ou reimportar um indicador
            não altera os dados principais do modelo.
          </p>

          {/* Indicadores já associados */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-700">Indicadores deste modelo</h4>
              {lista.length > 1 && (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={reimportarTodos} disabled={!!ocupado}>
                  <RefreshCw className="w-3 h-3 mr-1" /> Reimportar todos
                </Button>
              )}
            </div>
            <div className="border rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Indicador</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Arquivo / coluna</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Situação</th>
                    <th className="px-3 py-2 w-20" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {carregando && (
                    <tr>
                      <td colSpan={4} className="px-3 py-3 text-muted-foreground">
                        Carregando…
                      </td>
                    </tr>
                  )}
                  {!carregando && lista.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3 py-3 text-muted-foreground">
                        Nenhum indicador associado. Escolha um arquivo abaixo.
                      </td>
                    </tr>
                  )}
                  {lista.map((a) => (
                    <tr key={a.id}>
                      <td className="px-3 py-2 font-medium text-slate-700">{nomeIndicador(a.id_indicador)}</td>
                      <td className="px-3 py-2">
                        <span className="block font-mono text-[10px] text-slate-500 truncate max-w-[260px]" title={a.arquivo}>
                          {a.arquivo.split('/').pop()}
                        </span>
                        <span className="text-[10px] text-slate-400">coluna: {a.coluna}</span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {a.importado_em ? (
                          <span className="text-emerald-700">
                            {a.meses ?? 0} meses · {fmtData(a.importado_em)}
                          </span>
                        ) : (
                          <span className="text-amber-700">não importado</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => reimportar(a)}
                            disabled={!!ocupado}
                            title="Reimportar"
                            className="p-1 rounded hover:bg-slate-100 text-primary disabled:opacity-40"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => remover(a)}
                            disabled={!!ocupado}
                            title="Remover do modelo"
                            className="p-1 rounded hover:bg-red-100 text-red-500 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Novo arquivo */}
          <div className="border rounded-md p-3 space-y-3 bg-slate-50">
            <h4 className="text-xs font-semibold text-slate-700">Adicionar arquivo</h4>
            {cadastro.length === 0 ? (
              <p className="text-xs text-amber-700">
                Nenhum indicador cadastrado. Cadastre os indicadores em Parâmetros → Indicadores.
              </p>
            ) : (
              <>
                <FileSelectDialog label="Arquivo de indicador" value={arquivo} onChange={escolherArquivo} />
                {erroArquivo && <p className="text-xs text-red-600">{erroArquivo}</p>}
                {colunas.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-muted-foreground">
                      Ligue cada coluna do arquivo a um indicador. Colunas sem indicador são ignoradas.
                    </p>
                    <div className="border rounded-md bg-white divide-y">
                      {colunas.map((c) => (
                        <div key={c} className="flex items-center gap-3 px-3 py-1.5">
                          <span className="font-mono text-xs text-slate-600 w-48 truncate" title={c}>
                            {c}
                          </span>
                          <select
                            className="flex-1 border rounded px-2 py-1 text-xs bg-white"
                            value={ligacao[c] || ''}
                            onChange={(e) => setLigacao((p) => ({ ...p, [c]: e.target.value }))}
                          >
                            <option value="">— ignorar —</option>
                            {cadastro.map((ind) => (
                              <option key={ind.id_indicador} value={ind.id_indicador}>
                                {nomeIndicador(ind.id_indicador)}
                                {lista.some((a) => a.id_indicador === ind.id_indicador) ? ' — já associado' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                    {repetidos.length > 0 && (
                      <p className="text-xs text-red-600">O mesmo indicador está ligado a mais de uma coluna.</p>
                    )}
                    <div className="flex justify-end">
                      <Button size="sm" onClick={adicionar} disabled={!!ocupado || escolhidos.length === 0 || repetidos.length > 0}>
                        Adicionar e importar ({escolhidos.length})
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {ocupado && <p className="text-xs font-medium text-amber-700">{ocupado}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
