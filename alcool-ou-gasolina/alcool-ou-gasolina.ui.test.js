/**
 * @jest-environment jsdom
 *
 * Comportamento da página Álcool ou gasolina com o HTML real.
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
  })
}

const submit = () =>
  byId('fuelForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

const PRECOS = { precoEtanol: '420', precoGasolina: '630' }
const CARRO = { ...PRECOS, consumoEtanol: '8,4', consumoGasolina: '12' }

describe('Álcool ou gasolina UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => require('./alcool-ou-gasolina.js'))
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  it('carrega o JS compartilhado antes do da página', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/webmcp.js',
      'alcool-ou-gasolina.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'alcool-ou-gasolina.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('compara pelo consumo e mostra as economias', () => {
    fill({ ...CARRO, kmMes: '1.000' })
    submit()
    expect(byId('fuelResults').hidden).toBe(false)
    expect(text('headline')).toBe('Abasteça com etanol')
    expect(text('costEthanol')).toBe('R$ 0,500')
    expect(text('costGasoline')).toBe('R$ 0,525')
    expect(text('equilibrium')).toBe('R$ 4,41')
    expect(text('tankSaving')).toBe('R$ 10,50')
    expect(text('monthSaving')).toBe('R$ 25,00')
  })

  it('sem consumo, usa a referência de 70% e esconde o custo por km', () => {
    fill(PRECOS)
    submit()
    expect(byId('costRows').hidden).toBe(true)
    expect(byId('tankRow').hidden).toBe(true)
    expect(byId('monthRow').hidden).toBe(true)
    expect(text('equilibrium')).toBe('R$ 4,41')
    expect(text('headlineNote')).toContain('referência de 70%')
  })

  it('recusa preço negativo antes da máscara', () => {
    fill({ ...CARRO, precoEtanol: '-420' })
    expect(byId('precoEtanol').value).toBe('-420')
    submit()
    expect(byId('precoEtanol').getAttribute('aria-invalid')).toBe('true')
    expect(byId('fuelResults').hidden).toBe(true)
  })

  it('pede os dois consumos', () => {
    fill({ ...PRECOS, consumoEtanol: '8' })
    submit()
    expect(text('fuelError')).toBe(
      'Informe os dois consumos ou deixe os dois em branco.',
    )
  })

  it('limpar volta ao estado inicial', () => {
    fill(CARRO)
    submit()
    byId('fuelForm').reset()
    expect(byId('fuelResults').hidden).toBe(true)
    expect(byId('fuelEmpty').hidden).toBe(false)
  })
})
