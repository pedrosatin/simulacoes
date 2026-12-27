/**
 * Regras de js/clt-pj.js com casos calculados à mão. Cada caso mostra a
 * conta nos comentários, com as tabelas de 2026.
 */
const {
  SALARIO_MINIMO,
  TETO_INSS,
  SIMPLES_NACIONAL,
  MEI,
  simplesNacional,
  cppAnexoIII,
  fatorR,
  anexoPeloFatorR,
  folhaFatorR,
  proLaboreSugerido,
  irrfPLR,
  liquidoAnualCLT,
  retencaoProLabore,
  distribuicaoDividendos,
  liquidoAnualPJ,
  mei,
  degrausEquilibrio,
  faturamentoEquilibrio,
  compararCLTePJ,
} = require('./clt-pj.js')

describe('constantes de 2026', () => {
  it('lê o salário mínimo e o teto do INSS de js/folha.js', () => {
    expect(SALARIO_MINIMO).toBe(1621)
    expect(TETO_INSS).toBe(8475.55)
  })

  it('tem as seis faixas dos Anexos III e V até R$ 4,8 milhões', () => {
    for (const anexo of ['III', 'V']) {
      const faixas = SIMPLES_NACIONAL.anexos[anexo]
      expect(faixas.map(({ ate }) => ate)).toEqual([
        180000, 360000, 720000, 1800000, 3600000, 4800000,
      ])
    }
  })

  it('tem o limite do MEI de 2026 e os da LC 238/2026', () => {
    expect(MEI.limiteAnual).toBe(81000)
    expect(MEI.limiteMensal).toBe(6750)
    expect(MEI.proximos.map(({ limiteAnual }) => limiteAnual)).toEqual([
      110000, 140000,
    ])
  })
})

describe('simplesNacional', () => {
  it('cobra a alíquota nominal na 1ª faixa', () => {
    // 180.000 × 6% = 10.800 (Anexo III); × 15,5% = 27.900 (Anexo V).
    expect(simplesNacional(180000, 'III')).toMatchObject({
      faixa: 1,
      aliquotaEfetiva: 0.06,
      das: 10800,
    })
    expect(simplesNacional(180000, 'V')).toMatchObject({
      faixa: 1,
      aliquotaEfetiva: 0.155,
      das: 27900,
    })
  })

  it('é contínuo na passagem da 1ª à 5ª faixa', () => {
    // A parcela a deduzir faz a alíquota efetiva não saltar: um centavo
    // acima do fim da faixa muda a faixa, mas não o DAS.
    for (const anexo of ['III', 'V']) {
      const faixas = SIMPLES_NACIONAL.anexos[anexo].slice(0, -2)
      faixas.forEach(({ ate }, i) => {
        const fim = simplesNacional(ate, anexo)
        const depois = simplesNacional(ate + 0.01, anexo)
        expect(fim.faixa).toBe(i + 1)
        expect(depois.faixa).toBe(i + 2)
        expect(depois.aliquotaEfetiva).toBeCloseTo(fim.aliquotaEfetiva, 6)
        expect(depois.das - fim.das).toBeLessThanOrEqual(0.01)
      })
    }
  })

  it('calcula a alíquota efetiva no fim da 2ª faixa', () => {
    // Anexo III: (360.000 × 11,2% − 9.360) ÷ 360.000 = 30.960 ÷ 360.000 = 8,6%.
    // Anexo V: (360.000 × 18% − 4.500) ÷ 360.000 = 60.300 ÷ 360.000 = 16,75%.
    expect(simplesNacional(360000, 'III').aliquotaEfetiva).toBeCloseTo(
      0.086,
      10,
    )
    expect(simplesNacional(360000, 'III').das).toBe(30960)
    expect(simplesNacional(360000, 'V').das).toBe(60300)
  })

  it('cai na 6ª faixa, em que o ISS sai do DAS', () => {
    // Anexo III em 3.600.000: (756.000 − 125.640) ÷ 3.600.000 = 17,51%.
    // Um centavo acima: (1.188.000 − 648.000) ÷ 3.600.000 = 15%. A tabela da
    // 6ª faixa não inclui o ISS, pago à parte ao município.
    expect(simplesNacional(3600000, 'III').aliquotaEfetiva).toBeCloseTo(
      0.1751,
      10,
    )
    expect(simplesNacional(3600000.01, 'III').aliquotaEfetiva).toBeCloseTo(
      0.15,
      8,
    )
  })

  it('calcula o teto do Simples na 6ª faixa', () => {
    // (4.800.000 × 33% − 648.000) ÷ 4.800.000 = 936.000 ÷ 4.800.000 = 19,5%.
    expect(simplesNacional(4800000, 'III')).toMatchObject({
      faixa: 6,
      das: 936000,
    })
  })

  it('recusa faturamento acima de R$ 4,8 milhões ou zero', () => {
    expect(() => simplesNacional(4800000.01, 'III')).toThrow(RangeError)
    expect(() => simplesNacional(0, 'III')).toThrow(RangeError)
    expect(() => simplesNacional(100000, 'IV')).toThrow(RangeError)
  })
})

