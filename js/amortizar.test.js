/**
 * Comparação entre amortizar (prazo ou parcela) e investir o extra.
 *
 * Caso de referência: saldo de R$ 10.000 a 1% ao mês, 12 meses restantes,
 * R$ 3.000 extras no mês 3, aplicação a 100% de um CDI de 13,65% ao ano
 * (1,07198% ao mês), mês 0 em 04/12/2026.
 */
const {
  aplicarAportes,
  extrasDoPlano,
  compararAmortizarOuInvestir,
} = require('./amortizar.js')
const { taxaMensalDoCDI, taxaMensalDeAnual } = require('./financeiro.js')

const HOJE = new Date(2026, 11, 4)
const CDI = 0.1365
const R = taxaMensalDoCDI(CDI, 1)

const BASE = {
  saldo: 10000,
  taxaMensal: 0.01,
  prazo: 12,
  sistema: 'sac',
  extraUnico: { valor: 3000, mes: 3 },
  cdiAnual: CDI,
  percentualCDI: 1,
  dataBase: HOJE,
}

/** Soma do que cada caminho aplicou = extras + juros (e TR) economizados. */
function conferirOrcamento(r, extrasTotal) {
  const correcao = (t) => t.totalCorrecao ?? 0
  for (const c of Object.values(r.caminhos)) {
    const economia =
      r.original.totalJuros -
      c.tabela.totalJuros +
      correcao(r.original) -
      correcao(c.tabela)
    expect(c.aplicacao.aportado).toBeCloseTo(extrasTotal + economia, 2)
  }
}

describe('aplicarAportes', () => {
  it('R$ 3.000 do mês 3 ao 12: 275 dias, IR de 20%', () => {
    // (1 + r)^9 − 1 = 10,0721%: bruto 302,16, IR 60,43, líquido 3.241,73.
    const r = aplicarAportes([{ mes: 3, valor: 3000 }], R, 12, {
      dataBase: HOJE,
    })
    expect(r.rendimentoBruto).toBeCloseTo(3000 * (Math.pow(1 + R, 9) - 1), 6)
    expect(r.ir).toBeCloseTo(r.rendimentoBruto * 0.2, 6)
    expect(r.iof).toBe(0)
    expect(r.liquido).toBeCloseTo(3241.73, 2)
  })

  it('isento não paga IR', () => {
    const r = aplicarAportes([{ mes: 3, valor: 3000 }], R, 12, {
      isento: true,
      dataBase: HOJE,
    })
    expect(r.ir).toBe(0)
    expect(r.liquido).toBeCloseTo(3000 * Math.pow(1 + R, 9), 6)
  })

  it('cada aporte tem a própria alíquota', () => {
    // Do mês 1 ao 30: 2 anos e 5 meses (15%); do mês 29 ao 30: 1 mês, 31
    // dias de 04/05/2029 a 04/06/2029 (22,5%, sem IOF).
    const r = aplicarAportes(
      [
        { mes: 1, valor: 100 },
        { mes: 29, valor: 100 },
      ],
      R,
      30,
      { dataBase: HOJE },
    )
    const longo = 100 * (Math.pow(1 + R, 29) - 1)
    const curto = 100 * R
    expect(r.ir).toBeCloseTo(longo * 0.15 + curto * 0.225, 6)
  })

  it('cobra IOF no aporte de 28 dias (fevereiro)', () => {
    // 04/02/2027 a 04/03/2027: 28 dias, IOF de 6% do rendimento.
    const r = aplicarAportes([{ mes: 2, valor: 1000 }], R, 3, {
      dataBase: HOJE,
    })
    expect(r.iof).toBeCloseTo(1000 * R * 0.06, 6)
    expect(r.ir).toBeCloseTo(1000 * R * 0.94 * 0.225, 6)
  })

  it('o aporte do próprio horizonte não rende', () => {
    const r = aplicarAportes([{ mes: 12, valor: 500 }], R, 12, {
      dataBase: HOJE,
    })
    expect(r.liquido).toBe(500)
  })
})

