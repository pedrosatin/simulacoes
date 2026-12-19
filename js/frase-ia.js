// Leitura de uma frase por um modelo de linguagem que roda no navegador.
// A frase nunca sai do aparelho: só o modelo e a biblioteca são baixados.
//
// Ordem dos motores:
// 1. Gemini Nano, pela Prompt API do Chrome (global LanguageModel);
// 2. um modelo pequeno do WebLLM, por WebGPU, baixado só quando a pessoa
//    aceita;
// 3. nenhum: a página segue com as regras de js/frase.js, que também são a
//    reserva em qualquer erro, timeout ou JSON inválido.
//
// Genérico: a página passa as instruções, os exemplos e o esquema JSON da
// resposta, e valida o objeto devolvido antes de usar.

const FRASE_IA_WEBLLM_URL =
  'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm'

// Modelo do WebLLM: o Qwen3-0.6B leu as frases de teste melhor que o
// Qwen2.5-0.5B e o Llama-3.2-1B. A variante f32 serve placas sem shader-f16;
// sem o modo de raciocínio, a resposta sai direto em JSON.
const FRASE_IA_MODELO = {
  id: 'Qwen3-0.6B-q4f16_1-MLC',
  idSemF16: 'Qwen3-0.6B-q4f32_1-MLC',
  megabytes: 340,
  opcoes: { extra_body: { enable_thinking: false } },
}

const FRASE_IA_TEMPO_MAXIMO = 20000

// Chaves do localStorage.
const FRASE_IA_CHAVE_BAIXADO = 'frase-ia:webllm'
const FRASE_IA_CHAVE_PREFERENCIA = 'frase-ia:preferencia'

/** Erro com nome, para a página dizer o que aconteceu. */
function erroDaIa(nome, mensagem) {
  const erro = new Error(mensagem)
  erro.name = nome
  return erro
}

/**
 * A promessa com prazo e cancelamento. No prazo ou no abort, chama
 * aoCancelar (para interromper a geração) e rejeita com TimeoutError ou
 * AbortError.
 */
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
      } catch {
        // O cancelamento é o melhor esforço: o erro que vale é o do prazo.
      }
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

/**
 * O objeto JSON da resposta do modelo. Aceita a resposta cercada por ```json
 * ou depois de um bloco <think> vazio, que alguns modelos mandam mesmo com a
 * saída restrita. Lança JsonError se não for um objeto.
 */
function lerJsonDaIa(texto) {
  const limpo = String(texto ?? '')
    .replace(/<think>[\s\S]*?<\/think>/g, '')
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

/** Instruções e exemplos como mensagens de chat. */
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
    // localStorage bloqueado (modo privado de alguns navegadores).
  }
  return {
    LanguageModel: global.LanguageModel,
    gpu: global.navigator?.gpu,
    armazenamento,
    importar: (url) => import(url),
    modelo: FRASE_IA_MODELO,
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

/**
 * Motor do Gemini Nano. A sessão base guarda as instruções e os exemplos;
 * cada leitura usa um clone, para uma frase não contaminar a próxima.
 */
function motorNano(LanguageModel, tarefa) {
  let base = null
  return {
    nome: 'nano',
    async estado() {
      const disponibilidade = await LanguageModel.availability()
      if (disponibilidade === 'available') return 'pronto'
      if (
        disponibilidade === 'downloadable' ||
        disponibilidade === 'downloading'
      ) {
        return 'baixavel'
      }
      return 'indisponivel'
    },
    // Sem await antes do create: o download do Chrome exige a ativação do
    // clique, que se perde depois do primeiro await.
    preparar({ aoProgresso, signal } = {}) {
      if (base) return Promise.resolve(base)
      const [sistema, ...iniciais] = mensagensDaTarefa(tarefa)
      return LanguageModel.create({
        initialPrompts: [sistema, ...iniciais],
        signal,
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (evento) => {
            aoProgresso?.(evento.loaded)
          })
        },
      }).then((sessao) => {
        base = sessao
        return sessao
      })
    },
    async gerar(texto, { signal } = {}) {
      const sessao = await base.clone({ signal })
      try {
        return await sessao.prompt(texto, {
          responseConstraint: tarefa.esquema,
          signal,
        })
      } finally {
        sessao.destroy?.()
      }
    },
  }
}

/**
 * Motor do WebLLM. A biblioteca vem do CDN só depois do aceite; o modelo
 * fica no Cache API entre as visitas.
 */
