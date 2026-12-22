// Leitura de uma frase em português para preencher uma calculadora:
// "ganho 6 mil, tenho 2 filhos e pago 300 de plano". São regras, sem modelo
// de linguagem: roda em qualquer navegador, sem rede, e nada sai do aparelho.
//
// Valores aceitos: 6000, 6.000, 6.000,50, 6,5 mil, 6 mil e 500, 6k,
// seis mil e quinhentos, R$ 6.000,00. Cada valor vai para a palavra-chave
// mais próxima no mesmo trecho da frase (trechos separados por vírgula,
// ponto ou "e"). Genérico: cada página descreve os seus campos.
//
// A leitura devolve também de onde veio cada valor (posição da palavra-chave
// e do número no texto original), para a página perguntar o que ficou
// ambíguo e reescrever a frase com a resposta.

const PALAVRAS_NUMERO = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  duzentas: 200,
  trezentos: 300,
  trezentas: 300,
  quatrocentos: 400,
  quatrocentas: 400,
  quinhentos: 500,
  quinhentas: 500,
  seiscentos: 600,
  seiscentas: 600,
  setecentos: 700,
  setecentas: 700,
  oitocentos: 800,
  oitocentas: 800,
  novecentos: 900,
  novecentas: 900,
}

const MULTIPLICADORES = { mil: 1000, k: 1000, milhao: 1e6, milhoes: 1e6 }

// Palavras entre o valor e a palavra-chave que não mudam o sentido:
// "300 de plano", "6 mil reais por mês".
const PALAVRAS_DE_LIGACAO = new Set([
  'de',
  'do',
  'da',
  'dos',
  'das',
  'no',
  'na',
  'em',
  'com',
  'reais',
  'real',
  'por',
  'mes',
  'mensal',
  'mensais',
  'mensalmente',
  'cada',
  'eh',
  'ao',
  'pra',
  'pro',
  'para',
  'pelo',
  'pela',
  'o',
  'a',
  'os',
  'as',
  'meu',
  'minha',
  'meus',
  'minhas',
  // Gíria de reais: "6 mil pila", "300 contos".
  'pila',
  'pilas',
  'conto',
  'contos',
  'paus',
])

// Depois de um número, contam vezes ou tempo, não dinheiro: "24 parcelas de
// 300", "12x", "5 anos".
const PRAZOS = new Set([
  'parcela',
  'parcelas',
  'prestacao',
  'prestacoes',
  'vez',
  'vezes',
  'x',
  'meses',
  'anos',
  'dias',
])

// Palavras de moeda entre o número e o "por ano": "72 mil reais por ano".
const MOEDA = new Set([
  'reais',
  'real',
  'pila',
  'pilas',
  'conto',
  'contos',
  'paus',
])

// "sem filhos", "nenhum dependente", "não pago plano": a palavra-chave
// seguinte não recebe valor (contagem vale zero).
const NEGACOES = new Set(['sem', 'nenhum', 'nenhuma', 'nao'])

const SEPARADORES = new Set([',', ';', '.', '!', '?', '\n'])

// Pistas de quem paga, para campos marcados como `pago` (a parte que sai do
// salário, como o vale-refeição): "pago 50 de VR" e "VR descontado" são
// desconto; "tenho 2.100 de VR" é o benefício recebido. Com as duas pistas
// no trecho, vale a de pagamento ("tenho 50 de VR descontado").
const PISTAS_PAGO = ['pago', 'pagar', 'pagamos', 'pagando', 'descont', 'abat']
const PISTAS_RECEBIDO = [
  'tenho',
  'tem',
  'ganh',
  'recebo',
  'recebe',
  'recebi',
  'empresa',
  'beneficio',
]

/**
 * Minúsculas, sem acento, sem "R$" e com hífen e barra como espaço. Mantém o
 * tamanho do texto, letra a letra, para cada token apontar para o trecho
 * original que a página pode reescrever.
 */
function normalizarFrase(texto) {
  let saida = ''
  for (const letra of String(texto ?? '')) {
    const base = letra
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    saida += base.length === letra.length ? base : letra
  }
  return saida.replace(/r\$/g, '  ').replace(/[-_/]/g, ' ')
}

