// Seguro-desemprego do trabalhador formal: direito, número de parcelas e valor
// de cada uma. Funções puras, no navegador (globais via <script>) e no Jest
// (module.exports), como js/financeiro.js.
//
// Fontes: Lei 7.998/1990, arts. 3º a 5º (redação da Lei 13.134/2015), CLT,
// art. 484-A, § 2º, e Resolução CODEFAT 957/2022, arts. 35 a 41. Empregado
// doméstico, pescador artesanal e trabalhador resgatado têm regras próprias e
// ficam de fora.

// MANUTENÇÃO ANUAL: o Ministério do Trabalho e Emprego publica a tabela nova
// em janeiro, corrigida pelo INPC. Atualize o ano, a vigência, o piso (salário
// mínimo), os dois limites, o valor fixo da 2ª faixa e o teto, e confira o
// texto de seguro-desemprego/index.html.
// Fonte de 2026: https://www.gov.br/trabalho-e-emprego/pt-br/noticias-e-conteudo/2026/janeiro/mte-reajusta-valores-do-beneficio-seguro-desemprego
const TABELA_SEGURO_DESEMPREGO = {
  ano: 2026,
  vigencia: '11/01/2026',
  piso: 1621,
  limiteFaixa1: 2222.17,
  limiteFaixa2: 3703.99,
  fatorFaixa1: 0.8,
  fixoFaixa2: 1777.74,
  fatorFaixa2: 0.5,
  teto: 2518.65,
}

// Salários recebidos exigidos antes da dispensa (Lei 7.998/1990, art. 3º, I).
// `campo` é a contagem que temDireito() lê; a 3ª entrada vale também para as
// solicitações seguintes.
const CARENCIA_SEGURO_DESEMPREGO = [
  { solicitacao: 1, campo: 'mesesUltimos18', minimo: 12, janela: 18 },
  { solicitacao: 2, campo: 'mesesUltimos12', minimo: 9, janela: 12 },
  { solicitacao: 3, campo: 'mesesUltimos6', minimo: 6, janela: 6 },
]

// Parcelas pelos meses de vínculo nos 36 meses anteriores à dispensa (Lei
// 7.998/1990, art. 4º, § 2º). Cada linha vale a partir de `meses`; a maior
// primeiro.
const PARCELAS_SEGURO_DESEMPREGO = [
  [
    { meses: 24, parcelas: 5 },
    { meses: 12, parcelas: 4 },
  ],
  [
    { meses: 24, parcelas: 5 },
    { meses: 12, parcelas: 4 },
    { meses: 9, parcelas: 3 },
  ],
  [
    { meses: 24, parcelas: 5 },
    { meses: 12, parcelas: 4 },
    { meses: 6, parcelas: 3 },
  ],
]

// Do 7º ao 120º dia contados do dia seguinte à dispensa (Resolução CODEFAT
// 957/2022, art. 41).
const PRAZO_SEGURO_DESEMPREGO = { inicio: 7, fim: 120 }

const MOTIVOS_SEM_DIREITO = {
  'justa-causa':
    'A demissão por justa causa não dá direito ao seguro-desemprego.',
  'pedido-demissao': 'Quem pede demissão não tem direito ao seguro-desemprego.',
  acordo:
    'A saída por acordo não autoriza o ingresso no seguro-desemprego (CLT, art. 484-A, § 2º).',
  pdv: 'A adesão a plano de demissão voluntária não é demissão involuntária e não dá direito ao seguro-desemprego.',
}

const TIPOS_COM_DIREITO = new Set(['sem-justa-causa', 'rescisao-indireta'])

/** Posição da solicitação nas tabelas: 0, 1 ou 2 (3ª em diante); -1 se inválida. */
function indiceDaSolicitacao(solicitacao) {
  const numero = Number(solicitacao)
  if (!Number.isInteger(numero) || numero < 1) return -1
  return Math.min(numero, 3) - 1
}

/** Carência da solicitação informada, ou null se o número não vale. */
function carenciaDaSolicitacao(solicitacao) {
  return CARENCIA_SEGURO_DESEMPREGO[indiceDaSolicitacao(solicitacao)] ?? null
}

/**
 * Direito pelo tipo de saída e pela carência. `solicitacao` é 1, 2 ou 3 (3 em
 * diante); só a contagem de meses da janela daquela solicitação é lida.
 * Devolve `{ direito, motivo }`, com o motivo vazio quando há direito. Os
 * impedimentos do trabalhador (outro emprego, benefício do INSS, renda
 * própria) não entram na conta.
 */
