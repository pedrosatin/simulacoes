/**
 * @jest-environment jsdom
 */

const fs = require('fs')
const path = require('path')

const { criarIaDaFrase } = require('../js/frase-ia.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const clean = (value) => value.replace(/\s/g, ' ').trim()
const byId = (id) => document.getElementById(id)
const text = (id) => clean(byId(id).textContent)

describe('readingFromAi', () => {
  it('converts the AI JSON to the form reading', () => {
    expect(
      readingFromAi(
        {
          modo: 'bruto',
          valor: 6000,
          dependentes: 2,
          planoDeSaude: 300,
        },
        'ganho 6 mil, tenho 2 filhos e pago 300 de plano de saúde',
      ),
    ).toEqual({
      mode: 'direto',
      main: 6000,
      dependents: 2,
      deductions: { healthPlan: 300 },
      unused: [],
      doubts: [],
    })
  })

  it('reads a desired net as the reverse calculation', () => {
    expect(
      readingFromAi({ modo: 'liquido', valor: 7000 }, 'quero 7 mil líquido'),
    ).toMatchObject({ mode: 'inverso', main: 7000 })
  })

  it('keeps yearly and received values out, as the rules do', () => {
    const reading = readingFromAi(
      { modo: 'bruto', valorAnual: 72000, valeRefeicaoRecebido: 800 },
      'ganho 72 mil por ano e tenho 800 de VR',
    )
    expect(reading.main).toBeUndefined()
    expect(reading.unused).toEqual([
      { valor: 72000, percentual: false, motivo: 'anual' },
      {
        valor: 800,
        percentual: false,
        motivo: 'recebido',
        campo: 'mealVoucher',
      },
    ])
  })

  it.each([
    ['gross under R$ 100', { valor: 50 }, 'ganho 50'],
    ['gross above the ceiling', { valor: 2e8 }, 'ganho 200000000'],
  ])('leaves out a %s', (nome, json, frase) => {
    const reading = readingFromAi({ modo: 'bruto', ...json }, frase)
    expect(reading.main).toBeUndefined()
    expect(reading.unused).toEqual([{ valor: json.valor, percentual: false }])
  })

  it('validates dependents', () => {
    const frase = 'ganho 6 mil, 25 filhos, 2,5 netos'
    expect(
      readingFromAi({ modo: 'bruto', valor: 6000, dependentes: 25 }, frase),
    ).toMatchObject({
      dependents: undefined,
      unused: [{ valor: 25, percentual: false }],
    })
    expect(
      readingFromAi({ modo: 'bruto', valor: 6000, dependentes: 2.5 }, frase),
    ).toMatchObject({ dependents: undefined })
    expect(
      readingFromAi({ modo: 'bruto', valor: 6000, dependentes: -1 }, frase),
    ).toMatchObject({ dependents: undefined })
  })

  it('accepts zero dependents only when the phrase talks about children', () => {
    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, dependentes: 0 },
        'ganho 6 mil, sem filhos',
      ).dependents,
    ).toBe(0)
    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, dependentes: 0 },
        'ganho 6 mil',
      ).dependents,
    ).toBeUndefined()
  })

  it('ignores non-numbers, zeros and negative deductions', () => {
    const reading = readingFromAi(
      {
        modo: 'outro',
        valor: '6000',
        planoDeSaude: 0,
        valeTransporte: -300,
        outrosDescontos: Infinity,
        extra: 1,
      },
      'ganho 6000, 300 de passagem',
    )
    expect(reading).toMatchObject({
      mode: 'direto',
      main: undefined,
      deductions: {},
    })
  })

  it('leaves out values the phrase does not cite', () => {
    const reading = readingFromAi(
      { modo: 'bruto', valor: 6210, planoDeSaude: 2 },
      'ganho 6 mil e 2100 de vale',
    )
    expect(reading.main).toBeUndefined()
    expect(reading.unused).toEqual([
      { valor: 6210, motivo: 'inventado', campo: 'main' },
      { valor: 2, motivo: 'inventado', campo: 'healthPlan' },
    ])
  })

  it('accepts a sum of values from the phrase', () => {
    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6500, outrosDescontos: 700 },
        'ganho 6,5 mil, consignado 400 e pensão 300',
      ).deductions,
    ).toEqual({ otherDeductions: 700 })
  })

  it('rejects improper sums of salary and deduction', () => {
    const sumAsSalary = readingFromAi(
      { modo: 'bruto', valor: 6300, planoDeSaude: 300 },
      'salário bruto 6000 e plano de saúde 300',
    )
    expect(sumAsSalary.main).toBeUndefined()
    expect(sumAsSalary.unused).toContainEqual({
      valor: 6300,
      motivo: 'inventado',
      campo: 'main',
    })

    const splitThousand = readingFromAi(
      { modo: 'bruto', valor: 6300, planoDeSaude: 300 },
      'ganho 6 mil e 300 de plano de saúde',
    )
    expect(splitThousand.main).toBeUndefined()

    const salaryInDeduction = readingFromAi(
      { modo: 'bruto', valor: 6000, planoDeSaude: 6300 },
      'salário bruto 6000 e plano de saúde 300',
    )
    expect(salaryInDeduction.deductions).toEqual({})
    expect(salaryInDeduction.unused).toContainEqual({
      valor: 6300,
      percentual: false,
      motivo: 'divergente',
      campo: 'healthPlan',
    })
  })

  it('rejects annual salary returned as monthly and cross-field deduction values', () => {
    const annualAsMonthly = readingFromAi(
      { modo: 'bruto', valor: 72000 },
      'ganho 72 mil por ano',
    )
    expect(annualAsMonthly.main).toBeUndefined()
    expect(annualAsMonthly.unused).toEqual([
      { valor: 72000, percentual: false, motivo: 'anual' },
    ])

    const crossFieldSum = readingFromAi(
      { modo: 'bruto', valor: 6000, planoDeSaude: 302, dependentes: 2 },
      'Salário 6000, plano 300, dois dependentes',
    )
    expect(crossFieldSum.deductions).toEqual({})
    expect(crossFieldSum.unused).toContainEqual({
      valor: 302,
      percentual: false,
      motivo: 'divergente',
      campo: 'healthPlan',
    })

    const reusedSalary = readingFromAi(
      { modo: 'bruto', valor: 6000, planoDeSaude: 6000, dependentes: 2 },
      'Salário 6000, plano 300, dois dependentes',
    )
    expect(reusedSalary.deductions).toEqual({})
    expect(reusedSalary.unused).toContainEqual({
      valor: 6000,
      percentual: false,
      motivo: 'divergente',
      campo: 'healthPlan',
    })

    const reusedSalaryElsewhere = readingFromAi(
      { modo: 'bruto', valor: 6000, planoDeSaude: 300, valeTransporte: 6000 },
      'Salário 6000, plano 300, dois dependentes',
    )
    expect(reusedSalaryElsewhere.deductions).toEqual({ healthPlan: 300 })
    expect(reusedSalaryElsewhere.unused).toContainEqual({
      valor: 6000,
      percentual: false,
      motivo: 'divergente',
      campo: 'transportVoucher',
    })

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, planoDeSaude: 300 },
        'ganho 6 mil, unimed 200 e odonto 100',
      ).deductions,
    ).toEqual({ healthPlan: 300 })

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, outrosDescontos: 700 },
        'ganho 6 mil, clube 400 e academia 300',
      ).deductions,
    ).toEqual({ otherDeductions: 700 })
  })

  it('rejects partial deduction totals and silent omissions of unambiguous fields', () => {
    const partialHealth = readingFromAi(
      { modo: 'bruto', valor: 6000, planoDeSaude: 200 },
      'ganho 6 mil, unimed 200 e odonto 100',
    )
    expect(partialHealth.deductions).toEqual({})
    expect(partialHealth.unused).toContainEqual({
      valor: 200,
      percentual: false,
      motivo: 'divergente',
      campo: 'healthPlan',
    })

    const omittedFields = readingFromAi(
      { modo: 'bruto', valor: 6000 },
      'ganho 6 mil, 2 filhos, plano de 300',
    )
    expect(omittedFields.unused).toEqual(
      expect.arrayContaining([
        {
          valor: 2,
          percentual: false,
          motivo: 'divergente',
          campo: 'dependents',
        },
        {
          valor: 300,
          percentual: false,
          motivo: 'divergente',
          campo: 'healthPlan',
        },
      ]),
    )

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, planoDeSaude: 300, outrosDescontos: 50 },
        'ganho 6 mil, unimed 200, odonto 100 e academia 50',
      ).deductions,
    ).toEqual({ healthPlan: 300, otherDeductions: 50 })

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, outrosDescontos: 700 },
        'ganho 6 mil, consignado 400 e academia 300',
      ).deductions,
    ).toEqual({ otherDeductions: 700 })

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, valeRefeicaoRecebido: 500 },
        'ganho 6 mil, 500 de VR',
      ),
    ).toMatchObject({
      main: 6000,
      deductions: {},
      unused: [
        {
          valor: 500,
          percentual: false,
          motivo: 'recebido',
          campo: 'mealVoucher',
        },
      ],
    })
  })

  it('prevents double-counting an unbound number across deductions while preserving distinct occurrences', () => {
    const duplicated = readingFromAi(
      { modo: 'bruto', valor: 6000, planoDeSaude: 350, outrosDescontos: 50 },
      'ganho 6 mil, unimed 200, odonto 100 e academia 50',
    )
    expect(duplicated.deductions).toEqual({})
    expect(duplicated.unused).toEqual(
      expect.arrayContaining([
        {
          valor: 50,
          percentual: false,
          motivo: 'divergente',
          campo: 'healthPlan',
        },
        {
          valor: 50,
          percentual: false,
          motivo: 'divergente',
          campo: 'otherDeductions',
        },
      ]),
    )

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, planoDeSaude: 300, outrosDescontos: 50 },
        'ganho 6 mil, unimed 200, odonto 100 e academia 50',
      ).deductions,
    ).toEqual({ healthPlan: 300, otherDeductions: 50 })

    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, planoDeSaude: 350, outrosDescontos: 50 },
        'ganho 6 mil, unimed 200, odonto 100, exame 50 e academia 50',
      ).deductions,
    ).toEqual({ healthPlan: 350, otherDeductions: 50 })

    const manyUnboundPhrase =
      'ganho 6 mil, a 10, b 10, c 10, d 10, e 10, f 10, g 10, h 10, i 10, j 10, k 10, l 10, m 10, n 10'
    const overPoolLimit = readingFromAi(
      {
        modo: 'bruto',
        valor: 6000,
        planoDeSaude: 30,
        valeRefeicaoDescontado: 30,
        valeTransporte: 30,
        outrosDescontos: 30,
      },
      manyUnboundPhrase,
    )
    expect(overPoolLimit.deductions).toEqual({})
    expect(overPoolLimit.unused).toContainEqual({
      valor: 30,
      percentual: false,
      motivo: 'divergente',
      campo: 'healthPlan',
    })

    const overStepBudgetPhrase =
      'ganho 6 mil, a 10, b 10, c 10, d 10, e 10, f 10, g 10, h 10, i 10, j 15'
    const overStepBudget = readingFromAi(
      {
        modo: 'bruto',
        valor: 6000,
        planoDeSaude: 30,
        valeRefeicaoDescontado: 30,
        valeTransporte: 30,
        outrosDescontos: 10,
      },
      overStepBudgetPhrase,
    )
    expect(overStepBudget.deductions).toEqual({})
    expect(overStepBudget.unused).toContainEqual({
      valor: 30,
      percentual: false,
      motivo: 'divergente',
      campo: 'healthPlan',
    })
  })

  it('rejects silent salary or mode divergence against unambiguous rules', () => {
    const wrongSalary = readingFromAi(
      { modo: 'bruto', valor: 300, planoDeSaude: 300 },
      'salário bruto 6000 e plano de saúde 300',
    )
    expect(wrongSalary.main).toBeUndefined()
    expect(wrongSalary.unused).toContainEqual({
      valor: 300,
      percentual: false,
      motivo: 'divergente',
      campo: 'main',
    })

    const wrongModeToNet = readingFromAi(
      { modo: 'liquido', valor: 6000 },
      'salário bruto 6000',
    )
    expect(wrongModeToNet.main).toBeUndefined()
    expect(wrongModeToNet.unused).toContainEqual({
      valor: 6000,
      percentual: false,
      motivo: 'divergente',
      campo: 'mode',
    })

    const wrongModeToGross = readingFromAi(
      { modo: 'bruto', valor: 7000 },
      'quero 7 mil líquido',
    )
    expect(wrongModeToGross.main).toBeUndefined()
    expect(wrongModeToGross.unused).toContainEqual({
      valor: 7000,
      percentual: false,
      motivo: 'divergente',
      campo: 'mode',
    })

    expect(
      readingFromAi({ modo: 'liquido', valor: 4000 }, 'recebo 4 mil'),
    ).toMatchObject({ mode: 'inverso', main: 4000 })
  })

  it('does not turn a received meal voucher into a deduction', () => {
    const phrase =
      'Recebo 14500, sem filhos e tenho 2100 de vale refeição, e 100 de plano de saúde'
    const reading = readingFromAi(
      {
        modo: 'bruto',
        valor: 14500,
        dependentes: 0,
        planoDeSaude: 100,
        valeRefeicaoDescontado: 2100,
      },
      phrase,
    )
    expect(reading.deductions).toEqual({ healthPlan: 100 })
    expect(reading.unused).toEqual([
      {
        valor: 2100,
        percentual: false,
        motivo: 'recebido',
        campo: 'mealVoucher',
      },
    ])
    // "vale" sem pista também não vira desconto.
    expect(
      readingFromAi(
        { modo: 'bruto', valor: 6000, valeRefeicaoDescontado: 2100 },
        'ganho 6 mil e 2100 de vale',
      ).deductions,
    ).toEqual({})
  })

  it('keeps a paid meal voucher as a deduction', () => {
    expect(
      readingFromAi(
        { modo: 'bruto', valor: 5000, valeRefeicaoDescontado: 150 },
        'meu holerite dá 5 mil bruto, desconto 150 de sodexo, 2 crianças',
      ).deductions,
    ).toEqual({ mealVoucher: 150 })
  })

  it.each([
    [
      'plan as salary',
      { valor: 300, planoDeSaude: 300 },
      'plano de 300',
      'main',
    ],
    ['pension as salary', { valor: 400 }, 'pensão de 400', 'main'],
    ['vague voucher as salary', { valor: 500 }, 'tenho 500 de vale', 'main'],
    [
      'plan as dependents',
      { valor: 6000, dependentes: 10, planoDeSaude: 10 },
      'ganho 6 mil, plano de 10',
      'dependents',
    ],
  ])('rejects a number of another field: %s', (nome, json, frase, campo) => {
    const reading = readingFromAi({ modo: 'bruto', ...json }, frase)
    expect(reading[campo]).toBeUndefined()
    expect(reading.unused).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ motivo: 'divergente', campo }),
      ]),
    )
  })

  it('throws on a reply that is not an object', () => {
    expect(() => readingFromAi(null, 'ganho 6 mil')).toThrow(TypeError)
    expect(() => readingFromAi([1], 'ganho 6 mil')).toThrow(TypeError)
  })

  it('describes the schema fields the instructions explain', () => {
    Object.keys(SALARY_AI_TASK.esquema.properties).forEach((field) => {
      expect(SALARY_AI_TASK.instrucoes).toContain(field)
    })
    SALARY_AI_TASK.exemplos.forEach(({ resposta }) => {
      Object.keys(resposta).forEach((field) =>
        expect(SALARY_AI_TASK.esquema.properties).toHaveProperty(field),
      )
    })
  })
})