describe('extrasDoPlano', () => {
  it('soma o extra único ao mensal no mesmo mês', () => {
    const extras = extrasDoPlano(
      { extraUnico: { valor: 1000, mes: 2 }, extraMensal: 100 },
      3,
    )
    expect(extras).toEqual([0, 100, 1100, 100])
  })

  it('ignora extra único depois do horizonte', () => {
    expect(extrasDoPlano({ extraUnico: { valor: 1, mes: 5 } }, 3)).toEqual([
      0, 0, 0, 0,
    ])
  })
})

describe('compararAmortizarOuInvestir', () => {
  it('SAC, caso feito à mão: financiamento a 1% contra 0,86% líquido', () => {
    // Investir: os R$ 3.000 do mês 3 rendem até o mês 12 → 3.241,73.
    // Prazo: o contrato acaba no mês 9 com R$ 230 de juros a menos
    // (650 → 420). A sobra de cada mês vai para a aplicação: a queda da
    // parcela (meses 4 a 9) e as parcelas originais dos meses 10 a 12.
    // Aplica 3.000 + 230 = 3.230 ao longo do tempo → 3.272,62.
    // Parcela: juros 500 (economia de 150), aplica 3.150 → 3.261,16.
    const r = compararAmortizarOuInvestir(BASE)
    const { prazo, parcela, investir } = r.caminhos
    expect(r.horizonte).toBe(12)
    expect(investir).toMatchObject({
      jurosPagos: 650,
      jurosEconomizados: 0,
      prazoFinal: 12,
      patrimonio: 3241.73,
    })
    expect(prazo).toMatchObject({
      jurosPagos: 420,
      jurosEconomizados: 230,
      prazoFinal: 9,
      parcelaDepois: 878.33,
      ultimaParcela: 336.69,
      patrimonio: 3272.62,
    })
    expect(parcela).toMatchObject({
      jurosPagos: 500,
      jurosEconomizados: 150,
      prazoFinal: 12,
      parcelaDepois: 545,
      patrimonio: 3261.16,
    })
    expect(r.vencedor).toBe('prazo')
    expect(r.ranking.map((c) => c.caminho)).toEqual([
      'prazo',
      'parcela',
      'investir',
    ])
    expect(r.diferenca).toBe(11.46)
    conferirOrcamento(r, 3000)
  })

  it('Price, mesmo caso: amortizar reduzindo o prazo vence', () => {
    const r = compararAmortizarOuInvestir({ ...BASE, sistema: 'price' })
    expect(r.caminhos.prazo).toMatchObject({
      jurosPagos: 424.87,
      prazoFinal: 9,
      parcelaDepois: 888.49,
    })
    expect(r.caminhos.parcela.parcelaDepois).toBe(538.27)
    expect(r.vencedor).toBe('prazo')
    conferirOrcamento(r, 3000)
  })

  it('investir vence quando o líquido rende mais que o financiamento', () => {
    // Financiamento a 0,5% ao mês; 110% do CDI rende 1,18% bruto e cerca de
    // 0,94% líquido.
    const r = compararAmortizarOuInvestir({
      ...BASE,
      taxaMensal: 0.005,
      percentualCDI: 1.1,
    })
    expect(r.vencedor).toBe('investir')
    expect(r.caminhos.investir.patrimonio).toBeGreaterThan(
      r.caminhos.prazo.patrimonio,
    )
    expect(r.diferenca).toBeGreaterThan(0)
    conferirOrcamento(r, 3000)
  })

  it('isento ajuda o investimento a passar o financiamento', () => {
    const tributado = compararAmortizarOuInvestir({
      ...BASE,
      taxaMensal: 0.0095,
    })
    const isento = compararAmortizarOuInvestir({
      ...BASE,
      taxaMensal: 0.0095,
      isento: true,
    })
    expect(tributado.vencedor).toBe('prazo')
    expect(isento.vencedor).toBe('investir')
  })

  it.each(['sac', 'price'])(
    '%s com extra mensal de R$ 200: os três quitam até o horizonte',
    (sistema) => {
      const r = compararAmortizarOuInvestir({
        ...BASE,
        sistema,
        extraUnico: undefined,
        extraMensal: 200,
      })
      expect(r.caminhos.prazo.prazoFinal).toBeLessThan(12)
      expect(r.caminhos.parcela.prazoFinal).toBe(12)
      expect(r.caminhos.investir.aplicacao.aportado).toBeCloseTo(2400, 2)
      expect(r.vencedor).toBe('prazo')
      conferirOrcamento(r, 2400)
    },
  )

  it('com TR, amortizar também economiza a correção do saldo', () => {
    const r = compararAmortizarOuInvestir({ ...BASE, trMensal: 0.002 })
    expect(r.original.totalCorrecao).toBeGreaterThan(0)
    expect(r.caminhos.prazo.tabela.totalCorrecao).toBeLessThan(
      r.original.totalCorrecao,
    )
    conferirOrcamento(r, 3000)
    // A TR deixa a dívida mais cara: a vantagem de amortizar aumenta.
    const semTR = compararAmortizarOuInvestir(BASE)
    expect(r.diferenca).toBeGreaterThan(semTR.diferenca)
  })

  it('extra único e mensal juntos, em contrato longo', () => {
    const r = compararAmortizarOuInvestir({
      ...BASE,
      saldo: 300000,
      taxaMensal: 0.009,
      prazo: 360,
      sistema: 'price',
      extraUnico: { valor: 20000, mes: 1 },
      extraMensal: 500,
    })
    conferirOrcamento(r, 20000 + 500 * 360)
    expect(r.caminhos.prazo.prazoFinal).toBeLessThan(200)
    for (const c of Object.values(r.caminhos)) {
      expect(c.tabela.parcelas.at(-1).saldo).toBe(0)
    }
  })
})

