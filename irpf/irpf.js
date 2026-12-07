// Calculadora de IRPF: declaração completa ou simplificada

// As regras e as tabelas vêm de js/irpf.js; o arredondamento, de js/folha.js;
// moeda e máscara, de js/utils.js; o stepper, de js/ui.js. Todos são
// carregados antes deste arquivo.

const VALOR_MAXIMO_IRPF = 100000000 // R$ 100 milhões: acima disso é engano
const MAXIMO_DEPENDENTES = 20

// Rendimentos acima disso podem cair no imposto mínimo (Lei 9.250/1995, art.
// 16-A), que esta calculadora não apura.
const LIMITE_ALTAS_RENDAS = 600000

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const SINAL_NEGATIVO = /[-−–—]/

const NOMES_DOS_MODELOS = { simplificada: 'Simplificada', completa: 'Completa' }

const erroNoCampo = (campo, mensagem) => ({ erro: { campo, mensagem } })

/**
 * Valor em reais digitado no campo, ou o erro. Vazio vale 0, a não ser que
 * o campo seja obrigatório. `nome` vem com artigo: "o PGBL".
 */
function lerValor(texto, campo, nome, { obrigatorio = false } = {}) {
  const numero = typeof texto === 'number'
  const bruto = numero ? String(texto) : String(texto ?? '')
  if (numero ? texto < 0 : SINAL_NEGATIVO.test(bruto)) {
    return erroNoCampo(campo, `Confira ${nome}: o valor não pode ser negativo.`)
  }
  const valor = parseLocaleNumber(numero ? texto : bruto)
  if (obrigatorio && !(valor > 0)) {
    return erroNoCampo(campo, `Informe ${nome}.`)
  }
  if (valor > VALOR_MAXIMO_IRPF) {
    return erroNoCampo(campo, `Confira ${nome}: o valor é alto demais.`)
  }
  return { valor: Math.max(0, valor) }
}

/** Número inteiro de dependentes entre 0 e o máximo, ou o erro. */
function lerDependentes(texto) {
  const limpo = String(texto ?? '').trim()
  const valor = limpo === '' ? 0 : Number(limpo)
  if (!Number.isInteger(valor) || valor < 0 || valor > MAXIMO_DEPENDENTES) {
    return erroNoCampo(
      'irDependentes',
      `Os dependentes vão de 0 a ${MAXIMO_DEPENDENTES}, sem fração.`,
    )
  }
  return { valor }
}

/**
 * Do texto do formulário à comparação dos modelos. Devolve `{ erro }` ou o
 * resultado de compararModelos() com os avisos da simulação.
 *
 * `instrucao` é a lista de textos dos campos de instrução: o do titular e um
 * por dependente. `aposentado` é a opção de aposentado ou pensionista.
 */
function simularIRPF(entrada) {
  const campos = [
    ['rendimentos', 'irRendimentos', 'os rendimentos tributáveis do ano', true],
    ['previdencia', 'irPrevidencia', 'a previdência oficial'],
    ['irrf', 'irIrrf', 'o imposto retido na fonte'],
    ['medicas', 'irMedicas', 'as despesas médicas'],
    ['pensao', 'irPensao', 'a pensão alimentícia'],
    ['pgbl', 'irPgbl', 'o PGBL'],
  ]
  const valores = {}
  for (const [chave, campo, nome, obrigatorio] of campos) {
    const lido = lerValor(entrada[chave], campo, nome, { obrigatorio })
    if (lido.erro) return lido
    valores[chave] = lido.valor
  }

  const dependentes = lerDependentes(entrada.dependentes)
  if (dependentes.erro) return dependentes

  const instrucao = []
  for (const [i, texto] of (entrada.instrucao ?? []).entries()) {
    const nome =
      i === 0 ? 'a sua despesa com instrução' : `a instrução do dependente ${i}`
    const lido = lerValor(texto, `irInstrucao${i}`, nome)
    if (lido.erro) return lido
    instrucao.push(lido.valor)
  }

  const { rendimentos } = valores
  if (valores.irrf > rendimentos) {
    return erroNoCampo(
      'irIrrf',
      'O imposto retido não pode passar dos rendimentos.',
    )
  }
  if (valores.previdencia > rendimentos) {
    return erroNoCampo(
      'irPrevidencia',
      'A previdência oficial não pode passar dos rendimentos.',
    )
  }

  const comparacao = compararModelos({
    ...valores,
    dependentes: dependentes.valor,
    instrucao,
    aposentado: entrada.aposentado === true,
  })
  return { ...comparacao, avisos: avisosDaSimulacao(comparacao) }
}

