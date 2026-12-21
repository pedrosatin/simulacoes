const { validateToolSchema } = require('../js/webmcp.js')
const {
  validarEntrada,
  calcular,
  manchete,
  explicarMotivo,
  descreverLimite,
  entradaWebMCPTools,
} = require('./entrada-ideal.js')

const DATA_BASE = new Date(2026, 11, 21)

const BASE = {
  preco: 100000,
  disponivel: 80000,
  reserva: 20000,
  parcelaMaxima: 0,
  taxa: 1.49,
  periodo: 'mes',
  convencao: 'efetiva',
  prazo: 48,
  entradaMinimaPct: 0,
  tarifas: 0,
  descontoAVista: 0,
  degrauPct: NaN,
  degrauTaxa: NaN,
  percentualCDI: 100,
  cdi: 14.9,
  isento: false,
}

describe('entrada-ideal: validação e resumo', () => {
  it('aceita entrada válida e rejeita reserva maior que o disponível', () => {
    expect(validarEntrada(BASE)).toBeNull()
    expect(
      validarEntrada({ ...BASE, disponivel: 10000, reserva: 20000 }),
    ).toEqual({
      campo: 'reserve',
      mensagem:
        'O dinheiro disponível é menor que a reserva que você quer manter.',
    })
  })

  it('exige ambos os campos quando o degrau é preenchido parcialmente', () => {
    expect(validarEntrada({ ...BASE, degrauPct: 50 })).toEqual({
      campo: 'tierRate',
      mensagem:
        'Preencha tanto o percentual quanto a taxa da faixa com desconto.',
    })
    expect(validarEntrada({ ...BASE, degrauTaxa: 0 })).toEqual({
      campo: 'tierPct',
      mensagem:
        'Preencha tanto o percentual quanto a taxa da faixa com desconto.',
    })
  })

  it('gera manchete, explicação e limite no caso base', () => {
    const r = calcular(BASE, DATA_BASE)
    expect(manchete(r)).toBe('Dê R$\u00a060.000,00 de entrada (60%)')
    expect(explicarMotivo(r, BASE)).toContain('cada R$ 1.000 a mais de entrada')
    expect(descreverLimite(r, BASE)).toContain('reserva de R$\u00a020.000,00')
  })

  it('explica degrau quando a faixa menor vence no meio', () => {
    const dados = { ...BASE, degrauPct: 50, degrauTaxa: 0 }
    const r = calcular(dados, DATA_BASE)
    expect(manchete(r)).toBe('Dê R$\u00a050.000,00 de entrada (50%)')
    expect(explicarMotivo(r, dados)).toContain('destravar o desconto')
  })
})

describe('entrada-ideal: WebMCP calcular_entrada_ideal', () => {
  const semConsulta = () => {
    throw new Error('Não deveria consultar o BCB quando CDI é informado')
  }
  const [tool] = entradaWebMCPTools({
    buscarCDI: semConsulta,
    hoje: () => DATA_BASE,
  })

  async function executar(entrada, ferramenta = tool) {
    const saida = await ferramenta.execute(entrada)
    expect(validateToolSchema(ferramenta.outputSchema, saida)).toEqual(saida)
    return saida
  }

  it('calcula o caso de referência e valida contra outputSchema', async () => {
    const saida = await executar({
      preco: 100000,
      disponivel: 80000,
      reserva: 20000,
      juros: { mensal_pct: 1.49 },
      prazo_meses: 48,
      cdi_anual_pct: 14.9,
    })
    expect(saida.viavel).toBe(true)
    expect(saida.recomendada.entrada).toBe(60000)
    expect(saida.recomendada.parcela).toBe(1210.3)
    expect(saida.recomendada.custo_hoje).toBe(105931.19)
    expect(saida.economia_por_mil).toBe(148.37)
    expect(saida.cdi).toEqual({ valor_pct: 14.9, fonte: 'informada' })
  })

  it('consulta o CDI do BCB quando cdi_anual_pct é omitido', async () => {
    const buscarCDI = jest
      .fn()
      .mockResolvedValue({ valor: 14.9, data: '18/12/2026' })
    const [toolBCB] = entradaWebMCPTools({ buscarCDI, hoje: () => DATA_BASE })
    const saida = await executar(
      {
        preco: 100000,
        disponivel: 80000,
        reserva: 20000,
        juros: { mensal_pct: 1.49 },
        prazo_meses: 48,
      },
      toolBCB,
    )
    expect(buscarCDI).toHaveBeenCalledTimes(1)
    expect(saida.cdi).toEqual({
      valor_pct: 14.9,
      fonte: 'bcb',
      data: '18/12/2026',
    })
  })

  it('aceita degrau e devolve viavel false quando inviável', async () => {
    const comDegrau = await executar({
      preco: 100000,
      disponivel: 80000,
      reserva: 20000,
      juros: { mensal_pct: 1.49 },
      prazo_meses: 48,
      degrau: { a_partir_de_pct: 50, juros: { mensal_pct: 0 } },
      cdi_anual_pct: 14.9,
    })
    expect(comDegrau.recomendada.entrada).toBe(50000)

    const inviavel = await executar({
      preco: 100000,
      disponivel: 30000,
      reserva: 20000,
      entrada_minima_pct: 20,
      juros: { mensal_pct: 1.49 },
      prazo_meses: 48,
      cdi_anual_pct: 14.9,
    })
    expect(inviavel.viavel).toBe(false)
    expect(inviavel.motivo).toMatch(/entrada mínima/i)
  })
})

describe('entrada-ideal: regressões da revisão', () => {
  it('recusa taxa com entrada maior acima da taxa principal', () => {
    expect(
      validarEntrada({ ...BASE, taxa: 0, degrauPct: 50, degrauTaxa: 5 }),
    ).toEqual({
      campo: 'tierRate',
      mensagem:
        'A taxa com entrada maior precisa ser menor ou igual à taxa principal.',
    })
  })

  it('exige o dinheiro disponível', () => {
    expect(validarEntrada({ ...BASE, disponivel: NaN })).toEqual({
      campo: 'available',
      mensagem: 'Informe o dinheiro disponível.',
    })
  })

  it('cita a taxa da faixa recomendada no motivo', () => {
    const dados = { ...BASE, degrauPct: 50, degrauTaxa: 1.2 }
    const r = calcular(dados, DATA_BASE)
    expect(r.recomendada.entrada).toBe(60000)
    expect(explicarMotivo(r, dados)).not.toMatch(/19,4%/)
  })

  it('explica o limite do financiamento mínimo', () => {
    const dados = { ...BASE, disponivel: 119500, reserva: 0, descontoAVista: 0 }
    const r = calcular({ ...dados, taxa: 0.5 }, DATA_BASE)
    expect(r.limites).toMatchObject({ maximo: 99000, maximoPor: 'preco' })
    const forcado = {
      ...r,
      recomendada: { ...r.recomendada, aVista: false, entrada: 99000 },
      limites: { ...r.limites, maximo: 99000, maximoPor: 'preco' },
    }
    expect(descreverLimite(forcado, dados)).toMatch(/financiamento mínimo/)
  })
})
