const {
  somaDosMinimos,
  minimosAbaixoDosJuros,
  simularQuitacao,
} = require('./dividas.js')

const AVALANCHE = 'avalanche'
const NEVE = 'bola-de-neve'

const divida = (nome, saldo, juros, minimo) => ({ nome, saldo, juros, minimo })

// Duas dívidas, R$ 600 por mês: A é a mais cara, B é a menor.
const DUAS = [divida('A', 1000, 0.1, 50), divida('B', 500, 0.02, 50)]

describe('simularQuitacao com duas dívidas', () => {
  // Avalanche (alvo A):
  // mês 1: A 1.100,00 e B 510,00; mínimos: A 1.050,00, B 460,00;
  //        sobra 500 em A: 550,00. Juros 110,00; pago 600,00.
  // mês 2: A 605,00 e B 469,20; mínimos: 555,00 e 419,20;
  //        sobra em A: 55,00. Juros 64,20; pago 600,00.
  // mês 3: A 60,50 e B 427,58; mínimos: A 10,50 e B 377,58;
  //        a sobra de 500 quita A (10,50) e B (377,58).
  //        Juros 13,88; pago 488,08.
  it('avalanche quita em 3 meses com R$ 188,08 de juros', () => {
    const r = simularQuitacao(DUAS, 600, AVALANCHE)
    expect(r).toMatchObject({
      quitado: true,
      meses: 3,
      totalJuros: 188.08,
      totalPago: 1688.08,
      abertas: [],
    })
    expect(r.linhaDoTempo).toEqual([
      { mes: 1, pago: 600, juros: 110, saldo: 1010, quitadas: [] },
      { mes: 2, pago: 600, juros: 64.2, saldo: 474.2, quitadas: [] },
      { mes: 3, pago: 488.08, juros: 13.88, saldo: 0, quitadas: ['A', 'B'] },
    ])
    expect(r.ordem).toEqual([
      { indice: 0, nome: 'A', mes: 3, juros: 160.5, pago: 1160.5 },
      { indice: 1, nome: 'B', mes: 3, juros: 27.58, pago: 527.58 },
    ])
  })

  // Bola de neve (alvo B):
  // mês 1: mínimos: A 1.050,00, B 460,00; a sobra quita B e os 40 que
  //        restam vão para A: 1.010,00. Juros 110,00.
  // mês 2: A 1.111,00; paga 600: 511,00. Juros 101,00.
  // mês 3: A 562,10; quita. Juros 51,10.
  it('bola de neve quita B primeiro e paga R$ 262,10 de juros', () => {
    const r = simularQuitacao(DUAS, 600, NEVE)
    expect(r).toMatchObject({ meses: 3, totalJuros: 262.1, totalPago: 1762.1 })
    expect(r.ordem.map((d) => [d.nome, d.mes])).toEqual([
      ['B', 1],
      ['A', 3],
    ])
    expect(r.linhaDoTempo.map((m) => m.saldo)).toEqual([1010, 511, 0])
  })

  it('não altera a lista recebida', () => {
    const copia = JSON.parse(JSON.stringify(DUAS))
    simularQuitacao(DUAS, 600, AVALANCHE)
    expect(DUAS).toEqual(copia)
  })
})

