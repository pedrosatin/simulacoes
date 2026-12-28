const {
  calculateWorkPeriod,
  calculateSalaryBalance,
  calculatePriorNotice,
  calculateFGTSPenalty,
  calculateProportionalVacation,
  calculateVacationDue,
  calculateThirteenthSalary,
  avosDecimoTerceiro,
  avosFeriasProporcionais,
  avosDecimoTerceiroAteOFim,
  diasProjecaoAviso,
  projectedExitDate,
  vacationSummary,
  vacationNotes,
  calculateRescisionBenefits,
  validateDates,
  collectFormData,
  initializeCalculator,
  setDefaultDates,
  syncFeriasDobraUI,
  countFeriasForaDoPrazo,
  formatWorkPeriod,
  formatVacationDueNote,
  updateObservations,
  CONSTANTS,
} = require('./rescisao-trabalhista.js')
const { diasDeFeriasPorFaltas } = require('../js/folha.js')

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
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(3000)
  })

  it('should correctly calculate the salary balance for a rescision on the last day of a 28-day month (February)', () => {
    const dados = {
      salario: 3000,
      dataRescisao: new Date(2023, 1, 28), // Feb 28
    }
    const result = calculateSalaryBalance(dados)
    expect(result).toBe(3000)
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

  it('should pay only the days since admission when hired in the same month', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: new Date(2026, 5, 28),
      dataRescisao: new Date(2026, 5, 30),
    }
    expect(calculateSalaryBalance(dados)).toBe(300)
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

  it('should link to the seguro-desemprego calculator only without just cause', () => {
    const link = () => document.querySelector('#observacoes a')
    observacoes('demissao-sem-justa-causa', false)
    expect(link().getAttribute('href')).toBe('../seguro-desemprego/')
    for (const tipo of ['demissao-justa-causa', 'pedido-demissao', 'acordo']) {
      observacoes(tipo, false)
      expect(link()).toBeNull()
    }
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
  // Pedido de demissão não projeta o aviso: os casos isolam a regra dos avos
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
      tipoRescisao: 'pedido-demissao',
      salario: 1200,
      dataAdmissao: new Date(2023, 0, 1), // Jan 1st
      dataRescisao: new Date(2023, 1, 15), // Feb 15th
    }
    // Expected: 2 months (Jan, Feb). 1200 / 12 * 2 = 200
    expect(calculateThirteenthSalary(dados)).toBe(200)
  })

  it('should NOT count the month if hired and fired in the same year, and fired on the 14th or earlier', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 1200,
      dataAdmissao: new Date(2023, 0, 1), // Jan 1st
      dataRescisao: new Date(2023, 1, 14), // Feb 14th
    }
    // Expected: 1 month (Jan). Feb has < 15 days. 1200 / 12 * 1 = 100
    expect(calculateThirteenthSalary(dados)).toBe(100)
  })

  it('should count the month if hired in a previous year, and fired on the 15th or later', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 1200,
      dataAdmissao: new Date(2022, 5, 10), // Jun 10, previous year
      dataRescisao: new Date(2023, 2, 15), // Mar 15th
    }
    // Expected: 3 months (Jan, Feb, Mar). 1200 / 12 * 3 = 300
    expect(calculateThirteenthSalary(dados)).toBe(300)
  })

  it('should NOT count the month if hired in a previous year, and fired on the 14th or earlier', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 1200,
      dataAdmissao: new Date(2022, 5, 10), // Jun 10, previous year
      dataRescisao: new Date(2023, 2, 14), // Mar 14th
    }
    // Expected: 2 months (Jan, Feb). 1200 / 12 * 2 = 200
    expect(calculateThirteenthSalary(dados)).toBe(200)
  })

  it('should return 0 if hired and fired in the same month with less than 15 days worked', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 1200,
      dataAdmissao: new Date(2023, 5, 1), // Jun 1st
      dataRescisao: new Date(2023, 5, 14), // Jun 14th
    }
    // Expected: 0 months. 1200 / 12 * 0 = 0
    expect(calculateThirteenthSalary(dados)).toBe(0)
  })

  it('should return correct proportional value if hired late in the year', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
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

  it('should not pay notice to the employee on pedido-demissao with worked days', () => {
    const dados = {
      tipoRescisao: 'pedido-demissao',
      salario: 3000,
      diasAviso: 10,
    }
    const periodo = { anos: 2 }
    expect(calculatePriorNotice(dados, periodo)).toBe(0)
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
  // Pedido de demissão não projeta o aviso: os casos isolam a regra dos avos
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
      tipoRescisao: 'pedido-demissao',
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
      tipoRescisao: 'pedido-demissao',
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
      tipoRescisao: 'pedido-demissao',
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
      tipoRescisao: 'pedido-demissao',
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
      dataAdmissao: d('2020-03-01'), // 3 períodos fechados antes da saída
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 0,
    }
    expect(calculateVacationDue(dados)).toBe(0)
  })

  it('should correctly calculate for 1 period of vacation due', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'), // 3 períodos fechados antes da saída
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 1,
    }
    // 3000 + 1/3 of 3000 (1000) = 4000
    expect(calculateVacationDue(dados)).toBe(4000)
  })

  it('should correctly calculate for multiple periods of vacation due', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'), // 3 períodos fechados antes da saída
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 2,
    }
    // 6000 + 1/3 of 6000 (2000) = 8000
    expect(calculateVacationDue(dados)).toBe(8000)
  })

  it('should correctly calculate for fractional periods of vacation due', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'), // 3 períodos fechados antes da saída
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 1.5,
    }
    // 4500 + 1/3 of 4500 (1500) = 6000
    expect(calculateVacationDue(dados)).toBe(6000)
  })

  it('sem períodos fora do prazo, mantém o pagamento simples', () => {
    const dados = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'),
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 2,
      feriasForaDoPrazo: 0,
    }
    expect(calculateVacationDue(dados)).toBe(8000)
  })

  it('aplica dobra só nos períodos marcados fora do prazo', () => {
    const base = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'),
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 2,
    }
    expect(calculateVacationDue({ ...base, feriasForaDoPrazo: 1 })).toBe(12000)
    expect(calculateVacationDue({ ...base, feriasForaDoPrazo: 2 })).toBe(16000)
  })

  it('com 0 períodos vencidos, dobra não altera o total', () => {
    expect(
      calculateVacationDue({
        salario: 3000,
        dataAdmissao: d('2020-03-01'),
        dataRescisao: d('2023-06-15'),
        feriasVencidas: 0,
        feriasForaDoPrazo: 2,
      }),
    ).toBe(0)
  })

  it('não dobra além dos períodos efetivamente pagos', () => {
    expect(
      calculateVacationDue({
        salario: 3000,
        dataAdmissao: d('2020-03-01'),
        dataRescisao: d('2023-06-15'),
        feriasVencidas: 1,
        feriasForaDoPrazo: 2,
      }),
    ).toBe(8000)
  })

  it('ignora fração: só períodos cheios entram em dobro', () => {
    const base = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'),
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 2,
    }
    expect(calculateVacationDue({ ...base, feriasForaDoPrazo: 1.9 })).toBe(
      12000,
    )
    expect(calculateVacationDue({ ...base, feriasForaDoPrazo: 0.9 })).toBe(8000)
  })

  it('não dobra a fração de vencidasAnteriores', () => {
    // 1,5 informadas com ≥2 anteriores: teto da dobra é floor(1,5)=1
    const dados = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'),
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 1.5,
      feriasForaDoPrazo: 2,
    }
    expect(vacationSummary(dados).vencidasAnteriores).toBe(1.5)
    expect(calculateVacationDue(dados)).toBe(10000)
    expect(vacationNotes(dados)).toContain(
      '1 período de férias vencidas em dobro (CLT, art. 137): prazo de concessão ultrapassado',
    )
  })

  it('anota a dobra só quando há período fora do prazo', () => {
    const base = {
      salario: 3000,
      dataAdmissao: d('2020-03-01'),
      dataRescisao: d('2023-06-15'),
      feriasVencidas: 2,
    }
    expect(vacationNotes({ ...base, feriasForaDoPrazo: 0 })).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/em dobro/)]),
    )
    expect(vacationNotes({ ...base, feriasForaDoPrazo: 1 })).toContain(
      '1 período de férias vencidas em dobro (CLT, art. 137): prazo de concessão ultrapassado',
    )
    expect(vacationNotes({ ...base, feriasForaDoPrazo: 1.7 })).toContain(
      '1 período de férias vencidas em dobro (CLT, art. 137): prazo de concessão ultrapassado',
    )
  })

  it('não dobra o período que fecha na própria saída', () => {
    // 1 anterior + 1 fechado na saída; 3 informados e 3 marcados → dobra só 1
    const dados = {
      salario: 3000,
      dataAdmissao: d('2021-01-01'),
      dataRescisao: d('2022-12-31'),
      feriasVencidas: 3,
      feriasForaDoPrazo: 3,
    }
    expect(vacationSummary(dados)).toMatchObject({
      vencidasAnteriores: 1,
      periodosFechadosNaSaida: 1,
      salariosVencidas: 2,
    })
    expect(calculateVacationDue(dados)).toBe(12000)
    expect(vacationNotes(dados)).toContain(
      '1 período de férias vencidas em dobro (CLT, art. 137): prazo de concessão ultrapassado',
    )
  })
})

