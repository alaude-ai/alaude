# alaude

**Claude Code, with every model.**

alaude is a powerful AI coding assistant that runs in your terminal — built on Claude Code, extended to work with any LLM. Use Anthropic Claude, OpenAI GPT, OpenAI o-series reasoning models, or Google Gemini — all from one tool, with full tool-calling support.

---

## Features

- **Multi-provider** — Switch between Anthropic, OpenAI, and Gemini with a single env var
- **Full tool calling** — Function calling works across all providers (GPT-4o, GPT-5, o3, o4-mini, etc.)
- **Reasoning models** — `reasoning_effort` automatically mapped for o1/o3/o4-series models
- **Streaming** — Real-time token streaming with accurate usage counts for all providers
- **Terminal UI** — Beautiful, fast Ink-based TUI (same as Claude Code)
- **Agentic** — File editing, bash execution, web search, multi-step tasks
- **Fast** — Runs on Bun for near-instant startup

---

## Installation

### Prerequisites

- [Bun](https://bun.sh) >= 1.0
- Node.js >= 18 (for some native modules)
- At least one API key (Anthropic, OpenAI, or Gemini)

### Quick Start

```bash
# Clone the repo
git clone https://github.com/yourusername/alaude.git
cd alaude

# Install dependencies
bun install

# Set your API key(s)
export ANTHROPIC_API_KEY="sk-ant-..."
export OPENAI_API_KEY="sk-proj-..."

# Run
./cc
```

---

## Configuration

alaude is configured via environment variables. You can set these in your shell profile or in a `.env` file.

### API Keys

| Variable | Provider |
|---|---|
| `ANTHROPIC_API_KEY` | Anthropic (Claude models) |
| `OPENAI_API_KEY` | OpenAI (GPT + o-series) |
| `GEMINI_API_KEY` | Google Gemini |

### Model Selection

```bash
# Use a specific model (default: claude-sonnet)
export ANTHROPIC_DEFAULT_SONNET_MODEL="gpt-4o"

# Available examples:
# Anthropic:  claude-opus-4-5, claude-sonnet-4-5
# OpenAI:     gpt-4o, gpt-4o-mini, gpt-5, gpt-5.4
# Reasoning:  o1, o3, o3-mini, o4-mini
# Gemini:     gemini-2.0-flash, gemini-1.5-pro
```

### Model Routing

alaude automatically routes requests to the right provider based on model name:

| Model prefix | Provider |
|---|---|
| `gpt-*` | OpenAI |
| `o1`, `o3`, `o4*` | OpenAI (with reasoning_effort) |
| `gemini-*` | Google Gemini |
| anything else | Anthropic |

---

## Usage

### Start a session

```bash
./cc
```

### One-shot command

```bash
./cc -p "refactor this function to use async/await"
```

### With a specific model

```bash
ANTHROPIC_DEFAULT_SONNET_MODEL=gpt-4o ./cc
```

### Pipe input

```bash
cat error.log | ./cc -p "what caused this error?"
```

---

## Providers

### Anthropic (Claude)

The default provider. All Claude models are supported including the latest claude-opus and claude-sonnet versions.

```bash
export ANTHROPIC_API_KEY="sk-ant-..."
```

### OpenAI (GPT + o-series)

Full tool calling, streaming, and vision support. Reasoning effort is automatically configured for o-series models.

```bash
export OPENAI_API_KEY="sk-proj-..."
export ANTHROPIC_DEFAULT_SONNET_MODEL="gpt-4o"
```

**Supported models:** `gpt-4o`, `gpt-4o-mini`, `gpt-5`, `o1`, `o3`, `o3-mini`, `o4-mini`, and more.

### Google Gemini

```bash
export GEMINI_API_KEY="AIza..."
export ANTHROPIC_DEFAULT_SONNET_MODEL="gemini-2.0-flash"
```

---

## How It Works

alaude wraps Claude Code's core with a **multi-provider translation layer** (`multiProviderClient.ts`) that:

1. Detects the target provider from the model name
2. Converts Anthropic-format tool definitions → OpenAI function schemas (or Gemini format)
3. Translates message history across formats (including `tool_use` ↔ `tool_calls` round-trips)
4. Maps streaming events to a unified format
5. Maps `thinking` / `effortValue` → `reasoning_effort` for o-series models

This means you get the full Claude Code experience — agentic file editing, bash execution, multi-step reasoning — on any model.

---

## Comparison

| Feature | Claude Code | alaude |
|---|---|---|
| Anthropic models | ✅ | ✅ |
| OpenAI GPT models | ❌ | ✅ |
| OpenAI o-series (reasoning) | ❌ | ✅ |
| Google Gemini | ❌ | ✅ |
| Tool calling (all providers) | ❌ | ✅ |
| Streaming (all providers) | ❌ | ✅ |
| Terminal UI | ✅ | ✅ |
| Agentic file editing | ✅ | ✅ |

---

## License

MIT

---

## Acknowledgements

Built on top of [Claude Code](https://github.com/anthropics/claude-code) by Anthropic.
