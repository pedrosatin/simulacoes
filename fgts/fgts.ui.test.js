/**
 * @jest-environment jsdom
 *
 * Comportamento da página de FGTS com o HTML real.
 */
const fs = require('fs')
const path = require('path')
const { limparCacheBCB } = require('../js/financeiro.js')
const { initSteppers } = require('../js/ui.js')
const {
  lerEntrada,
  validarEntradaFGTS,
  simularFGTS,
  textosDoResultado,
} = require('./fgts.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()

function type(element, value) {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

const submit = () =>
  byId('fgtsForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function respostaTR(valor = '0.1705') {
  return jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => [{ data: '01/12/2026', valor }],
  })
}

async function abrirPagina(fetchImpl = respostaTR()) {
  global.fetch = fetchImpl
  global.initSteppers = initSteppers
  document.body.innerHTML = MARKUP
  const add = jest.spyOn(document, 'addEventListener')
  jest.isolateModules(() => require('./fgts.js'))
  const [, start] = add.mock.calls.find(([e]) => e === 'DOMContentLoaded')
  add.mockRestore()
  document.removeEventListener('DOMContentLoaded', start)
  start()
  await flush()
}

function exemplo({
  salario = '300000',
  saldo = '1000000',
  outras = '',
  base = '',
  mes = '3',
  tr = '0',
} = {}) {
  type(byId('salario'), salario)
  type(byId('saldo'), saldo)
  type(byId('saldoOutras'), outras)
  type(byId('baseRescisoria'), base)
  byId('mesAniversario').value = mes
  if (tr !== null) type(byId('tr'), tr)
  submit()
}

const linhas = () =>
  [...byId('anoAnoBody').rows].map((tr) =>
    [...tr.cells].map((c) => c.textContent),
  )

