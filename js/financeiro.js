// Matemática financeira compartilhada entre as calculadoras.
// Funções puras (IR regressivo, taxas, valor a aplicar hoje, taxa implícita,
// tabelas SAC e Price, custo efetivo total)
// e a busca de séries do Banco Central com fallback. Funciona no navegador
// (funções globais via <script>) e no Jest (module.exports), como js/utils.js.
//
// Convenções:
// - Taxas são frações decimais: 0,01 é 1% ao mês; 0,1365 é 13,65% ao ano.
// - Um mês tem 30 dias. O prazo de uma parcela que vence no mês k é k × 30
//   dias, que decide a alíquota do IR regressivo.
// - Um fluxo é { valor, mes }: quanto sai do bolso e em que mês (0 = hoje).

/** Séries do SGS (Banco Central) usadas pelas calculadoras. */
const SERIES_BCB = {
  SELIC_META: 432, // Meta Selic definida pelo Copom, % a.a.
  CDI: 4389, // CDI anualizado base 252, % a.a.
  TR: 7811, // Taxa Referencial, % no período mensal iniciado na data
}

const BCB_CACHE_MS = 60 * 60 * 1000 // 1 hora
const BCB_TIMEOUT_MS = 5000

const bcbCache = new Map()

/**
 * Alíquota do IR na tabela regressiva da renda fixa (Lei 11.033/2004, art. 1º)
 * pelo prazo da aplicação em dias: 22,5% até 180, 20% de 181 a 360, 17,5% de
 * 361 a 720 e 15% acima de 720.
 */
function aliquotaIRRegressivo(dias) {
  if (dias <= 180) return 0.225
  if (dias <= 360) return 0.2
  if (dias <= 720) return 0.175
  return 0.15
}

/** Taxa mensal equivalente composta: (1 + anual)^(1/12) − 1. */
function taxaMensalDeAnual(anual) {
  return Math.pow(1 + anual, 1 / 12) - 1
}

/** Dias úteis num mês, na convenção base 252 (252 ÷ 12). */
const DIAS_UTEIS_MES = 21

/**
 * Taxa mensal de uma aplicação que rende `percentual` do CDI. O percentual
 * contratual incide sobre a taxa diária, como na metodologia do DI da B3:
 *   d = (1 + CDI)^(1/252) − 1
 *   mensal = (1 + d × percentual)^21 − 1
 * Com percentual 1 (100%), é a mesma taxa de taxaMensalDeAnual(CDI).
 * Exemplo: 120% de um CDI de 13,65% equivale a 16,5950% a.a., e não 16,38%.
 */
function taxaMensalDoCDI(cdiAnual, percentual) {
  const diaria = Math.pow(1 + cdiAnual, 1 / 252) - 1
  return Math.pow(1 + diaria * percentual, DIAS_UTEIS_MES) - 1
}

/**
 * Quanto aplicar hoje para resgatar `parcela` líquida de IR daqui a `meses`:
 *   x = P / [1 + ((1 + i)^k − 1) × (1 − IR(k × 30))]
 * O IR incide só sobre o rendimento do resgate, com a alíquota do prazo dele,
 * como nos resgates parciais de uma única aplicação. Com `isento` (LCI, LCA)
 * o IR é zero e x vira o desconto composto comum P / (1 + i)^k.
 */
function valorAplicarHoje(parcela, taxaMensal, meses, { isento = false } = {}) {
  if (meses <= 0) return parcela
  const rendimento = Math.pow(1 + taxaMensal, meses) - 1
  const ir = isento ? 0 : aliquotaIRRegressivo(meses * 30)
  return parcela / (1 + rendimento * (1 - ir))
}

/**
 * Detalha a aplicação que paga uma lista de fluxos no vencimento. Cada fluxo
 * do mês `mes` fica aplicado por `mes − mesBase` meses.
 * Devolve o total a aplicar em `mesBase`, o rendimento bruto, o IR retido e
 * o rendimento líquido (pago − aplicado).
 */
