const {
  modelContextOf,
  registerWebMCPTools,
  toolInput,
  validateToolSchema,
  toolSerieSchema,
  toolSerieUsada,
  defineWebMCPTool,
  asShown,
} = require('./webmcp.js')

const tool = (name) => ({
  name,
  description: `Ferramenta ${name}`,
  execute: async () => ({}),
})

// document.modelContext falso: guarda o que a página registrou.
function fakeContext({ reject = [], withWait = true } = {}) {
  const context = {
    tools: [],
    waits: [],
    registerTool: jest.fn(async (definition) => {
      if (reject.includes(definition.name)) {
        throw new DOMException('Nome repetido', 'InvalidStateError')
      }
      context.tools.push(definition)
    }),
  }
  if (withWait)
    context.waitForToolsUntil = (promise) => context.waits.push(promise)
  return context
}

describe('modelContextOf', () => {
  it('returns null when the browser has no WebMCP', () => {
    expect(modelContextOf({})).toBeNull()
    expect(modelContextOf({ modelContext: {} })).toBeNull()
    expect(modelContextOf(undefined)).toBeNull()
  })

  it('returns document.modelContext when it can register tools', () => {
    const context = fakeContext()
    expect(modelContextOf({ modelContext: context })).toBe(context)
  })
})

describe('registerWebMCPTools', () => {
  let warn

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => warn.mockRestore())

  it('does nothing without support', async () => {
    await expect(registerWebMCPTools([tool('a')], {})).resolves.toEqual([])
    expect(warn).not.toHaveBeenCalled()
  })

  it('registers every tool and resolves with their names', async () => {
    const context = fakeContext()
    const names = await registerWebMCPTools([tool('a'), tool('b')], {
      modelContext: context,
    })

    expect(names).toEqual(['a', 'b'])
    expect(context.tools.map((t) => t.name)).toEqual(['a', 'b'])
  })

  it('keeps the other tools when one is refused', async () => {
    const context = fakeContext({ reject: ['a'] })
    const names = await registerWebMCPTools([tool('a'), tool('b')], {
      modelContext: context,
    })

    expect(names).toEqual(['b'])
    expect(warn).toHaveBeenCalledWith(
      'WebMCP: a não registrada',
      expect.any(DOMException),
    )
  })

  it('survives registerTool throwing synchronously', async () => {
    const context = {
      registerTool: () => {
        throw new TypeError('inputSchema inválido')
      },
    }
    await expect(
      registerWebMCPTools([tool('a')], { modelContext: context }),
    ).resolves.toEqual([])
  })

  it('asks the agent to wait for the registration when it can', async () => {
    const context = fakeContext()
    const registered = registerWebMCPTools([tool('a')], {
      modelContext: context,
    })

    expect(context.waits).toEqual([registered])
    await registered
  })

  it('works on browsers without waitForToolsUntil', async () => {
    const context = fakeContext({ withWait: false })
    await expect(
      registerWebMCPTools([tool('a')], { modelContext: context }),
    ).resolves.toEqual(['a'])
  })
})

describe('toolInput', () => {
  it('passes objects through', () => {
    const input = { salario_bruto: 3000 }
    expect(toolInput(input)).toBe(input)
  })

  it('treats missing arguments as an empty object', () => {
    expect(toolInput(undefined)).toEqual({})
    expect(toolInput(null)).toEqual({})
  })

  it('parses arguments sent as JSON text by older Chrome versions', () => {
    expect(toolInput('{"salario_bruto":3000}')).toEqual({ salario_bruto: 3000 })
  })

  it('rejects anything that is not an object', () => {
    expect(() => toolInput('{x')).toThrow(TypeError)
    expect(() => toolInput('[1]')).toThrow(TypeError)
    expect(() => toolInput(42)).toThrow(TypeError)
  })
})

describe('validateToolSchema', () => {
  const schema = {
    type: 'object',
    properties: {
      valor: { type: 'number', exclusiveMinimum: 0, maximum: 100 },
      dependentes: { type: 'integer', minimum: 0 },
      regime: { type: 'string', enum: ['CLT', 'PJ'] },
      abono: { type: 'boolean' },
      periodo: {
        type: 'object',
        properties: { inicio: { type: 'string', format: 'date' } },
        required: ['inicio'],
        additionalProperties: false,
      },
    },
    required: ['valor'],
    additionalProperties: false,
  }

  it('accepts all supported types and the inclusive boundaries', () => {
    const value = {
      valor: 100,
      dependentes: 0,
      regime: 'CLT',
      abono: false,
      periodo: { inicio: '2024-02-29' },
    }
    expect(validateToolSchema(schema, value)).toEqual(value)
    expect(validateToolSchema(schema, { valor: 0.5 })).toEqual({ valor: 0.5 })
  })

  it.each([
    [null, '$ precisa ter o tipo object (type).'],
    [[], '$ precisa ter o tipo object (type).'],
    [{}, '$.valor é obrigatório (required).'],
    [{ valor: null }, '$.valor é obrigatório (required).'],
    [{ valor: '10' }, '$.valor precisa ter o tipo number (type).'],
    [{ valor: NaN }, '$.valor precisa ter o tipo number (type).'],
    [{ valor: Infinity }, '$.valor precisa ter o tipo number (type).'],
    [{ valor: 101 }, '$.valor precisa ser menor ou igual a 100 (maximum).'],
    [{ valor: 0 }, '$.valor precisa ser maior que 0 (exclusiveMinimum).'],
    [
      { valor: 10, dependentes: 1.5 },
      '$.dependentes precisa ter o tipo integer (type).',
    ],
    [
      { valor: 10, dependentes: -1 },
      '$.dependentes precisa ser maior ou igual a 0 (minimum).',
    ],
    [{ valor: 10, regime: 1 }, '$.regime precisa ter o tipo string (type).'],
    [
      { valor: 10, regime: 'MEI' },
      '$.regime precisa ser um de ["CLT","PJ"] (enum).',
    ],
    [{ valor: 10, abono: 0 }, '$.abono precisa ter o tipo boolean (type).'],
    [{ valor: 10, periodo: [] }, '$.periodo precisa ter o tipo object (type).'],
    [{ valor: 10, periodo: {} }, '$.periodo.inicio é obrigatório (required).'],
    [
      { valor: 10, periodo: { inicio: '2024-02-29', fim: null } },
      '$.periodo.fim é um campo desconhecido (additionalProperties).',
    ],
    [
      { valor: 10, constructor: null },
      '$.constructor é um campo desconhecido (additionalProperties).',
    ],
  ])('rejects %p and names the field and rule', (value, message) => {
    expect(() => validateToolSchema(schema, value)).toThrow(message)
  })

  it.each([
    '2023-02-29',
    '2024-04-31',
    '2024-13-01',
    '2024-2-09',
    '29/02/2024',
    '2024-02-29T00:00:00Z',
    '2024-02-29\n',
  ])('rejects %s as a date', (inicio) => {
    expect(() =>
      validateToolSchema(schema, { valor: 10, periodo: { inicio } }),
    ).toThrow(
      '$.periodo.inicio precisa ser uma data válida no formato YYYY-MM-DD (format: date).',
    )
  })

  it('treats optional null and undefined as absent without mutating the input', () => {
    const value = Object.freeze({
      valor: 10,
      dependentes: null,
      abono: undefined,
    })
    expect(validateToolSchema(schema, value)).toStrictEqual({ valor: 10 })
  })

  it('allows additional properties by default', () => {
    const value = { outro: null }
    expect(validateToolSchema({ type: 'object' }, value)).toEqual(value)
  })
})

