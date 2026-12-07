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

// --- Ferramentas para agentes de IA do navegador (WebMCP, js/webmcp.js) ---
// O agente chama o mesmo cálculo da tela e recebe o resultado como dado.
// Nada é enviado a servidor, e a página não muda quando o agente calcula.

// Campo da ferramenta e chave em calculateNetSalary de cada desconto opcional.
const SALARY_TOOL_DEDUCTIONS = [
  ['plano_saude', 'healthPlan'],
  ['vale_refeicao', 'mealVoucher'],
  ['vale_transporte', 'transportVoucher'],
  ['outros_descontos', 'otherDeductions'],
]

const SALARY_TOOL_NOTE =
  'Estimativa para um mês cheio de 2026, sem horas extras, faltas ou pensão judicial. Convenções coletivas podem mudar o valor.'

// Número com duas casas como a tela mostra: o arredondamento de formatNumber,
// não o de roundToCents, que diverge dele no meio centavo (o líquido de um
// bruto de R$ 1.007,80 é 932,215 e aparece como 932,21).
const asShown = (value) => parseLocaleNumber(formatNumber(value, 2))

// Campos aceitos pelas ferramentas, além do valor principal de cada uma.
const SALARY_TOOL_FIELDS = [
  'dependentes',
  ...SALARY_TOOL_DEDUCTIONS.map(([field]) => field),
]

// Valores e descontos vão até o teto do cálculo inverso, MAX_TARGET_NET
// (R$ 100 milhões): bem acima de qualquer salário e longe dos números enormes
// que estouram as contas em ponto flutuante. Os limites ficam no schema
// porque, quando execute() rejeita, o agente recebe só um erro genérico, sem
// a mensagem: é pelo schema que ele acerta a entrada.
function salaryToolInputSchema(mainField, mainDescription) {
  const money = (description) => ({
    type: 'number',
    minimum: 0,
    maximum: MAX_TARGET_NET,
    description,
  })
  return {
    type: 'object',
    properties: {
      [mainField]: {
        type: 'number',
        exclusiveMinimum: 0,
        maximum: MAX_TARGET_NET,
        description: mainDescription,
      },
      dependentes: {
        type: 'integer',
        minimum: 0,
        default: 0,
        description: `Dependentes para o IRRF. Cada um deduz ${formatCurrency(dependentDeduction)} da base.`,
      },
      plano_saude: money(
        'Plano de saúde descontado em folha, em reais. Entra nas deduções da base do IRRF.',
      ),
      vale_refeicao: money(
        'Vale-refeição ou vale-alimentação descontado em folha, em reais.',
      ),
      vale_transporte: money(
        'Vale-transporte descontado em folha, em reais. O desconto vai no máximo a 6% do bruto.',
      ),
      outros_descontos: money(
        'Outros descontos em folha, como empréstimo consignado, em reais. Não reduzem a base do IRRF.',
      ),
    },
    required: [mainField],
    additionalProperties: false,
  }
}

function salaryToolOutputSchema(extraProperties = {}) {
  const reais = (description) => ({ type: 'number', description })
  const percent = (description) => ({ type: 'number', description })
  const object = (properties) => ({
    type: 'object',
    properties,
    required: Object.keys(properties),
  })
  return object({
    ...extraProperties,
    salario_bruto: reais('Salário bruto mensal, em reais.'),
    salario_liquido: reais('O que cai na conta, em reais. Nunca é negativo.'),
    total_descontos: reais('INSS + IRRF + descontos opcionais, em reais.'),
    descontos_superam_bruto: {
      type: 'boolean',
      description:
        'Os descontos passam do bruto. O líquido fica em zero; confira os descontos opcionais.',
    },
    inss: object({
      valor: reais('INSS do mês, em reais.'),
      aliquota_faixa_percentual: percent(
        'Alíquota da faixa do INSS em que o bruto cai, em %.',
      ),
      aliquota_efetiva_percentual: percent('INSS sobre o bruto, em %.'),
      no_teto: {
        type: 'boolean',
        description: 'O INSS chegou ao teto de contribuição.',
      },
    }),
    irrf: object({
      valor: reais('IRRF do mês, em reais.'),
      aliquota_faixa_percentual: percent(
        'Alíquota da faixa do IRRF em que a base cai, em %.',
      ),
      aliquota_efetiva_percentual: percent('IRRF sobre o bruto, em %.'),
      isento_pelo_redutor: {
        type: 'boolean',
        description:
          'A tabela cobraria imposto, mas o redutor da Lei 15.270/2025 o zerou.',
      },
    }),
    descontos_opcionais: object({
      plano_saude: reais('Em reais.'),
      vale_refeicao: reais('Em reais.'),
      vale_transporte: reais('Descontado de fato, já limitado a 6% do bruto.'),
      vale_transporte_limitado_a_6_por_cento: {
        type: 'boolean',
        description: 'O vale-transporte informado passou de 6% do bruto.',
      },
      outros_descontos: reais('Em reais.'),
      total: reais('Soma dos descontos opcionais, em reais.'),
    }),
    observacao: { type: 'string' },
  })
}