/** Avisos sobre o que a conta limitou ou deixou de fora. */
function avisosDaSimulacao({ completa }) {
  const avisos = []
  if (completa.pgblSemPrevidencia) {
    avisos.push(
      'O PGBL só é dedutível para quem contribui ao INSS ou a regime próprio, ou recebe aposentadoria ou pensão de um deles. Sem previdência oficial informada, ele ficou de fora; se você é aposentado ou pensionista, marque a opção abaixo do campo do PGBL.',
    )
  } else if (completa.pgblInformado > completa.itens.pgbl) {
    avisos.push(
      `O PGBL passou de 12% dos rendimentos: entram ${formatCurrency(completa.itens.pgbl)}.`,
    )
  }
  if (completa.rendimentos > LIMITE_ALTAS_RENDAS) {
    avisos.push(
      `Com mais de ${formatCurrency(LIMITE_ALTAS_RENDAS)} no ano, somados os exclusivos e parte dos isentos, pode haver o imposto mínimo das altas rendas, que esta conta não inclui.`,
    )
  }
  return avisos
}

/** Saldo com sinal: "+R$ 612,99" a restituir, "−R$ 370,87" a pagar. */
function formatarSaldo(saldo) {
  if (saldo > 0) return `+${formatCurrency(saldo)}`
  if (saldo < 0) return `−${formatCurrency(-saldo)}`
  return formatCurrency(0)
}

/** Manchete do resultado: título, valor em destaque e contexto. */
function manchete({
  recomendado,
  empate,
  economia,
  saldo,
  simplificada,
  completa,
}) {
  const nome = NOMES_DOS_MODELOS[recomendado]
  const escolhido = recomendado === 'completa' ? completa : simplificada
  const outro = recomendado === 'completa' ? 'simplificada' : 'completa'

  let titulo = `${nome}: nada a pagar nem a restituir`
  if (saldo > 0) titulo = `${nome}: restituição de`
  if (saldo < 0) titulo = `${nome}: imposto a pagar de`

  const devido = formatCurrency(escolhido.impostoDevido)
  const contexto = empate
    ? `Os dois modelos dão o mesmo imposto devido, de ${devido}. A simplificada é mais fácil de preencher.`
    : `Imposto devido de ${devido}, ${formatCurrency(economia)} a menos que na ${outro}.`

  return { titulo, valor: formatCurrency(Math.abs(saldo)), contexto }
}

/** Linhas da tabela progressiva: [faixa da base, alíquota, dedução]. */
function linhasDaTabelaAnual() {
  const faixas = TABELA_IRPF_ANUAL.faixas
  return faixas.map(({ ate, aliquota, deducao }, i) => {
    const anterior = faixas[i - 1]
    let faixa = `Até ${formatCurrency(ate)}`
    if (anterior && ate === Infinity)
      faixa = `Acima de ${formatCurrency(anterior.ate)}`
    else if (anterior) {
      faixa = `De ${formatCurrency(anterior.ate + 0.01)} a ${formatCurrency(ate)}`
    }
    return [
      faixa,
      aliquota === 0 ? 'isento' : formatPercent(aliquota * 100, 1),
      deducao === 0 ? '—' : formatCurrency(deducao),
    ]
  })
}

/** Linhas do redutor anual: [rendimentos, redução]. */
function linhasDoRedutor() {
  const r = REDUTOR_IRPF_ANUAL
  return [
    [
      `Até ${formatCurrency(r.isencaoAte)}`,
      `Até ${formatCurrency(r.reducaoMaxima)}, o que zera o imposto da simplificada`,
    ],
    [
      `De ${formatCurrency(r.isencaoAte + 0.01)} a ${formatCurrency(r.limiteSuperior - 0.01)}`,
      `${formatCurrency(r.parcelaFixa)} − ${formatNumber(r.coeficiente, 6)} × rendimentos`,
    ],
    [`A partir de ${formatCurrency(r.limiteSuperior)}`, 'sem redução'],
  ]
}