function detalharAplicacao(
  fluxos,
  taxaMensal,
  { isento = false, mesBase = 0 } = {},
) {
  let aplicar = 0
  let rendimentoBruto = 0
  let ir = 0
  let pago = 0

  for (const { valor, mes } of fluxos) {
    const meses = mes - mesBase
    const x = valorAplicarHoje(valor, taxaMensal, meses, { isento })
    const bruto = meses > 0 ? x * (Math.pow(1 + taxaMensal, meses) - 1) : 0
    aplicar += x
    rendimentoBruto += bruto
    ir += bruto - (valor - x)
    pago += valor
  }

  return { aplicar, rendimentoBruto, ir, rendimentoLiquido: pago - aplicar }
}

/**
 * Soma dos valores a aplicar hoje (ou em `opts.mesBase`) para pagar cada
 * fluxo no vencimento, líquido de IR: o custo hoje de um parcelamento.
 */
function valorPresenteLiquido(fluxos, taxaMensal, opts = {}) {
  return detalharAplicacao(fluxos, taxaMensal, opts).aplicar
}

/**
 * Parcelas iguais de um parcelamento como fluxos. A primeira vence em 30 dias
 * (meses 1..n) ou no ato (meses 0..n−1).
 */
function fluxosDoParcelamento(numero, valorParcela, { noAto = false } = {}) {
  const primeiroMes = noAto ? 0 : 1
  return Array.from({ length: numero }, (_, j) => ({
    valor: valorParcela,
    mes: primeiroMes + j,
  }))
}

/** Maior taxa mensal que taxaImplicita procura: 100.000% ao mês. */
const TAXA_IMPLICITA_MAX = 1000

/**
 * Taxa mensal r que iguala o valor presente dos fluxos ao valor pago:
 *   Σ valor / (1 + r)^mes = valorPago
 * Resolvida por bisseção a partir do intervalo de −90% a 100% ao mês. Se a
 * raiz estiver acima de 100%, o limite superior dobra até achar a mudança de
 * sinal, até TAXA_IMPLICITA_MAX. O valor presente cai quando r sobe, então o
 * sinal da diferença diz de que lado está a raiz.
 * Devolve NaN se não houver raiz entre −90% e o teto.
 */
function taxaImplicita(fluxos, valorPago, { tolerancia = 1e-12 } = {}) {
  const diferenca = (r) =>
    fluxos.reduce((soma, f) => soma + f.valor / Math.pow(1 + r, f.mes), 0) -
    valorPago

  let baixo = -0.9
  let alto = 1
  let fBaixo = diferenca(baixo)
  if (fBaixo === 0) return baixo
  let fAlto = diferenca(alto)
  while (
    Math.sign(fBaixo) === Math.sign(fAlto) &&
    fAlto > 0 &&
    alto < TAXA_IMPLICITA_MAX
  ) {
    alto = Math.min(alto * 2, TAXA_IMPLICITA_MAX)
    fAlto = diferenca(alto)
  }
  if (fAlto === 0) return alto
  if (Math.sign(fBaixo) === Math.sign(fAlto)) return NaN

  for (let i = 0; i < 200 && alto - baixo > tolerancia; i++) {
    const meio = (baixo + alto) / 2
    const fMeio = diferenca(meio)
    if (fMeio === 0) return meio
    if (Math.sign(fMeio) === Math.sign(fBaixo)) {
      baixo = meio
      fBaixo = fMeio
    } else {
      alto = meio
    }
  }
  return (baixo + alto) / 2
}

