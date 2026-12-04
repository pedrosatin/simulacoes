const {
  TABELA_IRPF_ANUAL,
  REDUTOR_IRPF_ANUAL,
  DEDUCOES_IRPF,
  impostoAnual,
  redutorAnual,
  modeloSimplificado,
  modeloCompleto,
  compararModelos,
} = require('./irpf.js')

// Os casos abaixo foram calculados à mão com as tabelas do ano-calendário
// 2026 (https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026)
// e o art. 11-A da Lei 9.250/1995, incluído pela Lei 15.270/2025. A conta de
// cada um está no comentário. A Receita publicou exemplos só do redutor
// mensal; não há exemplo oficial do redutor anual para reproduzir.

describe('tabelas do ano-calendário 2026', () => {
  it('reproduz a tabela progressiva anual publicada pela Receita', () => {
    expect(TABELA_IRPF_ANUAL.anoCalendario).toBe(2026)
    expect(TABELA_IRPF_ANUAL.exercicio).toBe(2027)
    expect(TABELA_IRPF_ANUAL.faixas).toEqual([
      { ate: 29145.6, aliquota: 0, deducao: 0 },
      { ate: 33919.8, aliquota: 0.075, deducao: 2185.92 },
      { ate: 45012.6, aliquota: 0.15, deducao: 4729.91 },
      { ate: 55976.16, aliquota: 0.225, deducao: 8105.85 },
      { ate: Infinity, aliquota: 0.275, deducao: 10904.66 },
    ])
  })

  it('reproduz a tabela de redução anual e os limites de dedução', () => {
    expect(REDUTOR_IRPF_ANUAL).toEqual({
      isencaoAte: 60000,
      reducaoMaxima: 2694.15,
      limiteSuperior: 88200,
      parcelaFixa: 8429.73,
      coeficiente: 0.095575,
    })
    expect(DEDUCOES_IRPF).toEqual({
      dependente: 2275.08,
      instrucaoPorPessoa: 3561.5,
      simplificadoPercentual: 0.2,
      simplificadoLimite: 17640,
      pgblPercentual: 0.12,
    })
  })

  // A redução máxima é o imposto de quem ganha R$ 60.000,00 e usa o desconto
  // simplificado: base 60.000 − 12.000 = 48.000; 48.000 × 22,5% − 8.105,85.
  it('a redução máxima zera o imposto de R$ 60.000,00 na simplificada', () => {
    expect(impostoAnual(48000)).toBe(REDUTOR_IRPF_ANUAL.reducaoMaxima)
  })
})

describe('impostoAnual', () => {
  it.each([
    // Faixa isenta, inclusive o limite.
    [0, 0],
    [29145.6, 0],
    // 30.000 × 7,5% − 2.185,92 = 2.250 − 2.185,92
    [30000, 64.08],
    // 40.000 × 15% − 4.729,91 = 6.000 − 4.729,91
    [40000, 1270.09],
    // 50.000 × 22,5% − 8.105,85 = 11.250 − 8.105,85
    [50000, 3144.15],
    // 100.000 × 27,5% − 10.904,66 = 27.500 − 10.904,66
    [100000, 16595.34],
  ])('base de %p paga %p', (base, imposto) => {
    expect(impostoAnual(base)).toBe(imposto)
  })

  it.each([
    // 33.919,80 × 7,5% − 2.185,92 = 358,065
    [33919.8, 0.075, 358.07],
    // 33.919,81 × 15% − 4.729,91 = 358,0615
    [33919.81, 0.15, 358.06],
    // 45.012,60 × 15% − 4.729,91 = 2.021,98
    [45012.6, 0.15, 2021.98],
    // 45.012,61 × 22,5% − 8.105,85 = 2.021,98725
    [45012.61, 0.225, 2021.99],
    // 55.976,16 × 22,5% − 8.105,85 = 4.488,786
    [55976.16, 0.225, 4488.79],
    // 55.976,17 × 27,5% − 10.904,66 = 4.488,78675
    [55976.17, 0.275, 4488.79],
  ])('na fronteira, base de %p usa %p e paga %p', (base, aliquota, imposto) => {
    expect(modeloCompleto({ rendimentos: base })).toMatchObject({
      aliquota,
      impostoTabela: imposto,
    })
  })

  it.each([
    // 30.001 × 7,5% − 2.185,92 = 64,155
    [30001, 64.16],
    // 40.000,10 × 15% − 4.729,91 = 1.270,105
    [40000.1, 1270.11],
  ])(
    'meio centavo arredonda para cima: base de %p paga %p',
    (base, imposto) => {
      expect(impostoAnual(base)).toBe(imposto)
    },
  )

  it('não fica negativo logo acima do limite de isenção', () => {
    // 29.145,61 × 7,5% − 2.185,92 = 2.185,92075 − 2.185,92 → R$ 0,00
    expect(impostoAnual(29145.61)).toBe(0)
  })

  it('trata base negativa ou inválida como zero', () => {
    expect(impostoAnual(-1000)).toBe(0)
    expect(impostoAnual(NaN)).toBe(0)
  })
})

