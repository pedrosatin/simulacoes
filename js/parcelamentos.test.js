const {
  compararParcelamentos,
  rendimentosDeEmpate,
  avaliarOferta,
} = require('./parcelamentos.js')

const DATA_BASE = new Date(2026, 11, 21)

const TIM = {
  id: 'a',
  nome: 'Tim',
  preco: 9500,
  parcelas: 21,
  noAto: false,
  cashbackPct: 0,
}

const VIVO = {
  id: 'b',
  nome: 'Vivo',
  preco: 8600,
  parcelas: 12,
  noAto: false,
  cashbackPct: 0,
}

describe('parcelamentos: Tim × Vivo', () => {
  it('reproduz os custos hoje com CDB 100% do CDI e IR regressivo', () => {
    const r = compararParcelamentos({
      ofertas: [TIM, VIVO],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: false,
      dataAplicacao: DATA_BASE,
    })

    const tim = r.ofertas[0]
    const vivo = r.ofertas[1]
    expect(tim.valorParcela).toBeCloseTo(9500 / 21, 6)
    expect(vivo.valorParcela).toBeCloseTo(8600 / 12, 6)
    expect(tim.custoHoje).toBeCloseTo(8634.77, 2)
    expect(vivo.custoHoje).toBeCloseTo(8136.6, 2)
    expect(r.empate).toBe(false)
    expect(r.melhor.id).toBe('b')
    expect(r.economia).toBeCloseTo(8634.77 - 8136.6, 2)
    expect(r.economia).toBe(498.17)
    expect(r.economiaPct).toBeCloseTo((498.17 / 8634.77) * 100, 6)
    expect(tim.empatesRendimento).toHaveLength(1)
    expect(tim.empatesRendimento[0].mensal * 100).toBeCloseTo(2.3934, 3)
    expect(tim.empatesRendimento[0].anual * 100).toBeCloseTo(32.82, 1)
    expect(vivo.empatesRendimento).toEqual([])
  })

  it('reproduz os custos hoje em aplicação isenta a 90% do CDI', () => {
    const r = compararParcelamentos({
      ofertas: [TIM, VIVO],
      cdiAnual: 13.65,
      percentualCDI: 90,
      isento: true,
      dataAplicacao: DATA_BASE,
    })

    expect(r.ofertas[0].custoHoje).toBeCloseTo(8562.7, 2)
    expect(r.ofertas[1].custoHoje).toBeCloseTo(8084.37, 2)
    expect(r.ofertas[0].ir).toBeCloseTo(0, 10)
    expect(r.ofertas[1].ir).toBeCloseTo(0, 10)
    expect(r.melhor.id).toBe('b')
  })
})

