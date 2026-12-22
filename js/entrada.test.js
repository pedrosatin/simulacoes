const { simularEntrada } = require('./entrada.js')

const DATA_BASE = new Date(2026, 11, 21)

const BASE = {
  preco: 100000,
  disponivel: 80000,
  reserva: 20000,
  taxaMensal: 0.0149,
  prazo: 48,
  cdiAnual: 0.149,
  percentualCDI: 1,
  dataCompra: DATA_BASE,
}

describe('simularEntrada', () => {
  it('recomenda a entrada máxima quando o financiamento custa mais que o rendimento', () => {
    const r = simularEntrada(BASE)
    expect(r.viavel).toBe(true)
    expect(r.motivo).toBeNull()
    expect(r.limites).toEqual({
      minimo: 0,
      maximo: 60000,
      minimoPor: 'nenhuma',
      maximoPor: 'reserva',
    })
    expect(r.recomendada.entrada).toBe(60000)
    expect(r.recomendada.entradaPct).toBeCloseTo(0.6, 6)
    expect(r.recomendada.financiado).toBe(40000)
    expect(r.recomendada.sobraInvestida).toBe(20000)
    expect(r.recomendada.parcela).toBe(1210.3)
    expect(r.recomendada.iof).toBe(1289.74)
    expect(r.recomendada.custoHoje).toBe(105931.19)
    expect(r.recomendada.aVista).toBe(false)
    expect(r.aVista).toBeNull()
    expect(r.economiaPorMil).toBeCloseTo(148.37, 1)
    expect(r.taxaEquilibrioMensal).toBeCloseTo(0.0086, 3)
  })

  it('bate com a referência sem IOF/tarifas em economiaPorMil e taxaEquilibrioMensal', () => {
    const r = simularEntrada({ ...BASE, incluirIOF: false })
    expect(r.economiaPorMil).toBeCloseTo(112.32, 0)
    expect(r.taxaEquilibrioMensal).toBeCloseTo(0.01, 3)
  })

  it('recomenda a entrada mínima quando a taxa é zero', () => {
    const r = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      entradaMinimaPct: 0.2,
    })
    expect(r.viavel).toBe(true)
    expect(r.limites.minimo).toBe(20000)
    expect(r.limites.minimoPor).toBe('banco')
    expect(r.recomendada.entrada).toBe(20000)
    expect(r.recomendada.custoHoje).toBeLessThan(r.maxima.custoHoje)
    expect(r.economiaPorMil).toBeLessThan(0)
  })

  it('recomenda o limiar do degrau quando a taxa menor torna o meio ótimo', () => {
    const r = simularEntrada({
      ...BASE,
      degrau: { aPartirDePct: 0.5, taxaMensal: 0 },
    })
    expect(r.viavel).toBe(true)
    expect(r.recomendada.entrada).toBe(50000)
    expect(r.recomendada.taxaMensal).toBe(0)
    expect(r.recomendada.custoHoje).toBeLessThan(r.minima.custoHoje)
    expect(r.recomendada.custoHoje).toBeLessThan(r.maxima.custoHoje)
  })

  it('recomenda pagar à vista quando o desconto vence o financiamento', () => {
    const r = simularEntrada({
      ...BASE,
      disponivel: 120000,
      reserva: 20000,
      taxaMensal: 0,
      descontoAVista: 0.25,
    })
    expect(r.viavel).toBe(true)
    expect(r.aVista).not.toBeNull()
    expect(r.aVista.entrada).toBe(75000)
    expect(r.aVista.sobraInvestida).toBe(45000)
    expect(r.recomendada.aVista).toBe(true)
    expect(r.recomendada.custoHoje).toBe(75000)
  })

  it('respeita parcela máxima e reserva como limites', () => {
    const r = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      parcelaMaxima: 1500,
    })
    expect(r.viavel).toBe(true)
    expect(r.limites.minimoPor).toBe('parcela')
    expect(r.limites.maximoPor).toBe('reserva')
    expect(r.recomendada.entrada).toBe(r.limites.minimo)
    expect(r.recomendada.parcela).toBeLessThanOrEqual(1500)
  })

  it('identifica disponivel como limite quando não há reserva', () => {
    const r = simularEntrada({ ...BASE, disponivel: 50000, reserva: 0 })
    expect(r.viavel).toBe(true)
    expect(r.limites.maximo).toBe(50000)
    expect(r.limites.maximoPor).toBe('disponivel')
  })

  it('retorna viavel false sem lançar quando inviável', () => {
    const reservaMaior = simularEntrada({
      ...BASE,
      disponivel: 10000,
      reserva: 20000,
    })
    expect(reservaMaior.viavel).toBe(false)
    expect(reservaMaior.motivo).toMatch(/reserva/i)

    const bancoInviavel = simularEntrada({
      ...BASE,
      disponivel: 30000,
      reserva: 20000,
      entradaMinimaPct: 0.2,
    })
    expect(bancoInviavel.viavel).toBe(false)
    expect(bancoInviavel.motivo).toMatch(/entrada mínima/i)

    const parcelaInviavel = simularEntrada({
      ...BASE,
      disponivel: 30000,
      reserva: 20000,
      parcelaMaxima: 500,
    })
    expect(parcelaInviavel.viavel).toBe(false)
    expect(parcelaInviavel.motivo).toMatch(/parcela máxima/i)
  })

  it('no empate abaixo de R$ 1, prefere a menor entrada', () => {
    const base = simularEntrada({ ...BASE, incluirIOF: false })
    const r = simularEntrada({
      ...BASE,
      incluirIOF: false,
      taxaMensal: base.taxaEquilibrioMensal,
    })
    expect(r.viavel).toBe(true)
    expect(r.recomendada.entrada).toBe(r.limites.minimo)
  })

  it('aceita curva mensal de CDI via cdiPorMes', () => {
    const curva = Array.from({ length: 48 }, () => 0.12)
    const r = simularEntrada({ ...BASE, cdiPorMes: curva })
    expect(r.viavel).toBe(true)
    expect(r.recomendada.custoHoje).toBeGreaterThan(
      simularEntrada(BASE).recomendada.custoHoje,
    )
  })

  it('monta pontos ordenados, sem duplicatas e contendo a recomendada', () => {
    const r = simularEntrada({
      ...BASE,
      disponivel: 130000,
      reserva: 20000,
      entradaMinimaPct: 0.2,
      degrau: { aPartirDePct: 0.45, taxaMensal: 0.0099 },
    })
    expect(r.viavel).toBe(true)
    const chaves = r.pontos.map(
      (p) => `${p.aVista ? 'V' : 'F'}:${Math.round(p.entrada * 100)}`,
    )
    expect(new Set(chaves).size).toBe(chaves.length)
    expect(r.pontos.some((p) => p.entrada === 45000 && !p.aVista)).toBe(true)
    expect(r.pontos.at(-1).aVista).toBe(true)
    for (let i = 1; i < r.pontos.length; i++) {
      if (!r.pontos[i].aVista) {
        expect(r.pontos[i].entrada).toBeGreaterThan(r.pontos[i - 1].entrada)
      }
    }
  })
})

