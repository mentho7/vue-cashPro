# 需求：首屏资源优化

## 背景

首屏 JS 里塞了当前用不到的东西，网络请求也要等 Vue 挂载后才开始：

1. **`DocModal.vue`（含手写 Markdown 渲染器）直接打进首屏包**——只有用户点开报告时才需要，却让每个访客都下载并解析它；
2. **数据请求要等 `onMounted`**——JS 解析与网络请求串行，首屏多等一个 RTT；
3. **极光背景整层 `filter: blur(34px)`**——固定层全屏模糊，滚动时每帧重算整屏，低端机掉帧明显。

## 方案

### 1. DocModal 按需加载

`App.vue` 不再静态导入 `DocModal.vue`，改为在**首次打开报告时**动态 `import()`：

```js
const DocModalComp = shallowRef(null)
let docModalLoading = null

function ensureDocModal() {
  if (DocModalComp.value) return Promise.resolve()
  if (!docModalLoading) {
    docModalLoading = import('./components/DocModal.vue')
      .then(mod => { DocModalComp.value = mod.default })
      .catch(err => { docModalLoading = null; throw err })   // 失败不缓存，可重试
  }
  return docModalLoading
}
```

- 并发点击只触发一次请求（`docModalLoading` 复用）；
- 加载失败不缓存，下次点击自动重试；
- 加载失败时显示底部 toast「报告组件加载失败，请检查网络后重试」，而不是静默什么都不发生。

> 试过 `defineAsyncComponent`：它自带的加载态/错误态包装反而让首屏包涨了 0.64 kB（107.19 → 107.83 kB）。改用裸 `import()` + `shallowRef` 后首屏包降到 106.42 kB。

### 2. 首屏数据预加载

`main.js` 在 `createApp().mount()` **之前**就启动两条加载链：

```js
loadToday().catch(() => {})
loadHistory().catch(() => {})
createApp(App).mount('#app')
```

`dataLoader` 内部对两条链各自缓存 Promise，`App.vue` 里再次调用会复用同一个 Promise，**不产生重复请求**（实测仍是 6 个数据请求）。这样网络请求与 Vue 初始化并行，而不是串行。

> 也试过 `<link rel="preload" as="fetch" crossorigin>`：与 `fetch()` 的凭据模式容易不匹配，匹配不上就会**重复下载**，收益不确定且有反效果风险，最终没有采用。

### 3. 极光背景性能

```css
body::before {
  filter: blur(24px);        /* 原 34px */
  will-change: transform;
  transform: translateZ(0);  /* 独立合成层 */
  backface-visibility: hidden;
}
body::after {
  transform: translateZ(0);  /* 星点层静态，滚动不重绘 */
  will-change: transform;
}
```

- 模糊从 34px 降到 24px：`radial-gradient` 本身已是柔和渐变，视觉差异不可辨；
- 提升为独立合成层后，滚动时不再每帧重算整屏模糊。

## 验收

`npm run build` 通过（Vite 8.2.0）。

| 指标 | 优化前 | 优化后 |
|---|---|---|
| 首屏 JS | 107.19 kB | **106.42 kB** |
| DocModal chunk | 打进首屏包 | **独立 3.28 kB**（gzip 1.61 kB） |
| 数据请求数 | 6 | 6（预加载未产生重复请求） |

无头 Chrome + CDP 实测：

- 首屏加载后 `DocModal` chunk 请求数为 **0**；点击预测卡后变为 **1**，弹窗正常渲染（标题「2026年12月14日 ETF盘前预测｜板块轮动与复盘」，正文 59562 字符）；
- 慢速网络（1.5s 延迟 / 200kbps）下骨架屏正常出现，数据落定后无错误态；
- 首屏视觉与优化前一致，极光背景无可见退化。

## 影响文件

- `src/App.vue`（懒加载 DocModal、失败 toast）
- `src/main.js`（首屏数据预加载）
- `src/style.css`（极光层合成层优化、`.doc-error-toast`）
