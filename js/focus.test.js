const { buscarFocus, cenarioFocus, limparCacheFocus } = require('./focus.js')
const {
  fatorAcumulado,
  fetchSerieBCB,
  limparCacheBCB,
} = require('./financeiro.js')
const { respostaFocus, json } = require('./focus.fixture.js')

const respostas = (url) =>
  respostaFocus(url) ?? json([{ data: '27/01/2027', valor: '13.75' }])

describe('Boletim Focus', () => {
  let originalFetch
  let warnSpy

  beforeEach(() => {
    originalFetch = global.fetch
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    limparCacheBCB()
    limparCacheFocus()
  })

  afterEach(() => {
    global.fetch = originalFetch
    warnSpy.mockRestore()
  })

  it('lê só a publicação mais recente, com a Selic meta de hoje', async () => {
    global.fetch = jest.fn(respostas)
    const focus = await buscarFocus()

    expect(focus.data).toBe('11/12/2026')
    expect(focus.selicAtual).toBeCloseTo(0.1375)
    expect(focus.reunioes.map((r) => r.taxa)).toEqual([0.1375, 0.12, 0.1])
    expect(focus.ipcaAnual).toEqual({ 2026: 0.05, 2027: 0.04 })
    expect(focus.ultimoAnoSelic).toBe(2028)
    expect(focus.ultimoAnoIpca).toBe(2027)
  })

  it('guarda o resultado e não consulta de novo', async () => {
    global.fetch = jest.fn(respostas)
    await buscarFocus()
    await buscarFocus()

    expect(global.fetch).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['o Focus fora do ar', () => Promise.resolve({ ok: false, status: 500 })],
    [
      'a resposta sem linhas',
      (url) => respostaFocus(url) && json({ value: [] }),
    ],
    [
      'a Selic meta indisponível',
      (url) => respostaFocus(url) ?? Promise.reject(new Error('rede')),
    ],
  ])('devolve null com %s', async (_, fetchImpl) => {
    global.fetch = jest.fn(fetchImpl)

    await expect(buscarFocus()).resolves.toBeNull()
  })

  it('monta o caminho mês a mês pelas reuniões e depois pelo ano', async () => {
    global.fetch = jest.fn(respostas)
    const focus = await buscarFocus()
    const { selic, cdi, ipca } = cenarioFocus(focus, new Date(2026, 11, 19), 26)

    expect(selic[0]).toBeCloseTo(0.1375)
    expect(selic[3]).toBeCloseTo(0.1375)
    expect(selic[4]).toBeCloseTo(0.12)
    expect(selic[12]).toBeCloseTo(0.1)
    expect(selic[13]).toBeCloseTo(0.08)
    expect(selic[25]).toBeCloseTo(0.08)
    expect(cdi[0]).toBeCloseTo(0.1365)
    expect(ipca[0]).toBeCloseTo(0.05)
    expect(ipca[1]).toBeCloseTo(0.04)
    expect(ipca[25]).toBeCloseTo(0.04)
  })
})

describe('Boletim Focus: falhas e bordas', () => {
  let originalFetch
  let warnSpy

  beforeEach(() => {
    originalFetch = global.fetch
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    limparCacheBCB()
    limparCacheFocus()
  })

  afterEach(() => {
    global.fetch = originalFetch
    warnSpy.mockRestore()
  })

  it('a falha da Selic meta não deixa NaN para quem consulta depois', async () => {
    global.fetch = jest.fn(
      (url) => respostaFocus(url) ?? Promise.reject(new Error('rede')),
    )
    await buscarFocus()

    const meta = await fetchSerieBCB(432, { fallback: 13.75 })

    expect(meta).toMatchObject({ valor: 13.75, fallback: true })
  })

  it('usa a mediana anual logo depois da última reunião, no mesmo ano', () => {
    const focus = {
      selicAtual: 0.14,
      reunioes: [{ chave: 2028 * 12 + 4, taxa: 0.1125 }],
      selicAnual: { 2028: 0.1025 },
      ipcaAnual: { 2028: 0.04 },
    }
    const { selic } = cenarioFocus(focus, new Date(2028, 3, 10), 4)

    expect(selic).toEqual([0.14, 0.1125, 0.1025, 0.1025])
  })
})

describe('fatorAcumulado', () => {
  it('com lista constante dá o mesmo fator da taxa única', () => {
    expect(fatorAcumulado([0.01, 0.01, 0.01], 3)).toBeCloseTo(
      fatorAcumulado(0.01, 3),
      12,
    )
  })

  it('começa no mês pedido e repete a última taxa', () => {
    expect(fatorAcumulado([0.5, 0.1, 0.2], 3, 1)).toBeCloseTo(1.1 * 1.2 * 1.2)
  })
})
