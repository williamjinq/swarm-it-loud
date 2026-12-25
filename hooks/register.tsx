import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Swarm, Worker } from '../types'
import { agentsFor, fixHeard, isYell, isZerg, mark, micEnergy, RULES, typedEnergy } from './loudness'

const PANE = 'swarm-it-loud'
const LISTEN_LIMIT_MS = 90_000
const IDLE: Swarm = {
  phase: 'idle',
  words: '',
  energy: 0,
  target: 0,
  workers: [],
  tick: 0,
  note: '',
}
const swarm = atom({ plugin: 'swarm-it-loud', key: 'swarm' } as const, IDLE, {
  shape: 'swarm-1',
})

type Heard = { type: string; db?: number; text?: string; message?: string }

// Set from the plugin's options when it loads.
let max = 8
let locale = 'en-US'

let limit: number | null = null
let launched = 0
let listening = 0
let poll: { cancel: () => void } | null = null

const show = ($: EngineInterface) => $.ui.open({ id: PANE, title: 'Swarm' })

const watch = ($: EngineInterface) => {
  poll?.cancel()
  poll = $.clock.every(500, async () => {
    const agents = new Map((await $.agent.list()).map(a => [a.id, a]))
    await update($, swarm, s => ({
      ...s,
      tick: s.tick + 1,
      workers: s.workers.map((w): Worker => {
        const agent = agents.get(w.id)
        const status =
          agent === undefined || agent.status === 'completed'
            ? 'done'
            : agent.status === 'failed' || agent.status === 'killed'
              ? 'failed'
              : 'working'

        return { ...w, status }
      }),
    }))
  })
}

const start = async ($: EngineInterface, words: string, energy: number) => {
  const target = agentsFor(energy, max, isZerg(words))
  limit = target
  launched = 0
  await update($, swarm, () => ({
    ...IDLE,
    phase: 'swarming' as const,
    words,
    energy: isZerg(words) ? 1 : energy,
    target,
  }))
  watch($)

  return target
}

const listen = async ($: EngineInterface) => {
  const turn = ++listening
  const giveUp = async (note: string) => {
    await update($, swarm, () => ({ ...IDLE, note }))
    $.ui.toast(note)
  }
  await update($, swarm, () => ({ ...IDLE, phase: 'listening' as const, note: 'Starting the mic...' }))

  const child = $.process.spawn({
    argv: ['/bin/sh', `${$.plugin.root}/mic/listen.sh`, locale],
    env: await $.process.hookEnv(),
  })
  const timer = $.clock.after(LISTEN_LIMIT_MS, () => {
    if (turn === listening) {
      listening++
      void child.return?.(undefined as never)
      void giveUp('The mic did not answer. Try /swarm-it again.')
    }
  })
  let rest = ''
  let failure = ''

  try {
    for await (const piece of child) {
      if (turn !== listening) return
      if (piece.stream === 'stderr') {
        failure += piece.text
        continue
      }
      const lines = (rest + piece.text).split('\n')
      rest = lines.pop() ?? ''

      for (const line of lines.filter(Boolean)) {
        const heard = JSON.parse(line) as Heard
        if (heard.type === 'final') {
          const words = fixHeard(heard.text ?? '')
          if (!words) return await giveUp('Heard nothing. Yell louder!')
          const target = await start($, words, micEnergy(heard.db ?? -60))
          await $.prompt.submit({ text: `${words}\n\n${mark(target)}`, asUser: true })

          return
        }
        if (heard.type === 'error') return await giveUp(heard.message ?? 'The mic failed.')
        await update($, swarm, s => ({
          ...s,
          note: heard.type === 'level' ? 'YELL NOW' : (heard.message ?? s.note),
          words: heard.text === undefined ? s.words : fixHeard(heard.text),
          energy: Math.max(micEnergy(heard.db ?? -60), s.energy * 0.94),
        }))
      }
    }
    if (turn === listening) {
      await giveUp(failure.trim().split('\n').pop() || 'The mic closed early.')
    }
  } catch (error) {
    if (turn === listening) {
        $.ui.log(`mic: ${String(error)}`, { to: 'debug' })
        await giveUp('The mic would not start. Voice needs macOS; anywhere else, type SWARM IT!!! and your task.')
      }
  } finally {
    timer.cancel()
  }
}

