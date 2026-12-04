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
  roundToCents,
  calculateINSS,
  getINSSRate,
  calculateProgressiveIRRF,
  getIRRFRate,
  calculateIRRF,
  calculateIRRFBase,
  calculateWithholding,
  describeINSS,
  describeIRRF,
  buildTaxTables,
  renderTaxTables,
  formatDeduction,
  diasDeFeriasPorFaltas,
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

describe('fronteiras das faixas com fração de centavo', () => {
  // As bases vão a centavos antes do enquadramento. Uma base entre o fim de
  // uma faixa e o começo da próxima (ex.: 4.664,6808) não pode cair fora de
  // todas as faixas e zerar o imposto.
  const fractions = [0.001, 0.004, 0.0049, 0.005, 0.006, 0.0099]

  it('arredonda a centavos, meio centavo para cima', () => {
    expect(roundToCents(4664.680833)).toBe(4664.68)
    expect(roundToCents(4664.685)).toBe(4664.69)
    expect(roundToCents(1648.605)).toBe(1648.61)
    expect(roundToCents(2119.54525)).toBe(2119.55)
  })

  it.each(irrfTable.slice(0, -1).map((bracket, i) => [bracket.max, i]))(
    'IRRF: base logo acima de %p cai na faixa certa',
    (max, index) => {
      fractions.forEach((fraction) => {
        const base = max + fraction
        const rounded = roundToCents(base)
        const expected =
          fraction < 0.005 ? irrfTable[index] : irrfTable[index + 1]
        const tax = calculateProgressiveIRRF(base)

        expect(tax).toBeCloseTo(
          Math.max(0, rounded * expected.rate - expected.deduction),
          6,
        )
        // Acima de R$ 7.350,00 o redutor não atua: a alíquota é a da faixa.
        if (expected.rate > 0) {
          expect(tax).toBeGreaterThan(0)
          expect(getIRRFRate(base, 10000)).toBe(expected.rate)
        }
      })
    },
  )

  it.each(inssTable.map((bracket, i) => [bracket.max, i]))(
    'INSS: salário logo acima de %p cai na faixa certa, sem salto',
    (max, index) => {
      fractions.forEach((fraction) => {
        const salary = max + fraction
        const rounded = roundToCents(salary)
        const next = inssTable[index + 1]
        const expectedRate =
          fraction < 0.005 || !next ? inssTable[index].rate : next.rate

        expect(getINSSRate(salary)).toBe(expectedRate)
        expect(calculateINSS(salary).value).toBeCloseTo(
          calculateINSS(rounded).value,
          6,
        )
      })
    },
  )

  it('a contribuição cresce sem salto entre as faixas do INSS', () => {
    inssTable.slice(0, -1).forEach((bracket, index) => {
      const atMax = calculateINSS(bracket.max).value
      const nextCents = calculateINSS(bracket.max + 0.02).value
      // Um centavo da faixa seguinte, no máximo dois: nada some nem salta.
      expect(nextCents - atMax).toBeGreaterThan(0)
      expect(nextCents - atMax).toBeLessThanOrEqual(
        0.02 * inssTable[index + 1].rate + 1e-9,
      )
    })
  })

  it('cobra IRRF de base 4.664,680833 pela faixa de 22,5%', () => {
    // 4.664,680833 → 4.664,68 × 22,5% − 675,49 = 374,063
    expect(calculateProgressiveIRRF(4664.680833)).toBeCloseTo(374.063, 6)
    expect(calculateIRRF(4664.680833, 10000)).toBeCloseTo(374.063, 6)
  })
})

describe('calculateWithholding com rendimento do IRRF diferente do INSS', () => {
  it('cobra INSS de um rendimento e IRRF de outro maior', () => {
    // Férias de 20 dias de R$ 6.000,00 com 10 dias vendidos:
    // INSS sobre 5.333,33: 121,575 + 115,3656 + 174,1716 + 979,06 × 14%
    //   (137,0684) = 548,18.
    // IRRF sobre 5.333,33 + 666,67 = 6.000,00: simplificado 607,20 > INSS;
    //   base 5.392,80 × 27,5% − 908,73 = 574,29; redutor 978,62 −
    //   0,133145 × 6.000 = 179,75 → 394,54.
    const r = calculateWithholding(16000 / 3, 0, { irrfIncome: 6000 })

    expect(r.inss.value).toBeCloseTo(548.18, 2)
    expect(r.irrf.income).toBe(6000)
    expect(r.irrf.base).toBeCloseTo(5392.8, 2)
    expect(r.irrf.usedSimplifiedDiscount).toBe(true)
    expect(r.irrf.value).toBeCloseTo(394.54, 2)
  })

  it('usa o mesmo rendimento quando irrfIncome não vem', () => {
    const a = calculateWithholding(6000, 1)
    const b = calculateWithholding(6000, 1, { irrfIncome: 6000 })
    expect(a).toEqual(b)
  })
})

