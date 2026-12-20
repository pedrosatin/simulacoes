// Amortizar o financiamento ou investir o dinheiro extra.
//
// Compara três caminhos para o mesmo dinheiro extra (um valor único, um valor
// mensal ou os dois) num financiamento em andamento:
//   prazo:    amortizar reduzindo o prazo;
//   parcela:  amortizar reduzindo a parcela;
//   investir: aplicar o extra e manter o financiamento como está.
//
// Premissa de comparação justa: nos três caminhos sai do bolso o mesmo valor
// todo mês, até o fim do contrato original (o horizonte). O orçamento do mês
// t é a parcela do contrato original mais o extra do mês. O que não vai para
// o banco (parcela e amortização extra) vai para a aplicação, no fim do mês
// t, e fica aplicado até o horizonte:
//   - investir: aplica o extra;
//   - parcela: aplica a diferença entre a parcela original e a nova;
//   - prazo: aplica a diferença de parcela (no SAC os juros também caem) e,
//     depois que o contrato acaba, a parcela original inteira e o extra.
// No horizonte não há dívida em nenhum caminho, então o patrimônio de cada um
// é o valor líquido da aplicação. Cada aporte tem o próprio prazo, e o IR
// regressivo (e o IOF, abaixo de 30 dias) incide sobre o rendimento dele.
//
// Depende de js/financeiro.js (tabelas, CDI, IR e IOF), global no navegador
// e require no Node.

/** Funções de js/financeiro.js: globais no navegador, require no Node. */
function motorFinanceiro() {
  if (typeof tabelaSAC === 'function') {
    return {
      tabelaSAC,
      tabelaPrice,
      taxaMensalDoCDI,
      fatorAcumulado,
      aliquotaIRRegressivo,
      aliquotaIOFRegressivo,
      somarMesesCalendario,
      diffInCalendarDays,
    }
  }
  return {
    ...require('./financeiro.js'),
    diffInCalendarDays: require('./utils.js').diffInCalendarDays,
  }
}

const CAMINHOS = ['prazo', 'parcela', 'investir']

const NOMES_CAMINHOS = {
  prazo: 'Amortizar reduzindo o prazo',
  parcela: 'Amortizar reduzindo a parcela',
  investir: 'Investir o extra',
}

const centavos = (valor) => Math.round(valor * 100)

/**
 * Valor líquido no mês `horizonte` de aportes [{ mes, valor }] feitos no fim
 * de cada mês, à taxa mensal `taxaMensal`. O rendimento de cada aporte paga
 * IOF (prazo abaixo de 30 dias) e IR regressivo pelos dias corridos entre a
 * data do aporte e a do horizonte, contadas a partir de `dataBase` (mês 0).
 * Com `isento`, nem IR nem IOF. Devolve { aportado, rendimentoBruto, iof, ir,
 * liquido }, em reais.
 */
function aplicarAportes(
  aportes,
  taxaMensal,
  horizonte,
  { isento = false, dataBase },
) {
  const motor = motorFinanceiro()
  let aportado = 0
  let rendimentoBruto = 0
  let iof = 0
  let ir = 0
  for (const { mes, valor } of aportes) {
    if (!(valor > 0)) continue
    const meses = horizonte - mes
    let bruto = 0
    if (meses > 0) {
      bruto = Array.isArray(taxaMensal)
        ? valor * (motor.fatorAcumulado(taxaMensal, meses, mes) - 1)
        : valor * Math.expm1(meses * Math.log1p(taxaMensal))
    }
    let iofAporte = 0
    let irAporte = 0
    if (!isento && bruto > 0) {
      const dias = motor.diffInCalendarDays(
        motor.somarMesesCalendario(dataBase, mes),
        motor.somarMesesCalendario(dataBase, horizonte),
      )
      iofAporte = bruto * motor.aliquotaIOFRegressivo(dias)
      irAporte = (bruto - iofAporte) * motor.aliquotaIRRegressivo(dias)
    }
    aportado += valor
    rendimentoBruto += bruto
    iof += iofAporte
    ir += irAporte
  }
  return {
    aportado,
    rendimentoBruto,
    iof,
    ir,
    liquido: aportado + rendimentoBruto - iof - ir,
  }
}

/** Extras por mês, de 1 ao horizonte, em reais. */
function extrasDoPlano({ extraUnico, extraMensal = 0 }, horizonte) {
  const extras = Array.from({ length: horizonte + 1 }, () => 0)
  if (extraMensal > 0) {
    for (let mes = 1; mes <= horizonte; mes++) extras[mes] += extraMensal
  }
  if (extraUnico?.valor > 0 && extraUnico.mes <= horizonte) {
    extras[extraUnico.mes] += extraUnico.valor
  }
  return extras
}

