/**
 * Amortização extraordinária nas tabelas SAC e Price (opção
 * amortizacoesExtras de js/financeiro.js).
 *
 * Caso de referência, conferido à mão: R$ 10.000 a 1% ao mês em 12 meses,
 * com R$ 3.000 extras pagos no mês 3, depois da 3ª parcela.
 */
const {
  tabelaSAC,
  tabelaPrice,
  prestacaoPrice,
  prestacoesParaQuitar,
  taxaMensalDeAnual,
} = require('./financeiro.js')
const legado = require('./financeiro.legado.fixture.js')

const I = 0.01
const extra3 = (modo, valor = 3000) => ({
  amortizacoesExtras: [{ mes: 3, valor, modo }],
})
const linhas = (tabela) =>
  tabela.parcelas.map((p) => [p.mes, p.parcela, p.juros, p.extra, p.saldo])

/** O saldo zera, a amortização soma o principal (mais a TR) e os extras. */
function conferir(tabela, principal) {
  const ultima = tabela.parcelas[tabela.parcelas.length - 1]
  expect(ultima.saldo).toBe(0)
  tabela.parcelas
    .slice(0, -1)
    .forEach((p) => expect(p.saldo).toBeGreaterThan(0))
  expect(tabela.totalAmortizado).toBeCloseTo(
    principal + (tabela.totalCorrecao ?? 0),
    2,
  )
  const extras = tabela.parcelas.reduce((s, p) => s + (p.extra ?? 0), 0)
  expect(tabela.totalExtras ?? 0).toBeCloseTo(extras, 2)
  const pago = tabela.parcelas.reduce(
    (s, p) => s + p.parcela + (p.extra ?? 0),
    0,
  )
  expect(tabela.totalPago).toBeCloseTo(pago, 2)
}

describe('amortização extra: SAC', () => {
  it('reduzindo o prazo, mantém a amortização e acaba no mês 9', () => {
    // A = 833,33. Depois da 3ª parcela o saldo é 7.500,01; o extra deixa
    // 4.500,01. Faltam ⌈4.500,01 ÷ 833,33⌉ = 6 parcelas: meses 4 a 9.
    // Mês 4: juros 45,00, parcela 878,33. Mês 9: saldo 333,36 + juros 3,33.
    // Juros: 100 + 91,67 + 83,33 + 45 + 36,67 + 28,33 + 20 + 11,67 + 3,33.
    const tabela = tabelaSAC(10000, I, 12, extra3('prazo'))
    expect(linhas(tabela).slice(2)).toEqual([
      [3, 916.66, 83.33, 3000, 4500.01],
      [4, 878.33, 45, 0, 3666.68],
      [5, 870, 36.67, 0, 2833.35],
      [6, 861.66, 28.33, 0, 2000.02],
      [7, 853.33, 20, 0, 1166.69],
      [8, 845, 11.67, 0, 333.36],
      [9, 336.69, 3.33, 0, 0],
    ])
    expect(tabela.totalJuros).toBe(420)
    expect(tabela.totalExtras).toBe(3000)
    conferir(tabela, 10000)
  })

  it('reduzindo a parcela, recalcula a amortização para 500 por mês', () => {
    // 4.500,01 ÷ 9 meses = 500,00; a última amortiza 500,01.
    // Mês 4: juros 45,00, parcela 545,00. Juros do 4 ao 12: 1% × 500 × 45 =
    // 225,00; total 275 + 225 = 500,00.
    const tabela = tabelaSAC(10000, I, 12, extra3('parcela'))
    expect(tabela.parcelas).toHaveLength(12)
    expect(tabela.parcelas[3]).toMatchObject({
      amortizacao: 500,
      juros: 45,
      parcela: 545,
    })
    expect(tabela.parcelas[11]).toMatchObject({ amortizacao: 500.01, saldo: 0 })
    expect(tabela.totalJuros).toBe(500)
    conferir(tabela, 10000)
  })

  it('reduzir o prazo economiza mais juros que reduzir a parcela', () => {
    const base = tabelaSAC(10000, I, 12).totalJuros
    expect(base).toBe(650)
    expect(tabelaSAC(10000, I, 12, extra3('prazo')).totalJuros).toBeLessThan(
      tabelaSAC(10000, I, 12, extra3('parcela')).totalJuros,
    )
  })
})

