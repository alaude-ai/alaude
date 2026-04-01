// Shim for Bun build-time macros that are only available when bundling
// This must be loaded before main.tsx
(globalThis as any).MACRO = {
  VERSION: '0.0.1-local'
}