/**
 * Entrada da ferramenta validada como o inputSchema declara: o valor
 * principal (bruto ou líquido desejado) e as opções de calculateNetSalary.
 * Campo desconhecido é recusado, para um desconto com nome errado não sumir
 * da conta sem aviso. null num campo opcional vale zero, como campo vazio.
 */
function salaryToolArgs(rawInput, mainField) {
  const input = toolInput(rawInput)
  const fields = [mainField, ...SALARY_TOOL_FIELDS]
  const unknown = Object.keys(input).filter((key) => !fields.includes(key))
  if (unknown.length > 0) {
    throw new RangeError(
      `Campo desconhecido: ${unknown.join(', ')}. A ferramenta aceita ${fields.join(', ')}.`,
    )
  }

  const limit = formatCurrency(MAX_TARGET_NET)
  const isAmount = (value) =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_TARGET_NET

  const amount = input[mainField]
  if (!isAmount(amount) || amount === 0) {
    throw new RangeError(
      `${mainField} precisa ser um valor em reais maior que zero e de até ${limit}.`,
    )
  }

  const dependents = input.dependentes ?? 0
  if (!Number.isInteger(dependents) || dependents < 0) {
    throw new RangeError(
      'dependentes precisa ser um inteiro igual ou maior que zero.',
    )
  }
  const options = { dependents }
  SALARY_TOOL_DEDUCTIONS.forEach(([field, key]) => {
    const value = input[field] ?? 0
    if (!isAmount(value)) {
      throw new RangeError(
        `${field} precisa ser um valor em reais de zero a ${limit}.`,
      )
    }
    options[key] = value
  })
  return { amount, options }
}

// Resultado de calculateNetSalary no formato da ferramenta.
function salaryToolResult(results, options) {
  // Alíquotas efetivas da mesma função que a tela usa (summarizeResult).
  const summary = summarizeResult(results)
  const optional = results.optional
  return {
    salario_bruto: asShown(results.grossSalary),
    salario_liquido: asShown(results.netSalary),
    total_descontos: asShown(results.totalDeductions),
    descontos_superam_bruto: results.deductionsExceedGross,
    inss: {
      valor: asShown(results.inss.value),
      aliquota_faixa_percentual: asShown(results.inss.rate * 100),
      aliquota_efetiva_percentual: asShown(summary.inssEffectiveRate),
      no_teto: results.inss.value >= inssCeiling - 0.005,
    },
    irrf: {
      valor: asShown(results.irrf.value),
      aliquota_faixa_percentual: asShown(results.irrf.rate * 100),
      aliquota_efetiva_percentual: asShown(summary.irrfEffectiveRate),
      isento_pelo_redutor: results.irrf.exemptByReduction,
    },
    descontos_opcionais: {
      plano_saude: asShown(optional.healthPlan),
      vale_refeicao: asShown(optional.mealVoucher),
      vale_transporte: asShown(optional.transportVoucher),
      vale_transporte_limitado_a_6_por_cento:
        options.transportVoucher - optional.transportVoucher >= 0.005,
      outros_descontos: asShown(optional.otherDeductions),
      total: asShown(optional.total),
    },
    observacao: SALARY_TOOL_NOTE,
  }
}

