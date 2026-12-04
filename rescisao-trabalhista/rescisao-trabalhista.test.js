const {
  calculateWorkPeriod,
  calculateCompleteYears,
  calculateCompleteMonths,
  calculateRemainingDays,
  calculateSalaryBalance,
  calculatePriorNotice,
  calculateFGTSPenalty,
  calculateProportionalVacation,
  calculateVacationDue,
  calculateThirteenthSalary,
  avosDecimoTerceiro,
  avosFeriasProporcionais,
  calculateRescisionBenefits,
  validateDates,
  collectFormData,
  initializeCalculator,
  setDefaultDates,
  formatWorkPeriod,
  formatVacationDueNote,
  updateObservations,
  CONSTANTS,
} = require('./rescisao-trabalhista.js')

// Datas locais a meia-noite, para nao depender do fuso do ambiente
const d = (iso) => new Date(`${iso}T00:00:00`)

describe('calculateSalaryBalance', () => {
  it('should correctly calculate the salary balance for a mid-month rescision', () => {
    const dados = {
      salario: 3000,
      dataRescisao: new Date(2023, 9, 15), // Oct 15
    }
    // Expected: (3000 / 30) * 15 = 1500
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(1500)
  })

  it('should correctly calculate the salary balance for a rescision on the 1st day of the month', () => {
    const dados = {
      salario: 3000,
      dataRescisao: new Date(2023, 9, 1), // Oct 1
    }
    // Expected: (3000 / 30) * 1 = 100
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(100)
  })

  it('should correctly calculate the salary balance for a rescision on the last day of a 31-day month', () => {
    const dados = {
      salario: 3000,
      dataRescisao: new Date(2023, 9, 31), // Oct 31
    }
    // Expected: (3000 / 30) * 31 = 3100
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(3100)
  })

  it('should correctly calculate the salary balance for a rescision on the last day of a 28-day month (February)', () => {
    const dados = {
      salario: 3000,
      dataRescisao: new Date(2023, 1, 28), // Feb 28
    }
    // Expected: (3000 / 30) * 28 = 2800
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(2800)
  })

  it('should correctly calculate the salary balance with a decimal salary', () => {
    const dados = {
      salario: 1518.5,
      dataRescisao: new Date(2023, 9, 15), // Oct 15
    }
    // Expected: (1518.50 / 30) * 15 = 759.25
    const result = calculateSalaryBalance(dados)
    expect(result).toBeCloseTo(759.25)
  })

  it('should correctly rely on CONSTANTS.DIAS_MES instead of the actual number of days in the month', () => {
    const dados = {
      salario: 3000,
      dataRescisao: new Date(2023, 1, 15), // Feb 15
    }
    // Despite being February (28 days), the formula uses CONSTANTS.DIAS_MES (30 days)
    // Expected: (3000 / 30) * 15 = 1500
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(1500)
  })

  it('should return 0 when salary is 0', () => {
    const dados = {
      salario: 0,
      dataRescisao: new Date(2023, 9, 15), // Oct 15
    }
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(0)
  })
})

describe('calculateFGTSPenalty', () => {
  it('should return 0 for demissao-justa-causa', () => {
    const dados = { tipoRescisao: 'demissao-justa-causa', saldoFGTS: 1000 }
    expect(calculateFGTSPenalty(dados)).toBe(0)
  })

  it('should return 0 for pedido-demissao', () => {
    const dados = { tipoRescisao: 'pedido-demissao', saldoFGTS: 1000 }
    expect(calculateFGTSPenalty(dados)).toBe(0)
  })

  it('should return 0 when saldoFGTS is 0', () => {
    const dados = { tipoRescisao: 'demissao-sem-justa-causa', saldoFGTS: 0 }
    expect(calculateFGTSPenalty(dados)).toBe(0)
  })

  it('should calculate 40% penalty for demissao-sem-justa-causa', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      saldoFGTS: 1000,
      saqueAniversario: false,
    }
    expect(calculateFGTSPenalty(dados)).toBe(400) // 1000 * 0.4
  })

  it('should calculate 20% penalty for acordo', () => {
    const dados = {
      tipoRescisao: 'acordo',
      saldoFGTS: 1000,
      saqueAniversario: false,
    }
    expect(calculateFGTSPenalty(dados)).toBe(200) // 1000 * 0.2
  })

  it('should keep the 40% penalty for demissao-sem-justa-causa when saqueAniversario is true', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      saldoFGTS: 1000,
      saqueAniversario: true,
    }
    expect(calculateFGTSPenalty(dados)).toBe(400) // 1000 * 0.4
  })

  it('should calculate 20% penalty for acordo when saqueAniversario is true', () => {
    const dados = {
      tipoRescisao: 'acordo',
      saldoFGTS: 1000,
      saqueAniversario: true,
    }
    expect(calculateFGTSPenalty(dados)).toBe(200) // 1000 * 0.2
  })
})

