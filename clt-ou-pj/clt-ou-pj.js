// Calculadora CLT ou PJ

// As regras e as tabelas vêm de js/clt-pj.js; INSS, IRRF e as tabelas de
// referência, de js/folha.js; o FGTS, de js/fgts.js; a parcela do
// seguro-desemprego, de js/seguro-desemprego.js; moeda e máscara, de
// js/utils.js; o stepper, de js/ui.js. Todos são carregados antes deste.

// Teto de cada valor mensal. Acima disso é engano de digitação, e o teto
// mantém as contas e a busca do equilíbrio rápidas.
const MAXIMO_MENSAL = 1000000
// Teto da PLR anual.
const MAXIMO_PLR = 10000000
const MAXIMO_DEPENDENTES_CLTPJ = 20

// Soma dos rendimentos do ano a partir da qual pode haver o imposto mínimo
// das altas rendas (Lei 9.250/1995, art. 16-A), que a conta não apura.
const LIMITE_IRPFM = 600000

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.

const MESES_DO_ANO = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

const ANEXOS_ACEITOS = ['auto', 'III', 'V']
const ATIVIDADES_MEI = ['servicos', 'comercio', 'ambos']
const ANOS_MEI = [MEI.ano, ...MEI.proximos.map(({ ano }) => ano)]

function anoMEIPadrao(data = new Date()) {
  const anoAtual = data.getFullYear()
  let escolhido = MEI.ano
  for (const ano of ANOS_MEI) {
    if (anoAtual >= ano) escolhido = ano
  }
  return escolhido
}

function lerAnoMEI(valor) {
  const ano = Number(valor)
  return Number.isInteger(ano) && ano >= MEI.ano ? ano : MEI.ano
}

const erroCampo = (campo, mensagem) => ({ erro: { campo, mensagem } })

/**
 * Valor em reais digitado no campo, ou o erro. Vazio vale 0 (ou null com
 * `vazio: null`), a não ser que o campo seja obrigatório. `nome` vem com
 * artigo: "o salário bruto".
 */
function lerReais(texto, campo, nome, opcoes = {}) {
  const { obrigatorio = false, maximo = MAXIMO_MENSAL, vazio = 0 } = opcoes
  const numero = typeof texto === 'number'
  const bruto = numero ? String(texto) : String(texto ?? '')
  if (numero ? texto < 0 : NEGATIVE_SIGN_RE.test(bruto)) {
    return erroCampo(campo, `Confira ${nome}: o valor não pode ser negativo.`)
  }
  if (bruto.trim() === '' && !obrigatorio) return { valor: vazio }
  const valor = parseLocaleNumber(numero ? texto : bruto)
  if (Number.isNaN(valor)) return erroCampo(campo, PRECISION_ERROR_MESSAGE)
  if (obrigatorio && !(valor > 0)) return erroCampo(campo, `Informe ${nome}.`)
  if (valor > maximo) {
    return erroCampo(
      campo,
      `Confira ${nome}: o valor passa do limite da calculadora, ${formatCurrency(maximo)}.`,
    )
  }
  return { valor: Math.max(0, valor) }
}

function lerDependentesCLTPJ(texto) {
  const limpo = String(texto ?? '').trim()
  const valor = limpo === '' ? 0 : Number(limpo)
  if (
    !Number.isInteger(valor) ||
    valor < 0 ||
    valor > MAXIMO_DEPENDENTES_CLTPJ
  ) {
    return erroCampo(
      'cltDependentes',
      `Os dependentes vão de 0 a ${MAXIMO_DEPENDENTES_CLTPJ}, sem fração.`,
    )
  }
  return { valor }
}

function lerValoresCLTPJ(entrada) {
  const campos = [
    ['salario', 'cltSalario', 'o salário bruto mensal', { obrigatorio: true }],
    ['beneficios', 'cltBeneficios', 'o vale-refeição ou alimentação'],
    ['planoCLT', 'cltPlano', 'o plano de saúde pago pela empresa'],
    ['plr', 'cltPlr', 'a PLR', { maximo: MAXIMO_PLR }],
    [
      'faturamento',
      'pjFaturamento',
      'o faturamento anual',
      { obrigatorio: true, maximo: SIMPLES_NACIONAL.limite },
    ],
    ['proLabore', 'pjProLabore', 'o pró-labore', { vazio: null }],
    ['contador', 'pjContador', 'o contador'],
    ['planoPJ', 'pjPlano', 'o plano de saúde próprio'],
    ['previdencia', 'pjPrevidencia', 'a previdência'],
  ]
  const valores = {}
  for (const [chave, campo, nome, opcoes] of campos) {
    const lido = lerReais(entrada[chave], campo, nome, opcoes)
    if (lido.erro) {
      const acimaDoSimples =
        chave === 'faturamento' &&
        !NEGATIVE_SIGN_RE.test(String(entrada[chave] ?? '')) &&
        parseLocaleNumber(entrada[chave]) > SIMPLES_NACIONAL.limite
      return acimaDoSimples
        ? erroCampo(
            campo,
            `O faturamento passa do limite do Simples Nacional, ${formatCurrency(SIMPLES_NACIONAL.limite)} por ano. Acima dele, a empresa vai para o Lucro Presumido ou o Real, que a calculadora não cobre.`,
          )
        : lido
    }
    valores[chave] = lido.valor
  }
  return { valores }
}

