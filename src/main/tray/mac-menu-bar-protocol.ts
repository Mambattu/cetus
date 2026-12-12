import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import type { spawnProcess } from '@orca/process-host'
export type MenuBarAction = 'open' | 'settings' | 'updates' | 'quit-completely' | 'quit'
export type MenuBarItem = {
  id?: MenuBarAction
  label?: string
  toolTip?: string
  enabled?: boolean
  type?: 'separator'
}
export type MenuBarQACommand =
  | { operation: 'inspect' | 'tracking' }
  | { operation: 'invoke'; action: MenuBarAction }

export type MenuBarSnapshot = {
  images: { scale: number; png: string }[]
  template: boolean
  tooltip: string
  title: string
  menu: MenuBarItem[]
  /** Left click asks Orca for its panel and right click opens the menu; older helpers ignore it. */
  panel?: boolean
}
/** A pending state: its menu validates actions, and `build` encodes it only when it is actually sent. */
export type MenuBarState = { menu: MenuBarItem[]; build: () => MenuBarSnapshot }

export const FRAME_LIMIT = 256 * 1024
export const MENU_ITEM_LIMIT = 16
const ACTIONS = new Set(['open', 'settings', 'updates', 'quit-completely', 'quit'])
/** Screen points, top-left origin, as Electron's screen and Tray bounds use. */
export type MenuBarIconBounds = { x: number; y: number; width: number; height: number }
const COORDINATE_LIMIT = 100_000
const ICON_SIZE_LIMIT = 1_000

const inRange = (n: unknown, min: number, max: number): boolean =>
  typeof n === 'number' && n >= min && n <= max

function isIconBounds(value: unknown): value is MenuBarIconBounds {
  return (
    !!value &&
    typeof value === 'object' &&
    'x' in value &&
    'y' in value &&
    'width' in value &&
    'height' in value &&
    inRange(value.x, -COORDINATE_LIMIT, COORDINATE_LIMIT) &&
    inRange(value.y, -COORDINATE_LIMIT, COORDINATE_LIMIT) &&
    inRange(value.width, Number.MIN_VALUE, ICON_SIZE_LIMIT) &&
    inRange(value.height, Number.MIN_VALUE, ICON_SIZE_LIMIT)
  )
}

type Message =
  | { type: 'ready' }
  | { type: 'applied' | 'applying' | 'deferred' | 'pong'; id: number }
  | { type: 'action'; sequence: number; action: MenuBarAction }
  | { type: 'action'; sequence: number; action: 'panel'; bounds: MenuBarIconBounds }
  | { type: 'qa'; [key: string]: unknown }

/** Frames are bounded before parsing and actions have a closed command set. */
export class MenuBarOutput {
  private buffer = ''

  read(chunk: string): Message[] {
    this.buffer += chunk
    if (Buffer.byteLength(this.buffer) > FRAME_LIMIT) {
      throw new Error('Oversized menu bar output')
    }
    const messages: Message[] = []
    let newline: number
    while ((newline = this.buffer.indexOf('\n')) !== -1) {
      const message = JSON.parse(this.buffer.slice(0, newline))
      this.buffer = this.buffer.slice(newline + 1)
      if (
        !message ||
        typeof message !== 'object' ||
        !(
          message.type === 'ready' ||
          message.type === 'qa' ||
          ((message.type === 'applied' ||
            message.type === 'applying' ||
            message.type === 'deferred' ||
            message.type === 'pong') &&
            Number.isSafeInteger(message.id) &&
            message.id > 0) ||
          (message.type === 'action' &&
            Number.isSafeInteger(message.sequence) &&
            message.sequence > 0 &&
            (ACTIONS.has(message.action) ||
              (message.action === 'panel' && isIconBounds(message.bounds))))
        )
      ) {
        throw new Error('Invalid menu bar output')
      }
      messages.push(message)
    }
    return messages
  }
}

/** Only the startup-gated native QA seam has an outstanding request. */
export class MenuBarQARequest {
  private reply: {
    resolve: (value: unknown) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
  } | null = null

  request(send: () => void, timeout: () => void): Promise<unknown> {
    if (this.reply) {
      return Promise.reject(new Error('Menu bar QA request already pending'))
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(timeout, 30_000)
      timer.unref()
      this.reply = { resolve, reject, timer }
      send()
    })
  }

  resolve(value: unknown): void {
    if (!this.reply) {
      throw new Error('Unexpected menu bar QA response')
    }
    const reply = this.reply
    clearTimeout(reply.timer)
    this.reply = null
    reply.resolve(value)
  }

  reject(): void {
    if (!this.reply) {
      return
    }
    clearTimeout(this.reply.timer)
    this.reply.reject(new Error('Menu bar helper retired'))
    this.reply = null
  }
}

export type MenuBarProcessOptions = {
  onAction: (action: MenuBarAction) => void
  /** Left click on the icon of a helper sent `panel: true`. */
  onPanel?: (bounds: MenuBarIconBounds) => void
  onCreated?: () => void
  /** True once a helper shows the icon, false when that helper exits. */
  onOwnerChange?: (owned: boolean) => void
  /** 'fallback': the helper can't start, use the in-process icon; 'off': started helpers keep failing. */
  onUnavailable?: (reason: 'fallback' | 'off') => void
  spawn?: typeof spawnProcess
  qa?: boolean
  executable?: string
}

/** One helper process and what it has been sent and has applied. */
export type MenuBarGeneration = {
  child: ChildProcessWithoutNullStreams
  exited: Promise<void>
  retired: boolean
  ready: boolean
  output: MenuBarOutput
  sentRevision: number
  /** The last snapshot written to this helper; an equal one is not sent again. */
  sentText: string | null
  appliedRevision: number
  sequence: number
  probe: number | null
  /** The open menu holds the outstanding update; its UI thread still answers probes. */
  deferred: boolean
  hung: boolean
  started: number
}