/** As ferramentas WebMCP da página: cálculo direto e inverso. */
function salaryWebMCPTools() {
  return [
    {
      name: 'calcular_salario_liquido',
      title: 'Calcular salário líquido',
      description:
        'Calcula o salário líquido mensal de um empregado CLT no Brasil a partir do salário bruto: desconta INSS e IRRF pelas tabelas de 2026 (com o redutor do IRRF da Lei 15.270/2025) e os descontos opcionais informados. Valores em reais (BRL).',
      inputSchema: salaryToolInputSchema(
        'salario_bruto',
        'Salário bruto mensal da carteira, em reais.',
      ),
      outputSchema: salaryToolOutputSchema(),
      annotations: { readOnlyHint: true },
      async execute(rawInput) {
        const { amount, options } = salaryToolArgs(rawInput, 'salario_bruto')
        const results = calculateNetSalary({ ...options, grossSalary: amount })
        return salaryToolResult(results, options)
      },
    },
    {
      name: 'calcular_salario_bruto_necessario',
      title: 'Calcular salário bruto para um líquido',
      description:
        'Calcula o salário bruto mensal (CLT, Brasil) necessário para receber um salário líquido desejado, com as regras de calcular_salario_liquido: INSS e IRRF de 2026 e os descontos opcionais informados. Devolve o menor bruto, ao centavo, cujo líquido chega ao valor pedido. Valores em reais (BRL).',
      inputSchema: salaryToolInputSchema(
        'salario_liquido_desejado',
        'Quanto deve cair na conta por mês, já com os descontos, em reais.',
      ),
      outputSchema: salaryToolOutputSchema({
        salario_liquido_desejado: {
          type: 'number',
          description: 'O líquido pedido, em reais, ao centavo.',
        },
      }),
      annotations: { readOnlyHint: true },
      async execute(rawInput) {
        const { amount, options } = salaryToolArgs(
          rawInput,
          'salario_liquido_desejado',
        )
        // Dentro dos limites do schema a busca sempre acha o bruto, abaixo de
        // R$ 1 bilhão (ver brutoParaLiquido em js/folha.js).
        const results = brutoParaLiquido(amount, options)
        return {
          salario_liquido_desejado: results.liquidoDesejado,
          ...salaryToolResult(results, options),
        }
      },
    },
  ]
}

// --- Frase em linguagem natural (js/frase.js) ---
// "ganho 6 mil, tenho 2 filhos e pago 300 de plano" preenche o formulário.
// Palavras sem acento. As de até 3 letras valem só inteiras; as maiores
// valem como começo de palavra ("ganh" pega ganho, ganha, ganhar).
const PHRASE_FIELDS = [
  {
    nome: 'liquido',
    palavras: ['liquid', 'limpo', 'na conta', 'no bolso', 'na mao'],
    tipo: 'valor',
    principal: true,
    forte: true,
    minimo: 100,
  },
  {
    nome: 'bruto',
    palavras: ['brut'],
    tipo: 'valor',
    principal: true,
    forte: true,
    minimo: 100,
  },
  {
    nome: 'bruto',
    palavras: [
      'salario',
      'ganh',
      'recebo',
      'recebe',
      'carteira',
      'remuner',
      'renda',
      'clt',
      'vencimento',
      'holerite',
      'contracheque',
      'ordenado',
      'provento',
      'piso',
      'tiro',
      'faco',
    ],
    tipo: 'valor',
    principal: true,
    padrao: true,
    minimo: 100,
  },
  {
    nome: 'dependentes',
    palavras: [
      'filh',
      'dependent',
      'crianc',
      'entead',
      'bebe',
      'neto',
      'neta',
      'menor',
    ],
    tipo: 'contagem',
  },
  {
    nome: 'healthPlan',
    palavras: [
      'plano',
      'convenio',
      'saude',
      'assistencia medica',
      'medico',
      'odonto',
      'dental',
      'dentari',
      'copart',
      'unimed',
      'amil',
      'hapvida',
      'sulamerica',
      'notredame',
    ],
    tipo: 'valor',
  },
  {
    nome: 'mealVoucher',
    palavras: [
      'vale refeicao',
      'vale alimentacao',
      'vr',
      'va',
      'refeic',
      'alimentac',
      'ticket',
      'tiquet',
      'cesta basica',
      'comida',
      'almoc',
      'sodexo',
      'alelo',
      'pluxee',
      'caju',
      'flash',
      'swile',
    ],
    tipo: 'valor',
    // O campo é a parte paga pela pessoa: "tenho 2.100 de VR" é benefício.
    pago: true,
  },
  {
    nome: 'transportVoucher',
    palavras: [
      'vale transporte',
      'vt',
      'transp',
      'onibus',
      'conduc',
      'passag',
      'metro=',
      'bilhete',
      'locomoc',
      'riocard',
    ],
    tipo: 'valor',
  },
  {
    nome: 'otherDeductions',
    palavras: [
      'pensao alimenticia',
      'consign',
      'emprest',
      'pensao',
      'adiant',
      'sindic',
      'seguro',
      'farmacia',
      'parcela',
      'mensalidade',
      'gympass',
      'wellhub',
      'totalpass',
    ],
    tipo: 'valor',
  },
  // "Desconto" e "outros" só levam o número que nenhum campo mais certo
  // alcança: "desconto de 50 no VR" é do VR.
  {
    nome: 'otherDeductions',
    palavras: ['desconto', 'outros'],
    tipo: 'valor',
    generico: true,
  },
  // "Vale" sozinho pode ser refeição, transporte ou adiantamento: a página
  // pergunta antes de usar.
  { nome: 'vale', palavras: ['vale'], tipo: 'valor' },
]

