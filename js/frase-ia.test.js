/**
 * @jest-environment jsdom
 */

const {
  criarIaDaFrase,
  comPrazo,
  lerJsonDaIa,
  mensagensDaTarefa,
} = require('./frase-ia.js')

const TAREFA = {
  instrucoes: 'Leia a frase.',
  exemplos: [{ frase: 'ganho 5 mil', resposta: { valor: 5000 } }],
  esquema: { type: 'object' },
}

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

describe('lerJsonDaIa', () => {
  it('reads a plain or fenced object', () => {
    expect(lerJsonDaIa('{"a":1}')).toEqual({ a: 1 })
    expect(lerJsonDaIa('```json\n{"a":1}\n```')).toEqual({ a: 1 })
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

describe('criarIaDaFrase: detecção', () => {
  it('uses Gemini Nano when available', async () => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: nanoFalso('available'),
      armazenamento: armazenamentoFalso(),
    })
    await expect(ia.detectar()).resolves.toEqual({ estado: 'pronto' })
  })

  it.each(['downloadable', 'downloading'])(
    'offers Nano when it is %s',
    async (disponibilidade) => {
      const ia = criarIaDaFrase(TAREFA, {
        LanguageModel: nanoFalso(disponibilidade),
        armazenamento: armazenamentoFalso(),
      })
      await expect(ia.detectar()).resolves.toEqual({ estado: 'baixavel' })
    },
  )

  it('checks availability without declaring languages', async () => {
    const nano = nanoFalso('available')
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano })
    await ia.detectar()
    await ia.preparar()
    expect(nano.availability).toHaveBeenCalledWith()
    expect(nano.create.mock.calls[0][0]).not.toHaveProperty('expectedInputs')
  })

  it.each([
    ['no LanguageModel', {}],
    ['Nano unavailable', { LanguageModel: nanoFalso('unavailable') }],
    [
      'availability throwing',
      {
        LanguageModel: {
          availability: jest.fn(async () => {
            throw new Error('sem suporte')
          }),
        },
      },
    ],
  ])('reports indisponivel with %s', async (nome, ambiente) => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: undefined,
      ...ambiente,
    })
    await expect(ia.detectar()).resolves.toEqual({ estado: 'indisponivel' })
    await expect(ia.preparar()).rejects.toThrow()
  })
})

describe('criarIaDaFrase: preparação e leitura', () => {
  it('creates the Nano session at once (user activation) and reports progress', async () => {
    const nano = nanoFalso('downloadable')
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano })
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
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano })
    await ia.detectar()
    await expect(ia.ler('ganho 7 mil')).resolves.toEqual({ valor: 7000 })
    expect(nano.sessao.prompt).toHaveBeenCalledWith(
      'ganho 7 mil',
      expect.objectContaining({ responseConstraint: TAREFA.esquema }),
    )
    expect(nano.sessao.destroy).toHaveBeenCalled()
  })

  it('retries preparing after a failed create', async () => {
    const nano = nanoFalso('downloadable')
    nano.create.mockRejectedValueOnce(new Error('falhou'))
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano })
    await ia.detectar()
    await expect(ia.preparar()).rejects.toThrow('falhou')
    await expect(ia.preparar()).resolves.toBe(nano.sessao)
    expect(nano.create).toHaveBeenCalledTimes(2)
  })

  it('keeps the shared session when the first reading is cancelled while preparing', async () => {
    const nano = nanoFalso('available')
    let liberar
    nano.create.mockImplementation(
      () =>
        new Promise((resolve) => {
          liberar = () => resolve(nano.sessao)
        }),
    )
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano })
    await ia.detectar()
    const controle = new AbortController()
    const primeira = ia.ler('ganho 5 mil', { signal: controle.signal })
    controle.abort()
    await expect(primeira).rejects.toMatchObject({ name: 'AbortError' })

    const segunda = ia.ler('ganho 6 mil')
    liberar()
    await expect(segunda).resolves.toEqual({ valor: 6000 })
    expect(nano.create).toHaveBeenCalledTimes(1)
    expect(nano.create.mock.calls[0][0].signal).toBeUndefined()
  })

  it('creates another session after Chrome drops the shared one', async () => {
    const nano = nanoFalso('available')
    const ia = criarIaDaFrase(TAREFA, { LanguageModel: nano })
    await ia.detectar()
    await ia.ler('ganho 6 mil')
    nano.sessao.clone.mockRejectedValueOnce(new Error('sessão encerrada'))
    await expect(ia.ler('ganho 6 mil')).rejects.toThrow('sessão encerrada')
    await expect(ia.ler('ganho 6 mil')).resolves.toEqual({ valor: 6000 })
    expect(nano.create).toHaveBeenCalledTimes(2)
  })

  it('times out and aborts the Nano generation', async () => {
    const nano = nanoFalso('available')
    let aborted = false
    nano.sessao.prompt.mockImplementation(
      (texto, { signal }) =>
        new Promise(() => {
          signal?.addEventListener('abort', () => {
            aborted = true
          })
        }),
    )
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: nano,
      tempoMaximo: 20,
    })
    await ia.detectar()
    await expect(ia.ler('ganho 6 mil')).rejects.toMatchObject({
      name: 'TimeoutError',
    })
    expect(aborted).toBe(true)
  })

  it('rejects a reply that is not JSON', async () => {
    const ia = criarIaDaFrase(TAREFA, {
      LanguageModel: nanoFalso('available', 'Claro! O salário é 6 mil.'),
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

  it('survives a blocked storage and keeps the choice in memory', () => {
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
    expect(ia.soRegras).toBe(false)
    expect(() => {
      ia.soRegras = true
    }).not.toThrow()
    expect(ia.soRegras).toBe(true)
    expect(() => {
      ia.soRegras = false
    }).not.toThrow()
    expect(ia.soRegras).toBe(false)
  })
})
