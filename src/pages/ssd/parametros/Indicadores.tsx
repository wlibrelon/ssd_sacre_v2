import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { Pencil, Trash2, Plus, AlertTriangle } from 'lucide-react'
import { AJUDA_METRICA, COMBINACOES, METRICAS, nomeCombinacao, nomeMetrica } from '../indicadoresSimulacao'

// Indicadores para simulação: são gerais (a fonte vem do modelo). Cada um
// define como juntar as fontes no mesmo mês (combinação), como resumir o
// período (métrica) e o sentido usado na matriz de decisão.
type IndicadorRow = {
  id_indicador: number
  descricao: string
  campo_extra: string | null
  unidade: string | null
  metrica: string | null
  combinacao: string | null
  sentido: string | null
  limite: number | null
  limite_lado: string | null
}

export function Indicadores() {
  const [indicadores, setIndicadores] = useState<IndicadorRow[]>([])
  const [loading, setLoading] = useState(true)

  const [open, setOpen] = useState(false)
  const [formData, setFormData] = useState<any>({})
  const { toast } = useToast()

  useEffect(() => {
    loadIndicadores()
  }, [])

  const loadIndicadores = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('indicadores')
      .select('id_indicador, descricao, campo_extra, unidade, metrica, combinacao, sentido, limite, limite_lado')
      .order('descricao')
    if (!error && data) setIndicadores(data as IndicadorRow[])
    setLoading(false)
  }

  const handleSave = async () => {
    if (!formData.descricao)
      return toast({ title: 'Descrição é obrigatória', variant: 'destructive' })
    if (!formData.combinacao)
      return toast({ title: 'Escolha como combinar as fontes', variant: 'destructive' })
    if (!formData.metrica)
      return toast({ title: 'Escolha a métrica do período', variant: 'destructive' })
    if (!formData.sentido)
      return toast({ title: 'Escolha o sentido (maior ou menor é melhor)', variant: 'destructive' })

    const temLimite = formData.limite !== undefined && formData.limite !== null && String(formData.limite).trim() !== ''
    const limite = temLimite ? Number(String(formData.limite).replace(',', '.')) : null
    if (temLimite && !Number.isFinite(limite))
      return toast({ title: 'O limite de referência deve ser um número', variant: 'destructive' })
    if (formData.metrica === 'meses_limite' && !temLimite)
      return toast({ title: 'A métrica "Meses além do limite" exige um limite de referência', variant: 'destructive' })

    const payload = {
      descricao: formData.descricao,
      campo_extra: formData.campo_extra?.trim() || null,
      unidade: formData.unidade || null,
      combinacao: formData.combinacao,
      metrica: formData.metrica,
      sentido: formData.sentido,
      limite,
      limite_lado: temLimite ? formData.limite_lado || 'acima' : null,
      id_fonte: null, // indicador geral: a fonte vem do modelo
    }

    try {
      if (formData.id_indicador) {
        const { error } = await supabase
          .from('indicadores')
          .update(payload)
          .eq('id_indicador', formData.id_indicador)
        if (error) throw error
        toast({ title: 'Indicador atualizado' })
      } else {
        const { error } = await supabase.from('indicadores').insert(payload)
        if (error) throw error
        toast({ title: 'Indicador adicionado' })
      }
      setOpen(false)
      setFormData({})
      loadIndicadores()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err.message, variant: 'destructive' })
    }
  }

  const handleDelete = async (id: number) => {
    if (
      !confirm(
        'Excluir este indicador? Os arquivos e os dados importados dele em todos os modelos também serão excluídos.',
      )
    )
      return
    const { error } = await supabase.from('indicadores').delete().eq('id_indicador', id)
    if (error) {
      toast({ title: 'Erro ao excluir', description: error.message, variant: 'destructive' })
    } else {
      toast({ title: 'Indicador excluído' })
      loadIndicadores()
    }
  }

  return (
    <div className="space-y-4">
      {/* Filtro por fonte + Novo indicador */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-xs text-muted-foreground max-w-2xl">
          Indicadores gerais, usados em qualquer fonte. Os arquivos com os valores mensais são associados a cada
          modelo na Importação (botão "Indicadores"). Aqui se define como o indicador é calculado nos resultados da
          simulação.
        </p>

        <Dialog
          open={open}
          onOpenChange={(o) => {
            setOpen(o)
            if (!o) setFormData({})
          }}
        >
          <DialogTrigger asChild>
            <Button size="sm" onClick={() => setFormData({})}>
              <Plus className="w-4 h-4 mr-2" /> Novo Indicador
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{formData.id_indicador ? 'Editar' : 'Novo'} Indicador</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>Descrição</Label>
                <Input
                  placeholder="Ex: Turbidez da água"
                  value={formData.descricao || ''}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Coluna padrão no CSV (opcional)</Label>
                <Input
                  placeholder="Ex: turbidez"
                  value={formData.campo_extra || ''}
                  onChange={(e) => setFormData({ ...formData, campo_extra: e.target.value })}
                />
                <p className="text-[11px] text-muted-foreground">
                  Ao associar um arquivo a um modelo, a coluna com este nome já vem ligada ao indicador.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Unidade</Label>
                <Input
                  placeholder="Ex: NTU, mg/L, %"
                  value={formData.unidade || ''}
                  onChange={(e) => setFormData({ ...formData, unidade: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <Label>Combinação entre fontes (no mesmo mês)</Label>
                <Select
                  value={formData.combinacao || ''}
                  onValueChange={(v) => setFormData({ ...formData, combinacao: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    {COMBINACOES.map((c) => (
                      <SelectItem key={c.valor} value={c.valor}>
                        <span className="block">{c.nome}</span>
                        <span className="block text-[11px] text-muted-foreground">{c.exemplo}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Como juntar, em cada mês, os valores das fontes da simulação. Entram só as fontes que têm dados do
                  indicador.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Métrica do período</Label>
                  <Select
                    value={formData.metrica || ''}
                    onValueChange={(v) => setFormData({ ...formData, metrica: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      {METRICAS.map((m) => (
                        <SelectItem key={m.valor} value={m.valor}>
                          <span className="block">{m.nome}</span>
                          {AJUDA_METRICA[m.valor] && (
                            <span className="block text-[11px] text-muted-foreground">{AJUDA_METRICA[m.valor]}</span>
                          )}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Sentido</Label>
                  <Select
                    value={formData.sentido || ''}
                    onValueChange={(v) => setFormData({ ...formData, sentido: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="maior">Maior é melhor</SelectItem>
                      <SelectItem value="menor">Menor é melhor</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground -mt-2">
                A métrica resume a série mensal no valor usado nos resultados e na matriz de decisão; o sentido diz
                qual valor é melhor na comparação. "Meses além do limite" é sempre menor-melhor.
              </p>

              <div className="space-y-2">
                <Label>Limite de referência (opcional)</Label>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    type="number"
                    step="any"
                    placeholder={formData.unidade ? `Ex: 30 (${formData.unidade})` : 'Ex: 30'}
                    value={formData.limite ?? ''}
                    onChange={(e) => setFormData({ ...formData, limite: e.target.value })}
                  />
                  <Select
                    value={formData.limite_lado || 'acima'}
                    onValueChange={(v) => setFormData({ ...formData, limite_lado: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="acima">Ultrapassa quando acima</SelectItem>
                      <SelectItem value="abaixo">Ultrapassa quando abaixo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Valor admissível (ex.: rebaixamento máximo pela outorga ou pela posição das bombas). Com ele, os
                  resultados contam os meses além do limite.
                </p>
              </div>
            </div>
            <Button onClick={handleSave} className="w-full">
              Salvar
            </Button>
          </DialogContent>
        </Dialog>
      </div>

      {/* Tabela de indicadores */}
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Descrição</TableHead>
              <TableHead>Unidade</TableHead>
              <TableHead>Combinação entre fontes</TableHead>
              <TableHead>Métrica</TableHead>
              <TableHead>Sentido</TableHead>
              <TableHead>Limite</TableHead>
              <TableHead>Coluna padrão</TableHead>
              <TableHead className="w-[100px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-4 text-muted-foreground">
                  Carregando...
                </TableCell>
              </TableRow>
            )}
            {!loading &&
              indicadores.map((ind) => (
                <TableRow key={ind.id_indicador}>
                  <TableCell className="font-medium">
                    {ind.descricao}
                    {(!ind.combinacao || !ind.metrica || !ind.sentido) && (
                      <span className="mt-0.5 flex items-center gap-1 text-[11px] font-normal text-amber-700">
                        <AlertTriangle className="w-3 h-3" /> cadastro incompleto — edite para completar
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {ind.unidade ? (
                      <span className="text-xs bg-slate-100 px-2 py-0.5 rounded">
                        {ind.unidade}
                      </span>
                    ) : (
                      <span className="text-slate-300">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{nomeCombinacao(ind.combinacao)}</TableCell>
                  <TableCell className="text-xs">{nomeMetrica(ind.metrica)}</TableCell>
                  <TableCell className="text-xs">
                    {ind.sentido === 'maior' ? 'Maior é melhor' : ind.sentido === 'menor' ? 'Menor é melhor' : '—'}
                  </TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {ind.limite !== null && ind.limite !== undefined
                      ? `${ind.limite_lado === 'abaixo' ? '<' : '>'} ${Number(ind.limite).toLocaleString('pt-BR')}${
                          ind.unidade ? ` ${ind.unidade}` : ''
                        }`
                      : '—'}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{ind.campo_extra || '—'}</TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          setFormData(ind)
                          setOpen(true)
                        }}
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive"
                        onClick={() => handleDelete(ind.id_indicador)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            {!loading && indicadores.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-4 text-muted-foreground">
                  Nenhum indicador encontrado.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
