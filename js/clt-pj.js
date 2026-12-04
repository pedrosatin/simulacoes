// CLT ou PJ: quanto sobra no ano como empregado CLT, como PJ no Simples
// Nacional (Anexo III ou V, pelo fator R) e como MEI. Funções puras, no
// navegador (globais via <script>) e no Jest (module.exports), como
// js/financeiro.js.
//
// Usa js/folha.js (INSS e IRRF mensais de 2026, com o redutor da Lei
// 15.270/2025) e js/fgts.js (depósito de 8%), carregados antes. As contas de
// INSS e IRRF do salário, das férias, do 13º e do pró-labore vêm de lá.
//
// Ficam de fora: CNAEs com regra própria, ISS municipal fora do DAS, Lucro
// Presumido, IRPF anual do sócio (inclusive o imposto mínimo das altas
// rendas, art. 16-A da Lei 9.250/1995) e pejotização irregular.

// MANUTENÇÃO ANUAL (todo janeiro, e quando sair lei nova):
// - Simples Nacional: faixas, alíquotas e parcelas a deduzir dos Anexos III e
//   V da LC 123/2006, na redação da LC 155/2016 (vigência 01/01/2018). A LC
//   214/2025 muda o Simples a partir de 2027 com a CBS e o IBS: confira antes
//   de virar o ano.
//   https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm
// - MEI: limite anual e mensal (art. 18-A, §§ 1º e 2º). A LC 238/2026 leva o
//   limite a R$ 110.000,00 em 2027 e a R$ 140.000,00 a partir de 2028.
//   https://www.planalto.gov.br/ccivil_03/leis/lcp/Lcp238.htm
// - DAS do MEI: 5% do salário mínimo (vem de inssTable, em js/folha.js) mais
//   R$ 1,00 de ICMS e R$ 5,00 de ISS (art. 18-A, § 3º, V).
// - PLR: tabela exclusiva da Receita (Lei 10.101/2000, art. 3º, § 5º).
//   https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026
// - Dividendos: retenção de 10% acima de R$ 50.000,00 por mês (Lei
//   9.250/1995, art. 6º-A, incluído pela Lei 15.270/2025).
//   https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15270.htm
// - Texto de clt-ou-pj/index.html, que cita os anos e os valores.

// Salário mínimo de 2026: o fim da primeira faixa do INSS (js/folha.js).
const SALARIO_MINIMO = inssTable[0].max
// Teto do salário de contribuição de 2026: o fim da última faixa do INSS.
const TETO_INSS = inssTable[inssTable.length - 1].max

// Simples Nacional de 2026 (LC 123/2006, art. 18 e Anexos III e V). Cada
// faixa vale até `ate` (inclusive) de receita bruta em 12 meses (RBT12).
const SIMPLES_NACIONAL = {
  ano: 2026,
  // Acima disso a empresa sai do Simples (art. 3º, II).
  limite: 4800000,
  // Acima disso o ISS e o ICMS saem do DAS (art. 13-A e art. 19).
  sublimite: 3600000,
  // Folha de 12 meses ÷ RBT12 a partir da qual as atividades do § 5º-I vão
  // para o Anexo III (§ 5º-J); abaixo, Anexo V (§ 5º-M).
  fatorRMinimo: 0.28,
  anexos: {
    III: [
      { ate: 180000, aliquota: 0.06, deduzir: 0 },
      { ate: 360000, aliquota: 0.112, deduzir: 9360 },
      { ate: 720000, aliquota: 0.135, deduzir: 17640 },
      { ate: 1800000, aliquota: 0.16, deduzir: 35640 },
      { ate: 3600000, aliquota: 0.21, deduzir: 125640 },
      { ate: 4800000, aliquota: 0.33, deduzir: 648000 },
    ],
    V: [
      { ate: 180000, aliquota: 0.155, deduzir: 0 },
      { ate: 360000, aliquota: 0.18, deduzir: 4500 },
      { ate: 720000, aliquota: 0.195, deduzir: 9900 },
      { ate: 1800000, aliquota: 0.205, deduzir: 17100 },
      { ate: 3600000, aliquota: 0.23, deduzir: 62100 },
      { ate: 4800000, aliquota: 0.305, deduzir: 540000 },
    ],
  },
}

// Contribuição do sócio sobre o pró-labore: 11%, até o teto, descontados pela
// empresa (Lei 8.212/1991, art. 21 e art. 30, § 4º; Lei 10.666/2003, art. 4º).
// A contribuição patronal (CPP) já está no DAS dos Anexos III e V.
const INSS_SOCIO = 0.11