const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
}

function fakeNano(answers, availability = 'available') {
  const prompt = jest.fn(async (phrase, { signal } = {}) => {
    const answer = answers[phrase] ?? '{"modo":"bruto"}'
    if (answer instanceof Error) throw answer
    if (answer === 'pendente') {
      return new Promise((resolve, reject) => {
        signal?.addEventListener('abort', () => {
          const error = new Error('cancelado')
          error.name = 'AbortError'
          reject(error)
        })
      })
    }
    return answer
  })
  const session = {
    prompt,
    clone: jest.fn(async () => session),
    destroy: jest.fn(),
  }
  return {
    prompt,
    session,
    availability: jest.fn(async () => availability),
    create: jest.fn(async () => session),
  }
}

// Cada carga da página tira o DOMContentLoaded da anterior: senão as
// páginas antigas criariam outra IA a cada teste.
let pageHandlers = []
function capturePageHandlers(load) {
  const add = document.addEventListener
  document.addEventListener = function (type, handler, options) {
    if (type === 'DOMContentLoaded') pageHandlers.push(handler)
    return add.call(this, type, handler, options)
  }
  try {
    return load()
  } finally {
    document.addEventListener = add
  }
}

const { readingFromAi, SALARY_AI_TASK } = capturePageHandlers(() =>
  require('./salario-liquido.js'),
)

