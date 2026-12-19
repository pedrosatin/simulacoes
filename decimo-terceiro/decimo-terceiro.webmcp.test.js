const { asShown, validateToolSchema } = require('../js/webmcp.js')
const {
  calculateThirteenth,
  summarizeThirteenth,
  thirteenthWebMCPTools,
  validateThirteenthInput,
} = require('./decimo-terceiro.js')

const [tool] = thirteenthWebMCPTools()

async function call(input) {
  const output = JSON.parse(JSON.stringify(await tool.execute(input)))
  expect(validateToolSchema(tool.outputSchema, output)).toEqual(output)
  return output
}

it('calcula o caso de 7 avos conferido à mão nos testes do 13º', async () => {
  const output = await call({ salario_bruto: 3000, meses_trabalhados: 7 })
  expect(output.aviso).toBe('')
  expect(output.resultado).toMatchObject({
    avos: 7,
    valor_bruto: 1750,
    primeira_parcela: 875,
    segunda_parcela: 741.82,
    total_liquido: 1616.82,
    inss: { valor: 133.18 },
    irrf: { valor: 0 },
  })
})

it.each([
  [5000, 0, 0, 12],
  [6010.21, 300.15, 2, 10],
  [0.01, 0, 0, 1],
  [MAX_TARGET_NET, MAX_TARGET_NET, 20, 12],
])(
  'segue o cálculo e o arredondamento da tela para salário %p',
  async (salary, variables, dependents, months) => {
    const result = calculateThirteenth({
      salary,
      variables,
      dependents,
      months,
    })
    const summary = summarizeThirteenth(result)
    const output = await call({
      salario_bruto: salary,
      media_variaveis: variables,
      dependentes: dependents,
      meses_trabalhados: months,
    })

    expect(output.resultado).toEqual({
      avos: months,
      valor_bruto: asShown(result.gross),
      primeira_parcela: asShown(result.firstInstallment),
      segunda_parcela: asShown(result.secondInstallment),
      total_liquido: asShown(result.net),
      inss: {
        valor: asShown(result.inss.value),
        aliquota_efetiva_percentual: asShown(summary.inssEffectiveRate),
        detalhe: summary.inssNote,
        no_teto: result.inss.atCeiling,
      },
      irrf: {
        valor: asShown(result.irrf.value),
        aliquota_efetiva_percentual: asShown(summary.irrfEffectiveRate),
        detalhe: summary.irrfNote,
        isento_pelo_redutor: result.irrf.exemptByReduction,
      },
      total_descontos: asShown(result.totalDeductions),
    })
  },
)

it.each([
  [{}, 12],
  [{ data_admissao: '2026-01-01' }, 12],
  [{ data_admissao: '2026-06-16' }, 7],
  [{ data_admissao: '2026-06-17' }, 6],
  [{ data_admissao: '2026-12-31', meses_trabalhados: 2 }, 2],
])('resolve os avos para %p', async (options, months) => {
  const { resultado } = await call({ salario_bruto: 3000, ...options })
  expect(resultado.avos).toBe(months)
})

it('devolve o aviso da tela se a admissão não gerar avos', async () => {
  const output = await call({
    salario_bruto: 3000,
    data_admissao: '2026-12-31',
  })
  expect(output).toEqual({
    aviso: validateThirteenthInput({ salary: 3000, months: 0 }),
  })
  expect(output.aviso).toContain('vão de 1 a 12')
})

it.each([
  [{}, 'required'],
  [{ salario_bruto: 0 }, 'minimum'],
  [{ salario_bruto: '3000' }, 'type'],
  [{ salario_bruto: 3000, media_variaveis: MAX_TARGET_NET + 1 }, 'maximum'],
  [{ salario_bruto: 3000, meses_trabalhados: 0 }, 'minimum'],
  [{ salario_bruto: 3000, meses_trabalhados: 13 }, 'maximum'],
  [{ salario_bruto: 3000, meses_trabalhados: 4.5 }, 'type'],
  [{ salario_bruto: 3000, data_admissao: '2026-02-29' }, 'format: date'],
  [{ salario_bruto: 3000, data_admissao: '2025-12-31' }, 'pattern'],
  [{ salario_bruto: 3000, data_admissao: '2027-01-01' }, 'pattern'],
  [{ salario_bruto: 3000, adicional: 1 }, 'additionalProperties'],
])('recusa a entrada %p pelo schema (%s)', async (input, keyword) => {
  expect(() => validateToolSchema(tool.inputSchema, input)).toThrow(keyword)
  await expect(tool.execute(input)).rejects.toThrow(keyword)
})