describe('updateObservations', () => {
  const observacoes = (tipoRescisao, saqueAniversario) => {
    document.body.innerHTML = '<ul id="observacoes"></ul>'
    updateObservations({ tipoRescisao, saqueAniversario, feriasVencidas: 0 })
    return [...document.querySelectorAll('#observacoes li')].map(
      (li) => li.textContent,
    )
  }
  const soMulta =
    'Saque do FGTS: só a multa (saque-aniversário). O saldo da conta fica retido'

  it('should say that only the penalty can be withdrawn on demissao-sem-justa-causa with saqueAniversario', () => {
    const notas = observacoes('demissao-sem-justa-causa', true)
    expect(notas).toContain('Multa de 40% do FGTS')
    expect(notas).toContain(soMulta)
    expect(notas).not.toContain('Liberação total do FGTS + multa de 40%')
  })

  it('should keep the full withdrawal note on demissao-sem-justa-causa without saqueAniversario', () => {
    const notas = observacoes('demissao-sem-justa-causa', false)
    expect(notas).toContain('Liberação total do FGTS + multa de 40%')
    expect(notas).not.toContain(soMulta)
  })

  it('should replace the 80% withdrawal on acordo with saqueAniversario', () => {
    const notas = observacoes('acordo', true)
    expect(notas).toContain('Multa reduzida para 20% do FGTS')
    expect(notas).toContain(soMulta)
    expect(notas).not.toContain('Saque de até 80% do FGTS')
  })

  it('should keep the 80% withdrawal on acordo without saqueAniversario', () => {
    const notas = observacoes('acordo', false)
    expect(notas).toContain('Multa reduzida para 20% do FGTS')
    expect(notas).toContain('Saque de até 80% do FGTS')
    expect(notas).not.toContain(soMulta)
  })
})

describe('calculateThirteenthSalary', () => {
  it('should return 0 for demissao-justa-causa', () => {
    const dados = {
      tipoRescisao: 'demissao-justa-causa',
      salario: 3000,
      dataAdmissao: new Date(2022, 0, 1),
      dataRescisao: new Date(2023, 11, 31),
    }
    expect(calculateThirteenthSalary(dados)).toBe(0)
  })

  it('should count the month if hired and fired in the same year, and fired on the 15th or later', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 1200,
      dataAdmissao: new Date(2023, 0, 1), // Jan 1st
      dataRescisao: new Date(2023, 1, 15), // Feb 15th
    }
    // Expected: 2 months (Jan, Feb). 1200 / 12 * 2 = 200
    expect(calculateThirteenthSalary(dados)).toBe(200)
  })

  it('should NOT count the month if hired and fired in the same year, and fired on the 14th or earlier', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 1200,
      dataAdmissao: new Date(2023, 0, 1), // Jan 1st
      dataRescisao: new Date(2023, 1, 14), // Feb 14th
    }
    // Expected: 1 month (Jan). Feb has < 15 days. 1200 / 12 * 1 = 100
    expect(calculateThirteenthSalary(dados)).toBe(100)
  })

  it('should count the month if hired in a previous year, and fired on the 15th or later', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 1200,
      dataAdmissao: new Date(2022, 5, 10), // Jun 10, previous year
      dataRescisao: new Date(2023, 2, 15), // Mar 15th
    }
    // Expected: 3 months (Jan, Feb, Mar). 1200 / 12 * 3 = 300
    expect(calculateThirteenthSalary(dados)).toBe(300)
  })

  it('should NOT count the month if hired in a previous year, and fired on the 14th or earlier', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 1200,
      dataAdmissao: new Date(2022, 5, 10), // Jun 10, previous year
      dataRescisao: new Date(2023, 2, 14), // Mar 14th
    }
    // Expected: 2 months (Jan, Feb). 1200 / 12 * 2 = 200
    expect(calculateThirteenthSalary(dados)).toBe(200)
  })

  it('should return 0 if hired and fired in the same month with less than 15 days worked', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 1200,
      dataAdmissao: new Date(2023, 5, 1), // Jun 1st
      dataRescisao: new Date(2023, 5, 14), // Jun 14th
    }
    // Expected: 0 months. 1200 / 12 * 0 = 0
    expect(calculateThirteenthSalary(dados)).toBe(0)
  })

  it('should return correct proportional value if hired late in the year', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 2400,
      dataAdmissao: new Date(2023, 10, 1), // Nov 1st
      dataRescisao: new Date(2023, 11, 31), // Dec 31st
    }
    // Expected: 2 months (Nov, Dec). 2400 / 12 * 2 = 400
    expect(calculateThirteenthSalary(dados)).toBe(400)
  })
})

