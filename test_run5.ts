;(globalThis as any).MACRO = { VERSION: '0.0.1-local' }
process.env.NODE_ENV = 'test'
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-fake-key'

process.on('uncaughtException', (e) => {
  process.stderr.write('UNCAUGHT: ' + e.message + '\n')
  process.stderr.write(e.stack + '\n')
})
process.on('unhandledRejection', (e: any) => {
  process.stderr.write('UNHANDLED: ' + String(e?.message ?? e) + '\n')
  if (e?.stack) process.stderr.write(e.stack + '\n')
})
process.on('exit', (code) => {
  process.stderr.write('EXIT with code: ' + code + '\n')
})

// Simulate -p "echo hello" args
process.argv = [process.argv[0]!, 'main.tsx', '-p', 'what is 2+2? reply with just the number']

const { main } = await import('./main.js')
process.stderr.write('main loaded, calling...\n')
await main()
process.stderr.write('main done\n')
