const {
  REFERENCIA,
  prazoEmDias,
  simularRendaFixa,
  validarEntrada,
  buscarTaxas,
  textoEquivalencia,
} = require('./renda-fixa.js')
const { limparCacheBCB } = require('../js/financeiro.js')

// Cenário das contas à mão: R$ 10.000, CDI, Selic over e prefixado de 10%
// ao ano. Com 365 dias corridos, a conta usa 252 dias úteis, um ano exato
// na base 252: tudo que rende 10% ao ano dá R$ 1.000 brutos.
const BASE = {
  valor: 10000,
  dias: 365,
  cdi: 0.1,
  selicMeta: 0.1,
  selicOver: 0.1,
  tr: 0,
  ipca: 0,
  cdbPct: 1,
  prefixado: 0.1,
  ipcaReal: 0.05,
  lciPct: 0.9,
}

const produto = (resultado, id) => resultado.produtos.find((p) => p.id === id)

describe('prazoEmDias', () => {
  it('conta 30 dias por mês', () => {
    expect(prazoEmDias(6, 'meses')).toBe(180)
    expect(prazoEmDias(7, 'meses')).toBe(210)
    expect(prazoEmDias(45, 'dias')).toBe(45)
    expect(prazoEmDias('', 'dias')).toBe(0)
  })
})

describe('simularRendaFixa: 1 ano, contas à mão', () => {
  const r = simularRendaFixa(BASE)

  it('usa 252 dias úteis, IR de 17,5% e nenhum IOF', () => {
    expect(r.diasUteis).toBe(252)
    expect(r.aliquotaIR).toBe(0.175)
    expect(r.aliquotaIOF).toBe(0)
  })

  it('CDB 100% do CDI: 1.000 brutos, 175 de IR, 825 líquidos (8,25% a.a.)', () => {
    const cdb = produto(r, 'cdb')
    expect(cdb.bruto).toBeCloseTo(1000, 8)
    expect(cdb.iof).toBe(0)
    expect(cdb.ir).toBeCloseTo(175, 8)
    expect(cdb.custodia).toBe(0)
    expect(cdb.liquido).toBeCloseTo(825, 8)
    expect(cdb.montante).toBeCloseTo(10825, 8)
    expect(cdb.rentabilidadeAA).toBeCloseTo(0.0825, 10)
  })

  it('prefixado de 10% empata com o CDB de 100% de um CDI de 10%', () => {
    expect(produto(r, 'prefixado').liquido).toBeCloseTo(825, 8)
  })

  it('IPCA + 5% com IPCA zero: 500 brutos e 412,50 líquidos', () => {
    const ipca = produto(r, 'ipca')
    expect(ipca.bruto).toBeCloseTo(500, 8)
    expect(ipca.ir).toBeCloseTo(87.5, 8)
    expect(ipca.liquido).toBeCloseTo(412.5, 8)
  })

  it('IPCA + 5% com IPCA de 4%: (1,05 × 1,04 − 1) = 9,2% brutos', () => {
    const ipca = produto(simularRendaFixa({ ...BASE, ipca: 0.04 }), 'ipca')
    expect(ipca.bruto).toBeCloseTo(920, 8)
    expect(ipca.liquido).toBeCloseTo(920 * 0.825, 8)
  })

  it('LCI de 90% do CDI: sem IR, (1 + 0,9 d)^252 − 1, com d = 1,1^(1/252) − 1', () => {
    // d = 0,000378286...; 10.000 × [(1 + 0,9 d)^252 − 1] = 895,6745
    const lci = produto(r, 'lci')
    expect(lci.bruto).toBeCloseTo(895.6745, 4)
    expect(lci.ir).toBe(0)
    expect(lci.liquido).toBeCloseTo(895.6745, 4)
    expect(lci.disponivel).toBe(true)
  })

  it('Tesouro Selic: custódia de 0,20% só sobre o saldo médio acima de R$ 10 mil', () => {
    // Saldo médio = 10.000 + 1.000 ÷ 2 = 10.500; excedente 500;
    // custódia = 0,002 × 365/365 × 500 = 1,00. Líquido = 1.000 − 175 − 1.
    const tesouro = produto(r, 'tesouro')
    expect(tesouro.bruto).toBeCloseTo(1000, 8)
    expect(tesouro.ir).toBeCloseTo(175, 8)
    expect(tesouro.custodia).toBeCloseTo(1, 8)
    expect(tesouro.liquido).toBeCloseTo(824, 8)
  })

  it('Tesouro Selic até R$ 10 mil de saldo médio não paga custódia', () => {
    // 9.000 aplicados, 900 brutos: saldo médio de 9.450.
    const tesouro = produto(
      simularRendaFixa({ ...BASE, valor: 9000 }),
      'tesouro',
    )
    expect(tesouro.custodia).toBe(0)
  })

  it('poupança com Selic acima de 8,5%: 12 aniversários de 0,5% sem IR', () => {
    // 365 dias têm 12 aniversários; 1,005^12 − 1 = 6,16778%.
    const poupanca = produto(r, 'poupanca')
    expect(poupanca.bruto).toBeCloseTo(616.7781, 4)
    expect(poupanca.ir).toBe(0)
    expect(poupanca.iof).toBe(0)
  })

  it('aponta a LCI como melhor e calcula a equivalência', () => {
    // LCI: 895,67 líquidos, contra 825 do CDB e 824 do Tesouro.
    expect(r.melhor.id).toBe('lci')
    // 90% ÷ (1 − 0,175) = 109,0909% do CDI
    expect(r.equivalencia.cdbPct).toBeCloseTo(1.090909, 6)
  })
})

