const {
  SERIES_BCB,
  aliquotaIRRegressivo,
  aliquotaIOFRegressivo,
  diasUteisDeCorridos,
  somarMesesCalendario,
  prazoDaAplicacao,
  cumprePrazoMinimo,
  aniversariosPoupanca,
  percentualCDIEquivalente,
  custodiaSobreExcedente,
  taxaAnualDeDiaria,
  taxaMensalPoupanca,
  fatorDoCDI,
  taxaMensalDeAnual,
  taxaMensalDoCDI,
  valorAplicarHoje,
  detalharAplicacao,
  valorPresenteLiquido,
  fluxosDoParcelamento,
  taxaImplicita,
  fetchSerieBCB,
  limparCacheBCB,
} = require('./financeiro.js')
const { parseISODateLocal, formatDateISOLocal } = require('./utils.js')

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

describe('aliquotaIOFRegressivo', () => {
  it('segue o Anexo do Decreto 6.306/2007 e zera a partir de 30 dias', () => {
    expect(aliquotaIOFRegressivo(1)).toBe(0.96)
    expect(aliquotaIOFRegressivo(15)).toBe(0.5)
    expect(aliquotaIOFRegressivo(28)).toBe(0.06)
    expect(aliquotaIOFRegressivo(29)).toBe(0.03)
    expect(aliquotaIOFRegressivo(30)).toBe(0)
    expect(aliquotaIOFRegressivo(365)).toBe(0)
  })

  it('trata prazo abaixo de 1 dia como 1 dia', () => {
    expect(aliquotaIOFRegressivo(0)).toBe(0.96)
  })
})

describe('percentualCDIEquivalente', () => {
  // Líquido de um título a `pct` do CDI, com IOF e IR pelos dias corridos.
  const liquido = (cdi, pct, du, dc) => {
    const bruto = fatorDoCDI(cdi, pct, du) - 1
    const iof = bruto * aliquotaIOFRegressivo(dc)
    return (bruto - iof) * (1 - aliquotaIRRegressivo(dc))
  }

  it.each([
    // [CDI, dias úteis, dias corridos, percentual equivalente]
    [0.1365, 252, 365, 1.078326], // 12 meses: IR de 17,5%
    [0.1365, 249, 360, 1.109921], // 360 dias: IR de 20%
    [0.1365, 126, 182, 1.117191], // 6 meses: IR de 22,5%
    [0.1, 20, 29, 1.195933], // 29 dias: IOF de 3% e IR de 22,5%
    [0.1365, 504, 730, 1.039383], // 24 meses: IR de 15%
  ])(
    'CDI %f, %i dias úteis e %i corridos: LCI de 90%% empata com %f',
    (cdi, du, dc, esperado) => {
      const pct = percentualCDIEquivalente({
        cdiAnual: cdi,
        percentualIsento: 0.9,
        diasUteis: du,
        diasCorridos: dc,
      })
      expect(pct).toBeCloseTo(esperado, 6)
      // R$ 50.000: os líquidos empatam no centavo.
      const lci = 50000 * (fatorDoCDI(cdi, 0.9, du) - 1)
      expect(Math.abs(50000 * liquido(cdi, pct, du, dc) - lci)).toBeLessThan(
        0.01,
      )
    },
  )

  it('a regra prática 90 ÷ (1 − IR) paga mais que a LCI', () => {
    // 360 dias, 249 úteis, IR de 20%: 112,50% do CDI rende 6.113,64
    // líquidos, contra 6.025,84 da LCI de 90%.
    const lci = 50000 * (fatorDoCDI(0.1365, 0.9, 249) - 1)
    const regra = 50000 * liquido(0.1365, 0.9 / 0.8, 249, 360)
    expect(lci).toBeCloseTo(6025.84, 2)
    expect(regra).toBeCloseTo(6113.64, 2)
  })
})

