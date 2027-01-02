const SLOTS = [
  { id: 'a', key: 'A', defaultName: 'Loja A' },
  { id: 'b', key: 'B', defaultName: 'Loja B' },
  { id: 'c', key: 'C', defaultName: 'Loja C' },
]

const buscarCDIComparacao = compartilharConsulta(() =>
  fetchSerieBCB(SERIES_BCB.CDI, { fallback: CDI_REFERENCIA_PARCELAMENTOS }),
)

function validarComparacao({ ofertas, percentualCDI }) {
  if (!Array.isArray(ofertas) || ofertas.length < OFERTAS_MINIMAS) {
    return {
      campo: 'offerAPrice',
      mensagem: 'Informe pelo menos duas ofertas para comparar.',
    }
  }
  if (ofertas.length > OFERTAS_MAXIMAS) {
    return {
      campo: 'offerCPrice',
      mensagem: `Compare no máximo ${OFERTAS_MAXIMAS} ofertas por vez.`,
    }
  }

  for (let i = 0; i < ofertas.length; i++) {
    const oferta = ofertas[i]
    const slot = SLOTS[i]
    const rotulo = oferta.nome || slot.defaultName
    const erro = primeiraFalha([
      [
        !(Number.isFinite(oferta.preco) && oferta.preco > 0) ||
          oferta.preco > VALOR_MAXIMO_OFERTA,
        `offer${slot.key}Price`,
        `Informe um preço válido para ${rotulo}.`,
      ],
      [
        !(
          Number.isInteger(oferta.parcelas) &&
          oferta.parcelas >= 1 &&
          oferta.parcelas <= PARCELAS_MAXIMAS_COMPARAR
        ),
        `offer${slot.key}Installments`,
        `Informe de 1 a ${PARCELAS_MAXIMAS_COMPARAR} parcelas para ${rotulo}.`,
      ],
      [
        !(Number.isFinite(oferta.cashbackPct) && oferta.cashbackPct >= 0) ||
          oferta.cashbackPct > CASHBACK_MAXIMO,
        `offer${slot.key}Cashback`,
        `Informe o cashback de ${rotulo} entre 0% e ${CASHBACK_MAXIMO}%.`,
      ],
    ])
    if (erro) return erro
  }

  return primeiraFalha([
    [
      !(Number.isFinite(percentualCDI) && percentualCDI > 0) ||
        percentualCDI > PERCENTUAL_CDI_MAXIMO,
      'cdiPercent',
      `Informe a rentabilidade da aplicação entre 1% e ${PERCENTUAL_CDI_MAXIMO}% do CDI.`,
    ],
  ])
}

function textoVeredito(r) {
  if (r.empate) {
    const nomes = new Intl.ListFormat('pt-BR').format(
      r.vencedoras.map((o) => o.nome),
    )
    return `${nomes} empatam no custo hoje (${formatCurrency(r.melhor.custoHoje)}).`
  }
  const economia = formatCurrency(r.economia)
  if (r.economiaPct <= 2) {
    return `${r.melhor.nome} custa ${economia} a menos hoje que ${r.segunda.nome}, uma diferença pequena.`
  }
  return `${r.melhor.nome} custa ${economia} a menos hoje que ${r.segunda.nome}.`
}

function textoEmpateOferta(oferta, melhor, taxaMensal) {
  const empates = oferta.empatesRendimento
  if (!empates.length) {
    return `${melhor.nome} sai mais barata que ${oferta.nome} com qualquer rendimento positivo.`
  }
  const taxa = ({ mensal, anual }) =>
    `${formatPercent(mensal * 100, 2)} a.m. (${formatPercent(anual * 100, 2)} a.a.)`
  if (empates.length === 1) {
    const direcao = empates[0].mensal < taxaMensal ? 'cair para' : 'chegar a'
    return `${oferta.nome} empata com ${melhor.nome} se o rendimento (sem IR) ${direcao} ${taxa(empates[0])}.`
  }
  const lista = new Intl.ListFormat('pt-BR', { type: 'disjunction' }).format(
    empates.map(taxa),
  )
  return `${oferta.nome} empata com ${melhor.nome} se o rendimento (sem IR) for ${lista}; a ordem entre as duas se inverte a cada um desses pontos.`
}

