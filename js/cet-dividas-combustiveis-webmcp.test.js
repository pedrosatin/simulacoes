const fs = require('node:fs')
const path = require('node:path')
const { validateToolSchema, asShown } = require('./webmcp.js')
const { simularEmprestimo } = require('./cet.js')
const {
  cetWebMCPTools,
  resumirProposta,
  resumirComparacao,
} = require('../cet-emprestimo/cet-emprestimo.js')
const {
  dividasWebMCPTools,
  compararEstrategias,
  montarAviso,
} = require('../quitar-dividas/quitar-dividas.js')
const {
  combustiveisWebMCPTools,
  compararCombustiveis,
  resumir,
} = require('../alcool-ou-gasolina/alcool-ou-gasolina.js')

const [cet] = cetWebMCPTools()
const [dividas] = dividasWebMCPTools()
const [combustiveis] = combustiveisWebMCPTools()

async function executar(tool, entrada) {
  const saida = await tool.execute(entrada)
  expect(validateToolSchema(tool.outputSchema, saida)).toEqual(saida)
  return saida
}

const propostaA = {
  parcelas: 24,
  taxa_mensal_pct: 2,
  tarifas: 500,
  seguro: 300,
}
const propostaB = { parcelas: 24, taxa_mensal_pct: 2.3 }
const entradaCET = { valor: 10000, propostas: [propostaA, propostaB] }

