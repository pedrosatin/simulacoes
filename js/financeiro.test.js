const {
  SERIES_BCB,
  aliquotaIRRegressivo,
  taxaMensalDeAnual,
  taxaMensalDoCDI,
  valorAplicarHoje,
  detalharAplicacao,
  valorPresenteLiquido,
  fluxosDoParcelamento,
  taxaImplicita,
  tabelaSAC,
  prestacaoPrice,
  tabelaPrice,
  taxaAnualDeMensal,
  custoEfetivoTotal,
  fetchSerieBCB,
  limparCacheBCB,
} = require('./financeiro.js')

// Taxa mensal de 1%: deixa as contas à mão curtas. 1,01^12 − 1 é a taxa
// anual equivalente (12,6825...%).
const I = 0.01

describe('aliquotaIRRegressivo', () => {
  it('segue as faixas da Lei 11.033/2004 pelo prazo em dias', () => {
    expect(aliquotaIRRegressivo(30)).toBe(0.225)
    expect(aliquotaIRRegressivo(180)).toBe(0.225)
    expect(aliquotaIRRegressivo(181)).toBe(0.2)
    expect(aliquotaIRRegressivo(360)).toBe(0.2)
    expect(aliquotaIRRegressivo(361)).toBe(0.175)
    expect(aliquotaIRRegressivo(720)).toBe(0.175)
    expect(aliquotaIRRegressivo(721)).toBe(0.15)
    expect(aliquotaIRRegressivo(1800)).toBe(0.15)
  })
})

describe('taxaMensalDeAnual', () => {
  it('converte a taxa anual em mensal composta', () => {
    // (1,01)^12 − 1 ao ano volta a ser 1% ao mês
    expect(taxaMensalDeAnual(Math.pow(1.01, 12) - 1)).toBeCloseTo(0.01, 12)
    // 2^(1/12) − 1 ≈ 0,0594631
    expect(taxaMensalDeAnual(1)).toBeCloseTo(0.0594631, 7)
    expect(taxaMensalDeAnual(0)).toBe(0)
  })
})

describe('valorAplicarHoje', () => {
  it('(a) uma parcela em 30 dias a 100% do CDI: x1 = P / (1 + i × 0,775)', () => {
    // P = 1.000, i = 1% ao mês, k = 1 (30 dias, IR de 22,5%):
    // x1 = 1000 / (1 + 0,01 × (1 − 0,225)) = 1000 / 1,00775 = 992,3096006
    // Conferência: 992,31 rendem 9,9231 brutos; o IR de 22,5% leva 2,2327 e
    // sobram 7,6904 líquidos, que somados dão os 1.000 da parcela.
    const x1 = valorAplicarHoje(1000, I, 1)
    expect(x1).toBeCloseTo(992.3096006, 6)
    const bruto = x1 * I
    expect(x1 + bruto * (1 - 0.225)).toBeCloseTo(1000, 9)
  })

  it('usa a alíquota do prazo de cada parcela', () => {
    // k = 6 (180 dias): 1,01^6 − 1 = 0,0615202; IR 22,5%
    //   x6 = 100 / (1 + 0,0615202 × 0,775) = 95,4492
    // k = 7 (210 dias): 1,01^7 − 1 = 0,0721354; IR 20%
    //   x7 = 100 / (1 + 0,0721354 × 0,8) = 94,5440
    expect(valorAplicarHoje(100, I, 6)).toBeCloseTo(95.4492, 4)
    expect(valorAplicarHoje(100, I, 7)).toBeCloseTo(94.544, 4)
  })

  it('isento de IR vira o desconto composto P / (1 + i)^k', () => {
    expect(valorAplicarHoje(100, I, 12, { isento: true })).toBeCloseTo(
      100 / Math.pow(1.01, 12),
      10,
    )
  })

  it('parcela de hoje (mês 0) não rende: aplica o próprio valor', () => {
    expect(valorAplicarHoje(250, I, 0)).toBe(250)
  })
})