describe('fator R', () => {
  it('leva ao Anexo III a partir de 28%', () => {
    // 12 × 4.200 = 50.400 ÷ 180.000 = 28%.
    expect(fatorR(50400, 180000)).toBeCloseTo(0.28, 12)
    expect(anexoPeloFatorR(fatorR(50400, 180000))).toBe('III')
    // Um centavo a menos por mês: 50.399,88 ÷ 180.000 < 28%.
    expect(anexoPeloFatorR(fatorR(50399.88, 180000))).toBe('V')
  })

  it('soma a CPP do DAS do Anexo III à folha (art. 18, § 24)', () => {
    // 180.000 na 1ª faixa: DAS 10.800, CPP 43,4% = 4.687,20.
    expect(cppAnexoIII(180000)).toBe(4687.2)
    // Pró-labore de 4.000: (48.000 + 4.687,20) ÷ 180.000 = 29,27%.
    expect(folhaFatorR(4000, 180000)).toEqual({
      proLabore: 48000,
      cpp: 4687.2,
      total: 52687.2,
    })
  })

  it('usa a CPP de 30,5% na 6ª faixa e a de 65,26% sem o ISS na 5ª', () => {
    // 6ª faixa: DAS 936.000 × 30,5% = 285.480.
    expect(cppAnexoIII(4800000)).toBe(285480)
    // 5ª faixa até 14,92537% de alíquota efetiva: 43,4% do DAS.
    // 2.000.000: (420.000 − 125.640) = 294.360 de DAS, 14,72%.
    expect(cppAnexoIII(2000000)).toBe(127752.24)
    // 3.000.000: DAS 504.360, 16,812%; CPP (16,812% − 5%) × 65,26% ×
    // 3.000.000 = 11,812% × 1.957.800 = 231.255,34.
    expect(cppAnexoIII(3000000)).toBe(231255.34)
  })

  it('sugere o menor pró-labore que leva o fator R a 28%, com a CPP', () => {
    // 180.000 × 28% = 50.400; menos a CPP de 4.687,20 = 45.712,80 ÷ 12 =
    // 3.809,40.
    expect(proLaboreSugerido(180000)).toBe(3809.4)
    expect(
      anexoPeloFatorR(fatorR(folhaFatorR(3809.4, 180000).total, 180000)),
    ).toBe('III')
    // Um centavo a menos: (45.712,68 + 4.687,20) ÷ 180.000 < 28%.
    expect(
      anexoPeloFatorR(fatorR(folhaFatorR(3809.39, 180000).total, 180000)),
    ).toBe('V')
    // 1.000.000: DAS 124.360, CPP 53.972,24; (280.000 − 53.972,24) ÷ 12 =
    // 18.835,646... → 18.835,65.
    expect(proLaboreSugerido(1000000)).toBe(18835.65)
  })

  it('a sugestão fica no Anexo III em toda a faixa do Simples', () => {
    for (let f = 50000; f <= 4800000; f += 12345.67) {
      const receita = Math.round(f * 100) / 100
      const sugerido = proLaboreSugerido(receita)
      const folha = folhaFatorR(sugerido, receita).total
      expect(anexoPeloFatorR(fatorR(folha, receita))).toBe('III')
      if (sugerido > SALARIO_MINIMO) {
        const abaixo = folhaFatorR(sugerido - 0.01, receita).total
        expect(anexoPeloFatorR(fatorR(abaixo, receita))).toBe('V')
      }
    }
  })

  it('nunca sugere menos que o salário mínimo', () => {
    // 50.000 × 28% = 14.000, menos a CPP de 1.302 = 12.698 ÷ 12 = 1.058,17,
    // abaixo de R$ 1.621,00.
    expect(proLaboreSugerido(50000)).toBe(1621)
  })
})