const PADRAO_TOKEN = /\d+(?:[.,]\d+)*|[a-z]+|%|[,;.!?\n]/g

/** Tokens com a posição no texto original: { token, de, ate }. */
function tokensComPosicao(texto) {
  const original = String(texto ?? '')
  return [...normalizarFrase(original).matchAll(PADRAO_TOKEN)].map((achado) => {
    const de = achado.index
    // "é" sozinho é verbo ("o plano é 300"), não o "e" que separa trechos.
    const token =
      achado[0] === 'e' && /é/i.test(original[de]) ? 'eh' : achado[0]
    return { token, de, ate: de + achado[0].length }
  })
}

function tokensDaFrase(texto) {
  return tokensComPosicao(texto).map(({ token }) => token)
}

/**
 * Número escrito com algarismos, no padrão brasileiro: "6.000,50" (ponto de
 * milhar, vírgula decimal), "6,5", "6000". "6.5" e "6000.00" valem como
 * decimal com ponto. NaN no que não for número.
 */
function lerAlgarismos(token) {
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(token)) {
    return Number(token.replace(/\./g, '').replace(',', '.'))
  }
  if (/^\d+(,\d+)?$/.test(token)) return Number(token.replace(',', '.'))
  if (/^\d+\.\d{1,2}$/.test(token)) return Number(token)
  return NaN
}

const ehAlgarismo = (token) => /^\d/.test(token)
const ehNumeroPorExtenso = (token) => token in PALAVRAS_NUMERO

/**
 * Palavras-chave dos campos, já separadas em partes. As de mais de uma
 * palavra vêm primeiro: "vale refeicao" vence o "vale" sozinho.
 */
function prepararCampos(campos) {
  return campos
    .flatMap((campo) =>
      campo.palavras.map((palavra) => ({ campo, partes: palavra.split(' ') })),
    )
    .toSorted((a, b) => b.partes.length - a.partes.length)
}

const casaAlguma = (token, partes) =>
  partes.some((parte) => casaParte(token, parte))

// Parte curta ("vr", "vt") só vale inteira; a partir de 4 letras vale como
// início da palavra ("filh" pega filho, filhos, filha). Um "=" no fim pede a
// palavra inteira mesmo assim: "metro=" não pega "metros".
function casaParte(token, parte) {
  if (parte.endsWith('=')) return token === parte.slice(0, -1)
  return parte.length >= 4 ? token.startsWith(parte) : token === parte
}

/** A palavra-chave que começa no token i, com quantos tokens ela ocupa. */
function palavraChaveEm(toks, i, chaves) {
  for (const chave of chaves) {
    if (chave.partes.every((parte, k) => casaParte(toks[i + k] || '', parte))) {
      return { campo: chave.campo, tamanho: chave.partes.length }
    }
  }
  return null
}

/**
 * Um valor pode continuar depois de "mil" ou de um "e" ("6 mil e 500")
 * desde que o número seguinte não seja de outro campo. Em "ganho 6 mil e
 * 500 de plano", o 500 é o plano: a palavra-chave depois dele é de outro
 * campo que o "ganho" antes do valor. Sem palavra-chave antes, a do fim
 * nomeia o valor inteiro: "2 mil e 500 reais de salário" é 2.500.
 * campoAnterior: nome do campo da última palavra-chave do trecho, ou null.
 */
function proximoNumeroEhDeOutroCampo(toks, inicio, chaves, campoAnterior) {
  let j = inicio + 1
  while (j < toks.length && PALAVRAS_DE_LIGACAO.has(toks[j])) j++
  const chave = j < toks.length ? palavraChaveEm(toks, j, chaves) : null
  if (!chave) return false
  // Contagem não leva "mil": em "6 mil e 2 filhos", o 2 é dos filhos.
  if (chave.campo.tipo === 'contagem') return true
  return campoAnterior !== null && chave.campo.nome !== campoAnterior
}

/**
 * @typedef {{ kind: 'algarismo', valor: number }
 *   | { kind: 'extenso', valor: number }
 *   | { kind: 'multiplicador', fator: number }
 *   | { kind: 'outro' }} TokenNumerico
 */

