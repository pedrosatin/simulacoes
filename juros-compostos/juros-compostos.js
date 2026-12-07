/**
 * Calculadora de Juros Compostos e Investimentos
 * Autor: satinP
 * Data: 2025
 *
 * Reúne quatro ferramentas:
 *   1. Juros compostos (aporte inicial + aportes mensais)
 *   2. Viver de renda (patrimônio necessário para uma renda mensal)
 *   3. Comparador de investimentos (dois cenários lado a lado)
 *   4. Aposentadoria (projeção até a idade de aposentar)
 */

/* =====================================================================
   MOTOR MATEMÁTICO (funções puras, testáveis)
   ===================================================================== */
const MAX_JUROS_MONTHS = 1200

const JurosMath = {
  /**
   * Converte taxa anual (%) para taxa mensal equivalente (decimal).
   * (1 + a/100)^(1/12) - 1
   */
  annualToMonthly(annualPercent) {
    return Math.pow(1 + annualPercent / 100, 1 / 12) - 1
  },

  /**
   * Converte taxa mensal (%) para taxa anual equivalente (%).
   * ((1 + m/100)^12 - 1) * 100
   */
  monthlyToAnnual(monthlyPercent) {
    return (Math.pow(1 + monthlyPercent / 100, 12) - 1) * 100
  },

  /**
   * Montante de um valor único aplicado a juros compostos.
   * M = P * (1 + i)^n
   */
  compoundInterest(principal, monthlyRate, months) {
    return principal * Math.pow(1 + monthlyRate, months)
  },

  /**
   * Valor futuro de aportes mensais constantes (série postecipada).
   * FV = PMT * ((1 + i)^n - 1) / i
   */
  futureValueOfContributions(monthlyContribution, monthlyRate, months) {
    if (months <= 0) return 0
    if (monthlyRate === 0) return monthlyContribution * months
    return (
      monthlyContribution *
      ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate)
    )
  },

  /**
   * Valor futuro total: aporte inicial + aportes mensais.
   */
  futureValue(principal, monthlyContribution, monthlyRate, months) {
    return (
      this.compoundInterest(principal, monthlyRate, months) +
      this.futureValueOfContributions(monthlyContribution, monthlyRate, months)
    )
  },

  /**
   * Patrimônio necessário para retirar uma renda mensal indefinidamente,
   * consumindo apenas os rendimentos (perpetuidade).
   * C = renda / i
   */
  requiredCapitalForIncome(monthlyIncome, monthlyRate) {
    if (monthlyRate <= 0) return Infinity
    return monthlyIncome / monthlyRate
  },

  /**
   * Número de meses para um patrimônio partindo de `principal`, com aportes
   * mensais `contribution` e taxa `monthlyRate`, atingir `target`.
   * Resolve target = P*x + PMT*(x-1)/i, com x = (1+i)^n.
   */
  monthsToReachTarget(principal, monthlyContribution, monthlyRate, target) {
    if (target <= principal) return 0
    if (monthlyRate === 0) {
      if (monthlyContribution <= 0) return Infinity
      return (target - principal) / monthlyContribution
    }
    const i = monthlyRate
    const numerator = target * i + monthlyContribution
    const denominator = principal * i + monthlyContribution
    if (denominator <= 0) return Infinity
    const x = numerator / denominator
    if (x <= 0) return Infinity
    return Math.log(x) / Math.log(1 + i)
  },

  /**
   * Evolução ano a ano do patrimônio. Retorna array de objetos por ano.
   */
  buildYearlyEvolution(principal, monthlyContribution, monthlyRate, months) {
    const clampedMonths = Math.min(Math.max(0, months), MAX_JUROS_MONTHS)
    const totalYears = Math.ceil(clampedMonths / 12)
    const rows = Array.from({ length: totalYears })
    for (let year = 1; year <= totalYears; year++) {
      const monthsElapsed = Math.min(year * 12, clampedMonths)
      const balance = this.futureValue(
        principal,
        monthlyContribution,
        monthlyRate,
        monthsElapsed,
      )
      const invested = principal + monthlyContribution * monthsElapsed
      rows[year - 1] = {
        year,
        months: monthsElapsed,
        invested,
        interest: balance - invested,
        balance,
      }
    }
    return rows
  },
}