describe('calculatePriorNotice', () => {
  it('should return 0 for demissao-justa-causa', () => {
    const dados = { tipoRescisao: 'demissao-justa-causa', salario: 3000 }
    const periodo = { anos: 2 }
    expect(calculatePriorNotice(dados, periodo)).toBe(0)
  })

  it('should return 0 for pedido-demissao when 0 notice is given', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 3000,
      diasAviso: 0,
    }
    const periodo = { anos: 2 }
    expect(calculatePriorNotice(dados, periodo)).toBe(0)
  })

  it('should calculate correctly for pedido-demissao when notice is given partially', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 3000,
      diasAviso: 10,
    }
    const periodo = { anos: 2 } // 30 + 6 = 36 days. 36 - 10 = 26 days to be paid
    // expected: (3000 / 30) * 26 = 2600
    expect(calculatePriorNotice(dados, periodo)).toBe(2600)
  })

  it('should calculate base 30 days for demissao-sem-justa-causa with 0 years worked', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      diasAviso: 0,
    }
    const periodo = { anos: 0 }
    // expected: (3000 / 30) * 30 = 3000
    expect(calculatePriorNotice(dados, periodo)).toBe(3000)
  })

  it('should add 3 days per year worked for demissao-sem-justa-causa', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      diasAviso: 0,
    }
    const periodo = { anos: 5 } // 30 + 15 = 45 days
    // expected: (3000 / 30) * 45 = 4500
    expect(calculatePriorNotice(dados, periodo)).toBe(4500)
  })

  it('should cap the prior notice at 90 days', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      diasAviso: 0,
    }
    const periodo = { anos: 25 } // 30 + 75 = 105 days, capped at 90
    // expected: (3000 / 30) * 90 = 9000
    expect(calculatePriorNotice(dados, periodo)).toBe(9000)
  })

  it('should subtract worked days from the total notice days', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      diasAviso: 15,
    }
    const periodo = { anos: 3 } // 30 + 9 = 39 days. 39 - 15 = 24 days
    // expected: (3000 / 30) * 24 = 2400
    expect(calculatePriorNotice(dados, periodo)).toBe(2400)
  })

  it('should apply 50% reduction for acordo', () => {
    const dados = { tipoRescisao: 'acordo', salario: 3000, diasAviso: 0 }
    const periodo = { anos: 4 } // 30 + 12 = 42 days. 42 * 0.5 = 21 days
    // expected: (3000 / 30) * 21 = 2100
    expect(calculatePriorNotice(dados, periodo)).toBe(2100)
  })

  it('should apply 50% reduction for acordo with partial worked notice', () => {
    const dados = { tipoRescisao: 'acordo', salario: 3000, diasAviso: 10 }
    const periodo = { anos: 4 } // 30 + 12 = 42 days. 42 - 10 = 32. 32 * 0.5 = 16 days
    // expected: (3000 / 30) * 16 = 1600
    expect(calculatePriorNotice(dados, periodo)).toBe(1600)
  })
})

describe('calculateProportionalVacation', () => {
  it('should return 0 for demissao-justa-causa', () => {
    const dados = {
      tipoRescisao: 'demissao-justa-causa',
      salario: 3000,
      dataAdmissao: new Date(2022, 0, 1),
      dataRescisao: new Date(2023, 6, 1),
    }
    const periodo = { anos: 1 }
    expect(calculateProportionalVacation(dados, periodo)).toBe(0)
  })

  it('should calculate 0 months if less than 15 days worked since the last anniversary', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      dataAdmissao: new Date(2022, 0, 1), // Jan 1, 2022
      dataRescisao: new Date(2023, 0, 14), // Jan 14, 2023 (13 days diff since Jan 1)
    }
    const periodo = { anos: 1 }
    // Expected: 0 months. (3000 / 12) * 0 = 0. + 1/3 = 0. Total = 0.
    expect(calculateProportionalVacation(dados, periodo)).toBe(0)
  })

  it('should calculate 1 month if exactly 15 days worked since the last anniversary', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      dataAdmissao: new Date(2022, 0, 1), // Jan 1, 2022
      dataRescisao: new Date(2023, 0, 16), // Jan 16, 2023 (15 days diff since Jan 1)
    }
    const periodo = { anos: 1 }
    // Expected: 1 month. (3000 / 12) * 1 = 250. + 1/3 = 83.33. Total = 333.33...
    const result = calculateProportionalVacation(dados, periodo)
    const expected = (3000 / 12) * 1 * (1 + CONSTANTS.ADICIONAL_FERIAS)
    expect(result).toBeCloseTo(expected)
  })

  it('should calculate correctly across multiple months (e.g. 2 months and 14 days)', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      dataAdmissao: new Date(2022, 0, 1), // Jan 1, 2022
      dataRescisao: new Date(2023, 2, 14), // Mar 14, 2023 (2 months, 13 days diff since Jan 1)
    }
    const periodo = { anos: 1 }
    // Note: Feb has 28 days usually. But let's see how the diff math is calculated:
    // math: diffTime / (1000 * 60 * 60 * 24 * 30).
    // Let's rely on the function's actual execution for testing diff math.
    // Mar 14 - Jan 1 = 72 days diff
    // 72 / 30 = 2 months (60 days) + 12 days left
    // 12 days < 15 days, so 2 months adjusted.
    const expected = (3000 / 12) * 2 * (1 + CONSTANTS.ADICIONAL_FERIAS)
    expect(calculateProportionalVacation(dados, periodo)).toBeCloseTo(expected)
  })

  it('should calculate correctly across multiple months (e.g. 2 months and 15 days)', () => {
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      dataAdmissao: new Date(2022, 0, 1), // Jan 1, 2022
      dataRescisao: new Date(2023, 2, 17), // Mar 17, 2023 (2 months, 16 days diff since Jan 1)
    }
    const periodo = { anos: 1 }
    // Mar 17 - Jan 1 = 75 days diff
    // 75 / 30 = 2 months (60 days) + 15 days left
    // 15 days >= 15 days, so 3 months adjusted.
    const expected = (3000 / 12) * 3 * (1 + CONSTANTS.ADICIONAL_FERIAS)
    expect(calculateProportionalVacation(dados, periodo)).toBeCloseTo(expected)
  })
})

