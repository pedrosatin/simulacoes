// Matemática financeira compartilhada entre as calculadoras.
// Funções puras (IR e IOF regressivos, taxas, prazos de calendário, poupança,
// valor a aplicar hoje, taxa implícita, tabelas SAC e Price, custo efetivo
// total) e a busca de séries do Banco Central (último valor, com fallback, e
// histórico de um período). Funciona no navegador
// (funções globais via <script>) e no Jest (module.exports), como js/utils.js.
//
// Convenções:
// - Taxas são frações decimais: 0,01 é 1% ao mês; 0,1365 é 13,65% ao ano.
// - Um fluxo é { valor, mes }: quanto sai do bolso e em que mês (0 = hoje).
//   O mês k vence na data de hoje mais k meses de calendário.
// - Prazo de uma aplicação (prazoDaAplicacao): em meses, o vencimento é a
//   data da aplicação mais n meses de calendário, e os dias úteis são 21 × n;
//   em dias corridos, os dias úteis são estimados em round(dias × 252/365).
//   IR, IOF e carências contam sempre os dias corridos reais entre as datas.

/** Séries do SGS (Banco Central) usadas pelas calculadoras. */
const SERIES_BCB = {
  SELIC_META: 432, // Meta Selic definida pelo Copom, % a.a.
  CDI: 4389, // CDI anualizado base 252, % a.a.
  SELIC_DIARIA: 11, // Selic efetiva (over) do dia, % a.d.
  TR_DIARIA: 226, // TR do período mensal que começa em cada dia (aniversário), % a.m.
  IPCA_12M: 13522, // IPCA acumulado em 12 meses, %
  TR: 7811, // Taxa Referencial, % no período mensal iniciado na data
  IPCA: 433, // IPCA (IBGE), variação % no mês
  INPC: 188, // INPC (IBGE), variação % no mês
  IGPM: 28655, // IGP-M (FGV), variação % no mês consistente com o número-índice
}

const BCB_CACHE_MS = 60 * 60 * 1000 // 1 hora
const BCB_TIMEOUT_MS = 5000
const BCB_TIMEOUT_PERIODO_MS = 10000 // séries longas demoram mais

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

/**
 * Percentual do rendimento retido pelo IOF no resgate de renda fixa antes de
 * 30 dias (Decreto 6.306/2007, art. 32 e Anexo), do dia 1 ao dia 29.
 */
const TABELA_IOF_REGRESSIVO = [
  96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36,
  33, 30, 26, 23, 20, 16, 13, 10, 6, 3,
]

/**
 * Alíquota do IOF regressivo sobre o rendimento, pelo prazo em dias corridos:
 * 96% com 1 dia, 3% com 29 e zero a partir de 30. Incide antes do IR, que
 * fica com o rendimento que sobra. Prazos abaixo de 1 dia usam a faixa de 1.
 */
function aliquotaIOFRegressivo(dias) {
  if (dias >= 30) return 0
  const dia = Math.max(1, Math.floor(dias))
  return TABELA_IOF_REGRESSIVO[dia - 1] / 100
}

/** Dias úteis num ano, na convenção base 252. */
const DIAS_UTEIS_ANO = 252

/**
 * Dias úteis aproximados num prazo em dias corridos, na proporção de 252
 * para 365: 30 dias viram 21 e 365 viram 252. O calendário de feriados
 * muda o número real em um ou dois dias.
 */
function diasUteisDeCorridos(dias) {
  return Math.round((dias * DIAS_UTEIS_ANO) / 365)
}

/**
 * Taxa anual base 252 de uma taxa diária: (1 + diária)^252 − 1. A Selic over
 * de 0,050788% ao dia dá 13,65% ao ano.
 */
function taxaAnualDeDiaria(diaria) {
  return Math.pow(1 + diaria, DIAS_UTEIS_ANO) - 1
}

/** Selic meta a partir da qual a poupança paga 0,5% ao mês, exclusive. */
const POUPANCA_LIMIAR_SELIC = 0.085

/**
 * Rendimento de um mês da poupança (Lei 8.177/1991, art. 12, com a redação
 * da Lei 12.703/2012): TR mais o adicional de 0,5% ao mês se a Selic meta
 * passar de 8,5% ao ano; senão, 70% da Selic meta mensalizada,
 * (1 + 0,7 × Selic)^(1/12) − 1. As duas parcelas se compõem, como na série
 * 195 do Banco Central: com TR de 0,1388% e Selic acima de 8,5%, o mês rende
 * 1,005 × 1,001388 − 1 = 0,6395%.
 */
