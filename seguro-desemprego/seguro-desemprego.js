// Calculadora de seguro-desemprego

// As regras vêm de js/seguro-desemprego.js; moeda e máscara, de js/utils.js.
// Os dois são carregados antes deste arquivo.

const SALARIO_MAXIMO = 10000000 // R$ 10 milhões: acima disso é engano

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const SINAL_COM_MENOS = /[-−–—]/

const CAMPOS_DE_SALARIO = ['sdSalario1', 'sdSalario2', 'sdSalario3']
const CAMPOS_DE_JANELA = {
  mesesUltimos18: 'sdMeses18',
  mesesUltimos12: 'sdMeses12',
  mesesUltimos6: 'sdMeses6',
}

const erroNoCampo = (campo, mensagem) => ({ erro: { campo, mensagem } })

/** Salário em reais digitado no campo, ou o erro. */
function lerSalario(texto, campo, nome) {
  if (SINAL_COM_MENOS.test(texto)) {
    return erroNoCampo(campo, `${nome} não pode ser negativo.`)
  }
  const valor = parseLocaleNumber(texto)
  if (!(valor > 0)) {
    return erroNoCampo(campo, `Informe ${nome.toLowerCase()}.`)
  }
  if (valor > SALARIO_MAXIMO) {
    return erroNoCampo(
      campo,
      `Confira ${nome.toLowerCase()}: o valor é alto demais.`,
    )
  }
  return { valor }
}

/** Contagem inteira de meses entre 0 e `maximo`, ou o erro. */
function lerMeses(texto, campo, maximo) {
  const limpo = String(texto ?? '').trim()
  if (limpo === '') {
    return erroNoCampo(
      campo,
      `Informe os meses trabalhados nos últimos ${maximo}.`,
    )
  }
  const valor = Number(limpo)
  if (!Number.isInteger(valor) || valor < 0 || valor > maximo) {
    return erroNoCampo(
      campo,
      `Os meses nos últimos ${maximo} vão de 0 a ${maximo}, sem fração.`,
    )
  }
  return { valor }
}

/** Média dos 3 salários ou a média digitada, ou o erro. */
function lerMedia({ modo, salarios, media }) {
  if (modo === 'media') {
    const lida = lerSalario(media, 'sdMedia', 'A média dos salários')
    return lida.erro ? lida : { valor: mediaDosSalarios([lida.valor]) }
  }
  const nomes = [
    'O último salário',
    'O penúltimo salário',
    'O antepenúltimo salário',
  ]
  const lidos = []
  for (const [i, texto] of salarios.entries()) {
    const lido = lerSalario(texto, CAMPOS_DE_SALARIO[i], nomes[i])
    if (lido.erro) return lido
    lidos.push(lido.valor)
  }
  return { valor: mediaDosSalarios(lidos) }
}

/**
 * Do texto do formulário ao resultado. Devolve `{ erro }`, `{ direito: false,
 * motivo }` ou `{ direito: true, parcelas, valor, total, ... }`. Os meses dos
 * últimos 36 e os salários só são exigidos de quem cumpre o tipo de saída e a
 * carência.
 */
function simularSeguroDesemprego(entrada) {
  const { tipo, solicitacao } = entrada
  const carencia = carenciaDaSolicitacao(solicitacao)
  const base = { tipo, solicitacao }

  // Saída sem direito dispensa os outros campos.
  const peloTipo = temDireito({ ...base, [carencia.campo]: carencia.janela })
  if (!peloTipo.direito) return peloTipo

  const janela = lerMeses(
    entrada[carencia.campo],
    CAMPOS_DE_JANELA[carencia.campo],
    carencia.janela,
  )
  if (janela.erro) return janela

  const direito = temDireito({ ...base, [carencia.campo]: janela.valor })
  if (!direito.direito) return direito

  const meses36 = lerMeses(entrada.mesesUltimos36, 'sdMeses36', 36)
  if (meses36.erro) return meses36
  if (meses36.valor < janela.valor) {
    return erroNoCampo(
      'sdMeses36',
      `Os últimos 36 meses incluem os últimos ${carencia.janela}: informe pelo menos ${janela.valor}.`,
    )
  }

  const media = lerMedia(entrada)
  if (media.erro) return media

  const parcela = valorDaParcela(media.valor)
  const parcelas = numeroDeParcelas({
    solicitacao,
    mesesUltimos36: meses36.valor,
  })
  return {
    direito: true,
    motivo: '',
    parcelas,
    ...parcela,
    total: Math.round(parcela.valor * 100 * parcelas) / 100,
    mesesUltimos36: meses36.valor,
  }
}

/** A conta da faixa por extenso, para a nota do detalhamento. */
function descreverFaixa({ faixa, calculado, pisoAplicado }) {
  const t = TABELA_SEGURO_DESEMPREGO
  const percentual = (fator) => formatPercent(fator * 100, 0)
  const contas = [
    `${percentual(t.fatorFaixa1)} da média`,
    `${formatCurrency(t.fixoFaixa2)} mais ${percentual(t.fatorFaixa2)} do que passa de ${formatCurrency(t.limiteFaixa1)}`,
    `média acima de ${formatCurrency(t.limiteFaixa2)}: teto fixo`,
  ]
  const conta = contas[faixa - 1]
  return pisoAplicado
    ? `${conta} dá ${formatCurrency(calculado)}; vale o salário mínimo`
    : conta
}