function taxaMensal(taxa, periodo) {
  return periodo === 'mensal' ? taxa / 100 : JurosMath.annualToMonthly(taxa)
}

function projetarJurosCompostos(principal, aporte, taxa, months) {
  const montante = JurosMath.futureValue(principal, aporte, taxa, months)
  const investido = principal + aporte * months
  return {
    montante,
    investido,
    juros: montante - investido,
    evolucao: JurosMath.buildYearlyEvolution(principal, aporte, taxa, months),
  }
}

function jurosCompostosWebMCPTools() {
  const numero = { type: 'number' }
  const aporte = { ...numero, minimum: 0 }
  const resultado = toolObjectSchema({
    montante: numero,
    investido: numero,
    juros: numero,
    taxa_mensal_pct: numero,
    evolucao_anual: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_JUROS_MONTHS / 12,
      items: toolObjectSchema({
        ano: { type: 'integer' },
        investido: numero,
        juros: numero,
        saldo: numero,
      }),
    },
  })
  return [
    defineWebMCPTool({
      name: 'calcular_juros_compostos',
      title: 'Calcular juros compostos',
      description:
        'Projeta em reais o montante, os juros e a evolução anual com aportes no fim de cada mês.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          aporte_inicial: { ...aporte, description: 'Valor inicial em reais.' },
          aporte_mensal: { ...aporte, description: 'Aporte mensal em reais.' },
          taxa_pct: {
            ...numero,
            minimum: 0,
            description: 'Taxa em percentual.',
          },
          periodo_taxa: { type: 'string', enum: ['anual', 'mensal'] },
          prazo_meses: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: MAX_JUROS_MONTHS,
          },
        },
        ['taxa_pct', 'periodo_taxa', 'prazo_meses'],
      ),
      outputSchema: {
        type: 'object',
        properties: { ...resultado.properties, aviso: { type: 'string' } },
        additionalProperties: false,
        oneOf: [resultado, toolObjectSchema({ aviso: { type: 'string' } })],
      },
      execute({
        aporte_inicial = 0,
        aporte_mensal = 0,
        taxa_pct,
        periodo_taxa,
        prazo_meses,
      }) {
        const taxa = taxaMensal(taxa_pct, periodo_taxa)
        const { montante, investido, juros, evolucao } = projetarJurosCompostos(
          aporte_inicial,
          aporte_mensal,
          taxa,
          prazo_meses,
        )
        if (
          ![montante, investido, juros, taxa * 100].every(Number.isFinite) ||
          evolucao.some(
            ({ invested, interest, balance }) =>
              ![invested, interest, balance].every(Number.isFinite),
          )
        ) {
          return { aviso: 'A projeção ficou fora da faixa numérica.' }
        }
        return {
          montante: asShown(montante),
          investido: asShown(investido),
          juros: asShown(juros),
          taxa_mensal_pct: asShown(taxa * 100, 3),
          evolucao_anual: evolucao.map(
            ({ year, invested, interest, balance }) => ({
              ano: year,
              investido: asShown(invested),
              juros: asShown(interest),
              saldo: asShown(balance),
            }),
          ),
        }
      },
    }),
  ]
}

/* =====================================================================
   UTILITÁRIOS DE FORMATAÇÃO / PARSING
   ===================================================================== */
// Moeda vem de js/utils.js (window.* no browser, global no Jest via jest.setup.js)
const Format = {
  currency: formatCurrency,
  number: formatNumber,
  /** Converte "R$ 1.234,56", "1.234,56" ou "1234,56" em número. */
  parseNumber: parseLocaleNumber,
  /** Converte meses (possivelmente fracionários) em texto "X anos e Y meses". */
  monthsToText(months) {
    if (!isFinite(months)) return 'nunca (juros insuficientes)'
    const rounded = Math.ceil(months)
    const years = Math.floor(rounded / 12)
    const rest = rounded % 12
    const parts = []
    if (years > 0) parts.push(pluralize(years, 'ano', 'anos'))
    if (rest > 0) parts.push(pluralize(rest, 'mês', 'meses'))
    return parts.length ? parts.join(' e ') : pluralize(0, 'mês', 'meses')
  },
}

