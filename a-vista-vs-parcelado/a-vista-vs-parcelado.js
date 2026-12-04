// Configurações e constantes
const CONFIG = {
  API_SELIC_URL:
    'https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json', // Meta Selic COPOM
  FALLBACK_SELIC_RATE: 15.0, // Taxa de fallback caso a API falhe (atual)
  CACHE_DURATION: 60 * 60 * 1000, // 1 hora em milliseconds
  FETCH_TIMEOUT: 5000, // 5 segundos de timeout para a API
  MAX_INSTALLMENTS: 60, // Número máximo de parcelas
}

// Cache para a taxa Selic
let selicCache = {
  rate: null,
  date: null,
  timestamp: null,
}

// Elementos DOM
const elements = {
  form: document.getElementById('simulationForm'),
  productValue: document.getElementById('productValue'),
  cashValue: document.getElementById('cashValue'),
  installments: document.getElementById('installments'),
  results: document.getElementById('results'),
  resultsEmpty: document.getElementById('resultsEmpty'),
  selicRate: document.getElementById('selicRate'),
  selicDate: document.getElementById('selicDate'),
  // Resultados
  cashPayment: document.getElementById('cashPayment'),
  cashTotalCost: document.getElementById('cashTotalCost'),
  installmentValue: document.getElementById('installmentValue'),
  installmentTotal: document.getElementById('installmentTotal'),
  installmentTotalCost: document.getElementById('installmentTotalCost'),
  recommendationTitle: document.getElementById('recommendationTitle'),
  recommendationText: document.getElementById('recommendationText'),
  savingsLabel: document.getElementById('savingsLabel'),
  savingsValue: document.getElementById('savingsValue'),
  savingsPercent: document.getElementById('savingsPercent'),
  monthlySelicRate: document.getElementById('monthlySelicRate'),
  investmentPeriod: document.getElementById('investmentPeriod'),
  grossReturn: document.getElementById('grossReturn'),
}

// Utilitários
// Moeda vem de js/utils.js (window.* no browser, global no Jest via jest.setup.js)
const Utils = {
  // Formatar valor monetário
  formatCurrency(value) {
    return formatCurrency(value)
  },

  // Formatar valor para input (R$ 1.234,56)
  formatCurrencyInput(value) {
    if (!value) return ''

    const numericValue = this.parseCurrencyInput(value)
    if (isNaN(numericValue)) return value

    return formatCurrency(numericValue)
  },

  // Converter valor formatado para número
  parseCurrencyInput(value) {
    return parseLocaleNumber(value)
  },

  // Valor para o campo, sem o "R$" (ele fica fora do input): "1.234,56"
  formatAmountInput(value) {
    const numericValue = this.parseCurrencyInput(value)
    return numericValue > 0 ? formatNumber(numericValue, 2) : ''
  },

  // Aplicar máscara monetária em tempo real, só com o número
  applyCurrencyMask(input) {
    return applyMoneyMask(input, { symbol: false })
  },

  // Formatar porcentagem
  formatPercent(value, decimals = 2) {
    return formatPercent(value, decimals)
  },

  // Formatar data
  formatDate(dateString) {
    if (!dateString) return 'Data não disponível'

    // A API do Banco Central retorna no formato dd/mm/aaaa
    if (dateString.includes('/')) {
      const [day, month, year] = dateString.split('/')
      const date = new Date(year, month - 1, day) // month é 0-indexed no JS

      if (isNaN(date.getTime())) {
        return 'Data inválida'
      }

      return date.toLocaleDateString('pt-BR')
    }

    // Fallback para formato ISO
    const date = new Date(dateString)
    if (isNaN(date.getTime())) {
      return 'Data inválida'
    }

    return date.toLocaleDateString('pt-BR')
  },

  // Validar número positivo
  isValidPositiveNumber(value) {
    const numericValue =
      typeof value === 'string' ? this.parseCurrencyInput(value) : value
    return !isNaN(numericValue) && numericValue > 0
  },

  // Obter valor numérico de input formatado
  getNumericValue(input) {
    return this.parseCurrencyInput(input.value)
  },

  // Mostrar erro. A mensagem tem classe própria: `.error` sozinho também
  // marca inputs inválidos, e removê-la apagava o campo do formulário.
  // Ela entra depois do botão, onde não empurra nenhum campo, e fica até o
  // próximo envio: sumir sozinha depois de 5s movia a página sem o usuário
  // ter feito nada.
  showError(message) {
    this.clearError()

    const errorDiv = document.createElement('div')
    errorDiv.className = 'error form-error'
    errorDiv.setAttribute('role', 'alert')
    errorDiv.textContent = message

    elements.form.insertAdjacentElement('beforeend', errorDiv)
  },

  // Remover a mensagem de erro do formulário, se houver
  clearError() {
    document.querySelector('.form-error')?.remove()
  },
}