describe('fluxosDoParcelamento', () => {
  it('vence nos meses 1..n em 30 dias e 0..n−1 no ato', () => {
    expect(fluxosDoParcelamento(3, 100)).toEqual([
      { valor: 100, mes: 1 },
      { valor: 100, mes: 2 },
      { valor: 100, mes: 3 },
    ])
    expect(
      fluxosDoParcelamento(3, 100, { noAto: true }).map((f) => f.mes),
    ).toEqual([0, 1, 2])
  })
})

describe('valorPresenteLiquido', () => {
  it('(b) 12 × R$ 100: o IR muda o veredito contra R$ 1.130 à vista', () => {
    // Sem IR (regra antiga): 100 × (1 − 1,01^−12) / 0,01 = 1.125,5077.
    //   1.125,51 < 1.130: o parcelado pareceria melhor.
    // Com IR: meses 1 a 6 com 22,5% e 7 a 12 com 20%; somando os x_k
    //   (99,2310 + ... + 95,4492 + 94,5440 + ... + 90,7886) = 1.139,9489.
    //   1.130 < 1.139,95: o à vista é melhor.
    const fluxos = fluxosDoParcelamento(12, 100)
    const semIR = valorPresenteLiquido(fluxos, I, { isento: true })
    const comIR = valorPresenteLiquido(fluxos, I)
    const aVista = 1130

    expect(semIR).toBeCloseTo(1125.5077, 4)
    expect(comIR).toBeCloseTo(1139.9489, 4)
    expect(semIR < aVista).toBe(true)
    expect(comIR > aVista).toBe(true)
  })

  it('(c) LCI a 90% do CDI custa menos hoje que CDB a 100% do CDI com IR', () => {
    // CDI de 13,65% a.a., 12 × R$ 250:
    // - CDB a 100%: i = 1,1365^(1/12) − 1 = 1,071983% a.m., com IR
    // - LCI a 90%: 12,285% a.a., i = 0,970261% a.m., sem IR
    // Em 12 meses o IR médio é perto de 21%, então o CDB rende uns 79% do
    // CDI líquido, menos que os 90% da LCI: aplicar na LCI exige menos hoje.
    const fluxos = fluxosDoParcelamento(12, 250)
    const tributado = valorPresenteLiquido(fluxos, taxaMensalDeAnual(0.1365))
    const isento = valorPresenteLiquido(
      fluxos,
      taxaMensalDeAnual(0.1365 * 0.9),
      { isento: true },
    )

    expect(tributado).toBeCloseTo(2839.41, 2)
    expect(isento).toBeCloseTo(2819.06, 2)
    expect(isento).toBeLessThan(tributado)
  })

  it('(d) primeira parcela no ato custa 100 − x3 a mais que em 30 dias', () => {
    // 3 × R$ 100 a 1% a.m.
    // x1 = 100 / (1 + 0,01 × 0,775)     = 99,2310
    // x2 = 100 / (1 + 0,0201 × 0,775)   = 98,4661
    // x3 = 100 / (1 + 0,030301 × 0,775) = 97,7056
    // Em 30 dias: x1 + x2 + x3       = 295,4027
    // No ato:     100 + x1 + x2      = 297,6971
    // A diferença é 100 − x3 = 2,2944: a parcela que sai hoje não rende.
    const trinta = valorPresenteLiquido(fluxosDoParcelamento(3, 100), I)
    const noAto = valorPresenteLiquido(
      fluxosDoParcelamento(3, 100, { noAto: true }),
      I,
    )

    expect(trinta).toBeCloseTo(295.4027, 4)
    expect(noAto).toBeCloseTo(297.6971, 4)
    expect(noAto - trinta).toBeCloseTo(100 - valorAplicarHoje(100, I, 3), 10)
  })

  it('mede o prazo a partir de mesBase', () => {
    const fluxos = [{ valor: 100, mes: 5 }]
    expect(valorPresenteLiquido(fluxos, I, { mesBase: 3 })).toBeCloseTo(
      valorAplicarHoje(100, I, 2),
      12,
    )
  })
})