describe('redutorAnual', () => {
  it('até R$ 60.000,00 reduz até R$ 2.694,15, limitado ao imposto', () => {
    expect(redutorAnual(50000, 1270.09)).toBe(1270.09)
    expect(redutorAnual(60000, 2694.15)).toBe(2694.15)
    // Imposto maior que a redução máxima: a redução para em R$ 2.694,15.
    expect(redutorAnual(60000, 4044.15)).toBe(2694.15)
  })

  it('entre R$ 60.000,01 e R$ 88.200,00 cai em linha reta', () => {
    // 8.429,73 − 0,095575 × 72.000 = 8.429,73 − 6.881,40
    expect(redutorAnual(72000, 10000)).toBe(1548.33)
    // 8.429,73 − 0,095575 × 80.000 = 8.429,73 − 7.646,00
    expect(redutorAnual(80000, 10000)).toBe(783.73)
    // 8.429,73 − 0,095575 × 60.000,01 = 8.429,73 − 5.734,50096
    expect(redutorAnual(60000.01, 10000)).toBe(2695.23)
  })

  it('arredonda o meio centavo para cima', () => {
    // 8.429,73 − 0,095575 × 65.000 = 8.429,73 − 6.212,375 = 2.217,355
    expect(redutorAnual(65000, 10000)).toBe(2217.36)
  })

  it('acerta o centavo em todos os múltiplos de R$ 200,00 da faixa', () => {
    // Conta em inteiros, em milionésimos de real: coeficiente 0,095575.
    for (let renda = 60200; renda <= 88000; renda += 200) {
      const milionesimos = 8429730000 - 95575 * renda
      expect(redutorAnual(renda, 10000)).toBe(
        Math.round(milionesimos / 10000) / 100,
      )
    }
  })

  it('zera a partir de R$ 88.200,00, onde a fórmula daria R$ 0,015', () => {
    expect(redutorAnual(88200, 10000)).toBe(0)
    // 8.429,73 − 0,095575 × 88.199 = 0,110575
    expect(redutorAnual(88199, 10000)).toBe(0.11)
    expect(redutorAnual(200000, 40000)).toBe(0)
  })

  it('nunca passa do imposto calculado (§ 1º)', () => {
    expect(redutorAnual(72000, 500)).toBe(500)
    expect(redutorAnual(30000, 0)).toBe(0)
  })
})