describe('somarMesesCalendario', () => {
  it('mantém o dia ou usa o último dia do mês de chegada', () => {
    const d = parseISODateLocal
    expect(formatDateISOLocal(somarMesesCalendario(d('2026-12-04'), 12))).toBe(
      '2027-12-04',
    )
    expect(formatDateISOLocal(somarMesesCalendario(d('2027-01-31'), 1))).toBe(
      '2027-02-28',
    )
    expect(formatDateISOLocal(somarMesesCalendario(d('2028-01-31'), 1))).toBe(
      '2028-02-29',
    )
    expect(formatDateISOLocal(somarMesesCalendario(d('2026-08-31'), 1))).toBe(
      '2026-09-30',
    )
    expect(formatDateISOLocal(somarMesesCalendario(d('2026-12-31'), 2))).toBe(
      '2027-02-28',
    )
  })
})

describe('prazoDaAplicacao', () => {
  const aplicacao = parseISODateLocal('2026-12-04')
  const resumo = (prazo) => {
    const r = prazoDaAplicacao(prazo, aplicacao)
    return [formatDateISOLocal(r.vencimento), r.diasCorridos, r.diasUteis]
  }

  it('em meses: data + n meses, dias corridos reais e 21 dias úteis por mês', () => {
    expect(resumo({ meses: 12 })).toEqual(['2027-12-04', 365, 252])
    expect(resumo({ meses: 6 })).toEqual(['2027-06-04', 182, 126])
    expect(resumo({ meses: 1 })).toEqual(['2027-01-04', 31, 21])
  })

  it('em dias: dias úteis estimados em round(dias × 252/365)', () => {
    expect(resumo({ dias: 30 })).toEqual(['2027-01-03', 30, 21])
    expect(resumo({ dias: 360 })).toEqual(['2027-11-29', 360, 249])
  })

  it('ignora a hora da data da aplicação', () => {
    const r = prazoDaAplicacao({ meses: 1 }, new Date(2026, 11, 4, 23, 59))
    expect(formatDateISOLocal(r.aplicacao)).toBe('2026-12-04')
    expect(r.diasCorridos).toBe(31)
  })

  it('atravessa o horário de verão sem perder um dia', () => {
    // Datas de calendário: 365 dias em qualquer fuso.
    const r = prazoDaAplicacao({ meses: 12 }, parseISODateLocal('2018-10-01'))
    expect(r.diasCorridos).toBe(365)
  })
})

describe('cumprePrazoMinimo', () => {
  it('6 meses a partir de 04/12/2026 vencem em 04/06/2027, 182 dias', () => {
    const a = parseISODateLocal('2026-12-04')
    expect(cumprePrazoMinimo(a, parseISODateLocal('2027-06-03'), 6)).toBe(false)
    expect(cumprePrazoMinimo(a, parseISODateLocal('2027-06-04'), 6)).toBe(true)
    expect(
      cumprePrazoMinimo(a, prazoDaAplicacao({ dias: 181 }, a).vencimento, 6),
    ).toBe(false)
    expect(
      cumprePrazoMinimo(a, prazoDaAplicacao({ dias: 182 }, a).vencimento, 6),
    ).toBe(true)
  })

  it('de 31/08, o último dia de fevereiro cumpre 6 meses', () => {
    const a = parseISODateLocal('2026-08-31')
    expect(cumprePrazoMinimo(a, parseISODateLocal('2027-02-27'), 6)).toBe(false)
    expect(cumprePrazoMinimo(a, parseISODateLocal('2027-02-28'), 6)).toBe(true)
  })
})

describe('aniversariosPoupanca', () => {
  const d = parseISODateLocal

  it('conta os aniversários do dia da aplicação; o mês incompleto não rende', () => {
    expect(aniversariosPoupanca(d('2026-12-04'), d('2027-01-03'))).toBe(0)
    expect(aniversariosPoupanca(d('2026-12-04'), d('2027-01-04'))).toBe(1)
    expect(aniversariosPoupanca(d('2026-12-04'), d('2027-12-04'))).toBe(12)
    expect(aniversariosPoupanca(d('2026-12-04'), d('2027-12-03'))).toBe(11)
  })

  it.each(['2026-12-29', '2026-12-30', '2026-12-31'])(
    'aplicação em %s faz aniversário no dia 1º do mês seguinte',
    (aplicacao) => {
      expect(aniversariosPoupanca(d(aplicacao), d('2027-01-01'))).toBe(0)
      expect(aniversariosPoupanca(d(aplicacao), d('2027-01-31'))).toBe(0)
      expect(aniversariosPoupanca(d(aplicacao), d('2027-02-01'))).toBe(1)
    },
  )

  it('aplicação no dia 28 mantém o dia 28, inclusive em fevereiro', () => {
    expect(aniversariosPoupanca(d('2027-01-28'), d('2027-02-27'))).toBe(0)
    expect(aniversariosPoupanca(d('2027-01-28'), d('2027-02-28'))).toBe(1)
  })
})

