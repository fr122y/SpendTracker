import {
  DEFAULTS,
  EXIT,
  classify,
  parseArgs,
  passedSummary,
  selectRun,
  stepLog,
} from '../ci/check-state.mjs'
import cancelledInQueue from './fixtures/ci-wait/cancelled-in-queue.json'
import failed from './fixtures/ci-wait/failed.json'
import incident from './fixtures/ci-wait/incident-attempt-1.json'
import passed from './fixtures/ci-wait/incident-attempt-2.json'

const at = (iso) => Date.parse(iso)
const clone = (value) => JSON.parse(JSON.stringify(value))

// Run 39277150877 attempt 1 as GitHub showed it between the job timeout and
// the run close: every step green, job and run still open.
function incidentWhileOpen({ jobOpen }) {
  const fx = clone(incident)
  fx.run.status = 'in_progress'
  fx.run.conclusion = null
  const job = fx.jobs[0]
  if (jobOpen) {
    job.status = 'in_progress'
    job.conclusion = null
    job.completed_at = null
  }
  return fx
}

describe('classify', () => {
  it('reports stuck-after-pass while GitHub keeps a green job open', () => {
    const fx = incidentWhileOpen({ jobOpen: true })
    const state = classify(fx.run, fx.jobs, at('2026-10-19T15:41:00Z'))
    expect(state.state).toBe('stuck-after-pass')
    expect(state.terminal).toBe(false)
    expect(state.testStep.conclusion).toBe('success')
  })

  it('keeps stuck-after-pass after the job timeout until the run closes', () => {
    const fx = incidentWhileOpen({ jobOpen: false })
    const state = classify(fx.run, fx.jobs, at('2026-10-19T16:00:00Z'))
    expect(state.state).toBe('stuck-after-pass')
  })

  it('reports running for the first minutes after the last step', () => {
    const fx = incidentWhileOpen({ jobOpen: true })
    const state = classify(fx.run, fx.jobs, at('2026-10-19T15:39:00Z'))
    expect(state.state).toBe('running')
  })

  it('reports cancelled-after-pass once the run is closed', () => {
    const state = classify(
      incident.run,
      incident.jobs,
      at('2026-10-19T16:07:00Z')
    )
    expect(state.state).toBe('cancelled-after-pass')
    expect(state.terminal).toBe(true)
  })

  it('reports passed for a successful run', () => {
    const state = classify(passed.run, passed.jobs, at('2026-10-19T16:30:00Z'))
    expect(state.state).toBe('passed')
    expect(EXIT[state.state]).toBe(0)
  })

  it('reports failed with the failed step', () => {
    const state = classify(failed.run, failed.jobs, at('2026-10-19T11:00:00Z'))
    expect(state.state).toBe('failed')
    expect(state.failedStep.name).toBe('Run e2e tests')
    expect(EXIT[state.state]).toBe(1)
  })

  it('reports cancelled-in-queue for a run cancelled before its job', () => {
    const state = classify(
      cancelledInQueue.run,
      cancelledInQueue.jobs,
      at('2026-10-19T10:20:00Z')
    )
    expect(state.state).toBe('cancelled-in-queue')
  })

  it('reports cancelled when the job is cancelled during the tests', () => {
    const fx = clone(passed)
    fx.run.conclusion = 'cancelled'
    const test = fx.jobs[0].steps.find((s) => s.name === 'Run e2e tests')
    test.conclusion = 'cancelled'
    const state = classify(fx.run, fx.jobs, at('2026-10-19T16:30:00Z'))
    expect(state.state).toBe('cancelled')
  })

  describe('with the test step in progress', () => {
    function inProgress() {
      const fx = clone(passed)
      fx.run.status = 'in_progress'
      fx.run.conclusion = null
      const job = fx.jobs[0]
      job.status = 'in_progress'
      job.conclusion = null
      job.completed_at = null
      let reached = false
      for (const step of job.steps) {
        if (step.name === 'Run e2e tests') {
          reached = true
          step.status = 'in_progress'
          step.conclusion = null
          step.completed_at = null
        } else if (reached) {
          Object.assign(step, {
            status: 'queued',
            conclusion: null,
            started_at: null,
            completed_at: null,
          })
        }
      }
      return fx
    }

    it('reports running within the expected time', () => {
      const fx = inProgress()
      const state = classify(fx.run, fx.jobs, at('2026-10-19T16:15:00Z'))
      expect(state.state).toBe('running')
    })

    it('uses an 8-minute default, about twice the test time of a shard', () => {
      expect(DEFAULTS.expected).toBe(8)
      const fx = inProgress()
      expect(classify(fx.run, fx.jobs, at('2026-10-19T16:22:00Z')).state).toBe(
        'stuck-running'
      )
      expect(
        classify(fx.run, fx.jobs, at('2026-10-19T16:22:00Z'), { expected: 15 })
          .state
      ).toBe('running')
    })

    it('reports stuck-running past the expected time', () => {
      const fx = inProgress()
      const state = classify(fx.run, fx.jobs, at('2026-10-19T16:25:00Z'))
      expect(state.state).toBe('stuck-running')
      expect(EXIT[state.state]).toBe(2)
    })

    it('honours a custom expected time', () => {
      const fx = inProgress()
      const state = classify(fx.run, fx.jobs, at('2026-10-19T16:15:00Z'), {
        expected: 5,
      })
      expect(state.state).toBe('stuck-running')
    })
  })

  it('reports queued before the job starts', () => {
    const fx = clone(cancelledInQueue)
    fx.run.status = 'queued'
    fx.run.conclusion = null
    const state = classify(fx.run, [], at('2026-10-19T10:16:00Z'))
    expect(state.state).toBe('queued')
  })

  it('reports waiting-run without a run', () => {
    expect(classify(null, [], Date.now()).state).toBe('waiting-run')
  })
})