/** @returns {TokenNumerico} */
function classificarTokenNumerico(token) {
  if (!token) return { kind: 'outro' }
  if (ehAlgarismo(token)) {
    return { kind: 'algarismo', valor: lerAlgarismos(token) }
  }
  if (ehNumeroPorExtenso(token)) {
    return { kind: 'extenso', valor: PALAVRAS_NUMERO[token] }
  }
  if (token in MULTIPLICADORES) {
    return { kind: 'multiplicador', fator: MULTIPLICADORES[token] }
  }
  return { kind: 'outro' }
}

function ehAnual(toks, inicio) {
  let k = inicio
  while (MOEDA.has(toks[k])) k++
  return (
    toks[k] === 'anual' ||
    toks[k] === 'anuais' ||
    (['por', 'ao', 'no'].includes(toks[k]) && toks[k + 1] === 'ano')
  )
}

function podeSomarValor(estado, item, toks, indice, chaves, campoAnterior) {
  if (item.kind !== 'algarismo' && item.kind !== 'extenso') return false
  if (estado.anterior === null) return true
  if (item.valor >= 1000) return false
  if (proximoNumeroEhDeOutroCampo(toks, indice, chaves, campoAnterior)) {
    return false
  }
  if (estado.anterior === 'multiplicador') return true
  return (
    estado.anterior === 'extenso' &&
    item.kind === 'extenso' &&
    estado.ultimoValor >= 20 &&
    item.valor < estado.ultimoValor
  )
}

function avancarNumero(estado, toks, j, chaves, campoAnterior) {
  const token = toks[j]
  const item = classificarTokenNumerico(token)
  if (item.kind === 'algarismo' || item.kind === 'extenso') {
    if (
      Number.isNaN(item.valor) ||
      !podeSomarValor(estado, item, toks, j, chaves, campoAnterior)
    ) {
      return false
    }
    estado.grupo += item.valor
    estado.ultimoValor = item.valor
    estado.anterior = item.kind
    return true
  }
  if (
    item.kind === 'multiplicador' &&
    estado.anterior !== 'multiplicador' &&
    (estado.anterior !== null || token === 'mil')
  ) {
    estado.total += (estado.anterior === null ? 1 : estado.grupo) * item.fator
    estado.grupo = 0
    estado.usouMultiplicador = true
    estado.anterior = 'multiplicador'
    return true
  }
  return (
    token === 'e' &&
    estado.anterior !== null &&
    estado.anterior !== 'algarismo' &&
    podeSomarValor(
      estado,
      classificarTokenNumerico(toks[j + 1]),
      toks,
      j + 1,
      chaves,
      campoAnterior,
    )
  )
}

/**
 * Lê o número que começa no token i. Devolve o valor, o primeiro token
 * depois dele e se ele é uma contagem possível (inteiro, sem "mil").
 * null quando o token i não começa um número.
 */
function lerNumero(toks, i, chaves, campoAnterior = null) {
  const primeiro = toks[i]
  const inicio = classificarTokenNumerico(primeiro)
  if (
    inicio.kind === 'outro' ||
    (inicio.kind === 'multiplicador' && primeiro !== 'mil')
  ) {
    return null
  }

  const estado = {
    total: 0,
    grupo: 0,
    usouMultiplicador: false,
    anterior: null,
    ultimoValor: 0,
  }
  let j = i
  while (
    j < toks.length &&
    avancarNumero(estado, toks, j, chaves, campoAnterior)
  ) {
    j++
  }

  if (estado.anterior === null) return null
  const valor = Math.round((estado.total + estado.grupo) * 100) / 100
  return {
    valor,
    fim: j,
    contagem: !estado.usouMultiplicador && Number.isInteger(valor),
    percentual:
      toks[j] === '%' || (toks[j] === 'por' && toks[j + 1] === 'cento'),
    anual: ehAnual(toks, j),
    prazo: PRAZOS.has(toks[j]),
    // "um" e "uma" sozinhos podem ser artigo: "ganho um salário de 6 mil".
    artigo: j === i + 1 && (primeiro === 'um' || primeiro === 'uma'),
  }
}

