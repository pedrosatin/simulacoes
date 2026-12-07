// Calculadora de Férias
// INSS, IRRF, tabelas e dias por faltas vêm de js/folha.js; moeda e máscara,
// de js/utils.js.

// Abono pecuniário: até 1/3 dos dias de férias a que o empregado tem
// direito (CLT, art. 143).
function maxSoldDays(entitledDays) {
  return Math.floor(entitledDays / 3)
}

/**
 * Férias de um período aquisitivo.
 *
 * - Remuneração: salário + média de variáveis (CLT, art. 142, §§ 3º e 5º),
 *   dividida por 30 para o valor do dia.
 * - Férias gozadas + 1/3 constitucional: tributadas em separado de qualquer
 *   outro rendimento do mês, com INSS e IRRF próprios.
 * - Abono pecuniário + 1/3 sobre ele: sem INSS (Lei 8.212, art. 28, § 9º,
 *   "e", 6). No IRRF, só o abono é isento (AD PGFN 6/2006, IN RFB 1.500,
 *   art. 62, IX). O 1/3 sobre o abono, pago durante o contrato, é tributado
 *   (SC Cosit 209/2021) e entra no IRRF das férias.
 * - Adiantamento do 13º: metade da remuneração (Lei 4.749, art. 2º, § 2º),
 *   sem descontos; INSS e IRRF do 13º saem na 2ª parcela.
 */
function calculateVacation(data) {
  const salary = Math.max(0, Number(data.salary) || 0)
  const variables = Math.max(0, Number(data.variables) || 0)
  const dependents = Math.max(0, Math.floor(Number(data.dependents) || 0))
  const absences = Math.max(0, Math.floor(Number(data.absences) || 0))

  const entitledDays = diasDeFeriasPorFaltas(absences)
  const maxSold = maxSoldDays(entitledDays)
  const requestedSold = Math.max(0, Math.floor(Number(data.soldDays) || 0))
  const soldDays = Math.min(requestedSold, maxSold)
  const vacationDays = entitledDays - soldDays

  const remuneration = salary + variables
  const dailyRate = remuneration / 30

  const vacationPay = dailyRate * vacationDays
  const vacationThird = vacationPay / 3
  const taxable = vacationPay + vacationThird

  const allowance = dailyRate * soldDays
  const allowanceThird = allowance / 3

  const advance13 = data.advance13 ? remuneration / 2 : 0

  // INSS: férias + 1/3. IRRF: férias + 1/3 + 1/3 sobre o abono.
  const irrfTaxable = taxable + allowanceThird
  const { inss, irrf } = calculateWithholding(taxable, dependents, {
    irrfIncome: irrfTaxable,
  })

  const totalGross = taxable + allowance + allowanceThird + advance13
  const totalDeductions = inss.value + irrf.value
  const net = totalGross - totalDeductions

  return {
    salary,
    variables,
    remuneration,
    dependents,
    absences,
    entitledDays,
    vacationDays,
    soldDays,
    maxSoldDays: maxSold,
    soldDaysCapped: requestedSold > maxSold,
    vacationPay,
    vacationThird,
    taxable,
    irrfTaxable,
    allowance,
    allowanceThird,
    advance13,
    inss,
    irrf,
    totalGross,
    totalDeductions,
    net,
  }
}

// Mensagem de validação do formulário, ou '' quando os dados servem.
function validateVacationInput(data) {
  if (!(data.salary > 0)) return 'Informe o salário bruto mensal.'
  if (diasDeFeriasPorFaltas(data.absences) === 0) {
    return 'Com mais de 32 faltas injustificadas no período aquisitivo não há direito a férias (CLT, art. 130).'
  }
  return ''
}

// Leitura do resultado para a UI: textos de contexto de cada linha.
function summarizeVacation(result) {
  const share = (value, base) => (base > 0 ? (value / base) * 100 : 0)

  return {
    daysLabel: pluralize(result.vacationDays, 'dia', 'dias'),
    soldLabel: pluralize(result.soldDays, 'dia', 'dias'),
    entitledNote:
      result.absences > 5
        ? `${pluralize(result.entitledDays, 'dia', 'dias')} de direito por ${pluralize(result.absences, 'falta', 'faltas')}`
        : `${pluralize(result.entitledDays, 'dia', 'dias')} de direito`,
    inssEffectiveRate: share(result.inss.value, result.taxable),
    irrfEffectiveRate: share(result.irrf.value, result.irrfTaxable),
    inssNote: describeINSS(result.inss),
    irrfNote: describeIRRF(result.irrf),
  }
}