describe('retencaoProLabore', () => {
  it('desconta 11% de INSS e zera o IRRF até R$ 5.000 pelo redutor', () => {
    // INSS: 4.200 × 11% = 462. Base do IRRF: 4.200 − 607,20 (simplificado,
    // maior que os 462 do INSS) = 3.592,80 → 15% − 394,16 = 144,76; o
    // redutor zera o imposto de quem ganha até R$ 5.000.
    expect(retencaoProLabore(4200)).toEqual({
      inss: 462,
      irrf: 0,
      liquido: 3738,
    })
  })

  it('limita o INSS ao teto', () => {
    // 8.475,55 × 11% = 932,3105 → 932,31. Base do IRRF: 28.000 − 932,31 =
    // 27.067,69 → 27,5% − 908,73 = 6.534,88.
    expect(retencaoProLabore(28000)).toEqual({
      inss: 932.31,
      irrf: 6534.88,
      liquido: 20532.81,
    })
  })
})

describe('irrfPLR', () => {
  it('isenta até R$ 8.214,40 e usa a tabela exclusiva acima', () => {
    expect(irrfPLR(8214.4)).toBe(0)
    // 8.214,41 × 7,5% − 616,08 = 0,0007 → 0,00.
    expect(irrfPLR(8214.41)).toBe(0)
    // 10.000 × 15% − 1.360,25 = 139,75.
    expect(irrfPLR(10000)).toBe(139.75)
    // 20.000 × 27,5% − 3.166,80 = 2.333,20.
    expect(irrfPLR(20000)).toBe(2333.2)
  })
})

describe('liquidoAnualCLT', () => {
  it('soma 11 salários, férias + 1/3 e 13º de R$ 10.000', () => {
    // Salário: INSS no teto, 988,09 (soma das quatro faixas). Base do IRRF:
    // 10.000 − 988,09 = 9.011,91 → 27,5% − 908,73 = 1.569,55. Líquido:
    // 7.442,36; 11 meses: 81.865,96.
    // Férias: 13.333,33 brutos; INSS 988,09; base 12.345,24 → 27,5% −
    // 908,73 = 2.486,21. Líquido: 9.859,03.
    // 13º: igual ao salário, 7.442,36.
    // FGTS: 8% × (11 × 10.000 + 13.333,33 + 10.000) = 800 × 12 + 1.066,67
    // = 10.666,67.
    const clt = liquidoAnualCLT({ salario: 10000 })
    expect(clt.salarios).toMatchObject({
      inss: 988.09,
      irrf: 1569.55,
      liquido: 7442.36,
      totalLiquido: 81865.96,
    })
    expect(clt.ferias).toMatchObject({
      bruto: 13333.33,
      inss: 988.09,
      irrf: 2486.21,
      liquido: 9859.03,
    })
    expect(clt.decimoTerceiro.liquido).toBe(7442.36)
    expect(clt.fgts).toBe(10666.67)
    // 81.865,96 + 9.859,03 + 7.442,36 = 99.167,35.
    expect(clt.liquido).toBe(99167.35)
    expect(clt.comFGTS).toBe(109834.02)
  })

  it('soma benefícios e PLR líquida', () => {
    // VR 800 × 12 = 9.600; plano 500 × 12 = 6.000; PLR 10.000 − 139,75.
    const clt = liquidoAnualCLT({
      salario: 10000,
      beneficios: 800,
      planoSaude: 500,
      plr: 10000,
    })
    expect(clt.beneficios).toEqual({
      alimentacao: 9600,
      planoSaude: 6000,
      total: 15600,
    })
    expect(clt.plr.totalLiquido).toBe(9860.25)
    expect(clt.liquido).toBe(99167.35 + 15600 + 9860.25)
  })

  it('deduz os dependentes do IRRF', () => {
    // Base: 10.000 − 988,09 − 189,59 = 8.822,32 → 27,5% − 908,73 = 1.517,41.
    expect(
      liquidoAnualCLT({ salario: 10000, dependentes: 1 }).salarios.irrf,
    ).toBe(1517.41)
  })
})

