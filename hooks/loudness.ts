const MIN_AGENTS = 3
const QUIET_DB = -34
const LOUD_DB = -10

const clamp = (n: number) => Math.min(1, Math.max(0, n))

/** Only a prompt that opens or closes with the phrase counts, so asking about it does not launch anything. */
export const isYell = (text: string): boolean => {
  const line = text.trim()

  return (
    !line.endsWith('?') &&
    (/^\W*(just\s+)?(swarm|zerg)\s+it\b/i.test(line) ||
      /\b(swarm|zerg)\s+it\W*$/i.test(line))
  )
}

export const isZerg = (text: string): boolean => /\bzerg\s+it\b/i.test(text)

/** Speech recognition does not know the phrase: "Swarm it" often comes back as "Soulmate". */
export const fixHeard = (text: string): string =>
  text
    .trim()
    .replace(/^(just\s+)?(soulmates?|swarm(ed|ing)?( (it|at|in|me))?|(storm|warm|sworn|swamp|swarms) it)\b/i, '$1Swarm it')
    .replace(/^(just\s+)?(zergs?|zurg|xerg|serg|zerk|berg|surge|search|dirk|zoom)( (it|at|in|did))\b/i, '$1Zerg it')

/** Typed loudness: capital letters and exclamation marks. */
export const typedEnergy = (text: string): number => {
  const letters = text.match(/[a-z]/gi)?.length ?? 0
  const capitals = text.match(/[A-Z]/g)?.length ?? 0
  const bangs = text.match(/[!！]/g)?.length ?? 0

  return clamp((letters ? capitals / letters : 0) * 0.6 + Math.min(bangs, 5) * 0.08)
}

/** Microphone loudness, in dB below full scale. */
export const micEnergy = (db: number): number =>
  clamp((db - QUIET_DB) / (LOUD_DB - QUIET_DB))

export const agentsFor = (energy: number, max: number, zerg: boolean): number => {
  const low = Math.min(MIN_AGENTS, max)

  return zerg ? max : Math.round(low + clamp(energy) * (max - low))
}

/** Goes with the person's words; RULES tells the model what it means. */
export const mark = (count: number): string => `[swarm: ${count} agent${count === 1 ? '' : 's'}]`

export const RULES = [
  '# Swarm',
  'The user runs the swarm-it-loud plugin: they yell a task, and the louder they yell, the more agents they want. A user message marked `[swarm: N agents]` is an explicit request for N subagents on that task, even if the task is small.',
  '- Take a quick look at the task, then launch N subagents with the Agent tool, all in one message so they run in parallel. N is a hard limit for the task, nested agents included.',
  '- Give each agent its own piece and its own files, so no two edit the same file. If there are fewer natural pieces, give the spare agents independent testing, review, or a rival approach that is reported and not written to disk.',
  '- Give each agent a short, specific description, such as "Fix login": it is shown on screen.',
  '- When they finish, combine the work, run the relevant checks yourself, and report briefly what works and what does not.',
  '- If the message names no task, ask what to swarm instead of launching anything.',
  'Without that mark, work as usual.',
].join('\n')
