// Tabelas e regras de folha de pagamento de 2026: INSS do empregado, IRRF,
// dedução por dependente, desconto simplificado, redutor da Lei 15.270/2025 e
// dias de férias por faltas.
// Fonte única para Salário Líquido, Férias, 13º salário e Rescisão.
//
// Carregado por <script> antes do JS da página: as funções ficam globais no
// navegador e o jest.setup.js as replica no Jest. As funções que montam texto,
// e o cálculo inverso, usam js/utils.js, carregado antes.
//
// Atualizar anualmente conforme as portarias vigentes (INSS/Receita Federal).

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

// Bases monetárias vão a centavos antes do enquadramento. É a convenção desta
// calculadora (meio centavo arredonda para cima); sistemas de folha variam
// entre arredondar e truncar.
// Sem isso, uma base de 4.664,6808 ficaria entre o fim de uma faixa
// (4.664,68) e o começo da próxima (4.664,69).
// O toFixed(6) tira o ruído de ponto flutuante antes de arredondar, para que
// 1.648,605 vá a 1.648,61 e não a 1.648,60 por ser 1648,6049999... na memória.
function roundToCents(value) {
  return Math.round(Number((value * 100).toFixed(6))) / 100
}

// Faixa de uma base já em centavos: a primeira cujo limite superior a
// alcança. Cada faixa vai até o seu max, inclusive, e a próxima começa logo
// acima, sem lacuna entre elas; o min de cada linha serve só para exibição.
function findBracket(table, base) {
  return table.find((bracket) => base <= bracket.max) || table[table.length - 1]
}

// Calcular INSS progressivo. A base vai a centavos antes do enquadramento;
// cada faixa paga a sua alíquota sobre a parte do salário acima do seu min.
function calculateINSS(grossSalary) {
  if (typeof grossSalary !== 'number' || isNaN(grossSalary)) {
    return { value: 0, rate: 0 }
  }

  const base = roundToCents(grossSalary)
  let inss = 0
  for (const bracket of inssTable) {
    if (base <= bracket.min) break
    const width = bracket.max - bracket.min + (bracket.min === 0 ? 0 : 0.01)
    inss += Math.min(base - bracket.min, width) * bracket.rate
  }

  return {
    value: Math.min(inss, inssCeiling),
    rate: base < 0 ? 0 : findBracket(inssTable, base).rate,
  }
}