describe('simularQuitacao: demais casos', () => {
  // mês 1: 1.100 - 500 = 600; mês 2: 660 - 500 = 160; mês 3: 176.
  it('uma dívida dá o mesmo resultado nas duas estratégias', () => {
    const uma = [divida('A', 1000, 0.1, 100)]
    for (const estrategia of [AVALANCHE, NEVE]) {
      expect(simularQuitacao(uma, 500, estrategia)).toMatchObject({
        meses: 3,
        totalJuros: 176,
        totalPago: 1176,
      })
    }
  })

  // mês 1: mínimos A 100 e B 50; a sobra de 100 vai para B (menor saldo):
  // A 200, B 50. mês 2: mínimos quitam B e deixam A em 100; sobra 100.
  it('com juros zero quita pela soma dos saldos', () => {
    const zero = [divida('A', 300, 0, 100), divida('B', 200, 0, 50)]
    for (const estrategia of [AVALANCHE, NEVE]) {
      const r = simularQuitacao(zero, 250, estrategia)
      expect(r).toMatchObject({ meses: 2, totalJuros: 0, totalPago: 500 })
      expect(r.ordem.map((d) => d.nome)).toEqual(['B', 'A'])
    }
  })

  it('libera o mínimo da dívida quitada para a sobra', () => {
    // Orçamento igual à soma dos mínimos: A acaba no mês 1 e, do mês 2 em
    // diante, os R$ 100 dela reforçam B.
    const r = simularQuitacao(
      [divida('A', 100, 0, 100), divida('B', 500, 0, 100)],
      200,
      AVALANCHE,
    )
    expect(r.linhaDoTempo.map((m) => m.pago)).toEqual([200, 200, 200])
    expect(r.meses).toBe(3)
  })

  it('no empate total segue a ordem da lista', () => {
    const iguais = [divida('X', 500, 0.05, 50), divida('Y', 500, 0.05, 50)]
    const avalanche = simularQuitacao(iguais, 400, AVALANCHE)
    const neve = simularQuitacao(iguais, 400, NEVE)
    expect(avalanche.ordem[0].nome).toBe('X')
    expect(avalanche.ordem).toEqual(neve.ordem)
    expect(avalanche.totalJuros).toBe(neve.totalJuros)
  })

  it('desempata juros iguais pelo menor saldo e saldo igual pelo maior juros', () => {
    const mesmaTaxa = [divida('G', 900, 0.05, 10), divida('P', 300, 0.05, 10)]
    expect(simularQuitacao(mesmaTaxa, 400, AVALANCHE).ordem[0].nome).toBe('P')
    const mesmoSaldo = [divida('B', 500, 0.01, 10), divida('C', 500, 0.09, 10)]
    expect(simularQuitacao(mesmoSaldo, 400, NEVE).ordem[0].nome).toBe('C')
  })

  // O saldo informado decide: P (990) antes de G (1.000), ainda que com os
  // juros do primeiro mês P passe a dever mais.
  it('bola de neve escolhe pelo saldo antes dos juros do mês', () => {
    const d = [divida('G', 1000, 0, 0), divida('P', 990, 0.1, 0)]
    expect(simularQuitacao(d, 600, NEVE).ordem[0].nome).toBe('P')
  })

  it('bola de neve mantém o alvo até quitar', () => {
    // G começa maior que P, mas seu mínimo alto a deixaria menor no meio do
    // caminho. A sobra continua em P.
    const r = simularQuitacao(
      [divida('P', 1000, 0, 0), divida('G', 1100, 0, 400)],
      500,
      NEVE,
    )
    expect(r.ordem.map((d) => [d.nome, d.mes])).toEqual(
      [
        ['G', 3],
        ['P', 5],
      ].toSorted((a, b) => a[1] - b[1]),
    )
    expect(r.linhaDoTempo[0].saldo).toBe(1600)
  })

  it('limita o mínimo ao saldo com juros', () => {
    const r = simularQuitacao([divida('A', 100, 0.1, 500)], 110, AVALANCHE)
    expect(r).toMatchObject({ meses: 1, totalPago: 110, totalJuros: 10 })
  })

  it('recusa orçamento abaixo da soma dos mínimos', () => {
    const d = [divida('A', 1000, 0.1, 100), divida('B', 1000, 0.1, 100)]
    expect(() => simularQuitacao(d, 199.99, AVALANCHE)).toThrow(
      'O orçamento não cobre os mínimos',
    )
    expect(() => simularQuitacao(d, 200, AVALANCHE)).not.toThrow()
  })

  // Juros de 100 por mês e só 50 de pagamento: o saldo sempre cresce.
  it('informa a dívida que nunca quita', () => {
    const r = simularQuitacao([divida('A', 1000, 0.1, 50)], 50, AVALANCHE)
    expect(r.quitado).toBe(false)
    expect(r.meses).toBeNull()
    expect(r.ordem).toEqual([])
    expect(r.abertas[0].nome).toBe('A')
    expect(r.abertas[0].saldo).toBeGreaterThan(1000)
    expect(r.mesesSimulados).toBeLessThanOrEqual(600)
  })

  it('para no teto de meses quando o saldo não anda', () => {
    const r = simularQuitacao([divida('A', 1000, 0.1, 100)], 100, AVALANCHE)
    expect(r).toMatchObject({
      quitado: false,
      mesesSimulados: 600,
      totalJuros: 60000,
      totalPago: 60000,
    })
  })

  it('quita a dívida com mínimo abaixo dos juros quando a sobra chega', () => {
    const d = [divida('Cara', 500, 0.2, 200), divida('B', 1000, 0.1, 20)]
    expect(minimosAbaixoDosJuros(d)).toEqual([1])
    expect(simularQuitacao(d, 400, AVALANCHE).quitado).toBe(true)
  })

  it('recusa estratégia desconhecida', () => {
    expect(() => simularQuitacao(DUAS, 600, 'outra')).toThrow(RangeError)
  })

  it('soma os mínimos limitados ao saldo', () => {
    expect(
      somaDosMinimos([divida('A', 100, 0.1, 500), divida('B', 900, 0, 30)]),
    ).toBe(140)
  })
})

describe('simularQuitacao: arredondamento dos juros', () => {
  it('rounds half a cent up instead of losing it to binary noise', () => {
    // R$ 106,25 a 0,24% a.m. = R$ 0,255 de juros -> R$ 0,26.
    const r = simularQuitacao([divida('A', 106.25, 0.0024, 0)], 200, AVALANCHE)
    expect(r.totalJuros).toBe(0.26)
    expect(r.totalPago).toBe(106.51)
  })
})