describe('liquidoAnualPJ', () => {
  it('PJ de R$ 180.000 no Anexo III, com fator R de 28%', () => {
    // Pró-labore sugerido: 3.809,40; folha 45.712,80 + CPP 4.687,20 =
    // 50.400, fator R 28% → Anexo III, 1ª faixa, 6%. DAS: 10.800.
    // INSS: 3.809,40 × 11% = 419,03; IRRF zero; 12 × 3.390,37 = 40.684,44.
    // Lucro: 180.000 − 10.800 − 45.712,80 − 3.600 (contador) = 119.887,20,
    // 9.990,60 por mês, sem retenção.
    // Líquido: 40.684,44 + 119.887,20 = 160.571,64.
    const pj = liquidoAnualPJ({ faturamento: 180000 })
    expect(pj).toMatchObject({
      proLabore: 3809.4,
      usouSugerido: true,
      folhaFatorR: { proLabore: 45712.8, cpp: 4687.2, total: 50400 },
      simples: { anexo: 'III', faixa: 1, das: 10800 },
      contador: 3600,
      lucro: 119887.2,
      distribuicaoMensal: 9990.6,
      retencaoDividendos: 0,
      liquido: 160571.64,
    })
    expect(pj.fatorR).toBeCloseTo(0.28, 12)
  })

  it('PJ de R$ 180.000 com pró-labore de R$ 4.000 fica no Anexo III pela CPP', () => {
    // Sem a CPP: 48.000 ÷ 180.000 = 26,67%, Anexo V, líquido 143.220.
    // Com a CPP do DAS do Anexo III: (48.000 + 4.687,20) ÷ 180.000 =
    // 29,27%, Anexo III. INSS 440, IRRF zero: 12 × 3.560 = 42.720.
    // Lucro: 180.000 − 10.800 − 48.000 − 3.600 = 117.600.
    // Líquido: 42.720 + 117.600 = 160.320.
    const pj = liquidoAnualPJ({ faturamento: 180000, proLabore: 4000 })
    expect(pj.fatorR).toBeCloseTo(52687.2 / 180000, 12)
    expect(pj.simples.anexo).toBe('III')
    expect(pj.liquido).toBe(160320)
  })

  it('troca de anexo exatamente em 28% com a CPP na folha', () => {
    // Pró-labore de 3.000, 1ª faixa: CPP = 43,4% × 6% × R = 2,604% × R.
    // (36.000 + 2,604% × R) ÷ R = 28% → R = 36.000 ÷ 25,396% = 141.754,6...
    // Em 141.754,60 a CPP é 3.691,29 e o fator, 28,00000014%; um centavo
    // acima, 27,99999994%.
    const anexo = (f) =>
      liquidoAnualPJ({ faturamento: f, proLabore: 3000 }).simples.anexo
    expect(anexo(141754.6)).toBe('III')
    expect(anexo(141754.61)).toBe('V')
    // Sem a CPP, a troca seria em 36.000 ÷ 28% = 128.571,43.
    expect(anexo(128571.44)).toBe('III')
  })

  it('o mesmo PJ no Anexo V', () => {
    // Com o pró-labore de 4.200 da versão sem CPP, para manter a conta:
    // DAS: 180.000 × 15,5% = 27.900, 17.100 a mais que no Anexo III.
    // Lucro: 180.000 − 27.900 − 50.400 − 3.600 = 98.100.
    // Líquido: 44.856 + 98.100 = 142.956.
    const pj = liquidoAnualPJ({
      faturamento: 180000,
      proLabore: 4200,
      anexo: 'V',
    })
    expect(pj.simples).toMatchObject({ anexo: 'V', das: 27900 })
    expect(pj.liquido).toBe(142956)
  })

  it('vai ao Anexo V pelo fator R com pró-labore de um salário mínimo', () => {
    // Fator R: (12 × 1.621 + CPP 4.687,20) ÷ 180.000 = 24.139,20 ÷ 180.000
    // = 13,41%. INSS: 1.621 × 11% = 178,31.
    // Lucro: 180.000 − 27.900 − 19.452 − 3.600 = 129.048.
    // Líquido: 12 × 1.442,69 + 129.048 = 17.312,28 + 129.048 = 146.360,28.
    const pj = liquidoAnualPJ({ faturamento: 180000, proLabore: 1621 })
    expect(pj.fatorR).toBeCloseTo(24139.2 / 180000, 12)
    expect(pj.simples.anexo).toBe('V')
    expect(pj.liquido).toBe(146360.28)
  })

  it('desconta os custos pessoais e o contador informado', () => {
    // Sem contador o lucro sobe 3.600; saúde e previdência tiram 12 × 1.000.
    const pj = liquidoAnualPJ({
      faturamento: 180000,
      proLabore: 4200,
      contador: 0,
      planoSaude: 600,
      previdencia: 400,
    })
    expect(pj.liquido).toBe(160056 + 3600 - 12000)
  })

  it('retém 10% sobre o total dos dividendos acima de R$ 50 mil por mês', () => {
    // Faturamento de 1.200.000: pró-labore de 28.000 (28% do faturamento,
    // sem contar a CPP), Anexo III, 4ª
    // faixa: (1.200.000 × 16% − 35.640) ÷ 1.200.000 = 13,03%; DAS 156.360.
    // Lucro: 1.200.000 − 156.360 − 336.000 − 3.600 = 704.040; 58.670 por
    // mês, acima de 50.000: retenção de 5.867 por mês, 70.404 no ano.
    // Líquido: 12 × 20.532,81 + 704.040 − 70.404 = 880.029,72.
    const pj = liquidoAnualPJ({ faturamento: 1200000, proLabore: 28000 })
    expect(pj.simples).toMatchObject({ faixa: 4, das: 156360 })
    expect(pj.distribuicaoMensal).toBe(58670)
    expect(pj.retencaoDividendos).toBe(70404)
    expect(pj.liquido).toBe(880029.72)
  })

  it('não retém com R$ 50 mil ou menos por mês', () => {
    // 1.000.000 com pró-labore de 23.333,34: lucro 592.039,92, 49.336,66
    // por mês.
    const pj = liquidoAnualPJ({ faturamento: 1000000, proLabore: 23333.34 })
    expect(pj.distribuicaoMensal).toBe(49336.66)
    expect(pj.retencaoDividendos).toBe(0)
  })
})

