/**
 * @jest-environment node
 *
 * Cálculo de férias. Os valores esperados foram calculados à mão com as
 * tabelas de 2026 (js/folha.js); a conta de cada caso está no comentário.
 *
 * Valor do dia = (salário + média de variáveis) / 30.
 * INSS sobre férias + 1/3; IRRF sobre férias + 1/3 + 1/3 do abono (SC Cosit
 * 209/2021). Os dois em separado do salário do mês.
 */
const {
  maxSoldDays,
  calculateVacation,
  validateVacationInput,
  summarizeVacation,
} = require('./ferias.js')
const { diasDeFeriasPorFaltas } = require('../js/folha.js')

const normalize = (text) => text.replace(/ /g, ' ')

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
  ])('%i faltas dão %i dias', (absences, days) => {
    expect(diasDeFeriasPorFaltas(absences)).toBe(days)
  })

  it('trata entrada vazia ou negativa como zero faltas', () => {
    expect(diasDeFeriasPorFaltas(undefined)).toBe(30)
    expect(diasDeFeriasPorFaltas(-3)).toBe(30)
  })
})

describe('maxSoldDays (CLT, art. 143)', () => {
  it('limita o abono a 1/3 dos dias de direito', () => {
    expect(maxSoldDays(30)).toBe(10)
    expect(maxSoldDays(24)).toBe(8)
    expect(maxSoldDays(18)).toBe(6)
    expect(maxSoldDays(12)).toBe(4)
  })
})

