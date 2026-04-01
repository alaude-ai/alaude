process.env.NODE_ENV = 'test'  // Bypass the config gate for testing
import { main } from './main.js'
console.error('Calling main()...')
await main()
console.error('main() returned')
