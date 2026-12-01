// Pure classification of a GitHub Actions run of the E2E workflow.
// It looks at the job steps, not only at the run status: GitHub can keep a job
// `in_progress` after every step finished, so the run status alone does not
// tell a hanging test from a run GitHub has not closed yet.
// Used by `wait-for-check.mjs`; kept free of I/O so it can be tested on
// recorded `gh api` responses.

export const DEFAULTS = {
  workflow: 'E2E',
  job: 'e2e',
  shardPrefix: 'e2e-shard',
  testStep: 'Run e2e tests',
  expected: 8,
  closeGrace: 3,
  aggregateWait: 15,
  timeout: 40,
  interval: 60,
}

/** States after which waiting cannot change the result without a rerun. */
export const TERMINAL = new Set([
  'passed',
  'failed',
  'cancelled',
  'cancelled-in-queue',
  'cancelled-after-pass',
])

export const EXIT = {
  passed: 0,
  failed: 1,
  cancelled: 1,
  'cancelled-in-queue': 1,
  'cancelled-after-pass': 1,
  'stuck-running': 2,
  timeout: 3,
  error: 4,
}

const GREEN = new Set(['success', 'skipped', 'neutral'])
const minutes = (from, to) => (to - Date.parse(from)) / 60000
const round = (value) => Math.round(value * 10) / 10

/** Picks the latest run of the workflow, ignoring skipped runs. */
export function selectRun(runs, workflow = DEFAULTS.workflow) {
  return (
    runs
      .filter((run) => run.name === workflow && run.conclusion !== 'skipped')
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] ??
    null
  )
}

function stepSummary(step) {
  if (!step) return null
  return {
    name: step.name,
    status: step.status,
    conclusion: step.conclusion,
    startedAt: step.started_at,
    completedAt: step.completed_at,
  }
}

/** Step facts of one job that runs the tests (a shard, or the old single job). */
function unitFacts(job, o) {
  const steps = job?.steps ?? []
  const test = steps.find((s) => s.name === o.testStep) ?? null
  const started =
    !!job?.started_at &&
    job.status !== 'queued' &&
    steps.some((s) => s.status !== 'queued' && s.started_at)
  const allDone =
    steps.length > 0 && steps.every((s) => s.status === 'completed')
  const allGreen = allDone && steps.every((s) => GREEN.has(s.conclusion))
  // A shard for a superseded commit skips the test step and succeeds.
  const testOk =
    test?.conclusion === 'success' ||
    (allGreen && (!test || test.conclusion === 'skipped'))
  const failedStep =
    steps.find(
      (s) => s.conclusion === 'failure' || s.conclusion === 'timed_out'
    ) ?? null
  const lastStepEnd = steps
    .map((s) => (s.completed_at ? Date.parse(s.completed_at) : 0))
    .reduce((x, y) => Math.max(x, y), 0)
  return {
    job,
    test,
    started,
    allDone,
    allGreen,
    testOk,
    failedStep,
    lastStepEnd,
  }
}

/**
 * Splits the jobs into the units that run tests. The sharded workflow has
 * jobs `e2e-shard <k>/3` plus the aggregate `e2e`; older runs have one `e2e`
 * job that runs the tests itself.
 */
function testUnits(jobs, o) {
  const shards = jobs.filter((j) => j.name?.startsWith(o.shardPrefix))
  if (shards.length > 0) {
    return {
      sharded: true,
      skipped: shards.filter((j) => j.conclusion === 'skipped'),
      units: shards
        .filter((j) => j.conclusion !== 'skipped')
        .map((j) => unitFacts(j, o)),
    }
  }
  // The `slot` job only plans the run; it never runs tests.
  const job =
    jobs.find((j) => j.name === o.job) ??
    jobs.find((j) => j.name !== 'slot') ??
    null
  return { sharded: false, skipped: [], units: job ? [unitFacts(job, o)] : [] }
}

/**
 * Classifies one run attempt.
 * `run` is a workflow run (or null when none exists yet), `jobs` its jobs for
 * the same attempt, `now` a millisecond timestamp. In a sharded run every
 * shard is judged by its steps, and the `--expected` limit applies to each
 * shard's test step.
 */