describe('detalharAplicacao', () => {
  it('separa rendimento bruto, IR e rendimento líquido', () => {
    // Uma parcela de 1.000 em 30 dias (caso a): rende 9,9231 brutos e paga
    // 2,2327 de IR; o líquido é 1.000 − 992,3096 = 7,6904.
    const d = detalharAplicacao([{ valor: 1000, mes: 1 }], I)
    expect(d.aplicar).toBeCloseTo(992.3096, 4)
    expect(d.rendimentoBruto).toBeCloseTo(9.9231, 4)
    expect(d.ir).toBeCloseTo(2.2327, 4)
    expect(d.rendimentoLiquido).toBeCloseTo(7.6904, 4)
    expect(d.rendimentoBruto - d.ir).toBeCloseTo(d.rendimentoLiquido, 10)
  })
})

describe('taxaMensalDoCDI', () => {
  it('aplica o percentual sobre a taxa diária do CDI (metodologia do DI)', () => {
    // CDI 13,65%: d = 1,1365^(1/252) − 1 = 0,0508073% ao dia.
    // 120%: (1 + 1,2 d)^252 − 1 = 16,5950% a.a., e não 13,65 × 1,2 = 16,38%.
    const d = Math.pow(1.1365, 1 / 252) - 1
    const mensal = taxaMensalDoCDI(0.1365, 1.2)
    expect(mensal).toBeCloseTo(Math.pow(1 + 1.2 * d, 21) - 1, 15)
    expect((Math.pow(1 + mensal, 12) - 1) * 100).toBeCloseTo(16.595, 3)
  })

  it('com 100% do CDI é a taxa mensal equivalente ao CDI anual', () => {
    expect(taxaMensalDoCDI(0.1365, 1)).toBeCloseTo(
      taxaMensalDeAnual(0.1365),
      12,
    )
  })

  it('12 × R$ 250 a 120% de um CDI de 13,65% custam R$ 2.808,34 hoje', () => {
    // Com o percentual sobre a taxa anual (16,38% a.a.), seriam 2.810,57.
    const i = taxaMensalDoCDI(0.1365, 1.2)
    const custo = valorPresenteLiquido(fluxosDoParcelamento(12, 250), i)
    expect(custo).toBeCloseTo(2808.34, 2)
  })
})

describe('taxaImplicita', () => {
  it('acha a taxa de um fluxo único com tolerância de 1e-6', () => {
    // 1.000 daqui a 2 meses por 1.000 / 1,01^2 = 980,2960 hoje: 1% a.m.
    expect(taxaImplicita([{ valor: 1000, mes: 2 }], 1000 / 1.0201)).toBeCloseTo(
      0.01,
      6,
    )
  })

  it('(e) antecipar as últimas 6 de 12 × R$ 250: desvantajosa e vantajosa', () => {
    // CDI 13,65% a.a., 100% do CDI com IR, antecipando hoje (mês 0) as
    // parcelas dos meses 7 a 12. Aplicado hoje, 1.382,25 pagam as seis no
    // vencimento (IR de 20%); a taxa líquida equivalente é 0,8655% a.m.
    const i = taxaMensalDeAnual(0.1365)
    const ultimas = fluxosDoParcelamento(12, 250).slice(6)
    const necessario = valorPresenteLiquido(ultimas, i)
    const rendimento = taxaImplicita(ultimas, necessario)
    expect(necessario).toBeCloseTo(1382.25, 2)
    expect(rendimento).toBeCloseTo(0.008655, 6)

    // Oferta de R$ 1.400: o desconto rende 0,7297% a.m., menos que a
    // aplicação. Manter as parcelas.
    const desvantajosa = taxaImplicita(ultimas, 1400)
    expect(desvantajosa).toBeCloseTo(0.007297, 6)
    expect(desvantajosa).toBeLessThan(rendimento)

    // Oferta de R$ 1.350: mais que a aplicação. Antecipar.
    const vantajosa = taxaImplicita(ultimas, 1350)
    expect(vantajosa).toBeGreaterThan(rendimento)

    // A taxa achada reproduz o valor pago: Σ 250 / (1 + r)^k = oferta
    for (const [r, oferta] of [
      [desvantajosa, 1400],
      [vantajosa, 1350],
    ]) {
      const vp = ultimas.reduce(
        (s, f) => s + f.valor / Math.pow(1 + r, f.mes),
        0,
      )
      expect(Math.abs(vp - oferta)).toBeLessThan(1e-6)
    }
  })

  it('dá taxa negativa quando a oferta é maior que as parcelas', () => {
    expect(taxaImplicita([{ valor: 100, mes: 1 }], 110)).toBeCloseTo(
      100 / 110 - 1,
      6,
    )
  })

  it('amplia o limite superior quando a raiz passa de 100% a.m.', () => {
    // R$ 250 em 1 mês antecipados por R$ 100: 250 / 100 − 1 = 150% a.m.
    expect(taxaImplicita([{ valor: 250, mes: 1 }], 100)).toBeCloseTo(1.5, 9)
    // 10.000 em 1 mês por 1: 999.900% a.m., acima do teto de 100.000%
    expect(taxaImplicita([{ valor: 10000, mes: 1 }], 1)).toBeNaN()
  })

  it('devolve NaN sem raiz no intervalo', () => {
    expect(taxaImplicita([{ valor: 100, mes: 1 }], 0)).toBeNaN()
  })
})

