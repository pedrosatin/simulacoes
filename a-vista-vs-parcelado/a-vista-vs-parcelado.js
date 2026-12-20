// Configurações e constantes
const CONFIG = {
  // CDI de referência (% a.a.) quando a API do Banco Central falha
  FALLBACK_CDI_RATE: 13.65,
  MAX_INSTALLMENTS: 60, // Número máximo de parcelas
  // Rentabilidade padrão de cada tipo de aplicação, em % do CDI
  DEFAULT_CDI_PERCENT: { cdi: 100, isento: 90 },
  MAX_CDI_PERCENT: 200,
  MAX_CASHBACK_PERCENT: 30,
}

// Opções escolhidas nos botões .choice do formulário
const state = {
  investment: 'cdi', // 'cdi' (com IR) ou 'isento' (LCI, LCA)
  firstInstallment: '30', // '30' (em 30 dias) ou '0' (no ato)
}

const byId = (id) => document.getElementById(id)

// Elementos DOM
const elements = {
  form: byId('simulationForm'),
  productValue: byId('productValue'),
  cashValue: byId('cashValue'),
  installments: byId('installments'),
  cdiPercent: byId('cdiPercent'),
  cashbackCash: byId('cashbackCash'),
  cashbackInstallment: byId('cashbackInstallment'),
  altInstallments: byId('altInstallments'),
  altCashback: byId('altCashback'),
  anticipation: byId('anticipation'),
  anticipateCount: byId('anticipateCount'),
  anticipateMonth: byId('anticipateMonth'),
  anticipateOffer: byId('anticipateOffer'),
  results: byId('results'),
  resultsEmpty: byId('resultsEmpty'),
  cdiRate: byId('cdiRate'),
  cdiDate: byId('cdiDate'),
  // Resultados
  resultsTable: byId('resultsTable'),
  cashHead: byId('cashHead'),
  installmentHead: byId('installmentHead'),
  altHead: byId('altHead'),
  cashPayment: byId('cashPayment'),
  cashTotalCost: byId('cashTotalCost'),
  installmentValue: byId('installmentValue'),
  installmentCount: byId('installmentCount'),
  installmentTotal: byId('installmentTotal'),
  installmentTotalCost: byId('installmentTotalCost'),
  installmentGrossCost: byId('installmentGrossCost'),
  altInstallmentValue: byId('altInstallmentValue'),
  altInstallmentTotal: byId('altInstallmentTotal'),
  altNetReturn: byId('altNetReturn'),
  altGrossCost: byId('altGrossCost'),
  altTotalCost: byId('altTotalCost'),
  cashbackRow: byId('cashbackRow'),
  cashbackGrowthRow: byId('cashbackGrowthRow'),
  cashbackGrowthNote: byId('cashbackGrowthNote'),
  cashCashback: byId('cashCashback'),
  installmentCashback: byId('installmentCashback'),
  altCashbackValue: byId('altCashbackValue'),
  cashCashbackGrowth: byId('cashCashbackGrowth'),
  installmentCashbackGrowth: byId('installmentCashbackGrowth'),
  altCashbackGrowth: byId('altCashbackGrowth'),
  grossCostRow: byId('grossCostRow'),
  netReturn: byId('netReturn'),
  irPaid: byId('irPaid'),
  costNote: byId('costNote'),
  recommendationTitle: byId('recommendationTitle'),
  recommendationText: byId('recommendationText'),
  savingsLabel: byId('savingsLabel'),
  savingsValue: byId('savingsValue'),
  savingsPercent: byId('savingsPercent'),
  applicationRate: byId('applicationRate'),
  monthlyRate: byId('monthlyRate'),
  investmentPeriod: byId('investmentPeriod'),
  // Antecipação
  anticipationResult: byId('anticipationResult'),
  anticipationCaption: byId('anticipationCaption'),
  anticipationOffer: byId('anticipationOffer'),
  anticipationOfferNote: byId('anticipationOfferNote'),
  anticipationNeeded: byId('anticipationNeeded'),
  anticipationNeededNote: byId('anticipationNeededNote'),
  anticipationRate: byId('anticipationRate'),
  anticipationYield: byId('anticipationYield'),
  planCost: byId('planCost'),
  planNote: byId('planNote'),
  anticipationVerdict: byId('anticipationVerdict'),
  focusRow: byId('focusRow'),
  cashFocusCost: byId('cashFocusCost'),
  installmentFocusCost: byId('installmentFocusCost'),
  altFocusCost: byId('altFocusCost'),
  focusNote: byId('focusNote'),
  focusText: byId('focusText'),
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

  describeCashback(percent) {
    if (!(percent > 0)) return 'sem cashback'
    const value = percent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
    return `${value}% de cashback`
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

// Calculadora financeira. A matemática vem de js/financeiro.js (funções
// globais no browser, globais no Jest via jest.setup.js); aqui ela é
// aplicada ao parcelamento. Taxas anuais entram em %, como na tela.
const FinancialCalculator = {
  // Converter taxa anual (%) para mensal (fração), composta
  annualToMonthlyRate(annualRate) {
    return taxaMensalDeAnual(annualRate / 100)
  },

  // Calcular rendimento com juros compostos
  calculateCompoundInterest(principal, monthlyRate, months) {
    return principal * Math.pow(1 + monthlyRate, months)
  },

  // Taxa anual (%) equivalente da aplicação que rende cdiPercent do CDI.
  // O percentual incide sobre a taxa diária do CDI (taxaMensalDoCDI), então
  // 120% de 13,65% dá 16,5950% a.a., e não 13,65 × 1,2 = 16,38%.
  applicationAnnualRate(cdiRate, cdiPercent) {
    const monthly = taxaMensalDoCDI(cdiRate / 100, cdiPercent / 100)
    return (Math.pow(1 + monthly, 12) - 1) * 100
  },

  cashbackValue(paid, percent = 0) {
    return paid * (percent / 100)
  },

  cashbackGrowth(
    cashback,
    monthlyRate,
    months,
    { isento = false, dataAplicacao } = {},
  ) {
    if (cashback === 0) return 0
    return (
      cashback /
      valorAplicarHoje(1, monthlyRate, months, { isento, dataAplicacao })
    )
  },

  // Custo do pagamento à vista: o valor pago hoje
  calculateCashCost(
    cashValue,
    productValue,
    annualRate,
    _installments,
    { cashbackPercent = 0, taxasMensais } = {},
  ) {
    const cashback = this.cashbackValue(cashValue, cashbackPercent)
    return {
      cashPayment: cashValue,
      cashback,
      effectiveCost: cashValue - cashback,
      monthlyRate: taxasMensais ?? this.annualToMonthlyRate(annualRate),
    }
  },

  // Custo hoje do parcelamento: quanto aplicar hoje, à taxa anual (%) da
  // aplicação, para resgatar cada parcela no vencimento já sem o IR.
  // effectiveCostGross é a mesma conta sem IR, para mostrar o efeito dele.
  // dataAplicacao é o dia de hoje: dela saem os dias corridos até cada
  // vencimento, que decidem a alíquota. Obrigatória com IR.
  calculateInstallmentCost(
    productValue,
    cashValue,
    annualRate,
    installments,
    {
      isento = false,
      noAto = false,
      cashbackPercent = 0,
      dataAplicacao,
      taxasMensais,
    } = {},
  ) {
    const installmentValue = productValue / installments
    const monthlyRate = taxasMensais ?? this.annualToMonthlyRate(annualRate)
    const flows = fluxosDoParcelamento(installments, installmentValue, {
      noAto,
    })

    const net = detalharAplicacao(flows, monthlyRate, { isento, dataAplicacao })
    const effectiveCostGross = valorPresenteLiquido(flows, monthlyRate, {
      isento: true,
    })

    const cashback = this.cashbackValue(productValue, cashbackPercent)

    return {
      installmentValue,
      totalCost: productValue,
      cashback,
      effectiveCost: net.aplicar - cashback,
      effectiveCostGross: effectiveCostGross - cashback,
      presentValueOfInstallments: net.aplicar,
      netReturn: net.rendimentoLiquido,
      incomeTax: net.ir,
      monthlyRate,
      flows,
    }
  },

  // Antecipação das últimas `count` parcelas no mês `month` pelo valor
  // `offer`. Os dois planos são comparados na mesma origem, hoje, cada um
  // com uma aplicação única feita hoje:
  // - manter: aplicar hoje o que paga todas as parcelas no vencimento;
  // - antecipar: aplicar hoje o que paga as parcelas mantidas mais o que
  //   rende `offer` líquido no mês `month`.
  // Medir as parcelas antecipadas a partir do mês da antecipação reiniciaria
  // o prazo do IR regressivo e podia recomendar o plano mais caro.
  calculateAnticipation({
    productValue,
    installments,
    annualRate,
    count,
    month,
    offer,
    isento = false,
    noAto = false,
    cashbackPercent = 0,
    dataAplicacao,
    taxasMensais,
  }) {
    const monthlyRate = taxasMensais ?? this.annualToMonthlyRate(annualRate)
    const flows = fluxosDoParcelamento(
      installments,
      productValue / installments,
      { noAto },
    )
    const kept = flows.slice(0, installments - count)
    const anticipated = flows.slice(installments - count)
    const opts = { isento, dataAplicacao }

    // Hoje: o que paga as parcelas antecipadas no vencimento, e o que vira
    // `offer` no mês da antecipação
    const anticipatedToday = valorPresenteLiquido(
      anticipated,
      monthlyRate,
      opts,
    )
    const offerToday = valorAplicarHoje(offer, monthlyRate, month, opts)
    const keptToday = valorPresenteLiquido(kept, monthlyRate, opts)

    const cashback = this.cashbackValue(productValue, cashbackPercent)
    const keepCost = keptToday + anticipatedToday - cashback
    const planCost = keptToday + offerToday - cashback

    // Ponto de equilíbrio: a oferta no mês `month` que custa hoje o mesmo
    // que manter as parcelas. 1 ÷ valorAplicarHoje(1, ...) é o fator
    // 1 + ((1 + i)^m − 1)(1 − IR(m)).
    const breakEven =
      anticipatedToday / valorAplicarHoje(1, monthlyRate, month, opts)

    // Taxas, só para informar: o juro mensal do desconto e o da oferta de
    // equilíbrio, com as parcelas medidas do mês da antecipação. Como o
    // valor presente cai quando a taxa sobe, offer < breakEven equivale a
    // impliedRate > breakEvenRate: as taxas concordam com o veredito.
    const fromMonth = anticipated.map((f) => ({
      valor: f.valor,
      mes: f.mes - month,
    }))
    const impliedRate = taxaImplicita(fromMonth, offer)
    const breakEvenRate = taxaImplicita(fromMonth, breakEven)

    return {
      firstNumber: installments - count + 1,
      lastNumber: installments,
      offer,
      breakEven,
      worthIt: planCost < keepCost,
      savings: Math.abs(keepCost - planCost),
      impliedRate,
      breakEvenRate,
      keepCost,
      planCost,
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

  rankOptions(options) {
    const ranked = options.toSorted((a, b) => a.cost - b.cost)
    const [best, second] = ranked
    const winners = ranked.filter(
      (option) => Math.round(option.cost * 100) === Math.round(best.cost * 100),
    )
    const isTie = winners.length > 1
    const savings = isTie ? 0 : second.cost - best.cost
    return {
      best,
      second,
      winners,
      isTie,
      savings,
      savingsPercent: (savings / best.cost) * 100,
    }
  },

  generateRankingText({
    best,
    second,
    winners,
    isTie,
    savings,
    savingsPercent,
  }) {
    const value = Utils.formatCurrency(savings)
    const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)
    if (isTie) {
      const names = new Intl.ListFormat('pt-BR').format(
        winners.map((option) => option.name),
      )
      return `${capitalize(names)} têm o mesmo custo hoje. Avalie sua preferência pessoal.`
    }
    const name = capitalize(best.name)
    if (savingsPercent <= 5) {
      return `${name} tem o menor custo hoje, mas a diferença para ${second.name} é pequena (${value}). Avalie sua preferência pessoal.`
    }
    return `${name} custa ${value} a menos hoje que ${second.name}.`
  },

  // Gerar texto de recomendação
  generateRecommendation(isCashBetter, savings, savingsPercent, installments) {
    const value = Utils.formatCurrency(savings)
    if (isCashBetter) {
      if (savingsPercent > 10) {
        return `Comprar à vista é muito mais vantajoso! Você economizará ${value} em relação a parcelar com o dinheiro aplicado durante ${pluralize(installments, 'mês', 'meses')}.`
      } else if (savingsPercent > 5) {
        return `Comprar à vista é mais vantajoso. A economia de ${value} supera o rendimento líquido da aplicação.`
      } else {
        return `Comprar à vista é ligeiramente melhor, mas a diferença é pequena (${value}). Considere sua disponibilidade de caixa.`
      }
    } else {
      if (savingsPercent > 10) {
        return `Parcelar é muito mais vantajoso! Você terá ${value} a mais mantendo o dinheiro aplicado, já descontado o IR, ao invés de pagar à vista.`
      } else if (savingsPercent > 5) {
        return `Parcelar é mais vantajoso. Você ganha ${value} a mais mantendo o dinheiro aplicado, já descontado o IR.`
      } else {
        return `Parcelar é ligeiramente melhor, mas a diferença é pequena (${value}). Avalie sua preferência pessoal.`
      }
    }
  },
}

function validarParcelamento({
  productValue,
  cashValue,
  installments,
  noAto,
  cdiPercent,
  anticipation,
  cashbackCash = 0,
  cashbackInstallment = 0,
  alternative = null,
}) {
  const cashbackInvalido = (pct) =>
    !(pct >= 0) || pct > CONFIG.MAX_CASHBACK_PERCENT
  const mensagemCashback = `Informe o cashback entre 0% e ${CONFIG.MAX_CASHBACK_PERCENT}%.`
  const validacao = validarRegras([
    [
      !Utils.isValidPositiveNumber(productValue),
      'productValue',
      'Por favor, insira um valor válido para o produto.',
    ],
    [
      !Utils.isValidPositiveNumber(cashValue),
      'cashValue',
      'Por favor, insira um valor válido para pagamento à vista.',
    ],
    [
      !installments ||
        installments < 1 ||
        installments > CONFIG.MAX_INSTALLMENTS,
      'installments',
      `Por favor, insira um número válido de parcelas (1-${CONFIG.MAX_INSTALLMENTS}).`,
    ],
    [
      cashValue > productValue,
      'cashValue',
      'O valor à vista não pode ser maior que o valor do produto.',
    ],
    [
      cashValue === productValue &&
        !alternative &&
        !cashbackCash &&
        !cashbackInstallment,
      'cashValue',
      'Para a simulação funcionar, o valor à vista deve ser menor que o valor parcelado.',
    ],
    [
      !(cdiPercent > 0) || cdiPercent > CONFIG.MAX_CDI_PERCENT,
      'cdiPercent',
      `Informe a rentabilidade da aplicação entre 1% e ${CONFIG.MAX_CDI_PERCENT}% do CDI.`,
    ],
    [cashbackInvalido(cashbackCash), 'cashbackCash', mensagemCashback],
    [
      cashbackInvalido(cashbackInstallment),
      'cashbackInstallment',
      mensagemCashback,
    ],
    [
      alternative &&
        !(
          alternative.installments >= 1 &&
          alternative.installments <= CONFIG.MAX_INSTALLMENTS
        ),
      'altInstallments',
      `Informe de 1 a ${CONFIG.MAX_INSTALLMENTS} parcelas para o outro parcelamento.`,
    ],
    [
      alternative && cashbackInvalido(alternative.cashbackPercent),
      'altCashback',
      mensagemCashback,
    ],
  ])
  if (!validacao.ok) return validacao.mensagem
  return anticipation
    ? validarAntecipacao(anticipation, installments, noAto)
    : null
}

function validarAntecipacao({ count, month, offer }, installments, noAto) {
  if (!count || count < 1 || count > installments) {
    return `Para antecipar, informe de 1 a ${installments} parcelas.`
  }
  // As parcelas vencem nos meses 1..n (ou 0..n−1 no ato), e as antecipadas são as últimas.
  const firstMonth = installments - count + (noAto ? 0 : 1)
  if (month >= firstMonth) {
    return 'Só dá para antecipar parcelas que vencem depois do mês da antecipação.'
  }
  if (!Utils.isValidPositiveNumber(offer)) {
    return 'Informe o valor com desconto que o app ofereceu para antecipar.'
  }
  return null
}

function simularParcelamento({
  productValue,
  cashValue,
  installments,
  cdiRate,
  cdiPercent,
  isento,
  noAto,
  anticipation,
  dataAplicacao,
  cashbackCash = 0,
  cashbackInstallment = 0,
  alternative = null,
  cdiPorMes,
}) {
  const annualRate = FinancialCalculator.applicationAnnualRate(
    cdiRate,
    cdiPercent,
  )
  const taxasMensais = cdiPorMes?.map((cdi) =>
    taxaMensalDoCDI(cdi, cdiPercent / 100),
  )

  // Calcular cenários
  const cashResult = FinancialCalculator.calculateCashCost(
    cashValue,
    productValue,
    annualRate,
    installments,
    { cashbackPercent: cashbackCash, taxasMensais },
  )

  const installmentResult = FinancialCalculator.calculateInstallmentCost(
    productValue,
    cashValue,
    annualRate,
    installments,
    {
      isento,
      noAto,
      cashbackPercent: cashbackInstallment,
      dataAplicacao,
      taxasMensais,
    },
  )

  const alternativeResult = alternative
    ? FinancialCalculator.calculateInstallmentCost(
        productValue,
        cashValue,
        annualRate,
        alternative.installments,
        {
          isento,
          noAto,
          cashbackPercent: alternative.cashbackPercent,
          dataAplicacao,
          taxasMensais,
        },
      )
    : null

  // Comparar opções
  const comparison = FinancialCalculator.compareOptions(
    cashResult,
    installmentResult,
    productValue,
    installments,
  )

  const anticipationResult = anticipation
    ? FinancialCalculator.calculateAnticipation({
        productValue,
        installments,
        annualRate,
        ...anticipation,
        isento,
        noAto,
        cashbackPercent: cashbackInstallment,
        dataAplicacao,
        taxasMensais,
      })
    : null

  const options = [
    { id: 'cash', name: 'à vista', cost: cashResult.effectiveCost },
    opcaoParcelada(
      'installment',
      installments,
      cashbackInstallment,
      installmentResult,
    ),
  ]
  const pair = FinancialCalculator.rankOptions(options)
  if (pair.isTie || cashbackCash > 0 || cashbackInstallment > 0) {
    comparison.recommendation = FinancialCalculator.generateRankingText(pair)
  }
  if (alternativeResult) {
    options.push(
      opcaoParcelada(
        'alternative',
        alternative.installments,
        alternative.cashbackPercent,
        alternativeResult,
      ),
    )
  }

  const longestPlan = Math.max(installments, alternative?.installments ?? 0)
  const cashbackHorizon = noAto ? longestPlan - 1 : longestPlan
  const growth = (result) =>
    FinancialCalculator.cashbackGrowth(
      result?.cashback ?? 0,
      cashResult.monthlyRate,
      cashbackHorizon,
      { isento, dataAplicacao },
    )

  return {
    cashResult,
    installmentResult,
    alternativeResult,
    comparison,
    isPairTied: pair.isTie,
    ranking: FinancialCalculator.rankOptions(options),
    anticipationResult,
    annualRate,
    cashbackHorizon,
    cashbackGrowth: {
      cash: growth(cashResult),
      installment: growth(installmentResult),
      alternative: growth(alternativeResult),
    },
  }
}

function opcaoParcelada(id, installments, cashbackPercent, result) {
  const cashback = Utils.describeCashback(cashbackPercent)
  const name = `${installments}x ${cashbackPercent > 0 ? 'com ' : ''}${cashback}`
  return { id, name, cost: result.effectiveCost }
}

const buscarCDIParcelamento = compartilharConsulta(() =>
  fetchSerieBCB(SERIES_BCB.CDI, { fallback: CONFIG.FALLBACK_CDI_RATE }),
)
const AVISO_TAXA_ANTECIPACAO =
  'A taxa mensal equivalente está fora do intervalo calculado.'

// CDI do Banco Central, com o fallback e o cache de js/financeiro.js
const CdiAPI = {
  // CDI anual em %: { rate, date } ou { rate, date, fallback: true }
  async getCdiRate() {
    const { valor, data, fallback } = await buscarCDIParcelamento()
    return { rate: valor, date: data, ...(fallback && { fallback: true }) }
  },

  // Atualizar a linha de meta: "CDI 13,65% a.a. · Banco Central, 03/12/2026".
  // Sem resposta da API, a taxa é a de referência, sem data.
  async updateRateDisplay() {
    try {
      elements.cdiRate.textContent = 'Carregando...'
      elements.cdiDate.textContent = ''

      const { rate, date, fallback } = await this.getCdiRate()

      elements.cdiRate.textContent = `${Utils.formatPercent(rate)} a.a.`
      elements.cdiDate.textContent = fallback
        ? 'Taxa de referência'
        : `Banco Central, ${date}`
    } catch (error) {
      console.error('Erro ao atualizar display do CDI:', error)
      elements.cdiRate.textContent = `${Utils.formatPercent(CONFIG.FALLBACK_CDI_RATE)} a.a.`
      elements.cdiDate.textContent = 'Taxa de referência'
    }
  },
}

function mesesDoParcelamento({ installments, alternative }) {
  return Math.max(installments, alternative?.installments ?? 0) + 1
}

// Controlador principal da simulação
const SimulationController = {
  focus: null,
  enviado: null,

  // Inicializar aplicação
  async init() {
    this.bindEvents()
    this.setupFormValidation()
    buscarFocus().then((focus) => {
      this.focus = focus
      if (focus && this.enviado) {
        this.displayFocus(this.cenarioDoFocus(this.enviado))
      }
    })
    await CdiAPI.updateRateDisplay()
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

    elements.form
      .querySelectorAll('.choice button')
      .forEach((button) =>
        button.addEventListener('click', () => this.selectChoice(button)),
      )
  },

  // Marcar um botão de um grupo .choice e guardar a opção no estado
  selectChoice(button) {
    button.parentElement.querySelectorAll('button').forEach((other) => {
      other.setAttribute('aria-pressed', String(other === button))
    })

    if (button.dataset.investment) {
      const previous = state.investment
      state.investment = button.dataset.investment
      // Troca o percentual só se ele ainda for o padrão da opção anterior
      const current = parseLocaleNumber(elements.cdiPercent.value)
      if (
        previous !== state.investment &&
        (!current || current === CONFIG.DEFAULT_CDI_PERCENT[previous])
      ) {
        elements.cdiPercent.value = String(
          CONFIG.DEFAULT_CDI_PERCENT[state.investment],
        )
      }
    }
    if (button.dataset.first) {
      state.firstInstallment = button.dataset.first
    }

    // Com um resultado na tela, refaz a conta com a nova opção
    if (elements.results.style.display !== 'block') return
    if (this.getValidationError()) this.hideResults()
    else this.performSimulation({ scroll: false })
  },

  // Configurar validação do formulário
  setupFormValidation() {
    // Aplicar máscara monetária nos campos de valor
    ;[elements.productValue, elements.cashValue, elements.anticipateOffer]
      .filter(Boolean)
      .forEach((input) => {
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

    // Campos inteiros: só dígitos, até o máximo de parcelas
    ;[
      elements.installments,
      elements.altInstallments,
      elements.anticipateCount,
      elements.anticipateMonth,
    ]
      .filter(Boolean)
      .forEach((input) => {
        input.addEventListener('input', (e) => {
          let value = parseInt(e.target.value.replace(/\D/g, ''))
          if (isNaN(value)) value = ''
          else if (value > CONFIG.MAX_INSTALLMENTS)
            value = CONFIG.MAX_INSTALLMENTS
          e.target.value = value
        })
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
      this.hideResults()
      return false
    }
    return true
  },

  hideResults() {
    this.enviado = null
    elements.results.style.display = 'none'
    if (elements.resultsEmpty) elements.resultsEmpty.hidden = false
  },

  readOptions() {
    const isento = state.investment === 'isento'
    const noAto = state.firstInstallment === '0'
    const cdiPercent = elements.cdiPercent
      ? parseSignedRate(elements.cdiPercent.value)
      : CONFIG.DEFAULT_CDI_PERCENT[state.investment]

    const countText = elements.anticipateCount?.value ?? ''
    const offerText = elements.anticipateOffer?.value ?? ''
    const anticipation =
      countText === '' && offerText === ''
        ? null
        : {
            count: parseInt(countText),
            month: parseInt(elements.anticipateMonth?.value) || 0,
            offer: Utils.parseCurrencyInput(offerText),
          }

    const percentOf = (input) => parseSignedRate(input?.value, 0)
    const altText = elements.altInstallments?.value ?? ''
    const altCashback = percentOf(elements.altCashback)
    const alternative =
      altText === '' && altCashback === 0
        ? null
        : { installments: parseInt(altText), cashbackPercent: altCashback }

    return {
      isento,
      noAto,
      cdiPercent,
      anticipation,
      cashbackCash: percentOf(elements.cashbackCash),
      cashbackInstallment: percentOf(elements.cashbackInstallment),
      alternative,
    }
  },

  // Mensagem do primeiro problema do formulário, ou null se estiver válido
  getValidationError() {
    const productValue = Utils.getNumericValue(elements.productValue)
    const cashValue = Utils.getNumericValue(elements.cashValue)
    const installments = parseInt(elements.installments.value)

    return validarParcelamento({
      productValue,
      cashValue,
      installments,
      ...this.readOptions(),
    })
  },

  // Realizar simulação
  async performSimulation({ scroll = true } = {}) {
    try {
      // Mostrar loading
      elements.form.classList.add('loading')

      // A aplicação é feita hoje; a mesma data vale para todos os cenários
      const dataAplicacao = new Date()

      // Obter valores do formulário
      const productValue = Utils.getNumericValue(elements.productValue)
      const cashValue = Utils.getNumericValue(elements.cashValue)
      const installments = parseInt(elements.installments.value)
      const options = this.readOptions()

      // CDI atual e taxa da aplicação
      const { rate: cdiRate } = await CdiAPI.getCdiRate()
      const entrada = {
        productValue,
        cashValue,
        installments,
        cdiRate,
        ...options,
        dataAplicacao,
      }
      const simulation = simularParcelamento(entrada)
      this.enviado = entrada
      const { cashResult, installmentResult, comparison, anticipationResult } =
        simulation

      // Exibir resultados
      this.displayResults(cashResult, installmentResult, comparison, {
        ...options,
        cdiRate,
        installments,
        simulation,
        anticipation: anticipationResult,
        anticipationMonth: options.anticipation?.month ?? 0,
        scroll,
      })
      this.displayFocus(this.cenarioDoFocus(entrada))
    } catch (error) {
      Utils.showError('Erro ao realizar simulação. Tente novamente.')
      console.error('Erro na simulação:', error)
    } finally {
      elements.form.classList.remove('loading')
    }
  },

  cenarioDoFocus(entrada) {
    if (!this.focus) return null
    const meses = mesesDoParcelamento(entrada)
    return simularParcelamento({
      ...entrada,
      cdiPorMes: cenarioFocus(this.focus, entrada.dataAplicacao, meses).cdi,
    })
  },

  displayFocus(comFocus) {
    if (!elements.focusRow) return
    elements.focusRow.hidden = !comFocus
    elements.focusNote.hidden = !comFocus
    if (!comFocus) return

    const { ranking, alternativeResult, anticipationResult } = comFocus
    const winners = ranking.isTie
      ? ranking.winners.map((option) => option.id)
      : [ranking.best.id]
    const cells = [
      ['cash', elements.cashFocusCost, comFocus.cashResult],
      [
        'installment',
        elements.installmentFocusCost,
        comFocus.installmentResult,
      ],
      ['alternative', elements.altFocusCost, alternativeResult],
    ]
    for (const [id, el, result] of cells) {
      el.hidden = !result
      if (!result) continue
      el.textContent = Utils.formatCurrency(result.effectiveCost)
      el.classList.toggle('is-loser', !winners.includes(id))
    }

    const semVariantes =
      !alternativeResult && !(comFocus.installmentResult.cashback > 0)
    const nome = (option) =>
      semVariantes && option.id === 'installment' ? 'parcelado' : option.name
    const verdict = ranking.isTie
      ? `há empate no custo hoje entre ${ranking.winners.map(nome).join(' e ')}`
      : `a melhor opção é ${nome(ranking.best)}, com economia de ${Utils.formatCurrency(ranking.savings)} sobre ${nome(ranking.second)}`
    const anticipation = anticipationResult
      ? ` A antecipação ${anticipationResult.worthIt ? 'compensa' : 'não compensa'}.`
      : ''
    const { dataAplicacao } = this.enviado
    const fim = dataAplicacao.getMonth() + mesesDoParcelamento(this.enviado) - 1
    const alemDoFocus =
      dataAplicacao.getFullYear() + Math.floor(fim / 12) >
      this.focus.ultimoAnoSelic
        ? ` Depois de ${this.focus.ultimoAnoSelic}, vale a última expectativa.`
        : ''
    elements.focusText.textContent = `Se o CDI seguir a expectativa do mercado (Boletim Focus de ${this.focus.data}), ${verdict}.${anticipation}${alemDoFocus}`
  },

  // Exibir resultados da simulação
  displayResults(cashResult, installmentResult, comparison, context) {
    const { cdiRate, installments, isento, noAto, cdiPercent } = context
    const money = Utils.formatCurrency
    const setText = (el, text) => {
      if (el) el.textContent = text
    }

    const annual = FinancialCalculator.applicationAnnualRate(
      cdiRate,
      cdiPercent,
    )
    setText(elements.cashPayment, money(cashResult.cashPayment))
    setText(elements.cashTotalCost, money(cashResult.effectiveCost))
    setText(
      elements.installmentValue,
      money(installmentResult.installmentValue),
    )
    setText(elements.installmentCount, pluralize(installments, 'vez', 'vezes'))
    setText(elements.installmentTotal, money(installmentResult.totalCost))
    setText(
      elements.installmentTotalCost,
      money(installmentResult.effectiveCost),
    )
    setText(
      elements.installmentGrossCost,
      money(installmentResult.effectiveCostGross),
    )
    if (elements.grossCostRow) elements.grossCostRow.hidden = isento
    setText(elements.netReturn, money(installmentResult.netReturn))
    setText(
      elements.irPaid,
      isento
        ? 'aplicação isenta'
        : `IR de ${money(installmentResult.incomeTax)}`,
    )
    setText(
      elements.costNote,
      noAto ? '1ª parcela no ato' : '1ª parcela em 30 dias',
    )

    const verdict = this.buildVerdict(comparison, context)
    setText(elements.recommendationTitle, verdict.title)
    setText(elements.recommendationText, verdict.text)
    setText(elements.savingsLabel, verdict.savingsLabel)
    setFitText(elements.savingsValue, money(verdict.savings))
    setText(
      elements.savingsPercent,
      Utils.formatPercent(verdict.savingsPercent),
    )
    setText(
      elements.applicationRate,
      `${formatNumber(cdiPercent, cdiPercent % 1 ? 2 : 0)}% do CDI de ${Utils.formatPercent(cdiRate)} a.a. ${isento ? 'isento de IR' : 'com IR regressivo'}: ${Utils.formatPercent(annual)} a.a.`,
    )
    setText(
      elements.monthlyRate,
      Utils.formatPercent(cashResult.monthlyRate * 100, 4),
    )
    setText(
      elements.investmentPeriod,
      pluralize(noAto ? installments - 1 : installments, 'mês', 'meses'),
    )

    this.displayPlans(context, verdict.winners)
    this.displayAnticipation(context.anticipation, cashResult, context)

    const recommendationCard = document.querySelector('.recommendation-card')
    if (recommendationCard) {
      recommendationCard.classList.toggle(
        'better-cash',
        verdict.winners.includes('cash'),
      )
      recommendationCard.classList.toggle(
        'better-installment',
        !verdict.winners.includes('cash'),
      )
    }

    if (elements.resultsEmpty) elements.resultsEmpty.hidden = true
    elements.results.style.display = 'block'

    if (context.scroll !== false) scrollToResult(elements.results)
  },

  buildVerdict(comparison, { simulation, cashbackCash }) {
    const { alternativeResult, ranking } = simulation
    if (ranking.isTie) {
      return {
        winners: ranking.winners.map((option) => option.id),
        title: 'Empate no custo hoje',
        text: FinancialCalculator.generateRankingText(ranking),
        savingsLabel: 'Diferença entre as melhores opções:',
        savings: 0,
        savingsPercent: 0,
      }
    }
    if (alternativeResult) {
      return {
        winners: [ranking.best.id],
        title: `Melhor opção: ${ranking.best.name}`,
        text: FinancialCalculator.generateRankingText(ranking),
        savingsLabel: `Economia sobre ${ranking.second.name}:`,
        savings: ranking.savings,
        savingsPercent: ranking.savingsPercent,
      }
    }

    const { savings, savingsPercent, recommendation: text } = comparison
    if (comparison.isCashBetter) {
      return {
        winners: ['cash'],
        title: 'Melhor opção: à vista',
        text,
        savingsLabel: 'Economia sobre o custo hoje do parcelado:',
        savings,
        savingsPercent,
      }
    }
    return {
      winners: ['installment'],
      title: 'Melhor opção: parcelado',
      text,
      savingsLabel: `Vantagem do parcelado sobre o ${cashbackCash > 0 ? 'custo' : 'preço'} à vista:`,
      savings,
      savingsPercent,
    }
  },

  displaySharedNotes({ installments, alternative, isento, noAto }) {
    const [shortest, longest] = [installments, alternative.installments]
      .map((n) => (noAto ? n - 1 : n))
      .toSorted((a, b) => a - b)
    const term = pluralize(longest, 'mês', 'meses')
    elements.installmentCount.textContent = ''
    elements.investmentPeriod.textContent =
      shortest === longest ? term : `${shortest} a ${term}`
    if (!isento) elements.irPaid.textContent = 'já sem o IR'
  },

  displayPlans(context, winners) {
    const { simulation } = context
    const { cashResult, installmentResult, alternativeResult: alt } = simulation
    const { cashbackGrowth, cashbackHorizon } = simulation
    const { installments, alternative, isento } = context
    const hasAlt = Boolean(alt)
    const hasCashback = [cashResult, installmentResult, alt].some(
      (result) => result?.cashback > 0,
    )
    const setMoney = (el, value) => {
      if (el) el.textContent = Utils.formatCurrency(value)
    }
    const setHead = (el, title, percent) => {
      if (!el) return
      const note = document.createElement('span')
      note.className = 'ledger__note'
      note.textContent =
        hasAlt || hasCashback ? Utils.describeCashback(percent) : ''
      el.replaceChildren(`${title} `, note)
    }

    elements.resultsTable?.classList.toggle('has-alt', hasAlt)
    if (hasAlt) this.displaySharedNotes(context)
    setHead(elements.cashHead, 'À vista', context.cashbackCash)
    setHead(
      elements.installmentHead,
      hasAlt ? `${installments}x` : 'Parcelado',
      context.cashbackInstallment,
    )
    setHead(
      elements.altHead,
      `${alternative?.installments}x`,
      alternative?.cashbackPercent,
    )
    if (elements.altHead) elements.altHead.hidden = !hasAlt

    const altCells = [
      [elements.altInstallmentValue, alt?.installmentValue],
      [elements.altInstallmentTotal, alt?.totalCost],
      [elements.altNetReturn, alt?.netReturn],
      [elements.altGrossCost, alt?.effectiveCostGross],
      [elements.altTotalCost, alt?.effectiveCost],
      [elements.altCashbackValue, alt?.cashback],
      [elements.altCashbackGrowth, cashbackGrowth.alternative],
    ]
    altCells.forEach(([el, value]) => {
      setMoney(el, value)
      if (el) el.hidden = !hasAlt
    })

    ;[elements.cashbackRow, elements.cashbackGrowthRow]
      .filter(Boolean)
      .forEach((row) => {
        row.hidden = !hasCashback
      })
    setMoney(elements.cashCashback, cashResult.cashback)
    setMoney(elements.installmentCashback, installmentResult.cashback)
    setMoney(elements.cashCashbackGrowth, cashbackGrowth.cash)
    setMoney(elements.installmentCashbackGrowth, cashbackGrowth.installment)
    if (elements.cashbackGrowthNote) {
      const term = pluralize(cashbackHorizon, 'mês', 'meses')
      elements.cashbackGrowthNote.textContent = `vale em ${term}${isento ? '' : ', já sem o IR'}`
    }

    Object.entries({
      cash: elements.cashTotalCost,
      installment: elements.installmentTotalCost,
      alternative: elements.altTotalCost,
    }).forEach(([id, el]) =>
      el?.classList.toggle('is-loser', !winners.includes(id)),
    )
  },

  // Bloco da antecipação: oferta, ponto de equilíbrio, taxas e o plano
  // completo contra o à vista. Some quando não há antecipação.
  displayAnticipation(result, cashResult, { anticipationMonth }) {
    if (!elements.anticipationResult) return
    elements.anticipationResult.hidden = !result
    if (!result) return

    const money = Utils.formatCurrency
    // Sem raiz entre −90% e o teto (desconto absurdo ou oferta acima de
    // tudo), a taxa não tem número que faça sentido
    const hasRate = (r) => Number.isFinite(r)
    const rate = (r) =>
      hasRate(r) ? `${Utils.formatPercent(r * 100)} a.m.` : 'fora da escala'
    const range =
      result.firstNumber === result.lastNumber
        ? `parcela ${result.lastNumber}`
        : `parcelas ${result.firstNumber} a ${result.lastNumber}`
    const when =
      anticipationMonth === 0
        ? 'hoje'
        : `daqui a ${pluralize(anticipationMonth, 'mês', 'meses')}`

    elements.anticipationCaption.textContent = `Antecipação, ${range}`
    elements.anticipationOffer.textContent = money(result.offer)
    elements.anticipationOfferNote.textContent = `pago ${when}`
    elements.anticipationNeeded.textContent = money(result.breakEven)
    elements.anticipationNeededNote.textContent = `vale a pena se o app cobrar menos de ${money(result.breakEven)}`
    elements.anticipationRate.textContent = rate(result.impliedRate)
    elements.anticipationYield.textContent = rate(result.breakEvenRate)
    elements.planCost.textContent = money(result.planCost)

    const planDiff = result.planCost - cashResult.effectiveCost
    elements.planNote.textContent =
      Math.abs(planDiff) < 0.005
        ? 'igual ao à vista'
        : `${money(Math.abs(planDiff))} ${planDiff > 0 ? 'acima' : 'abaixo'} do à vista`

    const rates =
      hasRate(result.impliedRate) && hasRate(result.breakEvenRate)
        ? ` O desconto equivale a ${rate(result.impliedRate)}, ${result.worthIt ? 'mais' : 'menos'} que os ${rate(result.breakEvenRate)} do ponto de equilíbrio.`
        : ` ${AVISO_TAXA_ANTECIPACAO}`

    elements.anticipationVerdict.textContent = result.worthIt
      ? `Antecipar vale a pena: o plano com antecipação custa ${money(result.savings)} a menos hoje do que manter as parcelas. Vale enquanto o app cobrar menos de ${money(result.breakEven)}.${rates}`
      : `Melhor manter as parcelas: antecipar custa ${money(result.savings)} a mais hoje. Só vale a pena se o app cobrar menos de ${money(result.breakEven)}.${rates}`
  },
}

function apresentarAntecipacaoWebMCP(r, avisos) {
  if (!r) return undefined
  const ofertaDisponivel = Number.isFinite(r.impliedRate)
  const equilibrioDisponivel = Number.isFinite(r.breakEvenRate)
  if (!ofertaDisponivel || !equilibrioDisponivel)
    avisos.push(AVISO_TAXA_ANTECIPACAO)
  return {
    primeira_parcela: r.firstNumber,
    ultima_parcela: r.lastNumber,
    oferta: asShown(r.offer),
    ponto_de_equilibrio: asShown(r.breakEven),
    custo_hoje: asShown(r.planCost),
    economia: asShown(r.savings),
    vale_a_pena: r.worthIt,
    ...(ofertaDisponivel && {
      taxa_oferta_mensal_pct: asShown(r.impliedRate * 100),
    }),
    ...(equilibrioDisponivel && {
      taxa_equilibrio_mensal_pct: asShown(r.breakEvenRate * 100),
    }),
  }
}

const OPCAO_WEBMCP = {
  cash: 'a_vista',
  installment: 'parcelado',
  alternative: 'outro_parcelamento',
}

function lerOutroParcelamentoWebMCP(outro) {
  if (!outro) return undefined
  return {
    installments: outro.parcelas,
    cashbackPercent: outro.cashback_pct ?? 0,
  }
}

function melhorDoParWebMCP({ isPairTied, comparison }) {
  if (isPairTied) return 'empate'
  return comparison.isCashBetter ? 'a_vista' : 'parcelado'
}

function apresentarOpcoesWebMCP(simulacao, alternative) {
  const { cashResult, installmentResult, alternativeResult, ranking } =
    simulacao
  return {
    ...(cashResult.cashback > 0 && {
      cashback_a_vista: asShown(cashResult.cashback),
    }),
    ...(installmentResult.cashback > 0 && {
      cashback_parcelado: asShown(installmentResult.cashback),
    }),
    ...(alternativeResult && {
      ranking: {
        melhor: ranking.isTie ? 'empate' : OPCAO_WEBMCP[ranking.best.id],
        ...(!ranking.isTie && {
          segunda_melhor: OPCAO_WEBMCP[ranking.second.id],
        }),
        economia: asShown(ranking.savings),
        economia_pct: asShown(ranking.savingsPercent),
        recomendacao: FinancialCalculator.generateRankingText(ranking),
      },
      outro_parcelamento: {
        parcelas: alternative.installments,
        valor_parcela: asShown(alternativeResult.installmentValue),
        custo_hoje: asShown(alternativeResult.effectiveCost),
        cashback: asShown(alternativeResult.cashback),
        rendimento_liquido: asShown(alternativeResult.netReturn),
        ir: asShown(alternativeResult.incomeTax),
      },
    }),
  }
}

function parcelamentoWebMCPTools() {
  const numero = { type: 'number' }
  const texto = { type: 'string' }
  const reais = { ...numero, minimum: 0.01, maximum: 1e9 }
  const parcelas = {
    type: 'integer',
    minimum: 1,
    maximum: CONFIG.MAX_INSTALLMENTS,
  }
  const cashbackPct = {
    ...numero,
    minimum: 0,
    maximum: CONFIG.MAX_CASHBACK_PERCENT,
    default: 0,
  }

  const opcoes = Object.values(OPCAO_WEBMCP)

  return [
    defineWebMCPTool({
      name: 'calcular_a_vista_ou_parcelado',
      title: 'Comparar pagamento à vista e parcelado',
      description:
        'Compara em reais o preço à vista e o custo hoje do parcelado, com IR regressivo de 2026, cashback instantâneo, um segundo parcelamento e antecipação opcionais. Com outro_parcelamento, leia o vencedor entre as três opções em ranking; melhor e economia comparam só à vista e parcelado. Informe o CDI anual em percentual para evitar a consulta ao Banco Central.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          valor_parcelado: reais,
          valor_a_vista: {
            ...reais,
            description:
              'Preço em reais, menor que o total parcelado. Pode ser igual quando há cashback ou outro parcelamento.',
          },
          parcelas,
          aplicacao: {
            type: 'string',
            enum: ['cdi', 'isento'],
            default: 'cdi',
          },
          primeira_parcela: {
            type: 'string',
            enum: ['no_ato', 'em_30_dias'],
            default: 'em_30_dias',
          },
          rentabilidade_pct_do_cdi: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: CONFIG.MAX_CDI_PERCENT,
            description:
              'Percentual do CDI. Por padrão, 100% com IR ou 90% na aplicação isenta.',
          },
          cdi_anual_pct: {
            ...numero,
            minimum: 0,
            maximum: 100,
            description:
              'CDI em % ao ano. Informe a taxa para evitar a consulta ao Banco Central.',
          },
          cashback_a_vista_pct: {
            ...cashbackPct,
            description: 'Cashback instantâneo sobre o preço à vista.',
          },
          cashback_parcelado_pct: {
            ...cashbackPct,
            description: 'Cashback instantâneo sobre o preço parcelado.',
          },
          outro_parcelamento: toolObjectSchema(
            {
              parcelas,
              cashback_pct: {
                ...cashbackPct,
                description: 'Cashback instantâneo desse parcelamento.',
              },
            },
            ['parcelas'],
          ),
          antecipacao: toolObjectSchema(
            {
              parcelas: {
                ...parcelas,
                description:
                  'Quantidade de parcelas finais a antecipar, até o total do plano.',
              },
              mes: {
                type: 'integer',
                minimum: 0,
                maximum: CONFIG.MAX_INSTALLMENTS - 1,
                default: 0,
                description:
                  'Mês da antecipação, anterior ao vencimento da primeira parcela antecipada. Zero é hoje.',
              },
              oferta: reais,
            },
            ['parcelas', 'oferta'],
          ),
        },
        ['valor_parcelado', 'valor_a_vista', 'parcelas'],
      ),
      outputSchema: toolObjectSchema(
        {
          melhor: { type: 'string', enum: ['a_vista', 'parcelado', 'empate'] },
          recomendacao: texto,
          economia: numero,
          economia_pct: numero,
          custo_a_vista: numero,
          valor_parcela: numero,
          total_parcelado: numero,
          custo_hoje_parcelado: numero,
          custo_hoje_sem_ir: numero,
          rendimento_liquido: numero,
          ir: numero,
          cdi: toolSerieSchema(),
          taxa_anual_pct: numero,
          taxa_mensal_pct: numero,
          meses: { type: 'integer' },
          cashback_a_vista: numero,
          cashback_parcelado: numero,
          ranking: toolObjectSchema(
            {
              melhor: { ...texto, enum: [...opcoes, 'empate'] },
              segunda_melhor: { ...texto, enum: opcoes },
              economia: numero,
              economia_pct: numero,
              recomendacao: texto,
            },
            ['melhor', 'economia', 'economia_pct', 'recomendacao'],
          ),
          outro_parcelamento: toolObjectSchema({
            parcelas,
            valor_parcela: numero,
            custo_hoje: numero,
            cashback: numero,
            rendimento_liquido: numero,
            ir: numero,
          }),
          antecipacao: toolObjectSchema(
            {
              primeira_parcela: parcelas,
              ultima_parcela: parcelas,
              oferta: numero,
              ponto_de_equilibrio: numero,
              custo_hoje: numero,
              economia: numero,
              vale_a_pena: { type: 'boolean' },
              taxa_oferta_mensal_pct: numero,
              taxa_equilibrio_mensal_pct: numero,
            },
            [
              'primeira_parcela',
              'ultima_parcela',
              'oferta',
              'ponto_de_equilibrio',
              'custo_hoje',
              'economia',
              'vale_a_pena',
            ],
          ),
          avisos: { type: 'array', items: texto },
        },
        [
          'melhor',
          'recomendacao',
          'economia',
          'economia_pct',
          'custo_a_vista',
          'valor_parcela',
          'total_parcelado',
          'custo_hoje_parcelado',
          'rendimento_liquido',
          'ir',
          'cdi',
          'taxa_anual_pct',
          'taxa_mensal_pct',
          'meses',
          'avisos',
        ],
      ),
      async execute(input) {
        const { aplicacao = 'cdi', antecipacao } = input
        const dados = {
          productValue: input.valor_parcelado,
          cashValue: input.valor_a_vista,
          installments: input.parcelas,
          isento: aplicacao === 'isento',
          noAto: input.primeira_parcela === 'no_ato',
          cdiPercent:
            input.rentabilidade_pct_do_cdi ??
            CONFIG.DEFAULT_CDI_PERCENT[aplicacao],
          anticipation: antecipacao && {
            count: antecipacao.parcelas,
            month: antecipacao.mes ?? 0,
            offer: antecipacao.oferta,
          },
          cashbackCash: input.cashback_a_vista_pct,
          cashbackInstallment: input.cashback_parcelado_pct,
          alternative: lerOutroParcelamentoWebMCP(input.outro_parcelamento),
          dataAplicacao: new Date(),
        }
        const erro = validarParcelamento(dados)
        if (erro) throw new RangeError(erro)

        const informada = input.cdi_anual_pct
        const cdi = toolSerieUsada(
          informada,
          informada === undefined ? await buscarCDIParcelamento() : undefined,
        )
        const simulacao = simularParcelamento({
          ...dados,
          cdiRate: cdi.valor_pct,
        })
        const {
          cashResult,
          installmentResult,
          comparison,
          ranking,
          anticipationResult,
          annualRate,
        } = simulacao
        const diferencas = [comparison.savingsPercent, ranking.savingsPercent]
        if (diferencas.some((pct) => !Number.isFinite(pct) || pct < 0)) {
          throw new RangeError(
            'A diferença percentual entre os preços está fora do intervalo calculado.',
          )
        }

        const avisos = []
        if (cdi.fonte === 'fallback') avisos.push('CDI: taxa de referência.')
        const plano = apresentarAntecipacaoWebMCP(anticipationResult, avisos)
        return {
          melhor: melhorDoParWebMCP(simulacao),
          recomendacao: comparison.recommendation,
          economia: asShown(comparison.savings),
          economia_pct: asShown(comparison.savingsPercent),
          custo_a_vista: asShown(cashResult.effectiveCost),
          valor_parcela: asShown(installmentResult.installmentValue),
          total_parcelado: asShown(installmentResult.totalCost),
          custo_hoje_parcelado: asShown(installmentResult.effectiveCost),
          ...(!dados.isento && {
            custo_hoje_sem_ir: asShown(installmentResult.effectiveCostGross),
          }),
          rendimento_liquido: asShown(installmentResult.netReturn),
          ir: asShown(installmentResult.incomeTax),
          cdi,
          taxa_anual_pct: asShown(annualRate),
          taxa_mensal_pct: asShown(cashResult.monthlyRate * 100, 4),
          meses: dados.noAto ? dados.installments - 1 : dados.installments,
          ...apresentarOpcoesWebMCP(simulacao, dados.alternative),
          ...(plano && { antecipacao: plano }),
          avisos,
        }
      },
    }),
  ]
}

// Event listeners para quando o DOM estiver carregado
document.addEventListener('DOMContentLoaded', () => {
  if (typeof registerWebMCPTools === 'function') {
    registerWebMCPTools(parcelamentoWebMCPTools())
  }
  SimulationController.init()
})

// Atualizar o CDI periodicamente (a cada 30 minutos)
setInterval(
  () => {
    CdiAPI.updateRateDisplay()
  },
  30 * 60 * 1000,
)

// Exportar para uso global (se necessário)
if (typeof window !== 'undefined') {
  window.SimulacaoFinanceira = {
    FinancialCalculator,
    CdiAPI,
    Utils,
  }
}

// Exportar para testes no Node (CommonJS)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FinancialCalculator,
    CdiAPI,
    Utils,
    SimulationController,
    simularParcelamento,
    validarParcelamento,
    parcelamentoWebMCPTools,
    CONFIG,
    state,
    elements,
  }
}
