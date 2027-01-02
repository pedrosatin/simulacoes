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
  byId('compareForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

const CDI_BCB = [{ data: '18/12/2026', valor: '13.65' }]

function start() {
  document.body.innerHTML = MARKUP
  const add = jest.spyOn(document, 'addEventListener')
  jest.isolateModules(() => require('./comparar-parcelamentos.js'))
  const [, onReady] = add.mock.calls.find(([e]) => e === 'DOMContentLoaded')
  add.mockRestore()
  document.removeEventListener('DOMContentLoaded', onReady)
  onReady()
}

describe('Comparar parcelamentos UI', () => {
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
      '../js/focus.js',
      '../js/parcelamentos.js',
      '../js/webmcp.js',
      'comparar-parcelamentos.js',
    ])
  })

  it('não usa emoji nem cor literal e respeita limites de SEO', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'comparar-parcelamentos.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
    const title = HTML.match(/<title>([^<]+)<\/title>/)[1]
    const desc = HTML.match(/name="description"\s+content="([^"]+)"/)[1]
    expect(title.length).toBeLessThanOrEqual(60)
    expect(desc.length).toBeLessThanOrEqual(160)
    expect(HTML).toContain(
      'https://pedrosatin.github.io/simulacoes/comparar-parcelamentos/',
    )
  })

  it('cada campo tem rótulo e os ids são únicos', () => {
    for (const field of byId('compareForm').querySelectorAll('input, select')) {
      expect(
        field.labels.length + (field.getAttribute('aria-label') ? 1 : 0),
      ).toBeGreaterThan(0)
    }
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('reproduz Tim × Vivo em CDB 100% e ao trocar para aplicação isenta 90%', async () => {
    await flush()
    expect(text('cdiRate')).toBe('13,65% a.a.')
    expect(text('cdiDate')).toBe('Banco Central, 18/12/2026')

    fill({
      offerAName: 'Tim',
      offerAPrice: '950000',
      offerAInstallments: '21',
      offerBName: 'Vivo',
      offerBPrice: '860000',
      offerBInstallments: '12',
    })
    submit()
    await flush()

    expect(byId('resultCard').hidden).toBe(false)
    expect(byId('resultEmpty').hidden).toBe(true)
    expect(text('verdictTitle')).toBe('Mais barata: Vivo')
    expect(text('savingsValue')).toBe('R$ 498,17')
    expect(text('costA')).toBe('R$ 8.634,77')
    expect(text('costB')).toBe('R$ 8.136,60')
    expect(text('breakEvenText')).toContain('2,39% a.m.')
    expect(text('breakEvenText')).toContain('32,82% a.a.')

    document.querySelector('[data-investment="isento"]').click()
    await flush()

    expect(byId('cdiPercent').value).toBe('90')
    expect(text('costA')).toBe('R$ 8.562,70')
    expect(text('costB')).toBe('R$ 8.084,37')
    expect(byId('grossCostRow').hidden).toBe(true)
  })

  it('adiciona e remove a 3ª oferta e exibe o ranking', async () => {
    await flush()
    byId('addOfferBtn').click()
    expect(byId('offerC').hidden).toBe(false)
    expect(byId('addOfferBtn').hidden).toBe(true)

    fill({
      offerAName: 'Tim',
      offerAPrice: '950000',
      offerAInstallments: '21',
      offerBName: 'Vivo',
      offerBPrice: '860000',
      offerBInstallments: '12',
      offerCName: 'Claro',
      offerCPrice: '890000',
      offerCInstallments: '18',
    })
    submit()
    await flush()

    expect(byId('rankingBlock').hidden).toBe(false)
    const itens = [...byId('rankingList').querySelectorAll('li')].map((li) =>
      li.textContent.replace(/\s+/g, ' ').trim(),
    )
    expect(itens).toHaveLength(3)
    expect(itens[0]).toContain('1º Vivo')
    expect(itens[1]).toContain('2º Claro')
    expect(itens[2]).toContain('3º Tim')
    expect(byId('breakEvenText').querySelectorAll('li')).toHaveLength(2)

    byId('removeOfferCBtn').click()
    await flush()
    expect(byId('offerC').hidden).toBe(true)
    expect(byId('addOfferBtn').hidden).toBe(false)
    expect(byId('rankingBlock').hidden).toBe(true)
  })

  it('mostra empate em centavos e aceita 1x no ato', async () => {
    await flush()
    document.querySelector('[data-offer="a"][data-first="0"]').click()
    document.querySelector('[data-offer="b"][data-first="0"]').click()
    fill({
      offerAPrice: '100000',
      offerAInstallments: '1',
      offerBPrice: '100000',
      offerBInstallments: '1',
    })
    submit()
    await flush()

    expect(text('verdictTitle')).toBe('Empate no custo hoje')
    expect(text('savingsValue')).toBe('R$ 0,00')
    expect(text('costA')).toBe('R$ 1.000,00')
    expect(text('costB')).toBe('R$ 1.000,00')
  })

  it('valida campos inválidos e restaura estado no Limpar', async () => {
    await flush()
    submit()
    await flush()
    expect(byId('formError').hidden).toBe(false)
    expect(text('formError')).toMatch(/preço válido/)
    expect(byId('resultCard').hidden).toBe(true)

    fill({
      offerAPrice: '950000',
      offerAInstallments: '21',
      offerBPrice: '860000',
      offerBInstallments: '12',
    })
    submit()
    await flush()
    expect(byId('resultCard').hidden).toBe(false)

    byId('compareForm').reset()
    expect(byId('resultCard').hidden).toBe(true)
    expect(byId('resultEmpty').hidden).toBe(false)
    expect(byId('formError').hidden).toBe(true)
  })

  it('não corrige parcelas fora do intervalo: recusa', async () => {
    await flush()
    for (const parcelas of ['61', '1.5', '-12']) {
      fill({
        offerAPrice: '950000',
        offerAInstallments: parcelas,
        offerBPrice: '860000',
        offerBInstallments: '12',
      })
      expect(byId('offerAInstallments').value).toBe(parcelas)
      submit()
      await flush()
      expect(byId('formError').hidden).toBe(false)
      expect(text('formError')).toMatch(/de 1 a 60 parcelas/)
      expect(byId('resultCard').hidden).toBe(true)
    }
  })
})

