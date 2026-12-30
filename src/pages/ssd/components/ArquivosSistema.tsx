// Bloco "Arquivos do sistema" (Configurações → Construção de modelos para
// simulação): arquivos de demanda, perdas, OPEX e CAPEX do sistema que
// valem para todas as fontes. Cada arquivo tem uma descrição — é ela que o
// usuário vê ao escolher o arquivo nos Parâmetros da simulação.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Pencil, RefreshCw, Trash2, Check, X, Download } from 'lucide-react'
import { FileSelectDialog, lerNumero } from './Importacao'
import { normalizarTempo } from '../indicadoresSimulacao'
import {
  TIPOS_ARQUIVO_SISTEMA,
  colunasItens,
  lerItens,
  listarArquivosSistema,
  nomeTipoArquivo,
  type ArquivoSistema,
  type TipoArquivoSistema,
} from '../arquivosSistema'

const limparCaminho = (p: string) => p.trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '')
const limparCelula = (v: string) => (v ?? '').trim().replace(/^["'\r]+|["'\r]+$/g, '')

async function lerCSV(arquivo: string) {
  const { data, error } = await supabase.storage.from('dados_brutos').download(limparCaminho(arquivo))
  if (error || !data) throw new Error(`Não foi possível abrir o arquivo (${error?.message ?? 'não encontrado'})`)
  const linhas = (await data.text())
    .replace(/^\uFEFF/, '')
    .split('\n')
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim())
  if (linhas.length < 2) throw new Error('O arquivo não tem dados')
  const sep = (linhas[0].match(/;/g) || []).length >= (linhas[0].match(/,/g) || []).length ? ';' : ','
  const cabecalho = linhas[0].split(sep).map(limparCelula)
  // Sem coluna tempo: só é válido no formato "itens" (CAPEX/OPEX), conferido por quem chama
  const iTempo = cabecalho.findIndex((h) => h.toLowerCase().includes('tempo'))
  return { cabecalho, iTempo, dados: linhas.slice(1).map((l) => l.split(sep)) }
}

const erroSemTempo = (cabecalho: string[], tipo: string) =>
  tipo === 'capex' || tipo === 'opex'
    ? `Formato não reconhecido. Use a série mensal (colunas tempo e valor) ou a lista de itens (colunas descricao, ${
        tipo === 'opex' ? 'valor_mensal' : 'valor'
      }, inicio, fim). Colunas do arquivo: ${cabecalho.join(', ')}`
    : `Coluna "tempo" não encontrada. Colunas: ${cabecalho.join(', ')}`

// ── Orientação e modelos para baixar ──
const MODELOS: Record<string, { serie: string; itens?: string }> = {
  demanda: { serie: 'tempo,demanda,populacao\n2026/01,2563985.31,391740\n2026/02,2565012.10,392010\n' },
  perdas: { serie: 'tempo,perdas\n2026/01,40\n2026/02,39.8\n' },
  opex: {
    serie: 'tempo,opex\n2026/01,350000\n2026/02,350000\n',
    itens: 'descricao,valor_mensal,inicio,fim\nOperação da nova ETA,350000,2030/07,\nManutenção de reservatórios,42000,2027/01,2035/12\n',
  },
  capex: {
    serie: 'tempo,capex\n2027/01,500000\n2027/02,500000\n',
    itens:
      'descricao,valor,inicio,fim\nReservatório Jardim Bela Vista,12000000,2027/01,2028/12\nAmpliação da ETA,45000000,2027/07,2030/06\nMacromedição e setorização,8500000,2026/03,2027/02\n',
  },
}

function baixarModelo(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + conteudo], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function FormatosAceitos({ tipo }: { tipo: TipoArquivoSistema }) {
  const m = MODELOS[tipo]
  const exemploSerie = m.serie.split('\n').slice(0, 3).join('\n')
  const exemploItens = m.itens?.split('\n').slice(0, 3).join('\n')
  const regraItens =
    tipo === 'capex'
      ? 'valor = valor global do investimento (R$), dividido em parcelas mensais iguais de inicio a fim; sem fim = desembolso único no mês de início.'
      : 'valor_mensal = custo por mês (R$); sem fim = até o fim do período simulado.'
  return (
    <div className="rounded-md border border-sky-200 bg-sky-50 p-3 text-xs text-slate-700 space-y-2">
      <p className="font-semibold text-sky-900">Formatos aceitos — CSV separado por vírgula ou ponto e vírgula</p>
      <div className={`grid gap-3 ${m.itens ? 'md:grid-cols-2' : ''}`}>
        <div className="space-y-1">
          <p className="font-medium">{m.itens ? '1) Série mensal' : 'Série mensal'}</p>
          <pre className="rounded bg-white border px-2 py-1 font-mono text-[11px] whitespace-pre overflow-x-auto">{exemploSerie}</pre>
          <p className="text-[11px] text-slate-600">
            Coluna <span className="font-mono">tempo</span> (AAAA/MM) e uma coluna de valores
            {tipo === 'demanda' ? '; a coluna de população é opcional' : ''}.
          </p>
          <button
            type="button"
            className="inline-flex items-center gap-1 text-primary hover:underline"
            onClick={() => baixarModelo(`modelo_${tipo}_serie.csv`, m.serie)}
          >
            <Download className="w-3.5 h-3.5" /> Baixar modelo
          </button>
        </div>
        {m.itens && (
          <div className="space-y-1">
            <p className="font-medium">2) Lista de itens (uma linha por {tipo === 'capex' ? 'investimento' : 'custo'})</p>
            <pre className="rounded bg-white border px-2 py-1 font-mono text-[11px] whitespace-pre overflow-x-auto">{exemploItens}</pre>
            <p className="text-[11px] text-slate-600">
              inicio e fim em AAAA/MM; {regraItens}
            </p>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-primary hover:underline"
              onClick={() => baixarModelo(`modelo_${tipo}_itens.csv`, m.itens!)}
            >
              <Download className="w-3.5 h-3.5" /> Baixar modelo
            </button>
          </div>
        )}
      </div>
      {tipo === 'capex' && (
        <p className="text-[11px] text-slate-600">
          O CAPEX do sistema entra só nos custos (VPL, custo por habitante, matriz): não altera a água disponível.
          Investimentos que aumentam a oferta (poços, barramentos…) devem ser estratégias, nos modelos.
        </p>
      )}
    </div>
  )
}

