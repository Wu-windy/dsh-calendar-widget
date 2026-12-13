/**
 * Host half of `dsh-calendar-widget`.
 *
 * The calendar is page state: it lives in the browser's `localStorage` so the
 * widget keeps working in both the Web page and the Desktop renderer, neither
 * of which exposes a supported Client -> Host channel to an installed bundle
 * (only generated Typert Remote namespaces of shipped assemblies are
 * client-callable). The Host half therefore carries no durable data. It exists
 * so the Loader can mount the row and Client Modules can serve `./client`, and
 * it anchors the plugin lifecycle with `ctx.effect` for a future Host-side
 * mirror of the same store.
 */

/** Minimal Host context surface used by this plugin half. */
export interface HostContext {
  /**
   * Register one resource owned by this plugin's fiber.
   * @param callback - registers the resource and returns its cleanup.
   * @param label - diagnostic label shown in Cordis effect listings.
   * @returns the disposer of the registered effect.
   */
  effect(callback: () => (() => void) | void, label?: string): () => void
}

/** Plugin name reported by the Cordis loader. */
export const name = 'dsh-calendar-widget'

/**
 * Mount the Host half of the bundle.
 * @param ctx - the plugin's Host context.
 */
export function apply(ctx: HostContext): void {
  // No Host resource yet: the browser half owns the store, its timer, and its
  // window listeners. Keep one lifecycle anchor so unloading stays observable
  // and a future Host mirror has an obvious home.
  ctx.effect(() => () => {}, 'calendar-widget: host lifecycle')
}
