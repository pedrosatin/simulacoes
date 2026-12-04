// Declaração anual do IRPF: imposto nos modelos completo e simplificado, com
// o redutor anual da Lei 15.270/2025. Funções puras, no navegador (globais
// via <script>) e no Jest (module.exports), como js/financeiro.js.
// Usa roundToCents, de js/folha.js, carregado antes.
//
// Vale para a declaração de 2027, ano-calendário 2026. Ficam de fora o
// imposto mínimo das altas rendas (art. 16-A da Lei 9.250/1995), os
// rendimentos de tributação exclusiva (13º, PLR), o ganho de capital, os
// isentos, os rendimentos recebidos acumuladamente, o exterior, o carnê-leão
// e o livro-caixa.

// MANUTENÇÃO ANUAL: a Receita publica as tabelas do ano-calendário em
// https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas
// (uma página por ano). A cada ano, confira e atualize:
// - as faixas e as parcelas a deduzir da tabela progressiva anual;
// - a tabela de redução anual (Lei 9.250/1995, art. 11-A);
// - a dedução por dependente, o limite de instrução e o limite do desconto
//   simplificado (Lei 9.250/1995, arts. 8º e 10);
// - o texto de irpf/index.html, que cita o ano e os valores.
// Fonte de 2026: https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026

// Tabela progressiva anual do exercício 2027, ano-calendário 2026. Cada faixa
// vale até `ate` (inclusive); imposto = base × alíquota − dedução.
const TABELA_IRPF_ANUAL = {
  anoCalendario: 2026,
  exercicio: 2027,
  faixas: [
    { ate: 29145.6, aliquota: 0, deducao: 0 },
    { ate: 33919.8, aliquota: 0.075, deducao: 2185.92 },
    { ate: 45012.6, aliquota: 0.15, deducao: 4729.91 },
    { ate: 55976.16, aliquota: 0.225, deducao: 8105.85 },
    { ate: Infinity, aliquota: 0.275, deducao: 10904.66 },
  ],
}

// Redução do imposto anual (Lei 9.250/1995, art. 11-A, incluído pela Lei
// 15.270/2025). Olha para os rendimentos tributáveis sujeitos ao ajuste
// anual, não para a base de cálculo.
// - Até `isencaoAte`: redução de até `reducaoMaxima`, "de modo que o imposto
//   devido seja zero".
// - Até `limiteSuperior`: `parcelaFixa` − `coeficiente` × rendimentos.
// - Acima: sem redução (§ 2º).
// A redução nunca passa do imposto da tabela progressiva (§ 1º).
const REDUTOR_IRPF_ANUAL = {
  isencaoAte: 60000,
  reducaoMaxima: 2694.15,
  limiteSuperior: 88200,
  parcelaFixa: 8429.73,
  coeficiente: 0.095575,
}

// Deduções do ano-calendário 2026.
// - Dependente e instrução: Lei 9.250/1995, art. 8º, II, "c" e "b".
// - Desconto simplificado: art. 10, X (redação da Lei 15.270/2025).
// - PGBL: Lei 9.532/1997, art. 11, só para quem contribui à previdência
//   oficial (INSS ou regime próprio). O § 5º dispensa a exigência de quem
//   recebe aposentadoria ou pensão do INSS ou de regime próprio.
const DEDUCOES_IRPF = {
  dependente: 2275.08,
  instrucaoPorPessoa: 3561.5,
  simplificadoPercentual: 0.2,
  simplificadoLimite: 17640,
  pgblPercentual: 0.12,
}

/** Arredonda ao centavo (roundToCents, de js/folha.js), sem devolver -0. */
function arredondarCentavos(valor) {
  return roundToCents(valor) || 0
}

/** Valor finito e não negativo; o resto vira 0. */
function naoNegativo(valor) {
  const numero = Number(valor)
  return Number.isFinite(numero) && numero > 0 ? numero : 0
}

/** Faixa da tabela progressiva anual em que a base cai. */
function faixaAnual(base) {
  return TABELA_IRPF_ANUAL.faixas.find(({ ate }) => base <= ate)
}

/** Imposto pela tabela progressiva anual, antes do redutor. */
function impostoAnual(base) {
  const valor = naoNegativo(base)
  const { aliquota, deducao } = faixaAnual(valor)
  return Math.max(0, arredondarCentavos(valor * aliquota - deducao))
}

/**
 * Redução do imposto anual da Lei 15.270/2025 para quem teve `rendimentos`
 * tributáveis no ano e `imposto` calculado pela tabela progressiva. A
 * redução nunca passa do imposto (§ 1º).
 *
 * Em R$ 88.200,00 a fórmula dá R$ 0,015, mas a lei diz que a redução zera
 * "para rendimentos a partir de R$ 88.200,00": a partir daí, é zero.
 */
function redutorAnual(rendimentos, imposto) {
  const r = REDUTOR_IRPF_ANUAL
  const renda = naoNegativo(rendimentos)
  const teto = naoNegativo(imposto)

  let reducao = 0
  if (renda <= r.isencaoAte) reducao = r.reducaoMaxima
  else if (renda < r.limiteSuperior) {
    reducao = arredondarCentavos(r.parcelaFixa - r.coeficiente * renda)
  }
  return Math.min(teto, Math.max(0, reducao))
}

