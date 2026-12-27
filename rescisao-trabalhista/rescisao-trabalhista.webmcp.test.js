const fs = require('node:fs')
const path = require('node:path')
const { asShown, validateToolSchema } = require('../js/webmcp.js')
const {
  calculateRescisionBenefits,
  calculateWorkPeriod,
  formatWorkPeriod,
  rescisionWebMCPTools,
} = require('./rescisao-trabalhista.js')

const [tool] = rescisionWebMCPTools()
const base = {
  salario_bruto: 3000,
  data_admissao: '2021-01-01',
  data_rescisao: '2023-01-16',
  periodos_ferias_vencidas: 1,
  saldo_fgts: 5000,
}

async function call(input) {
  const output = JSON.parse(JSON.stringify(await tool.execute(input)))
  expect(validateToolSchema(tool.outputSchema, output)).toEqual(output)
  return output
}

it('devolve as verbas do caso de demissão sem justa causa conferido à mão', async () => {
  const { aviso, resultado } = await call(base)
  expect(aviso).toBe('')
  expect(resultado).toMatchObject({
    saldo_salario: 1600,
    aviso_previo: 3600,
    decimo_terceiro: 500,
    ferias_vencidas: 4000,
    ferias_proporcionais: 666.67,
    multa_fgts: 2000,
    total_bruto: 12366.67,
  })
})

it.each([
  'demissao-sem-justa-causa',
  'demissao-justa-causa',
  'acordo',
  'pedido-demissao',
])(
  'segue o cálculo puro e o arredondamento da tela para %s',
  async (tipoRescisao) => {
    const dados = {
      salario: 2876.58,
      dataAdmissao: parseISODateLocal(base.data_admissao),
      dataRescisao: parseISODateLocal(base.data_rescisao),
      tipoRescisao,
      diasAviso: 90,
      feriasVencidas: 24,
      faltas: 366,
      saldoFGTS: 5000.05,
      saqueAniversario: true,
    }
    const periodo = calculateWorkPeriod(dados.dataAdmissao, dados.dataRescisao)
    const verbas = calculateRescisionBenefits(dados, periodo)
    const { resultado } = await call({
      ...base,
      salario_bruto: dados.salario,
      tipo_rescisao: dados.tipoRescisao,
      dias_aviso_trabalhado: dados.diasAviso,
      periodos_ferias_vencidas: dados.feriasVencidas,
      faltas_injustificadas: dados.faltas,
      saldo_fgts: dados.saldoFGTS,
      saque_aniversario: dados.saqueAniversario,
    })

    expect(resultado).toMatchObject({
      saldo_salario: asShown(verbas.saldoSalario),
      aviso_previo: asShown(verbas.avisoPrevio),
      decimo_terceiro: asShown(verbas.decimoTerceiro),
      ferias_vencidas: asShown(verbas.feriasVencidas),
      ferias_proporcionais: asShown(verbas.feriasProporcionais),
      multa_fgts: asShown(verbas.multaFGTS),
      total_bruto: asShown(verbas.total),
      periodo_trabalhado: formatWorkPeriod(periodo),
    })
    expect(resultado.observacoes).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Férias vencidas limitadas'),
        expect.stringContaining('366 faltas'),
      ]),
    )
    if (
      tipoRescisao === 'acordo' ||
      tipoRescisao === 'demissao-sem-justa-causa'
    ) {
      expect(resultado.observacoes).toContain(
        'Saque do FGTS: só a multa (saque-aniversário). O saldo da conta fica retido',
      )
    }
  },
)

it('devolve o aviso de salário mínimo e calcula as verbas ao continuar', async () => {
  const { aviso, resultado } = await call({ ...base, salario_bruto: 0.01 })
  expect(aviso).toContain('está abaixo do salário mínimo')
  expect(resultado.saldo_salario).toBe(0.01)
})

