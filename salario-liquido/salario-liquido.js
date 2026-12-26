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
        maximum: 20,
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
    additionalProperties: false,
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

// Opções de calculateNetSalary a partir da entrada já validada.
function salaryToolOptions(input) {
  const options = { dependents: input.dependentes ?? 0 }
  for (const [field, key] of SALARY_TOOL_DEDUCTIONS) {
    options[key] = input[field] ?? 0
  }
  return options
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
      execute(input) {
        const options = salaryToolOptions(input)
        const results = calculateNetSalary({
          ...options,
          grossSalary: input.salario_bruto,
        })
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
      execute(input) {
        const options = salaryToolOptions(input)
        // Dentro dos limites do schema a busca sempre acha o bruto, abaixo de
        // R$ 1 bilhão (ver brutoParaLiquido em js/folha.js).
        const results = brutoParaLiquido(
          input.salario_liquido_desejado,
          options,
        )
        return {
          salario_liquido_desejado: results.liquidoDesejado,
          ...salaryToolResult(results, options),
        }
      },
    },
  ].map(defineWebMCPTool)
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
function salaryPhraseFields() {
  return PHRASE_FIELDS.map((field) =>
    field.tipo === 'valor'
      ? Object.assign({}, field, { maximo: MAX_TARGET_NET })
      : field,
  )
}

function interpretSalaryPhrase(text) {
  const { valores, naoUsados, origens } = lerFrase(text, salaryPhraseFields())
  const inverse = valores.liquido !== undefined
  const deductions = {}
  PHRASE_DEDUCTIONS.forEach(([key]) => {
    // "sem plano" chega como zero: o campo fica vazio, como os não citados.
    if (valores[key] > 0) deductions[key] = valores[key]
  })
  const doubts = origens
    .map(doubtOf)
    .filter(Boolean)
    .toSorted((a, b) => a.number.de - b.number.de)
  return {
    mode: inverse ? 'inverso' : 'direto',
    main: inverse ? valores.liquido : valores.bruto,
    dependents: valores.dependentes,
    deductions,
    unused: naoUsados,
    doubts,
  }
}

// --- Frase lida pela IA do navegador (js/frase-ia.js) ---
// Quando há um modelo no aparelho, ele lê a frase e devolve este JSON. A
// página valida cada campo antes de usar: o modelo pode errar ou inventar.
const AI_MONEY_FIELDS = [
  ['planoDeSaude', 'healthPlan'],
  ['valeRefeicaoDescontado', 'mealVoucher'],
  ['valeTransporte', 'transportVoucher'],
  ['outrosDescontos', 'otherDeductions'],
]

// Só modo é obrigatório: o modelo escreve apenas os campos que a frase cita,
// o que encurta a resposta (cada token custa no aparelho).
const SALARY_AI_SCHEMA = {
  type: 'object',
  properties: {
    modo: { type: 'string', enum: ['bruto', 'liquido'] },
    valor: { type: 'number' },
    valorAnual: { type: 'number' },
    dependentes: { type: 'integer' },
    planoDeSaude: { type: 'number' },
    valeRefeicaoDescontado: { type: 'number' },
    valeRefeicaoRecebido: { type: 'number' },
    valeTransporte: { type: 'number' },
    outrosDescontos: { type: 'number' },
  },
  required: ['modo'],
  additionalProperties: false,
}

const SALARY_AI_INSTRUCTIONS = `Extraia os dados de uma frase sobre salário mensal no Brasil. Responda só com JSON e inclua apenas os campos que a frase cita. Valores em reais: "6 mil" é 6000, "12k" é 12000.
modo: "liquido" se o valor é o que a pessoa quer receber na conta (líquido, na conta, no bolso); senão "bruto". "recebo" ou "ganho" sem outra pista é "bruto".
valor: o salário por mês. Se a frase diz "por ano" ou "anual", use valorAnual e não use valor.
dependentes: filhos, crianças ou dependentes. "sem filhos" é 0.
planoDeSaude: plano de saúde ou convênio que a pessoa paga.
valeRefeicaoDescontado: vale-refeição ou alimentação (VR, VA, ticket, Sodexo, Alelo) que a pessoa paga ou que é descontado.
valeRefeicaoRecebido: vale-refeição que a pessoa tem ou recebe, ou um "vale" sem dizer qual. Não é desconto.
valeTransporte: vale-transporte, passagem ou ônibus descontado.
outrosDescontos: soma de pensão, consignado, empréstimo, sindicato ou adiantamento.`

