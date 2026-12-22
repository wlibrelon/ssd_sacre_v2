import { supabase } from '@/lib/supabase/client'

export const listFiles = async (bucket: string, folderPath: string) => {
  const { data, error } = await supabase.storage.from(bucket).list(folderPath, {
    limit: 1000,
    offset: 0,
    sortBy: { column: 'name', order: 'asc' },
  })
  if (error) {
    console.error(`Error listing files in ${bucket}/${folderPath}:`, error)
    return []
  }
  // supabase list might return empty folder placeholders like '.emptyFolderPlaceholder'
  return data.filter((f) => f.name !== '.emptyFolderPlaceholder')
}

/** Nome de arquivo aceito pelo armazenamento (Supabase Storage): sem acentos
 * nem cedilha (ex.: "Estagnação até 250.csv" → "Estagnacao ate 250.csv"); os
 * demais caracteres não permitidos viram "_" ("Invalid key" se ficarem). */
export const nomeArquivoSeguro = (nome: string) =>
  nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_ !\-.*'()&$@=;:+,]/g, '_')
    .replace(/_+/g, '_')

export const uploadFile = async (bucket: string, folderPath: string, file: File) => {
  const nome = nomeArquivoSeguro(file.name)
  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(`${folderPath}/${nome}`, file, { upsert: true })

  if (error) throw error
  return { ...data, nome, renomeado: nome !== file.name }
}

export const deleteFile = async (bucket: string, filePath: string) => {
  const { error } = await supabase.storage.from(bucket).remove([filePath])
  if (error) throw error
}
