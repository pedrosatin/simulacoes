/**
 * @jest-environment jsdom
 *
 * Frase em linguagem natural do Salário Líquido: leitura, resumo e
 * preenchimento do formulário.
 */

const fs = require('fs')
const path = require('path')

const {
  interpretSalaryPhrase,
  describeSalaryPhrase,
  answerSalaryDoubt,
  PHRASE_DOUBTS,
} = require('./salario-liquido.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

// O Intl separa "R$" do número com espaço não-quebrável.
const clean = (value) => value.replace(/\s/g, ' ').trim()
const text = (id) => clean(document.getElementById(id).textContent)

const NONE = {
  dependents: undefined,
  deductions: {},
  unused: [],
  doubts: [],
}

// Dúvida esperada, sem as posições no texto.
const doubt = (kind, value) => expect.objectContaining({ kind, value })

describe('interpretSalaryPhrase', () => {
  it.each([
    [
      'ganho 6 mil, tenho 2 filhos e pago 300 de plano de saúde',
      {
        mode: 'direto',
        main: 6000,
        dependents: 2,
        deductions: { healthPlan: 300 },
      },
    ],
    [
      'Salário de R$ 6.000,00 com dois filhos',
      { mode: 'direto', main: 6000, dependents: 2 },
    ],
    ['ganho 6 mil e 500', { mode: 'direto', main: 6500 }],
    [
      'ganho 6 mil e 500 de plano',
      { mode: 'direto', main: 6000, deductions: { healthPlan: 500 } },
    ],
    ['quero receber 5 mil líquido', { mode: 'inverso', main: 5000 }],
    [
      'quanto preciso de bruto para cair 4.500 na conta?',
      { mode: 'inverso', main: 4500 },
    ],
    ['salário líquido de 5 mil', { mode: 'inverso', main: 5000 }],
    ['6 mil bruto, quanto fica líquido?', { mode: 'direto', main: 6000 }],
    [
      'ganho 6,5 mil, VR 200, VT 150, consignado 400 e pensão 300',
      {
        mode: 'direto',
        main: 6500,
        deductions: {
          mealVoucher: 200,
          transportVoucher: 150,
          otherDeductions: 700,
        },
        doubts: [doubt('mealVoucher', 200)],
      },
    ],
    [
      'ganho um salário de 8 mil, sem filhos',
      { mode: 'direto', main: 8000, dependents: 0 },
    ],
    [
      'clt de 12k com 3 dependentes e convênio de 450',
      {
        mode: 'direto',
        main: 12000,
        dependents: 3,
        deductions: { healthPlan: 450 },
      },
    ],
    [
      'recebo 2.500 por mês, plano de 5%',
      {
        mode: 'direto',
        main: 2500,
        unused: [{ valor: 5, percentual: true }],
        doubts: [doubt('gross', 2500)],
      },
    ],
    // Casos da revisão: nenhum valor pode trocar de campo em silêncio.
    [
      'ganho 6 mil, 300 de plano 200 de vr 100 de vt',
      {
        mode: 'direto',
        main: 6000,
        deductions: {
          healthPlan: 300,
          mealVoucher: 200,
          transportVoucher: 100,
        },
        doubts: [doubt('mealVoucher', 200)],
      },
    ],
    [
      'plano 300 vr 200 vt 100, ganho 5 mil',
      {
        mode: 'direto',
        main: 5000,
        deductions: {
          healthPlan: 300,
          mealVoucher: 200,
          transportVoucher: 100,
        },
        doubts: [doubt('mealVoucher', 200)],
      },
    ],
    ['2 mil e 500 reais de salário', { mode: 'direto', main: 2500 }],
    [
      'ganho 5 mil e 200 de VR',
      {
        mode: 'direto',
        main: 5000,
        deductions: { mealVoucher: 200 },
        doubts: [doubt('mealVoucher', 200)],
      },
    ],
    [
      'ganho 6 mil, não pago plano 300',
      {
        mode: 'direto',
        main: 6000,
        unused: [{ valor: 300, percentual: false }],
      },
    ],
    [
      'o plano é 300',
      { mode: 'direto', main: undefined, deductions: { healthPlan: 300 } },
    ],
    [
      'ganho 200 milhões',
      {
        mode: 'direto',
        main: undefined,
        unused: [{ valor: 200000000, percentual: false }],
      },
    ],
  ])('%s', (phrase, expected) => {
    expect(interpretSalaryPhrase(phrase)).toEqual({ ...NONE, ...expected })
  })

  it('reports a number too long to count instead of using it', () => {
    const reading = interpretSalaryPhrase('ganho ' + '9'.repeat(310))
    expect(reading.main).toBeUndefined()
    expect(describeSalaryPhrase(reading)).toBe(
      'Não achei o salário na frase. Escreva, por exemplo: ganho 6 mil, 2 filhos, plano de 300.',
    )
    const withSalary = interpretSalaryPhrase(
      'ganho 5 mil, plano ' + '9'.repeat(310),
    )
    expect(clean(describeSalaryPhrase(withSalary))).toBe(
      'Entendi: salário bruto de R$ 5.000,00. Não usei: um número longo demais.',
    )
  })

  it.each([
    ['ganho 5 mil, pago 50 de ticket', 'mealVoucher', 50],
    ['ganho 5 mil, desconto de 80 de sodexo', 'mealVoucher', 80],
    ['ganho 5 mil, pago 60 de vale-alimentação', 'mealVoucher', 60],
    ['ganho 5 mil, 200 de passagem', 'transportVoucher', 200],
    ['ganho 5 mil, metrô 180', 'transportVoucher', 180],
    ['ganho 5 mil, ônibus 150', 'transportVoucher', 150],
    ['ganho 5 mil, condução de 120', 'transportVoucher', 120],
    ['ganho 5 mil, unimed 400', 'healthPlan', 400],
    ['ganho 5 mil, odonto 40', 'healthPlan', 40],
    ['ganho 5 mil, coparticipação de 90', 'healthPlan', 90],
    ['ganho 5 mil, sindicato 40', 'otherDeductions', 40],
    ['ganho 5 mil, empréstimo consignado de 700', 'otherDeductions', 700],
    ['ganho 5 mil, seguro de vida 30', 'otherDeductions', 30],
    ['ganho 9 mil, pensão alimentícia de 1200', 'otherDeductions', 1200],
  ])('reads a synonym: %s', (phrase, key, value) => {
    expect(interpretSalaryPhrase(phrase).deductions).toEqual({ [key]: value })
  })

  it.each([
    ['meu holerite é 4 mil', 'direto', 4000],
    ['contracheque de 4.200', 'direto', 4200],
    ['remuneração de 7 mil', 'direto', 7000],
    ['renda bruta de 7 mil', 'direto', 7000],
    ['quero 5 mil no bolso', 'inverso', 5000],
    ['quero 3 mil na mão', 'inverso', 3000],
    ['quero uma líquida de 3 mil', 'inverso', 3000],
  ])('reads the salary in: %s', (phrase, mode, main) => {
    expect(interpretSalaryPhrase(phrase)).toMatchObject({ mode, main })
  })

  it.each([
    ['ganho 5 mil, 2 crianças', 2],
    ['ganho 5 mil, 1 enteado', 1],
    ['ganho 5 mil, 2 bebês', 2],
    ['ganho 5 mil, 3 dependentes', 3],
  ])('reads dependents in: %s', (phrase, dependents) => {
    expect(interpretSalaryPhrase(phrase).dependents).toBe(dependents)
  })

  it('leaves out a meal voucher the person receives', () => {
    expect(
      interpretSalaryPhrase(
        'Recebo 14500, sem filhos e tenho 2100 de vale refeição, e 100 de plano de saúde',
      ),
    ).toEqual({
      mode: 'direto',
      main: 14500,
      dependents: 0,
      deductions: { healthPlan: 100 },
      unused: [
        {
          valor: 2100,
          percentual: false,
          motivo: 'recebido',
          campo: 'mealVoucher',
        },
      ],
      doubts: [doubt('gross', 14500)],
    })
    expect(
      interpretSalaryPhrase('ganho 6 mil e a empresa me dá 900 de alelo')
        .unused,
    ).toEqual([
      {
        valor: 900,
        percentual: false,
        motivo: 'recebido',
        campo: 'mealVoucher',
      },
    ])
  })

  it('asks before using "vale" alone', () => {
    expect(interpretSalaryPhrase('ganho 6 mil e 2100 de vale')).toEqual({
      ...NONE,
      mode: 'direto',
      main: 6000,
      doubts: [doubt('vale', 2100)],
    })
  })

  it('leaves out yearly values', () => {
    expect(interpretSalaryPhrase('ganho 72 mil por ano')).toEqual({
      ...NONE,
      mode: 'direto',
      main: undefined,
      unused: [{ valor: 72000, percentual: false, motivo: 'anual' }],
    })
  })

  it('has no main value when the phrase has no salary', () => {
    expect(interpretSalaryPhrase('tenho 2 filhos').main).toBeUndefined()
    expect(interpretSalaryPhrase('quanto cai na conta?').main).toBeUndefined()
  })
})

describe('describeSalaryPhrase', () => {
  it('lists what was understood, in the order of the form', () => {
    const reading = interpretSalaryPhrase(
      'consignado 400, ganho 6 mil, 2 filhos e plano de 300',
    )
    expect(clean(describeSalaryPhrase(reading))).toBe(
      'Entendi: salário bruto de R$ 6.000,00, 2 dependentes, plano de saúde de R$ 300,00 e outros descontos de R$ 400,00.',
    )
  })

  it('names the desired net in the reverse calculation', () => {
    const reading = interpretSalaryPhrase('quero 5 mil líquido, 1 filho')
    expect(clean(describeSalaryPhrase(reading))).toBe(
      'Entendi: líquido desejado de R$ 5.000,00 e 1 dependente.',
    )
  })

  it('says when there are no dependents', () => {
    const reading = interpretSalaryPhrase('ganho 3 mil, sem filhos')
    expect(clean(describeSalaryPhrase(reading))).toBe(
      'Entendi: salário bruto de R$ 3.000,00 e nenhum dependente.',
    )
  })

  it('lists the numbers it did not use', () => {
    const reading = interpretSalaryPhrase('ganho 6 mil em 2026, plano de 2,5%')
    expect(clean(describeSalaryPhrase(reading))).toBe(
      'Entendi: salário bruto de R$ 6.000,00. Não usei: 2.026 e 2,50%.',
    )
  })

  it('explains a received meal voucher', () => {
    const reading = interpretSalaryPhrase(
      'ganho 6 mil, tenho 2100 de VR e 5% de nada',
    )
    expect(clean(describeSalaryPhrase(reading))).toBe(
      'Entendi: salário bruto de R$ 6.000,00. Não usei: 5%. O vale-refeição de R$ 2.100,00 ficou de fora: é o que você recebe, e só a parte descontada sai do salário.',
    )
  })

  it('asks for a monthly value instead of a yearly one', () => {
    expect(
      clean(
        describeSalaryPhrase(interpretSalaryPhrase('ganho 72 mil por ano')),
      ),
    ).toBe(
      'R$ 72.000,00 por ano ficou de fora: escreva o salário por mês, por exemplo: ganho 6 mil, 2 filhos, plano de 300.',
    )
  })

  it('asks for the salary when it is missing', () => {
    expect(describeSalaryPhrase(interpretSalaryPhrase('2 filhos'))).toBe(
      'Não achei o salário na frase. Escreva, por exemplo: ganho 6 mil, 2 filhos, plano de 300.',
    )
  })
})

describe('answerSalaryDoubt', () => {
  const answer = (phrase, kind, label) => {
    const found = interpretSalaryPhrase(phrase).doubts.find(
      (item) => item.kind === kind,
    )
    const choice = PHRASE_DOUBTS[kind].choices.find(
      (item) => item.label === label,
    )
    return answerSalaryDoubt(phrase, found, choice)
  }

  it('names the "vale"', () => {
    const rewritten = answer(
      'ganho 6 mil e 2100 de Vale',
      'vale',
      'Adiantamento',
    )
    expect(rewritten).toBe('ganho 6 mil e 2100 de adiantamento')
    expect(interpretSalaryPhrase(rewritten).deductions).toEqual({
      otherDeductions: 2100,
    })
  })

  it('settles who pays the meal voucher', () => {
    const paid = answer(
      'ganho 6 mil, VR 200',
      'mealVoucher',
      'Descontado do salário',
    )
    expect(paid).toBe('ganho 6 mil, VR descontado 200')
    expect(interpretSalaryPhrase(paid)).toMatchObject({
      deductions: { mealVoucher: 200 },
      doubts: [],
    })
    const received = answer(
      'ganho 6 mil, VR 200',
      'mealVoucher',
      'Valor que recebo',
    )
    expect(interpretSalaryPhrase(received)).toMatchObject({
      deductions: {},
      unused: [{ valor: 200, motivo: 'recebido' }],
      doubts: [],
    })
  })

  it('settles gross or net for "recebo"', () => {
    const phrase = 'Recebo R$ 4.500,00, sem filhos'
    const gross = answer(phrase, 'gross', 'Salário bruto')
    expect(gross).toBe('Recebo R$ 4.500,00 bruto, sem filhos')
    expect(interpretSalaryPhrase(gross)).toMatchObject({
      mode: 'direto',
      main: 4500,
      doubts: [],
    })
    const net = answer(phrase, 'gross', 'Cai na conta')
    expect(interpretSalaryPhrase(net)).toMatchObject({
      mode: 'inverso',
      main: 4500,
      doubts: [],
    })
  })
})

describe('phrase on the page', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    window.history.replaceState(null, '', '/salario-liquido/')
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./salario-liquido.js')
    })
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  const byId = (id) => document.getElementById(id)
  const type = (phrase) => {
    byId('salaryPhrase').value = phrase
  }
  const press = () => byId('applyPhrase').click()

  it('fills the form and calculates', () => {
    type('ganho 6 mil, tenho 2 filhos e pago 300 de plano de saúde')
    press()

    expect(byId('grossSalary').value).toBe('6.000,00')
    expect(byId('dependents').value).toBe('2')
    expect(byId('healthPlan').value).toBe('300,00')
    expect(byId('healthPlan').closest('details').open).toBe(true)
    expect(text('phraseFeedback')).toBe(
      'Entendi: salário bruto de R$ 6.000,00, 2 dependentes e plano de saúde de R$ 300,00.',
    )
    // Mesmo resultado de preencher à mão (ver evidência da PR #154).
    expect(byId('salaryResults').style.display).toBe('block')
    expect(text('displayNetSalary')).toBe('R$ 4.860,16')
  })

  it('switches to the reverse calculation for a desired net', () => {
    type('quero receber 7 mil líquido')
    press()

    expect(
      document
        .querySelector('[data-mode="inverso"]')
        .getAttribute('aria-pressed'),
    ).toBe('true')
    expect(byId('grossSalary').value).toBe('7.000,00')
    expect(text('targetNet')).toBe('R$ 7.000,00')
    expect(text('displayNetSalary')).toBe('R$ 9.389,84')
    expect(window.location.search).toBe('?modo=inverso')
  })

  it('applies the phrase with Enter instead of submitting the form', () => {
    type('ganho 3000')
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    })
    byId('salaryPhrase').dispatchEvent(enter)

    expect(enter.defaultPrevented).toBe(true)
    expect(text('displayNetSalary')).toBe('R$ 2.751,40')
  })

  it('clears the fields the phrase does not mention', () => {
    byId('dependents').value = '3'
    byId('mealVoucher').value = '250,00'
    type('ganho 5 mil')
    press()

    expect(byId('dependents').value).toBe('0')
    expect(byId('mealVoucher').value).toBe('')
  })

  it('leaves the form untouched when the salary is missing', () => {
    byId('grossSalary').value = '4.000,00'
    type('tenho 2 filhos')
    press()

    expect(byId('grossSalary').value).toBe('4.000,00')
    expect(byId('dependents').value).toBe('0')
    expect(text('phraseFeedback')).toMatch(/^Não achei o salário na frase/)
    expect(byId('salaryResults').style.display).not.toBe('block')
  })

  it('ignores an empty phrase', () => {
    type('   ')
    press()
    expect(text('phraseFeedback')).toBe('')
  })

  it('clears the feedback on reset', () => {
    type('ganho 3000')
    press()
    byId('salaryForm').reset()
    expect(text('phraseFeedback')).toBe('')
  })

  const choices = () =>
    [...byId('phraseChoices').querySelectorAll('button')].map(
      (button) => button.textContent,
    )
  const choose = (label) =>
    [...byId('phraseChoices').querySelectorAll('button')]
      .find((button) => button.textContent === label)
      .click()

  it('asks about "vale" and fills the answer', () => {
    type('ganho 6 mil e 2100 de vale')
    press()

    expect(byId('phraseQuestion').hidden).toBe(false)
    expect(text('phraseQuestionText')).toBe('R$ 2.100,00 de "vale": qual é?')
    expect(choices()).toEqual([
      'Vale-refeição',
      'Vale-transporte',
      'Adiantamento',
    ])
    expect(byId('grossSalary').value).toBe('6.000,00')
    expect(byId('transportVoucher').value).toBe('')

    choose('Vale-transporte')

    expect(byId('salaryPhrase').value).toBe(
      'ganho 6 mil e 2100 de vale-transporte',
    )
    expect(byId('transportVoucher').value).toBe('2.100,00')
    expect(byId('phraseQuestion').hidden).toBe(true)
    expect(document.activeElement).toBe(byId('salaryPhrase'))
  })

  it('asks one doubt at a time, in the order of the phrase', () => {
    type(
      'Recebo 14500, sem filhos e tenho 2100 de vale, e 100 de plano de saúde',
    )
    press()
    expect(text('phraseQuestionText')).toBe(
      'R$ 14.500,00: é o salário bruto ou o que cai na conta?',
    )

    choose('Salário bruto')
    expect(text('phraseQuestionText')).toBe('R$ 2.100,00 de "vale": qual é?')
    expect(document.activeElement.textContent).toBe('Vale-refeição')

    choose('Vale-refeição')
    expect(byId('salaryPhrase').value).toBe(
      'Recebo 14500 bruto, sem filhos e tenho 2100 de vale-refeição, e 100 de plano de saúde',
    )
    expect(byId('phraseQuestion').hidden).toBe(true)
    expect(byId('grossSalary').value).toBe('14.500,00')
    expect(byId('mealVoucher').value).toBe('')
    expect(byId('healthPlan').value).toBe('100,00')
    expect(text('phraseFeedback')).toMatch(
      /O vale-refeição de R\$ 2\.100,00 ficou de fora/,
    )
  })

  it('reads again instead of answering when the phrase changed', () => {
    type('ganho 6 mil, VR 200')
    press()
    expect(text('phraseQuestionText')).toMatch(/^R\$ 200,00 de vale-refeição/)

    type('ganho 6 mil por mes, VR 200')
    choose('Descontado do salário')

    expect(byId('salaryPhrase').value).toBe('ganho 6 mil por mes, VR 200')
    expect(text('phraseQuestionText')).toMatch(/^R\$ 200,00 de vale-refeição/)
    choose('Descontado do salário')
    expect(byId('salaryPhrase').value).toBe(
      'ganho 6 mil por mes, VR descontado 200',
    )
    expect(byId('phraseQuestion').hidden).toBe(true)
  })

  it('hides the question on reset', () => {
    type('ganho 6 mil e 2100 de vale')
    press()
    byId('salaryForm').reset()
    expect(byId('phraseQuestion').hidden).toBe(true)
  })
})
