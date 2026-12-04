/**
 * @jest-environment node
 *
 * Cálculo do 13º salário. Os valores esperados foram calculados à mão com as
 * tabelas de 2026 (js/folha.js); a conta de cada caso está no comentário.
 *
 * 13º = remuneração × avos / 12. 1ª parcela = metade, sem descontos.
 * 2ª parcela = 13º − 1ª parcela − INSS − IRRF, os dois sobre o 13º inteiro.
 */
const {
  monthsFromAdmission,
  calculateThirteenth,
  validateThirteenthInput,
  summarizeThirteenth,
} = require('./decimo-terceiro.js')

const normalize = (text) => text.replace(/ /g, ' ')

describe('monthsFromAdmission (Lei 4.090/1962, art. 1º, § 2º)', () => {
  it.each([
    ['2026-01-01', 12, 'admissão no 1º dia do ano'],
    ['2025-03-01', 12, 'admissão em ano anterior'],
    ['2026-06-16', 7, '15 dias em junho contam o mês'],
    ['2026-06-17', 6, '14 dias em junho não contam'],
    ['2026-02-14', 11, '15 dias em fevereiro de 28 contam'],
    ['2026-02-15', 10, '14 dias em fevereiro não contam'],
    ['2026-12-17', 1, '15 dias em dezembro contam'],
    ['2027-01-01', 0, 'admissão em ano posterior'],
    ['2026-02-30', 0, 'data inexistente'],
    ['', 0, 'campo vazio'],
  ])('%s dá %i avos (%s)', (admission, months) => {
    expect(monthsFromAdmission(admission)).toBe(months)
  })
})

