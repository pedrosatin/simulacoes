// Calculadoras como ferramentas para agentes de IA do navegador (WebMCP).
// Spec: https://webmachinelearning.github.io/webmcp/ (document.modelContext).
// Em navegador sem suporte nada acontece e a página funciona como antes.
// Genérico: qualquer página pode carregar este arquivo antes do seu script.

/** O document.modelContext do documento, ou null sem suporte a WebMCP. */
function modelContextOf(doc) {
  const context = doc ? doc.modelContext : undefined
  return context && typeof context.registerTool === 'function' ? context : null
}

/**
 * Registra as ferramentas no document.modelContext. Uma ferramenta recusada
 * não impede as outras nem quebra a página: o erro vai para o console.
 * Resolve com os nomes das ferramentas registradas ([] sem suporte).
 */
function registerWebMCPTools(tools, doc = document) {
  const context = modelContextOf(doc)
  if (!context) return Promise.resolve([])

  const registrations = tools.map((tool) =>
    Promise.resolve()
      .then(() => context.registerTool(tool))
      .then(() => tool.name),
  )
  const registered = Promise.allSettled(registrations).then((results) =>
    results.flatMap((result, index) => {
      if (result.status === 'fulfilled') return [result.value]
      console.warn(`WebMCP: ${tools[index].name} não registrada`, result.reason)
      return []
    }),
  )

  // Pede ao agente que espere o registro antes de listar as ferramentas.
  // Método do Chrome 160+; versões anteriores seguem sem ele.
  if (typeof context.waitForToolsUntil === 'function') {
    try {
      context.waitForToolsUntil(registered)
    } catch (error) {
      console.warn('WebMCP: waitForToolsUntil falhou', error)
    }
  }

  return registered
}

/**
 * Entrada de uma ferramenta como objeto. O Chrome do origin trial chegou a
 * entregar os argumentos como texto JSON (descontinuado no Chrome 155).
 */
function toolInput(input) {
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input)
    } catch {
      throw new TypeError('Os argumentos da ferramenta não são um JSON válido.')
    }
  }
  if (input === undefined || input === null) return {}
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Os argumentos da ferramenta precisam ser um objeto.')
  }
  return input
}

const TOOL_SCHEMA_TYPES = {
  object: (value) =>
    value !== null && typeof value === 'object' && !Array.isArray(value),
  array: Array.isArray,
  number: Number.isFinite,
  integer: Number.isInteger,
  string: (value) => typeof value === 'string',
  boolean: (value) => typeof value === 'boolean',
}

function validateToolObject(schema, value, path) {
  const { properties = {}, required = [], additionalProperties } = schema
  for (const field of required) {
    if (!Object.hasOwn(value, field) || value[field] == null) {
      throw new TypeError(`${path}.${field} é obrigatório (required).`)
    }
  }

  const validated = { ...value }
  for (const [field, fieldValue] of Object.entries(value)) {
    const fieldPath = `${path}.${field}`
    if (Object.hasOwn(properties, field)) {
      // Campos opcionais vazios têm o mesmo efeito que campos omitidos.
      if (fieldValue == null) delete validated[field]
      else
        validated[field] = validateToolSchema(
          properties[field],
          fieldValue,
          fieldPath,
        )
    } else if (additionalProperties === false) {
      throw new TypeError(
        `${fieldPath} é um campo desconhecido (additionalProperties).`,
      )
    }
  }
  return validated
}

/**
 * Valida o subconjunto de JSON Schema usado pelas ferramentas. Devolve o
 * valor validado, com campos opcionais vazios removidos, sem alterar a entrada.
 */
function validateToolSchema(schema, value, path = '$') {
  const { type, minimum, maximum, exclusiveMinimum, format, pattern } = schema
  if (type && !TOOL_SCHEMA_TYPES[type](value)) {
    throw new TypeError(`${path} precisa ter o tipo ${type} (type).`)
  }
  if (schema.enum && !schema.enum.includes(value)) {
    throw new RangeError(
      `${path} precisa ser um de ${JSON.stringify(schema.enum)} (enum).`,
    )
  }
  if (typeof value === 'number') {
    if (minimum !== undefined && value < minimum) {
      throw new RangeError(
        `${path} precisa ser maior ou igual a ${minimum} (minimum).`,
      )
    }
    if (maximum !== undefined && value > maximum) {
      throw new RangeError(
        `${path} precisa ser menor ou igual a ${maximum} (maximum).`,
      )
    }
    if (exclusiveMinimum !== undefined && value <= exclusiveMinimum) {
      throw new RangeError(
        `${path} precisa ser maior que ${exclusiveMinimum} (exclusiveMinimum).`,
      )
    }
  }
  if (
    pattern &&
    typeof value === 'string' &&
    !new RegExp(pattern).test(value)
  ) {
    throw new RangeError(`${path} precisa corresponder a ${pattern} (pattern).`)
  }
  if (format === 'date' && typeof value === 'string') {
    if (
      value.length !== 10 ||
      Number.isNaN(parseISODateLocal(value).getTime())
    ) {
      throw new RangeError(
        `${path} precisa ser uma data válida no formato YYYY-MM-DD (format: date).`,
      )
    }
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((choice) => {
      try {
        validateToolSchema(choice, value, path)
        return true
      } catch (error) {
        if (!(error instanceof TypeError || error instanceof RangeError)) {
          throw error
        }
        return false
      }
    })
    if (matches.length !== 1) {
      throw new TypeError(
        `${path} precisa corresponder a uma única opção (oneOf).`,
      )
    }
  }
  if (type === 'object') return validateToolObject(schema, value, path)
  if (type === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      throw new RangeError(
        `${path} precisa de ao menos ${schema.minItems} itens (minItems).`,
      )
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      throw new RangeError(
        `${path} aceita até ${schema.maxItems} itens (maxItems).`,
      )
    }
    if (schema.items) {
      return value.map((item, index) =>
        validateToolSchema(schema.items, item, `${path}[${index}]`),
      )
    }
  }
  return value
}