describe('Comparar parcelamentos UI com o CDI ainda carregando', () => {
  let liberar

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
    const pendentes = []
    liberar = () =>
      pendentes
        .splice(0)
        .forEach((resolve) =>
          resolve({ ok: true, json: () => Promise.resolve(CDI_BCB) }),
        )
    global.fetch = jest.fn(
      () => new Promise((resolve) => pendentes.push(resolve)),
    )
    start()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('Limpar descarta a simulação que esperava o CDI', async () => {
    fill({
      offerAPrice: '950000',
      offerAInstallments: '21',
      offerBPrice: '860000',
      offerBInstallments: '12',
    })
    submit()
    byId('compareForm').reset()
    liberar()
    for (let i = 0; i < 5; i++) await flush()
    expect(byId('resultCard').hidden).toBe(true)
    expect(byId('resultEmpty').hidden).toBe(false)
  })
})

describe('Comparar parcelamentos UI com o Boletim Focus', () => {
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
    fill({
      offerAName: 'Tim',
      offerAPrice: '950000',
      offerAInstallments: '21',
      offerBName: 'Vivo',
      offerBPrice: '860000',
      offerBInstallments: '12',
    })
    submit()
    await flush()
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  it('mostra o cenário do Boletim Focus na tabela e na nota', () => {
    expect(byId('focusRow').hidden).toBe(false)
    expect(byId('focusNote').hidden).toBe(false)
    expect(text('focusText')).toContain('Boletim Focus de 11/12/2026')
    expect(text('focusCostA')).toMatch(/^R\$/)
    expect(text('focusCostB')).toMatch(/^R\$/)
  })

  it('envolve o comparativo em contêiner rolável para 3 ofertas com nomes longos', async () => {
    const wrapper = byId('offersTable').closest('.ledger-scroll')
    expect(wrapper).not.toBeNull()
    expect(wrapper.getAttribute('tabindex')).toBe('0')

    byId('addOfferBtn').click()
    fill({
      offerAName: 'MegaEletroDistribuidoraInternacionalSA-A',
      offerAPrice: '125000000',
      offerAInstallments: '60',
      offerBName: 'HiperMercadoFinanceiroNacionalLtda-B2026',
      offerBPrice: '118050000',
      offerBInstallments: '48',
      offerCName: 'DistribuidoraComercialSulAmericana-OferC',
      offerCPrice: '99875000',
      offerCInstallments: '24',
    })
    submit()
    await flush()

    expect(byId('offersTable').classList.contains('has-third')).toBe(true)
    expect(text('headA')).toContain('MegaEletroDistribuidoraInternacionalSA-A')
    expect(text('headC')).toContain('DistribuidoraComercialSulAmericana-OferC')
  })
})
