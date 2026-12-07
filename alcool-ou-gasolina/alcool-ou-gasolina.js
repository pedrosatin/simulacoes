// Álcool ou gasolina

// Moeda, número e parse vêm de js/utils.js, carregado antes deste arquivo.

/**
 * Paridade de preços usada quando o consumo do carro não é conhecido: o
 * etanol compensa abaixo de 70% do preço da gasolina (ANP, Boletim
 * Trimestral do Mercado de Combustíveis, 3º trimestre de 2024).
 */
const PARIDADE_REFERENCIA = 0.7

const PRECO_MAXIMO = 100 // R$ por litro
const CONSUMO_MAXIMO = 100 // km por litro
const TANQUE_MAXIMO = 1000 // litros
const KM_MES_MAXIMO = 100000

/** Diferenças menores que esta são empate (ruído do ponto flutuante). */
const FOLGA = 1e-9

const NOMES = { etanol: 'etanol', gasolina: 'gasolina' }

/**
 * Lê um número digitado em pt-BR ("9,5", "1.200") ou com ponto decimal
 * ("9.5"). Pontos seguidos de três dígitos são de milhar. Devolve NaN para texto vazio, negativo ou que não é um número.
 */
function lerNumero(texto) {
  let limpo = String(texto ?? '').replace(/\s/g, '')
  if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) limpo = limpo.replace(/\./g, '')
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d*)?$|^\.\d+$/.test(limpo) ? Number(limpo) : NaN
}

/** Qual lado é menor: 'etanol', 'gasolina' ou null no empate. */
function menor(etanol, gasolina) {
  if (Math.abs(etanol - gasolina) < FOLGA) return null
  return etanol < gasolina ? 'etanol' : 'gasolina'
}

/** Custo de rodar 1 km: preço do litro ÷ km por litro. */
function custoPorKm(preco, consumo) {
  return preco / consumo
}

/**
 * Preço do etanol que empata com a gasolina:
 * gasolina × (consumo com etanol ÷ consumo com gasolina).
 */
function precoEquilibrio(precoGasolina, consumoEtanol, consumoGasolina) {
  return precoGasolina * (consumoEtanol / consumoGasolina)
}

/**
 * Compara os dois combustíveis. Com os dois consumos, pelo custo por km;
 * sem eles, pela paridade de 70% dos preços, e `custo` e `economia` ficam
 * null. `melhor` é 'etanol', 'gasolina' ou null no empate.
 *
 * `economia.porTanque`: enche o tanque de `tanque` litros com o que
 * compensa e compara com rodar a mesma distância no outro.
 * `economia.porMes`: a diferença por km vezes `kmMes`, se informado.
 */
function compararCombustiveis({
  precoEtanol,
  precoGasolina,
  consumoEtanol = null,
  consumoGasolina = null,
  tanque = null,
  kmMes = null,
}) {
  const paridade = precoEtanol / precoGasolina

  if (consumoEtanol === null || consumoGasolina === null) {
    return {
      porConsumo: false,
      paridade,
      equilibrio: precoGasolina * PARIDADE_REFERENCIA,
      melhor: menor(paridade, PARIDADE_REFERENCIA),
      custo: null,
      economia: null,
    }
  }

  const custo = {
    etanol: custoPorKm(precoEtanol, consumoEtanol),
    gasolina: custoPorKm(precoGasolina, consumoGasolina),
  }
  const melhor = menor(custo.etanol, custo.gasolina)
  const porKm = melhor ? Math.abs(custo.etanol - custo.gasolina) : 0
  const consumo = { etanol: consumoEtanol, gasolina: consumoGasolina }
  const autonomia = melhor && tanque !== null ? tanque * consumo[melhor] : null

  return {
    porConsumo: true,
    paridade,
    equilibrio: precoEquilibrio(precoGasolina, consumoEtanol, consumoGasolina),
    melhor,
    custo,
    economia: {
      porKm,
      autonomia,
      porTanque: autonomia === null ? null : autonomia * porKm,
      porMes: kmMes === null ? null : kmMes * porKm,
    },
  }
}