describe('fetchSerieBCB', () => {
  let originalFetch
  let warnSpy

  beforeEach(() => {
    limparCacheBCB()
    originalFetch = global.fetch
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    global.fetch = originalFetch
    warnSpy.mockRestore()
  })

  const today = () => {
    const d = new Date()
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  }

  it('busca a série do CDI (4389) e devolve valor e data', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([{ data: '03/12/2026', valor: '13.65' }]),
      }),
    )

    const r = await fetchSerieBCB(SERIES_BCB.CDI, { fallback: 10 })

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4389/dados/ultimos/1?formato=json',
      expect.objectContaining({ signal: expect.any(Object) }),
    )
    expect(r).toEqual({ valor: 13.65, data: '03/12/2026' })
  })

  it('(f) com o CDI fora do ar usa o fallback e marca a resposta', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('Network error')))

    const r = await fetchSerieBCB(SERIES_BCB.CDI, { fallback: 13.65 })

    expect(r).toEqual({ valor: 13.65, data: today(), fallback: true })
    expect(warnSpy).toHaveBeenCalledWith(
      'Erro ao buscar a série 4389 do Banco Central:',
      'Network error',
    )
  })

  it.each([
    ['HTTP com erro', { ok: false, status: 500, statusText: 'Erro' }],
    ['formato inválido', { ok: true, json: () => Promise.resolve({}) }],
    [
      'valor não numérico',
      { ok: true, json: () => Promise.resolve([{ valor: 'x', data: '' }]) },
    ],
    ...[
      ['valor infinito', { valor: 'Infinity', data: '03/12/2026' }],
      ['valor com sobra', { valor: '13.65oops', data: '03/12/2026' }],
      ['valor vazio', { valor: '', data: '03/12/2026' }],
      ['valor zero', { valor: '0', data: '03/12/2026' }],
      ['valor negativo', { valor: '-1', data: '03/12/2026' }],
      ['valor fora da faixa', { valor: '1365', data: '03/12/2026' }],
      ['data ausente', { valor: '13.65' }],
      ['data em outro formato', { valor: '13.65', data: '2026-12-03' }],
      ['data inexistente', { valor: '13.65', data: '31/02/2026' }],
      ['item nulo', null],
    ].map(([nome, item]) => [
      nome,
      { ok: true, json: () => Promise.resolve([item]) },
    ]),
  ])('usa o fallback com %s', async (_, response) => {
    global.fetch = jest.fn(() => Promise.resolve(response))
    const r = await fetchSerieBCB(SERIES_BCB.SELIC_META, { fallback: 15 })
    expect(r.valor).toBe(15)
    expect(r.fallback).toBe(true)
  })

  it('guarda o resultado em cache por série', async () => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([{ data: '03/12/2026', valor: '13.65' }]),
      }),
    )
    await fetchSerieBCB(SERIES_BCB.CDI)
    await fetchSerieBCB(SERIES_BCB.CDI)
    expect(global.fetch).toHaveBeenCalledTimes(1)

    await fetchSerieBCB(SERIES_BCB.SELIC_META)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })
})

