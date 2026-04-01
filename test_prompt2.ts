;(globalThis as any).MACRO = { VERSION: '0.0.1-local' }
process.env.NODE_ENV = 'test'
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-fake-key'
process.argv = [process.argv[0]!, 'main.tsx', '-p', 'name 5 fruits, one per line']
process.on('uncaughtException', (e) => { process.stderr.write('ERROR: ' + e.message + '\n') })
process.on('unhandledRejection', (e: any) => { process.stderr.write('REJECTED: ' + String(e?.message ?? e) + '\n') })
const { main } = await import('./main.js')
await main()