/** Primeiro problema da entrada, como { campo, mensagem }, ou null. */
function validarEntrada(entrada) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  const faixas = [
    ['precoEtanol', PRECO_MAXIMO, 'o preço do etanol', true],
    ['precoGasolina', PRECO_MAXIMO, 'o preço da gasolina', true],
    ['consumoEtanol', CONSUMO_MAXIMO, 'o consumo com etanol', false],
    ['consumoGasolina', CONSUMO_MAXIMO, 'o consumo com gasolina', false],
    ['tanque', TANQUE_MAXIMO, 'o tamanho do tanque', false],
    ['kmMes', KM_MES_MAXIMO, 'os quilômetros por mês', false],
  ]
  for (const [campo, maximo, nome, obrigatorio] of faixas) {
    const valor = entrada[campo]
    if (valor === null && !obrigatorio) continue
    if (!(valor > 0 && valor <= maximo)) {
      return erro(
        campo,
        `Confira ${nome}: informe um número maior que zero, até ${formatNumber(maximo, 0)}.`,
      )
    }
  }
  const semEtanol = entrada.consumoEtanol === null
  if (semEtanol !== (entrada.consumoGasolina === null)) {
    return erro(
      semEtanol ? 'consumoEtanol' : 'consumoGasolina',
      'Informe os dois consumos ou deixe os dois em branco.',
    )
  }
  return null
}

/** "R$ 0,4318": o custo por km precisa de mais casas que o real. */
function formatarPorKm(valor) {
  return `R$ ${formatNumber(valor, 3)}`
}

/** Manchete e explicação do resultado. */
function resumir(r) {
  const paridade = `O etanol custa ${formatPercent(r.paridade * 100, 1)} do preço da gasolina.`
  const manchete = r.melhor
    ? `Abasteça com ${NOMES[r.melhor]}`
    : 'Tanto faz: os dois empatam'

  if (!r.porConsumo) {
    return {
      manchete,
      nota: `${paridade} Sem o consumo do carro, vale a referência de 70%: o etanol compensa abaixo de ${formatCurrency(r.equilibrio)} por litro.`,
    }
  }
  const diferenca = r.melhor
    ? ` Com ${NOMES[r.melhor]}, cada 100 km custam ${formatCurrency(r.economia.porKm * 100)} a menos.`
    : ' O custo por km é o mesmo.'
  return { manchete, nota: paridade + diferenca }
}

