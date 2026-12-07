// Calculadora de Regra de Três e Porcentagens (depende de js/utils.js).

const ELEMENT_IDS = [
  'valorA',
  'valorB',
  'valorC',
  'valorX',
  'resultadoX',
  'explicacaoX',
  'percentual1',
  'valor1',
  'resultado1',
  'valorBase',
  'percentualMudanca',
  'valorOriginal',
  'tipoMudanca',
  'valorMudanca',
  'valorFinal',
  'valorParte',
  'valorTotal',
  'resultadoPorcentagem',
  'explicacaoCalculo',
]

const setTextIfPresent = (el, text) => {
  if (el) el.textContent = text
}

const AVISO_REGRA_DE_TRES_ZERO = 'A precisa ser diferente de zero.'

function calcularRegraDeTresSimples(a, b, c) {
  if (!a) return { aviso: AVISO_REGRA_DE_TRES_ZERO }
  return { x: (b * c) / a }
}

function calcularRegraDeTresComposta(valorBase, grandezas) {
  return grandezas.reduce((resultado, { base, alvo, relacao }) => {
    const fator = relacao === 'direta' ? alvo / base : base / alvo
    return resultado * fator
  }, valorBase)
}

function formatarProporcao(a, b, c) {
  return `(${formatNumber(b, 2)} × ${formatNumber(c, 2)}) ÷ ${formatNumber(a, 2)}`
}

function regraDeTresWebMCPTools() {
  const valor = { type: 'number', minimum: 0 }
  const divisor = { type: 'number', exclusiveMinimum: 0 }
  const aviso = { type: 'string' }
  const x = { type: 'number' }
  const explicacao = { type: 'string' }
  const resultadoForaDaFaixa = { aviso: 'Resultado fora da faixa numérica.' }
  return [
    defineWebMCPTool({
      name: 'calcular_regra_de_tres_simples',
      title: 'Calcular regra de três simples',
      description:
        'Resolve A está para B assim como C está para X. X tem a mesma unidade de B.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema({ a: valor, b: valor, c: valor }),
      outputSchema: {
        type: 'object',
        properties: { x, explicacao, aviso },
        additionalProperties: false,
        oneOf: [
          toolObjectSchema({ x, explicacao }),
          toolObjectSchema({ aviso }),
        ],
      },
      execute({ a, b, c }) {
        const resultado = calcularRegraDeTresSimples(a, b, c)
        if (resultado.aviso) return resultado
        if (!Number.isFinite(resultado.x)) return resultadoForaDaFaixa
        return {
          x: asShown(resultado.x),
          explicacao: formatarProporcao(a, b, c),
        }
      },
    }),
    defineWebMCPTool({
      name: 'calcular_regra_de_tres_composta',
      title: 'Calcular regra de três composta',
      description:
        'Projeta um valor conhecido com pelo menos duas grandezas diretas ou inversas. X tem a unidade do valor conhecido.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema({
        valor_base: {
          ...valor,
          description: 'Valor conhecido no cenário base.',
        },
        grandezas: {
          type: 'array',
          minItems: 2,
          items: {
            ...toolObjectSchema({
              base: { ...valor, description: 'Medida no cenário base.' },
              alvo: {
                ...valor,
                description: 'Medida no cenário que se quer calcular.',
              },
              relacao: { type: 'string', enum: ['direta', 'inversa'] },
            }),
            oneOf: [
              toolObjectSchema({
                base: divisor,
                alvo: valor,
                relacao: { type: 'string', enum: ['direta'] },
              }),
              toolObjectSchema({
                base: valor,
                alvo: divisor,
                relacao: { type: 'string', enum: ['inversa'] },
              }),
            ],
          },
        },
      }),
      outputSchema: {
        type: 'object',
        properties: { x, aviso },
        additionalProperties: false,
        oneOf: [toolObjectSchema({ x }), toolObjectSchema({ aviso })],
      },
      execute({ valor_base, grandezas }) {
        const resultado = calcularRegraDeTresComposta(valor_base, grandezas)
        return Number.isFinite(resultado)
          ? { x: asShown(resultado) }
          : resultadoForaDaFaixa
      },
    }),
  ]
}

class RegraDeTresCalculadora {
  constructor() {
    this.init()
  }

  init() {
    this.cacheElements()
    this.setupEventListeners()
    this.setupTabs()
    this.setupInputMasks()
  }

  cacheElements() {
    this.elements = Object.fromEntries(
      ELEMENT_IDS.map((id) => [id, document.getElementById(id)]),
    )
  }

