if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
if (typeof document !== 'undefined') {
  document.body.innerHTML = `
  <form id="simulationForm"></form>
  <input id="productValue">
  <input id="cashValue">
  <input id="installments">
  <div id="results"></div>
  <div class="recommendation-card"></div>
  <input id="cdiPercent" value="100">
  <input id="cashbackCash">
  <input id="cashbackInstallment">
  <input id="altInstallments">
  <input id="altCashback">
  <input id="anticipateCount">
  <input id="anticipateMonth">
  <input id="anticipateOffer">
  <span id="cdiRate"></span>
  <span id="cdiDate"></span>
  <span id="cashPayment"></span>
  <span id="cashTotalCost"></span>
  <span id="installmentValue"></span>
  <span id="installmentCount"></span>
  <span id="installmentTotal"></span>
  <span id="installmentTotalCost"></span>
  <span id="recommendationTitle"></span>
  <span id="recommendationText"></span>
  <span id="savingsLabel"></span>
  <span id="savingsValue"></span>
  <span id="savingsPercent"></span>
  <span id="installmentGrossCost"></span>
  <table id="resultsTable"><tbody><tr id="grossCostRow"></tr></tbody></table>
  <span id="cashHead"></span>
  <span id="installmentHead"></span>
  <span id="altHead" hidden></span>
  <span id="altInstallmentValue" hidden></span>
  <span id="altInstallmentTotal" hidden></span>
  <span id="altNetReturn" hidden></span>
  <span id="altGrossCost" hidden></span>
  <span id="altTotalCost" hidden></span>
  <span id="cashbackRow" hidden></span>
  <span id="cashbackGrowthRow" hidden></span>
  <span id="cashbackGrowthNote"></span>
  <span id="cashCashback"></span>
  <span id="installmentCashback"></span>
  <span id="altCashbackValue" hidden></span>
  <span id="cashCashbackGrowth"></span>
  <span id="installmentCashbackGrowth"></span>
  <span id="altCashbackGrowth" hidden></span>
  <span id="netReturn"></span>
  <span id="irPaid"></span>
  <span id="costNote"></span>
  <span id="applicationRate"></span>
  <span id="monthlyRate"></span>
  <span id="investmentPeriod"></span>
  <div id="anticipationResult" hidden>
    <span id="anticipationCaption"></span>
    <span id="anticipationOffer"></span>
    <span id="anticipationOfferNote"></span>
    <span id="anticipationNeeded"></span>
    <span id="anticipationNeededNote"></span>
    <span id="anticipationRate"></span>
    <span id="anticipationYield"></span>
    <span id="planCost"></span>
    <span id="planNote"></span>
    <span id="focusRow" hidden></span>
    <span id="cashFocusCost"></span>
    <span id="installmentFocusCost"></span>
    <span id="altFocusCost" hidden></span>
    <span id="focusNote" hidden></span>
    <span id="focusText"></span>
    <span id="anticipationVerdict"></span>
  </div>
`
}
// js/utils.js e carregado via <script> nas paginas, entao suas funcoes sao
// globais no browser. Replicamos isso no Jest.
const utils = require('./js/utils.js')
Object.assign(global, utils)

// js/financeiro.js tambem e carregado via <script> e fica global no browser.
const financeiro = require('./js/financeiro.js')
Object.assign(global, financeiro)

Object.assign(global, require('./js/focus.js'))

// js/folha.js (tabelas de INSS e IRRF) tambem e carregado via <script>.
Object.assign(global, require('./js/folha.js'))

// js/dividas.js (quitacao de dividas) tambem e carregado via <script>.
Object.assign(global, require('./js/dividas.js'))

// js/seguro-desemprego.js (regras do seguro-desemprego) tambem vem via <script>.
Object.assign(global, require('./js/seguro-desemprego.js'))

// js/fgts.js (FGTS e saque-aniversario) tambem e carregado via <script>.
Object.assign(global, require('./js/fgts.js'))

// js/irpf.js (declaração anual do IRPF) tambem vem via <script>.
Object.assign(global, require('./js/irpf.js'))

// js/clt-pj.js (CLT, Simples Nacional e MEI) tambem vem via <script>, depois
// de js/folha.js e js/fgts.js.
Object.assign(global, require('./js/clt-pj.js'))
// js/amortizar.js (amortizar ou investir) tambem e carregado via <script>.
Object.assign(global, require('./js/amortizar.js'))
// js/cet.js (custo efetivo total de empréstimo) tambem vem via <script>.
Object.assign(global, require('./js/cet.js'))
Object.assign(global, require('./js/entrada.js'))
Object.assign(global, require('./js/parcelamentos.js'))
Object.assign(global, require('./js/ui.js'))