/* --- Sistemas de amortização (SAC e Price) -------------------------
   As duas funções devolvem a mesma forma de tabela, com valores em reais
   arredondados ao centavo:
     {
       parcelas: [{ mes, juros, amortizacao, prestacao, custo, parcela, saldo }],
       totalJuros, totalAmortizado, totalCustos, totalPago,
     }
   `prestacao` é juros + amortização; `parcela` é o que sai do bolso no mês
   (prestação + custo fixo); `saldo` é o saldo devedor depois do pagamento.
   O principal é sempre quitado: o saldo da última linha é zero e o resíduo
   de arredondamento fica na última parcela.
   Opções: { custoMensal = 0, trMensal = 0 }. `custoMensal` são seguros e
   taxa de administração. `trMensal` é uma TR presumida, igual em todos os
   meses, aplicada como na Caixa: o saldo é corrigido (saldo × (1 + TR))
   antes dos juros e da amortização. No SAC, a amortização é o saldo
   corrigido dividido pelas parcelas que faltam; na Price, a prestação é
   recalculada pelo saldo corrigido e pelo prazo restante. Só com TR acima de
   zero cada parcela traz `correcao` e a tabela traz `totalCorrecao`, e a
   amortização total passa a ser o principal mais as correções. */

/** Reais para centavos inteiros, para as somas não acumularem erro. */
function emCentavos(valor) {
  return Math.round(valor * 100)
}

/** Lança RangeError para entradas que não formam um financiamento. */
function validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal) {
  const naoNegativo = (x) => Number.isFinite(x) && x >= 0
  if (!naoNegativo(principal)) throw new RangeError('principal inválido')
  if (!naoNegativo(taxaMensal)) throw new RangeError('taxa mensal inválida')
  if (!(Number.isInteger(n) && n >= 1)) throw new RangeError('prazo inválido')
  if (!naoNegativo(custoMensal)) throw new RangeError('custo mensal inválido')
  if (!naoNegativo(trMensal)) throw new RangeError('TR mensal inválida')
}

/**
 * Monta a tabela mês a mês. `passo(mes, saldo)` devolve, em centavos, os
 * juros e a amortização do mês a partir do saldo anterior, já corrigido pela
 * TR quando houver.
 */
function montarTabela(principal, n, custoMensal, trMensal, passo) {
  const custo = emCentavos(custoMensal)
  let saldo = emCentavos(principal)
  let totalJuros = 0
  let totalAmortizado = 0
  let totalCorrecao = 0
  const parcelas = []

  for (let mes = 1; mes <= n; mes++) {
    const correcao = Math.round(saldo * trMensal)
    saldo += correcao
    totalCorrecao += correcao
    const { juros, amortizacao } = passo(mes, saldo)
    saldo -= amortizacao
    totalJuros += juros
    totalAmortizado += amortizacao
    parcelas.push({
      mes,
      juros: juros / 100,
      amortizacao: amortizacao / 100,
      prestacao: (juros + amortizacao) / 100,
      custo: custo / 100,
      parcela: (juros + amortizacao + custo) / 100,
      saldo: saldo / 100,
      ...(trMensal > 0 && { correcao: correcao / 100 }),
    })
  }

  const totalCustos = custo * n
  return {
    parcelas,
    totalJuros: totalJuros / 100,
    totalAmortizado: totalAmortizado / 100,
    totalCustos: totalCustos / 100,
    totalPago: (totalAmortizado + totalJuros + totalCustos) / 100,
    ...(trMensal > 0 && { totalCorrecao: totalCorrecao / 100 }),
  }
}

/**
 * SAC (Sistema de Amortização Constante): amortização P / n todo mês, juros
 * sobre o saldo devedor e prestação decrescente.
 * A amortização é P / n arredondada ao centavo; a última quita o que sobrar.
 * Com TR, é o saldo corrigido dividido pelas parcelas que faltam.
 */
function tabelaSAC(
  principal,
  taxaMensal,
  n,
  { custoMensal = 0, trMensal = 0 } = {},
) {
  validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal)
  const fixa = Math.round(emCentavos(principal) / n)
  return montarTabela(principal, n, custoMensal, trMensal, (mes, saldo) => {
    const quota = trMensal > 0 ? Math.round(saldo / (n - mes + 1)) : fixa
    return {
      juros: Math.round(saldo * taxaMensal),
      amortizacao: mes === n ? saldo : Math.min(quota, saldo),
    }
  })
}

