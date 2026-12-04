/**
 * @jest-environment jsdom
 *
 * Testes do modo "Líquido → bruto" da página de Salário Líquido. Arquivo à
 * parte: cada carga da página registra um listener no document.
 */

const fs = require('fs')
const path = require('path')

// A página real: os testes quebram se o HTML perder um id que o JS usa.
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

// O Intl separa "R$" do número com espaço não-quebrável
const text = (id) =>
  document.getElementById(id).textContent.replace(/\s/g, ' ').trim()

const { modeFromSearch, urlForMode } = require('./salario-liquido.js')

describe('Salário Líquido UI: líquido → bruto', () => {
  const { brutoParaLiquido } = require('../js/folha.js')
  const el = (id) => document.getElementById(id)
  const modeButton = (mode) => document.querySelector(`[data-mode="${mode}"]`)
  const submit = () => el('salaryForm').dispatchEvent(new Event('submit'))
  let alertMock

  // O require do topo registrou o listener uma vez; cada carga troca o DOM e
  // dispara o DOMContentLoaded de novo.
  function load(url = '/salario-liquido/') {
    window.history.replaceState(null, '', url)
    document.body.innerHTML = MARKUP
    window.initSteppers = require('../js/ui.js').initSteppers
    document.dispatchEvent(new Event('DOMContentLoaded'))
  }

  beforeEach(() => {
    alertMock = jest.spyOn(window, 'alert').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it('começa no modo direto, sem parâmetro na URL', () => {
    load()
    expect(modeButton('direto').getAttribute('aria-pressed')).toBe('true')
    expect(text('grossSalaryLabel')).toBe('Salário bruto mensal')
    expect(el('inverseContext').hidden).toBe(true)
    expect(el('inverseNote').hidden).toBe(true)
    expect(window.location.search).toBe('')
  })

  it('abre no modo inverso com ?modo=inverso', () => {
    load('/salario-liquido/?modo=inverso')
    expect(modeButton('inverso').getAttribute('aria-pressed')).toBe('true')
    expect(text('grossSalaryLabel')).toBe('Líquido desejado')
    expect(text('salaryResultTitle')).toBe('Salário bruto necessário')
  })

  it('troca de modo, atualiza a URL e preserva o valor de cada campo', () => {
    load('/salario-liquido/?utm=x')
    el('grossSalary').value = '6.000,00'
    submit()

    modeButton('inverso').click()
    expect(window.location.search).toBe('?utm=x&modo=inverso')
    expect(el('salaryResults').style.display).toBe('none')
    expect(el('grossSalary').value).toBe('')
    el('grossSalary').value = '4.000,00'

    modeButton('direto').click()
    expect(window.location.search).toBe('?utm=x')
    expect(el('grossSalary').value).toBe('6.000,00')
    expect(text('grossSalaryLabel')).toBe('Salário bruto mensal')

    modeButton('inverso').click()
    expect(el('grossSalary').value).toBe('4.000,00')
  })

  it('calcula o bruto necessário e o ledger fecha no líquido desejado', () => {
    load('/salario-liquido/?modo=inverso')
    el('grossSalary').value = '4.498,49'
    submit()

    const expected = brutoParaLiquido(4498.49)
    expect(expected.bruto).toBeLessThanOrEqual(5000)
    expect(el('salaryResults').style.display).toBe('block')
    expect(text('displayNetSalary')).toBe(
      formatCurrency(expected.bruto).replace(/\s/g, ' '),
    )
    expect(text('displayGrossSalary')).toBe(text('displayNetSalary'))
    expect(text('ledgerNetSalary')).toBe('R$ 4.498,49')
    expect(text('targetNet')).toBe('R$ 4.498,49')
    expect(el('inverseContext').hidden).toBe(false)
    expect(el('inverseNote').hidden).toBe(false)
    expect(alertMock).not.toHaveBeenCalled()
  })

  it('usa dependentes e descontos no cálculo inverso', () => {
    load('/salario-liquido/?modo=inverso')
    el('grossSalary').value = '6.000,00'
    el('dependents').value = '2'
    el('healthPlan').value = '300,00'
    el('transportVoucher').value = '1.000,00'
    submit()

    expect(text('ledgerNetSalary')).toBe('R$ 6.000,00')
    expect(el('healthPlanDeduction').hidden).toBe(false)
    expect(el('transportVoucherDeduction').hidden).toBe(false)
  })

  it('mostra o erro ao lado do campo e o limpa no cálculo válido', () => {
    load('/salario-liquido/?modo=inverso')
    submit()
    expect(el('salaryError').hidden).toBe(false)
    expect(text('salaryError')).toBe(
      'Informe um líquido desejado maior que zero.',
    )
    expect(el('grossSalary').getAttribute('aria-invalid')).toBe('true')
    expect(el('salaryResults').style.display).toBe('none')

    el('grossSalary').value = '999.999.999,00'
    submit()
    expect(text('salaryError')).toContain('passa do limite')

    el('grossSalary').value = '3.000,00'
    el('dependents').value = '-1'
    submit()
    expect(text('salaryError')).toContain('dependentes')
    expect(el('dependents').getAttribute('aria-invalid')).toBe('true')

    el('dependents').value = '0'
    submit()
    expect(el('salaryError').hidden).toBe(true)
    expect(el('grossSalary').hasAttribute('aria-invalid')).toBe(false)
    expect(el('salaryResults').style.display).toBe('block')
    expect(alertMock).not.toHaveBeenCalled()
  })

  it('"Limpar" mantém o modo e apaga resultado e erro', () => {
    load('/salario-liquido/?modo=inverso')
    submit()
    el('salaryForm').reset()
    expect(el('salaryError').hidden).toBe(true)
    expect(modeButton('inverso').getAttribute('aria-pressed')).toBe('true')
  })
})

describe('modeFromSearch e urlForMode', () => {
  it('lê o modo da query', () => {
    expect(modeFromSearch('')).toBe('direto')
    expect(modeFromSearch('?modo=outro')).toBe('direto')
    expect(modeFromSearch('?modo=inverso')).toBe('inverso')
  })

  it('preserva o resto da URL', () => {
    expect(urlForMode('https://x.test/p/?a=1#h', 'inverso')).toBe(
      'https://x.test/p/?a=1&modo=inverso#h',
    )
    expect(urlForMode('https://x.test/p/?modo=inverso', 'direto')).toBe(
      'https://x.test/p/',
    )
  })
})