const SALARY_AI_EXAMPLES = [
  {
    frase: 'ganho 5 mil, 1 filho, pago 200 de VR e 90 de sindicato',
    resposta: {
      modo: 'bruto',
      valor: 5000,
      dependentes: 1,
      valeRefeicaoDescontado: 200,
      outrosDescontos: 90,
    },
  },
  {
    frase: 'quero 4 mil na conta, convênio de 250',
    resposta: { modo: 'liquido', valor: 4000, planoDeSaude: 250 },
  },
  {
    frase: 'salário anual de 60 mil, sem filhos',
    resposta: { modo: 'bruto', valorAnual: 60000, dependentes: 0 },
  },
  {
    frase: 'recebo 3200, tenho 600 de vale alimentação e 3 crianças',
    resposta: {
      modo: 'bruto',
      valor: 3200,
      valeRefeicaoRecebido: 600,
      dependentes: 3,
    },
  },
  {
    frase: 'salário 9 mil bruto, desconto 120 de ônibus e 400 de pensão',
    resposta: {
      modo: 'bruto',
      valor: 9000,
      valeTransporte: 120,
      outrosDescontos: 400,
    },
  },
  {
    frase: 'preciso de 10 mil líquido, 1 dependente',
    resposta: { modo: 'liquido', valor: 10000, dependentes: 1 },
  },
  {
    frase: 'meu salário é 4.800, tenho três filhos e pago 180 de convênio',
    resposta: {
      modo: 'bruto',
      valor: 4800,
      dependentes: 3,
      planoDeSaude: 180,
    },
  },
  {
    frase: 'ganho 3 mil e 500 de vale, sem filhos',
    resposta: {
      modo: 'bruto',
      valor: 3000,
      valeRefeicaoRecebido: 500,
      dependentes: 0,
    },
  },
]

const SALARY_AI_TASK = {
  instrucoes: SALARY_AI_INSTRUCTIONS,
  exemplos: SALARY_AI_EXAMPLES,
  esquema: SALARY_AI_SCHEMA,
}

const isMoney = (value) => typeof value === 'number' && Number.isFinite(value)

/**
 * O JSON da IA no formato de interpretSalaryPhrase, validado: bruto e
 * líquido entre R$ 100 e o teto do cálculo, dependentes inteiros de 0 a 20,
 * descontos positivos. Valor fora dos limites vai para unused; valor que não
 * está na frase fica de fora com o motivo "inventado". Sem dúvidas: a IA já
 * decidiu.
 *
 * Duas travas com as regras: um vale-refeição que a frase diz que a pessoa
 * tem ou recebe (ou um "vale" sem pista) não vira desconto, e "nenhum
 * dependente" só entra se a frase fala de filhos ou dependentes.
 */
const sameAmount = (a, b) => Math.abs(a - b) < 0.005

function aiFieldPools(origens, naoUsados) {
  const byField = {}
  const unbound = []
  const free = []
  origens.forEach(({ campo, valor }) => {
    if (!Number.isFinite(valor)) return
    if (campo === 'vale') {
      unbound.push(valor)
      return
    }
    byField[campo] = byField[campo] ?? []
    byField[campo].push(valor)
  })
  naoUsados.forEach(({ valor, percentual, motivo }) => {
    if (!percentual && !motivo && Number.isFinite(valor)) {
      unbound.push(valor)
      free.push(valor)
    }
  })
  return { byField, unbound, free }
}

function aiDependents(deps, rules, pools, accept, outside, unused) {
  if (!isMoney(deps)) {
    if (rules.dependents !== undefined) {
      unused.push({
        valor: rules.dependents,
        percentual: false,
        motivo: 'divergente',
        campo: 'dependents',
      })
    }
    return undefined
  }
  if (!Number.isInteger(deps) || deps < 0 || deps > 20) {
    outside(deps)
    return undefined
  }
  if (rules.dependents !== undefined && deps !== rules.dependents) {
    unused.push({
      valor: deps,
      percentual: false,
      motivo: 'divergente',
      campo: 'dependents',
    })
    return undefined
  }
  if (deps === 0) return rules.dependents !== undefined ? 0 : undefined
  if (!accept(deps, 'dependents')) return undefined
  if (
    rules.dependents === undefined &&
    !valorDaFrase(deps, pools.free, { somar: false })
  ) {
    unused.push({
      valor: deps,
      percentual: false,
      motivo: 'divergente',
      campo: 'dependents',
    })
    return undefined
  }
  return deps
}

