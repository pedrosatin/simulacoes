/**
 * @jest-environment jsdom
 */
const {
  formatCurrency,
  formatNumber,
  formatPercent,
  pluralize,
  setFitText,
  parseLocaleNumber,
  applyMoneyMask,
  parseISODateLocal,
  formatDateISOLocal,
  diffInCalendarDays,
} = require('./utils.js')

// O Intl separa o simbolo do valor com espaco nao-quebravel
const NBSP = ' '

describe('formatCurrency', () => {
  it('should format values as Brazilian currency', () => {
    expect(formatCurrency(0)).toBe(`R$${NBSP}0,00`)
    expect(formatCurrency(1234.5)).toBe(`R$${NBSP}1.234,50`)
    expect(formatCurrency(1234567.89)).toBe(`R$${NBSP}1.234.567,89`)
  })

  it('should format negative values', () => {
    expect(formatCurrency(-1234.56)).toBe(`-R$${NBSP}1.234,56`)
  })

  it('should round to two decimal places', () => {
    expect(formatCurrency(0.005)).toBe(`R$${NBSP}0,01`)
    expect(formatCurrency(1.004)).toBe(`R$${NBSP}1,00`)
  })

  it('should return a dash for non-finite values', () => {
    expect(formatCurrency(Infinity)).toBe('—')
    expect(formatCurrency(-Infinity)).toBe('—')
    expect(formatCurrency(NaN)).toBe('—')
  })
})

describe('formatNumber', () => {
  it('should format with two decimals by default', () => {
    expect(formatNumber(1234.5)).toBe('1.234,50')
    expect(formatNumber(0)).toBe('0,00')
  })

  it('should honour the requested number of decimals', () => {
    expect(formatNumber(1234.5678, 0)).toBe('1.235')
    expect(formatNumber(1234.5678, 4)).toBe('1.234,5678')
  })

  it('should reuse the cached formatter across calls', () => {
    expect(formatNumber(1, 3)).toBe('1,000')
    expect(formatNumber(2, 3)).toBe('2,000')
  })

  it('should return a dash for non-finite values', () => {
    expect(formatNumber(Infinity)).toBe('—')
    expect(formatNumber(NaN)).toBe('—')
  })
})

describe('parseLocaleNumber', () => {
  it('should parse plain decimal strings', () => {
    expect(parseLocaleNumber('1234,56')).toBe(1234.56)
    expect(parseLocaleNumber('0,01')).toBe(0.01)
  })

  it('should treat the dot as a thousands separator', () => {
    expect(parseLocaleNumber('1.234,56')).toBe(1234.56)
    expect(parseLocaleNumber('1.234.567,89')).toBe(1234567.89)
  })

  it('should strip the currency symbol and whitespace', () => {
    expect(parseLocaleNumber('R$ 1.234,56')).toBe(1234.56)
    expect(parseLocaleNumber(`R$${NBSP}1.234,56`)).toBe(1234.56)
    expect(parseLocaleNumber('  1234,56  ')).toBe(1234.56)
    expect(parseLocaleNumber(' 1 2 3 , 4 5 ')).toBe(123.45)
  })

  it('should parse negative values', () => {
    expect(parseLocaleNumber('-1234,56')).toBe(-1234.56)
    expect(parseLocaleNumber('-R$ 0,50')).toBe(-0.5)
  })

  it('should keep only the first comma of a malformed string', () => {
    expect(parseLocaleNumber('1.234,56,78')).toBe(1234.56)
  })

  it('should pass finite numbers through untouched', () => {
    expect(parseLocaleNumber(1234.56)).toBe(1234.56)
    expect(parseLocaleNumber(0)).toBe(0)
    expect(parseLocaleNumber(-7)).toBe(-7)
  })

  it('should coerce anything unparseable to 0', () => {
    expect(parseLocaleNumber('')).toBe(0)
    expect(parseLocaleNumber('   ')).toBe(0)
    expect(parseLocaleNumber('R$ abc')).toBe(0)
    expect(parseLocaleNumber(null)).toBe(0)
    expect(parseLocaleNumber(undefined)).toBe(0)
    expect(parseLocaleNumber({})).toBe(0)
    expect(parseLocaleNumber(NaN)).toBe(0)
    expect(parseLocaleNumber(Infinity)).toBe(0)
  })
})

