/**
 * @jest-environment jsdom
 *
 * Testes de comportamento da camada de UI de Salário Líquido.
 */

const fs = require('fs')
const path = require('path')

// A página real: os testes quebram se o HTML perder um id que o JS usa.
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

// O Intl separa "R$" do número com espaço não-quebrável
const text = (id) =>
  document.getElementById(id).textContent.replace(/\s/g, ' ').trim()

const { DEDUCTIONS_EXCEED_GROSS_MESSAGE } = require('./salario-liquido.js')

describe('Salário Líquido UI', () => {
  let alertMock

  beforeEach(() => {
    document.body.innerHTML = MARKUP
    alertMock = jest.spyOn(window, 'alert').mockImplementation(() => {})

    // Carregar o script para registrar o event listener DOMContentLoaded
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./salario-liquido.js')
    })

    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  afterEach(() => {
    alertMock.mockRestore()
  })

  it('should initialize dependents with 0', () => {
    expect(document.getElementById('dependents').value).toBe('0')
  })

  it('toggles grossSalary help visibility and aria-describedby when switching modes', () => {
    const help = document.getElementById('grossSalary-help')
    const input = document.getElementById('grossSalary')
    const inverso = document.querySelector('[data-mode="inverso"]')
    const direto = document.querySelector('[data-mode="direto"]')

    expect(help.hidden).toBe(true)
    expect(input.hasAttribute('aria-describedby')).toBe(false)

    inverso.click()
    expect(help.hidden).toBe(false)
    expect(help.textContent).toContain('caia na conta')
    expect(input.getAttribute('aria-describedby')).toBe('grossSalary-help')

    direto.click()
    expect(help.hidden).toBe(true)
    expect(input.hasAttribute('aria-describedby')).toBe(false)
  })

  it('should show inline error and abort when gross salary is 0 or negative', () => {
    document.getElementById('grossSalary').value = '0'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    expect(text('salaryError')).toBe(
      'Por favor, insira um salário bruto válido.',
    )
    expect(document.getElementById('salaryResults').style.display).toBe('none')
  })

  it('should show inline error and abort when dependents is negative', () => {
    document.getElementById('grossSalary').value = '3000'
    document.getElementById('dependents').value = '-1'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    expect(text('salaryError')).toBe(
      'O número de dependentes não pode ser negativo.',
    )
    expect(document.getElementById('salaryResults').style.display).toBe('none')
  })

  it('should calculate and render results correctly without optional deductions', () => {
    document.getElementById('grossSalary').value = '5.000,00'
    document.getElementById('dependents').value = '0'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    expect(document.getElementById('salaryResults').style.display).toBe('block')
    expect(document.getElementById('displayGrossSalary').textContent).toContain(
      '5.000,00',
    )
    expect(document.getElementById('inssDeduction').textContent).not.toBe('')
    expect(document.getElementById('displayNetSalary').textContent).not.toBe('')
    expect(document.getElementById('optionalDeductionsSection').hidden).toBe(
      true,
    )
  })

  it('should render optional deductions section when provided', () => {
    document.getElementById('grossSalary').value = '6.000,00'
    document.getElementById('dependents').value = '1'
    document.getElementById('healthPlan').value = '150,00'
    document.getElementById('mealVoucher').value = '50,00'
    document.getElementById('transportVoucher').value = '100,00'
    document.getElementById('otherDeductions').value = '25,00'

    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    const optionalSection = document.getElementById('optionalDeductionsSection')
    expect(optionalSection.hidden).toBe(false)

    expect(document.getElementById('healthPlanDeduction').hidden).toBe(false)
    expect(
      document.getElementById('healthPlanDeduction').textContent,
    ).toContain('150,00')

    expect(document.getElementById('mealVoucherDeduction').hidden).toBe(false)
    expect(
      document.getElementById('mealVoucherDeduction').textContent,
    ).toContain('50,00')

    expect(document.getElementById('transportVoucherDeduction').hidden).toBe(
      false,
    )
    expect(
      document.getElementById('transportVoucherDeduction').textContent,
    ).toContain('100,00')

    expect(document.getElementById('otherDeductionsDeduction').hidden).toBe(
      false,
    )
    expect(
      document.getElementById('otherDeductionsDeduction').textContent,
    ).toContain('25,00')
  })

  it('should show R$ 0,00 and a warning when deductions exceed gross salary', () => {
    document.getElementById('grossSalary').value = '1.000,00'
    document.getElementById('healthPlan').value = '1.500,00'
    document.getElementById('otherDeductions').value = '300,00'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    expect(alertMock).not.toHaveBeenCalled()
    expect(document.getElementById('salaryResults').style.display).toBe('block')
    expect(
      document
        .getElementById('displayNetSalary')
        .textContent.replace(/\s/g, ' '),
    ).toBe('R$ 0,00')
    expect(
      document.getElementById('displayNetSalary').textContent,
    ).not.toContain('-')

    const warning = document.getElementById('deductionsWarning')
    expect(warning.getAttribute('role')).toBe('status')
    expect(warning.textContent).toBe(DEDUCTIONS_EXCEED_GROSS_MESSAGE)
  })

  it('should clear the warning on a valid recalculation', () => {
    document.getElementById('grossSalary').value = '1.000,00'
    document.getElementById('healthPlan').value = '1.500,00'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))
    expect(document.getElementById('deductionsWarning').textContent).toBe(
      DEDUCTIONS_EXCEED_GROSS_MESSAGE,
    )

    document.getElementById('healthPlan').value = '100,00'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    expect(document.getElementById('deductionsWarning').textContent).toBe('')
    // 1000 - INSS 75 - plano 100 = 825
    expect(
      document
        .getElementById('displayNetSalary')
        .textContent.replace(/\s/g, ' '),
    ).toBe('R$ 825,00')
  })

  it('should show the share of the gross salary and the ratio bar', () => {
    document.getElementById('grossSalary').value = '5.000,00'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    // INSS de R$ 5.000,00 em 2026: R$ 501,51; IRRF zerado pelo redutor
    expect(text('displayNetSalary')).toBe('R$ 4.498,49')
    expect(text('ledgerNetSalary')).toBe('R$ 4.498,49')
    expect(text('netShare')).toBe('90,0%')
    expect(text('displayTotalDeductions')).toBe('R$ 501,51')
    expect(text('inssDeduction')).toBe('− R$ 501,51')
    expect(text('inssRate')).toBe('10,03%')
    expect(text('inssDetail')).toBe('progressivo, faixa de 14%')
    expect(text('irrfDeduction')).toBe('R$ 0,00')
    expect(text('irrfDetail')).toBe('isento pelo redutor da Lei 15.270/2025')
    expect(
      document.getElementById('irrfDeduction').closest('tr').classList,
    ).toContain('is-zero')
    expect(
      document.getElementById('inssDeduction').closest('tr').classList,
    ).not.toContain('is-zero')

    expect(document.getElementById('ratioNet').style.width).toBe('89.97%')
    expect(document.getElementById('ratioTax').style.width).toBe('10.03%')
    expect(document.getElementById('ratioOther').style.width).toBe('0%')
    expect(document.getElementById('ratioOtherKey').hidden).toBe(true)
    expect(document.getElementById('salaryEmpty').hidden).toBe(true)
  })

  it('should keep the ratio bar within 100% when deductions exceed gross', () => {
    document.getElementById('grossSalary').value = '1.000,00'
    document.getElementById('healthPlan').value = '1.500,00'
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))

    const widths = ['ratioNet', 'ratioTax', 'ratioOther'].map((id) =>
      parseFloat(document.getElementById(id).style.width),
    )
    expect(widths[0]).toBe(0)
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1)
    expect(text('netShare')).toBe('0,0%')
    expect(document.getElementById('ratioOtherKey').hidden).toBe(false)
  })

  it('should hide the result again when the form is reset', () => {
    document.getElementById('grossSalary').value = '5.000,00'
    const form = document.getElementById('salaryForm')
    form.dispatchEvent(new Event('submit'))
    expect(document.getElementById('salaryResults').style.display).toBe('block')

    form.reset()
    expect(document.getElementById('salaryResults').style.display).toBe('none')
    expect(document.getElementById('salaryEmpty').hidden).toBe(false)
  })

  it('should step the dependents with the stepper buttons', () => {
    document.querySelector('[data-step="1"]').click()
    document.querySelector('[data-step="1"]').click()
    expect(document.getElementById('dependents').value).toBe('2')
    document.querySelector('[data-step="-1"]').click()
    expect(document.getElementById('dependents').value).toBe('1')
  })

  it('should mask money inputs without the currency symbol', () => {
    const input = document.getElementById('grossSalary')
    input.value = '500000'
    input.dispatchEvent(new Event('input'))
    expect(input.value).toBe('5.000,00')
  })
  it.each(['direto', 'inverso'])(
    'oculta o resultado ao editar em modo %s',
    (modo) => {
      document.querySelector(`[data-mode="${modo}"]`).click()
      const campo = document.getElementById('grossSalary')
      const resultado = document.getElementById('salaryResults')
      campo.value = '5.000,00'
      campo.form.dispatchEvent(new Event('submit'))
      expect(resultado.style.display).not.toBe('none')
      campo.value = ''
      campo.dispatchEvent(new Event('input', { bubbles: true }))
      expect(resultado.style.display).toBe('none')
      campo.checkValidity()
      expect(campo.getAttribute('aria-invalid')).toBe('true')
      expect(
        document.getElementById('grossSalary-help').nextElementSibling.id,
      ).toBe('salaryError')
    },
  )

  it('recusa 24 noves sem arredondar nem exibir resultado', () => {
    const campo = document.getElementById('grossSalary')
    const raw = '9'.repeat(24)
    campo.value = raw
    campo.dispatchEvent(new Event('input', { bubbles: true }))
    expect(campo.value).toBe(raw)
    document.getElementById('salaryForm').dispatchEvent(new Event('submit'))
    expect(text('salaryError')).toBe(
      'Valor alto demais para calcular com precisão',
    )
    expect(document.getElementById('salaryResults').style.display).toBe('none')
  })
})