/** Objeto fechado, com todos os campos obrigatórios por padrão. */
function toolObjectSchema(properties, required = Object.keys(properties)) {
  return { type: 'object', properties, required, additionalProperties: false }
}

/** Uma única taxa percentual, com o mesmo teto mensal do formulário. */
function toolJurosFinanciamentoSchema(tetoMensal) {
  const percentual = { type: 'number', minimum: 0 }
  const propriedades = {
    mensal_pct: { ...percentual, maximum: tetoMensal * 100 },
    anual_efetiva_pct: {
      ...percentual,
      maximum: taxaAnualDeMensal(tetoMensal) * 100,
    },
    anual_nominal_pct: { ...percentual, maximum: tetoMensal * 1200 },
  }
  return {
    ...toolObjectSchema(propriedades, []),
    description: 'Informe apenas uma das taxas de juros, em percentual.',
    oneOf: Object.keys(propriedades).map((campo) => ({
      type: 'object',
      required: [campo],
    })),
  }
}

function toolJurosFinanciamento({
  mensal_pct,
  anual_efetiva_pct,
  anual_nominal_pct,
}) {
  if (mensal_pct !== undefined) return { taxa: mensal_pct, periodo: 'mes' }
  return {
    taxa: anual_efetiva_pct ?? anual_nominal_pct,
    periodo: 'ano',
    convencao: anual_efetiva_pct === undefined ? 'nominal' : 'efetiva',
  }
}

function toolSerieSchema() {
  return toolObjectSchema(
    {
      valor_pct: { type: 'number' },
      fonte: { type: 'string', enum: ['informada', 'bcb', 'fallback'] },
      data: { type: 'string', pattern: '^\\d{2}/\\d{2}/\\d{4}$' },
    },
    ['valor_pct', 'fonte'],
  )
}

/**
 * Metadados do valor efetivamente usado, seguindo toolSerieSchema.
 * Recebe o formato de js/financeiro.js ({ valor, data, fallback }); quando
 * houver arredondamento, o chamador passa o valor arredondado da conta.
 */
function toolSerieUsada(informada, serie) {
  if (informada !== undefined)
    return { valor_pct: informada, fonte: 'informada' }
  return {
    valor_pct: serie.valor,
    fonte: serie.fallback ? 'fallback' : 'bcb',
    ...(!serie.fallback && { data: serie.data }),
  }
}

async function resolverToolSerie(informada, buscar, casas) {
  if (informada !== undefined) return toolSerieUsada(informada)
  const serie = await buscar()
  return toolSerieUsada(undefined, {
    ...serie,
    valor: asShown(serie.valor, casas),
  })
}

/** Aplica o inputSchema antes de chamar o cálculo da ferramenta. */
function defineWebMCPTool(tool) {
  return {
    ...tool,
    async execute(rawInput, ...args) {
      const input = validateToolSchema(tool.inputSchema, toolInput(rawInput))
      return tool.execute(input, ...args)
    },
  }
}

/** Arredonda como formatNumber, com o número de casas exibido na tela. */
function asShown(value, decimals = 2) {
  return parseLocaleNumber(formatNumber(value, decimals))
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    modelContextOf,
    registerWebMCPTools,
    toolInput,
    validateToolSchema,
    toolObjectSchema,
    toolJurosFinanciamentoSchema,
    toolJurosFinanciamento,
    toolSerieSchema,
    toolSerieUsada,
    resolverToolSerie,
    defineWebMCPTool,
    asShown,
  }
}

if (typeof window !== 'undefined') {
  window.registerWebMCPTools = registerWebMCPTools
  window.toolInput = toolInput
  window.validateToolSchema = validateToolSchema
  window.toolObjectSchema = toolObjectSchema
  window.toolJurosFinanciamentoSchema = toolJurosFinanciamentoSchema
  window.toolJurosFinanciamento = toolJurosFinanciamento
  window.toolSerieSchema = toolSerieSchema
  window.toolSerieUsada = toolSerieUsada
  window.resolverToolSerie = resolverToolSerie
  window.defineWebMCPTool = defineWebMCPTool
  window.asShown = asShown
}