describe('CET de empréstimo', () => {
  it('repete o exemplo conhecido de duas propostas de R$ 10 mil', async () => {
    const a = simularEmprestimo({
      valor: 10000,
      prazo: 24,
      taxaMensal: 0.02,
      tarifas: 500,
      seguroUnico: 300,
    })
    const b = simularEmprestimo({ valor: 10000, prazo: 24, taxaMensal: 0.023 })
    expect(await executar(cet, entradaCET)).toMatchObject({
      ...resumirComparacao(a, b),
      mais_barata: 'B',
      propostas: [
        { parcela: 587.42, total_pago: 14098.08, cet_anual_pct: 41.78 },
        { parcela: 562.66, total_pago: 13503.84, cet_anual_pct: 35.39 },
      ],
    })
  })

  it('preserva centavos com taxa anual, IOF do contrato e seguro mensal', async () => {
    const entrada = {
      valor: 1500.75,
      propostas: [
        {
          parcelas: 12,
          taxa_anual_pct: 12.5,
          tarifas: 10.25,
          seguro: 4.5,
          tipo_seguro: 'mensal',
          cobranca: 'descontado',
          iof_contrato: 20.75,
        },
      ],
    }
    const puro = simularEmprestimo({
      valor: entrada.valor,
      prazo: 12,
      taxaMensal: taxaMensalDeAnual(0.125),
      tarifas: 10.25,
      seguroMensal: 4.5,
      cobranca: 'descontado',
      iof: 20.75,
    })
    expect(await executar(cet, entrada)).toMatchObject({
      ...resumirProposta(puro),
      propostas: [
        {
          principal: 1500.75,
          liberado: 1469.75,
          seguro_total: 54,
          iof: 20.75,
          parcela: puro.parcela,
          cet_mensal_pct: asShown(puro.cet.mensal * 100),
        },
      ],
    })
  })

  it('usa as alíquotas informadas e aceita os tetos do formulário', async () => {
    const saida = await executar(cet, {
      valor: 100000000,
      iof_adicional_pct: 5,
      iof_diario_pct: 0.1,
      propostas: [
        { parcelas: 420, taxa_mensal_pct: 30, cobranca: 'descontado' },
      ],
    })
    const puro = simularEmprestimo({
      valor: 100000000,
      prazo: 420,
      taxaMensal: 0.3,
      cobranca: 'descontado',
      aliquotas: { adicional: 0.05, diaria: 0.001 },
    })
    expect(saida.propostas[0]).toMatchObject({
      iof: puro.iof,
      liberado: puro.liberado,
    })
  })

  it('mostra o empate e aceita IOF zero do contrato', async () => {
    const proposta = { ...propostaB, iof_contrato: 0 }
    const saida = await executar(cet, {
      valor: 10000,
      propostas: [proposta, proposta],
    })
    expect(saida.manchete).toBe('As duas têm o mesmo CET')
    expect(saida.mais_barata).toBeUndefined()
    expect(saida.propostas[0].iof).toBe(0)
  })

  it('preserva o aviso quando os descontos consomem o valor', async () => {
    const saida = await executar(cet, {
      valor: 100,
      propostas: [
        { ...propostaA, tarifas: 100, seguro: 0, cobranca: 'descontado' },
      ],
    })
    expect(saida).toEqual({
      aviso: expect.stringContaining('não sobra nada a liberar'),
    })
  })

  it('preserva o aviso quando o CET não pode ser calculado', async () => {
    const proposta = {
      parcelas: 1,
      taxa_mensal_pct: 30,
      tarifas: 99.99,
      iof_contrato: 0,
      cobranca: 'descontado',
    }
    const saida = await executar(cet, {
      valor: 100,
      propostas: [proposta, proposta],
    })
    expect(saida.manchete).toBe('Não deu para comparar pelo CET')
    expect(saida.propostas[0]).toMatchObject({ liberado: 0.01, parcela: 130 })
    expect(saida.propostas[0].cet_anual_pct).toBeUndefined()
  })

  it.each([
    [{ valor: 0 }, 'exclusiveMinimum'],
    [{ propostas: [] }, 'minItems'],
    [{ propostas: [propostaA, propostaB, propostaA] }, 'maxItems'],
    [{ propostas: [{ parcelas: 1 }] }, 'oneOf'],
    [{ propostas: [{ ...propostaA, taxa_anual_pct: 12 }] }, 'oneOf'],
    [{ propostas: [{ ...propostaA, parcelas: '24' }] }, 'type'],
    [{ propostas: [{ ...propostaA, taxa_mensal_pct: 30.01 }] }, 'maximum'],
    [{ propostas: [{ parcelas: 1, taxa_anual_pct: 2230 }] }, 'maximum'],
    [
      { propostas: [{ ...propostaA, desconhecido: 0 }] },
      'additionalProperties',
    ],
    [{ iof_diario_pct: 0.11 }, 'maximum'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(cet.execute({ ...entradaCET, ...campos })).rejects.toThrow(
      regra,
    )
  })
})

const duasDividas = [
  { nome: 'A', saldo: 1000, juros: 10, minimo: 50 },
  { nome: 'B', saldo: 500, juros: 2, minimo: 50 },
]
const entradaDividas = { dividas: duasDividas, orcamento: 600 }

describe('Quitar dívidas', () => {
  it('repete as duas estratégias conferidas mês a mês', async () => {
    const puro = compararEstrategias(entradaDividas)
    const saida = await executar(dividas, entradaDividas)
    expect(saida).toMatchObject({
      melhor: 'avalanche',
      economia: 74.02,
      aviso: montarAviso(puro),
      avalanche: { meses: 3, total_juros: 188.08, total_pago: 1688.08 },
      bola_de_neve: { meses: 3, total_juros: 262.1, total_pago: 1762.1 },
    })
    expect(saida.avalanche.cronograma.map((linha) => linha.saldo)).toEqual([
      1010, 474.2, 0,
    ])
    expect(saida.bola_de_neve.ordem[0]).toEqual({
      nome: 'B',
      mes: 1,
      juros: 10,
    })
  })

  it('aceita centavos e preenche o nome omitido como o formulário', async () => {
    const saida = await executar(dividas, {
      dividas: [{ saldo: 1500.75, juros: 0, minimo: 500.25 }],
      orcamento: 500.25,
    })
    expect(saida.melhor).toBeUndefined()
    expect(saida.avalanche).toMatchObject({
      meses: 3,
      total_pago: 1500.75,
      ordem: [{ nome: 'Dívida 1', mes: 3, juros: 0 }],
    })
    expect(saida.bola_de_neve).toEqual(saida.avalanche)
  })

  it('aceita dez dívidas no teto de saldo e juros', async () => {
    const saida = await executar(dividas, {
      dividas: Array.from({ length: 10 }, () => ({
        saldo: 100000000,
        juros: 50,
        minimo: 0,
      })),
      orcamento: 0.01,
    })
    expect(saida.avalanche).toMatchObject({
      quitado: false,
      abertas: expect.arrayContaining(['Dívida 10']),
    })
    expect(saida.avalanche.total_juros).toBeUndefined()
    expect(saida.aviso).toContain(
      'O mínimo é menor que os juros do primeiro mês',
    )
  })

  it('recomenda a única estratégia que quita e agrupa a outra por ano', async () => {
    const saida = await executar(dividas, {
      dividas: [
        { nome: 'A', saldo: 100, juros: 20, minimo: 0 },
        { nome: 'B', saldo: 50, juros: 1, minimo: 0 },
      ],
      orcamento: 25,
    })
    expect(saida).toMatchObject({
      melhor: 'avalanche',
      avalanche: { meses: 12, periodo: 'mes' },
      bola_de_neve: { quitado: false, periodo: 'ano', abertas: ['A'] },
    })
  })

  it('mostra o mínimo efetivo quando ele ultrapassa o orçamento', async () => {
    expect(
      await executar(dividas, { ...entradaDividas, orcamento: 99.99 }),
    ).toEqual({
      aviso: expect.stringContaining('O orçamento não cobre os mínimos'),
    })
  })

  it.each([
    [{ dividas: [] }, 'minItems'],
    [{ dividas: Array(11).fill(duasDividas[0]) }, 'maxItems'],
    [{ dividas: [{ ...duasDividas[0], nome: 'a'.repeat(41) }] }, 'pattern'],
    [{ dividas: [{ ...duasDividas[0], juros: 51 }] }, 'maximum'],
    [{ dividas: [{ ...duasDividas[0], saldo: '500' }] }, 'type'],
    [{ dividas: [{ ...duasDividas[0], outro: 0 }] }, 'additionalProperties'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(
      dividas.execute({ ...entradaDividas, ...campos }),
    ).rejects.toThrow(regra)
  })
})

const entradaCombustivel = {
  preco_etanol: 4.2,
  preco_gasolina: 6.3,
  consumo_etanol: 8.4,
  consumo_gasolina: 12,
  tanque: 50,
  km_mes: 1000,
}

describe('Álcool ou gasolina', () => {
  it('repete a economia conhecida por tanque e por mês com preços decimais', async () => {
    const puro = compararCombustiveis({
      precoEtanol: 4.2,
      precoGasolina: 6.3,
      consumoEtanol: 8.4,
      consumoGasolina: 12,
      tanque: 50,
      kmMes: 1000,
    })
    expect(await executar(combustiveis, entradaCombustivel)).toEqual({
      ...resumir(puro),
      melhor: 'etanol',
      por_consumo: true,
      paridade_pct: 66.7,
      preco_equilibrio: 4.41,
      custo_etanol_por_km: 0.5,
      custo_gasolina_por_km: 0.525,
      autonomia_km: 420,
      economia_por_tanque: 10.5,
      economia_por_mes: 25,
    })
  })

  it('usa 70% sem consumo e deixa as economias de fora', async () => {
    const saida = await executar(combustiveis, {
      preco_etanol: 7.01,
      preco_gasolina: 10,
      tanque: 50,
    })
    expect(saida).toMatchObject({
      por_consumo: false,
      melhor: 'gasolina',
      preco_equilibrio: 7,
    })
    expect(saida.economia_por_tanque).toBeUndefined()
    expect(saida.nota).toContain('referência de 70%')
  })

  it('aceita os tetos e mostra o empate pelo consumo', async () => {
    const saida = await executar(combustiveis, {
      preco_etanol: 100,
      preco_gasolina: 100,
      consumo_etanol: 100,
      consumo_gasolina: 100,
      tanque: 1000,
      km_mes: 100000,
    })
    expect(saida).toMatchObject({
      manchete: 'Tanto faz: os dois empatam',
      paridade_pct: 100,
      custo_etanol_por_km: 1,
      economia_por_mes: 0,
    })
    expect(saida.melhor).toBeUndefined()
    expect(saida.economia_por_tanque).toBeUndefined()
  })

  it('preserva o aviso se falta um dos consumos', async () => {
    const saida = await executar(combustiveis, {
      preco_etanol: 4.2,
      preco_gasolina: 6.3,
      consumo_etanol: 8.4,
    })
    expect(saida).toEqual({
      aviso: 'Informe os dois consumos ou deixe os dois em branco.',
    })
  })

  it.each([
    [{ preco_etanol: 0 }, 'exclusiveMinimum'],
    [{ preco_gasolina: 101 }, 'maximum'],
    [{ consumo_gasolina: '12' }, 'type'],
    [{ consumo_etanol: 101 }, 'maximum'],
    [{ tanque: 1001 }, 'maximum'],
    [{ km_mes: 100001 }, 'maximum'],
    [{ extra: 7 }, 'additionalProperties'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(
      combustiveis.execute({ ...entradaCombustivel, ...campos }),
    ).rejects.toThrow(regra)
  })
})

it.each([
  [
    'cet-emprestimo',
    cet,
    'amount',
    'cetResults',
    entradaCET,
    { mais_barata: 'B' },
  ],
  [
    'quitar-dividas',
    dividas,
    'budget',
    'debtResults',
    entradaDividas,
    { economia: 74.02 },
  ],
  [
    'alcool-ou-gasolina',
    combustiveis,
    'precoEtanol',
    'fuelResults',
    entradaCombustivel,
    { economia_por_mes: 25 },
  ],
])(
  '%s registra no DOMContentLoaded e mantém o formulário vazio',
  async (pasta, tool, campo, painel, entrada, esperado) => {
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
      expect(await executar(registrada, entrada)).toMatchObject(esperado)
      expect(doc.getElementById(campo).value).toBe('')
      const resultado = doc.getElementById(painel)
      expect(resultado.hidden || resultado.style.display === 'none').toBe(true)
    } finally {
      frame.remove()
    }
  },
)
