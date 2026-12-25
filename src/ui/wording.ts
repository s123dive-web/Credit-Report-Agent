/** The AI's wording for one letter arrives in phase 3. Until then every letter uses the template. */
export function useWording(...args: unknown[]): { busy: boolean; cancel: () => void } {
  void args;
  return { busy: false, cancel: () => {} };
}