/* =====================================================================
   CONTROLADOR DE UI
   ===================================================================== */
class JurosCompostosCalculadora {
  constructor() {
    this.init()
  }

  init() {
    this.setupTabs()
    this.setupMoneyMasks()
    this.setupActions()
  }

  setupTabs() {
    const buttons = document.querySelectorAll('.tab-button')
    const contents = document.querySelectorAll('.tab-content')
    buttons.forEach((button) => {
      button.addEventListener('click', () => {
        const target = button.getAttribute('data-tab')
        buttons.forEach((b) => {
          b.classList.remove('active')
          b.setAttribute('aria-selected', 'false')
        })
        contents.forEach((c) => c.classList.remove('active'))
        button.classList.add('active')
        button.setAttribute('aria-selected', 'true')
        document.getElementById(target).classList.add('active')
      })
    })
  }

  /** Máscara de moeda para campos marcados com data-money. O "R$" fica
   * fora do valor, no afixo do `.input`. */
  setupMoneyMasks() {
    document.querySelectorAll('input[data-money]').forEach((input) => {
      input.addEventListener('input', () =>
        applyMoneyMask(input, { symbol: false }),
      )
    })
  }

  setupActions() {
    this.bind('calcJurosBtn', () => this.calcularJuros())
    this.bind('calcRendaBtn', () => this.calcularViverDeRenda())
    this.bind('calcCompararBtn', () => this.compararInvestimentos())
    this.bind('calcAposentadoriaBtn', () => this.calcularAposentadoria())
  }

  bind(id, handler) {
    const el = document.getElementById(id)
    if (el) el.addEventListener('click', handler)
  }

  val(id) {
    const el = document.getElementById(id)
    return el ? Format.parseNumber(el.value) : 0
  }

  /** Lê taxa de um par input+select e devolve taxa mensal (decimal). */
  monthlyRateFrom(inputId, periodId) {
    const rate = this.val(inputId)
    const period = document.getElementById(periodId)?.value || 'anual'
    return taxaMensal(rate, period)
  }

  /** Lê tempo de um par input+select e devolve total de meses. */
  monthsFrom(inputId, periodId) {
    const time = this.val(inputId)
    const period = document.getElementById(periodId)?.value || 'anos'
    return period === 'meses' ? time : time * 12
  }

  setText(id, text) {
    setFitText(document.getElementById(id), text)
  }

  show(id) {
    const el = document.getElementById(id)
    if (el) {
      el.style.display = 'block'
      // Some com o texto de espera que ocupa o lugar do resultado
      const empty = el.parentElement?.querySelector('.result-empty')
      if (empty) empty.hidden = true
      if (typeof el.scrollIntoView === 'function') {
        // Sem rolagem animada para quem pediu menos movimento
        const reduceMotion = window.matchMedia?.(
          '(prefers-reduced-motion: reduce)',
        ).matches
        el.scrollIntoView({
          behavior: reduceMotion ? 'auto' : 'smooth',
          block: 'nearest',
        })
      }
    }
  }

  /* --------------------------- Aba 1: Juros --------------------------- */
  calcularJuros() {
    const principal = this.val('jurosAporteInicial')
    const monthly = this.val('jurosAporteMensal')
    const rate = this.monthlyRateFrom('jurosTaxa', 'jurosTaxaPeriodo')
    const months = this.monthsFrom('jurosTempo', 'jurosTempoPeriodo')

    if (months <= 0) {
      alert('Informe um período válido.')
      return
    }

    if (months > MAX_JUROS_MONTHS) {
      alert(
        'O período máximo permitido para simulação é de 100 anos (1.200 meses).',
      )
      return
    }

    const { montante, investido, juros, evolucao } = projetarJurosCompostos(
      principal,
      monthly,
      rate,
      months,
    )

    this.setText('jurosMontante', Format.currency(montante))
    this.setText('jurosInvestido', Format.currency(investido))
    this.setText('jurosJuros', Format.currency(juros))
    this.setText('jurosLedgerTotal', Format.currency(montante))
    this.setText(
      'jurosTaxaMensalInfo',
      `Taxa mensal equivalente: ${Format.number(rate * 100, 3)}%`,
    )

    this.renderEvolution(evolucao)
    this.show('jurosResultado')
  }

