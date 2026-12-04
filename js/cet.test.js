const {
  IOF_PESSOA_FISICA,
  diasDaParcela,
  fracoesDeAmortizacao,
  fatorIOF,
  calcularIOF,
  simularEmprestimo,
  compararPropostas,
} = require('./cet.js')

const SEM_IOF = { iof: 0 }

describe('IOF de pessoa física', () => {
  it('usa 0,38% de adicional e 0,0082% ao dia', () => {
    expect(IOF_PESSOA_FISICA).toEqual({ adicional: 0.0038, diaria: 0.000082 })
  })

  it('conta 365/12 dias por mês, e a 12ª parcela cai no dia 365', () => {
    expect([1, 2, 6, 12, 13].map(diasDaParcela)).toEqual([
      30, 61, 183, 365, 395,
    ])
  })

  it('divide o principal pelas amortizações da Price', () => {
    // 10% em 2 parcelas: prestação 576,19 sobre 1.000, amortiza 476,19.
    const [primeira, segunda] = fracoesDeAmortizacao(0.1, 2)
    expect(primeira).toBeCloseTo(0.47619, 5)
    expect(segunda).toBeCloseTo(0.52381, 5)
    expect(fracoesDeAmortizacao(0, 4)).toEqual([0.25, 0.25, 0.25, 0.25])
  })

  it('cobra uma parcela de R$ 1.000 em 30 dias', () => {
    // 1.000 × (0,38% + 30 × 0,0082%) = 6,26
    expect(calcularIOF(1000, 0, 1)).toBe(6.26)
  })

  it('chega à fronteira de 365 dias na 12ª parcela', () => {
    // Dias: 30+61+91+122+152+183+213+243+274+304+335+365 = 2.373
    // 12.000 × 0,38% + 1.000 × 0,0082% × 2.373 = 45,60 + 194,586
    expect(calcularIOF(12000, 0, 12)).toBe(240.19)
  })

  it('para de contar dias depois de 365', () => {
    // A 13ª parcela cai no dia 395, mas paga 365: 49,40 + 0,082 × 2.738.
    // Sem o teto seriam 276,38.
    expect(calcularIOF(13000, 0, 13)).toBe(273.92)
  })

  it('nunca passa de 0,38% + 365 × 0,0082% = 3,373%', () => {
    expect(fatorIOF(0.02, 480)).toBeLessThan(0.03373)
    expect(fatorIOF(0.02, 480)).toBeGreaterThan(0.0337)
  })
})

