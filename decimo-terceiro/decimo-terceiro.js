// Calculadora de 13º salário
// INSS, IRRF e tabelas vêm de js/folha.js; moeda e máscara, de js/utils.js.

// Ano das tabelas de js/folha.js: a data de admissão conta avos neste ano.
const REFERENCE_YEAR = 2026

/**
 * Avos de 13º no ano de referência para quem foi admitido em `admission`
 * ("AAAA-MM-DD"). Cada mês trabalhado vale 1/12, e o mês com 15 dias ou mais
 * de trabalho conta inteiro (Lei 4.090/1962, art. 1º, § 2º). Admissão em
 * ano anterior dá 12; data inválida ou em ano posterior, 0.
 */
function monthsFromAdmission(admission, year = REFERENCE_YEAR) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(admission || ''))
  if (!match) return 0

  const [, y, m, d] = match.map(Number)
  if (m < 1 || m > 12 || d < 1) return 0
  if (y < year) return 12
  if (y > year) return 0

  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate()
  if (d > daysInMonth) return 0
  const workedInFirstMonth = daysInMonth - d + 1
  const fullMonthsAfter = 12 - m

  return fullMonthsAfter + (workedInFirstMonth >= 15 ? 1 : 0)
}

/**
 * 13º salário do ano.
 *
 * - Valor: (salário + média de variáveis) × avos / 12.
 * - 1ª parcela: metade do valor, sem descontos, até 30/11 (Lei 4.749/1965,
 *   art. 2º).
 * - 2ª parcela: até 20/12 (art. 1º). Desconta a 1ª parcela e o INSS e o
 *   IRRF calculados sobre o valor total (Decreto 3.048/1999, art. 214,
 *   § 7º; tributação exclusiva na fonte, sem somar com o salário).
 * - IRRF: deduz INSS e dependentes, ou o desconto simplificado, o que for
 *   maior (Receita, pergunta 332 do P&R IRPF), e aplica o redutor da Lei
 *   15.270/2025 sobre o valor do 13º (art. 3º-A, § 3º, da Lei 9.250/1995).
 */
function calculateThirteenth(data) {
  const salary = Math.max(0, Number(data.salary) || 0)
  const variables = Math.max(0, Number(data.variables) || 0)
  const dependents = Math.max(0, Math.floor(Number(data.dependents) || 0))
  const months = Math.min(12, Math.max(0, Math.floor(Number(data.months) || 0)))

  const remuneration = salary + variables
  const gross = (remuneration * months) / 12
  const firstInstallment = gross / 2

  const { inss, irrf } = calculateWithholding(gross, dependents)

  const totalDeductions = inss.value + irrf.value
  const net = gross - totalDeductions
  const secondInstallment = net - firstInstallment

  return {
    salary,
    variables,
    remuneration,
    dependents,
    months,
    gross,
    firstInstallment,
    secondInstallment,
    inss,
    irrf,
    totalDeductions,
    net,
  }
}

// Mensagem de validação do formulário, ou '' quando os dados servem.
function validateThirteenthInput(data) {
  if (!(data.salary > 0)) return 'Informe o salário bruto mensal.'
  if (!(data.months >= 1 && data.months <= 12)) {
    return 'Os meses trabalhados no ano vão de 1 a 12.'
  }
  return ''
}

// Leitura do resultado para a UI: textos de contexto de cada linha.
function summarizeThirteenth(result) {
  const share = (value) => (result.gross > 0 ? (value / result.gross) * 100 : 0)

  return {
    avosLabel: `${result.months}/12 avos`,
    inssEffectiveRate: share(result.inss.value),
    irrfEffectiveRate: share(result.irrf.value),
    inssNote: describeINSS(result.inss),
    irrfNote: describeIRRF(result.irrf),
  }
}

