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
}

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
      { mode: 'direto', main: 2500, unused: [{ valor: 5, percentual: true }] },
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
      },
    ],
    ['2 mil e 500 reais de salário', { mode: 'direto', main: 2500 }],
    [
      'ganho 5 mil e 200 de VR',
      { mode: 'direto', main: 5000, deductions: { mealVoucher: 200 } },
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

  it('asks for the salary when it is missing', () => {
    expect(describeSalaryPhrase(interpretSalaryPhrase('2 filhos'))).toBe(
      'Não achei o salário na frase. Escreva, por exemplo: ganho 6 mil, 2 filhos, plano de 300.',
    )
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
})