function frasesEmpate(r) {
  if (r.empate && r.vencedoras.length === r.ofertas.length) {
    return ['Todas as ofertas empatam no custo hoje.']
  }
  const perdedoras = r.ranking.filter((o) => o.diferenca > 0)
  return perdedoras.map((o) => textoEmpateOferta(o, r.melhor, r.taxaMensal))
}

function compararParcelamentosWebMCPTools({
  buscarCDI = buscarCDIComparacao,
  hoje = () => new Date(),
} = {}) {
  const numero = { type: 'number' }
  const texto = { type: 'string' }
  const reais = { ...numero, minimum: 0.01, maximum: VALOR_MAXIMO_OFERTA }
  const parcelas = {
    type: 'integer',
    minimum: 1,
    maximum: PARCELAS_MAXIMAS_COMPARAR,
  }
  const ofertaEntrada = toolObjectSchema(
    {
      nome: texto,
      preco: reais,
      parcelas,
      primeira_parcela: {
        type: 'string',
        enum: ['em_30_dias', 'no_ato'],
        default: 'em_30_dias',
      },
      cashback_pct: {
        ...numero,
        minimum: 0,
        maximum: CASHBACK_MAXIMO,
        default: 0,
      },
    },
    ['preco', 'parcelas'],
  )

  const ofertaSaida = toolObjectSchema(
    {
      nome: texto,
      preco: numero,
      parcelas,
      primeira_parcela: { type: 'string', enum: ['em_30_dias', 'no_ato'] },
      valor_parcela: numero,
      cashback: numero,
      custo_hoje: numero,
      custo_hoje_sem_ir: numero,
      rendimento_liquido: numero,
      ir: numero,
      diferenca: numero,
      empates_rendimento: {
        type: 'array',
        description:
          'Rendimentos mensais positivos, sem IR, em que a oferta empata com a mais barata; a ordem entre as duas se inverte a cada um. Vazio: a mais barata vence com qualquer rendimento positivo (com rendimento zero as duas ainda podem empatar).',
        items: toolObjectSchema({ mensal_pct: numero, anual_pct: numero }, [
          'mensal_pct',
          'anual_pct',
        ]),
      },
    },
    [
      'nome',
      'preco',
      'parcelas',
      'primeira_parcela',
      'valor_parcela',
      'cashback',
      'custo_hoje',
      'custo_hoje_sem_ir',
      'rendimento_liquido',
      'ir',
      'diferenca',
      'empates_rendimento',
    ],
  )

  return [
    defineWebMCPTool({
      name: 'comparar_parcelamentos',
      title: 'Comparar parcelamentos com preços e prazos diferentes',
      description:
        'Compara 2 ou 3 ofertas de compra com preços, parcelas, 1ª parcela (no ato ou em 30 dias) e cashback diferentes pelo custo hoje, com CDI e IR regressivo. Devolve o ranking e o rendimento de empate sem IR contra a oferta mais barata.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          ofertas: {
            type: 'array',
            items: ofertaEntrada,
            minItems: OFERTAS_MINIMAS,
            maxItems: OFERTAS_MAXIMAS,
          },
          aplicacao: {
            type: 'string',
            enum: ['cdi', 'isento'],
            default: 'cdi',
          },
          rentabilidade_pct_do_cdi: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: PERCENTUAL_CDI_MAXIMO,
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
        },
        ['ofertas'],
      ),
      outputSchema: toolObjectSchema(
        {
          empate: { type: 'boolean' },
          melhor: texto,
          vencedoras: { type: 'array', items: texto },
          economia: numero,
          economia_pct: numero,
          recomendacao: texto,
          ofertas: { type: 'array', items: ofertaSaida },
          ranking: { type: 'array', items: texto },
          cdi: toolSerieSchema(),
          taxa_anual_pct: numero,
          taxa_mensal_pct: numero,
        },
        [
          'empate',
          'melhor',
          'vencedoras',
          'economia',
          'economia_pct',
          'recomendacao',
          'ofertas',
          'ranking',
          'cdi',
          'taxa_anual_pct',
          'taxa_mensal_pct',
        ],
      ),
      async execute(input) {
        const aplicacao = input.aplicacao ?? 'cdi'
        const percentualCDI =
          input.rentabilidade_pct_do_cdi ?? PERCENTUAL_CDI_PADRAO[aplicacao]
        const ofertas = input.ofertas.map((item, i) => ({
          id: SLOTS[i].id,
          nome: item.nome?.trim() || SLOTS[i].defaultName,
          preco: item.preco,
          parcelas: item.parcelas,
          noAto: item.primeira_parcela === 'no_ato',
          cashbackPct: item.cashback_pct ?? 0,
        }))

        const erro = validarComparacao({ ofertas, percentualCDI })
        if (erro) throw new RangeError(erro.mensagem)

        const cdi = await resolverToolSerie(input.cdi_anual_pct, buscarCDI, 2)
        const r = compararParcelamentos({
          ofertas,
          cdiAnual: cdi.valor_pct,
          percentualCDI,
          isento: aplicacao === 'isento',
          dataAplicacao: hoje(),
        })

        return {
          empate: r.empate,
          melhor: r.empate ? 'empate' : r.melhor.nome,
          vencedoras: r.vencedoras.map((o) => o.nome),
          economia: asShown(r.economia),
          economia_pct: asShown(r.economiaPct),
          recomendacao: textoVeredito(r),
          ofertas: r.ofertas.map((o) => ({
            nome: o.nome,
            preco: asShown(o.preco),
            parcelas: o.parcelas,
            primeira_parcela: o.noAto ? 'no_ato' : 'em_30_dias',
            valor_parcela: asShown(o.valorParcela),
            cashback: asShown(o.cashback),
            custo_hoje: asShown(o.custoHoje),
            custo_hoje_sem_ir: asShown(o.custoHojeSemIR),
            rendimento_liquido: asShown(o.rendimentoLiquido),
            ir: asShown(o.ir),
            diferenca: asShown(o.diferenca),
            empates_rendimento: o.empatesRendimento.map((e) => ({
              mensal_pct: asShown(e.mensal * 100, 4),
              anual_pct: asShown(e.anual * 100, 2),
            })),
          })),
          ranking: r.ranking.map((o) => o.nome),
          cdi,
          taxa_anual_pct: asShown(r.taxaAnual),
          taxa_mensal_pct: asShown(r.taxaMensal * 100, 4),
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    const byId = (id) => document.getElementById(id)
    const form = byId('compareForm')
    if (!form) return

    const resultCard = byId('resultCard')
    const resultEmpty = byId('resultEmpty')
    const errorBox = byId('formError')
    const offerC = byId('offerC')
    const addOfferBtn = byId('addOfferBtn')
    const removeOfferCBtn = byId('removeOfferCBtn')

    const FIELD_IDS = [
      'offerAPrice',
      'offerAInstallments',
      'offerACashback',
      'offerBPrice',
      'offerBInstallments',
      'offerBCashback',
      'offerCPrice',
      'offerCInstallments',
      'offerCCashback',
      'cdiPercent',
    ]

    const state = {
      investment: 'cdi',
      first: { a: '30', b: '30', c: '30' },
      hasThird: false,
      cdiRate: CDI_REFERENCIA_PARCELAMENTOS,
      focus: null,
      focusPendente: true,
      focusVisivel: false,
      enviado: null,
      execucao: 0,
    }

    const setText = (id, text) => {
      const el = byId(id)
      if (el) el.textContent = text
    }

    bindMoneyMask(['offerAPrice', 'offerBPrice', 'offerCPrice'])

    const showError = (error) => renderFormError(errorBox, FIELD_IDS, error)
    const hideResults = () => {
      state.execucao++
      state.enviado = null
      state.focusVisivel = false
      resultCard.hidden = true
      resultEmpty.hidden = false
    }

    function setChoiceGroup(selector, match) {
      form.querySelectorAll(selector).forEach((btn) => {
        btn.setAttribute('aria-pressed', String(match(btn)))
      })
    }

    function setThirdVisible(visible) {
      state.hasThird = visible
      offerC.hidden = !visible
      addOfferBtn.hidden = visible
      if (!visible) {
        byId('offerCName').value = ''
        byId('offerCPrice').value = ''
        byId('offerCInstallments').value = ''
        byId('offerCCashback').value = ''
        state.first.c = '30'
        setChoiceGroup('[data-offer="c"]', (b) => b.dataset.first === '30')
      }
    }

    addOfferBtn.addEventListener('click', () => {
      setThirdVisible(true)
      byId('offerCPrice').focus?.()
    })

    removeOfferCBtn.addEventListener('click', () => {
      setThirdVisible(false)
      if (resultCard.hidden) state.execucao++
      else executarSimulacao({ scroll: false })
    })

    form.querySelectorAll('.choice button').forEach((button) => {
      button.addEventListener('click', () => {
        button.parentElement.querySelectorAll('button').forEach((other) => {
          other.setAttribute('aria-pressed', String(other === button))
        })

        if (button.dataset.investment) {
          const prev = state.investment
          state.investment = button.dataset.investment
          const current = parseRate(byId('cdiPercent').value)
          if (
            prev !== state.investment &&
            (!current || current === PERCENTUAL_CDI_PADRAO[prev])
          ) {
            byId('cdiPercent').value = String(
              PERCENTUAL_CDI_PADRAO[state.investment],
            )
          }
        }
        if (button.dataset.offer) {
          state.first[button.dataset.offer] = button.dataset.first
        }

        if (!resultCard.hidden) executarSimulacao({ scroll: false })
      })
    })

    const consultaCDI = buscarCDIComparacao()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(
        compararParcelamentosWebMCPTools({ buscarCDI: () => consultaCDI }),
      )
    }

    consultaCDI.then((cdi) => {
      state.cdiRate = cdi.valor
      setText('cdiRate', `${formatPercent(cdi.valor)} a.a.`)
      setText(
        'cdiDate',
        cdi.fallback ? 'Taxa de referência' : `Banco Central, ${cdi.data}`,
      )
    })

    buscarFocus().then((focus) => {
      state.focus = focus
      state.focusPendente = false
      if (state.enviado) exibirFocus(state.enviado)
    })

    function lerFormulario() {
      const ativos = state.hasThird ? SLOTS : SLOTS.slice(0, 2)
      const ofertas = ativos.map((slot) => {
        const nome =
          byId(`offer${slot.key}Name`).value.trim() || slot.defaultName
        const precoTexto = byId(`offer${slot.key}Price`).value.trim()
        const preco = precoTexto ? parseLocaleNumber(precoTexto) : NaN
        const parcelasTexto = byId(`offer${slot.key}Installments`).value.trim()
        const parcelas = parcelasTexto ? Number(parcelasTexto) : NaN
        const cashbackPct = parseSignedRate(
          byId(`offer${slot.key}Cashback`).value,
          0,
        )
        return {
          id: slot.id,
          nome,
          preco,
          parcelas,
          noAto: state.first[slot.id] === '0',
          cashbackPct,
        }
      })

      return {
        ofertas,
        percentualCDI: parseSignedRate(byId('cdiPercent').value),
        isento: state.investment === 'isento',
      }
    }

    function setHead(id, oferta) {
      const el = byId(id)
      const note = document.createElement('span')
      note.className = 'ledger__note'
      const quando = oferta.noAto ? 'no ato' : 'em 30 dias'
      note.textContent = `${oferta.parcelas}x · ${quando}`
      el.replaceChildren(`${oferta.nome} `, note)
    }

    function exibirFocus(entrada) {
      const focusRow = byId('focusRow')
      const focusNote = byId('focusNote')
      if (!state.focus && (state.focusPendente || state.focusVisivel)) {
        state.focusVisivel = true
        SLOTS.forEach((slot, index) => {
          const cell = byId(`focusCost${slot.key}`)
          const oferta = entrada.ofertas[index]
          cell.hidden = !oferta
          if (!oferta) return
          cell.textContent = state.focusPendente ? '…' : '—'
          cell.classList.remove('is-loser')
        })
        setText(
          'focusText',
          state.focusPendente
            ? 'Consultando o Boletim Focus no Banco Central…'
            : 'Boletim Focus indisponível no momento.',
        )
        focusRow.hidden = false
        focusNote.hidden = false
        return
      }
      if (!state.focus) {
        focusRow.hidden = true
        focusNote.hidden = true
        return
      }

      const meses = Math.max(...entrada.ofertas.map((o) => o.parcelas)) + 1
      const cdiPorMes = cenarioFocus(
        state.focus,
        entrada.dataAplicacao,
        meses,
      ).cdi
      const comFocus = compararParcelamentos({ ...entrada, cdiPorMes })

      const winners = new Set(comFocus.vencedoras.map((o) => o.id))
      SLOTS.forEach((slot, index) => {
        const cell = byId(`focusCost${slot.key}`)
        const oferta = comFocus.ofertas[index]
        cell.hidden = !oferta
        if (!oferta) return
        cell.textContent = formatCurrency(oferta.custoHoje)
        cell.classList.toggle('is-loser', !winners.has(oferta.id))
      })

      const veredito = comFocus.empate
        ? `há empate no custo hoje entre ${new Intl.ListFormat('pt-BR').format(comFocus.vencedoras.map((o) => o.nome))}`
        : `a mais barata é ${comFocus.melhor.nome}, com economia de ${formatCurrency(comFocus.economia)} sobre ${comFocus.segunda.nome}`
      const fim = entrada.dataAplicacao.getMonth() + meses - 1
      const alem =
        entrada.dataAplicacao.getFullYear() + Math.floor(fim / 12) >
        state.focus.ultimoAnoSelic
          ? ` Depois de ${state.focus.ultimoAnoSelic}, vale a última expectativa.`
          : ''

      setText(
        'focusText',
        `Se o CDI seguir a expectativa do mercado (Boletim Focus de ${state.focus.data}), ${veredito}.${alem}`,
      )
      focusRow.hidden = false
      focusNote.hidden = false
    }

    function exibirResultado(r, entrada) {
      const hasThird = r.ofertas.length === 3
      const hasCashback = r.ofertas.some((o) => o.cashback > 0)
      const winners = new Set(r.vencedoras.map((o) => o.id))

      setText(
        'verdictTitle',
        r.empate ? 'Empate no custo hoje' : `Mais barata: ${r.melhor.nome}`,
      )
      setFitText(byId('savingsValue'), formatCurrency(r.economia))
      setText(
        'savingsLabel',
        r.empate
          ? 'Diferença entre as melhores:'
          : `Economia sobre ${r.segunda.nome}:`,
      )
      setText('savingsPercent', formatPercent(r.economiaPct))
      setText('verdictText', textoVeredito(r))

      byId('offersTable').classList.toggle('has-third', hasThird)
      byId('cashbackRow').hidden = !hasCashback
      byId('grossCostRow').hidden = entrada.isento
      setText('irNote', entrada.isento ? 'aplicação isenta' : 'já sem o IR')

      SLOTS.forEach((slot, index) => {
        const oferta = r.ofertas[index]
        const colIds = [
          `head${slot.key}`,
          `installment${slot.key}`,
          `total${slot.key}`,
          `return${slot.key}`,
          `cashback${slot.key}`,
          `grossCost${slot.key}`,
          `cost${slot.key}`,
        ]
        for (const id of colIds) byId(id).hidden = !oferta
        if (!oferta) return

        setHead(`head${slot.key}`, oferta)
        setText(`installment${slot.key}`, formatCurrency(oferta.valorParcela))
        setText(`total${slot.key}`, formatCurrency(oferta.preco))
        setText(`return${slot.key}`, formatCurrency(oferta.rendimentoLiquido))
        setText(`cashback${slot.key}`, formatCurrency(oferta.cashback))
        setText(`grossCost${slot.key}`, formatCurrency(oferta.custoHojeSemIR))
        const costEl = byId(`cost${slot.key}`)
        costEl.textContent = formatCurrency(oferta.custoHoje)
        costEl.classList.toggle('is-loser', !winners.has(oferta.id))
      })

      const rankingBlock = byId('rankingBlock')
      rankingBlock.hidden = !hasThird
      if (hasThird) {
        const list = byId('rankingList')
        list.innerHTML = ''
        r.ranking.forEach((oferta, index) => {
          const li = document.createElement('li')
          const left = document.createElement('span')
          left.textContent = `${index + 1}º ${oferta.nome}`
          const right = document.createElement('span')
          right.className = 'num'
          const diffCentavos = Math.round(oferta.diferenca * 100)
          const diffText =
            diffCentavos === 0
              ? 'mais barata'
              : `+${formatCurrency(oferta.diferenca)}`
          right.textContent = `${formatCurrency(oferta.custoHoje)} `
          const diffSpan = document.createElement('span')
          diffSpan.className = 'ranking-list__diff'
          diffSpan.textContent = `(${diffText})`
          right.appendChild(diffSpan)
          li.append(left, right)
          list.appendChild(li)
        })
      }

      const breakEvenEl = byId('breakEvenText')
      const frases = frasesEmpate(r)
      if (frases.length === 1) {
        breakEvenEl.textContent = frases[0]
      } else {
        const ul = document.createElement('ul')
        ul.className = 'break-even-list'
        for (const frase of frases) {
          const li = document.createElement('li')
          li.textContent = frase
          ul.appendChild(li)
        }
        breakEvenEl.replaceChildren(ul)
      }

      const pctFormatado = formatNumber(
        entrada.percentualCDI,
        entrada.percentualCDI % 1 ? 2 : 0,
      )
      setText(
        'applicationRate',
        `${pctFormatado}% do CDI de ${formatPercent(entrada.cdiAnual)} a.a. ${entrada.isento ? 'isento de IR' : 'com IR regressivo'}: ${formatPercent(r.taxaAnual)} a.a.`,
      )
      setText('monthlyRate', formatPercent(r.taxaMensal * 100, 4))
      setText('investmentPeriod', pluralize(r.maiorPrazo, 'mês', 'meses'))

      resultEmpty.hidden = true
      resultCard.hidden = false
    }

    async function executarSimulacao({ scroll = true } = {}) {
      const execucao = ++state.execucao
      const dados = lerFormulario()
      const erro = validarComparacao(dados)
      showError(erro)
      if (erro) {
        hideResults()
        return
      }

      const cdi = await consultaCDI
      if (execucao !== state.execucao) return
      state.cdiRate = cdi.valor
      const entrada = {
        ...dados,
        cdiAnual: cdi.valor,
        dataAplicacao: new Date(),
      }
      const resultado = compararParcelamentos(entrada)
      state.enviado = entrada
      exibirResultado(resultado, entrada)
      exibirFocus(entrada)
      if (scroll) scrollToResult(resultCard)
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      executarSimulacao({ scroll: true })
    })

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
      setThirdVisible(false)
      state.investment = 'cdi'
      state.first = { a: '30', b: '30', c: '30' }
      setChoiceGroup('[data-investment]', (b) => b.dataset.investment === 'cdi')
      for (const id of ['a', 'b', 'c']) {
        setChoiceGroup(`[data-offer="${id}"]`, (b) => b.dataset.first === '30')
      }
    })
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SLOTS,
    validarComparacao,
    textoVeredito,
    textoEmpateOferta,
    frasesEmpate,
    compararParcelamentosWebMCPTools,
  }
}