// Determinar alíquota do INSS para exibição
function getINSSRate(grossSalary) {
  return calculateINSS(grossSalary).rate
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
// O § 3º do art. 3º-A da Lei 9.250/1995 estende o redutor ao 13º salário.
const REDUCTION_FULL_EXEMPTION_LIMIT = 5000.0
const REDUCTION_UPPER_LIMIT = 7350.0
const REDUCTION_BASE = 978.62
const REDUCTION_COEFFICIENT = 0.133145

// Imposto pela tabela progressiva, antes do redutor da Lei 15.270/2025
function calculateProgressiveIRRF(taxableBase) {
  if (!(taxableBase > 0)) return 0
  const base = roundToCents(taxableBase)
  const bracket = findBracket(irrfTable, base)
  return Math.max(0, base * bracket.rate - bracket.deduction)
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

  const income = roundToCents(grossIncome)
  if (income <= REDUCTION_FULL_EXEMPTION_LIMIT) return 0
  if (income > REDUCTION_UPPER_LIMIT) return progressiveIRRF

  return Math.max(0, progressiveIRRF - calculateIRRFReduction(income))
}

// Determinar alíquota do IRRF para exibição. Retorna 0 (isento) quando o
// redutor zera o imposto, para não exibir alíquota sobre imposto inexistente.
function getIRRFRate(taxableBase, grossIncome) {
  if (calculateIRRF(taxableBase, grossIncome) === 0) return 0
  return findBracket(irrfTable, roundToCents(taxableBase)).rate
}

// Calcular base de cálculo do IRRF. Na retenção mensal aplica-se o desconto
// simplificado quando ele for mais vantajoso que as deduções legais.
// Rendimento e INSS entram em centavos, como saem no holerite.
// Lei 9.250/1995, arts. 4º e 8º: despesas médicas só no ajuste anual.
// https://www.planalto.gov.br/ccivil_03/leis/l9250compilado.htm
function calculateIRRFBase(grossSalary, inssValue, dependents) {
  const legalDeductions =
    roundToCents(inssValue) + dependents * dependentDeduction
  return roundToCents(
    roundToCents(grossSalary) - Math.max(legalDeductions, simplifiedDiscount),
  )
}

/**
 * INSS e IRRF de um rendimento tributado sozinho, sem somar com outro
 * rendimento do mês: férias + 1/3 (tributadas em separado) e 13º salário
 * (tributação exclusiva na fonte). Deduções do IRRF: INSS e dependentes, ou
 * o desconto simplificado, o que for maior. O redutor da Lei 15.270/2025 olha
 * para o rendimento tributável do IRRF.
 *
 * irrfIncome: rendimento sujeito ao IRRF quando difere do sujeito ao INSS.
 * Nas férias, o 1/3 sobre o abono pecuniário não tem INSS, mas tem IRRF
 * (SC Cosit 209/2021). Padrão: o mesmo rendimento do INSS.
 *
 * INSS e IRRF saem em centavos, pela convenção de arredondamento acima.
 */
function calculateWithholding(grossIncome, dependents = 0, options = {}) {
  const irrfIncome =
    options.irrfIncome === undefined ? grossIncome : options.irrfIncome
  const inss = calculateINSS(grossIncome)
  const inssValue = roundToCents(inss.value)
  const irrfBase = Math.max(
    0,
    calculateIRRFBase(irrfIncome, inssValue, dependents),
  )
  const irrfValue = roundToCents(calculateIRRF(irrfBase, irrfIncome))
  const irrfBeforeReduction = calculateProgressiveIRRF(irrfBase)

  return {
    inss: {
      value: inssValue,
      rate: inss.rate,
      atCeiling: inss.value >= inssCeiling - 0.005,
    },
    irrf: {
      income: irrfIncome,
      base: irrfBase,
      value: irrfValue,
      rate: getIRRFRate(irrfBase, irrfIncome),
      usedSimplifiedDiscount:
        inssValue + dependents * dependentDeduction < simplifiedDiscount,
      exemptByReduction: irrfBeforeReduction > 0 && irrfValue === 0,
    },
  }
}

// Validar vale transporte (máximo 6% do salário bruto)
function validateTransportVoucher(transportValue, grossSalary) {
  const maxTransport = grossSalary * 0.06
  return Math.max(0, Math.min(transportValue, maxTransport))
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

// Calcular salário líquido de um mês a partir do bruto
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
  const irrfBase = calculateIRRFBase(grossSalary, inssValue, dependents)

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

// Maior líquido aceito no cálculo inverso. Bem acima de qualquer salário,
// mantém a busca em centavos inteiros sem erro de ponto flutuante.
const MAX_TARGET_NET = 100000000
// Teto de cada desconto opcional e do bruto pesquisado. Com o líquido e cada
// desconto até R$ 100 milhões, o bruto necessário fica abaixo de R$ 1 bilhão,
// e em centavos (1e11) continua inteiro exato em ponto flutuante.
const MAX_INVERSE_DEDUCTION = MAX_TARGET_NET
const MAX_INVERSE_GROSS_CENTS = 100000000000

// Líquido de um resultado em centavos, com o mesmo arredondamento que a tela
// do cálculo direto usa (formatNumber). roundToCents diverge dela em um
// centavo quando o líquido cai no meio centavo (932,215 aparece como 932,21).
function netInCents(results) {
  return Math.round(parseLocaleNumber(formatNumber(results.netSalary, 2)) * 100)
}

function assertInverseInput(target, data) {
  if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0) {
    throw new RangeError('Informe um líquido desejado maior que zero.')
  }
  if (target > MAX_TARGET_NET) {
    throw new RangeError(
      `O líquido desejado passa do limite da calculadora, ${formatCurrency(MAX_TARGET_NET)}.`,
    )
  }
  if (!Number.isInteger(data.dependents) || data.dependents < 0) {
    throw new RangeError(
      'O número de dependentes precisa ser um inteiro igual ou maior que zero.',
    )
  }
  const deductions = [
    data.healthPlan,
    data.mealVoucher,
    data.transportVoucher,
    data.otherDeductions,
  ]
  if (deductions.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('Os descontos não podem ser negativos.')
  }
  if (deductions.some((value) => value > MAX_INVERSE_DEDUCTION)) {
    throw new RangeError(
      `Cada desconto pode ir até ${formatCurrency(MAX_INVERSE_DEDUCTION)}.`,
    )
  }
}

/**
 * Cálculo inverso: o menor salário bruto, ao centavo, cujo líquido é maior ou
 * igual ao desejado. opts são os campos de calculateNetSalary, menos o bruto
 * (dependents, healthPlan, mealVoucher, transportVoucher, otherDeductions);
 * os omitidos valem zero. Devolve o resultado de calculateNetSalary para o
 * bruto encontrado, mais bruto, liquido (como a tela mostra) e
 * liquidoDesejado (em centavos, fração de centavo arredondada para cima).
 *
 * A bisseção vale porque, com as tabelas de 2026, o líquido nunca diminui
 * quando o bruto aumenta. O pior ponto é a saída do redutor: de R$ 7.350,00
 * para R$ 7.350,01 o IRRF perde uma redução de R$ 0,00425, e somando INSS,
 * base do IRRF e vale-transporte os descontos sobem no máximo R$ 0,009 para
 * R$ 0,01 a mais de bruto. Em R$ 5.000,00 a fórmula do redutor zera o imposto
 * dos dois lados. folha.test.js varre essas fronteiras centavo a centavo:
 * se uma tabela nova criar uma queda, o teste falha e a busca precisa mudar.
 *
 * Entrada inválida lança RangeError com a mensagem pronta para a tela.
 */
function brutoParaLiquido(liquidoDesejado, opts = {}) {
  const data = {
    dependents: 0,
    healthPlan: 0,
    mealVoucher: 0,
    transportVoucher: 0,
    otherDeductions: 0,
    ...opts,
  }
  assertInverseInput(liquidoDesejado, data)

  // toFixed(6) tira o ruído de ponto flutuante (0,1 + 0,2) antes do ceil; um
  // alvo positivo menor que um centavo ainda pede pelo menos R$ 0,01.
  const targetCents = Math.max(
    1,
    Math.ceil(Number((liquidoDesejado * 100).toFixed(6))),
  )
  const calculate = (grossCents) =>
    calculateNetSalary({ ...data, grossSalary: grossCents / 100 })
  const reaches = (grossCents) =>
    netInCents(calculate(grossCents)) >= targetCents

  // low nunca atinge o alvo e high sempre atinge: dobra o teto até valer.
  let low = 0
  let high = targetCents
  while (!reaches(high)) {
    if (high >= MAX_INVERSE_GROSS_CENTS) {
      throw new RangeError(
        'Com esses descontos, o bruto necessário passa do limite da calculadora.',
      )
    }
    low = high
    high = Math.min(high * 2, MAX_INVERSE_GROSS_CENTS)
  }
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    if (middle <= low || middle >= high) break
    if (reaches(middle)) high = middle
    else low = middle
  }

  const results = calculate(high)
  return {
    ...results,
    bruto: high / 100,
    liquido: netInCents(results) / 100,
    liquidoDesejado: targetCents / 100,
  }
}

