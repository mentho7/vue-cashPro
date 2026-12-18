/* ─── fetch 封装 ────────────────────────────── */

/* 可重试的错误：网络层失败、超时、5xx、截断/损坏的 JSON（可能是上传中的半文件）。
   真实 404 / 站点 HTML 回退属于"文件不存在"，重试没有意义。 */
function isRetryable(err) {
  if (!err) return false
  if (typeof err.retryable === 'boolean') return err.retryable
  const s = err.status
  return typeof s === 'number' ? s >= 500 : true
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function timeoutError() {
  const err = new Error('请求超时')
  err.kind = 'timeout'
  err.retryable = true          // 网络层失败值得再试一次
  err.network = true
  return err
}

function networkError() {
  const err = new Error('网络请求失败，请检查网络连接')
  err.kind = 'network'
  err.retryable = true
  err.network = true
  return err
}

/** 站点 404 回退页通常是 HTML 文档；只有这种内容才按"文件不存在"处理 */
function looksLikeHtml(text) {
  return /^\s*</.test(String(text || ''))
}

/**
 * 单次请求（不含重试）。
 * 取消信号覆盖两段：等待响应头 + 读取响应正文；定时器只在整次请求结束后清理。
 * 网络层失败统一转成中文文案；kind 标记错误类别供上层区分。
 */
async function fetchOnce(url, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  let timedOut = false
  const timer = controller && timeoutMs
    ? setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
    : null

  try {
    let resp
    try {
      // 数据文件必须每次向服务器确认：no-store 既不复用浏览器缓存，也不把失败/半文件写进缓存，
      // 用户点重试或同一轮重试都能拿到服务器上的最新状态（不依赖缓存失效）。
      resp = await fetch(url, {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      })
    } catch (e) {
      throw (timedOut || (e && e.name === 'AbortError')) ? timeoutError() : networkError()
    }

    if (!resp.ok) {
      const err = new Error(resp.status >= 500 ? '服务端暂时不可用' : `请求失败（HTTP ${resp.status}）`)
      err.status = resp.status
      err.kind = resp.status === 404 ? 'notFound' : 'http'
      err.retryable = resp.status >= 500
      throw err
    }

    // 静态托管常见行为：文件不存在时回退到 index.html（200 + HTML）。
    // 因此不能只看状态码，必须先确认拿到的是 JSON；读取正文也在同一个超时信号内。
    let text
    try {
      text = await resp.text()
    } catch (e) {
      throw (timedOut || (e && e.name === 'AbortError')) ? timeoutError() : networkError()
    }

    let parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      if (looksLikeHtml(text)) {
        const err = new Error('站点返回 HTML 回退页')
        err.status = 404          // 兼容旧调用方：按"文件不存在"处理
        err.kind = 'htmlFallback'
        err.nonJSON = true
        err.retryable = false
        throw err
      }
      const err = new Error('返回内容不是有效 JSON')
      err.kind = 'invalidJson'
      err.nonJSON = true
      err.retryable = true        // 截断/损坏可能是写入未完成，重试一次
      throw err
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const err = new Error('返回 JSON 根节点不是对象')
      err.kind = 'invalidJson'
      err.nonJSON = true
      err.retryable = false
      throw err
    }

    return parsed
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/* 重试统计：供 UI 提示"已自动重试" */
let retryCount = 0

/** 读取累计自动重试次数（用于诊断与提示） */
export function getRetryCount() { return retryCount }

export function resetRetryCount() { retryCount = 0 }

/**
 * 带一次自动重试的请求（v2.4.0）。
 *
 * - 网络失败 / 超时 / 5xx / 截断 JSON：默认等待 400ms 后重试一次
 * - 真实 404 / HTML 回退 / 根节点非法：不重试
 * - 第二次仍失败：抛出原始错误，由上层渲染失败态
 */
async function fetchJSON(url, options = {}) {
  const {retries = 1, timeoutMs = 15000, baseDelay = 400} = options

  let lastErr
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchOnce(url, timeoutMs)
    } catch (err) {
      lastErr = err
      const canRetry = attempt < retries && isRetryable(err)
      if (!canRetry) break

      retryCount++
      console.warn(
        `[CashPro] 请求失败，${baseDelay * Math.pow(2, attempt)}ms 后重试 (${attempt + 1}/${retries}):`,
        url, err.message
      )
      await sleep(baseDelay * Math.pow(2, attempt))
    }
  }
  throw lastErr
}

/**
 * 读取一个报告/索引文件，区分三种"没拿到有效数据"的情况：
 *   notFound     HTTP 404，文件确实不存在
 *   htmlFallback 200 + 站点 HTML 回退页（静态托管对缺失文件的常见响应）
 *   其他错误（坏 JSON、5xx、超时、断网）照常抛出，由调用方决定记为失败。
 */
export async function fetchReport(url, options = {}) {
  try {
    return {ok: true, data: await fetchJSON(url, options)}
  } catch (err) {
    if (err && (err.kind === 'notFound' || err.kind === 'htmlFallback')) {
      return {
        ok: false,
        kind: err.kind,
        reason: err.kind === 'htmlFallback' ? '站点返回 HTML 回退页，文件不存在或未发布' : 'HTTP 404',
        message: err.message,
      }
    }
    throw err
  }
}

/** 缺失（真实 404 / HTML 回退）视为"文件还没生成"，返回 null；坏 JSON 与网络错误照常抛出 */
export async function fetchOptional(url, options = {}) {
  const result = await fetchReport(url, options)
  return result.ok ? result.data : null
}