/** Base, imposto da tabela, redutor e imposto devido de um modelo. */
function apurar(rendimentos, deducoes) {
  const base = arredondarCentavos(Math.max(0, rendimentos - deducoes))
  const impostoTabela = impostoAnual(base)
  const redutor = redutorAnual(rendimentos, impostoTabela)
  return {
    rendimentos,
    deducoes,
    base,
    impostoTabela,
    redutor,
    impostoDevido: arredondarCentavos(impostoTabela - redutor),
    aliquota: faixaAnual(base).aliquota,
  }
}

/**
 * Modelo simplificado: 20% dos rendimentos tributáveis no lugar de todas as
 * deduções, até o limite anual.
 */
function modeloSimplificado({ rendimentos }) {
  const renda = naoNegativo(rendimentos)
  const d = DEDUCOES_IRPF
  const desconto = arredondarCentavos(
    Math.min(renda * d.simplificadoPercentual, d.simplificadoLimite),
  )
  return {
    modelo: 'simplificada',
    ...apurar(renda, desconto),
    desconto,
    descontoNoLimite: desconto === d.simplificadoLimite,
  }
}

/**
 * Modelo completo: as deduções legais, cada uma com o seu limite.
 *
 * - `previdencia`: INSS ou regime próprio, sem limite.
 * - `dependentes`: número inteiro de dependentes.
 * - `medicas`: despesas médicas, sem limite.
 * - `instrucao`: lista com a despesa de cada pessoa (titular e
 *   dependentes); cada uma vai até o limite por pessoa.
 * - `pensao`: pensão alimentícia judicial ou por escritura, sem limite.
 * - `pgbl`: previdência complementar (PGBL e Funpresp), até 12% dos
 *   rendimentos, e só para quem contribui à previdência oficial.
 * - `aposentado`: recebe aposentadoria ou pensão do INSS ou de regime
 *   próprio, o que dispensa essa contribuição para deduzir o PGBL.
 */
function modeloCompleto({
  rendimentos,
  previdencia = 0,
  dependentes = 0,
  medicas = 0,
  instrucao = [],
  pensao = 0,
  pgbl = 0,
  aposentado = false,
}) {
  const renda = naoNegativo(rendimentos)
  const d = DEDUCOES_IRPF
  const quantidade =
    Number.isInteger(dependentes) && dependentes > 0 ? dependentes : 0

  const instrucaoInformada = arredondarCentavos(
    instrucao.reduce((soma, valor) => soma + naoNegativo(valor), 0),
  )
  const instrucaoDedutivel = arredondarCentavos(
    instrucao.reduce(
      (soma, valor) =>
        soma + Math.min(naoNegativo(valor), d.instrucaoPorPessoa),
      0,
    ),
  )

  const previdenciaOficial = naoNegativo(previdencia)
  const pgblInformado = naoNegativo(pgbl)
  const pgblLimite = arredondarCentavos(renda * d.pgblPercentual)
  const podeDeduzirPgbl = previdenciaOficial > 0 || aposentado === true
  const pgblDedutivel = podeDeduzirPgbl
    ? Math.min(pgblInformado, pgblLimite)
    : 0

  const itens = {
    previdencia: previdenciaOficial,
    dependentes: arredondarCentavos(quantidade * d.dependente),
    medicas: naoNegativo(medicas),
    instrucao: instrucaoDedutivel,
    pensao: naoNegativo(pensao),
    pgbl: pgblDedutivel,
  }
  const total = arredondarCentavos(
    Object.values(itens).reduce((soma, valor) => soma + valor, 0),
  )

  return {
    modelo: 'completa',
    ...apurar(renda, total),
    itens,
    quantidadeDependentes: quantidade,
    instrucaoInformada,
    pgblInformado,
    pgblLimite,
    pgblSemPrevidencia: pgblInformado > 0 && !podeDeduzirPgbl,
  }
}

/**
 * Compara os dois modelos e aponta o de menor imposto devido; no empate,
 * a simplificada, mais simples de preencher.
 *
 * `saldo` é o IRRF retido menos o imposto devido no modelo recomendado:
 * positivo, restituição; negativo, imposto a pagar.
 */
function compararModelos(entrada) {
  const simplificada = modeloSimplificado(entrada)
  const completa = modeloCompleto(entrada)
  const irrf = naoNegativo(entrada.irrf)

  const empate = completa.impostoDevido === simplificada.impostoDevido
  const recomendado =
    completa.impostoDevido < simplificada.impostoDevido
      ? 'completa'
      : 'simplificada'
  const escolhido = recomendado === 'completa' ? completa : simplificada
  const saldoDe = (modelo) => arredondarCentavos(irrf - modelo.impostoDevido)

  return {
    simplificada: { ...simplificada, saldo: saldoDe(simplificada) },
    completa: { ...completa, saldo: saldoDe(completa) },
    irrf,
    recomendado,
    empate,
    economia: arredondarCentavos(
      Math.abs(completa.impostoDevido - simplificada.impostoDevido),
    ),
    saldo: saldoDe(escolhido),
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TABELA_IRPF_ANUAL,
    REDUTOR_IRPF_ANUAL,
    DEDUCOES_IRPF,
    impostoAnual,
    redutorAnual,
    modeloSimplificado,
    modeloCompleto,
    compararModelos,
  }
}