/** Linhas dos limites de dedução: [dedução, limite anual]. */
function linhasDosLimites() {
  const d = DEDUCOES_IRPF
  return [
    [
      'Desconto simplificado',
      `${formatPercent(d.simplificadoPercentual * 100, 0)} dos rendimentos, até ${formatCurrency(d.simplificadoLimite)}`,
    ],
    ['Dependente', `${formatCurrency(d.dependente)} por dependente`],
    ['Instrução', `${formatCurrency(d.instrucaoPorPessoa)} por pessoa`],
    ['Despesas médicas', 'sem limite'],
    ['Pensão alimentícia judicial', 'sem limite'],
    ['Previdência oficial', 'sem limite'],
    ['PGBL', `${formatPercent(d.pgblPercentual * 100, 0)} dos rendimentos`],
  ]
}

function irpfWebMCPTools() {
  const dinheiro = { type: 'number' }
  const valor = {
    ...dinheiro,
    minimum: 0,
    maximum: VALOR_MAXIMO_IRPF,
    description: 'Em reais no ano.',
  }
  const texto = { type: 'string' }
  const booleano = { type: 'boolean' }
  const apuracao = {
    rendimentos: dinheiro,
    deducoes: dinheiro,
    base: dinheiro,
    imposto_tabela: dinheiro,
    redutor: dinheiro,
    imposto_devido: dinheiro,
    saldo: {
      ...dinheiro,
      description: 'Positivo = restituição. Negativo = imposto a pagar.',
    },
  }

  return [
    defineWebMCPTool({
      name: 'calcular_irpf',
      title: 'Comparar declarações do IRPF',
      description:
        'Compara a declaração completa e a simplificada de 2027, ano-calendário 2026. Calcula o imposto devido e o saldo a pagar ou restituir em reais.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          rendimentos: {
            ...valor,
            exclusiveMinimum: 0,
            description: 'Rendimentos tributáveis em reais no ano.',
          },
          previdencia_oficial: valor,
          irrf: valor,
          dependentes: {
            type: 'integer',
            minimum: 0,
            maximum: MAXIMO_DEPENDENTES,
            default: 0,
          },
          despesas_medicas: valor,
          instrucao: {
            type: 'array',
            items: valor,
            maxItems: MAXIMO_DEPENDENTES + 1,
            description:
              'Despesa de instrução do titular, seguida da de cada dependente, em reais no ano. Use zero para uma pessoa sem despesa. A lista pode ter até 1 + dependentes itens.',
          },
          pensao_alimenticia: valor,
          pgbl: valor,
          aposentado_ou_pensionista: {
            ...booleano,
            default: false,
            description:
              'Recebe aposentadoria ou pensão do INSS ou de regime próprio.',
          },
        },
        ['rendimentos'],
      ),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          resultado: toolObjectSchema({
            recomendado: { type: 'string', enum: ['simplificada', 'completa'] },
            empate: booleano,
            economia: dinheiro,
            irrf: dinheiro,
            saldo: apuracao.saldo,
            simplificada: toolObjectSchema({
              ...apuracao,
              desconto_no_limite: booleano,
            }),
            completa: toolObjectSchema({
              ...apuracao,
              itens: toolObjectSchema({
                previdencia: dinheiro,
                dependentes: dinheiro,
                medicas: dinheiro,
                instrucao: dinheiro,
                pensao: dinheiro,
                pgbl: dinheiro,
              }),
            }),
            avisos: { type: 'array', items: texto },
          }),
        },
        [],
      ),
      execute(input) {
        const { dependentes = 0, instrucao = [] } = input
        if (instrucao.length > dependentes + 1) {
          return {
            aviso:
              'Informe uma despesa de instrução por pessoa, começando pelo titular e seguida pelos dependentes informados.',
          }
        }
        const s = simularIRPF({
          rendimentos: input.rendimentos,
          previdencia: input.previdencia_oficial,
          irrf: input.irrf,
          dependentes,
          medicas: input.despesas_medicas,
          instrucao,
          pensao: input.pensao_alimenticia,
          pgbl: input.pgbl,
          aposentado: input.aposentado_ou_pensionista,
        })
        if (s.erro) return { aviso: s.erro.mensagem }

        const formatarModelo = (modelo) => ({
          rendimentos: asShown(modelo.rendimentos),
          deducoes: asShown(modelo.deducoes),
          base: asShown(modelo.base),
          imposto_tabela: asShown(modelo.impostoTabela),
          redutor: asShown(modelo.redutor),
          imposto_devido: asShown(modelo.impostoDevido),
          saldo: asShown(modelo.saldo),
        })
        const { completa, simplificada } = s
        return {
          resultado: {
            recomendado: s.recomendado,
            empate: s.empate,
            economia: asShown(s.economia),
            irrf: asShown(s.irrf),
            saldo: asShown(s.saldo),
            simplificada: {
              ...formatarModelo(simplificada),
              desconto_no_limite: simplificada.descontoNoLimite,
            },
            completa: {
              ...formatarModelo(completa),
              itens: Object.fromEntries(
                Object.entries(completa.itens).map(([item, valor]) => [
                  item,
                  asShown(valor),
                ]),
              ),
            },
            avisos: s.avisos,
          },
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('irForm')
    if (!form) return

    const result = byId('irResults')
    const empty = byId('irEmpty')
    const errorBox = byId('irError')
    const dependentes = byId('irDependentes')
    const instrucaoBox = byId('irInstrucaoDependentes')

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    // Máscara em todos os campos de valor, inclusive os criados depois.
    form.addEventListener('input', (event) => {
      const input = event.target
      if (input.getAttribute('inputmode') !== 'decimal') return
      // Com sinal negativo o texto fica como está, para a validação ver.
      if (SINAL_NEGATIVO.test(input.value)) return
      applyMoneyMask(input, { symbol: false })
    })

    /** Campo de instrução do dependente `n`, no padrão dos outros. */
    function campoDeInstrucao(n) {
      const field = document.createElement('div')
      field.className = 'field'
      field.innerHTML = `
        <label class="field__label" for="irInstrucao${n}">Instrução: dependente ${n}</label>
        <div class="input">
          <span class="input__affix" aria-hidden="true">R$</span>
          <input type="text" inputmode="decimal" id="irInstrucao${n}" placeholder="0,00"
            autocomplete="off" aria-describedby="irInstrucao-help" data-instrucao />
        </div>`
      return field
    }

    // Valores dos campos removidos, por número do dependente. Apagar o "2"
    // para digitar "3" passa pelo campo vazio, que vale 0.
    const instrucaoGuardada = new Map()

    /** Um campo de instrução por dependente, sem perder o que já foi digitado. */
    function syncInstrucao() {
      const lido = lerDependentes(dependentes.value)
      const quantidade = lido.erro ? 0 : lido.valor
      while (instrucaoBox.children.length > quantidade) {
        const n = instrucaoBox.children.length
        const field = instrucaoBox.lastElementChild
        instrucaoGuardada.set(n, field.querySelector('input').value)
        field.remove()
      }
      while (instrucaoBox.children.length < quantidade) {
        const n = instrucaoBox.children.length + 1
        const field = campoDeInstrucao(n)
        field.querySelector('input').value = instrucaoGuardada.get(n) ?? ''
        instrucaoBox.appendChild(field)
      }
    }

    function showError(erro) {
      errorBox.textContent = erro?.mensagem ?? ''
      errorBox.hidden = !erro
      for (const input of form.querySelectorAll('input')) {
        const invalid = input.id === erro?.campo
        input.classList.toggle('error', invalid)
        if (invalid) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
      }
      if (erro) {
        const campo = byId(erro.campo)
        const details = campo.closest('details')
        if (details) details.open = true
        campo.focus()
      }
    }

    function hideResult() {
      result.style.display = 'none'
      empty.hidden = false
    }

    function preencherModelo(prefixo, modelo, irrf) {
      setText(`ir${prefixo}Rendimentos`, formatCurrency(modelo.rendimentos))
      setText(`ir${prefixo}Deducoes`, formatCurrency(modelo.deducoes))
      setText(`ir${prefixo}Base`, formatCurrency(modelo.base))
      setText(`ir${prefixo}Tabela`, formatCurrency(modelo.impostoTabela))
      setText(
        `ir${prefixo}Redutor`,
        modelo.redutor > 0
          ? `−${formatCurrency(modelo.redutor)}`
          : formatCurrency(0),
      )
      setText(`ir${prefixo}Devido`, formatCurrency(modelo.impostoDevido))
      setText(`ir${prefixo}Irrf`, formatCurrency(irrf))
      setText(`ir${prefixo}Saldo`, formatarSaldo(modelo.saldo))
    }

    function preencherItem(id, valor, nota = '') {
      const row = byId(id)
      row.hidden = !(valor > 0)
      row.querySelector('td').textContent = formatCurrency(valor)
      const note = row.querySelector('.ledger__note')
      if (note) note.textContent = nota
    }

    function display(simulacao) {
      const { simplificada, completa, irrf, recomendado } = simulacao
      const destaque = manchete(simulacao)
      setText('irTitle', destaque.titulo)
      setFitText(byId('irFigure'), destaque.valor)
      setText('irContext', destaque.contexto)

      byId('irSimplificadaTag').hidden = recomendado !== 'simplificada'
      byId('irCompletaTag').hidden = recomendado !== 'completa'
      setText(
        'irDeducoesNote',
        simplificada.descontoNoLimite
          ? 'simplificada no limite anual'
          : 'simplificada: 20% dos rendimentos',
      )
      preencherModelo('S', simplificada, irrf)
      preencherModelo('C', completa, irrf)

      const { itens } = completa
      byId('irDeducoesTable').hidden = !(completa.deducoes > 0)
      preencherItem('irItemPrevidencia', itens.previdencia)
      preencherItem(
        'irItemDependentes',
        itens.dependentes,
        `${completa.quantidadeDependentes} × ${formatCurrency(DEDUCOES_IRPF.dependente)}`,
      )
      preencherItem('irItemMedicas', itens.medicas)
      preencherItem(
        'irItemInstrucao',
        itens.instrucao,
        completa.instrucaoInformada > itens.instrucao
          ? `${formatCurrency(completa.instrucaoInformada)} informados; limite por pessoa`
          : '',
      )
      preencherItem('irItemPensao', itens.pensao)
      preencherItem(
        'irItemPgbl',
        itens.pgbl,
        completa.pgblInformado > itens.pgbl
          ? 'limite de 12% dos rendimentos'
          : '',
      )
      setText('irDeducoesTotal', formatCurrency(completa.deducoes))

      setText('irWarning', simulacao.avisos.join(' '))

      empty.hidden = true
      result.style.display = 'block'

      const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
      if (singleColumn !== false) {
        const reduce = window.matchMedia?.(
          '(prefers-reduced-motion: reduce)',
        ).matches
        result.scrollIntoView({
          behavior: reduce ? 'auto' : 'smooth',
          block: 'start',
        })
      }
    }

    dependentes.addEventListener('input', syncInstrucao)
    dependentes.addEventListener('change', syncInstrucao)

    form.addEventListener('reset', () => {
      showError(null)
      hideResult()
      // O stepper só volta ao valor inicial depois do evento.
      setTimeout(() => {
        syncInstrucao()
        instrucaoGuardada.clear()
      })
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const value = (id) => byId(id).value
      const simulacao = simularIRPF({
        rendimentos: value('irRendimentos'),
        previdencia: value('irPrevidencia'),
        irrf: value('irIrrf'),
        dependentes: value('irDependentes'),
        medicas: value('irMedicas'),
        pensao: value('irPensao'),
        pgbl: value('irPgbl'),
        aposentado: byId('irAposentado').checked,
        instrucao: [...form.querySelectorAll('[data-instrucao]')].map(
          (input) => input.value,
        ),
      })

      showError(simulacao.erro ?? null)
      if (simulacao.erro) hideResult()
      else display(simulacao)
    })

    const preencherTabela = (id, linhas) => {
      byId(id).replaceChildren(
        ...linhas.map((cells) => {
          const row = document.createElement('tr')
          for (const text of cells) {
            const cell = document.createElement('td')
            cell.textContent = text
            row.appendChild(cell)
          }
          return row
        }),
      )
    }
    preencherTabela('irBrackets', linhasDaTabelaAnual())
    preencherTabela('irReduction', linhasDoRedutor())
    preencherTabela('irLimits', linhasDosLimites())

    if (typeof initSteppers === 'function') initSteppers(form)
    syncInstrucao()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(irpfWebMCPTools())
    }
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    irpfWebMCPTools,
    simularIRPF,
    formatarSaldo,
    manchete,
    linhasDaTabelaAnual,
    linhasDoRedutor,
    linhasDosLimites,
  }
}
