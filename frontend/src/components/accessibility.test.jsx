// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { Switch, Segmented } from './ui.tsx'
import BodyMap, { BodyMapLegend } from './BodyMap.tsx'
import { MUSCLES, muscleName } from '../lib/muscles.ts'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
})

async function render(el) {
  await act(async () => { root.render(el) })
}

describe('accessibility rendered-role seam', () => {
  it('shared switch exposes its visible label as its accessible name', async () => {
    await render(<Switch checked={false} onChange={() => {}} label="Sounds" />)
    const btn = container.querySelector('[role="switch"]')
    expect(btn).toBeTruthy()
    expect(btn.getAttribute('aria-label')).toBe('Sounds')
    expect(btn.getAttribute('aria-checked')).toBe('false')
  })

  it('a switch without a label or aria-label fails loudly instead of rendering bare', async () => {
    await expect(render(<Switch checked={false} onChange={() => {}} />)).rejects.toThrow(/bare switch/)
  })

  it('single-select group announces as a radiogroup with radio options', async () => {
    const onChange = vi.fn()
    await render(
      <Segmented
        label="Weight unit"
        options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]}
        value="kg"
        onChange={onChange}
      />,
    )
    const group = container.querySelector('[role="radiogroup"]')
    expect(group).toBeTruthy()
    expect(group.getAttribute('aria-label')).toBe('Weight unit')
    const radios = [...container.querySelectorAll('[role="radio"]')]
    expect(radios).toHaveLength(2)
    const names = radios.map(r => r.getAttribute('aria-label') || r.textContent.trim())
    expect(names).toEqual(['kg', 'lb'])
    expect(radios[0].getAttribute('aria-checked')).toBe('true')
    expect(radios[1].getAttribute('aria-checked')).toBe('false')
    await act(async () => {
      radios[1].dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledWith('lb')
  })

  it('body map gives each drawable muscle exactly one tab stop with activation; inert stays inert', async () => {
    const onMuscle = vi.fn()
    const DRAWN = MUSCLES
    await render(<BodyMap load={{}} onMuscle={onMuscle} />)
    const deadline = Date.now() + 3000
    let stops = []
    while (Date.now() < deadline) {
      await act(async () => { await new Promise(r => setTimeout(r, 25)) })
      stops = [...container.querySelectorAll('[tabindex="0"]')]
      if (stops.length > 0) {
        await act(async () => { await new Promise(r => setTimeout(r, 50)) })
        stops = [...container.querySelectorAll('[tabindex="0"]')]
        if (stops.length >= DRAWN.length) break
        const stable = [...container.querySelectorAll('[tabindex="0"]')].length
        if (stable === stops.length && Date.now() > deadline - 2000 && stable > 0) break
      }
    }
    stops = [...container.querySelectorAll('[tabindex="0"]')]
    expect(stops).toHaveLength(DRAWN.length)

    const labelled = [...container.querySelectorAll('[role="button"][aria-label]')]
    expect(labelled).toHaveLength(DRAWN.length)
    const labels = labelled.map(el => el.getAttribute('aria-label')).sort()
    const expected = DRAWN.map(slug => muscleName(slug)).sort()
    expect(labels).toEqual(expected)

    const inertInteractive = [...container.querySelectorAll('.bm-sil[tabindex], .bm-sil[role]')]
    expect(inertInteractive).toHaveLength(0)

    const first = labelled[0]
    const before = onMuscle.mock.calls.length
    await act(async () => {
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onMuscle.mock.calls.length).toBe(before + 1)
  })

  it('shades and selects each shoulder head on its own', async () => {
    const onMuscle = vi.fn()
    await render(<BodyMap load={{ 'front-delts': 0, 'side-delts': 10, 'rear-delts': 2 }} onMuscle={onMuscle} />)
    const deadline = Date.now() + 3000
    const head = name => container.querySelector(`[role="button"][aria-label="${name}"]`)
    while (!head('Rear delts') && Date.now() < deadline) {
      await act(async () => { await new Promise(r => setTimeout(r, 25)) })
    }
    const level = el => el.getAttribute('class').match(/\bl(\d)\b/)[1]
    expect(level(head('Side delts')), 'the trained level is shown only by the BodyMap color class').toBe('4')
    expect(level(head('Front delts')), 'the trained level is shown only by the BodyMap color class').toBe('0')
    expect(level(head('Rear delts')), 'the trained level is shown only by the BodyMap color class').not.toBe('4')
    expect(level(head('Rear delts')), 'the trained level is shown only by the BodyMap color class').not.toBe('0')
    for (const [name, slug] of [['Front delts', 'front-delts'], ['Side delts', 'side-delts'], ['Rear delts', 'rear-delts']]) {
      await act(async () => { head(name).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
      expect(onMuscle).toHaveBeenLastCalledWith(slug)
    }
  })

  it('names the static map by how many muscles carry load, ignoring zero load', async () => {
    await render(<BodyMap load={{ chest: 2, calves: 0 }} />)
    const deadline = Date.now() + 3000
    while (!container.querySelector('svg') && Date.now() < deadline) {
      await act(async () => { await new Promise(r => setTimeout(r, 25)) })
    }
    const names = [...container.querySelectorAll('[role="img"]')].map(el => el.getAttribute('aria-label'))
    expect(names).toContain('Trained muscles map (1 muscles trained)')

    await render(<BodyMap load={{ chest: 0 }} />)
    const emptyNames = [...container.querySelectorAll('[role="img"]')].map(el => el.getAttribute('aria-label'))
    expect(emptyNames).toContain('Trained muscles map')
    expect(emptyNames.some(n => n?.includes('muscles trained'))).toBe(false)
  })

  it('activates a muscle with Space, marks the selected one pressed, and ignores other keys', async () => {
    const onMuscle = vi.fn()
    await render(<BodyMap load={{}} onMuscle={onMuscle} selected="chest" />)
    const deadline = Date.now() + 3000
    const chest = () => container.querySelector('[role="button"][aria-label="Chest"]')
    while (!chest() && Date.now() < deadline) {
      await act(async () => { await new Promise(r => setTimeout(r, 25)) })
    }
    expect(chest()?.getAttribute('aria-pressed')).toBe('true')
    expect(chest()?.getAttribute('aria-hidden')).toBeNull()
    const interactiveHidden = container.querySelectorAll('path[aria-hidden="true"]').length
    expect(container.querySelector('[role="button"][aria-label="Calves"]')?.getAttribute('aria-pressed')).toBe('false')
    expect(container.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Body map')

    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true })
    await act(async () => { chest()?.dispatchEvent(space) })
    expect(space.defaultPrevented).toBe(true)
    expect(onMuscle).toHaveBeenCalledWith('chest')

    await act(async () => { chest()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true })) })
    expect(onMuscle).toHaveBeenCalledTimes(1)

    await render(<BodyMap load={{}} />)
    const staticHidden = container.querySelectorAll('path[aria-hidden="true"]').length
    expect(staticHidden).toBeLessThan(interactiveHidden)
  })

  it('labels the ends of the load legend', async () => {
    await render(<BodyMapLegend />)
    expect(container.textContent).toContain('Less')
    expect(container.textContent).toContain('More')
  })

  it('falls back to the male map for a body the paths do not have', async () => {
    const onMuscle = vi.fn()
    await render(<BodyMap load={{}} body="no-such-body" onMuscle={onMuscle} />)
    const deadline = Date.now() + 3000
    let stops = []
    while (Date.now() < deadline) {
      await act(async () => { await new Promise(r => setTimeout(r, 25)) })
      stops = [...container.querySelectorAll('[tabindex="0"]')]
      if (stops.length >= MUSCLES.length) break
    }
    expect(stops).toHaveLength(MUSCLES.length)
  })
})
