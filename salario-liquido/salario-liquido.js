// Calculadora de Salário Líquido
// Atualizar anualmente conforme as portarias vigentes (INSS/Receita Federal)

// Tabela de INSS 2026 — salário mínimo R$ 1.621,00, teto R$ 8.475,55
// Fonte: portaria interministerial de reajuste do RGPS para 2026
const inssTable = [
  { min: 0, max: 1621.0, rate: 0.075 },
  { min: 1621.01, max: 2902.84, rate: 0.09 },
  { min: 2902.85, max: 4354.27, rate: 0.12 },
  { min: 4354.28, max: 8475.55, rate: 0.14 },
]

// Contribuição máxima: soma progressiva de cada faixa dentro do seu próprio
// intervalo. Derivada da tabela para nunca sair de sincronia com ela.
const inssCeiling = inssTable.reduce(
  (total, bracket, index) =>
    total +
    (bracket.max - (index === 0 ? 0 : inssTable[index - 1].max)) * bracket.rate,
  0,
)

// Calcular INSS progressivo
function calculateINSS(grossSalary) {
  if (typeof grossSalary !== 'number' || isNaN(grossSalary)) {
    return { value: 0, rate: 0 }
  }

  let inss = 0
  let remainingSalary = grossSalary
  let currentRate = 0

  for (const bracket of inssTable) {
    if (grossSalary >= bracket.min) {
      currentRate = bracket.rate
    }

    if (remainingSalary <= 0) break

    const bracketMin = bracket.min
    const bracketMax = bracket.max
    const bracketRate = bracket.rate

    const bracketSalary = Math.min(
      remainingSalary,
      bracketMax - bracketMin + (bracketMin === 0 ? 0 : 0.01),
    )

    if (grossSalary > bracketMin) {
      const taxableInThisBracket = Math.min(
        grossSalary - bracketMin,
        bracketMax - bracketMin + (bracketMin === 0 ? 0 : 0.01),
      )
      inss += taxableInThisBracket * bracketRate
    }

    remainingSalary -= bracketSalary
  }

  return {
    value: Math.min(inss, inssCeiling),
    rate: grossSalary < 0 ? 0 : currentRate,
  }
}

// Tabela progressiva de IRRF 2026
const irrfTable = [
  { min: 0, max: 2428.8, rate: 0, deduction: 0 },
  { min: 2428.81, max: 2826.65, rate: 0.075, deduction: 182.16 },
  { min: 2826.66, max: 3751.05, rate: 0.15, deduction: 394.16 },
  { min: 3751.06, max: 4664.68, rate: 0.225, deduction: 675.49 },
  { min: 4664.69, max: Infinity, rate: 0.275, deduction: 908.73 },
]

const dependentDeduction = 189.59 // Valor por dependente
const simplifiedDiscount = 607.2 // Desconto simplificado mensal

// Redutor da Lei 15.270/2025, aplicado sobre os rendimentos tributáveis:
// isenção total até R$ 5.000,00 e redução decrescente até R$ 7.350,00.
const REDUCTION_FULL_EXEMPTION_LIMIT = 5000.0
const REDUCTION_UPPER_LIMIT = 7350.0
const REDUCTION_BASE = 978.62
const REDUCTION_COEFFICIENT = 0.133145

// Determinar alíquota do INSS para exibição
function getINSSRate(grossSalary) {
  return calculateINSS(grossSalary).rate
}

// Imposto pela tabela progressiva, antes do redutor da Lei 15.270/2025
function calculateProgressiveIRRF(taxableBase) {
  for (const bracket of irrfTable) {
    if (taxableBase >= bracket.min && taxableBase <= bracket.max) {
      return Math.max(0, taxableBase * bracket.rate - bracket.deduction)
    }
  }
  return 0
}

// Redutor da Lei 15.270/2025 sobre o imposto apurado.
// Só faz sentido na faixa de redução; fora dela o chamador não o aplica.
function calculateIRRFReduction(grossIncome) {
  return Math.max(0, REDUCTION_BASE - REDUCTION_COEFFICIENT * grossIncome)
}

// Calcular IRRF: tabela progressiva sobre a base de cálculo, ajustada pelo
// redutor da Lei 15.270/2025, que olha para os rendimentos tributáveis brutos.
function calculateIRRF(taxableBase, grossIncome) {
  const progressiveIRRF = calculateProgressiveIRRF(taxableBase)
  if (progressiveIRRF === 0) return 0

  if (grossIncome <= REDUCTION_FULL_EXEMPTION_LIMIT) return 0
  if (grossIncome > REDUCTION_UPPER_LIMIT) return progressiveIRRF

  return Math.max(0, progressiveIRRF - calculateIRRFReduction(grossIncome))
}

// Determinar alíquota do IRRF para exibição. Retorna 0 (isento) quando o
// redutor zera o imposto, para não exibir alíquota sobre imposto inexistente.
function getIRRFRate(taxableBase, grossIncome) {
  if (calculateIRRF(taxableBase, grossIncome) === 0) return 0

  for (const bracket of irrfTable) {
    if (taxableBase >= bracket.min && taxableBase <= bracket.max) {
      return bracket.rate
    }
  }
  return 0
}