describe('FGTS UI', () => {
  const originalFetch = global.fetch

  beforeEach(async () => {
    // Só o relógio é falso: a busca da TR e o reset usam setTimeout de verdade.
    jest.useFakeTimers({
      now: new Date(2026, 11, 4, 10),
      doNotFake: [
        'nextTick',
        'setImmediate',
        'clearImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'queueMicrotask',
      ],
    })
    limparCacheBCB()
    await abrirPagina()
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/ui.js',
      '../js/financeiro.js',
      '../js/fgts.js',
      '../js/webmcp.js',
      'fgts.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(path.join(__dirname, 'fgts.css'), 'utf8')
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('tem title, description, canonical e JSON-LD da página', () => {
    const pagina = new DOMParser().parseFromString(HTML, 'text/html')
    expect(pagina.title).toBe('FGTS: saque-aniversário ou saque-rescisão')
    expect(pagina.querySelector('meta[name="description"]').content).toMatch(
      /^Veja quanto entra de FGTS por mês, .* demissão sem justa causa\.$/,
    )
    expect(HTML).toContain(
      '<link rel="canonical" href="https://pedrosatin.github.io/simulacoes/fgts/" />',
    )
    const ld = JSON.parse(
      HTML.match(
        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
      )[1],
    )
    expect(ld).toMatchObject({
      '@type': 'WebApplication',
      url: 'https://pedrosatin.github.io/simulacoes/fgts/',
    })
  })

  it('preenche a TR com a série 7811 do Banco Central', () => {
    expect(global.fetch.mock.calls[0][0]).toContain('bcdata.sgs.7811')
    expect(byId('tr').value).toBe('0,1705')
    expect(text('fgtsTrData')).toBe('01/12/2026')
  })

  it('sem a API, usa TR zero e avisa', async () => {
    limparCacheBCB()
    await abrirPagina(jest.fn().mockRejectedValue(new Error('offline')))
    expect(byId('tr').value).toBe('0,0000')
    expect(text('fgtsFonte')).toMatch(/TR zero/)
  })

  it('começa no mês atual como aniversário', () => {
    expect(byId('mesAniversario').value).toBe('12')
  })

  it('recusa salário negativo antes da máscara', () => {
    type(byId('salario'), '-3000')
    expect(byId('salario').value).toBe('-3000')
    submit()
    expect(byId('fgtsError').hidden).toBe(false)
    expect(text('fgtsError')).toBe('O salário não pode ser negativo.')
    expect(byId('salario').getAttribute('aria-invalid')).toBe('true')
    expect(byId('fgtsResults').style.display).toBe('none')
  })

  it('recusa saldo negativo', () => {
    exemplo({ saldo: '−500' })
    expect(text('fgtsError')).toBe('O saldo não pode ser negativo.')
    expect(document.activeElement).toBe(byId('saldo'))
  })

  it('o saldo da conta atual é obrigatório e aceita zero', () => {
    exemplo({ saldo: '' })
    expect(text('fgtsError')).toMatch(
      /^Informe o saldo da conta do emprego atual/,
    )
    expect(document.activeElement).toBe(byId('saldo'))
    exemplo({ saldo: '0' })
    expect(byId('fgtsError').hidden).toBe(true)
  })

  it.each([
    ['saldoOutras', { outras: '-1' }],
    ['baseRescisoria', { base: '-1' }],
  ])('recusa %s negativo', (campo, valores) => {
    exemplo(valores)
    expect(byId('fgtsError').hidden).toBe(false)
    expect(text('fgtsError')).toMatch(/não pode ser negativo/)
    expect(document.activeElement).toBe(byId(campo))
  })

  it('contas antigas: multa e demissão só sobre a conta atual', () => {
    exemplo({ outras: '3000000', tr: '0,1705' })
    expect(text('aniversarioMulta')).toBe('R$ 12.198,29')
    expect(text('rescisaoSaldo')).toBe('R$ 69.016,73')
    expect(text('rescisaoRetido')).toBe('R$ 38.521,01')
    expect(text('rescisaoSacavel')).toBe('R$ 42.694,01')
    expect(text('aniversarioRetido')).toBe('R$ 40.433,70')
    expect(text('resumo')).toMatch(
      /R\$ 38\.521,01 das contas de empregos anteriores continuam retidos/,
    )
  })

  it('o valor para fins rescisórios muda a multa', () => {
    exemplo({ base: '2000000', tr: '0,1705' })
    expect(text('rescisaoMulta')).toBe('R$ 17.334,42')
    expect(text('rescisaoSacavel')).toBe('R$ 47.830,14')
  })

  it('adesão no mês do aniversário: o saque de hoje tem linha própria', () => {
    exemplo({ mes: '12', tr: '0,1705' })
    const tabela = linhas()
    expect(tabela).toHaveLength(6)
    expect(tabela[0]).toEqual([
      'Adesão, 12/2026',
      '2.650,00',
      '7.350,00',
      '10.000,00',
      '4.000,00',
    ])
    expect(tabela[1].slice(0, 2)).toEqual(['dez/2027', '2.708,58'])
    expect(text('anoAnoLegenda')).toMatch(/A linha Adesão/)
    exemplo({ mes: '3' })
    expect(linhas()).toHaveLength(5)
    expect(text('anoAnoLegenda')).not.toMatch(/Adesão/)
  })

  it('recalcula sem rolar quando a TR chega depois do cálculo', async () => {
    limparCacheBCB()
    let responder
    await abrirPagina(
      jest.fn(() => new Promise((resolve) => (responder = resolve))),
    )
    const rolar = jest.spyOn(Element.prototype, 'scrollIntoView')
    exemplo({ tr: null })
    const semTr = text('rescisaoSaldo')
    rolar.mockClear()
    responder(await respostaTR()())
    await flush()
    expect(byId('tr').value).toBe('0,1705')
    expect(text('rescisaoSaldo')).toBe('R$ 30.495,72')
    expect(semTr).not.toBe('R$ 30.495,72')
    expect(rolar).not.toHaveBeenCalled()
    rolar.mockRestore()
  })

  it('TR editada: a resposta do Banco Central não mexe no resultado', async () => {
    limparCacheBCB()
    let responder
    await abrirPagina(
      jest.fn(() => new Promise((resolve) => (responder = resolve))),
    )
    exemplo()
    const antes = text('rescisaoSaldo')
    responder(await respostaTR()())
    await flush()
    expect(byId('tr').value).toBe('0')
    expect(text('rescisaoSaldo')).toBe(antes)
  })

  it('o aviso da conta separada aparece só para doméstico', () => {
    const escolher = (valor) => {
      byId('vinculo').value = valor
      byId('vinculo').dispatchEvent(new Event('change'))
    }
    expect(byId('domesticoAviso').hidden).toBe(true)
    escolher('domestico')
    expect(byId('domesticoAviso').hidden).toBe(false)
    escolher('clt')
    expect(byId('domesticoAviso').hidden).toBe(true)
  })

  it('recusa TR negativa e abre o bloco de rendimento', () => {
    type(byId('salario'), '300000')
    type(byId('saldo'), '1000000')
    type(byId('tr'), '-0,1')
    submit()
    expect(text('fgtsError')).toBe('A TR não pode ser negativa.')
    expect(byId('tr').closest('details').open).toBe(true)
  })

  it('mostra depósito, próximo saque e a demissão no fim do horizonte', () => {
    exemplo()
    expect(byId('fgtsError').hidden).toBe(true)
    expect(byId('fgtsResults').style.display).toBe('block')
    expect(text('deposito')).toBe('R$ 240,00')
    expect(text('depositoNota')).toBe(
      '8% do salário. Com o depósito do 13º, R$ 3.120,00 por ano.',
    )
    expect(text('proximoSaque')).toMatch(
      /^Próximo saque-aniversário, em março de 2027: R\$ 2\.\d{3},\d{2} \(15% do saldo \+ R\$ 1\.150,00\)\. Dá para sacar até o último dia útil de maio de 2027\.$/,
    )
    expect(text('demissaoTitulo')).toBe(
      'Demissão sem justa causa em dezembro de 2031',
    )
    expect(text('rescisaoRetido')).toBe('R$ 0,00')
    expect(text('aniversarioSacavel')).toBe(text('aniversarioMulta'))
    expect(text('carencia')).toMatch(/01\/01\/2029/)
    expect(byId('anoAnoBody').rows).toHaveLength(5)
    expect(byId('anoAnoBody').rows[0].cells[0].textContent).toBe('dez/2027')
    expect(byId('anoAnoSection').hidden).toBe(false)
  })

  it('doméstico: mostra a indenização de 3,2% no lugar da multa', () => {
    byId('vinculo').value = 'domestico'
    exemplo()
    expect(text('depositoNota')).toMatch(/R\$ 96,00 \(3,2%\)/)
    expect(text('multaRotulo')).toBe('Indenização de 3,2%')
    expect(text('multaColuna')).toBe('Indenização')
    expect(text('multaNota')).toBe('reserva depositada pelo empregador')
    expect(text('anoAnoLegenda')).toMatch(/A indenização é a reserva de 3,2%/)
    expect(text('anoAnoLegenda')).not.toMatch(/multa/i)
  })

  it('o stepper muda o horizonte e o resultado acompanha', () => {
    byId('anos').parentElement.querySelector('[data-step="1"]').click()
    expect(byId('anos').value).toBe('6')
    exemplo()
    expect(byId('anoAnoBody').rows).toHaveLength(6)
  })

  it('limpar esconde o resultado e volta a TR do Banco Central', async () => {
    exemplo()
    byId('fgtsForm').reset()
    byId('fgtsForm').dispatchEvent(new Event('reset'))
    await flush()
    expect(byId('fgtsResults').style.display).toBe('none')
    expect(byId('tr').value).toBe('0,1705')
    expect(byId('mesAniversario').value).toBe('12')
  })
})

describe('textos do resultado', () => {
  // formatCurrency separa o R$ com espaço não separável.
  const normalizar = (textos) =>
    Object.fromEntries(
      Object.entries(textos).map(([k, v]) => [k, v.replace(/\s+/g, ' ')]),
    )
  const hoje = { mes: 12, ano: 2026 }
  const ler = (campos) =>
    lerEntrada({
      salario: '3.000,00',
      vinculo: 'clt',
      saldo: '10.000,00',
      mesAniversario: '12',
      anos: '1',
      optante: false,
      tr: '0',
      distribuicao: '',
      ...campos,
    })

  it('lê outras contas e distribuição vazias como zero', () => {
    const entrada = ler()
    expect(entrada).toMatchObject({
      saldoOutras: 0,
      baseRescisoria: null,
      distribuicao: 0,
      tr: 0,
    })
    expect(validarEntradaFGTS(entrada)).toBeNull()
  })

  it('recusa horizonte fora de 1 a 30 e distribuição acima de 20%', () => {
    expect(validarEntradaFGTS(ler({ anos: '0' })).campo).toBe('anos')
    expect(validarEntradaFGTS(ler({ anos: '2,5' })).campo).toBe('anos')
    expect(validarEntradaFGTS(ler({ distribuicao: '25' })).campo).toBe(
      'distribuicao',
    )
  })

  it('quem adere no mês do aniversário saca agora', () => {
    const entrada = ler()
    const textos = normalizar(
      textosDoResultado(simularFGTS(entrada, hoje), entrada, hoje),
    )
    expect(textos.saque).toMatch(
      /^Aderindo agora, saque-aniversário de dezembro de 2026: R\$ 2\.650,00 \(20% do saldo \+ R\$ 650,00\)/,
    )
    expect(textos.carencia).toMatch(/^Quem adere/)
  })

  it('optante no mês do aniversário: o próximo saque é no ano seguinte', () => {
    const entrada = ler({ optante: true })
    const textos = normalizar(
      textosDoResultado(simularFGTS(entrada, hoje), entrada, hoje),
    )
    expect(textos.saque).toMatch(
      /^Próximo saque-aniversário, em dezembro de 2027/,
    )
    expect(textos.carencia).toMatch(/^Se pedir hoje a volta .* 01\/01\/2029/)
  })

  it('compara o dinheiro na mão nas duas formas de saque', () => {
    const entrada = ler()
    const comparacao = simularFGTS(entrada, hoje)
    const { final } = comparacao
    const naMao = final.sacadoAntes + final.aniversario.sacavel
    const textos = textosDoResultado(comparacao, entrada, hoje)
    expect(textos.resumo).toContain(formatCurrency(final.rescisao.sacavel))
    expect(textos.resumo).toContain(formatCurrency(naMao))
    expect(textos.resumo).toContain(
      `${formatCurrency(final.rescisao.sacavel - naMao)} a menos`,
    )
  })
})
