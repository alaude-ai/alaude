#!/bin/bash
# Run Claude Code source locally
# Usage: ./run_local.sh -p "your prompt"
#    or: ./run_local.sh  (for interactive TUI mode)

export ANTHROPIC_API_KEY="${ANTHROPIC_API_KEY:-}"
export NODE_ENV=test

bun run --define 'MACRO.VERSION="0.0.1-local"' main.tsx "$@"