describe('distribuicaoDividendos', () => {
  it('não retém com R$ 600.000,00 no ano, 12 × R$ 50.000,00', () => {
    const d = distribuicaoDividendos(600000)
    expect(d.parcelas).toEqual(Array(12).fill(50000))
    expect(d.retencao).toBe(0)
    expect(d.mesesComRetencao).toBe(0)
  })

  it('com R$ 600.000,01, retém só no mês que recebe o centavo a mais', () => {
    // Onze meses de 50.000,00 e um de 50.000,01: 10% de 50.000,01 = 5.000.
    // Dividir 600.000,01 por 12 (50.000,0008) retinha nos 12 meses: 60.000.
    const d = distribuicaoDividendos(600000.01)
    expect(d.parcelas).toEqual([...Array(11).fill(50000), 50000.01])
    expect(d.retencao).toBe(5000)
    expect(d.mesesComRetencao).toBe(1)
  })

  it('reparte os centavos que sobram, um por mês', () => {
    // 600.000,05: 7 meses de 50.000,00 e 5 de 50.000,01.
    const d = distribuicaoDividendos(600000.05)
    expect(d.parcelas.filter((p) => p === 50000.01)).toHaveLength(5)
    expect(d.retencao).toBe(25000)
    // A soma das parcelas é o lucro, ao centavo.
    const soma = d.parcelas.reduce((t, p) => t + Math.round(p * 100), 0)
    expect(soma).toBe(60000005)
  })

  it('retém nos 12 meses bem acima do limite', () => {
    // 900.000: 75.000 por mês, 7.500 de retenção por mês, 90.000 no ano.
    expect(distribuicaoDividendos(900000)).toMatchObject({
      retencao: 90000,
      mesesComRetencao: 12,
    })
  })

  it('não distribui lucro negativo', () => {
    expect(distribuicaoDividendos(-1000)).toMatchObject({
      retencao: 0,
      parcelas: Array(12).fill(0),
    })
  })

  it('apura a retenção mês a mês no líquido do PJ', () => {
    // Anexo III, sem pró-labore nem contador, 673.248,57: DAS 13,5% −
    // 17.640 = 73.248,56; lucro 600.000,01. Retenção de 5.000, não 60.000.
    const pj = liquidoAnualPJ({
      faturamento: 673248.57,
      anexo: 'III',
      proLabore: 0,
      contador: 0,
    })
    expect(pj.lucro).toBe(600000.01)
    expect(pj.retencaoDividendos).toBe(5000)
    expect(pj.liquido).toBe(595000.01)
  })
})

