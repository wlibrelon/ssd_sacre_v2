import { useState, useEffect, useMemo } from 'react'
import { listFiles, uploadFile, deleteFile } from '@/services/storage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Trash2, Upload, FileText, Search } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import { NativeSelect } from './NativeSelect'

export function GrupoUpload() {
  const [folder, setFolder] = useState('modelos')
  const [files, setFiles] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [busca, setBusca] = useState('')
  const [enviando, setEnviando] = useState<string | null>(null)
  const { toast } = useToast()

  const folders = [
    'modelos',
    'perdas',
    'demandas',
    'capex_estrategias',
    'opex_estrategias',
    'capex_perdas',
    'opex',
    'indicadores',
    'mapas_shape',
    'mapas_raster',
  ]

  // Extensões aceitas por pasta: shapefiles compactados (.zip) e rasters
  // GeoTIFF (.tif/.tiff) para os mapas dos modelos; CSV para as demais.
  const extensoesPorPasta: Record<string, string[]> = {
    mapas_shape: ['.zip'],
    mapas_raster: ['.tif', '.tiff'],
  }
  const extensoes = extensoesPorPasta[folder] || ['.csv']
  const extensaoValida = (nome: string) => extensoes.some((ext) => nome.toLowerCase().endsWith(ext))
  const rotuloTipo =
    folder === 'mapas_shape' ? 'Shape (.zip)' : folder === 'mapas_raster' ? 'Raster (.tif)' : 'CSV'

  const load = async () => {
    setLoading(true)
    const data = await listFiles('dados_brutos', folder)
    setFiles(
      data
        .filter((f: any) => extensaoValida(f.name))
        .sort((a: any, b: any) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })),
    )
    setLoading(false)
  }

  useEffect(() => {
    setBusca('')
    load()
  }, [folder])

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return t ? files.filter((f: any) => f.name.toLowerCase().includes(t)) : files
  }, [files, busca])

  // Upload de um ou vários arquivos de uma vez; no fim, um resumo.
  const handleUpload = async (e: any) => {
    const lista: File[] = Array.from(e.target.files || [])
    // Limpa o campo para poder escolher os mesmos arquivos de novo
    e.target.value = ''
    if (lista.length === 0) return
    const validos = lista.filter((f) => extensaoValida(f.name))
    const recusados = lista.length - validos.length
    if (validos.length === 0)
      return toast({ title: `Apenas arquivos ${extensoes.join(' / ')} são permitidos nesta pasta.`, variant: 'destructive' })

    const renomeados: string[] = []
    const erros: string[] = []
    let enviados = 0
    for (let i = 0; i < validos.length; i++) {
      const f = validos[i]
      setEnviando(`Enviando ${i + 1} de ${validos.length}: ${f.name}`)
      try {
        const r = await uploadFile('dados_brutos', folder, f)
        enviados++
        if (r.renomeado) renomeados.push(`${f.name} → ${r.nome}`)
      } catch (err: any) {
        erros.push(`${f.name}: ${err?.message ?? err}`)
      }
    }
    setEnviando(null)
    load()

    const partes = [`${enviados} de ${validos.length} arquivo(s) enviado(s).`]
    if (renomeados.length)
      partes.push(
        `${renomeados.length} renomeado(s) (o armazenamento não aceita acentos e alguns símbolos): ${renomeados.join('; ')}.`,
      )
    if (recusados) partes.push(`${recusados} ignorado(s) por não ser ${extensoes.join(' / ')}.`)
    if (erros.length) partes.push(`Erros: ${erros.join('; ')}`)
    toast({
      title: erros.length ? 'Envio concluído com erros' : 'Envio concluído',
      description: partes.join(' '),
      variant: erros.length ? 'destructive' : undefined,
    })
  }

  const handleDelete = async (fileName: string) => {
    if (!window.confirm(`Tem certeza que deseja remover o arquivo ${fileName}?`)) return
    try {
      await deleteFile('dados_brutos', `${folder}/${fileName}`)
      toast({ title: 'Arquivo removido' })
      load()
    } catch (err: any) {
      toast({ title: 'Erro ao remover', description: err.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-4 items-end bg-white p-4 border rounded shadow-sm">
        <div className="flex-1 w-full">
          <label className="text-sm font-semibold mb-1 block">Selecione a Pasta de Destino</label>
          <NativeSelect
            options={folders.map((f) => ({ value: f, label: f }))}
            value={folder}
            onChange={setFolder}
          />
        </div>
        <div className="relative w-full sm:w-auto">
          <input
            type="file"
            multiple
            accept={extensoes.join(',')}
            onChange={handleUpload}
            disabled={!!enviando}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 disabled:cursor-not-allowed"
            title={`Escolher um ou vários arquivos ${rotuloTipo}`}
          />
          <Button className="w-full" disabled={!!enviando}>
            <Upload className="w-4 h-4 mr-2" /> Upload {rotuloTipo}
          </Button>
        </div>
      </div>
      {enviando && <p className="text-xs font-medium text-amber-700">{enviando}</p>}

      <div className="border rounded-md bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b bg-muted">
          <span className="text-sm font-semibold">Arquivos disponíveis em "{folder}"</span>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              {busca.trim() ? `${filtrados.length} de ${files.length}` : files.length} arquivo(s)
            </span>
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar pelo nome…"
                className="h-7 w-52 pl-7 text-xs bg-white"
              />
            </div>
          </div>
        </div>
        {/* Lista com rolagem interna: a página não cresce com muitos arquivos */}
        <div className="max-h-[360px] overflow-y-auto">
          <table className="w-full text-xs text-left">
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={2} className="px-3 py-6 text-center text-muted-foreground">
                    Carregando...
                  </td>
                </tr>
              ) : filtrados.length > 0 ? (
                filtrados.map((f: any) => (
                  <tr key={f.name} className="border-t first:border-t-0 hover:bg-muted/30">
                    <td className="px-3 py-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 shrink-0 text-primary" />
                        <span className="truncate" title={f.name}>
                          {f.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-0.5 w-10 text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => handleDelete(f.name)}
                        title="Excluir"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      </Button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={2} className="px-3 py-6 text-center text-muted-foreground">
                    {files.length > 0
                      ? 'Nenhum arquivo com esse nome.'
                      : `Nenhum arquivo ${rotuloTipo} encontrado nesta pasta.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