  setupEventListeners() {
    const bindings = [
      [['valorA', 'valorB', 'valorC'], () => this.calcularRegraDeTres()],
      [['percentual1', 'valor1'], () => this.calcularPorcentagem1()],
      [
        ['valorBase', 'percentualMudanca'],
        () => this.calcularAumentoDesconto(),
      ],
      [['valorParte', 'valorTotal'], () => this.calcularProporcaoPorcentual()],
    ]
    for (const [ids, handler] of bindings) {
      for (const id of ids) {
        document.getElementById(id)?.addEventListener('input', handler)
      }
    }
    document.querySelectorAll('.toggle-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => this.toggleAumentoDesconto(e))
    })
  }

  setupTabs() {
    const tabButtons = document.querySelectorAll('.tab-button')
    const tabContents = document.querySelectorAll('.tab-content')
    tabButtons.forEach((button) => {
      button.addEventListener('click', () => {
        tabButtons.forEach((btn) => {
          btn.classList.remove('active')
          btn.setAttribute('aria-selected', 'false')
        })
        tabContents.forEach((content) => content.classList.remove('active'))
        button.classList.add('active')
        button.setAttribute('aria-selected', 'true')
        document
          .getElementById(button.getAttribute('data-tab'))
          .classList.add('active')
      })
    })
  }

  setupInputMasks() {
    document.querySelectorAll('.input-number').forEach((input) => {
      input.addEventListener('input', (e) => this.formatarNumero(e))
      input.addEventListener('blur', (e) => this.validarNumero(e))
    })
  }

  formatarNumero(event) {
    const input = event.target
    const [inteiro, decimais, ...extras] = input.value
      .replace(/[^0-9,]/g, '')
      .split(',')
    if (decimais === undefined) input.value = inteiro
    else if (extras.length)
      input.value = `${inteiro},${decimais}${extras.join('')}`
    else input.value = `${inteiro},${decimais.slice(0, 2)}`
  }

  validarNumero(event) {
    const input = event.target
    const invalid = Boolean(input.value) && !this.isValidNumber(input.value)
    input.classList.toggle('error', invalid)
    if (invalid) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
  }

  isValidNumber(value) {
    return !value || /^\d+(,\d{1,2})?$/.test(value)
  }

  parseNumber(value) {
    return parseLocaleNumber(value)
  }

  formatNumber(value, decimals = 2) {
    return formatNumber(value, decimals)
  }

  calcularRegraDeTres() {
    const valorA = this.parseNumber(this.elements.valorA?.value)
    const valorB = this.parseNumber(this.elements.valorB?.value)
    const valorC = this.parseNumber(this.elements.valorC?.value)

    const resultadoInput = this.elements.valorX

    const { x, aviso } = calcularRegraDeTresSimples(valorA, valorB, valorC)
    if (aviso) {
      resultadoInput.value = ''
      // Com A preenchido como zero, explica por que não há resultado
      const aZerado = Boolean(this.elements.valorA?.value)
      this.mostrarResultadoX('—', aZerado ? aviso : 'Preencha A, B e C.')
      return
    }

    // Exibir resultado formatado
    const formatado = this.formatNumber(x)
    resultadoInput.value = formatado
    this.mostrarResultadoX(formatado, formatarProporcao(valorA, valorB, valorC))
  }

  mostrarResultadoX(valor, explicacao) {
    setFitText(this.elements.resultadoX, valor)
    setTextIfPresent(this.elements.explicacaoX, explicacao)
  }

  calcularPorcentagem1() {
    const percentual = parseLocaleNumber(this.elements.percentual1?.value)
    const valor = parseLocaleNumber(this.elements.valor1?.value)
    setFitText(
      this.elements.resultado1,
      formatNumber((percentual / 100) * valor, 2),
    )
  }

  calcularAumentoDesconto() {
    const base = parseLocaleNumber(this.elements.valorBase?.value)
    const percentual = parseLocaleNumber(this.elements.percentualMudanca?.value)
    const btnAtivo = document.querySelector('.toggle-btn.active')
    const isAumento = btnAtivo ? btnAtivo.dataset.type === 'aumento' : true
    const mudanca = (percentual / 100) * base
    const final = isAumento ? base + mudanca : base - mudanca

    setTextIfPresent(this.elements.valorOriginal, formatNumber(base, 2))
    setTextIfPresent(
      this.elements.tipoMudanca,
      isAumento ? 'Aumento' : 'Desconto',
    )
    setTextIfPresent(
      this.elements.valorMudanca,
      `${isAumento ? '+' : '−'} ${formatNumber(mudanca, 2)}`,
    )
    setFitText(this.elements.valorFinal, formatNumber(final, 2))
  }

  toggleAumentoDesconto(event) {
    const clickedBtn = event.target.closest?.('.toggle-btn') || event.target
    document.querySelectorAll('.toggle-btn').forEach((btn) => {
      const active = btn === clickedBtn
      btn.classList.toggle('active', active)
      btn.setAttribute('aria-pressed', String(active))
    })
    this.calcularAumentoDesconto()
  }

  calcularProporcaoPorcentual() {
    const parte = parseLocaleNumber(this.elements.valorParte?.value)
    const total = parseLocaleNumber(this.elements.valorTotal?.value)
    if (total === 0) {
      setFitText(this.elements.resultadoPorcentagem, '0%')
      setTextIfPresent(this.elements.explicacaoCalculo, 'Informe o valor total')
      return
    }
    const pct = (parte / total) * 100
    setFitText(this.elements.resultadoPorcentagem, `${formatNumber(pct, 1)}%`)
    setTextIfPresent(
      this.elements.explicacaoCalculo,
      `${formatNumber(parte, 2)} representa ${formatNumber(pct, 1)}% de ${formatNumber(total, 2)}`,
    )
  }
}

// Inicializar quando o DOM estiver carregado
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    void new RegraDeTresCalculadora()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(regraDeTresWebMCPTools())
    }
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = RegraDeTresCalculadora
  module.exports.calcularRegraDeTresSimples = calcularRegraDeTresSimples
  module.exports.calcularRegraDeTresComposta = calcularRegraDeTresComposta
  module.exports.regraDeTresWebMCPTools = regraDeTresWebMCPTools
}