describe('amortização extra: Price', () => {
  it('reduzindo o prazo, mantém a prestação de 888,49 e acaba no mês 9', () => {
    // PMT = 10.000 × 0,01 ÷ (1 − 1,01^−12) = 888,49. Saldo depois da 3ª:
    // 7.610,80; com o extra, 4.610,80. Prestações que quitam o saldo:
    // −ln(1 − 46,108 ÷ 888,49) ÷ ln 1,01 = 5,36 → 6, meses 4 a 9.
    // Mês 4: 4.610,80 × 1,01 − 888,49 = 3.768,42. Mês 9: 313,81 × 1,01.
    const tabela = tabelaPrice(10000, I, 12, extra3('prazo'))
    expect(prestacoesParaQuitar(461080, I, 88849)).toBe(6)
    expect(linhas(tabela).slice(2)).toEqual([
      [3, 888.49, 84.15, 3000, 4610.8],
      [4, 888.49, 46.11, 0, 3768.42],
      [5, 888.49, 37.68, 0, 2917.61],
      [6, 888.49, 29.18, 0, 2058.3],
      [7, 888.49, 20.58, 0, 1190.39],
      [8, 888.49, 11.91, 0, 313.81],
      [9, 316.95, 3.14, 0, 0],
    ])
    expect(tabela.totalJuros).toBe(424.87)
    conferir(tabela, 10000)
  })

  it('reduzindo a parcela, recalcula a prestação pelos 9 meses restantes', () => {
    // 4.610,80 × 0,01 ÷ (1 − 1,01^−9) = 538,27.
    expect(prestacaoPrice(4610.8, I, 9)).toBeCloseTo(538.27, 2)
    const tabela = tabelaPrice(10000, I, 12, extra3('parcela'))
    expect(tabela.parcelas).toHaveLength(12)
    tabela.parcelas.slice(3).forEach((p) => expect(p.parcela).toBe(538.27))
    expect(tabela.parcelas[3]).toMatchObject({ juros: 46.11, saldo: 4118.64 })
    expect(tabela.totalJuros).toBe(509.9)
    conferir(tabela, 10000)
  })

  it('em 360 meses, a última prestação do prazo reduzido sai menor', () => {
    const pmt = tabelaPrice(300000, I, 360).parcelas[0].parcela
    const tabela = tabelaPrice(300000, I, 360, {
      amortizacoesExtras: [{ mes: 12, valor: 50000, modo: 'prazo' }],
    })
    expect(tabela.parcelas.length).toBeLessThan(360)
    tabela.parcelas.slice(0, -1).forEach((p) => expect(p.parcela).toBe(pmt))
    const ultima = tabela.parcelas[tabela.parcelas.length - 1]
    expect(ultima.parcela).toBeLessThanOrEqual(pmt)
    // Juros de cada linha a menos de 2 centavos de saldo × taxa.
    let saldo = 300000
    for (const p of tabela.parcelas) {
      expect(Math.abs(p.juros - saldo * I)).toBeLessThan(0.02)
      saldo = p.saldo
    }
    conferir(tabela, 300000)
  })
})

describe('amortização extra recorrente', () => {
  const mensal = (modo, valor, n = 12) => ({
    amortizacoesExtras: Array.from({ length: n }, (_, k) => ({
      mes: k + 1,
      valor,
      modo,
    })),
  })

  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s: os dois modos quitam e economizam juros', (_, tabela) => {
    const base = tabela(10000, I, 12)
    const prazo = tabela(10000, I, 12, mensal('prazo', 200))
    const parcela = tabela(10000, I, 12, mensal('parcela', 200))
    expect(prazo.parcelas.length).toBeLessThan(12)
    expect(parcela.parcelas).toHaveLength(12)
    expect(prazo.totalJuros).toBeLessThan(parcela.totalJuros)
    expect(parcela.totalJuros).toBeLessThan(base.totalJuros)
    // Com a parcela reduzida, cada parcela é menor que a anterior.
    for (let k = 1; k < 12; k++) {
      expect(parcela.parcelas[k].parcela).toBeLessThan(
        parcela.parcelas[k - 1].parcela,
      )
    }
    conferir(prazo, 10000)
    conferir(parcela, 10000)
  })

  it('SAC: 833,33 extras por mês dobram a amortização; os 4 centavos que sobram vão para o mês 7', () => {
    // Cada mês abate 2 × 833,33 = 1.666,66; seis meses abatem 9.999,96.
    const tabela = tabelaSAC(10000, I, 12, mensal('prazo', 833.33))
    expect(tabela.parcelas).toHaveLength(7)
    expect(tabela.parcelas[5].saldo).toBe(0.04)
    conferir(tabela, 10000)
  })

  it('o extra que passa do saldo só quita o que falta', () => {
    const tabela = tabelaPrice(10000, I, 12, {
      amortizacoesExtras: [{ mes: 2, valor: 50000, modo: 'prazo' }],
    })
    expect(tabela.parcelas).toHaveLength(2)
    expect(tabela.parcelas[1].extra).toBe(9211.51 - 796.37)
    expect(tabela.totalExtras).toBe(8415.14)
    conferir(tabela, 10000)
  })

  it('ignora extras depois do fim ou no mês da última parcela', () => {
    const base = tabelaSAC(10000, I, 12)
    const tabela = tabelaSAC(10000, I, 12, {
      amortizacoesExtras: [
        { mes: 12, valor: 100, modo: 'prazo' },
        { mes: 20, valor: 100, modo: 'parcela' },
      ],
    })
    expect(tabela.totalJuros).toBe(base.totalJuros)
    expect(tabela.totalExtras).toBe(0)
  })
})