/**
 * Texto curto que explica o INSS e o IRRF de um resultado na linha do
 * detalhamento: "progressivo, faixa de 12%", "isento pelo redutor...".
 */
function describeINSS(inss) {
  return inss.value >= inssCeiling - 0.005
    ? `limitado ao teto de ${formatCurrency(inssCeiling)}`
    : `progressivo, faixa de ${formatRate(inss.rate)}`
}

function describeIRRF(irrf) {
  if (irrf.value > 0) return `faixa de ${formatRate(irrf.rate)}`
  if (irrf.exemptByReduction) return 'isento pelo redutor da Lei 15.270/2025'
  return 'isento pela tabela progressiva'
}

// Alíquota em pt-BR sem casa decimal inútil: 0.09 -> "9%", 0.075 -> "7,5%".
function formatRate(value) {
  return formatPercent(value * 100, 1).replace(',0%', '%')
}

// Notas de rodapé padrão das tabelas, escritas para o salário mensal. Cada
// página pode trocar a nota de uma tabela, ou o rendimento da fórmula do
// redutor (reductionIncome), em buildTaxTables(notes).
function defaultTaxTableNotes() {
  const lastInss = inssTable[inssTable.length - 1]
  return {
    inss: `Cada parte do salário paga a alíquota da sua faixa. Acima de ${formatCurrency(lastInss.max)}, a contribuição fica no teto.`,
    irrf: `Base de cálculo: salário bruto menos o maior valor entre as deduções legais (INSS e ${formatCurrency(dependentDeduction)} por dependente) e o desconto simplificado de ${formatCurrency(simplifiedDiscount)}.`,
    reduction:
      'O redutor olha para o salário bruto e é abatido do imposto apurado na tabela progressiva.',
    // Rendimento que o redutor olha, na fórmula da tabela.
    reductionIncome: 'salário bruto',
  }
}

// Seção "Tabelas usadas no cálculo", gerada a partir das mesmas constantes
// do cálculo para o texto nunca sair de sincronia com elas. Cada tabela tem
// linhas (uma lista de células) e, quando precisa, uma nota de rodapé.
function buildTaxTables(notes = {}) {
  const lastInss = inssTable[inssTable.length - 1]
  const footnotes = { ...defaultTaxTableNotes(), ...notes }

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
      `${formatCurrency(REDUCTION_BASE)} − ${formatNumber(REDUCTION_COEFFICIENT, 6)} × ${footnotes.reductionIncome}`,
    ],
    [`Acima de ${formatCurrency(REDUCTION_UPPER_LIMIT)}`, 'sem redução'],
  ]

  return {
    inss: { rows: inssRows, note: footnotes.inss },
    irrf: { rows: irrfRows, note: footnotes.irrf },
    reduction: { rows: reductionRows, note: footnotes.reduction },
  }
}

