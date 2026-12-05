const {
  normalizarFrase,
  tokensDaFrase,
  lerAlgarismos,
  lerFrase,
} = require('./frase.js')

// Campos de exemplo, independentes de qualquer calculadora.
const CAMPOS = [
  {
    nome: 'meta',
    palavras: ['meta', 'quero'],
    tipo: 'valor',
    principal: true,
    forte: true,
    minimo: 100,
  },
  {
    nome: 'renda',
    palavras: ['ganho', 'renda'],
    tipo: 'valor',
    principal: true,
    padrao: true,
    minimo: 100,
  },
  { nome: 'pessoas', palavras: ['filh', 'pessoa'], tipo: 'contagem' },
  { nome: 'aluguel', palavras: ['aluguel'], tipo: 'valor' },
  { nome: 'mercado', palavras: ['mercado', 'na feira'], tipo: 'valor' },
]

const ler = (texto) => lerFrase(texto, CAMPOS)

describe('normalizarFrase e tokensDaFrase', () => {
  it('drops accents, case and the R$ sign', () => {
    expect(normalizarFrase('Salário de R$ 6.000,00 — São Paulo')).toBe(
      'salario de   6.000,00 — sao paulo',
    )
  })

  it('keeps numbers with separators together and splits punctuation', () => {
    expect(tokensDaFrase('ganho 6.000,50, aluguel 1,5 mil; 10%')).toEqual([
      'ganho',
      '6.000,50',
      ',',
      'aluguel',
      '1,5',
      'mil',
      ';',
      '10',
      '%',
    ])
  })
})

describe('lerAlgarismos', () => {
  it.each([
    ['6000', 6000],
    ['6.000', 6000],
    ['6.000,50', 6000.5],
    ['1.234.567,8', 1234567.8],
    ['6,5', 6.5],
    ['6.5', 6.5],
    ['6000.50', 6000.5],
  ])('reads %s', (token, valor) => {
    expect(lerAlgarismos(token)).toBe(valor)
  })

  it('refuses mixed formats', () => {
    expect(lerAlgarismos('6,000.00')).toBeNaN()
  })
})

describe('lerFrase: values', () => {
  it.each([
    ['ganho 6000', 6000],
    ['ganho R$ 6.000,00', 6000],
    ['ganho 6 mil', 6000],
    ['ganho 6mil', 6000],
    ['ganho 6k', 6000],
    ['ganho 6,5 mil', 6500],
    ['ganho 6 mil e 500', 6500],
    ['ganho 6 mil 500', 6500],
    ['ganho mil e quinhentos', 1500],
    ['ganho seis mil e quinhentos reais', 6500],
    ['ganho vinte e cinco mil', 25000],
    ['ganho cento e vinte e cinco mil', 125000],
    ['ganho 1 milhão', 1000000],
  ])('%s', (texto, valor) => {
    expect(ler(texto)).toEqual({ valores: { renda: valor }, naoUsados: [] })
  })
})

describe('lerFrase: fields', () => {
  it('pairs each value with the nearest keyword in its clause', () => {
    expect(ler('ganho 6 mil, tenho 2 filhos e pago 1.500 de aluguel')).toEqual({
      valores: { renda: 6000, pessoas: 2, aluguel: 1500 },
      naoUsados: [],
    })
  })

  it('keeps "e <número>" apart when the number has its own keyword', () => {
    expect(ler('ganho 6 mil e 500 de aluguel').valores).toEqual({
      renda: 6000,
      aluguel: 500,
    })
    expect(ler('ganho 6 mil e 2 filhos').valores).toEqual({
      renda: 6000,
      pessoas: 2,
    })
  })

  it('reads counts written as words', () => {
    expect(ler('renda de 4 mil com duas pessoas').valores.pessoas).toBe(2)
    expect(ler('tenho um filho e ganho 3500').valores).toEqual({
      pessoas: 1,
      renda: 3500,
    })
  })

  it('reads "sem filhos" and "nenhuma pessoa" as zero', () => {
    expect(ler('ganho 5 mil, sem filhos').valores.pessoas).toBe(0)
    expect(ler('ganho 5 mil e nenhuma pessoa').valores.pessoas).toBe(0)
    expect(ler('ganho 5 mil e não tenho filhos').valores.pessoas).toBe(0)
  })

  it('matches multi-word keywords', () => {
    expect(ler('ganho 5 mil e gasto 800 na feira').valores.mercado).toBe(800)
  })

  it('adds up repeated value fields', () => {
    expect(ler('aluguel 1000, ganho 5 mil e aluguel 200').valores.aluguel).toBe(
      1200,
    )
  })

  it('lets a strong keyword win over a weak one at the same distance', () => {
    expect(ler('ganho 5 mil quero').valores).toEqual({ meta: 5000 })
    expect(ler('quero 5 mil ganho').valores).toEqual({ meta: 5000 })
  })

  it('takes only the first principal value', () => {
    expect(ler('ganho 6 mil, meta de 5 mil')).toEqual({
      valores: { renda: 6000 },
      naoUsados: [{ valor: 5000, percentual: false }],
    })
  })

  it('sends a lone value to the default principal field', () => {
    expect(ler('6 mil, 2 filhos').valores).toEqual({ renda: 6000, pessoas: 2 })
    expect(ler('6 mil 2 filhos').valores).toEqual({ renda: 6000, pessoas: 2 })
  })

  it('respects the minimum of a field', () => {
    // 2 não é renda: fica de fora.
    expect(ler('ganho 2')).toEqual({
      valores: {},
      naoUsados: [{ valor: 2, percentual: false }],
    })
  })

  it('does not count "mil" values or decimals as people', () => {
    expect(ler('ganho 5 mil, 2,5 filhos').valores.pessoas).toBeUndefined()
    expect(ler('ganho 5 mil, 30 filhos').valores.pessoas).toBeUndefined()
  })
})

describe('lerFrase: leftovers', () => {
  it('reports percentages and numbers without a field', () => {
    expect(ler('ganho 6 mil em 2026, aluguel de 30%')).toEqual({
      valores: { renda: 6000 },
      naoUsados: [
        { valor: 2026, percentual: false },
        { valor: 30, percentual: true },
      ],
    })
    expect(ler('aluguel de 10 por cento').naoUsados).toEqual([
      { valor: 10, percentual: true },
    ])
  })

  it('ignores "um" used as an article', () => {
    expect(ler('ganho um salário de 8 mil')).toEqual({
      valores: { renda: 8000 },
      naoUsados: [],
    })
  })

  it('returns nothing for text without numbers', () => {
    expect(ler('quanto sobra?')).toEqual({ valores: {}, naoUsados: [] })
    expect(ler('')).toEqual({ valores: {}, naoUsados: [] })
    expect(ler(undefined)).toEqual({ valores: {}, naoUsados: [] })
  })
})