function temDireito({ tipo, solicitacao, ...meses }) {
  const negar = (motivo) => ({ direito: false, motivo })

  if (!TIPOS_COM_DIREITO.has(tipo)) {
    return negar(
      MOTIVOS_SEM_DIREITO[tipo] ??
        'Só a demissão sem justa causa, inclusive a indireta, dá direito.',
    )
  }

  const carencia = carenciaDaSolicitacao(solicitacao)
  if (!carencia) return negar('Informe o número da solicitação.')

  const trabalhados = Number(meses[carencia.campo])
  if (trabalhados >= carencia.minimo && trabalhados <= carencia.janela) {
    return { direito: true, motivo: '' }
  }

  const ordem = [
    'primeira solicitação',
    'segunda solicitação',
    'terceira solicitação em diante',
  ]
  const exigencia =
    carencia.minimo === carencia.janela
      ? `salário em cada um dos ${carencia.janela} meses imediatamente anteriores à dispensa`
      : `pelo menos ${carencia.minimo} meses de salário nos últimos ${carencia.janela} meses antes da dispensa`
  return negar(
    `Carência não cumprida: a ${ordem[carencia.solicitacao - 1]} exige ${exigencia}.`,
  )
}

/**
 * Número de parcelas (3, 4 ou 5) pelos meses de vínculo nos últimos 36. A
 * fração de 15 dias ou mais já deve vir contada como mês. Devolve 0 quando os
 * meses não alcançam a primeira linha da tabela ou a entrada não vale.
 */
function numeroDeParcelas({ solicitacao, mesesUltimos36 }) {
  const linhas = PARCELAS_SEGURO_DESEMPREGO[indiceDaSolicitacao(solicitacao)]
  const meses = Number(mesesUltimos36)
  if (!linhas || !(meses <= 36)) return 0
  return linhas.find((linha) => meses >= linha.meses)?.parcelas ?? 0
}

/**
 * Média aritmética dos salários (Resolução CODEFAT 957, art. 39). Cada salário
 * entra em centavos, mas a média não é arredondada: o arredondamento fica para
 * o valor da parcela, para não somar um centavo no caminho.
 */
function mediaDosSalarios(salarios) {
  if (!salarios.length) return 0
  const centavos = salarios.reduce(
    (soma, salario) => soma + Math.round(salario * 100),
    0,
  )
  return centavos / salarios.length / 100
}

/**
 * Valor de cada parcela pela média dos 3 últimos salários. A conta é feita em
 * centavos. Devolve `{ media, faixa, calculado, valor, pisoAplicado }`:
 * `calculado` é o resultado da faixa e `valor` o mesmo número já com o piso do
 * salário mínimo. Média que não é um número positivo devolve null.
 */
function valorDaParcela(mediaSalarios) {
  if (!(mediaSalarios > 0) || !isFinite(mediaSalarios)) return null

  const t = TABELA_SEGURO_DESEMPREGO
  const emCentavos = (reais) => Math.round(reais * 100)
  // A média fica com a fração de centavo; toFixed(6) só tira o ruído binário.
  const media = Number((mediaSalarios * 100).toFixed(6))

  let faixa = 3
  let calculado = emCentavos(t.teto)
  if (media <= emCentavos(t.limiteFaixa1)) {
    faixa = 1
    calculado = Math.round(Number((media * t.fatorFaixa1).toFixed(6)))
  } else if (media <= emCentavos(t.limiteFaixa2)) {
    faixa = 2
    calculado =
      emCentavos(t.fixoFaixa2) +
      Math.round(
        Number(
          ((media - emCentavos(t.limiteFaixa1)) * t.fatorFaixa2).toFixed(6),
        ),
      )
  }

  const piso = emCentavos(t.piso)
  return {
    media: media / 100,
    faixa,
    calculado: calculado / 100,
    valor: Math.max(calculado, piso) / 100,
    pisoAplicado: calculado < piso,
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TABELA_SEGURO_DESEMPREGO,
    CARENCIA_SEGURO_DESEMPREGO,
    PARCELAS_SEGURO_DESEMPREGO,
    PRAZO_SEGURO_DESEMPREGO,
    carenciaDaSolicitacao,
    temDireito,
    numeroDeParcelas,
    mediaDosSalarios,
    valorDaParcela,
  }
}