describe('syncFeriasDobraUI', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <form id="rescisaoForm">
        <input id="feriasVencidas" value="" />
        <div id="feriasDobraField" hidden>
          <div id="feriasDobraLista"></div>
        </div>
        <button type="reset">Limpar</button>
      </form>
    `
  })

  it('marca um período, Limpar desmarca, e reduzir de 2 para 1 descarta a 2ª marca', () => {
    const input = document.getElementById('feriasVencidas')
    input.value = '2'
    syncFeriasDobraUI()
    expect(
      document.querySelectorAll('#feriasDobraLista input[type="checkbox"]'),
    ).toHaveLength(2)
    expect(
      [...document.querySelectorAll('#feriasDobraLista label')].map((el) =>
        el.textContent.trim(),
      ),
    ).toEqual(['Período 1', 'Período 2'])

    document.getElementById('feriasDobra1').checked = true
    document.getElementById('feriasDobra2').checked = true
    expect(countFeriasForaDoPrazo()).toBe(2)

    document.getElementById('rescisaoForm').reset()
    syncFeriasDobraUI()
    expect(countFeriasForaDoPrazo()).toBe(0)
    expect(document.getElementById('feriasDobraField').hidden).toBe(true)

    input.value = '2'
    syncFeriasDobraUI()
    document.getElementById('feriasDobra1').checked = true
    document.getElementById('feriasDobra2').checked = true
    input.value = '1'
    syncFeriasDobraUI()
    expect(
      document.querySelectorAll('#feriasDobraLista input[type="checkbox"]'),
    ).toHaveLength(1)
    expect(document.getElementById('feriasDobra1').checked).toBe(true)
    expect(document.getElementById('feriasDobra2')).toBeNull()
    expect(countFeriasForaDoPrazo()).toBe(1)
  })
})

describe('calculateWorkPeriod', () => {
  // Conta pelos aniversários mensais da admissão, como os avos de férias, e
  // com o dia da rescisão trabalhado (o saldo de salário também paga esse dia)
  it.each([
    // [caso, admissão, rescisão, anos, meses, dias]
    ['anos, meses e dias', '2022-06-10', '2023-08-25', 1, 2, 16],
    ['véspera do aniversário fecha o ano', '2020-01-15', '2023-01-14', 3, 0, 0],
    ['dia do aniversário', '2020-01-15', '2023-01-15', 3, 0, 1],
    ['dia seguinte ao aniversário', '2020-01-15', '2023-01-16', 3, 0, 2],
    ['admissão em 29/02', '2020-02-29', '2021-02-28', 1, 0, 0],
    ['admissão em 29/02, um dia antes', '2020-02-29', '2021-02-27', 0, 11, 30],
    // 31/01 a 28/02: o mês fecha em 01/03 (CC, art. 132, § 3º), como nos avos
    ['admissão no dia 31 e fevereiro', '2023-01-31', '2023-02-28', 0, 1, 0],
    ['admissão no dia 31, um dia antes', '2023-01-31', '2023-02-27', 0, 0, 28],
    ['mesmo dia', '2023-01-01', '2023-01-01', 0, 0, 1],
  ])('%s: %s a %s', (_caso, admissao, rescisao, anos, meses, dias) => {
    expect(calculateWorkPeriod(d(admissao), d(rescisao))).toEqual({
      anos,
      meses,
      dias,
    })
  })

  it('should agree with the vacation avos on a month-end admission', () => {
    // Regressão: o período dizia 0 meses e 28 dias, e as férias já pagavam 1/12
    expect(calculateWorkPeriod(d('2023-01-31'), d('2023-02-28')).meses).toBe(1)
    expect(avosFeriasProporcionais(d('2023-01-31'), d('2023-02-28'))).toBe(1)
  })

  it('should give the extra notice days once the last day of the year is worked', () => {
    // 15/01/2020 a 14/01/2023 são 3 anos completos: 30 + 9 = 39 dias de aviso
    const dados = {
      tipoRescisao: 'demissao-sem-justa-causa',
      salario: 3000,
      diasAviso: 0,
    }
    const periodo = calculateWorkPeriod(d('2020-01-15'), d('2023-01-14'))
    expect(calculatePriorNotice(dados, periodo)).toBe(3900)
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
    // Aviso indenizado de 36 dias projeta a saída de 16/01 para 21/02/2023
    // 13o salario: janeiro inteiro e 21 dias de fevereiro -> 2/12 -> 500
    expect(verbas.decimoTerceiro).toBe(500)
    // Ferias vencidas: 1 periodo -> 3000 * 4/3 = 4000
    expect(verbas.feriasVencidas).toBe(4000)
    // Ferias proporcionais: 01/01 a 21/02 -> 1 mes e 21 dias -> 2/12 -> 500 * 4/3
    expect(verbas.feriasProporcionais).toBeCloseTo(666.67, 2)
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
  it('should safely return zeroed period when calculateWorkPeriod receives Invalid Date', () => {
    const invalidDate = new Date('invalid')
    const validDate = d('2023-01-01')

    expect(calculateWorkPeriod(invalidDate, validDate)).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
    })
    expect(calculateWorkPeriod(validDate, invalidDate)).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
    })
    expect(calculateWorkPeriod(null, undefined)).toEqual({
      anos: 0,
      meses: 0,
      dias: 0,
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
  // Pedido de demissão por padrão: sem aviso projetado, o 13º e as férias
  // dependem só das duas datas
  const preencher = (admissao, rescisao, tipo = 'pedido-demissao') => {
    document.body.innerHTML = `
      <input id="salario" value="4.500,00" />
      <input type="date" id="dataAdmissao" value="${admissao}" />
      <input type="date" id="dataRescisao" value="${rescisao}" />
      <select id="tipoRescisao">
        <option value="${tipo}" selected></option>
      </select>
      <input id="diasAviso" value="0" />
      <input id="feriasVencidas" value="0" />
      <input type="checkbox" id="saqueAniversario" />
      <input id="saldoFGTS" value="" />
    `
  }

  const calcular = (admissao, rescisao, tipo) => {
    preencher(admissao, rescisao, tipo)
    const dados = collectFormData()
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    return { periodo, verbas: calculateRescisionBenefits(dados, periodo) }
  }

  it('should pay 20 days of salary balance for a rescisão on 20/11/2026', () => {
    // Regressão: no Brasil a data virava 19/11 e o saldo saía R$ 2.850,00
    const { periodo, verbas } = calcular('2022-03-10', '2026-11-20')
    expect(verbas.saldoSalario).toBe(3000)
    expect(periodo).toMatchObject({ anos: 4, meses: 8, dias: 11 })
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
    expect(periodo).toMatchObject({ anos: 0, meses: 6, dias: 20 })
  })

  it('should add the extra notice days on the exact anniversary', () => {
    const { periodo, verbas } = calcular(
      '2024-03-01',
      '2026-03-01',
      'demissao-sem-justa-causa',
    )
    expect(periodo).toMatchObject({ anos: 2, meses: 0, dias: 1 })
    expect(verbas.avisoPrevio).toBe(5400)
  })

  it('should close whole months across the start of daylight saving time', () => {
    // Em 04/11/2018 a meia-noite não existiu em São Paulo: o cursor passava
    // para 1h e o mês seguinte deixava de fechar (1 mês e 30 dias)
    const { periodo } = calcular('2018-10-04', '2018-12-04')
    expect(periodo).toEqual({
      anos: 0,
      meses: 2,
      dias: 1,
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

describe('aviso prévio indenizado projeta o contrato (CLT, art. 487, § 1º)', () => {
  // 10/03/2020 a 29/03/2023: 3 anos e 20 dias -> aviso de 30 + 3 x 3 = 39 dias
  const base = {
    salario: 3000,
    dataAdmissao: d('2020-03-10'),
    dataRescisao: d('2023-03-29'),
    diasAviso: 0,
    feriasVencidas: 0,
    saqueAniversario: false,
    saldoFGTS: 0,
  }
  const calcular = (dados) =>
    calculateRescisionBenefits(
      dados,
      calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao),
    )

  it('should project 39 days and add avos on demissão sem justa causa', () => {
    const dados = { ...base, tipoRescisao: 'demissao-sem-justa-causa' }
    // 29/03 + 39 dias = 07/05/2023
    expect(projectedExitDate(dados)).toEqual(d('2023-05-07'))
    const verbas = calcular(dados)
    expect(verbas.avisoPrevio).toBe(3900)
    // 13º: jan a abr inteiros; 7 dias de maio não fecham o mês -> 4/12
    // (sem a projeção: jan a mar -> 3/12 = 750)
    expect(verbas.decimoTerceiro).toBe(1000)
    // Férias: 10/03 a 07/05 -> 1 mês e 28 dias -> 2/12 -> 500 + 1/3
    // (sem a projeção: 10/03 a 29/03, 20 dias -> 1/12 = 333,33)
    expect(verbas.feriasProporcionais).toBeCloseTo(666.67, 2)
  })

  it('should project half of the notice on acordo (art. 484-A)', () => {
    const dados = { ...base, tipoRescisao: 'acordo' }
    // Metade de 39 = 19,5 dias pagos; meio dia arredonda para cima -> 20
    expect(diasProjecaoAviso(dados, 3)).toBe(20)
    expect(projectedExitDate(dados)).toEqual(d('2023-04-18'))
    const verbas = calcular(dados)
    expect(verbas.avisoPrevio).toBe(1950)
    // 13º: jan a mar e 17 dias de abril -> 4/12
    expect(verbas.decimoTerceiro).toBe(1000)
    // Férias: 10/03 a 18/04 -> 1 mês e 9 dias -> 1/12
    expect(verbas.feriasProporcionais).toBeCloseTo(333.33, 2)
  })

  it('should round the half day up on acordo when it closes a 13º avo', () => {
    // Acordo em 26/03/2023: 19,5 dias pagos. Com 20 dias a projeção vai a
    // 15/04 e abril fecha 15 dias (4/12); truncando iria a 14/04 (3/12).
    const dados = {
      ...base,
      tipoRescisao: 'acordo',
      dataRescisao: d('2023-03-26'),
    }
    expect(projectedExitDate(dados)).toEqual(d('2023-04-15'))
    expect(calcular(dados).decimoTerceiro).toBe(1000)
  })

  it.each([
    ['pedido-demissao', 0],
    ['pedido-demissao', 10],
    ['demissao-justa-causa', 0],
  ])('should not project on %s (aviso trabalhado: %i dias)', (tipo, dias) => {
    const dados = { ...base, tipoRescisao: tipo, diasAviso: dias }
    expect(projectedExitDate(dados)).toEqual(d('2023-03-29'))
  })

  it('should keep the pedido de demissão avos at the rescission date', () => {
    const verbas = calcular({ ...base, tipoRescisao: 'pedido-demissao' })
    expect(verbas.avisoPrevio).toBe(0)
    expect(verbas.decimoTerceiro).toBe(750)
    expect(verbas.feriasProporcionais).toBeCloseTo(333.33, 2)
  })

  it('should project only the notice days that were not worked', () => {
    const dados = {
      ...base,
      tipoRescisao: 'demissao-sem-justa-causa',
      diasAviso: 15,
    }
    // 39 - 15 = 24 dias indenizados: 29/03 + 24 = 22/04/2023
    expect(projectedExitDate(dados)).toEqual(d('2023-04-22'))
  })

  it('should never pay or project a negative notice', () => {
    const dados = {
      ...base,
      tipoRescisao: 'demissao-sem-justa-causa',
      diasAviso: 60,
    }
    expect(projectedExitDate(dados)).toEqual(d('2023-03-29'))
    expect(calcular(dados).avisoPrevio).toBe(0)
  })

  it('should split the 13º avos when the projection crosses the year', () => {
    const dados = {
      ...base,
      tipoRescisao: 'demissao-sem-justa-causa',
      dataAdmissao: d('2020-12-05'),
      dataRescisao: d('2023-12-10'),
    }
    // 3 anos -> 39 dias: 10/12/2023 + 39 = 18/01/2024
    expect(projectedExitDate(dados)).toEqual(d('2024-01-18'))
    // 2023 fecha 12/12; 18 dias de janeiro de 2024 somam 1/12
    expect(
      avosDecimoTerceiroAteOFim(
        dados.dataAdmissao,
        dados.dataRescisao,
        d('2024-01-18'),
      ),
    ).toBe(13)
    expect(calcular(dados).decimoTerceiro).toBe(3250)
  })

  it('should pay as vencidas the period that closes during the projection', () => {
    const dados = {
      ...base,
      tipoRescisao: 'demissao-sem-justa-causa',
      dataRescisao: d('2023-02-20'),
    }
    // 2 anos completos -> 36 dias: 20/02 + 36 = 28/03/2023, depois do
    // aniversário de 10/03. O período 10/03/2022 a 09/03/2023 fecha inteiro
    // e o novo período tem 10/03 a 28/03 (19 dias) -> 1/12
    expect(projectedExitDate(dados)).toEqual(d('2023-03-28'))
    const verbas = calcular(dados)
    expect(verbas.feriasVencidas).toBe(4000)
    expect(verbas.feriasProporcionais).toBeCloseTo(333.33, 2)
  })

  it('should note the projected date', () => {
    const notas = vacationNotes({
      ...base,
      tipoRescisao: 'demissao-sem-justa-causa',
    })
    expect(notas).toContain(
      'Data projetada pelo aviso: 07/05/2023. Os 39 dias de aviso indenizado contam no 13º e nas férias',
    )
  })

  it('should not note a projection on pedido de demissão', () => {
    const notas = vacationNotes({ ...base, tipoRescisao: 'pedido-demissao' })
    expect(notas.some((nota) => nota.startsWith('Data projetada'))).toBe(false)
  })
})

describe('período aquisitivo que fecha na saída', () => {
  // 10/03/2022 a 09/03/2023: o último dia do contrato fecha o período
  const base = {
    salario: 3000,
    dataAdmissao: d('2022-03-10'),
    dataRescisao: d('2023-03-09'),
    tipoRescisao: 'pedido-demissao',
    diasAviso: 0,
    feriasVencidas: 0,
    saqueAniversario: false,
    saldoFGTS: 0,
  }
  const calcular = (dados) =>
    calculateRescisionBenefits(
      dados,
      calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao),
    )

  it('should pay the closed period once, even if informed as vencidas', () => {
    // Antes: 1 vencida informada (4.000) + 12/12 proporcionais (4.000)
    const verbas = calcular({ ...base, feriasVencidas: 1 })
    expect(verbas.feriasVencidas).toBe(4000)
    expect(verbas.feriasProporcionais).toBe(0)
  })

  it('should pay the closed period as vencidas when none is informed', () => {
    const verbas = calcular(base)
    expect(verbas.feriasVencidas).toBe(4000)
    expect(verbas.feriasProporcionais).toBe(0)
  })

  it('should keep the older periods informed as vencidas', () => {
    // 10/03/2021 a 09/03/2023: 1 período antes do dia da rescisão + 1 na saída
    const verbas = calcular({
      ...base,
      dataAdmissao: d('2021-03-10'),
      feriasVencidas: 2,
    })
    // Antes: 2 vencidas (8.000) + 12/12 proporcionais (4.000) = 12.000
    expect(verbas.feriasVencidas).toBe(8000)
    expect(verbas.feriasProporcionais).toBe(0)
  })

  it('should cap the vencidas at the periods closed before the rescission', () => {
    const dados = {
      ...base,
      dataAdmissao: d('2021-03-10'),
      dataRescisao: d('2023-01-10'),
      feriasVencidas: 3,
    }
    expect(vacationSummary(dados)).toMatchObject({
      periodosAnteriores: 1,
      vencidasAnteriores: 1,
      periodosFechadosNaSaida: 0,
      avosProporcionais: 10,
    })
    expect(vacationNotes(dados)).toContain(
      'Férias vencidas limitadas a 1 período, os que fecharam antes do dia da rescisão',
    )
  })

  it('should pay the closed period on justa causa too (art. 146, caput)', () => {
    const verbas = calcular({ ...base, tipoRescisao: 'demissao-justa-causa' })
    expect(verbas.feriasVencidas).toBe(4000)
    expect(verbas.feriasProporcionais).toBe(0)
  })

  it('should keep 12/12 proporcionais from 11 months and 15 days', () => {
    // 10/03/2025 a 24/02/2026: o período não fechou; a fração completa 12/12
    const dados = {
      ...base,
      dataAdmissao: d('2025-03-10'),
      dataRescisao: d('2026-02-24'),
    }
    const verbas = calcular(dados)
    expect(verbas.feriasVencidas).toBe(0)
    expect(verbas.feriasProporcionais).toBe(4000)
  })

  it('should note the closed period and the ignored vencidas', () => {
    const notas = vacationNotes({ ...base, feriasVencidas: 1 })
    expect(notas).toEqual([
      'O período aquisitivo que fecha na saída entra como férias vencidas, não como proporcionais',
      'Férias vencidas não consideradas: nenhum período aquisitivo fechou antes do dia da rescisão',
      'Considerado 1 período de férias vencidas',
    ])
  })
})

describe('faltas no período aquisitivo (CLT, art. 130)', () => {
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
  ])('%i faltas dão %i dias de férias', (faltas, dias) => {
    expect(diasDeFeriasPorFaltas(faltas)).toBe(dias)
  })

  // 10/03/2022 a 09/09/2022, pedido de demissão: 6/12 de férias proporcionais.
  // Com 30 dias: 3000 / 12 x 6 = 1500 + 1/3 = 2000; a proporção do art. 130
  // multiplica esse valor por dias / 30.
  const proporcionais = (faltas) =>
    calculateProportionalVacation({
      salario: 3000,
      dataAdmissao: d('2022-03-10'),
      dataRescisao: d('2022-09-09'),
      tipoRescisao: 'pedido-demissao',
      faltas,
    })

  it.each([
    [5, 2000],
    [6, 1600],
    [14, 1600],
    [15, 1200],
    [23, 1200],
    [24, 800],
    [32, 800],
    [33, 0],
  ])('%i faltas: proporcionais de R$ %d', (faltas, valor) => {
    expect(proporcionais(faltas)).toBeCloseTo(valor, 2)
  })

  it('should reduce the period that closes at the exit, paid as vencidas', () => {
    // 10/03/2022 a 09/03/2023 com 10 faltas: 24 dias -> 3000 x 24/30 = 2400
    // + 1/3 = 3200
    const dados = {
      salario: 3000,
      dataAdmissao: d('2022-03-10'),
      dataRescisao: d('2023-03-09'),
      tipoRescisao: 'pedido-demissao',
      feriasVencidas: 0,
      faltas: 10,
    }
    expect(calculateVacationDue(dados)).toBeCloseTo(3200, 2)
    expect(calculateProportionalVacation(dados)).toBe(0)
  })

  it('should not reduce the older vencidas informed', () => {
    // 10/03/2021 a 10/01/2023: 1 vencida informada fica com 30 dias (4.000);
    // as 20 faltas reduzem as 10/12 proporcionais a 18 dias:
    // 3000 / 12 x 10 x 18/30 = 1500 + 1/3 = 2000
    const dados = {
      salario: 3000,
      dataAdmissao: d('2021-03-10'),
      dataRescisao: d('2023-01-10'),
      tipoRescisao: 'pedido-demissao',
      feriasVencidas: 1,
      faltas: 20,
    }
    expect(calculateVacationDue(dados)).toBe(4000)
    expect(calculateProportionalVacation(dados)).toBeCloseTo(2000, 2)
  })

  it('should apply the absences to the period that closes in the projection', () => {
    // 10/03/2020 a 20/02/2023 sem justa causa: projeção até 28/03/2023 fecha o
    // período 10/03/2022 a 09/03/2023, que leva as 6 faltas (24 dias):
    // 3000 x 24/30 = 2400 + 1/3 = 3200. O novo período (1/12) não tem faltas.
    const dados = {
      salario: 3000,
      dataAdmissao: d('2020-03-10'),
      dataRescisao: d('2023-02-20'),
      tipoRescisao: 'demissao-sem-justa-causa',
      diasAviso: 0,
      feriasVencidas: 0,
      faltas: 6,
    }
    expect(calculateVacationDue(dados)).toBeCloseTo(3200, 2)
    expect(calculateProportionalVacation(dados)).toBeCloseTo(333.33, 2)
  })

  it('should note the reduced vacation days', () => {
    const base = {
      dataAdmissao: d('2022-03-10'),
      dataRescisao: d('2022-09-09'),
      tipoRescisao: 'pedido-demissao',
    }
    expect(vacationNotes({ ...base, faltas: 6 })).toContain(
      '6 faltas no período aquisitivo atual: férias de 24 dias, não 30 (CLT, art. 130)',
    )
    expect(vacationNotes({ ...base, faltas: 33 })).toContain(
      '33 faltas no período aquisitivo atual: sem férias desse período (CLT, art. 130)',
    )
    expect(vacationNotes({ ...base, faltas: 5 })).toEqual([])
  })

  it('should read the absences from the form', () => {
    document.body.innerHTML = `
      <input id="salario" value="3.000,00" />
      <input type="date" id="dataAdmissao" value="2022-03-10" />
      <input type="date" id="dataRescisao" value="2022-09-09" />
      <select id="tipoRescisao">
        <option value="pedido-demissao" selected></option>
      </select>
      <input id="diasAviso" value="0" />
      <input id="feriasVencidas" value="0" />
      <input id="faltas" value="15" />
      <input type="checkbox" id="saqueAniversario" />
      <input id="saldoFGTS" value="" />
    `
    const dados = collectFormData()
    expect(dados.faltas).toBe(15)
    expect(calculateProportionalVacation(dados)).toBeCloseTo(1200, 2)
  })
})