describe('calculateVacationDue', () => {
  it('should return 0 when there are no vacations due', () => {
    const dados = {
      salario: 3000,
      feriasVencidas: 0,
    }
    expect(calculateVacationDue(dados)).toBe(0)
  })

  it('should correctly calculate for 1 period of vacation due', () => {
    const dados = {
      salario: 3000,
      feriasVencidas: 1,
    }
    // 3000 + 1/3 of 3000 (1000) = 4000
    expect(calculateVacationDue(dados)).toBe(4000)
  })

  it('should correctly calculate for multiple periods of vacation due', () => {
    const dados = {
      salario: 3000,
      feriasVencidas: 2,
    }
    // 6000 + 1/3 of 6000 (2000) = 8000
    expect(calculateVacationDue(dados)).toBe(8000)
  })

  it('should correctly calculate for fractional periods of vacation due', () => {
    const dados = {
      salario: 3000,
      feriasVencidas: 1.5,
    }
    // 4500 + 1/3 of 4500 (1500) = 6000
    expect(calculateVacationDue(dados)).toBe(6000)
  })
})

describe('calculateCompleteYears', () => {
  it('should count whole years and advance the cursor', () => {
    const cursor = d('2020-01-15')
    expect(calculateCompleteYears(cursor, d('2023-01-15'))).toBe(3)
    expect(cursor).toEqual(d('2023-01-15'))
  })

  it('should not count a year that has not closed yet', () => {
    const cursor = d('2020-01-15')
    expect(calculateCompleteYears(cursor, d('2023-01-14'))).toBe(2)
    expect(cursor).toEqual(d('2022-01-15'))
  })

  it('should count the year on the exact anniversary', () => {
    expect(calculateCompleteYears(d('2022-03-10'), d('2023-03-10'))).toBe(1)
    expect(calculateCompleteYears(d('2022-03-10'), d('2023-03-09'))).toBe(0)
  })

  it('should return 0 when the dates are the same', () => {
    expect(calculateCompleteYears(d('2023-05-01'), d('2023-05-01'))).toBe(0)
  })
})

describe('calculateCompleteMonths', () => {
  it('should count whole months within the same year', () => {
    const cursor = d('2023-01-10')
    expect(calculateCompleteMonths(cursor, d('2023-04-10'))).toBe(3)
    expect(cursor).toEqual(d('2023-04-10'))
  })

  it('should count months across a year boundary', () => {
    // Regressao: a versao anterior comparava so getMonth(), entao dezembro ->
    // fevereiro devolvia 0 meses e distorcia 13o e ferias proporcionais.
    expect(calculateCompleteMonths(d('2022-12-20'), d('2023-02-19'))).toBe(1)
    expect(calculateCompleteMonths(d('2022-12-20'), d('2023-02-20'))).toBe(2)
    expect(calculateCompleteMonths(d('2022-11-05'), d('2023-10-05'))).toBe(11)
  })

  it('should not count a month that has not closed yet', () => {
    expect(calculateCompleteMonths(d('2023-01-10'), d('2023-04-09'))).toBe(2)
  })

  it('should return 0 when the dates are the same', () => {
    expect(calculateCompleteMonths(d('2023-05-01'), d('2023-05-01'))).toBe(0)
  })
})

describe('calculateRemainingDays', () => {
  it('should count the full days between the cursor and the end date', () => {
    expect(calculateRemainingDays(d('2023-05-01'), d('2023-05-16'))).toBe(15)
    expect(calculateRemainingDays(d('2023-05-01'), d('2023-05-01'))).toBe(0)
  })
})

describe('calculateWorkPeriod', () => {
  it('should break the period into years, months and days', () => {
    expect(calculateWorkPeriod(d('2022-06-10'), d('2023-08-25'))).toEqual({
      anos: 1,
      meses: 2,
      dias: 15,
      totalDias: 441,
      totalMeses: 15,
    })
  })

  it('should handle termination exactly on the admission anniversary', () => {
    expect(calculateWorkPeriod(d('2020-01-15'), d('2023-01-15'))).toEqual({
      anos: 3,
      meses: 0,
      dias: 0,
      totalDias: 1096,
      totalMeses: 36,
    })
  })

  it('should handle termination one day after the anniversary', () => {
    const periodo = calculateWorkPeriod(d('2020-01-15'), d('2023-01-16'))
    expect(periodo.anos).toBe(3)
    expect(periodo.meses).toBe(0)
    expect(periodo.dias).toBe(1)
  })

  it('should handle termination one day before the anniversary', () => {
    // Regressao: antes devolvia 2 anos, 0 meses e 364 dias, e um totalMeses
    // de 25 em vez de 36 — erro direto no 13o e nas ferias proporcionais.
    expect(calculateWorkPeriod(d('2020-01-15'), d('2023-01-14'))).toEqual({
      anos: 2,
      meses: 11,
      dias: 30,
      totalDias: 1095,
      totalMeses: 36,
    })
  })

  it('should count an extra month from 15 remaining days (regra dos 15 dias)', () => {
    expect(
      calculateWorkPeriod(d('2023-01-01'), d('2023-01-15')).totalMeses,
    ).toBe(0)
    expect(
      calculateWorkPeriod(d('2023-01-01'), d('2023-01-16')).totalMeses,
    ).toBe(1)
  })

  it('should handle a leap-day admission', () => {
    expect(calculateWorkPeriod(d('2020-02-29'), d('2021-02-28'))).toEqual({
      anos: 0,
      meses: 11,
      dias: 30,
      totalDias: 365,
      totalMeses: 12,
    })
  })

  it('should handle month-end admission rolling over a short month', () => {
    const periodo = calculateWorkPeriod(d('2023-01-31'), d('2023-02-28'))
    expect(periodo.anos).toBe(0)
    expect(periodo.meses).toBe(0)
    expect(periodo.dias).toBe(28)
  })

  it('should return a zeroed period when both dates are the same', () => {
    expect(calculateWorkPeriod(d('2023-01-01'), d('2023-01-01'))).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
      totalDias: 0,
      totalMeses: 0,
    })
  })
})