describe('amortização extra com TR', () => {
  const TR = 0.001

  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s: corrige o saldo e encurta ou barateia', (_, tabela) => {
    const base = tabela(10000, I, 12, { trMensal: TR })
    const prazo = tabela(10000, I, 12, { trMensal: TR, ...extra3('prazo') })
    const parcela = tabela(10000, I, 12, {
      trMensal: TR,
      ...extra3('parcela'),
    })
    expect(prazo.parcelas).toHaveLength(9)
    expect(parcela.parcelas).toHaveLength(12)
    // A TR corrige menos saldo depois do extra.
    expect(prazo.totalCorrecao).toBeLessThan(base.totalCorrecao)
    expect(parcela.totalCorrecao).toBeLessThan(base.totalCorrecao)
    expect(prazo.totalJuros).toBeLessThan(parcela.totalJuros)
    expect(parcela.parcelas[3].parcela).toBeLessThan(base.parcelas[3].parcela)
    conferir(prazo, 10000)
    conferir(parcela, 10000)
  })
})

describe('amortização extra: compatibilidade e validação', () => {
  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s: sem extras, a tabela é a mesma de antes', (_, tabela) => {
    for (const opcoes of [{}, { trMensal: 0.001, custoMensal: 25 }]) {
      const antes = tabela(250000, 0.009, 360, opcoes)
      expect(
        tabela(250000, 0.009, 360, { ...opcoes, amortizacoesExtras: [] }),
      ).toEqual(antes)
      expect(antes.parcelas[0]).not.toHaveProperty('extra')
      expect(antes).not.toHaveProperty('totalExtras')
    }
  })

  it('custos mensais param de ser cobrados quando o prazo encurta', () => {
    const tabela = tabelaSAC(10000, I, 12, {
      custoMensal: 10,
      ...extra3('prazo'),
    })
    expect(tabela.totalCustos).toBe(90)
  })

  it('sem juros, Price e SAC amortizam igual', () => {
    for (const modo of ['prazo', 'parcela']) {
      expect(tabelaPrice(1200, 0, 12, extra3(modo, 300))).toEqual(
        tabelaSAC(1200, 0, 12, extra3(modo, 300)),
      )
    }
    expect(tabelaSAC(1200, 0, 12, extra3('prazo', 300)).parcelas).toHaveLength(
      9,
    )
  })

  it.each([
    [{ mes: 0, valor: 1, modo: 'prazo' }],
    [{ mes: 1.5, valor: 1, modo: 'prazo' }],
    [{ mes: 1, valor: -1, modo: 'prazo' }],
    [{ mes: 1, valor: NaN, modo: 'prazo' }],
    [{ mes: 1, valor: 1, modo: 'juros' }],
  ])('recusa amortização extra inválida: %o', (extra) => {
    expect(() =>
      tabelaSAC(1000, I, 12, { amortizacoesExtras: [extra] }),
    ).toThrow(RangeError)
    expect(() =>
      tabelaPrice(1000, I, 12, { amortizacoesExtras: [extra] }),
    ).toThrow(RangeError)
  })

  it('prestacoesParaQuitar: Infinity se a prestação não cobre os juros', () => {
    expect(prestacoesParaQuitar(100000, I, 1000)).toBe(Infinity)
    expect(prestacoesParaQuitar(1200, 0, 100)).toBe(12)
  })
})