function taxaMensalPoupanca(selicMetaAnual, trMensal) {
  const adicional =
    selicMetaAnual > POUPANCA_LIMIAR_SELIC
      ? 0.005
      : Math.pow(1 + 0.7 * selicMetaAnual, 1 / 12) - 1
  return (1 + adicional) * (1 + trMensal) - 1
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
 * Fator de uma aplicação a `percentual` do CDI por `diasUteis` dias úteis,
 * com o percentual sobre a taxa diária: (1 + d × percentual)^diasUteis. Com
 * 21 dias úteis, é 1 + taxaMensalDoCDI.
 */
function fatorDoCDI(cdiAnual, percentual, diasUteis) {
  const diaria = Math.pow(1 + cdiAnual, 1 / DIAS_UTEIS_ANO) - 1
  return Math.pow(1 + diaria * percentual, diasUteis)
}

/**
 * Funções de data de js/utils.js: globais no navegador, require no Node.
 * Resolvidas na chamada para não redeclarar os nomes globais.
 */
function utilsDeData() {
  if (typeof diffInCalendarDays === 'function') return { diffInCalendarDays }
  return require('./utils.js')
}

/** Meia-noite local do dia de `data`. */
function inicioDoDia(data) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate())
}

/**
 * Soma `meses` meses de calendário a `data`, à meia-noite local. Quando o dia
 * não existe no mês de chegada, usa o último dia desse mês: 31/01 + 1 mês é
 * 28/02 (ou 29/02 em ano bissexto) e 31/08 + 1 mês é 30/09. É a regra comum
 * de vencimento dos títulos e evita "rolar" para o mês seguinte.
 */
function somarMesesCalendario(data, meses) {
  const ano = data.getFullYear()
  const mes = data.getMonth() + meses
  const ultimoDia = new Date(ano, mes + 1, 0).getDate()
  return new Date(ano, mes, Math.min(data.getDate(), ultimoDia))
}

/** Soma `dias` dias de calendário a `data`, à meia-noite local. */
function somarDiasCalendario(data, dias) {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate() + dias)
}

/**
 * Prazo de uma aplicação feita em `dataAplicacao`, informado em meses ou em
 * dias corridos (só um dos dois):
 * - `{ meses: n }`: vence em somarMesesCalendario(aplicação, n); os dias
 *   corridos são a diferença real entre as datas (12 meses a partir de
 *   04/12/2026 são 365 dias) e os dias úteis, 21 × n, a mesma convenção de
 *   taxaMensalDoCDI (12 meses = 252 dias úteis).
 * - `{ dias: n }`: vence n dias depois; os dias úteis são a estimativa
 *   diasUteisDeCorridos(n).
 * Devolve { aplicacao, vencimento, diasCorridos, diasUteis }, com as datas à
 * meia-noite local. IR, IOF e carência devem usar `diasCorridos`.
 */
function prazoDaAplicacao({ meses, dias } = {}, dataAplicacao) {
  const aplicacao = inicioDoDia(dataAplicacao)
  if (meses !== undefined) {
    const vencimento = somarMesesCalendario(aplicacao, meses)
    return {
      aplicacao,
      vencimento,
      diasCorridos: utilsDeData().diffInCalendarDays(aplicacao, vencimento),
      diasUteis: DIAS_UTEIS_MES * meses,
    }
  }
  return {
    aplicacao,
    vencimento: somarDiasCalendario(aplicacao, dias),
    diasCorridos: dias,
    diasUteis: diasUteisDeCorridos(dias),
  }
}

/**
 * true se um título aplicado em `dataAplicacao` e resgatado em `vencimento`
 * cumpre um prazo mínimo de `meses` meses de calendário: aplicado em
 * 04/12/2026, 6 meses vencem em 04/06/2027 (182 dias).
 */
function cumprePrazoMinimo(dataAplicacao, vencimento, meses) {
  const minimo = somarMesesCalendario(inicioDoDia(dataAplicacao), meses)
  return utilsDeData().diffInCalendarDays(minimo, inicioDoDia(vencimento)) >= 0
}

/**
 * Aniversários completos da poupança entre a aplicação e o resgate. O
 * aniversário é o dia do mês da aplicação; quem aplica nos dias 29, 30 e 31
 * faz aniversário no dia 1º do mês seguinte (Banco Central, Remuneração dos
 * Depósitos de Poupança). O resgate antes de um aniversário perde a fração
 * do mês: de 04/12/2026 a 03/01/2027 não há aniversário; a 04/01/2027, um.
 */