describe('defineWebMCPTool', () => {
  it('validates the input before execution and forwards the context', async () => {
    const execute = jest.fn(async (input) => input)
    const wrapped = defineWebMCPTool({
      inputSchema: {
        type: 'object',
        required: ['valor'],
        properties: { valor: { type: 'number' }, abono: { type: 'boolean' } },
      },
      execute,
    })
    const context = { signal: undefined }

    await expect(wrapped.execute({ valor: '10' }, context)).rejects.toThrow(
      '$.valor precisa ter o tipo number (type).',
    )
    expect(execute).not.toHaveBeenCalled()

    await expect(
      wrapped.execute('{"valor":10,"abono":null}', context),
    ).resolves.toEqual({ valor: 10 })
    expect(execute).toHaveBeenCalledWith({ valor: 10 }, context)
  })
})

describe('asShown', () => {
  it('applies the rounding and decimal precision of formatNumber', () => {
    expect(asShown(932.2149999999999)).toBe(932.21)
    expect(asShown(-1234.5678, 3)).toBe(-1234.568)
  })
})

describe('validateToolSchema com listas', () => {
  const schema = { type: 'array', items: { type: 'string' } }

  it('aceita uma lista de textos, inclusive vazia', () => {
    expect(validateToolSchema(schema, [])).toEqual([])
    expect(validateToolSchema(schema, ['aviso'])).toEqual(['aviso'])
  })

  it('recusa um objeto no lugar da lista', () => {
    expect(() => validateToolSchema(schema, {})).toThrow(
      '$ precisa ter o tipo array (type).',
    )
  })

  it('aplica maxItems inclusive quando a lista não define items', () => {
    const limitada = { type: 'array', maxItems: 1 }
    expect(validateToolSchema(limitada, ['aviso'])).toEqual(['aviso'])
    expect(() => validateToolSchema(limitada, ['a', 'b'])).toThrow(
      '$ aceita até 1 itens (maxItems).',
    )
  })

  it('identifica o índice cujo item está fora do schema', () => {
    expect(() => validateToolSchema(schema, ['aviso', 1])).toThrow(
      '$[1] precisa ter o tipo string (type).',
    )
  })
})

describe('limites de listas e alternativas do schema', () => {
  it('aplica minItems inclusive sem esquema para os itens', () => {
    const schema = { type: 'array', minItems: 1 }
    expect(() => validateToolSchema(schema, [])).toThrow('minItems')
    expect(validateToolSchema(schema, [1])).toEqual([1])
  })

  it('exige que exatamente uma das opções de oneOf seja satisfeita', () => {
    const schema = {
      type: 'object',
      oneOf: [
        { type: 'object', required: ['mensal'] },
        { type: 'object', required: ['anual'] },
      ],
    }
    expect(validateToolSchema(schema, { mensal: 0 })).toEqual({ mensal: 0 })
    expect(() => validateToolSchema(schema, {})).toThrow('oneOf')
    expect(() => validateToolSchema(schema, { mensal: 1, anual: 2 })).toThrow(
      'oneOf',
    )
  })
})

test('toolSerieUsada preserva o valor da conta e atribui data só à taxa publicada', () => {
  const bcb = { valor: 13.6523, data: '03/12/2026' }
  const casos = [
    [
      toolSerieUsada(undefined, bcb),
      { valor_pct: 13.6523, fonte: 'bcb', data: '03/12/2026' },
    ],
    [
      toolSerieUsada(undefined, { ...bcb, fallback: true }),
      { valor_pct: 13.6523, fonte: 'fallback' },
    ],
    [toolSerieUsada(0), { valor_pct: 0, fonte: 'informada' }],
  ]
  for (const [saida, esperada] of casos) {
    expect(validateToolSchema(toolSerieSchema(), saida)).toEqual(esperada)
  }
})
