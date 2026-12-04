/**
 * @jest-environment node
 *
 * Módulo de folha (js/folha.js). Os valores esperados foram calculados à mão
 * com as tabelas de 2026; a conta de cada caso está no comentário.
 */
const folha = require('./folha.js')

const {
  inssTable,
  inssCeiling,
  irrfTable,
  dependentDeduction,
  simplifiedDiscount,
  calculateINSS,
  calculateIRRF,
  calculateIRRFBase,
  calculateWithholding,
  describeINSS,
  describeIRRF,
  buildTaxTables,
  renderTaxTables,
  formatDeduction,
} = folha

const normalize = (text) => text.replace(/ /g, ' ')

describe('tabelas de 2026', () => {
  it('fixa o teto do INSS em R$ 8.475,55 e a contribuição máxima', () => {
    // 1.621,00 × 7,5% + 1.281,84 × 9% + 1.451,43 × 12% + 4.121,28 × 14%
    expect(inssTable.at(-1).max).toBe(8475.55)
    expect(inssCeiling).toBeCloseTo(988.09, 2)
  })

  it('fixa as deduções do IRRF publicadas pela Receita', () => {
    expect(dependentDeduction).toBe(189.59)
    expect(simplifiedDiscount).toBe(607.2)
    expect(irrfTable[0].max).toBe(2428.8)
    expect(irrfTable.at(-1)).toMatchObject({ rate: 0.275, deduction: 908.73 })
  })
})

describe('calculateINSS', () => {
  it('soma cada faixa dentro do seu intervalo', () => {
    // 121,575 + 1.281,84 × 9% (115,3656) + 1.097,15 × 12% (131,658)
    expect(calculateINSS(4000).value).toBeCloseTo(368.6, 2)
  })

  it('para no teto acima de R$ 8.475,55', () => {
    expect(calculateINSS(12000).value).toBeCloseTo(inssCeiling, 6)
  })
})

describe('calculateIRRF', () => {
  it('zera o imposto até R$ 5.000,00 pelo redutor', () => {
    // Base 4.392,80: tabela dá 312,89; o redutor zera.
    expect(calculateIRRF(4392.8, 5000)).toBe(0)
  })

  it('não reduz acima de R$ 7.350,00', () => {
    // 7.000 × 27,5% − 908,73 = 1.016,27
    expect(calculateIRRF(7000, 7607.2)).toBeCloseTo(1016.27, 2)
  })
})

describe('calculateIRRFBase', () => {
  it('usa o desconto simplificado quando ele é maior que as deduções', () => {
    expect(calculateIRRFBase(3000, 248.6, 0, 0)).toBeCloseTo(2392.8, 2)
  })

  it('usa INSS e dependentes quando somam mais que o simplificado', () => {
    // 10.000 − (988,09 + 2 × 189,59)
    expect(calculateIRRFBase(10000, 988.09, 2, 0)).toBeCloseTo(8632.73, 2)
  })
})

describe('calculateWithholding', () => {
  it('calcula INSS e IRRF de R$ 4.000,00 sem dependentes', () => {
    // INSS 368,60; simplificado (607,20) > INSS: base 3.392,80;
    // tabela 114,76, zerada pelo redutor (rendimento até 5.000).
    const result = calculateWithholding(4000)

    expect(result.inss.value).toBeCloseTo(368.6, 2)
    expect(result.irrf.base).toBeCloseTo(3392.8, 2)
    expect(result.irrf.usedSimplifiedDiscount).toBe(true)
    expect(result.irrf.value).toBe(0)
    expect(result.irrf.exemptByReduction).toBe(true)
  })

  it('aplica o redutor na faixa de transição', () => {
    // INSS(6.000) = 121,575 + 115,3656 + 174,1716 + 1.645,72 × 14% = 641,51
    // base 5.358,49; tabela 5.358,49 × 27,5% − 908,73 = 564,85
    // redutor 978,62 − 0,133145 × 6.000 = 179,75 → IRRF 385,10
    const result = calculateWithholding(6000)

    expect(result.inss.value).toBeCloseTo(641.51, 2)
    expect(result.irrf.value).toBeCloseTo(385.1, 2)
    expect(result.irrf.rate).toBe(0.275)
  })

  it('deduz os dependentes e limita o INSS ao teto', () => {
    // INSS 988,09 (teto); base 12.000 − 988,09 − 2 × 189,59 = 10.632,73
    // IRRF 10.632,73 × 27,5% − 908,73 = 2.015,27
    const result = calculateWithholding(12000, 2)

    expect(result.inss.atCeiling).toBe(true)
    expect(result.irrf.usedSimplifiedDiscount).toBe(false)
    expect(result.irrf.base).toBeCloseTo(10632.73, 2)
    expect(result.irrf.value).toBeCloseTo(2015.27, 2)
  })

  it('não deixa a base do IRRF negativa', () => {
    expect(calculateWithholding(300).irrf.base).toBe(0)
  })
})

describe('describeINSS e describeIRRF', () => {
  it('explica a faixa, o teto e as isenções', () => {
    expect(describeINSS(calculateWithholding(4000).inss)).toBe(
      'progressivo, faixa de 12%',
    )
    expect(normalize(describeINSS(calculateWithholding(12000).inss))).toBe(
      'limitado ao teto de R$ 988,09',
    )
    expect(describeIRRF(calculateWithholding(4000).irrf)).toBe(
      'isento pelo redutor da Lei 15.270/2025',
    )
    expect(describeIRRF(calculateWithholding(2000).irrf)).toBe(
      'isento pela tabela progressiva',
    )
    expect(describeIRRF(calculateWithholding(12000).irrf)).toBe(
      'faixa de 27,5%',
    )
  })
})

describe('buildTaxTables', () => {
  it('troca só a nota pedida e mantém as outras', () => {
    const standard = buildTaxTables()
    const custom = buildTaxTables({ reduction: 'Nota do 13º.' })

    expect(custom.reduction.note).toBe('Nota do 13º.')
    expect(custom.irrf.note).toBe(standard.irrf.note)
    expect(custom.inss.rows).toEqual(standard.inss.rows)
  })
})

describe('renderTaxTables', () => {
  it('ignora tabelas ausentes na página', () => {
    const doc = { getElementById: () => null }
    expect(() => renderTaxTables(doc)).not.toThrow()
  })
})

describe('formatDeduction', () => {
  it('prefixa o desconto com o sinal de menos', () => {
    expect(normalize(formatDeduction(10))).toBe('− R$ 10,00')
    expect(normalize(formatDeduction(0))).toBe('R$ 0,00')
  })
})

describe('buildTaxTables reductionIncome', () => {
  it('troca o rendimento da fórmula do redutor', () => {
    const [, formula] = buildTaxTables({ reductionIncome: 'valor do 13º' })
      .reduction.rows[1]
    expect(formula).toMatch(/× valor do 13º$/)
    expect(buildTaxTables().reduction.rows[1][1]).toMatch(/× salário bruto$/)
  })
})