describe('selectRun', () => {
  it('picks the latest non-skipped run of the workflow', () => {
    const runs = [
      {
        id: 1,
        name: 'E2E',
        conclusion: 'success',
        created_at: '2026-10-19T10:00:00Z',
      },
      {
        id: 2,
        name: 'E2E',
        conclusion: 'skipped',
        created_at: '2026-10-19T12:00:00Z',
      },
      {
        id: 3,
        name: 'CI',
        conclusion: 'success',
        created_at: '2026-10-19T13:00:00Z',
      },
      {
        id: 4,
        name: 'E2E',
        conclusion: null,
        created_at: '2026-10-19T11:00:00Z',
      },
    ]
    expect(selectRun(runs).id).toBe(4)
    expect(selectRun([])).toBeNull()
  })
})

describe('log helpers', () => {
  const log = [
    '2026-10-19T15:28:05.1000000Z before',
    '2026-10-19T15:28:06.2000000Z Running 109 tests',
    '2026-10-19T15:37:43.1000000Z   109 passed (9.6m)',
    '2026-10-19T15:37:44.5000000Z after',
  ].join('\n')

  it('finds the Playwright passed summary', () => {
    expect(passedSummary(log)).toBe('109 passed (9.6m)')
    expect(passedSummary('nothing')).toBeNull()
  })

  it('cuts the lines of one step', () => {
    const step = {
      started_at: '2026-10-19T15:28:06Z',
      completed_at: '2026-10-19T15:37:43Z',
    }
    expect(stepLog(log, step)).toEqual([
      '2026-10-19T15:28:06.2000000Z Running 109 tests',
      '2026-10-19T15:37:43.1000000Z   109 passed (9.6m)',
    ])
    expect(stepLog(log, step, 1)).toHaveLength(1)
  })
})

describe('parseArgs', () => {
  it('reads a PR number and options', () => {
    const opts = parseArgs(['109', '--expected', '10', '--rerun', '--once'])
    expect(opts).toMatchObject({
      pr: 109,
      expected: 10,
      rerun: true,
      once: true,
    })
  })

  it('reads a commit SHA and an inline workflow', () => {
    const opts = parseArgs(['5eec09c', '--workflow=CI', '--json'])
    expect(opts).toMatchObject({ sha: '5eec09c', workflow: 'CI', json: true })
  })

  it('rejects bad input', () => {
    expect(() => parseArgs([])).toThrow('missing')
    expect(() => parseArgs(['109', '--nope'])).toThrow('unknown option')
    expect(() => parseArgs(['109', '--timeout', '0'])).toThrow('positive')
    expect(() => parseArgs(['main'])).toThrow('not a PR number')
  })
})

