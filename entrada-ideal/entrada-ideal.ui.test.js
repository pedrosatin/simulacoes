const fs = require('fs')
const path = require('path')

const { limparCacheFocus } = require('../js/focus.js')
const { respostaFocus, json } = require('../js/focus.fixture.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function fill(values) {
  Object.entries(values).forEach(([id, value]) => {
    byId(id).value = value
    byId(id).dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const submit = () =>
  byId('downPaymentForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

const EXAMPLE = {
  price: '10000000',
  available: '8000000',
  reserve: '2000000',
  rate: '1,49',
  term: '48',
}

const CDI_BCB = [{ data: '18/12/2026', valor: '14.90' }]

function start() {
  document.body.innerHTML = MARKUP
  const add = jest.spyOn(document, 'addEventListener')
  jest.isolateModules(() => require('./entrada-ideal.js'))
  const [, onReady] = add.mock.calls.find(([e]) => e === 'DOMContentLoaded')
  add.mockRestore()
  document.removeEventListener('DOMContentLoaded', onReady)
  onReady()
}

describe('Entrada ideal UI', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date(2026, 11, 21, 10),
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'clearImmediate',
        'nextTick',
        'queueMicrotask',
      ],
    })
    limparCacheBCB()
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(CDI_BCB) }),
    )
    start()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('carrega os scripts compartilhados na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/financeiro.js',
      '../js/cet.js',
      '../js/focus.js',
      '../js/entrada.js',
      '../js/webmcp.js',
      'entrada-ideal.js',
    ])
  })

  it('não usa emoji nem cor literal e respeita limites de SEO', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'entrada-ideal.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
    const title = HTML.match(/<title>([^<]+)<\/title>/)[1]
    const desc = HTML.match(/name="description"\s+content="([^"]+)"/)[1]
    expect(title.length).toBeLessThanOrEqual(60)
    expect(desc.length).toBeLessThanOrEqual(160)
    expect(HTML).toContain(
      '<link\n      rel="canonical"\n      href="https://pedrosatin.github.io/simulacoes/entrada-ideal/"\n    />',
    )
  })

  it('cada campo tem rótulo e os ids são únicos', () => {
    for (const field of byId('downPaymentForm').querySelectorAll(
      'input, select',
    )) {
      expect(
        field.labels.length + (field.getAttribute('aria-label') ? 1 : 0),
      ).toBeGreaterThan(0)
    }
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('preenche o CDI do Banco Central e calcula o exemplo de referência', async () => {
    await flush()
    expect(byId('cdi').value).toBe('14,90')
    expect(text('cdiLastDate')).toBe('em 18/12/2026, Banco Central')

    fill(EXAMPLE)
    submit()

    expect(byId('resultCard').hidden).toBe(false)
    expect(byId('resultEmpty').hidden).toBe(true)
    expect(text('headline')).toBe('Dê R$ 60.000,00 de entrada (60%)')
    expect(text('summaryInstallment')).toBe('R$ 1.210,30 × 48')
    expect(text('summaryLeftover')).toBe('R$ 20.000,00')
    expect(text('summaryCostToday')).toBe('R$ 105.931,19')
    expect(text('limitNote')).toContain('reserva de R$ 20.000,00')
    expect(byId('scenariosBody').querySelectorAll('tr').length).toBeGreaterThan(
      3,
    )
    expect(byId('scenariosBody').querySelectorAll('tr.is-best')).toHaveLength(1)
  })

  it('exibe erro quando a reserva supera o disponível e abre disclosure no degrau inválido', () => {
    fill({ ...EXAMPLE, available: '1000000', reserve: '2000000' })
    submit()
    expect(text('formError')).toMatch(/menor que a reserva/)
    expect(byId('resultCard').hidden).toBe(true)

    fill({ ...EXAMPLE, tierPct: '50' })
    submit()
    expect(byId('tierRate').closest('details').open).toBe(true)
    expect(text('formError')).toMatch(/faixa com desconto/)
  })

  it('"Limpar" volta ao estado inicial', async () => {
    await flush()
    fill(EXAMPLE)
    submit()
    byId('downPaymentForm').reset()
    expect(byId('resultCard').hidden).toBe(true)
    expect(byId('resultEmpty').hidden).toBe(false)
    expect(byId('formError').hidden).toBe(true)
    expect(byId('cdi').value).toBe('14,90')
  })
})

describe('Entrada ideal UI com o Boletim Focus', () => {
  let originalFetch

  beforeEach(async () => {
    jest.useFakeTimers({
      now: new Date(2026, 11, 21, 10),
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'clearImmediate',
        'nextTick',
        'queueMicrotask',
      ],
    })
    limparCacheBCB()
    limparCacheFocus()
    originalFetch = global.fetch
    global.fetch = jest.fn((url) => respostaFocus(url) ?? json(CDI_BCB))
    start()
    await flush()
    await flush()
    fill(EXAMPLE)
    submit()
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  it('mostra a recomendação pelo cenário Focus', () => {
    expect(byId('focusNote').hidden).toBe(false)
    expect(text('focusText')).toContain('Boletim Focus de 11/12/2026')
  })
})