// Preenche as tabelas de referência: as linhas vão no <tbody> de id
// inssBrackets, irrfBrackets e irrfReductionBrackets, e a nota no elemento
// de mesmo id com o sufixo "Note". Containers ausentes são ignorados.
function renderTaxTables(doc, notes = {}) {
  const tables = buildTaxTables(notes)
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

// Dias de férias pelo número de faltas injustificadas no período
// aquisitivo (CLT, art. 130). Acima de 32 faltas não há direito a férias.
const ABSENCE_BRACKETS = [
  { maxAbsences: 5, days: 30 },
  { maxAbsences: 14, days: 24 },
  { maxAbsences: 23, days: 18 },
  { maxAbsences: 32, days: 12 },
]

// Entrada vazia, inválida ou negativa conta como zero falta; a fração de um
// número decimal é descartada.
function diasDeFeriasPorFaltas(faltas) {
  const total = Math.max(0, Math.floor(Number(faltas) || 0))
  const bracket = ABSENCE_BRACKETS.find(
    ({ maxAbsences }) => total <= maxAbsences,
  )
  return bracket ? bracket.days : 0
}

// Desconto aparece com o sinal "−" (U+2212), não em vermelho.
function formatDeduction(value) {
  return value > 0 ? `− ${formatCurrency(value)}` : formatCurrency(value)
}

// Campos de folha comuns às ferramentas de férias e 13º salário.
function payrollToolInputSchema(properties, variableDescription) {
  return {
    type: 'object',
    properties: {
      salario_bruto: {
        type: 'number',
        minimum: 0.01,
        maximum: MAX_TARGET_NET,
        description: 'Salário bruto mensal, em reais.',
      },
      media_variaveis: {
        type: 'number',
        minimum: 0,
        maximum: MAX_TARGET_NET,
        default: 0,
        description: variableDescription,
      },
      dependentes: {
        type: 'integer',
        minimum: 0,
        maximum: 20,
        default: 0,
        description: 'Dependentes para o IRRF.',
      },
      ...properties,
    },
    required: ['salario_bruto'],
    additionalProperties: false,
  }
}

function payrollToolOutputSchema(properties) {
  const number = { type: 'number' }
  const object = (fields) => ({
    type: 'object',
    properties: fields,
    required: Object.keys(fields),
    additionalProperties: false,
  })
  const tax = (flag) =>
    object({
      valor: { ...number, description: 'Desconto em reais.' },
      aliquota_efetiva_percentual: number,
      detalhe: { type: 'string' },
      [flag]: { type: 'boolean' },
    })
  return {
    type: 'object',
    properties: {
      aviso: {
        type: 'string',
        description: 'Mensagem do formulário. Vazia quando há cálculo.',
      },
      resultado: object({
        ...properties,
        inss: tax('no_teto'),
        irrf: tax('isento_pelo_redutor'),
        total_descontos: { ...number, description: 'INSS e IRRF em reais.' },
      }),
    },
    required: ['aviso'],
    additionalProperties: false,
  }
}

function payrollToolTaxes(result, summary) {
  return {
    inss: {
      valor: asShown(result.inss.value),
      aliquota_efetiva_percentual: asShown(summary.inssEffectiveRate),
      detalhe: summary.inssNote,
      no_teto: result.inss.atCeiling,
    },
    irrf: {
      valor: asShown(result.irrf.value),
      aliquota_efetiva_percentual: asShown(summary.irrfEffectiveRate),
      detalhe: summary.irrfNote,
      isento_pelo_redutor: result.irrf.exemptByReduction,
    },
    total_descontos: asShown(result.totalDeductions),
  }
}

const folha = {
  inssTable,
  inssCeiling,
  roundToCents,
  findBracket,
  calculateINSS,
  getINSSRate,
  irrfTable,
  dependentDeduction,
  simplifiedDiscount,
  REDUCTION_FULL_EXEMPTION_LIMIT,
  REDUCTION_UPPER_LIMIT,
  REDUCTION_BASE,
  REDUCTION_COEFFICIENT,
  calculateProgressiveIRRF,
  calculateIRRFReduction,
  calculateIRRF,
  getIRRFRate,
  calculateIRRFBase,
  calculateWithholding,
  validateTransportVoucher,
  calculateTotalOptionalDeductions,
  calculateNetSalary,
  MAX_TARGET_NET,
  brutoParaLiquido,
  describeINSS,
  describeIRRF,
  formatRate,
  buildTaxTables,
  renderTaxTables,
  formatDeduction,
  ABSENCE_BRACKETS,
  diasDeFeriasPorFaltas,
  payrollToolInputSchema,
  payrollToolOutputSchema,
  payrollToolTaxes,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = folha
}

if (typeof window !== 'undefined') {
  Object.assign(window, folha)
}
