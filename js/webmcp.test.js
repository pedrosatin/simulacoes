const {
  modelContextOf,
  registerWebMCPTools,
  toolInput,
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