describe('modeloSimplificado', () => {
  it('desconta 20% dos rendimentos abaixo do limite', () => {
    // 50.000 × 20% = 10.000; base 40.000
    expect(modeloSimplificado({ rendimentos: 50000 })).toMatchObject({
      desconto: 10000,
      base: 40000,
      descontoNoLimite: false,
    })
  })

  it('para no limite de R$ 17.640,00, alcançado em R$ 88.200,00', () => {
    // 88.200 × 20% = 17.640, exatamente o limite.
    expect(modeloSimplificado({ rendimentos: 88200 })).toMatchObject({
      desconto: 17640,
      base: 70560,
      descontoNoLimite: true,
    })
    // 100.000 × 20% = 20.000, acima do limite: vale 17.640.
    // Base 82.360; 82.360 × 27,5% − 10.904,66 = 22.649 − 10.904,66
    expect(modeloSimplificado({ rendimentos: 100000 })).toMatchObject({
      desconto: 17640,
      base: 82360,
      impostoTabela: 11744.34,
      redutor: 0,
      impostoDevido: 11744.34,
    })
  })
})

describe('modeloCompleto', () => {
  it('soma as deduções sem limite e a dos dependentes', () => {
    // 12.000 + 2 × 2.275,08 + 30.000 + 6.000 = 52.550,16
    const completo = modeloCompleto({
      rendimentos: 200000,
      previdencia: 12000,
      dependentes: 2,
      medicas: 30000,
      pensao: 6000,
    })
    expect(completo.itens).toEqual({
      previdencia: 12000,
      dependentes: 4550.16,
      medicas: 30000,
      instrucao: 0,
      pensao: 6000,
      pgbl: 0,
    })
    expect(completo.deducoes).toBe(52550.16)
    expect(completo.base).toBe(147449.84)
  })

  it('limita a instrução a R$ 3.561,50 por pessoa', () => {
    // Titular 5.000 → 3.561,50; dependente 2.000 → 2.000. Total 5.561,50.
    const completo = modeloCompleto({
      rendimentos: 80000,
      instrucao: [5000, 2000],
    })
    expect(completo.instrucaoInformada).toBe(7000)
    expect(completo.itens.instrucao).toBe(5561.5)
  })

  it('limita o PGBL a 12% dos rendimentos de quem contribui ao INSS', () => {
    // 100.000 × 12% = 12.000; informado 15.000 → 12.000.
    const comInss = modeloCompleto({
      rendimentos: 100000,
      previdencia: 10000,
      pgbl: 15000,
    })
    expect(comInss.pgblLimite).toBe(12000)
    expect(comInss.itens.pgbl).toBe(12000)
    expect(comInss.pgblSemPrevidencia).toBe(false)

    // Abaixo do limite, entra inteiro.
    expect(
      modeloCompleto({ rendimentos: 100000, previdencia: 10000, pgbl: 5000 })
        .itens.pgbl,
    ).toBe(5000)
  })

  it('não deduz PGBL de quem não contribui à previdência oficial', () => {
    const semInss = modeloCompleto({ rendimentos: 100000, pgbl: 5000 })
    expect(semInss.itens.pgbl).toBe(0)
    expect(semInss.pgblSemPrevidencia).toBe(true)
  })

  it('deduz o PGBL de aposentado ou pensionista sem contribuição', () => {
    // Lei 9.532/1997, art. 11, § 5º. 80.000 × 12% = 9.600.
    const completo = modeloCompleto({
      rendimentos: 80000,
      previdencia: 0,
      pgbl: 9600,
      aposentado: true,
    })
    expect(completo.itens.pgbl).toBe(9600)
    expect(completo.deducoes).toBe(9600)
    expect(completo.pgblSemPrevidencia).toBe(false)
    // O limite de 12% continua valendo.
    expect(
      modeloCompleto({ rendimentos: 80000, pgbl: 20000, aposentado: true })
        .itens.pgbl,
    ).toBe(9600)
  })

  it('não deixa a base negativa quando as deduções passam dos rendimentos', () => {
    const completo = modeloCompleto({ rendimentos: 30000, medicas: 50000 })
    expect(completo.base).toBe(0)
    expect(completo.impostoDevido).toBe(0)
  })

  it('ignora dependentes fracionários ou negativos e valores negativos', () => {
    const completo = modeloCompleto({
      rendimentos: 50000,
      dependentes: -2,
      medicas: -100,
      instrucao: [-50],
    })
    expect(completo.deducoes).toBe(0)
    expect(
      modeloCompleto({ rendimentos: 50000, dependentes: 1.5 }).deducoes,
    ).toBe(0)
  })
})

