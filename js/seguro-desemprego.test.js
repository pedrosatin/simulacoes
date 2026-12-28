const {
  TABELA_SEGURO_DESEMPREGO,
  temDireito,
  numeroDeParcelas,
  mediaDosSalarios,
  valorDaParcela,
} = require('./seguro-desemprego.js')

describe('temDireito', () => {
  const semJustaCausa = (solicitacao, meses) =>
    temDireito({ tipo: 'sem-justa-causa', solicitacao, ...meses }).direito

  it.each([
    [1, 'mesesUltimos18', 11, false],
    [1, 'mesesUltimos18', 12, true],
    [1, 'mesesUltimos18', 18, true],
    [1, 'mesesUltimos18', 19, false],
    [2, 'mesesUltimos12', 8, false],
    [2, 'mesesUltimos12', 9, true],
    [2, 'mesesUltimos12', 12, true],
    [3, 'mesesUltimos6', 5, false],
    [3, 'mesesUltimos6', 6, true],
    [7, 'mesesUltimos6', 6, true],
    [7, 'mesesUltimos6', 5, false],
  ])('%iª solicitação com %s = %i: %s', (solicitacao, campo, meses, ok) => {
    expect(semJustaCausa(solicitacao, { [campo]: meses })).toBe(ok)
  })

  it('só lê a janela da solicitação informada', () => {
    expect(semJustaCausa(1, { mesesUltimos12: 12, mesesUltimos6: 6 })).toBe(
      false,
    )
  })

  it('vale na rescisão indireta', () => {
    expect(
      temDireito({
        tipo: 'rescisao-indireta',
        solicitacao: 1,
        mesesUltimos18: 12,
      }),
    ).toEqual({ direito: true, motivo: '' })
  })

  it.each([
    ['justa-causa', /justa causa/],
    ['pedido-demissao', /pede demissão/],
    ['acordo', /484-A/],
    ['pdv', /voluntária/],
    ['outro', /sem justa causa/],
  ])('nega a saída "%s" com o motivo', (tipo, motivo) => {
    const resposta = temDireito({ tipo, solicitacao: 1, mesesUltimos18: 18 })
    expect(resposta.direito).toBe(false)
    expect(resposta.motivo).toMatch(motivo)
  })

  it('explica a carência não cumprida', () => {
    const motivo = (solicitacao) =>
      temDireito({ tipo: 'sem-justa-causa', solicitacao }).motivo
    expect(motivo(1)).toMatch(/primeira solicitação.*12 meses.*últimos 18/)
    expect(motivo(2)).toMatch(/segunda solicitação.*9 meses.*últimos 12/)
    expect(motivo(3)).toMatch(/cada um dos 6 meses/)
  })

  it('recusa número de solicitação inválido', () => {
    for (const solicitacao of [0, -1, 1.5, undefined]) {
      expect(semJustaCausa(solicitacao, { mesesUltimos18: 18 })).toBe(false)
    }
  })
})

describe('numeroDeParcelas', () => {
  it.each([
    [1, 11, 0],
    [1, 12, 4],
    [1, 23, 4],
    [1, 24, 5],
    [1, 36, 5],
    [2, 8, 0],
    [2, 9, 3],
    [2, 11, 3],
    [2, 12, 4],
    [2, 23, 4],
    [2, 24, 5],
    [3, 5, 0],
    [3, 6, 3],
    [3, 11, 3],
    [3, 12, 4],
    [3, 23, 4],
    [3, 24, 5],
    [9, 6, 3],
  ])('%iª solicitação com %i meses: %i', (solicitacao, meses, parcelas) => {
    expect(numeroDeParcelas({ solicitacao, mesesUltimos36: meses })).toBe(
      parcelas,
    )
  })

  it('devolve 0 para entrada inválida', () => {
    expect(numeroDeParcelas({ solicitacao: 0, mesesUltimos36: 24 })).toBe(0)
    expect(numeroDeParcelas({ solicitacao: 1, mesesUltimos36: 37 })).toBe(0)
    expect(numeroDeParcelas({ solicitacao: 1 })).toBe(0)
  })
})

it('troca só o piso em janeiro de 2027', () => {
  expect(valorDaParcela(2100, 2026).valor).toBe(1680)
  expect(valorDaParcela(2100, 2027).valor).toBe(1743)
  expect(valorDaParcela(3000, 2027)).toEqual(valorDaParcela(3000, 2026))
})

describe('valorDaParcela (tabela de 2026)', () => {
  it('fixa os valores publicados pelo MTE', () => {
    expect(TABELA_SEGURO_DESEMPREGO).toMatchObject({
      ano: 2026,
      piso: 1621,
      limiteFaixa1: 2222.17,
      limiteFaixa2: 3703.99,
      fixoFaixa2: 1777.74,
      teto: 2518.65,
    })
  })

  it.each([
    [2222.16, 1, 1777.73],
    [2222.17, 1, 1777.74],
    [2222.18, 2, 1777.75],
    [3000, 2, 2166.66],
    [3703.99, 2, 2518.65],
    [3704, 3, 2518.65],
    [30000, 3, 2518.65],
  ])('média %d cai na faixa %i e paga %d', (media, faixa, valor) => {
    expect(valorDaParcela(media, 2026)).toMatchObject({
      faixa,
      valor,
      pisoAplicado: false,
    })
  })

  it.each([
    [500, 400, true],
    [1621, 1296.8, true],
    [2026.23, 1620.98, true],
    [2026.25, 1621, false],
    [2026.27, 1621.02, false],
  ])('média %d: conta %d, piso aplicado %s', (media, calculado, piso) => {
    expect(valorDaParcela(media, 2026)).toMatchObject({
      calculado,
      valor: Math.max(calculado, 1621),
      pisoAplicado: piso,
    })
  })

  it('escolhe a faixa pela média exata, e a tabela é contínua na fronteira', () => {
    // 2.222,174 passa do limite da 1ª faixa: 80% dá 1.777,7392 e a 2ª faixa
    // dá 1.777,74 + 50% de 0,004; as duas arredondam para R$ 1.777,74.
    expect(valorDaParcela(2222.17).faixa).toBe(1)
    expect(valorDaParcela(2222.174).faixa).toBe(2)
    expect(valorDaParcela(2222.174).valor).toBe(1777.74)
    expect(valorDaParcela(2222.176).valor).toBe(1777.74)
  })

  it('devolve null sem média positiva', () => {
    for (const media of [0, -1000, NaN, Infinity, undefined]) {
      expect(valorDaParcela(media)).toBeNull()
    }
  })
})

describe('mediaDosSalarios', () => {
  it('tira a média aritmética ao centavo', () => {
    expect(mediaDosSalarios([3000, 3200, 3400])).toBe(3200)
    expect(mediaDosSalarios([1000, 1000, 1000.01])).toBeCloseTo(1000.00333, 5)
    expect(mediaDosSalarios([0.1, 0.2, 0.3])).toBe(0.2)
    expect(mediaDosSalarios([])).toBe(0)
  })
})

describe('valorDaParcela sem arredondar a média antes', () => {
  it('rounds only the installment, not the average', () => {
    // Média exata 3.000,01666...: 1.777,74 + 50% de 777,8466... = 2.166,663
    const media = mediaDosSalarios([3000.01, 3000.02, 3000.02])
    expect(valorDaParcela(media).valor).toBe(2166.66)
  })
})
