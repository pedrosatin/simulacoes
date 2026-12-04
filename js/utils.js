// Utilitários compartilhados de moeda e número.
// Fonte única para as 5 calculadoras: exibição, parse e máscara de input.

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

// Cache de formatadores por número de casas decimais: criar um
// Intl.NumberFormat é caro e essas funções rodam a cada tecla digitada.
const numberFormatters = new Map()

function getNumberFormatter(decimals) {
  if (!numberFormatters.has(decimals)) {
    numberFormatters.set(
      decimals,
      new Intl.NumberFormat('pt-BR', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }),
    )
  }
  return numberFormatters.get(decimals)
}

/**
 * Formata um valor como moeda brasileira: 1234.5 -> "R$ 1.234,50".
 * O separador entre o símbolo e o número é o espaço não-quebrável do Intl.
 */
function formatCurrency(value) {
  if (!isFinite(value)) return '—'
  return currencyFormatter.format(value)
}

/** Formata um número com separador de milhar: 1234.5 -> "1.234,50". */
function formatNumber(value, decimals = 2) {
  if (!isFinite(value)) return '—'
  return getNumberFormatter(decimals).format(value)
}

/**
 * Formata um percentual no padrão pt-BR: 13.75 -> "13,75%".
 * Usa o mesmo separador de milhar dos valores em reais.
 */
function formatPercent(value, decimals = 2) {
  if (!isFinite(value)) return '—'
  return `${formatNumber(value, decimals)}%`
}

/**
 * Quantidade com o substantivo no número certo: (1, 'mês', 'meses') ->
 * "1 mês"; (12, 'mês', 'meses') -> "12 meses". A contagem sai com
 * separador de milhar ("1.200 meses").
 *
 * Ramo explícito em vez de Intl.PluralRules: o CLDR de pt-BR classifica o
 * zero como singular ("0 mês"), e o uso corrente no Brasil é "0 meses".
 */
function pluralize(count, singular, plural) {
  const word = Math.abs(count) === 1 ? singular : plural
  return `${formatNumber(count, 0)} ${word}`
}

/**
 * Escreve um valor em destaque e informa ao CSS quantos caracteres ele tem.
 * Com isso a classe `.fit-text` (assets/global.css) reduz a fonte só quando o
 * número não cabe na largura do card, em vez de vazar ou quebrar no meio.
 */
function setFitText(element, text) {
  if (!element) return
  element.textContent = text
  element.style.setProperty('--fit-chars', String(text.length))
}

/**
 * Converte uma string no formato pt-BR em número.
 * Aceita "R$ 1.234,56", "1.234,56" e "1234,56"; o ponto é sempre tratado
 * como separador de milhar e a vírgula como separador decimal.
 * Números passam direto; qualquer coisa não convertível vira 0.
 */
function parseLocaleNumber(value) {
  if (typeof value === 'number') return isFinite(value) ? value : 0
  if (!value) return 0

  // A ordem importa: descartamos ruído (símbolo, espaços) antes de mexer nos
  // separadores, e só a primeira vírgula vira ponto decimal — o parseFloat
  // para na segunda, descartando o resto de uma entrada malformada.
  const cleaned = String(value)
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.')

  const parsed = parseFloat(cleaned)
  return isNaN(parsed) ? 0 : parsed
}

/**
 * Máscara monetária em tempo real: os dígitos digitados são lidos como
 * centavos, então "12345" vira "R$ 123,45". Muta `input.value` e devolve
 * o valor numérico correspondente.
 *
 * Com `{ symbol: false }` o valor sai sem o "R$" ("123,45"), para o campo
 * `.input` que já mostra o prefixo fora do texto (assets/global.css).
 */
function applyMoneyMask(input, { symbol = true } = {}) {
  const digits = input.value.replace(/\D/g, '')

  if (!digits) {
    input.value = ''
    return 0
  }

  const value = parseInt(digits, 10) / 100
  input.value = symbol ? formatCurrency(value) : formatNumber(value, 2)
  return value
}

/**
 * Lê o valor de um `<input type="date">` ("AAAA-MM-DD") como meia-noite no fuso
 * local. `new Date('AAAA-MM-DD')` interpreta a string como UTC, e no Brasil
 * (UTC−3) a data vira o dia anterior às 21h.
 *
 * Entrada fora do formato ou data inexistente ("2023-02-30") devolve uma
 * Invalid Date, nunca uma data "rolada" para o mês seguinte.
 */
function parseISODateLocal(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''))
  if (!match) return new Date(NaN)

  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(2000, 0, 1)
  // setFullYear em vez do construtor, que lê os anos 0–99 como 1900–1999
  date.setFullYear(year, month - 1, day)

  const exists =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  return exists ? date : new Date(NaN)
}

/** Data no formato de `<input type="date">`, pelo calendário local. */
function formatDateISOLocal(date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Dias de calendário de `start` até `end`, ignorando a hora. A conta é feita em
 * UTC sobre ano, mês e dia, então o horário de verão (dias de 23h ou 25h) não
 * interfere.
 */
function diffInCalendarDays(start, end) {
  const toUTC = (date) => {
    const utc = new Date(0)
    utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
    return utc.getTime()
  }
  return Math.round((toUTC(end) - toUTC(start)) / 86400000)
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    formatCurrency,
    formatNumber,
    formatPercent,
    pluralize,
    setFitText,
    parseLocaleNumber,
    applyMoneyMask,
    parseISODateLocal,
    formatDateISOLocal,
    diffInCalendarDays,
  }
}

if (typeof window !== 'undefined') {
  window.formatCurrency = formatCurrency
  window.formatNumber = formatNumber
  window.formatPercent = formatPercent
  window.pluralize = pluralize
  window.setFitText = setFitText
  window.parseLocaleNumber = parseLocaleNumber
  window.applyMoneyMask = applyMoneyMask
  window.parseISODateLocal = parseISODateLocal
  window.formatDateISOLocal = formatDateISOLocal
  window.diffInCalendarDays = diffInCalendarDays
}
