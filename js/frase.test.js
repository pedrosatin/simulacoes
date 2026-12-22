const {
  normalizarFrase,
  tokensDaFrase,
  tokensComPosicao,
  lerAlgarismos,
  lerFrase,
  numerosDaFrase,
  valorDaFrase,
} = require('./frase.js')

// Valores e sobras, sem as origens (testadas à parte).
const semOrigens = ({ valores, naoUsados }) => ({ valores, naoUsados })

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

const ler = (texto) => semOrigens(lerFrase(texto, CAMPOS))

describe('normalizarFrase e tokensDaFrase', () => {
  it('drops accents, case and the R$ sign, keeping the length', () => {
    const texto = 'Salário de R$ 6.000,00 — São Paulo'
    expect(normalizarFrase(texto)).toBe('salario de    6.000,00 — sao paulo')
    expect(normalizarFrase(texto)).toHaveLength(texto.length)
    expect(normalizarFrase('Ação 😀 É')).toHaveLength('Ação 😀 É'.length)
  })

  it('points each token to the original text', () => {
    const texto = 'Plano é R$ 300'
    expect(tokensComPosicao(texto)).toEqual([
      { token: 'plano', de: 0, ate: 5 },
      { token: 'eh', de: 6, ate: 7 },
      { token: '300', de: 11, ate: 14 },
    ])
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

  it('keeps one principal value, preferring the strong keyword', () => {
    expect(ler('ganho 6 mil, meta de 5 mil')).toEqual({
      valores: { meta: 5000 },
      naoUsados: [{ valor: 6000, percentual: false }],
    })
    expect(ler('meta de 5 mil, quero 6 mil')).toEqual({
      valores: { meta: 5000 },
      naoUsados: [{ valor: 6000, percentual: false }],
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

describe('lerFrase: pairs that must not cross', () => {
  const CAMPOS_GASTOS = [
    ...CAMPOS,
    { nome: 'luz', palavras: ['luz'], tipo: 'valor', maximo: 10000 },
    { nome: 'agua', palavras: ['agua'], tipo: 'valor' },
  ]
  const lerGastos = (texto) => semOrigens(lerFrase(texto, CAMPOS_GASTOS))

  it('binds "<valor> de <campo>" before "<campo> <valor>"', () => {
    expect(
      lerGastos('ganho 6 mil, 300 de aluguel 200 de luz 100 de agua').valores,
    ).toEqual({ renda: 6000, aluguel: 300, luz: 200, agua: 100 })
  })

  it('pairs "<campo> <valor>" lists without commas', () => {
    expect(lerGastos('aluguel 300 luz 200 agua 100').valores).toEqual({
      aluguel: 300,
      luz: 200,
      agua: 100,
    })
  })

  it('never reaches a keyword across another number', () => {
    // O 200 não pode ir para o aluguel atravessando o 300.
    expect(lerGastos('aluguel 300 200')).toEqual({
      valores: { aluguel: 300, renda: 200 },
      naoUsados: [],
    })
    expect(lerGastos('ganho 5 mil, aluguel 300 200').naoUsados).toEqual([
      { valor: 200, percentual: false },
    ])
  })

  it('keeps "<mil> e <valor> <campo>" whole when no keyword comes before', () => {
    expect(ler('2 mil e 500 reais de renda').valores).toEqual({ renda: 2500 })
    expect(ler('renda de 2 mil e 500 reais').valores).toEqual({ renda: 2500 })
  })

  it('does not take a value for a negated keyword', () => {
    expect(ler('ganho 6 mil, não pago aluguel 300')).toEqual({
      valores: { renda: 6000, aluguel: 0 },
      naoUsados: [{ valor: 300, percentual: false }],
    })
  })

  it('reads the verb "é" without splitting the clause', () => {
    expect(ler('o aluguel é 300').valores).toEqual({ aluguel: 300 })
    expect(tokensDaFrase('é 3, É 4, até')).toEqual([
      'eh',
      '3',
      ',',
      'eh',
      '4',
      ',',
      'ate',
    ])
  })

  it('leaves out values above the maximum or too large to count', () => {
    expect(lerGastos('luz de 20 mil').naoUsados).toEqual([
      { valor: 20000, percentual: false },
    ])
    const enorme = ler('ganho ' + '9'.repeat(310))
    expect(enorme.valores).toEqual({})
    expect(enorme.naoUsados).toEqual([{ valor: Infinity, percentual: false }])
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

describe('lerFrase: origins', () => {
  it('tells where each value came from in the original text', () => {
    const texto = 'Ganho R$ 6 mil, 300 de aluguel'
    expect(lerFrase(texto, CAMPOS).origens).toEqual([
      {
        campo: 'aluguel',
        valor: 300,
        palavra: 'aluguel',
        chave: { de: 23, ate: 30 },
        numero: { de: 16, ate: 19 },
      },
      {
        campo: 'renda',
        valor: 6000,
        palavra: 'ganho',
        chave: { de: 0, ate: 5 },
        numero: { de: 9, ate: 14 },
      },
    ])
    expect(texto.slice(9, 14)).toBe('6 mil')
  })

  it('keeps the conjunction in the source span before malformed digits', () => {
    const texto = 'ganho mil e 1.2.3'
    const { valores, origens } = lerFrase(texto, CAMPOS)
    expect(valores.renda).toBe(1000)
    expect(origens[0].numero).toEqual({ de: 6, ate: 11 })
  })

  it('has no keyword for a value sent to the default field', () => {
    expect(lerFrase('6 mil, 2 filhos', CAMPOS).origens[1]).toEqual({
      campo: 'renda',
      valor: 6000,
      palavra: null,
      chave: null,
      numero: { de: 0, ate: 5 },
    })
  })
})

describe('lerFrase: keywords', () => {
  const CAMPOS_VALE = [
    ...CAMPOS,
    { nome: 'vale', palavras: ['vale'], tipo: 'valor' },
    { nome: 'vr', palavras: ['vr', 'vale refeicao'], tipo: 'valor' },
  ]

  it('prefers the longer keyword', () => {
    expect(lerFrase('300 de vale-refeição', CAMPOS_VALE).valores).toEqual({
      vr: 300,
    })
    expect(lerFrase('300 de vale', CAMPOS_VALE).valores).toEqual({ vale: 300 })
  })

  it('does not let "um" as an article split a pair', () => {
    expect(ler('ganho 5 mil e pago 300 de um aluguel').valores).toEqual({
      renda: 5000,
      aluguel: 300,
    })
  })

  it('leaves out yearly values', () => {
    expect(ler('ganho 72 mil por ano')).toEqual({
      valores: {},
      naoUsados: [{ valor: 72000, percentual: false, motivo: 'anual' }],
    })
    expect(ler('renda de 72 mil reais ao ano').naoUsados[0].motivo).toBe(
      'anual',
    )
    expect(ler('ganho 6 mil, 1 ano de empresa').valores).toEqual({
      renda: 6000,
    })
  })
})

describe('lerFrase: who pays', () => {
  const CAMPOS_VR = [
    ...CAMPOS,
    { nome: 'vr', palavras: ['vr'], tipo: 'valor', pago: true },
  ]
  const lerVr = (texto) => lerFrase(texto, CAMPOS_VR)
  const sentidoVr = (texto) =>
    lerVr(texto).origens.find((origem) => origem.campo === 'vr')?.sentido

  it('leaves out a benefit the person receives', () => {
    expect(semOrigens(lerVr('ganho 6 mil e tenho 2.100 de VR'))).toEqual({
      valores: { renda: 6000 },
      naoUsados: [
        { valor: 2100, percentual: false, motivo: 'recebido', campo: 'vr' },
      ],
    })
  })

  it('does not hand a received benefit to another field', () => {
    expect(semOrigens(lerVr('recebo 2100 de VR, ganho 6 mil'))).toEqual({
      valores: { renda: 6000 },
      naoUsados: [
        { valor: 2100, percentual: false, motivo: 'recebido', campo: 'vr' },
      ],
    })
  })

  it('marks what the person pays, and what is unclear', () => {
    expect(sentidoVr('ganho 6 mil, pago 50 de VR')).toBe('pago')
    expect(sentidoVr('ganho 6 mil, tenho 50 de VR descontado')).toBe('pago')
    expect(sentidoVr('ganho 6 mil, VR 50')).toBe('indefinido')
    expect(lerVr('ganho 6 mil').origens[0].sentido).toBeUndefined()
  })
})

describe('lerFrase: review cases', () => {
  const CAMPOS_REVISAO = [
    ...CAMPOS,
    { nome: 'vr', palavras: ['vr'], tipo: 'valor', pago: true },
    { nome: 'vt', palavras: ['metro='], tipo: 'valor' },
    { nome: 'outros', palavras: ['consign', 'parcela'], tipo: 'valor' },
    { nome: 'outros', palavras: ['desconto'], tipo: 'valor', generico: true },
  ]
  const lerRevisao = (texto) => semOrigens(lerFrase(texto, CAMPOS_REVISAO))

  it('lets a specific keyword win over a generic one', () => {
    expect(lerRevisao('ganho 6 mil com desconto de 50 no VR').valores).toEqual({
      renda: 6000,
      vr: 50,
    })
    expect(lerRevisao('ganho 6 mil, VR com desconto de 50').valores).toEqual({
      renda: 6000,
      vr: 50,
    })
    expect(lerRevisao('ganho 6 mil e desconto de 200').valores).toEqual({
      renda: 6000,
      outros: 200,
    })
  })

  it('matches a keyword marked with "=" only as a whole word', () => {
    expect(lerRevisao('ganho 6 mil e moro a 2 metros')).toEqual({
      valores: { renda: 6000 },
      naoUsados: [{ valor: 2, percentual: false }],
    })
    expect(lerRevisao('ganho 6 mil, metrô 180').valores.vt).toBe(180)
  })

  it('does not read installment counts as money', () => {
    expect(lerRevisao('ganho 5 mil, consignado em 24 parcelas de 300')).toEqual(
      {
        valores: { renda: 5000, outros: 300 },
        naoUsados: [{ valor: 24, percentual: false }],
      },
    )
    expect(lerRevisao('ganho 5 mil, consignado de 300 em 12x').valores).toEqual(
      {
        renda: 5000,
        outros: 300,
      },
    )
  })
})

describe('numerosDaFrase e valorDaFrase', () => {
  it('lists the numbers a phrase cites, with and without "mil"', () => {
    expect(numerosDaFrase('ganho 6 mil e 500 de plano')).toEqual(
      expect.arrayContaining([6000, 500, 6500]),
    )
    expect(numerosDaFrase('Salário de R$ 6.000,00 com dois filhos')).toEqual([
      6000, 2,
    ])
    expect(numerosDaFrase('clt de 12k')).toContain(12000)
    expect(numerosDaFrase('seis mil e quinhentos')).toContain(6500)
  })

  it('accepts a number of the phrase or a sum of up to three', () => {
    const numeros = numerosDaFrase('consignado 400, pensão 300 e sindicato 50')
    expect(valorDaFrase(400, numeros)).toBe(true)
    expect(valorDaFrase(700, numeros)).toBe(true)
    expect(valorDaFrase(750, numeros)).toBe(true)
    expect(valorDaFrase(6210, numeros)).toBe(false)
    expect(valorDaFrase(700, numeros, { somar: false })).toBe(false)
    expect(valorDaFrase(400, numeros, { somar: false })).toBe(true)
  })

  it('does not merge numbers across fields when fields are provided', () => {
    const comPlano = [
      ...CAMPOS,
      { nome: 'plano', palavras: ['plano'], tipo: 'valor' },
    ]
    expect(
      numerosDaFrase('ganho 6 mil e 300 de plano', comPlano),
    ).not.toContain(6300)
    expect(numerosDaFrase('ganho 6 mil e 500', comPlano)).toContain(6500)
  })
})
