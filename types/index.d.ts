export type Worker = {
  id: string
  label: string
  status: 'working' | 'done' | 'failed'
}

export type Swarm = {
  phase: 'idle' | 'listening' | 'swarming' | 'finished'
  /** What was heard or typed. */
  words: string
  /** 0 to 1, how loud. */
  energy: number
  /** How many agents this yell bought. */
  target: number
  workers: Worker[]
  /** Flips to animate the workers. */
  tick: number
  note: string
}

declare module 'claude-code' {
  interface PluginState {
    'swarm-it-loud': { swarm: Shaped<Swarm> }
  }
}
