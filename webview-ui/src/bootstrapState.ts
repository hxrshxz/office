export type BootstrapViewState = 'loading' | 'failure' | 'ready';

export function getBootstrapViewState(state: {
  layoutReady: boolean;
  bootstrapError: string | null;
}): BootstrapViewState {
  if (state.bootstrapError) {
    return 'failure';
  }

  if (!state.layoutReady) {
    return 'loading';
  }

  return 'ready';
}
