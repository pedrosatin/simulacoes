const fs = require('node:fs')
const path = require('node:path')
const webmcp = require('./webmcp.js')
const {
  rendaFixaWebMCPTools,
  simularRendaFixa,
} = require('../renda-fixa/renda-fixa.js')
const {
  parcelamentoWebMCPTools,
  simularParcelamento,
} = require('../a-vista-vs-parcelado/a-vista-vs-parcelado.js')
const {
  inflacaoWebMCPTools,
  montarSerie,
  fatorAcumulado,
  corrigirValor,
  lerPercentual,
} = require('../correcao-inflacao/correcao-inflacao.js')

const renda = {
  valor: 10000,
  prazo: { dias: 365 },
  cdb_pct_do_cdi: 100,
  lci_pct_do_cdi: 90,
  prefixado_anual_pct: 10,
  ipca_real_anual_pct: 5,
}
const taxas = {
  cdi_anual_pct: 10,
  selic_meta_anual_pct: 10,
  selic_over_anual_pct: 10,
  tr_mensal_pct: 0,
  ipca_anual_pct: 0,
}
const parcela = { valor_parcelado: 3000, valor_a_vista: 2800, parcelas: 12 }
const inflacao = {
  modo: 'corrigir',
  indice: 'ipca',
  inicio: '2025-01',
  fim: '2025-04',
  valor: 1000,
}
const historico = [
  { data: '01/01/2025', valor: 10 },
  { data: '01/02/2025', valor: 1 },
  { data: '01/03/2025', valor: 2 },
  { data: '01/04/2025', valor: -0.5 },
]
const atuais = {
  4389: '13.6523',
  432: '13.75',
  11: '0.050788',
  226: '0.1388',
  13522: '4.634',
}

function respostaBCB(url) {
  const codigo = /sgs\.(\d+)\//.exec(url)[1]
  return Promise.resolve({
    ok: true,
    json: async () =>
      url.includes('/ultimos/')
        ? [{ data: '03/12/2026', valor: atuais[codigo] }]
        : historico.map((item) => ({ ...item, valor: String(item.valor) })),
  })
}

async function executar(tool, input) {
  const saida = await tool.execute(input)
  expect(webmcp.validateToolSchema(tool.outputSchema, saida)).toEqual(saida)
  return saida
}

beforeAll(() => Object.assign(global, webmcp))
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 4, 12))
  limparCacheBCB()
  global.fetch = jest.fn(respostaBCB)
  jest.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

test('Renda fixa reproduz os R$ 825 líquidos do CDB e aceita decimais do formulário', async () => {
  const [tool] = rendaFixaWebMCPTools()
  const manual = await executar(tool, { ...renda, ...taxas })
  expect(manual.produtos.find((p) => p.id === 'cdb')).toMatchObject({
    bruto: 1000,
    ir: 175,
    liquido: 825,
    montante: 10825,
  })
  const esperado = simularRendaFixa({
    valor: parseLocaleNumber('10.001,23'),
    prazo: { dias: 365 },
    dataAplicacao: new Date(),
    cdi: parseLocaleNumber('13,65') / 100,
    selicMeta: 0.1,
    selicOver: 0.1,
    tr: 0,
    ipca: 0,
    cdbPct: parseLocaleNumber('105,25') / 100,
    prefixado: 0.1,
    ipcaReal: 0.05,
    lciPct: 0.9,
  })
  const r = await executar(tool, {
    ...renda,
    ...taxas,
    valor: 10001.23,
    cdi_anual_pct: 13.65,
    cdb_pct_do_cdi: 105.25,
  })
  expect(r.produtos.map((p) => p.liquido)).toEqual(
    esperado.produtos.map((p) => webmcp.asShown(p.liquido)),
  )
  expect(fetch).not.toHaveBeenCalled()
})

