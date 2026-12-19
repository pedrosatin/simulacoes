const fs = require('node:fs')
const path = require('node:path')
const { asShown, validateToolSchema } = require('../js/webmcp.js')
const {
  descreverFaixa,
  seguroDesempregoWebMCPTools,
  simularSeguroDesemprego,
} = require('./seguro-desemprego.js')

const [tool] = seguroDesempregoWebMCPTools()
const base = {
  meses_ultimos_18: 18,
  meses_ultimos_36: 30,
  ultimo_salario: 3200,
  penultimo_salario: 3000,
  antepenultimo_salario: 2800,
}

async function call(input) {
  const output = JSON.parse(JSON.stringify(await tool.execute(input)))
  expect(validateToolSchema(tool.outputSchema, output)).toEqual(output)
  return output
}

it('devolve 5 parcelas de R$ 2.166,66 no caso conhecido de média R$ 3.000', async () => {
  const { resultado } = await call(base)
  expect(resultado).toMatchObject({
    direito: true,
    media_salarial: 3000,
    faixa: 2,
    valor_parcela: 2166.66,
    quantidade_parcelas: 5,
    valor_total: 10833.3,
  })
})

it.each([
  [9, 0.01],
  [36, 10000000],
])(
  'segue o cálculo puro para %i meses de vínculo e média de R$ %p',
  async (meses, media) => {
    const expected = simularSeguroDesemprego({
      tipo: 'rescisao-indireta',
      solicitacao: 2,
      mesesUltimos12: '9',
      mesesUltimos36: String(meses),
      modo: 'media',
      media: formatNumber(media),
    })
    const { aviso, resultado } = await call({
      tipo_saida: 'rescisao-indireta',
      solicitacao: 2,
      meses_ultimos_12: 9,
      meses_ultimos_36: meses,
      modo: 'media',
      media_salarial: media,
    })
    expect(aviso).toContain('O Ministério do Trabalho verifica')
    expect(resultado).toEqual({
      direito: true,
      media_salarial: asShown(expected.media),
      faixa: expected.faixa,
      detalhe_faixa: descreverFaixa(expected),
      piso_aplicado: expected.pisoAplicado,
      valor_parcela: asShown(expected.valor),
      quantidade_parcelas: expected.parcelas,
      valor_total: asShown(expected.total),
      meses_ultimos_36: expected.mesesUltimos36,
    })
  },
)

it.each([
  [{ tipo_saida: 'pedido-demissao' }, 'Quem pede demissão'],
  [{ solicitacao: 3, meses_ultimos_6: 0 }, 'Carência não cumprida'],
])('informa a falta de direito para %p', async (input, aviso) => {
  expect(await call(input)).toEqual({
    aviso: expect.stringContaining(aviso),
    resultado: { direito: false },
  })
})

it.each([
  [{}, 'Informe os meses trabalhados nos últimos 18.'],
  [{ meses_ultimos_18: 18, meses_ultimos_36: 17 }, 'informe pelo menos 18'],
  [{ meses_ultimos_18: 18, meses_ultimos_36: 18 }, 'Informe o último salário.'],
  [
    { meses_ultimos_18: 18, meses_ultimos_36: 18, modo: 'media' },
    'Informe a média dos salários.',
  ],
])('retorna o aviso do formulário para %p', async (input, aviso) => {
  expect(await call(input)).toEqual({ aviso: expect.stringContaining(aviso) })
})

it.each([
  [{ tipo_saida: 'outro' }, 'enum'],
  [{ solicitacao: 4 }, 'enum'],
  [{ meses_ultimos_18: 19 }, 'maximum'],
  [{ meses_ultimos_12: -1 }, 'minimum'],
  [{ meses_ultimos_6: 7 }, 'maximum'],
  [{ meses_ultimos_36: 37 }, 'maximum'],
  [{ meses_ultimos_36: 18.5 }, 'type'],
  [{ ultimo_salario: '3200' }, 'type'],
  [{ penultimo_salario: -1 }, 'minimum'],
  [{ antepenultimo_salario: 10000000.01 }, 'maximum'],
  [{ media_salarial: 10000000.01 }, 'maximum'],
  [{ modo: 'outro' }, 'enum'],
  [{ salario: 1 }, 'additionalProperties'],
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
      name: 'calcular_seguro_desemprego',
      annotations: { readOnlyHint: true },
    })
    await expect(registered.execute(base)).resolves.toMatchObject({
      resultado: { valor_parcela: 2166.66 },
    })
    expect(doc.getElementById('sdSalario1').value).toBe('')
    expect(doc.getElementById('sdResults').style.display).toBe('none')
  } finally {
    frame.remove()
  }
})