/**
 * Do texto do formulário à comparação. Devolve `{ erro }` ou o resultado de
 * compararCLTePJ() com os avisos e o que a pessoa perde como PJ.
 */
function simularCLTPJ(entrada) {
  const leitura = lerValoresCLTPJ(entrada)
  if (leitura.erro) return leitura
  const v = leitura.valores

  const dependentes = lerDependentesCLTPJ(entrada.dependentes)
  if (dependentes.erro) return dependentes

  const erroProLabore = primeiraFalha([
    [
      v.proLabore !== null && v.proLabore < SALARIO_MINIMO,
      'pjProLabore',
      `O pró-labore não pode ficar abaixo do salário mínimo, ${formatCurrency(SALARIO_MINIMO)}: é o piso da contribuição ao INSS. Deixe vazio para usar a sugestão.`,
    ],
    [
      v.proLabore !== null && v.proLabore * 12 > v.faturamento,
      'pjProLabore',
      'O pró-labore do ano passa do faturamento. Diminua o pró-labore ou deixe vazio para usar a sugestão.',
    ],
  ])
  if (erroProLabore) return { erro: erroProLabore }

  const anexo = ANEXOS_ACEITOS.includes(entrada.anexo) ? entrada.anexo : 'auto'
  const atividade = ATIVIDADES_MEI.includes(entrada.atividade)
    ? entrada.atividade
    : 'servicos'
  const mes = Number(entrada.abertura)
  const mesAbertura =
    Number.isInteger(mes) && mes >= 1 && mes <= 12 ? mes : null
  const mesCustos = Number(entrada.inicioCustos)
  const mesInicioCustos =
    Number.isInteger(mesCustos) && mesCustos >= 1 && mesCustos <= 12
      ? mesCustos
      : null
  const anoMEI = lerAnoMEI(entrada.anoMEI)

  const comparacao = compararCLTePJ({
    clt: {
      salario: v.salario,
      dependentes: dependentes.valor,
      beneficios: v.beneficios,
      planoSaude: v.planoCLT,
      plr: v.plr,
    },
    pj: {
      faturamento: v.faturamento,
      proLabore: v.proLabore,
      anexo,
      contador: v.contador,
      planoSaude: v.planoPJ,
      previdencia: v.previdencia,
      atividade,
      mesAbertura,
      mesInicioCustos,
      anoMEI,
    },
    incluirFGTS: entrada.incluirFGTS !== false,
  })
  return {
    ...comparacao,
    perdas: perdasComoPJ(comparacao.clt),
    avisos: avisosCLTPJ(comparacao),
  }
}

/** Direitos do CLT que o PJ não tem, com o valor de um ano. */
function perdasComoPJ(clt) {
  const parcela = valorDaParcela(clt.salario)
  return {
    decimoTerceiro: clt.decimoTerceiro.totalLiquido,
    // Férias pagas: o salário do mês de descanso mais o 1/3.
    ferias: clt.ferias.totalLiquido,
    fgts: clt.fgts,
    multa: Math.round(clt.fgts * MULTA_RESCISORIA * 100) / 100,
    seguroDesemprego: parcela ? parcela.valor : 0,
  }
}

/** Avisos sobre o que a conta supôs, limitou ou deixou de fora. */
function avisosCLTPJ({ pj, clt }) {
  const avisos = []
  if (pj.anexoPedido === 'auto' && pj.simples.anexo === 'V') {
    avisos.push(
      `Com esse pró-labore, o fator R fica em ${formatPercent(pj.fatorR * 100, 1)}, abaixo de 28%, e a empresa cai no Anexo V. Um pró-labore de ${formatCurrency(pj.proLaboreSugerido)} levaria ao Anexo III.`,
    )
  }
  if (pj.faturamento > SIMPLES_NACIONAL.sublimite) {
    avisos.push(
      `Acima de ${formatCurrency(SIMPLES_NACIONAL.sublimite)} por ano, o ISS sai do DAS e é pago à parte ao município. A conta não inclui esse ISS.`,
    )
  }
  if (pj.lucro < 0) {
    avisos.push(
      'O DAS, o pró-labore e o contador passam do faturamento: a empresa não tem lucro para distribuir e você cobriria a diferença.',
    )
  }
  if (pj.retencaoDividendos > 0) {
    avisos.push(
      `${pj.mesesComRetencao === 12 ? 'A distribuição de' : `Em ${pj.mesesComRetencao} dos 12 meses, a distribuição de`} ${formatCurrency(pj.distribuicaoMensal)} passa de ${formatCurrency(DIVIDENDOS.limiteMensal)}: a empresa retém 10% sobre o total do mês, ${formatCurrency(pj.retencaoDividendos)} no ano. O valor é antecipação do imposto mínimo das altas rendas e é acertado na declaração anual.`,
    )
  }
  const rendimentosPJ = pj.proLaboreAno.totalBruto + Math.max(0, pj.lucro)
  const rendimentosCLT =
    clt.salarios.totalBruto +
    clt.ferias.totalBruto +
    clt.decimoTerceiro.totalBruto +
    clt.plr.totalBruto
  if (Math.max(rendimentosPJ, rendimentosCLT) > LIMITE_IRPFM) {
    avisos.push(
      `Com mais de ${formatCurrency(LIMITE_IRPFM)} de rendimentos no ano, pode haver o imposto mínimo das altas rendas (Lei 15.270/2025), que esta conta não inclui.`,
    )
  }
  return avisos
}

