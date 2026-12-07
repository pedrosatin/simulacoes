/**
 * @jest-environment jsdom
 *
 * Comportamento da página de CET com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()

function fill(values) {
  Object.entries(values).forEach(([id, value]) => {
    byId(id).value = value
    byId(id).dispatchEvent(new Event('input', { bubbles: true }))
    byId(id).dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const compare = () => byId('compare').click()
const submit = () =>
  byId('cetForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

const EXAMPLE = { amount: '1000000', termA: '12', rateA: '2' }

describe('CET de empréstimo UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => require('./cet-emprestimo.js'))
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/financeiro.js',
      '../js/cet.js',
      '../js/webmcp.js',
      'cet-emprestimo.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'cet-emprestimo.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('calcula R$ 10.000 a 2% em 12 parcelas com o IOF financiado', () => {
    fill(EXAMPLE)
    submit()

    expect(byId('cetResults').hidden).toBe(false)
    expect(byId('cetTable').classList.contains('is-comparing')).toBe(false)
    expect(text('releasedA')).toBe('R$ 10.000,00')
    expect(text('rateYearA')).toBe('26,82%')
    expect(text('headline')).toMatch(/^O CET é de \d+,\d{2}% ao ano$/)
    expect(text('headlineNote')).toContain('26,82% ao ano (2,00% ao mês)')
  })

  it('sem custos, o CET é a taxa anunciada', () => {
    fill({ ...EXAMPLE, iofModeA: 'contrato', iofValueA: '0' })
    expect(byId('iofValueFieldA').hidden).toBe(false)
    // A máscara lê "0" como R$ 0,00.
    submit()
    // A parcela de 945,596 vira 945,60, e o CET sobe de 26,824% para 26,825%.
    expect(text('rateYearA')).toBe('26,82%')
    expect(text('cetYearA')).toBe('26,83%')
    expect(text('headlineNote')).toContain('Sem custos extras')
    expect(text('cetMonthA')).toBe('2,00%')
    expect(text('installmentA')).toBe('R$ 945,60')
  })

  it('compara duas propostas e aponta a mais barata pelo CET', () => {
    compare()
    expect(byId('proposalB').hidden).toBe(false)
    expect(text('proposalA-legend')).toBe('Proposta A')
    fill({ ...EXAMPLE, termB: '12', rateB: '1,8', feeB: '80000' })
    submit()

    expect(text('headline')).toBe('A proposta A é a mais barata pelo CET')
    expect(byId('cetTable').classList.contains('is-comparing')).toBe(true)
    expect(text('feesB')).toBe('R$ 800,00')
  })

  it('recusa o valor negativo antes da máscara', () => {
    fill({ ...EXAMPLE, amount: '-1000' })
    expect(byId('amount').value).toBe('-1000')
    submit()
    expect(text('cetError')).toBe('O valor não pode ser negativo.')
    expect(byId('cetResults').hidden).toBe(true)
  })

  it.each([
    [{ amount: '99999999999999' }, 'amount'],
    [{ termA: '100000000' }, 'termA'],
    [{ rateA: '500' }, 'rateA'],
    [{ feeA: '-1' }, 'feeA'],
    [{ insuranceA: '-1' }, 'insuranceA'],
    [{ iofDaily: '5' }, 'iofDaily'],
    [{ iofModeA: 'contrato', iofValueA: '' }, 'iofValueA'],
    [{ feeA: '1000000', chargeA: 'descontado' }, 'feeA'],
  ])('recusa %p', (values, field) => {
    fill({ ...EXAMPLE, ...values })
    submit()
    expect(byId(field).getAttribute('aria-invalid')).toBe('true')
    expect(byId('cetResults').hidden).toBe(true)
  })

  it('diz qual proposta tem o erro', () => {
    compare()
    fill(EXAMPLE)
    submit()
    expect(text('cetError')).toMatch(/^Proposta B: /)
  })

  it('limpar volta ao estado inicial', async () => {
    compare()
    fill({ ...EXAMPLE, termB: '12', rateB: '1' })
    submit()
    byId('cetForm').reset()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(byId('cetResults').hidden).toBe(true)
    expect(byId('proposalB').hidden).toBe(true)
  })
})
