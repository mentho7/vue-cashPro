# 缺陷：移动端历史数据表格行高畸形

## 现象

移动端（≤860px）历史数据表格中，一行被撑到数百像素高：

- 日期、情绪等短字段被垂直拉伸，与右侧长文本不在同一水平线；
- 「利好方向 / 利空方向」列被压到约 80px 宽，板块名逐字换行成竖排；
- 整表出现容器内横向滚动条，但滚动后内容仍错位。

截图见需求提出时附带的 799×857 移动端截图。

## 根因

1. `--table-cols` 在 640px 断点把 7 列压成 `80px 56px minmax(110px,1.2fr) minmax(80px,1fr) minmax(80px,1fr) 56px minmax(100px,1fr)`，可用宽度不足，长板块名只能逐字断行。
2. 行高由内容决定（无约束），任何一列换行都会把整行拉高，而 `align-items: start` 让短字段停留在顶部，视觉上「错位」。
3. `.table-tag-inline` 在 v2.1.0 改为可换行后，长名称换行行数不可控。

## 修法

- 860px 以下：`--table-cols: 100px 64px 220px 240px 240px 76px 200px`（固定值，不再压缩）。
- `--table-row-h: 96px`，`.table-row` 用 `height` + `align-items: center` + `overflow: hidden` 固定行高。
- 表头与数据行 `width: max-content; min-width: 100%`，横向滚动交给 `.table-shell`，表头随行同步滚动。
- 摘要类单元格 `-webkit-line-clamp: 3`；板块标签 `white-space: nowrap` + 省略号 + `title` 提供完整名称。
- 删除 640px 断点中重复的 `--table-cols` 声明，列宽只在 860px 断点定义一次。

## 验收

- 390px 视口：行高恒为 96px，`rowScrollHeight === rowClientHeight`，无内容裁切。
- 左 / 中 / 右三处滚动位置：板块标签完整显示，不换行、不出现省略号。
- 桌面端（>860px）布局与 v2.1.0 一致，无回归。
- `npm run build` 通过。

## 影响文件

- `src/style.css`（860px / 640px 断点）
- `src/components/HistoryTable.vue`（板块标签补 `title`）
