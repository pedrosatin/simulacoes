// Quitar dívidas: avalanche × bola de neve

// A simulação vem de js/dividas.js; moeda e parse, de js/utils.js. Os dois são
// carregados antes deste arquivo.

const MAXIMO_DE_DIVIDAS = 10
const DIVIDAS_INICIAIS = 2
const VALOR_MAXIMO = 100000000 // R$ 100 milhões: acima disso é engano
const TAXA_MAXIMA = 50 // % ao mês: acima disso é a taxa anual ou engano
const MESES_COM_TABELA_MENSAL = 24 // acima disso a tabela é por ano

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const SINAL_NEGATIVO = /[-\u2212\u2013\u2014]/

const NOMES = { avalanche: 'avalanche', 'bola-de-neve': 'bola de neve' }
const PREFIXOS = { avalanche: 'avalanche', 'bola-de-neve': 'snowball' }

/**
 * Lê uma taxa digitada em pt-BR ("1,8") ou com ponto decimal ("1.8"),
 * preservando o sinal. NaN para texto vazio ou que não é um número.
 */
function lerTaxa(texto) {
  let limpo = String(texto ?? '').replace(/[%\s]/g, '')
  const negativo = SINAL_NEGATIVO.test(limpo.charAt(0))
  if (negativo) limpo = limpo.slice(1)
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(limpo)) return NaN
  return negativo ? -Number(limpo) : Number(limpo)
}

/** Valor em reais, preservando o sinal. NaN para campo sem dígitos. */
function lerValor(texto) {
  if (!/\d/.test(String(texto ?? ''))) return NaN
  const valor = parseLocaleNumber(texto)
  return SINAL_NEGATIVO.test(texto) ? -Math.abs(valor) : valor
}

/** Linha em que nada foi digitado: fica fora da conta. */
function linhaVazia({ nome, saldo, juros, minimo }) {
  return !nome && [saldo, juros, minimo].every((texto) => !texto.trim())
}

/**
 * Converte os textos das linhas em dívidas. `linha` é a posição no
 * formulário, e `juros`, o percentual ao mês.
 */
function lerDividas(linhas) {
  return linhas.flatMap((texto, linha) =>
    linhaVazia(texto)
      ? []
      : [
          {
            linha,
            nome: texto.nome.trim() || `Dívida ${linha + 1}`,
            saldo: lerValor(texto.saldo),
            juros: lerTaxa(texto.juros),
            minimo: lerValor(texto.minimo),
          },
        ],
  )
}

/** Dívidas lidas do formulário no formato de simularQuitacao. */
function paraSimulacao(dividas) {
  return dividas.map(({ nome, saldo, juros, minimo }) => ({
    nome,
    saldo,
    juros: juros / 100,
    minimo,
  }))
}

/** Primeiro problema da entrada, como { linha, campo, mensagem }, ou null. */
function validarEntrada({ dividas, orcamento }) {
  if (dividas.length === 0) {
    return {
      linha: 0,
      campo: 'balance',
      mensagem: 'Informe ao menos uma dívida.',
    }
  }
  for (const { linha, nome, saldo, juros, minimo } of dividas) {
    const erro = (campo, mensagem) => ({
      linha,
      campo,
      mensagem: `${nome}: ${mensagem}`,
    })
    if (saldo < 0) return erro('balance', 'o saldo não pode ser negativo.')
    if (juros < 0) return erro('rate', 'os juros não podem ser negativos.')
    if (minimo < 0) {
      return erro('minimum', 'o pagamento mínimo não pode ser negativo.')
    }
    if (!(saldo > 0 && saldo <= VALOR_MAXIMO)) {
      return erro('balance', 'informe o saldo, até R$ 100 milhões.')
    }
    if (!(juros <= TAXA_MAXIMA)) {
      return erro(
        'rate',
        `informe os juros ao mês, de 0 a ${TAXA_MAXIMA}% (use 0 se não houver).`,
      )
    }
    if (!(minimo <= VALOR_MAXIMO)) {
      return erro(
        'minimum',
        'informe o pagamento mínimo (use 0 se não houver).',
      )
    }
  }
  const erro = (mensagem) => ({ campo: 'budget', mensagem })
  if (orcamento < 0) return erro('O orçamento não pode ser negativo.')
  if (!(orcamento > 0 && orcamento <= VALOR_MAXIMO)) {
    return erro('Informe quanto você paga por mês, até R$ 100 milhões.')
  }
  const minimos = somaDosMinimos(paraSimulacao(dividas))
  if (Math.round(orcamento * 100) < Math.round(minimos * 100)) {
    return erro(
      `O orçamento não cobre os mínimos: eles somam ${formatCurrency(minimos)} no primeiro mês.`,
    )
  }
  return null
}