// MEI em 2026 (LC 123/2006, art. 18-A). O limite proporcional vale para quem
// abriu no ano: R$ 6.750,00 por mês, contada a fração de mês como mês inteiro.
const MEI = {
  ano: 2026,
  limiteAnual: 81000,
  limiteMensal: 6750,
  // Excesso de até 20%: desenquadra só a partir de janeiro do ano seguinte
  // (§ 7º, III, "a"); acima de 20%, retroage a janeiro do ano do excesso, ou
  // ao início da atividade (§ 7º, III e IV, "b").
  tolerancia: 0.2,
  inssPercentual: 0.05,
  icms: 1,
  iss: 5,
  // LC 238/2026, art. 2º e art. 10: R$ 110.000,00 em 2027 (R$ 9.166,67 por
  // mês para quem abrir no ano) e R$ 140.000,00 a partir de 2028.
  proximos: [
    { ano: 2027, limiteAnual: 110000, limiteMensal: 9166.67 },
    { ano: 2028, limiteAnual: 140000, limiteMensal: 11666.67 },
  ],
}

// Retenção na fonte sobre lucros e dividendos pagos por uma mesma empresa a
// uma mesma pessoa física acima de R$ 50.000,00 no mês: 10% sobre o total
// (Lei 9.250/1995, art. 6º-A). A Receita aplica a regra também ao Simples
// Nacional (Perguntas e Respostas sobre altas rendas, questão 10).
const DIVIDENDOS = { limiteMensal: 50000, aliquota: 0.1 }

// Tabela exclusiva da PLR, vigente desde maio de 2025 e não reajustada para
// 2026. Imposto = PLR × alíquota − dedução; não há INSS nem FGTS.
const TABELA_PLR = [
  { ate: 8214.4, aliquota: 0, deducao: 0 },
  { ate: 9922.28, aliquota: 0.075, deducao: 616.08 },
  { ate: 13167, aliquota: 0.15, deducao: 1360.25 },
  { ate: 16380.38, aliquota: 0.225, deducao: 2347.78 },
  { ate: Infinity, aliquota: 0.275, deducao: 3166.8 },
]

const FATOR_R_SUGERIDO = SIMPLES_NACIONAL.fatorRMinimo
const CONTADOR_PADRAO = 300

/** Centavos sem -0. */
const centavos = (valor) => roundToCents(valor) || 0

/** Valor finito e não negativo; o resto vira 0. */
function naoNegativo(valor) {
  const numero = Number(valor)
  return Number.isFinite(numero) && numero > 0 ? numero : 0
}

/** Faixa do anexo para a RBT12, com o número da faixa (1 a 6). */
function faixaSimples(rbt12, anexo) {
  const faixas = SIMPLES_NACIONAL.anexos[anexo]
  if (!faixas) throw new RangeError(`Anexo desconhecido: ${anexo}`)
  const indice = faixas.findIndex(({ ate }) => rbt12 <= ate)
  return { ...faixas[indice], numero: indice + 1 }
}

/**
 * Alíquota efetiva e DAS anual de uma receita bruta de 12 meses no anexo
 * (LC 123/2006, art. 18, § 1º-A): (RBT12 × alíquota nominal − parcela a
 * deduzir) ÷ RBT12. Supõe a mesma receita todo mês, então o DAS do ano é a
 * receita do ano vezes a alíquota efetiva.
 */
function simplesNacional(rbt12, anexo) {
  if (!(rbt12 > 0) || !Number.isFinite(rbt12)) {
    throw new RangeError('Informe um faturamento maior que zero.')
  }
  if (rbt12 > SIMPLES_NACIONAL.limite) {
    throw new RangeError(
      'O faturamento passa do limite do Simples Nacional, de R$ 4,8 milhões por ano.',
    )
  }
  const faixa = faixaSimples(rbt12, anexo)
  const aliquotaEfetiva = (rbt12 * faixa.aliquota - faixa.deduzir) / rbt12
  return {
    anexo,
    faixa: faixa.numero,
    aliquotaNominal: faixa.aliquota,
    parcelaDeduzir: faixa.deduzir,
    aliquotaEfetiva,
    das: centavos(rbt12 * aliquotaEfetiva),
  }
}

/**
 * Fator R: folha de salários de 12 meses ÷ receita bruta de 12 meses (art.
 * 18, § 24). Com só o sócio, a folha é o pró-labore: a CPP vai no DAS e não
 * há FGTS sobre pró-labore.
 */
function fatorR(folha12, rbt12) {
  return rbt12 > 0 ? folha12 / rbt12 : 0
}

