// Apresentação da estrutura do SSD no início de /ssd/cenarios: os quatro
// critérios que compõem uma simulação. Ao passar o mouse (ou tocar, ou focar
// com o teclado) em cada módulo, um balão mostra o detalhamento e exemplos.
//
// No topo, a pergunta do gestor define a ordem de montagem (cenários ou
// estratégias primeiro) — escolha de cada usuário, com um padrão geral. Os
// exemplos vêm do próprio cadastro (3 de cada), para que a explicação se
// adapte a outras regiões e dados.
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
      <HoverCardContent
        side="bottom"
        align="start"
        className="w-80 p-0 overflow-hidden border-t-4"
        style={{ borderTopColor: m.cor }}
      >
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

export type OrdemMontagem = 'cenarios' | 'estrategias'

export type ExemplosFluxo = {
  fontes: string[]
  cenarios: string[]
  estrategias: string[]
  configuracoes: string[]
}

const PERGUNTAS: { ordem: OrdemMontagem; pergunta: string; caminho: string; explicacao: string }[] = [
  {
    ordem: 'cenarios',
    pergunta: 'Qual a melhor estratégia para um futuro específico?',
    caminho: 'Cenários → Estratégias',
    explicacao: 'Primeiro você define o futuro (o que não controla) e depois procura as melhores respostas para ele.',
  },
  {
    ordem: 'estrategias',
    pergunta: 'Minhas estratégias resistem aos futuros possíveis?',
    caminho: 'Estratégias → Cenários',
    explicacao:
      'Primeiro você escolhe o que pode fazer e depois testa contra os futuros possíveis — compare as simulações gravadas para ver qual estratégia é mais robusta.',
  },
]

// Lista de exemplos do cadastro; sem cadastro, um texto genérico
const listar = (itens: string[] | undefined, generico: string) =>
  itens && itens.length > 0 ? itens.join('; ') + (itens.length >= 3 ? '…' : '') : generico

export function FluxoSimulacao({
  exemplos,
  ordem = 'cenarios',
  ordemPadrao = 'cenarios',
  escolhaPropria = false,
  onOrdem,
  onDefinirPadrao,
}: {
  exemplos?: ExemplosFluxo
  ordem?: OrdemMontagem
  ordemPadrao?: OrdemMontagem
  escolhaPropria?: boolean
  onOrdem?: (o: OrdemMontagem) => void
  onDefinirPadrao?: (o: OrdemMontagem) => void
}) {
  const modulos: Modulo[] = [
    {
      numero: 1,
      titulo: 'Fontes de água para o abastecimento atual e futuro',
      descricao: 'Escolha quais mananciais atenderão o sistema hoje e no futuro.',
      exemplos: `Fontes cadastradas: ${listar(exemplos?.fontes, 'rios, represas, aquíferos')}`,
      cor: '#0e7490',
      corClara: '#cfeaf5',
      corTextoClaro: '#164e63',
    },
    {
      numero: 2,
      titulo: 'Cenários que influenciam a disponibilidade hídrica',
      descricao: 'Escolha avaliar as incertezas atuais ou futuras que afetam os mananciais considerados para o abastecimento.',
      exemplos: `Exemplos do cadastro: ${listar(exemplos?.cenarios, 'mudanças do clima, ocupação, captações de outros usuários')}`,
      cor: '#0b2361',
      corClara: '#d6e2f8',
      corTextoClaro: '#0b2361',
    },
    {
      numero: 3,
      titulo: 'Estratégias para o Abastecimento de Água',
      descricao:
        'Selecione intervenções nas fontes de água que modificam a disponibilidade hídrica, ou mantenha a condição atual.',
      exemplos: `Exemplos de ações do cadastro: ${listar(exemplos?.estrategias, 'barraginhas, mais poços, manter captação atual')}`,
      cor: '#7f7f7f',
      corClara: '#f1f1f1',
      corTextoClaro: '#404040',
    },
    {
      numero: 4,
      titulo: 'Configurações do sistema de água',
      descricao:
        'Especifique as condições atuais e futuras do sistema de abastecimento, em relação à demanda hídrica, permitindo avaliar incertezas no seu crescimento.',
      exemplos: `Exemplos do cadastro: ${listar(exemplos?.configuracoes, 'população atendida, consumo per capita, perdas')}`,
      cor: '#843c0c',
      corClara: '#fbe3d6',
      corTextoClaro: '#6b2f08',
    },
  ]
  // Numeração e posição seguem a ordem escolhida
  const [m1, mCen, mEst, m4] = modulos
  const estrategiasPrimeiro = ordem === 'estrategias'
  const m2 = { ...(estrategiasPrimeiro ? mEst : mCen), numero: 2 }
  const m3 = { ...(estrategiasPrimeiro ? mCen : mEst), numero: 3 }
  const nome2 = estrategiasPrimeiro ? 'estratégias' : 'cenários'
  const nome3 = estrategiasPrimeiro ? 'cenários' : 'estratégias'
  const atual = PERGUNTAS.find((p) => p.ordem === ordem)!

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
      {/* Pergunta do gestor: define a ordem de montagem */}
      <div id="pergunta-gestor" className="mb-4 scroll-mt-24">
        <p className="mb-2 text-sm font-semibold text-slate-800">O que você quer responder com a simulação?</p>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2" role="radiogroup">
          {PERGUNTAS.map((p) => {
            const ativa = p.ordem === ordem
            return (
              <button
                key={p.ordem}
                type="button"
                role="radio"
                aria-checked={ativa}
                onClick={() => onOrdem?.(p.ordem)}
                className={`rounded-lg border-2 px-3 py-2 text-left transition-colors ${
                  ativa ? 'border-primary bg-primary/5' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${
                      ativa ? 'border-primary bg-primary' : 'border-slate-300'
                    }`}
                  />
                  <span>
                    <span className="block text-sm font-medium text-slate-800">{p.pergunta}</span>
                    <span className="block text-[11px] text-slate-500">
                      Montagem: {p.caminho}
                      {p.ordem === ordemPadrao ? ' · padrão geral' : ''}
                    </span>
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {atual.explicacao}
          {!escolhaPropria && ' (usando o padrão geral — clique numa opção para escolher a sua).'}
          {onDefinirPadrao && ordem !== ordemPadrao && (
            <>
              {' '}
              <button
                type="button"
                className="text-primary underline-offset-2 hover:underline"
                onClick={() => onDefinirPadrao(ordem)}
              >
                Usar como padrão geral
              </button>
            </>
          )}
        </p>
      </div>

      <p className="mb-3 text-sm text-slate-700">
        Para isso, você precisará <strong>definir alguns critérios</strong>
        <span className="text-muted-foreground"> — passe o mouse sobre cada etapa para ver o detalhamento</span>:
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        {/* Fontes, cenários e estratégias (na ordem escolhida): a parte que vem dos modelos importados */}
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
        Cada combinação de{' '}
        <strong>
          1. fontes + 2. {nome2} + 3. {nome3} + 4. configurações
        </strong>{' '}
        gera uma{' '}
        <strong>simulação</strong>. Após a construção da simulação, você pode <strong>ver os resultados</strong> e{' '}
        <strong>comparar com outras simulações</strong>.
      </Chave>
    </div>
  )
}
