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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { modelContextOf, registerWebMCPTools, toolInput }
}

if (typeof window !== 'undefined') {
  window.registerWebMCPTools = registerWebMCPTools
  window.toolInput = toolInput
}