// Soma em centavos de um campo da tabela.
const somaCentavos = (tabela, campo) =>
  tabela.parcelas.reduce((soma, p) => soma + Math.round(p[campo] * 100), 0)

// Invariantes que valem para qualquer tabela.
function conferirTabela(tabela, principal, n) {
  expect(tabela.parcelas).toHaveLength(n)
  expect(tabela.parcelas[n - 1].saldo).toBe(0)
  expect(somaCentavos(tabela, 'amortizacao')).toBe(Math.round(principal * 100))
  expect(somaCentavos(tabela, 'juros')).toBe(
    Math.round(tabela.totalJuros * 100),
  )
  expect(somaCentavos(tabela, 'parcela')).toBe(
    Math.round(tabela.totalPago * 100),
  )
  let saldo = Math.round(principal * 100)
  for (const p of tabela.parcelas) {
    saldo -= Math.round(p.amortizacao * 100)
    expect(Math.round(p.saldo * 100)).toBe(saldo)
    expect(p.juros).toBeGreaterThanOrEqual(0)
    expect(p.amortizacao).toBeGreaterThanOrEqual(0)
    expect(p.prestacao).toBeCloseTo(p.juros + p.amortizacao, 9)
    expect(p.parcela).toBeCloseTo(p.prestacao + p.custo, 9)
  }
}

describe('tabelaSAC', () => {
  it('R$ 100.000 a 1% ao mês em 12 meses', () => {
    // A = 100.000 / 12 = 8.333,333... → 8.333,33; a última quita o resto:
    // 100.000 − 11 × 8.333,33 = 8.333,37.
    // 1ª: juros 1.000,00; prestação 9.333,33.
    // 12ª: saldo 8.333,37; juros 83,33; prestação 8.416,70.
    // Juros: 1% × (100.000 × 12 − 8.333,33 × 66) = 6.500,00 (a soma dos
    // juros arredondados dá o mesmo valor de P × i × (n + 1) / 2).
    const tabela = tabelaSAC(100000, I, 12)
    expect(tabela.parcelas[0]).toEqual({
      mes: 1,
      juros: 1000,
      amortizacao: 8333.33,
      prestacao: 9333.33,
      custo: 0,
      parcela: 9333.33,
      saldo: 91666.67,
    })
    expect(tabela.parcelas[11]).toMatchObject({
      juros: 83.33,
      amortizacao: 8333.37,
      parcela: 8416.7,
      saldo: 0,
    })
    expect(tabela.totalJuros).toBe(6500)
    expect(tabela.totalPago).toBe(106500)
    conferirTabela(tabela, 100000, 12)
  })

  it('mantém a amortização constante e a prestação decrescente', () => {
    const { parcelas } = tabelaSAC(100000, I, 12)
    parcelas.slice(0, -1).forEach((p) => expect(p.amortizacao).toBe(8333.33))
    for (let k = 1; k < parcelas.length; k++) {
      expect(parcelas[k].prestacao).toBeLessThan(parcelas[k - 1].prestacao)
    }
  })

  it('em 420 meses, deixa o resíduo do arredondamento na última', () => {
    // A = 100.000 / 420 = 238,0952... → 238,10; 419 × 238,10 = 99.763,90,
    // e a última amortiza 236,10. Última prestação: 236,10 + 2,36.
    const tabela = tabelaSAC(100000, I, 420)
    expect(tabela.parcelas[0].prestacao).toBe(1238.1)
    expect(tabela.parcelas[418].amortizacao).toBe(238.1)
    expect(tabela.parcelas[419]).toMatchObject({
      amortizacao: 236.1,
      juros: 2.36,
      prestacao: 238.46,
      saldo: 0,
    })
    // Perto de P × i × (n + 1) / 2 = 210.500
    expect(Math.abs(tabela.totalJuros - 210500)).toBeLessThan(5)
    conferirTabela(tabela, 100000, 420)
  })

  it('não amortiza além do saldo quando a quota arredonda para cima', () => {
    // 1,00 / 160 = 0,00625 → 0,01: o saldo zera no mês 100.
    const tabela = tabelaSAC(1, I, 160)
    expect(tabela.parcelas[99].saldo).toBe(0)
    conferirTabela(tabela, 1, 160)
  })
})