function anexoPeloFatorR(fator) {
  return fator >= SIMPLES_NACIONAL.fatorRMinimo ? 'III' : 'V'
}

/**
 * Pró-labore mensal que leva o fator R a 28%, arredondado para cima ao
 * centavo, e nunca abaixo do salário mínimo, o piso da contribuição.
 */
function proLaboreSugerido(faturamento) {
  const mensal =
    Math.ceil(
      Number(((faturamento * FATOR_R_SUGERIDO * 100) / 12).toFixed(6)),
    ) / 100
  return Math.max(SALARIO_MINIMO, mensal)
}

/** IRRF da PLR pela tabela exclusiva. */
function irrfPLR(valor) {
  const base = centavos(naoNegativo(valor))
  const faixa = TABELA_PLR.find(({ ate }) => base <= ate)
  return centavos(Math.max(0, base * faixa.aliquota - faixa.deducao))
}

/** Bruto, INSS, IRRF e líquido de uma verba, já em centavos. */
function verba(bruto, inss, irrf, vezes = 1) {
  const liquido = centavos(bruto - inss - irrf)
  return {
    bruto: centavos(bruto),
    inss: centavos(inss),
    irrf: centavos(irrf),
    liquido,
    vezes,
    totalBruto: centavos(bruto * vezes),
    totalLiquido: centavos(liquido * vezes),
  }
}

/**
 * Líquido do ano como CLT, com o ano inteiro trabalhado e 30 dias de férias:
 * - 11 salários líquidos: no mês das férias, o salário é trocado pela
 *   remuneração das férias;
 * - férias + 1/3, com INSS e IRRF à parte do salário;
 * - 13º, com INSS próprio e IRRF exclusivo na fonte;
 * - PLR pela tabela exclusiva, sem INSS;
 * - benefícios informados por mês (VR/VA e plano de saúde pago pela
 *   empresa), sem imposto, contados nos 12 meses;
 * - FGTS de 8% sobre salários, férias + 1/3 e 13º, à parte: é patrimônio,
 *   não dinheiro na mão.
 */
function liquidoAnualCLT({
  salario,
  dependentes = 0,
  beneficios = 0,
  planoSaude = 0,
  plr = 0,
}) {
  const bruto = centavos(naoNegativo(salario))
  const mes = calculateNetSalary({
    grossSalary: bruto,
    dependents: dependentes,
    healthPlan: 0,
    mealVoucher: 0,
    transportVoucher: 0,
    otherDeductions: 0,
  })
  const salarios = verba(bruto, mes.inss.value, mes.irrf.value, 11)

  const brutoFerias = centavos((bruto * 4) / 3)
  const ferias = calculateWithholding(brutoFerias, dependentes)
  const verbaFerias = verba(brutoFerias, ferias.inss.value, ferias.irrf.value)

  const decimo = calculateWithholding(bruto, dependentes)
  const verba13 = verba(bruto, decimo.inss.value, decimo.irrf.value)

  const brutoPLR = centavos(naoNegativo(plr))
  const verbaPLR = verba(brutoPLR, 0, irrfPLR(brutoPLR))

  const beneficiosAno = {
    alimentacao: centavos(naoNegativo(beneficios) * 12),
    planoSaude: centavos(naoNegativo(planoSaude) * 12),
  }
  beneficiosAno.total = centavos(
    beneficiosAno.alimentacao + beneficiosAno.planoSaude,
  )

  const fgts = centavos(
    depositoMensal(bruto).fgts * 11 +
      depositoMensal(brutoFerias).fgts +
      depositoMensal(bruto).fgts,
  )

  const dinheiro = centavos(
    salarios.totalLiquido +
      verbaFerias.totalLiquido +
      verba13.totalLiquido +
      verbaPLR.totalLiquido,
  )
  return {
    salario: bruto,
    salarios,
    ferias: verbaFerias,
    decimoTerceiro: verba13,
    plr: verbaPLR,
    beneficios: beneficiosAno,
    fgts,
    // Dinheiro na conta: salários, férias, 13º e PLR.
    dinheiro,
    // Dinheiro mais os benefícios, sem o FGTS.
    liquido: centavos(dinheiro + beneficiosAno.total),
    // Tudo, com o FGTS.
    comFGTS: centavos(dinheiro + beneficiosAno.total + fgts),
  }
}

/** INSS de 11% e IRRF da tabela mensal sobre o pró-labore de um mês. */
function retencaoProLabore(proLabore, dependentes = 0) {
  const inss = centavos(Math.min(proLabore, TETO_INSS) * INSS_SOCIO)
  const base = Math.max(0, calculateIRRFBase(proLabore, inss, dependentes, 0))
  const irrf = centavos(calculateIRRF(base, proLabore))
  return { inss, irrf, liquido: centavos(proLabore - inss - irrf) }
}