/** Coluna de população de um arquivo de demanda: a primeira cujo título tem "popula". */
const acharColunaPop = (colunas: string[]) => colunas.find((c) => c.toLowerCase().includes('popula')) || ''

/** Importa a coluna do arquivo (substitui a série anterior) e atualiza o período.
 * Nos arquivos de demanda, importa também a coluna de população (se houver):
 * a informada no cadastro ou, se não houver, a que tiver "popula" no título. */
async function importarArquivo(a: { id: number; tipo: string; arquivo: string; coluna: string; coluna_pop?: string | null }) {
  const csv = await lerCSV(a.arquivo)
  // CAPEX/OPEX no formato "itens": guarda a lista; a série é montada na simulação
  const cItens = csv.iTempo < 0 ? colunasItens(csv.cabecalho, a.tipo) : null
  if (cItens) {
    const { itens, erros } = lerItens(csv.dados, cItens, lerNumero)
    if (erros.length > 0)
      throw new Error(`${erros.length} problema(s) no arquivo: ${erros.slice(0, 5).join(' ')}${erros.length > 5 ? ' …' : ''}`)
    if (itens.length === 0) throw new Error('Nenhum item no arquivo')
    const { error: eDel } = await supabase.from('dados_sistema').delete().eq('id_arquivo', a.id)
    if (eDel) throw eDel
    const inicios = itens.map((i) => i.inicio).sort()
    const fins = itens.map((i) => i.fim ?? (a.tipo === 'capex' ? i.inicio : null))
    const { error: eUpd } = await supabase
      .from('arquivos_sistema')
      .update({
        formato: 'itens',
        itens: itens as any,
        coluna: '(itens)',
        meses: null,
        primeiro: inicios[0],
        // OPEX sem fim em algum item: vale até o fim do período simulado
        ultimo: fins.some((f) => f === null) ? null : (fins as string[]).sort()[fins.length - 1],
        importado_em: new Date().toISOString(),
      })
      .eq('id', a.id)
    if (eUpd) throw eUpd
    return { n: itens.length, itens: true }
  }
  if (csv.iTempo < 0) throw new Error(erroSemTempo(csv.cabecalho, a.tipo))
  const indice = (nome: string) => csv.cabecalho.findIndex((h) => h.toLowerCase() === nome.toLowerCase())
  const iCol = indice(a.coluna)
  if (iCol < 0) throw new Error(`Coluna "${a.coluna}" não encontrada no arquivo`)
  let colunaPop: string | null = null
  if (a.tipo === 'demanda') {
    colunaPop = a.coluna_pop || acharColunaPop(csv.cabecalho.filter((_, i) => i !== csv.iTempo && i !== iCol)) || null
    if (colunaPop && indice(colunaPop) < 0) throw new Error(`Coluna de população "${colunaPop}" não encontrada no arquivo`)
  }
  const iPop = colunaPop ? indice(colunaPop) : -1
  const porTempo = new Map<string, { valor: number | null; populacao: number | null }>()
  csv.dados.forEach((partes) => {
    const tempo = normalizarTempo(partes[csv.iTempo] || '')
    if (tempo) porTempo.set(tempo, { valor: lerNumero(partes[iCol]), populacao: iPop >= 0 ? lerNumero(partes[iPop]) : null })
  })
  if (porTempo.size === 0) throw new Error('Nenhum mês válido na coluna de tempo')
  const { error: eDel } = await supabase.from('dados_sistema').delete().eq('id_arquivo', a.id)
  if (eDel) throw eDel
  const linhas = Array.from(porTempo.entries()).map(([tempo, v]) => ({ id_arquivo: a.id, tempo, ...v }))
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabase.from('dados_sistema').insert(linhas.slice(i, i + 500))
    if (error) throw error
  }
  const comValor = linhas.filter((l) => l.valor !== null).map((l) => l.tempo).sort()
  const { error: eUpd } = await supabase
    .from('arquivos_sistema')
    .update({
      meses: comValor.length,
      coluna_pop: colunaPop,
      formato: 'serie',
      itens: null,
      primeiro: comValor[0] ?? null,
      ultimo: comValor[comValor.length - 1] ?? null,
      importado_em: new Date().toISOString(),
    })
    .eq('id', a.id)
  if (eUpd) throw eUpd
  return { n: comValor.length, itens: false }
}
const resumoImportacao = (r: { n: number; itens: boolean }) => (r.itens ? `${r.n} itens` : `${r.n} meses`)

