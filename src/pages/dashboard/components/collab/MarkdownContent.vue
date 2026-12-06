<script lang="ts" setup>
import MarkdownIt from "markdown-it"

/**
 * 聊天消息 markdown 渲染
 * - 入口：ChatWindow 的 message / question / summary 气泡
 * - 安全：html:false 关闭原始 HTML，后端内容只按 markdown 渲染，避免注入
 * - 外链统一新窗口打开并带 noopener，防止 window.opener 反向控制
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

const html = computed(() => md.render(props.content || ""))
</script>

<template>
  <!-- 内容已经过 markdown-it html:false 转义，仅保留 markdown 生成的标签 -->
  <div class="markdown-body" v-html="html" />
</template>

<style lang="scss" scoped>
.markdown-body {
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
    margin: 6px 0;
    padding: 8px 10px;
    overflow-x: auto;
    background: var(--el-fill-color-light);
    border-radius: 6px;
    code {
      padding: 0;
      background: transparent;
    }
  }
  :deep(blockquote) {
    margin: 6px 0;
    padding-left: 8px;
    color: var(--el-text-color-secondary);
    border-left: 3px solid var(--el-border-color);
  }
  :deep(table) {
    width: 100%;
    margin: 6px 0;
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
</style>