export function classify(run, jobs, now, opts = {}) {
  const o = { ...DEFAULTS, ...opts }
  if (!run) {
    return {
      state: 'waiting-run',
      terminal: false,
      message:
        'no run for this commit yet; GitHub has not started the E2E workflow',
    }
  }

  const { sharded, skipped, units } = testUnits(jobs, o)
  const elapsedOf = (u) =>
    u.test?.status === 'in_progress' && u.test.started_at
      ? round(minutes(u.test.started_at, now))
      : null
  const testing = units
    .filter((u) => elapsedOf(u) !== null)
    .sort((x, y) => elapsedOf(y) - elapsedOf(x))
  const failing = units.find((u) => u.failedStep)
  const focus = failing ?? testing[0] ?? units[0] ?? null
  const job = focus?.job ?? null
  const label = (u) => (sharded ? ` in ${u.job.name}` : '')

  const base = {
    runId: run.id,
    attempt: run.run_attempt,
    sha: run.head_sha,
    runStatus: run.status,
    runConclusion: run.conclusion,
    jobId: job?.id ?? null,
    jobIds: units.map((u) => u.job.id),
    jobStatus: job?.status ?? null,
    jobConclusion: job?.conclusion ?? null,
    testStep: stepSummary(focus?.test),
  }
  if (sharded) {
    base.shards = units.map((u) => ({
      name: u.job.name,
      jobId: u.job.id,
      status: u.job.status,
      conclusion: u.job.conclusion,
      testStep: stepSummary(u.test),
    }))
  }
  const result = (state, message, extra = {}) => ({
    state,
    terminal: TERMINAL.has(state),
    message,
    ...base,
    ...extra,
  })

  const allStarted = units.length > 0 && units.every((u) => u.started)
  const noneStarted = units.every((u) => !u.started)
  const allPassed =
    units.length > 0 && units.every((u) => u.allGreen && u.testOk)

  if (run.status === 'completed') {
    if (run.conclusion === 'success')
      return result('passed', 'all steps passed')
    if (run.conclusion === 'cancelled') {
      if (noneStarted) {
        return result(
          'cancelled-in-queue',
          'cancelled before the job started (superseded in the concurrency group)'
        )
      }
      if (allStarted && allPassed) {
        return result(
          'cancelled-after-pass',
          'tests passed, but GitHub cancelled the job after the last step; rerun to get a green check'
        )
      }
      const hung = units.find((u) => u.test?.conclusion === 'cancelled')
      return result(
        'cancelled',
        hung
          ? `cancelled while tests were running${label(hung)} (job timeout: likely a real hang)`
          : 'cancelled before tests passed'
      )
    }
    const isFailed = (s) =>
      s.conclusion === 'failure' || s.conclusion === 'timed_out'
    if (failing) {
      return result('failed', `run ${run.conclusion}`, {
        failedStep: stepSummary(failing.failedStep),
      })
    }
    // The failure is outside the shards, e.g. in the `slot` or `e2e` job.
    const other = jobs.find((j) => (j.steps ?? []).some(isFailed))
    return result('failed', `run ${run.conclusion}`, {
      failedStep: stepSummary(other?.steps.find(isFailed)),
      ...(other ? { jobId: other.id } : {}),
    })
  }

  if (units.length === 0 && skipped.length > 0) {
    return result(
      'running',
      'no shard runs (docs-only change); the e2e job is finishing'
    )
  }
  if (noneStarted) {
    return result(
      'queued',
      'waiting for a runner or for its CI slot queue e2e-slot-<n>'
    )
  }

  if (testing.length > 0) {
    const top = testing[0]
    const elapsed = elapsedOf(top)
    return elapsed > o.expected
      ? result(
          'stuck-running',
          `test step running ${elapsed} min${label(top)}, longer than ${o.expected} min`,
          { elapsed }
        )
      : result('running', `test step running ${elapsed} min${label(top)}`, {
          elapsed,
        })
  }

  if (
    allPassed &&
    sharded &&
    units.every((u) => u.job.status === 'completed')
  ) {
    // The shards are closed; the aggregate `e2e` job still has to get a
    // runner and finish. Waiting for it is normal up to `aggregateWait`.
    const agg = jobs.find((j) => j.name === o.job)
    const shardsEnd = Math.max(...units.map((u) => u.lastStepEnd))
    if (agg?.status === 'completed' && agg.completed_at) {
      const since = round((now - Date.parse(agg.completed_at)) / 60000)
      return since >= o.closeGrace
        ? result(
            'stuck-after-pass',
            `all steps passed ${since} min ago, but GitHub has not completed the run`,
            { since }
          )
        : result('running', 'the e2e job finished; GitHub is closing the run', {
            since,
          })
    }
    const since = round((now - shardsEnd) / 60000)
    return since >= o.aggregateWait
      ? result(
          'stuck-after-pass',
          `all shards passed ${since} min ago, but the e2e job has not finished`,
          { since }
        )
      : result(
          'running',
          `all shards passed; waiting for the e2e job (${agg?.status ?? 'not created'})`,
          { since }
        )
  }

  if (allPassed) {
    const lastStepEnd = Math.max(...units.map((u) => u.lastStepEnd))
    const since = round((now - lastStepEnd) / 60000)
    const open = units.some((u) => u.job.status !== 'completed')
    if (since >= o.closeGrace) {
      return result(
        'stuck-after-pass',
        `all steps passed ${since} min ago, but GitHub has not completed the ${
          open ? 'job' : 'run'
        }`,
        { since }
      )
    }
    return result('running', 'all steps passed; GitHub is closing the job', {
      since,
    })
  }

  if (failing) {
    return result(
      'running',
      `step "${failing.failedStep.name}" failed${label(failing)}; job is finishing`,
      {
        failedStep: stepSummary(failing.failedStep),
      }
    )
  }
  const waiting = units.filter((u) => !u.started)
  if (waiting.length > 0) {
    return result(
      'queued',
      `waiting for a runner or for its CI slot queue e2e-slot-<n>: ${waiting
        .map((u) => u.job.name)
        .join(', ')}`
    )
  }
  return result('running', 'job is preparing the test step')
}