test('Renda fixa consulta só taxas omitidas e preserva a precisão usada pela página', async () => {
  const [tool] = rendaFixaWebMCPTools()
  const r = await executar(tool, { ...renda, tr_mensal_pct: 0.14 })
  expect(r.taxas.cdi_anual_pct).toEqual({
    valor_pct: 13.6523,
    fonte: 'bcb',
    data: '03/12/2026',
  })
  expect(r.taxas.ipca_anual_pct.valor_pct).toBe(4.63)
  expect(r.taxas.tr_mensal_pct).toEqual({ valor_pct: 0.14, fonte: 'informada' })
  expect(
    fetch.mock.calls.map(([url]) => url.match(/sgs\.(\d+)\//)[1]).toSorted(),
  ).toEqual(['11', '13522', '432', '4389'])
})

test('Renda fixa mantém taxas de referência e avisa sobre a carência da LCI em 1 dia', async () => {
  fetch.mockRejectedValue(new Error('offline'))
  const [tool] = rendaFixaWebMCPTools()
  const r = await executar(tool, { ...renda, valor: 1e9, prazo: { dias: 1 } })
  expect(r.taxas.cdi_anual_pct).toEqual({ valor_pct: 13.65, fonte: 'fallback' })
  expect(r.produtos.find((p) => p.id === 'lci').disponivel).toBe(false)
  expect(r.avisos).toEqual([
    'API do Banco Central indisponível: há taxas de referência',
    'LCI ou LCA indisponível. Prazo mínimo de 6 meses.',
  ])
})

test('Parcelamento reproduz o custo e o ponto de equilíbrio conferidos à mão', async () => {
  const [tool] = parcelamentoWebMCPTools()
  const r = await executar(tool, {
    ...parcela,
    cdi_anual_pct: 13.65,
    antecipacao: { parcelas: 6, oferta: 1400 },
  })
  expect(r.custo_hoje_parcelado).toBe(2838.35)
  expect(r.antecipacao).toMatchObject({
    ponto_de_equilibrio: 1381.55,
    primeira_parcela: 7,
    vale_a_pena: false,
  })
  const esperado = simularParcelamento({
    productValue: parseLocaleNumber('3.000,25'),
    cashValue: parseLocaleNumber('2.800,75'),
    installments: 12,
    cdiRate: parseLocaleNumber('13,67'),
    cdiPercent: parseLocaleNumber('95,25'),
    isento: true,
    noAto: true,
    anticipation: { count: 6, month: 3, offer: parseLocaleNumber('1.400,11') },
    dataAplicacao: new Date(),
  })
  const decimais = await executar(tool, {
    ...parcela,
    valor_parcelado: 3000.25,
    valor_a_vista: 2800.75,
    cdi_anual_pct: 13.67,
    rentabilidade_pct_do_cdi: 95.25,
    aplicacao: 'isento',
    primeira_parcela: 'no_ato',
    antecipacao: { parcelas: 6, mes: 3, oferta: 1400.11 },
  })
  expect(decimais.custo_hoje_parcelado).toBe(
    webmcp.asShown(esperado.installmentResult.effectiveCost),
  )
  expect(decimais.antecipacao.custo_hoje).toBe(
    webmcp.asShown(esperado.anticipationResult.planCost),
  )
  expect(decimais.custo_hoje_sem_ir).toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
})

test('Parcelamento compara um segundo plano e abate o cashback do custo hoje', async () => {
  const [tool] = parcelamentoWebMCPTools()
  const base = { ...parcela, parcelas: 24, cdi_anual_pct: 13.65 }
  const sem = await executar(tool, base)
  expect(sem.outro_parcelamento).toBeUndefined()
  expect(sem.cashback_parcelado).toBeUndefined()

  const r = await executar(tool, {
    ...base,
    cashback_a_vista_pct: 1,
    outro_parcelamento: { parcelas: 12, cashback_pct: 5 },
  })
  expect(r.custo_hoje_parcelado).toBe(sem.custo_hoje_parcelado)
  expect(r.cashback_a_vista).toBe(28)
  expect(r.custo_a_vista).toBe(2772)
  expect(r.outro_parcelamento).toMatchObject({
    parcelas: 12,
    valor_parcela: 250,
    cashback: 150,
    custo_hoje: 2688.35,
  })
  const empate = await executar(tool, {
    valor_parcelado: 1000,
    valor_a_vista: 950,
    parcelas: 1,
    primeira_parcela: 'no_ato',
    cashback_parcelado_pct: 5,
    cdi_anual_pct: 13.65,
    outro_parcelamento: { parcelas: 1, cashback_pct: 5 },
  })
  expect(empate.melhor).toBe('empate')
  expect(empate.ranking).toMatchObject({ melhor: 'empate', economia: 0 })
  expect(empate.ranking.segunda_melhor).toBeUndefined()
  expect(r.ranking.melhor).toBe('outro_parcelamento')
  expect(r.ranking.segunda_melhor).toBe('parcelado')
  expect(r.ranking.economia).toBeCloseTo(sem.custo_hoje_parcelado - 2688.35, 1)
  await expect(
    executar(tool, {
      ...parcela,
      parcelas: 60,
      cdi_anual_pct: 100,
      rentabilidade_pct_do_cdi: 200,
      cashback_parcelado_pct: 30,
    }),
  ).rejects.toThrow('fora do intervalo')
})

test('Parcelamento identifica o CDI de referência e a antecipação fora da escala', async () => {
  fetch.mockRejectedValue(new Error('offline'))
  const [tool] = parcelamentoWebMCPTools()
  const r = await executar(tool, {
    valor_parcelado: 10000,
    valor_a_vista: 9000,
    parcelas: 1,
    antecipacao: { parcelas: 1, oferta: 0.01 },
  })
  expect(r.cdi).toEqual({ valor_pct: 13.65, fonte: 'fallback' })
  expect(r.antecipacao.taxa_oferta_mensal_pct).toBeUndefined()
  expect(r.avisos).toEqual([
    'CDI: taxa de referência.',
    'A taxa mensal equivalente está fora do intervalo calculado.',
  ])
  const limite = await executar(tool, {
    ...parcela,
    parcelas: 60,
    rentabilidade_pct_do_cdi: 200,
    cdi_anual_pct: 0,
    antecipacao: { parcelas: 1, mes: 59, oferta: 25 },
  })
  expect(limite.custo_hoje_parcelado).toBe(3000)
})

test('Inflação reproduz o fator 1,025049 e o mês do último índice aplicado', async () => {
  const [tool] = inflacaoWebMCPTools()
  const r = await executar(tool, { ...inflacao, valor: 1000.23 })
  const { fator } = fatorAcumulado(
    montarSerie(historico).variacoes,
    inflacao.inicio,
    inflacao.fim,
  )
  const esperado = corrigirValor(parseLocaleNumber('1.000,23'), fator)
  expect(r.fator).toBe(1.025049)
  expect(r.valor_corrigido).toBe(webmcp.asShown(esperado.corrigido))
  expect(r.serie).toEqual({
    fonte: 'bcb',
    indice: 'ipca',
    primeiro_mes: '2025-02',
    ultimo_mes: '2025-04',
    variacao_ultimo_mes_pct: -0.5,
  })
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=01/07/1994&dataFinal=04/12/2026',
  ])
})

