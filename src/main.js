import {createApp} from 'vue'
import App from './App.vue'
import './style.css'
import {loadHistory, loadToday} from './utils/dataLoader.js'

/* ── 首屏数据预加载（v2.6.0）──────────────────────────
 * 在 Vue 挂载之前就把两条加载链启动起来，让网络请求与 JS 解析并行，
 * 而不是等组件 onMounted 之后才开始。
 *
 * dataLoader 内部对两条链各自缓存 Promise，App.vue 里再次调用
 * 会直接复用同一个 Promise，不会产生重复请求。
 * 这里只负责"提前启动"，失败由 App.vue 正常处理，故吞掉拒绝。
 */
loadToday().catch(() => {})
loadHistory().catch(() => {})

createApp(App).mount('#app')
