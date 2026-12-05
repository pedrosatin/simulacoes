// Calculadora de Salário Líquido

// Tabelas e regras de INSS e IRRF: js/folha.js, carregado antes deste
// arquivo (calculateNetSalary, brutoParaLiquido, renderTaxTables etc.).

const DEDUCTIONS_EXCEED_GROSS_MESSAGE =
  'Os descontos informados superam o salário bruto. Confira plano de saúde e outros descontos.'

// Leitura do resultado para a UI: quanto do bruto sobra, a proporção da
// barra e a explicação de cada desconto. Função pura, testada à parte.
function summarizeResult(results) {
  const gross = results.grossSalary
  const share = (value) => (gross > 0 ? (value / gross) * 100 : 0)

  const net = share(results.netSalary)
  const tax = share(results.inss.value + results.irrf.value)
  const other = share(results.optional.total)

  // Com descontos acima do bruto a soma passa de 100%: a barra mostra
  // então a divisão dos descontos, sem estourar a largura.
  const scale = Math.max(100, net + tax + other) / 100
  const ratio = { net: net / scale, tax: tax / scale, other: other / scale }

  const inssNote = describeINSS(results.inss)
  const irrfNote = describeIRRF(results.irrf)

  return {
    netPercent: net,
    ratio,
    inssEffectiveRate: share(results.inss.value),
    irrfEffectiveRate: share(results.irrf.value),
    inssNote,
    irrfNote,
  }
}

// Lista dos descontos opcionais: id da linha no detalhamento e chave em
// results.optional.
const OPTIONAL_ROWS = [
  ['healthPlanDeduction', 'healthPlan'],
  ['mealVoucherDeduction', 'mealVoucher'],
  ['transportVoucherDeduction', 'transportVoucher'],
  ['otherDeductionsDeduction', 'otherDeductions'],
]

// Textos que mudam com o sentido do cálculo. O campo principal é o mesmo
// (#grossSalary): no modo inverso ele recebe o líquido desejado.
const MODE_TEXTS = {
  direto: {
    label: 'Salário bruto mensal',
    hint: 'Valor da carteira, antes de qualquer desconto.',
    title: 'Salário líquido',
    empty:
      'Preencha o salário bruto e calcule para ver o líquido, a proporção de cada desconto e o detalhamento.',
  },
  inverso: {
    label: 'Líquido desejado',
    hint: 'Quanto você quer que caia na conta, já com os descontos.',
    title: 'Salário bruto necessário',
    empty:
      'Preencha o líquido desejado e calcule para ver o bruto necessário, a proporção de cada desconto e o detalhamento.',
  },
}

// ?modo=inverso abre a página no cálculo inverso; o resto é o modo direto.
function modeFromSearch(search) {
  return new URLSearchParams(search).get('modo') === 'inverso'
    ? 'inverso'
    : 'direto'
}

// A mesma URL com o parâmetro do modo; o modo direto, padrão, sai sem ele.
function urlForMode(href, mode) {
  const url = new URL(href)
  if (mode === 'inverso') url.searchParams.set('modo', 'inverso')
  else url.searchParams.delete('modo')
  return url.href
}

// --- Frase em linguagem natural (js/frase.js) ---
// "ganho 6 mil, tenho 2 filhos e pago 300 de plano" preenche o formulário.
// Palavras sem acento; as de até 3 letras valem só inteiras.
const PHRASE_FIELDS = [
  {
    nome: 'liquido',
    palavras: ['liquido', 'limpo', 'na conta'],
    tipo: 'valor',
    principal: true,
    forte: true,
    minimo: 100,
  },
  {
    nome: 'bruto',
    palavras: ['bruto'],
    tipo: 'valor',
    principal: true,
    forte: true,
    minimo: 100,
  },
  {
    nome: 'bruto',
    palavras: [
      'salario',
      'ganho',
      'ganha',
      'recebo',
      'recebe',
      'carteira',
      'remuneracao',
      'renda',
      'clt',
    ],
    tipo: 'valor',
    principal: true,
    padrao: true,
    minimo: 100,
  },
  {
    nome: 'dependentes',
    palavras: ['filh', 'dependente', 'crianca', 'enteado'],
    tipo: 'contagem',
  },
  {
    nome: 'healthPlan',
    palavras: ['plano', 'convenio', 'saude'],
    tipo: 'valor',
  },
  {
    nome: 'mealVoucher',
    palavras: ['vr', 'va', 'refeicao', 'alimentacao', 'ticket'],
    tipo: 'valor',
  },
  {
    nome: 'transportVoucher',
    palavras: ['vt', 'transporte', 'onibus'],
    tipo: 'valor',
  },
  {
    nome: 'otherDeductions',
    palavras: [
      'consignado',
      'emprestimo',
      'pensao',
      'adiantamento',
      'desconto',
      'outros',
    ],
    tipo: 'valor',
  },
]