/** Finds the Playwright summary such as "109 passed (9.6m)" in a log. */
export function passedSummary(log) {
  const matches = [...String(log).matchAll(/(\d+) passed \(([^)]+)\)/g)]
  const last = matches.at(-1)
  return last ? `${last[1]} passed (${last[2]})` : null
}

/**
 * Returns the log lines written while a step ran. Job logs prefix each line
 * with an ISO timestamp; the step timestamps have one-second precision.
 */
export function stepLog(log, step, tail = 40) {
  if (!step?.started_at) return []
  const from = Date.parse(step.started_at)
  const to = step.completed_at ? Date.parse(step.completed_at) + 1000 : Infinity
  const lines = String(log)
    .split(/\r?\n/)
    .filter((line) => {
      const stamp = Date.parse(`${line.slice(0, 19)}Z`)
      return !Number.isNaN(stamp) && stamp >= from && stamp < to
    })
  return lines.slice(-tail)
}

/** Parses CLI arguments. Throws on an unknown option. */
export function parseArgs(argv) {
  const opts = {
    target: null,
    workflow: DEFAULTS.workflow,
    expected: DEFAULTS.expected,
    timeout: DEFAULTS.timeout,
    interval: DEFAULTS.interval,
    rerun: false,
    once: false,
    json: false,
  }
  const numeric = new Set(['expected', 'timeout', 'interval'])
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      if (opts.target) throw new Error(`unexpected argument: ${arg}`)
      opts.target = arg
      continue
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s)
    if (['rerun', 'once', 'json'].includes(name)) opts[name] = true
    else if (name === 'watch') opts.once = false
    else if (name === 'workflow' || numeric.has(name)) {
      const value = inline ?? argv[(i += 1)]
      if (value === undefined) throw new Error(`--${name} needs a value`)
      opts[name] = numeric.has(name) ? Number(value) : value
      if (numeric.has(name) && !(opts[name] > 0)) {
        throw new Error(`--${name} must be a positive number`)
      }
    } else throw new Error(`unknown option: ${arg}`)
  }
  if (!opts.target) throw new Error('missing <pr-number|sha>')
  if (/^\d+$/.test(opts.target)) opts.pr = Number(opts.target)
  else if (/^[0-9a-f]{7,40}$/i.test(opts.target)) opts.sha = opts.target
  else throw new Error(`not a PR number or commit SHA: ${opts.target}`)
  return opts
}
