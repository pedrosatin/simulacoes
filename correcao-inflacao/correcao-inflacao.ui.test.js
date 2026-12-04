/**
 * @jest-environment jsdom
 *
 * Testes da página de Correção pela inflação com o HTML real: quebram se o
 * HTML perder um id que o JS usa.
 */

const fs = require('fs')
const path = require('path')
const { limparCacheBCB } = require('../js/financeiro.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const el = (id) => document.getElementById(id)
// O Intl separa "R$" do número com espaço não-quebrável
const text = (id) => el(id).textContent.replace(/\s+/g, ' ').trim()
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const settle = async () => {
  for (let i = 0; i < 4; i++) await flush()
}

const SERIES = {
  433: [
    ['01/01/2025', '10.00'],
    ['01/02/2025', '1.00'],
    ['01/03/2025', '2.00'],
    ['01/04/2025', '-0.50'],
  ],
  28655: [
    ['01/01/2025', '0.00'],
    ['01/02/2025', '0.00'],
    ['01/03/2025', '0.00'],
    ['01/04/2025', '-1.00'],
    ['01/05/2025', '-1.00'],
  ],
}

const apiNoAr = () =>
  jest.fn((url) => {
    const codigo = Number(/sgs\.(\d+)\//.exec(url)[1])
    return Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve(
          SERIES[codigo].map(([data, valor]) => ({ data, valor })),
        ),
    })
  })

// O SGS às vezes responde 304 sem corpo.
const api304 = () =>
  jest.fn(() =>
    Promise.resolve({ ok: false, status: 304, statusText: 'Not Modified' }),
  )

async function abrirPagina(fetchImpl) {
  document.body.innerHTML = MARKUP
  global.fetch = fetchImpl
  // Cada teste registra o seu DOMContentLoaded: o anterior já não acha a
  // página dele, então só o último importa.
  const originalAdd = document.addEventListener
  let iniciar
  document.addEventListener = (tipo, fn) => {
    iniciar = fn
  }
  jest.isolateModules(() => {
    require('./correcao-inflacao.js')
  })
  document.addEventListener = originalAdd
  iniciar()
  await settle()
}

function digitar(id, valor) {
  el(id).value = valor
  el(id).dispatchEvent(new Event('input'))
}

function escolher(id, valor) {
  el(id).value = valor
  el(id).dispatchEvent(new Event('change'))
}

async function submeter() {
  el('inflacaoForm').dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}

const modo = (nome) => document.querySelector(`[data-modo="${nome}"]`).click()

const visivel = () => el('ciResults').style.display === 'block'