function combustiveisWebMCPTools() {
  const numero = { type: 'number' }
  const positivo = { ...numero, exclusiveMinimum: 0 }
  const preco = { ...positivo, maximum: PRECO_MAXIMO }
  const consumo = { ...positivo, maximum: CONSUMO_MAXIMO }
  const texto = { type: 'string' }

  return [
    defineWebMCPTool({
      name: 'calcular_alcool_ou_gasolina',
      title: 'Comparar etanol e gasolina',
      description:
        'Compara preços em reais por litro e consumos em km/l, ou usa a referência de 70%. Com consumo, calcula a economia com o tanque em litros ou a distância mensal em km.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          preco_etanol: preco,
          preco_gasolina: preco,
          consumo_etanol: consumo,
          consumo_gasolina: consumo,
          tanque: { ...positivo, maximum: TANQUE_MAXIMO },
          km_mes: { ...positivo, maximum: KM_MES_MAXIMO },
        },
        ['preco_etanol', 'preco_gasolina'],
      ),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          manchete: texto,
          nota: texto,
          melhor: { type: 'string', enum: ['etanol', 'gasolina'] },
          por_consumo: { type: 'boolean' },
          paridade_pct: numero,
          preco_equilibrio: numero,
          custo_etanol_por_km: numero,
          custo_gasolina_por_km: numero,
          autonomia_km: numero,
          economia_por_tanque: numero,
          economia_por_mes: numero,
        },
        [],
      ),
      execute({
        preco_etanol,
        preco_gasolina,
        consumo_etanol = null,
        consumo_gasolina = null,
        tanque = null,
        km_mes = null,
      }) {
        const dados = {
          precoEtanol: preco_etanol,
          precoGasolina: preco_gasolina,
          consumoEtanol: consumo_etanol,
          consumoGasolina: consumo_gasolina,
          tanque,
          kmMes: km_mes,
        }
        const erro = validarEntrada(dados)
        if (erro) return { aviso: erro.mensagem }

        const r = compararCombustiveis(dados)
        const saida = {
          ...resumir(r),
          ...(r.melhor ? { melhor: r.melhor } : {}),
          por_consumo: r.porConsumo,
        }
        const medidas = [
          ['paridade_pct', r.paridade * 100, 1],
          ['preco_equilibrio', r.equilibrio, 2],
          ['custo_etanol_por_km', r.custo?.etanol, 3],
          ['custo_gasolina_por_km', r.custo?.gasolina, 3],
          ['autonomia_km', r.economia?.autonomia, 0],
          ['economia_por_tanque', r.economia?.porTanque, 2],
          ['economia_por_mes', r.economia?.porMes, 2],
        ]
        for (const [campo, valor, casas] of medidas) {
          if (Number.isFinite(valor)) saida[campo] = asShown(valor, casas)
        }
        return saida
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('fuelForm')
    if (!form) return
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(combustiveisWebMCPTools())
    }

    const result = byId('fuelResults')
    const empty = byId('fuelEmpty')
    const errorBox = byId('fuelError')
    const FIELDS = [
      'precoEtanol',
      'precoGasolina',
      'consumoEtanol',
      'consumoGasolina',
      'tanque',
      'kmMes',
    ]
    // Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
    const negativo = /[-−–—]/

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    for (const id of ['precoEtanol', 'precoGasolina']) {
      byId(id).addEventListener('input', () => {
        // Com sinal negativo o texto fica como está, para a validação ver.
        if (negativo.test(byId(id).value)) return
        applyMoneyMask(byId(id), { symbol: false })
      })
    }

    function showError(error) {
      errorBox.textContent = error ? error.mensagem : ''
      errorBox.hidden = !error
      for (const id of FIELDS) {
        const invalid = error?.campo === id
        byId(id).classList.toggle('error', invalid)
        byId(id).setAttribute('aria-invalid', String(invalid))
      }
      if (error) byId(error.campo).focus()
    }

    function hideResults() {
      result.hidden = true
      empty.hidden = false
    }

    /** Obrigatório vazio é NaN; opcional vazio, null. */
    function lerCampo(id) {
      const texto = byId(id).value.trim()
      if (texto === '') return id.startsWith('preco') ? NaN : null
      return lerNumero(texto)
    }

    function displayResults(r) {
      const summary = resumir(r)
      setText('headline', summary.manchete)
      setText('headlineNote', summary.nota)
      setText('equilibrium', formatCurrency(r.equilibrio))
      setText(
        'equilibriumNote',
        r.porConsumo ? 'pelo consumo do seu carro' : 'pela referência de 70%',
      )
      setText('parity', formatPercent(r.paridade * 100, 1))

      byId('costRows').hidden = !r.porConsumo
      if (r.porConsumo) {
        setText('costEthanol', formatarPorKm(r.custo.etanol))
        setText('costGasoline', formatarPorKm(r.custo.gasolina))
      }
      const { porTanque = null, porMes = null, autonomia } = r.economia ?? {}
      byId('tankRow').hidden = porTanque === null
      byId('monthRow').hidden = porMes === null
      if (porTanque !== null) {
        setText('tankSaving', formatCurrency(porTanque))
        setText(
          'tankNote',
          `em ${formatNumber(autonomia, 0)} km, o alcance do tanque com ${NOMES[r.melhor]}`,
        )
      }
      if (porMes !== null) setText('monthSaving', formatCurrency(porMes))

      empty.hidden = true
      result.hidden = false

      // Em uma coluna o resultado fica abaixo do botão: rola até ele.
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

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = Object.fromEntries(FIELDS.map((id) => [id, lerCampo(id)]))
      const error = validarEntrada(data)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      displayResults(compararCombustiveis(data))
    })
  })
}

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    combustiveisWebMCPTools,
    PARIDADE_REFERENCIA,
    lerNumero,
    custoPorKm,
    precoEquilibrio,
    compararCombustiveis,
    validarEntrada,
    resumir,
  }
}