  renderEvolution(rows) {
    const tbody = document.getElementById('jurosEvolucaoBody')
    if (!tbody) return

    tbody.textContent = ''

    rows.forEach((r) => {
      const tr = document.createElement('tr')

      const tdYear = document.createElement('td')
      tdYear.textContent = `${r.year}º`

      const tdInvested = document.createElement('td')
      tdInvested.textContent = Format.currency(r.invested)

      const tdInterest = document.createElement('td')
      tdInterest.textContent = Format.currency(r.interest)

      const tdBalance = document.createElement('td')
      tdBalance.textContent = Format.currency(r.balance)

      tr.appendChild(tdYear)
      tr.appendChild(tdInvested)
      tr.appendChild(tdInterest)
      tr.appendChild(tdBalance)

      tbody.appendChild(tr)
    })
  }

  /* ----------------------- Aba 2: Viver de renda ---------------------- */
  calcularViverDeRenda() {
    const income = this.val('rendaDesejada')
    const rate = this.monthlyRateFrom('rendaTaxa', 'rendaTaxaPeriodo')

    if (income <= 0) {
      alert('Informe a renda mensal desejada.')
      return
    }

    const capital = JurosMath.requiredCapitalForIncome(income, rate)
    this.setText('rendaPatrimonio', Format.currency(capital))
    this.setText(
      'rendaExplicacao',
      `Com ${Format.number(rate * 100, 3)}% ao mês, esse patrimônio rende ` +
        `${Format.currency(income)} por mês sem consumir o principal.`,
    )
    this.setText('rendaLedgerRenda', Format.currency(income))
    this.setText('rendaLedgerTaxa', `${Format.number(rate * 100, 3)}%`)
    this.setText('rendaLedgerTotal', Format.currency(capital))

    // Tempo para atingir o patrimônio (opcional)
    const principal = this.val('rendaAporteInicial')
    const monthly = this.val('rendaAporteMensal')
    if (monthly > 0 || principal > 0) {
      const months = JurosMath.monthsToReachTarget(
        principal,
        monthly,
        rate,
        capital,
      )
      this.setText(
        'rendaTempo',
        `Aportando ${Format.currency(monthly)}/mês (início ${Format.currency(
          principal,
        )}): ${Format.monthsToText(months)} para chegar lá.`,
      )
    } else {
      this.setText('rendaTempo', '')
    }

    this.show('rendaResultado')
  }

  /* ---------------------- Aba 3: Comparador --------------------------- */
  compararInvestimentos() {
    const principal = this.val('compararAporteInicial')
    const monthly = this.val('compararAporteMensal')
    const months = this.monthsFrom('compararTempo', 'compararTempoPeriodo')

    if (months <= 0) {
      alert('Informe um período válido.')
      return
    }

    if (months > MAX_JUROS_MONTHS) {
      alert(
        'O período máximo permitido para simulação é de 100 anos (1.200 meses).',
      )
      return
    }

    const rateA = this.monthlyRateFrom('compararTaxaA', 'compararTaxaAPeriodo')
    const rateB = this.monthlyRateFrom('compararTaxaB', 'compararTaxaBPeriodo')

    const totalA = JurosMath.futureValue(principal, monthly, rateA, months)
    const totalB = JurosMath.futureValue(principal, monthly, rateB, months)
    const diff = Math.abs(totalA - totalB)
    const winner = totalA === totalB ? null : totalA > totalB ? 'A' : 'B'

    this.setText('compararMontanteA', Format.currency(totalA))
    this.setText('compararMontanteB', Format.currency(totalB))

    const invested = principal + monthly * months
    this.setText('compararInvestidoA', Format.currency(invested))
    this.setText('compararInvestidoB', Format.currency(invested))
    this.setText('compararJurosA', Format.currency(totalA - invested))
    this.setText('compararJurosB', Format.currency(totalB - invested))
    this.setText('compararTotalA', Format.currency(totalA))
    this.setText('compararTotalB', Format.currency(totalB))

    let verdict
    if (!winner) {
      verdict = 'Os dois investimentos rendem o mesmo valor.'
    } else {
      verdict = `Investimento ${winner} rende ${Format.currency(diff)} a mais no período.`
    }
    this.setText('compararVeredito', verdict)

    document
      .getElementById('compararCardA')
      ?.classList.toggle('winner', winner === 'A')
    document
      .getElementById('compararCardB')
      ?.classList.toggle('winner', winner === 'B')

    this.show('compararResultado')
  }

