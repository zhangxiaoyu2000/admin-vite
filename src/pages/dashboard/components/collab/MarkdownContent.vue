<script lang="ts" setup>
import MarkdownIt from "markdown-it"

/**
 * 聊天消息 markdown 渲染
 * - 入口：ChatWindow 的 message / question / summary 气泡
 * - 安全：html:false 关闭原始 HTML，后端内容只按 markdown 渲染，避免注入
 * - 外链统一新窗口打开并带 noopener，防止 window.opener 反向控制
 * - 表格外包一层可横向滚动的容器，移动端窄屏也能看全宽表格（桌面端渲染不变）
 */

const props = defineProps<{
  /** markdown 原文（消息接口/WS 帧的 content） */
  content: string
}>()

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true
})

const defaultLinkOpen = md.renderer.rules.link_open
  || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet("target", "_blank")
  tokens[idx].attrSet("rel", "noopener noreferrer")
  return defaultLinkOpen(tokens, idx, options, env, self)
}

// 表格包一层滚动容器：只改外层结构，表格本身的渲染与桌面端一致
const defaultTableOpen = md.renderer.rules.table_open
  || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
  `<div class="table-wrap">${defaultTableOpen(tokens, idx, options, env, self)}`

const defaultTableClose = md.renderer.rules.table_close
  || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.table_close = (tokens, idx, options, env, self) =>
  `${defaultTableClose(tokens, idx, options, env, self)}</div>`

const html = computed(() => md.render(props.content || ""))
</script>

<template>
  <!-- 内容已经过 markdown-it html:false 转义，仅保留 markdown 生成的标签 -->
  <div class="markdown-body" v-html="html" />
</template>

<style lang="scss" scoped>
.markdown-body {
  min-width: 0;
  font-size: 13px;
  line-height: 1.7;
  word-break: break-word;
  :deep(p) {
    margin: 0 0 6px;
    &:last-child {
      margin-bottom: 0;
    }
  }
  :deep(h1),
  :deep(h2),
  :deep(h3),
  :deep(h4) {
    margin: 10px 0 6px;
    font-size: 14px;
    font-weight: 600;
    &:first-child {
      margin-top: 0;
    }
  }
  :deep(ul),
  :deep(ol) {
    margin: 4px 0 6px;
    padding-left: 20px;
  }
  :deep(li) {
    margin-bottom: 2px;
  }
  :deep(code) {
    padding: 1px 4px;
    font-size: 12px;
    background: var(--el-fill-color-light);
    border-radius: 4px;
  }
  :deep(pre) {
    max-width: 100%;
    margin: 6px 0;
    padding: 8px 10px;
    overflow-x: auto;
    background: var(--el-fill-color-light);
    border-radius: 6px;
    code {
      padding: 0;
      background: transparent;
      // 代码块整体横向滚动，不在气泡内换行挤压
      white-space: pre;
    }
  }
  :deep(img) {
    max-width: 100%;
    height: auto;
  }
  :deep(blockquote) {
    margin: 6px 0;
    padding-left: 8px;
    color: var(--el-text-color-secondary);
    border-left: 3px solid var(--el-border-color);
  }
  // 表格横向滚动容器：宽表在窄屏可滑动，不会撑破气泡
  :deep(.table-wrap) {
    max-width: 100%;
    margin: 6px 0;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
  :deep(table) {
    width: 100%;
    margin: 0;
    font-size: 12px;
    border-collapse: collapse;
  }
  :deep(th),
  :deep(td) {
    padding: 4px 6px;
    border: 1px solid var(--el-border-color-lighter);
  }
  :deep(th) {
    font-weight: 600;
    background: var(--el-fill-color-lighter);
  }
}

/* 移动端：表格按内容宽度展开，超出气泡宽度时在 .table-wrap 内横向滚动 */
@media (max-width: 991px) {
  .markdown-body {
    :deep(table) {
      width: max-content;
      min-width: 100%;
    }
    :deep(th),
    :deep(td) {
      white-space: nowrap;
    }
    :deep(pre) {
      // 代码块保留横向滚动，避免长行把气泡撑宽
      word-break: normal;
      overflow-wrap: normal;
    }
  }
}
</style>
