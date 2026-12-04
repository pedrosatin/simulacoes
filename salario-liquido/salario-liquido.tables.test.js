/**
 * @jest-environment jsdom
 *
 * A seção "Tabelas usadas no cálculo" precisa mostrar exatamente as faixas
 * que o cálculo usa. Estes testes fixam o texto gerado e o amarram às
 * constantes.
 */

const fs = require('fs')
const path = require('path')
const salario = require('./salario-liquido')

const {
  inssTable,
  inssCeiling,
  irrfTable,
  REDUCTION_FULL_EXEMPTION_LIMIT,
  REDUCTION_UPPER_LIMIT,
  buildTaxTables,
  renderTaxTables,
  formatRate,
} = salario

// O Intl separa "R$" do número com espaço não-quebrável
const normalize = (text) => text.replace(/\u00a0/g, ' ')
const brl = (value) => normalize(formatCurrency(value))
const normalizeRows = (rows) => rows.map((cells) => cells.map(normalize))

describe('formatRate', () => {
  it('omite a casa decimal zerada', () => {
    expect(formatRate(0.09)).toBe('9%')
    expect(formatRate(0.075)).toBe('7,5%')
    expect(formatRate(0.275)).toBe('27,5%')
  })
})

describe('buildTaxTables', () => {
  const tables = buildTaxTables()
  const inss = normalizeRows(tables.inss.rows)
  const irrf = normalizeRows(tables.irrf.rows)
  const reduction = normalizeRows(tables.reduction.rows)

  it('lista as faixas de INSS 2026 em formato pt-BR', () => {
    expect(inss).toEqual([
      ['Até R$ 1.621,00', '7,5%'],
      ['De R$ 1.621,01 a R$ 2.902,84', '9%'],
      ['De R$ 2.902,85 a R$ 4.354,27', '12%'],
      ['De R$ 4.354,28 a R$ 8.475,55', '14%'],
      ['Acima de R$ 8.475,55', 'teto de R$ 988,09'],
    ])
  })

  it('lista as faixas de IRRF 2026 com a parcela a deduzir', () => {
    expect(irrf).toEqual([
      ['Até R$ 2.428,80', 'isento', '—'],
      ['De R$ 2.428,81 a R$ 2.826,65', '7,5%', 'R$ 182,16'],
      ['De R$ 2.826,66 a R$ 3.751,05', '15%', 'R$ 394,16'],
      ['De R$ 3.751,06 a R$ 4.664,68', '22,5%', 'R$ 675,49'],
      ['Acima de R$ 4.664,68', '27,5%', 'R$ 908,73'],
    ])
    expect(normalize(tables.irrf.note)).toBe(
      'Base de cálculo: salário bruto menos o maior valor entre as deduções legais (INSS, R$ 189,59 por dependente e plano de saúde) e o desconto simplificado de R$ 607,20.',
    )
  })

  it('descreve a redução da Lei 15.270/2025 como o cálculo a aplica', () => {
    expect(reduction).toEqual([
      ['Até R$ 5.000,00', 'IRRF zerado'],
      ['De R$ 5.000,01 a R$ 7.350,00', 'R$ 978,62 − 0,133145 × salário bruto'],
      ['Acima de R$ 7.350,00', 'sem redução'],
    ])
  })

  it('cita todos os limites das constantes do cálculo', () => {
    const allText = [...inss, ...irrf].flat().join('\n')
    inssTable.forEach((bracket) => {
      expect(allText).toContain(brl(bracket.max))
      if (bracket.min > 0) expect(allText).toContain(brl(bracket.min))
    })
    irrfTable.forEach((bracket) => {
      // A última faixa aparece como "Acima de <máximo da anterior>"
      if (bracket.max === Infinity) return
      if (bracket.min > 0) expect(allText).toContain(brl(bracket.min))
      expect(allText).toContain(brl(bracket.max))
      if (bracket.deduction > 0)
        expect(allText).toContain(brl(bracket.deduction))
    })
    expect(allText).toContain(brl(inssCeiling))
    expect(reduction.flat().join('\n')).toContain(brl(REDUCTION_UPPER_LIMIT))
  })
})

describe('index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')

  it('renderiza as tabelas de referência a partir das constantes', () => {
    document.body.innerHTML = html
    renderTaxTables(document)

    const rows = (id) =>
      Array.from(document.querySelectorAll(`#${id} tr.tax-bracket`), (tr) =>
        Array.from(tr.cells, (td) => td.textContent),
      )
    const tables = buildTaxTables()
    expect(rows('inssBrackets')).toEqual(tables.inss.rows)
    expect(rows('irrfBrackets')).toEqual(tables.irrf.rows)
    expect(rows('irrfReductionBrackets')).toEqual(tables.reduction.rows)
    expect(document.getElementById('irrfBracketsNote').textContent).toBe(
      tables.irrf.note,
    )
  })

  it('tem uma coluna de cabeçalho por célula das linhas geradas', () => {
    document.body.innerHTML = html
    const tables = buildTaxTables()
    const headers = (id) =>
      document.getElementById(id).closest('table').querySelectorAll('thead th')
        .length
    expect(headers('inssBrackets')).toBe(tables.inss.rows[0].length)
    expect(headers('irrfBrackets')).toBe(tables.irrf.rows[0].length)
    expect(headers('irrfReductionBrackets')).toBe(
      tables.reduction.rows[0].length,
    )
  })

  it('não menciona tabelas de 2025 nem faixas antigas', () => {
    const withoutLaw = html.replace(/15\.270\/2025/g, '')
    expect(withoutLaw).not.toMatch(/2025/)
    expect(html).not.toContain('2.259,20')
    expect(html).not.toContain('1.412,00')
    expect(html).not.toContain('7.786,02')
  })

  it('informa a isenção do IRRF com o limite usado no cálculo', () => {
    expect(html).toContain(`até ${brl(REDUCTION_FULL_EXEMPTION_LIMIT)}`)
  })

  it('não usa emoji', () => {
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u)
  })
})
