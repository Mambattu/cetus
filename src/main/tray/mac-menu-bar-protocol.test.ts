import { expect, it } from 'vitest'
import { MenuBarOutput } from './mac-menu-bar-protocol'

const panel = (bounds: unknown): string =>
  `${JSON.stringify({ type: 'action', sequence: 1, action: 'panel', bounds })}\n`

it('admits a panel click only with finite, bounded icon bounds', () => {
  const bounds = { x: 1200, y: 0, width: 38, height: 24 }
  expect(new MenuBarOutput().read(panel(bounds))).toEqual([
    { type: 'action', sequence: 1, action: 'panel', bounds }
  ])
  for (const bad of [
    undefined,
    { x: 1200, y: 0, width: 38 },
    { x: '1200', y: 0, width: 38, height: 24 },
    { x: 1200, y: 0, width: 0, height: 24 },
    { x: 1e9, y: 0, width: 38, height: 24 },
    { x: 1200, y: 0, width: 38, height: 5000 }
  ]) {
    expect(() => new MenuBarOutput().read(panel(bad))).toThrow('Invalid menu bar output')
  }
})
