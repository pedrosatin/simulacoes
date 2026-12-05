/**
 * @jest-environment jsdom
 *
 * Ferramentas WebMCP do Salário Líquido: o que um agente do navegador recebe.
 */

const fs = require('fs')
const path = require('path')

// js/webmcp.js define toolInput e registerWebMCPTools no window, como na página.
require('../js/webmcp.js')
const {
  salaryWebMCPTools,
  calculateNetSalary,
  dependentDeduction,
  roundToCents,
  MAX_TARGET_NET,
  SALARY_TOOL_NOTE,
} = require('./salario-liquido.js')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const [direct, inverse] = salaryWebMCPTools()

// O agente recebe o resultado serializado em JSON (spec do WebMCP).
const call = async (tool, input) =>
  JSON.parse(JSON.stringify(await tool.execute(input, { signal: undefined })))

// Validador do subconjunto de JSON Schema que as ferramentas usam.
function schemaErrors(schema, value, at = '$') {
  const errors = []
  const type = Array.isArray(value) ? 'array' : typeof value
  if (schema.type === 'integer') {
    if (!Number.isInteger(value)) errors.push(`${at}: não é inteiro`)
  } else if (schema.type && schema.type !== type) {
    errors.push(`${at}: ${type} em vez de ${schema.type}`)
    return errors
  }
  if (schema.minimum !== undefined && value < schema.minimum) {
    errors.push(`${at}: abaixo de ${schema.minimum}`)
  }
  if (
    schema.exclusiveMinimum !== undefined &&
    value <= schema.exclusiveMinimum
  ) {
    errors.push(`${at}: não passa de ${schema.exclusiveMinimum}`)
  }
  if (schema.maximum !== undefined && value > schema.maximum) {
    errors.push(`${at}: acima de ${schema.maximum}`)
  }
  if (schema.type === 'object') {
    const properties = schema.properties || {}
    ;(schema.required || []).forEach((key) => {
      if (!(key in value)) errors.push(`${at}.${key}: ausente`)
    })
    Object.keys(value).forEach((key) => {
      if (key in properties) {
        errors.push(
          ...schemaErrors(properties[key], value[key], `${at}.${key}`),
        )
      } else {
        errors.push(`${at}.${key}: fora do schema`)
      }
    })
  }
  return errors
}

describe('salary WebMCP tools', () => {
  it('follow the naming and description rules of registerTool()', () => {
    salaryWebMCPTools().forEach((tool) => {
      expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/)
      expect(tool.description.length).toBeGreaterThan(0)
      expect(tool.annotations).toEqual({ readOnlyHint: true })
      expect(typeof tool.execute).toBe('function')
    })
    expect(direct.name).toBe('calcular_salario_liquido')
    expect(inverse.name).toBe('calcular_salario_bruto_necessario')
  })

  it.each([
    ['calcular_salario_liquido', 'salario_bruto'],
    ['calcular_salario_bruto_necessario', 'salario_liquido_desejado'],
  ])('%s declares and enforces its limits', async (name, mainField) => {
    // Com execute() rejeitado o agente só vê um erro genérico: o schema é o
    // que avisa o limite antes da chamada, e execute() recusa o mesmo.
    const tool = salaryWebMCPTools().find((t) => t.name === name)
    const over = MAX_TARGET_NET + 0.01
    expect(schemaErrors(tool.inputSchema, { [mainField]: over })).toEqual([
      `$.${mainField}: acima de ${MAX_TARGET_NET}`,
    ])
    expect(
      schemaErrors(tool.inputSchema, {
        [mainField]: 5000,
        outros_descontos: over,
      }),
    ).toEqual([`$.outros_descontos: acima de ${MAX_TARGET_NET}`])
    await expect(tool.execute({ [mainField]: over })).rejects.toThrow(
      `${mainField} precisa`,
    )
    await expect(tool.execute({ [mainField]: 1e308 })).rejects.toThrow(
      `${mainField} precisa`,
    )
    await expect(
      tool.execute({ [mainField]: 5000, plano_saude: 1e308 }),
    ).rejects.toThrow('plano_saude precisa')

    // No limite, o maior caso ainda calcula e cumpre o outputSchema.
    const result = await call(tool, {
      [mainField]: MAX_TARGET_NET,
      dependentes: 3,
      plano_saude: MAX_TARGET_NET,
      vale_refeicao: MAX_TARGET_NET,
      vale_transporte: MAX_TARGET_NET,
      outros_descontos: MAX_TARGET_NET,
    })
    expect(schemaErrors(tool.outputSchema, result)).toEqual([])
  })

  it.each([
    ['calcular_salario_liquido', 'salario_bruto'],
    ['calcular_salario_bruto_necessario', 'salario_liquido_desejado'],
  ])('%s refuses fields outside its schema', async (name, mainField) => {
    // Um desconto com nome errado não pode sumir da conta sem aviso.
    const tool = salaryWebMCPTools().find((t) => t.name === name)
    const input = { [mainField]: 3000, vale_alimentacao: 500 }
    expect(schemaErrors(tool.inputSchema, input)).toEqual([
      '$.vale_alimentacao: fora do schema',
    ])
    await expect(tool.execute(input)).rejects.toThrow(
      'Campo desconhecido: vale_alimentacao.',
    )
  })

  it('describe the dependent deduction from the current table', () => {
    const description = direct.inputSchema.properties.dependentes.description
    expect(description).toContain(formatCurrency(dependentDeduction))
  })

  it('accept a full input that matches their own input schema', () => {
    const input = {
      salario_bruto: 6000,
      dependentes: 2,
      plano_saude: 300,
      vale_refeicao: 150,
      vale_transporte: 200,
      outros_descontos: 50,
    }
    expect(schemaErrors(direct.inputSchema, input)).toEqual([])
    const { salario_bruto, ...rest } = input
    expect(
      schemaErrors(inverse.inputSchema, {
        salario_liquido_desejado: salario_bruto,
        ...rest,
      }),
    ).toEqual([])
  })
})

