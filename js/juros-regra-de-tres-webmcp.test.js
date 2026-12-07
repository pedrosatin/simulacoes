const fs = require('node:fs')
const path = require('node:path')
const { asShown, validateToolSchema } = require('./webmcp.js')
const {
  JurosMath,
  projetarJurosCompostos,
  jurosCompostosWebMCPTools,
} = require('../juros-compostos/juros-compostos.js')
const {
  calcularRegraDeTresSimples,
  calcularRegraDeTresComposta,
  regraDeTresWebMCPTools,
} = require('../regra-de-tres/regra-de-tres.js')

const [juros] = jurosCompostosWebMCPTools()
const [simples, composta] = regraDeTresWebMCPTools()

async function executar(tool, entrada) {
  const saida = await tool.execute(entrada)
  expect(validateToolSchema(tool.outputSchema, saida)).toEqual(saida)
  return saida
}

const exemploJuros = {
  aporte_inicial: 1000,
  aporte_mensal: 100,
  taxa_pct: 1,
  periodo_taxa: 'mensal',
  prazo_meses: 12,
}
const exemploSimples = { a: 10, b: 20, c: 5 }
const exemploComposta = {
  valor_base: 2.75,
  grandezas: [
    { base: 0.5, alvo: 2.75, relacao: 'direta' },
    { base: 1.25, alvo: 2.5, relacao: 'inversa' },
  ],
}

describe('Juros compostos', () => {
  it('repete o caso de R$ 1.000 e 12 aportes postecipados de R$ 100', async () => {
    const puro = projetarJurosCompostos(1000, 100, 0.01, 12)
    const saida = await executar(juros, exemploJuros)
    expect(saida.montante).toBe(asShown(puro.montante))
    expect(saida).toEqual({
      montante: 2395.08,
      investido: 2200,
      juros: 195.08,
      taxa_mensal_pct: 1,
      evolucao_anual: [
        { ano: 1, investido: 2200, juros: 195.08, saldo: 2395.08 },
      ],
    })
  })

  it('mantém centavos, taxa anual decimal e prazo fracionário em meses', async () => {
    const taxa = JurosMath.annualToMonthly(parseLocaleNumber('10,75'))
    const puro = projetarJurosCompostos(
      parseLocaleNumber('1.500,75'),
      parseLocaleNumber('20,25'),
      taxa,
      parseLocaleNumber('12,5'),
    )
    const saida = await executar(juros, {
      aporte_inicial: 1500.75,
      aporte_mensal: 20.25,
      taxa_pct: 10.75,
      periodo_taxa: 'anual',
      prazo_meses: 12.5,
    })
    expect(saida).toEqual({
      montante: asShown(puro.montante),
      investido: asShown(puro.investido),
      juros: asShown(puro.juros),
      taxa_mensal_pct: asShown(taxa * 100, 3),
      evolucao_anual: puro.evolucao.map(
        ({ year, invested, interest, balance }) => ({
          ano: year,
          investido: asShown(invested),
          juros: asShown(interest),
          saldo: asShown(balance),
        }),
      ),
    })
  })

  it('projeta o prazo máximo com juros zero e aporte inicial omitido', async () => {
    const saida = await executar(juros, {
      aporte_mensal: 20,
      taxa_pct: 0,
      periodo_taxa: 'anual',
      prazo_meses: 1200,
    })
    expect(saida.montante).toBe(24000)
    expect(saida.evolucao_anual).toHaveLength(100)
    expect(saida.evolucao_anual.at(-1)).toEqual({
      ano: 100,
      investido: 24000,
      juros: 0,
      saldo: 24000,
    })
  })

  it('avisa quando a projeção excede a faixa numérica', async () => {
    expect(
      await executar(juros, {
        ...exemploJuros,
        taxa_pct: 1000,
        prazo_meses: 1200,
      }),
    ).toHaveProperty('aviso')
  })
})

describe('Regra de três simples', () => {
  it('repete o caso da tela em que 10 está para 20 assim como 5 está para 10', async () => {
    expect(calcularRegraDeTresSimples(10, 20, 5)).toEqual({ x: 10 })
    expect(await executar(simples, exemploSimples)).toEqual({
      x: 10,
      explicacao: '(20,00 × 5,00) ÷ 10,00',
    })
  })

  it('preserva os decimais nos três termos', async () => {
    const { x } = calcularRegraDeTresSimples(
      ...['0,5', '2,75', '1,25'].map(parseLocaleNumber),
    )
    expect(await executar(simples, { a: 0.5, b: 2.75, c: 1.25 })).toEqual({
      x: asShown(x),
      explicacao: '(2,75 × 1,25) ÷ 0,50',
    })
  })

  it('mantém o aviso de A igual a zero e permite numerador zero', async () => {
    expect(await executar(simples, { ...exemploSimples, a: 0 })).toEqual({
      aviso: 'A precisa ser diferente de zero.',
    })
    expect(await executar(simples, { ...exemploSimples, b: 0 })).toHaveProperty(
      'x',
      0,
    )
  })
})

