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
  fatorR,
  anexoPeloFatorR,
  proLaboreSugerido,
  irrfPLR,
  liquidoAnualCLT,
  retencaoProLabore,
  liquidoAnualPJ,
  mei,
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

  it('sugere 28% do faturamento por mês, arredondado para cima', () => {
    // 180.000 × 28% ÷ 12 = 4.200,00.
    expect(proLaboreSugerido(180000)).toBe(4200)
    // 1.000.000 × 28% ÷ 12 = 23.333,333... → 23.333,34.
    expect(proLaboreSugerido(1000000)).toBe(23333.34)
  })

  it('nunca sugere menos que o salário mínimo', () => {
    // 50.000 × 28% ÷ 12 = 1.166,67, abaixo de R$ 1.621,00.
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
    // Pró-labore sugerido: 4.200; fator R 28% → Anexo III, 1ª faixa, 6%.
    // DAS: 10.800. INSS: 12 × 462 = 5.544; IRRF zero.
    // Lucro: 180.000 − 10.800 − 50.400 − 3.600 (contador) = 115.200,
    // 9.600 por mês, sem retenção.
    // Líquido: 12 × 3.738 + 115.200 = 160.056.
    const pj = liquidoAnualPJ({ faturamento: 180000 })
    expect(pj).toMatchObject({
      proLabore: 4200,
      usouSugerido: true,
      simples: { anexo: 'III', faixa: 1, das: 10800 },
      contador: 3600,
      lucro: 115200,
      distribuicaoMensal: 9600,
      retencaoDividendos: 0,
      liquido: 160056,
    })
  })

  it('o mesmo PJ no Anexo V', () => {
    // DAS: 180.000 × 15,5% = 27.900, 17.100 a mais que no Anexo III.
    // Lucro: 180.000 − 27.900 − 50.400 − 3.600 = 98.100.
    // Líquido: 44.856 + 98.100 = 142.956.
    const pj = liquidoAnualPJ({ faturamento: 180000, anexo: 'V' })
    expect(pj.simples).toMatchObject({ anexo: 'V', das: 27900 })
    expect(pj.liquido).toBe(142956)
  })

  it('vai ao Anexo V pelo fator R com pró-labore de um salário mínimo', () => {
    // Fator R: 12 × 1.621 ÷ 180.000 = 19.452 ÷ 180.000 = 10,81%. INSS: 1.621 × 11% = 178,31.
    // Lucro: 180.000 − 27.900 − 19.452 − 3.600 = 129.048.
    // Líquido: 12 × 1.442,69 + 129.048 = 17.312,28 + 129.048 = 146.360,28.
    const pj = liquidoAnualPJ({ faturamento: 180000, proLabore: 1621 })
    expect(pj.fatorR).toBeCloseTo(19452 / 180000, 12)
    expect(pj.simples.anexo).toBe('V')
    expect(pj.liquido).toBe(146360.28)
  })

  it('desconta os custos pessoais e o contador informado', () => {
    // Sem contador o lucro sobe 3.600; saúde e previdência tiram 12 × 1.000.
    const pj = liquidoAnualPJ({
      faturamento: 180000,
      contador: 0,
      planoSaude: 600,
      previdencia: 400,
    })
    expect(pj.liquido).toBe(160056 + 3600 - 12000)
  })

  it('retém 10% sobre o total dos dividendos acima de R$ 50 mil por mês', () => {
    // Faturamento de 1.200.000: pró-labore sugerido 28.000, Anexo III, 4ª
    // faixa: (1.200.000 × 16% − 35.640) ÷ 1.200.000 = 13,03%; DAS 156.360.
    // Lucro: 1.200.000 − 156.360 − 336.000 − 3.600 = 704.040; 58.670 por
    // mês, acima de 50.000: retenção de 5.867 por mês, 70.404 no ano.
    // Líquido: 12 × 20.532,81 + 704.040 − 70.404 = 880.029,72.
    const pj = liquidoAnualPJ({ faturamento: 1200000 })
    expect(pj.simples).toMatchObject({ faixa: 4, das: 156360 })
    expect(pj.distribuicaoMensal).toBe(58670)
    expect(pj.retencaoDividendos).toBe(70404)
    expect(pj.liquido).toBe(880029.72)
  })

  it('não retém com R$ 50 mil ou menos por mês', () => {
    // 1.000.000: lucro 592.039,92, 49.336,66 por mês.
    const pj = liquidoAnualPJ({ faturamento: 1000000 })
    expect(pj.distribuicaoMensal).toBe(49336.66)
    expect(pj.retencaoDividendos).toBe(0)
  })
})

describe('mei', () => {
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
})

describe('faturamentoEquilibrio', () => {
  it('iguala o CLT de R$ 10.000 com FGTS', () => {
    // Alvo: 109.834,02. Em 124.762,40: pró-labore 2.911,13 (28% ÷ 12,
    // arredondado para cima), INSS 320,22, IRRF zero (base abaixo da
    // isenção). DAS 6%: 7.485,74. Lucro: 124.762,40 − 7.485,74 − 34.933,56
    // − 3.600 = 78.743,10. Líquido: 12 × 2.590,91 + 78.743,10 = 109.834,02.
    const alvo = liquidoAnualCLT({ salario: 10000 }).comFGTS
    const equilibrio = faturamentoEquilibrio(alvo)
    expect(equilibrio).toBe(124762.4)
    expect(liquidoAnualPJ({ faturamento: equilibrio }).liquido).toBe(alvo)
    expect(
      liquidoAnualPJ({ faturamento: equilibrio - 0.01 }).liquido,
    ).toBeLessThan(alvo)
  })

  it('é o menor faturamento que alcança o alvo, mesmo com pró-labore fixo', () => {
    // Com pró-labore fixo de 5.000, o fator R cai abaixo de 28% a partir de
    // 214.285,72 e o líquido despenca no Anexo V.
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

  it('devolve null quando nem o teto do Simples alcança', () => {
    expect(faturamentoEquilibrio(10000000)).toBeNull()
  })
})

describe('compararCLTePJ', () => {
  it('CLT de R$ 10.000 contra PJ de R$ 180.000', () => {
    // PJ: 160.056; CLT com FGTS: 109.834,02. Diferença: 50.221,98 no ano,
    // 4.185,17 por mês (4.185,165 arredondado).
    const r = compararCLTePJ({
      clt: { salario: 10000 },
      pj: { faturamento: 180000 },
    })
    expect(r).toMatchObject({
      totalCLT: 109834.02,
      diferenca: 50221.98,
      diferencaMensal: 4185.17,
      melhor: 'pj',
      equilibrio: 124762.4,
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
