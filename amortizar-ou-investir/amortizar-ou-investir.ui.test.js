/**
 * @jest-environment jsdom
 *
 * Comportamento da página Amortizar ou investir com o HTML real.
 */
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
  byId('payoffForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

// R$ 10.000 a 1% ao mês, 12 meses, R$ 3.000 no mês 3, CDI de 13,65%.
const EXAMPLE = {
  balance: '1000000',
  rate: '1',
  ratePeriod: 'mes',
  term: '12',
  oneOff: '300000',
  oneOffMonth: '3',
}

const CDI_BCB = [{ data: '03/12/2026', valor: '13.65' }]

function start() {
  document.body.innerHTML = MARKUP
  // Só o listener recém-registrado deve rodar.
  const add = jest.spyOn(document, 'addEventListener')
  jest.isolateModules(() => require('./amortizar-ou-investir.js'))
  const [, onReady] = add.mock.calls.find(([e]) => e === 'DOMContentLoaded')
  add.mockRestore()
  document.removeEventListener('DOMContentLoaded', onReady)
  onReady()
}

describe('Amortizar ou investir UI', () => {
  beforeEach(() => {
    // O IR depende dos dias corridos: o mês 0 é 04/12/2026.
    jest.useFakeTimers({
      now: new Date(2026, 11, 4, 10),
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

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/financeiro.js',
      '../js/focus.js',
      '../js/amortizar.js',
      '../js/webmcp.js',
      'amortizar-ou-investir.js',
    ])
  })

  it('não usa emoji nem cor literal e tem SEO completo', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'amortizar-ou-investir.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
    expect(HTML).toContain(
      '<link rel="canonical" href="https://pedrosatin.github.io/simulacoes/amortizar-ou-investir/" />',
    )
    const jsonLd = HTML.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    )[1]
    expect(JSON.parse(jsonLd).url).toBe(
      'https://pedrosatin.github.io/simulacoes/amortizar-ou-investir/',
    )
  })

  it('cada campo tem rótulo e os ids são únicos', () => {
    for (const field of byId('payoffForm').querySelectorAll('input, select')) {
      expect(
        field.labels.length + (field.getAttribute('aria-label') ? 1 : 0),
      ).toBeGreaterThan(0)
    }
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('preenche o CDI com o último do Banco Central', async () => {
    await flush()
    expect(global.fetch.mock.calls[0][0]).toContain('bcdata.sgs.4389/')
    expect(byId('cdi').value).toBe('13,65')
    expect(text('cdiLastDate')).toBe('em 03/12/2026, Banco Central')
  })

  it('sem resposta do Banco Central, usa a referência', async () => {
    limparCacheBCB()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    global.fetch = jest.fn(() => Promise.reject(new Error('offline')))
    start()
    await flush()
    expect(byId('cdi').value).toBe('13,65')
    expect(text('cdiLastDate')).toMatch(/referência/)
    warn.mockRestore()
  })

  it('"Limpar" volta ao CDI do Banco Central, não à referência', async () => {
    limparCacheBCB()
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([{ data: '03/12/2026', valor: '14.9' }]),
      }),
    )
    start()
    await flush()
    expect(byId('cdi').value).toBe('14,90')
    fill({ cdi: '10' })
    byId('payoffForm').reset()
    expect(byId('cdi').value).toBe('14,90')
  })

  it('não sobrescreve o CDI digitado', async () => {
    fill({ cdi: '10' })
    await flush()
    expect(byId('cdi').value).toBe('10')
  })

  it('compara os três caminhos do caso de referência', async () => {
    await flush()
    fill(EXAMPLE)
    submit()

    expect(byId('payoffResults').hidden).toBe(false)
    expect(byId('payoffEmpty').hidden).toBe(true)
    expect(text('headline')).toBe(
      'Amortizar reduzindo o prazo deixa R$ 11,46 a mais que amortizar reduzindo a parcela',
    )
    expect(text('prazoTerm')).toBe('mês 9')
    expect(text('prazoTermNote')).toBe('3 meses antes')
    expect(text('parcelaTerm')).toBe('mês 12')
    expect(text('prazoAfter')).toBe('878,33')
    expect(text('parcelaAfter')).toBe('545,00')
    expect(text('investirAfter')).toBe('908,33')
    expect(text('prazoInterest')).toBe('420,00')
    expect(text('investirInterest')).toBe('650,00')
    expect(text('prazoSaved')).toBe('230,00')
    expect(text('investirInvested')).toBe('3.000,00')
    expect(text('prazoWealth')).toBe('3.272,62')
    expect(text('parcelaWealth')).toBe('3.261,16')
    expect(text('investirWealth')).toBe('3.241,73')
    expect(byId('prazoWealth').classList.contains('is-best')).toBe(true)
    expect(byId('investirWealth').classList.contains('is-best')).toBe(false)
  })

  it('recusa negativo antes da máscara', () => {
    fill({ ...EXAMPLE, oneOff: '-3000' })
    expect(byId('oneOff').value).toBe('-3000')
    submit()
    expect(text('payoffError')).toBe('O valor único não pode ser negativo.')
    expect(byId('oneOff').getAttribute('aria-invalid')).toBe('true')
    expect(byId('payoffResults').hidden).toBe(true)
  })

  it('pede algum dinheiro extra', () => {
    fill({ ...EXAMPLE, oneOff: '' })
    submit()
    expect(text('payoffError')).toMatch(/valor único, o valor por mês/)
  })

  it('abre a TR quando ela é inválida', () => {
    fill({ ...EXAMPLE, trRate: '5' })
    submit()
    expect(byId('trRate').closest('details').open).toBe(true)
    expect(text('payoffError')).toMatch(/TR presumida/)
  })

  it('só com extra mensal, esconde nada e calcula', () => {
    fill({ ...EXAMPLE, oneOff: '', monthly: '20000' })
    submit()
    expect(byId('payoffResults').hidden).toBe(false)
    expect(text('context')).toContain('R$ 200,00 por mês')
  })

  it('com TR, avisa no contexto e mostra a correção economizada', async () => {
    await flush()
    fill({ ...EXAMPLE, trRate: '0,15' })
    submit()
    expect(text('context')).toContain('TR presumida de 0,1500% ao mês')
    expect(byId('trSavedRow').hidden).toBe(false)
    expect(Number(text('prazoTrSaved').replace(',', '.'))).toBeGreaterThan(0)
    expect(text('investirTrSaved')).toBe('0,00')

    fill({ trRate: '' })
    submit()
    expect(text('context')).not.toContain('TR')
    expect(byId('trSavedRow').hidden).toBe(true)
  })

  it('aplicação isenta aparece como isenta de IR', async () => {
    await flush()
    fill(EXAMPLE)
    byId('exempt').checked = true
    submit()
    expect(text('context')).toMatch(/a\.m\. \(isenta de IR\)\.$/)
    expect(text('context')).not.toContain('antes do IR')
  })

  it('três caminhos empatados', async () => {
    await flush()
    fill({ ...EXAMPLE, oneOffMonth: '12' })
    submit()
    expect(text('headline')).toBe('Os três caminhos empatam')
    expect(document.querySelectorAll('.is-best')).toHaveLength(0)
  })

  it('"Limpar" volta ao estado inicial', () => {
    fill(EXAMPLE)
    submit()
    byId('payoffForm').reset()
    expect(byId('payoffResults').hidden).toBe(true)
    expect(byId('payoffEmpty').hidden).toBe(false)
    expect(byId('payoffError').hidden).toBe(true)
  })
})

describe('Amortizar ou investir UI com o Boletim Focus', () => {
  let originalFetch

  beforeEach(async () => {
    jest.useFakeTimers({
      now: new Date(2026, 11, 4, 10),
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

  it('mostra o patrimônio dos três caminhos pelo Focus', () => {
    expect(byId('focusRow').hidden).toBe(false)
    for (const caminho of ['prazo', 'parcela', 'investir']) {
      expect(text(`${caminho}Focus`)).toMatch(/\d,\d{2}$/)
    }
    expect(text('investirFocus')).not.toBe(text('investirWealth'))
    expect(text('focusText')).toContain('Boletim Focus de 11/12/2026')
  })
})