describe('calculateThirteenth', () => {
  it('13º integral com salário de R$ 3.000,00', () => {
    // 13º = 3.000,00; 1ª parcela 1.500,00.
    // INSS: 121,58 + 115,37 + 97,15 × 12% (11,66) = 248,60.
    // IRRF: simplificado (607,20) > INSS → base 2.392,80, isenta.
    // 2ª parcela: 3.000,00 − 1.500,00 − 248,60 = 1.251,40.
    const r = calculateThirteenth({ salary: 3000, months: 12 })

    expect(r.gross).toBeCloseTo(3000, 2)
    expect(r.firstInstallment).toBeCloseTo(1500, 2)
    expect(r.inss.value).toBeCloseTo(248.6, 2)
    expect(r.irrf.value).toBe(0)
    expect(r.secondInstallment).toBeCloseTo(1251.4, 2)
    expect(r.net).toBeCloseTo(2751.4, 2)
  })

  it('13º proporcional de 7/12', () => {
    // 13º = 3.000,00 × 7 / 12 = 1.750,00; 1ª parcela 875,00.
    // INSS: 121,58 + 128,99 × 9% (11,61) = 133,18. IRRF: base 1.142,80.
    // 2ª parcela: 1.750,00 − 875,00 − 133,18 = 741,82.
    const r = calculateThirteenth({ salary: 3000, months: 7 })

    expect(r.gross).toBeCloseTo(1750, 2)
    expect(r.firstInstallment).toBeCloseTo(875, 2)
    expect(r.inss.value).toBeCloseTo(133.18, 2)
    expect(r.irrf.value).toBe(0)
    expect(r.secondInstallment).toBeCloseTo(741.82, 2)
  })

  it('1ª parcela sem descontos e 2ª com INSS e IRRF sobre o total', () => {
    // 13º de 6.000,00: 1ª parcela 3.000,00, sem descontos.
    // INSS: 121,58 + 115,37 + 174,17 + 1.645,72 × 14% (230,40) = 641,51.
    // IRRF: base 5.358,49 × 27,5% − 908,73 = 564,85; redutor
    //       978,62 − 0,133145 × 6.000 = 179,75 → 385,10.
    // 2ª parcela: 6.000,00 − 3.000,00 − 641,51 − 385,10 = 1.973,39.
    const r = calculateThirteenth({ salary: 6000, months: 12 })

    expect(r.firstInstallment).toBeCloseTo(3000, 2)
    expect(r.inss.value).toBeCloseTo(641.51, 2)
    expect(r.irrf.base).toBeCloseTo(5358.49, 2)
    expect(r.irrf.value).toBeCloseTo(385.1, 2)
    expect(r.secondInstallment).toBeCloseTo(1973.39, 2)
    expect(r.firstInstallment + r.secondInstallment).toBeCloseTo(r.net, 6)
  })

  it('aplica o redutor da Lei 15.270/2025 ao 13º até R$ 5.000,00', () => {
    // 13º de 5.000,00: INSS 501,51; base 4.498,49 × 22,5% − 675,49 = 336,67;
    // o redutor zera o imposto.
    const r = calculateThirteenth({ salary: 5000, months: 12 })

    expect(r.inss.value).toBeCloseTo(501.51, 2)
    expect(r.irrf.value).toBe(0)
    expect(r.irrf.exemptByReduction).toBe(true)
  })

  it('deduz dependentes da base do IRRF', () => {
    // 13º de 6.000,00 com 1 dependente: base 6.000 − 641,51 − 189,59 =
    // 5.168,90 × 27,5% − 908,73 = 512,72; − redutor 179,75 = 332,97.
    const r = calculateThirteenth({ salary: 6000, months: 12, dependents: 1 })

    expect(r.irrf.base).toBeCloseTo(5168.9, 2)
    expect(r.irrf.value).toBeCloseTo(332.97, 2)
    expect(r.secondInstallment).toBeCloseTo(2025.52, 2)
  })

  it('não zera o IRRF quando a base cai entre duas faixas', () => {
    // Salário 9.037,51, 7/12: 13º de 5.271,880833; 1ª parcela 2.635,94.
    // INSS: 121,575 + 115,3656 + 174,1716 + 917,61 × 14% (128,4654) = 539,58.
    // IRRF: base 5.271,88 − 607,20 (simplificado) = 4.664,68 (sem arredondar,
    //   4.664,6808, que ficava entre 4.664,68 e 4.664,69 e zerava o imposto)
    //   × 22,5% − 675,49 = 374,06; redutor 978,62 − 0,133145 × 5.271,88
    //   = 276,69 → 97,37.
    // 2ª parcela: 5.271,88 − 2.635,94 − 539,58 − 97,37 = 1.998,99.
    // Antes: IRRF 0 e 2ª parcela 2.096,36.
    const r = calculateThirteenth({ salary: 9037.51, months: 7 })

    expect(r.inss.value).toBeCloseTo(539.58, 2)
    expect(r.irrf.base).toBeCloseTo(4664.68, 2)
    expect(r.irrf.rate).toBe(0.225)
    expect(r.irrf.value).toBeCloseTo(97.37, 2)
    expect(r.secondInstallment).toBeCloseTo(1998.99, 2)
  })

  it('salário acima do teto do INSS', () => {
    // 13º de 12.000,00: INSS no teto, 988,09.
    // IRRF: base 11.011,91 × 27,5% − 908,73 = 2.119,54525 → 2.119,55
    //       em centavos (sem redutor).
    // 2ª parcela: 12.000,00 − 6.000,00 − 988,09 − 2.119,55 = 2.892,36.
    const r = calculateThirteenth({ salary: 12000, months: 12 })

    expect(r.inss.atCeiling).toBe(true)
    expect(r.inss.value).toBeCloseTo(988.09, 2)
    expect(r.irrf.value).toBeCloseTo(2119.55, 2)
    expect(r.secondInstallment).toBeCloseTo(2892.36, 2)
  })

  it('inclui a média de variáveis', () => {
    // (2.500,00 + 500,00) × 12 / 12 = 3.000,00: mesmo caso do integral.
    const r = calculateThirteenth({ salary: 2500, variables: 500, months: 12 })

    expect(r.gross).toBeCloseTo(3000, 2)
    expect(r.secondInstallment).toBeCloseTo(1251.4, 2)
  })

  it('limita os avos entre 0 e 12', () => {
    expect(calculateThirteenth({ salary: 1200, months: 15 }).gross).toBe(1200)
    expect(calculateThirteenth({ salary: 1200, months: -2 }).gross).toBe(0)
  })
})

describe('validateThirteenthInput', () => {
  it('exige salário e de 1 a 12 meses', () => {
    expect(validateThirteenthInput({ salary: 0, months: 12 })).toMatch(
      /salário/,
    )
    expect(validateThirteenthInput({ salary: 3000, months: 0 })).toMatch(
      /1 a 12/,
    )
    expect(validateThirteenthInput({ salary: 3000, months: 7 })).toBe('')
  })
})

describe('summarizeThirteenth', () => {
  it('explica os avos e os descontos', () => {
    const summary = summarizeThirteenth(
      calculateThirteenth({ salary: 12000, months: 12 }),
    )

    expect(summary.avosLabel).toBe('12/12 avos')
    expect(normalize(summary.inssNote)).toBe('limitado ao teto de R$ 988,09')
    expect(summary.irrfNote).toBe('faixa de 27,5%')
    expect(summary.irrfEffectiveRate).toBeCloseTo(17.66, 2)
  })
})