describe('classify a sharded run', () => {
  const T0 = '2026-11-20T10:00:00Z'
  const plus = (min) => new Date(Date.parse(T0) + min * 60000).toISOString()
  const step = (name, status, conclusion, start, end) => ({
    name,
    status,
    conclusion,
    started_at: start === null ? null : plus(start),
    completed_at: end === null ? null : plus(end),
  })
  const run = (status = 'in_progress', conclusion = null) => ({
    id: 7,
    run_attempt: 1,
    head_sha: 'abc1234',
    status,
    conclusion,
    created_at: T0,
  })
  /** A shard job; `test` is the test step state. */
  function shard(k, test, { id = 100 + k, jobStatus } = {}) {
    const name = `e2e-shard ${k}/3`
    if (test === 'queued') {
      return {
        id,
        name,
        status: 'queued',
        conclusion: null,
        started_at: null,
        steps: [],
      }
    }
    if (test === 'skipped-job') {
      return {
        id,
        name,
        status: 'completed',
        conclusion: 'skipped',
        started_at: null,
        steps: [],
      }
    }
    const steps = [step('Require e2e secrets', 'completed', 'success', 1, 1)]
    const done = (c, end = 5) => step('Run e2e tests', 'completed', c, 2, end)
    if (test === 'running')
      steps.push(step('Run e2e tests', 'in_progress', null, 2, null))
    else if (test === 'superseded')
      steps.push(step('Run e2e tests', 'completed', 'skipped', null, null))
    else steps.push(done(test))
    if (test !== 'running')
      steps.push(step('Complete job', 'completed', 'success', 5, 5))
    const finished = test !== 'running'
    const status = jobStatus ?? (finished ? 'completed' : 'in_progress')
    const conclusion =
      status !== 'completed'
        ? null
        : test === 'failure'
          ? 'failure'
          : test === 'cancelled'
            ? 'cancelled'
            : 'success'
    return { id, name, status, conclusion, started_at: plus(1), steps }
  }
  const slot = {
    id: 1,
    name: 'slot',
    status: 'completed',
    conclusion: 'success',
    started_at: T0,
    steps: [step('Pick the CI slots', 'completed', 'success', 0, 0)],
  }
  const aggregate = (status = 'queued', conclusion = null) => ({
    id: 2,
    name: 'e2e',
    status,
    conclusion,
    started_at: null,
    steps: [],
  })

  it('reports queued while no shard has started', () => {
    const jobs = [
      slot,
      shard(1, 'queued'),
      shard(2, 'queued'),
      shard(3, 'queued'),
      aggregate(),
    ]
    expect(classify(run(), jobs, Date.parse(plus(1))).state).toBe('queued')
  })

  it('reports queued while only the slot job exists', () => {
    expect(classify(run(), [slot], Date.parse(plus(1))).state).toBe('queued')
  })

  it('reports running while one shard tests and another waits for its slot', () => {
    const jobs = [
      slot,
      shard(1, 'success'),
      shard(2, 'running'),
      shard(3, 'queued'),
      aggregate(),
    ]
    const state = classify(run(), jobs, Date.parse(plus(5)))
    expect(state.state).toBe('running')
    expect(state.message).toContain('e2e-shard 2/3')
    expect(state.jobId).toBe(102)
    expect(state.shards).toHaveLength(3)
  })

  it('reports queued when a shard waits for its slot after the others finished', () => {
    const jobs = [
      slot,
      shard(1, 'success'),
      shard(2, 'success'),
      shard(3, 'queued'),
      aggregate(),
    ]
    const state = classify(run(), jobs, Date.parse(plus(6)))
    expect(state.state).toBe('queued')
    expect(state.message).toContain('e2e-shard 3/3')
  })

  it('applies --expected to each shard', () => {
    const jobs = [
      slot,
      shard(1, 'running'),
      shard(2, 'running'),
      shard(3, 'running'),
      aggregate(),
    ]
    expect(classify(run(), jobs, Date.parse(plus(9))).state).toBe('running')
    const state = classify(run(), jobs, Date.parse(plus(11)))
    expect(state.state).toBe('stuck-running')
    expect(state.elapsed).toBe(9)
  })

  it('reports a failed shard as finishing, then failed with its step', () => {
    const jobs = [
      slot,
      shard(1, 'success'),
      shard(2, 'failure'),
      shard(3, 'running'),
      aggregate(),
    ]
    expect(classify(run(), jobs, Date.parse(plus(6))).state).toBe('running')
    const done = [
      slot,
      shard(1, 'success'),
      shard(2, 'failure'),
      shard(3, 'success'),
      aggregate('completed', 'failure'),
    ]
    const state = classify(
      run('completed', 'failure'),
      done,
      Date.parse(plus(8))
    )
    expect(state.state).toBe('failed')
    expect(state.jobId).toBe(102)
    expect(state.failedStep.name).toBe('Run e2e tests')
  })

  it('reports stuck-after-pass when every shard passed long ago', () => {
    const jobs = [
      slot,
      shard(1, 'success'),
      shard(2, 'success', { jobStatus: 'in_progress' }),
      shard(3, 'success'),
      aggregate(),
    ]
    expect(classify(run(), jobs, Date.parse(plus(6))).state).toBe('running')
    const state = classify(run(), jobs, Date.parse(plus(9)))
    expect(state.state).toBe('stuck-after-pass')
    expect(state.jobIds).toEqual([101, 102, 103])
  })

  it('treats a superseded shard as passed', () => {
    const jobs = [
      slot,
      shard(1, 'superseded'),
      shard(2, 'superseded'),
      shard(3, 'superseded'),
      aggregate(),
    ]
    expect(classify(run(), jobs, Date.parse(plus(9))).state).toBe('running')
    expect(classify(run(), jobs, Date.parse(plus(21))).state).toBe(
      'stuck-after-pass'
    )
  })

  it('reports cancelled-after-pass and cancelled by shard', () => {
    const green = [
      slot,
      shard(1, 'success'),
      shard(2, 'success'),
      shard(3, 'success'),
    ]
    expect(
      classify(run('completed', 'cancelled'), green, Date.parse(plus(30))).state
    ).toBe('cancelled-after-pass')
    const hung = [
      slot,
      shard(1, 'success'),
      shard(2, 'cancelled'),
      shard(3, 'success'),
    ]
    const state = classify(
      run('completed', 'cancelled'),
      hung,
      Date.parse(plus(30))
    )
    expect(state.state).toBe('cancelled')
    expect(state.message).toContain('e2e-shard 2/3')
    const partly = [
      slot,
      shard(1, 'success'),
      shard(2, 'success'),
      shard(3, 'queued'),
    ]
    expect(
      classify(run('completed', 'cancelled'), partly, Date.parse(plus(30)))
        .state
    ).toBe('cancelled')
    const none = [
      slot,
      shard(1, 'queued'),
      shard(2, 'queued'),
      shard(3, 'queued'),
    ]
    expect(
      classify(run('completed', 'cancelled'), none, Date.parse(plus(30))).state
    ).toBe('cancelled-in-queue')
  })

  it('reports a docs-only run as finishing, then passed', () => {
    const jobs = [slot, shard(1, 'skipped-job'), aggregate('in_progress')]
    expect(classify(run(), jobs, Date.parse(plus(1))).state).toBe('running')
    const done = [
      slot,
      shard(1, 'skipped-job'),
      aggregate('completed', 'success'),
    ]
    expect(
      classify(run('completed', 'success'), done, Date.parse(plus(2))).state
    ).toBe('passed')
  })

  it('reports a failed slot job step', () => {
    const bad = {
      ...slot,
      conclusion: 'failure',
      steps: [step('Pick the CI slots', 'completed', 'failure', 0, 0)],
    }
    const jobs = [
      bad,
      shard(1, 'skipped-job'),
      aggregate('completed', 'failure'),
    ]
    const state = classify(
      run('completed', 'failure'),
      jobs,
      Date.parse(plus(2))
    )
    expect(state.state).toBe('failed')
    expect(state.failedStep.name).toBe('Pick the CI slots')
    expect(state.jobId).toBe(1)
  })

  it('keeps running while the e2e job waits after the shards passed', () => {
    const green = [
      slot,
      shard(1, 'success'),
      shard(2, 'success'),
      shard(3, 'success'),
    ]
    const queued = classify(
      run(),
      [...green, aggregate()],
      Date.parse(plus(10))
    )
    expect(queued.state).toBe('running')
    expect(queued.message).toContain('queued')
    const late = classify(run(), [...green, aggregate()], Date.parse(plus(21)))
    expect(late.state).toBe('stuck-after-pass')
  })

  it('reports passed once the e2e job and run succeed', () => {
    const jobs = [
      slot,
      shard(1, 'success'),
      shard(2, 'success'),
      shard(3, 'success'),
      aggregate('completed', 'success'),
    ]
    expect(
      classify(run('completed', 'success'), jobs, Date.parse(plus(7))).state
    ).toBe('passed')
  })

  it('reports failed when the e2e job fails after the shards passed', () => {
    const agg = {
      ...aggregate('completed', 'failure'),
      steps: [step('Check the shard results', 'completed', 'failure', 6, 6)],
    }
    const jobs = [
      slot,
      shard(1, 'success'),
      shard(2, 'success'),
      shard(3, 'success'),
      agg,
    ]
    const state = classify(
      run('completed', 'failure'),
      jobs,
      Date.parse(plus(7))
    )
    expect(state.state).toBe('failed')
    expect(state.failedStep.name).toBe('Check the shard results')
    expect(state.jobId).toBe(2)
  })
})
