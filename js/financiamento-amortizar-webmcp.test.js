const fs = require('node:fs')
const path = require('node:path')
const { asShown, validateToolSchema } = require('./webmcp.js')
const financiamento = require('../financiamento/financiamento.js')
const amortizar = require('../amortizar-ou-investir/amortizar-ou-investir.js')

const hoje = () => new Date(2026, 11, 4)
const baseFinanciamento = {
  valor_bem: 125000,
  entrada: 25000,
  juros: { mensal_pct: 1 },
  prazo_meses: 12,
  tr_mensal_pct: 0,
}
const baseAmortizar = {
  saldo_devedor: 10000,
  juros: { mensal_pct: 1 },
  prazo_meses: 12,
  extra_unico: 3000,
  mes_extra: 3,
  cdi_anual_pct: 13.65,
  tr_mensal_pct: 0,
}

const semConsulta = () => {
  throw new Error('A taxa informada dispensa a consulta')
}
const [financiarTool] = financiamento.financiamentoWebMCPTools(semConsulta)
const [amortizarTool] = amortizar.amortizarWebMCPTools({
  hoje,
  buscarCDI: semConsulta,
  buscarTR: semConsulta,
})

async function executar(tool, entrada) {
  const saida = await tool.execute(entrada)
  expect(validateToolSchema(tool.outputSchema, saida)).toEqual(saida)
  return saida
}

describe('Financiamento', () => {
  it('compara SAC e Price no caso conhecido de R$ 100 mil financiados', async () => {
    const puro = financiamento.compararSistemas({
      valorBem: 125000,
      entrada: 25000,
      taxa: 1,
      periodo: 'mes',
      prazo: 12,
    })
    const saida = await executar(financiarTool, baseFinanciamento)
    expect(saida).toMatchObject({
      manchete: financiamento.resumirComparacao(puro).manchete,
      valor_financiado: 100000,
      sac: { primeira_parcela: 9333.33, total_juros: 6500, total_pago: 106500 },
      price: {
        primeira_parcela: 8884.88,
        total_juros: 6618.56,
        total_pago: 106618.56,
      },
      tr: { valor_pct: 0, fonte: 'informada' },
    })
    expect(saida.sac.por_mes).toHaveLength(12)
    expect(saida.sac.por_mes[11].saldo).toBe(0)
    expect(saida.price.cet_mensal_pct).toBe(
      asShown(puro.price.cet.mensal * 100, 4),
    )
  })

  it('preserva centavos, taxa decimal e correção da TR', async () => {
    const puro = financiamento.compararSistemas({
      valorBem: financiamento.lerValor('350.000,50'),
      entrada: financiamento.lerValor('50.000,25'),
      taxa: financiamento.lerTaxa('0,89'),
      periodo: 'mes',
      prazo: 30,
      seguros: financiamento.lerValor('85,35'),
      administracao: financiamento.lerValor('25,10'),
      tr: financiamento.lerTR('0,1705'),
    })
    const saida = await executar(financiarTool, {
      valor_bem: 350000.5,
      entrada: 50000.25,
      juros: { mensal_pct: 0.89 },
      prazo_meses: 30,
      seguros_mensais: 85.35,
      administracao_mensal: 25.1,
      tr_mensal_pct: 0.1705,
    })
    expect(saida.valor_financiado).toBe(300000.25)
    expect(saida.taxa_mensal_pct).toBe(0.89)
    for (const chave of ['sac', 'price']) {
      expect(saida[chave]).toMatchObject({
        primeira_parcela: puro[chave].primeira,
        total_pago: puro[chave].totalPago,
        total_custos: puro[chave].totalCustos,
        total_correcao: puro[chave].totalCorrecao,
        por_ano: financiamento.resumirPorAno(puro[chave].parcelas),
      })
      expect(saida[chave].por_mes).toBeUndefined()
    }
  })

  it('usa a TR consultada e mantém o resumo anual no prazo máximo', async () => {
    const buscarTR = jest
      .fn()
      .mockResolvedValue({ valor: 0.17051, data: '04/12/2026' })
    const [tool] = financiamento.financiamentoWebMCPTools(buscarTR)
    const saida = await executar(tool, {
      ...baseFinanciamento,
      tr_mensal_pct: undefined,
      juros: { anual_nominal_pct: 180 },
      prazo_meses: 420,
    })
    expect(buscarTR).toHaveBeenCalledWith()
    expect(saida.tr).toEqual({
      valor_pct: 0.1705,
      fonte: 'bcb',
      data: '04/12/2026',
    })
    expect(saida.taxa_mensal_pct).toBe(15)
    expect(saida.price.por_ano).toHaveLength(35)
  })

  it('usa TR zero quando a consulta falha', async () => {
    const [tool] = financiamento.financiamentoWebMCPTools(async () => ({
      valor: 0,
      data: '04/12/2026',
      fallback: true,
    }))
    const saida = await executar(tool, {
      ...baseFinanciamento,
      tr_mensal_pct: undefined,
    })
    expect(saida.tr).toEqual({ valor_pct: 0, fonte: 'fallback' })
    expect(saida.avisos).toContain(
      'Banco Central indisponível. A conta usa TR zero.',
    )
  })

  it('preserva o aviso da página para entrada igual ao valor do bem', async () => {
    expect(
      await executar(financiarTool, { ...baseFinanciamento, entrada: 125000 }),
    ).toEqual({
      aviso: 'A entrada precisa ser menor que o valor do bem.',
    })
  })

  it('omite o CET quando o saldo arredonda para zero', async () => {
    const saida = await executar(financiarTool, {
      ...baseFinanciamento,
      valor_bem: 0.001,
      entrada: 0,
      juros: { mensal_pct: 0 },
      prazo_meses: 1,
    })
    expect(saida.price.primeira_parcela).toBe(0)
    expect(saida.price.cet_mensal_pct).toBeUndefined()
  })
})

