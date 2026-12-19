const { asShown, validateToolSchema } = require('../js/webmcp.js')
const {
  vacationWebMCPTools,
  calculateVacation,
  summarizeVacation,
  validateVacationInput,
} = require('./ferias.js')

const [tool] = vacationWebMCPTools()

async function call(input) {
  const output = JSON.parse(JSON.stringify(await tool.execute(input)))
  expect(validateToolSchema(tool.outputSchema, output)).toEqual(output)
  return output
}

it('calcula o caso conferido à mão com salário de R$ 3.000 e venda de 10 dias', async () => {
  const output = await call({ salario_bruto: 3000, dias_vendidos: 10 })
  expect(output.aviso).toBe('')
  expect(output.resultado).toMatchObject({
    dias_gozados: 20,
    dias_vendidos: 10,
    abono_pecuniario: 1000,
    terco_abono: 333.33,
    total_bruto: 4000,
    inss: { valor: 215.68 },
    irrf: { valor: 0 },
    total_liquido: 3784.32,
  })
})

it.each([
  [6200.1, 600.05, 2, 6, 10, true],
  [0.01, 0, 0, 0, 0, false],
  [MAX_TARGET_NET, MAX_TARGET_NET, 20, 32, 4, true],
])(
  'segue o cálculo e o arredondamento da tela para salário %p',
  async (salary, variables, dependents, absences, soldDays, advance13) => {
    const result = calculateVacation({
      salary,
      variables,
      dependents,
      absences,
      soldDays,
      advance13,
    })
    const summary = summarizeVacation(result)
    const output = await call({
      salario_bruto: salary,
      media_variaveis: variables,
      dependentes: dependents,
      faltas_injustificadas: absences,
      dias_vendidos: soldDays,
      adiantar_decimo_terceiro: advance13,
    })

    expect(output.resultado).toEqual({
      dias_de_direito: result.entitledDays,
      dias_gozados: result.vacationDays,
      dias_vendidos: result.soldDays,
      maximo_dias_vendidos: result.maxSoldDays,
      abono_limitado: result.soldDaysCapped,
      valor_ferias: asShown(result.vacationPay),
      terco_constitucional: asShown(result.vacationThird),
      abono_pecuniario: asShown(result.allowance),
      terco_abono: asShown(result.allowanceThird),
      adiantamento_decimo_terceiro: asShown(result.advance13),
      total_bruto: asShown(result.totalGross),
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

it('expõe o limite de abono aplicado quando as faltas reduzem as férias', async () => {
  const { resultado } = await call({
    salario_bruto: 3000,
    faltas_injustificadas: 6,
    dias_vendidos: 10,
  })
  expect(resultado).toMatchObject({
    dias_de_direito: 24,
    dias_gozados: 16,
    dias_vendidos: 8,
    maximo_dias_vendidos: 8,
    abono_limitado: true,
  })
})

it.each([33, 40])('devolve o aviso da tela com %i faltas', async (absences) => {
  const output = await call({
    salario_bruto: 3000,
    faltas_injustificadas: absences,
  })
  expect(output).toEqual({
    aviso: validateVacationInput({ salary: 3000, absences }),
  })
  expect(output.aviso).toContain('não há direito a férias')
})

it.each([
  [{}, 'required'],
  [{ salario_bruto: 0 }, 'minimum'],
  [{ salario_bruto: '3000' }, 'type'],
  [{ salario_bruto: MAX_TARGET_NET + 1 }, 'maximum'],
  [{ salario_bruto: 3000, media_variaveis: -1 }, 'minimum'],
  [{ salario_bruto: 3000, faltas_injustificadas: 41 }, 'maximum'],
  [{ salario_bruto: 3000, dias_vendidos: 11 }, 'maximum'],
  [{ salario_bruto: 3000, dependentes: 21 }, 'maximum'],
  [{ salario_bruto: 3000, adiantar_decimo_terceiro: 'sim' }, 'type'],
  [{ salario_bruto: 3000, adicional: 1 }, 'additionalProperties'],
])('recusa a entrada %p pelo schema (%s)', async (input, keyword) => {
  expect(() => validateToolSchema(tool.inputSchema, input)).toThrow(keyword)
  await expect(tool.execute(input)).rejects.toThrow(keyword)
})