describe('simularEntrada: regressões da revisão', () => {
  it('não recomenda financiamento residual quando dá para pagar à vista', () => {
    const r = simularEntrada({ ...BASE, disponivel: 120000, reserva: 0 })
    expect(r.limites.maximo).toBe(99000)
    expect(r.limites.maximoPor).toBe('preco')
    expect(r.recomendada.aVista).toBe(true)
    expect(r.recomendada.custoHoje).toBe(100000)
    expect(r.pontos.every((p) => p.aVista || p.financiado >= 1000)).toBe(true)
  })

  it('respeita a parcela máxima também na última parcela', () => {
    const r = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      parcelaMaxima: 2148.43,
    })
    expect(r.viavel).toBe(true)
    expect(r.recomendada.parcelaMaior).toBeLessThanOrEqual(2148.43)
    for (const p of r.pontos) {
      expect(p.parcelaMaior).toBeLessThanOrEqual(2148.43)
    }
  })

  it('recusa degrau com taxa maior que a principal', () => {
    const r = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      degrau: { aPartirDePct: 0.5, taxaMensal: 0.05 },
      entradaMinimaPct: 0.5,
      parcelaMaxima: 2100,
    })
    expect(r.viavel).toBe(false)
    expect(r.motivo).toMatch(/menor ou igual à taxa principal/)
  })

  it('explica a economia pela taxa da opção recomendada', () => {
    const comDegrau = simularEntrada({
      ...BASE,
      degrau: { aPartirDePct: 0.5, taxaMensal: 0.012 },
    })
    const soTaxaDoDegrau = simularEntrada({ ...BASE, taxaMensal: 0.012 })
    expect(comDegrau.recomendada.entrada).toBe(60000)
    expect(comDegrau.taxaReferenciaMensal).toBe(0.012)
    expect(comDegrau.economiaPorMil).toBeCloseTo(
      soTaxaDoDegrau.economiaPorMil,
      2,
    )
  })

  it('não inventa taxa de equilíbrio quando o IOF pesa mais mesmo a 0%', () => {
    const r = simularEntrada({
      ...BASE,
      prazo: 1,
      taxaMensal: 0,
      cdiAnual: 0.05,
    })
    expect(r.economiaPorMil).toBeGreaterThan(0)
    expect(r.taxaEquilibrioMensal).toBeNull()
  })

  it('acha a menor entrada que cabe mesmo com a última parcela oscilando', () => {
    const comBanco = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      entradaMinimaPct: 0.07,
      parcelaMaxima: 1998.2,
    })
    expect(comBanco.limites.minimo).toBe(7000.01)
    expect(comBanco.recomendada.parcelaMaior).toBeLessThanOrEqual(1998.2)
    expect(
      comBanco.pontos.every((p) => p.aVista || p.parcelaMaior <= 1998.2),
    ).toBe(true)

    const pouco = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      parcelaMaxima: 2148.43,
      disponivel: 20001,
    })
    expect(pouco.viavel).toBe(true)
    expect(pouco.recomendada.entrada).toBe(0.18)
    expect(pouco.recomendada.parcelaMaior).toBeLessThanOrEqual(2148.43)
  })

  it('considera o arredondamento do valor financiado na parcela máxima', () => {
    const r = simularEntrada({
      ...BASE,
      preco: 99996.65,
      disponivel: 20000,
      reserva: 20000,
      parcelaMaxima: 3025.64,
    })
    expect(r.viavel).toBe(true)
    expect(r.recomendada.entrada).toBe(0)
    expect(r.recomendada.parcelaMaior).toBe(3025.64)
  })

  it('a entrada máxima mostrada também respeita a parcela máxima', () => {
    const r = simularEntrada({
      ...BASE,
      taxaMensal: 0,
      parcelaMaxima: 2148.43,
      disponivel: 20001,
    })
    expect(r.maxima.parcelaMaior).toBeLessThanOrEqual(2148.43)
    expect(r.maxima.entrada).toBe(0.88)
  })
})