function thirteenthWebMCPTools() {
  const money = { type: 'number', description: 'Em reais.' }
  return [
    defineWebMCPTool({
      name: 'calcular_decimo_terceiro',
      title: 'Calcular 13º salário',
      description: `Calcula as duas parcelas do 13º salário por avos, em reais, com as tabelas de INSS e IRRF de ${REFERENCE_YEAR}.`,
      annotations: { readOnlyHint: true },
      inputSchema: payrollToolInputSchema(
        {
          meses_trabalhados: {
            type: 'integer',
            minimum: 1,
            maximum: 12,
            description:
              'Avos do 13º. Se omitido, usa a data de admissão informada ou 12 meses.',
          },
          data_admissao: {
            type: 'string',
            format: 'date',
            pattern: `^${REFERENCE_YEAR}-`,
            description: `Data de admissão em ${REFERENCE_YEAR}, em AAAA-MM-DD. Calcula os avos quando os meses não são informados. O mês de admissão conta com pelo menos 15 dias trabalhados.`,
          },
        },
        'Média mensal de horas extras, comissões e adicionais no ano, em reais.',
      ),
      outputSchema: payrollToolOutputSchema({
        avos: { type: 'integer', minimum: 1, maximum: 12 },
        valor_bruto: money,
        primeira_parcela: money,
        segunda_parcela: money,
        total_liquido: money,
      }),
      execute(input) {
        const data = {
          salary: asShown(input.salario_bruto),
          variables: asShown(input.media_variaveis ?? 0),
          dependents: input.dependentes,
          months:
            input.meses_trabalhados ??
            (input.data_admissao
              ? monthsFromAdmission(input.data_admissao)
              : 12),
        }
        const warning = validateThirteenthInput(data)
        if (warning) return { aviso: warning }

        const result = calculateThirteenth(data)
        return {
          aviso: '',
          resultado: {
            avos: result.months,
            valor_bruto: asShown(result.gross),
            primeira_parcela: asShown(result.firstInstallment),
            segunda_parcela: asShown(result.secondInstallment),
            total_liquido: asShown(result.net),
            ...payrollToolTaxes(result, summarizeThirteenth(result)),
          },
        }
      },
    }),
  ]
}

// Notas de rodapé das tabelas de referência, ajustadas ao 13º.
const THIRTEENTH_TABLE_NOTES = {
  inss: 'Incide sobre o valor total do 13º, em separado do salário de dezembro, e sai na 2ª parcela.',
  irrf: 'Base de cálculo: 13º menos o maior valor entre as deduções legais (INSS e dependentes) e o desconto simplificado. Tributação exclusiva na fonte, sem somar com o salário.',
  reduction:
    'No 13º, o redutor olha para o valor do 13º (Lei 9.250/1995, art. 3º-A, § 3º).',
  reductionIncome: 'valor do 13º',
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const form = document.getElementById('thirteenthForm')
    const resultsSection = document.getElementById('thirteenthResults')
    const emptyState = document.getElementById('thirteenthEmpty')
    const errorBox = document.getElementById('thirteenthError')

    const byId = (id) => document.getElementById(id)
    const setText = (id, text) => {
      const element = byId(id)
      if (element) element.textContent = text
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

    // A data de admissão, quando informada, preenche os avos.
    const monthsInput = byId('months')
    const admissionInput = byId('admission')
    admissionInput.addEventListener('change', () => {
      if (!admissionInput.value) return
      monthsInput.value = String(monthsFromAdmission(admissionInput.value))
    })

    function showError(message) {
      errorBox.textContent = message
      errorBox.hidden = !message
      byId('salary').classList.toggle('error', message.includes('salário'))
    }

    function displayResults(result) {
      const summary = summarizeThirteenth(result)

      setFitText(
        byId('displaySecond'),
        formatCurrency(result.secondInstallment),
      )
      setText('displayFirst', formatCurrency(result.firstInstallment))
      setText('displayNet', formatCurrency(result.net))

      setText('grossLabel', summary.avosLabel)
      setText('grossValue', formatCurrency(result.gross))

      setText('inssDeduction', formatDeduction(result.inss.value))
      setText('inssRate', formatPercent(summary.inssEffectiveRate, 2))
      setText('inssDetail', summary.inssNote)
      markZero('inssDeduction', result.inss.value)

      setText('irrfDeduction', formatDeduction(result.irrf.value))
      setText('irrfRate', formatPercent(summary.irrfEffectiveRate, 2))
      setText('irrfDetail', summary.irrfNote)
      markZero('irrfDeduction', result.irrf.value)

      setText('ledgerNet', formatCurrency(result.net))
      setText('ledgerFirst', formatCurrency(result.firstInstallment))
      setText('ledgerSecond', formatCurrency(result.secondInstallment))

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
    })

    form.addEventListener('submit', function (e) {
      e.preventDefault()

      const data = {
        salary: parseLocaleNumber(byId('salary').value),
        variables: parseLocaleNumber(byId('variables').value),
        months: parseInt(monthsInput.value, 10) || 0,
        dependents: parseInt(byId('dependents').value, 10) || 0,
      }

      const message = validateThirteenthInput(data)
      showError(message)
      if (message) {
        resultsSection.style.display = 'none'
        if (emptyState) emptyState.hidden = false
        return
      }

      displayResults(calculateThirteenth(data))
    })

    renderTaxTables(document, THIRTEENTH_TABLE_NOTES)
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(thirteenthWebMCPTools())
    }
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    REFERENCE_YEAR,
    monthsFromAdmission,
    calculateThirteenth,
    validateThirteenthInput,
    summarizeThirteenth,
    thirteenthWebMCPTools,
    THIRTEENTH_TABLE_NOTES,
  }
}