/**
 * Líquido do ano como PJ no Simples Nacional, com só o sócio e a mesma
 * receita todo mês.
 * - proLabore: mensal; vazio usa o sugerido (fator R de 28%).
 * - anexo: 'auto' pelo fator R, ou 'III' ou 'V' para atividade fora dele.
 * - contador: mensal, pago pela empresa.
 * - planoSaude e previdencia: mensais, pagos pela pessoa.
 *
 * O lucro que sobra na empresa é distribuído em 12 parcelas iguais, isentas
 * (LC 123/2006, art. 14). Acima de R$ 50.000,00 no mês, a empresa retém 10%
 * sobre o total (Lei 9.250/1995, art. 6º-A).
 */
function liquidoAnualPJ({
  faturamento,
  proLabore = null,
  anexo = 'auto',
  dependentes = 0,
  contador = CONTADOR_PADRAO,
  planoSaude = 0,
  previdencia = 0,
}) {
  const receita = centavos(naoNegativo(faturamento))
  const sugerido = proLaboreSugerido(receita)
  const retirada =
    proLabore === null || proLabore === undefined
      ? sugerido
      : centavos(naoNegativo(proLabore))
  const folha = centavos(retirada * 12)
  const fator = fatorR(folha, receita)
  const anexoUsado = anexo === 'auto' ? anexoPeloFatorR(fator) : anexo
  const simples = simplesNacional(receita, anexoUsado)

  const mes = retencaoProLabore(retirada, dependentes)
  const contadorAno = centavos(naoNegativo(contador) * 12)
  const lucro = centavos(receita - simples.das - folha - contadorAno)

  // Lucro negativo: a empresa não tem o que distribuir e a pessoa cobre a
  // diferença do próprio bolso.
  const distribuicaoMensal = lucro > 0 ? lucro / 12 : 0
  const retencaoMensal =
    distribuicaoMensal > DIVIDENDOS.limiteMensal
      ? centavos(distribuicaoMensal * DIVIDENDOS.aliquota)
      : 0
  const retencaoDividendos = centavos(retencaoMensal * 12)

  const custosPessoais = {
    planoSaude: centavos(naoNegativo(planoSaude) * 12),
    previdencia: centavos(naoNegativo(previdencia) * 12),
  }
  custosPessoais.total = centavos(
    custosPessoais.planoSaude + custosPessoais.previdencia,
  )

  const proLaboreAno = verba(retirada, mes.inss, mes.irrf, 12)
  const liquido = centavos(
    proLaboreAno.totalLiquido +
      lucro -
      retencaoDividendos -
      custosPessoais.total,
  )
  return {
    faturamento: receita,
    proLabore: retirada,
    proLaboreSugerido: sugerido,
    usouSugerido: retirada === sugerido,
    fatorR: fator,
    anexoPedido: anexo,
    simples,
    proLaboreAno,
    contador: contadorAno,
    lucro,
    distribuicaoMensal: centavos(distribuicaoMensal),
    retencaoDividendos,
    custosPessoais,
    liquido,
  }
}

/**
 * Enquadramento e líquido do ano como MEI em 2026.
 * - atividade: 'servicos' (ISS), 'comercio' (ICMS) ou 'ambos'.
 * - mesAbertura: 1 a 12 se o MEI abriu em 2026; vazio se abriu antes.
 *
 * Fora do limite, `cabe` é false e `excesso` diz se passou em até 20% ou
 * mais; o líquido fica null.
 */
function mei({
  faturamento,
  atividade = 'servicos',
  mesAbertura = null,
  planoSaude = 0,
  previdencia = 0,
}) {
  const receita = centavos(naoNegativo(faturamento))
  const meses = mesAbertura ? 13 - mesAbertura : 12
  const limite = mesAbertura ? MEI.limiteMensal * meses : MEI.limiteAnual
  const inss = centavos(SALARIO_MINIMO * MEI.inssPercentual)
  const icms = atividade === 'servicos' ? 0 : MEI.icms
  const iss = atividade === 'comercio' ? 0 : MEI.iss
  const dasMensal = centavos(inss + icms + iss)
  const das = centavos(dasMensal * meses)

  const excedente = centavos(Math.max(0, receita - limite))
  const percentualExcesso = excedente / limite
  let excesso = null
  if (excedente > 0) {
    excesso = percentualExcesso <= MEI.tolerancia ? 'ate20' : 'acima20'
  }
  const custosPessoais = centavos(
    (naoNegativo(planoSaude) + naoNegativo(previdencia)) * 12,
  )

  return {
    faturamento: receita,
    meses,
    limite,
    limiteTolerancia: centavos(limite * (1 + MEI.tolerancia)),
    dasMensal,
    inssMensal: inss,
    das,
    cabe: excedente === 0,
    excedente,
    percentualExcesso,
    excesso,
    custosPessoais,
    liquido: excedente === 0 ? centavos(receita - das - custosPessoais) : null,
  }
}