function aniversariosPoupanca(dataAplicacao, resgate) {
  const aplicacao = inicioDoDia(dataAplicacao)
  const base =
    aplicacao.getDate() >= 29
      ? new Date(aplicacao.getFullYear(), aplicacao.getMonth() + 1, 1)
      : aplicacao
  const fim = inicioDoDia(resgate)
  const { diffInCalendarDays: diff } = utilsDeData()
  let aniversarios = 0
  while (diff(somarMesesCalendario(base, aniversarios + 1), fim) >= 0) {
    aniversarios++
  }
  return aniversarios
}

/**
 * Percentual do CDI que um título tributado precisa pagar para deixar o mesmo
 * líquido que um isento de `percentualIsento` do CDI no mesmo prazo. Forma
 * fechada, com o percentual sobre a taxa diária d = (1 + CDI)^(1/252) − 1:
 *   L = (1 + d × isento)^du − 1            rendimento do isento
 *   G = L ÷ [(1 − IOF) × (1 − IR)]         bruto que sobra como L
 *   tributado = [(1 + G)^(1/du) − 1] ÷ d
 * IR e IOF pelos dias corridos. A regra prática isento ÷ (1 − IR) não
 * empata: 90% do CDI de 13,65% em 12 meses (252 dias úteis, 365 corridos,
 * IR de 17,5%) pedem 107,83% do CDI, e não 109,09%.
 */
function percentualCDIEquivalente({
  cdiAnual,
  percentualIsento,
  diasUteis,
  diasCorridos,
}) {
  const diaria = Math.pow(1 + cdiAnual, 1 / DIAS_UTEIS_ANO) - 1
  const isento = fatorDoCDI(cdiAnual, percentualIsento, diasUteis) - 1
  const bruto =
    isento /
    ((1 - aliquotaIOFRegressivo(diasCorridos)) *
      (1 - aliquotaIRRegressivo(diasCorridos)))
  return (Math.pow(1 + bruto, 1 / diasUteis) - 1) / diaria
}

/**
 * Custódia cobrada dia a dia sobre o saldo que passa de `isencao`, à
 * `taxaAnual` ao ano (dias corridos ÷ 365). O saldo cresce de `valor` até
 * valor × `fator` com juros compostos: no dia t, valor × fator^(t/dias).
 * R$ 9.500 a 10% ao ano por 365 dias passam de R$ 10 mil no dia 197 e pagam
 * cerca de R$ 0,21 de custódia a 0,20% ao ano.
 */
function custodiaSobreExcedente({
  valor,
  fator,
  diasCorridos,
  taxaAnual,
  isencao = 0,
}) {
  let custodia = 0
  for (let t = 1; t <= diasCorridos; t++) {
    const saldo = valor * Math.pow(fator, t / diasCorridos)
    custodia += Math.max(0, saldo - isencao) * (taxaAnual / 365)
  }
  return custodia
}

/**
 * Alíquota do IR de um resgate no mês `mes` de uma aplicação feita no mês
 * `mesBase`, os dois contados de `dataAplicacao` (mês 0) em meses de
 * calendário. O prazo são os dias corridos reais entre as duas datas: de
 * 04/12/2026, 12 meses são 365 dias (17,5%), e não 12 × 30 = 360 (20%).
 */
function aliquotaIRDoResgate(dataAplicacao, mes, mesBase = 0) {
  if (!(dataAplicacao instanceof Date) || isNaN(dataAplicacao)) {
    throw new TypeError('dataAplicacao é obrigatória numa aplicação com IR')
  }
  const inicio = prazoDaAplicacao({ meses: mesBase }, dataAplicacao).vencimento
  const fim = prazoDaAplicacao({ meses: mes }, dataAplicacao).vencimento
  return aliquotaIRRegressivo(utilsDeData().diffInCalendarDays(inicio, fim))
}

function fatorAcumulado(taxaMensal, meses, mesInicial = 0) {
  if (!Array.isArray(taxaMensal)) return Math.pow(1 + taxaMensal, meses)
  let fator = 1
  for (let m = mesInicial; m < mesInicial + meses; m++) {
    fator *= 1 + taxaMensal[Math.min(m, taxaMensal.length - 1)]
  }
  return fator
}

function aplicadoParaResgatar(parcela, fator, ir) {
  const rendimento = fator - 1
  return parcela / (1 + rendimento * (1 - ir))
}

/**
 * Quanto aplicar em `dataAplicacao` para resgatar `parcela` líquida de IR
 * daqui a `meses` meses de calendário:
 *   x = P / [1 + ((1 + i)^k − 1) × (1 − IR(dias))]
 * O rendimento corre por mês, à taxa mensal; os dias corridos reais até o
 * resgate só decidem a alíquota. O IR incide só sobre o rendimento do
 * resgate, como nos resgates parciais de uma única aplicação.
 * `dataAplicacao` é obrigatória com IR. Com `isento` (LCI, LCA) o IR é zero,
 * a data não entra e x vira o desconto composto comum P / (1 + i)^k.
 */
