/**
 * @jest-environment jsdom
 *
 * Frase lida pela IA do navegador no Salário Líquido: validação do JSON,
 * oferta de download, leitura que preenche o formulário, queda para as
 * regras e preferência "só regras". Motores falsos, sem rede.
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

// --- Página ---

const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
}

function gpu() {
  return {
    requestAdapter: async () => ({ features: new Set(['shader-f16']) }),
  }
}

// WebLLM falso: responde pelo texto da frase. "pendente" só termina no
// interruptGenerate, com a resposta pela metade, como no WebLLM.
function fakeWebllm(answers) {
  let interrupt = () => {}
  const reply = (content) => ({ choices: [{ message: { content } }] })
  const create = jest.fn(async ({ messages }) => {
    const phrase = messages.at(-1).content
    const answer = answers[phrase] ?? '{"modo":"bruto"}'
    if (answer instanceof Error) throw answer
    if (answer === 'pendente') {
      return new Promise((resolve) => {
        interrupt = () => resolve(reply('{"modo'))
      })
    }
    return reply(answer)
  })
  return {
    create,
    hasModelInCache: async () => true,
    CreateMLCEngine: jest.fn(async (id, { initProgressCallback }) => {
      initProgressCallback({ progress: 0.42 })
      return {
        chat: { completions: { create } },
        interruptGenerate: jest.fn(() => interrupt()),
      }
    }),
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

  it('stays as today without an engine', async () => {
    loadPage({ LanguageModel: undefined, gpu: undefined })
    await flush()
    expect(byId('phraseAi').hidden).toBe(true)
    type('ganho 6 mil, 2 filhos')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: salário bruto/)
  })

  it('offers the download and fetches nothing until the click', async () => {
    const webllm = fakeWebllm({})
    const importar = jest.fn(async () => webllm)
    loadPage({ LanguageModel: undefined, gpu: gpu(), importar })
    await flush()

    expect(byId('phraseAi').hidden).toBe(false)
    expect(text('phraseAiAction')).toBe(
      'Ler frases com IA no aparelho (baixa cerca de 340 MB uma vez)',
    )
    expect(importar).not.toHaveBeenCalled()

    // Sem aceitar, a frase vai pelas regras.
    type('ganho 6 mil, 2 filhos')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: /)
    expect(importar).not.toHaveBeenCalled()

    byId('phraseAiAction').click()
    expect(byId('phraseAiProgress').hidden).toBe(false)
    expect(text('phraseAiStatus')).toMatch(/^Baixando o modelo… /)
    await flush()
    expect(importar).toHaveBeenCalledTimes(1)
    expect(webllm.CreateMLCEngine).toHaveBeenCalledTimes(1)
    expect(byId('phraseAiProgress').hidden).toBe(true)
    expect(text('phraseAiStatus')).toBe(
      'Frases lidas pela IA do navegador, no aparelho.',
    )
    expect(text('phraseAiAction')).toBe('Usar só as regras')
  })

  it('shows the download percentage', async () => {
    let report
    const webllm = fakeWebllm({})
    webllm.CreateMLCEngine.mockImplementation(
      (id, { initProgressCallback }) =>
        new Promise(() => {
          report = initProgressCallback
        }),
    )
    loadPage({
      LanguageModel: undefined,
      gpu: gpu(),
      importar: async () => webllm,
    })
    await flush()
    byId('phraseAiAction').click()
    await flush()
    report({ progress: 0.42 })
    expect(text('phraseAiStatus')).toBe('Baixando o modelo… 42%')
    expect(byId('phraseAiProgress').value).toBe(42)
    expect(byId('phraseAiAction').hidden).toBe(true)
  })

  it('says when the download fails and keeps the rules', async () => {
    const webllm = fakeWebllm({})
    webllm.CreateMLCEngine.mockRejectedValue(new Error('sem memória de vídeo'))
    loadPage({
      LanguageModel: undefined,
      gpu: gpu(),
      importar: async () => webllm,
    })
    await flush()
    byId('phraseAiAction').click()
    await flush()
    expect(text('phraseAiStatus')).toBe(
      'Não deu para baixar o modelo (sem memória de vídeo). As frases seguem pelas regras.',
    )
    expect(text('phraseAiAction')).toMatch(/^Ler frases com IA/)
    type('ganho 3000')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: /)
  })

  it('offers Nano saying Chrome downloads it', async () => {
    const LanguageModel = {
      availability: async () => 'downloadable',
      create: jest.fn(async () => ({})),
    }
    loadPage({ LanguageModel, gpu: undefined })
    await flush()
    expect(text('phraseAiAction')).toBe(
      'Ler frases com a IA do Chrome (o Chrome baixa o modelo uma vez)',
    )
    expect(LanguageModel.create).not.toHaveBeenCalled()
    byId('phraseAiAction').click()
    // Chamado dentro do clique, com a ativação do usuário.
    expect(LanguageModel.create).toHaveBeenCalledTimes(1)
  })

  describe('with the model ready', () => {
    const PHRASE =
      'Recebo 14500, sem filhos e tenho 2100 de vale, e 100 de plano'
    let webllm

    const ready = async (answers, extra = {}) => {
      webllm = fakeWebllm(answers)
      window.localStorage.setItem('frase-ia:webllm', 'Qwen3-0.6B-q4f16_1-MLC')
      loadPage({
        LanguageModel: undefined,
        gpu: gpu(),
        importar: async () => webllm,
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
      await ready({ [PHRASE]: '{"modo":"bruto","valor":14500}' })
      type(PHRASE)
      press()
      await flush()
      const calls = webllm.create.mock.calls.length
      byId('phraseRulesOnce').click()
      expect(text('phraseFeedback')).toMatch(/^Entendi: salário bruto/)
      expect(byId('phraseQuestion').hidden).toBe(false)
      expect(byId('phraseRulesOnce').hidden).toBe(true)
      expect(webllm.create.mock.calls.length).toBe(calls)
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
      expect(webllm.create).not.toHaveBeenCalledWith(
        expect.objectContaining({
          messages: expect.arrayContaining([
            { role: 'user', content: 'ganho 6 mil' },
          ]),
        }),
      )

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
  })
})