describe('calcular_salario_liquido', () => {
  it('returns the net salary in reais, as the page shows it', async () => {
    // 3000 bruto: INSS 248,5986 e IRRF zero (ver salario-liquido.test.js).
    const result = await call(direct, { salario_bruto: 3000 })

    expect(result.salario_bruto).toBe(3000)
    expect(result.inss.valor).toBe(248.6)
    expect(result.irrf.valor).toBe(0)
    expect(result.salario_liquido).toBe(2751.4)
    expect(result.total_descontos).toBe(248.6)
    expect(result.descontos_superam_bruto).toBe(false)
    expect(result.observacao).toBe(SALARY_TOOL_NOTE)
  })

  it('rounds half a cent like the screen, not like roundToCents', async () => {
    // 1007,80 bruto: líquido 932,2149999… em ponto flutuante. A tela mostra
    // R$ 932,21; roundToCents daria 932,22.
    const net = calculateNetSalary({
      grossSalary: 1007.8,
      dependents: 0,
      healthPlan: 0,
      mealVoucher: 0,
      transportVoucher: 0,
      otherDeductions: 0,
    }).netSalary
    expect(roundToCents(net)).toBe(932.22)

    const result = await call(direct, { salario_bruto: 1007.8 })
    expect(result.salario_liquido).toBe(932.21)
  })

  it('reports effective rates as the screen shows them', async () => {
    // 5210,23 bruto: IRRF efetivo 1,4449999…%; a tela mostra 1,44%.
    const result = await call(direct, { salario_bruto: 5210.23 })
    expect(result.irrf.aliquota_efetiva_percentual).toBe(1.44)
  })

  it('flags tax zeroed by the Lei 15.270/2025 reduction', async () => {
    const result = await call(direct, { salario_bruto: 5000 })
    expect(result.salario_liquido).toBe(4498.49)
    expect(result.irrf.valor).toBe(0)
    expect(result.irrf.isento_pelo_redutor).toBe(true)
  })

  it('treats null optional fields as empty, like a blank form field', async () => {
    const result = await call(direct, {
      salario_bruto: 3000,
      dependentes: null,
      plano_saude: null,
    })
    expect(result.salario_liquido).toBe(2751.4)
  })

  it('matches calculateNetSalary with every optional deduction', async () => {
    const input = {
      salario_bruto: 8000,
      dependentes: 1,
      plano_saude: 320.5,
      vale_refeicao: 100,
      vale_transporte: 200,
      outros_descontos: 75.25,
    }
    const expected = calculateNetSalary({
      grossSalary: 8000,
      dependents: 1,
      healthPlan: 320.5,
      mealVoucher: 100,
      transportVoucher: 200,
      otherDeductions: 75.25,
    })
    const result = await call(direct, input)

    expect(result.salario_liquido).toBeCloseTo(expected.netSalary, 2)
    expect(result.inss.valor).toBeCloseTo(expected.inss.value, 2)
    expect(result.irrf.valor).toBeCloseTo(expected.irrf.value, 2)
    expect(result.irrf.aliquota_faixa_percentual).toBe(
      Math.round(expected.irrf.rate * 10000) / 100,
    )
    expect(result.inss.aliquota_efetiva_percentual).toBeCloseTo(
      (expected.inss.value / 8000) * 100,
      2,
    )
    expect(result.descontos_opcionais).toEqual({
      plano_saude: 320.5,
      vale_refeicao: 100,
      vale_transporte: 200,
      vale_transporte_limitado_a_6_por_cento: false,
      outros_descontos: 75.25,
      total: 695.75,
    })
  })

  it('returns data that matches its output schema', async () => {
    for (const input of [
      { salario_bruto: 1500 },
      { salario_bruto: 50000, dependentes: 3, plano_saude: 900 },
      { salario_bruto: 1000, plano_saude: 1500, outros_descontos: 300 },
    ]) {
      const result = await call(direct, input)
      expect(schemaErrors(direct.outputSchema, result)).toEqual([])
    }
  })

  it('flags the INSS ceiling', async () => {
    const result = await call(direct, { salario_bruto: 50000 })
    expect(result.inss.no_teto).toBe(true)
  })

  it('flags transport voucher above 6% of the gross salary', async () => {
    const result = await call(direct, {
      salario_bruto: 2000,
      vale_transporte: 500,
    })
    expect(result.descontos_opcionais.vale_transporte).toBe(120)
    expect(
      result.descontos_opcionais.vale_transporte_limitado_a_6_por_cento,
    ).toBe(true)
  })

  it('reports deductions above the gross salary without a negative net', async () => {
    const result = await call(direct, {
      salario_bruto: 1000,
      plano_saude: 1500,
    })
    expect(result.salario_liquido).toBe(0)
    expect(result.descontos_superam_bruto).toBe(true)
  })

  it('accepts arguments sent as JSON text', async () => {
    const result = await call(direct, '{"salario_bruto":3000}')
    expect(result.salario_liquido).toBe(2751.4)
  })

  it.each([
    [{}, 'salario_bruto precisa ser um valor em reais maior que zero'],
    [{ salario_bruto: 0 }, 'salario_bruto precisa'],
    [{ salario_bruto: '3000' }, 'salario_bruto precisa'],
    [{ salario_bruto: Infinity }, 'salario_bruto precisa'],
    [{ salario_bruto: 3000, dependentes: -1 }, 'dependentes precisa'],
    [{ salario_bruto: 3000, dependentes: 1.5 }, 'dependentes precisa'],
    [{ salario_bruto: 3000, plano_saude: -10 }, 'plano_saude precisa'],
    [
      { salario_bruto: 3000, outros_descontos: NaN },
      'outros_descontos precisa',
    ],
  ])('rejects invalid input %p', async (input, message) => {
    await expect(direct.execute(input)).rejects.toThrow(message)
  })
})