/** Manchete: quem rende mais, quanto por ano e o contexto. */
function mancheteCLTPJ({ melhor, diferenca, diferencaMensal, totalCLT, pj }) {
  if (melhor === 'empate') {
    return {
      titulo: 'CLT e PJ empatam no ano',
      valor: formatCurrency(0),
      contexto: `Os dois deixam ${formatCurrency(totalCLT)} no ano.`,
    }
  }
  const nome = melhor === 'pj' ? 'PJ' : 'CLT'
  return {
    titulo: `${nome} rende a mais por ano`,
    valor: formatCurrency(Math.abs(diferenca)),
    contexto: `São ${formatCurrency(Math.abs(diferencaMensal))} por mês. No ano, o CLT deixa ${formatCurrency(totalCLT)} e o PJ, ${formatCurrency(pj.liquido)}.`,
  }
}

/** Texto do equilíbrio: por ano, por mês e a distância do informado. */
function textoEquilibrio(equilibrio, faturamento) {
  if (equilibrio === null) {
    return {
      ano: 'acima do Simples',
      mes: '—',
      nota: `Nem ${formatCurrency(SIMPLES_NACIONAL.limite)} por ano, o teto do Simples Nacional, igualam o CLT.`,
    }
  }
  const diferenca = Math.round((faturamento - equilibrio) * 100) / 100
  let nota = 'É o faturamento que você informou.'
  if (diferenca > 0) {
    nota = `Você informou ${formatCurrency(diferenca)} acima dele.`
  } else if (diferenca < 0) {
    nota = `Faltam ${formatCurrency(-diferenca)} no ano para chegar lá.`
  }
  return {
    ano: formatCurrency(equilibrio),
    mes: formatCurrency(Math.round((equilibrio / 12) * 100) / 100),
    nota,
  }
}

/** O que acontece com o MEI fora do limite. */
function textoExcessoMEI(mei) {
  const limite = formatCurrency(mei.limite)
  const ano = mei.ano ?? MEI.ano
  if (mei.excesso === 'ate20') {
    return `O faturamento passa do limite do MEI de ${ano}, ${limite}, em ${formatPercent(mei.percentualExcesso * 100, 1)}. Com excesso de até 20%, você paga em janeiro o DAS do Simples sobre o que excedeu e vira microempresa a partir de 1º de janeiro do ano seguinte.`
  }
  return `O faturamento passa do limite do MEI de ${ano}, ${limite}, em ${formatPercent(mei.percentualExcesso * 100, 1)}. Com excesso acima de 20% (mais de ${formatCurrency(mei.limiteTolerancia)}), o desenquadramento volta a janeiro do ano, ou à abertura, e todos os meses são recalculados pelo Simples, com juros e multa.`
}

const NOMES_ANEXO = { III: 'Anexo III', V: 'Anexo V' }

/** Linhas de um anexo do Simples: [faixa de RBT12, alíquota, deduzir]. */
function linhasDoAnexo(anexo) {
  const faixas = SIMPLES_NACIONAL.anexos[anexo]
  return faixas.map(({ ate, aliquota, deduzir }, i) => [
    i === 0
      ? `Até ${formatCurrency(ate)}`
      : `De ${formatCurrency(faixas[i - 1].ate + 0.01)} a ${formatCurrency(ate)}`,
    formatPercent(aliquota * 100, 2),
    deduzir === 0 ? '—' : formatCurrency(deduzir),
  ])
}

/** Linhas da tabela da PLR: [PLR anual, alíquota, dedução]. */
function linhasDaPLR() {
  return TABELA_PLR.map(({ ate, aliquota, deducao }, i) => {
    const anterior = TABELA_PLR[i - 1]
    let faixa = `Até ${formatCurrency(ate)}`
    if (ate === Infinity) faixa = `Acima de ${formatCurrency(anterior.ate)}`
    else if (anterior) {
      faixa = `De ${formatCurrency(anterior.ate + 0.01)} a ${formatCurrency(ate)}`
    }
    return [
      faixa,
      aliquota === 0 ? 'isento' : formatPercent(aliquota * 100, 1),
      deducao === 0 ? '—' : formatCurrency(deducao),
    ]
  })
}