// Alíquota em pt-BR sem casa decimal inútil: 0.09 -> "9%", 0.075 -> "7,5%".
function formatRate(value) {
  return formatPercent(value * 100, 1).replace(',0%', '%')
}

// Seção "Tabelas usadas no cálculo", gerada a partir das mesmas constantes
// do cálculo para o texto nunca sair de sincronia com elas. Cada tabela tem
// linhas (uma lista de células) e, quando precisa, uma nota de rodapé.
function buildTaxTables() {
  const lastInss = inssTable[inssTable.length - 1]

  const inssRows = inssTable.map((bracket, index) => [
    index === 0
      ? `Até ${formatCurrency(bracket.max)}`
      : `De ${formatCurrency(bracket.min)} a ${formatCurrency(bracket.max)}`,
    formatRate(bracket.rate),
  ])
  inssRows.push([
    `Acima de ${formatCurrency(lastInss.max)}`,
    `teto de ${formatCurrency(inssCeiling)}`,
  ])

  const irrfRows = irrfTable.map((bracket, index) => {
    if (bracket.rate === 0) {
      return [`Até ${formatCurrency(bracket.max)}`, 'isento', '—']
    }
    const range =
      bracket.max === Infinity
        ? `Acima de ${formatCurrency(irrfTable[index - 1].max)}`
        : `De ${formatCurrency(bracket.min)} a ${formatCurrency(bracket.max)}`
    return [range, formatRate(bracket.rate), formatCurrency(bracket.deduction)]
  })

  const reductionRows = [
    [`Até ${formatCurrency(REDUCTION_FULL_EXEMPTION_LIMIT)}`, 'IRRF zerado'],
    [
      `De ${formatCurrency(REDUCTION_FULL_EXEMPTION_LIMIT + 0.01)} a ${formatCurrency(REDUCTION_UPPER_LIMIT)}`,
      `${formatCurrency(REDUCTION_BASE)} − ${formatNumber(REDUCTION_COEFFICIENT, 6)} × salário bruto`,
    ],
    [`Acima de ${formatCurrency(REDUCTION_UPPER_LIMIT)}`, 'sem redução'],
  ]

  return {
    inss: {
      rows: inssRows,
      note: `Cada parte do salário paga a alíquota da sua faixa. Acima de ${formatCurrency(lastInss.max)}, a contribuição fica no teto.`,
    },
    irrf: {
      rows: irrfRows,
      note: `Base de cálculo: salário bruto menos o maior valor entre as deduções legais (INSS, ${formatCurrency(dependentDeduction)} por dependente e plano de saúde) e o desconto simplificado de ${formatCurrency(simplifiedDiscount)}.`,
    },
    reduction: {
      rows: reductionRows,
      note: 'O redutor olha para o salário bruto e é abatido do imposto apurado na tabela progressiva.',
    },
  }
}

// Preenche as tabelas de referência: as linhas vão no <tbody> de id
// inssBrackets, irrfBrackets e irrfReductionBrackets, e a nota no elemento
// de mesmo id com o sufixo "Note". Containers ausentes são ignorados.
function renderTaxTables(doc) {
  const tables = buildTaxTables()
  const ids = {
    inss: 'inssBrackets',
    irrf: 'irrfBrackets',
    reduction: 'irrfReductionBrackets',
  }
  Object.entries(ids).forEach(([key, id]) => {
    const body = doc.getElementById(id)
    if (body) {
      body.replaceChildren(
        ...tables[key].rows.map((cells) => {
          const row = doc.createElement('tr')
          row.className = 'tax-bracket'
          cells.forEach((text) => {
            const cell = doc.createElement('td')
            cell.textContent = text
            row.appendChild(cell)
          })
          return row
        }),
      )
    }
    const note = doc.getElementById(`${id}Note`)
    if (note) note.textContent = tables[key].note
  })
}

// Validar vale transporte (máximo 6% do salário bruto)
function validateTransportVoucher(transportValue, grossSalary) {
  const maxTransport = grossSalary * 0.06
  return Math.max(0, Math.min(transportValue, maxTransport))
}

// Calcular base de cálculo do IRRF. Na retenção mensal aplica-se o desconto
// simplificado quando ele for mais vantajoso que as deduções legais.
function calculateIRRFBase(grossSalary, inssValue, dependents, healthPlan) {
  const legalDeductions =
    inssValue + dependents * dependentDeduction + healthPlan
  return grossSalary - Math.max(legalDeductions, simplifiedDiscount)
}

// Calcular total de descontos opcionais
function calculateTotalOptionalDeductions(
  healthPlan,
  mealVoucher,
  transportVoucher,
  otherDeductions,
) {
  return healthPlan + mealVoucher + transportVoucher + otherDeductions
}

const DEDUCTIONS_EXCEED_GROSS_MESSAGE =
  'Os descontos informados superam o salário bruto. Confira plano de saúde e outros descontos.'