/** Simula as duas estratégias para a mesma entrada já validada. */
function compararEstrategias({ dividas, orcamento }) {
  const entrada = paraSimulacao(dividas)
  return {
    avalanche: simularQuitacao(entrada, orcamento, 'avalanche'),
    'bola-de-neve': simularQuitacao(entrada, orcamento, 'bola-de-neve'),
    nomes: entrada.map(({ nome }) => nome),
    semCobrirJuros: minimosAbaixoDosJuros(entrada).map((i) => entrada[i].nome),
  }
}

const meses = (quantidade) => pluralize(quantidade, 'mês', 'meses')

/** A frase de destaque e a explicação, com a estratégia mais barata. */
function resumirComparacao(comparacao) {
  const avalanche = comparacao.avalanche
  const neve = comparacao['bola-de-neve']

  if (!avalanche.quitado && !neve.quitado) {
    return {
      melhor: null,
      economia: 0,
      manchete: 'Com este orçamento, as dívidas não são quitadas',
      detalhe:
        'Nenhuma das duas estratégias quita tudo em 600 meses (50 anos). Aumente o orçamento ou renegocie as taxas.',
    }
  }
  if (avalanche.quitado !== neve.quitado) {
    const melhor = avalanche.quitado ? avalanche : neve
    return {
      melhor: melhor.estrategia,
      economia: 0,
      manchete: `Só a ${NOMES[melhor.estrategia]} quita tudo`,
      detalhe: `Ela termina em ${meses(melhor.meses)}. A outra não quita em 600 meses (50 anos).`,
    }
  }

  const diferenca =
    Math.round((neve.totalJuros - avalanche.totalJuros) * 100) / 100
  if (diferenca === 0) {
    return {
      melhor: null,
      economia: 0,
      manchete: 'As duas estratégias pagam os mesmos juros',
      detalhe:
        avalanche.meses === neve.meses
          ? `As duas quitam tudo em ${meses(avalanche.meses)}.`
          : `A avalanche quita em ${meses(avalanche.meses)} e a bola de neve em ${meses(neve.meses)}.`,
    }
  }

  const [melhor, outra] = diferenca > 0 ? [avalanche, neve] : [neve, avalanche]
  const antes = outra.meses - melhor.meses
  let prazo = `quita tudo em ${meses(melhor.meses)}, o mesmo prazo da outra`
  if (antes > 0)
    prazo = `quita tudo em ${meses(melhor.meses)}, ${meses(antes)} antes`
  if (antes < 0)
    prazo = `quita tudo em ${meses(melhor.meses)}, ${meses(-antes)} depois`
  const nome = NOMES[melhor.estrategia]
  return {
    melhor: melhor.estrategia,
    economia: Math.abs(diferenca),
    manchete: `A ${nome} economiza ${formatCurrency(Math.abs(diferenca))} em juros`,
    detalhe: `Ela ${prazo}.`,
  }
}

/** Aviso sobre mínimos menores que os juros e dívidas que não quitam. */
function montarAviso(comparacao) {
  const frases = []
  for (const estrategia of ['avalanche', 'bola-de-neve']) {
    const { quitado, abertas } = comparacao[estrategia]
    if (quitado) continue
    frases.push(
      `Na ${NOMES[estrategia]}, não quita em 600 meses: ${abertas.map((d) => d.nome).join(', ')}.`,
    )
  }
  const { semCobrirJuros } = comparacao
  if (semCobrirJuros.length > 0) {
    frases.push(
      `O mínimo é menor que os juros do primeiro mês em: ${semCobrirJuros.join(', ')}. Só com ele o saldo cresce, e a dívida depende da sobra para cair.`,
    )
  }
  return frases.join(' ')
}

