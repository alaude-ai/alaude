#!/bin/bash
# Local Claude Code — run like: ./cc  or  ./cc -p "prompt"
cd "$(dirname "$0")"
exec bun run --define 'MACRO.VERSION="1.0.24"' run.ts "$@"
