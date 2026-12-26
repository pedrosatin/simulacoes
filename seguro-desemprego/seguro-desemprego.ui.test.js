/**
 * @jest-environment jsdom
 *
 * Comportamento da página de Seguro-desemprego com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()
const shown = () => byId('sdResults').style.display === 'block'

function type(id, value) {
  byId(id).value = value
  byId(id).dispatchEvent(new Event('input', { bubbles: true }))
}

function choose(id, value) {
  byId(id).value = value
  byId(id).dispatchEvent(new Event('change', { bubbles: true }))
}

const click = (selector) => document.querySelector(selector).click()

const submit = () =>
  byId('sdForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

function example() {
  type('sdMeses18', '18')
  type('sdMeses36', '30')
  type('sdSalario1', '320000')
  type('sdSalario2', '300000')
  type('sdSalario3', '280000')
  submit()
}

describe('Seguro-desemprego UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    // Cada teste registra o seu DOMContentLoaded sobre o mesmo document: só o
    // listener recém-criado deve rodar.
    const add = jest.spyOn(document, 'addEventListener')
    jest.isolateModules(() => require('./seguro-desemprego.js'))
    const [, start] = add.mock.calls.find(([e]) => e === 'DOMContentLoaded')
    add.mockRestore()
    document.removeEventListener('DOMContentLoaded', start)
    start()
  })

  afterEach(() => jest.useRealTimers())

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/seguro-desemprego.js',
      '../js/webmcp.js',
      'seguro-desemprego.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'seguro-desemprego.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('tem canonical e JSON-LD válidos', () => {
    const url = 'https://pedrosatin.github.io/simulacoes/seguro-desemprego/'
    expect(HTML).toContain(`href="${url}"`)
    const json =
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(HTML)[1]
    expect(JSON.parse(json).url).toBe(url)
  })

  it('rotula todos os campos', () => {
    for (const field of document.querySelectorAll('input, select')) {
      expect(field.labels).toHaveLength(1)
    }
  })

  it('o texto da página acompanha a tabela vigente', () => {
    const { ano, vigencia, piso } = TABELA_SEGURO_DESEMPREGO
    expect(text('sdBrackets')).toContain('80% da média')
    expect(HTML).toContain(`Seguro-desemprego ${ano}`)
    expect(HTML).toContain(vigencia)
    expect(HTML).toContain(formatCurrency(piso).replace(/\s/, ' '))
  })

  it('preenche a tabela de faixas pelas constantes', () => {
    const rows = [...byId('sdBrackets').rows].map((row) =>
      row.textContent.replace(/\s+/g, ' '),
    )
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Até R$ 2.222,17')
    expect(rows[1]).toContain('De R$ 2.222,18 a R$ 3.703,99')
    expect(rows[1]).toContain('R$ 1.777,74')
    expect(rows[2]).toContain('R$ 2.518,65')
  })

  it('a tabela de parcelas bate com a regra', () => {
    const rows = [...byId('sdInstallments').rows]
    const cells = rows.map((row) =>
      [...row.cells].slice(2).map((c) => c.textContent.trim()),
    )
    expect(cells).toEqual([
      ['não há', '12 a 23 meses', '24 ou mais'],
      ['9 a 11 meses', '12 a 23 meses', '24 ou mais'],
      ['6 a 11 meses', '12 a 23 meses', '24 ou mais'],
    ])
    PARCELAS_SEGURO_DESEMPREGO.forEach((linhas, i) => {
      for (const { meses, parcelas } of linhas) {
        expect(cells[i][parcelas - 3]).toMatch(new RegExp(`^${meses} `))
      }
    })
  })

  it('mostra só a janela de carência da solicitação', () => {
    const visible = () =>
      ['sdMeses18Field', 'sdMeses12Field', 'sdMeses6Field'].filter(
        (id) => !byId(id).hidden,
      )
    expect(visible()).toEqual(['sdMeses18Field'])
    choose('sdSolicitacao', '2')
    expect(visible()).toEqual(['sdMeses12Field'])
    choose('sdSolicitacao', '3')
    expect(visible()).toEqual(['sdMeses6Field'])
  })

  it('calcula as parcelas pelos 3 salários', () => {
    example()
    expect(shown()).toBe(true)
    expect(text('sdTitle')).toBe('5 parcelas de')
    expect(text('sdFigure')).toBe('R$ 2.166,66')
    expect(text('sdMediaValor')).toBe('R$ 3.000,00')
    expect(text('sdFaixa')).toBe('2ª faixa')
    expect(text('sdValor')).toBe('R$ 2.166,66')
    expect(text('sdQuantidade')).toBe('5')
    expect(text('sdTotal')).toBe('R$ 10.833,30')
    expect(byId('sdChecklist').hidden).toBe(false)
    expect(text('sdChecklist')).toContain('7º ao 120º dia')
  })

  it.each([
    [2026, '1.621,00', '4.863,00'],
    [2027, '1.743,00', '5.229,00'],
  ])('aceita só a média e avisa o piso de %i', (ano, piso, total) => {
    jest.useFakeTimers().setSystemTime(new Date(ano, 0, 1))
    choose('sdSolicitacao', '2')
    type('sdMeses12', '9')
    type('sdMeses36', '9')
    click('[data-modo="media"]')
    expect(byId('sdSalariosFields').hidden).toBe(true)
    type('sdMedia', '180000')
    submit()
    expect(text('sdTitle')).toBe('3 parcelas de')
    jest.useRealTimers()
    expect(text('sdFigure')).toBe('R$ ' + piso)
    expect(text('sdFaixaNote')).toContain('vale o salário mínimo')
    expect(text('sdTotal')).toBe('R$ ' + total)
  })

  it.each([
    ['justa-causa', 'justa causa'],
    ['pedido-demissao', 'pede demissão'],
    ['acordo', '484-A'],
    ['pdv', 'voluntária'],
  ])('sem direito na saída "%s", sem pedir mais nada', (tipo, motivo) => {
    choose('sdTipo', tipo)
    submit()
    expect(shown()).toBe(true)
    expect(text('sdFigure')).toBe('Sem direito')
    expect(text('sdContext')).toContain(motivo)
    expect(byId('sdDetails').hidden).toBe(true)
    expect(byId('sdChecklist').hidden).toBe(true)
  })

  it('sem direito quando a carência não fecha', () => {
    type('sdMeses18', '11')
    submit()
    expect(text('sdFigure')).toBe('Sem direito')
    expect(text('sdContext')).toContain('Carência não cumprida')
  })

  it.each([
    ['sdSalario1', '-300000', 'não pode ser negativo'],
    ['sdSalario3', '−1', 'não pode ser negativo'],
    ['sdMeses18', '-12', 'de 0 a 18'],
    ['sdMeses18', '19', 'de 0 a 18'],
    ['sdMeses36', '-1', 'de 0 a 36'],
    ['sdMeses36', '15', 'pelo menos 18'],
    ['sdSalario2', '', 'Informe o penúltimo salário'],
  ])('recusa %s = "%s"', (id, value, message) => {
    example()
    type(id, value)
    submit()
    expect(shown()).toBe(false)
    expect(text('sdError')).toContain(message)
    expect(byId(id).getAttribute('aria-invalid')).toBe('true')
  })

  it('não apaga o sinal negativo com a máscara', () => {
    type('sdMedia', '-1500')
    expect(byId('sdMedia').value).toBe('-1500')
  })

  it('esconde o resultado quando a saída muda', () => {
    example()
    choose('sdTipo', 'acordo')
    expect(shown()).toBe(false)
  })

  it('"Limpar" volta ao estado inicial', () => {
    jest.useFakeTimers()
    choose('sdSolicitacao', '3')
    click('[data-modo="media"]')
    byId('sdForm').reset()
    jest.runAllTimers()
    expect(shown()).toBe(false)
    expect(byId('sdMeses18Field').hidden).toBe(false)
    expect(byId('sdSalariosFields').hidden).toBe(false)
  })
})