describe('compararModelos', () => {
  it('renda isenta pelo redutor: R$ 50.000,00 não paga imposto', () => {
    // Simplificada: base 50.000 − 10.000 = 40.000; tabela 1.270,09; redutor
    // 1.270,09 (rendimentos até 60.000). Completa (INSS 5.000): base 45.000;
    // tabela 45.000 × 15% − 4.729,91 = 2.020,09; redutor 2.020,09.
    // Devido zero nos dois; IRRF de 1.200 volta inteiro.
    const c = compararModelos({
      rendimentos: 50000,
      previdencia: 5000,
      irrf: 1200,
    })
    expect(c.simplificada).toMatchObject({
      impostoTabela: 1270.09,
      redutor: 1270.09,
      impostoDevido: 0,
    })
    expect(c.completa).toMatchObject({
      base: 45000,
      impostoTabela: 2020.09,
      redutor: 2020.09,
      impostoDevido: 0,
    })
    expect(c.empate).toBe(true)
    expect(c.recomendado).toBe('simplificada')
    expect(c.saldo).toBe(1200)
  })

  it('R$ 60.000,00: a redução máxima zera a simplificada; a completa sem deduções paga', () => {
    // Simplificada: base 48.000; tabela 2.694,15; redutor 2.694,15; devido 0.
    // Completa (INSS 6.000): base 54.000; tabela 54.000 × 22,5% − 8.105,85 =
    // 4.044,15; redutor limitado a 2.694,15; devido 1.350,00.
    const c = compararModelos({ rendimentos: 60000, previdencia: 6000 })
    expect(c.simplificada.impostoDevido).toBe(0)
    expect(c.completa).toMatchObject({
      impostoTabela: 4044.15,
      redutor: 2694.15,
      impostoDevido: 1350,
    })
    expect(c.recomendado).toBe('simplificada')
    expect(c.economia).toBe(1350)
  })

  it('faixa de redução parcial: R$ 72.000,00, simplificada vence', () => {
    // Redutor: 8.429,73 − 0,095575 × 72.000 = 1.548,33 nos dois modelos.
    // Simplificada: base 72.000 − 14.400 = 57.600; tabela 57.600 × 27,5% −
    // 10.904,66 = 4.935,34; devido 4.935,34 − 1.548,33 = 3.387,01.
    // Completa (INSS 7.000): base 65.000; tabela 17.875 − 10.904,66 =
    // 6.970,34; devido 6.970,34 − 1.548,33 = 5.422,01.
    // IRRF 4.000 → restituição de 4.000 − 3.387,01 = 612,99.
    const c = compararModelos({
      rendimentos: 72000,
      previdencia: 7000,
      irrf: 4000,
    })
    expect(c.simplificada).toMatchObject({
      base: 57600,
      impostoTabela: 4935.34,
      redutor: 1548.33,
      impostoDevido: 3387.01,
    })
    expect(c.completa).toMatchObject({
      base: 65000,
      impostoTabela: 6970.34,
      redutor: 1548.33,
      impostoDevido: 5422.01,
    })
    expect(c.recomendado).toBe('simplificada')
    expect(c.economia).toBe(2035)
    expect(c.saldo).toBe(612.99)
  })

  it('renda alta: R$ 200.000,00 sem redutor, simplificada vence por pouco', () => {
    // Simplificada: desconto no limite de 17.640; base 182.360; tabela
    // 182.360 × 27,5% − 10.904,66 = 50.149 − 10.904,66 = 39.244,34.
    // Completa: INSS 12.000 + 2 dependentes (4.550,16) = 16.550,16; base
    // 183.449,84; tabela 50.448,706 → 50.448,71 − 10.904,66 = 39.544,05.
    const c = compararModelos({
      rendimentos: 200000,
      previdencia: 12000,
      dependentes: 2,
      irrf: 38000,
    })
    expect(c.simplificada).toMatchObject({
      desconto: 17640,
      impostoDevido: 39244.34,
      redutor: 0,
    })
    expect(c.completa).toMatchObject({
      deducoes: 16550.16,
      impostoDevido: 39544.05,
    })
    expect(c.recomendado).toBe('simplificada')
    expect(c.economia).toBe(299.71)
    // IRRF 38.000 < 39.244,34: a pagar 1.244,34.
    expect(c.saldo).toBe(-1244.34)
  })

  it('despesas médicas altas: a completa vence', () => {
    // O caso anterior com R$ 30.000,00 de despesas médicas: deduções
    // 46.550,16; base 153.449,84; tabela 42.198,706 → 42.198,71 − 10.904,66
    // = 31.294,05. A simplificada segue em 39.244,34.
    // IRRF 38.000 → restituição de 38.000 − 31.294,05 = 6.705,95.
    const c = compararModelos({
      rendimentos: 200000,
      previdencia: 12000,
      dependentes: 2,
      medicas: 30000,
      irrf: 38000,
    })
    expect(c.completa).toMatchObject({
      deducoes: 46550.16,
      base: 153449.84,
      impostoDevido: 31294.05,
    })
    expect(c.recomendado).toBe('completa')
    expect(c.empate).toBe(false)
    expect(c.economia).toBe(7950.29)
    expect(c.saldo).toBe(6705.95)
  })

  it('completa vence na faixa do redutor, com instrução e PGBL limitados', () => {
    // Rendimentos 80.000; redutor 8.429,73 − 7.646 = 783,73.
    // Completa: INSS 8.000 + 1 dependente 2.275,08 + médicas 12.000 +
    // instrução (5.000 → 3.561,50) + 2.000 + PGBL (12.000 → 12% de 80.000 =
    // 9.600) = 37.436,58. Base 42.563,42; tabela 42.563,42 × 15% − 4.729,91 =
    // 6.384,513 → 6.384,51 − 4.729,91 = 1.654,60; devido 1.654,60 − 783,73 =
    // 870,87.
    // Simplificada: desconto 16.000; base 64.000; tabela 17.600 − 10.904,66 =
    // 6.695,34; devido 6.695,34 − 783,73 = 5.911,61.
    const c = compararModelos({
      rendimentos: 80000,
      previdencia: 8000,
      dependentes: 1,
      medicas: 12000,
      instrucao: [5000, 2000],
      pgbl: 12000,
      irrf: 500,
    })
    expect(c.completa.itens).toEqual({
      previdencia: 8000,
      dependentes: 2275.08,
      medicas: 12000,
      instrucao: 5561.5,
      pensao: 0,
      pgbl: 9600,
    })
    expect(c.completa).toMatchObject({
      deducoes: 37436.58,
      base: 42563.42,
      impostoTabela: 1654.6,
      redutor: 783.73,
      impostoDevido: 870.87,
    })
    expect(c.simplificada.impostoDevido).toBe(5911.61)
    expect(c.recomendado).toBe('completa')
    // IRRF 500 < 870,87: a pagar 370,87.
    expect(c.saldo).toBe(-370.87)
    expect(c.simplificada.saldo).toBe(-5411.61)
  })

  it('IRRF igual ao devido: nada a pagar nem a restituir', () => {
    const c = compararModelos({ rendimentos: 100000, irrf: 11744.34 })
    expect(c.recomendado).toBe('simplificada')
    expect(c.saldo).toBe(0)
  })
})