function motorWebllm(ambiente, tarefa) {
  const { gpu, armazenamento, importar, modelo } = ambiente
  let biblioteca = null
  let motor = null
  let idDoModelo = modelo.id
  // O WebLLM gera uma resposta por vez.
  let fila = Promise.resolve()

  const pedidoDoModelo = (messages, maximo) => ({
    ...modelo.opcoes,
    messages,
    temperature: 0,
    max_tokens: maximo,
    response_format: {
      type: 'json_object',
      schema: JSON.stringify(tarefa.esquema),
    },
  })

  const carregarBiblioteca = async () => {
    biblioteca ??= await importar(FRASE_IA_WEBLLM_URL)
    return biblioteca
  }

  return {
    nome: 'webllm',
    megabytes: modelo.megabytes,
    async estado() {
      const adaptador = await gpu.requestAdapter()
      if (!adaptador) return 'indisponivel'
      if (modelo.idSemF16 && !adaptador.features?.has?.('shader-f16')) {
        idDoModelo = modelo.idSemF16
      }
      // A biblioteca só é buscada se a pessoa já aceitou o download antes.
      if (lerChave(armazenamento, FRASE_IA_CHAVE_BAIXADO) !== idDoModelo) {
        return 'baixavel'
      }
      const { hasModelInCache } = await carregarBiblioteca()
      if (typeof hasModelInCache === 'function') {
        if (await hasModelInCache(idDoModelo)) return 'pronto'
        gravarChave(armazenamento, FRASE_IA_CHAVE_BAIXADO, null)
        return 'baixavel'
      }
      return 'pronto'
    },
    async preparar({ aoProgresso, signal } = {}) {
      if (motor) return motor
      const { CreateMLCEngine } = await carregarBiblioteca()
      if (signal?.aborted) throw erroDaIa('AbortError', 'Download cancelado.')
      const carregado = await CreateMLCEngine(idDoModelo, {
        initProgressCallback: (relatorio) => aoProgresso?.(relatorio.progress),
      })
      gravarChave(armazenamento, FRASE_IA_CHAVE_BAIXADO, idDoModelo)
      // A primeira geração compila a gramática do esquema e os shaders: uma
      // resposta curta agora poupa esse tempo na primeira frase.
      await carregado.chat.completions
        .create(pedidoDoModelo([{ role: 'user', content: '{}' }], 4))
        .catch(() => {})
      motor = carregado
      return motor
    },
    gerar(texto) {
      const pedido = fila.then(async () => {
        const resposta = await motor.chat.completions.create(
          pedidoDoModelo(
            [...mensagensDaTarefa(tarefa), { role: 'user', content: texto }],
            200,
          ),
        )
        return resposta.choices?.[0]?.message?.content
      })
      fila = pedido.catch(() => {})
      return pedido
    },
    interromper() {
      motor?.interruptGenerate?.()
    },
  }
}

/**
 * A IA de uma tarefa: { instrucoes, exemplos: [{ frase, resposta }],
 * esquema }. O ambiente troca as globais do navegador nos testes.
 *
 * detectar() → { motor: 'nano'|'webllm'|null, estado: 'pronto'|'baixavel'|
 * 'indisponivel', megabytes }
 * preparar({ aoProgresso(fração 0..1), signal }) baixa ou carrega o modelo.
 * ler(texto, { signal, tempoMaximo }) → o objeto JSON lido.
 */
function criarIaDaFrase(tarefa, ambiente = {}) {
  const config = { ...ambientePadrao(), ...ambiente }
  let motor = null
  let estado = 'indisponivel'
  let preparando = null

  async function testarCandidato(candidato) {
    try {
      const achado = await candidato.estado()
      return achado === 'indisponivel' ? null : { candidato, achado }
    } catch {
      return null
    }
  }

  async function detectar() {
    let escolhido = null
    if (config.LanguageModel?.availability) {
      escolhido = await testarCandidato(motorNano(config.LanguageModel, tarefa))
    }
    if (!escolhido && config.gpu?.requestAdapter) {
      escolhido = await testarCandidato(motorWebllm(config, tarefa))
    }
    if (escolhido) {
      motor = escolhido.candidato
      estado = escolhido.achado
    }
    return {
      motor: motor?.nome ?? null,
      estado,
      megabytes: motor?.megabytes ?? null,
    }
  }

  function preparar(opcoes = {}) {
    if (!motor) {
      return Promise.reject(
        erroDaIa('IndisponivelError', 'Nenhuma IA no navegador.'),
      )
    }
    preparando ??= motor.preparar(opcoes).then(
      (pronto) => {
        estado = 'pronto'
        return pronto
      },
      (erro) => {
        preparando = null
        throw erro
      },
    )
    return preparando
  }

  async function ler(texto, { signal, tempoMaximo } = {}) {
    const prazo = tempoMaximo ?? config.tempoMaximo
    // Carregar o modelo do cache pode levar mais que uma leitura.
    await comPrazo(preparar({ signal }), {
      tempoMaximo: prazo * 3,
      signal,
    })
    const controle = new AbortController()
    const resposta = await comPrazo(
      motor.gerar(texto, { signal: controle.signal }),
      {
        tempoMaximo: prazo,
        signal,
        aoCancelar: () => {
          controle.abort()
          motor.interromper?.()
        },
      },
    )
    return lerJsonDaIa(resposta)
  }

  return {
    detectar,
    preparar,
    ler,
    get motor() {
      return motor?.nome ?? null
    },
    get estado() {
      return estado
    },
    // "Só regras" de vez, guardado no aparelho.
    get soRegras() {
      return (
        lerChave(config.armazenamento, FRASE_IA_CHAVE_PREFERENCIA) === 'regras'
      )
    },
    set soRegras(valor) {
      gravarChave(
        config.armazenamento,
        FRASE_IA_CHAVE_PREFERENCIA,
        valor ? 'regras' : null,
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
    FRASE_IA_WEBLLM_URL,
    FRASE_IA_MODELO,
    FRASE_IA_CHAVE_BAIXADO,
    FRASE_IA_CHAVE_PREFERENCIA,
  }
}

if (typeof window !== 'undefined') {
  window.criarIaDaFrase = criarIaDaFrase
}