describe('diasDeFeriasPorFaltas (CLT, art. 130)', () => {
  it.each([
    [0, 30],
    [5, 30],
    [6, 24],
    [14, 24],
    [15, 18],
    [23, 18],
    [24, 12],
    [32, 12],
    [33, 0],
  ])('%i faltas dão %i dias', (faltas, dias) => {
    expect(diasDeFeriasPorFaltas(faltas)).toBe(dias)
  })

  it.each([-1, -40, NaN, undefined, null, '', 'abc'])(
    'conta a entrada inválida %p como zero falta',
    (faltas) => {
      expect(diasDeFeriasPorFaltas(faltas)).toBe(30)
    },
  )

  it.each([
    [5.9, 30],
    [6.5, 24],
    [32.9, 12],
  ])('descarta a fração de %d faltas: %i dias', (faltas, dias) => {
    expect(diasDeFeriasPorFaltas(faltas)).toBe(dias)
  })
})

describe('brutoParaLiquido', () => {
  const { brutoParaLiquido, calculateNetSalary, MAX_TARGET_NET } = folha

  const semDescontos = {
    dependents: 0,
    healthPlan: 0,
    mealVoucher: 0,
    transportVoucher: 0,
    otherDeductions: 0,
  }
  const calcular = (bruto, opts = {}) =>
    calculateNetSalary({ ...semDescontos, ...opts, grossSalary: bruto })
  // Líquido como o modo direto mostra, em centavos
  const liquidoEmCentavos = (bruto, opts) =>
    Math.round(
      parseLocaleNumber(formatNumber(calcular(bruto, opts).netSalary, 2)) * 100,
    )
  const centavos = (valor) => Math.round(valor * 100)

  const brutos = [
    1000, 1007.8, 1412.37, 1621, 1621.01, 1850, 2200.55, 2428.8, 2902.84,
    2902.85, 3333.33, 3751.05, 4354.27, 4354.28, 4664.68, 4999.99, 5000,
    5000.01, 5000.02, 5500, 6100.1, 6789.01, 7349.99, 7350, 7350.01, 8000,
    8475.55, 8475.56, 9999.99, 12345.67, 15000, 18500.5, 22000, 27123.45, 30000,
  ]
  const cenarios = [
    {},
    { dependents: 1 },
    { dependents: 2 },
    { dependents: 3 },
    {
      dependents: 1,
      healthPlan: 320.5,
      mealVoucher: 80,
      transportVoucher: 250,
      otherDeductions: 100,
    },
  ]

  // O alvo é atingido no menor bruto: um centavo a menos fica abaixo dele
  function conferirMinimo(alvo, opts) {
    const r = brutoParaLiquido(alvo, opts)
    expect(centavos(r.liquido)).toBeGreaterThanOrEqual(centavos(alvo))
    expect(centavos(r.liquido) - centavos(alvo)).toBeLessThanOrEqual(1)
    expect(centavos(r.liquido)).toBe(liquidoEmCentavos(r.bruto, opts))
    expect(liquidoEmCentavos((centavos(r.bruto) - 1) / 100, opts)).toBeLessThan(
      centavos(alvo),
    )
    return r
  }

  it.each(cenarios)('faz ida e volta com %o', (opts) => {
    for (const bruto of brutos) {
      const alvo = liquidoEmCentavos(bruto, opts) / 100
      const r = conferirMinimo(alvo, opts)
      expect(r.bruto).toBeLessThanOrEqual(bruto)
    }
  })

  it('devolve o resultado completo do cálculo direto', () => {
    const r = brutoParaLiquido(6000, { dependents: 1 })
    expect(r).toEqual({
      ...calcular(r.bruto, { dependents: 1 }),
      bruto: r.bruto,
      liquido: 6000,
      liquidoDesejado: 6000,
    })
    expect(r.inss.value).toBeGreaterThan(0)
    expect(r.irrf.value).toBeGreaterThan(0)
  })

  it.each([5000, 7350, 8475.55])(
    'resolve a fronteira de bruto R$ %p',
    (bruto) => {
      for (const delta of [-1, 0, 1]) {
        const b = (centavos(bruto) + delta) / 100
        const alvo = liquidoEmCentavos(b) / 100
        expect(conferirMinimo(alvo).bruto).toBeLessThanOrEqual(b)
        conferirMinimo((centavos(alvo) + 1) / 100)
      }
    },
  )

  it('resolve líquidos em torno do redutor e do teto do INSS', () => {
    expect(brutoParaLiquido(4498.49).bruto).toBeLessThanOrEqual(5000)
    expect(brutoParaLiquido(5635.36).bruto).toBeCloseTo(7350, 1)
    const noTeto = brutoParaLiquido(10000)
    expect(noTeto.inss.value).toBeCloseTo(folha.inssCeiling, 8)
  })

  // A bisseção depende disto. Se uma tabela nova criar uma faixa em que o
  // líquido cai, este teste falha e a busca precisa tratar a queda.
  it.each([
    {},
    { dependents: 3 },
    { healthPlan: 900, dependents: 1 },
    { transportVoucher: 100000 },
  ])('o líquido nunca cai nas fronteiras, com %o', (opts) => {
    const fronteiras = [
      ...folha.inssTable.map((faixa) => faixa.max),
      ...folha.irrfTable.map((faixa) => faixa.max).filter(Number.isFinite),
      folha.REDUCTION_FULL_EXEMPTION_LIMIT,
      folha.REDUCTION_UPPER_LIMIT,
    ]
    // Faixas do IRRF são sobre a base; a janela larga cobre o bruto em que a
    // base cruza cada limite.
    const quedas = []
    const varrer = (inicio, fim) => {
      let anterior = -1
      for (let c = inicio; c <= fim; c++) {
        const liquido = calcular(c / 100, opts).netSalary
        if (liquido < anterior) quedas.push(c / 100)
        anterior = liquido
      }
    }
    for (const limite of fronteiras) {
      varrer(centavos(limite) - 200, centavos(limite) + 200)
    }
    // E o intervalo inteiro, de R$ 0,97 em R$ 0,97
    let anterior = -1
    for (let c = 1; c <= 4000000; c += 97) {
      const liquido = calcular(c / 100, opts).netSalary
      if (liquido < anterior) quedas.push(c / 100)
      anterior = liquido
    }
    expect(quedas).toEqual([])
  })

  it('arredonda fração de centavo do alvo para cima', () => {
    const r = brutoParaLiquido(3000.001)
    expect(r.liquidoDesejado).toBe(3000.01)
    expect(r.liquido).toBe(3000.01)
  })

  it('cobre descontos fixos que superam alvos pequenos', () => {
    const r = conferirMinimo(0.01, { healthPlan: 1500 })
    expect(r.bruto).toBeGreaterThan(1500)
    expect(r.deductionsExceedGross).toBe(false)
  })

  it('aceita o limite máximo', () => {
    expect(brutoParaLiquido(MAX_TARGET_NET).liquido).toBe(MAX_TARGET_NET)
  })

  it.each([
    0,
    -1,
    NaN,
    Infinity,
    MAX_TARGET_NET + 0.01,
    '3000',
    undefined,
    null,
  ])('recusa o líquido desejado %p', (alvo) => {
    expect(() => brutoParaLiquido(alvo)).toThrow(RangeError)
  })

  it.each([
    { dependents: -1 },
    { dependents: 1.5 },
    { healthPlan: -10 },
    { mealVoucher: NaN },
    { transportVoucher: Infinity },
    { otherDeductions: -0.01 },
  ])('recusa as opções %o', (opts) => {
    expect(() => brutoParaLiquido(3000, opts)).toThrow(RangeError)
  })
})

describe('brutoParaLiquido: limites da busca', () => {
  it('rejects a deduction above the limit instead of searching forever', () => {
    expect(() =>
      folha.brutoParaLiquido(3000, { otherDeductions: 100000000000000 }),
    ).toThrow(RangeError)
  })

  it('finds the gross for the largest accepted deductions', () => {
    const result = folha.brutoParaLiquido(1000, { otherDeductions: 100000000 })
    expect(result.liquido).toBeGreaterThanOrEqual(1000)
    expect(result.bruto).toBeLessThan(1000000000)
  })

  it('asks for at least one cent for a positive target below one cent', () => {
    const result = folha.brutoParaLiquido(1e-10)
    expect(result.liquidoDesejado).toBe(0.01)
    expect(result.liquido).toBeGreaterThanOrEqual(0.01)
    expect(result.bruto).toBeGreaterThan(0)
  })
})
