const {
  PARIDADE_REFERENCIA,
  lerNumero,
  custoPorKm,
  precoEquilibrio,
  compararCombustiveis,
  validarEntrada,
  resumir,
} = require('./alcool-ou-gasolina.js')

const CARRO = {
  precoEtanol: 4.2,
  precoGasolina: 6.3,
  consumoEtanol: 8.4,
  consumoGasolina: 12,
}

describe('custo por km e equilíbrio', () => {
  it('divide o preço do litro pelo consumo', () => {
    expect(custoPorKm(4.2, 8.4)).toBeCloseTo(0.5, 12)
    expect(custoPorKm(6.3, 12)).toBeCloseTo(0.525, 12)
  })

  it('acha o preço do etanol que empata', () => {
    // 6,30 × 8,4 ÷ 12 = 4,41
    expect(precoEquilibrio(6.3, 8.4, 12)).toBeCloseTo(4.41, 12)
  })

  it('compara pelo consumo e calcula a economia', () => {
    const r = compararCombustiveis({ ...CARRO, tanque: 50, kmMes: 1000 })
    expect(r.porConsumo).toBe(true)
    expect(r.melhor).toBe('etanol')
    expect(r.economia.porKm).toBeCloseTo(0.025, 12)
    // 50 l × 8,4 km/l = 420 km; 420 × 0,025 = 10,50
    expect(r.economia.autonomia).toBeCloseTo(420, 9)
    expect(r.economia.porTanque).toBeCloseTo(10.5, 9)
    expect(r.economia.porMes).toBeCloseTo(25, 9)
  })

  it('prefere a gasolina acima do equilíbrio', () => {
    const r = compararCombustiveis({ ...CARRO, precoEtanol: 4.5, tanque: 50 })
    expect(r.melhor).toBe('gasolina')
    // 50 × 12 = 600 km; 600 × (4,5/8,4 − 0,525) = 6,43
    expect(r.economia.porTanque).toBeCloseTo(6.4286, 4)
    expect(r.economia.porMes).toBeNull()
  })

  it('empata no preço de equilíbrio', () => {
    const r = compararCombustiveis({ ...CARRO, precoEtanol: 4.41, tanque: 50 })
    expect(r.melhor).toBeNull()
    expect(r.economia.porKm).toBe(0)
    expect(r.economia.porTanque).toBeNull()
  })

  it('com consumos iguais, o equilíbrio é o preço da gasolina', () => {
    const r = compararCombustiveis({
      precoEtanol: 6,
      precoGasolina: 6.3,
      consumoEtanol: 10,
      consumoGasolina: 10,
    })
    expect(r.equilibrio).toBe(6.3)
    expect(r.melhor).toBe('etanol')
    expect(r.economia.porKm).toBeCloseTo(0.03, 12)
  })
})

describe('regra dos 70%, sem o consumo', () => {
  const sem = (precoEtanol) =>
    compararCombustiveis({ precoEtanol, precoGasolina: 6, tanque: 50 })

  it('usa 70% do preço da gasolina como teto do etanol', () => {
    expect(PARIDADE_REFERENCIA).toBe(0.7)
    const r = sem(4)
    expect(r.porConsumo).toBe(false)
    expect(r.equilibrio).toBeCloseTo(4.2, 12)
    expect(r.melhor).toBe('etanol')
    expect(r.custo).toBeNull()
    expect(r.economia).toBeNull()
  })

  it('prefere a gasolina acima de 70% e empata em 70%', () => {
    expect(sem(4.3).melhor).toBe('gasolina')
    // 4,2 ÷ 6 dá 0,7000000000000001 em ponto flutuante.
    expect(sem(4.2).melhor).toBeNull()
  })

  it('explica a referência na nota', () => {
    expect(resumir(sem(4)).manchete).toBe('Abasteça com etanol')
    expect(resumir(sem(4)).nota).toContain('referência de 70%')
    expect(resumir(sem(4.2)).manchete).toBe('Tanto faz: os dois empatam')
  })
})

describe('entrada', () => {
  const valida = { ...CARRO, tanque: null, kmMes: null }

  it('lê vírgula ou ponto e recusa negativo', () => {
    expect(lerNumero('9,5')).toBe(9.5)
    expect(lerNumero('9.5')).toBe(9.5)
    expect(lerNumero('1.000')).toBe(1000)
    expect(lerNumero('1.200,5')).toBe(1200.5)
    expect(lerNumero('-9')).toBeNaN()
    expect(lerNumero('')).toBeNaN()
  })

  it('aceita consumo, tanque e quilometragem em branco', () => {
    expect(validarEntrada(valida)).toBeNull()
    expect(
      validarEntrada({ ...valida, consumoEtanol: null, consumoGasolina: null }),
    ).toBeNull()
  })

  it.each([
    [{ precoEtanol: NaN }, 'precoEtanol'],
    [{ precoGasolina: 0 }, 'precoGasolina'],
    [{ precoGasolina: 101 }, 'precoGasolina'],
    [{ consumoEtanol: 0 }, 'consumoEtanol'],
    [{ consumoGasolina: null }, 'consumoGasolina'],
    [{ tanque: 1e9 }, 'tanque'],
    [{ kmMes: NaN }, 'kmMes'],
  ])('recusa %p', (valores, campo) => {
    expect(validarEntrada({ ...valida, ...valores }).campo).toBe(campo)
  })
})