function valorAplicarHoje(
  parcela,
  taxaMensal,
  meses,
  { isento = false, dataAplicacao } = {},
) {
  if (meses <= 0) return parcela
  const ir = isento ? 0 : aliquotaIRDoResgate(dataAplicacao, meses)
  return aplicadoParaResgatar(parcela, fatorAcumulado(taxaMensal, meses), ir)
}

/**
 * Detalha a aplicação que paga uma lista de fluxos no vencimento. Cada fluxo
 * do mês `mes` fica aplicado por `mes − mesBase` meses. `dataAplicacao` é a
 * data do mês 0, obrigatória com IR: o prazo de cada resgate vai da data do
 * mês `mesBase` à do mês `mes`, ambas contadas dela.
 * Devolve o total a aplicar em `mesBase`, o rendimento bruto, o IR retido e
 * o rendimento líquido (pago − aplicado).
 */
function detalharAplicacao(
  fluxos,
  taxaMensal,
  { isento = false, mesBase = 0, dataAplicacao } = {},
) {
  let aplicar = 0
  let rendimentoBruto = 0
  let ir = 0
  let pago = 0

  for (const { valor, mes } of fluxos) {
    const meses = mes - mesBase
    let x = valor
    let bruto = 0
    if (meses > 0) {
      const aliquota = isento
        ? 0
        : aliquotaIRDoResgate(dataAplicacao, mes, mesBase)
      const fator = fatorAcumulado(taxaMensal, meses, mesBase)
      x = aplicadoParaResgatar(valor, fator, aliquota)
      bruto = x * (fator - 1)
    }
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
 * Parcelas iguais de um parcelamento como fluxos. A primeira vence um mês
 * depois, a "parcela em 30 dias" do comércio (meses 1..n), ou no ato
 * (meses 0..n−1).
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
   Opções: { custoMensal = 0, trMensal = 0, amortizacoesExtras = [] }.
   `custoMensal` são seguros e
   taxa de administração. `trMensal` é uma TR presumida, igual em todos os
   meses, aplicada como na Caixa: o saldo é corrigido (saldo × (1 + TR))
   antes dos juros e da amortização. No SAC, a amortização é o saldo
   corrigido dividido pelas parcelas que faltam; na Price, a prestação é
   recalculada pelo saldo corrigido e pelo prazo restante. Só com TR acima de
   zero cada parcela traz `correcao` e a tabela traz `totalCorrecao`, e a
   amortização total passa a ser o principal mais as correções.

   `amortizacoesExtras` é uma lista de { mes, valor, modo }: um pagamento
   extraordinário feito no mês `mes`, depois da parcela, que abate o saldo
   devedor (até zerá-lo; o que passar disso é ignorado). `modo` decide o que
   muda depois dele, como nas opções que os bancos oferecem:
   - 'prazo': a parcela segue a mesma e o contrato acaba antes. No SAC, a
     amortização mensal fica igual e o prazo passa a ser o saldo dividido por
     ela, arredondado para cima. Na Price, a prestação fica igual e o prazo é
     o número de prestações que quita o saldo; a última sai menor.
   - 'parcela': o prazo fica igual e a parcela cai. No SAC, a amortização
     passa a ser o saldo dividido pelos meses que faltam; na Price, a
     prestação é recalculada pelo saldo e pelos meses que faltam.
   Extras depois do fim do contrato, ou no mês da última parcela, não abatem
   nada. Só com a opção preenchida cada parcela traz `extra` (o que foi de
   fato abatido no mês) e a tabela traz `totalExtras`; o total amortizado e o
   total pago passam a incluí-los. Sem a opção, a tabela é a mesma de antes. */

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

const MODOS_AMORTIZACAO = new Set(['prazo', 'parcela'])

/**
 * Amortizações extras agrupadas por mês, em centavos: Map(mes → [{ valor,
 * modo }]). Lança RangeError se o mês não for inteiro positivo, o valor não
 * for finito e não negativo ou o modo não for 'prazo' nem 'parcela'.
 */
function extrasPorMes(amortizacoesExtras) {
  if (!Array.isArray(amortizacoesExtras)) {
    throw new RangeError('amortizações extras inválidas')
  }
  const porMes = new Map()
  for (const { mes, valor, modo } of amortizacoesExtras) {
    if (!(Number.isInteger(mes) && mes >= 1)) {
      throw new RangeError('mês da amortização extra inválido')
    }
    if (!(Number.isFinite(valor) && valor >= 0)) {
      throw new RangeError('valor da amortização extra inválido')
    }
    if (!MODOS_AMORTIZACAO.has(modo)) {
      throw new RangeError('modo da amortização extra inválido')
    }
    if (!porMes.has(mes)) porMes.set(mes, [])
    porMes.get(mes).push({ valor: emCentavos(valor), modo })
  }
  return porMes
}

/**
 * Monta a tabela mês a mês. `passo(mes, saldo, n)` devolve, em centavos, os
 * juros e a amortização do mês a partir do saldo anterior, já corrigido pela
 * TR quando houver, sendo `n` o prazo vigente. Depois de cada amortização
 * extra que não quita o contrato, `ajustar(mes, saldo, modo, n)` recebe o
 * saldo que sobrou e devolve o novo prazo (o mês da última parcela).
 */
function montarTabela(
  principal,
  n,
  { custoMensal, trMensal, amortizacoesExtras = [] },
  passo,
  ajustar,
) {
  const extras = extrasPorMes(amortizacoesExtras)
  const comExtras = amortizacoesExtras.length > 0
  const custo = emCentavos(custoMensal)
  let prazo = n
  let saldo = emCentavos(principal)
  let totalJuros = 0
  let totalAmortizado = 0
  let totalCorrecao = 0
  let totalExtras = 0
  const parcelas = []

  for (let mes = 1; mes <= prazo; mes++) {
    const correcao = Math.round(saldo * trMensal)
    saldo += correcao
    totalCorrecao += correcao
    const { juros, amortizacao } = passo(mes, saldo, prazo)
    saldo -= amortizacao
    totalJuros += juros
    totalAmortizado += amortizacao
    // Com extras, o arredondamento pode quitar o saldo antes do prazo
    // calculado: o contrato acaba aqui, sem parcela de R$ 0,00 depois.
    if (comExtras && saldo === 0) prazo = mes

    let extra = 0
    for (const pagamento of extras.get(mes) ?? []) {
      if (saldo === 0) break
      const abatido = Math.min(pagamento.valor, saldo)
      // Extra de R$ 0,00 não muda nada, nem o regime da parcela.
      if (abatido === 0) continue
      saldo -= abatido
      extra += abatido
      prazo = saldo === 0 ? mes : ajustar(mes, saldo, pagamento.modo, prazo)
    }
    totalExtras += extra
    totalAmortizado += extra

    parcelas.push({
      mes,
      juros: juros / 100,
      amortizacao: amortizacao / 100,
      prestacao: (juros + amortizacao) / 100,
      custo: custo / 100,
      parcela: (juros + amortizacao + custo) / 100,
      saldo: saldo / 100,
      ...(trMensal > 0 && { correcao: correcao / 100 }),
      ...(comExtras && { extra: extra / 100 }),
    })
  }

  const totalCustos = custo * parcelas.length
  return {
    parcelas,
    totalJuros: totalJuros / 100,
    totalAmortizado: totalAmortizado / 100,
    totalCustos: totalCustos / 100,
    totalPago: (totalAmortizado + totalJuros + totalCustos) / 100,
    ...(trMensal > 0 && { totalCorrecao: totalCorrecao / 100 }),
    ...(comExtras && { totalExtras: totalExtras / 100 }),
  }
}

/**
 * Prazo novo depois de uma amortização extra no mês `mes`: o mês atual mais
 * as parcelas que faltam, sem passar do prazo vigente `n` (o arredondamento
 * de uma parcela poderia pedir um mês a mais).
 */
function prazoEncurtado(mes, parcelasQueFaltam, n) {
  return Math.min(n, mes + Math.max(1, parcelasQueFaltam))
}

/**
 * SAC (Sistema de Amortização Constante): amortização P / n todo mês, juros
 * sobre o saldo devedor e prestação decrescente.
 * A amortização é P / n arredondada ao centavo; a última quita o que sobrar.
 * Com TR, é o saldo corrigido dividido pelas parcelas que faltam.
 * Amortização extra: reduzindo o prazo, a amortização mensal fica a mesma e
 * o prazo restante vira ⌈saldo ÷ amortização⌉; reduzindo a parcela, a
 * amortização vira saldo ÷ meses que faltam.
 */
function tabelaSAC(
  principal,
  taxaMensal,
  n,
  { custoMensal = 0, trMensal = 0, amortizacoesExtras = [] } = {},
) {
  validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal)
  let fixa = Math.round(emCentavos(principal) / n)
  let ultimaQuota = fixa
  // Com TR, depois de reduzir o prazo, a amortização fica a do mês do extra,
  // só corrigida pela TR, em vez de ser recalculada pelo prazo restante.
  let mantida = null
  return montarTabela(
    principal,
    n,
    { custoMensal, trMensal, amortizacoesExtras },
    (mes, saldo, prazo) => {
      let quota = fixa
      if (trMensal > 0) {
        quota = mantida
          ? corrigirPelaTR(mantida.base, trMensal, mes - mantida.mesBase)
          : Math.round(saldo / (prazo - mes + 1))
      }
      ultimaQuota = quota
      return {
        juros: Math.round(saldo * taxaMensal),
        amortizacao: mes === prazo ? saldo : Math.min(quota, saldo),
      }
    },
    (mes, saldo, modo, prazo) => {
      if (modo === 'parcela') {
        if (trMensal === 0) fixa = Math.round(saldo / (prazo - mes))
        mantida = null
        return prazo
      }
      const quota = trMensal > 0 ? ultimaQuota : fixa
      if (trMensal > 0) mantida = { base: quota, mesBase: mes }
      return prazoEncurtado(mes, Math.ceil(saldo / quota), prazo)
    },
  )
}

/**
 * Valor em centavos corrigido pela TR por `meses` meses: base × (1 + TR)^meses,
 * arredondado ao centavo.
 */
function corrigirPelaTR(base, trMensal, meses) {
  return Math.round(base * Math.exp(meses * Math.log1p(trMensal)))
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
 * Quantas prestações de `prestacao` quitam `saldo` à taxa mensal, a última
 * possivelmente menor: ⌈−ln(1 − saldo × i ÷ PMT) ÷ ln(1 + i)⌉. Infinity se a
 * prestação não cobrir os juros do mês.
 */
function prestacoesParaQuitar(saldo, taxaMensal, prestacao) {
  if (taxaMensal === 0) return Math.ceil(saldo / prestacao)
  const cobertura = 1 - (saldo * taxaMensal) / prestacao
  if (!(cobertura > 0)) return Infinity
  const meses = -Math.log(cobertura) / Math.log1p(taxaMensal)
  // Tolera o erro de ponto flutuante quando o número é exato.
  return Math.ceil(meses - 1e-9)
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
 * Amortização extra: reduzindo a parcela, a prestação é recalculada pelo
 * saldo e pelos meses que faltam, e a fórmula fechada recomeça desse saldo;
 * reduzindo o prazo, a prestação fica a mesma, o prazo vira
 * prestacoesParaQuitar e o saldo segue saldo × (1 + i)^t − PMT × ((1 + i)^t
 * − 1) ÷ i, com a última prestação menor quitando o resto.
 */
function tabelaPrice(
  principal,
  taxaMensal,
  n,
  { custoMensal = 0, trMensal = 0, amortizacoesExtras = [] } = {},
) {
  validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal)
  // Sem juros, os dois sistemas são o mesmo parcelamento.
  if (taxaMensal === 0) {
    return tabelaSAC(principal, 0, n, {
      custoMensal,
      trMensal,
      amortizacoesExtras,
    })
  }
  const opcoes = { custoMensal, trMensal, amortizacoesExtras }

  if (trMensal > 0) {
    let ultimaPrestacao = 0
    // Depois de reduzir o prazo, a prestação fica a do mês do extra, só
    // corrigida pela TR, em vez de ser recalculada pelo prazo restante.
    let mantida = null
    return montarTabela(
      principal,
      n,
      opcoes,
      (mes, saldo, prazo) => {
        const juros = Math.round(saldo * taxaMensal)
        if (mes === prazo) return { juros, amortizacao: saldo }
        const prestacao = mantida
          ? corrigirPelaTR(mantida.base, trMensal, mes - mantida.mesBase)
          : Math.round(prestacaoPrice(saldo, taxaMensal, prazo - mes + 1))
        ultimaPrestacao = prestacao
        return { juros, amortizacao: Math.min(prestacao - juros, saldo) }
      },
      (mes, saldo, modo, prazo) => {
        if (modo === 'parcela') {
          mantida = null
          return prazo
        }
        mantida = { base: ultimaPrestacao, mesBase: mes }
        // Saldo e prestação crescem juntos pela TR: em valores corrigidos,
        // o número de prestações é o da Price sem TR.
        const faltam = prestacoesParaQuitar(saldo, taxaMensal, ultimaPrestacao)
        return prazoEncurtado(mes, faltam, prazo)
      },
    )
  }

  const fator = (meses) => -Math.expm1(-meses * Math.log1p(taxaMensal))
  const inicial = emCentavos(principal)
  // Trecho atual da tabela: a partir do saldo `base` no mês `mesBase`, com a
  // prestação `prestacao`; `meses` é o prazo da fórmula fechada ou null no
  // trecho de prazo reduzido, que segue a prestação mantida.
  let trecho = {
    base: inicial,
    mesBase: 0,
    meses: n,
    prestacao: Math.round(prestacaoPrice(inicial, taxaMensal, n)),
  }

  return montarTabela(
    principal,
    n,
    opcoes,
    (mes, saldo, prazo) => {
      if (mes === prazo) {
        return { juros: Math.round(saldo * taxaMensal), amortizacao: saldo }
      }
      const { base, mesBase, meses, prestacao } = trecho
      const t = mes - mesBase
      // Prazo reduzido: saldo × (1 + i)^t − PMT × ((1 + i)^t − 1) ÷ i, escrito
      // como base − (PMT − base × i) ÷ i × ((1 + i)^t − 1) para não subtrair
      // dois números enormes e quase iguais em prazos longos.
      const novoSaldo =
        meses === null
          ? Math.round(
              base -
                ((prestacao - base * taxaMensal) / taxaMensal) *
                  Math.expm1(t * Math.log1p(taxaMensal)),
            )
          : Math.round((base * fator(meses - t)) / fator(meses))
      // A prestação mantida já cobre o saldo: esta é a última.
      if (meses === null && novoSaldo <= 0) {
        return { juros: Math.round(saldo * taxaMensal), amortizacao: saldo }
      }
      const amortizacao = saldo - novoSaldo
      return { juros: Math.max(0, prestacao - amortizacao), amortizacao }
    },
    (mes, saldo, modo, prazo) => {
      if (modo === 'parcela') {
        const meses = prazo - mes
        trecho = {
          base: saldo,
          mesBase: mes,
          meses,
          prestacao: Math.round(prestacaoPrice(saldo, taxaMensal, meses)),
        }
        return prazo
      }
      trecho = { ...trecho, base: saldo, mesBase: mes, meses: null }
      const faltam = prestacoesParaQuitar(saldo, taxaMensal, trecho.prestacao)
      return prazoEncurtado(mes, faltam, prazo)
    },
  )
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
 * Resposta do SGS em `url`: uma lista não vazia. Lança se a rede falhar, o
 * tempo esgotar, o HTTP não for de sucesso (inclusive o 304 sem corpo que a
 * API às vezes devolve) ou a resposta não for uma lista com itens.
 */
async function consultarSGS(url, timeoutMs) {
  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeoutId = setTimeout(() => controller?.abort(), timeoutMs)

  try {
    const response = await fetch(url, { signal: controller?.signal })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const dados = await response.json()
    if (!Array.isArray(dados) || dados.length === 0) {
      throw new Error('Dados inválidos recebidos da API')
    }
    return dados
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Um item de série do SGS como { valor, data }. Lança se o valor não for um
 * número completo dentro de `faixa` (acima de `min`, até `max`) ou se a data
 * não existir em dd/mm/aaaa.
 */
function itemDoSGS(item, faixa) {
  const valor = numeroDoSGS(item?.valor)
  if (!(valor > faixa.min && valor <= faixa.max)) {
    throw new Error('Valor inválido recebido da API')
  }
  if (!dataDDMMAAAAValida(item.data)) {
    throw new Error('Data inválida recebida da API')
  }
  return { valor, data: item.data }
}

function comReserva(resultado, fallback) {
  if (!resultado.fallback) return { ...resultado }
  return { ...resultado, valor: fallback }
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
    return comReserva(cache.resultado, fallback)
  }

  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados/ultimos/1?formato=json`

  let resultado
  try {
    const dados = await consultarSGS(url, timeoutMs)
    resultado = itemDoSGS(dados[0], faixa)
  } catch (error) {
    console.warn(
      `Erro ao buscar a série ${codigo} do Banco Central:`,
      error.message,
    )
    resultado = { data: hojeDDMMAAAA(), fallback: true }
  }

  bcbCache.set(codigo, { resultado, timestamp: Date.now() })
  return comReserva(resultado, fallback)
}

/** Última TR mensal mostrada na página de Financiamento. */
function buscarTRFinanciamento() {
  // A TR pode ser zero. A consulta aceita até 5% para exibir a referência.
  return fetchSerieBCB(SERIES_BCB.TR, {
    fallback: 0,
    faixa: { min: -1e-9, max: 5 },
  })
}

/** Faixa plausível de uma variação mensal de preços, em %. */
const BCB_FAIXA_VARIACAO = { min: -100, max: 100 }

/** "31/12/2025" como número 20251231, que ordena como a data. */
function ordemDaData(texto) {
  return Number(texto.split('/').toReversed().join(''))
}

/**
 * Valores de uma série do SGS entre `inicio` e `fim` (dd/mm/aaaa, inclusive):
 * [{ valor, data }] em ordem de data. Nas séries mensais, a data é o dia 1º
 * do mês de referência.
 *
 * Diferente de fetchSerieBCB, não há fallback: sem o histórico não dá para
 * fazer a conta. Rejeita se a API falhar (rede, HTTP, 304, resposta vazia ou
 * tempo esgotado), se algum item for inválido ou se as datas vierem fora de
 * ordem ou repetidas. Só o sucesso fica em cache, por uma hora.
 */
async function fetchSerieBCBPeriodo(
  codigo,
  inicio,
  fim,
  { timeoutMs = BCB_TIMEOUT_PERIODO_MS, faixa = BCB_FAIXA_VARIACAO } = {},
) {
  if (!dataDDMMAAAAValida(inicio) || !dataDDMMAAAAValida(fim)) {
    throw new Error('Período inválido: use datas em dd/mm/aaaa')
  }

  const chave = `${codigo}:${inicio}:${fim}`
  const cache = bcbCache.get(chave)
  if (cache && Date.now() - cache.timestamp < BCB_CACHE_MS) {
    return cache.resultado.map((item) => ({
      valor: item.valor,
      data: item.data,
    }))
  }

  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${inicio}&dataFinal=${fim}`

  try {
    const dados = await consultarSGS(url, timeoutMs)
    const resultado = dados.map((item) => itemDoSGS(item, faixa))
    const emOrdem = resultado.every(
      (item, i) =>
        i === 0 || ordemDaData(item.data) > ordemDaData(resultado[i - 1].data),
    )
    if (!emOrdem) throw new Error('Datas fora de ordem na resposta da API')

    bcbCache.set(chave, { resultado, timestamp: Date.now() })
    return resultado.map((item) => ({ valor: item.valor, data: item.data }))
  } catch (error) {
    console.warn(
      `Erro ao buscar a série ${codigo} do Banco Central:`,
      error.message,
    )
    throw error
  }
}

/**
 * Divide uma consulta em andamento entre chamadas com a mesma chave.
 * O cache de resultados e a política de retry continuam com a consulta.
 */
function compartilharConsulta(buscar) {
  const pendentes = new Map()
  return (chave) => {
    if (!pendentes.has(chave)) {
      pendentes.set(
        chave,
        buscar(chave).finally(() => pendentes.delete(chave)),
      )
    }
    return pendentes.get(chave)
  }
}

/** Esvazia o cache das séries do Banco Central (testes e recarga manual). */
function limparCacheBCB() {
  bcbCache.clear()
}

/**
 * Taxa em % para fração mensal. Ao ano, a taxa efetiva vira mensal por
 * capitalização composta e a nominal, dividida por 12.
 */
function taxaMensalInformada(percentual, periodo, convencao = 'efetiva') {
  const fracao = percentual / 100
  if (periodo === 'mes') return fracao
  return convencao === 'nominal' ? fracao / 12 : taxaMensalDeAnual(fracao)
}

const financeiro = {
  SERIES_BCB,
  taxaMensalInformada,
  aliquotaIRRegressivo,
  aliquotaIOFRegressivo,
  diasUteisDeCorridos,
  somarMesesCalendario,
  somarDiasCalendario,
  prazoDaAplicacao,
  cumprePrazoMinimo,
  aniversariosPoupanca,
  percentualCDIEquivalente,
  custodiaSobreExcedente,
  taxaAnualDeDiaria,
  taxaMensalPoupanca,
  taxaMensalDeAnual,
  taxaMensalDoCDI,
  fatorDoCDI,
  fatorAcumulado,
  valorAplicarHoje,
  detalharAplicacao,
  valorPresenteLiquido,
  fluxosDoParcelamento,
  taxaImplicita,
  tabelaSAC,
  prestacaoPrice,
  prestacoesParaQuitar,
  tabelaPrice,
  taxaAnualDeMensal,
  custoEfetivoTotal,
  fetchSerieBCB,
  buscarTRFinanciamento,
  fetchSerieBCBPeriodo,
  compartilharConsulta,
  limparCacheBCB,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = financeiro
}

if (typeof window !== 'undefined') {
  Object.assign(window, financeiro)
}
