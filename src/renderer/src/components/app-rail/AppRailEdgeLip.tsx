import React from 'react'
import { cn } from '@/lib/class-names'

/**
 * The auto-hidden rail's left-edge hover target, marked by a slim pill so a hidden rail can be found. Decorative;
 * keyboard users reach the rail itself, which stays in the tab order.
 */
export function AppRailEdgeLip({
  active,
  handlers
}: {
  active: boolean
  handlers: Pick<React.HTMLAttributes<HTMLElement>, 'onPointerEnter' | 'onPointerLeave'>
}): React.JSX.Element {
  return (
    <div
      aria-hidden
      data-app-rail-edge-lip=""
      className={cn('absolute inset-y-0 left-0 z-30 w-2', !active && 'pointer-events-none')}
      {...handlers}
    >
      <span
        className={cn(
          'absolute top-1/2 left-0.5 h-10 w-[5px] -translate-y-1/2 rounded-full bg-muted-foreground/40 transition-opacity duration-200 motion-reduce:transition-none',
          !active && 'opacity-0'
        )}
      />
    </div>
  )
}