  /* --------------------- Aba 4: Aposentadoria ------------------------- */
  calcularAposentadoria() {
    const idadeAtual = this.val('aposIdadeAtual')
    const idadeAposentar = this.val('aposIdadeAposentar')
    const principal = this.val('aposAporteInicial')
    const monthly = this.val('aposAporteMensal')
    const rate = this.monthlyRateFrom('aposTaxa', 'aposTaxaPeriodo')
    const rendaDesejada = this.val('aposRendaDesejada')

    const anos = idadeAposentar - idadeAtual
    if (anos <= 0) {
      alert('A idade de aposentadoria deve ser maior que a idade atual.')
      return
    }
    if (anos > 100) {
      alert('O período até a aposentadoria não pode exceder 100 anos.')
      return
    }

    const months = anos * 12
    const patrimonio = JurosMath.futureValue(principal, monthly, rate, months)
    const rendaGerada = patrimonio * rate
    const patrimonioNecessario = JurosMath.requiredCapitalForIncome(
      rendaDesejada,
      rate,
    )

    this.setText('aposPatrimonio', Format.currency(patrimonio))
    this.setText('aposRendaGerada', Format.currency(rendaGerada))

    const investido = principal + monthly * months
    this.setText('aposInvestido', Format.currency(investido))
    this.setText('aposJuros', Format.currency(patrimonio - investido))
    this.setText('aposLedgerTotal', Format.currency(patrimonio))
    this.setText(
      'aposResumo',
      `Em ${pluralize(anos, 'ano', 'anos')} você acumula ` +
        `${Format.currency(patrimonio)}, gerando ` +
        `${Format.currency(rendaGerada)}/mês de renda passiva.`,
    )

    if (rendaDesejada > 0) {
      const falta = patrimonioNecessario - patrimonio
      if (falta <= 0) {
        this.setText(
          'aposMeta',
          `Meta atingida. Seu patrimônio supera os ` +
            `${Format.currency(patrimonioNecessario)} necessários para uma ` +
            `renda de ${Format.currency(rendaDesejada)}/mês.`,
        )
      } else {
        const extra = this.aporteExtraParaMeta(
          principal,
          rate,
          months,
          patrimonioNecessario,
        )
        this.setText(
          'aposMeta',
          `Para ter ${Format.currency(rendaDesejada)}/mês você precisa de ` +
            `${Format.currency(patrimonioNecessario)} (faltam ` +
            `${Format.currency(falta)}). Aporte necessário: ` +
            `${Format.currency(extra)}/mês.`,
        )
      }
    } else {
      this.setText('aposMeta', '')
    }

    this.show('aposResultado')
  }

  /** Aporte mensal necessário para atingir `target` no prazo dado. */
  aporteExtraParaMeta(principal, monthlyRate, months, target) {
    const fromPrincipal = JurosMath.compoundInterest(
      principal,
      monthlyRate,
      months,
    )
    const remaining = target - fromPrincipal
    if (remaining <= 0) return 0
    const factor = JurosMath.futureValueOfContributions(1, monthlyRate, months)
    if (factor <= 0) return Infinity
    return remaining / factor
  }
}

// Inicializar quando o DOM estiver carregado
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    new JurosCompostosCalculadora()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(jurosCompostosWebMCPTools())
    }
  })
}

// Exportar para testes (CommonJS)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    JurosMath,
    Format,
    JurosCompostosCalculadora,
    taxaMensal,
    projetarJurosCompostos,
    jurosCompostosWebMCPTools,
  }
}
