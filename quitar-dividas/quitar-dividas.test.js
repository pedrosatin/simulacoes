const {
  lerTaxa,
  lerValor,
  lerDividas,
  validarEntrada,
  compararEstrategias,
  resumirComparacao,
  montarAviso,
  resumirLinhaDoTempo,
} = require('./quitar-dividas.js')

const texto = (nome, saldo, juros, minimo) => ({ nome, saldo, juros, minimo })
const divida = (nome, saldo, juros, minimo, linha = 0) => ({
  linha,
  nome,
  saldo,
  juros,
  minimo,
})
const comparar = (dividas, orcamento) =>
  compararEstrategias({ dividas, orcamento })

describe('leitura dos campos', () => {
  it('lê taxas e valores preservando o sinal', () => {
    expect(lerTaxa('1,8')).toBe(1.8)
    expect(lerTaxa('1.8%')).toBe(1.8)
    expect(lerTaxa('-12')).toBe(-12)
    expect(lerTaxa('')).toBeNaN()
    expect(lerValor('1.234,56')).toBe(1234.56)
    expect(lerValor('-100')).toBe(-100)
    expect(lerValor('')).toBeNaN()
  })

  it('ignora linhas vazias e numera as sem nome pela posição', () => {
    const lidas = lerDividas([
      texto('', '', '', ''),
      texto('', '100,00', '1', '10,00'),
    ])
    expect(lidas).toEqual([divida('Dívida 2', 100, 1, 10, 1)])
  })
})

describe('validarEntrada', () => {
  const ok = divida('Cartão', 1000, 12, 100)
  const validar = (mudanca, orcamento = 500) =>
    validarEntrada({ dividas: [{ ...ok, ...mudanca }], orcamento })

  it('aceita a entrada válida', () => {
    expect(validar({})).toBeNull()
    expect(validar({ juros: 0, minimo: 0 })).toBeNull()
  })

  it.each([
    [{ saldo: -1000 }, 'balance', /saldo não pode ser negativo/],
    [{ juros: -1 }, 'rate', /juros não podem ser negativos/],
    [{ minimo: -1 }, 'minimum', /mínimo não pode ser negativo/],
    [{ saldo: 0 }, 'balance', /informe o saldo/],
    [{ saldo: NaN }, 'balance', /informe o saldo/],
    [{ juros: NaN }, 'rate', /informe os juros/],
    [{ juros: 51 }, 'rate', /informe os juros/],
    [{ minimo: NaN }, 'minimum', /informe o pagamento mínimo/],
  ])('recusa %o', (mudanca, campo, mensagem) => {
    const erro = validar(mudanca)
    expect(erro.campo).toBe(campo)
    expect(erro.mensagem).toMatch(mensagem)
  })

  it('exige ao menos uma dívida', () => {
    expect(validarEntrada({ dividas: [], orcamento: 1 }).mensagem).toBe(
      'Informe ao menos uma dívida.',
    )
  })

  it('valida o orçamento', () => {
    expect(validar({}, -500).mensagem).toMatch(/não pode ser negativo/)
    expect(validar({}, NaN).campo).toBe('budget')
    expect(validar({}, 99.99).mensagem).toMatch(
      /^O orçamento não cobre os mínimos/,
    )
  })
})

describe('resumo', () => {
  const duas = [divida('A', 1000, 10, 50), divida('B', 500, 2, 50, 1)]

  it('aponta a estratégia mais barata e a economia', () => {
    const resumo = resumirComparacao(comparar(duas, 600))
    expect(resumo.melhor).toBe('avalanche')
    expect(resumo.economia).toBe(74.02) // 262,10 - 188,08
    expect(resumo.manchete).toMatch(/A avalanche economiza R\$\s74,02/)
    expect(resumo.detalhe).toBe(
      'Ela quita tudo em 3 meses, o mesmo prazo da outra.',
    )
  })

  it('reconhece o empate', () => {
    const resumo = resumirComparacao(comparar([duas[0]], 600))
    expect(resumo.melhor).toBeNull()
    expect(resumo.manchete).toBe('As duas estratégias pagam os mesmos juros')
  })

  it('avisa quando nada quita', () => {
    const comparacao = comparar([divida('A', 1000, 10, 50)], 50)
    expect(resumirComparacao(comparacao).manchete).toBe(
      'Com este orçamento, as dívidas não são quitadas',
    )
    const aviso = montarAviso(comparacao)
    expect(aviso).toMatch(/Na avalanche, não quita em 600 meses: A\./)
    expect(aviso).toMatch(/menor que os juros do primeiro mês em: A\./)
  })

  it('não gera aviso quando os mínimos cobrem os juros', () => {
    expect(montarAviso(comparar([divida('A', 1000, 1, 50)], 200))).toBe('')
  })

  it('resume por mês até 24 meses e por ano acima disso', () => {
    const mes = (saldo, quitadas = []) => ({
      pago: 10.1,
      juros: 0.1,
      saldo,
      quitadas,
    })
    expect(resumirLinhaDoTempo(Array(24).fill(mes(1))).porAno).toBe(false)
    const longa = [...Array(24).fill(mes(1)), mes(0, ['A'])]
    const { porAno, linhas } = resumirLinhaDoTempo(longa)
    expect(porAno).toBe(true)
    expect(linhas).toHaveLength(3)
    expect(linhas[0]).toMatchObject({ periodo: 1, pago: 121.2, juros: 1.2 })
    expect(linhas[2]).toMatchObject({ periodo: 3, saldo: 0, quitadas: ['A'] })
  })
})