describe('calculateRescisionBenefits', () => {
  it('should calculate all benefits for demissao-sem-justa-causa', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2021-01-01'),
      dataRescisao: d('2023-01-16'),
      tipoRescisao: 'demissao-sem-justa-causa',
      diasAviso: 0,
      feriasVencidas: 1,
      saqueAniversario: false,
      saldoFGTS: 5000,
    }
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    const verbas = calculateRescisionBenefits(dados, periodo)

    // Saldo salario: 3000 / 30 * 16 = 1600
    expect(verbas.saldoSalario).toBe(1600)
    // Aviso previo: 2 anos trabalhados -> 30 + 6 = 36 dias -> (3000 / 30) * 36 = 3600
    expect(verbas.avisoPrevio).toBe(3600)
    // 13o salario: Jan 16 -> 1 mes (>= 15 dias) -> (3000 / 12) * 1 = 250
    expect(verbas.decimoTerceiro).toBe(250)
    // Ferias vencidas: 1 periodo -> 3000 * 4/3 = 4000
    expect(verbas.feriasVencidas).toBe(4000)
    // Ferias proporcionais: periodo tem 2 anos, 0 meses, 15 dias -> 1 mes proporcional -> (3000 / 12) * 1 * 4/3 = 333.333...
    expect(verbas.feriasProporcionais).toBeCloseTo(333.33, 2)
    // Multa FGTS: 40% de 5000 = 2000
    expect(verbas.multaFGTS).toBe(2000)
    // Total: soma de todas as verbas
    const soma =
      verbas.saldoSalario +
      verbas.avisoPrevio +
      verbas.decimoTerceiro +
      verbas.feriasVencidas +
      verbas.feriasProporcionais +
      verbas.multaFGTS
    expect(verbas.total).toBeCloseTo(soma, 2)
  })

  it('should zero out penalty, notice and proportional benefits for demissao-justa-causa', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2021-01-01'),
      dataRescisao: d('2023-01-16'),
      tipoRescisao: 'demissao-justa-causa',
      diasAviso: 0,
      feriasVencidas: 1,
      saqueAniversario: false,
      saldoFGTS: 5000,
    }
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    const verbas = calculateRescisionBenefits(dados, periodo)

    expect(verbas.saldoSalario).toBe(1600)
    expect(verbas.avisoPrevio).toBe(0)
    expect(verbas.decimoTerceiro).toBe(0)
    expect(verbas.feriasProporcionais).toBe(0)
    expect(verbas.multaFGTS).toBe(0)
    expect(verbas.feriasVencidas).toBe(4000)
    expect(verbas.total).toBe(5600)
  })

  it('should calculate pedido-demissao without notice and FGTS penalty', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2022-01-01'),
      dataRescisao: d('2023-01-16'),
      tipoRescisao: 'pedido-demissao',
      diasAviso: 0,
      feriasVencidas: 0,
      saqueAniversario: false,
      saldoFGTS: 4000,
    }
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    const verbas = calculateRescisionBenefits(dados, periodo)

    expect(verbas.saldoSalario).toBe(1600)
    expect(verbas.avisoPrevio).toBe(0)
    expect(verbas.decimoTerceiro).toBe(250)
    expect(verbas.feriasVencidas).toBe(0)
    expect(verbas.feriasProporcionais).toBeCloseTo(333.33, 2)
    expect(verbas.multaFGTS).toBe(0)
    expect(verbas.total).toBeCloseTo(1600 + 250 + 333.33, 2)
  })

  it('should apply 50% notice and 20% penalty for acordo', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2021-01-01'),
      dataRescisao: d('2023-01-16'),
      tipoRescisao: 'acordo',
      diasAviso: 0,
      feriasVencidas: 0,
      saqueAniversario: false,
      saldoFGTS: 5000,
    }
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    const verbas = calculateRescisionBenefits(dados, periodo)

    // Aviso previo 36 dias * 0.5 = 18 dias -> (3000 / 30) * 18 = 1800
    expect(verbas.avisoPrevio).toBe(1800)
    // Multa FGTS 20% de 5000 = 1000
    expect(verbas.multaFGTS).toBe(1000)
  })
})