// Calculadora financeira
const FinancialCalculator = {
  // Converter taxa anual para mensal (taxa composta)
  annualToMonthlyRate(annualRate) {
    return Math.pow(1 + annualRate / 100, 1 / 12) - 1
  },

  // Calcular rendimento com juros compostos
  calculateCompoundInterest(principal, monthlyRate, months) {
    return principal * Math.pow(1 + monthlyRate, months)
  },

  // Calcular custo total do pagamento à vista considerando rendimento Selic
  calculateCashCost(cashValue, productValue, selicRate, _installments) {
    const monthlyRate = this.annualToMonthlyRate(selicRate)

    return {
      cashPayment: cashValue,
      effectiveCost: cashValue, // Custo à vista é simplesmente o valor pago
      monthlyRate: monthlyRate,
    }
  },

  // Calcular custo do parcelamento considerando oportunidade de investimento
  calculateInstallmentCost(productValue, cashValue, selicRate, installments) {
    const installmentValue = productValue / installments
    const monthlyRate = this.annualToMonthlyRate(selicRate)

    // Calcular o valor presente das parcelas descontado pela Selic
    // Cada parcela é paga em um mês diferente, então temos que descontar cada uma
    let presentValueOfInstallments = 0
    const discountMultiplier = 1 + monthlyRate
    let currentDiscountFactor = discountMultiplier
    for (let month = 1; month <= installments; month++) {
      presentValueOfInstallments += installmentValue / currentDiscountFactor
      currentDiscountFactor *= discountMultiplier
    }

    // O custo efetivo do parcelamento é o valor presente das parcelas
    const effectiveCost = presentValueOfInstallments

    return {
      installmentValue: installmentValue,
      totalCost: productValue,
      effectiveCost: effectiveCost,
      presentValueOfInstallments: presentValueOfInstallments,
    }
  },

  // Comparar opções e gerar recomendação
  compareOptions(cashResult, installmentResult, productValue, installments) {
    const cashCost = cashResult.effectiveCost
    const installmentCost = installmentResult.effectiveCost

    const difference = Math.abs(cashCost - installmentCost)
    const percentDifference =
      (difference / Math.min(cashCost, installmentCost)) * 100

    const isCashBetter = cashCost < installmentCost

    return {
      isCashBetter: isCashBetter,
      savings: difference,
      savingsPercent: percentDifference,
      recommendation: this.generateRecommendation(
        isCashBetter,
        difference,
        percentDifference,
        installments,
      ),
    }
  },

  // Gerar texto de recomendação
  generateRecommendation(isCashBetter, savings, savingsPercent, installments) {
    if (isCashBetter) {
      if (savingsPercent > 10) {
        return `Comprar à vista é muito mais vantajoso! Você economizará ${Utils.formatCurrency(
          savings,
        )} investindo a diferença na Selic durante ${pluralize(installments, 'mês', 'meses')}.`
      } else if (savingsPercent > 5) {
        return `Comprar à vista é mais vantajoso. A economia de ${Utils.formatCurrency(
          savings,
        )} compensa o investimento na Selic.`
      } else {
        return `Comprar à vista é ligeiramente melhor, mas a diferença é pequena (${Utils.formatCurrency(
          savings,
        )}). Considere sua disponibilidade de caixa.`
      }
    } else {
      if (savingsPercent > 10) {
        return `Parcelar é muito mais vantajoso! Você terá ${Utils.formatCurrency(
          savings,
        )} a mais investindo na Selic ao invés de pagar à vista.`
      } else if (savingsPercent > 5) {
        return `Parcelar é mais vantajoso. Você ganha ${Utils.formatCurrency(
          savings,
        )} a mais mantendo o dinheiro investido.`
      } else {
        return `Parcelar é ligeiramente melhor, mas a diferença é pequena (${Utils.formatCurrency(
          savings,
        )}). Avalie sua preferência pessoal.`
      }
    }
  },
}

