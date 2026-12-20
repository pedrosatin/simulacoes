const {
  FinancialCalculator,
  CdiAPI,
  Utils,
  SimulationController,
  simularParcelamento,
  validarParcelamento,
  CONFIG,
  state,
  elements,
} = require('../a-vista-vs-parcelado.js')
const {
  valorAplicarHoje,
  valorPresenteLiquido,
  fluxosDoParcelamento,
  limparCacheBCB,
} = require('../../js/financeiro.js')
const { limparCacheFocus } = require('../../js/focus.js')
const { respostaFocus, json } = require('../../js/focus.fixture.js')
const { parseISODateLocal } = require('../../js/utils.js')

// Data fixa das aplicações: a parcela 5 vence em 151 dias, a 6 em 182 e a 12
// em 365
const COM_IR = { dataAplicacao: parseISODateLocal('2026-12-04') }

describe('Utils', () => {
  describe('parseCurrencyInput', () => {
    it('should correctly parse standard formatted strings', () => {
      expect(Utils.parseCurrencyInput('1234,56')).toBe(1234.56)
      expect(Utils.parseCurrencyInput('1.234,56')).toBe(1234.56)
      expect(Utils.parseCurrencyInput('1.234.567,89')).toBe(1234567.89)
    })

    it('should correctly parse strings with currency symbols and spaces', () => {
      expect(Utils.parseCurrencyInput('R$ 1.234,56')).toBe(1234.56)
      expect(Utils.parseCurrencyInput('R$1234,56')).toBe(1234.56)
      expect(Utils.parseCurrencyInput('  1234,56  ')).toBe(1234.56)
      expect(Utils.parseCurrencyInput('R$ 1.234.567,89')).toBe(1234567.89)
    })

    it('should correctly parse integer strings without decimals', () => {
      expect(Utils.parseCurrencyInput('1234')).toBe(1234)
      expect(Utils.parseCurrencyInput('R$ 1234')).toBe(1234)
      expect(Utils.parseCurrencyInput('1.234')).toBe(1234)
    })

    it('should handle zero values correctly', () => {
      expect(Utils.parseCurrencyInput('0')).toBe(0)
      expect(Utils.parseCurrencyInput('0,00')).toBe(0)
      expect(Utils.parseCurrencyInput('R$ 0,00')).toBe(0)
    })

    it('should return 0 for non-numeric string formats', () => {
      expect(Utils.parseCurrencyInput('abc')).toBe(0)
      expect(Utils.parseCurrencyInput('R$ abc')).toBe(0)
      expect(Utils.parseCurrencyInput('')).toBe(0)
      expect(Utils.parseCurrencyInput('   ')).toBe(0)
    })

    it('should pass finite numbers through and coerce anything else to 0', () => {
      expect(Utils.parseCurrencyInput(1234.56)).toBe(1234.56)
      expect(Utils.parseCurrencyInput(null)).toBe(0)
      expect(Utils.parseCurrencyInput(undefined)).toBe(0)
      expect(Utils.parseCurrencyInput({})).toBe(0)
      expect(Utils.parseCurrencyInput(NaN)).toBe(0)
      expect(Utils.parseCurrencyInput(Infinity)).toBe(0)
    })

    it('should correctly parse negative values', () => {
      expect(Utils.parseCurrencyInput('-1234,56')).toBe(-1234.56)
      expect(Utils.parseCurrencyInput('R$ -1.234,56')).toBe(-1234.56)
      expect(Utils.parseCurrencyInput('-0,50')).toBe(-0.5)
    })

    it('should strip multiple spaces and random spaces inside strings', () => {
      expect(Utils.parseCurrencyInput(' 1 2 3 , 4 5 ')).toBe(123.45)
      expect(Utils.parseCurrencyInput('R$   1.234  ,  56')).toBe(1234.56)
    })

    it('should handle small fractional values', () => {
      expect(Utils.parseCurrencyInput('0,0001')).toBe(0.0001)
      expect(Utils.parseCurrencyInput('R$ 0,0001')).toBe(0.0001)
    })

    it('should handle strings with multiple commas gracefully by dropping subsequent parts', () => {
      expect(Utils.parseCurrencyInput('1.234,56,78')).toBe(1234.56)
    })
  })

  describe('formatCurrencyInput', () => {
    it('should return empty string for falsy values', () => {
      expect(Utils.formatCurrencyInput('')).toBe('')
      expect(Utils.formatCurrencyInput(null)).toBe('')
      expect(Utils.formatCurrencyInput(undefined)).toBe('')
      expect(Utils.formatCurrencyInput(0)).toBe('')
    })

    it('should format numeric string values correctly', () => {
      const nbsp = ' '
      expect(Utils.formatCurrencyInput('1234')).toBe(`R$${nbsp}1.234,00`)
      expect(Utils.formatCurrencyInput('1234,56')).toBe(`R$${nbsp}1.234,56`)
      expect(Utils.formatCurrencyInput('0,00')).toBe(`R$${nbsp}0,00`)
      expect(Utils.formatCurrencyInput('0')).toBe(`R$${nbsp}0,00`)
    })

    it('should format number values correctly', () => {
      const nbsp = ' '
      expect(Utils.formatCurrencyInput(1234.56)).toBe(`R$${nbsp}1.234,56`)
      expect(Utils.formatCurrencyInput(1234)).toBe(`R$${nbsp}1.234,00`)
    })

    it('should handle non-numeric inputs gracefully', () => {
      const nbsp = ' '
      expect(Utils.formatCurrencyInput('abc')).toBe(`R$${nbsp}0,00`)

      const parseSpy = jest
        .spyOn(Utils, 'parseCurrencyInput')
        .mockReturnValue(NaN)
      try {
        expect(Utils.formatCurrencyInput('anything')).toBe('anything')
      } finally {
        parseSpy.mockRestore()
      }
    })
  })
})

