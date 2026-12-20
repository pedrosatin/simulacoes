const {
  REFERENCIA,
  prazoDoFormulario,
  simularRendaFixa,
  validarEntrada,
  buscarTaxas,
  textoEquivalencia,
} = require('./renda-fixa.js')
const { limparCacheBCB } = require('../js/financeiro.js')
const { parseISODateLocal } = require('../js/utils.js')

// Data fixa da aplicação: as contas não dependem do dia em que o teste roda.
const APLICACAO = parseISODateLocal('2026-12-04')

// Cenário das contas à mão: R$ 10.000, CDI, Selic over e prefixado de 10%
// ao ano, aplicados em 04/12/2026. Com 365 dias corridos, a conta usa 252
// dias úteis, um ano exato na base 252: tudo que rende 10% ao ano dá
// R$ 1.000 brutos.
const BASE = {
  valor: 10000,
  prazo: { dias: 365 },
  dataAplicacao: APLICACAO,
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

describe('prazoDoFormulario', () => {
  it('devolve meses ou dias inteiros', () => {
    expect(prazoDoFormulario('6', 'meses')).toEqual({ meses: 6 })
    expect(prazoDoFormulario(45, 'dias')).toEqual({ dias: 45 })
    expect(prazoDoFormulario('', 'dias')).toEqual({ dias: 0 })
  })
})

describe('simularRendaFixa: 12 meses a partir de 04/12/2026', () => {
  const r = simularRendaFixa({ ...BASE, prazo: { meses: 12 } })

  it('vence em 04/12/2027: 365 dias corridos, 252 úteis, IR de 17,5%', () => {
    expect(r.dias).toBe(365)
    expect(r.diasUteis).toBe(252)
    expect(r.aliquotaIR).toBe(0.175)
    expect(r.aniversarios).toBe(12)
    expect(produto(r, 'cdb').bruto).toBeCloseTo(1000, 8)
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

  it('Tesouro Selic: custódia de 0,20% ao ano só sobre o excedente de R$ 10 mil', () => {
    // Dia a dia, sobre 10.000 × 1,1^(t/365) − 10.000: excedente médio de
    // 10.000 × (0,1 ÷ ln 1,1 − 1) ≈ 492,1, custódia ≈ 0,9869.
    const tesouro = produto(r, 'tesouro')
    expect(tesouro.bruto).toBeCloseTo(1000, 8)
    expect(tesouro.ir).toBeCloseTo(175, 8)
    expect(tesouro.custodia).toBeCloseTo(0.9869, 4)
    expect(tesouro.liquido).toBeCloseTo(825 - 0.9869, 4)
  })

  it('Tesouro Selic que passa de R$ 10 mil no meio do prazo paga o excedente', () => {
    // R$ 9.500 chegam a 10.450; o saldo passa de R$ 10 mil no dia 197.
    const tesouro = produto(
      simularRendaFixa({ ...BASE, valor: 9500 }),
      'tesouro',
    )
    expect(tesouro.custodia).toBeCloseTo(0.21, 2)
  })

  it('Tesouro Selic que termina abaixo de R$ 10 mil não paga custódia', () => {
    // 9.000 aplicados chegam a 9.900.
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
    // Exato: 108,1410% do CDI, abaixo da regra prática 90 ÷ 0,825 = 109,09%
    expect(r.equivalencia.cdbPct).toBeCloseTo(1.08141, 5)
  })

  it('o CDB equivalente deixa o mesmo líquido da LCI, no centavo', () => {
    const empate = simularRendaFixa({
      ...BASE,
      cdbPct: r.equivalencia.cdbPct,
    })
    expect(
      Math.abs(produto(empate, 'cdb').liquido - produto(empate, 'lci').liquido),
    ).toBeLessThan(0.01)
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
      const r = simularRendaFixa({ ...BASE, prazo: { dias } })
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
    const a = produto(
      simularRendaFixa({ ...BASE, prazo: { dias: 360 } }),
      'prefixado',
    )
    const b = produto(
      simularRendaFixa({ ...BASE, prazo: { dias: 361 } }),
      'prefixado',
    )
    expect(b.liquido - a.liquido).toBeCloseTo(987.526 * 0.025, 3)
  })
})

describe('simularRendaFixa: fronteira do IOF', () => {
  it('29 dias: IOF de 3% do rendimento, IR sobre o que sobra', () => {
    // du = 20; bruto = 10.000 × (1,1^(20/252) − 1) = 75,9298
    // IOF = 3% × 75,9298 = 2,2779; IR = 22,5% × 73,6519 = 16,5717
    // líquido = 57,0802
    const pre = produto(
      simularRendaFixa({ ...BASE, prazo: { dias: 29 } }),
      'prefixado',
    )
    expect(pre.bruto).toBeCloseTo(75.9298, 4)
    expect(pre.iof).toBeCloseTo(2.2779, 4)
    expect(pre.ir).toBeCloseTo(16.5717, 4)
    expect(pre.liquido).toBeCloseTo(57.0802, 4)
  })

  it('30 dias: sem IOF', () => {
    // du = 21; bruto = 10.000 × (1,1^(1/12) − 1) = 79,7414; IR 22,5%
    const pre = produto(
      simularRendaFixa({ ...BASE, prazo: { dias: 30 } }),
      'prefixado',
    )
    expect(pre.bruto).toBeCloseTo(79.7414, 4)
    expect(pre.iof).toBe(0)
    expect(pre.liquido).toBeCloseTo(79.7414 * 0.775, 4)
  })

  it('poupança não paga IOF e, antes do primeiro aniversário, não rende', () => {
    const poupanca = produto(
      simularRendaFixa({ ...BASE, prazo: { dias: 29 } }),
      'poupanca',
    )
    expect(poupanca.bruto).toBe(0)
    expect(poupanca.iof).toBe(0)
  })
})

describe('simularRendaFixa: poupança nos dois regimes', () => {
  it('Selic meta de 13,75% e TR de 0,1388%: 0,6395% ao mês', () => {
    // 6 meses: 10.000 × (1,00639494^6 − 1) = 389,8832
    const r = simularRendaFixa({
      ...BASE,
      prazo: { meses: 6 },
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
    const r = simularRendaFixa({
      ...BASE,
      prazo: { meses: 12 },
      selicMeta: 0.02,
    })
    expect(produto(r, 'poupanca').bruto).toBeCloseTo(140, 8)
  })
})

describe('simularRendaFixa: poupança nos aniversários reais', () => {
  it('de 04/12/2026, 30 dias (03/01/2027) não rendem; 31 dias rendem 1 mês', () => {
    const trinta = simularRendaFixa({ ...BASE, prazo: { dias: 30 } })
    expect(trinta.aniversarios).toBe(0)
    expect(produto(trinta, 'poupanca').bruto).toBe(0)
    const trintaEUm = simularRendaFixa({ ...BASE, prazo: { dias: 31 } })
    expect(trintaEUm.aniversarios).toBe(1)
    expect(produto(trintaEUm, 'poupanca').bruto).toBeCloseTo(50, 8)
  })

  it('aplicação em 30/01 faz aniversário em 1º/02 e rende em 1º/03', () => {
    const dataAplicacao = parseISODateLocal('2027-01-30')
    const r = (dias) =>
      simularRendaFixa({ ...BASE, dataAplicacao, prazo: { dias } })
    // 30/01 + 29 dias = 28/02; + 30 dias = 1º/03
    expect(r(29).aniversarios).toBe(0)
    expect(r(30).aniversarios).toBe(1)
  })
})

describe('simularRendaFixa: prazo mínimo da LCI (6 meses de calendário)', () => {
  // De 04/12/2026, 6 meses vencem em 04/06/2027: 182 dias.
  it.each([
    [{ dias: 180 }, false],
    [{ dias: 181 }, false],
    [{ dias: 182 }, true],
    [{ meses: 5 }, false],
    [{ meses: 6 }, true],
  ])('%o: disponível = %s', (prazo, disponivel) => {
    const r = simularRendaFixa({ ...BASE, prazo })
    expect(produto(r, 'lci').disponivel).toBe(disponivel)
    // Com IR de 22,5%, a LCI de 90% ganharia do CDB de 100%: só concorre
    // quando pode ser emitida.
    expect(r.melhor.id === 'lci').toBe(disponivel)
  })
})

describe('textoEquivalencia', () => {
  it('compara o CDB informado com o equivalente', () => {
    const r = simularRendaFixa(BASE)
    // Intl usa espaço normal no percentual; normaliza por garantia
    const texto = (pct) => textoEquivalencia(r, pct).replace(/\s/g, ' ')
    expect(texto(1)).toBe(
      'LCI ou LCA de 90% do CDI deixa o mesmo líquido, em 365 dias, que um CDB de 108,14% do CDI. O seu CDB, de 100%, paga menos.',
    )
    expect(texto(1.2)).toContain('O seu CDB, de 120%, paga mais.')
    expect(texto(r.equivalencia.cdbPct)).toContain('O seu CDB empata.')
  })
})

describe('validarEntrada', () => {
  const ok = {
    valor: 1000,
    prazo: { meses: 12 },
    cdbPct: 100,
    prefixado: 13,
    ipcaReal: 7,
    ipca: 4.5,
    lciPct: 90,
  }

  it('aceita dados válidos', () => {
    expect(validarEntrada(ok)).toBeNull()
  })

  it.each([
    [{ valor: -50000 }, 'rfValor', 'O valor não pode ser negativo.'],
    [{ valor: 0 }, 'rfValor', 'Informe o valor a aplicar.'],
    [{ valor: 2e9 }, 'rfValor', 'Use um valor de até R$ 1 bilhão.'],
    [
      { prazo: { dias: 0 } },
      'rfPrazo',
      'Informe o prazo, de pelo menos 1 dia.',
    ],
    [
      { prazo: { meses: 0 } },
      'rfPrazo',
      'Informe o prazo, de pelo menos 1 mês.',
    ],
    [{ prazo: { dias: 11000 } }, 'rfPrazo', 'Use um prazo de até 30 anos.'],
    [{ prazo: { meses: 361 } }, 'rfPrazo', 'Use um prazo de até 30 anos.'],
    [{ cdbPct: 0 }, 'rfCdbPct', 'O CDB precisa render entre 0% e 300% do CDI.'],
    [
      { lciPct: 400 },
      'rfLciPct',
      'A LCI precisa render entre 0% e 300% do CDI.',
    ],
    [
      { prefixado: -1 },
      'rfPrefixado',
      'Use uma taxa prefixada entre 0% e 100% ao ano.',
    ],
    [
      { ipcaReal: 60 },
      'rfIpcaReal',
      'Use uma taxa real entre −10% e 50% ao ano.',
    ],
    [
      { ipca: -30 },
      'rfIpca',
      'Use um IPCA projetado entre −20% e 100% ao ano.',
    ],
  ])('recusa %o', (troca, campo, mensagem) => {
    expect(validarEntrada({ ...ok, ...troca })).toEqual({ campo, mensagem })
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

describe('simularRendaFixa com cenário mês a mês', () => {
  const constante = (entrada) => ({
    cdi: Array(13).fill(entrada.cdi),
    selic: Array(13).fill(entrada.selicMeta),
    ipca: Array(13).fill(entrada.ipca),
  })

  it.each([{ meses: 12 }, { dias: 100 }])(
    'repete o resultado fixo quando o cenário não muda, em %o',
    (prazo) => {
      const entrada = { ...BASE, prazo, selicOver: BASE.cdi }
      const fixo = simularRendaFixa(entrada)
      const cenario = simularRendaFixa({
        ...entrada,
        cenario: constante(entrada),
      })

      for (const { id, liquido } of fixo.produtos) {
        expect(produto(cenario, id).liquido).toBeCloseTo(liquido, 6)
      }
    },
  )

  it('a poupança cai quando a Selic do cenário passa abaixo de 8,5%', () => {
    const entrada = { ...BASE, prazo: { meses: 12 } }
    const emQueda = simularRendaFixa({
      ...entrada,
      cenario: { ...constante(entrada), selic: Array(12).fill(0.08) },
    })

    expect(produto(emQueda, 'poupanca').liquido).toBeLessThan(
      produto(simularRendaFixa(entrada), 'poupanca').liquido,
    )
  })
})
