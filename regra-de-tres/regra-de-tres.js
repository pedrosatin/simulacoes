/**
 * Calculadora de Regra de Três e Porcentagens
 * Autor: satinP
 * Data: 2025
 */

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

  /**
   * Cache elements to avoid repeated DOM queries
   */
  cacheElements() {
    this.elements = {
      valorA: document.getElementById('valorA'),
      valorB: document.getElementById('valorB'),
      valorC: document.getElementById('valorC'),
      valorX: document.getElementById('valorX'),
      resultadoX: document.getElementById('resultadoX'),
      explicacaoX: document.getElementById('explicacaoX'),
      percentual1: document.getElementById('percentual1'),
      valor1: document.getElementById('valor1'),
      resultado1: document.getElementById('resultado1'),
      valorBase: document.getElementById('valorBase'),
      percentualMudanca: document.getElementById('percentualMudanca'),
      valorOriginal: document.getElementById('valorOriginal'),
      tipoMudanca: document.getElementById('tipoMudanca'),
      valorMudanca: document.getElementById('valorMudanca'),
      valorFinal: document.getElementById('valorFinal'),
      valorParte: document.getElementById('valorParte'),
      valorTotal: document.getElementById('valorTotal'),
      resultadoPorcentagem: document.getElementById('resultadoPorcentagem'),
      explicacaoCalculo: document.getElementById('explicacaoCalculo'),
    }
  }

  /**
   * Configurar listeners para todos os eventos
   */
  setupEventListeners() {
    // Regra de três
    const inputsRegraTres = ['valorA', 'valorB', 'valorC']
    inputsRegraTres.forEach((id) => {
      const input = document.getElementById(id)
      if (input) {
        input.addEventListener('input', () => this.calcularRegraDeTres())
      }
    })

    // Porcentagem - Quanto é X% de um valor
    ;['percentual1', 'valor1'].forEach((id) => {
      const input = document.getElementById(id)
      if (input) {
        input.addEventListener('input', () => this.calcularPorcentagem1())
      }
    })

    // Porcentagem - Aumento/Desconto
    ;['valorBase', 'percentualMudanca'].forEach((id) => {
      const input = document.getElementById(id)
      if (input) {
        input.addEventListener('input', () => this.calcularAumentoDesconto())
      }
    })

    // Toggle aumento/desconto
    const toggleButtons = document.querySelectorAll('.toggle-btn')
    toggleButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => this.toggleAumentoDesconto(e))
    })

    // Que % é de
    ;['valorParte', 'valorTotal'].forEach((id) => {
      const input = document.getElementById(id)
      if (input) {
        input.addEventListener('input', () =>
          this.calcularProporcaoPorcentual(),
        )
      }
    })
  }

  /**
   * Configurar sistema de abas
   */
  setupTabs() {
    const tabButtons = document.querySelectorAll('.tab-button')
    const tabContents = document.querySelectorAll('.tab-content')

    tabButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const targetTab = button.getAttribute('data-tab')

        // Remover classe active de todos os botões e conteúdos
        tabButtons.forEach((btn) => {
          btn.classList.remove('active')
          btn.setAttribute('aria-selected', 'false')
        })
        tabContents.forEach((content) => content.classList.remove('active'))

        // Adicionar classe active ao botão clicado e conteúdo correspondente
        button.classList.add('active')
        button.setAttribute('aria-selected', 'true')
        document.getElementById(targetTab).classList.add('active')
      })
    })
  }

  /**
   * Configurar máscaras de input
   */
  setupInputMasks() {
    const inputsNumber = document.querySelectorAll('.input-number')
    inputsNumber.forEach((input) => {
      input.addEventListener('input', (e) => this.formatarNumero(e))
      input.addEventListener('blur', (e) => this.validarNumero(e))
    })
  }

  /**
   * Formatar número conforme digitação
   */
  formatarNumero(event) {
    const input = event.target
    let value = input.value

    // Remover caracteres não numéricos exceto vírgula
    value = value.replace(/[^0-9,]/g, '')

    // Permitir apenas uma vírgula
    const partes = value.split(',')
    if (partes.length > 2) {
      value = partes[0] + ',' + partes.slice(1).join('')
    }

    // Limitar casas decimais a 2
    if (partes.length === 2 && partes[1].length > 2) {
      value = partes[0] + ',' + partes[1].substring(0, 2)
    }

    input.value = value
  }

  /**
   * Validar número ao sair do campo
   */
  validarNumero(event) {
    const input = event.target
    const value = input.value

    // A cor do erro vem de .error em assets/global.css
    const invalid = Boolean(value) && !this.isValidNumber(value)
    input.classList.toggle('error', invalid)
    if (invalid) {
      input.setAttribute('aria-invalid', 'true')
    } else {
      input.removeAttribute('aria-invalid')
    }
  }

  /**
   * Verificar se é um número válido
   */
  isValidNumber(value) {
    if (!value) return true
    const numberRegex = /^\d+(,\d{1,2})?$/
    return numberRegex.test(value)
  }

  /**
   * Converter string para número (js/utils.js)
   */
  parseNumber(value) {
    return parseLocaleNumber(value)
  }

  /**
   * Formatar número para exibição simples (js/utils.js)
   */
  formatNumber(value, decimals = 2) {
    return formatNumber(value, decimals)
  }

  /**
   * Calcular regra de três simples
   * A está para B assim como C está para X
   * A/B = C/X → X = (B * C) / A
   */
  calcularRegraDeTres() {
    const valorA = this.parseNumber(this.elements.valorA?.value)
    const valorB = this.parseNumber(this.elements.valorB?.value)
    const valorC = this.parseNumber(this.elements.valorC?.value)

    const resultadoInput = this.elements.valorX

    if (valorA === 0 || !valorA) {
      resultadoInput.value = ''
      // Com A preenchido como zero, explica por que não há resultado
      const aZerado = Boolean(this.elements.valorA?.value)
      this.mostrarResultadoX(
        '—',
        aZerado ? 'A precisa ser diferente de zero.' : 'Preencha A, B e C.',
      )
      return
    }

    // Fórmula: X = (B * C) / A
    const resultado = (valorB * valorC) / valorA

    // Exibir resultado formatado
    const formatado = this.formatNumber(resultado)
    resultadoInput.value = formatado
    this.mostrarResultadoX(
      formatado,
      `(${this.formatNumber(valorB)} × ${this.formatNumber(valorC)}) ÷ ${this.formatNumber(valorA)}`,
    )
  }

  /** Escreve X na manchete do resultado e a conta logo abaixo. */
  mostrarResultadoX(valor, explicacao) {
    setFitText(this.elements.resultadoX, valor)
    if (this.elements.explicacaoX) {
      this.elements.explicacaoX.textContent = explicacao
    }
  }

  /**
   * Calcular quanto é X% de um valor
   */
  calcularPorcentagem1() {
    const percentual = this.parseNumber(this.elements.percentual1?.value)
    const valor = this.parseNumber(this.elements.valor1?.value)

    const resultado = (percentual / 100) * valor

    if (this.elements.resultado1) {
      setFitText(this.elements.resultado1, this.formatNumber(resultado, 2))
    }
  }

  /**
   * Calcular aumento ou desconto percentual
   */
  calcularAumentoDesconto() {
    const valorBase = this.parseNumber(this.elements.valorBase?.value)
    const percentual = this.parseNumber(this.elements.percentualMudanca?.value)

    const btnAtivo = document.querySelector('.toggle-btn.active')
    const isAumento = btnAtivo ? btnAtivo.dataset.type === 'aumento' : true

    const valorMudanca = (percentual / 100) * valorBase
    const valorFinal = isAumento
      ? valorBase + valorMudanca
      : valorBase - valorMudanca

    // Atualizar elementos
    if (this.elements.valorOriginal) {
      this.elements.valorOriginal.textContent = this.formatNumber(valorBase, 2)
    }
    if (this.elements.tipoMudanca) {
      this.elements.tipoMudanca.textContent = isAumento ? 'Aumento' : 'Desconto'
    }
    if (this.elements.valorMudanca) {
      // O desconto se marca pelo sinal, não pela cor
      const sinal = isAumento ? '+' : '−'
      this.elements.valorMudanca.textContent = `${sinal} ${this.formatNumber(
        valorMudanca,
        2,
      )}`
    }
    if (this.elements.valorFinal) {
      setFitText(this.elements.valorFinal, this.formatNumber(valorFinal, 2))
    }
  }

  /**
   * Toggle entre aumento e desconto
   */
  toggleAumentoDesconto(event) {
    const clickedBtn = event.target.closest?.('.toggle-btn') || event.target
    const allBtns = document.querySelectorAll('.toggle-btn')

    allBtns.forEach((btn) => {
      btn.classList.remove('active')
      btn.setAttribute('aria-pressed', 'false')
    })
    clickedBtn.classList.add('active')
    clickedBtn.setAttribute('aria-pressed', 'true')

    // Recalcular
    this.calcularAumentoDesconto()
  }

  /**
   * Calcular que porcentagem um valor representa de outro
   */
  calcularProporcaoPorcentual() {
    const valorParte = this.parseNumber(this.elements.valorParte?.value)
    const valorTotal = this.parseNumber(this.elements.valorTotal?.value)

    if (valorTotal === 0) {
      if (this.elements.resultadoPorcentagem) {
        setFitText(this.elements.resultadoPorcentagem, '0%')
      }
      if (this.elements.explicacaoCalculo) {
        this.elements.explicacaoCalculo.textContent = 'Informe o valor total'
      }
      return
    }

    const porcentagem = (valorParte / valorTotal) * 100

    // Atualizar resultado
    if (this.elements.resultadoPorcentagem) {
      setFitText(
        this.elements.resultadoPorcentagem,
        this.formatNumber(porcentagem, 1) + '%',
      )
    }

    // Atualizar explicação
    if (this.elements.explicacaoCalculo) {
      this.elements.explicacaoCalculo.textContent = `${this.formatNumber(
        valorParte,
        2,
      )} representa ${this.formatNumber(porcentagem, 1)}% de ${this.formatNumber(valorTotal, 2)}`
    }
  }
}

// Inicializar quando o DOM estiver carregado
document.addEventListener('DOMContentLoaded', () => {
  new RegraDeTresCalculadora()
})

// Exportar para uso em outros scripts se necessário
if (typeof module !== 'undefined' && module.exports) {
  module.exports = RegraDeTresCalculadora
}
