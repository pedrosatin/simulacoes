const {
  MES_MINIMO,
  somarMeses,
  montarSerie,
  buscarSerie,
  fatorAcumulado,
  corrigirValor,
  reajusteReal,
  lerPercentual,
  validarEntrada,
  textoPeriodo,
} = require('./correcao-inflacao.js')
const { limparCacheBCB } = require('../js/financeiro.js')

// 1% em fev, 2% em mar e −0,5% em abr. O índice de jan (10%) não pode entrar
// numa conta que começa em janeiro.
const SERIE = montarSerie([
  { data: '01/01/2025', valor: 10 },
  { data: '01/02/2025', valor: 1 },
  { data: '01/03/2025', valor: 2 },
  { data: '01/04/2025', valor: -0.5 },
])

describe('somarMeses', () => {
  it('atravessa a virada do ano nos dois sentidos', () => {
    expect(somarMeses('2025-12', 1)).toBe('2026-01')
    expect(somarMeses('2026-01', -1)).toBe('2025-12')
    expect(somarMeses('2026-10', -12)).toBe('2025-10')
  })
})

describe('montarSerie', () => {
  it('indexa por mês e aponta o último publicado', () => {
    expect(SERIE.ultimo).toBe('2025-04')
    expect(SERIE.variacoes.get('2025-03')).toBe(2)
  })
})

describe('fatorAcumulado', () => {
  it('compõe três meses, sem o índice do mês inicial', () => {
    // 1,01 × 1,02 × 0,995 = 1,025049
    const r = fatorAcumulado(SERIE.variacoes, '2025-01', '2025-04')
    expect(r.fator).toBeCloseTo(1.025049, 12)
    expect(r).toMatchObject({
      meses: 3,
      primeiro: '2025-02',
      ultimo: '2025-04',
    })
  })

  it('conta só o mês final quando o período é de um mês', () => {
    const r = fatorAcumulado(SERIE.variacoes, '2025-02', '2025-03')
    expect(r.fator).toBeCloseTo(1.02, 12)
    expect(textoPeriodo(r)).toBe('Conta o índice de mar/2025.')
  })

  it('recusa período sem índice publicado', () => {
    expect(() => fatorAcumulado(SERIE.variacoes, '2025-02', '2025-05')).toThrow(
      'Não há índice publicado para 05/2025.',
    )
  })

  it('recusa buraco no meio da série em vez de pular o mês', () => {
    const furada = new Map(SERIE.variacoes)
    furada.delete('2025-03')
    expect(() => fatorAcumulado(furada, '2025-01', '2025-04')).toThrow(
      '03/2025',
    )
  })

  it.each([
    ['2025-03', '2025-03'],
    ['2025-04', '2025-02'],
  ])('recusa período de %s a %s', (inicio, fim) => {
    expect(() => fatorAcumulado(SERIE.variacoes, inicio, fim)).toThrow(
      'O mês final precisa vir depois do inicial.',
    )
  })

  it('reproduz a Calculadora do Cidadão com a data inicial um mês antes', () => {
    // IPCA (SGS 433) de 02/2025 a 01/2026. A Calculadora do Cidadão, de
    // 02/2025 a 01/2026, dá fator 1,04441350 (sete casas e um zero).
    const ipca = [
      1.31, 0.56, 0.43, 0.26, 0.24, 0.26, -0.11, 0.48, 0.09, 0.18, 0.33, 0.33,
    ]
    const variacoes = new Map(ipca.map((v, i) => [somarMeses('2025-02', i), v]))
    const { fator, meses } = fatorAcumulado(variacoes, '2025-01', '2026-01')

    expect(meses).toBe(12)
    expect(fator.toFixed(7)).toBe('1.0444135')
  })
})

describe('corrigirValor', () => {
  it('corrige o valor e mede a perda de poder de compra', () => {
    const r = corrigirValor(1000, 1.25)
    expect(r.corrigido).toBe(1250)
    expect(r.diferenca).toBe(250)
    expect(r.inflacao).toBeCloseTo(0.25, 12)
    expect(r.perdaPoder).toBeCloseTo(0.2, 12)
    expect(r.poderDeCompra).toBe(800)
  })

  it('na deflação o valor encolhe e o poder de compra sobe', () => {
    const r = corrigirValor(1000, 0.8)
    expect(r.corrigido).toBe(800)
    expect(r.perdaPoder).toBeCloseTo(-0.25, 12)
  })
})

