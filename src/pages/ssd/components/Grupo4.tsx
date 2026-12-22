import { CrudTable } from './CrudTable'

export function Grupo4() {
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Nome e descrição são opcionais. Sem nome, o cenário aparece pelo valor (ex.: "Meta de 25 %"); a descrição
        serve para registrar a origem do valor (plano, estudo, meta regulatória) e aparece na escolha do cenário.
      </p>
      <div className="grid grid-cols-1 gap-4 w-full">
        <CrudTable
          table="cenario_demanda"
          title="Cenário Demanda"
          pk="id_cd"
          cols={[
            { key: 'nome_cenario_demanda', label: 'Nome (opcional)' },
            { key: 'descricao', label: 'Descrição (opcional)' },
            { key: 'percentual', label: 'Crescimento populacional (% a.a.)' },
          ]}
        />
        <CrudTable
          table="cenario_consumo"
          title="Cenário Consumo"
          pk="id_cc"
          cols={[
            { key: 'nome_cenario_consumo', label: 'Nome (opcional)' },
            { key: 'descricao', label: 'Descrição (opcional)' },
            { key: 'vol_hab', label: 'Consumo per capita (L/hab./dia)' },
          ]}
        />
        <CrudTable
          table="cenario_perdas"
          title="Cenário Perdas"
          pk="id_cp"
          cols={[
            { key: 'nome_cenario_perdas', label: 'Nome (opcional)' },
            { key: 'descricao', label: 'Descrição (opcional)' },
            { key: 'percentual', label: 'Meta de perdas (%)' },
          ]}
        />
      </div>
    </div>
  )
}