// Descontos opcionais na ordem e com o nome do resumo.
const PHRASE_DEDUCTIONS = [
  ['healthPlan', 'plano de saúde'],
  ['mealVoucher', 'vale-refeição'],
  ['transportVoucher', 'vale-transporte'],
  ['otherDeductions', 'outros descontos'],
]

const PHRASE_EXAMPLE = 'ganho 6 mil, 2 filhos, plano de 300'

/**
 * A frase lida para o formulário: o modo, o valor principal (bruto ou
 * líquido desejado), os dependentes e os descontos. Campos que a frase não
 * cita voltam a vazio: a frase descreve o caso inteiro.
 */
function interpretSalaryPhrase(text) {
  // Valores até o teto do cálculo inverso (R$ 100 milhões).
  const fields = PHRASE_FIELDS.map((field) =>
    field.tipo === 'valor' ? { ...field, maximo: MAX_TARGET_NET } : field,
  )
  const { valores, naoUsados } = lerFrase(text, fields)
  const inverse = valores.liquido !== undefined
  const deductions = {}
  PHRASE_DEDUCTIONS.forEach(([key]) => {
    // "sem plano" chega como zero: o campo fica vazio, como os não citados.
    if (valores[key] > 0) deductions[key] = valores[key]
  })
  return {
    mode: inverse ? 'inverso' : 'direto',
    main: inverse ? valores.liquido : valores.bruto,
    dependents: valores.dependentes,
    deductions,
    unused: naoUsados,
  }
}

// "a, b e c"
function joinList(items) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

/** O que a frase preencheu, para a pessoa conferir. */
function describeSalaryPhrase(reading) {
  if (reading.main === undefined) {
    return `Não achei o salário na frase. Escreva, por exemplo: ${PHRASE_EXAMPLE}.`
  }
  const parts = [
    reading.mode === 'inverso'
      ? `líquido desejado de ${formatCurrency(reading.main)}`
      : `salário bruto de ${formatCurrency(reading.main)}`,
  ]
  if (reading.dependents !== undefined) {
    parts.push(
      reading.dependents === 0
        ? 'nenhum dependente'
        : pluralize(reading.dependents, 'dependente', 'dependentes'),
    )
  }
  PHRASE_DEDUCTIONS.forEach(([key, label]) => {
    if (reading.deductions[key] !== undefined) {
      parts.push(`${label} de ${formatCurrency(reading.deductions[key])}`)
    }
  })
  let text = `Entendi: ${joinList(parts)}.`
  if (reading.unused.length > 0) {
    const values = reading.unused.map((item) => {
      if (!Number.isFinite(item.valor)) return 'um número longo demais'
      const number = formatNumber(
        item.valor,
        Number.isInteger(item.valor) ? 0 : 2,
      )
      return item.percentual ? `${number}%` : number
    })
    text += ` Não usei: ${joinList(values)}.`
  }
  return text
}