describe('tabelaPrice', () => {
  it('R$ 100.000 a 1% ao mês em 12 meses', () => {
    // PMT = 100.000 × 0,01 / (1 − 1,01^−12) = 8.884,878868 → 8.884,88.
    // 1ª: juros 1.000,00; amortização 7.884,88; saldo 92.115,12.
    // 12ª: saldo 8.796,91; juros 87,97; prestação 8.884,88.
    // Juros: 12 × 8.884,88 − 100.000 = 6.618,56.
    expect(prestacaoPrice(100000, I, 12)).toBeCloseTo(8884.878868, 6)
    const tabela = tabelaPrice(100000, I, 12)
    expect(tabela.parcelas[0]).toEqual({
      mes: 1,
      juros: 1000,
      amortizacao: 7884.88,
      prestacao: 8884.88,
      custo: 0,
      parcela: 8884.88,
      saldo: 92115.12,
    })
    expect(tabela.parcelas[11]).toMatchObject({
      juros: 87.97,
      amortizacao: 8796.91,
      prestacao: 8884.88,
      saldo: 0,
    })
    expect(tabela.totalJuros).toBe(6618.56)
    expect(tabela.totalPago).toBe(106618.56)
    conferirTabela(tabela, 100000, 12)
  })

  it('mantém a prestação constante e a amortização crescente', () => {
    const { parcelas } = tabelaPrice(100000, I, 12)
    parcelas.forEach((p) => expect(p.prestacao).toBe(8884.88))
    for (let k = 1; k < parcelas.length; k++) {
      expect(parcelas[k].amortizacao).toBeGreaterThan(
        parcelas[k - 1].amortizacao,
      )
    }
  })

  it.each([0.0001, 0.008, I, 0.03, 0.15])(
    'em 420 meses a %p ao mês, não acumula o arredondamento',
    (taxa) => {
      const tabela = tabelaPrice(300000, taxa, 420)
      const prestacao = tabela.parcelas[0].prestacao
      // A última difere das outras em no máximo 2 centavos
      expect(
        Math.abs(tabela.parcelas[419].prestacao - prestacao),
      ).toBeLessThanOrEqual(0.02 + 1e-9)
      let saldoAnterior = 300000
      for (const p of tabela.parcelas) {
        expect(Math.abs(p.juros - saldoAnterior * taxa)).toBeLessThan(0.02)
        saldoAnterior = p.saldo
      }
      conferirTabela(tabela, 300000, 420)
    },
  )

  it('recusa entradas que não formam um financiamento', () => {
    for (const tabela of [tabelaSAC, tabelaPrice]) {
      expect(() => tabela(-1, I, 12)).toThrow(RangeError)
      expect(() => tabela(1000, -0.01, 12)).toThrow(RangeError)
      expect(() => tabela(1000, NaN, 12)).toThrow(RangeError)
      expect(() => tabela(1000, I, 0)).toThrow(RangeError)
      expect(() => tabela(1000, I, 1.5)).toThrow(RangeError)
      expect(() => tabela(1000, I, 12, { custoMensal: -1 })).toThrow(RangeError)
    }
  })
})

