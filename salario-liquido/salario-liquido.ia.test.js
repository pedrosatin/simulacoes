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

const READY =
  'Se sobrar um número na frase, a IA do navegador ajuda a entender. Tudo no aparelho.'

const flush = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0))
}

const numberAsked = (question) => question.match(/Número: (.+)$/)[1]

function fakeNano(answers, availability = 'available') {
  const prompt = jest.fn(async (phrase, { signal } = {}) => {
    const answer = answers[numberAsked(phrase)] ?? '{"tipo":"fora"}'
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

const {
  interpretSalaryPhrase,
  leftoverNumbers,
  withConfirmed,
  SALARY_AI_TASK,
  salaryAiQuestion,
} = capturePageHandlers(() => require('./salario-liquido.js'))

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

describe('leftoverNumbers', () => {
  const leftovers = (phrase) => leftoverNumbers(interpretSalaryPhrase(phrase))

  it('returns only what the rules did not use', () => {
    expect(leftovers('ganho 6 mil, 2 filhos, plano de 300')).toEqual([])
    expect(leftovers('ganho 5 mil e descontam 90 da academia')).toEqual([90])
  })

  it('leaves out percentages, yearly and received values', () => {
    expect(leftovers('ganho 5 mil, 6% de comissão')).toEqual([])
    expect(leftovers('ganho 5 mil e 13 mil por ano de bônus')).toEqual([])
    expect(leftovers('ganho 5 mil, tenho 800 de VR')).toEqual([])
  })

  it('asks nothing without a salary or above it', () => {
    expect(leftovers('plano de 300 e 90')).toEqual([])
    expect(leftovers('ganho 5 mil, comprei um carro de 40 mil')).toEqual([])
  })

  it('stops at four numbers', () => {
    expect(
      leftovers('ganho 6 mil, a 10, b 20, c 30, d 40, e 50, f 60'),
    ).toHaveLength(4)
  })
})

describe('withConfirmed', () => {
  it('adds to the deductions the rules found and does not change the input', () => {
    const reading = interpretSalaryPhrase(
      'ganho 6 mil, consignado 400 e academia 300',
    )
    const result = withConfirmed(reading, [{ tipo: 'desconto', valor: 300 }])
    expect(result.deductions).toEqual({ otherDeductions: 700 })
    expect(result.unused).toEqual([])
    expect(reading.deductions).toEqual({ otherDeductions: 400 })
    expect(reading.unused).toHaveLength(1)
  })
})

describe('SALARY_AI_TASK', () => {
  it('explains every type and uses only valid ones in the examples', () => {
    const types = SALARY_AI_TASK.esquema.properties.tipo.enum
    types.forEach((tipo) =>
      expect(SALARY_AI_TASK.instrucoes).toContain(`"${tipo}"`),
    )
    SALARY_AI_TASK.exemplos.forEach(({ resposta }) =>
      expect(types).toContain(resposta.tipo),
    )
  })
})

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
      'Usar também a IA do Chrome (baixa cerca de 4 GB uma vez)',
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
    expect(text('phraseAiStatus')).toBe(READY)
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
    expect(text('phraseAiStatus')).toBe(
      'Baixando o modelo… 42%. Enquanto isso, as frases seguem pelas regras.',
    )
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
      'Usar também a IA do Chrome (baixa cerca de 4 GB uma vez)',
    )
    type('ganho 3000')
    press()
    expect(text('phraseFeedback')).toMatch(/^Entendi: /)
  })

  describe('with the model ready', () => {
    const GYM = 'ganho 5 mil e descontam 90 da academia'
    const DISCOUNT = '{"tipo":"desconto"}'
    const DEPENDENTS = '{"tipo":"dependentes"}'
    let nano

    const ready = async (answers, extra = {}) => {
      nano = fakeNano(answers, 'available')
      loadPage({ LanguageModel: nano, ...extra })
      await flush()
    }
    const read = async (phrase) => {
      type(phrase)
      press()
      await flush()
    }
    const question = () =>
      byId('phraseQuestion').hidden ? null : text('phraseQuestionText')
    const choose = (label) =>
      [...byId('phraseChoices').querySelectorAll('button')]
        .find((button) => clean(button.textContent) === label)
        .click()

    it('fills with the rules at once and does not call the AI when nothing is left', async () => {
      await ready({})
      type('ganho 6 mil, 2 filhos, plano de 300')
      press()
      expect(byId('grossSalary').value).toBe('6.000,00')
      expect(byId('salaryResults').style.display).toBe('block')
      await flush()
      expect(nano.prompt).not.toHaveBeenCalled()
      expect(question()).toBeNull()
    })

    it('asks before using a deduction only the AI understood', async () => {
      await ready({ 90: DISCOUNT })
      type(GYM)
      press()
      expect(text('phraseFeedback')).toBe(
        'Entendi: salário bruto de R$ 5.000,00. Não usei: 90.',
      )
      expect(text('phraseAiStatus')).toBe('Vendo com a IA o que ficou de fora…')
      await flush()
      expect(nano.prompt.mock.calls[0][0]).toBe(salaryAiQuestion(GYM, 90))
      expect(byId('otherDeductions').value).toBe('')
      expect(question()).toBe('R$ 90,00: é descontado do seu salário na folha?')

      choose('Sim, descontar')
      expect(byId('otherDeductions').value).toBe('90,00')
      expect(text('phraseFeedback')).toBe(
        'Entendi: salário bruto de R$ 5.000,00 e outros descontos de R$ 90,00.',
      )
      expect(question()).toBeNull()
    })

    it('writes cents as the phrase does', async () => {
      await ready({ '45,50': DISCOUNT })
      await read('ganho 4 mil e descontam 45,50 do clube')
      choose('Sim, descontar')
      expect(byId('otherDeductions').value).toBe('45,50')
    })

    it('leaves the value out when the person says no', async () => {
      await ready({ 90: DISCOUNT })
      await read(GYM)
      choose('Não')
      expect(byId('otherDeductions').value).toBe('')
      expect(question()).toBeNull()
    })

    it('asks nothing when the AI says the number is something else', async () => {
      await ready({})
      await read('ganho 6 mil, gasto 1200 de aluguel')
      expect(nano.prompt).toHaveBeenCalledTimes(1)
      expect(question()).toBeNull()
      expect(text('phraseFeedback')).toMatch(/Não usei: 1\.200\.$/)
    })

    it('asks one number at a time and adds up the answers', async () => {
      await ready({ 400: DISCOUNT, 300: DISCOUNT, 2: DEPENDENTS })
      await read('ganho 6 mil, clube 400, academia 300 e 2 moleques')
      choose('Sim, descontar')
      expect(byId('otherDeductions').value).toBe('400,00')
      choose('Sim, descontar')
      expect(byId('otherDeductions').value).toBe('700,00')
      expect(question()).toBe('2: são dependentes no Imposto de Renda?')
      choose('Sim, 2 dependentes')
      expect(byId('dependents').value).toBe('2')
      expect(byId('otherDeductions').value).toBe('700,00')
    })

    it('never takes an age or an existing count as dependents', async () => {
      await ready({ 35: DEPENDENTS, 4: DEPENDENTS })
      await read('ganho 8 mil, tenho 35 anos')
      expect(question()).toBeNull()
      await read('ganho 8 mil, 2 filhos, moro com 4 pessoas')
      expect(question()).toBeNull()
      expect(byId('dependents').value).toBe('2')
    })

    it('keeps the questions of the rules and asks the AI after them', async () => {
      await ready({ 90: DISCOUNT })
      await read('recebo 4 mil, descontam 90 da academia')
      expect(nano.prompt).not.toHaveBeenCalled()
      expect(question()).toBe(
        'R$ 4.000,00: é o salário bruto ou o que cai na conta?',
      )
      choose('Cai na conta')
      await flush()
      expect(text('targetNet')).toBe('R$ 4.000,00')
      expect(question()).toBe('R$ 90,00: é descontado do seu salário na folha?')
      choose('Sim, descontar')
      expect(text('targetNet')).toBe('R$ 4.000,00')
      expect(byId('otherDeductions').value).toBe('90,00')
    })

    it('keeps "só regras" for good', async () => {
      await ready({ 90: DISCOUNT })
      byId('phraseAiAction').click()
      expect(window.localStorage.getItem('frase-ia:preferencia')).toBe('regras')
      expect(text('phraseAiStatus')).toBe('Frases lidas só pelas regras.')
      expect(text('phraseAiAction')).toBe('Usar a IA do navegador')
      await read(GYM)
      expect(nano.prompt).not.toHaveBeenCalled()

      // Em outra visita a escolha continua.
      await ready({})
      expect(text('phraseAiAction')).toBe('Usar a IA do navegador')
      byId('phraseAiAction').click()
      expect(window.localStorage.getItem('frase-ia:preferencia')).toBeNull()
    })

    it.each([
      ['an error', new Error('device lost'), {}],
      ['a reply out of format', 'não sei', {}],
      ['a timeout', 'pendente', { tempoMaximo: 5 }],
    ])('keeps the reading of the rules on %s', async (nome, answer, extra) => {
      await ready({ 90: answer }, extra)
      type(GYM)
      press()
      await new Promise((r) => setTimeout(r, 30))
      await flush()
      expect(byId('grossSalary').value).toBe('5.000,00')
      expect(question()).toBeNull()
      expect(text('phraseAiStatus')).toBe(
        'A IA do navegador não respondeu direito; confira os números que ficaram de fora.',
      )
    })

    it('still asks about the numbers that got an answer', async () => {
      await ready({ 400: new Error('falhou'), 300: DISCOUNT })
      await read('ganho 6 mil, clube 400 e academia 300')
      expect(question()).toBe(
        'R$ 300,00: é descontado do seu salário na folha?',
      )
    })

    describe('in one column', () => {
      let scrolledTo
      beforeEach(() => {
        scrolledTo = []
        window.matchMedia = (query) => ({
          matches: query.includes('max-width'),
        })
        Element.prototype.scrollIntoView = function () {
          scrolledTo.push(this.id)
        }
      })
      afterEach(() => {
        delete window.matchMedia
        delete Element.prototype.scrollIntoView
      })
      const lastScroll = () => scrolledTo.splice(0).at(-1)

      it('stays on the question of the rules until the answer', async () => {
        await ready({})
        await read('recebo 4 mil')
        expect(scrolledTo).not.toContain('salaryResults')
        expect(lastScroll()).toBe('phraseQuestion')
        choose('Salário bruto')
        expect(lastScroll()).toBe('salaryResults')
      })

      it('goes to the result when nothing is asked and on Calcular', async () => {
        await ready({})
        await read('ganho 6 mil')
        expect(lastScroll()).toBe('salaryResults')
        await read('recebo 4 mil')
        byId('salaryForm').requestSubmit()
        expect(lastScroll()).toBe('salaryResults')
      })

      it.each(['Sim, descontar', 'Não'])(
        'shows each question of the AI, then the result (%s)',
        async (answer) => {
          await ready({ 400: DISCOUNT, 300: DISCOUNT })
          await read('ganho 6 mil, clube 400 e academia 300')
          expect(lastScroll()).toBe('phraseQuestion')
          choose(answer)
          expect(scrolledTo).not.toContain('salaryResults')
          expect(lastScroll()).toBe('phraseQuestion')
          choose(answer)
          expect(lastScroll()).toBe('salaryResults')
        },
      )
    })

    describe('when the person changes something', () => {
      const changes = [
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
          'the phrase',
          () => {
            type('ganho 8 mil')
            byId('salaryPhrase').dispatchEvent(
              new Event('input', { bubbles: true }),
            )
          },
          '5.000,00',
        ],
        [
          'the mode',
          () => document.querySelector('[data-mode="inverso"]').click(),
          '',
        ],
        ['everything with Limpar', () => byId('salaryForm').reset(), ''],
        ['to only the rules', () => byId('phraseAiAction').click(), '5.000,00'],
      ]

      it.each(changes)(
        'ignores the late answer after %s',
        async (nome, change, main) => {
          let answerNow
          await ready({})
          nano.prompt.mockImplementation(
            () =>
              new Promise((resolve) => {
                answerNow = () => resolve(DISCOUNT)
              }),
          )
          await read(GYM)
          change()
          answerNow()
          await flush()
          expect(question()).toBeNull()
          expect(byId('grossSalary').value).toBe(main)
        },
      )

      it.each(changes)(
        'closes the question after %s',
        async (nome, change, main) => {
          await ready({ 90: DISCOUNT })
          await read(GYM)
          expect(question()).not.toBeNull()
          change()
          expect(question()).toBeNull()
          expect(byId('grossSalary').value).toBe(main)
        },
      )
    })

    it('shows no progress on focus once loaded', async () => {
      await ready({})
      byId('salaryPhrase').dispatchEvent(new Event('focus'))
      await flush()
      byId('salaryPhrase').dispatchEvent(new Event('focus'))
      expect(byId('phraseAiProgress').hidden).toBe(true)
    })
  })
})
