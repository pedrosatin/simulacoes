/**
 * @jest-environment jsdom
 *
 * Testes da página de Renda fixa líquida com o HTML real: os testes quebram
 * se o HTML perder um id que o JS usa.
 */

const fs = require('fs')
const path = require('path')
const { limparCacheBCB } = require('../js/financeiro.js')
const { limparCacheFocus } = require('../js/focus.js')
const { respostaFocus, json } = require('../js/focus.fixture.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

// O Intl separa "R$" do número com espaço não-quebrável
const text = (id) =>
  document.getElementById(id).textContent.replace(/\s/g, ' ').trim()

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const SERIES = {
  4389: '10.00',
  432: '10.00',
  11: '0.037828',
  226: '0.0000',
  13522: '4.63',
}

async function abrirPagina(fetchImpl) {
  document.body.innerHTML = MARKUP
  global.fetch = fetchImpl
  jest.isolateModules(() => {
    require('./renda-fixa.js')
  })
  document.dispatchEvent(new Event('DOMContentLoaded'))
  await flush()
  await flush()
}

function preencher({ valor = '1000000', prazo = '12' } = {}) {
  const input = document.getElementById('rfValor')
  input.value = valor
  input.dispatchEvent(new Event('input'))
  document.getElementById('rfPrazo').value = prazo
}

const submeter = () =>
  document
    .getElementById('rendaFixaForm')
    .dispatchEvent(new Event('submit', { cancelable: true }))

describe('Renda fixa UI', () => {
  let warnSpy
  let originalFetch

  beforeEach(() => {
    // Só o Date é falso: a aplicação acontece "hoje", em 04/12/2026.
    jest.useFakeTimers({
      now: new Date(2026, 11, 4, 10, 30),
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

  it('mostra as taxas do Banco Central e o IPCA de 12 meses', async () => {
    await abrirPagina(
      jest.fn((url) => {
        const codigo = Number(/sgs\.(\d+)\//.exec(url)[1])
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve([{ data: '01/10/2026', valor: SERIES[codigo] }]),
        })
      }),
    )
    expect(text('rfCdi')).toBe('10,00% a.a.')
    expect(text('rfCdiData')).toBe('01/10/2026')
    expect(text('rfTr')).toBe('0,0000% a.m.')
    expect(text('rfFonte')).toBe('Banco Central (SGS)')
    expect(document.getElementById('rfIpca').value).toBe('4,63')
    expect(text('rfIpcaFonte')).toBe(
      'IPCA de 12 meses até 10/2026, do Banco Central.',
    )
  })

  it('com a API fora do ar, avisa e usa as taxas de referência', async () => {
    await abrirPagina(jest.fn(() => Promise.reject(new Error('offline'))))
    expect(text('rfCdi')).toBe('13,65% a.a.')
    expect(text('rfCdiData')).toBe('referência')
    expect(text('rfFonte')).toBe(
      'API do Banco Central indisponível: há taxas de referência',
    )
    expect(text('rfIpcaFonte')).toBe('Valor de referência.')
  })

  it('compara as seis aplicações e aponta a melhor', async () => {
    await abrirPagina(jest.fn(() => Promise.reject(new Error('offline'))))
    // R$ 10.000,00 (a máscara lê centavos) por 12 meses: de 04/12/2026 a
    // 04/12/2027, 365 dias corridos e 252 úteis.
    preencher({ valor: '1000000', prazo: '12' })
    submeter()

    expect(document.getElementById('rfResults').style.display).toBe('block')
    expect(document.getElementById('rfEmpty').hidden).toBe(true)
    expect(document.getElementById('rfDetalheSection').hidden).toBe(false)
    expect(document.querySelectorAll('#rfResumo tr')).toHaveLength(6)
    expect(document.querySelectorAll('#rfDetalhe tr')).toHaveLength(6)
    expect(text('rfMelhorNome')).not.toBe('')
    expect(text('rfPrazoResumo')).toBe(
      '365 dias corridos, de 04/12/2026 a 04/12/2027, e 252 dias úteis',
    )
    expect(text('rfAliquotas')).toBe('IR de 17,5% no prazo, sem IOF.')
    // CDI de referência de 13,65%: a LCI de 90% empata com 107,83% do CDI.
    expect(text('rfEquivalencia')).toContain('107,83% do CDI')
  })

  it('em dias, abaixo de 30 mostra o IOF e tira a LCI da disputa', async () => {
    await abrirPagina(jest.fn(() => Promise.reject(new Error('offline'))))
    document.querySelector('[data-unidade="dias"]').click()
    expect(text('rfPrazoAffix')).toBe('dias')
    preencher({ valor: '1000000', prazo: '29' })
    submeter()

    expect(text('rfAliquotas')).toBe(
      'IR de 22,5% no prazo e IOF de 3% do rendimento.',
    )
    const ultima = [...document.querySelectorAll('#rfResumo tr')].at(-1)
    expect(ultima.classList.contains('is-zero')).toBe(true)
    expect(ultima.textContent).toContain('Prazo mínimo de 6 meses')
    expect(text('rfMelhorNome')).not.toBe('LCI ou LCA')
  })

  it('recusa valor negativo antes da máscara e marca o campo', async () => {
    await abrirPagina(jest.fn(() => Promise.reject(new Error('offline'))))
    const input = document.getElementById('rfValor')
    const erro = document.getElementById('rfError')
    preencher({ valor: '-50.000,00', prazo: '12' })

    // A máscara não roda: o sinal fica visível e o erro aparece já.
    expect(input.value).toBe('-50.000,00')
    expect(erro.hidden).toBe(false)
    expect(erro.textContent).toBe('O valor não pode ser negativo.')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.classList.contains('error')).toBe(true)

    submeter()
    expect(erro.textContent).toBe('O valor não pode ser negativo.')
    expect(document.activeElement).toBe(input)
    expect(document.getElementById('rfResults').style.display).toBe('none')

    // Corrigido o valor, o erro e a marca saem.
    preencher({ valor: '5000000', prazo: '12' })
    expect(input.value).toBe('50.000,00')
    expect(erro.hidden).toBe(true)
    expect(input.hasAttribute('aria-invalid')).toBe(false)
    submeter()
    expect(document.getElementById('rfResults').style.display).toBe('block')
  })

  it('mostra o erro de validação e não calcula', async () => {
    await abrirPagina(jest.fn(() => Promise.reject(new Error('offline'))))
    preencher({ valor: '', prazo: '12' })
    submeter()
    const erro = document.getElementById('rfError')
    expect(erro.hidden).toBe(false)
    expect(erro.textContent).toBe('Informe o valor a aplicar.')
    expect(document.getElementById('rfResults').style.display).toBe('none')
  })
})

describe('Renda fixa UI com o Boletim Focus', () => {
  let originalFetch

  beforeEach(() => {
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
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  const fetchCom = (focus) =>
    jest.fn((url) => {
      const sgs = /sgs\.(\d+)\//.exec(url)
      if (!sgs) return focus(url)
      return json([{ data: '01/10/2026', valor: SERIES[Number(sgs[1])] }])
    })

  it('mostra o rendimento pelo Focus ao lado do de hoje', async () => {
    await abrirPagina(fetchCom(respostaFocus))
    preencher({ prazo: '24' })
    submeter()

    expect(document.getElementById('rfFocusColuna').hidden).toBe(false)
    const celulas = document.querySelectorAll('#rfResumo tr:first-child td')
    expect(celulas).toHaveLength(3)
    const cdb = [...document.querySelectorAll('#rfResumo tr')].find((tr) =>
      tr.textContent.includes('CDB, RDB ou LC'),
    )
    expect(cdb.cells[3].textContent).not.toBe(cdb.cells[2].textContent)
    expect(text('rfFocusTexto')).toContain('Boletim Focus de 11/12/2026')
    expect(text('rfFocusTexto')).toContain(
      'Depois de 2028 (Selic) e de 2027 (IPCA)',
    )
  })

  it('o Focus que chega depois não lê o rascunho do formulário', async () => {
    let liberar
    const espera = new Promise((resolve) => (liberar = resolve))
    await abrirPagina(fetchCom((url) => espera.then(() => respostaFocus(url))))
    preencher({ prazo: '24' })
    submeter()
    document.getElementById('rfValor').value = ''

    liberar()
    await flush()
    await flush()
    await flush()

    expect(document.getElementById('rfError').hidden).toBe(true)
    expect(document.getElementById('rfFocusColuna').hidden).toBe(false)
  })

  it('sem o Focus mostra só o resultado de hoje', async () => {
    await abrirPagina(fetchCom(() => Promise.reject(new Error('rede'))))
    preencher({ prazo: '24' })
    submeter()

    expect(document.getElementById('rfFocusColuna').hidden).toBe(true)
    expect(document.getElementById('rfFocus').hidden).toBe(true)
    expect(
      document.querySelectorAll('#rfResumo tr:first-child td'),
    ).toHaveLength(2)
  })

  it('mantém a geometria do Focus se a consulta falhar depois do cálculo', async () => {
    let falhar
    const espera = new Promise((_, reject) => (falhar = reject))
    await abrirPagina(fetchCom(() => espera))
    preencher({ prazo: '24' })
    submeter()

    expect(document.getElementById('rfFocusColuna').hidden).toBe(false)
    expect(document.getElementById('rfFocus').hidden).toBe(false)
    expect(text('rfFocusTexto')).toContain('Consultando o Boletim Focus')

    falhar(new Error('timeout'))
    await flush()
    await flush()
    await flush()

    expect(document.getElementById('rfFocusColuna').hidden).toBe(false)
    expect(document.getElementById('rfFocus').hidden).toBe(false)
    expect(text('rfFocusTexto')).toBe('Boletim Focus indisponível no momento.')
    const celulas = document.querySelectorAll('#rfResumo tr:first-child td')
    expect(celulas).toHaveLength(3)
    expect(celulas[2].textContent).toBe('—')
  })
})