describe('custodiaSobreExcedente', () => {
  const tesouro = (valor) =>
    custodiaSobreExcedente({
      valor,
      fator: 1.1,
      diasCorridos: 365,
      taxaAnual: 0.002,
      isencao: 10000,
    })

  it('cobra só o excedente sobre R$ 10 mil, dia a dia', () => {
    // R$ 9.500 a 10% ao ano chegam a 10.450: o saldo passa de R$ 10 mil no
    // dia 197 e o excedente médio desse trecho paga cerca de R$ 0,21.
    expect(tesouro(9500)).toBeCloseTo(0.2075, 4)
    // R$ 10.000: excedente médio de 10.000 × (0,1 ÷ ln 1,1 − 1) ≈ 492
    expect(tesouro(10000)).toBeCloseTo(0.9869, 4)
  })

  it('saldo final abaixo da isenção não paga', () => {
    expect(tesouro(9000)).toBe(0)
  })
})

describe('diasUteisDeCorridos', () => {
  it('usa 252 dias úteis para 365 corridos', () => {
    expect(diasUteisDeCorridos(365)).toBe(252)
    expect(diasUteisDeCorridos(30)).toBe(21) // 20,71
    expect(diasUteisDeCorridos(29)).toBe(20) // 20,02
    expect(diasUteisDeCorridos(180)).toBe(124) // 124,27
  })
})

describe('taxaAnualDeDiaria', () => {
  it('compõe a taxa diária por 252 dias úteis', () => {
    // Selic over de 0,050788% ao dia (série 11, 03/12/2026): 13,649989% a.a.
    expect(taxaAnualDeDiaria(0.00050788)).toBeCloseTo(0.13649989, 8)
    expect(taxaAnualDeDiaria(0)).toBe(0)
  })
})

describe('fatorDoCDI', () => {
  it('com 100% do CDI e 252 dias úteis, rende o CDI anual', () => {
    expect(fatorDoCDI(0.1, 1, 252)).toBeCloseTo(1.1, 12)
  })

  it('com 21 dias úteis, é 1 + taxaMensalDoCDI', () => {
    expect(fatorDoCDI(0.1365, 1.2, 21) - 1).toBeCloseTo(
      taxaMensalDoCDI(0.1365, 1.2),
      14,
    )
  })
})

describe('taxaMensalPoupanca', () => {
  it('Selic acima de 8,5%: 0,5% ao mês composto com a TR', () => {
    // 1,005 × 1,001388 − 1 = 0,6394940%. É o valor da série 195 do Banco
    // Central para a TR de 0,1388% (aniversário de 03/12/2026).
    expect(taxaMensalPoupanca(0.1375, 0.001388)).toBeCloseTo(0.00639494, 8)
    expect(taxaMensalPoupanca(0.0851, 0)).toBeCloseTo(0.005, 12)
  })

  it('Selic de até 8,5%: 70% da Selic mensalizada, mais a TR', () => {
    // Selic 2%, TR zero (janeiro de 2021): 1,014^(1/12) − 1 = 0,1159%, o
    // valor publicado na série 195 naquele mês.
    expect(taxaMensalPoupanca(0.02, 0)).toBeCloseTo(0.0011592468, 9)
    // Exatamente 8,5% cai na segunda regra: 1,0595^(1/12) − 1 = 0,48280%,
    // abaixo dos 0,5% da primeira.
    expect(taxaMensalPoupanca(0.085, 0)).toBeCloseTo(0.0048280425, 9)
    // Com TR: (1 + 0,0011592468) × 1,001 − 1
    expect(taxaMensalPoupanca(0.02, 0.001)).toBeCloseTo(
      1.0011592468 * 1.001 - 1,
      9,
    )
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
