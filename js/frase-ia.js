const FRASE_IA_TEMPO_MAXIMO = 20000
const FRASE_IA_CHAVE_PREFERENCIA = 'frase-ia:preferencia'

function erroDaIa(nome, mensagem) {
  const erro = new Error(mensagem)
  erro.name = nome
  return erro
}

function comPrazo(promessa, { tempoMaximo, signal, aoCancelar } = {}) {
  return new Promise((resolve, reject) => {
    let terminou = false
    const fim = (acao, valor) => {
      if (terminou) return
      terminou = true
      clearTimeout(relogio)
      signal?.removeEventListener('abort', aoAbortar)
      acao(valor)
    }
    const cancelar = (erro) => {
      try {
        aoCancelar?.()
      } catch {}
      fim(reject, erro)
    }
    const aoAbortar = () =>
      cancelar(erroDaIa('AbortError', 'Leitura cancelada.'))
    const relogio =
      tempoMaximo > 0
        ? setTimeout(
            () =>
              cancelar(
                erroDaIa('TimeoutError', 'A IA demorou demais para responder.'),
              ),
            tempoMaximo,
          )
        : null
    if (signal?.aborted) {
      aoAbortar()
      return
    }
    signal?.addEventListener('abort', aoAbortar)
    Promise.resolve(promessa).then(
      (valor) => fim(resolve, valor),
      (erro) => fim(reject, erro),
    )
  })
}

function lerJsonDaIa(texto) {
  const limpo = String(texto ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  let objeto
  try {
    objeto = JSON.parse(limpo)
  } catch {
    throw erroDaIa('JsonError', 'A IA não respondeu em JSON.')
  }
  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) {
    throw erroDaIa('JsonError', 'A IA não respondeu com um objeto JSON.')
  }
  return objeto
}

function mensagensDaTarefa({ instrucoes, exemplos = [] }) {
  const mensagens = [{ role: 'system', content: instrucoes }]
  exemplos.forEach(({ frase, resposta }) => {
    mensagens.push({ role: 'user', content: frase })
    mensagens.push({ role: 'assistant', content: JSON.stringify(resposta) })
  })
  return mensagens
}

function ambientePadrao() {
  const global = typeof globalThis !== 'undefined' ? globalThis : {}
  let armazenamento = null
  try {
    armazenamento = global.localStorage ?? null
  } catch {
    // localStorage bloqueado em modo privado de alguns navegadores.
  }
  return {
    LanguageModel: global.LanguageModel,
    armazenamento,
    tempoMaximo: FRASE_IA_TEMPO_MAXIMO,
  }
}

function lerChave(armazenamento, chave) {
  try {
    return armazenamento?.getItem(chave) ?? null
  } catch {
    return null
  }
}

function gravarChave(armazenamento, chave, valor) {
  try {
    if (valor === null) armazenamento?.removeItem(chave)
    else armazenamento?.setItem(chave, valor)
  } catch {
    // Sem armazenamento, a escolha vale só nesta visita.
  }
}

function criarIaDaFrase(tarefa, ambiente = {}) {
  const config = { ...ambientePadrao(), ...ambiente }
  let estado = 'indisponivel'
  let base = null
  let preparando = null
  let preferenciaSoRegras =
    lerChave(config.armazenamento, FRASE_IA_CHAVE_PREFERENCIA) === 'regras'

  async function detectar() {
    estado = 'indisponivel'
    if (config.LanguageModel?.availability) {
      try {
        const disponibilidade = await config.LanguageModel.availability()
        if (disponibilidade === 'available') estado = 'pronto'
        else if (
          disponibilidade === 'downloadable' ||
          disponibilidade === 'downloading'
        ) {
          estado = 'baixavel'
        }
      } catch {
        estado = 'indisponivel'
      }
    }
    return { estado }
  }

  function preparar({ aoProgresso } = {}) {
    if (estado === 'indisponivel' || !config.LanguageModel?.create) {
      return Promise.reject(
        erroDaIa('IndisponivelError', 'Nenhuma IA no navegador.'),
      )
    }
    if (base) return Promise.resolve(base)
    if (preparando) return preparando
    // Sem await antes do create para preservar a ativação do clique no Chrome.
    // Sem signal: abortar o do create destrói a sessão mesmo depois de pronta.
    const [sistema, ...iniciais] = mensagensDaTarefa(tarefa)
    preparando = config.LanguageModel.create({
      initialPrompts: [sistema, ...iniciais],
      monitor(monitor) {
        monitor.addEventListener('downloadprogress', (evento) => {
          aoProgresso?.(evento.loaded)
        })
      },
    }).then(
      (sessao) => {
        base = sessao
        estado = 'pronto'
        return sessao
      },
      (erro) => {
        preparando = null
        throw erro
      },
    )
    return preparando
  }

  async function gerar(texto, { signal } = {}) {
    // Cada leitura usa um clone, para uma frase não contaminar a próxima.
    const origem = base
    let sessao
    try {
      sessao = await origem.clone({ signal })
    } catch (erro) {
      if (!signal?.aborted && base === origem) {
        base = null
        preparando = null
        origem.destroy?.()
      }
      throw erro
    }
    try {
      return await sessao.prompt(texto, {
        responseConstraint: tarefa.esquema,
        signal,
      })
    } finally {
      sessao.destroy?.()
    }
  }

  async function ler(texto, { signal, tempoMaximo } = {}) {
    const prazo = tempoMaximo ?? config.tempoMaximo
    await comPrazo(preparar(), {
      tempoMaximo: prazo * 3,
      signal,
    })
    const controle = new AbortController()
    const resposta = await comPrazo(gerar(texto, { signal: controle.signal }), {
      tempoMaximo: prazo,
      signal,
      aoCancelar: () => controle.abort(),
    })
    return lerJsonDaIa(resposta)
  }

  return {
    detectar,
    preparar,
    ler,
    get estado() {
      return estado
    },
    get soRegras() {
      return preferenciaSoRegras
    },
    set soRegras(valor) {
      preferenciaSoRegras = Boolean(valor)
      gravarChave(
        config.armazenamento,
        FRASE_IA_CHAVE_PREFERENCIA,
        preferenciaSoRegras ? 'regras' : null,
      )
    },
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    criarIaDaFrase,
    comPrazo,
    lerJsonDaIa,
    mensagensDaTarefa,
    FRASE_IA_CHAVE_PREFERENCIA,
  }
}

if (typeof window !== 'undefined') {
  window.criarIaDaFrase = criarIaDaFrase
}