/**
 * Linhas da tabela: [{ periodo, pago, juros, saldo, quitadas }], por mês ou,
 * em prazos longos, por ano (meses 1 a 12, 13 a 24...).
 */
function resumirLinhaDoTempo(linhaDoTempo) {
  const porAno = linhaDoTempo.length > MESES_COM_TABELA_MENSAL
  const tamanho = porAno ? 12 : 1
  const linhas = []
  for (let inicio = 0; inicio < linhaDoTempo.length; inicio += tamanho) {
    const bloco = linhaDoTempo.slice(inicio, inicio + tamanho)
    const somar = (campo) =>
      bloco.reduce((soma, m) => soma + Math.round(m[campo] * 100), 0) / 100
    linhas.push({
      periodo: inicio / tamanho + 1,
      pago: somar('pago'),
      juros: somar('juros'),
      saldo: bloco[bloco.length - 1].saldo,
      quitadas: bloco.flatMap((m) => m.quitadas),
    })
  }
  return { porAno, linhas }
}

function dividasWebMCPTools() {
  const dinheiro = { type: 'number' }
  const reais = { ...dinheiro, minimum: 0, maximum: VALOR_MAXIMO }
  const inteiro = { type: 'integer' }
  const texto = { type: 'string' }
  const estrategia = toolObjectSchema(
    {
      quitado: { type: 'boolean' },
      meses: inteiro,
      total_juros: dinheiro,
      total_pago: dinheiro,
      ordem: {
        type: 'array',
        items: toolObjectSchema({ nome: texto, mes: inteiro, juros: dinheiro }),
      },
      abertas: { type: 'array', items: texto },
      periodo: { type: 'string', enum: ['mes', 'ano'] },
      cronograma: {
        type: 'array',
        items: toolObjectSchema({
          periodo: inteiro,
          pago: dinheiro,
          juros: dinheiro,
          saldo: dinheiro,
          quitadas: { type: 'array', items: texto },
        }),
      },
    },
    ['quitado', 'ordem', 'abertas', 'periodo', 'cronograma'],
  )
  function resultadoEstrategia(simulacao) {
    const { porAno, linhas } = resumirLinhaDoTempo(simulacao.linhaDoTempo)
    return {
      quitado: simulacao.quitado,
      ...(simulacao.quitado
        ? {
            meses: simulacao.meses,
            total_juros: asShown(simulacao.totalJuros),
            total_pago: asShown(simulacao.totalPago),
          }
        : {}),
      ordem: simulacao.ordem.map(({ nome, mes, juros }) => ({
        nome,
        mes,
        juros: asShown(juros),
      })),
      abertas: simulacao.abertas.map(({ nome }) => nome),
      periodo: porAno ? 'ano' : 'mes',
      cronograma: linhas.map(({ periodo, pago, juros, saldo, quitadas }) => ({
        periodo,
        pago: asShown(pago),
        juros: asShown(juros),
        saldo: asShown(saldo),
        quitadas,
      })),
    }
  }

  return [
    defineWebMCPTool({
      name: 'calcular_quitacao_dividas',
      title: 'Comparar avalanche e bola de neve',
      description:
        'Compara prazos, juros e pagamentos em reais para quitar dívidas com um orçamento mensal. As taxas das dívidas são percentuais ao mês.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema({
        orcamento: { ...reais, exclusiveMinimum: 0 },
        dividas: {
          type: 'array',
          minItems: 1,
          maxItems: MAXIMO_DE_DIVIDAS,
          items: toolObjectSchema(
            {
              nome: { type: 'string', pattern: '^[\\s\\S]{0,40}$' },
              saldo: { ...reais, exclusiveMinimum: 0 },
              juros: { type: 'number', minimum: 0, maximum: TAXA_MAXIMA },
              minimo: reais,
            },
            ['saldo', 'juros', 'minimo'],
          ),
        },
      }),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          manchete: texto,
          detalhe: texto,
          melhor: { type: 'string', enum: ['avalanche', 'bola-de-neve'] },
          economia: dinheiro,
          avalanche: estrategia,
          bola_de_neve: estrategia,
        },
        [],
      ),
      execute({ dividas, orcamento }) {
        const dados = {
          dividas: dividas.map((d, linha) => ({
            ...d,
            linha,
            nome: d.nome?.trim() || `Dívida ${linha + 1}`,
          })),
          orcamento,
        }
        const erro = validarEntrada(dados)
        if (erro) return { aviso: erro.mensagem }

        const comparacao = compararEstrategias(dados)
        const { melhor, economia, manchete, detalhe } =
          resumirComparacao(comparacao)
        const aviso = montarAviso(comparacao)
        return {
          manchete,
          detalhe,
          ...(melhor ? { melhor } : {}),
          ...(economia > 0 ? { economia: asShown(economia) } : {}),
          ...(aviso ? { aviso } : {}),
          avalanche: resultadoEstrategia(comparacao.avalanche),
          bola_de_neve: resultadoEstrategia(comparacao['bola-de-neve']),
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('debtForm')
    if (!form) return
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(dividasWebMCPTools())
    }

    const list = byId('debtList')
    const addButton = byId('addDebt')
    const result = byId('debtResults')
    const empty = byId('debtEmpty')
    const errorBox = byId('debtError')
    const timeline = byId('timelineSection')
    const choices = Array.from(timeline.querySelectorAll('[data-strategy]'))

    let comparison = null
    let strategy = 'avalanche'
    let nextId = 0

    const setText = (id, text) => {
      byId(id).textContent = text
    }
    const rows = () => Array.from(list.querySelectorAll('.debt'))
    const field = (row, name) => row.querySelector(`[data-field="${name}"]`)

    function maskMoney(input) {
      // Com sinal negativo o texto fica como está, para a validação ver.
      if (SINAL_NEGATIVO.test(input.value)) return
      applyMoneyMask(input, { symbol: false })
    }

    /** Numera as linhas e atualiza os botões conforme a quantidade. */
    function refreshRows() {
      const all = rows()
      all.forEach((row, index) => {
        row.querySelector('.debt__legend').textContent = `Dívida ${index + 1}`
        const remove = row.querySelector('.debt__remove')
        remove.setAttribute('aria-label', `Remover dívida ${index + 1}`)
        remove.disabled = all.length === 1
      })
      const full = all.length >= MAXIMO_DE_DIVIDAS
      addButton.disabled = full
      setText(
        'debtLimit',
        full ? `Limite de ${MAXIMO_DE_DIVIDAS} dívidas.` : '',
      )
    }

    function addRow() {
      if (rows().length >= MAXIMO_DE_DIVIDAS) return null
      const fragment = byId('debtTemplate').content.cloneNode(true)
      const row = fragment.querySelector('.debt')
      nextId += 1
      row.querySelectorAll('[data-field]').forEach((input) => {
        const name = input.dataset.field
        input.id = `debt${nextId}-${name}`
        row.querySelector(`[data-for="${name}"]`).htmlFor = input.id
        if (input.hasAttribute('data-money')) {
          input.addEventListener('input', () => maskMoney(input))
        }
      })
      row.querySelector('.debt__remove').addEventListener('click', () => {
        const index = rows().indexOf(row)
        row.remove()
        refreshRows()
        showError(null)
        hideResults()
        const neighbor = rows()[Math.min(index, rows().length - 1)]
        field(neighbor, 'name').focus()
      })
      list.appendChild(row)
      refreshRows()
      return row
    }

    function resetRows() {
      list.replaceChildren()
      for (let i = 0; i < DIVIDAS_INICIAIS; i += 1) addRow()
    }

    function showError(error) {
      errorBox.textContent = error ? error.mensagem : ''
      errorBox.hidden = !error
      form.querySelectorAll('input').forEach((input) => {
        input.classList.remove('error')
        input.removeAttribute('aria-invalid')
        input.removeAttribute('aria-describedby')
      })
      byId('budget').setAttribute('aria-describedby', 'budget-help')
      if (!error) return
      const target =
        error.campo === 'budget'
          ? byId('budget')
          : field(rows()[error.linha], error.campo)
      target.classList.add('error')
      target.setAttribute('aria-invalid', 'true')
      target.setAttribute(
        'aria-describedby',
        error.campo === 'budget' ? 'budget-help debtError' : 'debtError',
      )
      target.focus()
    }

    function hideResults() {
      comparison = null
      result.style.display = 'none'
      timeline.hidden = true
      empty.hidden = false
    }

    function renderOrder(id, simulation) {
      const items = [
        ...simulation.ordem.map(
          (d) =>
            `${d.nome}: quitada no mês ${d.mes}, com ${formatCurrency(d.juros)} de juros`,
        ),
        ...simulation.abertas.map((d) => `${d.nome}: não quita`),
      ].map((text) => {
        const li = document.createElement('li')
        li.textContent = text
        return li
      })
      byId(id).replaceChildren(...items)
    }

    function renderTimeline() {
      const simulation = comparison[strategy]
      const { porAno, linhas } = resumirLinhaDoTempo(simulation.linhaDoTempo)
      choices.forEach((button) => {
        button.setAttribute(
          'aria-pressed',
          String(button.dataset.strategy === strategy),
        )
      })
      setText(
        'tableTitle',
        `Resumo por ${porAno ? 'ano' : 'mês'}, ${NOMES[strategy]}`,
      )
      setText('periodHeader', porAno ? 'Ano' : 'Mês')

      const trs = linhas.map((linha) => {
        const tr = document.createElement('tr')
        const th = document.createElement('th')
        th.scope = 'row'
        th.textContent = porAno ? `${linha.periodo}º` : String(linha.periodo)
        tr.appendChild(th)
        for (const text of [
          formatNumber(linha.pago, 2),
          formatNumber(linha.juros, 2),
          formatNumber(linha.saldo, 2),
          linha.quitadas.join(', '),
        ]) {
          const td = document.createElement('td')
          td.textContent = text
          tr.appendChild(td)
        }
        return tr
      })
      byId('timelineBody').replaceChildren(...trs)
      byId('timelineScroll').scrollTop = 0
    }

    function displayResults() {
      const summary = resumirComparacao(comparison)
      setText('headline', summary.manchete)
      setText('headlineNote', summary.detalhe)

      for (const key of ['avalanche', 'bola-de-neve']) {
        const simulation = comparison[key]
        const prefix = PREFIXOS[key]
        const { quitado, ordem } = simulation
        setText(
          `${prefix}Months`,
          quitado ? meses(simulation.meses) : 'não quita',
        )
        setText(
          `${prefix}Interest`,
          quitado ? formatCurrency(simulation.totalJuros) : '—',
        )
        setText(
          `${prefix}First`,
          ordem.length > 0 ? `mês ${ordem[0].mes}` : '—',
        )
        setText(
          `${prefix}Total`,
          quitado ? formatCurrency(simulation.totalPago) : '—',
        )
        renderOrder(`${prefix}Order`, simulation)
      }
      setText('debtWarning', montarAviso(comparison))

      // A tabela abre na estratégia recomendada.
      strategy = summary.melhor ?? 'avalanche'
      empty.hidden = true
      result.style.display = 'block'
      timeline.hidden = false
      renderTimeline()

      // Em uma coluna o resultado fica abaixo do botão: rola até ele.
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

    addButton.addEventListener('click', () => {
      const row = addRow()
      if (row) field(row, 'name').focus()
    })

    byId('budget').addEventListener('input', () => maskMoney(byId('budget')))

    choices.forEach((button) => {
      button.addEventListener('click', () => {
        strategy = button.dataset.strategy
        if (comparison) renderTimeline()
      })
    })

    form.addEventListener('reset', () => {
      resetRows()
      showError(null)
      hideResults()
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = {
        dividas: lerDividas(
          rows().map((row) => ({
            nome: field(row, 'name').value.trim(),
            saldo: field(row, 'balance').value,
            juros: field(row, 'rate').value,
            minimo: field(row, 'minimum').value,
          })),
        ),
        orcamento: lerValor(byId('budget').value),
      }

      const error = validarEntrada(data)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      comparison = compararEstrategias(data)
      displayResults()
    })

    resetRows()
  })
}

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    dividasWebMCPTools,
    MAXIMO_DE_DIVIDAS,
    lerTaxa,
    lerValor,
    lerDividas,
    validarEntrada,
    compararEstrategias,
    resumirComparacao,
    montarAviso,
    resumirLinhaDoTempo,
  }
}