/** O que foi para o banco em cada mês: parcela mais amortização extra. */
function pagoAoBanco(tabela, horizonte) {
  const pago = Array.from({ length: horizonte + 1 }, () => 0)
  for (const p of tabela.parcelas) {
    pago[p.mes] = centavos(p.parcela) + centavos(p.extra ?? 0)
  }
  return pago
}

/**
 * Compara os três caminhos. Entrada:
 *   saldo, taxaMensal, prazo (meses restantes), sistema ('sac' | 'price'),
 *   trMensal (opcional), extraUnico { valor, mes } e/ou extraMensal,
 *   cdiAnual, percentualCDI (1 = 100%), isento, dataBase (mês 0, hoje).
 * Devolve { horizonte, taxaInvestimento, original, caminhos, ranking,
 * vencedor, diferenca }. Cada caminho traz a tabela, os juros pagos e
 * economizados, a correção (TR) economizada, o prazo final, a parcela depois do primeiro extra, a
 * última parcela, a aplicação (aportes e líquido) e o patrimônio.
 */
function compararAmortizarOuInvestir({
  saldo,
  taxaMensal,
  prazo,
  sistema = 'sac',
  trMensal = 0,
  extraUnico,
  extraMensal = 0,
  cdiAnual,
  percentualCDI = 1,
  cdiPorMes,
  isento = false,
  dataBase = new Date(),
}) {
  const motor = motorFinanceiro()
  const tabela = sistema === 'price' ? motor.tabelaPrice : motor.tabelaSAC
  const horizonte = prazo
  const taxaInvestimento = motor.taxaMensalDoCDI(cdiAnual, percentualCDI)
  const taxasDaAplicacao =
    cdiPorMes?.map((cdi) => motor.taxaMensalDoCDI(cdi, percentualCDI)) ??
    taxaInvestimento
  const extras = extrasDoPlano({ extraUnico, extraMensal }, horizonte)
  const primeiroExtra = extras.findIndex((valor, mes) => mes > 0 && valor > 0)

  const original = tabela(saldo, taxaMensal, prazo, { trMensal })
  const pagoOriginal = pagoAoBanco(original, horizonte)
  const orcamento = pagoOriginal.map(
    (pago, mes) => pago + centavos(extras[mes]),
  )

  const montar = (caminho) => {
    const amortizacoesExtras =
      caminho === 'investir'
        ? []
        : extras
            .map((valor, mes) => ({ mes, valor, modo: caminho }))
            .filter(({ mes, valor }) => mes > 0 && valor > 0)
    const resultado = tabela(saldo, taxaMensal, prazo, {
      trMensal,
      amortizacoesExtras,
    })
    const pago = pagoAoBanco(resultado, horizonte)
    // O orçamento cobre a parcela em todos os caminhos: a sobra nunca é
    // negativa, exceto por centavos de arredondamento, que ficam em zero.
    const aportes = orcamento
      .map((total, mes) => ({
        mes,
        valor: Math.max(0, total - pago[mes]) / 100,
      }))
      .filter(({ mes, valor }) => mes > 0 && valor > 0)
    const aplicacao = aplicarAportes(aportes, taxasDaAplicacao, horizonte, {
      isento,
      dataBase,
    })
    const parcelas = resultado.parcelas
    const depois =
      primeiroExtra > 0
        ? parcelas.find((p) => p.mes === primeiroExtra + 1)
        : undefined
    return {
      caminho,
      nome: NOMES_CAMINHOS[caminho],
      tabela: resultado,
      jurosPagos: resultado.totalJuros,
      jurosEconomizados:
        Math.round((original.totalJuros - resultado.totalJuros) * 100) / 100,
      // Com TR, amortizar também deixa de pagar a correção do saldo.
      correcaoEconomizada:
        Math.round(
          ((original.totalCorrecao ?? 0) - (resultado.totalCorrecao ?? 0)) *
            100,
        ) / 100,
      prazoFinal: parcelas.length,
      parcelaDepois: depois ? depois.parcela : null,
      ultimaParcela: parcelas[parcelas.length - 1].parcela,
      aplicacao,
      patrimonio: Math.round(aplicacao.liquido * 100) / 100,
    }
  }

  const caminhos = Object.fromEntries(CAMINHOS.map((c) => [c, montar(c)]))
  const ranking = CAMINHOS.map((c) => caminhos[c]).toSorted(
    (a, b) => b.patrimonio - a.patrimonio,
  )
  const [primeiro, segundo] = ranking
  return {
    horizonte,
    taxaInvestimento,
    original,
    caminhos,
    ranking,
    vencedor: primeiro.caminho,
    diferenca:
      Math.round((primeiro.patrimonio - segundo.patrimonio) * 100) / 100,
  }
}

const amortizar = {
  CAMINHOS,
  NOMES_CAMINHOS,
  aplicarAportes,
  extrasDoPlano,
  compararAmortizarOuInvestir,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = amortizar
}

if (typeof window !== 'undefined') {
  Object.assign(window, amortizar)
}
