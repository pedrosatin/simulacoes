/**
 * @jest-environment jsdom
 *
 * Comportamento da página de Férias com o HTML real.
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
    if (input.type === 'checkbox') input.checked = value
    else input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const submit = () =>
  byId('vacationForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

describe('Férias UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./ferias.js')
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
      'ferias.js',
    ])
  })

  it('mostra o líquido e o detalhamento de férias de R$ 3.000,00', () => {
    fill({ salary: '300000' })
    submit()

    expect(byId('vacationResults').style.display).toBe('block')
    expect(byId('vacationEmpty').hidden).toBe(true)
    expect(text('displayNet')).toBe('R$ 3.631,40')
    expect(text('vacationPayValue')).toBe('R$ 3.000,00')
    expect(text('vacationThirdValue')).toBe('R$ 1.000,00')
    expect(text('inssDeduction')).toBe('− R$ 368,60')
    expect(text('irrfDetail')).toBe('isento pelo redutor da Lei 15.270/2025')
    expect(byId('allowanceRow').hidden).toBe(true)
    expect(byId('advance13Row').hidden).toBe(true)
    expect(text('ledgerNet')).toBe('R$ 3.631,40')
  })

  it('mostra o abono e o adiantamento do 13º quando pedidos', () => {
    fill({ salary: '300000', soldDays: '10', advance13: true })
    submit()

    expect(byId('allowanceRow').hidden).toBe(false)
    expect(text('allowanceLabel')).toBe('10 dias')
    expect(text('allowanceValue')).toBe('R$ 1.000,00')
    expect(text('allowanceThirdValue')).toBe('R$ 333,33')
    expect(text('advance13Value')).toBe('R$ 1.500,00')
    expect(text('displayDays')).toBe('20 dias')
    expect(text('displayNet')).toBe('R$ 5.284,32')
  })

  it('desconta IRRF do 1/3 sobre o abono de R$ 6.000,00 com 10 dias vendidos', () => {
    fill({ salary: '600000', soldDays: '10' })
    submit()

    expect(text('allowanceValue')).toBe('R$ 2.000,00')
    expect(text('allowanceThirdValue')).toBe('R$ 666,67')
    expect(byId('allowanceThirdRow').textContent).toMatch(/sem INSS, com IRRF/)
    expect(text('inssDeduction')).toBe('− R$ 548,18')
    expect(text('irrfDeduction')).toBe('− R$ 394,54')
    expect(text('displayNet')).toBe('R$ 7.057,28')
  })

  it('cita a SC Cosit 209/2021 e a pergunta 07.29 do eSocial', () => {
    const how = byId('howTitle').closest('section').textContent
    expect(how).toMatch(/Solução de Consulta Cosit 209\/2021/)
    expect(how).toMatch(/pergunta 07\.29/)
    expect(how).toMatch(/estimativa/)
    expect(how).not.toMatch(/abono não tem INSS nem\s+IRRF/)
  })

  it('acompanha o limite do abono pelas faltas', () => {
    fill({ soldDays: '10', absences: '10' })

    expect(byId('soldDays').max).toBe('8')
    expect(byId('soldDays').value).toBe('8')
    expect(text('soldDaysMax')).toBe('8 dias')
  })

  it('avisa sem calcular quando falta o salário', () => {
    submit()

    expect(byId('vacationError').hidden).toBe(false)
    expect(text('vacationError')).toMatch(/salário/)
    expect(byId('salary').classList.contains('error')).toBe(true)
    expect(byId('vacationResults').style.display).toBe('none')
  })

  it('preenche as tabelas de referência com as notas de férias', () => {
    expect(byId('inssBrackets').children.length).toBe(5)
    expect(text('inssBracketsNote')).toMatch(/abono pecuniário/)
    expect(text('irrfReductionBracketsNote')).toMatch(/férias \+ 1\/3/)
  })

  it('não usa emoji nem cor literal no HTML', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(MARKUP).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i)
  })
})
