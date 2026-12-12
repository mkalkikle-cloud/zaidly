/** Runs once per server instance before requests are handled (D-48). Node-only code lives in instrumentation-node. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