describe('mei', () => {
  it.each([
    ['comercio', 89.15],
    ['servicos', 93.15],
    ['ambos', 94.15],
  ])(
    'soma CBS e IBS antes de arredondar o DAS de 2027 para %s',
    (atividade, dasMensal) => {
      expect(
        mei({ ano: 2027, atividade, faturamento: 9000, mesAbertura: 12 }),
      ).toMatchObject({
        anoDas: 2027,
        inssMensal: 87.15,
        dasMensal,
        das: dasMensal,
      })
    },
  )
  it('identifica a referência do DAS estimado em 2028', () => {
    expect(mei({ ano: 2028, faturamento: 140000 })).toMatchObject({
      anoDas: 2027,
      limite: 140000,
      dasMensal: 93.15,
    })
  })

  it('cabe no limite: faturamento menos 12 DAS de serviços', () => {
    // DAS: 81,05 (5% de 1.621) + 5 de ISS = 86,05; 12 × 86,05 = 1.032,60.
    // Líquido: 60.000 − 1.032,60 = 58.967,40.
    expect(mei({ faturamento: 60000 })).toMatchObject({
      cabe: true,
      dasMensal: 86.05,
      das: 1032.6,
      liquido: 58967.4,
    })
  })

  it('cobra R$ 1 de ICMS no comércio e os dois em comércio e serviços', () => {
    expect(mei({ faturamento: 1, atividade: 'comercio' }).dasMensal).toBe(82.05)
    expect(mei({ faturamento: 1, atividade: 'ambos' }).dasMensal).toBe(87.05)
  })

  it('aceita exatamente o limite', () => {
    expect(mei({ faturamento: 81000 }).cabe).toBe(true)
  })

  it('passa do limite em até 20%', () => {
    // 90.000 − 81.000 = 9.000, 11,1% do limite.
    expect(mei({ faturamento: 90000 })).toMatchObject({
      cabe: false,
      excedente: 9000,
      excesso: 'ate20',
      liquido: null,
    })
    expect(mei({ faturamento: 97200 }).excesso).toBe('ate20')
  })

  it('passa do limite em mais de 20%', () => {
    expect(mei({ faturamento: 97200.01 }).excesso).toBe('acima20')
    expect(mei({ faturamento: 100000 }).excesso).toBe('acima20')
  })

  it('usa limite proporcional para quem abriu no ano', () => {
    // Abertura em julho: 6 meses × 6.750 = 40.500; DAS 6 × 86,05 = 516,30.
    const aberto = mei({ faturamento: 40000, mesAbertura: 7 })
    expect(aberto).toMatchObject({
      meses: 6,
      limite: 40500,
      das: 516.3,
      cabe: true,
    })
    expect(mei({ faturamento: 41000, mesAbertura: 7 }).cabe).toBe(false)
  })

  it('desconta 12 meses de custos pessoais quando o início não é informado', () => {
    expect(
      mei({ faturamento: 60000, planoSaude: 500, previdencia: 0 })
        .custosPessoais,
    ).toBe(6000)
  })

  it('proporcionaliza custos pessoais ao mês de início, separado da abertura', () => {
    expect(
      mei({
        faturamento: 40000,
        mesAbertura: 7,
        mesInicioCustos: 7,
        planoSaude: 500,
      }),
    ).toMatchObject({ meses: 6, custosPessoais: 3000, das: 516.3 })
    expect(
      mei({
        faturamento: 40000,
        mesAbertura: 7,
        planoSaude: 500,
      }).custosPessoais,
    ).toBe(6000)
    expect(
      mei({
        faturamento: 40000,
        mesAbertura: 7,
        mesInicioCustos: 1,
        planoSaude: 500,
      }).custosPessoais,
    ).toBe(6000)
  })

  it('sem plano nem previdência, custos pessoais ficam zerados', () => {
    expect(
      mei({ faturamento: 40000, mesAbertura: 7, mesInicioCustos: 7 })
        .custosPessoais,
    ).toBe(0)
  })

  it('proporcionaliza custos do PJ ao mês de início', () => {
    const anoTodo = liquidoAnualPJ({
      faturamento: 120000,
      planoSaude: 500,
      previdencia: 100,
    })
    const desdeJulho = liquidoAnualPJ({
      faturamento: 120000,
      planoSaude: 500,
      previdencia: 100,
      mesInicioCustos: 7,
    })
    expect(anoTodo.custosPessoais).toMatchObject({
      planoSaude: 6000,
      previdencia: 1200,
      total: 7200,
      meses: 12,
    })
    expect(desdeJulho.custosPessoais).toMatchObject({
      planoSaude: 3000,
      previdencia: 600,
      total: 3600,
      meses: 6,
    })
    expect(desdeJulho.liquido - anoTodo.liquido).toBe(3600)
  })

  it('aplica o limite do ano escolhido pela LC 238/2026 sem alterar MEI global', () => {
    expect(mei({ faturamento: 90000, ano: 2026 })).toMatchObject({
      ano: 2026,
      limite: 81000,
      cabe: false,
      excedente: 9000,
      excesso: 'ate20',
    })
    expect(mei({ faturamento: 90000, ano: 2027 })).toMatchObject({
      ano: 2027,
      limite: 110000,
      cabe: true,
      excedente: 0,
      excesso: null,
    })
    expect(mei({ faturamento: 110000, ano: 2027 })).toMatchObject({
      ano: 2027,
      limite: 110000,
      cabe: true,
      excedente: 0,
    })
    expect(
      mei({ faturamento: 9166.67, mesAbertura: 12, ano: 2027 }),
    ).toMatchObject({
      ano: 2027,
      meses: 1,
      limite: 9166.67,
      cabe: true,
      excedente: 0,
    })
    expect(
      mei({ faturamento: 9166.68, mesAbertura: 12, ano: 2027 }),
    ).toMatchObject({
      ano: 2027,
      meses: 1,
      limite: 9166.67,
      cabe: false,
      excedente: 0.01,
      excesso: 'ate20',
    })
    expect(MEI.ano).toBe(2026)
    expect(MEI.limiteAnual).toBe(81000)
    expect(MEI.limiteMensal).toBe(6750)
  })
})