describe('tabelas SAC e Price: casos de borda', () => {
  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s com taxa zero é um parcelamento sem juros', (_, tabela) => {
    // 1.000 / 3 = 333,33, 333,33 e 333,34
    const resultado = tabela(1000, 0, 3)
    expect(resultado.parcelas.map((p) => p.parcela)).toEqual([
      333.33, 333.33, 333.34,
    ])
    expect(resultado.totalJuros).toBe(0)
    expect(resultado.totalPago).toBe(1000)
    conferirTabela(resultado, 1000, 3)
  })

  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s com n = 1 paga principal e um mês de juros', (_, tabela) => {
    const resultado = tabela(1000, I, 1)
    expect(resultado.parcelas).toEqual([
      {
        mes: 1,
        juros: 10,
        amortizacao: 1000,
        prestacao: 1010,
        custo: 0,
        parcela: 1010,
        saldo: 0,
      },
    ])
  })

  it('soma o custo fixo em cada parcela e no total', () => {
    const tabela = tabelaPrice(100000, I, 12, { custoMensal: 100 })
    expect(tabela.parcelas[0]).toMatchObject({
      prestacao: 8884.88,
      custo: 100,
      parcela: 8984.88,
    })
    expect(tabela.totalCustos).toBe(1200)
    expect(tabela.totalJuros).toBe(6618.56)
    expect(tabela.totalPago).toBe(107818.56)
  })

  it('monta 420 meses nos dois sistemas em bem menos de um segundo', () => {
    const inicio = Date.now()
    for (let k = 0; k < 100; k++) {
      tabelaSAC(500000, 0.009, 420)
      tabelaPrice(500000, 0.009, 420)
    }
    expect(Date.now() - inicio).toBeLessThan(2000)
  })
})

describe('tabelas SAC e Price com TR', () => {
  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s com trMensal 0 é idêntica à tabela sem TR', (_, tabela) => {
    for (const [principal, taxa, n] of [
      [100000, I, 12],
      [300000, 0.009575, 420],
      [1000, 0, 3],
    ]) {
      const opcoes = { custoMensal: 85 }
      const semTR = tabela(principal, taxa, n, opcoes)
      expect(tabela(principal, taxa, n, { ...opcoes, trMensal: 0 })).toEqual(
        semTR,
      )
      expect(semTR).not.toHaveProperty('totalCorrecao')
      expect(semTR.parcelas[0]).not.toHaveProperty('correcao')
    }
  })

  // R$ 1.000 a 1% ao mês em 2 meses, com TR de 1% ao mês.
  it('SAC: corrige o saldo antes dos juros e divide pelo prazo restante', () => {
    // Mês 1: saldo 1.000 × 1,01 = 1.010,00; juros 10,10;
    //        amortização 1.010 / 2 = 505,00; saldo 505,00.
    // Mês 2: saldo 505 × 1,01 = 510,05; juros 5,1005 → 5,10;
    //        amortização 510,05; saldo 0.
    const tabela = tabelaSAC(1000, I, 2, { trMensal: 0.01 })
    expect(tabela.parcelas).toMatchObject([
      {
        correcao: 10,
        juros: 10.1,
        amortizacao: 505,
        parcela: 515.1,
        saldo: 505,
      },
      {
        correcao: 5.05,
        juros: 5.1,
        amortizacao: 510.05,
        parcela: 515.15,
        saldo: 0,
      },
    ])
    expect(tabela).toMatchObject({
      totalCorrecao: 15.05,
      totalJuros: 15.2,
      totalAmortizado: 1015.05,
      totalPago: 1030.25,
    })
  })

  it('Price: recalcula a prestação pelo saldo corrigido e prazo restante', () => {
    // Mês 1: saldo 1.010,00; PMT = 1.010 × 0,01 / (1 − 1,01^−2) = 512,5876
    //        → 512,59; juros 10,10; amortização 502,49; saldo 507,51.
    // Mês 2: saldo 507,51 + 5,0751 → 5,08 = 512,59; juros 5,1259 → 5,13;
    //        amortização 512,59; prestação 517,72; saldo 0.
    const tabela = tabelaPrice(1000, I, 2, { trMensal: 0.01 })
    expect(tabela.parcelas).toMatchObject([
      {
        correcao: 10,
        juros: 10.1,
        amortizacao: 502.49,
        parcela: 512.59,
        saldo: 507.51,
      },
      {
        correcao: 5.08,
        juros: 5.13,
        amortizacao: 512.59,
        parcela: 517.72,
        saldo: 0,
      },
    ])
    expect(tabela).toMatchObject({
      totalCorrecao: 15.08,
      totalJuros: 15.23,
      totalAmortizado: 1015.08,
      totalPago: 1030.31,
    })
  })

  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s quita em 420 meses o principal mais as correções', (_, tabela) => {
    for (const taxa of [0, 0.009575, 0.15]) {
      const r = tabela(300000, taxa, 420, { trMensal: 0.0017 })
      expect(r.parcelas[419].saldo).toBe(0)
      expect(Math.round(r.totalAmortizado * 100)).toBe(
        Math.round((300000 + r.totalCorrecao) * 100),
      )
      let saldo = 30000000
      for (const p of r.parcelas) {
        expect(p.amortizacao).toBeGreaterThanOrEqual(0)
        saldo += Math.round(p.correcao * 100) - Math.round(p.amortizacao * 100)
        expect(Math.round(p.saldo * 100)).toBe(saldo)
      }
    }
  })

  it('recusa TR negativa ou não numérica', () => {
    for (const tabela of [tabelaSAC, tabelaPrice]) {
      for (const trMensal of [-0.001, NaN]) {
        expect(() => tabela(1000, I, 12, { trMensal })).toThrow(RangeError)
      }
    }
  })
})