/** Linhas da tabela de valor: [faixa de média, conta da parcela]. */
function linhasDasFaixas() {
  const t = TABELA_SEGURO_DESEMPREGO
  return [
    [
      `Até ${formatCurrency(t.limiteFaixa1)}`,
      `${formatPercent(t.fatorFaixa1 * 100, 0)} da média`,
    ],
    [
      `De ${formatCurrency(t.limiteFaixa1 + 0.01)} a ${formatCurrency(t.limiteFaixa2)}`,
      `${formatCurrency(t.fixoFaixa2)} + ${formatPercent(t.fatorFaixa2 * 100, 0)} do que passa de ${formatCurrency(t.limiteFaixa1)}`,
    ],
    [`Acima de ${formatCurrency(t.limiteFaixa2)}`, formatCurrency(t.teto)],
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('sdForm')
    if (!form) return

    const result = byId('sdResults')
    const empty = byId('sdEmpty')
    const errorBox = byId('sdError')
    const solicitacao = byId('sdSolicitacao')
    const modeButtons = Array.from(form.querySelectorAll('[data-modo]'))
    let modo = 'salarios'

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    for (const id of [...CAMPOS_DE_SALARIO, 'sdMedia']) {
      const input = byId(id)
      input.addEventListener('input', () => {
        // Com sinal negativo o texto fica como está, para a validação ver.
        if (SINAL_COM_MENOS.test(input.value)) return
        applyMoneyMask(input, { symbol: false })
      })
    }

    /** Mostra só a janela de carência da solicitação escolhida. */
    function showWindow() {
      const { campo } = carenciaDaSolicitacao(solicitacao.value)
      for (const [chave, id] of Object.entries(CAMPOS_DE_JANELA)) {
        byId(`${id}Field`).hidden = chave !== campo
      }
    }

    function showMode(next) {
      modo = next
      for (const button of modeButtons) {
        button.setAttribute(
          'aria-pressed',
          String(button.dataset.modo === modo),
        )
      }
      byId('sdSalariosFields').hidden = modo !== 'salarios'
      byId('sdMediaField').hidden = modo !== 'media'
    }

    function showError(erro) {
      errorBox.textContent = erro?.mensagem ?? ''
      errorBox.hidden = !erro
      for (const input of form.querySelectorAll('input')) {
        const invalid = input.id === erro?.campo
        input.classList.toggle('error', invalid)
        if (invalid) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
      }
      if (erro) byId(erro.campo).focus()
    }

    function hideResult() {
      result.style.display = 'none'
      empty.hidden = false
    }

    function display(simulacao) {
      const { direito } = simulacao
      byId('sdDetails').hidden = !direito
      byId('sdChecklist').hidden = !direito

      if (direito) {
        const parcelas = pluralize(simulacao.parcelas, 'parcela', 'parcelas')
        setText('sdTitle', `${parcelas} de`)
        setFitText(byId('sdFigure'), formatCurrency(simulacao.valor))
        setText(
          'sdContext',
          `Total de ${formatCurrency(simulacao.total)}, se você continuar sem trabalho e sem impedimento até a última parcela.`,
        )
        setText('sdMediaValor', formatCurrency(simulacao.media))
        setText('sdFaixa', `${simulacao.faixa}ª faixa`)
        setText('sdFaixaNote', descreverFaixa(simulacao))
        setText('sdValor', formatCurrency(simulacao.valor))
        setText('sdQuantidade', String(simulacao.parcelas))
        setText(
          'sdQuantidadeNote',
          `${pluralize(simulacao.mesesUltimos36, 'mês', 'meses')} de vínculo nos últimos 36`,
        )
        setText('sdTotal', formatCurrency(simulacao.total))
      } else {
        setText('sdTitle', 'Seguro-desemprego')
        setFitText(byId('sdFigure'), 'Sem direito')
        setText('sdContext', simulacao.motivo)
      }

      empty.hidden = true
      result.style.display = 'block'

      const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
      if (singleColumn !== false) {
        const reduce = window.matchMedia?.(
          '(prefers-reduced-motion: reduce)',
        ).matches
        result.scrollIntoView({
          behavior: reduce ? 'auto' : 'smooth',
          block: 'start',
        })
      }
    }

    solicitacao.addEventListener('change', () => {
      showError(null)
      hideResult()
      showWindow()
    })

    for (const button of modeButtons) {
      button.addEventListener('click', () => {
        showError(null)
        hideResult()
        showMode(button.dataset.modo)
      })
    }

    // Um resultado na tela não pode sobreviver à troca do tipo de saída.
    byId('sdTipo').addEventListener('change', () => {
      showError(null)
      hideResult()
    })

    form.addEventListener('reset', () => {
      showError(null)
      hideResult()
      showMode('salarios')
      // O select só volta ao valor inicial depois do evento.
      setTimeout(showWindow)
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const value = (id) => byId(id).value
      const simulacao = simularSeguroDesemprego({
        tipo: value('sdTipo'),
        solicitacao: Number(solicitacao.value),
        mesesUltimos18: value('sdMeses18'),
        mesesUltimos12: value('sdMeses12'),
        mesesUltimos6: value('sdMeses6'),
        mesesUltimos36: value('sdMeses36'),
        modo,
        salarios: CAMPOS_DE_SALARIO.map(value),
        media: value('sdMedia'),
      })

      showError(simulacao.erro ?? null)
      if (simulacao.erro) hideResult()
      else display(simulacao)
    })

    byId('sdBrackets').replaceChildren(
      ...linhasDasFaixas().map((cells) => {
        const row = document.createElement('tr')
        for (const text of cells) {
          const cell = document.createElement('td')
          cell.textContent = text
          row.appendChild(cell)
        }
        return row
      }),
    )

    showWindow()
    showMode('salarios')
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    simularSeguroDesemprego,
    descreverFaixa,
    linhasDasFaixas,
  }
}
