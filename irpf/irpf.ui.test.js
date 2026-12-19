/**
 * @jest-environment jsdom
 *
 * Comportamento da página de IRPF com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()

function fill(values) {
  Object.entries(values).forEach(([id, value]) => {
    byId(id).value = value
    byId(id).dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const submit = () =>
  byId('irForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

describe('IRPF UI', () => {
  beforeEach(() => {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./irpf.js')
    })
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/ui.js',
      '../js/folha.js',
      '../js/irpf.js',
      '../js/webmcp.js',
      'irpf.js',
    ])
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(path.join(__dirname, 'irpf.css'), 'utf8')
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('aponta a simplificada e a restituição de R$ 72.000,00', () => {
    // Mesmo caso de js/irpf.test.js: devido 3.387,01; IRRF 4.000.
    fill({
      irRendimentos: '7200000',
      irPrevidencia: '700000',
      irIrrf: '400000',
    })
    submit()

    expect(byId('irResults').style.display).toBe('block')
    expect(byId('irEmpty').hidden).toBe(true)
    expect(text('irTitle')).toBe('Simplificada: restituição de')
    expect(text('irFigure')).toBe('R$ 612,99')
    expect(text('irContext')).toBe(
      'Imposto devido de R$ 3.387,01, R$ 2.035,00 a menos que na completa.',
    )
    expect(byId('irSimplificadaTag').hidden).toBe(false)
    expect(byId('irCompletaTag').hidden).toBe(true)
    expect(text('irSRedutor')).toBe('−R$ 1.548,33')
    expect(text('irSDevido')).toBe('R$ 3.387,01')
    expect(text('irCDevido')).toBe('R$ 5.422,01')
    expect(text('irSSaldo')).toBe('+R$ 612,99')
    expect(text('irCSaldo')).toBe('−R$ 1.422,01')
  })

  it('aponta a completa e o imposto a pagar com instrução e PGBL limitados', () => {
    fill({
      irRendimentos: '8000000',
      irPrevidencia: '800000',
      irIrrf: '50000',
      irDependentes: '1',
      irMedicas: '1200000',
      irPgbl: '1200000',
      irInstrucao0: '500000',
    })
    fill({ irInstrucao1: '200000' })
    submit()

    expect(text('irTitle')).toBe('Completa: imposto a pagar de')
    expect(text('irFigure')).toBe('R$ 370,87')
    expect(byId('irCompletaTag').hidden).toBe(false)
    expect(text('irDeducoesTotal')).toBe('R$ 37.436,58')
    expect(text('irItemInstrucao')).toBe(
      'Instrução R$ 7.000,00 informados; limite por pessoa R$ 5.561,50',
    )
    expect(text('irItemPgbl')).toBe(
      'PGBL limite de 12% dos rendimentos R$ 9.600,00',
    )
    expect(text('irWarning')).toBe(
      'O PGBL passou de 12% dos rendimentos: entram R$ 9.600,00.',
    )
    expect(byId('irItemPensao').hidden).toBe(true)
  })

  it('cria um campo de instrução por dependente e mantém o digitado', () => {
    fill({ irDependentes: '2' })
    expect(byId('irInstrucao1')).not.toBeNull()
    expect(byId('irInstrucao2')).not.toBeNull()
    fill({ irInstrucao1: '12345' })
    expect(byId('irInstrucao1').value).toBe('123,45')

    fill({ irDependentes: '1' })
    expect(byId('irInstrucao2')).toBeNull()
    expect(byId('irInstrucao1').value).toBe('123,45')
  })

  it('restaura a instrução ao apagar e redigitar os dependentes', () => {
    fill({ irDependentes: '2' })
    fill({ irInstrucao1: '12345', irInstrucao2: '67890' })

    fill({ irDependentes: '' })
    expect(byId('irInstrucao1')).toBeNull()

    fill({ irDependentes: '3' })
    expect(byId('irInstrucao1').value).toBe('123,45')
    expect(byId('irInstrucao2').value).toBe('678,90')
    expect(byId('irInstrucao3').value).toBe('')
  })

  it('o reset remove os campos de instrução e esquece os valores', () => {
    jest.useFakeTimers()
    fill({ irDependentes: '2' })
    fill({ irInstrucao1: '12345' })

    byId('irForm').reset()
    jest.runAllTimers()
    jest.useRealTimers()
    expect(byId('irInstrucaoDependentes').children).toHaveLength(0)

    fill({ irDependentes: '1' })
    expect(byId('irInstrucao1').value).toBe('')
  })

  it('avisa sobre PGBL sem INSS e deduz o de aposentado ou pensionista', () => {
    fill({ irRendimentos: '8000000', irPgbl: '960000' })
    submit()
    expect(text('irWarning')).toMatch(
      /INSS ou a regime próprio, ou recebe aposentadoria ou pensão/,
    )
    expect(byId('irItemPgbl').hidden).toBe(true)

    byId('irAposentado').checked = true
    submit()
    expect(text('irWarning')).toBe('')
    expect(text('irItemPgbl')).toBe('PGBL R$ 9.600,00')
    expect(text('irDeducoesTotal')).toBe('R$ 9.600,00')
  })

  it('renda isenta: nada a pagar e os dois modelos empatam', () => {
    fill({ irRendimentos: '5000000', irPrevidencia: '500000' })
    submit()
    expect(text('irTitle')).toBe('Simplificada: nada a pagar nem a restituir')
    expect(text('irFigure')).toBe('R$ 0,00')
    expect(text('irContext')).toBe(
      'Os dois modelos dão o mesmo imposto devido, de R$ 0,00. A simplificada é mais fácil de preencher.',
    )
  })

  it('avisa sobre o imposto mínimo acima de R$ 600.000,00', () => {
    fill({ irRendimentos: '70000000' })
    submit()
    expect(text('irWarning')).toMatch(/imposto mínimo das altas rendas/)
  })

  it('recusa valor negativo antes da máscara', () => {
    fill({ irRendimentos: '-5000' })
    expect(byId('irRendimentos').value).toBe('-5000')
    submit()
    expect(byId('irError').hidden).toBe(false)
    expect(text('irError')).toBe(
      'Confira os rendimentos tributáveis do ano: o valor não pode ser negativo.',
    )
  })

  it('pede os rendimentos e barra valores absurdos', () => {
    submit()
    expect(text('irError')).toBe('Informe os rendimentos tributáveis do ano.')
    expect(byId('irRendimentos').getAttribute('aria-invalid')).toBe('true')

    fill({ irRendimentos: '99999999999999999999' })
    submit()
    expect(text('irError')).toBe(
      'Confira os rendimentos tributáveis do ano: o valor é alto demais.',
    )
    expect(byId('irResults').style.display).toBe('none')
  })

  it('não aceita imposto retido maior que os rendimentos', () => {
    fill({ irRendimentos: '1000000', irIrrf: '2000000' })
    submit()
    expect(text('irError')).toBe(
      'O imposto retido não pode passar dos rendimentos.',
    )
  })

  it('abre as deduções quando o erro está lá dentro', () => {
    fill({ irRendimentos: '5000000', irMedicas: '-1' })
    submit()
    expect(byId('irMedicas').closest('details').open).toBe(true)
  })

  it('preenche as tabelas a partir das constantes', () => {
    const rows = (id) =>
      [...byId(id).querySelectorAll('tr')].map((tr) =>
        [...tr.cells].map((td) => td.textContent.replace(/\s+/g, ' ')),
      )
    expect(rows('irBrackets')[1]).toEqual([
      'De R$ 29.145,61 a R$ 33.919,80',
      '7,5%',
      'R$ 2.185,92',
    ])
    expect(rows('irBrackets')[4][0]).toBe('Acima de R$ 55.976,16')
    expect(rows('irReduction')[1]).toEqual([
      'De R$ 60.000,01 a R$ 88.199,99',
      'R$ 8.429,73 − 0,095575 × rendimentos',
    ])
    expect(rows('irReduction')[2]).toEqual([
      'A partir de R$ 88.200,00',
      'sem redução',
    ])
    expect(rows('irLimits')[0][1]).toBe('20% dos rendimentos, até R$ 17.640,00')
  })
})