describe('Correção pela inflação UI', () => {
  let originalFetch
  let warnSpy

  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date(2025, 5, 10, 10),
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'queueMicrotask',
        'nextTick',
      ],
    })
    limparCacheBCB()
    originalFetch = global.fetch
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
    warnSpy.mockRestore()
  })

  it('mostra o último índice e termina o período nele', async () => {
    await abrirPagina(apiNoAr())

    expect(text('ciMeta')).toBe(
      'IPCA: índice até 04/2025 (−0,50% no mês) · Banco Central (SGS 433)',
    )
    expect([el('ciFimMes').value, el('ciFimAno').value]).toEqual(['4', '2025'])
    expect([el('ciInicioMes').value, el('ciInicioAno').value]).toEqual([
      '4',
      '2024',
    ])
    // Maio ainda não tem índice
    expect(el('ciFimMes').options[4].disabled).toBe(true)
    expect(el('ciFimMes').options[3].disabled).toBe(false)
  })

  it('corrige um valor por três meses', async () => {
    await abrirPagina(apiNoAr())
    digitar('ciValor', '100000')
    escolher('ciInicioAno', '2025')
    escolher('ciInicioMes', '1')
    await submeter()

    expect(visivel()).toBe(true)
    expect(text('ciResultTitle')).toBe(
      'R$ 1.000,00 de 01/2025 equivalem, em 04/2025, a',
    )
    expect(text('ciFigure')).toBe('R$ 1.025,05')
    expect(text('ciContext')).toBe('IPCA acumulado de 2,50% em 3 meses.')
    expect(text('ciPeriodo')).toBe(
      'Contam os 3 índices de fev/2025 a abr/2025.',
    )
    expect(text('ciLinhas')).toContain('1,0250490')
    expect(text('ciLinhas')).toContain('Perda de poder de compra')
    expect(text('ciLinhas')).toContain('2,44%')
  })

  it.each([
    ['110000', 'Ganho real de 01/2025 a 04/2025', '7,31%'],
    ['101000', 'Perda real de 01/2025 a 04/2025', '1,47%'],
  ])('reajuste para %s: %s', async (novo, titulo, figura) => {
    await abrirPagina(apiNoAr())
    modo('reajuste')
    digitar('ciValor', '100000')
    digitar('ciValorNovo', novo)
    escolher('ciInicioAno', '2025')
    escolher('ciInicioMes', '1')
    await submeter()

    expect(text('ciResultTitle')).toBe(titulo)
    expect(text('ciFigure')).toBe(figura)
    expect(text('ciTotalLabel')).toBe('Valor que repõe a inflação')
    expect(text('ciTotal')).toBe('R$ 1.025,05')
  })

  it('troca de índice, refaz a conta e limita o mês final', async () => {
    await abrirPagina(apiNoAr())
    digitar('ciValor', '100000')
    escolher('ciInicioAno', '2025')
    escolher('ciInicioMes', '3')
    await submeter()
    escolher('ciIndice', 'igpm')
    await settle()

    // O final não escolhido segue o IGP-M até 05/2025: 0,99 × 0,99
    expect(text('ciFigure')).toBe('R$ 980,10')
    expect(text('ciLinhas')).toContain('Ganho de poder de compra')

    escolher('ciFimMes', '5')
    escolher('ciIndice', 'ipca')
    await settle()
    expect(el('ciFimMes').value).toBe('4')
    expect(text('ciFimHint')).toBe('Ajustado: o IPCA tem índice até 04/2025.')
  })

  it('recusa valor negativo e mês final antes do inicial', async () => {
    await abrirPagina(apiNoAr())
    digitar('ciValor', '-500')
    await submeter()
    expect(text('ciError')).toBe('O valor não pode ser negativo.')
    expect(el('ciValor').value).toBe('-500')
    expect(visivel()).toBe(false)

    digitar('ciValor', '500')
    escolher('ciFimAno', '2025')
    escolher('ciFimMes', '2')
    escolher('ciInicioAno', '2025')
    escolher('ciInicioMes', '3')
    await submeter()
    expect(text('ciError')).toBe('O mês final precisa vir depois do inicial.')
    expect(visivel()).toBe(false)
  })

  it('com a API fora do ar mostra o erro e não inventa índice', async () => {
    await abrirPagina(api304())
    expect(text('ciMeta')).toBe(
      'Não foi possível consultar o Banco Central agora.',
    )

    digitar('ciValor', '100000')
    await submeter()
    expect(text('ciError')).toContain(
      'Não foi possível consultar o Banco Central agora.',
    )
    expect(el('ciManualBox').hidden).toBe(false)
    expect(el('ciRetry').hidden).toBe(false)
    expect(visivel()).toBe(false)
  })

  it('sem a API, calcula com a inflação digitada e diz de onde veio', async () => {
    await abrirPagina(api304())
    digitar('ciValor', '100000')

    el('ciManual').value = '4.5'
    await submeter()
    expect(text('ciError')).toContain('com vírgula nos decimais')
    expect(visivel()).toBe(false)

    el('ciManual').value = '4,50'
    await submeter()
    expect(text('ciFigure')).toBe('R$ 1.045,00')
    expect(text('ciContext')).toBe('Índice acumulado de 4,50% em 12 meses.')
    expect(text('ciPeriodo')).toContain('Inflação informada por você')
    expect(el('ciError').hidden).toBe(true)
  })

  it('consulta de novo quando a API volta', async () => {
    await abrirPagina(api304())
    digitar('ciValor', '100000')
    await submeter()

    global.fetch = apiNoAr()
    el('ciRetry').click()
    await settle()

    expect(text('ciMeta')).toContain('índice até 04/2025')
    expect(el('ciManualBox').hidden).toBe(true)
    expect(el('ciError').hidden).toBe(true)
    expect(el('ciRetry').hidden).toBe(true)
  })

  it('Limpar volta aos padrões', async () => {
    await abrirPagina(apiNoAr())
    digitar('ciValor', '100000')
    escolher('ciInicioAno', '2025')
    await submeter()
    el('inflacaoForm').dispatchEvent(new Event('reset', { cancelable: true }))

    expect(el('ciValor').value).toBe('')
    expect(el('ciInicioAno').value).toBe('2024')
    expect(visivel()).toBe(false)
  })
})
