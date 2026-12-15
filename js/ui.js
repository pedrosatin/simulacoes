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

function initTabs(tabList, onSelect) {
  if (!tabList) return
  const tabs = [...tabList.querySelectorAll('[role="tab"]')]

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      for (const item of tabs) {
        const active = item === tab
        item.tabIndex = active ? 0 : -1
        item.setAttribute('aria-selected', String(active))
        item.classList.toggle('active', active)
        if (!onSelect) {
          document
            .getElementById(item.getAttribute('aria-controls'))
            .classList.toggle('active', active)
        }
      }
      onSelect?.(tab)
    })

    tab.addEventListener('keydown', (event) => {
      let nextIndex
      switch (event.key) {
        case 'ArrowLeft':
          nextIndex = (index - 1 + tabs.length) % tabs.length
          break
        case 'ArrowRight':
          nextIndex = (index + 1) % tabs.length
          break
        case 'Home':
          nextIndex = 0
          break
        case 'End':
          nextIndex = tabs.length - 1
          break
        default:
          return
      }

      event.preventDefault()
      tabs[nextIndex].click()
      tabs[nextIndex].focus()
    })
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { initSteppers, initTabs, stepValue }
}

if (typeof window !== 'undefined') {
  window.initSteppers = initSteppers
  window.initTabs = initTabs
}
