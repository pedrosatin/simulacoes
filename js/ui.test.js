/**
 * @jest-environment jsdom
 */
const { initSteppers, stepValue } = require('./ui.js')

describe('initSteppers', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div class="stepper" data-stepper>
        <button type="button" data-step="-1">−</button>
        <input id="n" type="number" min="0" max="3" value="1">
        <button type="button" data-step="1">+</button>
      </div>`
    initSteppers(document)
  })

  const input = () => document.getElementById('n')
  const click = (step) =>
    document.querySelector(`[data-step="${step}"]`).click()

  it('should add and remove one per click', () => {
    click(1)
    expect(input().value).toBe('2')
    click(-1)
    click(-1)
    expect(input().value).toBe('0')
  })

  it('should stay within min and max', () => {
    click(-1)
    click(-1)
    expect(input().value).toBe('0')

    for (let i = 0; i < 5; i++) click(1)
    expect(input().value).toBe('3')
  })

  it('should not double the step when initialized twice', () => {
    initSteppers(document)
    click(1)
    expect(input().value).toBe('2')
  })

  it('should notify listeners of the input', () => {
    const onInput = jest.fn()
    input().addEventListener('input', onInput)
    click(1)
    expect(onInput).toHaveBeenCalledTimes(1)
  })
})

describe('stepValue', () => {
  it('should treat an empty or invalid value as zero', () => {
    const input = document.createElement('input')
    input.value = ''
    expect(stepValue(input, 1)).toBe(1)
    input.value = 'abc'
    expect(stepValue(input, -1)).toBe(-1)
  })
})