function validateAiDeduction(
  key,
  value,
  expected,
  pools,
  cited,
  outside,
  unused,
) {
  if (!isMoney(value)) {
    if (expected !== undefined) {
      unused.push({
        valor: expected,
        percentual: false,
        motivo: 'divergente',
        campo: key,
      })
    }
    return undefined
  }
  if (expected !== undefined) {
    const valid =
      sameAmount(value, expected) ||
      (value > expected &&
        valorDaFrase(value - expected, pools.unbound, { somar: true }))
    if (!valid) {
      unused.push({
        valor: value,
        percentual: false,
        motivo: 'divergente',
        campo: key,
      })
      return undefined
    }
  } else {
    const pool = [...(pools.byField[key] ?? []), ...pools.unbound]
    if (!valorDaFrase(value, pool, { somar: true })) {
      if (value !== 0) {
        const diverged = valorDaFrase(value, cited, { somar: true })
        unused.push(
          diverged
            ? {
                valor: value,
                percentual: false,
                motivo: 'divergente',
                campo: key,
              }
            : { valor: value, motivo: 'inventado', campo: key },
        )
      }
      return undefined
    }
  }
  if (value > 0 && value <= MAX_TARGET_NET) return value
  if (value !== 0) outside(value)
  return undefined
}

const MAX_UNBOUND_POOL = 12
const MAX_ALLOCATION_STEPS = 256

function sumMatches(pool, target, budget) {
  const matches = []
  for (let a = 0; a < pool.length; a++) {
    if (--budget.remaining < 0) return []
    if (sameAmount(pool[a], target)) matches.push([a])
    for (let b = a + 1; b < pool.length; b++) {
      if (--budget.remaining < 0) return []
      if (sameAmount(pool[a] + pool[b], target)) matches.push([a, b])
      for (let c = b + 1; c < pool.length; c++) {
        if (--budget.remaining < 0) return []
        if (sameAmount(pool[a] + pool[b] + pool[c], target)) {
          matches.push([a, b, c])
        }
      }
    }
  }
  return matches
}

function canAllocateUnbound(
  demands,
  pool,
  index = 0,
  budget = { remaining: MAX_ALLOCATION_STEPS },
) {
  if (index === demands.length) return true
  if (pool.length > MAX_UNBOUND_POOL || budget.remaining <= 0) return false
  const totalNeed = demands.slice(index).reduce((sum, item) => sum + item, 0)
  const totalPool = pool.reduce((sum, item) => sum + item, 0)
  if (totalNeed > totalPool + 0.005 * (demands.length - index)) return false
  for (const used of sumMatches(pool, demands[index], budget)) {
    const rest = pool.filter((_, pos) => !used.includes(pos))
    if (canAllocateUnbound(demands, rest, index + 1, budget)) return true
    if (budget.remaining <= 0) return false
  }
  return false
}

function unboundDemand(key, accepted, expected, hasMealDoubt, rules) {
  const mealBase =
    key === 'mealVoucher' && hasMealDoubt
      ? (rules.deductions.mealVoucher ?? 0)
      : 0
  const base =
    expected ?? (mealBase > 0 && accepted >= mealBase - 0.005 ? mealBase : 0)
  return accepted - base
}

function aiDeductionsAndReceived(json, rules, pools, cited, outside, unused) {
  const receivedByRules = (value) =>
    rules.unused.some(
      (item) => item.motivo === 'recebido' && sameAmount(item.valor, value),
    ) ||
    rules.doubts.some(
      (item) => item.kind === 'vale' && sameAmount(item.value, value),
    )
  const hasMealDoubt = rules.doubts.some((item) => item.kind === 'mealVoucher')
  const deductions = {}
  const demands = []
  let received = json.valeRefeicaoRecebido
  AI_MONEY_FIELDS.forEach(([name, key]) => {
    const value = json[name]
    if (
      isMoney(value) &&
      key === 'mealVoucher' &&
      value > 0 &&
      receivedByRules(value)
    ) {
      if (!isMoney(received) || received <= 0) received = value
      return
    }
    const expected =
      key === 'mealVoucher' && hasMealDoubt ? undefined : rules.deductions[key]
    const accepted = validateAiDeduction(
      key,
      value,
      expected,
      pools,
      cited,
      outside,
      unused,
    )
    if (accepted === undefined) return
    deductions[key] = accepted
    const extra = unboundDemand(key, accepted, expected, hasMealDoubt, rules)
    if (extra >= 0.005) demands.push({ key, value: extra })
  })
  if (
    demands.length > 0 &&
    !canAllocateUnbound(
      demands.map((item) => item.value),
      pools.unbound,
    )
  ) {
    demands.forEach(({ key, value }) => {
      delete deductions[key]
      unused.push({
        valor: value,
        percentual: false,
        motivo: 'divergente',
        campo: key,
      })
    })
  }
  return { deductions, received }
}