describe('Amortizar ou investir', () => {
  it('repete o caso conhecido em que reduzir prazo vence por R$ 11,46', async () => {
    const puro = amortizar.calcular(
      {
        saldo: 10000,
        taxa: 1,
        periodo: 'mes',
        prazo: 12,
        sistema: 'sac',
        extraUnico: 3000,
        mesExtra: 3,
        percentualCDI: 100,
        cdi: 13.65,
      },
      hoje(),
    )
    const saida = await executar(amortizarTool, baseAmortizar)
    expect(saida).toMatchObject({
      manchete: amortizar.manchete(puro),
      vencedor: 'prazo',
      diferenca_patrimonio: 11.46,
      caminhos: { prazo: { patrimonio: puro.caminhos.prazo.patrimonio } },
    })
  })

  it('compara centavos e taxas decimais com as entradas do formulário', async () => {
    const puro = amortizar.calcular(
      {
        saldo: amortizar.lerValor('350.000,50'),
        taxa: amortizar.lerTaxa('0,89'),
        periodo: 'mes',
        prazo: 36,
        sistema: 'price',
        extraUnico: amortizar.lerValor('50.000,25'),
        mesExtra: 7,
        extraMensal: amortizar.lerValor('125,75'),
        percentualCDI: amortizar.lerTaxa('100,25'),
        cdi: amortizar.lerTaxa('13,65'),
        tr: amortizar.lerTaxa('0,1705'),
      },
      hoje(),
    )
    const saida = await executar(amortizarTool, {
      saldo_devedor: 350000.5,
      juros: { mensal_pct: 0.89 },
      prazo_meses: 36,
      sistema: 'price',
      extra_unico: 50000.25,
      mes_extra: 7,
      extra_mensal: 125.75,
      percentual_cdi: 100.25,
      cdi_anual_pct: 13.65,
      tr_mensal_pct: 0.1705,
    })
    expect(saida.taxa_mensal_pct).toBe(0.89)
    expect(saida.manchete).toBe(amortizar.manchete(puro))
    for (const [chave, c] of Object.entries(puro.caminhos)) {
      expect(saida.caminhos[chave]).toEqual({
        mes_quitacao: c.prazoFinal,
        parcela_apos_extra: c.parcelaDepois,
        ultima_parcela: c.ultimaParcela,
        juros_pagos: c.jurosPagos,
        juros_economizados: c.jurosEconomizados,
        correcao_economizada: c.correcaoEconomizada,
        aportado: asShown(c.aplicacao.aportado),
        impostos: asShown(c.aplicacao.ir + c.aplicacao.iof),
        patrimonio: c.patrimonio,
      })
    }
  })

  it('informa CDI e TR consultados com a data de cada série', async () => {
    const buscarCDI = jest
      .fn()
      .mockResolvedValue({ valor: 13.654, data: '04/12/2026' })
    const buscarTR = jest
      .fn()
      .mockResolvedValue({ valor: 0.17051, data: '01/12/2026' })
    const [tool] = amortizar.amortizarWebMCPTools({ hoje, buscarCDI, buscarTR })
    const saida = await executar(tool, {
      ...baseAmortizar,
      cdi_anual_pct: undefined,
      tr_mensal_pct: undefined,
    })
    expect(buscarCDI).toHaveBeenCalledWith()
    expect(buscarTR).toHaveBeenCalledWith()
    expect(saida.cdi).toEqual({
      valor_pct: 13.65,
      fonte: 'bcb',
      data: '04/12/2026',
    })
    expect(saida.tr).toEqual({
      valor_pct: 0.1705,
      fonte: 'bcb',
      data: '01/12/2026',
    })
    const puro = amortizar.calcular(
      {
        saldo: 10000,
        taxa: 1,
        periodo: 'mes',
        prazo: 12,
        sistema: 'sac',
        extraUnico: 3000,
        mesExtra: 3,
        percentualCDI: 100,
        cdi: 13.65,
        tr: 0.1705,
      },
      hoje(),
    )
    expect(saida.caminhos.investir.patrimonio).toBe(
      puro.caminhos.investir.patrimonio,
    )
  })

  it('usa CDI de referência sem resposta e aceita o limite do prazo', async () => {
    const [tool] = amortizar.amortizarWebMCPTools({
      hoje,
      buscarCDI: async () => ({
        valor: 13.65,
        data: '04/12/2026',
        fallback: true,
      }),
      buscarTR: semConsulta,
    })
    const saida = await executar(tool, {
      ...baseAmortizar,
      prazo_meses: 420,
      saldo_devedor: 100000000,
      cdi_anual_pct: undefined,
      percentual_cdi: 300,
    })
    expect(saida.cdi).toEqual({ valor_pct: 13.65, fonte: 'fallback' })
    expect(saida.avisos).toContain(
      'CDI de referência, sem resposta do Banco Central.',
    )
    expect(saida.horizonte_meses).toBe(420)
  })

  it('mostra empate quando o extra cai no fim do contrato', async () => {
    const saida = await executar(amortizarTool, {
      ...baseAmortizar,
      mes_extra: 12,
    })
    expect(saida.manchete).toBe('Os três caminhos empatam')
    expect(saida.vencedor).toBeUndefined()
    expect(saida.caminhos.prazo.parcela_apos_extra).toBeUndefined()
  })

  it.each([
    [{ mes_extra: 13 }, 'Informe o mês do valor único, de 1 a 12.'],
    [{ extra_unico: 0 }, 'Informe o valor único, o valor por mês ou os dois.'],
  ])('preserva o aviso para %p', async (campos, aviso) => {
    expect(
      await executar(amortizarTool, { ...baseAmortizar, ...campos }),
    ).toEqual({ aviso })
  })
})