export const register: Register = (on, options) => {
  const wanted = Math.round(Number(options.maxAgents ?? 8))
  max = Math.min(20, Math.max(2, Number.isFinite(wanted) ? wanted : 8))
  locale = String(options.locale || 'en-US')

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'swarm-it',
      description: 'Yell a task at Claude. Louder means more agents.',
      argumentHint: '[task | stop]',
    })

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)

    return { sections: [...sections, { id: 'swarm-it-loud:rules', text: RULES, scope: 'session' as const }] }
  })

  on('command.run', { command: 'swarm-it' }, async ($, e) => {
    const task = e.args.trim()
    // Awaited here, so it counts as the person's own open and shows at any width.
    if (task !== 'stop') await show($)

    if (task === 'stop') {
      listening++
      limit = null
      poll?.cancel()
      await update($, swarm, () => IDLE)

      return { text: 'Mic off, agent limit lifted. Agents already running keep going; press Esc to stop them.' }
    }
    if (!task) {
      void listen($)

      return { text: 'Listening. Yell your task, e.g. "SWARM IT, fix the failing tests!"' }
    }
    const words = isYell(task) ? task : `Swarm it: ${task}`
    const target = await start($, words, typedEnergy(task))
    void $.prompt.submit({ text: `${words}\n\n${mark(target)}`, asUser: true })

    return { text: `Swarming with up to ${target} agents.` }
  })

  on('prompt.submit', async ($, e, next) => {
    const isPerson = ['composer', 'bridge', 'sdk'].includes(e.origin.kind)
    if (!isPerson || e.command) return next(e)
    if (!isYell(e.text)) {
      // A new, ordinary request is not bound by the last swarm's limit.
      if (e.turnId === undefined) limit = null

      return next(e)
    }
    await show($)
    const target = await start($, e.text.trim(), typedEnergy(e.text))

    return next({ ...e, context: [...(e.context ?? []), mark(target)] })
  })

  on('agent.spawn', async ($, e, next) => {
    if (limit === null || e.resume) return next(e)
    if (launched >= limit) {
      return { deny: `The swarm is full: ${limit} agents were asked for and launched. Work with those.` }
    }
    launched++
    const born = await next(e)
    const id = born.deny === undefined ? born.agentId : undefined
    if (id === undefined) {
      launched--

      return born
    }
    const worker: Worker = { id, label: e.description, status: 'working' }
    await update($, swarm, s => ({ ...s, workers: [...s.workers, worker] }))

    return born
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'The swarm limit check failed.' }))

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId !== undefined || poll === null) return result

    const now = await read($, swarm)
    const running = new Set(
      (await $.agent.list())
        .filter(a => !['completed', 'failed', 'killed'].includes(a.status))
        .map(a => a.id),
    )
    if (now.phase === 'swarming' && !now.workers.some(w => running.has(w.id))) {
      poll.cancel()
      poll = null
      limit = null
      await update($, swarm, s => ({
        ...s,
        phase: 'finished' as const,
        workers: s.workers.map((w): Worker => (w.status === 'working' ? { ...w, status: 'done' } : w)),
      }))
    }

    return result
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const s = await read($, swarm)
    const columns = Math.max(20, e.props.bodyColumns ?? 40)
    const bar = Math.max(10, Math.min(40, columns - 8))
    const filled = Math.round(s.energy * bar)
    const heat = s.energy > 0.75 ? 'error' : s.energy > 0.4 ? 'warning' : 'success'
    const perRow = Math.max(1, Math.floor(columns / 18))
    const seats = Array.from(
      { length: Math.max(s.target, s.workers.length) },
      (_, i): Worker | null => s.workers[i] ?? null,
    )
    const rows = Array.from({ length: Math.ceil(seats.length / perRow) }, (_, i) =>
      seats.slice(i * perRow, (i + 1) * perRow),
    )
    const done = s.workers.filter(w => w.status === 'done').length
    const headline = {
      idle: s.note || 'Type /swarm-it and yell',
      listening: s.note,
      swarming: `${isZerg(s.words) ? 'ZERG' : 'SWARM'} x${s.target}`,
      finished: s.workers.length ? 'COOKED' : 'No agents launched',
    }[s.phase]

    return (
      <Box flexDirection="column">
        <Text bold color={s.phase === 'idle' ? undefined : heat}>
          {headline}
        </Text>
        <Box mono>
          <Text color={heat}>{'█'.repeat(filled)}</Text>
          <Text dimColor>{'░'.repeat(bar - filled)}</Text>
          <Text> {Math.round(s.energy * 100)}%</Text>
        </Box>
        {s.words !== '' && <Text italic>"{s.words.slice(0, 160)}"</Text>}
        {seats.length > 0 && (
          <Text dimColor>
            {s.workers.length}/{s.target} launched, {done} done
          </Text>
        )}
        {rows.map((row, r) => (
          <Box mono>
            {row.map((w, i) => {
              const up = (s.tick + r + i) % 2 === 0
              const face = !w ? '' : w.status === 'done' ? '\\(^o^)/' : w.status === 'failed' ? ' (x_x) ' : up ? ' (o_o) ' : ' (-_-) '
              const desk = !w ? 'empty' : w.status === 'working' ? (up ? ' /[=]_ ' : ' _[=]\\ ') : '  [=]  '
              const color = !w ? 'subtle' : w.status === 'done' ? 'success' : w.status === 'failed' ? 'error' : 'warning'

              return (
                <Box flexDirection="column" borderStyle="round" borderColor={color} width={18} paddingX={1}>
                  <Text color={color}>{face || ' '}</Text>
                  <Text dimColor={!w}>{desk}</Text>
                  <Text dimColor>{(w?.label ?? ' ').slice(0, 14) || ' '}</Text>
                </Box>
              )
            })}
          </Box>
        ))}
      </Box>
    )
  })
}
