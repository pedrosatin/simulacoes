/**
 * @jest-environment jsdom
 *
 * IA do navegador para ler frases: escolha do motor, download, leitura com
 * prazo e preferência "só regras". Sem rede: o LanguageModel, a GPU e o
 * WebLLM são falsos, e o import do CDN é injetado.
 */

const {
  criarIaDaFrase,
  comPrazo,
  lerJsonDaIa,
  mensagensDaTarefa,
  FRASE_IA_WEBLLM_URL,
  FRASE_IA_CHAVE_BAIXADO,
} = require('./frase-ia.js')

const TAREFA = {
  instrucoes: 'Leia a frase.',
  exemplos: [{ frase: 'ganho 5 mil', resposta: { valor: 5000 } }],
  esquema: { type: 'object' },
}

// Armazenamento em memória, com a mesma interface do localStorage.
function armazenamentoFalso(inicial = {}) {
  const dados = { ...inicial }
  return {
    dados,
    getItem: (chave) => (chave in dados ? dados[chave] : null),
    setItem: (chave, valor) => {
      dados[chave] = String(valor)
    },
    removeItem: (chave) => {
      delete dados[chave]
    },
  }
}

function nanoFalso(disponibilidade, resposta = '{"valor":6000}') {
  const sessao = {
    prompt: jest.fn(async () => resposta),
    clone: jest.fn(async () => sessao),
    destroy: jest.fn(),
  }
  return {
    sessao,
    availability: jest.fn(async () => disponibilidade),
    create: jest.fn(async (opcoes) => {
      opcoes.monitor?.({
        addEventListener: (tipo, ouvinte) => ouvinte({ loaded: 0.4 }),
      })
      return sessao
    }),
  }
}

function gpuFalsa({ adaptador = true, f16 = true } = {}) {
  return {
    requestAdapter: jest.fn(async () =>
      adaptador ? { features: new Set(f16 ? ['shader-f16'] : []) } : null,
    ),
  }
}

function webllmFalso({ resposta = '{"valor":6000}', emCache = true } = {}) {
  const motor = {
    chat: {
      completions: {
        create: jest.fn(async () => ({
          choices: [{ message: { content: resposta } }],
        })),
      },
    },
    interruptGenerate: jest.fn(),
  }
  return {
    motor,
    hasModelInCache: jest.fn(async () => emCache),
    CreateMLCEngine: jest.fn(async (id, { initProgressCallback }) => {
      initProgressCallback({ progress: 0.25, text: '' })
      initProgressCallback({ progress: 1, text: '' })
      return motor
    }),
  }
}