describe('FinancialCalculator', () => {
  describe('annualToMonthlyRate', () => {
    const { annualToMonthlyRate } = FinancialCalculator

    it('should correctly convert 0% annual rate to 0% monthly rate', () => {
      expect(annualToMonthlyRate(0)).toBeCloseTo(0, 10)
    })

    it('should correctly convert 100% annual rate to ~5.946% monthly rate', () => {
      // (1 + 100/100)^(1/12) - 1 = 2^(1/12) - 1 ≈ 0.059463
      expect(annualToMonthlyRate(100)).toBeCloseTo(0.059463, 6)
    })

    it('should correctly convert a typical CDI rate (e.g. 10.47%) to a monthly rate', () => {
      // (1 + 10.47/100)^(1/12) - 1 ≈ 0.0083323...
      expect(annualToMonthlyRate(10.47)).toBeCloseTo(0.0083323, 6)
    })

    it('should correctly convert a negative annual rate', () => {
      // (1 + -10/100)^(1/12) - 1 = 0.9^(1/12) - 1 ≈ -0.0087416...
      expect(annualToMonthlyRate(-10)).toBeCloseTo(-0.0087416, 6)
    })
  })

  describe('generateRecommendation', () => {
    const { generateRecommendation } = FinancialCalculator

    it('should return correct recommendation when cash is better and savings > 10%', () => {
      const savings = 500
      const expectedText = `Comprar à vista é muito mais vantajoso! Você economizará ${Utils.formatCurrency(savings)} em relação a parcelar com o dinheiro aplicado durante 12 meses.`
      expect(generateRecommendation(true, savings, 11, 12)).toBe(expectedText)
    })

    it('should use the singular for a single installment', () => {
      expect(generateRecommendation(true, 500, 11, 1)).toContain(
        'durante 1 mês.',
      )
    })

    it('should return correct recommendation when cash is better and 5% < savings <= 10%', () => {
      const savings = 300
      const expectedText = `Comprar à vista é mais vantajoso. A economia de ${Utils.formatCurrency(savings)} supera o rendimento líquido da aplicação.`
      expect(generateRecommendation(true, savings, 8, 12)).toBe(expectedText)
    })

    it('should return correct recommendation when cash is better and savings <= 5%', () => {
      const savings = 100
      const expectedText = `Comprar à vista é ligeiramente melhor, mas a diferença é pequena (${Utils.formatCurrency(savings)}). Considere sua disponibilidade de caixa.`
      expect(generateRecommendation(true, savings, 4, 12)).toBe(expectedText)
    })

    it('should return correct recommendation when installment is better and savings > 10%', () => {
      const savings = 600
      const expectedText = `Parcelar é muito mais vantajoso! Você terá ${Utils.formatCurrency(savings)} a mais mantendo o dinheiro aplicado, já descontado o IR, ao invés de pagar à vista.`
      expect(generateRecommendation(false, savings, 12, 12)).toBe(expectedText)
    })

    it('should return correct recommendation when installment is better and 5% < savings <= 10%', () => {
      const savings = 350
      const expectedText = `Parcelar é mais vantajoso. Você ganha ${Utils.formatCurrency(savings)} a mais mantendo o dinheiro aplicado, já descontado o IR.`
      expect(generateRecommendation(false, savings, 7, 12)).toBe(expectedText)
    })

    it('should return correct recommendation when installment is better and savings <= 5%', () => {
      const savings = 150
      const expectedText = `Parcelar é ligeiramente melhor, mas a diferença é pequena (${Utils.formatCurrency(savings)}). Avalie sua preferência pessoal.`
      expect(generateRecommendation(false, savings, 2, 12)).toBe(expectedText)
    })
  })

  describe('calculateCompoundInterest', () => {
    it('should correctly calculate compound interest for basic values', () => {
      // principal: 1000, monthlyRate: 1% (0.01), months: 12
      // expected: 1000 * (1.01)^12 ≈ 1126.825
      const principal = 1000
      const monthlyRate = 0.01
      const months = 12
      // oxlint-disable-next-line no-loss-of-precision -- exact f64 expected value
      const expected = 1126.8250301319698

      const result = FinancialCalculator.calculateCompoundInterest(
        principal,
        monthlyRate,
        months,
      )
      expect(result).toBeCloseTo(expected, 5)
    })

    it('should return the principal if months is 0', () => {
      const principal = 500
      const monthlyRate = 0.05
      const months = 0

      const result = FinancialCalculator.calculateCompoundInterest(
        principal,
        monthlyRate,
        months,
      )
      expect(result).toBe(principal)
    })

    it('should return the principal if rate is 0', () => {
      const principal = 1500
      const monthlyRate = 0
      const months = 24

      const result = FinancialCalculator.calculateCompoundInterest(
        principal,
        monthlyRate,
        months,
      )
      expect(result).toBe(principal)
    })

    it('should return 0 if principal is 0', () => {
      const principal = 0
      const monthlyRate = 0.1
      const months = 5

      const result = FinancialCalculator.calculateCompoundInterest(
        principal,
        monthlyRate,
        months,
      )
      expect(result).toBe(0)
    })

    it('should handle fractional months properly', () => {
      // Though rare in typical usage, it's mathematically sound
      const principal = 1000
      const monthlyRate = 0.02
      const months = 6.5 // half a month

      const expected = 1000 * Math.pow(1.02, 6.5)
      const result = FinancialCalculator.calculateCompoundInterest(
        principal,
        monthlyRate,
        months,
      )
      expect(result).toBeCloseTo(expected, 5)
    })
  })

  describe('calculateCashCost', () => {
    it('should correctly calculate cash cost for typical values', () => {
      const cashValue = 1000
      const productValue = 1200
      const annualRate = 10.47
      const installments = 12

      const result = FinancialCalculator.calculateCashCost(
        cashValue,
        productValue,
        annualRate,
        installments,
      )

      const expectedMonthlyRate =
        FinancialCalculator.annualToMonthlyRate(annualRate)

      expect(result.cashPayment).toBe(1000)
      expect(result.effectiveCost).toBe(1000)
      expect(result.monthlyRate).toBe(expectedMonthlyRate)
    })

    it('should calculate correctly when the rate is 0%', () => {
      const cashValue = 500
      const productValue = 500
      const annualRate = 0
      const installments = 10

      const result = FinancialCalculator.calculateCashCost(
        cashValue,
        productValue,
        annualRate,
        installments,
      )

      const expectedMonthlyRate = FinancialCalculator.annualToMonthlyRate(0)

      expect(result.cashPayment).toBe(500)
      expect(result.effectiveCost).toBe(500)
      expect(result.monthlyRate).toBe(expectedMonthlyRate)
    })
  })

  describe('calculateInstallmentCost', () => {
    // Fluxo de 12 × R$ 100. Sem IR, o custo hoje é o desconto composto de
    // cada parcela (a regra antiga); com IR, cada parcela exige mais dinheiro
    // aplicado hoje, porque o imposto come parte do rendimento.
    it('should discount each installment net of the regressive income tax', () => {
      const annualRate = 10.47
      const result = FinancialCalculator.calculateInstallmentCost(
        1200,
        1000,
        annualRate,
        12,
        COM_IR,
      )

      expect(result.installmentValue).toBe(100)
      expect(result.totalCost).toBe(1200)

      const i = FinancialCalculator.annualToMonthlyRate(annualRate)
      let gross = 0
      let net = 0
      for (let k = 1; k <= 12; k++) {
        gross += 100 / Math.pow(1 + i, k)
        // 31..151 dias: 22,5%; 182..335 dias: 20%; 365 dias: 17,5%
        let ir = 0.175
        if (k <= 5) ir = 0.225
        else if (k <= 11) ir = 0.2
        net += 100 / (1 + (Math.pow(1 + i, k) - 1) * (1 - ir))
      }

      expect(result.effectiveCostGross).toBeCloseTo(gross, 8)
      expect(result.effectiveCost).toBeCloseTo(net, 8)
      expect(result.presentValueOfInstallments).toBeCloseTo(net, 8)
      expect(result.effectiveCost).toBeGreaterThan(result.effectiveCostGross)
      // Rendimento líquido = o que as parcelas pagam − o que foi aplicado
      expect(result.netReturn).toBeCloseTo(1200 - net, 8)
      expect(result.incomeTax).toBeGreaterThan(0)
    })

    it('should calculate correctly when the rate is 0%', () => {
      const result = FinancialCalculator.calculateInstallmentCost(
        1200,
        1000,
        0,
        12,
        COM_IR,
      )

      expect(result.installmentValue).toBe(100)
      expect(result.totalCost).toBe(1200)
      expect(result.effectiveCost).toBe(1200)
      expect(result.effectiveCostGross).toBe(1200)
      expect(result.netReturn).toBe(0)
    })

    it('should calculate correctly for a single installment', () => {
      const result = FinancialCalculator.calculateInstallmentCost(
        500,
        450,
        10.47,
        1,
        COM_IR,
      )

      expect(result.installmentValue).toBe(500)
      const i = FinancialCalculator.annualToMonthlyRate(10.47)
      // Paga no mês 1 (31 dias, IR de 22,5%)
      expect(result.effectiveCost).toBeCloseTo(500 / (1 + i * 0.775), 8)
      expect(result.effectiveCostGross).toBeCloseTo(500 / (1 + i), 8)
    })

    it('should match the gross discount when the investment is tax-exempt', () => {
      const result = FinancialCalculator.calculateInstallmentCost(
        1200,
        1000,
        10.47,
        12,
        { isento: true },
      )
      expect(result.effectiveCost).toBeCloseTo(result.effectiveCostGross, 10)
      expect(result.incomeTax).toBeCloseTo(0, 10)
    })

    it('should pay the first installment today when it is due at purchase', () => {
      const base = FinancialCalculator.calculateInstallmentCost(
        300,
        290,
        12,
        3,
        COM_IR,
      )
      const noAto = FinancialCalculator.calculateInstallmentCost(
        300,
        290,
        12,
        3,
        { noAto: true, ...COM_IR },
      )
      // No ato: 100 hoje + parcelas nos meses 1 e 2. Custa mais, porque a
      // parcela de hoje não rende nada.
      const i = FinancialCalculator.annualToMonthlyRate(12)
      expect(noAto.effectiveCost - base.effectiveCost).toBeCloseTo(
        100 - valorAplicarHoje(100, i, 3, COM_IR),
        10,
      )
    })
  })

  describe('cashback', () => {
    const annualRate = 10.47

    it('should subtract the instant cashback from the cash cost', () => {
      const result = FinancialCalculator.calculateCashCost(
        1000,
        1200,
        annualRate,
        12,
        { cashbackPercent: 1.5 },
      )

      expect(result.cashPayment).toBe(1000)
      expect(result.cashback).toBeCloseTo(15, 10)
      expect(result.effectiveCost).toBeCloseTo(985, 10)
    })

    it('should subtract the cashback on the full price from the installment cost', () => {
      const semCashback = FinancialCalculator.calculateInstallmentCost(
        1200,
        1000,
        annualRate,
        12,
        COM_IR,
      )
      const comCashback = FinancialCalculator.calculateInstallmentCost(
        1200,
        1000,
        annualRate,
        12,
        { ...COM_IR, cashbackPercent: 2 },
      )

      expect(semCashback.cashback).toBe(0)
      expect(comCashback.cashback).toBeCloseTo(24, 10)
      expect(comCashback.effectiveCost).toBeCloseTo(
        semCashback.effectiveCost - 24,
        10,
      )
      expect(comCashback.effectiveCostGross).toBeCloseTo(
        semCashback.effectiveCostGross - 24,
        10,
      )
      expect(comCashback.presentValueOfInstallments).toBeCloseTo(
        semCashback.presentValueOfInstallments,
        10,
      )
      expect(comCashback.netReturn).toBeCloseTo(semCashback.netReturn, 10)
    })

    it('should grow the cashback net of income tax by the term', () => {
      const i = FinancialCalculator.annualToMonthlyRate(annualRate)
      const rendimento = 100 * (Math.pow(1 + i, 12) - 1)

      expect(
        FinancialCalculator.cashbackGrowth(100, i, 12, COM_IR),
      ).toBeCloseTo(100 + rendimento * 0.825, 10)
      expect(
        FinancialCalculator.cashbackGrowth(100, i, 12, { isento: true }),
      ).toBeCloseTo(100 + rendimento, 10)
      expect(FinancialCalculator.cashbackGrowth(100, i, 0, COM_IR)).toBe(100)
      expect(FinancialCalculator.cashbackGrowth(0, i, 12)).toBe(0)
    })

    it('should rank 24x without cashback against 12x with cashback', () => {
      const base = {
        productValue: 3000,
        cashValue: 2850,
        cdiRate: 13.65,
        cdiPercent: 100,
        isento: false,
        noAto: false,
        ...COM_IR,
      }
      const so24 = simularParcelamento({ ...base, installments: 24 })
      const comAlt = simularParcelamento({
        ...base,
        installments: 24,
        alternative: { installments: 12, cashbackPercent: 5 },
      })

      expect(so24.alternativeResult).toBeNull()
      expect(comAlt.alternativeResult.cashback).toBeCloseTo(150, 10)
      expect(comAlt.alternativeResult.effectiveCost).toBeCloseTo(
        2838.35 - 150,
        2,
      )
      expect(comAlt.ranking.best.id).toBe('alternative')
      expect(comAlt.ranking.best.name).toBe('12x com 5% de cashback')
      expect(comAlt.ranking.second.id).toBe('installment')
      expect(comAlt.ranking.savings).toBeCloseTo(
        comAlt.installmentResult.effectiveCost -
          comAlt.alternativeResult.effectiveCost,
        10,
      )
      expect(comAlt.cashbackHorizon).toBe(24)
      expect(comAlt.cashbackGrowth.alternative).toBeCloseTo(187.18, 2)
      expect(comAlt.cashbackGrowth.installment).toBe(0)
    })

    it('should start the cashback horizon at the longest plan, minus the first installment when paid at purchase', () => {
      const r = simularParcelamento({
        productValue: 1200,
        cashValue: 1100,
        installments: 6,
        cdiRate: 13.65,
        cdiPercent: 100,
        noAto: true,
        alternative: { installments: 10, cashbackPercent: 1 },
        ...COM_IR,
      })
      expect(r.cashbackHorizon).toBe(9)
    })

    it('should reject cashback out of range and an incomplete second plan', () => {
      const dados = {
        productValue: 1000,
        cashValue: 900,
        installments: 10,
        cdiPercent: 100,
      }
      expect(validarParcelamento({ ...dados, cashbackCash: 31 })).toContain(
        'cashback entre 0% e 30%',
      )
      expect(
        validarParcelamento({ ...dados, cashbackInstallment: -1 }),
      ).toContain('cashback entre 0% e 30%')
      expect(
        validarParcelamento({
          ...dados,
          alternative: { installments: NaN, cashbackPercent: 1 },
        }),
      ).toContain('outro parcelamento')
      expect(
        validarParcelamento({
          ...dados,
          alternative: { installments: 12, cashbackPercent: 40 },
        }),
      ).toContain('cashback entre 0% e 30%')
      expect(
        validarParcelamento({
          ...dados,
          cashbackCash: 1,
          alternative: { installments: 12, cashbackPercent: 1 },
        }),
      ).toBeNull()
    })
  })

  describe('calculateAnticipation', () => {
    // 12 × R$ 250 a 100% de um CDI de 13,65% com IR, antecipando as últimas
    // 6. Aplicado em 04/12/2026, R$ 1.381,55 pagam essas parcelas no vencimento.
    const base = {
      productValue: 3000,
      installments: 12,
      annualRate: 13.65,
      count: 6,
      month: 0,
      ...COM_IR,
    }
    const i = FinancialCalculator.annualToMonthlyRate(13.65)
    const kept = valorPresenteLiquido(fluxosDoParcelamento(6, 250), i, COM_IR)
    const keep = valorPresenteLiquido(fluxosDoParcelamento(12, 250), i, COM_IR)

    it('should advise keeping the installments when the offer costs more', () => {
      const r = FinancialCalculator.calculateAnticipation({
        ...base,
        offer: 1400,
      })

      expect(r.firstNumber).toBe(7)
      expect(r.lastNumber).toBe(12)
      expect(r.breakEven).toBeCloseTo(1381.55, 2)
      expect(r.worthIt).toBe(false)
      expect(r.savings).toBeCloseTo(1400 - r.breakEven, 8)
      expect(r.impliedRate).toBeCloseTo(0.007297, 6)
      expect(r.breakEvenRate).toBeCloseTo(0.008708, 6)
      expect(r.impliedRate).toBeLessThan(r.breakEvenRate)
      // Manter: as 12 aplicadas hoje (R$ 2.838,35). Plano: 6 primeiras
      // aplicadas + R$ 1.400 hoje.
      expect(r.keepCost).toBeCloseTo(keep, 8)
      expect(r.keepCost).toBeCloseTo(2838.35, 2)
      expect(r.planCost).toBeCloseTo(kept + 1400, 8)
    })

    it('should advise anticipating when the discount beats the investment', () => {
      const r = FinancialCalculator.calculateAnticipation({
        ...base,
        offer: 1350,
      })
      expect(r.worthIt).toBe(true)
      expect(r.impliedRate).toBeGreaterThan(r.breakEvenRate)
    })

    it('should compare both plans today when anticipating in a future month', () => {
      // Antecipar no mês 3 por R$ 1.419: a oferta, aplicada hoje com IR de
      // 90 dias, custa R$ 1.419 / 1,02520 = R$ 1.384,13, mais que os
      // R$ 1.381,55 que pagam as seis parcelas no vencimento. O plano
      // custa R$ 2.840,93 hoje, contra R$ 2.838,35 mantendo: manter.
      // Medir as parcelas a partir do mês 3 (IR reiniciado) dava
      // R$ 1.419,62 e recomendava antecipar, o plano mais caro.
      const r = FinancialCalculator.calculateAnticipation({
        ...base,
        month: 3,
        offer: 1419,
      })
      expect(r.planCost).toBeCloseTo(
        kept + valorAplicarHoje(1419, i, 3, COM_IR),
        8,
      )
      expect(r.planCost).toBeCloseTo(2840.93, 2)
      expect(r.keepCost).toBeCloseTo(2838.35, 2)
      expect(r.worthIt).toBe(false)
      expect(r.savings).toBeCloseTo(r.planCost - r.keepCost, 8)
      expect(r.impliedRate).toBeLessThan(r.breakEvenRate)
    })

    it('should put the break-even offer where both plans cost the same', () => {
      // L* = (custo hoje das antecipadas) × [1 + ((1+i)^3 − 1)(1 − 22,5%)]
      //    = 1.381,55 × 1,025192 = R$ 1.416,36
      const r = FinancialCalculator.calculateAnticipation({
        ...base,
        month: 3,
        offer: 1419,
      })
      const anticipated = valorPresenteLiquido(
        fluxosDoParcelamento(12, 250).slice(6),
        i,
        COM_IR,
      )
      const factor = 1 + (Math.pow(1 + i, 3) - 1) * (1 - 0.225)
      expect(r.breakEven).toBeCloseTo(anticipated * factor, 8)
      expect(r.breakEven).toBeCloseTo(1416.36, 2)

      // Na oferta de equilíbrio os planos empatam; um centavo abaixo, vale
      const atBreakEven = FinancialCalculator.calculateAnticipation({
        ...base,
        month: 3,
        offer: r.breakEven,
      })
      expect(atBreakEven.planCost).toBeCloseTo(atBreakEven.keepCost, 8)
      const below = FinancialCalculator.calculateAnticipation({
        ...base,
        month: 3,
        offer: r.breakEven - 0.01,
      })
      expect(below.worthIt).toBe(true)
    })

    it('should keep the same origin for every redemption when anticipating', () => {
      // De 31/08/2026, a antecipação no mês 3 é resgatada em 30/11/2026 (91
      // dias, 22,5%) e a 6ª parcela em 28/02/2027 (181 dias, 20%): os dois
      // prazos saem da data da aplicação, não da data da antecipação
      const dataAplicacao = parseISODateLocal('2026-08-31')
      const r = FinancialCalculator.calculateAnticipation({
        ...base,
        installments: 6,
        productValue: 1500,
        count: 1,
        month: 3,
        offer: 240,
        dataAplicacao,
      })
      const net = (value, k, ir) =>
        value / (1 + (Math.pow(1 + i, k) - 1) * (1 - ir))
      let firstFive = 0
      for (let k = 1; k <= 5; k++) firstFive += net(250, k, 0.225)

      expect(r.keepCost).toBeCloseTo(firstFive + net(250, 6, 0.2), 8)
      expect(r.planCost).toBeCloseTo(firstFive + net(240, 3, 0.225), 8)
      expect(r.breakEven).toBeCloseTo(net(250, 6, 0.2) / net(1, 3, 0.225), 8)
    })

    it('should report a monthly rate above 100% for a huge discount', () => {
      // 1 parcela de R$ 250 em 1 mês, antecipada hoje por R$ 100: 150% a.m.
      const r = FinancialCalculator.calculateAnticipation({
        productValue: 250,
        installments: 1,
        annualRate: 13.65,
        count: 1,
        month: 0,
        offer: 100,
        ...COM_IR,
      })
      expect(r.impliedRate).toBeCloseTo(1.5, 9)
      expect(r.worthIt).toBe(true)
    })
  })

  describe('compareOptions', () => {
    it('should recommend cash payment when cash cost is lower', () => {
      const cashResult = { effectiveCost: 900 }
      const installmentResult = { effectiveCost: 1000 }
      const productValue = 1000
      const installments = 10

      const result = FinancialCalculator.compareOptions(
        cashResult,
        installmentResult,
        productValue,
        installments,
      )

      expect(result.isCashBetter).toBe(true)
      expect(result.savings).toBe(100)
      expect(result.savingsPercent).toBeCloseTo(11.11, 2) // (100 / 900) * 100
      expect(result.recommendation).toContain(
        'Comprar à vista é muito mais vantajoso!',
      )
    })

    it('should recommend installment payment when installment cost is lower', () => {
      const cashResult = { effectiveCost: 1100 }
      const installmentResult = { effectiveCost: 1000 }
      const productValue = 1200
      const installments = 12

      const result = FinancialCalculator.compareOptions(
        cashResult,
        installmentResult,
        productValue,
        installments,
      )

      expect(result.isCashBetter).toBe(false)
      expect(result.savings).toBe(100)
      expect(result.savingsPercent).toBeCloseTo(10.0, 2) // (100 / 1000) * 100 -> exactly 10, not > 10
      expect(result.recommendation).toContain('Parcelar é mais vantajoso')
    })

    it('should calculate correctly when costs are equal', () => {
      const cashResult = { effectiveCost: 1000 }
      const installmentResult = { effectiveCost: 1000 }
      const productValue = 1000
      const installments = 5

      const result = FinancialCalculator.compareOptions(
        cashResult,
        installmentResult,
        productValue,
        installments,
      )

      expect(result.isCashBetter).toBe(false) // cashCost < installmentCost is false
      expect(result.savings).toBe(0)
      expect(result.savingsPercent).toBe(0)
      expect(result.recommendation).toContain(
        'Parcelar é ligeiramente melhor, mas a diferença é pequena (R$ 0,00)',
      )
    })

    it('should handle small differences for cash advantage', () => {
      const cashResult = { effectiveCost: 990 }
      const installmentResult = { effectiveCost: 1000 }
      const productValue = 1000
      const installments = 5

      const result = FinancialCalculator.compareOptions(
        cashResult,
        installmentResult,
        productValue,
        installments,
      )

      expect(result.isCashBetter).toBe(true)
      expect(result.savings).toBe(10)
      expect(result.savingsPercent).toBeCloseTo(1.01, 2) // (10 / 990) * 100
      expect(result.recommendation).toContain(
        'Comprar à vista é ligeiramente melhor, mas a diferença é pequena (R$ 10,00)',
      )
    })
  })
})