function aiMainSalary(valor, mode, rules, pools, accept, outside, unused) {
  if (!accept(valor, 'main')) return undefined
  if (valor < 100 || valor > MAX_TARGET_NET) {
    outside(valor)
    return undefined
  }
  const special = rules.unused.find(
    (item) =>
      (item.motivo === 'anual' ||
        item.motivo === 'recebido' ||
        item.percentual) &&
      sameAmount(item.valor, valor),
  )
  if (special) {
    if (special.motivo === 'anual' || special.motivo === 'recebido') {
      unused.push({ ...special, percentual: false })
    } else {
      unused.push({
        valor,
        percentual: false,
        motivo: 'divergente',
        campo: 'main',
      })
    }
    return undefined
  }
  if (rules.main === undefined) {
    if (valorDaFrase(valor, pools.free, { somar: false })) return valor
    unused.push({
      valor,
      percentual: false,
      motivo: 'divergente',
      campo: 'main',
    })
    return undefined
  }
  const mainDiverged = !sameAmount(valor, rules.main)
  const hasGrossDoubt = rules.doubts.some((item) => item.kind === 'gross')
  const modeDiverged = !hasGrossDoubt && mode !== rules.mode
  if (mainDiverged || modeDiverged) {
    unused.push({
      valor,
      percentual: false,
      motivo: 'divergente',
      campo: mainDiverged ? 'main' : 'mode',
    })
    return undefined
  }
  return valor
}

function readingFromAi(json, text) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new TypeError('Resposta da IA sem objeto.')
  }
  const fields = salaryPhraseFields()
  const parsed = lerFrase(text, fields)
  const rules = interpretSalaryPhrase(text)
  const cited = numerosDaFrase(text, fields)
  const pools = aiFieldPools(parsed.origens, parsed.naoUsados)
  const unused = []
  const accept = (value, campo) => {
    if (!isMoney(value)) return false
    if (!valorDaFrase(value, cited, { somar: false })) {
      if (value !== 0) unused.push({ valor: value, motivo: 'inventado', campo })
      return false
    }
    return true
  }
  const outside = (value) => unused.push({ valor: value, percentual: false })
  const hasUnused = (motivo, valor) =>
    unused.some(
      (item) => item.motivo === motivo && sameAmount(item.valor, valor),
    )

  const mode = json.modo === 'liquido' ? 'inverso' : 'direto'
  const main = aiMainSalary(
    json.valor,
    mode,
    rules,
    pools,
    accept,
    outside,
    unused,
  )
  const dependents = aiDependents(
    json.dependentes,
    rules,
    pools,
    accept,
    outside,
    unused,
  )
  const { deductions, received } = aiDeductionsAndReceived(
    json,
    rules,
    pools,
    cited,
    outside,
    unused,
  )

  if (
    isMoney(json.valorAnual) &&
    json.valorAnual > 0 &&
    accept(json.valorAnual, 'main') &&
    !hasUnused('anual', json.valorAnual)
  ) {
    unused.push({
      valor: json.valorAnual,
      percentual: false,
      motivo: 'anual',
    })
  }
  if (
    isMoney(received) &&
    received > 0 &&
    accept(received, 'mealVoucher') &&
    !hasUnused('recebido', received)
  ) {
    unused.push({
      valor: received,
      percentual: false,
      motivo: 'recebido',
      campo: 'mealVoucher',
    })
  }
  return {
    mode,
    main,
    dependents,
    deductions,
    unused,
    doubts: [],
  }
}