// Descontos opcionais na ordem e com o nome do resumo.
const PHRASE_DEDUCTIONS = [
  ['healthPlan', 'plano de saúde'],
  ['mealVoucher', 'vale-refeição'],
  ['transportVoucher', 'vale-transporte'],
  ['otherDeductions', 'outros descontos'],
]

const PHRASE_EXAMPLE = 'ganho 6 mil, 2 filhos, plano de 300'

// Dúvidas que a página pergunta depois de preencher. Cada resposta reescreve
// a frase (troca a palavra, ou insere uma depois da palavra ou do número) e a
// lê de novo, então a frase na caixa sempre descreve o que foi calculado.
const PHRASE_DOUBTS = {
  vale: {
    question: (value) => `${formatCurrency(value)} de "vale": qual é?`,
    choices: [
      { label: 'Vale-refeição', replace: 'vale-refeição' },
      { label: 'Vale-transporte', replace: 'vale-transporte' },
      { label: 'Adiantamento', replace: 'adiantamento' },
    ],
  },
  mealVoucher: {
    question: (value) =>
      `${formatCurrency(value)} de vale-refeição: é descontado do salário ou é o valor que você recebe?`,
    choices: [
      { label: 'Descontado do salário', afterKeyword: ' descontado' },
      { label: 'Valor que recebo', afterKeyword: ' recebido' },
    ],
  },
  gross: {
    question: (value) =>
      `${formatCurrency(value)}: é o salário bruto ou o que cai na conta?`,
    choices: [
      { label: 'Salário bruto', afterNumber: ' bruto' },
      { label: 'Cai na conta', afterNumber: ' líquido' },
    ],
  },
}

/** A dúvida de uma origem da leitura, ou null. */
function doubtOf(origin) {
  let kind = null
  if (origin.campo === 'vale') kind = 'vale'
  else if (origin.campo === 'mealVoucher' && origin.sentido === 'indefinido') {
    kind = 'mealVoucher'
  } else if (
    origin.campo === 'bruto' &&
    (origin.palavra ?? '').startsWith('receb')
  ) {
    // "recebo 4 mil" pode ser o bruto ou o que cai na conta.
    kind = 'gross'
  }
  if (!kind) return null
  return {
    kind,
    value: origin.valor,
    keyword: origin.chave,
    number: origin.numero,
  }
}

/**
 * A frase lida para o formulário: o modo, o valor principal (bruto ou
 * líquido desejado), os dependentes, os descontos e as dúvidas, na ordem da
 * frase. Campos que a frase não cita voltam a vazio: a frase descreve o caso
 * inteiro.
 */
function interpretSalaryPhrase(text) {
  // Valores até o teto do cálculo inverso (R$ 100 milhões).
  const fields = PHRASE_FIELDS.map((field) =>
    field.tipo === 'valor' ? { ...field, maximo: MAX_TARGET_NET } : field,
  )
  const { valores, naoUsados, origens } = lerFrase(text, fields)
  const inverse = valores.liquido !== undefined
  const deductions = {}
  PHRASE_DEDUCTIONS.forEach(([key]) => {
    // "sem plano" chega como zero: o campo fica vazio, como os não citados.
    if (valores[key] > 0) deductions[key] = valores[key]
  })
  const doubts = origens
    .map(doubtOf)
    .filter(Boolean)
    .sort((a, b) => a.number.de - b.number.de)
  return {
    mode: inverse ? 'inverso' : 'direto',
    main: inverse ? valores.liquido : valores.bruto,
    dependents: valores.dependentes,
    deductions,
    unused: naoUsados,
    doubts,
  }
}

