# swarm-it-loud

Yell at Claude Code. The louder you yell, the more agents you get.

![A yell launches seven agents, which fix eight failing tests](assets/demo.gif)

(Parts of the demo are sped up. The yell is a synthetic voice played into a real mic.)

## Install

In Claude Code, in a terminal:

```
/plugin install swarm-it-loud --marketplace williamjinq/swarm-it-loud
```

Or from a shell:

```
claude plugin install swarm-it-loud --marketplace williamjinq/swarm-it-loud
```

Then run `/swarm-it` and yell.

## Use

- `/swarm-it` turns on the mic. Yell a task: "SWARM IT, fix the failing tests!"
- `/swarm-it <task>` or a prompt that starts or ends with "swarm it" works without a mic. CAPITALS and !!! count as volume.
- "ZERG IT" goes straight to the maximum.
- `/swarm-it stop` turns off the mic and lifts the agent limit.

A side pane shows the loudness meter and one cubicle per agent.

## Limits

One yell launches 3 to 8 agents. Change the maximum (2 to 20) in the plugin's options. More agents use more tokens.

## Voice

Typed yells are not tied to an operating system, but have only been tested on macOS. Voice needs macOS 13 or later and Apple's command line tools (`xcode-select --install`). The first run builds a small helper app, Swarm Mic, which asks for microphone and speech recognition access. It listens only after `/swarm-it`, for at most 30 seconds. Speech is recognized on the Mac when macOS supports that for your language, and otherwise by Apple's servers. No audio is saved.

Unofficial fan project, inspired by the "swarm it" vibe coding streams. Not affiliated with any streamer.

## License

MIT
