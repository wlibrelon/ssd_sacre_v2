import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase/client'
import { getTable, insertRow, deleteRow, updateRow } from '@/services/ssd'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Trash2, Edit2, Save, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

// Campo de nome das tabelas cujos nomes compõem as combinações dos modelos:
// renomear atualiza modelos, listas e simulações gravadas (gatilhos no banco).
const CAMPO_NOME_COMBINACAO: Record<string, string> = {
  cenarios: 'cenarios',
  tipos_cenarios: 'descricao',
  acoes: 'descricao',
}

/** Mensagem do banco (gatilhos de consistência, restrições) para o usuário */
const mensagemErro = (error: any) => {
  const msg = String(error?.message || error || 'Erro desconhecido')
  if (/foreign key|violates foreign key/i.test(msg)) return 'O registro está em uso em outra tabela e não pode ser alterado/excluído.'
  return msg
}

export function CrudTable({ table, title, cols, pk, filter, onSelect, selectedId }: any) {
  const [data, setData] = useState<any[]>([])
  const [form, setForm] = useState<any>({})
  const [editId, setEditId] = useState<any>(null)
  const [editForm, setEditForm] = useState<any>({})

  const load = async () => {
    let q = supabase.from(table).select('*')
    if (filter && filter.val) {
      q = q.eq(filter.col, filter.val)
    }
    const { data: res } = await q
    setData(res || [])
  }

  useEffect(() => {
    load()
  }, [table, filter?.val])

  const handleAdd = async () => {
    const newRow = { ...form }
    if (filter && filter.val) newRow[filter.col] = filter.val
    const error = await insertRow(table, newRow)
    if (error) return toast.error(mensagemErro(error))
    setForm({})
    load()
  }

  const handleDelete = async (id: any) => {
    if (window.confirm('Você tem certeza? Esta ação não pode ser desfeita.')) {
      const error = await deleteRow(table, pk, id)
      if (error) return toast.error(mensagemErro(error), { duration: 8000 })
      load()
    }
  }

  const startEdit = (row: any) => {
    setEditId(row[pk])
    setEditForm(row)
  }

  const cancelEdit = () => {
    setEditId(null)
    setEditForm({})
  }

  const handleUpdate = async () => {
    const { [pk]: _, ...payload } = editForm
    const campoNome = CAMPO_NOME_COMBINACAO[table]
    const anterior = data.find((r) => r[pk] === editId)
    const error = await updateRow(table, pk, editId, payload)
    if (error) return toast.error(mensagemErro(error), { duration: 8000 })
    if (campoNome && anterior && String(anterior[campoNome] ?? '').trim() !== String(payload[campoNome] ?? '').trim())
      toast.success('Nome alterado. Os modelos, as listas de simulação e as simulações gravadas foram atualizados.')
    setEditId(null)
    load()
  }

  return (
    <div className="space-y-4 bg-white p-4 rounded-lg shadow border">
      <h3 className="font-semibold text-lg">{title}</h3>
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {cols.map((c: any) => (
            <Input
              key={c.key}
              placeholder={c.label}
              value={form[c.key] || ''}
              onChange={(e) => setForm({ ...form, [c.key]: e.target.value })}
            />
          ))}
        </div>
        <Button onClick={handleAdd} className="w-full sm:w-auto">
          Adicionar
        </Button>
      </div>
      <div className="overflow-y-auto max-h-[300px] border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              {cols.map((c: any) => (
                <TableHead key={c.key}>{c.label}</TableHead>
              ))}
              <TableHead className="w-24 text-center">Operações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row) => (
              <TableRow
                key={row[pk]}
                onClick={() => onSelect && onSelect(row[pk])}
                className={cn(
                  onSelect ? 'cursor-pointer transition-colors hover:bg-muted/50' : '',
                  onSelect && selectedId === row[pk] ? 'bg-muted' : '',
                )}
              >
                {cols.map((c: any) => (
                  <TableCell key={c.key} className="py-2 text-sm">
                    {editId === row[pk] ? (
                      <Input
                        value={editForm[c.key] === null ? '' : editForm[c.key]}
                        onChange={(e) => setEditForm({ ...editForm, [c.key]: e.target.value })}
                        className="h-8"
                      />
                    ) : typeof row[c.key] === 'boolean' ? (
                      row[c.key] ? (
                        'Sim'
                      ) : (
                        'Não'
                      )
                    ) : (
                      row[c.key]
                    )}
                  </TableCell>
                ))}
                <TableCell className="py-2 flex gap-1 justify-center">
                  {editId === row[pk] ? (
                    <>
                      <Button variant="ghost" size="icon" onClick={handleUpdate} title="Salvar">
                        <Save className="w-4 h-4 text-green-600" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={cancelEdit} title="Cancelar">
                        <X className="w-4 h-4 text-gray-500" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => startEdit(row)}
                        title="Editar"
                      >
                        <Edit2 className="w-4 h-4 text-blue-500" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(row[pk])}
                        title="Excluir"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