describe('parcelamentos: regras e casos de borda', () => {
  it('trata oferta em 1x no ato como pagamento à vista sem rendimento', () => {
    const r = compararParcelamentos({
      ofertas: [
        { id: 'a', nome: 'À vista', preco: 8000, parcelas: 1, noAto: true },
        VIVO,
      ],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: false,
      dataAplicacao: DATA_BASE,
    })

    const aVista = r.ofertas[0]
    expect(aVista.custoHoje).toBe(8000)
    expect(aVista.rendimentoLiquido).toBe(0)
    expect(aVista.ir).toBe(0)
    expect(r.melhor.id).toBe('a')
  })

  it('abate cashback 1:1 no custo hoje', () => {
    const sem = avaliarOferta(VIVO, {
      taxaMensal: 0.01,
      isento: true,
    })
    const com = avaliarOferta(
      { ...VIVO, cashbackPct: 5 },
      { taxaMensal: 0.01, isento: true },
    )

    expect(com.cashback).toBeCloseTo(430, 10)
    expect(com.custoHoje).toBeCloseTo(sem.custoHoje - 430, 10)
  })

  it('detecta empate em centavos', () => {
    const r = compararParcelamentos({
      ofertas: [
        { id: 'a', nome: 'Loja A', preco: 1000, parcelas: 1, noAto: true },
        { id: 'b', nome: 'Loja B', preco: 1000.004, parcelas: 1, noAto: true },
      ],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: true,
      dataAplicacao: DATA_BASE,
    })

    expect(r.empate).toBe(true)
    expect(r.vencedoras).toHaveLength(2)
    expect(r.economia).toBe(0)
  })

  it('ordena 3 ofertas e calcula empate de cada uma contra a mais barata', () => {
    const claro = {
      id: 'c',
      nome: 'Claro',
      preco: 8900,
      parcelas: 18,
      noAto: false,
      cashbackPct: 0,
    }
    const r = compararParcelamentos({
      ofertas: [TIM, VIVO, claro],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: false,
      dataAplicacao: DATA_BASE,
    })

    expect(r.ranking.map((o) => o.id)).toEqual(['b', 'c', 'a'])
    expect(r.melhor.id).toBe('b')
    expect(r.segunda.id).toBe('c')
    expect(r.ofertas[0].empatesRendimento).toHaveLength(1)
    expect(r.ofertas[2].empatesRendimento).toHaveLength(1)
    expect(r.ofertas[2].empatesRendimento[0].mensal).toBeLessThan(
      r.ofertas[0].empatesRendimento[0].mensal,
    )
  })

  it('não acha empate quando uma oferta domina em qualquer taxa', () => {
    const cara = avaliarOferta(
      { id: 'a', nome: 'Cara', preco: 9500, parcelas: 10, noAto: false },
      { taxaMensal: 0.01, isento: true },
    )
    const barata = avaliarOferta(
      { id: 'b', nome: 'Barata', preco: 8600, parcelas: 12, noAto: false },
      { taxaMensal: 0.01, isento: true },
    )

    expect(rendimentosDeEmpate(cara, barata)).toEqual([])
  })

  it('acha os dois empates quando a ordem se inverte duas vezes', () => {
    const opcoes = { taxaMensal: 0.01, isento: true }
    const a = avaliarOferta(
      { id: 'a', nome: 'A', preco: 200, parcelas: 2, noAto: false },
      opcoes,
    )
    const b = avaliarOferta(
      {
        id: 'b',
        nome: 'B',
        preco: 273,
        parcelas: 1,
        noAto: false,
        cashbackPct: 27.4,
      },
      opcoes,
    )

    const empates = rendimentosDeEmpate(a, b)
    expect(empates.map((e) => e.mensal * 100)).toEqual([
      expect.closeTo(13.7245, 3),
      expect.closeTo(17.5527, 3),
    ])
  })

  it('acha empate acima de 100% ao mês', () => {
    const opcoes = { taxaMensal: 0.01, isento: true }
    const noAto = avaliarOferta(
      { id: 'a', nome: 'A', preco: 100, parcelas: 1, noAto: true },
      opcoes,
    )
    const depois = avaliarOferta(
      { id: 'b', nome: 'B', preco: 300, parcelas: 1, noAto: false },
      opcoes,
    )

    const [empate] = rendimentosDeEmpate(depois, noAto)
    expect(empate.mensal).toBeCloseTo(2, 8)
  })

  it('acha dois empates muito próximos e empates enormes', () => {
    const opcoes = { taxaMensal: 0.01, isento: true }
    const oferta = (preco, parcelas, noAto, cashbackPct = 0) =>
      avaliarOferta(
        { id: 'x', nome: 'X', preco, parcelas, noAto, cashbackPct },
        opcoes,
      )
    const mensais = (lista) => lista.map((e) => e.mensal * 100)

    expect(
      mensais(
        rendimentosDeEmpate(
          oferta(927.36, 2, false),
          oferta(1213.93, 1, false, 25),
        ),
      ),
    ).toEqual([expect.closeTo(23.60515, 4), expect.closeTo(23.608445, 4)])
    expect(
      mensais(rendimentosDeEmpate(oferta(30000, 1, false), oferta(1, 1, true))),
    ).toEqual([expect.closeTo(2999900, 2)])
    expect(
      rendimentosDeEmpate(oferta(100, 2, false), oferta(100, 1, false)),
    ).toEqual([])
  })

  it('não inventa empate perto de rendimento zero', () => {
    const opcoes = { taxaMensal: 0.01, isento: true }
    const oferta = (parcelas, noAto) =>
      avaliarOferta(
        { id: 'x', nome: 'X', preco: 1000, parcelas, noAto },
        opcoes,
      )

    expect(rendimentosDeEmpate(oferta(3, true), oferta(1, false))).toEqual([])
    for (let n = 1; n <= 60; n++) {
      for (let m = n + 1; m <= 60; m++) {
        expect(rendimentosDeEmpate(oferta(n, false), oferta(m, false))).toEqual(
          [],
        )
      }
    }
  })

  it('não cria empate com resíduo de ponto flutuante no cashback', () => {
    const opcoes = { taxaMensal: 0.01, isento: true }
    const curta = avaliarOferta(
      {
        id: 'a',
        nome: 'A',
        preco: 4800,
        parcelas: 48,
        noAto: false,
        cashbackPct: 9,
      },
      opcoes,
    )
    const longa = avaliarOferta(
      {
        id: 'b',
        nome: 'B',
        preco: 6000,
        parcelas: 60,
        noAto: false,
        cashbackPct: 7.2,
      },
      opcoes,
    )

    expect(longa.cashback).toBeCloseTo(432, 10)
    expect(rendimentosDeEmpate(longa, curta)).toEqual([])
  })

  it('mantém diferença real de centavos em preços de bilhão', () => {
    const opcoes = { taxaMensal: 0.01, isento: true }
    const oferta = (preco) =>
      avaliarOferta(
        {
          id: 'x',
          nome: 'X',
          preco,
          parcelas: 60,
          noAto: false,
          cashbackPct: 30,
        },
        opcoes,
      )

    const [empate] = rendimentosDeEmpate(oferta(1e9), oferta(999999999.75))
    expect(empate.mensal * 100).toBeCloseTo(5.30575, 3)
  })

  it('arredonda o meio centavo como o Intl da tela', () => {
    const r = compararParcelamentos({
      ofertas: [
        {
          id: 'a',
          nome: 'A',
          preco: 1000.05,
          parcelas: 1,
          noAto: true,
          cashbackPct: 10,
        },
        { id: 'b', nome: 'B', preco: 900.05, parcelas: 1, noAto: true },
      ],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: true,
      dataAplicacao: DATA_BASE,
    })
    const tela = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    })

    expect(tela.format(r.ofertas[0].custoHoje)).toBe(
      tela.format(r.ofertas[1].custoHoje),
    )
    expect(r.empate).toBe(true)
    expect(r.economia).toBe(0)
  })

  it('arredonda o centavo como a tela', () => {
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
      dataAplicacao: DATA_BASE,
    })

    expect(r.empate).toBe(false)
    expect(r.melhor.id).toBe('a')
    expect(r.economia).toBe(0.01)
  })

  it('diferença e economia saem dos custos arredondados ao centavo', () => {
    const r = compararParcelamentos({
      ofertas: [
        {
          id: 'a',
          nome: 'A',
          preco: 1000.01,
          parcelas: 1,
          noAto: true,
          cashbackPct: 30,
        },
        {
          id: 'b',
          nome: 'B',
          preco: 1000.02,
          parcelas: 1,
          noAto: true,
          cashbackPct: 30,
        },
        { id: 'c', nome: 'C', preco: 2000, parcelas: 1, noAto: true },
      ],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: true,
      dataAplicacao: DATA_BASE,
    })

    expect(r.empate).toBe(true)
    expect(r.economia).toBe(0)
    expect(r.ofertas.map((o) => o.diferenca)).toEqual([0, 0, 1299.99])
  })

  it('aceita curva mensal do Focus em cdiPorMes', () => {
    const curva = Array.from({ length: 22 }, () => 0.1)
    const comCurva = compararParcelamentos({
      ofertas: [TIM, VIVO],
      cdiAnual: 13.65,
      percentualCDI: 100,
      isento: false,
      dataAplicacao: DATA_BASE,
      cdiPorMes: curva,
    })
    const taxaFixa = compararParcelamentos({
      ofertas: [TIM, VIVO],
      cdiAnual: 10,
      percentualCDI: 100,
      isento: false,
      dataAplicacao: DATA_BASE,
    })

    expect(comCurva.ofertas[0].custoHoje).toBeCloseTo(
      taxaFixa.ofertas[0].custoHoje,
      6,
    )
    expect(comCurva.ofertas[1].custoHoje).toBeCloseTo(
      taxaFixa.ofertas[1].custoHoje,
      6,
    )
  })
})
