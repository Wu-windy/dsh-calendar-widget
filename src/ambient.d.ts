/**
 * Ambient declarations for the two browser modules this bundle requires from
 * the host module table. The plugin ships no npm dependencies: `react` and
 * `react-dom` are seeded by the Web shell (the same modules the shipped Client
 * packages require), so only the surface used here is declared.
 */
declare module 'react' {
  export type ReactNode = unknown

  export interface ReactElement {
    readonly type: unknown
  }

  export interface CSSProperties {
    [key: string]: string | number | undefined
  }

  export function createElement(
    type: unknown,
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ): ReactElement

  export function useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void]

  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void

  export function useRef<T>(initial: T): { current: T }

  export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T

  export function useId(): string

  export function useSyncExternalStore<T>(
    subscribe: (listener: () => void) => () => void,
    getSnapshot: () => T,
  ): T

  export const Fragment: unknown
}

declare module 'react-dom' {
  export function createPortal(children: unknown, container: Element): unknown
}
