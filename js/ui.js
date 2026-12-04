// Comportamento dos componentes de assets/global.css que precisam de JS.
// Genérico: qualquer página pode carregar este arquivo.

/**
 * Stepper − [n] +: cada botão com `data-step` soma o passo ao input
 * numérico do mesmo `[data-stepper]`, respeitando `min` e `max`. Dispara
 * `input` e `change` para quem escuta o campo.
 */
function initSteppers(root = document) {
  root.querySelectorAll('[data-stepper]').forEach((stepper) => {
    const input = stepper.querySelector('input')
    // Chamar de novo não duplica os listeners.
    if (!input || stepper.dataset.stepperReady) return
    stepper.dataset.stepperReady = 'true'

    stepper.querySelectorAll('[data-step]').forEach((button) => {
      button.addEventListener('click', () => {
        input.value = String(stepValue(input, Number(button.dataset.step)))
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
    })
  })
}

/** Próximo valor do input somando `step`, preso entre `min` e `max`. */
function stepValue(input, step) {
  const current = parseInt(input.value, 10) || 0
  const min = input.min === '' ? -Infinity : Number(input.min)
  const max = input.max === '' ? Infinity : Number(input.max)
  return Math.min(max, Math.max(min, current + step))
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { initSteppers, stepValue }
}

if (typeof window !== 'undefined') {
  window.initSteppers = initSteppers
}