/**
 * Lê a frase e devolve { valores, naoUsados, origens }.
 *
 * campos: [{ nome, palavras, tipo, forte, principal, pago }]
 * - palavras: palavras-chave sem acento; "na conta" ocupa dois tokens.
 * - tipo: 'valor' (dinheiro, soma se aparecer mais de uma vez) ou
 *   'contagem' (inteiro de 0 a 20; "sem filhos" vale zero).
 * - principal: campos que disputam o mesmo lugar (bruto ou líquido); só
 *   um entra, o do par mais forte, e o outro valor vai para naoUsados. Um
 *   valor sem nenhuma palavra-chave ao alcance vai para o principal marcado
 *   como padrao, se ainda estiver vazio.
 * - forte: vence uma palavra-chave fraca à mesma distância ("quero ganhar
 *   5 mil líquido": líquido vence ganhar).
 * - generico: palavra-chave que só leva o número quando nenhuma outra
 *   alcança ("desconto de 50 no VR" é do VR) e que não separa pares.
 * - minimo, maximo: faixa aceita no campo (um salário de R$ 2 é outra
 *   coisa). Número fora da faixa, ou grande demais para conta, vai para
 *   naoUsados.
 * - pago: o campo é a parte que a pessoa paga. Com pista de recebimento no
 *   trecho e nenhuma de pagamento ("tenho 2.100 de VR"), o número fica de
 *   fora com motivo 'recebido'; sem pista nenhuma, a origem sai com
 *   sentido 'indefinido', para a página perguntar.
 *
 * valores: { nome: número } só com os campos encontrados.
 * naoUsados: [{ valor, percentual, motivo?, campo? }] números que não foram
 *   para nenhum campo; motivo 'recebido' (com o campo) ou 'anual'.
 * origens: [{ campo, valor, palavra, chave, numero, sentido? }] de onde veio
 *   cada valor: palavra-chave normalizada (null no valor sem palavra-chave)
 *   e as faixas { de, ate } da palavra e do número no texto original.
 */
