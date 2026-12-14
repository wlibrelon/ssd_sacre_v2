// Apresentação da estrutura do SSD no início de /ssd/cenarios: os quatro
// critérios que compõem uma simulação. Ao passar o mouse (ou tocar, ou focar
// com o teclado) em cada módulo, um balão mostra o detalhamento e exemplos.
import { useState, type ReactNode } from 'react'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'

type Modulo = {
  numero: number
  titulo: string
  descricao: string
  exemplos: string
  cor: string // cor do bloco
  corClara: string // fundo dos exemplos
  corTextoClaro: string // texto sobre o fundo claro
}

const SETA = '#7f7f7f'

function BlocoModulo({ m, className }: { m: Modulo; className?: string }) {
  const [aberto, setAberto] = useState(false)
  return (
    <HoverCard open={aberto} onOpenChange={setAberto} openDelay={80} closeDelay={120}>
      <HoverCardTrigger asChild>
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className={`flex items-center rounded-md px-4 py-3 text-left font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
            className ?? ''
          }`}
          style={{ backgroundColor: m.cor }}
          aria-label={`${m.numero}. ${m.titulo} — ver detalhes`}
        >
          <span className="text-sm md:text-base leading-snug">
            {m.numero}. {m.titulo}
          </span>
        </button>
      </HoverCardTrigger>
      <HoverCardContent side="bottom" align="start" className="w-80 p-0 overflow-hidden">
        <div className="px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: m.cor }}>
          {m.numero}. {m.titulo}
        </div>
        <div className="space-y-3 p-4">
          <p className="text-sm text-slate-700">{m.descricao}</p>
          <div className="rounded-md px-3 py-2 text-xs" style={{ backgroundColor: m.corClara, color: m.corTextoClaro }}>
            {m.exemplos}
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}

const SetaDireita = () => (
  <svg width="28" height="14" viewBox="0 0 28 14" className="shrink-0 self-center" aria-hidden="true">
    <line x1="0" y1="7" x2="22" y2="7" stroke={SETA} strokeWidth="2" />
    <path d="M20 2 L27 7 L20 12 Z" fill={SETA} />
  </svg>
)

const SetaBaixo = () => (
  <svg width="14" height="18" viewBox="0 0 14 18" className="ml-6" aria-hidden="true">
    <line x1="7" y1="0" x2="7" y2="12" stroke={SETA} strokeWidth="2" />
    <path d="M2 10 L7 17 L12 10 Z" fill={SETA} />
  </svg>
)

export function FluxoSimulacao({ fontes }: { fontes?: string[] }) {
  const listaFontes =
    fontes && fontes.length > 0 ? fontes.join(', ') : 'Rio Batalha, Sistema Aquífero Guarani, Sistema Aquífero Bauru'

  const modulos: Modulo[] = [
    {
      numero: 1,
      titulo: 'Fontes de água para o abastecimento atual e futuro',
      descricao: 'Escolha quais mananciais atenderão o sistema hoje e no futuro.',
      exemplos: `Fontes disponíveis: ${listaFontes}.`,
      cor: '#0e7490',
      corClara: '#cfeaf5',
      corTextoClaro: '#164e63',
    },
    {
      numero: 2,
      titulo: 'Estratégias para o Abastecimento de Água',
      descricao:
        'Selecione intervenções nas fontes de água que modificam a disponibilidade hídrica, ou mantenha a condição atual.',
      exemplos: 'Exemplos de ações que compõem uma estratégia: barraginhas, mais poços, manter captação atual, etc.',
      cor: '#7f7f7f',
      corClara: '#f1f1f1',
      corTextoClaro: '#404040',
    },
    {
      numero: 3,
      titulo: 'Cenários que influenciam a disponibilidade hídrica',
      descricao: 'Escolha avaliar as incertezas atuais ou futuras que afetam os mananciais considerados para o abastecimento.',
      exemplos: 'Exemplos de cenários: mudanças do clima, ocupação, captações de outros usuários.',
      cor: '#0b2361',
      corClara: '#d6e2f8',
      corTextoClaro: '#0b2361',
    },
    {
      numero: 4,
      titulo: 'Configurações do sistema de água',
      descricao:
        'Especifique as condições atuais e futuras do sistema de abastecimento, em relação à demanda hídrica, permitindo avaliar incertezas no seu crescimento.',
      exemplos: 'Exemplos de configurações: população atendida, consumo per capita, perdas.',
      cor: '#843c0c',
      corClara: '#fbe3d6',
      corTextoClaro: '#6b2f08',
    },
  ]
  const [m1, m2, m3, m4] = modulos

  const Chave = ({ children }: { children: ReactNode }) => (
    <div className="mt-1">
      {/* chave horizontal "}" deitada, abrangendo os quatro módulos */}
      <svg viewBox="0 0 1000 24" preserveAspectRatio="none" className="h-5 w-full" aria-hidden="true">
        <path
          d="M2 2 Q2 12 14 12 L486 12 Q500 12 500 22 Q500 12 514 12 L986 12 Q998 12 998 2"
          fill="none"
          stroke={SETA}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="text-center text-sm text-slate-700">{children}</div>
    </div>
  )

  return (
    <div className="mt-4 rounded-xl border bg-white p-4 md:p-5">
      <p className="mb-3 text-sm text-slate-700">
        Para isso, você precisará <strong>definir alguns critérios</strong>
        <span className="text-muted-foreground"> — passe o mouse sobre cada etapa para ver o detalhamento</span>:
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        {/* Fontes, estratégias e cenários: a parte que vem dos modelos importados */}
        <div className="flex-1 rounded-lg border-2 border-dashed border-slate-300 p-3">
          <BlocoModulo m={m1} className="w-full" />
          <SetaBaixo />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
            <BlocoModulo m={m2} className="flex-1" />
            <span className="hidden sm:flex">
              <SetaDireita />
            </span>
            <BlocoModulo m={m3} className="flex-1" />
          </div>
        </div>
        <span className="hidden lg:flex">
          <SetaDireita />
        </span>
        <BlocoModulo m={m4} className="lg:w-64" />
      </div>

      <Chave>
        Cada combinação de <strong>1. fontes + 2. estratégias + 3. cenários + 4. configurações</strong> gera uma{' '}
        <strong>simulação</strong>. Após a construção da simulação, você pode <strong>ver os resultados</strong> e{' '}
        <strong>comparar com outras simulações</strong>.
      </Chave>
    </div>
  )
}
