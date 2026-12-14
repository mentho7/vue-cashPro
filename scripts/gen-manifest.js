#!/usr/bin/env node
/**
 * CashPro manifest 索引生成器
 *
 * 外部定时任务在写入 / 删除 morning、evening JSON 后调用本脚本，
 * 扫描数据目录并把「实际存在的日期」写成 manifest.json。
 * 前端据此只请求索引里存在的文件，把 30 天 × 2 = 60 个探测请求降为 1 + 2N。
 *
 * 用法:
 *   node scripts/gen-manifest.js [数据根目录]
 *   默认数据根目录为 public/data（构建时随 dist 下发）
 *
 * 产物 /data/manifest.json:
 * {
 *   "version": 1,
 *   "generatedAt": "2026-12-14T08:00:00+08:00",
 *   "dates": {
 *     "2026-12-14": { "morning": true, "evening": false },
 *     "2026-12-13": { "morning": true, "evening": true }
 *   }
 * }
 *
 * dates 只包含「至少有一种文件存在」的日期，按日期倒序（新 → 旧）。
 */

import {readdir, writeFile, mkdir, rename} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(process.argv[2] || 'public/data')

const MORNING_RE = /^(\d{4}-\d{2}-\d{2})-morning\.json$/
const EVENING_RE = /^(\d{4}-\d{2}-\d{2})-evening\.json$/

/** 读取目录下匹配的日期集合；目录不存在时返回空集 */
async function datesIn(dir, re) {
  const set = new Set()
  if (!existsSync(dir)) return set
  const entries = await readdir(dir, {withFileTypes: true})
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const m = entry.name.match(re)
    if (m) set.add(m[1])
  }
  return set
}

/** 本地时区的 ISO 时间（带偏移），便于人读 */
function localISO(d = new Date()) {
  const pad = n => String(n).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const abs = Math.abs(off)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

async function main() {
  const morning = await datesIn(path.join(ROOT, 'morning'), MORNING_RE)
  const evening = await datesIn(path.join(ROOT, 'evening'), EVENING_RE)

  const allDates = [...new Set([...morning, ...evening])].sort().reverse()

  const dates = {}
  for (const date of allDates) {
    dates[date] = {
      morning: morning.has(date),
      evening: evening.has(date),
    }
  }

  const manifest = {
    version: 1,
    generatedAt: localISO(),
    dates,
  }

  await mkdir(ROOT, {recursive: true})
  const target = path.join(ROOT, 'manifest.json')
  const tmp = `${target}.tmp`

  // 先写临时文件再原子替换，避免前端读到半个文件
  await writeFile(tmp, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  await rename(tmp, target)

  const withMorning = morning.size
  const withEvening = evening.size
  console.log(
    `[manifest] ${target}\n` +
    `  日期 ${allDates.length} 个（morning ${withMorning} / evening ${withEvening}）\n` +
    `  最新 ${allDates[0] || '—'}，最旧 ${allDates[allDates.length - 1] || '—'}`
  )
}

main().catch(err => {
  console.error('[manifest] 生成失败:', err.message)
  process.exit(1)
})
