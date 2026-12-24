import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const script = path.resolve(import.meta.dirname, '../hooks/fix-hooks-path.sh')
const husky = '.husky/_'

// Without the caller's git config, or the GIT_DIR a git hook would pass down.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@example.test',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@example.test',
}

let root
let main
let linked

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
const hooksPath = (cwd) =>
  spawnSync('git', ['config', '--get', 'core.hooksPath'], {
    cwd,
    env,
    encoding: 'utf8',
  }).stdout.trim()

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'hooks-path-'))
  main = path.join(root, 'main')
  linked = path.join(root, 'linked')
  git(root, 'init', '-q', '-b', 'main', main)
  git(main, 'commit', '-q', '--allow-empty', '-m', 'init')
  git(main, 'config', 'core.hooksPath', husky)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

// Consumers run it from `prepare` with `bun`; the shebang says bash.
describe.each(['bun', 'bash'])('fix-hooks-path.sh run with %s', (shell) => {
  const run = (cwd) => spawnSync(shell, [script], { cwd, env, encoding: 'utf8' }).status

  test('keeps the hooks path in a repository without per-worktree config', () => {
    expect(run(main)).toBe(0)
    expect(hooksPath(main)).toBe(husky)
  })

  test('keeps it from a linked worktree without per-worktree config', () => {
    git(main, 'worktree', 'add', '-q', linked)

    expect(run(linked)).toBe(0)
    expect(hooksPath(linked)).toBe(husky)
  })

  test('clears a wrong per-worktree override', () => {
    git(main, 'worktree', 'add', '-q', linked)
    git(main, 'config', 'extensions.worktreeConfig', 'true')
    git(linked, 'config', '--worktree', 'core.hooksPath', path.join(main, husky))

    expect(run(linked)).toBe(0)
    expect(hooksPath(linked)).toBe(husky)
  })

  test('succeeds when per-worktree config holds no override', () => {
    git(main, 'config', 'extensions.worktreeConfig', 'true')

    expect(run(main)).toBe(0)
    expect(hooksPath(main)).toBe(husky)
  })
})