// A IA pode chamar "1200 de aluguel" de desconto; o que só ela leu espera confirmação.
function splitAiExtras(reading, rules) {
  const extras = []
  const unused = [...reading.unused]
  const hold = (valor, label) => {
    extras.push(label)
    unused.push({ valor, percentual: false })
  }
  let { main, dependents } = reading
  if (main !== undefined && rules.main === undefined) {
    const label =
      reading.mode === 'inverso' ? 'líquido desejado' : 'salário bruto'
    hold(main, `${formatCurrency(main)} de ${label}`)
    main = undefined
  }
  if (dependents > 0 && rules.dependents === undefined) {
    hold(dependents, pluralize(dependents, 'dependente', 'dependentes'))
    dependents = undefined
  }
  const deductions = { ...reading.deductions }
  PHRASE_DEDUCTIONS.forEach(([key, label]) => {
    if (deductions[key] === undefined) return
    const known = rules.deductions[key] ?? 0
    const extra = deductions[key] - known
    if (extra < 0.005) return
    hold(extra, `${formatCurrency(extra)} de desconto em ${label}`)
    if (known > 0) deductions[key] = known
    else delete deductions[key]
  })
  return {
    reading: { ...reading, main, dependents, deductions, unused },
    extras,
  }
}

// Textos da IA na página.
const AI_TEXTS = {
  reading: 'Lendo com a IA do navegador…',
  fallback: {
    TimeoutError: 'A IA do navegador demorou demais; li pelas regras.',
    JsonError: 'A IA do navegador respondeu fora do formato; li pelas regras.',
    default: 'A IA do navegador falhou; li pelas regras.',
  },
  noMain: 'A IA do navegador não achou o salário; li pelas regras.',
  diverged: 'A IA do navegador divergiu das regras; li pelas regras.',
  interrupted:
    'Parei a leitura porque você mudou os dados. Toque em Preencher para ler a frase de novo.',
  confirm: (extras) =>
    `Só a IA do navegador entendeu ${joinList(extras)}. Está certo?`,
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

/**
 * O que a frase preencheu, para a pessoa conferir. source "ia" diz que a IA
 * do navegador leu a frase.
 */
function describeSalaryPhrase(reading, source) {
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
  const who = source === 'ia' ? ' (IA do navegador)' : ''
  let text = `Entendi${who}: ${joinList(parts)}.`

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
    } else if (item.motivo === 'inventado') {
      text += ` A IA citou ${formatNumber(item.valor, Number.isInteger(item.valor) ? 0 : 2)}, que não está na frase: ficou de fora.`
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
    ;[
      'grossSalary',
      'dependents',
      'healthPlan',
      'mealVoucher',
      'transportVoucher',
      'otherDeductions',
    ].forEach((id) => {
      const el = byId(id)
      if (!el) return
      const invalid = id === fieldId
      el.classList.toggle('error', invalid)
      if (invalid) el.setAttribute('aria-invalid', 'true')
      else el.removeAttribute('aria-invalid')
    })
    if (fieldId) {
      const field = byId(fieldId)
      const details = field?.closest?.('details')
      if (details) details.open = true
      const anchor =
        byId(fieldId + '-help') || field?.closest?.('.input') || field
      anchor?.after(box)
      field?.focus()
    }
  }

  function hideResults() {
    resultsSection.style.display = 'none'
    if (emptyState) emptyState.hidden = false
  }

  salaryForm.addEventListener('input', ({ target }) => {
    interruptAiReading()
    if (target.id === 'salaryPhrase') return
    dismissAiQuestion()
    hideResults()
    showError('')
  })

  salaryForm.addEventListener(
    'invalid',
    ({ target }) => {
      hideResults()
      if (target.id && target.id !== 'salaryPhrase') {
        showError(target.validationMessage, target.id)
      }
    },
    true,
  )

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
      interruptAiReading()
      dismissAiQuestion()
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
    mostrarCompetencia()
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
    scrollToResult(resultsSection)
  }

  // "Limpar" volta o formulário e o resultado ao estado inicial.
  salaryForm.addEventListener('reset', () => {
    mainValues.direto = ''
    mainValues.inverso = ''
    showError('')
    hideResults()
    cancelAiReading()
    setText('phraseFeedback', '')
    setRulesOnce(false)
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
    if (!doubt) {
      showQuestion('', [])
      return
    }
    const config = PHRASE_DOUBTS[doubt.kind]
    showQuestion(
      config.question(doubt.value),
      config.choices.map((choice) => ({
        label: choice.label,
        onChoose: () => {
          // As posições valem para o texto da pergunta. Se a frase mudou
          // depois, lê de novo em vez de reescrever no lugar errado.
          if (phraseInput.value === askedText) {
            phraseInput.value = answerSalaryDoubt(askedText, doubt, choice)
            // A frase reescrita já não é ambígua: as regras a leem na hora.
            applyPhrase({ rulesOnly: true })
          } else {
            applyPhrase()
          }
        },
      })),
    )
  }

  function showQuestion(question, choices) {
    if (!doubtBox || !doubtChoices) return
    aiQuestionOpen = false
    doubtChoices.replaceChildren()
    doubtBox.hidden = choices.length === 0
    if (choices.length === 0) return
    setText('phraseQuestionText', question)
    choices.forEach(({ label, onChoose }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'btn btn--ghost'
      button.textContent = label
      button.addEventListener('click', () => {
        onChoose()
        // Próxima dúvida, se houver; senão, de volta à frase.
        const next = doubtChoices.querySelector('button')
        ;(next || phraseInput).focus()
      })
      doubtChoices.append(button)
    })
  }

  // Preenche o formulário com a leitura e calcula. source "ia" marca a
  // leitura da IA do navegador; note é uma linha antes do resumo.
  function fillFromReading(reading, { source, note } = {}) {
    const summary = describeSalaryPhrase(reading, source)
    setText('phraseFeedback', note ? `${note} ${summary}` : summary)
    setRulesOnce(source === 'ia')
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

  // --- IA do navegador (js/frase-ia.js) ---
  // Sem motor, nada aparece e a frase segue pelas regras.
  const aiBox = byId('phraseAi')
  const aiAction = byId('phraseAiAction')
  const aiProgress = byId('phraseAiProgress')
  const ai =
    aiBox && typeof window.criarIaDaFrase === 'function'
      ? window.criarIaDaFrase(SALARY_AI_TASK)
      : null
  // 'baixando' (download que a pessoa pediu) ou 'carregando' (do cache).
  let aiBusy = null
  let aiLoaded = false
  let aiPercent = 0
  let aiError = ''
  let aiReading = null
  let aiQuestionOpen = false
  let readingCount = 0

  const aiActive = () => ai?.estado === 'pronto' && !ai.soRegras

  function setRulesOnce(show) {
    const button = byId('phraseRulesOnce')
    if (button) button.hidden = !show
  }

  function renderAi() {
    if (!ai || !aiBox) return
    aiBox.hidden = ai.estado === 'indisponivel'
    if (aiBox.hidden) return
    aiProgress.hidden = aiBusy === null
    aiProgress.value = aiPercent
    let status = ''
    let action = ''
    if (aiBusy === 'baixando') {
      status = `Baixando o modelo… ${aiPercent}%`
    } else if (aiBusy === 'carregando') {
      status = `Preparando a IA do navegador… ${aiPercent}%`
    } else if (ai.estado === 'pronto') {
      status = ai.soRegras
        ? 'Frases lidas pelas regras.'
        : 'Frases lidas pela IA do navegador, no aparelho.'
      action = ai.soRegras ? 'Usar a IA do navegador' : 'Usar só as regras'
    } else {
      status = aiError
      action = 'Ler frases com a IA do Chrome (o Chrome baixa o modelo uma vez)'
    }
    setText('phraseAiStatus', status)
    aiAction.textContent = action
    aiAction.hidden = !action
  }

  // preparar() roda direto no clique: o download do Chrome exige a ativação.
  function prepareAi(busy) {
    aiBusy = busy
    aiPercent = 0
    aiError = ''
    const ready = ai.preparar({
      aoProgresso: (fraction) => {
        aiPercent = Math.min(100, Math.max(0, Math.round(fraction * 100)))
        renderAi()
      },
    })
    renderAi()
    return ready.then(
      () => {
        aiBusy = null
        aiLoaded = true
        renderAi()
      },
      (error) => {
        aiBusy = null
        if (busy === 'baixando') {
          const reason = error?.message || 'erro desconhecido'
          aiError = `Não deu para baixar o modelo (${reason}). As frases seguem pelas regras.`
        }
        renderAi()
      },
    )
  }

  aiAction?.addEventListener('click', () => {
    if (!ai || aiBusy) return
    if (ai.estado === 'pronto') {
      ai.soRegras = !ai.soRegras
      if (ai.soRegras) cancelAiReading()
      renderAi()
      return
    }
    ai.soRegras = false
    prepareAi('baixando')
  })

  // Com o modelo já no aparelho, carrega ao focar a frase, antes de ler.
  phraseInput?.addEventListener('focus', () => {
    if (aiActive() && !aiBusy && !aiLoaded) prepareAi('carregando')
  })

  if (ai) {
    ai.detectar()
      .then(() => renderAi())
      .catch(() => {})
  }

  function cancelAiReading() {
    readingCount += 1
    aiReading?.abort()
    aiReading = null
  }

  function interruptAiReading() {
    if (!aiReading) return
    cancelAiReading()
    setText('phraseFeedback', AI_TEXTS.interrupted)
  }

  function fillFromAi(reading, rules, text) {
    const { reading: confirmed, extras } = splitAiExtras(reading, rules)
    if (extras.length === 0) {
      fillFromReading(reading, { source: 'ia' })
      return
    }
    fillFromReading(confirmed, { source: 'ia' })
    showQuestion(AI_TEXTS.confirm(extras), [
      {
        label: 'Sim, usar',
        onChoose: () => {
          if (phraseInput.value === text) {
            fillFromReading(reading, { source: 'ia' })
          } else {
            applyPhrase()
          }
        },
      },
      { label: 'Não usar', onChoose: () => showDoubt(null) },
    ])
    aiQuestionOpen = true
  }

  // "Sim, usar" regrava o formulário inteiro e apagaria o que a pessoa corrigiu.
  function dismissAiQuestion() {
    if (aiQuestionOpen) showDoubt(null)
  }

  // Lê a frase pela IA, quando ativa, ou pelas regras. Na IA, qualquer erro
  // volta às regras com uma linha dizendo isso.
  function applyPhrase({ rulesOnly = false } = {}) {
    if (!phraseInput || !phraseInput.value.trim()) return undefined
    const text = phraseInput.value
    cancelAiReading()
    if (rulesOnly || !aiActive()) {
      fillFromReading(interpretSalaryPhrase(text))
      return undefined
    }

    const current = readingCount
    const controller = new AbortController()
    aiReading = controller
    setText('phraseFeedback', AI_TEXTS.reading)
    setRulesOnce(false)
    showDoubt(null)
    return ai
      .ler(text, { signal: controller.signal })
      .then((json) => readingFromAi(json, text))
      .then(
        (reading) => {
          if (current !== readingCount) return
          aiReading = null
          const diverged = reading.unused.some(
            (item) => item.motivo === 'divergente',
          )
          const rules = interpretSalaryPhrase(text)
          if (
            diverged ||
            (reading.main === undefined && rules.main !== undefined)
          ) {
            fillFromReading(rules, {
              note: diverged ? AI_TEXTS.diverged : AI_TEXTS.noMain,
            })
            return
          }
          fillFromAi(reading, rules, text)
        },
        (error) => {
          if (current !== readingCount) return
          aiReading = null
          fillFromReading(interpretSalaryPhrase(text), {
            note: AI_TEXTS.fallback[error?.name] ?? AI_TEXTS.fallback.default,
          })
        },
      )
  }

  byId('phraseRulesOnce')?.addEventListener('click', () =>
    applyPhrase({ rulesOnly: true }),
  )

  byId('applyPhrase')?.addEventListener('click', () => applyPhrase())
  // Enter no campo da frase preenche, em vez de enviar o formulário.
  phraseInput?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    applyPhrase()
  })

  // Event listener do formulário
  salaryForm.addEventListener('submit', function (e) {
    e.preventDefault()
    interruptAiReading()

    hideResults()
    showError('')
    // Coletar dados do formulário
    const formData = {
      grossSalary: parseLocaleNumber(byId('grossSalary').value),
      dependents: parseInt(byId('dependents').value) || 0,
      healthPlan: parseLocaleNumber(byId('healthPlan').value),
      mealVoucher: parseLocaleNumber(byId('mealVoucher').value),
      transportVoucher: parseLocaleNumber(byId('transportVoucher').value),
      otherDeductions: parseLocaleNumber(byId('otherDeductions').value),
    }

    const overflowField = moneyInputs.find((id) => Number.isNaN(formData[id]))
    if (overflowField) {
      showError(PRECISION_ERROR_MESSAGE, overflowField)
      return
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
      showError('Por favor, insira um salário bruto válido.', 'grossSalary')
      return
    }

    if (formData.dependents < 0) {
      showError('O número de dependentes não pode ser negativo.', 'dependents')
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
    readingFromAi,
    SALARY_AI_TASK,
  }
}
