// Shim for MACRO
declare const MACRO: { VERSION: string }
;(globalThis as any).MACRO = { VERSION: '0.0.1-local' }

process.on('uncaughtException', (e) => {
  process.stderr.write('UNCAUGHT: ' + e.message + '\n' + e.stack + '\n')
  process.exit(1)
})
process.on('unhandledRejection', (e: any) => {
  process.stderr.write('UNHANDLED: ' + (e?.message ?? e) + '\n' + (e?.stack ?? '') + '\n')
  process.exit(1)
})

process.stderr.write('Starting main...\n')
process.env.NODE_ENV = 'test'
process.env.ANTHROPIC_API_KEY = 'sk-test-key-fake'

const { main } = await import('./main.js')
process.stderr.write('main imported, calling...\n')
await main()
process.stderr.write('main returned\n')
