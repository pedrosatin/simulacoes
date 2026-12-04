// Custo efetivo total (CET) de um empréstimo para pessoa física: IOF de
// crédito, tarifas e seguros sobre uma tabela Price, e a comparação entre
// duas propostas. Funções puras, no navegador (globais via <script>) e no
// Jest (module.exports), como js/financeiro.js, de onde vêm a tabela Price e
// a taxa interna.
//
// Normas:
// - CET: Resolução CMN 4.881/2020, art. 4º, que desconta cada valor cobrado
//   por (1 + CET)^(dias corridos ÷ 365).
// - IOF: Decreto 6.306/2007, art. 7º, I, "b", 2 (0,0082% ao dia sobre o
//   principal de cada parcela), § 1º (teto de 365 dias) e § 15 (adicional de
//   0,38%).
//
// Convenções:
// - Taxas e alíquotas em fração: 2% é 0,02.
// - Cada mês dura 365 ÷ 12 dias. Na fórmula do CET, a parcela do mês k cai
//   em k × 365/12 dias, então o expoente é k/12 e o CET sem custos é a
//   própria taxa. O IOF conta o mesmo prazo em dias inteiros: a 12ª parcela
//   cai no dia 365.

/** IOF de crédito de pessoa física vigente em 04/12/2026. */
const IOF_PESSOA_FISICA = {
  adicional: 0.0038, // art. 7º, § 15
  diaria: 0.000082, // art. 7º, I, "b", 2
}

/** Dias que a alíquota diária alcança em cada parcela (art. 7º, § 1º). */
const IOF_TETO_DIAS = 365

/** Funções de js/financeiro.js: globais no navegador, require no Node. */
function financeiroDoCET() {
  if (typeof tabelaPrice === 'function') {
    return { tabelaPrice, custoEfetivoTotal, taxaAnualDeMensal }
  }
  return require('./financeiro.js')
}

function arredondarReais(valor) {
  return Math.round(valor * 100) / 100
}

/** Dias corridos até a parcela do mês `mes`. */
function diasDaParcela(mes) {
  return Math.round((mes * 365) / 12)
}

/**
 * Fração do principal amortizada em cada uma das `n` parcelas de uma tabela
 * Price, sem arredondar: a(k) = i × (1 + i)^(k−1) ÷ [(1 + i)^n − 1].
 */
function fracoesDeAmortizacao(taxaMensal, n) {
  if (taxaMensal === 0) return Array.from({ length: n }, () => 1 / n)
  const total = Math.expm1(n * Math.log1p(taxaMensal))
  return Array.from(
    { length: n },
    (_, k) => (taxaMensal * Math.pow(1 + taxaMensal, k)) / total,
  )
}

/**
 * IOF como fração do principal: o adicional sobre o total mais a alíquota
 * diária sobre o principal de cada parcela, até 365 dias.
 */
function fatorIOF(taxaMensal, n, { adicional, diaria } = IOF_PESSOA_FISICA) {
  return fracoesDeAmortizacao(taxaMensal, n).reduce(
    (soma, fracao, k) =>
      soma + fracao * diaria * Math.min(diasDaParcela(k + 1), IOF_TETO_DIAS),
    adicional,
  )
}

/** IOF em reais, arredondado ao centavo. */
function calcularIOF(principal, taxaMensal, n, aliquotas) {
  return arredondarReais(principal * fatorIOF(taxaMensal, n, aliquotas))
}

/**
 * Um empréstimo em parcelas Price. `valor` é o solicitado. Tarifas, seguro
 * único e IOF são cobrados juntos de um dos modos:
 * - `financiado`: entram no principal, e o liberado é o valor solicitado.
 *   O IOF automático incide também sobre a parte que o financia:
 *   P = (valor + tarifas + seguro) ÷ (1 − fator).
 * - `descontado`: o principal é o valor solicitado, e o liberado é o que
 *   sobra depois deles (é o mesmo que pagá-los à vista na contratação).
 * `iof` em reais usa o valor do contrato; sem ele (null), é calculado.
 * `seguroMensal` soma um valor fixo a cada parcela.
 *
 * O CET é a taxa que iguala o liberado às parcelas (custoEfetivoTotal).
 * Lança RangeError se os descontos consumirem todo o valor.
 */
function simularEmprestimo({
  valor,
  prazo,
  taxaMensal,
  tarifas = 0,
  seguroUnico = 0,
  seguroMensal = 0,
  cobranca = 'financiado',
  iof = null,
  aliquotas = IOF_PESSOA_FISICA,
}) {
  const { tabelaPrice, custoEfetivoTotal, taxaAnualDeMensal } =
    financeiroDoCET()
  const automatico = iof === null
  const despesas = tarifas + seguroUnico
  let principal
  let imposto
  let liberado

  if (cobranca === 'descontado') {
    principal = valor
    imposto = automatico
      ? calcularIOF(valor, taxaMensal, prazo, aliquotas)
      : iof
    liberado = arredondarReais(valor - despesas - imposto)
  } else {
    const base = valor + despesas
    principal = arredondarReais(
      automatico
        ? base / (1 - fatorIOF(taxaMensal, prazo, aliquotas))
        : base + iof,
    )
    imposto = automatico ? arredondarReais(principal - base) : iof
    liberado = valor
  }

  if (!(liberado > 0)) throw new RangeError('nada a liberar')

  const tabela = tabelaPrice(principal, taxaMensal, prazo, {
    custoMensal: seguroMensal,
  })
  return {
    valor,
    prazo,
    cobranca,
    principal,
    liberado,
    iof: imposto,
    iofAutomatico: automatico,
    tarifas,
    seguroUnico,
    seguroMensal,
    seguroTotal: arredondarReais(seguroUnico + tabela.totalCustos),
    parcela: tabela.parcelas[0].parcela,
    ultimaParcela: tabela.parcelas[prazo - 1].parcela,
    totalPago: tabela.totalPago,
    taxaMensal,
    taxaAnual: taxaAnualDeMensal(taxaMensal),
    cet: custoEfetivoTotal(liberado, tabela.parcelas),
  }
}

/**
 * Compara duas simulações pelo CET anual, com as duas casas em que ele é
 * divulgado. `maisBarata` é 'A', 'B' ou null no empate (ou sem CET).
 * `diferencaAnual` e `diferencaTotal` são B menos A.
 */
function compararPropostas(a, b) {
  const casas = (cet) => Math.round(cet * 10000)
  const diferencaAnual = b.cet.anual - a.cet.anual
  let maisBarata = null
  if (casas(b.cet.anual) < casas(a.cet.anual)) maisBarata = 'B'
  if (casas(a.cet.anual) < casas(b.cet.anual)) maisBarata = 'A'
  return {
    maisBarata,
    diferencaAnual,
    diferencaTotal: arredondarReais(b.totalPago - a.totalPago),
  }
}

const cetEmprestimo = {
  IOF_PESSOA_FISICA,
  IOF_TETO_DIAS,
  diasDaParcela,
  fracoesDeAmortizacao,
  fatorIOF,
  calcularIOF,
  simularEmprestimo,
  compararPropostas,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = cetEmprestimo
}

if (typeof window !== 'undefined') {
  Object.assign(window, cetEmprestimo)
}
