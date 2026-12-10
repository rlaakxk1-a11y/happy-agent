#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../../..')
const mode = process.argv[2] ?? 'dev'
if (!['dev', 'start', 'cli', 'server'].includes(mode)) {
  throw new Error('Use dev, start, cli or server.')
}
const dataRoot = path.resolve(process.env.MATA_AI_DATA_ROOT ?? path.join(homedir(), '.mata-ai'))
const isolatedHome = path.join(dataRoot, 'home')
const userData = path.join(dataRoot, 'profile')
for (const folder of [dataRoot, isolatedHome, userData]) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
}
const env = {
  ...process.env,
  HOME: isolatedHome,
  USERPROFILE: isolatedHome,
  XDG_CONFIG_HOME: path.join(isolatedHome, '.config'),
  XDG_DATA_HOME: path.join(isolatedHome, '.local', 'share'),
  XDG_CACHE_HOME: path.join(isolatedHome, '.cache'),
  MATA_AI_HOME: isolatedHome,
  ORCA_USER_DATA_PATH: userData,
  ORCA_USER_DATA: userData,
  ORCA_DEV_USER_DATA_PATH: userData,
  ORCA_BACKGROUND_LAUNCH: '1',
  ORCA_DEV_DOCK_TITLE: 'MATA AI 2.0',
  ORCA_DEV_INSTANCE_LABEL: 'MATA AI 2.0',
  ORCA_DEV_SEED_PROFILE: ''
}
const entrypoints = {
  cli: path.join(root, 'out', 'cli', 'index.js'),
  server: path.join(root, 'out', 'orcad', 'orcad.js'),
  dev: path.join(root, 'config/scripts/development/launch/run-electron-vite-dev.mjs'),
  start: path.join(root, 'config/scripts/development/launch/run-electron-vite-preview.mjs')
}
const forwarded = process.argv.slice(3)
if (['cli', 'server'].includes(mode) && forwarded[0] === '--') {
  forwarded.shift()
}
const child = spawn(process.execPath, [entrypoints[mode], ...forwarded], {
  cwd: root,
  env,
  stdio: 'inherit'
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
child.on('error', (error) => {
  console.error(error.message)
  process.exitCode = 1
})
child.on('exit', (code) => {
  process.exitCode = code ?? 1
})