describe('applyMoneyMask', () => {
  function inputWith(value) {
    const input = document.createElement('input')
    input.value = value
    return input
  }

  it('should clear the input when there is no digit', () => {
    const input = inputWith('')
    expect(applyMoneyMask(input)).toBe(0)
    expect(input.value).toBe('')

    const letters = inputWith('abc')
    expect(applyMoneyMask(letters)).toBe(0)
    expect(letters.value).toBe('')
  })

  it('should read the digits typed as cents', () => {
    const one = inputWith('1')
    expect(applyMoneyMask(one)).toBe(0.01)
    expect(one.value).toBe(`R$${NBSP}0,01`)

    const two = inputWith('12')
    expect(applyMoneyMask(two)).toBe(0.12)
    expect(two.value).toBe(`R$${NBSP}0,12`)

    const five = inputWith('12345')
    expect(applyMoneyMask(five)).toBe(123.45)
    expect(five.value).toBe(`R$${NBSP}123,45`)
  })

  it('should add thousands separators for long values', () => {
    const input = inputWith('123456789')
    expect(applyMoneyMask(input)).toBe(1234567.89)
    expect(input.value).toBe(`R$${NBSP}1.234.567,89`)
  })

  it('should omit the currency symbol when asked', () => {
    const input = inputWith('500000')
    expect(applyMoneyMask(input, { symbol: false })).toBe(5000)
    expect(input.value).toBe('5.000,00')
    expect(parseLocaleNumber(input.value)).toBe(5000)

    applyMoneyMask(input, { symbol: false })
    expect(input.value).toBe('5.000,00')
  })

  it('should ignore leading zeros', () => {
    const input = inputWith('000012345')
    expect(applyMoneyMask(input)).toBe(123.45)
    expect(input.value).toBe(`R$${NBSP}123,45`)
  })

  it('should be idempotent when re-applied to an already masked value', () => {
    const input = inputWith('12345')
    applyMoneyMask(input)
    const value = input.value

    applyMoneyMask(input)
    expect(input.value).toBe(value)
  })

  it('should mask a pasted formatted value', () => {
    const input = inputWith('R$ 1.234,56')
    expect(applyMoneyMask(input)).toBe(1234.56)
    expect(input.value).toBe(`R$${NBSP}1.234,56`)
  })
})

describe('formatPercent', () => {
  it('should use comma as decimal separator', () => {
    expect(formatPercent(13.75)).toBe('13,75%')
    expect(formatPercent(1.07942, 4)).toBe('1,0794%')
  })

  it('should group thousands like currency values', () => {
    expect(formatPercent(98932135227.11)).toBe('98.932.135.227,11%')
  })

  it('should return a dash for non-finite values', () => {
    expect(formatPercent(Infinity)).toBe('—')
  })
})

describe('pluralize', () => {
  it('should use the singular only for exactly one', () => {
    expect(pluralize(1, 'mês', 'meses')).toBe('1 mês')
    expect(pluralize(2, 'mês', 'meses')).toBe('2 meses')
  })

  it('should use the plural for zero', () => {
    expect(pluralize(0, 'ano', 'anos')).toBe('0 anos')
  })

  it('should group thousands in the count', () => {
    expect(pluralize(1200, 'mês', 'meses')).toBe('1.200 meses')
  })
})

describe('setFitText', () => {
  it('should write the text and expose its length to CSS', () => {
    const el = document.createElement('span')
    setFitText(el, `R$${NBSP}1.234,56`)
    expect(el.textContent).toBe(`R$${NBSP}1.234,56`)
    expect(el.style.getPropertyValue('--fit-chars')).toBe('11')
  })

  it('should ignore a missing element', () => {
    expect(() => setFitText(null, 'R$ 0,00')).not.toThrow()
  })
})

describe('parseISODateLocal', () => {
  it('should build midnight of the same calendar day in the local timezone', () => {
    const date = parseISODateLocal('2026-11-20')
    expect(date).toEqual(new Date(2026, 10, 20))
    expect(date.getDate()).toBe(20)
  })

  it('should keep the first day of the year in that year', () => {
    const date = parseISODateLocal('2026-01-01')
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([
      2026, 0, 1,
    ])
  })

  it('should accept a leap day and keep two-digit years as typed', () => {
    expect(parseISODateLocal('2024-02-29').getDate()).toBe(29)
    expect(parseISODateLocal('0026-03-10').getFullYear()).toBe(26)
  })

  it.each([
    '',
    undefined,
    null,
    'data-invalida',
    '31/12/2024',
    '2024-1-5',
    '2024-01-05T00:00:00',
    '2023-02-29',
    '2024-13-01',
    '2024-00-10',
    '2024-04-31',
    '275760-01-01',
  ])('should return an Invalid Date for %p', (value) => {
    const date = parseISODateLocal(value)
    expect(date).toBeInstanceOf(Date)
    expect(date.getTime()).toBeNaN()
  })
})

