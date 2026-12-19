/**
 * @jest-environment jsdom
 *
 * Comportamento da página de 13º salário com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const text = (id) =>
  document.getElementById(id).textContent.replace(/\s/g, ' ').trim()
const byId = (id) => document.getElementById(id)

function fill(values) {
  Object.entries(values).forEach(([id, value]) => {
    const input = byId(id)
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const submit = () =>
  byId('thirteenthForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

describe('13º salário UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./decimo-terceiro.js')
    })
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/ui.js',
      '../js/folha.js',
      '../js/webmcp.js',
      'decimo-terceiro.js',
    ])
  })

  it('mostra as duas parcelas do 13º integral de R$ 3.000,00', () => {
    fill({ salary: '300000' })
    submit()

    expect(byId('thirteenthResults').style.display).toBe('block')
    expect(byId('thirteenthEmpty').hidden).toBe(true)
    expect(text('displaySecond')).toBe('R$ 1.251,40')
    expect(text('displayFirst')).toBe('R$ 1.500,00')
    expect(text('displayNet')).toBe('R$ 2.751,40')
    expect(text('grossLabel')).toBe('12/12 avos')
    expect(text('grossValue')).toBe('R$ 3.000,00')
    expect(text('inssDeduction')).toBe('− R$ 248,60')
    expect(text('irrfDetail')).toBe('isento pela tabela progressiva')
    expect(text('ledgerFirst')).toBe('R$ 1.500,00')
    expect(text('ledgerSecond')).toBe('R$ 1.251,40')
  })

  it('preenche os avos pela data de admissão', () => {
    fill({ admission: '2026-06-16' })

    expect(byId('months').value).toBe('7')
  })

  it('calcula o proporcional de 7/12', () => {
    fill({ salary: '300000', months: '7' })
    submit()

    expect(text('grossLabel')).toBe('7/12 avos')
    expect(text('displaySecond')).toBe('R$ 741,82')
  })

  it('avisa sem calcular quando falta o salário', () => {
    submit()

    expect(byId('thirteenthError').hidden).toBe(false)
    expect(text('thirteenthError')).toMatch(/salário/)
    expect(byId('thirteenthResults').style.display).toBe('none')
  })

  it('preenche as tabelas de referência com as notas do 13º', () => {
    expect(byId('irrfBrackets').children.length).toBe(5)
    expect(text('irrfBracketsNote')).toMatch(/exclusiva na fonte/)
    expect(text('irrfReductionBracketsNote')).toMatch(/art\. 3º-A, § 3º/)
  })

  it('não usa emoji nem cor literal no HTML', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(MARKUP).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i)
  })
})

it('usa o valor do 13º na fórmula do redutor', () => {
  document.body.innerHTML = MARKUP
  jest.isolateModules(() => require('./decimo-terceiro.js'))
  document.dispatchEvent(new Event('DOMContentLoaded'))
  expect(text('irrfReductionBrackets')).toMatch(/× valor do 13º/)
})