describe('calcular_salario_bruto_necessario', () => {
  it('finds the gross salary whose net reaches the target', async () => {
    const result = await call(inverse, { salario_liquido_desejado: 2751.4 })

    expect(result.salario_liquido_desejado).toBe(2751.4)
    expect(result.salario_bruto).toBe(3000)
    expect(result.salario_liquido).toBe(2751.4)
  })

  it('agrees with the direct tool, with deductions', async () => {
    const options = { dependentes: 2, plano_saude: 400, vale_transporte: 180 }
    const result = await call(inverse, {
      salario_liquido_desejado: 7000,
      ...options,
    })
    const check = await call(direct, {
      salario_bruto: result.salario_bruto,
      ...options,
    })
    const oneCentLess = await call(direct, {
      salario_bruto: Math.round(result.salario_bruto * 100 - 1) / 100,
      ...options,
    })

    expect(check.salario_liquido).toBeGreaterThanOrEqual(7000)
    expect(oneCentLess.salario_liquido).toBeLessThan(7000)
    expect(result.salario_liquido).toBe(check.salario_liquido)
  })

  it('returns data that matches its output schema', async () => {
    const result = await call(inverse, {
      salario_liquido_desejado: 12000,
      dependentes: 1,
    })
    expect(schemaErrors(inverse.outputSchema, result)).toEqual([])
  })

  it.each([
    [
      {},
      'salario_liquido_desejado precisa ser um valor em reais maior que zero',
    ],
    [{ salario_liquido_desejado: -5 }, 'salario_liquido_desejado precisa'],
    [{ salario_liquido_desejado: '7000' }, 'salario_liquido_desejado precisa'],
    [
      { salario_liquido_desejado: 3000, dependentes: -1 },
      'dependentes precisa',
    ],
  ])('rejects invalid input %p', async (input, message) => {
    await expect(inverse.execute(input)).rejects.toThrow(message)
  })
})

describe('registration on the page', () => {
  afterEach(() => {
    delete document.modelContext
  })

  function loadPage() {
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./salario-liquido.js')
    })
    document.dispatchEvent(new Event('DOMContentLoaded'))
  }

  it('registers both tools when the browser supports WebMCP', async () => {
    // Cada require do script soma um listener de DOMContentLoaded; como no
    // navegador, o segundo registro com o mesmo nome é recusado.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const registered = []
    document.modelContext = {
      registerTool: jest.fn(async (tool) => {
        if (registered.includes(tool.name)) {
          throw new DOMException('Nome repetido', 'InvalidStateError')
        }
        registered.push(tool.name)
      }),
    }

    loadPage()
    await new Promise((resolve) => setTimeout(resolve, 0))
    warn.mockRestore()

    expect(registered).toEqual([
      'calcular_salario_liquido',
      'calcular_salario_bruto_necessario',
    ])
  })

  it('leaves the page working without WebMCP', () => {
    loadPage()
    expect(document.getElementById('dependents').value).toBe('0')
  })
})