/**
 * Prestação da Tabela Price, sem arredondar: P × i / (1 − (1 + i)^−n).
 * Com taxa zero, P / n.
 */
function prestacaoPrice(principal, taxaMensal, n) {
  if (taxaMensal === 0) return principal / n
  return (principal * taxaMensal) / -Math.expm1(-n * Math.log1p(taxaMensal))
}

/**
 * Tabela Price (sistema francês): prestação constante e amortização
 * crescente.
 * O saldo de cada mês sai da fórmula fechada (valor presente das prestações
 * que faltam), arredondado ao centavo, e os juros são a prestação menos a
 * queda do saldo. Assim o arredondamento da prestação não se acumula em
 * prazos longos (a recorrência mês a mês amplia meio centavo por
 * ((1 + i)^n − 1) / i). Os juros de cada linha ficam a menos de 2 centavos
 * de saldo × taxa.
 * Com TR não há fórmula fechada para o saldo: a cada mês a prestação é
 * recalculada pelo saldo corrigido e pelo prazo restante, o que também
 * absorve o arredondamento.
 */
function tabelaPrice(
  principal,
  taxaMensal,
  n,
  { custoMensal = 0, trMensal = 0 } = {},
) {
  validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal)
  // Sem juros, os dois sistemas são o mesmo parcelamento.
  if (taxaMensal === 0) {
    return tabelaSAC(principal, 0, n, { custoMensal, trMensal })
  }

  if (trMensal > 0) {
    return montarTabela(principal, n, custoMensal, trMensal, (mes, saldo) => {
      const juros = Math.round(saldo * taxaMensal)
      if (mes === n) return { juros, amortizacao: saldo }
      const prestacao = Math.round(
        prestacaoPrice(saldo, taxaMensal, n - mes + 1),
      )
      return { juros, amortizacao: Math.min(prestacao - juros, saldo) }
    })
  }

  const inicial = emCentavos(principal)
  const prestacao = Math.round(prestacaoPrice(inicial, taxaMensal, n))
  const fator = (meses) => -Math.expm1(-meses * Math.log1p(taxaMensal))
  const total = fator(n)

  return montarTabela(principal, n, custoMensal, 0, (mes, saldo) => {
    if (mes === n) {
      return { juros: Math.round(saldo * taxaMensal), amortizacao: saldo }
    }
    const novoSaldo = Math.round((inicial * fator(n - mes)) / total)
    const amortizacao = saldo - novoSaldo
    return { juros: Math.max(0, prestacao - amortizacao), amortizacao }
  })
}

/** Taxa anual equivalente composta: (1 + mensal)^12 − 1. */
function taxaAnualDeMensal(mensal) {
  return Math.pow(1 + mensal, 12) - 1
}

/**
 * Custo efetivo total aproximado de um financiamento: a taxa interna que
 * iguala o valor presente das parcelas (com os custos) ao valor liberado,
 * em meses iguais. Devolve { mensal, anual }, ou NaN nos dois se não houver
 * taxa (nada liberado, por exemplo).
 */
function custoEfetivoTotal(valorLiberado, parcelas) {
  const fluxos = parcelas
    .filter((p) => p.parcela > 0)
    .map((p) => ({ valor: p.parcela, mes: p.mes }))
  if (!(valorLiberado > 0) || fluxos.length === 0) {
    return { mensal: NaN, anual: NaN }
  }
  const raiz = taxaImplicita(fluxos, valorLiberado)
  // A bisseção devolve ±1e−13 quando a taxa é zero.
  const mensal = Math.abs(raiz) < 1e-9 ? 0 : raiz
  return { mensal, anual: taxaAnualDeMensal(mensal) }
}

/** Faixa plausível de uma taxa de juros do SGS, em % a.a. */
const BCB_FAIXA_TAXA = { min: 0, max: 100 }