describe('faturamentoEquilibrio', () => {
  it('iguala o CLT de R$ 10.000 com FGTS', () => {
    // Alvo: 109.834,02. Em 124.370,62: DAS 6% = 7.462,24; CPP 43,4% =
    // 3.238,61; pró-labore (34.823,77 − 3.238,61) ÷ 12 = 2.632,10, INSS
    // 289,53, IRRF zero (base abaixo da isenção). Lucro: 124.370,62 −
    // 7.462,24 − 31.585,20 − 3.600 = 81.723,18. Líquido: 12 × 2.342,57 +
    // 81.723,18 = 109.834,02.
    const alvo = liquidoAnualCLT({ salario: 10000 }).comFGTS
    const equilibrio = faturamentoEquilibrio(alvo)
    expect(equilibrio).toBe(124370.62)
    expect(liquidoAnualPJ({ faturamento: equilibrio }).liquido).toBe(alvo)
    expect(
      liquidoAnualPJ({ faturamento: equilibrio - 0.01 }).liquido,
    ).toBeLessThan(alvo)
  })

  it('é o menor faturamento que alcança o alvo, mesmo com pró-labore fixo', () => {
    // Com pró-labore fixo de 5.000, o fator R (com a CPP) cai abaixo de 28%
    // a partir de 241.744,58 e o líquido despenca no Anexo V.
    const opcoes = { proLabore: 5000 }
    const alvo = 180000
    const equilibrio = faturamentoEquilibrio(alvo, opcoes)
    const liquido = (f) => liquidoAnualPJ({ ...opcoes, faturamento: f }).liquido
    expect(liquido(equilibrio)).toBeGreaterThanOrEqual(alvo)
    expect(liquido(equilibrio - 0.01)).toBeLessThan(alvo)
    for (let f = 1000; f < equilibrio; f += 1000) {
      expect(liquido(f)).toBeLessThan(alvo)
    }
  })

  it('acha o primeiro equilíbrio com Anexo III fixo e retenção', () => {
    // Pró-labore de 5.000 e contador de 300. A grade de R$ 1.000 pulava
    // 747.511,90 e devolvia 826.870,33: entre os dois, a retenção dos
    // dividendos derruba o líquido abaixo do alvo.
    const opcoes = { anexo: 'III', proLabore: 5000, contador: 300 }
    const liquido = (f) => liquidoAnualPJ({ ...opcoes, faturamento: f }).liquido
    const equilibrio = faturamentoEquilibrio(653350, opcoes)
    expect(equilibrio).toBe(747511.9)
    expect(liquido(equilibrio)).toBe(653350)
    expect(liquido(equilibrio - 0.01)).toBeLessThan(653350)
  })

  it('acha o primeiro equilíbrio antes da troca de anexo', () => {
    // Pró-labore de 5.000: no Anexo III até 241.744,57. A grade devolvia
    // 237.889,76, mas 214.200 já alcança o alvo.
    const opcoes = { proLabore: 5000 }
    const liquido = (f) => liquidoAnualPJ({ ...opcoes, faturamento: f }).liquido
    const equilibrio = faturamentoEquilibrio(189369.6, opcoes)
    expect(equilibrio).toBe(214200)
    expect(liquido(214200)).toBe(189369.6)
    expect(liquido(214199.99)).toBeLessThan(189369.6)
  })

  it('separa o domínio nos degraus de faixa, anexo e dividendos', () => {
    const degraus = degrausEquilibrio({ proLabore: 5000 })
    // Início das faixas 2 a 6 e o ISS fixo em 5% na 5ª faixa.
    for (const ponto of [18000001, 36000001, 72000001, 180000001, 360000001]) {
      expect(degraus).toContain(ponto)
    }
    // Fator R cruza 28% em 241.744,58.
    expect(degraus).toContain(24174458)
    const anexo = (c) =>
      liquidoAnualPJ({ proLabore: 5000, faturamento: c / 100 }).simples.anexo
    expect(anexo(24174457)).toBe('III')
    expect(anexo(24174458)).toBe('V')
    // Doze degraus seguidos, um por mês que passa de R$ 50.000,00.
    const meses = (c) =>
      liquidoAnualPJ({ proLabore: 5000, faturamento: c / 100 }).mesesComRetencao
    const comRetencao = degraus.filter(
      (c, i) => i > 0 && meses(c) !== meses(degraus[i - 1]),
    )
    expect(comRetencao.length).toBeGreaterThanOrEqual(12)
  })

  it('bate com uma busca exaustiva em grade fina', () => {
    // Para cada cenário, o líquido em passos de R$ 100 até R$ 1,5 milhão.
    // Os alvos são valores da grade e o líquido logo antes de cada degrau,
    // o caso em que só uma janela estreita alcança. A resposta alcança o
    // alvo, não passa do primeiro ponto da grade que alcança e, com
    // pró-labore fixo, um centavo antes não alcança.
    const cenarios = [
      { anexo: 'III', proLabore: 5000, contador: 300 },
      { proLabore: 5000 },
      { proLabore: 12000, contador: 800 },
      { anexo: 'V', proLabore: 20000 },
    ]
    const passo = 10000
    const fim = 150000000
    for (const opcoes of cenarios) {
      const liquido = (c) =>
        liquidoAnualPJ({ ...opcoes, faturamento: c / 100 }).liquido
      const grade = []
      for (let c = passo; c <= fim; c += passo) grade.push([c, liquido(c)])
      const alvos = grade
        .filter((_, i) => i % 701 === 350)
        .map(([, l]) => l)
        .concat(
          degrausEquilibrio(opcoes)
            .filter((c) => c > 1 && c <= fim)
            .map((c) => liquido(c - 1)),
        )
        .filter((alvo) => alvo > 0)
      for (const alvo of alvos) {
        const equilibrio = faturamentoEquilibrio(alvo, opcoes)
        const c = Math.round(equilibrio * 100)
        const naGrade = grade.find(([, l]) => l >= alvo)
        expect(liquido(c)).toBeGreaterThanOrEqual(alvo)
        expect(liquido(c - 1)).toBeLessThan(alvo)
        if (naGrade) expect(c).toBeLessThanOrEqual(naGrade[0])
      }
    }
  })

  it('com o pró-labore sugerido, não passa do primeiro ponto da grade', () => {
    const liquido = (c) => liquidoAnualPJ({ faturamento: c / 100 }).liquido
    const passo = 50000
    const grade = []
    for (let c = passo; c <= 150000000; c += passo) {
      grade.push([c, liquido(c)])
    }
    for (const alvo of [50000, 109834.02, 250000, 480000, 700000]) {
      const c = Math.round(faturamentoEquilibrio(alvo) * 100)
      expect(liquido(c)).toBeGreaterThanOrEqual(alvo)
      expect(c).toBeLessThanOrEqual(grade.find(([, l]) => l >= alvo)[0])
    }
  })

  it('devolve null quando nem o teto do Simples alcança', () => {
    expect(faturamentoEquilibrio(10000000)).toBeNull()
  })
})