describe('simularRendaFixa: fronteiras do IR', () => {
  // Prefixado de 10% a.a. em R$ 10.000. Bruto = 10.000 × (1,1^(du/252) − 1),
  // com du = round(dias × 252/365). IR = bruto × alíquota (sem IOF).
  it.each([
    [180, 124, 480.158, 0.225],
    [181, 125, 484.1225, 0.2],
    [360, 249, 987.526, 0.2],
    [361, 249, 987.526, 0.175],
    [720, 497, 2068.0076, 0.175],
    [721, 498, 2072.5727, 0.15],
  ])(
    '%i dias: %i dias úteis, bruto %f, IR de %f',
    (dias, du, bruto, aliquota) => {
      const r = simularRendaFixa({ ...BASE, dias })
      const pre = produto(r, 'prefixado')
      expect(r.diasUteis).toBe(du)
      expect(r.aliquotaIR).toBe(aliquota)
      expect(pre.bruto).toBeCloseTo(bruto, 3)
      expect(pre.iof).toBe(0)
      expect(pre.ir).toBeCloseTo(bruto * aliquota, 3)
      expect(pre.liquido).toBeCloseTo(bruto * (1 - aliquota), 3)
    },
  )

  it('361 dias rende o mesmo bruto que 360 e paga menos IR', () => {
    const a = produto(simularRendaFixa({ ...BASE, dias: 360 }), 'prefixado')
    const b = produto(simularRendaFixa({ ...BASE, dias: 361 }), 'prefixado')
    expect(b.liquido - a.liquido).toBeCloseTo(987.526 * 0.025, 3)
  })
})

describe('simularRendaFixa: fronteira do IOF', () => {
  it('29 dias: IOF de 3% do rendimento, IR sobre o que sobra', () => {
    // du = 20; bruto = 10.000 × (1,1^(20/252) − 1) = 75,9298
    // IOF = 3% × 75,9298 = 2,2779; IR = 22,5% × 73,6519 = 16,5717
    // líquido = 57,0802
    const pre = produto(simularRendaFixa({ ...BASE, dias: 29 }), 'prefixado')
    expect(pre.bruto).toBeCloseTo(75.9298, 4)
    expect(pre.iof).toBeCloseTo(2.2779, 4)
    expect(pre.ir).toBeCloseTo(16.5717, 4)
    expect(pre.liquido).toBeCloseTo(57.0802, 4)
  })

  it('30 dias: sem IOF', () => {
    // du = 21; bruto = 10.000 × (1,1^(1/12) − 1) = 79,7414; IR 22,5%
    const pre = produto(simularRendaFixa({ ...BASE, dias: 30 }), 'prefixado')
    expect(pre.bruto).toBeCloseTo(79.7414, 4)
    expect(pre.iof).toBe(0)
    expect(pre.liquido).toBeCloseTo(79.7414 * 0.775, 4)
  })

  it('poupança não paga IOF e, antes do primeiro aniversário, não rende', () => {
    const poupanca = produto(
      simularRendaFixa({ ...BASE, dias: 29 }),
      'poupanca',
    )
    expect(poupanca.bruto).toBe(0)
    expect(poupanca.iof).toBe(0)
  })
})

describe('simularRendaFixa: poupança nos dois regimes', () => {
  it('Selic meta de 13,75% e TR de 0,1388%: 0,6395% ao mês', () => {
    // 6 meses (180 dias): 10.000 × (1,00639494^6 − 1) = 389,8832
    const r = simularRendaFixa({
      ...BASE,
      dias: 180,
      selicMeta: 0.1375,
      tr: 0.001388,
    })
    expect(produto(r, 'poupanca').bruto).toBeCloseTo(
      10000 * (Math.pow(1.00639494, 6) - 1),
      2,
    )
    expect(produto(r, 'poupanca').bruto).toBeCloseTo(389.88, 2)
  })

  it('Selic meta de 2% e TR zero: 0,1159% ao mês', () => {
    // 12 meses: 10.000 × (1,014^(12/12) − 1) = 140,00 — 70% de 2% ao ano
    const r = simularRendaFixa({ ...BASE, dias: 360, selicMeta: 0.02 })
    expect(produto(r, 'poupanca').bruto).toBeCloseTo(140, 8)
  })
})