/** A frase com a resposta de uma dúvida aplicada. */
function answerSalaryDoubt(text, doubt, choice) {
  if (choice.replace !== undefined) {
    return (
      text.slice(0, doubt.keyword.de) +
      choice.replace +
      text.slice(doubt.keyword.ate)
    )
  }
  const at =
    choice.afterKeyword !== undefined ? doubt.keyword.ate : doubt.number.ate
  const insert = choice.afterKeyword ?? choice.afterNumber
  return text.slice(0, at) + insert + text.slice(at)
}

// "a, b e c"
function joinList(items) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

const deductionLabel = (key) =>
  PHRASE_DEDUCTIONS.find(([name]) => name === key)?.[1] ?? key

/** O que a frase preencheu, para a pessoa conferir. */
function describeSalaryPhrase(reading) {
  if (reading.main === undefined) {
    const yearly = reading.unused.find((item) => item.motivo === 'anual')
    if (yearly) {
      return `${formatCurrency(yearly.valor)} por ano ficou de fora: escreva o salário por mês, por exemplo: ${PHRASE_EXAMPLE}.`
    }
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

  const plain = reading.unused.filter((item) => !item.motivo)
  if (plain.length > 0) {
    const values = plain.map((item) => {
      if (!Number.isFinite(item.valor)) return 'um número longo demais'
      const number = formatNumber(
        item.valor,
        Number.isInteger(item.valor) ? 0 : 2,
      )
      return item.percentual ? `${number}%` : number
    })
    text += ` Não usei: ${joinList(values)}.`
  }
  reading.unused.forEach((item) => {
    if (item.motivo === 'recebido') {
      text += ` O ${deductionLabel(item.campo)} de ${formatCurrency(item.valor)} ficou de fora: é o que você recebe, e só a parte descontada sai do salário.`
    } else if (item.motivo === 'anual') {
      text += ` ${formatCurrency(item.valor)} por ano ficou de fora: escreva o valor por mês.`
    }
  })
  return text
}

document.addEventListener('DOMContentLoaded', function () {
  if (typeof registerWebMCPTools === 'function') {
    registerWebMCPTools(salaryWebMCPTools())
  }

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
    showDoubt(null)
  })

  // Frase: preenche o formulário com o que foi entendido e calcula. Sem o
  // salário na frase, só avisa e não mexe nos campos.
  const phraseInput = byId('salaryPhrase')
  const doubtBox = byId('phraseQuestion')
  const doubtChoices = byId('phraseChoices')

  // Uma dúvida por vez, depois do cálculo: a resposta reescreve a frase e
  // preenche de novo.
  function showDoubt(doubt, askedText) {
    if (!doubtBox || !doubtChoices) return
    doubtChoices.replaceChildren()
    doubtBox.hidden = !doubt
    if (!doubt) return
    const config = PHRASE_DOUBTS[doubt.kind]
    setText('phraseQuestionText', config.question(doubt.value))
    config.choices.forEach((choice) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'btn btn--ghost'
      button.textContent = choice.label
      button.addEventListener('click', () => {
        // As posições valem para o texto da pergunta. Se a frase mudou
        // depois, lê de novo em vez de reescrever no lugar errado.
        if (phraseInput.value === askedText) {
          phraseInput.value = answerSalaryDoubt(askedText, doubt, choice)
        }
        applyPhrase()
        // Próxima dúvida, se houver; senão, de volta à frase.
        const next = doubtChoices.querySelector('button')
        ;(next || phraseInput).focus()
      })
      doubtChoices.append(button)
    })
  }

  function applyPhrase() {
    if (!phraseInput || !phraseInput.value.trim()) return
    const reading = interpretSalaryPhrase(phraseInput.value)
    setText('phraseFeedback', describeSalaryPhrase(reading))
    showDoubt(
      reading.main === undefined ? null : reading.doubts[0] || null,
      phraseInput.value,
    )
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
    salaryWebMCPTools,
    SALARY_TOOL_NOTE,
    interpretSalaryPhrase,
    describeSalaryPhrase,
    answerSalaryDoubt,
    PHRASE_DOUBTS,
  }
}
