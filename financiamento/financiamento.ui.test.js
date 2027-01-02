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

// Resposta da série 7811 (TR) do Banco Central.
const TR_BCB = [{ data: '01/12/2026', valor: '0.1705' }]
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const change = (id, value) => {
  byId(id).value = value
  byId(id).dispatchEvent(new Event('change', { bubbles: true }))
}

describe('Financiamento UI', () => {
  beforeEach(() => {
    limparCacheBCB()
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(TR_BCB) }),
    )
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
      '../js/webmcp.js',
      '../js/ui.js',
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

    expect(byId('loanResults').hidden).toBe(false)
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
    expect(byId('loanResults').hidden).toBe(true)
    expect(byId('amortizationSection').hidden).toBe(true)
  })

  it('compara a taxa anual efetiva com a nominal', () => {
    fill({
      assetValue: '40000000',
      downPayment: '10000000',
      rate: '11,49',
      term: '420',
      insurance: '8500',
    })
    expect(text('ratePreview')).toBe(
      'Taxa do mês: 0,9105%. Equivalente efetiva: 11,49% a.a.',
    )
    submit()
    expect(text('priceFirst')).toBe('R$ 2.878,55')

    change('rateConvention', 'nominal')
    expect(text('ratePreview')).toBe(
      'Taxa do mês: 0,9575%. Equivalente efetiva: 12,11% a.a.',
    )
    submit()
    expect(text('priceFirst')).toBe('R$ 3.010,96')
    expect(text('priceTotal')).toBe('R$ 1.264.603,20')
    expect(text('rateValue')).toBe('0,9575% a.m. (12,11% a.a. efetivos)')
  })

  it('esconde a convenção na taxa ao mês e a traz de volta ao limpar', () => {
    change('ratePeriod', 'mes')
    expect(byId('conventionField').hidden).toBe(true)
    byId('loanForm').reset()
    expect(byId('conventionField').hidden).toBe(false)
    expect(byId('ratePreview').hidden).toBe(true)
  })

  it.each([
    [
      'valor do bem',
      'assetValue',
      '-100.000,00',
      'O valor do bem não pode ser negativo.',
    ],
    [
      'entrada',
      'downPayment',
      '-10.000,00',
      'A entrada não pode ser negativa.',
    ],
    ['seguro', 'insurance', '-85,00', 'Os seguros não podem ser negativos.'],
    ['prazo', 'term', '-12', 'O prazo não pode ser negativo.'],
  ])('recusa %s negativo sem trocar o sinal', (_, id, value, message) => {
    fill({ ...EXAMPLE, [id]: value })
    expect(byId(id).value).toBe(value)
    submit()

    expect(byId('loanError').hidden).toBe(false)
    expect(text('loanError')).toBe(message)
    expect(byId(id).classList.contains('error')).toBe(true)
    expect(byId(id).getAttribute('aria-invalid')).toBe('true')
    expect(byId(id).closest('details')?.open ?? true).toBe(true)
    expect(byId('loanResults').hidden).toBe(true)
  })

  it('mostra a última TR só como referência, sem aplicá-la', async () => {
    await flush()
    expect(global.fetch.mock.calls[0][0]).toContain('bcdata.sgs.7811/')
    expect(text('trLast')).toBe(
      'Última TR: 0,1705% em 01/12/2026 (Banco Central).',
    )
    expect(byId('trRate').value).toBe('0')

    fill(EXAMPLE)
    submit()
    expect(byId('trRow').hidden).toBe(true)
    expect(byId('trHeader').hidden).toBe(true)
    expect(text('priceTotal')).toBe('R$ 106.618,56')
    expect(text('trNote')).toContain('só inclui a TR se você informar')
  })

  it('com TR presumida, mostra a correção no comparativo e na tabela', () => {
    fill({ ...EXAMPLE, assetValue: '100000', term: '2', trRate: '1' })
    submit()

    expect(byId('trRow').hidden).toBe(false)
    expect(text('sacTR')).toBe('R$ 15,05')
    expect(text('priceTR')).toBe('R$ 15,08')
    expect(text('sacTotal')).toBe('R$ 1.030,25')
    expect(text('priceTotal')).toBe('R$ 1.030,31')
    expect(byId('trHeader').hidden).toBe(false)
    expect(
      [...rows('monthlyBody')[0].children].map((c) => c.textContent),
    ).toEqual(['1', '515,10', '10,10', '505,00', '10,00', '505,00'])
    expect(text('trNote')).toContain('presume TR de 1,0000%')
  })

  it('sem resposta do Banco Central, não mostra a referência', async () => {
    limparCacheBCB()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')))
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => require('./financiamento.js'))
    document.dispatchEvent(new Event('DOMContentLoaded'))
    await flush()

    expect(byId('trLast').hidden).toBe(true)
    warn.mockRestore()
  })

  it('"Limpar" volta ao estado inicial', () => {
    fill(EXAMPLE)
    submit()
    byId('loanForm').reset()

    expect(byId('loanResults').hidden).toBe(true)
    expect(byId('amortizationSection').hidden).toBe(true)
    expect(byId('loanEmpty').hidden).toBe(false)
  })

  it('mantém o comparativo em contêiner rolável com 420 meses e valores altos', () => {
    const wrapper = byId('loanResults').querySelector(
      '.ledger-scroll > table.ledger.comparison',
    )
    expect(wrapper).not.toBeNull()

    fill({
      assetValue: '1500000000',
      downPayment: '150000000',
      rate: '12,50',
      ratePeriod: 'ano',
      term: '420',
      insurance: '285000',
      adminFee: '45000',
      trRate: '0,15',
    })
    submit()

    expect(byId('loanResults').hidden).toBe(false)
    expect(rows('monthlyBody')).toHaveLength(420)
    expect(text('priceTotal')).toMatch(/^R\$ /)
  })
})