export function ArquivosSistema() {
  const [lista, setLista] = useState<ArquivoSistema[]>([])
  const [carregando, setCarregando] = useState(true)
  const [ocupado, setOcupado] = useState<string | null>(null)

  // Novo arquivo
  const [tipo, setTipo] = useState<TipoArquivoSistema | ''>('')
  const [descricao, setDescricao] = useState('')
  const [arquivo, setArquivo] = useState('')
  const [colunas, setColunas] = useState<string[]>([])
  const [coluna, setColuna] = useState('')
  const [colunaPop, setColunaPop] = useState('')
  const [erroArquivo, setErroArquivo] = useState('')
  // Formato detectado no arquivo escolhido ('itens' dispensa a escolha de coluna)
  const [formatoDetectado, setFormatoDetectado] = useState<'serie' | 'itens' | null>(null)
  const [cabecalhoLido, setCabecalhoLido] = useState<string[]>([])

  // Edição da descrição
  const [editando, setEditando] = useState<{ id: number; descricao: string } | null>(null)

  const carregar = async () => {
    setCarregando(true)
    try {
      setLista(await listarArquivosSistema())
    } catch (e: any) {
      toast.error(`Erro ao carregar os arquivos do sistema: ${e?.message ?? e}`)
    }
    setCarregando(false)
  }
  useEffect(() => {
    carregar()
  }, [])
  // Arquivo sem coluna tempo: é a lista de itens do tipo escolhido?
  useEffect(() => {
    if (!arquivo || cabecalhoLido.length === 0 || formatoDetectado === 'serie') return
    if (!tipo) return setErroArquivo('')
    if (colunasItens(cabecalhoLido, tipo)) {
      setFormatoDetectado('itens')
      setErroArquivo('')
    } else {
      setFormatoDetectado(null)
      setErroArquivo(erroSemTempo(cabecalhoLido, tipo))
    }
  }, [tipo, cabecalhoLido, arquivo])
  // Demanda: sugere a coluna de população (título com "popula")
  useEffect(() => {
    setColunaPop(tipo === 'demanda' ? acharColunaPop(colunas.filter((c) => c !== coluna)) : '')
  }, [tipo, colunas, coluna])

  const escolherArquivo = async (caminho: string) => {
    setArquivo(caminho)
    setColunas([])
    setColuna('')
    setErroArquivo('')
    setFormatoDetectado(null)
    setCabecalhoLido([])
    if (!caminho) return
    try {
      const csv = await lerCSV(caminho)
      setCabecalhoLido(csv.cabecalho)
      if (csv.iTempo < 0) {
        // Sem tempo: precisa ser a lista de itens (avaliada quando o tipo é escolhido)
        return
      }
      setFormatoDetectado('serie')
      const cols = csv.cabecalho.filter((c, i) => i !== csv.iTempo && c !== '')
      setColunas(cols)
      // Uma coluna só: já escolhida. Senão, tenta a de nome igual ao tipo.
      const semPop = cols.filter((c) => !c.toLowerCase().includes('popula'))
      setColuna(
        cols.length === 1
          ? cols[0]
          : cols.find((c) => c.toLowerCase() === tipo) || (semPop.length === 1 ? semPop[0] : ''),
      )
    } catch (e: any) {
      setErroArquivo(e?.message ?? 'Erro ao ler o arquivo')
    }
  }

  const limparNovo = () => {
    setTipo('')
    setDescricao('')
    setArquivo('')
    setColunas([])
    setColuna('')
    setColunaPop('')
    setErroArquivo('')
    setFormatoDetectado(null)
    setCabecalhoLido([])
  }

  const adicionar = async () => {
    if (!tipo) return toast.error('Escolha o tipo do arquivo')
    if (!descricao.trim()) return toast.error('Informe a descrição — é ela que aparece na escolha da simulação')
    if (!arquivo) return toast.error('Escolha o arquivo')
    if (erroArquivo) return toast.error(erroArquivo)
    const itens = formatoDetectado === 'itens'
    if (!itens && !coluna) return toast.error('Escolha a coluna com os valores')
    if (colunaPop && colunaPop === coluna) return toast.error('A coluna de população deve ser diferente da coluna de valores')
    setOcupado('Importando…')
    const { data, error } = await supabase
      .from('arquivos_sistema')
      .insert({
        tipo,
        descricao: descricao.trim(),
        arquivo: limparCaminho(arquivo),
        coluna: itens ? '(itens)' : coluna,
        coluna_pop: itens ? null : colunaPop || null,
        formato: itens ? 'itens' : 'serie',
      })
      .select('id, tipo, arquivo, coluna, coluna_pop')
      .single()
    if (error || !data) {
      setOcupado(null)
      return toast.error(`Erro ao cadastrar: ${error?.message}`)
    }
    try {
      const r = await importarArquivo(data as any)
      toast.success(`Arquivo importado: ${resumoImportacao(r)}${!r.itens && colunaPop ? ', com população' : ''}`)
      limparNovo()
    } catch (e: any) {
      // Cadastro feito, importação falhou: fica na lista como "não importado"
      toast.error(`Arquivo cadastrado, mas a importação falhou: ${e?.message ?? e}`, { duration: 10000 })
    }
    setOcupado(null)
    carregar()
  }

  const reimportar = async (a: ArquivoSistema) => {
    setOcupado(`Reimportando "${a.descricao}"…`)
    try {
      const r = await importarArquivo(a)
      toast.success(`"${a.descricao}": ${resumoImportacao(r)} importados`)
    } catch (e: any) {
      toast.error(`"${a.descricao}": ${e?.message ?? e}`, { duration: 10000 })
    }
    setOcupado(null)
    carregar()
  }

  const salvarDescricao = async () => {
    if (!editando) return
    if (!editando.descricao.trim()) return toast.error('A descrição não pode ficar vazia')
    const { error } = await supabase
      .from('arquivos_sistema')
      .update({ descricao: editando.descricao.trim() })
      .eq('id', editando.id)
    if (error) return toast.error(`Erro ao salvar: ${error.message}`)
    setEditando(null)
    carregar()
  }

  const remover = async (a: ArquivoSistema) => {
    const { data: emUso } = await supabase.rpc('uso_arquivo_sistema', { p_id: a.id })
    const n = Number(emUso) || 0
    const aviso =
      n > 0
        ? `\n\nEste arquivo está escolhido por ${n} usuário(s) nos parâmetros da simulação. Para eles, a escolha volta para "calculada" (demanda e perdas) ou "nenhum" (custos).`
        : ''
    if (!confirm(`Excluir "${a.descricao}" (${nomeTipoArquivo(a.tipo)}) e os dados importados dele?${aviso}`)) return
    const { error } = await supabase.from('arquivos_sistema').delete().eq('id', a.id)
    if (error) return toast.error(`Erro ao excluir: ${error.message}`)
    toast.success('Arquivo excluído')
    carregar()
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
    <div className="space-y-4">
        {/* Texto explicativo comentado (2026-12-22) — o usuário vai propor um novo texto.
        <p className="text-xs text-muted-foreground">
          Demanda, perdas, OPEX do sistema e CAPEX de perdas valem para o sistema inteiro, não para uma fonte (qualquer
          outro CAPEX entra como CAPEX de estratégia, no modelo). Pode haver vários arquivos de um mesmo tipo (por
          exemplo, duas projeções de demanda): cada usuário escolhe qual usar nos Parâmetros da simulação, pela
          descrição. Os arquivos ficam no armazenamento (Upload de arquivos) e precisam ter a coluna tempo e uma coluna
          de valores. Nos arquivos de demanda, uma coluna de população (opcional) é importada junto: com ela, a
          simulação com demanda importada mostra a população, o consumo per capita resultante, a população não
          atendida e o custo por habitante.
        </p>
        */}
        {/* Novo arquivo */}
        <div className="rounded-lg border bg-slate-50 p-3 space-y-3">
          <h4 className="text-xs font-semibold text-slate-700">Adicionar arquivo</h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold">Tipo</label>
              <select
                className="w-full border rounded-md px-2 py-2 text-sm bg-white"
                value={tipo}
                onChange={(e) => setTipo(e.target.value as TipoArquivoSistema | '')}
              >
                <option value="">Selecione…</option>
                {TIPOS_ARQUIVO_SISTEMA.map((t) => (
                  <option key={t.valor} value={t.valor}>
                    {t.nome} ({t.unidade})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-semibold">Descrição</label>
              <Input
                className="bg-white"
                placeholder="Ex.: Projeção de demanda — IBGE 2024"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>
          </div>
          {tipo && <FormatosAceitos tipo={tipo} />}
          <FileSelectDialog label="Arquivo" value={arquivo} onChange={escolherArquivo} />
          {erroArquivo && <p className="text-xs text-red-600">{erroArquivo}</p>}
          {arquivo && formatoDetectado && !erroArquivo && (tipo === 'capex' || tipo === 'opex') && (
            <p className="text-xs text-emerald-700">
              Formato reconhecido: {formatoDetectado === 'itens' ? 'lista de itens' : 'série mensal'}.
            </p>
          )}
          {formatoDetectado === 'serie' && colunas.length > 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl">
              <div className="space-y-1">
                <label className="text-xs font-semibold">Coluna com os valores</label>
                <select
                  className="w-full border rounded-md px-2 py-2 text-sm bg-white"
                  value={coluna}
                  onChange={(e) => setColuna(e.target.value)}
                >
                  <option value="">Selecione…</option>
                  {colunas.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              {tipo === 'demanda' && (
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Coluna de população (opcional)</label>
                  <select
                    className="w-full border rounded-md px-2 py-2 text-sm bg-white"
                    value={colunaPop}
                    onChange={(e) => setColunaPop(e.target.value)}
                  >
                    <option value="">Nenhuma</option>
                    {colunas
                      .filter((c) => c !== coluna)
                      .map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end">
            <Button size="sm" onClick={adicionar} disabled={!!ocupado}>
              Adicionar e importar
            </Button>
          </div>
        </div>

        {/* Lista: rolagem interna (cerca de 8 linhas visíveis), cabeçalho fixo */}
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700">Arquivos cadastrados</h4>
          <span className="text-xs text-muted-foreground">{lista.length} arquivo(s)</span>
        </div>
        <div className="border rounded-md overflow-auto max-h-[320px]">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 sticky top-0 z-10">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-600 w-10">ID</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-600">Tipo</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-600">Descrição</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-600">Arquivo / coluna</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-600">Período</th>
                <th className="px-3 py-2 w-24" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {carregando && (
                <tr>
                  <td colSpan={6} className="px-3 py-3 text-muted-foreground">
                    Carregando…
                  </td>
                </tr>
              )}
              {!carregando && lista.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-3 text-muted-foreground">
                    Nenhum arquivo do sistema cadastrado.
                  </td>
                </tr>
              )}
              {lista.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-1 font-mono text-slate-500">{a.id}</td>
                  <td className="px-3 py-1 whitespace-nowrap">{nomeTipoArquivo(a.tipo)}</td>
                  <td className="px-3 py-1 min-w-[220px]">
                    {editando?.id === a.id ? (
                      <div className="flex items-center gap-1">
                        <Input
                          className="h-7 text-xs"
                          value={editando.descricao}
                          onChange={(e) => setEditando({ id: a.id, descricao: e.target.value })}
                          autoFocus
                        />
                        <button type="button" onClick={salvarDescricao} title="Salvar" className="p-1 text-emerald-600">
                          <Check className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => setEditando(null)} title="Cancelar" className="p-1 text-slate-500">
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="font-medium text-slate-700">{a.descricao}</span>
                    )}
                  </td>
                  <td className="px-3 py-1">
                    <span className="block font-mono text-[10px] text-slate-500 truncate max-w-[240px]" title={a.arquivo}>
                      {a.arquivo.split('/').pop()}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {a.formato === 'itens' ? 'lista de itens' : `coluna: ${a.coluna}`}
                      {a.tipo === 'demanda' && (a.coluna_pop ? ` · população: ${a.coluna_pop}` : ' · sem população')}
                    </span>
                  </td>
                  <td className="px-3 py-1 whitespace-nowrap">
                    {a.importado_em ? (
                      <>
                        <span className="text-emerald-700">
                          {a.formato === 'itens'
                            ? `${a.itens?.length ?? 0} itens · ${a.primeiro ?? '—'} a ${a.ultimo ?? 'fim do período'}${
                                a.tipo === 'capex'
                                  ? ` · ${(a.itens ?? [])
                                      .reduce((s, i) => s + i.valor, 0)
                                      .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })}`
                                  : ''
                              }`
                            : `${a.primeiro} a ${a.ultimo} (${a.meses} meses)`}
                        </span>
                        <span className="block text-[10px] text-slate-400">importado {fmtData(a.importado_em)}</span>
                      </>
                    ) : (
                      <span className="text-amber-700">não importado</span>
                    )}
                  </td>
                  <td className="px-3 py-1">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setEditando({ id: a.id, descricao: a.descricao })}
                        disabled={!!ocupado}
                        title="Editar descrição"
                        className="p-1 rounded hover:bg-slate-100 text-slate-600 disabled:opacity-40"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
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
                        title="Excluir"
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
        {ocupado && <p className="text-xs font-medium text-amber-700">{ocupado}</p>}
    </div>
  )
}