/** Número completo de uma resposta do SGS ("13.65"), ou NaN. */
function numeroDoSGS(texto) {
  if (typeof texto !== 'string' && typeof texto !== 'number') return NaN
  const limpo = String(texto).trim()
  if (limpo === '') return NaN
  const valor = Number(limpo)
  return Number.isFinite(valor) ? valor : NaN
}

/** true se `texto` for uma data de calendário válida em dd/mm/aaaa. */
function dataDDMMAAAAValida(texto) {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(
    typeof texto === 'string' ? texto : '',
  )
  if (!partes) return false
  const [dia, mes, ano] = partes.slice(1).map(Number)
  const data = new Date(ano, mes - 1, dia)
  return (
    data.getFullYear() === ano &&
    data.getMonth() === mes - 1 &&
    data.getDate() === dia
  )
}

function hojeDDMMAAAA() {
  const hoje = new Date()
  const dd = String(hoje.getDate()).padStart(2, '0')
  const mm = String(hoje.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${hoje.getFullYear()}`
}

/**
 * Último valor de uma série do SGS do Banco Central, em % a.a. para as
 * séries de juros: { valor, data } com data em dd/mm/aaaa.
 * O valor precisa ser um número completo (nada de "13.65abc" ou "Infinity")
 * dentro de `faixa` (padrão: acima de 0 e até 100% a.a.), e a data precisa
 * existir em dd/mm/aaaa.
 * Se a API falhar (rede, HTTP, formato ou tempo esgotado), devolve
 * { valor: fallback, data: hoje, fallback: true } e avisa no console.
 * O resultado, inclusive o de fallback, fica em cache por uma hora.
 */
async function fetchSerieBCB(
  codigo,
  { fallback, timeoutMs = BCB_TIMEOUT_MS, faixa = BCB_FAIXA_TAXA } = {},
) {
  const cache = bcbCache.get(codigo)
  if (cache && Date.now() - cache.timestamp < BCB_CACHE_MS) {
    return { ...cache.resultado }
  }

  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados/ultimos/1?formato=json`
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeoutId = setTimeout(() => controller?.abort(), timeoutMs)

  let resultado
  try {
    const response = await fetch(url, { signal: controller?.signal })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const dados = await response.json()
    if (!Array.isArray(dados) || dados.length === 0) {
      throw new Error('Dados inválidos recebidos da API')
    }

    const valor = numeroDoSGS(dados[0]?.valor)
    if (!(valor > faixa.min && valor <= faixa.max)) {
      throw new Error('Valor inválido recebido da API')
    }
    if (!dataDDMMAAAAValida(dados[0].data)) {
      throw new Error('Data inválida recebida da API')
    }

    resultado = { valor, data: dados[0].data }
  } catch (error) {
    console.warn(
      `Erro ao buscar a série ${codigo} do Banco Central:`,
      error.message,
    )
    resultado = { valor: fallback, data: hojeDDMMAAAA(), fallback: true }
  } finally {
    clearTimeout(timeoutId)
  }

  bcbCache.set(codigo, { resultado, timestamp: Date.now() })
  return { ...resultado }
}

/** Esvazia o cache das séries do Banco Central (testes e recarga manual). */
function limparCacheBCB() {
  bcbCache.clear()
}

const financeiro = {
  SERIES_BCB,
  aliquotaIRRegressivo,
  taxaMensalDeAnual,
  taxaMensalDoCDI,
  valorAplicarHoje,
  detalharAplicacao,
  valorPresenteLiquido,
  fluxosDoParcelamento,
  taxaImplicita,
  tabelaSAC,
  prestacaoPrice,
  tabelaPrice,
  taxaAnualDeMensal,
  custoEfetivoTotal,
  fetchSerieBCB,
  limparCacheBCB,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = financeiro
}

if (typeof window !== 'undefined') {
  Object.assign(window, financeiro)
}