describe('reajusteReal', () => {
  it('ganho real positivo: 1100 sobre 1000 com 5% de inflação', () => {
    // 1,10 / 1,05 − 1 = 4,7619%
    const r = reajusteReal(1000, 1100, 1.05)
    expect(r.situacao).toBe('ganho')
    expect(r.ganhoReal).toBeCloseTo(0.047619047619, 10)
    expect(r.reposicao).toBeCloseTo(1050, 10)
    expect(r.diferenca).toBeCloseTo(50, 10)
    expect(r.nominal).toBeCloseTo(0.1, 10)
  })

  it('perda real: 1030 sobre 1000 com 5% de inflação', () => {
    // 1,03 / 1,05 − 1 = −1,9048%
    const r = reajusteReal(1000, 1030, 1.05)
    expect(r.situacao).toBe('perda')
    expect(r.ganhoReal).toBeCloseTo(-0.019047619048, 10)
    expect(r.diferenca).toBeCloseTo(-20, 10)
  })

  it('empata quando o novo é a reposição no centavo', () => {
    // 1000 × 1,025049 = 1025,049
    const r = reajusteReal(1000, 1025.05, 1.025049)
    expect(r.situacao).toBe('empate')
    expect(r.ganhoReal).toBe(0)
  })
})

describe('lerPercentual', () => {
  it.each([
    ['4,5', 4.5],
    ['−1,20', -1.2],
    ['-1,20', -1.2],
    ['12%', 12],
    ['1.234,5', 1234.5],
  ])('lê %s', (texto, esperado) => {
    expect(lerPercentual(texto)).toBe(esperado)
  })

  it.each(['', 'abc', '4.5', '1,2,3'])('recusa "%s"', (texto) => {
    expect(lerPercentual(texto)).toBeNaN()
  })
})

describe('validarEntrada', () => {
  const base = {
    modo: 'corrigir',
    valor: 1000,
    valorNovo: 0,
    inicio: '2025-01',
    fim: '2025-04',
    ultimo: '2025-04',
  }

  it('aceita uma entrada completa', () => {
    expect(validarEntrada(base)).toBeNull()
  })

  it.each([
    [{ valor: -1 }, 'ciValor', 'negativo'],
    [{ valor: 0 }, 'ciValor', 'Informe o valor'],
    [{ valor: 2e12 }, 'ciValor', 'trilhão'],
    [{ modo: 'reajuste', valorNovo: -5 }, 'ciValorNovo', 'negativo'],
    [{ modo: 'reajuste' }, 'ciValorNovo', 'valor novo'],
    [{ inicio: '1994-06' }, 'ciInicioMes', '07/1994'],
    [{ fim: '2025-05' }, 'ciFimMes', 'índice até 04/2025'],
    [{ fim: '2025-01' }, 'ciFimMes', 'depois do inicial'],
    [{ ultimo: undefined, fim: '2999-01' }, 'ciFimMes', 'futuro'],
  ])('recusa %o', (mudanca, campo, trecho) => {
    const erro = validarEntrada({ ...base, ...mudanca })
    expect(erro.campo).toBe(campo)
    expect(erro.mensagem).toContain(trecho)
  })
})

describe('buscarSerie', () => {
  let originalFetch
  let warnSpy

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 4, 10) })
    limparCacheBCB()
    originalFetch = global.fetch
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.useRealTimers()
    global.fetch = originalFetch
    warnSpy.mockRestore()
  })

  it.each([
    ['ipca', 433],
    ['inpc', 188],
    ['igpm', 28655],
  ])('pede o %s (série %i) desde o início do Real', async (indice, codigo) => {
    global.fetch = jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve([{ data: '01/10/2026', valor: '0.14' }]),
      }),
    )

    const serie = await buscarSerie(indice)

    expect(MES_MINIMO).toBe('1994-07')
    expect(global.fetch.mock.calls[0][0]).toBe(
      `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=01/07/1994&dataFinal=04/12/2026`,
    )
    expect(serie.ultimo).toBe('2026-10')
  })

  it('rejeita quando a API falha', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('Network error')))
    await expect(buscarSerie('ipca')).rejects.toThrow('Network error')
  })
})
