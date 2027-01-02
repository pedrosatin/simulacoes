/**
 * @jest-environment jsdom
 *
 * Comportamento da página de Quitar dívidas com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()
const rows = () => document.querySelectorAll('#debtList .debt')
const input = (row, field) =>
  rows()[row].querySelector(`[data-field="${field}"]`)
const removeButton = (row) => rows()[row].querySelector('.debt__remove')

function type(element, value) {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

function fillDebt(row, [name, balance, rate, minimum]) {
  type(input(row, 'name'), name)
  type(input(row, 'balance'), balance)
  type(input(row, 'rate'), rate)
  type(input(row, 'minimum'), minimum)
}

const submit = () =>
  byId('debtForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

function example(budget = '60000') {
  fillDebt(0, ['A', '100000', '10', '5000'])
  fillDebt(1, ['B', '50000', '2', '5000'])
  type(byId('budget'), budget)
  submit()
}

describe('Quitar dívidas UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    // Cada teste registra o seu DOMContentLoaded sobre o mesmo document: só o
    // listener recém-criado deve rodar.
    const add = jest.spyOn(document, 'addEventListener')
    jest.isolateModules(() => require('./quitar-dividas.js'))
    const [, start] = add.mock.calls.find(([e]) => e === 'DOMContentLoaded')
    add.mockRestore()
    document.removeEventListener('DOMContentLoaded', start)
    start()
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/dividas.js',
      '../js/webmcp.js',
      'quitar-dividas.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(
      path.join(__dirname, 'quitar-dividas.css'),
      'utf8',
    )
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('começa com duas linhas rotuladas', () => {
    expect(rows()).toHaveLength(2)
    for (const row of rows()) {
      for (const field of row.querySelectorAll('[data-field]')) {
        expect(field.labels).toHaveLength(1)
      }
    }
    expect(removeButton(1).getAttribute('aria-label')).toBe('Remover dívida 2')
  })

  it('adiciona uma linha e leva o foco a ela, até o limite de 10', () => {
    byId('addDebt').click()
    expect(rows()).toHaveLength(3)
    expect(document.activeElement).toBe(input(2, 'name'))

    for (let i = 0; i < 12; i += 1) byId('addDebt').click()
    expect(rows()).toHaveLength(10)
    expect(byId('addDebt').disabled).toBe(true)
    expect(text('debtLimit')).toBe('Limite de 10 dívidas.')
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('remove a linha, renumera, move o foco e mantém ao menos uma', () => {
    byId('addDebt').click()
    type(input(2, 'name'), 'Terceira')
    removeButton(1).click()

    expect(rows()).toHaveLength(2)
    expect(input(1, 'name').value).toBe('Terceira')
    expect(document.activeElement).toBe(input(1, 'name'))
    expect(rows()[1].querySelector('legend').textContent).toBe('Dívida 2')
    expect(removeButton(1).getAttribute('aria-label')).toBe('Remover dívida 2')

    removeButton(1).click()
    expect(rows()).toHaveLength(1)
    expect(document.activeElement).toBe(input(0, 'name'))
    expect(removeButton(0).disabled).toBe(true)
  })

  it('compara as estratégias e lista a ordem de quitação', () => {
    example()

    expect(byId('debtResults').style.display).toBe('block')
    expect(text('headline')).toBe('A avalanche economiza R$ 74,02 em juros')
    expect(text('avalancheMonths')).toBe('3 meses')
    expect(text('avalancheInterest')).toBe('R$ 188,08')
    expect(text('snowballInterest')).toBe('R$ 262,10')
    expect(text('snowballFirst')).toBe('mês 1')
    expect(byId('snowballOrder').firstElementChild.textContent).toMatch(/^B:/)
    expect(text('debtWarning')).toMatch(/menor que os juros do primeiro mês/)
    expect(byId('timelineBody').rows).toHaveLength(3)
  })

  it('troca a estratégia da tabela', () => {
    example()
    const neve = document.querySelector('[data-strategy="bola-de-neve"]')
    neve.click()
    expect(neve.getAttribute('aria-pressed')).toBe('true')
    expect(text('tableTitle')).toBe('Resumo por mês, bola de neve')
    expect(byId('timelineBody').rows[0].cells[4].textContent).toBe('B')
  })

  it('mostra erro quando o orçamento não cobre os mínimos', () => {
    example('9000')
    expect(text('debtError')).toMatch(/^O orçamento não cobre os mínimos/)
    expect(byId('debtResults').style.display).toBe('none')
    expect(byId('timelineSection').hidden).toBe(true)
    expect(document.activeElement).toBe(byId('budget'))
  })

  it.each(['balance', 'rate', 'minimum'])(
    'recusa valor negativo em %s sem a máscara apagar o sinal',
    (field) => {
      fillDebt(0, ['A', '100000', '10', '5000'])
      type(input(0, field), '-500')
      type(byId('budget'), '60000')
      submit()

      expect(input(0, field).value).toBe('-500')
      expect(text('debtError')).toMatch(/não pode(m)? ser negativos?/)
      expect(input(0, field).getAttribute('aria-invalid')).toBe('true')
      expect(byId('debtResults').style.display).toBe('none')
    },
  )

  it('recusa orçamento negativo', () => {
    example('-60000')
    expect(text('debtError')).toBe('O orçamento não pode ser negativo.')
  })

  it('mostra a dívida que nunca quita', () => {
    fillDebt(0, ['Cartão', '100000', '10', '5000'])
    type(byId('budget'), '5000')
    submit()
    expect(text('headline')).toBe(
      'Com este orçamento, as dívidas não são quitadas',
    )
    expect(text('avalancheMonths')).toBe('não quita')
    expect(text('avalancheOrder')).toBe('Cartão: não quita')
  })

  it('limpar volta a duas linhas vazias', () => {
    byId('addDebt').click()
    example()
    byId('debtForm').dispatchEvent(new Event('reset'))
    expect(rows()).toHaveLength(2)
    expect(input(0, 'balance').value).toBe('')
    expect(byId('debtResults').style.display).toBe('none')
  })

  it('mantém o comparativo em contêiner rolável com nomes longos e valores altos', () => {
    const table = byId('debtResults').querySelector(
      '.ledger-scroll > table.ledger.comparison',
    )
    expect(table).not.toBeNull()

    fillDebt(0, [
      'Refinanciamento-Consignado-INSS-BancoInt',
      '1250000000',
      '1,85',
      '35000000',
    ])
    fillDebt(1, [
      'FinanciamentoVeicularComGarantiaFiduciar',
      '89000000',
      '2,40',
      '6500000',
    ])
    type(byId('budget'), '150000000')
    submit()

    expect(byId('debtResults').style.display).toBe('block')
    expect(text('avalancheTotal')).toMatch(/^R\$ /)
    expect(text('timelineBody')).toContain(
      'FinanciamentoVeicularComGarantiaFiduciar',
    )
  })
})