describe('compararCLTePJ', () => {
  it('CLT de R$ 10.000 contra PJ de R$ 180.000', () => {
    // PJ: 160.571,64; CLT com FGTS: 109.834,02. Diferença: 50.737,62 no
    // ano, 4.228,14 por mês (4.228,135 arredondado).
    const r = compararCLTePJ({
      clt: { salario: 10000 },
      pj: { faturamento: 180000 },
    })
    expect(r).toMatchObject({
      totalCLT: 109834.02,
      diferenca: 50737.62,
      diferencaMensal: 4228.14,
      melhor: 'pj',
      equilibrio: 124370.62,
    })
    expect(r.mei.cabe).toBe(false)
  })

  it('tira o FGTS da comparação quando pedido', () => {
    const r = compararCLTePJ({
      clt: { salario: 10000 },
      pj: { faturamento: 100000 },
      incluirFGTS: false,
    })
    expect(r.totalCLT).toBe(99167.35)
  })

  it('aponta o CLT quando o PJ fatura pouco', () => {
    const r = compararCLTePJ({
      clt: { salario: 10000 },
      pj: { faturamento: 100000 },
    })
    expect(r.melhor).toBe('clt')
    expect(r.diferenca).toBeLessThan(0)
  })

  it('usa os dependentes do CLT no IRRF do pró-labore', () => {
    const sem = compararCLTePJ({
      clt: { salario: 10000 },
      pj: { faturamento: 600000 },
    })
    const com = compararCLTePJ({
      clt: { salario: 10000, dependentes: 2 },
      pj: { faturamento: 600000 },
    })
    expect(com.pj.proLaboreAno.irrf).toBeLessThan(sem.pj.proLaboreAno.irrf)
  })
})