describe('CdiAPI', () => {
  describe('getCdiRate', () => {
    let originalFetch
    let consoleWarnSpy

    beforeEach(() => {
      limparCacheBCB()
      originalFetch = global.fetch
      consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterEach(() => {
      global.fetch = originalFetch
      consoleWarnSpy.mockRestore()
      limparCacheBCB()
    })

    it('should fetch the annualized CDI (SGS 4389) from the API', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve([{ valor: '13.65', data: '03/12/2026' }]),
        }),
      )

      const result = await CdiAPI.getCdiRate()

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('bcdata.sgs.4389/'),
        expect.objectContaining({ signal: expect.any(Object) }),
      )
      expect(result).toEqual({ rate: 13.65, date: '03/12/2026' })
      expect(consoleWarnSpy).not.toHaveBeenCalled()
    })

    it('should return the cached rate without fetching again', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          json: () => Promise.resolve([{ valor: '13.65', data: '03/12/2026' }]),
        }),
      )
      await CdiAPI.getCdiRate()
      global.fetch = jest.fn(() => Promise.reject(new Error('not called')))

      expect(await CdiAPI.getCdiRate()).toEqual({
        rate: 13.65,
        date: '03/12/2026',
      })
      expect(global.fetch).not.toHaveBeenCalled()
    })

    it('should use the reference CDI when the API is down', async () => {
      global.fetch = jest.fn(() => Promise.reject(new Error('Network error')))

      const result = await CdiAPI.getCdiRate()

      expect(result.rate).toBe(CONFIG.FALLBACK_CDI_RATE)
      expect(result.fallback).toBe(true)
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Erro ao buscar a série 4389 do Banco Central:',
        'Network error',
      )
    })
  })

  describe('updateRateDisplay', () => {
    let consoleErrorSpy
    let getCdiRateSpy

    beforeEach(() => {
      consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      elements.cdiRate.textContent = ''
      elements.cdiDate.textContent = ''
    })

    afterEach(() => {
      consoleErrorSpy.mockRestore()
      if (getCdiRateSpy) getCdiRateSpy.mockRestore()
    })

    it('should update display with API rate on success', async () => {
      getCdiRateSpy = jest.spyOn(CdiAPI, 'getCdiRate').mockResolvedValue({
        rate: 13.65,
        date: '03/12/2026',
      })

      const updatePromise = CdiAPI.updateRateDisplay()

      // Before promise resolves, should show loading
      expect(elements.cdiRate.textContent).toBe('Carregando...')
      expect(elements.cdiDate.textContent).toBe('')

      await updatePromise

      expect(elements.cdiRate.textContent).toBe('13,65% a.a.')
      // On success the meta line names the source and the date of the rate
      expect(elements.cdiDate.textContent).toBe('Banco Central, 03/12/2026')
    })

    it('should label the fallback rate as reference when the API failed', async () => {
      getCdiRateSpy = jest.spyOn(CdiAPI, 'getCdiRate').mockResolvedValue({
        rate: 13.65,
        date: '04/12/2026',
        fallback: true,
      })

      await CdiAPI.updateRateDisplay()

      expect(elements.cdiRate.textContent).toBe('13,65% a.a.')
      expect(elements.cdiDate.textContent).toBe('Taxa de referência')
    })

    it('should update display with fallback rate on error', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockRejectedValue(new Error('API failure'))

      await CdiAPI.updateRateDisplay()

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Erro ao atualizar display do CDI:',
        expect.any(Error),
      )
      expect(elements.cdiRate.textContent).toBe('13,65% a.a.')
      expect(elements.cdiDate.textContent).toBe('Taxa de referência')
    })
  })
})