it.each([
  ['2021-01-01', 'posterior à data de admissão'],
  ['2099-01-01', 'superior a 1 ano'],
])(
  'devolve o aviso da tela para a data de saída %s',
  async (data_rescisao, text) => {
    const output = await call({ ...base, data_rescisao })
    expect(output).toEqual({ aviso: expect.stringContaining(text) })
  },
)

it('aplica dobra via periodos_ferias_fora_do_prazo', async () => {
  const simples = await call({
    ...base,
    periodos_ferias_vencidas: 2,
    periodos_ferias_fora_do_prazo: 0,
  })
  const umFora = await call({
    ...base,
    periodos_ferias_vencidas: 2,
    periodos_ferias_fora_do_prazo: 1,
  })
  expect(simples.resultado.ferias_vencidas).toBe(8000)
  expect(umFora.resultado.ferias_vencidas).toBe(12000)
  expect(umFora.resultado.observacoes).toEqual(
    expect.arrayContaining([expect.stringMatching(/em dobro/)]),
  )
})

it.each([
  [{ salario_bruto: null }, 'required'],
  [{ salario_bruto: 0 }, 'minimum'],
  [{ salario_bruto: '3000' }, 'type'],
  [{ data_admissao: '2021-02-29' }, 'format: date'],
  [{ data_rescisao: '16/01/2023' }, 'format: date'],
  [{ tipo_rescisao: 'rescisao-indireta' }, 'enum'],
  [{ dias_aviso_trabalhado: 91 }, 'maximum'],
  [{ dias_aviso_trabalhado: 1.5 }, 'type'],
  [{ periodos_ferias_vencidas: 24.1 }, 'maximum'],
  [{ periodos_ferias_fora_do_prazo: 1.5 }, 'type'],
  [{ periodos_ferias_fora_do_prazo: 25 }, 'maximum'],
  [{ faltas_injustificadas: 367 }, 'maximum'],
  [{ saldo_fgts: -0.01 }, 'minimum'],
  [{ saque_aniversario: 'sim' }, 'type'],
  [{ saldo: 1 }, 'additionalProperties'],
])('recusa %p pelo schema (%s)', async (fields, keyword) => {
  const input = { ...base, ...fields }
  expect(() => validateToolSchema(tool.inputSchema, input)).toThrow(keyword)
  await expect(tool.execute(input)).rejects.toThrow(keyword)
})

it('registra no DOMContentLoaded e calcula sem alterar o formulário', async () => {
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
  const frame = document.createElement('iframe')
  document.body.append(frame)
  const page = frame.contentWindow
  const doc = page.document
  doc.body.innerHTML = html.slice(
    html.indexOf('<body>') + 6,
    html.indexOf('</body>'),
  )
  const scripts = Array.from(doc.querySelectorAll('script[src]'), (script) =>
    fs.readFileSync(path.join(__dirname, script.getAttribute('src')), 'utf8'),
  )

  doc.modelContext = { registerTool: jest.fn() }
  try {
    page.eval(scripts.join('\n'))
    expect(doc.modelContext.registerTool).not.toHaveBeenCalled()
    doc.dispatchEvent(new page.Event('DOMContentLoaded'))
    await Promise.resolve()

    expect(doc.modelContext.registerTool).toHaveBeenCalledTimes(1)
    const [[registered]] = doc.modelContext.registerTool.mock.calls
    expect(registered).toMatchObject({
      name: 'calcular_rescisao_trabalhista',
      annotations: { readOnlyHint: true },
    })
    await expect(registered.execute(base)).resolves.toMatchObject({
      resultado: { total_bruto: 12366.67 },
    })
    expect(doc.getElementById('salario').value).toBe('')
    expect(doc.getElementById('resultado').style.display).toBe('none')
  } finally {
    frame.remove()
  }
})

it('usa o mínimo da data da rescisão na virada de 2027', async () => {
  const dados = { ...base, salario_bruto: 1700 }
  expect((await call({ ...dados, data_rescisao: '2026-12-31' })).aviso).toBe('')
  expect(
    (await call({ ...dados, data_rescisao: '2027-01-01' })).aviso,
  ).toContain('1.743,00')
})