/** Linhas do MEI: [item, valor]. */
function linhasDoMEI() {
  const inss = Math.round(SALARIO_MINIMO * MEI.inssPercentual * 100) / 100
  const linhas = [
    [`Limite em ${MEI.ano}`, `${formatCurrency(MEI.limiteAnual)} por ano`],
    [
      `Abertura em ${MEI.ano}`,
      `${formatCurrency(MEI.limiteMensal)} por mês até dezembro`,
    ],
    ...MEI.proximos.map(({ ano, limiteAnual }) => [
      `Limite em ${ano}`,
      `${formatCurrency(limiteAnual)} por ano (LC 238/2026)`,
    ]),
    ['INSS em 2026 (5% do mínimo)', `${formatCurrency(inss)} por mês`],
    [
      'INSS em 2027 (5% do mínimo)',
      `${formatCurrency(salarioMinimo(2027) * MEI.inssPercentual)} por mês`,
    ],
    [
      'CBS e IBS em 2027 e 2028',
      `${formatCurrency(MEI.cbs2027 + MEI.ibs2027)} por mês`,
    ],
    ['ICMS (comércio e indústria)', `${formatCurrency(MEI.icms)} por mês`],
    ['ISS (serviços)', `${formatCurrency(MEI.iss)} por mês`],
  ]
  return linhas
}

// Desconto com "−" e acréscimo com "+"; zero aparece como R$ 0,00. O
// travessão fica no HTML, para o que não se aplica ao formato.
const signed = (valor) =>
  valor > 0 ? `− ${formatCurrency(valor)}` : formatCurrency(0)
const plus = (valor) =>
  valor > 0 ? `+ ${formatCurrency(valor)}` : formatCurrency(0)