document.addEventListener('DOMContentLoaded', function () {
  const salaryForm = document.getElementById('salaryForm')
  const resultsSection = document.getElementById('salaryResults')
  const emptyState = document.getElementById('salaryEmpty')

  // Moeda e parse vêm de js/utils.js (formatCurrency, parseLocaleNumber).
  // O "R$" fica fora do campo, então a máscara escreve só o número.
  const moneyInputs = [
    'grossSalary',
    'healthPlan',
    'mealVoucher',
    'transportVoucher',
    'otherDeductions',
  ]
  moneyInputs.forEach((inputId) => {
    const input = document.getElementById(inputId)
    input.addEventListener('input', () =>
      applyMoneyMask(input, { symbol: false }),
    )
  })

  if (typeof initSteppers === 'function') initSteppers(document)

  const byId = (id) => document.getElementById(id)
  const setText = (id, text) => {
    const element = byId(id)
    if (element) element.textContent = text
  }
  const setWidth = (id, percent) => {
    const element = byId(id)
    if (element) element.style.width = `${percent.toFixed(2)}%`
  }
  const markZero = (id, value) => {
    const row = byId(id)?.closest('tr')
    if (row) row.classList.toggle('is-zero', value === 0)
  }

  const modeButtons = [...document.querySelectorAll('[data-mode]')]
  // Cada modo guarda o próprio valor: um bruto digitado não vira líquido
  // desejado ao trocar.
  const mainValues = { direto: '', inverso: '' }
  let mode = 'direto'

  function showError(message, fieldId) {
    const box = byId('salaryError')
    box.textContent = message
    box.hidden = !message
    ;['grossSalary', 'dependents'].forEach((id) => {
      const invalid = id === fieldId
      byId(id).classList.toggle('error', invalid)
      if (invalid) byId(id).setAttribute('aria-invalid', 'true')
      else byId(id).removeAttribute('aria-invalid')
    })
    if (fieldId) byId(fieldId).focus()
  }

  function hideResults() {
    resultsSection.style.display = 'none'
    if (emptyState) emptyState.hidden = false
  }

  function applyMode(nextMode) {
    mode = nextMode
    const texts = MODE_TEXTS[mode]
    modeButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    })
    setText('grossSalaryLabel', texts.label)
    setText('grossSalary-help', texts.hint)
    setText('salaryResultTitle', texts.title)
    setText('salaryEmpty', texts.empty)
    byId('inverseContext').hidden = mode !== 'inverso'
    byId('inverseNote').hidden = mode !== 'inverso'
  }

  modeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.mode === mode) return
      const input = byId('grossSalary')
      mainValues[mode] = input.value
      applyMode(button.dataset.mode)
      input.value = mainValues[mode]
      showError('')
      hideResults()
      window.history.replaceState(
        window.history.state,
        '',
        urlForMode(window.location.href, mode),
      )
    })
  })

  // Exibir resultados
  function displayResults(results) {
    const summary = summarizeResult(results)

    // A manchete é a resposta do modo: o líquido, ou o bruto necessário.
    const headline = mode === 'inverso' ? results.bruto : results.netSalary
    setFitText(byId('displayNetSalary'), formatCurrency(headline))
    if (mode === 'inverso') {
      setText('targetNet', formatCurrency(results.liquidoDesejado))
    }
    setText('displayGrossSalary', formatCurrency(results.grossSalary))
    setText('displayTotalDeductions', formatCurrency(results.totalDeductions))
    setText('ledgerNetSalary', formatCurrency(results.netSalary))
    setText('netShare', formatPercent(summary.netPercent, 1))

    // Barra de proporção: líquido, impostos (INSS + IRRF) e outros.
    setWidth('ratioNet', summary.ratio.net)
    setWidth('ratioTax', summary.ratio.tax)
    setWidth('ratioOther', summary.ratio.other)
    const otherKey = byId('ratioOtherKey')
    if (otherKey) otherKey.hidden = summary.ratio.other === 0

    // Aviso de descontos acima do bruto. O elemento fica sempre no DOM, como
    // região viva vazia; limpar o texto o esconde num recálculo válido.
    const deductionsWarning = byId('deductionsWarning')
    if (deductionsWarning) {
      deductionsWarning.textContent = results.deductionsExceedGross
        ? DEDUCTIONS_EXCEED_GROSS_MESSAGE
        : ''
    }

    // Descontos obrigatórios
    setText('inssDeduction', formatDeduction(results.inss.value))
    setText('inssRate', formatPercent(summary.inssEffectiveRate, 2))
    setText('inssDetail', summary.inssNote)
    markZero('inssDeduction', results.inss.value)

    setText('irrfDeduction', formatDeduction(results.irrf.value))
    setText('irrfRate', formatPercent(summary.irrfEffectiveRate, 2))
    setText('irrfDetail', summary.irrfNote)
    markZero('irrfDeduction', results.irrf.value)

    // Descontos opcionais: só as linhas com valor aparecem.
    byId('optionalDeductionsSection').hidden = !results.hasOptionalDeductions
    OPTIONAL_ROWS.forEach(([rowId, key]) => {
      const row = byId(rowId)
      const value = results.optional[key]
      row.hidden = !(value > 0)
      if (value > 0) {
        row.querySelector('.deduction-value').textContent =
          formatDeduction(value)
      }
    })

    // Mostrar resultados
    if (emptyState) emptyState.hidden = true
    resultsSection.style.display = 'block'

    // Em uma coluna o resultado fica abaixo do botão: rola até ele. Em duas
    // colunas ele já está à vista, ao lado do formulário.
    const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
    if (singleColumn !== false) {
      const reduce = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches
      resultsSection.scrollIntoView({
        behavior: reduce ? 'auto' : 'smooth',
        block: 'start',
      })
    }
  }

  // "Limpar" volta o formulário e o resultado ao estado inicial.
  salaryForm.addEventListener('reset', () => {
    mainValues.direto = ''
    mainValues.inverso = ''
    showError('')
    hideResults()
    setText('phraseFeedback', '')
  })

  // Frase: preenche o formulário com o que foi entendido e calcula. Sem o
  // salário na frase, só avisa e não mexe nos campos.
  const phraseInput = byId('salaryPhrase')
  function applyPhrase() {
    if (!phraseInput || !phraseInput.value.trim()) return
    const reading = interpretSalaryPhrase(phraseInput.value)
    setText('phraseFeedback', describeSalaryPhrase(reading))
    if (reading.main === undefined) return

    if (reading.mode !== mode) {
      modeButtons
        .find((button) => button.dataset.mode === reading.mode)
        ?.click()
    }
    byId('grossSalary').value = formatNumber(reading.main, 2)
    byId('dependents').value = String(reading.dependents ?? 0)
    let anyDeduction = false
    OPTIONAL_ROWS.forEach(([, key]) => {
      const value = reading.deductions[key]
      byId(key).value = value === undefined ? '' : formatNumber(value, 2)
      if (value !== undefined) anyDeduction = true
    })
    // Descontos lidos ficam à vista para a conferência.
    const disclosure = byId('healthPlan').closest('details')
    if (disclosure && anyDeduction) disclosure.open = true

    salaryForm.requestSubmit()
  }

  byId('applyPhrase')?.addEventListener('click', applyPhrase)
  // Enter no campo da frase preenche, em vez de enviar o formulário.
  phraseInput?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    applyPhrase()
  })

  // Event listener do formulário
  salaryForm.addEventListener('submit', function (e) {
    e.preventDefault()

    // Coletar dados do formulário
    const formData = {
      grossSalary: parseLocaleNumber(byId('grossSalary').value),
      dependents: parseInt(byId('dependents').value) || 0,
      healthPlan: parseLocaleNumber(byId('healthPlan').value),
      mealVoucher: parseLocaleNumber(byId('mealVoucher').value),
      transportVoucher: parseLocaleNumber(byId('transportVoucher').value),
      otherDeductions: parseLocaleNumber(byId('otherDeductions').value),
    }

    if (mode === 'inverso') {
      const { grossSalary: target, ...options } = formData
      try {
        const results = brutoParaLiquido(target, options)
        showError('')
        displayResults(results)
      } catch (error) {
        if (!(error instanceof RangeError)) throw error
        hideResults()
        showError(
          error.message,
          options.dependents < 0 ? 'dependents' : 'grossSalary',
        )
      }
      return
    }

    // Validações básicas
    if (formData.grossSalary <= 0) {
      alert('Por favor, insira um salário bruto válido.')
      return
    }

    if (formData.dependents < 0) {
      alert('O número de dependentes não pode ser negativo.')
      return
    }

    // Calcular e exibir resultados
    const results = calculateNetSalary(formData)
    displayResults(results)
  })

  // Inicializar campos com valores padrão
  byId('dependents').value = '0'

  applyMode(modeFromSearch(window.location.search))

  // Tabelas de referência geradas a partir das constantes do cálculo
  renderTaxTables(document)
})

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // Reexporta o módulo de folha: os testes da página importam daqui.
    ...require('../js/folha.js'),
    ...require('../js/frase.js'),
    summarizeResult,
    DEDUCTIONS_EXCEED_GROSS_MESSAGE,
    modeFromSearch,
    urlForMode,
    interpretSalaryPhrase,
    describeSalaryPhrase,
  }
}
