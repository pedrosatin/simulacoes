const fs = require('node:fs')
const path = require('node:path')
const { validateToolSchema, asShown } = require('./webmcp.js')
const {
  fgtsWebMCPTools,
  simularFGTS,
  textosDoResultado,
} = require('../fgts/fgts.js')
const {
  cltPjWebMCPTools,
  simularCLTPJ,
  textoExcessoMEI,
} = require('../clt-ou-pj/clt-ou-pj.js')
const { irpfWebMCPTools, simularIRPF } = require('../irpf/irpf.js')

const hoje = { mes: 12, ano: 2026 }
const baseFGTS = { salario: 3000, saldo: 10000, mes_aniversario: 3 }
const baseCLTPJ = { salario_bruto_mensal: 10000, faturamento_anual: 180000 }
const baseIRPF = { rendimentos: 72000, previdencia_oficial: 7000, irrf: 4000 }
const [cltPj] = cltPjWebMCPTools()
const [irpf] = irpfWebMCPTools()

async function call(tool, input) {
  const output = await tool.execute(input)
  expect(validateToolSchema(tool.outputSchema, output)).toEqual(output)
  return output
}

describe('FGTS', () => {
  const serie = { valor: 0.170549, data: '01/12/2026', fallback: false }
  const buscarTR = jest.fn().mockResolvedValue(serie)
  const [tool] = fgtsWebMCPTools(hoje, buscarTR)

  beforeEach(() => buscarTR.mockClear())

  it('repete a comparação conhecida com contas antigas e TR informada', async () => {
    const r = await call(tool, {
      ...baseFGTS,
      saldo_outras_contas: 30000,
      tr_mensal_pct: 0.1705,
    })
    expect(buscarTR).not.toHaveBeenCalled()
    expect(r.tr).toEqual({ valor_pct: 0.1705, fonte: 'informada' })
    expect(r.deposito_mensal).toBe(240)
    expect(r.demissao).toMatchObject({
      multa_ou_indenizacao: 12198.29,
      rescisao: { saldo: 69016.73, retido: 38521.01, sacavel: 42694.01 },
      aniversario: { retido: 40433.7 },
    })
  })

  it('consulta a TR omitida, devolve a data e usa as quatro casas da página', async () => {
    const r = await call(tool, { ...baseFGTS, mes_aniversario: 12 })
    expect(buscarTR).toHaveBeenCalledTimes(1)
    expect(buscarTR).toHaveBeenCalledWith()
    expect(r.tr).toEqual({ valor_pct: 0.1705, fonte: 'bcb', data: serie.data })
    expect(r.adesao).toMatchObject({ mes: 12, ano: 2026, saque: 2650 })
    expect(r.projecao_anual).toHaveLength(5)
    expect(r.projecao_anual[0].saque).toBe(2708.58)
    expect(r.proximo_saque).toMatchObject({
      valor: 2650,
      prazo: { mes: 2, ano: 2027 },
    })
  })

  it.each([
    ['aprendiz', false, 1, 0.01, 0],
    ['domestico', true, 30, 100000000, 20],
  ])(
    'reaproveita a projeção de %s (optante: %s, %s anos)',
    async (vinculo, optante, anos, salario, distribuicao) => {
      const entrada = {
        vinculo,
        optante,
        anos,
        salario,
        saldo: 10000,
        saldoOutras: 0,
        baseRescisoria: 20000,
        mesAniversario: 12,
        tr: 5,
        distribuicao,
      }
      const puro = simularFGTS(entrada, hoje)
      const r = await call(tool, {
        vinculo,
        optante,
        anos,
        salario,
        saldo: entrada.saldo,
        base_rescisoria: entrada.baseRescisoria,
        mes_aniversario: 12,
        tr_mensal_pct: 5,
        distribuicao_anual_pct: distribuicao,
      })
      expect(r.indenizacao_mensal).toBe(asShown(puro.deposito.indenizacao))
      expect(r.demissao.rescisao.sacavel).toBe(
        asShown(puro.final.rescisao.sacavel),
      )
      expect(r.demissao.aniversario.retido).toBe(
        asShown(puro.final.aniversario.retido),
      )
      expect(r.projecao_anual).toHaveLength(anos)
      expect(r.avisos).toContain(
        textosDoResultado(puro, entrada, hoje).carencia,
      )
      expect(r.adesao?.saque).toBe(puro.adesao?.saque)
    },
  )

  it('informa o fallback e aceita zero informado sem consultar o BCB', async () => {
    const stub = jest
      .fn()
      .mockResolvedValue({ valor: 0, data: '04/12/2026', fallback: true })
    const [fallbackTool] = fgtsWebMCPTools(hoje, stub)
    const fallback = await call(fallbackTool, baseFGTS)
    const explicita = await call(fallbackTool, {
      ...baseFGTS,
      tr_mensal_pct: 0,
    })
    expect(stub).toHaveBeenCalledTimes(1)
    expect(fallback.tr).toEqual({ valor_pct: 0, fonte: 'fallback' })
    expect(explicita.tr).toEqual({ valor_pct: 0, fonte: 'informada' })
    expect(fallback.avisos).toContain(
      'API do Banco Central indisponível: a conta usa TR zero',
    )
    expect(fallback.demissao).toEqual(explicita.demissao)
  })

  it.each([
    [{ salario: 0 }, 'exclusiveMinimum'],
    [{ saldo: -1 }, 'minimum'],
    [{ anos: 30.5 }, 'type'],
    [{ anos: 31 }, 'maximum'],
    [{ tr_mensal_pct: 5.01 }, 'maximum'],
    [{ distribuicao_anual_pct: 20.01 }, 'maximum'],
    [{ vinculo: 'outro' }, 'enum'],
    [{ saldoOutras: 0 }, 'additionalProperties'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(tool.execute({ ...baseFGTS, ...campos })).rejects.toThrow(
      regra,
    )
    expect(buscarTR).not.toHaveBeenCalled()
  })
})

describe('CLT, PJ e MEI', () => {
  it('lê centavos dos números da ferramenta sem tratar o ponto como milhar', async () => {
    const { resultado } = await call(cltPj, {
      salario_bruto_mensal: 10000.5,
      faturamento_anual: 180000.25,
    })
    expect(resultado.aviso).toBeUndefined()
    expect(resultado.clt.total_anual).toBeGreaterThan(109834.02)
    expect(resultado.clt.total_anual).toBeLessThan(109850)
  })

  it('repete o caso conhecido de CLT de R$ 10 mil e PJ de R$ 180 mil', async () => {
    const { resultado } = await call(cltPj, baseCLTPJ)
    expect(resultado).toMatchObject({
      melhor: 'pj',
      diferenca_anual_pj_menos_clt: 50737.62,
      clt: { total_anual: 109834.02 },
      pj: {
        liquido_anual: 160571.64,
        pro_labore_sugerido: true,
        anexo: 'III',
        das: 10800,
      },
      mei: {
        cabe: false,
        aviso: expect.stringContaining('excesso acima de 20%'),
      },
      equilibrio: { faturamento_anual: 124370.62 },
      direitos_clt: { multa: 4266.67 },
    })
  })

  it.each([
    ['auto', 4800000, 1621, true, 'V'],
    ['III', 60000, undefined, false, 'III'],
    ['V', 44000, 1621, false, 'V'],
  ])(
    'reaproveita o cálculo para anexo %s e faturamento %s',
    async (anexo, faturamento, proLabore, incluirFGTS, anexoEsperado) => {
      const puro = simularCLTPJ({
        salario: 3000,
        faturamento,
        anexo,
        proLabore,
        incluirFGTS,
        contador: 300,
        atividade: 'ambos',
        abertura: 7,
      })
      const { resultado } = await call(cltPj, {
        salario_bruto_mensal: 3000,
        faturamento_anual: faturamento,
        anexo,
        pro_labore_mensal: proLabore,
        incluir_fgts: incluirFGTS,
        atividade_mei: 'ambos',
        mes_abertura_mei: 7,
      })
      expect(resultado.clt.total_anual).toBe(asShown(puro.totalCLT))
      expect(resultado.pj.anexo).toBe(anexoEsperado)
      expect(resultado.pj.liquido_anual).toBe(asShown(puro.pj.liquido))
      expect(resultado.avisos).toEqual(puro.avisos)
      expect(resultado.mei.aviso).toBe(textoExcessoMEI(puro.mei))
    },
  )

  it('mostra o líquido do MEI e separa o FGTS do total CLT', async () => {
    const { resultado } = await call(cltPj, {
      salario_bruto_mensal: 3000,
      faturamento_anual: 60000,
      incluir_fgts: false,
    })
    expect(resultado.mei).toMatchObject({ cabe: true, liquido_anual: 58967.4 })
    expect(resultado.clt.total_anual).toBe(resultado.clt.liquido_sem_fgts)
  })

  it('informa que o equilíbrio fica acima do Simples', async () => {
    const { resultado } = await call(cltPj, {
      ...baseCLTPJ,
      salario_bruto_mensal: 1000000,
    })
    expect(resultado.equilibrio).toEqual({
      nota: expect.stringContaining('Nem R$'),
    })
  })

  it('preserva o aviso do formulário se o pró-labore anual passa do faturamento', async () => {
    const puro = simularCLTPJ({
      salario: 10000,
      faturamento: 180000,
      proLabore: 16000,
    })
    expect(
      await call(cltPj, { ...baseCLTPJ, pro_labore_mensal: 16000 }),
    ).toEqual({ aviso: puro.erro.mensagem })
  })

  it('proporcionaliza custos pessoais via mes_inicio_custos_pessoais', async () => {
    const anoTodo = await call(cltPj, {
      ...baseCLTPJ,
      plano_saude_pj_mensal: 500,
      previdencia_pj_mensal: 100,
    })
    const desdeJulho = await call(cltPj, {
      ...baseCLTPJ,
      plano_saude_pj_mensal: 500,
      previdencia_pj_mensal: 100,
      mes_inicio_custos_pessoais: 7,
    })
    expect(anoTodo.resultado.pj.custos_pessoais).toBe(7200)
    expect(desdeJulho.resultado.pj.custos_pessoais).toBe(3600)
    expect(
      desdeJulho.resultado.pj.liquido_anual -
        anoTodo.resultado.pj.liquido_anual,
    ).toBe(3600)
  })

  it.each([
    [{ salario_bruto_mensal: 0 }, 'exclusiveMinimum'],
    [{ faturamento_anual: 4800000.01 }, 'maximum'],
    [{ pro_labore_mensal: 1620.99 }, 'minimum'],
    [{ dependentes: 21 }, 'maximum'],
    [{ anexo: 'IV' }, 'enum'],
    [{ atividade_mei: 1 }, 'type'],
    [{ mes_abertura_mei: 13 }, 'maximum'],
    [{ mes_inicio_custos_pessoais: 13 }, 'maximum'],
    [{ mes_inicio_custos_pessoais: 1.5 }, 'type'],
    [{ base: 0 }, 'additionalProperties'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(cltPj.execute({ ...baseCLTPJ, ...campos })).rejects.toThrow(
      regra,
    )
  })
})

describe('IRPF', () => {
  it('lê centavos dos números da ferramenta sem tratar o ponto como milhar', async () => {
    const { resultado } = await call(irpf, {
      rendimentos: 72000.5,
      previdencia_oficial: 7000.25,
      irrf: 4000.1,
    })
    expect(resultado.simplificada.rendimentos).toBe(72000.5)
    expect(
      (await call(irpf, { rendimentos: 0.01 })).resultado.simplificada
        .rendimentos,
    ).toBe(0.01)
  })

  it('repete a restituição conhecida de R$ 612,99 na simplificada', async () => {
    const { resultado } = await call(irpf, baseIRPF)
    expect(resultado).toMatchObject({
      recomendado: 'simplificada',
      economia: 2035,
      saldo: 612.99,
      simplificada: { imposto_devido: 3387.01, redutor: 1548.33 },
      completa: { imposto_devido: 5422.01, saldo: -1422.01 },
    })
  })

  it('repete o imposto a pagar na completa com instrução e PGBL limitados', async () => {
    const { resultado } = await call(irpf, {
      rendimentos: 80000,
      previdencia_oficial: 8000,
      irrf: 500,
      dependentes: 1,
      despesas_medicas: 12000,
      pgbl: 12000,
      instrucao: [5000, 2000],
    })
    const puro = simularIRPF({
      rendimentos: 80000,
      previdencia: 8000,
      irrf: 500,
      dependentes: 1,
      medicas: 12000,
      pgbl: 12000,
      instrucao: [5000, 2000],
    })
    expect(resultado).toMatchObject({
      recomendado: 'completa',
      saldo: -370.87,
      completa: {
        deducoes: 37436.58,
        itens: { instrucao: 5561.5, pgbl: 9600 },
      },
      avisos: puro.avisos,
    })
  })

  it.each([false, true])(
    'só deduz PGBL sem previdência para aposentado ou pensionista (%s)',
    async (aposentado) => {
      const { resultado } = await call(irpf, {
        rendimentos: 80000,
        pgbl: 9600,
        aposentado_ou_pensionista: aposentado,
      })
      const puro = simularIRPF({ rendimentos: 80000, pgbl: 9600, aposentado })
      expect(resultado.completa.itens.pgbl).toBe(aposentado ? 9600 : 0)
      expect(resultado.avisos).toEqual(puro.avisos)
    },
  )

  it('mostra o empate e aceita os limites de renda e instrução', async () => {
    expect((await call(irpf, { rendimentos: 0.01 })).resultado).toMatchObject({
      recomendado: 'simplificada',
      empate: true,
      saldo: 0,
    })
    const { resultado } = await call(irpf, {
      rendimentos: 100000000,
      dependentes: 20,
      instrucao: Array(21).fill(100000000),
    })
    expect(resultado.completa.itens.instrucao).toBe(74791.5)
    expect(resultado.avisos).toEqual([expect.stringContaining('altas rendas')])
  })

  it.each([
    [{ irrf: 73000 }, 'O imposto retido não pode passar dos rendimentos.'],
    [
      { previdencia_oficial: 73000 },
      'A previdência oficial não pode passar dos rendimentos.',
    ],
    [{ instrucao: [1, 2] }, 'Informe uma despesa de instrução por pessoa'],
  ])('informa o problema entre campos para %p', async (campos, aviso) => {
    expect(await call(irpf, { ...baseIRPF, ...campos })).toEqual({
      aviso: expect.stringContaining(aviso),
    })
  })

  it.each([
    [{ rendimentos: 100000000.01 }, 'maximum'],
    [{ pensao_alimenticia: -0.01 }, 'minimum'],
    [{ aposentado_ou_pensionista: 'sim' }, 'type'],
    [{ dependentes: 1.5 }, 'type'],
    [{ instrucao: [1, '2'] }, 'type'],
    [{ instrucao: Array(22).fill(0) }, 'maxItems'],
    [{ pgbl_anual: 0 }, 'additionalProperties'],
  ])('recusa %p pelo schema', async (campos, regra) => {
    await expect(irpf.execute({ ...baseIRPF, ...campos })).rejects.toThrow(
      regra,
    )
  })
})

it.each([
  [
    'fgts',
    'calcular_fgts',
    'salario',
    'fgtsResults',
    baseFGTS,
    { deposito_mensal: 240 },
  ],
  [
    'clt-ou-pj',
    'calcular_clt_ou_pj',
    'cltSalario',
    'cpResults',
    baseCLTPJ,
    { resultado: { diferenca_anual_pj_menos_clt: 50737.62 } },
  ],
  [
    'irpf',
    'calcular_irpf',
    'irRendimentos',
    'irResults',
    baseIRPF,
    { resultado: { saldo: 612.99 } },
  ],
])(
  '%s registra a ferramenta no DOMContentLoaded sem preencher o formulário',
  async (pasta, nome, campo, painel, entrada, esperado) => {
    const diretorio = path.join(__dirname, '..', pasta)
    const html = fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8')
    const frame = document.createElement('iframe')
    document.body.append(frame)
    const page = frame.contentWindow
    const doc = page.document
    doc.body.innerHTML = html.slice(
      html.indexOf('<body>') + 6,
      html.indexOf('</body>'),
    )
    const scripts = Array.from(doc.querySelectorAll('script[src]'), (script) =>
      fs.readFileSync(path.join(diretorio, script.getAttribute('src')), 'utf8'),
    )
    doc.modelContext = { registerTool: jest.fn() }
    page.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ data: '01/12/2026', valor: '0.1705' }],
    })
    try {
      page.eval(scripts.join('\n'))
      expect(doc.modelContext.registerTool).not.toHaveBeenCalled()
      doc.dispatchEvent(new page.Event('DOMContentLoaded'))
      await Promise.resolve()

      expect(doc.modelContext.registerTool).toHaveBeenCalledTimes(1)
      const [[tool]] = doc.modelContext.registerTool.mock.calls
      expect(tool).toMatchObject({
        name: nome,
        annotations: { readOnlyHint: true },
      })
      await expect(tool.execute(entrada)).resolves.toMatchObject(esperado)
      expect(doc.getElementById(campo).value).toBe('')
      expect(doc.getElementById(painel).style.display).toBe('none')
      if (pasta === 'fgts') {
        expect(page.fetch).toHaveBeenCalledTimes(1)
        expect(page.fetch.mock.calls[0][0]).toBe(
          'https://api.bcb.gov.br/dados/serie/bcdata.sgs.7811/dados/ultimos/1?formato=json',
        )
      }
    } finally {
      frame.remove()
    }
  },
)
