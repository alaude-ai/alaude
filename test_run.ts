console.error('test_run.ts starting...')
try {
  const { getGlobalConfig } = await import('./utils/config.js')
  console.error('config module loaded')
  const config = getGlobalConfig()
  console.error('config:', JSON.stringify(config).slice(0, 200))
} catch (e) {
  console.error('ERROR:', e)
}