describe('Regra de três composta', () => {
  it('combina fatores direto e inverso com decimais em todas as medidas', async () => {
    const puro = calcularRegraDeTresComposta(parseLocaleNumber('2,75'), [
      {
        base: parseLocaleNumber('0,5'),
        alvo: parseLocaleNumber('2,75'),
        relacao: 'direta',
      },
      {
        base: parseLocaleNumber('1,25'),
        alvo: parseLocaleNumber('2,5'),
        relacao: 'inversa',
      },
    ])
    // 2,75 × (2,75 ÷ 0,5) × (1,25 ÷ 2,5) = 7,5625
    expect(puro).toBe(7.5625)
    expect(await executar(composta, exemploComposta)).toEqual({
      x: asShown(puro),
    })
  })

  it.each([0, 1])(
    'permite zero no numerador da grandeza %i',
    async (indice) => {
      const grandezas = exemploComposta.grandezas.map((grandeza, i) => {
        if (i !== indice) return grandeza
        return i === 0 ? { ...grandeza, alvo: 0 } : { ...grandeza, base: 0 }
      })
      expect(
        await executar(composta, { ...exemploComposta, grandezas }),
      ).toEqual({ x: 0 })
    },
  )
})

it.each([
  [juros, { ...exemploJuros, prazo_meses: 0 }, /exclusiveMinimum/],
  [juros, { ...exemploJuros, prazo_meses: 1200.01 }, /maximum/],
  [juros, { ...exemploJuros, aporte_mensal: -1 }, /minimum/],
  [juros, { ...exemploJuros, taxa_pct: '1,50' }, /type/],
  [juros, { ...exemploJuros, taxa_pct: -200 }, /minimum/],
  [juros, { ...exemploJuros, periodo_taxa: 'diario' }, /enum/],
  [juros, { ...exemploJuros, extra: true }, /additionalProperties/],
  [simples, { ...exemploSimples, a: -1 }, /minimum/],
  [simples, { ...exemploSimples, a: '0,5' }, /type/],
  [simples, { ...exemploSimples, x: 10 }, /additionalProperties/],
  [composta, { ...exemploComposta, valor_base: '2,75' }, /type/],
  [composta, { ...exemploComposta, extra: true }, /additionalProperties/],
  [
    composta,
    { ...exemploComposta, grandezas: exemploComposta.grandezas.slice(0, 1) },
    /minItems/,
  ],
  ...[
    { ...exemploComposta.grandezas[0], base: 0 },
    { ...exemploComposta.grandezas[1], alvo: 0 },
    { ...exemploComposta.grandezas[0], relacao: 'outra' },
    { ...exemploComposta.grandezas[0], extra: true },
  ].map((grandeza) => [
    composta,
    { ...exemploComposta, grandezas: [grandeza, exemploComposta.grandezas[1]] },
    /oneOf/,
  ]),
])(
  '%#: recusa argumentos fora do inputSchema',
  async (tool, entrada, erro) => {
    await expect(tool.execute(entrada)).rejects.toThrow(erro)
  },
)

it.each([
  [
    'juros-compostos',
    [[juros, exemploJuros, { montante: 2395.08 }]],
    'jurosAporteInicial',
  ],
  [
    'regra-de-tres',
    [
      [simples, exemploSimples, { x: 10 }],
      [composta, exemploComposta, { x: 7.56 }],
    ],
    'valorA',
  ],
])(
  '%s registra as ferramentas sem preencher o formulário',
  async (pasta, casos, campo) => {
    const dir = path.join(__dirname, '..', pasta)
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
    const frame = document.createElement('iframe')
    document.body.append(frame)
    try {
      const page = frame.contentWindow
      const doc = page.document
      doc.body.innerHTML = html.slice(
        html.indexOf('<body>') + 6,
        html.indexOf('</body>'),
      )
      doc.modelContext = { registerTool: jest.fn() }
      const scripts = Array.from(
        doc.querySelectorAll('script[src]'),
        (script) =>
          fs.readFileSync(path.join(dir, script.getAttribute('src')), 'utf8'),
      )
      page.eval(scripts.join('\n'))
      expect(doc.modelContext.registerTool).not.toHaveBeenCalled()
      doc.dispatchEvent(new page.Event('DOMContentLoaded'))
      await Promise.resolve()
      const registradas = doc.modelContext.registerTool.mock.calls.flat()
      expect(registradas.map(({ name }) => name)).toEqual(
        casos.map(([tool]) => tool.name),
      )
      for (const [indice, [, entrada, esperado]] of casos.entries()) {
        const tool = registradas[indice]
        expect(tool.annotations).toEqual({ readOnlyHint: true })
        expect(await executar(tool, entrada)).toMatchObject(esperado)
      }
      expect(doc.getElementById(campo).value).toBe('')
    } finally {
      frame.remove()
    }
  },
)
