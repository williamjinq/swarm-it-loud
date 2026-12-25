import { expect, test } from 'claude-code/testing'

import { agentsFor, fixHeard, isYell, mark, micEnergy, typedEnergy } from './loudness'

test('louder means more agents, never past the limit', () => {
  const calm = agentsFor(typedEnergy('swarm it, fix the tests'), 8, false)
  const loud = agentsFor(typedEnergy('SWARM IT, FIX THE TESTS!!!!!'), 8, false)
  expect(calm).toBe(3)
  expect(loud).toBe(8)
  expect(agentsFor(0, 8, true)).toBe(8)
  expect(agentsFor(0, 2, false)).toBe(2)
  expect(agentsFor(micEnergy(0), 8, false)).toBe(8)
  expect(agentsFor(micEnergy(-60), 8, false)).toBe(3)
})

test('only a yell launches, not a question about it', () => {
  expect(isYell('Swarm it: clean the repo')).toBe(true)
  expect(isYell('fix the tests, SWARM IT!!')).toBe(true)
  expect(isYell('what does swarm it mean')).toBe(false)
  expect(isYell('what is swarm it?')).toBe(false)
})

test('a yell caps the agents and fills the pane', { options: { maxAgents: 3 } }, async ($, on) => {
  let born = 0
  let context: readonly string[] = []
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.every', () => new Promise(() => {}))
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => {
    context = e.context ?? []
    return { text: e.text }
  })
  on('agent.spawn', () => ({ model: 'm', agentId: `a${++born}` }))

  await $.prompt.submit({
    text: 'SWARM IT!!! build it',
    wait: false,
    origin: { kind: 'composer' },
  })
  expect(context.join().includes('3 agents')).toBe(true)

  const spawn = () => $.agent.spawn({
    tool_use_id: 't',
    prompt: 'x',
    description: 'Fix login',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'm',
    background: true,
    fork: false,
  } as Parameters<typeof $.agent.spawn>[0])
  for (let i = 0; i < 3; i++) expect((await spawn()).deny).toBe(undefined)
  expect((await spawn()).deny?.includes('full')).toBe(true)
  expect(born).toBe(3)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({
      plugin: 'swarm-it-loud',
      component: 'Pane',
      requestId: 'swarm-it-loud',
      surface,
      props: {
        title: 'Swarm',
        isFocused: false,
        bodyColumns: 60,
        placement: 'dock',
        scroll: { offset: 0, bodyRows: 30 },
        view: {},
      },
    })
    expect(await ui.find({ type: 'Text', text: /SWARM x3/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Fix login/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a misheard opening is put right, the task is left alone', () => {
  expect(fixHeard('Soulmate fix all the failing tests')).toBe('Swarm it fix all the failing tests')
  expect(fixHeard('swarm it fix login')).toBe('Swarm it fix login')
  expect(fixHeard('surge it fix login')).toBe('Zerg it fix login')
  expect(fixHeard('search the docs for soulmate')).toBe('search the docs for soulmate')
})

test('the model is told what the mark means', async ($, on) => {
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'Base.', scope: 'shared' }] }))
  const { sections } = await $.prompt.compose({
    model: 'm',
    promptModel: 'm',
    surfaces: ['terminal'],
    tools: [],
    outputStyle: null,
    traits: [],
  } as unknown as Parameters<typeof $.prompt.compose>[0])
  expect(sections.map(s => s.id)).toEqual(['base', 'swarm-it-loud:rules'])
  expect(sections[1]?.text.includes(mark(7).replace('7', 'N'))).toBe(true)
})