describe('correção (TR) economizada', () => {
  // R$ 250.000 a 10,5% a.a. em 300 meses, SAC, R$ 15.000 no mês 1 e R$ 500
  // por mês, TR de 0,15% ao mês.
  const r = compararAmortizarOuInvestir({
    ...BASE,
    saldo: 250000,
    taxaMensal: taxaMensalDeAnual(0.105),
    prazo: 300,
    trMensal: 0.0015,
    extraUnico: { valor: 15000, mes: 1 },
    extraMensal: 500,
  })
  const extras = 15000 + 500 * 300

  it('fecha a conta do aplicado: extras + juros + correção economizados', () => {
    // Antes da correção do motor, reduzir o prazo acabava no mês 236 e o
    // aplicado passava R$ 24.669,63 de extras + juros, sem linha que
    // explicasse a diferença.
    const { prazo, parcela, investir } = r.caminhos
    expect(prazo.prazoFinal).toBe(186)
    expect(prazo.correcaoEconomizada).toBeCloseTo(30437.37, 2)
    expect(parcela.correcaoEconomizada).toBeCloseTo(22380.33, 2)
    expect(investir.correcaoEconomizada).toBe(0)
    for (const c of [prazo, parcela, investir]) {
      expect(c.aplicacao.aportado).toBeCloseTo(
        extras + c.jurosEconomizados + c.correcaoEconomizada,
        2,
      )
    }
  })

  it('sem TR, não há correção economizada', () => {
    for (const c of Object.values(compararAmortizarOuInvestir(BASE).caminhos)) {
      expect(c.correcaoEconomizada).toBe(0)
    }
  })
})

describe('cdiPorMes', () => {
  it('igual ao CDI constante repete o patrimônio', () => {
    const fixo = compararAmortizarOuInvestir(BASE)
    const caminho = compararAmortizarOuInvestir({
      ...BASE,
      cdiPorMes: Array(600).fill(BASE.cdiAnual),
    })

    for (const c of ['prazo', 'parcela', 'investir']) {
      expect(caminho.caminhos[c].patrimonio).toBeCloseTo(
        fixo.caminhos[c].patrimonio,
        2,
      )
    }
  })
})
