// Inject MACRO global before main is imported
(globalThis as any).MACRO = { VERSION: '0.0.1-local' }
process.env.NODE_ENV = 'test'
import { main } from './main.js'
await main()