describe('simularEmprestimo', () => {
  it('sem custos extras, o CET é a própria taxa', () => {
    const umMes = simularEmprestimo({
      valor: 1000,
      prazo: 1,
      taxaMensal: 0.1,
      ...SEM_IOF,
    })
    expect(umMes.parcela).toBe(1100)
    expect(umMes.cet.mensal).toBeCloseTo(0.1, 9)
    expect(umMes.cet.anual).toBeCloseTo(Math.pow(1.1, 12) - 1, 8)

    const umAno = simularEmprestimo({
      valor: 10000,
      prazo: 12,
      taxaMensal: 0.02,
      ...SEM_IOF,
    })
    expect(umAno.liberado).toBe(10000)
    expect(umAno.parcela).toBe(945.6)
    expect(umAno.cet.mensal).toBeCloseTo(0.02, 5)
    expect(umAno.cet.anual).toBeCloseTo(0.268242, 4)
  })

  it('tarifa descontada reduz o liberado', () => {
    // Recebe 900 e paga 1.000 em um mês: 11,1111% ao mês.
    const s = simularEmprestimo({
      valor: 1000,
      prazo: 1,
      taxaMensal: 0,
      tarifas: 100,
      cobranca: 'descontado',
      ...SEM_IOF,
    })
    expect(s.principal).toBe(1000)
    expect(s.liberado).toBe(900)
    expect(s.parcela).toBe(1000)
    expect(s.cet.mensal).toBeCloseTo(1 / 9, 9)
  })

  it('tarifa financiada aumenta o principal', () => {
    // Recebe 1.000 e paga 1.100 em um mês: 10% ao mês.
    const s = simularEmprestimo({
      valor: 1000,
      prazo: 1,
      taxaMensal: 0,
      tarifas: 100,
      cobranca: 'financiado',
      ...SEM_IOF,
    })
    expect(s.principal).toBe(1100)
    expect(s.liberado).toBe(1000)
    expect(s.parcela).toBe(1100)
    expect(s.cet.mensal).toBeCloseTo(0.1, 9)
  })

  it('desconta o IOF automático do liberado', () => {
    const s = simularEmprestimo({
      valor: 1000,
      prazo: 1,
      taxaMensal: 0,
      cobranca: 'descontado',
    })
    expect(s.iof).toBe(6.26)
    expect(s.liberado).toBe(993.74)
  })

  it('financia o IOF automático, que incide também sobre si mesmo', () => {
    // 1.000 ÷ (1 − 0,00626) = 1.006,30
    const s = simularEmprestimo({ valor: 1000, prazo: 1, taxaMensal: 0 })
    expect(s.principal).toBe(1006.3)
    expect(s.iof).toBe(6.3)
    expect(s.liberado).toBe(1000)
    expect(s.cet.mensal).toBeCloseTo(0.0063, 9)
  })

  it('usa o IOF do contrato quando informado', () => {
    const s = simularEmprestimo({
      valor: 1000,
      prazo: 1,
      taxaMensal: 0,
      iof: 50,
    })
    expect(s.principal).toBe(1050)
    expect(s.iofAutomatico).toBe(false)
    expect(s.iof).toBe(50)
  })

  it('soma o seguro mensal à parcela e o único ao financiamento', () => {
    const s = simularEmprestimo({
      valor: 1000,
      prazo: 2,
      taxaMensal: 0,
      seguroUnico: 20,
      seguroMensal: 5,
      ...SEM_IOF,
    })
    expect(s.principal).toBe(1020)
    expect(s.parcela).toBe(515)
    expect(s.seguroTotal).toBe(30)
    expect(s.totalPago).toBe(1030)
  })

  it('recusa descontos que consomem o valor inteiro', () => {
    expect(() =>
      simularEmprestimo({
        valor: 100,
        prazo: 1,
        taxaMensal: 0,
        tarifas: 100,
        cobranca: 'descontado',
      }),
    ).toThrow(RangeError)
  })
})

describe('compararPropostas', () => {
  const base = { valor: 1000, prazo: 1, cobranca: 'descontado', ...SEM_IOF }
  const semTarifa = simularEmprestimo({ ...base, taxaMensal: 0.1 })
  // Juros menores, mas recebe 900 e paga 1.080: 20% ao mês.
  const comTarifa = simularEmprestimo({
    ...base,
    taxaMensal: 0.08,
    tarifas: 100,
  })

  it('aponta a de menor CET, mesmo com juros e total maiores', () => {
    const c = compararPropostas(semTarifa, comTarifa)
    expect(c.maisBarata).toBe('A')
    expect(c.diferencaTotal).toBe(-20)
    expect(c.diferencaAnual).toBeCloseTo(
      Math.pow(1.2, 12) - Math.pow(1.1, 12),
      6,
    )
    expect(compararPropostas(comTarifa, semTarifa).maisBarata).toBe('B')
  })

  it('empata propostas iguais', () => {
    expect(compararPropostas(semTarifa, semTarifa).maisBarata).toBeNull()
  })
})

describe('exemplo da PR: duas propostas de R$ 10.000 em 24 vezes', () => {
  // IOF automático, custos somados ao financiamento.
  const a = simularEmprestimo({
    valor: 10000,
    prazo: 24,
    taxaMensal: 0.02,
    tarifas: 500,
    seguroUnico: 300,
  })
  const b = simularEmprestimo({ valor: 10000, prazo: 24, taxaMensal: 0.023 })

  it('fixa parcela, total e CET anual das duas', () => {
    expect(a.parcela).toBe(587.42)
    expect(a.totalPago).toBe(14098.08)
    expect(a.cet.anual).toBeCloseTo(0.4178, 4)
    expect(b.parcela).toBe(562.66)
    expect(b.totalPago).toBe(13503.84)
    expect(b.cet.anual).toBeCloseTo(0.3539, 4)
  })

  it('aponta a proposta B, de juros maiores, como a mais barata', () => {
    expect(compararPropostas(a, b).maisBarata).toBe('B')
  })
})