function cltPjWebMCPTools() {
  const mensal = {
    type: 'number',
    minimum: 0,
    maximum: MAXIMO_MENSAL,
    description: 'Em reais por mês.',
  }
  const dinheiro = { type: 'number' }
  const texto = { type: 'string' }
  const inteiro = { type: 'integer' }
  const booleano = { type: 'boolean' }
  const anexo = { type: 'string', enum: ['III', 'V'] }

  return [
    defineWebMCPTool({
      name: 'calcular_clt_ou_pj',
      title: 'Comparar CLT, PJ e MEI',
      description:
        'Compara CLT, PJ no Simples e MEI em reais, com as tabelas de 2026. Calcula a diferença de renda e o faturamento PJ de equilíbrio.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          salario_bruto_mensal: { ...mensal, exclusiveMinimum: 0 },
          faturamento_anual: {
            type: 'number',
            exclusiveMinimum: 0,
            maximum: SIMPLES_NACIONAL.limite,
            description: 'Faturamento anual da empresa em reais.',
          },
          dependentes: {
            ...inteiro,
            minimum: 0,
            maximum: MAXIMO_DEPENDENTES_CLTPJ,
            default: 0,
          },
          beneficios_mensais: {
            ...mensal,
            description: 'Vale-refeição ou alimentação em reais por mês.',
          },
          plano_saude_clt_mensal: mensal,
          plr_anual: {
            type: 'number',
            minimum: 0,
            maximum: MAXIMO_PLR,
            description: 'PLR em reais por ano.',
          },
          incluir_fgts: {
            ...booleano,
            default: true,
            description: 'Inclui o FGTS no total CLT da comparação.',
          },
          pro_labore_mensal: {
            ...mensal,
            minimum: SALARIO_MINIMO,
            description:
              'Em reais por mês. O total anual deve caber no faturamento. Se omitido, usa a sugestão da calculadora.',
          },
          contador_mensal: { ...mensal, default: CONTADOR_PADRAO },
          plano_saude_pj_mensal: mensal,
          previdencia_pj_mensal: mensal,
          anexo: {
            type: 'string',
            enum: ANEXOS_ACEITOS,
            default: 'auto',
            description: 'Auto escolhe o anexo pelo fator R.',
          },
          atividade_mei: {
            type: 'string',
            enum: ATIVIDADES_MEI,
            default: 'servicos',
          },
          ano_mei: {
            ...inteiro,
            enum: ANOS_MEI,
            default: MEI.ano,
            description:
              'Ano do limite e do DAS do MEI. Para 2028, o DAS é estimado com valores de 2027.',
          },
          mes_abertura_mei: {
            ...inteiro,
            minimum: 1,
            maximum: 12,
            description:
              'Mês de abertura no ano escolhido. Janeiro = 1. Omita se abriu antes.',
          },
          mes_inicio_custos_pessoais: {
            ...inteiro,
            minimum: 1,
            maximum: 12,
            description:
              'Mês em que plano de saúde e previdência próprios começaram (1–12). Omita para descontar os 12 meses.',
          },
        },
        ['salario_bruto_mensal', 'faturamento_anual'],
      ),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          resultado: toolObjectSchema({
            melhor: { type: 'string', enum: ['clt', 'pj', 'empate'] },
            diferenca_anual_pj_menos_clt: dinheiro,
            diferenca_mensal_pj_menos_clt: dinheiro,
            clt: toolObjectSchema({
              total_anual: dinheiro,
              liquido_sem_fgts: dinheiro,
              fgts: dinheiro,
              inclui_fgts: booleano,
              salarios_liquidos: dinheiro,
              ferias_liquidas: dinheiro,
              decimo_terceiro_liquido: dinheiro,
              plr_liquida: dinheiro,
              beneficios: dinheiro,
            }),
            pj: toolObjectSchema({
              faturamento_anual: dinheiro,
              liquido_anual: dinheiro,
              anexo,
              das: dinheiro,
              aliquota_efetiva_pct: dinheiro,
              fator_r_pct: dinheiro,
              pro_labore_mensal: dinheiro,
              pro_labore_sugerido: booleano,
              pro_labore_liquido_anual: dinheiro,
              lucro: dinheiro,
              retencao_dividendos: dinheiro,
              contador: dinheiro,
              custos_pessoais: dinheiro,
            }),
            mei: toolObjectSchema(
              {
                ano: inteiro,
                cabe: booleano,
                meses: inteiro,
                limite_anual: dinheiro,
                ano_das: inteiro,
                das_mensal: dinheiro,
                das: dinheiro,
                custos_pessoais: dinheiro,
                liquido_anual: dinheiro,
                aviso: texto,
              },
              ['ano', 'cabe', 'meses', 'limite_anual'],
            ),
            equilibrio: toolObjectSchema(
              {
                faturamento_anual: dinheiro,
                faturamento_mensal: dinheiro,
                nota: texto,
              },
              ['nota'],
            ),
            direitos_clt: toolObjectSchema({
              decimo_terceiro: dinheiro,
              ferias: dinheiro,
              fgts: dinheiro,
              multa: dinheiro,
              parcela_seguro_desemprego: dinheiro,
            }),
            avisos: { type: 'array', items: texto },
          }),
        },
        [],
      ),
      execute(input) {
        const s = simularCLTPJ({
          salario: input.salario_bruto_mensal,
          faturamento: input.faturamento_anual,
          dependentes: input.dependentes,
          beneficios: input.beneficios_mensais,
          planoCLT: input.plano_saude_clt_mensal,
          plr: input.plr_anual,
          incluirFGTS: input.incluir_fgts,
          proLabore: input.pro_labore_mensal,
          contador: input.contador_mensal ?? CONTADOR_PADRAO,
          planoPJ: input.plano_saude_pj_mensal,
          previdencia: input.previdencia_pj_mensal,
          anexo: input.anexo,
          atividade: input.atividade_mei,
          anoMEI: input.ano_mei,
          abertura: input.mes_abertura_mei,
          inicioCustos: input.mes_inicio_custos_pessoais,
        })
        if (s.erro) return { aviso: s.erro.mensagem }

        const { clt, pj, mei, perdas } = s
        return {
          resultado: {
            melhor: s.melhor,
            diferenca_anual_pj_menos_clt: asShown(s.diferenca),
            diferenca_mensal_pj_menos_clt: asShown(s.diferencaMensal),
            clt: {
              total_anual: asShown(s.totalCLT),
              liquido_sem_fgts: asShown(clt.liquido),
              fgts: asShown(clt.fgts),
              inclui_fgts: s.incluirFGTS,
              salarios_liquidos: asShown(clt.salarios.totalLiquido),
              ferias_liquidas: asShown(clt.ferias.totalLiquido),
              decimo_terceiro_liquido: asShown(clt.decimoTerceiro.totalLiquido),
              plr_liquida: asShown(clt.plr.totalLiquido),
              beneficios: asShown(clt.beneficios.total),
            },
            pj: {
              faturamento_anual: asShown(pj.faturamento),
              liquido_anual: asShown(pj.liquido),
              anexo: pj.simples.anexo,
              das: asShown(pj.simples.das),
              aliquota_efetiva_pct: asShown(pj.simples.aliquotaEfetiva * 100),
              fator_r_pct: asShown(pj.fatorR * 100),
              pro_labore_mensal: asShown(pj.proLabore),
              pro_labore_sugerido: pj.usouSugerido,
              pro_labore_liquido_anual: asShown(pj.proLaboreAno.totalLiquido),
              lucro: asShown(pj.lucro),
              retencao_dividendos: asShown(pj.retencaoDividendos),
              contador: asShown(pj.contador),
              custos_pessoais: asShown(pj.custosPessoais.total),
            },
            mei: {
              ano: mei.ano,
              cabe: mei.cabe,
              meses: mei.meses,
              limite_anual: asShown(mei.limite),
              ...(mei.cabe
                ? {
                    ano_das: mei.anoDas,
                    das_mensal: asShown(mei.dasMensal),
                    das: asShown(mei.das),
                    custos_pessoais: asShown(mei.custosPessoais),
                    liquido_anual: asShown(mei.liquido),
                  }
                : { aviso: textoExcessoMEI(mei) }),
            },
            equilibrio: {
              ...(s.equilibrio === null
                ? {}
                : {
                    faturamento_anual: asShown(s.equilibrio),
                    faturamento_mensal: asShown(
                      Math.round((s.equilibrio / 12) * 100) / 100,
                    ),
                  }),
              nota: textoEquilibrio(s.equilibrio, pj.faturamento).nota,
            },
            direitos_clt: {
              decimo_terceiro: asShown(perdas.decimoTerceiro),
              ferias: asShown(perdas.ferias),
              fgts: asShown(perdas.fgts),
              multa: asShown(perdas.multa),
              parcela_seguro_desemprego: asShown(perdas.seguroDesemprego),
            },
            avisos: s.avisos,
          },
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('cpForm')
    // Uma vez por formulário, mesmo que o evento chegue de novo.
    if (!form || form.dataset.ready) return
    form.dataset.ready = 'true'

    const result = byId('cpResults')
    const empty = byId('cpEmpty')
    const errorBox = byId('cpError')

    const setText = (id, text) => {
      byId(id).textContent = text
    }
    const showRow = (id, visible) => {
      byId(id).hidden = !visible
    }

    const anoMei = byId('pjAnoMei')
    const abertura = byId('pjAbertura')
    const inicioCustos = byId('pjInicioCustos')
    const atualizarOpcoesAbertura = (ano) => {
      const atual = abertura.value
      abertura.replaceChildren()
      const antes = document.createElement('option')
      antes.value = ''
      antes.textContent = `Antes de ${ano}`
      abertura.appendChild(antes)
      MESES_DO_ANO.forEach((nome, i) => {
        const option = document.createElement('option')
        option.value = String(i + 1)
        option.textContent = `Em ${nome} de ${ano}`
        abertura.appendChild(option)
      })
      abertura.value = atual
    }
    const atualizarOpcoesInicioCustos = (ano) => {
      if (!inicioCustos) return
      const atual = inicioCustos.value
      inicioCustos.replaceChildren()
      const anoTodo = document.createElement('option')
      anoTodo.value = ''
      anoTodo.textContent = 'O ano todo'
      inicioCustos.appendChild(anoTodo)
      MESES_DO_ANO.forEach((nome, i) => {
        const option = document.createElement('option')
        option.value = String(i + 1)
        option.textContent = `A partir de ${nome} de ${ano}`
        inicioCustos.appendChild(option)
      })
      inicioCustos.value = atual
    }
    if (anoMei) {
      anoMei.value = String(anoMEIPadrao())
      anoMei.addEventListener('change', () => {
        const ano = lerAnoMEI(anoMei.value)
        atualizarOpcoesAbertura(ano)
        atualizarOpcoesInicioCustos(ano)
      })
    }
    const anoInicial = anoMei ? lerAnoMEI(anoMei.value) : MEI.ano
    atualizarOpcoesAbertura(anoInicial)
    atualizarOpcoesInicioCustos(anoInicial)

    // A sugestão de pró-labore acompanha o faturamento.
    const faturamento = byId('pjFaturamento')
    const proLabore = byId('pjProLabore')

    // Máscara nos campos de valor; depois dela, a sugestão.
    form.addEventListener('input', (event) => {
      const input = event.target
      if (input.getAttribute('inputmode') !== 'decimal') return
      // Com sinal negativo o texto fica como está, para a validação ver.
      if (!NEGATIVE_SIGN_RE.test(input.value)) {
        applyMoneyMask(input, { symbol: false })
      }
      if (input === faturamento) syncSugestao()
    })

    function syncSugestao() {
      const valor = parseLocaleNumber(faturamento.value)
      proLabore.placeholder =
        valor > 0 && valor <= SIMPLES_NACIONAL.limite
          ? formatNumber(proLaboreSugerido(valor), 2)
          : 'Fator R de 28%'
    }

    function showError(erro) {
      errorBox.textContent = erro?.mensagem ?? ''
      errorBox.hidden = !erro
      for (const input of form.querySelectorAll('input, select')) {
        const invalid = input.id === erro?.campo
        input.classList.toggle('error', invalid)
        if (invalid) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
      }
      if (erro) {
        const campo = byId(erro.campo)
        const details = campo.closest('details')
        if (details) details.open = true
        campo.focus()
      }
    }

    function hideResult() {
      result.style.display = 'none'
      empty.hidden = false
    }

    function display(s) {
      mostrarCompetencia()
      const { clt, pj, mei: resultadoMEI, melhor, incluirFGTS } = s
      const destaque = mancheteCLTPJ(s)
      setText('cpTitle', destaque.titulo)
      setFitText(byId('cpFigure'), destaque.valor)
      setText('cpContext', destaque.contexto)

      byId('cpCltTag').hidden = melhor !== 'clt'
      byId('cpPjTag').hidden = melhor !== 'pj'

      // Comparação lado a lado.
      const recebidoCLT =
        clt.salarios.totalBruto +
        clt.ferias.totalBruto +
        clt.decimoTerceiro.totalBruto +
        clt.plr.totalBruto
      const inssCLT =
        clt.salarios.inss * 11 + clt.ferias.inss + clt.decimoTerceiro.inss
      const irrfCLT =
        clt.salarios.irrf * 11 +
        clt.ferias.irrf +
        clt.decimoTerceiro.irrf +
        clt.plr.irrf
      setText('cpCltRecebido', formatCurrency(recebidoCLT))
      setText('cpPjRecebido', formatCurrency(pj.faturamento))
      setText('cpCltInss', signed(inssCLT))
      setText('cpPjInss', signed(pj.proLaboreAno.inss * 12))
      setText('cpCltIrrf', signed(irrfCLT))
      setText(
        'cpPjIrrf',
        signed(pj.proLaboreAno.irrf * 12 + pj.retencaoDividendos),
      )
      setText(
        'cpIrrfNote',
        pj.retencaoDividendos > 0
          ? 'no PJ, com a retenção sobre os dividendos'
          : '',
      )
      setText('cpPjDas', signed(pj.simples.das))
      setText(
        'cpDasNote',
        `${NOMES_ANEXO[pj.simples.anexo]}, alíquota efetiva de ${formatPercent(pj.simples.aliquotaEfetiva * 100, 2)}`,
      )
      setText('cpPjContador', signed(pj.contador))
      setText('cpCltBeneficios', plus(clt.beneficios.total))
      setText('cpPjCustos', signed(pj.custosPessoais.total))
      showRow(
        'cpRowCustos',
        pj.custosPessoais.total > 0 || clt.beneficios.total > 0,
      )
      setText('cpCltFgts', incluirFGTS ? plus(clt.fgts) : formatCurrency(0))
      setText(
        'cpFgtsNote',
        incluirFGTS
          ? 'patrimônio, sacado em casos previstos em lei'
          : `${formatCurrency(clt.fgts)} fora da soma`,
      )
      setText('cpCltTotal', formatCurrency(s.totalCLT))
      setText('cpPjTotal', formatCurrency(pj.liquido))

      // Detalhe do CLT.
      setText('cpCltSalarios', formatCurrency(clt.salarios.totalLiquido))
      setText(
        'cpCltSalariosNote',
        `11 × ${formatCurrency(clt.salarios.liquido)}; no mês das férias, o salário vira a remuneração das férias`,
      )
      setText('cpCltFerias', formatCurrency(clt.ferias.totalLiquido))
      setText(
        'cpCltFeriasNote',
        `${formatCurrency(clt.ferias.bruto)} brutos, tributados à parte`,
      )
      setText('cpClt13', formatCurrency(clt.decimoTerceiro.totalLiquido))
      setText('cpCltPlr', formatCurrency(clt.plr.totalLiquido))
      showRow('cpRowPlr', clt.plr.bruto > 0)
      setText('cpCltBeneficiosAno', formatCurrency(clt.beneficios.total))
      showRow('cpRowBeneficios', clt.beneficios.total > 0)
      setText('cpCltLiquido', formatCurrency(clt.liquido))

      // Detalhe do PJ.
      setText('cpPjProLabore', formatCurrency(pj.proLaboreAno.totalLiquido))
      setText(
        'cpPjProLaboreNote',
        `12 × ${formatCurrency(pj.proLabore)} brutos${pj.usouSugerido ? ' (sugestão)' : ''}, menos INSS de 11% e IRRF`,
      )
      setText('cpPjFatorR', formatPercent(pj.fatorR * 100, 2))
      setText(
        'cpPjFatorRNote',
        pj.anexoPedido === 'auto'
          ? `(pró-labore + CPP do DAS) ÷ faturamento; leva ao ${NOMES_ANEXO[pj.simples.anexo]}`
          : `não usado: atividade sempre no ${NOMES_ANEXO[pj.simples.anexo]}`,
      )
      setText('cpPjLucro', formatCurrency(pj.lucro))
      setText(
        'cpPjLucroNote',
        `${formatCurrency(pj.distribuicaoMensal)} por mês, isentos até ${formatCurrency(DIVIDENDOS.limiteMensal)}`,
      )
      setText('cpPjRetencao', signed(pj.retencaoDividendos))
      showRow('cpRowRetencao', pj.retencaoDividendos > 0)
      setText('cpPjCustosAno', signed(pj.custosPessoais.total))
      showRow('cpRowCustosPessoais', pj.custosPessoais.total > 0)
      setText('cpPjLiquido', formatCurrency(pj.liquido))

      // MEI.
      const cabe = resultadoMEI.cabe
      byId('cpMeiTable').hidden = !cabe
      setText('cpMeiExcesso', cabe ? '' : textoExcessoMEI(resultadoMEI))
      if (cabe) {
        setText('cpMeiCaption', `Como MEI (limite de ${resultadoMEI.ano})`)
        setText('cpMeiFaturamento', formatCurrency(resultadoMEI.faturamento))
        setText('cpMeiDas', signed(resultadoMEI.das))
        const notaDas =
          resultadoMEI.ano > resultadoMEI.anoDas
            ? `${resultadoMEI.meses} × ${formatCurrency(resultadoMEI.dasMensal)} (estimativa com DAS de ${resultadoMEI.anoDas})`
            : `${resultadoMEI.meses} × ${formatCurrency(resultadoMEI.dasMensal)}`
        setText('cpMeiDasNote', notaDas)
        setText('cpMeiCustos', signed(resultadoMEI.custosPessoais))
        showRow('cpRowMeiCustos', resultadoMEI.custosPessoais > 0)
        setText('cpMeiLiquido', formatCurrency(resultadoMEI.liquido))
        const diferenca = resultadoMEI.liquido - s.totalCLT
        setText(
          'cpMeiNote',
          diferenca >= 0
            ? `${formatCurrency(diferenca)} a mais que o CLT`
            : `${formatCurrency(-diferenca)} a menos que o CLT`,
        )
      }

      // Equilíbrio.
      const equilibrio = textoEquilibrio(s.equilibrio, pj.faturamento)
      setText('cpEquilibrioAno', equilibrio.ano)
      setText('cpEquilibrioMes', equilibrio.mes)
      setText('cpEquilibrioNote', equilibrio.nota)

      // O que você perde como PJ.
      const { perdas } = s
      setText('cpPerda13', formatCurrency(perdas.decimoTerceiro))
      setText('cpPerdaFerias', formatCurrency(perdas.ferias))
      setText('cpPerdaFgts', formatCurrency(perdas.fgts))
      setText('cpPerdaMulta', formatCurrency(perdas.multa))
      setText(
        'cpPerdaSeguro',
        `até 5 × ${formatCurrency(perdas.seguroDesemprego)}`,
      )

      setText('cpWarning', s.avisos.join(' '))

      empty.hidden = true
      result.style.display = 'block'

      scrollToResult(result)
    }

    form.addEventListener('reset', () => {
      showError(null)
      hideResult()
      setTimeout(() => {
        if (anoMei) {
          anoMei.value = String(anoMEIPadrao())
          const ano = lerAnoMEI(anoMei.value)
          atualizarOpcoesAbertura(ano)
          atualizarOpcoesInicioCustos(ano)
        }
        syncSugestao()
      })
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const value = (id) => byId(id).value
      const simulacao = simularCLTPJ({
        salario: value('cltSalario'),
        dependentes: value('cltDependentes'),
        beneficios: value('cltBeneficios'),
        planoCLT: value('cltPlano'),
        plr: value('cltPlr'),
        incluirFGTS: byId('cltFgts').checked,
        faturamento: value('pjFaturamento'),
        proLabore: value('pjProLabore'),
        contador: value('pjContador'),
        planoPJ: value('pjPlano'),
        previdencia: value('pjPrevidencia'),
        anexo: value('pjAnexo'),
        atividade: value('pjAtividade'),
        anoMEI: anoMei ? anoMei.value : MEI.ano,
        abertura: value('pjAbertura'),
        inicioCustos: value('pjInicioCustos'),
      })

      showError(simulacao.erro ?? null)
      if (simulacao.erro) hideResult()
      else display(simulacao)
    })

    const preencherTabela = (id, linhas) => {
      byId(id).replaceChildren(
        ...linhas.map((cells) => {
          const row = document.createElement('tr')
          for (const text of cells) {
            const cell = document.createElement('td')
            cell.textContent = text
            row.appendChild(cell)
          }
          return row
        }),
      )
    }
    preencherTabela('cpAnexoIII', linhasDoAnexo('III'))
    preencherTabela('cpAnexoV', linhasDoAnexo('V'))
    preencherTabela('cpPlrTable', linhasDaPLR())
    preencherTabela('cpMeiLimits', linhasDoMEI())
    if (typeof renderTaxTables === 'function') renderTaxTables(document)

    if (typeof initSteppers === 'function') initSteppers(form)
    syncSugestao()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(cltPjWebMCPTools())
    }
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cltPjWebMCPTools,
    simularCLTPJ,
    perdasComoPJ,
    avisosCLTPJ,
    mancheteCLTPJ,
    textoEquilibrio,
    textoExcessoMEI,
    linhasDoAnexo,
    linhasDaPLR,
    linhasDoMEI,
  }
}
