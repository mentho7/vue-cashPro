// 归档窗口的纯 JS 复刻，仅用于防漂移测试（权威实现是 deploy/cashpro-report-retention.py，由 Python 测试覆盖）。
// 保留规则：今天单独保留；历史样本按「今天之前、早晚报齐全」的完整历史日计数，保留最新 retain 个；
// 早于最旧保留完整历史日的所有日期（含单边）归档；完整日不足时窗口未满，不归档任何文件。
export function sliceRetention(reports, today, retain = 5) {
  const complete = Object.keys(reports)
    .filter(day => day < today && reports[day].morning && reports[day].evening)
    .sort()
    .reverse()
  const keptHistory = complete.slice(0, retain)
  if (!keptHistory.length) return {expired: [], keptHistory: []}
  const cutoff = keptHistory[keptHistory.length - 1]
  const expired = Object.keys(reports)
    .filter(day => day !== today && day < cutoff && !keptHistory.includes(day))
    .sort()
  return {expired, keptHistory}
}
