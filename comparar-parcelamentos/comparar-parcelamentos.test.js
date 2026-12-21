const { validateToolSchema } = require('../js/webmcp.js')
const { compararParcelamentos } = require('../js/parcelamentos.js')
const {
  validarComparacao,
  textoVeredito,
  frasesEmpate,
  compararParcelamentosWebMCPTools,
} = require('./comparar-parcelamentos.js')

const DATA_BASE = new Date(2026, 11, 21)

const BASE = {
  ofertas: [
    {
      id: 'a',
      nome: 'Tim',
      preco: 9500,
      parcelas: 21,
      noAto: false,
      cashbackPct: 0,
    },
    {
      id: 'b',
      nome: 'Vivo',
      preco: 8600,
      parcelas: 12,
      noAto: false,
      cashbackPct: 0,
    },
  ],
  percentualCDI: 100,
}

describe('comparar-parcelamentos: validação e textos', () => {
  it('aceita entrada válida e rejeita campos inválidos', () => {
    expect(validarComparacao(BASE)).toBeNull()
    expect(
      validarComparacao({
        ...BASE,
        ofertas: [{ ...BASE.ofertas[0], preco: 0 }, BASE.ofertas[1]],
      }),
    ).toEqual({
      campo: 'offerAPrice',
      mensagem: 'Informe um preço válido para Tim.',
    })
    expect(
      validarComparacao({
        ...BASE,
        ofertas: [BASE.ofertas[0], { ...BASE.ofertas[1], parcelas: 61 }],
      }),
    ).toEqual({
      campo: 'offerBInstallments',
      mensagem: 'Informe de 1 a 60 parcelas para Vivo.',
    })
    expect(
      validarComparacao({
        ...BASE,
        ofertas: [{ ...BASE.ofertas[0], cashbackPct: 35 }, BASE.ofertas[1]],
      }),
    ).toEqual({
      campo: 'offerACashback',
      mensagem: 'Informe o cashback de Tim entre 0% e 30%.',
    })
    expect(validarComparacao({ ...BASE, percentualCDI: 0 })).toEqual({
      campo: 'cdiPercent',
      mensagem: 'Informe a rentabilidade da aplicação entre 1% e 200% do CDI.',
    })
  })

  it('gera veredito e frases de rendimento de empate', () => {
    const r = compararParcelamentos({
      ...BASE,
      cdiAnual: 13.65,
      isento: false,
      dataAplicacao: DATA_BASE,
    })

    expect(textoVeredito(r)).toContain('Vivo custa R$')
    expect(textoVeredito(r)).toContain('498,17')
    const [frase] = frasesEmpate(r)
    expect(frase).toContain('Tim empata com Vivo')
    expect(frase).toContain('2,39% a.m.')
    expect(frase).toContain('32,82% a.a.')
  })

  it('fala da perdedora por um centavo arredondado', () => {
    const r = compararParcelamentos({
      ofertas: [
        {
          id: 'a',
          nome: 'A',
          preco: 1001.05,
          parcelas: 1,
          noAto: true,
          cashbackPct: 10,
        },
        { id: 'b', nome: 'B', preco: 900.95, parcelas: 1, noAto: true },
      ],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: true,
      dataAplicacao: new Date(2026, 11, 21),
    })

    expect(r.melhor.id).toBe('a')
    expect(frasesEmpate(r)).toHaveLength(1)
    expect(frasesEmpate(r)[0]).toMatch(/^A sai mais barata que B/)
  })

  it('informa quando a mais barata vence com qualquer rendimento', () => {
    const r = compararParcelamentos({
      ofertas: [
        {
          id: 'a',
          nome: 'Loja A',
          preco: 9500,
          parcelas: 10,
          noAto: false,
          cashbackPct: 0,
        },
        {
          id: 'b',
          nome: 'Vivo',
          preco: 8600,
          parcelas: 12,
          noAto: false,
          cashbackPct: 0,
        },
      ],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: false,
      dataAplicacao: DATA_BASE,
    })

    expect(frasesEmpate(r)).toEqual([
      'Vivo sai mais barata que Loja A com qualquer rendimento positivo.',
    ])
  })
})

describe('comparar-parcelamentos: WebMCP comparar_parcelamentos', () => {
  const semConsulta = () => {
    throw new Error('Não deveria consultar o BCB quando CDI é informado')
  }
  const [tool] = compararParcelamentosWebMCPTools({
    buscarCDI: semConsulta,
    hoje: () => DATA_BASE,
  })

  async function executar(entrada, ferramenta = tool) {
    const saida = await ferramenta.execute(entrada)
    expect(validateToolSchema(ferramenta.outputSchema, saida)).toEqual(saida)
    return saida
  }

  it('reproduz Tim × Vivo com CDB 100% e valida contra outputSchema', async () => {
    const saida = await executar({
      ofertas: [
        { nome: 'Tim', preco: 9500, parcelas: 21 },
        { nome: 'Vivo', preco: 8600, parcelas: 12 },
      ],
      cdi_anual_pct: 13.65,
    })

    expect(saida.empate).toBe(false)
    expect(saida.melhor).toBe('Vivo')
    expect(saida.ranking).toEqual(['Vivo', 'Tim'])
    expect(saida.ofertas[0].custo_hoje).toBe(8634.77)
    expect(saida.ofertas[1].custo_hoje).toBe(8136.6)
    expect(saida.economia).toBe(498.17)
    expect(saida.ofertas[0].empates_rendimento).toHaveLength(1)
    expect(saida.ofertas[0].empates_rendimento[0].mensal_pct).toBeCloseTo(
      2.3934,
      3,
    )
    expect(saida.ofertas[0].empates_rendimento[0].anual_pct).toBeCloseTo(
      32.82,
      1,
    )
    expect(saida.ofertas[1].empates_rendimento).toEqual([])
    expect(saida.economia_pct).toBe(5.77)
    expect(saida.cdi).toEqual({ valor_pct: 13.65, fonte: 'informada' })
  })

  it('suporta aplicação isenta a 90% do CDI por padrão', async () => {
    const saida = await executar({
      ofertas: [
        { nome: 'Tim', preco: 9500, parcelas: 21 },
        { nome: 'Vivo', preco: 8600, parcelas: 12 },
      ],
      aplicacao: 'isento',
      cdi_anual_pct: 13.65,
    })

    expect(saida.ofertas[0].custo_hoje).toBe(8562.7)
    expect(saida.ofertas[1].custo_hoje).toBe(8084.37)
  })

  it('consulta o CDI do BCB quando cdi_anual_pct é omitido', async () => {
    const buscarCDI = jest
      .fn()
      .mockResolvedValue({ valor: 13.65, data: '18/12/2026' })
    const [toolBCB] = compararParcelamentosWebMCPTools({
      buscarCDI,
      hoje: () => DATA_BASE,
    })
    const saida = await executar(
      {
        ofertas: [
          { preco: 9500, parcelas: 21 },
          { preco: 8600, parcelas: 12 },
        ],
      },
      toolBCB,
    )

    expect(buscarCDI).toHaveBeenCalledTimes(1)
    expect(saida.ofertas[0].nome).toBe('Loja A')
    expect(saida.ofertas[1].nome).toBe('Loja B')
    expect(saida.cdi).toEqual({
      valor_pct: 13.65,
      fonte: 'bcb',
      data: '18/12/2026',
    })
  })
})
