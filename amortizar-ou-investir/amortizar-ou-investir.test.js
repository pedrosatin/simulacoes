/**
 * Funções puras da página Amortizar ou investir: leitura, validação e
 * manchete. A conta dos caminhos está em js/amortizar.test.js.
 */
const {
  lerTaxa,
  lerTaxaComSinal,
  lerValor,
  taxaMensalInformada,
  validarEntrada,
  calcular,
  manchete,
  descreverPrazo,
} = require('./amortizar-ou-investir.js')

const HOJE = new Date(2026, 11, 4)

const VALIDO = {
  saldo: 10000,
  taxa: 1,
  periodo: 'mes',
  convencao: 'efetiva',
  prazo: 12,
  sistema: 'sac',
  extraUnico: 3000,
  mesExtra: 3,
  extraMensal: 0,
  percentualCDI: 100,
  cdi: 13.65,
  isento: false,
  tr: 0,
}

describe('leitura dos campos', () => {
  it('lê taxas com vírgula ou ponto e preserva o sinal', () => {
    expect(lerTaxa('10,5')).toBe(10.5)
    expect(lerTaxa('10.5')).toBe(10.5)
    expect(lerTaxa('abc')).toBeNaN()
    expect(lerTaxaComSinal('-2')).toBe(-2)
    expect(lerTaxaComSinal('', 0)).toBe(0)
  })

  it('valor vazio é zero e o sinal negativo fica', () => {
    expect(lerValor('')).toBe(0)
    expect(lerValor('3.000,00')).toBe(3000)
    expect(lerValor('-3.000,00')).toBe(-3000)
  })

  it('taxa anual efetiva ou nominal', () => {
    expect(taxaMensalInformada(12, 'ano', 'nominal')).toBeCloseTo(0.01, 12)
    expect(taxaMensalInformada(12, 'ano', 'efetiva')).toBeCloseTo(0.009489, 6)
  })
})

describe('validarEntrada', () => {
  it('aceita a entrada válida', () => {
    expect(validarEntrada(VALIDO)).toBeNull()
  })

  it.each([
    [{ saldo: -1 }, 'balance', /negativo/],
    [{ extraUnico: -10 }, 'oneOff', /negativo/],
    [{ extraMensal: -10 }, 'monthly', /negativo/],
    [{ tr: -0.1 }, 'trRate', /negativa/],
    [{ cdi: -1 }, 'cdi', /negativo/],
    [{ saldo: NaN }, 'balance', /Informe o saldo/],
    [{ saldo: 2e8 }, 'balance', /100 milhões/],
    [{ extraMensal: 2e8 }, 'monthly', /100 milhões/],
    [{ taxa: 20 }, 'rate', /15% ao mês/],
    [{ prazo: 421 }, 'term', /de 1 a 420/],
    [{ prazo: 1.5 }, 'term', /de 1 a 420/],
    [{ extraUnico: 0 }, 'oneOff', /valor único, o valor por mês/],
    [{ mesExtra: 13 }, 'oneOffMonth', /de 1 a 12/],
    [{ percentualCDI: 0 }, 'cdiPercent', /rentabilidade/],
    [{ percentualCDI: 500 }, 'cdiPercent', /acima de 0 e até 300%/],
    [{ cdi: 0 }, 'cdi', /CDI ao ano/],
    [{ tr: 5 }, 'trRate', /de 0 a 2%/],
  ])('recusa %o', (mudanca, campo, mensagem) => {
    const erro = validarEntrada({ ...VALIDO, ...mudanca })
    expect(erro.campo).toBe(campo)
    expect(erro.mensagem).toMatch(mensagem)
  })

  it('aceita só o extra mensal, sem olhar o mês do valor único', () => {
    expect(
      validarEntrada({
        ...VALIDO,
        extraUnico: 0,
        mesExtra: NaN,
        extraMensal: 200,
      }),
    ).toBeNull()
  })
})

describe('calcular e manchete', () => {
  it('caso de referência: reduzir o prazo vence por R$ 11,46', () => {
    const r = calcular(VALIDO, HOJE)
    expect(r.taxaMensal).toBe(0.01)
    expect(r.vencedor).toBe('prazo')
    expect(manchete(r).replace(/\s+/g, ' ')).toBe(
      'Amortizar reduzindo o prazo deixa R$ 11,46 a mais que amortizar reduzindo a parcela',
    )
  })

  it('empate vira frase de empate', () => {
    const r = calcular(VALIDO, HOJE)
    expect(manchete({ ...r, diferenca: 0 })).toMatch(/empatam$/)
  })

  it('os três empatados viram "Os três caminhos empatam"', () => {
    // O único extra cai no mês da última parcela: nada a amortizar e nada a
    // render, os três ficam com R$ 3.000,00.
    const r = calcular({ ...VALIDO, extraUnico: 3000, mesExtra: 12 }, HOJE)
    expect(r.ranking.map((c) => c.patrimonio)).toEqual([3000, 3000, 3000])
    expect(manchete(r)).toBe('Os três caminhos empatam')
  })

  it('descreve o prazo final', () => {
    expect(descreverPrazo(9, 12)).toEqual({
      mes: 'mês 9',
      antes: '3 meses antes',
    })
    expect(descreverPrazo(11, 12).antes).toBe('1 mês antes')
    expect(descreverPrazo(12, 12)).toEqual({ mes: 'mês 12', antes: '' })
  })
})
