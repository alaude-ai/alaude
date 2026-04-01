;(globalThis as any).MACRO = { VERSION: '1.0.24' }
process.env.CLAUDE_CONFIG_DIR = `${process.env.HOME}/claude-local-src`
process.env.NODE_ENV = 'test'
// Set your API keys via environment variables or a .env file
// process.env.ANTHROPIC_API_KEY = 'sk-ant-...'  // or: export ANTHROPIC_API_KEY=...
// process.env.OPENAI_API_KEY = 'sk-proj-...'     // or: export OPENAI_API_KEY=...
// process.env.GEMINI_API_KEY  = 'AIza...'
process.env.CLAUBBIT = '1'  // Skip trust dialog (workspace is pre-trusted)
process.env.CLAUDE_CODE_FORCE_FULL_LOGO = '1'  // Always show full welcome panel (not condensed)
process.env.DISABLE_VCR = '1'  // Disable VCR fixture system (we use real APIs)
process.env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS = '1'  // Prevent scope:global in cache_control (causes 400)
// process.env.ANTHROPIC_DEFAULT_SONNET_MODEL = 'gpt-5.4'  // uncomment to use OpenAI instead
process.env.CLAUDE_CODE_SYNTAX_HIGHLIGHT = '0'  // color-diff-napi native module broken in this build — disable syntax highlighting
// Override entrypoint — inherited 'claude-desktop' from Claude Desktop makes
// isManagedOAuthContext()=true, which forces OAuth and ignores ANTHROPIC_API_KEY.
process.env.CLAUDE_CODE_ENTRYPOINT = 'cli'
// Clear OAuth token inherited from Claude Desktop — we use ANTHROPIC_API_KEY instead.
// Having both causes an "Auth conflict" warning and unexpected behavior.
delete process.env.CLAUDE_CODE_OAUTH_TOKEN

const { main } = await import('./main.js')
await main()