// Passo da busca em grade do faturamento de equilíbrio, em reais.
const PASSO_EQUILIBRIO = 1000

/**
 * Menor faturamento anual, ao centavo, cujo líquido como PJ (opções de
 * liquidoAnualPJ, menos o faturamento) alcança `alvo`. Devolve null se nem o
 * limite do Simples alcança.
 *
 * O líquido do PJ nem sempre cresce com o faturamento: com pró-labore fixo,
 * o fator R pode cair abaixo de 28% e levar ao Anexo V; e a retenção dos
 * dividendos começa sobre o total quando a parcela passa de R$ 50.000,00.
 * Por isso a busca anda em passos de R$ 1.000,00 até o primeiro faturamento
 * que alcança o alvo e só então faz a bisseção, entre ele e o passo anterior.
 */
function faturamentoEquilibrio(alvo, opcoes = {}) {
  if (!(alvo > 0)) return 0
  const liquido = (receita) =>
    liquidoAnualPJ({ ...opcoes, faturamento: receita }).liquido
  const alcanca = (receita) => liquido(receita) >= alvo

  const limite = SIMPLES_NACIONAL.limite
  let anterior = 0
  let atual = PASSO_EQUILIBRIO
  while (!alcanca(atual)) {
    if (atual >= limite) return null
    anterior = atual
    atual = Math.min(atual + PASSO_EQUILIBRIO, limite)
  }

  // Bisseção em centavos: `baixo` não alcança, `alto` alcança.
  let baixo = Math.round(anterior * 100)
  let alto = Math.round(atual * 100)
  while (alto - baixo > 1) {
    const meio = Math.floor((baixo + alto) / 2)
    if (meio > 0 && alcanca(meio / 100)) alto = meio
    else baixo = meio
  }
  return alto / 100
}

/**
 * Comparação completa. `clt` vai para liquidoAnualCLT, `pj` para
 * liquidoAnualPJ e mei() (atividade e mesAbertura em `pj`). Com
 * `incluirFGTS`, o FGTS entra no total do CLT.
 */
function compararCLTePJ({ clt, pj, incluirFGTS = true }) {
  const resultadoCLT = liquidoAnualCLT(clt)
  const opcoesPJ = { ...pj, dependentes: clt.dependentes ?? 0 }
  const resultadoPJ = liquidoAnualPJ(opcoesPJ)
  const resultadoMEI = mei({
    faturamento: pj.faturamento,
    atividade: pj.atividade,
    mesAbertura: pj.mesAbertura,
    planoSaude: pj.planoSaude,
    previdencia: pj.previdencia,
  })

  const alvo = incluirFGTS ? resultadoCLT.comFGTS : resultadoCLT.liquido
  const diferenca = centavos(resultadoPJ.liquido - alvo)
  const { faturamento: _faturamento, ...semFaturamento } = opcoesPJ
  return {
    clt: resultadoCLT,
    pj: resultadoPJ,
    mei: resultadoMEI,
    incluirFGTS,
    totalCLT: alvo,
    diferenca,
    diferencaMensal: centavos(diferenca / 12),
    melhor: diferenca > 0 ? 'pj' : diferenca < 0 ? 'clt' : 'empate',
    equilibrio: faturamentoEquilibrio(alvo, semFaturamento),
  }
}

const cltPJ = {
  SALARIO_MINIMO,
  TETO_INSS,
  SIMPLES_NACIONAL,
  INSS_SOCIO,
  MEI,
  DIVIDENDOS,
  TABELA_PLR,
  FATOR_R_SUGERIDO,
  CONTADOR_PADRAO,
  faixaSimples,
  simplesNacional,
  fatorR,
  anexoPeloFatorR,
  proLaboreSugerido,
  irrfPLR,
  liquidoAnualCLT,
  retencaoProLabore,
  liquidoAnualPJ,
  mei,
  faturamentoEquilibrio,
  compararCLTePJ,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = cltPJ
}

if (typeof window !== 'undefined') {
  Object.assign(window, cltPJ)
}
