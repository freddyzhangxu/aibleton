<p align="center">
  <img src="docs/aibleton-logo-gray-orange.svg" alt="AIbleton" width="420">
</p>

<h1 align="center">AIbleton</h1>

<p align="center">
  <b>An AI music production agent inside Ableton Live.</b><br>
  Create, understand, analyze, arrange, edit, and refine music directly inside Live.
</p>

<p align="center">
  <b>Chat · Create · Analyze · Reason · Arrange · Edit · Control</b>
</p>

<p align="center">
  Use <b>Codex, Claude, Gemini, DeepSeek Harness, or other compatible AI models</b> directly in your music production workflow.
</p>

<p align="center">
  <b>English</b> · <a href="docs/README.zh-CN.md">中文</a>
</p>

<p align="center">
  <a href="https://github.com/freddyzhangxu/aibleton/releases"><img src="https://img.shields.io/github/v/release/freddyzhangxu/aibleton?include_prereleases&label=version" alt="Version"></a>
  <a href="https://github.com/freddyzhangxu/aibleton/releases"><img src="https://img.shields.io/github/downloads/freddyzhangxu/aibleton/total" alt="Downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="License"></a>
</p>

---

## Download

**Current version: v1.0.0**

| File | What it is |
|---|---|
| [Download AIbleton-1.0.0.ablx](https://github.com/freddyzhangxu/aibleton/releases/download/v1.0.0/AIbleton-1.0.0.ablx) | The Live extension — **required**. Install it from **Live → Settings → Extensions**. |
| [Download AIbletonBar-macOS.zip](https://github.com/freddyzhangxu/aibleton/releases/download/v1.0.0/AIbletonBar-macOS.zip) | Optional floating sidebar. **Requires the `.ablx` above to be installed first** — it only loads the UI served by the extension. **No update needed** — keeping the `.ablx` current is enough. ⚠️ **First launch is blocked by macOS** (ad-hoc signed, not notarized): run `xattr -cr /Applications/AIbletonBar.app` once in Terminal — or right-click the app → **Open** → **Open**. After that it launches normally. |
| [Download AIbletonBar-Windows.zip](https://github.com/freddyzhangxu/aibleton/releases/download/v1.0.0/AIbletonBar-Windows.zip) | Optional floating sidebar. **Requires the `.ablx` above to be installed first** — it only loads the UI served by the extension. **No update needed** — updating the `.ablx` is enough. |

> **Why the sidebar?** While AIbleton's panel is open inside Live, the extension SDK blocks you from interacting with Live itself. AIbletonBar floats on top instead, so you can keep working in Live while you chat.

## What is AIbleton?

Most AI music tools can generate music or give you advice.

**AIbleton is an AI music production agent that can create, understand, analyze, arrange, edit, and refine music directly inside Ableton Live.**

Ask it to create something new, improve what you already have, analyze your arrangement, or make changes to your Live Set.

For example:

> "Create a 4-bar bassline in A minor."

> "Make the bass less busy."

> "Analyze the arrangement and tell me what's missing."

> "Add an Auto Filter to the synth and sweep the cutoff."

> "Create a drum groove inspired by a classic 909 pattern."

The agent can inspect your Live Set, understand musical context, reason about your music, and perform changes directly in Live.

## Screenshots

| Inside Live | AIbletonBar sidebar |
|:---:|:---:|
| <img src="docs/screenshots/aibleton-dialog.png" alt="AIbleton chat dialog inside Ableton Live" width="450"> | <img src="docs/screenshots/aibletonbar-sidebar-desktop.png" alt="AIbletonBar sidebar docked next to Ableton Live" width="450"> |

## Core Capabilities

### Create

- Generate MIDI clips and musical patterns
- Create drum grooves and instrument parts
- Generate new audio with supported AI providers (explicitly ask for AI generation; sample and loop requests search local files first)
- Load drum kits and instruments
- Turn natural-language ideas into musical content

### Understand

- Analyze the current Live Set
- Inspect tracks, clips, MIDI, devices, and parameters
- Understand key, tempo, track roles, and musical context
- Analyze arrangement structure and sections
- Analyze audio source files for loudness (LUFS), true peak, dynamics, stereo correlation, and possible phase issues

### Reason

- Extract structured musical features
- Understand relationships between tracks and sections
- Compare section contrast and similarity
- Analyze musical roles and arrangement arcs
- Produce evidence-backed musical observations
- Use reference tracks for musical comparison

### Arrange

- Create and modify arrangements
- Work with musical sections
- Generate and edit clips
- Make section-aware changes
- Plan changes before executing them

### Edit & Control

- Create and manage tracks and scenes
- Insert and control devices
- Change mixer and device parameters
- Make batch sound-design changes
- Control Ableton Live directly from the agent

### Refine

AIbleton can use audio analysis as part of an iterative production loop:

```text
Generate
   ↓
Import
   ↓
Analyze
   ↓
Evaluate
   ↓
Refine
   ↓
Analyze again
```

This allows generated music to be evaluated against measurable goals and refined through multiple iterations.

### Vocal Assist

- Compare a recorded vocal with an isolated reference vocal from another Live audio track or a local file
- Review differences in level, dynamics, spectral balance, and possible sibilance or plosive cues
- Inspect and adjust vocal effects, including Auto Shift when pitch correction is requested and available in Live

The comparison measures source files before warping, gain, and effects. It does not measure note-by-note pitch or timing, or verify how the processed vocal sounds; audition both vocals in Live before judging the result.

### Search & Remember

- Search local sample libraries
- Search the web when enabled
- Remember artist preferences and musical context
- Reuse reference and analysis information

### Skills

Customize AIbleton with local production Skills. Browse the [starter Skills](skills/) and see the [user guide](USER_GUIDE.md) for installation instructions.

### Max for Live

- Read and adjust parameters exposed by loaded devices
- Create or edit supported Max for Live device files, with static structural checks
- Experiment with editing a loaded device through a Max bridge

File editing is limited to simple AMXD containers and top-level objects. The bridge has not been validated end to end in a real Live/Max environment; test changes in Live or Max and work on a copy. See the [Max for Live guide](docs/max-for-live.md) for setup and limitations.

### Ableton Move

For setup, routing, pairing, and troubleshooting, see the [Ableton Move guide](docs/ableton-move.md).

- Analyze Move Sets
- Transfer samples
- Work with Move MIDI and projects
- Upload Live samples to Move
- Connect Move to the AI-powered production workflow

## How It Works

```text
User Intent
    ↓
AI Agent
    ↓
Understand Live Set
    ↓
Music Intelligence
    ├─ Musical Features
    ├─ Relationships
    ├─ Analysis
    └─ Reasoning
    ↓
Plan
    ↓
Creative Actions
    ↓
Ableton Live
    ↓
Analyze & Verify
    ↓
Refine when needed
```

AIbleton separates the **AI model** from the **music-production runtime**, allowing different AI providers to work with the same Live integration and production tools.

**DeepSeek Harness:** Select **DeepSeek** in AIbleton's AI settings. AIbleton can read the selected model and account credentials or official API key from your local Harness configuration (`~/.dsh`, or `DSH_HOME` if set).

## Music Intelligence

AIbleton is built around a structured understanding of the musical state of a Live Set.

```text
Live Set
   ↓
Music State
   ↓
Musical Features
   ↓
Relationships
   ↓
Reasoning
   ↓
Creative Actions
   ↓
Agent
   ↓
Live
```

This allows the agent to work with more than individual commands.

It can reason about **musical context, structure, relationships, intent, and measurable results** before and after making changes.

## Agent Runtime

AIbleton uses an agent runtime to coordinate:

- Natural-language intent
- Planning and execution
- Tool calls
- Goal tracking
- Verification
- Retry and replanning
- Musical analysis
- Audio feedback
- Provider-independent model access

The goal is not simply to generate a response, but to **complete a music-production task and verify the result inside Ableton Live.**

## Installation

### Requirements

- Ableton Live 12.4.15b1+
- Ableton Live 13.0b25+
- Ableton Extensions SDK support
- An AI provider

Download the latest `.ablx` from the [Releases page](https://github.com/freddyzhangxu/aibleton/releases) and install it from:

**Ableton Live → Settings → Extensions**

AIbleton also provides an optional **AIbletonBar** floating interface for macOS and Windows.

## Development

```bash
git clone https://github.com/freddyzhangxu/aibleton.git
cd aibleton/AIbleton
npm install
npm start
```

`npm start` detects the running Live app on macOS and Windows and uses its Extension Host, taking precedence over a saved `EXTENSION_HOST_PATH`. Open the target Live version and enable Extensions Developer Mode first. You can also require a specific version:

```bash
npm run start:12
npm run start:13
```

Run one Live app and one developer session at a time. Live 12 and 13 share the developer IPC channel; `--live` selects the host binary but cannot route concurrent Live instances. To switch, stop the session with Ctrl+C, close the old Live version, open the other version, and run `npm start` again.

For a custom installation, use `npm start -- --live "/path/to/Live.app"` (or the Live executable on Windows). `EXTENSION_HOST_PATH` in `.env` remains a fallback when no running Live app is detected. These development settings are not included in the `.ablx` package.

## Roadmap

### 1.0 — AI Music Production

AIbleton 1.0 focuses on making AI-powered music production reliable and practical inside Ableton Live.

The 1.0 scope includes:

- Reliable Live Set understanding
- Musical reasoning and planning
- MIDI and audio creation
- Arrangement and section editing
- Sound design and device control
- Reference-aware musical analysis
- Audio feedback and iterative refinement
- Reliable agent execution and verification
- Stable provider-agnostic AI workflow
- Production-ready UX and reliability

### Beyond 1.0

Future development may expand AIbleton into:

- Deeper real-time interaction
- AI-assisted Live Performance
- Performance-oriented control
- More advanced real-time musical decision making
- Deeper integration with hardware and live-performance workflows

## Status

AIbleton is an open-source **AI music production agent** built on the Ableton Extensions SDK.

Ongoing development focuses on:

- Reliability
- Agent quality
- Music intelligence
- Audio feedback and refinement
- Provider stability
- Product polish

The Ableton Extensions SDK is evolving, and APIs and capabilities may change.

> AIbleton is not affiliated with or endorsed by Ableton AG.
> "Ableton" and "Live" are trademarks of Ableton AG.

## License

[MIT](LICENSE)