describe('formatDateISOLocal', () => {
  it('should use the local calendar day, even late at night', () => {
    // Regressão: via toISOString, 21h no Brasil já saía como o dia seguinte
    expect(formatDateISOLocal(new Date(2026, 10, 20, 23, 30))).toBe(
      '2026-11-20',
    )
    expect(formatDateISOLocal(new Date(2026, 0, 5, 0, 15))).toBe('2026-01-05')
  })

  it('should round-trip with parseISODateLocal', () => {
    expect(formatDateISOLocal(parseISODateLocal('2022-03-10'))).toBe(
      '2022-03-10',
    )
  })
})

describe('diffInCalendarDays', () => {
  it('should count calendar days regardless of the time of day', () => {
    const start = new Date(2026, 0, 1, 23, 0)
    expect(diffInCalendarDays(start, new Date(2026, 0, 2, 1, 0))).toBe(1)
    expect(diffInCalendarDays(start, new Date(2026, 0, 1, 0, 0))).toBe(0)
  })

  it('should be negative when the end comes first', () => {
    expect(
      diffInCalendarDays(new Date(2026, 0, 10), new Date(2026, 0, 1)),
    ).toBe(-9)
  })

  it('should not be affected by daylight saving transitions', () => {
    // O Brasil adotou horário de verão até 2019: começou em 04/11/2018
    // (a meia-noite não existiu) e terminou em 17/02/2019
    expect(
      diffInCalendarDays(
        parseISODateLocal('2018-11-03'),
        parseISODateLocal('2018-11-05'),
      ),
    ).toBe(2)
    expect(
      diffInCalendarDays(
        parseISODateLocal('2019-02-16'),
        parseISODateLocal('2019-02-18'),
      ),
    ).toBe(2)
  })
})

describe('competência da estimativa', () => {
  afterEach(() => jest.useRealTimers())
  test.each([
    [2026, 11, 31, false],
    [2027, 0, 1, true],
    [2025, 11, 31, true],
  ])('folha em %i-%i-%i', (ano, mes, dia, aviso) => {
    jest.useFakeTimers().setSystemTime(new Date(ano, mes, dia))
    expect(competenciaFolha().includes('Estimativa')).toBe(aviso)
    expect(competenciaFolha(new Date(2026, 0, 1))).toBe('Tabelas de 2026')
  })
  test.each([
    [10, true],
    [11, false],
  ])('seguro em janeiro, dia %i', (dia, aviso) => {
    expect(
      competenciaFolha(new Date(2026, 0, dia), '11/01/2026').includes(
        'Estimativa',
      ),
    ).toBe(aviso)
  })
})

describe('precisão em centavos', () => {
  test('aceita o limite seguro em centavos e recusa o sucessor e fração excedente', () => {
    expect(parseLocaleNumber('9.999.999.999.999,99')).toBe(9999999999999.99)
    expect(parseLocaleNumber('10.000.000.000.000,00')).toBeNaN()
    expect(parseLocaleNumber('9.999.999.999.999,999')).toBeNaN()
    expect(parseLocaleNumber('9'.repeat(24))).toBeNaN()
    expect(parseLocaleNumber('')).toBe(0)
  })

  test('applyMoneyMask preserva o texto no limite e não corta 24 noves', () => {
    const valid = { value: '999999999999999', setCustomValidity: jest.fn() }
    expect(applyMoneyMask(valid, { symbol: false })).toBe(9999999999999.99)
    expect(valid.value).toBe('9.999.999.999.999,99')
    expect(valid.setCustomValidity).toHaveBeenCalledWith('')

    const next = { value: '1000000000000000', setCustomValidity: jest.fn() }
    expect(applyMoneyMask(next, { symbol: false })).toBeNaN()
    expect(next.value).toBe('1000000000000000')
    expect(next.setCustomValidity).toHaveBeenCalledWith(
      'Valor alto demais para calcular com precisão',
    )

    const raw = '9'.repeat(24)
    const overflow = { value: raw, setCustomValidity: jest.fn() }
    expect(applyMoneyMask(overflow, { symbol: false })).toBeNaN()
    expect(overflow.value).toBe(raw)
    expect(overflow.setCustomValidity).toHaveBeenCalledWith(
      'Valor alto demais para calcular com precisão',
    )
  })
})