// Calcular salário líquido
function calculateNetSalary(data) {
  const grossSalary = data.grossSalary
  const dependents = data.dependents
  const healthPlan = data.healthPlan
  const mealVoucher = data.mealVoucher
  let transportVoucher = data.transportVoucher
  const otherDeductions = data.otherDeductions

  // Validar vale transporte
  transportVoucher = validateTransportVoucher(transportVoucher, grossSalary)

  // Calcular INSS
  const inssResult = calculateINSS(grossSalary)
  const inssValue = inssResult.value
  const inssRate = inssResult.rate

  // Base de cálculo do IRRF (maior entre deduções legais e desconto simplificado)
  const irrfBase = calculateIRRFBase(
    grossSalary,
    inssValue,
    dependents,
    healthPlan,
  )

  // Calcular IRRF (o redutor da Lei 15.270/2025 olha para o rendimento bruto)
  const irrfValue = calculateIRRF(Math.max(0, irrfBase), grossSalary)
  const irrfRate = getIRRFRate(Math.max(0, irrfBase), grossSalary)
  const irrfBeforeReduction = calculateProgressiveIRRF(Math.max(0, irrfBase))

  // Descontos totais
  const totalOptionalDeductions = calculateTotalOptionalDeductions(
    healthPlan,
    mealVoucher,
    transportVoucher,
    otherDeductions,
  )
  const totalDeductions = inssValue + irrfValue + totalOptionalDeductions

  // Salário líquido. Descontos opcionais podem superar o bruto (plano de
  // saúde, empréstimos); nesse caso o líquido fica em zero e a UI avisa.
  const deductionsExceedGross = totalDeductions > grossSalary
  const netSalary = Math.max(0, grossSalary - totalDeductions)

  return {
    grossSalary,
    netSalary,
    totalDeductions,
    deductionsExceedGross,
    inss: {
      value: inssValue,
      rate: inssRate,
    },
    irrf: {
      value: irrfValue,
      rate: irrfRate,
      // Imposto da tabela que o redutor da Lei 15.270/2025 zerou.
      exemptByReduction: irrfBeforeReduction > 0 && irrfValue === 0,
    },
    optional: {
      healthPlan,
      mealVoucher,
      transportVoucher,
      otherDeductions,
      total: totalOptionalDeductions,
    },
    hasOptionalDeductions: totalOptionalDeductions > 0,
  }
}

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

  const inssAtCeiling = results.inss.value >= inssCeiling - 0.005
  const inssNote = inssAtCeiling
    ? `limitado ao teto de ${formatCurrency(inssCeiling)}`
    : `progressivo, faixa de ${formatRate(results.inss.rate)}`

  let irrfNote = 'isento pela tabela progressiva'
  if (results.irrf.value > 0) {
    irrfNote = `faixa de ${formatRate(results.irrf.rate)}`
  } else if (results.irrf.exemptByReduction) {
    irrfNote = 'isento pelo redutor da Lei 15.270/2025'
  }

  return {
    netPercent: net,
    ratio,
    inssEffectiveRate: share(results.inss.value),
    irrfEffectiveRate: share(results.irrf.value),
    inssNote,
    irrfNote,
  }
}

// Desconto aparece com o sinal "−" (U+2212), não em vermelho.
function formatDeduction(value) {
  return value > 0 ? `− ${formatCurrency(value)}` : formatCurrency(value)
}

// Lista dos descontos opcionais: id da linha no detalhamento e chave em
// results.optional.
const OPTIONAL_ROWS = [
  ['healthPlanDeduction', 'healthPlan'],
  ['mealVoucherDeduction', 'mealVoucher'],
  ['transportVoucherDeduction', 'transportVoucher'],
  ['otherDeductionsDeduction', 'otherDeductions'],
]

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

  // Exibir resultados
  function displayResults(results) {
    const summary = summarizeResult(results)

    setFitText(byId('displayNetSalary'), formatCurrency(results.netSalary))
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
    resultsSection.style.display = 'none'
    if (emptyState) emptyState.hidden = false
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

  // Tabelas de referência geradas a partir das constantes do cálculo
  renderTaxTables(document)
})

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calculateINSS,
    getINSSRate,
    inssTable,
    inssCeiling,
    irrfTable,
    dependentDeduction,
    simplifiedDiscount,
    REDUCTION_FULL_EXEMPTION_LIMIT,
    REDUCTION_UPPER_LIMIT,
    REDUCTION_BASE,
    REDUCTION_COEFFICIENT,
    buildTaxTables,
    renderTaxTables,
    formatRate,
    summarizeResult,
    formatDeduction,
    calculateProgressiveIRRF,
    calculateIRRFReduction,
    calculateNetSalary,
    DEDUCTIONS_EXCEED_GROSS_MESSAGE,
    calculateIRRF,
    getIRRFRate,
    validateTransportVoucher,
    calculateIRRFBase,
    calculateTotalOptionalDeductions,
  }
}