describe('Invalid dates and loop safety (DoS prevention)', () => {
  it('should return 0 when calculateCompleteYears receives Invalid Date or NaN without looping', () => {
    const invalidDate = new Date('invalid')
    const validDate = d('2023-01-01')

    expect(calculateCompleteYears(invalidDate, validDate)).toBe(0)
    expect(calculateCompleteYears(validDate, invalidDate)).toBe(0)
    expect(calculateCompleteYears(invalidDate, invalidDate)).toBe(0)
    expect(calculateCompleteYears(null, validDate)).toBe(0)
  })

  it('should return 0 when calculateCompleteMonths receives Invalid Date or NaN without looping', () => {
    const invalidDate = new Date('invalid')
    const validDate = d('2023-01-01')

    expect(calculateCompleteMonths(invalidDate, validDate)).toBe(0)
    expect(calculateCompleteMonths(validDate, invalidDate)).toBe(0)
    expect(calculateCompleteMonths(invalidDate, invalidDate)).toBe(0)
    expect(calculateCompleteMonths(null, validDate)).toBe(0)
  })

  it('should return 0 when calculateRemainingDays receives Invalid Date or NaN', () => {
    const invalidDate = new Date('invalid')
    const validDate = d('2023-01-01')

    expect(calculateRemainingDays(invalidDate, validDate)).toBe(0)
    expect(calculateRemainingDays(validDate, invalidDate)).toBe(0)
    expect(calculateRemainingDays(null, validDate)).toBe(0)
  })

  it('should safely return zeroed period when calculateWorkPeriod receives Invalid Date', () => {
    const invalidDate = new Date('invalid')
    const validDate = d('2023-01-01')

    expect(calculateWorkPeriod(invalidDate, validDate)).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
      totalDias: 0,
      totalMeses: 0,
    })
    expect(calculateWorkPeriod(validDate, invalidDate)).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
      totalDias: 0,
      totalMeses: 0,
    })
    expect(calculateWorkPeriod(null, undefined)).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
      totalDias: 0,
      totalMeses: 0,
    })
  })

  describe('validateDates DOM validation', () => {
    let originalAlert

    beforeEach(() => {
      document.body.innerHTML = `
        <input type="text" id="dataAdmissao" value="" />
        <input type="text" id="dataRescisao" value="" />
      `
      originalAlert = window.alert
      window.alert = jest.fn()
    })

    afterEach(() => {
      window.alert = originalAlert
    })

    it('should reject malformed or non-ISO dates and alert user', () => {
      document.getElementById('dataAdmissao').value = '31/12/2024'
      document.getElementById('dataRescisao').value = '2025-01-15'

      const result = validateDates()
      expect(result).toBe(false)
      expect(window.alert).toHaveBeenCalledWith(
        'Por favor, informe datas válidas para admissão e rescisão.',
      )
    })

    it('should reject when dataRescisao is invalid date', () => {
      document.getElementById('dataAdmissao').value = '2024-01-01'
      document.getElementById('dataRescisao').value = 'data-invalida'

      const result = validateDates()
      expect(result).toBe(false)
      expect(window.alert).toHaveBeenCalledWith(
        'Por favor, informe datas válidas para admissão e rescisão.',
      )
    })

    it('should reject when dataAdmissao >= dataRescisao', () => {
      document.getElementById('dataAdmissao').value = '2024-05-10'
      document.getElementById('dataRescisao').value = '2024-05-10'

      const result = validateDates()
      expect(result).toBe(false)
      expect(window.alert).toHaveBeenCalledWith(
        'Data de rescisão deve ser posterior à data de admissão',
      )
    })

    it('should accept valid dates where rescisao is within 1 year future', () => {
      document.getElementById('dataAdmissao').value = '2023-01-01'
      document.getElementById('dataRescisao').value = '2024-01-01'

      const result = validateDates()
      expect(result).toBe(true)
      expect(window.alert).not.toHaveBeenCalled()
    })
  })
})

describe('formatWorkPeriod', () => {
  it('should use the singular for counts of one', () => {
    expect(formatWorkPeriod({ anos: 1, meses: 1, dias: 1 })).toBe(
      '1 ano, 1 mês e 1 dia',
    )
  })

  it('should use the plural for zero and for more than one', () => {
    expect(formatWorkPeriod({ anos: 0, meses: 10, dias: 27 })).toBe(
      '0 anos, 10 meses e 27 dias',
    )
  })
})

describe('formatVacationDueNote', () => {
  it('should agree in number with a single period', () => {
    expect(formatVacationDueNote(1)).toBe(
      'Considerado 1 período de férias vencidas',
    )
  })

  it('should format fractional periods with a decimal comma', () => {
    expect(formatVacationDueNote(1.5)).toBe(
      'Considerados 1,5 períodos de férias vencidas',
    )
  })
})

