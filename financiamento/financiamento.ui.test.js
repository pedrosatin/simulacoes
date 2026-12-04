/**
 * @jest-environment jsdom
 *
 * Comportamento da página de Financiamento com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()
const rows = (id) => byId(id).querySelectorAll('tr')

function fill(values) {
  Object.entries(values).forEach(([id, value]) => {
    byId(id).value = value
    byId(id).dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const submit = () =>
  byId('loanForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

const EXAMPLE = {
  assetValue: '10000000',
  rate: '1',
  ratePeriod: 'mes',
  term: '12',
}

describe('Financiamento UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => require('./financiamento.js'))
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/financeiro.js',
      'financiamento.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'financiamento.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('mostra a manchete e o comparativo de R$ 100.000 a 1% em 12 meses', () => {
    fill(EXAMPLE)
    submit()

    expect(byId('loanResults').style.display).toBe('block')
    expect(byId('loanEmpty').hidden).toBe(true)
    expect(text('headline')).toBe(
      'Price paga R$ 118,56 a mais de juros que o SAC',
    )
    expect(text('sacFirst')).toBe('R$ 9.333,33')
    expect(text('sacLast')).toBe('R$ 8.416,70')
    expect(text('priceFirst')).toBe('R$ 8.884,88')
    expect(text('priceLast')).toBe('R$ 8.884,88')
    expect(text('sacInterest')).toBe('R$ 6.500,00')
    expect(text('priceTotal')).toBe('R$ 106.618,56')
    expect(text('sacCetYear')).toBe('12,68%')
    expect(text('priceCetMonth')).toBe('1,0000%')
    expect(byId('costsRow').hidden).toBe(true)
    expect(byId('costsHeader').hidden).toBe(true)
    // Prazo curto: sem resumo por ano
    expect(byId('yearlyBlock').hidden).toBe(true)
    expect(rows('monthlyBody')).toHaveLength(12)
  })

  it('troca a tabela entre SAC e Price', () => {
    fill(EXAMPLE)
    submit()
    const firstRow = () =>
      [...rows('monthlyBody')[0].children].map((c) => c.textContent)
    expect(firstRow()).toEqual([
      '1',
      '9.333,33',
      '1.000,00',
      '8.333,33',
      '91.666,67',
    ])

    byId('tabPrice').click()

    expect(byId('tabPrice').getAttribute('aria-selected')).toBe('true')
    expect(byId('tabSAC').getAttribute('aria-selected')).toBe('false')
    expect(byId('amortizationPanel').getAttribute('aria-labelledby')).toBe(
      'tabPrice',
    )
    expect(text('monthlyTitle')).toBe('Mês a mês, Price')
    expect(firstRow()).toEqual([
      '1',
      '8.884,88',
      '1.000,00',
      '7.884,88',
      '92.115,12',
    ])
  })

  it('em prazo longo e com custos, mostra o resumo por ano e as colunas', () => {
    fill({
      assetValue: '40000000',
      downPayment: '10000000',
      rate: '11,49',
      term: '420',
      insurance: '6000',
      adminFee: '2500',
    })
    submit()

    expect(text('financedValue')).toBe('R$ 300.000,00')
    expect(byId('costsRow').hidden).toBe(false)
    expect(text('sacCosts')).toBe('R$ 35.700,00')
    expect(byId('costsHeader').hidden).toBe(false)
    expect(byId('yearlyBlock').hidden).toBe(false)
    expect(rows('yearlyBody')).toHaveLength(35)
    expect(rows('monthlyBody')).toHaveLength(420)
    expect(rows('monthlyBody')[0].children).toHaveLength(6)
    expect(rows('monthlyBody')[419].lastChild.textContent).toBe('0,00')
  })

  it('mostra o erro, marca o campo e esconde o resultado anterior', () => {
    fill(EXAMPLE)
    submit()
    fill({ term: '500' })
    submit()

    expect(byId('loanError').hidden).toBe(false)
    expect(text('loanError')).toBe('Informe o prazo em meses, de 1 a 420.')
    expect(byId('term').classList.contains('error')).toBe(true)
    expect(byId('loanResults').style.display).toBe('none')
    expect(byId('amortizationSection').hidden).toBe(true)
  })

  it('"Limpar" volta ao estado inicial', () => {
    fill(EXAMPLE)
    submit()
    byId('loanForm').reset()

    expect(byId('loanResults').style.display).toBe('none')
    expect(byId('amortizationSection').hidden).toBe(true)
    expect(byId('loanEmpty').hidden).toBe(false)
  })
})