describe('amortização extra com TR reduzindo o prazo', () => {
  // R$ 250.000 a 10,5% a.a. efetivos em 300 meses, R$ 500 extras por mês.
  const i = taxaMensalDeAnual(0.105)
  const recorrente = (modo) =>
    Array.from({ length: 300 }, (_, k) => ({ mes: k + 1, valor: 500, modo }))
  const rodar = (tabela, trMensal, modo) =>
    tabela(250000, i, 300, { trMensal, amortizacoesExtras: recorrente(modo) })

  it.each([
    ['SAC', tabelaSAC, 188, 189, 245],
    ['Price', tabelaPrice, 168, 169, 288],
  ])(
    '%s: com TR ínfima, termina perto do caso sem TR e bem antes do modo parcela',
    (_, tabela, semTR, comTR, parcela) => {
      expect(rodar(tabela, 0, 'prazo').parcelas).toHaveLength(semTR)
      const prazo = rodar(tabela, 0.0001, 'prazo')
      expect(prazo.parcelas).toHaveLength(comTR)
      expect(rodar(tabela, 0.0001, 'parcela').parcelas).toHaveLength(parcela)
      conferir(prazo, 250000)
    },
  )

  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s: com TR de 0,15%%, reduzir o prazo acaba antes', (_, tabela) => {
    const prazo = rodar(tabela, 0.0015, 'prazo')
    const parcela = rodar(tabela, 0.0015, 'parcela')
    expect(prazo.parcelas.length).toBeLessThan(parcela.parcelas.length - 40)
    expect(prazo.totalJuros).toBeLessThan(parcela.totalJuros)
    conferir(prazo, 250000)
    conferir(parcela, 250000)
  })

  it('SAC: depois de um extra único, a amortização só é corrigida pela TR', () => {
    const TR = 1e-9
    const tabela = tabelaSAC(10000, I, 12, {
      trMensal: TR,
      ...extra3('prazo'),
    })
    // Sem a correção, a 4ª parcela caía para 795,00 (4.500,01 ÷ 9 + juros).
    expect(tabela.parcelas[3].parcela).toBe(878.33)
    expect(tabela.parcelas).toHaveLength(9)
    expect(linhas(tabela).slice(3)).toEqual(
      linhas(tabelaSAC(10000, I, 12, extra3('prazo')))
        .slice(3)
        .map(([mes, parcela, juros, , saldo]) => [
          mes,
          parcela,
          juros,
          0,
          saldo,
        ]),
    )
  })

  it('SAC com TR de 1%: a amortização cresce só pela TR depois do extra', () => {
    const TR = 0.01
    const tabela = tabelaSAC(10000, I, 12, {
      trMensal: TR,
      ...extra3('prazo'),
    })
    const [, , terceira, quarta, quinta] = tabela.parcelas
    expect(quarta.amortizacao).toBeCloseTo(terceira.amortizacao * 1.01, 2)
    expect(quinta.amortizacao).toBeCloseTo(terceira.amortizacao * 1.01 ** 2, 2)
    expect(tabela.parcelas).toHaveLength(9)
    conferir(tabela, 10000)
  })

  it('Price com TR de 1%: a prestação cresce só pela TR depois do extra', () => {
    const TR = 0.01
    const tabela = tabelaPrice(10000, I, 12, {
      trMensal: TR,
      ...extra3('prazo'),
    })
    const [, , terceira, quarta, quinta] = tabela.parcelas
    expect(quarta.prestacao).toBeCloseTo(terceira.prestacao * 1.01, 2)
    expect(quinta.prestacao).toBeCloseTo(terceira.prestacao * 1.01 ** 2, 2)
    expect(tabela.parcelas).toHaveLength(9)
    conferir(tabela, 10000)
  })

  it('um extra reduzindo a parcela volta a recalcular pelo prazo restante', () => {
    const tabela = tabelaSAC(10000, I, 12, {
      trMensal: 0.001,
      amortizacoesExtras: [
        { mes: 2, valor: 1000, modo: 'prazo' },
        { mes: 4, valor: 1000, modo: 'parcela' },
      ],
    })
    const { saldo, mes } = tabela.parcelas[3]
    const prazo = tabela.parcelas.length
    expect(tabela.parcelas[4].amortizacao).toBeCloseTo(
      (saldo * 1.001) / (prazo - mes),
      2,
    )
    conferir(tabela, 10000)
  })
})

