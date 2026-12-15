/**
 * @jest-environment jsdom
 */
const {
  pageAssets,
  createPrefetcher,
  initHomePrefetch,
} = require('./home-prefetch.js')

describe('pageAssets', () => {
  it('should derive page css and js from a calculator href', () => {
    expect(
      pageAssets('./juros-compostos/', 'https://example.test/simulacoes/'),
    ).toEqual([
      'https://example.test/simulacoes/juros-compostos/juros-compostos.css',
      'https://example.test/simulacoes/juros-compostos/juros-compostos.js',
    ])
  })

  it('should return nothing for an empty path', () => {
    expect(
      pageAssets('https://example.test/', 'https://example.test/'),
    ).toEqual([])
  })
})

describe('createPrefetcher', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = `
      <a href="./salario-liquido/" class="index__link"><span>Salário</span></a>
      <a href="./about/" class="other">Other</a>`
  })

  it('should prefetch html css and js once per destination', () => {
    const { onIntent } = createPrefetcher(
      document,
      'https://example.test/simulacoes/',
    )
    const inner = document.querySelector('a.index__link span')
    onIntent({ target: inner })
    onIntent({ target: inner })

    const hrefs = [
      ...document.head.querySelectorAll('link[rel="prefetch"]'),
    ].map((el) => el.getAttribute('href'))
    expect(hrefs).toEqual([
      'https://example.test/simulacoes/salario-liquido/',
      'https://example.test/simulacoes/salario-liquido/salario-liquido.css',
      'https://example.test/simulacoes/salario-liquido/salario-liquido.js',
    ])
  })

  it('should ignore anchors outside index__link', () => {
    const { onIntent } = createPrefetcher(
      document,
      'https://example.test/simulacoes/',
    )
    onIntent({ target: document.querySelector('a.other') })
    expect(document.head.querySelectorAll('link[rel="prefetch"]')).toHaveLength(
      0,
    )
  })
})

describe('initHomePrefetch', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    document.body.innerHTML = `
      <a href="./regra-de-tres/" class="index__link">Regra</a>
      <a href="./fgts/" class="index__link">FGTS</a>`
  })

  it('should wire pointerover and focusin', () => {
    initHomePrefetch(document, 'https://example.test/simulacoes/')
    const regra = document.querySelector(
      'a.index__link[href="./regra-de-tres/"]',
    )
    regra.dispatchEvent(new Event('pointerover', { bubbles: true }))
    expect(
      document.head.querySelector(
        'link[rel="prefetch"][href$="regra-de-tres/"]',
      ),
    ).toBeTruthy()

    const fgts = document.querySelector('a.index__link[href="./fgts/"]')
    fgts.dispatchEvent(new Event('focusin', { bubbles: true }))
    expect(
      document.head.querySelector('link[rel="prefetch"][href$="fgts/fgts.js"]'),
    ).toBeTruthy()
  })
})