function lerFrase(texto, campos) {
  const chaves = prepararCampos(campos)
  const comPosicao = tokensComPosicao(texto)
  const toks = comPosicao.map(({ token }) => token)
  const valores = {}
  const naoUsados = []
  const origens = []
  let principal = null

  // Trechos: separados por pontuação e pelos "e" que não fazem parte de
  // um número.
  const numeros = []
  const palavras = []
  const pistasPago = new Set()
  const pistasRecebido = new Set()
  let trecho = 0
  let campoAnterior = null
  for (let i = 0; i < toks.length;) {
    const token = toks[i]
    if (SEPARADORES.has(token) || token === 'e') {
      trecho++
      campoAnterior = null
      i++
      continue
    }
    if (casaAlguma(token, PISTAS_PAGO)) pistasPago.add(trecho)
    if (casaAlguma(token, PISTAS_RECEBIDO)) pistasRecebido.add(trecho)
    const numero = lerNumero(toks, i, chaves, campoAnterior)
    if (numero) {
      numeros.push({ ...numero, inicio: i, trecho })
      i = numero.fim
      continue
    }
    const chave = palavraChaveEm(toks, i, chaves)
    if (chave) {
      const negada = [toks[i - 1], toks[i - 2]].some((t) => NEGACOES.has(t))
      palavras.push({ ...chave, posicao: i, trecho, negada })
      campoAnterior = chave.campo.nome
      i += chave.tamanho
      continue
    }
    i++
  }

  const atribuir = (campo, valor) => {
    if (campo.principal) {
      if (principal) return false
      principal = campo.nome
    }
    if (campo.tipo === 'valor' && campo.nome in valores) {
      valores[campo.nome] =
        Math.round((valores[campo.nome] + valor) * 100) / 100
    } else if (campo.nome in valores) {
      return false
    } else {
      valores[campo.nome] = valor
    }
    return true
  }

  // Palavra-chave negada não recebe número: "sem filhos" vale zero
  // dependentes, e em "não pago plano 300" o 300 fica sem campo.
  palavras
    .filter((p) => p.negada)
    .forEach((p) => {
      p.usada = true
      if (!p.campo.principal && !(p.campo.nome in valores)) {
        valores[p.campo.nome] = 0
      }
    })

  const compativel = (numero, campo) => {
    if (numero.percentual || numero.anual || numero.prazo) return false
    if (!Number.isFinite(numero.valor)) return false
    // "um" sozinho só conta gente ("tenho um filho"); dinheiro não.
    if (numero.artigo && campo.tipo !== 'contagem') return false
    if (numero.valor > (campo.maximo ?? Number.MAX_SAFE_INTEGER)) return false
    if (campo.tipo === 'contagem') {
      return numero.contagem && numero.valor >= 0 && numero.valor <= 20
    }
    return numero.valor > 0 && numero.valor >= (campo.minimo ?? 0)
  }

  // Palavra-chave ao alcance do número: no mesmo trecho e sem outro número
  // ou outra palavra-chave no meio. Em "300 de plano 200 de vr", o 200 não
  // alcança o plano. Devolve os tokens entre os dois, ou null.
  const entre = (numero, palavra) => {
    if (palavra.trecho !== numero.trecho) return null
    const depois = palavra.posicao >= numero.fim
    const de = depois ? numero.fim : palavra.posicao + palavra.tamanho
    const ate = depois ? palavra.posicao : numero.inicio
    // "um" como artigo e prazos não separam: "pago 300 de um plano",
    // "consignado em 24 parcelas de 300". Palavra-chave genérica também
    // não: em "VR com desconto de 50", o 50 ainda alcança o VR.
    const atravessa =
      numeros.some(
        (o) =>
          o !== numero &&
          !o.artigo &&
          !o.prazo &&
          o.inicio >= de &&
          o.inicio < ate,
      ) ||
      palavras.some(
        (o) =>
          o !== palavra &&
          !o.campo.generico &&
          o.posicao >= de &&
          o.posicao < ate,
      )
    return atravessa ? null : { depois, meio: toks.slice(de, ate) }
  }

  // Pares número e palavra-chave ao alcance, do mais barato ao mais caro.
  const pares = []
  numeros.forEach((numero, n) => {
    palavras.forEach((palavra, p) => {
      if (palavra.usada || !compativel(numero, palavra.campo)) return
      const ligacao = entre(numero, palavra)
      if (!ligacao) return
      const { depois, meio } = ligacao
      // "300 de plano": o "de" prende o valor à palavra-chave seguinte e
      // vence "plano 200" logo depois.
      const preso =
        depois && meio.length === 1 && ['de', 'do', 'da'].includes(meio[0])
      const distancia = preso
        ? 0
        : 1 +
          meio.filter(
            (t) => !PALAVRAS_DE_LIGACAO.has(t) && t !== 'um' && t !== 'uma',
          ).length
      // Sem "de", "plano 300" (palavra antes) vence "300 vr" (depois); a
      // palavra fraca perde para a forte.
      const custo =
        distancia +
        (depois ? 0.1 : 0) +
        (palavra.campo.forte ? 0 : 0.5) +
        (palavra.campo.generico ? 1.5 : 0)
      pares.push({ n, p, custo })
    })
  })
  pares.sort((a, b) => a.custo - b.custo || a.n - b.n)

  const faixa = (de, ate) => ({
    de: comPosicao[de].de,
    ate: comPosicao[ate - 1].ate,
  })
  const sentidoDoTrecho = (t) => {
    if (pistasPago.has(t)) return 'pago'
    if (pistasRecebido.has(t)) return 'recebido'
    return 'indefinido'
  }

  const numeroUsado = new Set()
  const recebido = new Map() // número → campo pago que ele seria
  pares.forEach(({ n, p }) => {
    const numero = numeros[n]
    const palavra = palavras[p]
    if (numeroUsado.has(n) || recebido.has(n) || palavra.usada) return
    const sentido = palavra.campo.pago
      ? sentidoDoTrecho(numero.trecho)
      : undefined
    // Benefício recebido não é desconto: o número fica de fora, com motivo.
    if (sentido === 'recebido') {
      recebido.set(n, palavra.campo.nome)
      palavra.usada = true
      return
    }
    if (!atribuir(palavra.campo, numero.valor)) return
    numeroUsado.add(n)
    palavra.usada = true
    origens.push({
      campo: palavra.campo.nome,
      valor: numero.valor,
      palavra: toks
        .slice(palavra.posicao, palavra.posicao + palavra.tamanho)
        .join(' '),
      chave: faixa(palavra.posicao, palavra.posicao + palavra.tamanho),
      numero: faixa(numero.inicio, numero.fim),
      ...(sentido ? { sentido } : {}),
    })
  })

  // Valor sem nenhuma palavra-chave ao alcance vai para o principal padrão,
  // se ainda vazio: "6 mil, 2 filhos". Com palavra-chave ao alcance que não
  // aceitou o valor ("luz de 20 mil" acima do teto), ele fica de fora.
  const padrao = campos.find((campo) => campo.padrao)
  numeros.forEach((numero, n) => {
    if (numeroUsado.has(n)) return
    const fora = { valor: numero.valor, percentual: numero.percentual }
    if (recebido.has(n)) {
      naoUsados.push({ ...fora, motivo: 'recebido', campo: recebido.get(n) })
      return
    }
    const temChave = palavras.some((palavra) => entre(numero, palavra))
    if (
      padrao &&
      !principal &&
      !temChave &&
      compativel(numero, padrao) &&
      atribuir(padrao, numero.valor)
    ) {
      numeroUsado.add(n)
      origens.push({
        campo: padrao.nome,
        valor: numero.valor,
        palavra: null,
        chave: null,
        numero: faixa(numero.inicio, numero.fim),
      })
      return
    }
    if (numero.artigo) return
    naoUsados.push(numero.anual ? { ...fora, motivo: 'anual' } : fora)
  })

  return { valores, naoUsados, origens }
}