describe('lerJsonDaIa', () => {
  it('reads a plain, fenced or <think>-prefixed object', () => {
    expect(lerJsonDaIa('{"a":1}')).toEqual({ a: 1 })
    expect(lerJsonDaIa('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(lerJsonDaIa('<think> </think> {"a":1}')).toEqual({ a: 1 })
  })

  it.each(['', 'texto', '[1,2]', 'null', '42'])(
    'rejects %j with JsonError',
    (texto) => {
      expect(() => lerJsonDaIa(texto)).toThrow(
        expect.objectContaining({ name: 'JsonError' }),
      )
    },
  )
})

describe('mensagensDaTarefa', () => {
  it('turns the examples into user and assistant turns', () => {
    expect(mensagensDaTarefa(TAREFA)).toEqual([
      { role: 'system', content: 'Leia a frase.' },
      { role: 'user', content: 'ganho 5 mil' },
      { role: 'assistant', content: '{"valor":5000}' },
    ])
  })
})

describe('comPrazo', () => {
  it('rejects with TimeoutError and cancels the generation', async () => {
    const aoCancelar = jest.fn()
    await expect(
      comPrazo(new Promise(() => {}), { tempoMaximo: 10, aoCancelar }),
    ).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(aoCancelar).toHaveBeenCalled()
  })

  it('rejects with AbortError when the signal aborts', async () => {
    const controle = new AbortController()
    const promessa = comPrazo(new Promise(() => {}), {
      tempoMaximo: 1000,
      signal: controle.signal,
    })
    controle.abort()
    await expect(promessa).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('resolves with the value in time', async () => {
    await expect(
      comPrazo(Promise.resolve(7), { tempoMaximo: 50 }),
    ).resolves.toBe(7)
  })
})

describe('criarIaDaFrase: escolha do motor', () => {
  const importar = jest.fn()
  beforeEach(() => importar.mockReset())

  it('uses Gemini Nano when available, without touching WebLLM', async () => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: nanoFalso('available'),
      gpu: gpuFalsa(),
      importar,
      armazenamento: armazenamentoFalso(),
    })
    await expect(ia.detectar()).resolves.toMatchObject({
      motor: 'nano',
      estado: 'pronto',
    })
    expect(importar).not.toHaveBeenCalled()
  })

  it.each(['downloadable', 'downloading'])(
    'offers Nano when it is %s',
    async (estado) => {
      const ia = criarIaDaFrase(TAREFA, {
        LanguageModel: nanoFalso(estado),
        gpu: undefined,
        armazenamento: armazenamentoFalso(),
      })
      await expect(ia.detectar()).resolves.toMatchObject({
        motor: 'nano',
        estado: 'baixavel',
      })
    },
  )

  it('checks availability without declaring languages', async () => {
    const nano = nanoFalso('available')
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano, gpu: undefined })
    await ia.detectar()
    await ia.preparar()
    expect(nano.availability).toHaveBeenCalledWith()
    expect(nano.create.mock.calls[0][0]).not.toHaveProperty('expectedInputs')
  })

  it('falls to WebLLM when Nano is unavailable, offering the download without fetching the library', async () => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: nanoFalso('unavailable'),
      gpu: gpuFalsa(),
      importar,
      armazenamento: armazenamentoFalso(),
    })
    await expect(ia.detectar()).resolves.toMatchObject({
      motor: 'webllm',
      estado: 'baixavel',
      megabytes: 340,
    })
    expect(importar).not.toHaveBeenCalled()
  })

  it('is ready when the model downloaded before is still in the cache', async () => {
    const webllm = webllmFalso({ emCache: true })
    importar.mockResolvedValue(webllm)
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: gpuFalsa(),
      importar,
      armazenamento: armazenamentoFalso({
        [FRASE_IA_CHAVE_BAIXADO]: 'Qwen3-0.6B-q4f16_1-MLC',
      }),
    })
    await expect(ia.detectar()).resolves.toMatchObject({ estado: 'pronto' })
    expect(importar).toHaveBeenCalledWith(FRASE_IA_WEBLLM_URL)
    expect(webllm.hasModelInCache).toHaveBeenCalledWith(
      'Qwen3-0.6B-q4f16_1-MLC',
    )
  })

  it('offers again when the browser evicted the model', async () => {
    importar.mockResolvedValue(webllmFalso({ emCache: false }))
    const armazenamento = armazenamentoFalso({
      [FRASE_IA_CHAVE_BAIXADO]: 'Qwen3-0.6B-q4f16_1-MLC',
    })
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: gpuFalsa(),
      importar,
      armazenamento,
    })
    await expect(ia.detectar()).resolves.toMatchObject({ estado: 'baixavel' })
    expect(armazenamento.dados).toEqual({})
  })

  it('uses the f32 model on GPUs without shader-f16', async () => {
    const webllm = webllmFalso()
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: gpuFalsa({ f16: false }),
      importar: async () => webllm,
      armazenamento: armazenamentoFalso(),
    })
    await ia.detectar()
    await ia.preparar()
    expect(webllm.CreateMLCEngine.mock.calls[0][0]).toBe(
      'Qwen3-0.6B-q4f32_1-MLC',
    )
  })

  it.each([
    ['no LanguageModel nor WebGPU', {}],
    ['a WebGPU without adapter', { gpu: gpuFalsa({ adaptador: false }) }],
    [
      'Nano unavailable and no WebGPU',
      { LanguageModel: nanoFalso('unavailable') },
    ],
  ])('finds no engine with %s', async (nome, ambiente) => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: undefined,
      ...ambiente,
    })
    await expect(ia.detectar()).resolves.toMatchObject({
      motor: null,
      estado: 'indisponivel',
    })
    await expect(ia.preparar()).rejects.toThrow()
  })
})