test('Inflação rejeita histórico indisponível e aceita o índice manual com decimais', async () => {
  fetch.mockRejectedValue(new Error('offline'))
  const [tool] = inflacaoWebMCPTools()
  await expect(tool.execute(inflacao)).rejects.toThrow(
    'Informe a inflação acumulada',
  )
  const r = await executar(tool, {
    ...inflacao,
    inflacao_acumulada_pct: 4.5,
    valor: 1000.23,
  })
  const esperado = corrigirValor(
    parseLocaleNumber('1.000,23'),
    1 + lerPercentual('4,50') / 100,
  )
  expect(r.valor_corrigido).toBe(webmcp.asShown(esperado.corrigido))
  expect(r.serie).toEqual({ fonte: 'informada' })
  expect(fetch).toHaveBeenCalledTimes(1)
  const reajuste = await executar(tool, {
    ...inflacao,
    modo: 'reajuste',
    valor_novo: 1100,
    inflacao_acumulada_pct: 5,
  })
  expect(reajuste).toMatchObject({
    ganho_real_pct: 4.76,
    reposicao: 1050,
    situacao: 'ganho',
  })
  const limite = await executar(tool, {
    ...inflacao,
    inicio: '1994-07',
    valor: 1e12,
    inflacao_acumulada_pct: 1e6,
  })
  expect(limite.fator).toBe(10001)

  // Depois da falha, a próxima chamada deve poder consultar de novo.
  fetch.mockImplementation(respostaBCB)
  const recuperado = await executar(tool, inflacao)
  expect(recuperado.serie.indice).toBe('ipca')
  expect(recuperado.valor_corrigido).toBe(1025.05)
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('Inflação rejeita um mês sem publicação dentro do período', async () => {
  fetch.mockResolvedValue({
    ok: true,
    json: async () => [
      { data: '01/02/2025', valor: '1' },
      { data: '01/04/2025', valor: '-0.5' },
    ],
  })
  const [tool] = inflacaoWebMCPTools()
  await expect(tool.execute(inflacao)).rejects.toThrow('03/2025')
})

test.each([
  [rendaFixaWebMCPTools, renda, { prazo: { meses: 361 } }, 'maximum'],
  [rendaFixaWebMCPTools, renda, { prazo: { meses: 1, dias: 1 } }, 'oneOf'],
  [rendaFixaWebMCPTools, renda, { cdi_anual_pct: -200 }, 'exclusiveMinimum'],
  [rendaFixaWebMCPTools, renda, { tr_mensal_pct: -0.001 }, 'minimum'],
  [rendaFixaWebMCPTools, renda, { selic_meta_anual_pct: -200 }, 'minimum'],
  [rendaFixaWebMCPTools, renda, { selic_over_anual_pct: -200 }, 'minimum'],
  [rendaFixaWebMCPTools, renda, { tr_mensal_pct: -200 }, 'minimum'],
  [rendaFixaWebMCPTools, renda, { ipca_anual_pct: -200 }, 'minimum'],
  [rendaFixaWebMCPTools, renda, { valor: '1.000,00' }, 'type'],
  [rendaFixaWebMCPTools, renda, { outro: 1 }, 'additionalProperties'],
  [parcelamentoWebMCPTools, parcela, { parcelas: 61 }, 'maximum'],
  [parcelamentoWebMCPTools, parcela, { cdi_anual_pct: -200 }, 'minimum'],
  [parcelamentoWebMCPTools, parcela, { valor_parcelado: '3.000' }, 'type'],
  [parcelamentoWebMCPTools, parcela, { outro: 1 }, 'additionalProperties'],
  [parcelamentoWebMCPTools, parcela, { cashback_a_vista_pct: 31 }, 'maximum'],
  [
    parcelamentoWebMCPTools,
    parcela,
    { outro_parcelamento: { cashback_pct: 1 } },
    'required',
  ],
  [parcelamentoWebMCPTools, parcela, { valor_parcelado: 1.5e308 }, 'maximum'],
  [
    parcelamentoWebMCPTools,
    parcela,
    { valor_a_vista: 3000 },
    'menor que o valor parcelado',
  ],
  [
    parcelamentoWebMCPTools,
    parcela,
    { antecipacao: { parcelas: 6, mes: 7, oferta: 10 } },
    'depois do mês',
  ],
  [inflacaoWebMCPTools, inflacao, { inflacao_acumulada_pct: -100 }, 'oneOf'],
  [inflacaoWebMCPTools, inflacao, { inicio: '2025-13' }, 'oneOf'],
  [inflacaoWebMCPTools, inflacao, { valor: '1.000,00' }, 'oneOf'],
  [inflacaoWebMCPTools, inflacao, { outro: 1 }, 'oneOf'],
  [inflacaoWebMCPTools, inflacao, { modo: 'reajuste' }, 'oneOf'],
  [inflacaoWebMCPTools, inflacao, { valor_novo: 1 }, 'oneOf'],
  [inflacaoWebMCPTools, inflacao, { inicio: '1994-06' }, 'Comece em 07/1994'],
])(
  'recusa entrada inválida em %p com base %j e alteração %j',
  async (factory, base, invalida, mensagem) => {
    const [tool] = factory()
    await expect(tool.execute({ ...base, ...invalida })).rejects.toThrow(
      mensagem,
    )
    expect(fetch).not.toHaveBeenCalled()
  },
)

test.each([
  [
    'renda-fixa',
    'calcular_renda_fixa',
    renda,
    'rfValor',
    [11, 226, 432, 4389, 13522],
  ],
  [
    'a-vista-vs-parcelado',
    'calcular_a_vista_ou_parcelado',
    parcela,
    'productValue',
    [4389],
  ],
  [
    'correcao-inflacao',
    'calcular_correcao_inflacao',
    inflacao,
    'ciValor',
    [433],
  ],
])(
  '%s registra no DOMContentLoaded e divide a consulta iniciada pela página',
  async (pasta, nome, input, campo, series) => {
    const diretorio = path.join(__dirname, '..', pasta)
    const html = fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8')
    const frame = document.createElement('iframe')
    document.body.append(frame)
    try {
      const page = frame.contentWindow
      const doc = page.document
      page.Element.prototype.scrollIntoView = () => {}
      doc.body.innerHTML = html.slice(
        html.indexOf('<body>') + 6,
        html.indexOf('</body>'),
      )
      doc.modelContext = { registerTool: jest.fn() }
      page.fetch = jest.fn(respostaBCB)
      page.eval(
        Array.from(doc.querySelectorAll('script[src]'), (script) =>
          fs.readFileSync(
            path.join(diretorio, script.getAttribute('src')),
            'utf8',
          ),
        ).join('\n'),
      )
      expect(doc.modelContext.registerTool).not.toHaveBeenCalled()
      doc.dispatchEvent(new page.Event('DOMContentLoaded'))
      await Promise.resolve()
      expect(doc.modelContext.registerTool).toHaveBeenCalledTimes(1)
      const [[tool]] = doc.modelContext.registerTool.mock.calls
      expect(tool).toMatchObject({
        name: nome,
        annotations: { readOnlyHint: true },
      })
      const antes = doc.getElementById(campo).value
      await executar(tool, input)
      expect(doc.getElementById(campo).value).toBe(antes)
      expect(
        page.fetch.mock.calls
          .filter(([url]) => url.includes('api.bcb.gov.br'))
          .map(([url]) => Number(url.match(/sgs\.(\d+)\//)[1]))
          .toSorted((a, b) => a - b),
      ).toEqual(series)
    } finally {
      frame.remove()
    }
  },
)
