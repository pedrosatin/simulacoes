const {
  lerTaxa,
  taxaMensalInformada,
  validarEntrada,
  compararSistemas,
  resumirComparacao,
  resumirPorAno,
} = require('./financiamento.js')

// O Intl separa "R$" do número com espaço não-quebrável
const normalize = (text) => text.replace(/\s/g, ' ')

const BASE = { valorBem: 100000, entrada: 0, taxa: 1, periodo: 'mes' }

describe('lerTaxa', () => {
  it('aceita vírgula ou ponto como decimal', () => {
    expect(lerTaxa('10,99')).toBe(10.99)
    expect(lerTaxa('10.99')).toBe(10.99)
    expect(lerTaxa(' 1,5% ')).toBe(1.5)
    expect(lerTaxa('0')).toBe(0)
  })

  it('devolve NaN para vazio, negativo ou texto', () => {
    for (const texto of ['', '  ', '-1', 'abc', '1,2,3', undefined]) {
      expect(lerTaxa(texto)).toBeNaN()
    }
  })
})

describe('taxaMensalInformada', () => {
  it('converte a taxa anual por capitalização composta', () => {
    // 1,12^(1/12) − 1 = 0,9489%, e não 1%
    expect(taxaMensalInformada(12, 'ano')).toBeCloseTo(0.00948879, 8)
    expect(taxaMensalInformada(1, 'mes')).toBe(0.01)
  })
})

describe('validarEntrada', () => {
  const ok = { ...BASE, prazo: 12 }
  const campo = (mudanca) => validarEntrada({ ...ok, ...mudanca })?.campo

  it('aceita uma entrada completa, inclusive com taxa zero', () => {
    expect(validarEntrada(ok)).toBeNull()
    expect(validarEntrada({ ...ok, taxa: 0, prazo: 420 })).toBeNull()
  })

  it('aponta o campo com problema', () => {
    expect(campo({ valorBem: 0 })).toBe('assetValue')
    expect(campo({ entrada: 100000 })).toBe('downPayment')
    expect(campo({ taxa: NaN })).toBe('rate')
    expect(campo({ taxa: 16 })).toBe('rate')
    expect(campo({ prazo: 0 })).toBe('term')
    expect(campo({ prazo: 421 })).toBe('term')
    expect(campo({ prazo: 12.5 })).toBe('term')
    expect(campo({ prazo: NaN })).toBe('term')
  })

  it('aplica o teto de taxa ao equivalente mensal', () => {
    expect(campo({ taxa: 100, periodo: 'ano' })).toBeUndefined()
  })
})

describe('compararSistemas', () => {
  it('desconta a entrada e compara os dois sistemas', () => {
    const c = compararSistemas({
      ...BASE,
      valorBem: 125000,
      entrada: 25000,
      prazo: 12,
    })
    expect(c.financiado).toBe(100000)
    expect(c.sac).toMatchObject({
      primeira: 9333.33,
      ultima: 8416.7,
      totalJuros: 6500,
      totalPago: 106500,
    })
    expect(c.price).toMatchObject({
      primeira: 8884.88,
      ultima: 8884.88,
      totalJuros: 6618.56,
      totalPago: 106618.56,
    })
    expect(c.sac.cet.mensal).toBeCloseTo(0.01, 6)
    expect(c.price.cet.anual).toBeCloseTo(0.126825, 5)
  })

  it('soma seguros e taxa de administração e sobe o CET', () => {
    const c = compararSistemas({
      ...BASE,
      prazo: 12,
      seguros: 75,
      administracao: 25,
    })
    expect(c.custoMensal).toBe(100)
    expect(c.price.primeira).toBe(8984.88)
    expect(c.price.totalPago).toBe(107818.56)
    expect(c.price.cet.mensal).toBeCloseTo(0.011776, 6)
    expect(c.sac.cet.mensal).toBeCloseTo(0.011807, 6)
  })
})

describe('resumirComparacao', () => {
  const resumo = (mudanca) =>
    resumirComparacao(compararSistemas({ ...BASE, prazo: 12, ...mudanca }))

  it('diz quanto a Price paga a mais de juros', () => {
    const { manchete, parcelas, diferencaJuros } = resumo()
    expect(diferencaJuros).toBe(118.56)
    expect(normalize(manchete)).toBe(
      'Price paga R$ 118,56 a mais de juros que o SAC',
    )
    expect(normalize(parcelas)).toBe(
      'Em troca, a primeira parcela da Price é R$ 448,45 menor.',
    )
  })

  it('diz que os juros são iguais sem taxa e com uma parcela', () => {
    for (const mudanca of [{ taxa: 0 }, { prazo: 1 }]) {
      expect(resumo(mudanca).manchete).toBe('SAC e Price pagam os mesmos juros')
      expect(resumo(mudanca).parcelas).toBe(
        'A primeira parcela é igual nos dois.',
      )
    }
  })

  it('inverte a frase se o SAC pagar mais', () => {
    const { manchete } = resumirComparacao({
      sac: { totalJuros: 20, primeira: 10 },
      price: { totalJuros: 10, primeira: 12 },
    })
    expect(normalize(manchete)).toBe(
      'SAC paga R$ 10,00 a mais de juros que a Price',
    )
  })
})

describe('resumirPorAno', () => {
  it('agrupa de 12 em 12 meses, com o último ano incompleto', () => {
    const { sac } = compararSistemas({ ...BASE, prazo: 30 })
    const anos = resumirPorAno(sac.parcelas)
    expect(anos.map((a) => a.ano)).toEqual([1, 2, 3])
    expect(anos[0].saldo).toBe(sac.parcelas[11].saldo)
    expect(anos[2].saldo).toBe(0)
    const soma = (campo) =>
      Math.round(anos.reduce((t, a) => t + a[campo] * 100, 0)) / 100
    expect(soma('amortizacao')).toBe(100000)
    expect(soma('juros')).toBe(sac.totalJuros)
    expect(soma('pago')).toBe(sac.totalPago)
  })
})