describe('simularRendaFixa: prazo mínimo da LCI', () => {
  it('abaixo de 180 dias a LCI fica indisponível e fora do melhor', () => {
    // Com 179 dias, a LCI de 90% ganharia do CDB de 100% (IR de 22,5%),
    // mas não pode ser emitida.
    const r = simularRendaFixa({ ...BASE, dias: 179 })
    expect(produto(r, 'lci').disponivel).toBe(false)
    expect(r.melhor.id).not.toBe('lci')
  })

  it('a partir de 180 dias volta a contar', () => {
    const r = simularRendaFixa({ ...BASE, dias: 180 })
    expect(produto(r, 'lci').disponivel).toBe(true)
    expect(r.melhor.id).toBe('lci')
  })
})

describe('textoEquivalencia', () => {
  it('compara o CDB informado com o equivalente', () => {
    const r = simularRendaFixa(BASE)
    // Intl usa espaço normal no percentual; normaliza por garantia
    const texto = (pct) => textoEquivalencia(r, pct).replace(/\s/g, ' ')
    expect(texto(1)).toBe(
      'LCI ou LCA de 90% do CDI rende o mesmo, em 365 dias, que um CDB de 109,09% do CDI. O seu CDB, de 100%, paga menos.',
    )
    expect(texto(1.2)).toContain('O seu CDB, de 120%, paga mais.')
    expect(texto(0.9 / 0.825)).toContain('O seu CDB empata.')
  })
})

describe('validarEntrada', () => {
  const ok = {
    valor: 1000,
    dias: 365,
    cdbPct: 100,
    prefixado: 13,
    ipcaReal: 7,
    ipca: 4.5,
    lciPct: 90,
  }

  it('aceita dados válidos', () => {
    expect(validarEntrada(ok)).toBe('')
  })

  it.each([
    [{ valor: 0 }, 'Informe o valor a aplicar.'],
    [{ valor: 2e9 }, 'Use um valor de até R$ 1 bilhão.'],
    [{ dias: 0 }, 'Informe o prazo, de pelo menos 1 dia.'],
    [{ dias: 11000 }, 'Use um prazo de até 30 anos.'],
    [{ cdbPct: 0 }, 'O CDB precisa render entre 0% e 300% do CDI.'],
    [{ lciPct: 400 }, 'A LCI precisa render entre 0% e 300% do CDI.'],
    [{ prefixado: -1 }, 'Use uma taxa prefixada entre 0% e 100% ao ano.'],
    [{ ipcaReal: 60 }, 'Use uma taxa real entre −10% e 50% ao ano.'],
    [{ ipca: -30 }, 'Use um IPCA projetado entre −20% e 100% ao ano.'],
  ])('recusa %o', (troca, mensagem) => {
    expect(validarEntrada({ ...ok, ...troca })).toBe(mensagem)
  })
})

describe('buscarTaxas', () => {
  let originalFetch
  let warnSpy

  beforeEach(() => {
    limparCacheBCB()
    originalFetch = global.fetch
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    global.fetch = originalFetch
    warnSpy.mockRestore()
  })

  const respostaDaSerie = (valores) =>
    jest.fn((url) => {
      const codigo = Number(/sgs\.(\d+)\//.exec(url)[1])
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve([{ data: '03/12/2026', valor: valores[codigo] }]),
      })
    })

  it('lê CDI, Selic meta, Selic over diária, TR e IPCA das séries do SGS', async () => {
    global.fetch = respostaDaSerie({
      4389: '13.65',
      432: '13.75',
      11: '0.050788',
      226: '0.1388',
      13522: '4.63',
    })
    const t = await buscarTaxas()
    expect(t.cdi).toEqual({ valor: 13.65, data: '03/12/2026' })
    expect(t.selicMeta.valor).toBe(13.75)
    // (1,00050788)^252 − 1 = 13,649989%
    expect(t.selicOver.valor).toBeCloseTo(13.65, 4)
    expect(t.selicOver.data).toBe('03/12/2026')
    expect(t.tr.valor).toBe(0.1388)
    expect(t.ipca.valor).toBe(4.63)
  })

  it('aceita TR zero e IPCA negativo, que existem na série', async () => {
    global.fetch = respostaDaSerie({
      4389: '13.65',
      432: '13.75',
      11: '0.050788',
      226: '0.0000',
      13522: '-0.5',
    })
    const t = await buscarTaxas()
    expect(t.tr).toEqual({ valor: 0, data: '03/12/2026' })
    expect(t.ipca).toEqual({ valor: -0.5, data: '03/12/2026' })
  })

  it('com a API fora do ar, usa as taxas de referência e marca o fallback', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('Network error')))
    const t = await buscarTaxas()
    expect(t.cdi.valor).toBe(REFERENCIA.cdi)
    expect(t.selicMeta.valor).toBe(REFERENCIA.selicMeta)
    expect(t.selicOver.valor).toBe(REFERENCIA.selicOver)
    expect(t.tr.valor).toBe(REFERENCIA.tr)
    expect(t.ipca.valor).toBe(REFERENCIA.ipca)
    expect(Object.values(t).every((x) => x.fallback)).toBe(true)
  })
})