function loadPage(environment) {
  pageHandlers.forEach((handler) =>
    document.removeEventListener('DOMContentLoaded', handler),
  )
  pageHandlers = []
  document.body.innerHTML = MARKUP
  window.history.replaceState(null, '', '/salario-liquido/')
  window.criarIaDaFrase = environment
    ? (task) => criarIaDaFrase(task, environment)
    : undefined
  capturePageHandlers(() =>
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./salario-liquido.js')
    }),
  )
  document.dispatchEvent(new Event('DOMContentLoaded'))
}

const type = (phrase) => {
  byId('salaryPhrase').value = phrase
}
const press = () => byId('applyPhrase').click()

describe('AI on the page', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })
  afterEach(() => {
    delete window.criarIaDaFrase
  })

  it('stays as today without Gemini Nano', async () => {
    loadPage({ LanguageModel: undefined })
    await flush()
    expect(byId('phraseAi').hidden).toBe(true)
    type('ganho 6 mil, 2 filhos')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: salário bruto/)
  })

  it('stays as today when Gemini Nano is unavailable', async () => {
    loadPage({ LanguageModel: fakeNano({}, 'unavailable') })
    await flush()
    expect(byId('phraseAi').hidden).toBe(true)
    type('ganho 6 mil, 2 filhos')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: salário bruto/)
  })

  it('offers Nano saying Chrome downloads it and starts on click', async () => {
    const LanguageModel = fakeNano({}, 'downloadable')
    loadPage({ LanguageModel })
    await flush()
    expect(byId('phraseAi').hidden).toBe(false)
    expect(text('phraseAiAction')).toBe(
      'Ler frases com a IA do Chrome (o Chrome baixa o modelo uma vez)',
    )
    expect(LanguageModel.create).not.toHaveBeenCalled()

    // Sem aceitar, a frase vai pelas regras.
    type('ganho 6 mil, 2 filhos')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: /)
    expect(LanguageModel.create).not.toHaveBeenCalled()

    byId('phraseAiAction').click()
    expect(LanguageModel.create).toHaveBeenCalledTimes(1)
    expect(byId('phraseAiProgress').hidden).toBe(false)
    expect(text('phraseAiStatus')).toMatch(/^Baixando o modelo… /)
    await flush()
    expect(byId('phraseAiProgress').hidden).toBe(true)
    expect(text('phraseAiStatus')).toBe(
      'Frases lidas pela IA do navegador, no aparelho.',
    )
    expect(text('phraseAiAction')).toBe('Usar só as regras')
  })

  it('shows the download percentage for Nano', async () => {
    let report
    const LanguageModel = fakeNano({}, 'downloadable')
    LanguageModel.create.mockImplementation(
      ({ monitor }) =>
        new Promise(() => {
          monitor?.({
            addEventListener: (eventName, listener) => {
              if (eventName === 'downloadprogress') report = listener
            },
          })
        }),
    )
    loadPage({ LanguageModel })
    await flush()
    byId('phraseAiAction').click()
    report({ loaded: 0.42 })
    expect(text('phraseAiStatus')).toBe('Baixando o modelo… 42%')
    expect(byId('phraseAiProgress').value).toBe(42)
    expect(byId('phraseAiAction').hidden).toBe(true)
  })

  it('says when Nano preparation fails and keeps the rules', async () => {
    const LanguageModel = fakeNano({}, 'downloadable')
    LanguageModel.create.mockRejectedValue(new Error('espaço insuficiente'))
    loadPage({ LanguageModel })
    await flush()
    byId('phraseAiAction').click()
    await flush()
    expect(text('phraseAiStatus')).toBe(
      'Não deu para baixar o modelo (espaço insuficiente). As frases seguem pelas regras.',
    )
    expect(text('phraseAiAction')).toBe(
      'Ler frases com a IA do Chrome (o Chrome baixa o modelo uma vez)',
    )
    type('ganho 3000')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: /)
  })

  describe('with the model ready', () => {
    const PHRASE =
      'Recebo 14500, sem filhos e tenho 2100 de vale, e 100 de plano'
    let nano

    const ready = async (answers, extra = {}) => {
      nano = fakeNano(answers, 'available')
      loadPage({
        LanguageModel: nano,
        ...extra,
      })
      await flush()
    }

    it('reads the phrase with the AI and fills the form, without doubts', async () => {
      await ready({
        [PHRASE]:
          '{"modo":"bruto","valor":14500,"dependentes":0,"planoDeSaude":100,"valeRefeicaoRecebido":2100}',
      })
      expect(text('phraseAiAction')).toBe('Usar só as regras')
      type(PHRASE)
      press()
      expect(text('phraseFeedback')).toBe('Lendo com a IA do navegador…')
      await flush()

      expect(byId('grossSalary').value).toBe('14.500,00')
      expect(byId('dependents').value).toBe('0')
      expect(byId('healthPlan').value).toBe('100,00')
      expect(byId('mealVoucher').value).toBe('')
      expect(text('phraseFeedback')).toBe(
        'Entendi (IA do navegador): salário bruto de R$ 14.500,00, nenhum dependente e plano de saúde de R$ 100,00. O vale-refeição de R$ 2.100,00 ficou de fora: é o que você recebe, e só a parte descontada sai do salário.',
      )
      // As regras perguntariam sobre "recebo" e "vale"; a IA já decidiu.
      expect(byId('phraseQuestion').hidden).toBe(true)
      expect(byId('salaryResults').style.display).toBe('block')
      expect(byId('phraseRulesOnce').hidden).toBe(false)
    })

    it('switches to the reverse calculation', async () => {
      await ready({
        'quero receber 7 mil líquido': '{"modo":"liquido","valor":7000}',
      })
      type('quero receber 7 mil líquido')
      press()
      await flush()
      expect(text('targetNet')).toBe('R$ 7.000,00')
      expect(text('displayNetSalary')).toBe('R$ 9.389,84')
    })

    it('reads one phrase with the rules on request', async () => {
      await ready({
        [PHRASE]:
          '{"modo":"bruto","valor":14500,"dependentes":0,"planoDeSaude":100,"valeRefeicaoRecebido":2100}',
      })
      type(PHRASE)
      press()
      await flush()
      const calls = nano.prompt.mock.calls.length
      byId('phraseRulesOnce').click()
      expect(text('phraseFeedback')).toMatch(/^Entendi: salário bruto/)
      expect(byId('phraseQuestion').hidden).toBe(false)
      expect(byId('phraseRulesOnce').hidden).toBe(true)
      expect(nano.prompt.mock.calls.length).toBe(calls)
      // A próxima volta à IA.
      press()
      expect(text('phraseFeedback')).toBe('Lendo com a IA do navegador…')
    })

    it('keeps "só regras" for good', async () => {
      await ready({})
      byId('phraseAiAction').click()
      expect(window.localStorage.getItem('frase-ia:preferencia')).toBe('regras')
      expect(text('phraseAiStatus')).toBe('Frases lidas pelas regras.')
      expect(text('phraseAiAction')).toBe('Usar a IA do navegador')
      type('ganho 6 mil')
      press()
      expect(text('phraseFeedback')).toMatch(/^Entendi: /)
      expect(nano.prompt).not.toHaveBeenCalled()

      // Em outra visita a escolha continua.
      await ready({})
      expect(text('phraseAiAction')).toBe('Usar a IA do navegador')
      byId('phraseAiAction').click()
      expect(window.localStorage.getItem('frase-ia:preferencia')).toBeNull()
    })

    it.each([
      [
        'an error',
        new Error('device lost'),
        'A IA do navegador falhou; li pelas regras.',
      ],
      [
        'a reply out of format',
        'não sei',
        'A IA do navegador respondeu fora do formato; li pelas regras.',
      ],
    ])('falls back to the rules on %s', async (name, answer, note) => {
      await ready({ 'ganho 6 mil, 2 filhos': answer })
      type('ganho 6 mil, 2 filhos')
      press()
      await flush()
      expect(text('phraseFeedback')).toBe(
        `${note} Entendi: salário bruto de R$ 6.000,00 e 2 dependentes.`,
      )
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('phraseRulesOnce').hidden).toBe(true)
    })

    it('falls back to the rules on timeout', async () => {
      await ready({ 'ganho 6 mil': 'pendente' }, { tempoMaximo: 30 })
      type('ganho 6 mil')
      press()
      await new Promise((r) => setTimeout(r, 60))
      await flush()
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador demorou demais; li pelas regras. Entendi: salário bruto de R$ 6.000,00.',
      )
    })

    it('uses the rules when the AI misses the salary', async () => {
      await ready({ 'ganho 6 mil': '{"modo":"bruto"}' })
      type('ganho 6 mil')
      press()
      await flush()
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador não achou o salário; li pelas regras. Entendi: salário bruto de R$ 6.000,00.',
      )
    })

    it('ignores a reading overtaken by a newer one or a reset', async () => {
      await ready({
        'ganho 6 mil': 'pendente',
        'ganho 3000': '{"modo":"bruto","valor":3000}',
      })
      type('ganho 6 mil')
      press()
      type('ganho 3000')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('3.000,00')

      type('ganho 6 mil')
      press()
      byId('salaryForm').reset()
      await flush()
      expect(text('phraseFeedback')).toBe('')
    })

    it('does not take the plan as the salary when the phrase has none', async () => {
      await ready({
        'plano de 300': '{"modo":"bruto","valor":300,"planoDeSaude":300}',
      })
      type('plano de 300')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('')
      expect(byId('salaryResults').style.display).toBe('none')
      expect(text('phraseFeedback')).toMatch(
        /^A IA do navegador divergiu das regras; li pelas regras\. Não achei o salário/,
      )
    })

    describe('with a value only the AI understood', () => {
      const RENT = 'ganho 6 mil, plano de 300, gasto 1200 de aluguel'
      const answer =
        '{"modo":"bruto","valor":6000,"planoDeSaude":300,"outrosDescontos":1200}'
      const choice = (label) =>
        [...byId('phraseChoices').querySelectorAll('button')].find(
          (button) => button.textContent === label,
        )

      it('calculates without it and asks first', async () => {
        await ready({ [RENT]: answer })
        type(RENT)
        press()
        await flush()
        expect(byId('grossSalary').value).toBe('6.000,00')
        expect(byId('healthPlan').value).toBe('300,00')
        expect(byId('otherDeductions').value).toBe('')
        expect(text('phraseFeedback')).toBe(
          'Entendi (IA do navegador): salário bruto de R$ 6.000,00 e plano de saúde de R$ 300,00. Não usei: 1.200.',
        )
        expect(text('phraseQuestionText')).toBe(
          'Só a IA do navegador entendeu R$ 1.200,00 de desconto em outros descontos. Está certo?',
        )

        choice('Não usar').click()
        expect(byId('phraseQuestion').hidden).toBe(true)
        expect(byId('otherDeductions').value).toBe('')
      })

      it('uses it after the confirmation', async () => {
        await ready({ [RENT]: answer })
        type(RENT)
        press()
        await flush()
        choice('Sim, usar').click()
        expect(byId('phraseQuestion').hidden).toBe(true)
        expect(byId('otherDeductions').value).toBe('1.200,00')
        expect(byId('healthPlan').value).toBe('300,00')
        expect(text('phraseFeedback')).not.toMatch(/Não usei/)
      })

      it('reads again when the phrase changed before the answer', async () => {
        await ready({
          [RENT]: answer,
          'ganho 3000': '{"modo":"bruto","valor":3000}',
        })
        type(RENT)
        press()
        await flush()
        type('ganho 3000')
        choice('Sim, usar').click()
        await flush()
        expect(byId('grossSalary').value).toBe('3.000,00')
        expect(byId('otherDeductions').value).toBe('')
      })

      it.each([
        [
          'a field',
          () => {
            byId('grossSalary').value = '9.000,00'
            byId('grossSalary').dispatchEvent(
              new Event('input', { bubbles: true }),
            )
          },
          '9.000,00',
        ],
        [
          'the mode',
          () => document.querySelector('[data-mode="inverso"]').click(),
          '',
        ],
      ])('drops the question when %s changes', async (nome, change, main) => {
        await ready({ [RENT]: answer })
        type(RENT)
        press()
        await flush()
        change()
        expect(byId('phraseQuestion').hidden).toBe(true)
        expect(choice('Sim, usar')).toBeUndefined()
        expect(byId('grossSalary').value).toBe(main)
      })

      it('splits a total the rules read only in part', async () => {
        const phrase = 'ganho 6 mil, consignado 400 e academia 300'
        await ready({
          [phrase]: '{"modo":"bruto","valor":6000,"outrosDescontos":700}',
        })
        type(phrase)
        press()
        await flush()
        expect(byId('otherDeductions').value).toBe('400,00')
        choice('Sim, usar').click()
        expect(byId('otherDeductions').value).toBe('700,00')
      })
    })

    describe('when the person changes something during the reading', () => {
      const INTERRUPTED =
        'Parei a leitura porque você mudou os dados. Toque em Preencher para ler a frase de novo.'
      let answerNow
      const readSlowly = async () => {
        await ready({})
        nano.prompt.mockImplementation(
          () =>
            new Promise((resolve) => {
              answerNow = () => resolve('{"modo":"bruto","valor":6000}')
            }),
        )
        type('ganho 6 mil')
        press()
        await flush()
      }
      const input = (id, value) => {
        byId(id).value = value
        byId(id).dispatchEvent(new Event('input', { bubbles: true }))
      }

      it('keeps the typed field', async () => {
        await readSlowly()
        input('grossSalary', '9.000,00')
        answerNow()
        await flush()
        expect(byId('grossSalary').value).toBe('9.000,00')
        expect(text('phraseFeedback')).toBe(INTERRUPTED)
      })

      it('does not fill from the old phrase', async () => {
        await readSlowly()
        input('salaryPhrase', 'ganho 8 mil')
        answerNow()
        await flush()
        expect(byId('grossSalary').value).toBe('')
        expect(text('phraseFeedback')).toBe(INTERRUPTED)
      })

      it('keeps the chosen mode', async () => {
        await readSlowly()
        document.querySelector('[data-mode="inverso"]').click()
        answerNow()
        await flush()
        expect(
          document
            .querySelector('[data-mode="inverso"]')
            .getAttribute('aria-pressed'),
        ).toBe('true')
        expect(byId('grossSalary').value).toBe('')
      })
    })

    it('does not flash progress on focus once loaded and cancels reading on "só regras"', async () => {
      await ready({ 'ganho 6 mil': 'pendente' })
      byId('salaryPhrase').dispatchEvent(new Event('focus'))
      await flush()
      expect(byId('phraseAiProgress').hidden).toBe(true)

      byId('salaryPhrase').dispatchEvent(new Event('focus'))
      expect(byId('phraseAiProgress').hidden).toBe(true)

      type('ganho 6 mil')
      press()
      byId('phraseAiAction').click()
      await flush()
      expect(byId('grossSalary').value).toBe('')
    })

    it('falls back to rules when AI sums salary with deduction or diverges on mode', async () => {
      await ready({
        'salário bruto 6000 e plano de saúde 300':
          '{"modo":"bruto","valor":6300,"planoDeSaude":300}',
        'quero 7 mil líquido': '{"modo":"bruto","valor":7000}',
      })

      type('salário bruto 6000 e plano de saúde 300')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('healthPlan').value).toBe('300,00')
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador não achou o salário; li pelas regras. Entendi: salário bruto de R$ 6.000,00 e plano de saúde de R$ 300,00.',
      )

      type('quero 7 mil líquido')
      press()
      await flush()
      expect(text('targetNet')).toBe('R$ 7.000,00')
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador divergiu das regras; li pelas regras. Entendi: líquido desejado de R$ 7.000,00.',
      )
    })

    it('falls back conservatively on cross-field deduction or annual salary', async () => {
      await ready({
        'Salário 6000, plano 300, dois dependentes':
          '{"modo":"bruto","valor":6000,"planoDeSaude":302,"dependentes":2}',
        'ganho 72 mil por ano': '{"modo":"bruto","valor":72000}',
      })

      type('Salário 6000, plano 300, dois dependentes')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('healthPlan').value).toBe('300,00')
      expect(byId('dependents').value).toBe('2')
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador divergiu das regras; li pelas regras. Entendi: salário bruto de R$ 6.000,00, 2 dependentes e plano de saúde de R$ 300,00.',
      )

      byId('salaryForm').reset()
      type('ganho 72 mil por ano')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('')
      expect(byId('salaryResults').style.display).toBe('none')
      expect(text('phraseFeedback')).toBe(
        'R$ 72.000,00 por ano ficou de fora: escreva o salário por mês, por exemplo: ganho 6 mil, 2 filhos, plano de 300.',
      )
    })

    it('falls back conservatively on partial deduction totals or silent omissions', async () => {
      await ready({
        'ganho 6 mil, unimed 200 e odonto 100':
          '{"modo":"bruto","valor":6000,"planoDeSaude":200}',
        'ganho 6 mil, 2 filhos, plano de 300': '{"modo":"bruto","valor":6000}',
      })

      type('ganho 6 mil, unimed 200 e odonto 100')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('healthPlan').value).toBe('300,00')
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador divergiu das regras; li pelas regras. Entendi: salário bruto de R$ 6.000,00 e plano de saúde de R$ 300,00.',
      )

      type('ganho 6 mil, 2 filhos, plano de 300')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('dependents').value).toBe('2')
      expect(byId('healthPlan').value).toBe('300,00')
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador divergiu das regras; li pelas regras. Entendi: salário bruto de R$ 6.000,00, 2 dependentes e plano de saúde de R$ 300,00.',
      )
    })

    it('falls back conservatively when AI double-counts an unbound number across deductions', async () => {
      const manyUnboundPhrase =
        'ganho 6 mil, a 10, b 10, c 10, d 10, e 10, f 10, g 10, h 10, i 10, j 10, k 10, l 10, m 10, n 10'
      await ready({
        'ganho 6 mil, unimed 200, odonto 100 e academia 50':
          '{"modo":"bruto","valor":6000,"planoDeSaude":350,"outrosDescontos":50}',
        [manyUnboundPhrase]:
          '{"modo":"bruto","valor":6000,"planoDeSaude":30,"valeRefeicaoDescontado":30,"valeTransporte":30,"outrosDescontos":30}',
      })

      type('ganho 6 mil, unimed 200, odonto 100 e academia 50')
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('healthPlan').value).toBe('300,00')
      expect(byId('otherDeductions').value).toBe('')
      expect(text('phraseFeedback')).toBe(
        'A IA do navegador divergiu das regras; li pelas regras. Entendi: salário bruto de R$ 6.000,00 e plano de saúde de R$ 300,00. Não usei: 50.',
      )

      type(manyUnboundPhrase)
      press()
      await flush()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('healthPlan').value).toBe('')
      expect(text('phraseFeedback')).toMatch(
        /^A IA do navegador divergiu das regras; li pelas regras\. Entendi: salário bruto de R\$ 6\.000,00\./,
      )
    })

    it('cancels reading and switches to rules even when localStorage is blocked', async () => {
      const blockedStorage = {
        getItem: () => {
          throw new Error('SecurityError')
        },
        setItem: () => {
          throw new Error('SecurityError')
        },
        removeItem: () => {
          throw new Error('SecurityError')
        },
      }
      await ready(
        { 'ganho 6 mil': 'pendente' },
        { armazenamento: blockedStorage },
      )
      type('ganho 6 mil')
      press()
      byId('phraseAiAction').click()
      await flush()

      expect(byId('grossSalary').value).toBe('')
      expect(text('phraseAiStatus')).toBe('Frases lidas pelas regras.')
      expect(text('phraseAiAction')).toBe('Usar a IA do navegador')

      const callsBefore = nano.prompt.mock.calls.length
      type('ganho 5 mil')
      press()
      expect(text('phraseFeedback')).toMatch(/^Entendi: salário bruto/)
      expect(nano.prompt.mock.calls.length).toBe(callsBefore)
    })
  })
})