describe('SimulationController', () => {
  beforeEach(() => {
    // Reset inputs and DOM state
    elements.productValue.value = ''
    elements.cashValue.value = ''
    elements.installments.value = ''
    elements.cdiPercent.value = '100'
    elements.anticipateCount.value = ''
    elements.anticipateMonth.value = ''
    elements.anticipateOffer.value = ''
    elements.cashbackCash.value = ''
    elements.cashbackInstallment.value = ''
    elements.altInstallments.value = ''
    elements.altCashback.value = ''
    state.investment = 'cdi'
    state.firstInstallment = '30'
    elements.form.className = ''
    elements.results.style.display = 'none'
    Utils.clearError()
  })

  describe('validateForm', () => {
    it('should return false and show error when product value is invalid', () => {
      elements.productValue.value = '0'
      elements.cashValue.value = '100'
      elements.installments.value = '10'

      expect(SimulationController.validateForm()).toBe(false)
      expect(document.querySelector('.error').textContent).toContain(
        'valor válido para o produto',
      )
    })

    it('should return false and show error when cash value is invalid', () => {
      elements.productValue.value = '1000'
      elements.cashValue.value = '0'
      elements.installments.value = '10'

      expect(SimulationController.validateForm()).toBe(false)
      expect(document.querySelector('.error').textContent).toContain(
        'valor válido para pagamento à vista',
      )
    })

    it('should return false when installments are less than 1 or greater than max', () => {
      elements.productValue.value = '1000'
      elements.cashValue.value = '900'
      elements.installments.value = '0'

      expect(SimulationController.validateForm()).toBe(false)
      expect(document.querySelector('.error').textContent).toContain(
        'número válido de parcelas',
      )

      elements.installments.value = String(CONFIG.MAX_INSTALLMENTS + 1)
      expect(SimulationController.validateForm()).toBe(false)
    })

    it('should return false when cash value is greater than product value', () => {
      elements.productValue.value = '1000'
      elements.cashValue.value = '1200'
      elements.installments.value = '10'

      expect(SimulationController.validateForm()).toBe(false)
      expect(document.querySelector('.error').textContent).toContain(
        'não pode ser maior que o valor do produto',
      )
    })

    it('should return false when cash value equals product value', () => {
      elements.productValue.value = '1000'
      elements.cashValue.value = '1000'
      elements.installments.value = '10'

      expect(SimulationController.validateForm()).toBe(false)
      expect(document.querySelector('.error').textContent).toContain(
        'deve ser menor que o valor parcelado',
      )
    })

    it('should return true when all fields are valid', () => {
      elements.productValue.value = '1000'
      elements.cashValue.value = '900'
      elements.installments.value = '10'

      expect(SimulationController.validateForm()).toBe(true)
    })

    it('should keep an input marked as invalid when showing the message', () => {
      // O formulário real contém os inputs; no setup do Jest eles ficam fora.
      elements.form.appendChild(elements.cashValue)
      elements.cashValue.classList.add('error')

      Utils.showError('Primeira mensagem')
      Utils.showError('Segunda mensagem')

      expect(elements.form.contains(elements.cashValue)).toBe(true)
      expect(document.querySelectorAll('.form-error')).toHaveLength(1)
      elements.cashValue.classList.remove('error')
    })

    it('should place the message after the form fields and keep it', () => {
      jest.useFakeTimers()
      Utils.showError('Mensagem')
      jest.advanceTimersByTime(10000)

      const message = document.querySelector('.form-error')
      expect(message).not.toBeNull()
      expect(message.parentElement).toBe(elements.form)
      expect(elements.form.lastElementChild).toBe(message)
      jest.useRealTimers()
    })
  })

  describe('validateInput', () => {
    it('should clear the form message once the fields become valid', () => {
      elements.productValue.value = '100'
      elements.cashValue.value = '110'
      elements.installments.value = '10'
      expect(SimulationController.validateForm()).toBe(false)

      elements.cashValue.value = '90'
      SimulationController.validateInput({ target: elements.cashValue })

      expect(document.querySelector('.form-error')).toBeNull()
    })

    it('should keep the form message while the form is still invalid', () => {
      elements.productValue.value = '100'
      elements.cashValue.value = '110'
      elements.installments.value = '10'
      expect(SimulationController.validateForm()).toBe(false)

      elements.cashValue.value = '105'
      SimulationController.validateInput({ target: elements.cashValue })

      expect(document.querySelector('.form-error')).not.toBeNull()
      elements.cashValue.classList.remove('error')
    })
  })

  describe('handleProductValueChange', () => {
    it('should suggest 5% discount when cashValue is empty', () => {
      elements.productValue.value = '1.000,00'
      elements.cashValue.value = ''

      SimulationController.handleProductValueChange({
        target: elements.productValue,
      })

      // 1000 * 0.95 = 950, sem "R$": o símbolo fica fora do campo
      expect(elements.cashValue.value).toBe('950,00')
    })

    it('should not overwrite cashValue when it already has a value', () => {
      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '920,00'

      SimulationController.handleProductValueChange({
        target: elements.productValue,
      })

      expect(elements.cashValue.value).toBe('920,00')
    })
  })

  describe('validateForm with options', () => {
    beforeEach(() => {
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'
    })

    it('should reject a CDI percentage out of range', () => {
      elements.cdiPercent.value = '0'
      expect(SimulationController.validateForm()).toBe(false)
      expect(document.querySelector('.form-error').textContent).toContain(
        '% do CDI',
      )
      elements.cdiPercent.value = '250'
      expect(SimulationController.getValidationError()).toContain('% do CDI')
    })

    it('should require count and offer once the anticipation is filled', () => {
      elements.anticipateOffer.value = '1.400,00'
      expect(SimulationController.getValidationError()).toContain(
        'de 1 a 12 parcelas',
      )
      elements.anticipateCount.value = '6'
      elements.anticipateOffer.value = ''
      expect(SimulationController.getValidationError()).toContain(
        'valor com desconto',
      )
    })

    it('should reject anticipating installments already due', () => {
      // Últimas 6 de 12 vencem nos meses 7 a 12: antecipar no mês 7 não dá
      elements.anticipateCount.value = '6'
      elements.anticipateOffer.value = '1.400,00'
      elements.anticipateMonth.value = '7'
      expect(SimulationController.getValidationError()).toContain(
        'vencem depois do mês da antecipação',
      )
      elements.anticipateMonth.value = '6'
      expect(SimulationController.getValidationError()).toBeNull()
      // No ato elas vencem nos meses 6 a 11
      state.firstInstallment = '0'
      expect(SimulationController.getValidationError()).toContain(
        'vencem depois',
      )
    })
  })

  describe('selectChoice', () => {
    const makeGroup = (attr, values) => {
      const group = document.createElement('div')
      group.className = 'choice'
      values.forEach((v, idx) => {
        const b = document.createElement('button')
        b.dataset[attr] = v
        b.setAttribute('aria-pressed', String(idx === 0))
        group.appendChild(b)
      })
      document.body.appendChild(group)
      return group
    }

    it('should switch the default percentage with the investment type', () => {
      const group = makeGroup('investment', ['cdi', 'isento'])
      const [cdi, isento] = group.querySelectorAll('button')

      SimulationController.selectChoice(isento)
      expect(state.investment).toBe('isento')
      expect(isento.getAttribute('aria-pressed')).toBe('true')
      expect(cdi.getAttribute('aria-pressed')).toBe('false')
      expect(elements.cdiPercent.value).toBe('90')

      // Um valor digitado pela pessoa não é trocado
      elements.cdiPercent.value = '95'
      SimulationController.selectChoice(cdi)
      expect(state.investment).toBe('cdi')
      expect(elements.cdiPercent.value).toBe('95')
      group.remove()
    })

    it('should store when the first installment is due', () => {
      const group = makeGroup('first', ['30', '0'])
      SimulationController.selectChoice(group.querySelectorAll('button')[1])
      expect(state.firstInstallment).toBe('0')
      group.remove()
    })
  })

  describe('performSimulation', () => {
    let getCdiRateSpy

    // A página aplica na data de hoje: o relógio fica em 04/12/2026
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(2026, 11, 4, 12) })
    })

    afterEach(() => {
      jest.useRealTimers()
      if (getCdiRateSpy) getCdiRateSpy.mockRestore()
    })

    it('should display cash advantage when cash payment yields lower effective cost', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 10.0, date: '01/01/2025' })

      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '800,00' // Big discount
      elements.installments.value = '10'

      await SimulationController.performSimulation()

      expect(elements.results.style.display).toBe('block')
      expect(elements.cashPayment.textContent).toContain('800,00')
      const card = document.querySelector('.recommendation-card')
      expect(card.className).toContain('better-cash')
      expect(elements.recommendationTitle.textContent).toContain(
        'Melhor opção: à vista',
      )
    })

    it('should display installment advantage when installments yield lower effective cost', async () => {
      // Very high CDI and minimal cash discount
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 25.0, date: '01/01/2025' })

      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '999,00' // Barely any discount
      elements.installments.value = '24'

      await SimulationController.performSimulation()

      expect(elements.results.style.display).toBe('block')
      const card = document.querySelector('.recommendation-card')
      expect(card.className).toContain('better-installment')
      // The winner class is swapped, not appended: the previous test left
      // better-cash on the same element.
      expect(card.classList.contains('better-cash')).toBe(false)
      expect(card.classList.contains('recommendation-card')).toBe(true)
      expect(elements.recommendationTitle.textContent).toContain(
        'Melhor opção: parcelado',
      )
    })

    it('should flip the verdict to cash once income tax is counted', async () => {
      // 12 × R$ 100 a 1% a.m. (CDI de 12,6825% a.a., 100% do CDI):
      // sem IR o custo hoje seria R$ 1.125,51 e o parcelado ganharia de
      // R$ 1.130 à vista; com IR ele é R$ 1.139,55 e o à vista ganha.
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: (Math.pow(1.01, 12) - 1) * 100 })

      elements.productValue.value = '1.200,00'
      elements.cashValue.value = '1.130,00'
      elements.installments.value = '12'

      await SimulationController.performSimulation()

      expect(elements.recommendationTitle.textContent).toBe(
        'Melhor opção: à vista',
      )
      expect(elements.installmentGrossCost.textContent).toContain('1.125,51')
      expect(elements.installmentTotalCost.textContent).toContain('1.139,55')
      expect(elements.savingsValue.textContent).toContain('9,55')
      expect(elements.grossCostRow.hidden).toBe(false)
      expect(elements.monthlyRate.textContent).toBe('1,0000%')
      expect(elements.investmentPeriod.textContent).toBe('12 meses')
      expect(elements.anticipationResult.hidden).toBe(true)
    })

    it('should hide the gross cost row for a tax-exempt investment', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      state.investment = 'isento'
      elements.cdiPercent.value = '90'
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'

      await SimulationController.performSimulation()

      expect(elements.grossCostRow.hidden).toBe(true)
      expect(elements.irPaid.textContent).toBe('aplicação isenta')
      // 12 × 250 numa LCI a 90% de 13,65%: R$ 2.820,13 hoje. Os 90% incidem
      // sobre a taxa diária do CDI (12,2054% a.a.), não sobre a anual
      // (12,285%), que dava R$ 2.819,06.
      expect(elements.installmentTotalCost.textContent).toContain('2.820,13')
      expect(elements.applicationRate.textContent).toContain('90% do CDI')
    })

    it('should show the anticipation block with the verdict', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'
      elements.anticipateCount.value = '6'
      elements.anticipateOffer.value = '1.400,00'

      await SimulationController.performSimulation()

      // Exemplo real: 12 × R$ 250, 100% do CDI de 13,65%, à vista R$ 2.850
      expect(elements.installmentTotalCost.textContent).toContain('2.838,35')
      expect(elements.recommendationTitle.textContent).toBe(
        'Melhor opção: parcelado',
      )
      expect(elements.anticipationResult.hidden).toBe(false)
      expect(elements.anticipationCaption.textContent).toBe(
        'Antecipação, parcelas 7 a 12',
      )
      expect(elements.anticipationNeeded.textContent).toContain('1.381,55')
      expect(elements.anticipationRate.textContent).toBe('0,73% a.m.')
      expect(elements.anticipationYield.textContent).toBe('0,87% a.m.')
      expect(elements.anticipationVerdict.textContent).toMatch(
        /^Melhor manter as parcelas/,
      )
      // 6 primeiras aplicadas (R$ 1.456,79) + R$ 1.400 hoje
      expect(elements.planCost.textContent).toContain('2.856,79')
      expect(elements.planNote.textContent).toContain('6,79 acima do à vista')

      elements.anticipateOffer.value = '1.350,00'
      await SimulationController.performSimulation()
      expect(elements.anticipationVerdict.textContent).toMatch(
        /^Antecipar vale a pena/,
      )
    })

    it('should keep the installments for a future anticipation that costs more today', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'
      elements.anticipateCount.value = '6'
      elements.anticipateMonth.value = '3'
      elements.anticipateOffer.value = '1.419,00'

      await SimulationController.performSimulation()

      // Antecipar no mês 3 por R$ 1.419 custa R$ 2.840,93 hoje, contra
      // R$ 2.838,35 mantendo; o equilíbrio é R$ 1.416,36
      expect(elements.anticipationVerdict.textContent).toMatch(
        /^Melhor manter as parcelas/,
      )
      expect(elements.anticipationVerdict.textContent).toContain(
        'cobrar menos de R$\u00a01.416,36',
      )
      expect(elements.anticipationNeeded.textContent).toContain('1.416,36')
      expect(elements.anticipationNeededNote.textContent).toContain(
        'vale a pena se o app cobrar menos de',
      )
      expect(elements.planCost.textContent).toContain('2.840,93')
    })

    it('should explain a discount without a monthly rate on the scale', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '10.000,00'
      elements.cashValue.value = '9.000,00'
      elements.installments.value = '1'
      elements.anticipateCount.value = '1'
      elements.anticipateOffer.value = '0,01'

      await SimulationController.performSimulation()

      // R$ 10.000 em 1 mês por R$ 0,01: 99.999.900% a.m., acima do teto
      expect(elements.anticipationRate.textContent).toBe('fora da escala')
      expect(elements.anticipationVerdict.textContent).toMatch(
        /^Antecipar vale a pena/,
      )
      expect(elements.anticipationVerdict.textContent).toContain(
        'fora do intervalo calculado',
      )
      expect(elements.anticipationVerdict.textContent).not.toMatch(/—|NaN/)
    })

    it('should tax each installment by the real days from today', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'

      await SimulationController.performSimulation()

      // Hoje é 04/12/2026: a 6ª parcela vence em 182 dias (20%) e a 12ª em
      // 365 (17,5%). Com 30 dias por mês seriam R$ 2.839,41.
      expect(elements.installmentTotalCost.textContent).toContain('2.838,35')
      expect(elements.recommendationTitle.textContent).toBe(
        'Melhor opção: parcelado',
      )
    })

    it('should apply the CDI percentage to the daily rate', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.cdiPercent.value = '120'
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'

      await SimulationController.performSimulation()

      // 120% de 13,65% sobre a taxa diária: 16,5950% a.a. e R$ 2.807,10
      // hoje (com o percentual sobre a taxa anual, 16,38% e R$ 2.809,34)
      expect(elements.applicationRate.textContent).toContain('16,60% a.a.')
      expect(elements.installmentTotalCost.textContent).toContain('2.807,10')
    })

    it('should compare 24x without cashback with 12x with instant cashback', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '24'
      elements.altInstallments.value = '12'
      elements.altCashback.value = '8'

      await SimulationController.performSimulation()

      expect(elements.recommendationTitle.textContent).toBe(
        'Melhor opção: 12x com 8% de cashback',
      )
      expect(elements.altTotalCost.textContent).toContain('2.598,35')
      expect(elements.altTotalCost.hidden).toBe(false)
      expect(elements.altHead.hidden).toBe(false)
      expect(elements.altHead.textContent).toBe('12x 8% de cashback')
      expect(elements.installmentHead.textContent).toBe('24x sem cashback')
      expect(elements.cashHead.textContent).toBe('À vista sem cashback')
      expect(elements.resultsTable.classList.contains('has-alt')).toBe(true)
      expect(elements.cashbackRow.hidden).toBe(false)
      expect(elements.altCashbackValue.textContent).toContain('240,00')
      expect(elements.cashbackGrowthNote.textContent).toBe(
        'vale em 24 meses, já sem o IR',
      )
      expect(elements.investmentPeriod.textContent).toBe('12 a 24 meses')
      expect(elements.recommendationText.textContent).toContain(
        'a diferença para 24x sem cashback é pequena',
      )
      expect(elements.savingsValue.textContent).toContain('92,05')
      expect(elements.installmentCount.textContent).toBe('')
      expect(elements.savingsLabel.textContent).toBe(
        'Economia sobre 24x sem cashback:',
      )
      expect(elements.altTotalCost.classList.contains('is-loser')).toBe(false)
      expect(elements.installmentTotalCost.classList.contains('is-loser')).toBe(
        true,
      )
      expect(elements.cashTotalCost.classList.contains('is-loser')).toBe(true)
      expect(
        document
          .querySelector('.recommendation-card')
          .classList.contains('better-installment'),
      ).toBe(true)
    })

    it('should credit the card cashback on both cash and installments', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'
      elements.cashbackCash.value = '1,5'
      elements.cashbackInstallment.value = '1'

      await SimulationController.performSimulation()

      expect(elements.cashTotalCost.textContent).toContain('2.807,25')
      expect(elements.installmentTotalCost.textContent).toContain('2.808,35')
      expect(elements.recommendationTitle.textContent).toBe(
        'Melhor opção: à vista',
      )
      expect(elements.cashCashback.textContent).toContain('42,75')
      expect(elements.installmentCashback.textContent).toContain('30,00')
      expect(elements.cashbackRow.hidden).toBe(false)
      expect(elements.cashHead.textContent).toBe('À vista 1,5% de cashback')
      expect(elements.installmentHead.textContent).toBe(
        'Parcelado 1% de cashback',
      )
      expect(elements.altHead.hidden).toBe(true)
      expect(elements.resultsTable.classList.contains('has-alt')).toBe(false)
    })

    it('should keep the table untouched without cashback or a second plan', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'

      await SimulationController.performSimulation()

      expect(elements.cashbackRow.hidden).toBe(true)
      expect(elements.cashbackGrowthRow.hidden).toBe(true)
      expect(elements.altTotalCost.hidden).toBe(true)
      expect(elements.cashHead.textContent).toBe('À vista ')
      expect(elements.installmentHead.textContent).toBe('Parcelado ')
    })

    it('should read a decimal point and reject text in the percent fields', () => {
      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '950,00'
      elements.installments.value = '1'
      elements.cdiPercent.value = '10.5'
      elements.cashbackInstallment.value = '1.5'
      expect(SimulationController.readOptions()).toMatchObject({
        cdiPercent: 10.5,
        cashbackInstallment: 1.5,
      })

      elements.cashbackInstallment.value = 'abc'
      expect(SimulationController.getValidationError()).toContain(
        'cashback entre 0% e 30%',
      )
    })

    it('should show a tie instead of a winner when the costs match in cents', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      state.firstInstallment = '0'
      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '950,00'
      elements.installments.value = '1'
      elements.cashbackInstallment.value = '5'

      await SimulationController.performSimulation()

      expect(elements.recommendationTitle.textContent).toBe(
        'Empate no custo hoje',
      )
      expect(elements.recommendationText.textContent).toBe(
        'À vista e 1x com 5% de cashback têm o mesmo custo hoje. Avalie sua preferência pessoal.',
      )
      expect(elements.cashTotalCost.classList.contains('is-loser')).toBe(false)
      expect(elements.installmentTotalCost.classList.contains('is-loser')).toBe(
        false,
      )

      elements.altInstallments.value = '1'
      elements.altCashback.value = '5'
      await SimulationController.performSimulation()
      expect(elements.recommendationText.textContent).toContain(
        'À vista, 1x com 5% de cashback e 1x com 5% de cashback têm',
      )
    })

    it('should not credit the investment for an advantage that is only cashback', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      state.firstInstallment = '0'
      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '950,00'
      elements.installments.value = '1'
      elements.cashbackInstallment.value = '15'

      await SimulationController.performSimulation()

      expect(elements.recommendationText.textContent).toBe(
        '1x com 15% de cashback custa R$\u00a0100,00 a menos hoje que à vista.',
      )
    })

    it('should hide the previous result when the form becomes invalid', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '1.000,00'
      elements.cashValue.value = '950,00'
      elements.installments.value = '1'
      elements.altInstallments.value = '1'
      elements.altCashback.value = '15'
      await SimulationController.performSimulation()
      expect(elements.results.style.display).toBe('block')

      elements.altInstallments.value = ''
      expect(SimulationController.validateForm()).toBe(false)
      expect(elements.results.style.display).toBe('none')
    })

    it('should compare the plans when the store has a single price', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '3.000,00'
      elements.installments.value = '24'
      expect(SimulationController.getValidationError()).toContain(
        'menor que o valor parcelado',
      )

      elements.altInstallments.value = '12'
      expect(SimulationController.getValidationError()).toBeNull()
      await SimulationController.performSimulation()
      expect(elements.recommendationTitle.textContent).toBe(
        'Melhor opção: 24x sem cashback',
      )
      expect(elements.recommendationText.textContent).toContain(
        'a menos hoje que 12x sem cashback',
      )
    })

    it('should count the cashback of the plan when anticipating', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockResolvedValue({ rate: 13.65 })
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'
      elements.anticipateCount.value = '6'
      elements.anticipateOffer.value = '1.400,00'
      elements.cashbackInstallment.value = '1'

      await SimulationController.performSimulation()

      expect(elements.planCost.textContent).toContain('2.826,79')
      expect(elements.planNote.textContent).toContain('23,21 abaixo do à vista')
      expect(elements.anticipationNeeded.textContent).toContain('1.381,55')
    })

    it('should block a cashback above the limit and a second plan without installments', () => {
      elements.productValue.value = '3.000,00'
      elements.cashValue.value = '2.850,00'
      elements.installments.value = '12'

      elements.cashbackInstallment.value = '45'
      expect(SimulationController.getValidationError()).toContain(
        'cashback entre 0% e 30%',
      )

      elements.cashbackInstallment.value = ''
      elements.altCashback.value = '2'
      expect(SimulationController.getValidationError()).toContain(
        'outro parcelamento',
      )

      elements.altInstallments.value = '6'
      expect(SimulationController.getValidationError()).toBeNull()
    })

    it('should handle simulation error gracefully', async () => {
      getCdiRateSpy = jest
        .spyOn(CdiAPI, 'getCdiRate')
        .mockRejectedValue(new Error('API boom'))
      const consoleErrorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {})

      elements.productValue.value = '1000'
      elements.cashValue.value = '900'
      elements.installments.value = '10'

      await SimulationController.performSimulation()

      expect(document.querySelector('.error').textContent).toContain(
        'Erro ao realizar simulação',
      )
      expect(elements.form.classList.contains('loading')).toBe(false)

      consoleErrorSpy.mockRestore()
    })
  })
})