describe('criarIaDaFrase: download e leitura', () => {
  it('creates the Nano session at once (user activation) and reports progress', async () => {
    const nano = nanoFalso('downloadable')
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano, gpu: undefined })
    await ia.detectar()
    const aoProgresso = jest.fn()
    const pronto = ia.preparar({ aoProgresso })
    // Antes de qualquer await: o clique ainda vale como ativação.
    expect(nano.create).toHaveBeenCalledTimes(1)
    await pronto
    expect(aoProgresso).toHaveBeenCalledWith(0.4)
    expect(ia.estado).toBe('pronto')
    expect(nano.create.mock.calls[0][0].initialPrompts).toEqual(
      mensagensDaTarefa(TAREFA),
    )
  })

  it('reads with Nano using the schema as response constraint', async () => {
    const nano = nanoFalso('available', '{"valor":7000}')
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano, gpu: undefined })
    await ia.detectar()
    await expect(ia.ler('ganho 7 mil')).resolves.toEqual({ valor: 7000 })
    expect(nano.sessao.prompt).toHaveBeenCalledWith(
      'ganho 7 mil',
      expect.objectContaining({ responseConstraint: TAREFA.esquema }),
    )
    expect(nano.sessao.destroy).toHaveBeenCalled()
  })

  it('downloads WebLLM only on preparar, warms it up and remembers it', async () => {
    const webllm = webllmFalso()
    const importar = jest.fn(async () => webllm)
    const armazenamento = armazenamentoFalso()
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: gpuFalsa(),
      importar,
      armazenamento,
    })
    await ia.detectar()
    expect(importar).not.toHaveBeenCalled()

    const aoProgresso = jest.fn()
    await ia.preparar({ aoProgresso })
    expect(aoProgresso.mock.calls).toEqual([[0.25], [1]])
    expect(armazenamento.dados[FRASE_IA_CHAVE_BAIXADO]).toBe(
      'Qwen3-0.6B-q4f16_1-MLC',
    )
    // Aquecimento: uma resposta curta com o mesmo esquema.
    expect(webllm.motor.chat.completions.create).toHaveBeenCalledWith(
      expect.objectContaining({ max_tokens: 4 }),
    )
  })

  it('reads with WebLLM in JSON mode with the schema', async () => {
    const webllm = webllmFalso({ resposta: '{"valor":8000}' })
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: gpuFalsa(),
      importar: async () => webllm,
      armazenamento: armazenamentoFalso(),
    })
    await ia.detectar()
    await expect(ia.ler('salário de 8 mil')).resolves.toEqual({ valor: 8000 })
    const pedido = webllm.motor.chat.completions.create.mock.calls.at(-1)[0]
    expect(pedido.messages.at(-1)).toEqual({
      role: 'user',
      content: 'salário de 8 mil',
    })
    expect(pedido.response_format).toEqual({
      type: 'json_object',
      schema: JSON.stringify(TAREFA.esquema),
    })
    expect(pedido.extra_body).toEqual({ enable_thinking: false })
  })

  it('times out and interrupts the generation', async () => {
    const webllm = webllmFalso()
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      gpu: gpuFalsa(),
      importar: async () => webllm,
      armazenamento: armazenamentoFalso(),
      tempoMaximo: 20,
    })
    await ia.detectar()
    await ia.preparar()
    webllm.motor.chat.completions.create.mockImplementation(
      () => new Promise(() => {}),
    )
    await expect(ia.ler('ganho 6 mil')).rejects.toMatchObject({
      name: 'TimeoutError',
    })
    expect(webllm.motor.interruptGenerate).toHaveBeenCalled()
  })

  it('rejects a reply that is not JSON', async () => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: nanoFalso('available', 'Claro! O salário é 6 mil.'),
      gpu: undefined,
    })
    await ia.detectar()
    await expect(ia.ler('ganho 6 mil')).rejects.toMatchObject({
      name: 'JsonError',
    })
  })
})

describe('criarIaDaFrase: preferência "só regras"', () => {
  it('keeps the choice in storage', () => {
    const armazenamento = armazenamentoFalso()
    const ia = criarIaDaFrase(TAREFA, { armazenamento })
    expect(ia.soRegras).toBe(false)
    ia.soRegras = true
    expect(criarIaDaFrase(TAREFA, { armazenamento }).soRegras).toBe(true)
    ia.soRegras = false
    expect(armazenamento.dados).toEqual({})
  })

  it('survives a blocked storage', () => {
    const bloqueado = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('bloqueado')
      },
      removeItem: () => {
        throw new Error('bloqueado')
      },
    }
    const ia = criarIaDaFrase(TAREFA, { armazenamento: bloqueado })
    expect(() => {
      ia.soRegras = true
    }).not.toThrow()
    expect(ia.soRegras).toBe(false)
  })
})