function vacationWebMCPTools() {
  const money = { type: 'number', description: 'Em reais.' }
  const days = { type: 'integer', minimum: 0 }
  return [
    defineWebMCPTool({
      name: 'calcular_ferias',
      title: 'Calcular férias',
      description:
        'Calcula férias com 1/3 constitucional, abono e adiantamento do 13º, em reais, com as tabelas de INSS e IRRF de 2026.',
      annotations: { readOnlyHint: true },
      inputSchema: payrollToolInputSchema(
        {
          faltas_injustificadas: {
            type: 'integer',
            minimum: 0,
            maximum: 40,
            default: 0,
            description:
              'Faltas no período aquisitivo. Acima de 32, não há direito a férias.',
          },
          dias_vendidos: {
            type: 'integer',
            minimum: 0,
            maximum: maxSoldDays(diasDeFeriasPorFaltas(0)),
            default: 0,
            description:
              'Dias de abono. O cálculo limita a venda a 1/3 dos dias de direito, arredondado para baixo.',
          },
          adiantar_decimo_terceiro: {
            type: 'boolean',
            default: false,
            description: 'Inclui a primeira parcela do 13º nas férias.',
          },
        },
        'Média mensal de horas extras, comissões e adicionais no período aquisitivo, em reais.',
      ),
      outputSchema: payrollToolOutputSchema({
        dias_de_direito: days,
        dias_gozados: days,
        dias_vendidos: days,
        maximo_dias_vendidos: days,
        abono_limitado: {
          type: 'boolean',
          description: 'A venda foi limitada pelo número de dias de direito.',
        },
        valor_ferias: money,
        terco_constitucional: money,
        abono_pecuniario: money,
        terco_abono: money,
        adiantamento_decimo_terceiro: money,
        total_bruto: money,
        total_liquido: money,
      }),
      execute(input) {
        const data = {
          salary: asShown(input.salario_bruto),
          variables: asShown(input.media_variaveis ?? 0),
          dependents: input.dependentes,
          absences: input.faltas_injustificadas,
          soldDays: input.dias_vendidos,
          advance13: input.adiantar_decimo_terceiro,
        }
        const warning = validateVacationInput(data)
        if (warning) return { aviso: warning }

        const result = calculateVacation(data)
        return {
          aviso: '',
          resultado: {
            dias_de_direito: result.entitledDays,
            dias_gozados: result.vacationDays,
            dias_vendidos: result.soldDays,
            maximo_dias_vendidos: result.maxSoldDays,
            abono_limitado: result.soldDaysCapped,
            valor_ferias: asShown(result.vacationPay),
            terco_constitucional: asShown(result.vacationThird),
            abono_pecuniario: asShown(result.allowance),
            terco_abono: asShown(result.allowanceThird),
            adiantamento_decimo_terceiro: asShown(result.advance13),
            total_bruto: asShown(result.totalGross),
            total_liquido: asShown(result.net),
            ...payrollToolTaxes(result, summarizeVacation(result)),
          },
        }
      },
    }),
  ]
}