describe('Parcelamento pelo Boletim Focus', () => {
  const entrada = {
    productValue: 1200,
    cashValue: 1100,
    installments: 12,
    cdiRate: 13.65,
    cdiPercent: 100,
    isento: false,
    noAto: false,
    dataAplicacao: parseISODateLocal('2026-12-04'),
  }

  it('com o mesmo CDI em todos os meses dá o mesmo custo', () => {
    const fixo = simularParcelamento(entrada)
    const caminho = simularParcelamento({
      ...entrada,
      cdiPorMes: Array(13).fill(0.1365),
    })

    expect(caminho.installmentResult.effectiveCost).toBeCloseTo(
      fixo.installmentResult.effectiveCost,
      8,
    )
  })

  it('com juros em queda o parcelamento custa mais hoje', () => {
    const fixo = simularParcelamento(entrada)
    const emQueda = simularParcelamento({
      ...entrada,
      cdiPorMes: [0.1365, 0.12, 0.1, 0.08],
    })

    expect(emQueda.installmentResult.effectiveCost).toBeGreaterThan(
      fixo.installmentResult.effectiveCost,
    )
    expect(emQueda.cashResult.effectiveCost).toBe(fixo.cashResult.effectiveCost)
  })
})

describe('Parcelamento: Focus que chega depois do envio', () => {
  let originalFetch

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  beforeEach(() => {
    limparCacheBCB()
    limparCacheFocus()
    originalFetch = global.fetch
    SimulationController.focus = null
    SimulationController.enviado = null
  })

  afterEach(() => {
    global.fetch = originalFetch
    SimulationController.focus = null
    SimulationController.enviado = null
  })

  it('usa o que foi enviado, e não o rascunho do formulário', async () => {
    let liberar
    const espera = new Promise((resolve) => (liberar = resolve))
    global.fetch = jest.fn((url) =>
      respostaFocus(url)
        ? espera.then(() => respostaFocus(url))
        : json([{ data: '27/01/2027', valor: '13.65' }]),
    )
    elements.productValue.value = '1200'
    elements.cashValue.value = '1100'
    elements.installments.value = '12'
    await SimulationController.init()
    await SimulationController.performSimulation({ scroll: false })
    const enviado = SimulationController.enviado
    elements.installments.value = ''

    liberar()
    await flush()
    await flush()
    await flush()

    expect(elements.focusRow.hidden).toBe(false)
    expect(elements.installmentFocusCost.textContent).toBe(
      Utils.formatCurrency(
        SimulationController.cenarioDoFocus(enviado).installmentResult
          .effectiveCost,
      ),
    )
    expect(elements.focusText.textContent).toContain('Boletim Focus')
  })
})