describe('calculateVacation', () => {
  it('férias de 30 dias com salário de R$ 3.000,00', () => {
    // Férias 3.000,00 + 1/3 1.000,00 = 4.000,00 tributáveis.
    // INSS: 1.621,00 × 7,5% (121,58) + 1.281,84 × 9% (115,37)
    //       + 1.097,15 × 12% (131,66) = 368,60.
    // IRRF: simplificado (607,20) > INSS → base 3.392,80; tabela 114,76;
    //       o redutor zera (férias + 1/3 até 5.000,00).
    // Líquido: 4.000,00 − 368,60 = 3.631,40.
    const r = calculateVacation({ salary: 3000 })

    expect(r.vacationDays).toBe(30)
    expect(r.vacationPay).toBeCloseTo(3000, 2)
    expect(r.vacationThird).toBeCloseTo(1000, 2)
    expect(r.taxable).toBeCloseTo(4000, 2)
    expect(r.allowance).toBe(0)
    expect(r.inss.value).toBeCloseTo(368.6, 2)
    expect(r.irrf.value).toBe(0)
    expect(r.irrf.exemptByReduction).toBe(true)
    expect(r.net).toBeCloseTo(3631.4, 2)
  })

  it('férias com abono de 10 dias', () => {
    // 20 dias de descanso: 2.000,00 + 1/3 666,67 = 2.666,67 tributáveis.
    // Abono: 10 × 100,00 = 1.000,00 + 1/3 333,33, sem INSS e IRRF.
    // INSS: 121,58 + 1.045,66 × 9% (94,11) = 215,68. IRRF: base
    //       2.666,67 − 607,20 = 2.059,47, isenta.
    // Líquido: 2.666,67 + 1.333,33 − 215,68 = 3.784,32.
    const r = calculateVacation({ salary: 3000, soldDays: 10 })

    expect(r.vacationDays).toBe(20)
    expect(r.soldDays).toBe(10)
    expect(r.taxable).toBeCloseTo(2666.67, 2)
    expect(r.allowance).toBeCloseTo(1000, 2)
    expect(r.allowanceThird).toBeCloseTo(333.33, 2)
    expect(r.inss.value).toBeCloseTo(215.68, 2)
    expect(r.irrf.value).toBe(0)
    expect(r.totalGross).toBeCloseTo(4000, 2)
    expect(r.net).toBeCloseTo(3784.32, 2)
  })

  it('tributa no IRRF o 1/3 sobre o abono (SC Cosit 209/2021)', () => {
    // Salário 6.000,00, 10 dias vendidos, sem dependentes.
    // Férias: 20 dias = 4.000,00 + 1/3 1.333,33 = 5.333,33 (INSS e IRRF).
    // Abono: 10 dias = 2.000,00 (isento) + 1/3 666,67 (só IRRF).
    // INSS sobre 5.333,33 = 548,18.
    // IRRF sobre 6.000,00: base 6.000,00 − 607,20 (simplificado) = 5.392,80
    //   × 27,5% − 908,73 = 574,29; redutor 179,75 → 394,54.
    // Líquido: 8.000,00 − 548,18 − 394,54 = 7.057,28.
    // Antes, com o 1/3 do abono isento: IRRF 122,44 e líquido 7.329,38.
    const r = calculateVacation({ salary: 6000, soldDays: 10 })

    expect(r.taxable).toBeCloseTo(5333.33, 2)
    expect(r.allowance).toBeCloseTo(2000, 2)
    expect(r.allowanceThird).toBeCloseTo(666.67, 2)
    expect(r.irrfTaxable).toBeCloseTo(6000, 2)
    expect(r.inss.value).toBeCloseTo(548.18, 2)
    expect(r.irrf.base).toBeCloseTo(5392.8, 2)
    expect(r.irrf.value).toBeCloseTo(394.54, 2)
    expect(r.net).toBeCloseTo(7057.28, 2)

    // O abono em si não entra em nenhuma base.
    expect(r.irrfTaxable).toBeCloseTo(r.taxable + r.allowanceThird, 6)
    const summary = summarizeVacation(r)
    expect(summary.irrfEffectiveRate).toBeCloseTo((394.54 / 6000) * 100, 4)
  })

  it('férias com dois dependentes', () => {
    // Salário 8.000,00: férias + 1/3 = 10.666,67. INSS no teto: 988,09.
    // IRRF: deduções legais 988,09 + 2 × 189,59 = 1.367,27 > simplificado;
    //       base 9.299,40 × 27,5% − 908,73 = 1.648,605 → 1.648,61.
    // Sem dependentes: base 9.678,58 → 1.752,88 (104,27 a mais).
    // Líquido: 10.666,67 − 988,09 − 1.648,61 = 8.029,97.
    const withDependents = calculateVacation({ salary: 8000, dependents: 2 })
    const without = calculateVacation({ salary: 8000 })

    expect(withDependents.inss.value).toBeCloseTo(988.09, 2)
    expect(withDependents.irrf.base).toBeCloseTo(9299.4, 2)
    expect(withDependents.irrf.value).toBeCloseTo(1648.61, 2)
    expect(withDependents.net).toBeCloseTo(8029.97, 2)
    expect(without.irrf.value).toBeCloseTo(1752.88, 2)
    expect(without.irrf.value - withDependents.irrf.value).toBeCloseTo(
      2 * 189.59 * 0.275,
      2,
    )
  })

  it('salário acima do teto do INSS', () => {
    // Salário 9.000,00: férias + 1/3 = 12.000,00. INSS limitado a 988,09.
    // IRRF: base 12.000,00 − 988,09 = 11.011,91 × 27,5% − 908,73
    //       = 2.119,54525 → 2.119,55.
    // Líquido: 12.000,00 − 988,09 − 2.119,55 = 8.892,36.
    const r = calculateVacation({ salary: 9000 })

    expect(r.inss.atCeiling).toBe(true)
    expect(r.inss.value).toBeCloseTo(988.09, 2)
    expect(r.irrf.value).toBeCloseTo(2119.55, 2)
    expect(r.net).toBeCloseTo(8892.36, 2)
  })

  it('soma o adiantamento do 13º sem descontos', () => {
    // Mesmo caso de R$ 3.000,00 + metade do salário (1.500,00).
    const r = calculateVacation({ salary: 3000, advance13: true })

    expect(r.advance13).toBeCloseTo(1500, 2)
    expect(r.inss.value).toBeCloseTo(368.6, 2)
    expect(r.net).toBeCloseTo(5131.4, 2)
  })

  it('inclui a média de variáveis na remuneração', () => {
    // 3.000,00 + 600,00 de média: férias 3.600,00 + 1/3 1.200,00 = 4.800,00.
    // INSS: 121,58 + 115,37 + 174,17 + 445,72 × 14% (62,40) = 473,51.
    // IRRF: base 4.192,80 → tabela 267,89, zerada pelo redutor.
    const r = calculateVacation({ salary: 3000, variables: 600 })

    expect(r.remuneration).toBe(3600)
    expect(r.taxable).toBeCloseTo(4800, 2)
    expect(r.inss.value).toBeCloseTo(473.51, 2)
    expect(r.irrf.value).toBe(0)
    expect(r.net).toBeCloseTo(4326.49, 2)
  })

  it('reduz os dias pelas faltas e limita o abono a 1/3 deles', () => {
    // 10 faltas: 24 dias de direito, no máximo 8 vendidos; pedidos 10.
    // Descanso 16 dias: 1.600,00 + 533,33. Abono 800,00 + 266,67.
    const r = calculateVacation({ salary: 3000, absences: 10, soldDays: 10 })

    expect(r.entitledDays).toBe(24)
    expect(r.soldDays).toBe(8)
    expect(r.soldDaysCapped).toBe(true)
    expect(r.vacationDays).toBe(16)
    expect(r.vacationPay).toBeCloseTo(1600, 2)
    expect(r.allowance).toBeCloseTo(800, 2)
    expect(r.net).toBeCloseTo(3032.32, 2)
  })
})

describe('validateVacationInput', () => {
  it('exige salário e direito a férias', () => {
    expect(validateVacationInput({ salary: 0 })).toMatch(/salário/)
    expect(validateVacationInput({ salary: 3000, absences: 33 })).toMatch(
      /art\. 130/,
    )
    expect(validateVacationInput({ salary: 3000, absences: 5 })).toBe('')
  })
})

describe('summarizeVacation', () => {
  it('explica dias, faltas e descontos', () => {
    const plain = summarizeVacation(calculateVacation({ salary: 3000 }))
    expect(plain.daysLabel).toBe('30 dias')
    expect(plain.entitledNote).toBe('30 dias de direito')
    expect(plain.inssNote).toBe('progressivo, faixa de 12%')
    expect(plain.irrfNote).toBe('isento pelo redutor da Lei 15.270/2025')
    // INSS 368,60 sobre 4.000,00
    expect(plain.inssEffectiveRate).toBeCloseTo(9.215, 3)

    const absent = summarizeVacation(
      calculateVacation({ salary: 9000, absences: 6 }),
    )
    expect(absent.entitledNote).toBe('24 dias de direito por 6 faltas')
    expect(normalize(absent.inssNote)).toBe('limitado ao teto de R$ 988,09')
  })
})