// Notas de rodapé das tabelas de referência, ajustadas às férias.
const VACATION_TABLE_NOTES = {
  inss: 'Incide sobre férias + 1/3, por faixas, até o teto. O abono pecuniário e o 1/3 sobre ele ficam de fora.',
  irrf: 'Base de cálculo: férias + 1/3, mais o 1/3 sobre o abono se houver, menos o maior valor entre as deduções legais (INSS e dependentes) e o desconto simplificado.',
  reduction:
    'Nas férias, o redutor olha para férias + 1/3 (mais o 1/3 sobre o abono), tributadas em separado do salário do mês.',
  reductionIncome: 'rendimento tributável das férias',
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('vacationForm')
    const resultsSection = document.getElementById('vacationResults')
    const emptyState = document.getElementById('vacationEmpty')
    const errorBox = document.getElementById('vacationError')

    const byId = (id) => document.getElementById(id)
    const setText = (id, text) => {
      const element = byId(id)
      if (element) element.textContent = text
    }
    const showRow = (id, visible) => {
      const row = byId(id)
      if (row) row.hidden = !visible
    }
    const markZero = (id, value) => {
      const row = byId(id)?.closest('tr')
      if (row) row.classList.toggle('is-zero', value === 0)
    }

    ;['salary', 'variables'].forEach((inputId) => {
      const input = byId(inputId)
      input.addEventListener('input', () =>
        applyMoneyMask(input, { symbol: false }),
      )
    })

    if (typeof initSteppers === 'function') initSteppers(document)

    // O máximo de dias vendidos acompanha as faltas: 1/3 dos dias de direito.
    const soldInput = byId('soldDays')
    const absencesInput = byId('absences')
    function syncSoldMax() {
      const max = maxSoldDays(diasDeFeriasPorFaltas(absencesInput.value))
      soldInput.max = String(max)
      if ((parseInt(soldInput.value, 10) || 0) > max) {
        soldInput.value = String(max)
      }
      setText('soldDaysMax', pluralize(max, 'dia', 'dias'))
    }
    absencesInput.addEventListener('input', syncSoldMax)
    absencesInput.addEventListener('change', syncSoldMax)

    function showError(message) {
      errorBox.textContent = message
      errorBox.hidden = !message
      byId('salary').classList.toggle('error', message.includes('salário'))
    }

    function displayResults(result) {
      const summary = summarizeVacation(result)

      setFitText(byId('displayNet'), formatCurrency(result.net))
      setText('displayGross', formatCurrency(result.totalGross))
      setText('displayDeductions', formatCurrency(result.totalDeductions))
      setText('displayDays', summary.daysLabel)

      setText('vacationPayLabel', summary.daysLabel)
      setText('vacationPayNote', summary.entitledNote)
      setText('vacationPayValue', formatCurrency(result.vacationPay))
      setText('vacationThirdValue', formatCurrency(result.vacationThird))

      showRow('allowanceRow', result.soldDays > 0)
      showRow('allowanceThirdRow', result.soldDays > 0)
      setText('allowanceLabel', summary.soldLabel)
      setText('allowanceValue', formatCurrency(result.allowance))
      setText('allowanceThirdValue', formatCurrency(result.allowanceThird))

      showRow('advance13Row', result.advance13 > 0)
      setText('advance13Value', formatCurrency(result.advance13))

      setText('inssDeduction', formatDeduction(result.inss.value))
      setText('inssRate', formatPercent(summary.inssEffectiveRate, 2))
      setText('inssDetail', summary.inssNote)
      markZero('inssDeduction', result.inss.value)

      setText('irrfDeduction', formatDeduction(result.irrf.value))
      setText('irrfRate', formatPercent(summary.irrfEffectiveRate, 2))
      setText('irrfDetail', summary.irrfNote)
      markZero('irrfDeduction', result.irrf.value)

      setText('ledgerNet', formatCurrency(result.net))

      if (emptyState) emptyState.hidden = true
      resultsSection.style.display = 'block'

      const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
      if (singleColumn !== false) {
        const reduce = window.matchMedia?.(
          '(prefers-reduced-motion: reduce)',
        ).matches
        resultsSection.scrollIntoView({
          behavior: reduce ? 'auto' : 'smooth',
          block: 'start',
        })
      }
    }

    form.addEventListener('reset', () => {
      showError('')
      resultsSection.style.display = 'none'
      if (emptyState) emptyState.hidden = false
      // O reset devolve os valores do HTML depois deste evento.
      setTimeout(syncSoldMax, 0)
    })

    form.addEventListener('submit', function (e) {
      e.preventDefault()

      const data = {
        salary: parseLocaleNumber(byId('salary').value),
        variables: parseLocaleNumber(byId('variables').value),
        absences: parseInt(absencesInput.value, 10) || 0,
        soldDays: parseInt(soldInput.value, 10) || 0,
        dependents: parseInt(byId('dependents').value, 10) || 0,
        advance13: byId('advance13').checked,
      }

      const message = validateVacationInput(data)
      showError(message)
      if (message) {
        resultsSection.style.display = 'none'
        if (emptyState) emptyState.hidden = false
        return
      }

      displayResults(calculateVacation(data))
    })

    syncSoldMax()
    renderTaxTables(document, VACATION_TABLE_NOTES)
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(vacationWebMCPTools())
    }
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    maxSoldDays,
    calculateVacation,
    validateVacationInput,
    summarizeVacation,
    vacationWebMCPTools,
    VACATION_TABLE_NOTES,
  }
}