describe('datas vindas de <input type="date"> (fuso horário)', () => {
  const preencher = (admissao, rescisao) => {
    document.body.innerHTML = `
      <input id="salario" value="4.500,00" />
      <input type="date" id="dataAdmissao" value="${admissao}" />
      <input type="date" id="dataRescisao" value="${rescisao}" />
      <select id="tipoRescisao">
        <option value="demissao-sem-justa-causa" selected></option>
      </select>
      <input id="diasAviso" value="0" />
      <input id="feriasVencidas" value="0" />
      <input type="checkbox" id="saqueAniversario" />
      <input id="saldoFGTS" value="" />
    `
  }

  const calcular = (admissao, rescisao) => {
    preencher(admissao, rescisao)
    const dados = collectFormData()
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    return { periodo, verbas: calculateRescisionBenefits(dados, periodo) }
  }

  it('should pay 20 days of salary balance for a rescisão on 20/11/2026', () => {
    // Regressão: no Brasil a data virava 19/11 e o saldo saía R$ 2.850,00
    const { periodo, verbas } = calcular('2022-03-10', '2026-11-20')
    expect(verbas.saldoSalario).toBe(3000)
    expect(periodo).toMatchObject({ anos: 4, meses: 8, dias: 10 })
  })

  it('should keep a rescisão on the 1st inside its own month', () => {
    // Regressão: 01/11 virava 31/10, com saldo de 31 dias
    const { verbas } = calcular('2022-03-10', '2026-11-01')
    expect(verbas.saldoSalario).toBe(150)
    expect(verbas.decimoTerceiro).toBe((4500 / 12) * 10)
  })

  it('should count the 13º month on a rescisão on the 15th', () => {
    // Regressão: o dia 15 virava 14 e o mês deixava de contar
    const { verbas } = calcular('2022-03-10', '2026-11-15')
    expect(verbas.decimoTerceiro).toBe((4500 / 12) * 11)
  })

  it('should not add a 13º month for an admission on the 1st of a month', () => {
    // Regressão: 01/05 virava 30/04 e o 13º saía com um mês a mais
    const { verbas, periodo } = calcular('2026-05-01', '2026-11-20')
    expect(verbas.decimoTerceiro).toBe((4500 / 12) * 7)
    expect(periodo).toMatchObject({ anos: 0, meses: 6, dias: 19 })
  })

  it('should add the extra notice days on the exact anniversary', () => {
    const { periodo, verbas } = calcular('2024-03-01', '2026-03-01')
    expect(periodo).toMatchObject({ anos: 2, meses: 0, dias: 0 })
    expect(verbas.avisoPrevio).toBe(5400)
  })

  it('should close whole months across the start of daylight saving time', () => {
    // Em 04/11/2018 a meia-noite não existiu em São Paulo: o cursor passava
    // para 1h e o mês seguinte deixava de fechar (1 mês e 30 dias)
    const { periodo } = calcular('2018-10-04', '2018-12-04')
    expect(periodo).toEqual({
      anos: 0,
      meses: 2,
      dias: 0,
      totalDias: 61,
      totalMeses: 2,
    })
  })

  it.each([
    // [admissão, rescisão, 13º, férias proporcionais + 1/3]
    ['2026-11-20', '2026-11-30', 0, 0],
    ['2023-02-15', '2023-02-28', 0, 0],
    ['2024-02-16', '2024-02-29', 0, 0],
    ['2026-11-01', '2026-11-15', 375, 500],
    ['2026-01-17', '2026-01-31', 375, 500],
  ])(
    'should pay the avos from %s to %s',
    (admissao, rescisao, decimoTerceiro, ferias) => {
      const { verbas } = calcular(admissao, rescisao)
      expect(verbas.decimoTerceiro).toBe(decimoTerceiro)
      expect(verbas.feriasProporcionais).toBeCloseTo(ferias, 2)
    },
  )

  describe('datas padrão', () => {
    beforeEach(() => {
      // 23h30 locais: no Brasil já é o dia seguinte em UTC
      jest.useFakeTimers({ now: new Date(2026, 10, 20, 23, 30) })
      preencher('', '')
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it.each([
      ['initializeCalculator', initializeCalculator],
      ['setDefaultDates', setDefaultDates],
    ])(
      '%s should fill today by the local calendar',
      (_nome, preencherDatas) => {
        preencherDatas()
        expect(document.getElementById('dataRescisao').value).toBe('2026-11-20')
        expect(document.getElementById('dataAdmissao').value).toBe('2025-11-20')
      },
    )
  })
})

describe('avosDecimoTerceiro', () => {
  it.each([
    // [caso, admissão, rescisão, avos]
    ['11 dias no mês de admissão', '2026-11-20', '2026-11-30', 0],
    ['14 dias em fevereiro de 28', '2023-02-15', '2023-02-28', 0],
    ['14 dias em fevereiro de 29', '2024-02-16', '2024-02-29', 0],
    ['15 dias em fevereiro de 28', '2023-02-14', '2023-02-28', 1],
    ['15 dias em fevereiro de 29', '2024-02-15', '2024-02-29', 1],
    ['14 dias em mês de 31', '2026-01-18', '2026-01-31', 0],
    ['15 dias em mês de 31', '2026-01-17', '2026-01-31', 1],
    ['14 dias no meio do mês', '2026-11-05', '2026-11-18', 0],
    ['15 dias no meio do mês', '2026-11-05', '2026-11-19', 1],
    [
      'mês de admissão curto e rescisão no dia 15',
      '2026-10-18',
      '2026-11-15',
      1,
    ],
    ['mês de admissão com 15 dias', '2026-10-17', '2026-11-14', 1],
    ['os dois meses de ponta com 15 dias', '2026-10-17', '2026-11-15', 2],
    ['rescisão no último dia do ano', '2026-01-01', '2026-12-31', 12],
    ['admissão em ano anterior', '2025-12-01', '2026-01-14', 0],
    ['admissão em ano anterior, dia 15', '2025-12-20', '2026-01-15', 1],
    ['começo do horário de verão', '2018-10-21', '2018-11-04', 0],
    ['admissão e rescisão no mesmo dia', '2026-11-20', '2026-11-20', 0],
    ['rescisão antes da admissão', '2026-11-20', '2026-11-19', 0],
  ])('%s: %s a %s', (_caso, admissao, rescisao, avos) => {
    expect(avosDecimoTerceiro(d(admissao), d(rescisao))).toBe(avos)
  })

  it('should ignore the time of day', () => {
    expect(
      avosDecimoTerceiro(
        new Date(2026, 10, 16, 23, 59),
        new Date(2026, 10, 30, 0, 0),
      ),
    ).toBe(1)
  })

  it('should return 0 for invalid dates', () => {
    expect(avosDecimoTerceiro(new Date(NaN), d('2026-11-30'))).toBe(0)
    expect(avosDecimoTerceiro(d('2026-11-01'), null)).toBe(0)
  })
})

describe('avosFeriasProporcionais', () => {
  it.each([
    // [caso, admissão, rescisão, avos]
    ['15 dias no começo do mês', '2026-11-01', '2026-11-15', 1],
    ['15 dias no fim do mês de 31', '2026-01-17', '2026-01-31', 1],
    ['14 dias no começo do mês', '2026-11-01', '2026-11-14', 0],
    ['14 dias no fim do mês de 31', '2026-01-18', '2026-01-31', 0],
    ['14 dias em fevereiro de 28', '2023-02-15', '2023-02-28', 0],
    ['15 dias em fevereiro de 28', '2023-02-14', '2023-02-28', 1],
    ['14 dias em fevereiro de 29', '2024-02-16', '2024-02-29', 0],
    ['15 dias em fevereiro de 29', '2024-02-15', '2024-02-29', 1],
    ['um mês fechado', '2026-11-01', '2026-11-30', 1],
    ['um mês e 14 dias', '2026-01-01', '2026-02-14', 1],
    ['um mês e 15 dias', '2026-01-01', '2026-02-15', 2],
    ['fração de 14 dias atravessando o mês', '2026-11-20', '2026-12-03', 0],
    ['fração de 15 dias atravessando o mês', '2026-11-20', '2026-12-04', 1],
    ['período que atravessa o ano, 3 meses', '2025-11-10', '2026-02-09', 3],
    ['período que atravessa o ano, 14 dias', '2025-11-10', '2026-02-23', 3],
    ['período que atravessa o ano, 15 dias', '2025-11-10', '2026-02-24', 4],
    ['11 meses e 14 dias', '2025-03-10', '2026-02-23', 11],
    ['11 meses e 15 dias', '2025-03-10', '2026-02-24', 12],
    ['último dia do período aquisitivo', '2025-03-10', '2026-03-09', 12],
    ['aniversário abre um novo período', '2025-03-10', '2026-03-10', 0],
    ['15 dias no segundo período', '2025-03-10', '2026-03-24', 1],
    ['14 dias no segundo período', '2025-03-10', '2026-03-23', 0],
    ['admissão no dia 31, depois de fevereiro', '2026-01-31', '2026-04-13', 2],
    ['admissão no dia 31, sem deslocar o dia', '2026-01-31', '2026-04-14', 3],
    ['admissão em 29/02, fim do período', '2024-02-29', '2025-02-28', 12],
    ['admissão em 29/02, novo período', '2024-02-29', '2025-03-15', 1],
    ['começo do horário de verão', '2018-10-21', '2018-11-04', 1],
    ['admissão e rescisão no mesmo dia', '2026-11-20', '2026-11-20', 0],
    ['rescisão antes da admissão', '2026-11-20', '2026-11-19', 0],
  ])('%s: %s a %s', (_caso, admissao, rescisao, avos) => {
    expect(avosFeriasProporcionais(d(admissao), d(rescisao))).toBe(avos)
  })

  it('should ignore the time of day', () => {
    expect(
      avosFeriasProporcionais(
        new Date(2026, 10, 1, 23, 59),
        new Date(2026, 10, 15, 0, 0),
      ),
    ).toBe(1)
  })

  it('should not mutate its arguments', () => {
    const admissao = d('2025-01-31')
    const rescisao = d('2026-04-14')
    avosFeriasProporcionais(admissao, rescisao)
    expect(admissao).toEqual(d('2025-01-31'))
    expect(rescisao).toEqual(d('2026-04-14'))
  })

  it('should return 0 for invalid dates', () => {
    expect(avosFeriasProporcionais(new Date(NaN), d('2026-11-30'))).toBe(0)
    expect(avosFeriasProporcionais(d('2026-11-01'), undefined)).toBe(0)
  })
})