describe('amortização extra: o contrato acaba quando o saldo zera', () => {
  it('Price: sem parcela de R$ 0,00 depois de o saldo zerar', () => {
    const tabela = tabelaPrice(1000, 0.005, 12, {
      custoMensal: 50,
      amortizacoesExtras: [{ mes: 3, valor: 499.93, modo: 'prazo' }],
    })
    // Antes: o saldo zerava no mês 6 e o mês 7 cobrava só os R$ 50 de custo.
    expect(tabela.parcelas).toHaveLength(6)
    expect(tabela.parcelas[5].saldo).toBe(0)
    expect(tabela.totalCustos).toBe(300)
    conferir(tabela, 1000)
  })

  it('nenhuma linha começa com saldo zero, numa grade de casos', () => {
    const conferirCaso = (
      tabela,
      principal,
      taxa,
      n,
      trMensal,
      modo,
      valor,
    ) => {
      const t = tabela(principal, taxa, n, {
        custoMensal: 50,
        trMensal,
        amortizacoesExtras: [
          { mes: 3, valor: valor * 10, modo },
          ...Array.from({ length: n }, (_, k) => ({
            mes: k + 1,
            valor,
            modo,
          })),
        ],
      })
      const anteriores = [principal, ...t.parcelas.map((p) => p.saldo)]
      expect(anteriores.slice(0, -1).every((s) => s > 0)).toBe(true)
      expect(t.parcelas.at(-1).saldo).toBe(0)
    }
    const modosEValores = ['prazo', 'parcela'].flatMap((modo) =>
      [1, 99.99, 499.93, 1234.56].map((valor) => [modo, valor]),
    )
    for (const tabela of [tabelaSAC, tabelaPrice])
      for (const principal of [1000, 10000, 250000])
        for (const taxa of [0, 0.005, 0.01, 0.03])
          for (const n of [6, 12, 60])
            for (const trMensal of [0, 0.001])
              for (const [modo, valor] of modosEValores) {
                conferirCaso(tabela, principal, taxa, n, trMensal, modo, valor)
              }
  })
})

describe('amortização extra: precisão da Price em prazos longos', () => {
  it.each([
    [100_000_000, 0.05, 420],
    [100_000_000, 0.15, 420],
    [100_000_000, 0.01, 420],
    [250000, 0.0083, 360],
  ])(
    'R$ %d a %d ao mês em %d meses: juros a menos de 2 centavos de saldo × taxa',
    (principal, taxa, n) => {
      const tabela = tabelaPrice(principal, taxa, n, {
        amortizacoesExtras: [{ mes: 1, valor: 1, modo: 'prazo' }],
      })
      let anterior = principal
      for (const p of tabela.parcelas) {
        // Antes: R$ 14,57 de erro nos juros do mês 362, no primeiro caso.
        expect(Math.abs(p.juros - anterior * taxa)).toBeLessThan(0.02)
        anterior = p.saldo
      }
      expect(anterior).toBe(0)
    },
  )
})

describe('amortização extra de valor zero', () => {
  it.each([
    ['SAC', tabelaSAC],
    ['Price', tabelaPrice],
  ])('%s: não muda a tabela', (_, tabela) => {
    for (const trMensal of [0, 0.001])
      for (const modo of ['prazo', 'parcela']) {
        const base = tabela(10000, I, 12, {
          trMensal,
          amortizacoesExtras: [{ mes: 2, valor: 1000, modo: 'prazo' }],
        })
        const comZero = tabela(10000, I, 12, {
          trMensal,
          amortizacoesExtras: [
            { mes: 2, valor: 1000, modo: 'prazo' },
            { mes: 3, valor: 0, modo },
          ],
        })
        expect(linhas(comZero)).toEqual(linhas(base))
      }
  })
})

describe('sem amortização extra, a saída é a da versão anterior', () => {
  it('SAC e Price, com e sem a opção vazia, numa grade de casos', () => {
    let chamadas = 0
    for (const nome of ['tabelaSAC', 'tabelaPrice'])
      for (const principal of [0.01, 999.99, 10000, 1234567.89, 100_000_000])
        for (const taxa of [0, 0.001, 0.0083, 0.05, 0.15])
          for (const n of [1, 2, 12, 360, 420])
            for (const trMensal of [0, 0.0015, 0.02])
              for (const custoMensal of [0, 50]) {
                const opcoes = { custoMensal, trMensal }
                const esperado = legado[nome](principal, taxa, n, opcoes)
                const atual = { tabelaSAC, tabelaPrice }[nome]
                expect(atual(principal, taxa, n, opcoes)).toEqual(esperado)
                expect(
                  atual(principal, taxa, n, {
                    ...opcoes,
                    amortizacoesExtras: [],
                  }),
                ).toEqual(esperado)
                chamadas += 2
              }
    expect(chamadas).toBe(3000)
  })
})