// Gerenciamento da API Selic
const SelicAPI = {
  // Verificar se o cache é válido
  isCacheValid() {
    if (!selicCache.timestamp) return false
    return Date.now() - selicCache.timestamp < CONFIG.CACHE_DURATION
  },

  // Buscar taxa Selic do cache ou API
  async getSelicRate() {
    if (this.isCacheValid()) {
      return {
        rate: selicCache.rate,
        date: selicCache.date,
        // Taxa de referência guardada depois de uma falha da API
        ...(selicCache.fallback && { fallback: true }),
      }
    }

    // Support for AbortController in older Node.js versions if needed for testing,
    // though native in modern browsers
    const controller =
      typeof AbortController !== 'undefined'
        ? new AbortController()
        : { abort: () => {}, signal: undefined }
    const timeoutId = setTimeout(() => controller.abort(), CONFIG.FETCH_TIMEOUT)

    try {
      const response = await fetch(CONFIG.API_SELIC_URL, {
        signal: controller.signal,
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const data = await response.json()

      if (!data || !Array.isArray(data) || data.length === 0) {
        throw new Error('Dados inválidos recebidos da API')
      }

      const latestData = data[0]
      const rate = parseFloat(latestData.valor)
      const date = latestData.data

      if (isNaN(rate)) {
        throw new Error('Taxa Selic inválida recebida da API')
      }

      // Atualizar cache
      selicCache = {
        rate: rate,
        date: date,
        timestamp: Date.now(),
      }

      return { rate, date }
    } catch (error) {
      console.warn('Erro ao buscar taxa Selic:', error.message)

      // Usar taxa de fallback com data atual formatada corretamente
      const today = new Date()
      const fallbackDate = `${today.getDate().toString().padStart(2, '0')}/${(
        today.getMonth() + 1
      )
        .toString()
        .padStart(2, '0')}/${today.getFullYear()}`

      selicCache = {
        rate: CONFIG.FALLBACK_SELIC_RATE,
        date: fallbackDate,
        timestamp: Date.now(),
        fallback: true,
      }

      return {
        rate: CONFIG.FALLBACK_SELIC_RATE,
        date: fallbackDate,
        fallback: true,
      }
    } finally {
      clearTimeout(timeoutId)
    }
  },

  // Atualizar display da taxa Selic
  async updateSelicDisplay() {
    try {
      elements.selicRate.textContent = 'Carregando...'
      elements.selicDate.textContent = ''

      const { rate, date, fallback } = await this.getSelicRate()

      elements.selicRate.textContent = `${Utils.formatPercent(rate)} a.a.`
      // Linha de meta: "Selic 15,00% a.a. · Banco Central, 03/12/2026".
      // Sem resposta da API, a taxa é a de referência, sem data.
      elements.selicDate.textContent = fallback
        ? 'Taxa de referência'
        : `Banco Central, ${date}`
    } catch (error) {
      console.error('Erro ao atualizar display da Selic:', error)
      elements.selicRate.textContent = `${Utils.formatPercent(CONFIG.FALLBACK_SELIC_RATE)} a.a.`
      elements.selicDate.textContent = 'Taxa de referência'
    }
  },
}

// Controlador principal da simulação
const SimulationController = {
  // Inicializar aplicação
  async init() {
    await SelicAPI.updateSelicDisplay()
    this.bindEvents()
    this.setupFormValidation()
  },

  // Configurar eventos
  bindEvents() {
    elements.form.addEventListener('submit', this.handleFormSubmit.bind(this))

    // Auto-preencher valor à vista quando valor do produto for alterado
    elements.productValue.addEventListener(
      'input',
      this.handleProductValueChange.bind(this),
    )

    // Validação em tempo real
    ;[elements.productValue, elements.cashValue, elements.installments].forEach(
      (input) => {
        input.addEventListener('input', this.validateInput.bind(this))
      },
    )
  },

  // Configurar validação do formulário
  setupFormValidation() {
    // Aplicar máscara monetária nos campos de valor
    ;[elements.productValue, elements.cashValue].forEach((input) => {
      // Formatar valor inicial se houver
      if (input.value) {
        Utils.applyCurrencyMask(input)
      }

      // Aplicar máscara durante digitação
      input.addEventListener('input', (e) => {
        Utils.applyCurrencyMask(e.target)
      })

      // Remover formatação ao focar para facilitar edição
      input.addEventListener('focus', (e) => {
        const numericValue = Utils.getNumericValue(e.target)
        if (numericValue > 0) {
          e.target.value = numericValue.toFixed(2).replace('.', ',')
        }
      })

      // Reaplicar formatação ao sair do foco
      input.addEventListener('blur', (e) => {
        const numericValue = Utils.parseCurrencyInput(e.target.value)
        if (numericValue > 0) {
          e.target.value = Utils.formatAmountInput(numericValue)
        }
      })
    })

    // Limitar parcelas
    elements.installments.addEventListener('input', (e) => {
      let value = e.target.value.replace(/\D/g, '') // Apenas números
      value = parseInt(value) || ''

      if (value > CONFIG.MAX_INSTALLMENTS) value = CONFIG.MAX_INSTALLMENTS
      if (value < 0) value = ''

      e.target.value = value
    })
  },

  // Tratar mudança no valor do produto
  handleProductValueChange(e) {
    const productValue = Utils.getNumericValue(e.target)
    if (
      Utils.isValidPositiveNumber(productValue) &&
      !elements.cashValue.value
    ) {
      // Sugerir 5% de desconto à vista
      const suggestedCashValue = productValue * 0.95
      elements.cashValue.value = Utils.formatAmountInput(suggestedCashValue)
    }
  },

  // Validar input individual
  validateInput(e) {
    const input = e.target
    const value = Utils.getNumericValue(input)

    // Remover classes de erro anteriores
    input.classList.remove('error')

    if (input.value && !Utils.isValidPositiveNumber(value)) {
      input.classList.add('error')
    }

    // Validação específica para valor à vista
    if (input === elements.cashValue) {
      const productValue = Utils.getNumericValue(elements.productValue)
      if (Utils.isValidPositiveNumber(productValue) && value > productValue) {
        input.classList.add('error')
      }
    }

    // A mensagem do último envio sai assim que o formulário fica válido;
    // enquanto houver problema, ela continua até o próximo envio.
    if (document.querySelector('.form-error') && !this.getValidationError()) {
      Utils.clearError()
    }
  },

  // Tratar envio do formulário
  async handleFormSubmit(e) {
    e.preventDefault()
    Utils.clearError()

    if (!this.validateForm()) {
      return
    }

    await this.performSimulation()
  },

  // Validar formulário completo
  validateForm() {
    const message = this.getValidationError()
    if (message) {
      Utils.showError(message)
      return false
    }
    return true
  },

  // Mensagem do primeiro problema do formulário, ou null se estiver válido
  getValidationError() {
    const productValue = Utils.getNumericValue(elements.productValue)
    const cashValue = Utils.getNumericValue(elements.cashValue)
    const installments = parseInt(elements.installments.value)

    if (!Utils.isValidPositiveNumber(productValue)) {
      return 'Por favor, insira um valor válido para o produto.'
    }

    if (!Utils.isValidPositiveNumber(cashValue)) {
      return 'Por favor, insira um valor válido para pagamento à vista.'
    }

    if (
      !installments ||
      installments < 1 ||
      installments > CONFIG.MAX_INSTALLMENTS
    ) {
      return `Por favor, insira um número válido de parcelas (1-${CONFIG.MAX_INSTALLMENTS}).`
    }

    // Valor à vista não pode ser maior que o produto
    if (cashValue > productValue) {
      return 'O valor à vista não pode ser maior que o valor do produto.'
    }

    // Sem diferença entre à vista e parcelado não há o que investir
    if (cashValue === productValue) {
      return 'Para a simulação funcionar, o valor à vista deve ser menor que o valor parcelado.'
    }

    return null
  },

  // Realizar simulação
  async performSimulation() {
    try {
      // Mostrar loading
      elements.form.classList.add('loading')

      // Obter valores do formulário
      const productValue = Utils.getNumericValue(elements.productValue)
      const cashValue = Utils.getNumericValue(elements.cashValue)
      const installments = parseInt(elements.installments.value)

      // Obter taxa Selic atual
      const { rate: selicRate } = await SelicAPI.getSelicRate()

      // Calcular cenários
      const cashResult = FinancialCalculator.calculateCashCost(
        cashValue,
        productValue,
        selicRate,
        installments,
      )

      const installmentResult = FinancialCalculator.calculateInstallmentCost(
        productValue,
        cashValue,
        selicRate,
        installments,
      )

      // Comparar opções
      const comparison = FinancialCalculator.compareOptions(
        cashResult,
        installmentResult,
        productValue,
        installments,
      )

      // Exibir resultados
      this.displayResults(
        cashResult,
        installmentResult,
        comparison,
        selicRate,
        installments,
      )
    } catch (error) {
      Utils.showError('Erro ao realizar simulação. Tente novamente.')
      console.error('Erro na simulação:', error)
    } finally {
      elements.form.classList.remove('loading')
    }
  },

  // Exibir resultados da simulação
  displayResults(
    cashResult,
    installmentResult,
    comparison,
    selicRate,
    installments,
  ) {
    // Preencher valores do pagamento à vista
    elements.cashPayment.textContent = Utils.formatCurrency(
      cashResult.cashPayment,
    )
    elements.cashTotalCost.textContent = Utils.formatCurrency(
      cashResult.effectiveCost,
    )

    // Preencher valores do parcelamento
    elements.installmentValue.textContent = Utils.formatCurrency(
      installmentResult.installmentValue,
    )
    elements.installmentTotal.textContent = Utils.formatCurrency(
      installmentResult.totalCost,
    )
    elements.installmentTotalCost.textContent = Utils.formatCurrency(
      installmentResult.effectiveCost,
    )

    // Preencher recomendação
    elements.recommendationTitle.textContent = comparison.isCashBetter
      ? 'Melhor opção: à vista'
      : 'Melhor opção: parcelado'

    elements.recommendationText.textContent = comparison.recommendation

    // Preencher economia/diferença
    // Manchete: a diferença em R$ a favor da opção vencedora
    elements.savingsLabel.textContent = comparison.isCashBetter
      ? 'Economia sobre o parcelado em valor presente:'
      : 'Vantagem do parcelamento em valor presente:'
    setFitText(elements.savingsValue, Utils.formatCurrency(comparison.savings))
    elements.savingsPercent.textContent = Utils.formatPercent(
      comparison.savingsPercent,
    )

    // Preencher detalhes
    elements.monthlySelicRate.textContent = Utils.formatPercent(
      cashResult.monthlyRate * 100,
      4,
    )
    elements.investmentPeriod.textContent = pluralize(
      installments,
      'mês',
      'meses',
    )
    elements.grossReturn.textContent = 'Parcelas descontadas pela Selic'

    // Marca a opção vencedora. classList preserva as outras classes do
    // elemento (.result__head), que o className sobrescrevia.
    const recommendationCard = document.querySelector('.recommendation-card')
    if (recommendationCard) {
      recommendationCard.classList.toggle(
        'better-cash',
        comparison.isCashBetter,
      )
      recommendationCard.classList.toggle(
        'better-installment',
        !comparison.isCashBetter,
      )
    }

    // Mostrar resultados
    if (elements.resultsEmpty) elements.resultsEmpty.hidden = true
    elements.results.style.display = 'block'

    // Em uma coluna o resultado fica abaixo do botão: rola até ele, sem
    // animação para quem pediu menos movimento. Em duas colunas ele já está
    // à vista, ao lado do formulário.
    const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
    if (singleColumn !== false) {
      const reduceMotion = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches
      elements.results.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      })
    }
  },
}

// Event listeners para quando o DOM estiver carregado
document.addEventListener('DOMContentLoaded', () => {
  SimulationController.init()
})

// Atualizar taxa Selic periodicamente (a cada 30 minutos)
setInterval(
  () => {
    SelicAPI.updateSelicDisplay()
  },
  30 * 60 * 1000,
)

// Exportar para uso global (se necessário)
if (typeof window !== 'undefined') {
  window.SimulacaoFinanceira = {
    FinancialCalculator,
    SelicAPI,
    Utils,
  }
}

// Exportar para testes no Node (CommonJS)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FinancialCalculator,
    SelicAPI,
    Utils,
    SimulationController,
    CONFIG,
    elements,
  }
}
