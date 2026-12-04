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
  <span id="selicRate"></span>
  <span id="selicDate"></span>
  <span id="cashPayment"></span>
  <span id="cashTotalCost"></span>
  <span id="installmentValue"></span>
  <span id="installmentTotal"></span>
  <span id="installmentTotalCost"></span>
  <span id="recommendationTitle"></span>
  <span id="recommendationText"></span>
  <span id="savingsLabel"></span>
  <span id="savingsValue"></span>
  <span id="savingsPercent"></span>
  <span id="monthlySelicRate"></span>
  <span id="investmentPeriod"></span>
  <span id="grossReturn"></span>
`
}
// js/utils.js e carregado via <script> nas paginas, entao suas funcoes sao
// globais no browser. Replicamos isso no Jest.
const utils = require('./js/utils.js')
global.formatCurrency = utils.formatCurrency
global.formatNumber = utils.formatNumber
global.formatPercent = utils.formatPercent
global.pluralize = utils.pluralize
global.setFitText = utils.setFitText
global.parseLocaleNumber = utils.parseLocaleNumber
global.applyMoneyMask = utils.applyMoneyMask
global.parseISODateLocal = utils.parseISODateLocal
global.formatDateISOLocal = utils.formatDateISOLocal
global.diffInCalendarDays = utils.diffInCalendarDays