describe('custoEfetivoTotal', () => {
  it('sem custos, é a própria taxa do contrato', () => {
    for (const tabela of [tabelaSAC, tabelaPrice]) {
      const { mensal, anual } = custoEfetivoTotal(
        100000,
        tabela(100000, I, 12).parcelas,
      )
      expect(mensal).toBeCloseTo(0.01, 6)
      expect(anual).toBeCloseTo(0.126825, 5)
    }
  })

  it('n = 1 com custo fixo: (1.010 + 10) / 1.000 − 1 = 2% ao mês', () => {
    const { parcelas } = tabelaPrice(1000, I, 1, { custoMensal: 10 })
    const { mensal, anual } = custoEfetivoTotal(1000, parcelas)
    expect(mensal).toBeCloseTo(0.02, 10)
    expect(anual).toBeCloseTo(Math.pow(1.02, 12) - 1, 9)
  })

  it('2 meses sem juros com R$ 10 de custo: raiz da equação do 2º grau', () => {
    // Parcelas de 510: 510v + 510v² = 1.000, com v = 1 / (1 + r)
    //   v = (−1 + √(1 + 4 × 1000/510)) / 2 = 0,986870 → r = 1,3304% a.m.
    const v = (-1 + Math.sqrt(1 + (4 * 1000) / 510)) / 2
    const { parcelas } = tabelaSAC(1000, 0, 2, { custoMensal: 10 })
    const { mensal } = custoEfetivoTotal(1000, parcelas)
    expect(mensal).toBeCloseTo(1 / v - 1, 10)
    expect(mensal).toBeCloseTo(0.013304, 6)
  })

  it('com R$ 100 por mês em 12 meses, zera o valor presente dos fluxos', () => {
    // SAC: 1,1807% a.m.; Price: 1,1776% a.m.
    for (const [tabela, esperado] of [
      [tabelaSAC, 0.011807],
      [tabelaPrice, 0.011776],
    ]) {
      const { parcelas } = tabela(100000, I, 12, { custoMensal: 100 })
      const { mensal } = custoEfetivoTotal(100000, parcelas)
      expect(mensal).toBeCloseTo(esperado, 6)
      const presente = parcelas.reduce(
        (soma, p) => soma + p.parcela / Math.pow(1 + mensal, p.mes),
        0,
      )
      expect(presente).toBeCloseTo(100000, 4)
    }
  })

  it('é zero sem juros e sem custos, mesmo em 420 meses', () => {
    const { parcelas } = tabelaPrice(100000, 0, 420)
    expect(custoEfetivoTotal(100000, parcelas)).toEqual({
      mensal: 0,
      anual: 0,
    })
  })

  it('devolve NaN quando não há valor liberado', () => {
    expect(custoEfetivoTotal(0, tabelaSAC(0, I, 3).parcelas).mensal).toBeNaN()
  })
})

describe('taxaAnualDeMensal', () => {
  it('é a inversa de taxaMensalDeAnual', () => {
    expect(taxaAnualDeMensal(0.01)).toBeCloseTo(0.12682503, 8)
    expect(taxaMensalDeAnual(taxaAnualDeMensal(0.0095))).toBeCloseTo(0.0095, 12)
  })
})