describe.each([
  [financiarTool, baseFinanciamento, 'valor_bem'],
  [amortizarTool, baseAmortizar, 'saldo_devedor'],
])('$name', (tool, base, campoValor) => {
  it.each([
    [{ juros: { mensal_pct: 15.01 } }, 'maximum'],
    [{ juros: { anual_nominal_pct: 180.01 } }, 'maximum'],
    [{ juros: { anual_efetiva_pct: 435.03 } }, 'maximum'],
    [{ juros: { mensal_pct: 1, anual_efetiva_pct: 12 } }, 'oneOf'],
    [{ juros: {} }, 'oneOf'],
    [{ tr_mensal_pct: 2.01 }, 'maximum'],
    [{ prazo_meses: 421 }, 'maximum'],
    [{ prazo_meses: 1.5 }, 'type'],
    [{ extra: 1 }, 'additionalProperties'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(tool.execute({ ...base, ...campos })).rejects.toThrow(regra)
  })

  it('recusa moeda em texto e aceita taxa anual efetiva no teto', async () => {
    await expect(
      tool.execute({ ...base, [campoValor]: '10000' }),
    ).rejects.toThrow('type')
    const saida = await executar(tool, {
      ...base,
      juros: { anual_efetiva_pct: taxaAnualDeMensal(0.15) * 100 },
      tr_mensal_pct: 2,
    })
    expect(saida.taxa_mensal_pct).toBe(15)
  })
})

it.each([
  [{ cdi_anual_pct: 0 }, 'exclusiveMinimum'],
  [{ percentual_cdi: 301 }, 'maximum'],
  [{ saldo_devedor: 100000001 }, 'maximum'],
  [{ sistema: 'outro' }, 'enum'],
])('recusa %p na amortização pelo schema', async (campos, regra) => {
  await expect(
    amortizarTool.execute({ ...baseAmortizar, ...campos }),
  ).rejects.toThrow(regra)
})

it.each([
  [
    'financiamento',
    financiarTool,
    baseFinanciamento,
    'assetValue',
    'loanResults',
    { valor_financiado: 100000 },
    [7811],
  ],
  [
    'amortizar-ou-investir',
    amortizarTool,
    baseAmortizar,
    'balance',
    'payoffResults',
    { vencedor: 'prazo' },
    [4389, 7811],
  ],
])(
  '%s registra no DOMContentLoaded e mantém vazio o formulário',
  async (pasta, tool, entrada, campo, painel, esperado, series) => {
    const diretorio = path.join(__dirname, '..', pasta)
    const html = fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8')
    const frame = document.createElement('iframe')
    document.body.append(frame)
    try {
      const page = frame.contentWindow
      const doc = page.document
      doc.body.innerHTML = html.slice(
        html.indexOf('<body>') + 6,
        html.indexOf('</body>'),
      )
      doc.modelContext = { registerTool: jest.fn() }
      page.fetch = jest.fn(async (url) => ({
        ok: true,
        json: async () => [
          { valor: url.includes('.4389/') ? '13.65' : '0', data: '04/12/2026' },
        ],
      }))
      const scripts = Array.from(
        doc.querySelectorAll('script[src]'),
        (script) =>
          fs.readFileSync(
            path.join(diretorio, script.getAttribute('src')),
            'utf8',
          ),
      )
      page.eval(scripts.join('\n'))
      expect(doc.modelContext.registerTool).not.toHaveBeenCalled()
      doc.dispatchEvent(new page.Event('DOMContentLoaded'))
      await Promise.resolve()
      expect(doc.modelContext.registerTool).toHaveBeenCalledTimes(1)
      const [[registrada]] = doc.modelContext.registerTool.mock.calls
      expect(registrada).toMatchObject({
        name: tool.name,
        annotations: { readOnlyHint: true },
      })
      const { cdi_anual_pct: _cdi, tr_mensal_pct: _tr, ...semTaxas } = entrada
      expect(await executar(registrada, semTaxas)).toMatchObject(esperado)
      expect(
        page.fetch.mock.calls
          .map(([url]) => url)
          .filter((url) => url.includes('api.bcb.gov.br'))
          .toSorted(),
      ).toEqual(
        series
          .map(
            (id) =>
              `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${id}/dados/ultimos/1?formato=json`,
          )
          .toSorted(),
      )
      expect(doc.getElementById(campo).value).toBe('')
      expect(doc.getElementById(painel).hidden).toBe(true)
    } finally {
      frame.remove()
    }
  },
)