/**
 * Os números que a frase cita, para conferir a resposta de um modelo de
 * linguagem: cada algarismo sozinho, com "mil" ou "k" e com "milhão", e os
 * valores compostos que lerFrase monta ("seis mil e quinhentos").
 */
function numerosDaFrase(texto, campos = []) {
  const numeros = new Set()
  const toks = tokensDaFrase(texto)
  toks.forEach((token, i) => {
    const valor = ehAlgarismo(token)
      ? lerAlgarismos(token)
      : PALAVRAS_NUMERO[token]
    if (!Number.isFinite(valor)) return
    numeros.add(valor)
    const multiplicador = MULTIPLICADORES[toks[i + 1]]
    if (multiplicador) numeros.add(valor * multiplicador)
  })
  const { origens, naoUsados } = lerFrase(texto, campos)
  ;[...origens, ...naoUsados].forEach(({ valor }) => {
    if (Number.isFinite(valor)) numeros.add(valor)
  })
  return [...numeros]
}

/**
 * Se o valor está na frase, sozinho ou como soma de até três números dela
 * ("consignado 400 e pensão 300" dão 700 de outros descontos).
 */
function valorDaFrase(valor, numeros, { somar = true } = {}) {
  const perto = (a, b) => Math.abs(a - b) < 0.005
  const lista = numeros.filter((numero) => numero > 0)
  for (let a = 0; a < lista.length; a++) {
    if (perto(lista[a], valor)) return true
    if (!somar) continue
    for (let b = a + 1; b < lista.length; b++) {
      if (perto(lista[a] + lista[b], valor)) return true
      for (let c = b + 1; c < lista.length; c++) {
        if (perto(lista[a] + lista[b] + lista[c], valor)) return true
      }
    }
  }
  return false
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizarFrase,
    tokensDaFrase,
    tokensComPosicao,
    lerAlgarismos,
    lerFrase,
    numerosDaFrase,
    valorDaFrase,
  }
}

if (typeof window !== 'undefined') {
  window.lerFrase = lerFrase
  window.numerosDaFrase = numerosDaFrase
  window.valorDaFrase = valorDaFrase
}
