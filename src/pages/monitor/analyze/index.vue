<script lang="ts" setup>
import type { AnalyzeResponseData } from "@@/apis/monitor/type"
import { analyzeApi } from "@@/apis/monitor"
import { healthTagType, severityTagType } from "@@/utils/format"
import StatusView from "@/pages/monitor/realtime/components/StatusOverview.vue"

/** 附加要求最大长度（与后端 security.max_extra_chars 一致） */
const MAX_EXTRA = 500

const extra = ref("")

const loading = ref(false)

const result = ref<AnalyzeResponseData | null>(null)

async function runAnalyze() {
  if (loading.value) return
  loading.value = true
  try {
    result.value = await analyzeApi(extra.value.trim())
    ElMessage.success(`分析完成 · ${result.value.analysis.source}`)
  }
  catch (error: any) {
    ElMessage.error(error?.message || "分析失败")
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>AI 智能分析</span>
          <el-button type="primary" :loading="loading" @click="runAnalyze">
            {{ loading ? "分析中（约 3~20 秒）…" : "开始分析" }}
          </el-button>
        </div>
      </template>

      <el-input
        v-model="extra"
        type="textarea"
        :rows="2"
        :maxlength="MAX_EXTRA"
        show-word-limit
        placeholder="附加要求（可选，例如：重点检查 SSH 登录风险和 8000 端口异常）"
      />

      <el-alert v-if="result" type="success" :closable="false" class="result-summary">
        <template #title>
          <el-tag :type="healthTagType(result.analysis.health_level)" size="small">{{ result.analysis.health_level }}</el-tag>
          <el-tag size="small" type="info" class="ml8">来源 {{ result.analysis.source }}</el-tag>
          <el-tag size="small" type="info" class="ml8">耗时 {{ result.elapsed_ms }} ms</el-tag>
          <el-tag v-if="result.analysis_id" size="small" type="info" class="ml8">记录 #{{ result.analysis_id }}</el-tag>
        </template>
        <div class="summary">{{ result.analysis.summary }}</div>
        <div v-if="result.analysis.error" class="fallback">
          降级原因：{{ result.analysis.error }}
        </div>
      </el-alert>

      <template v-if="result">
        <div v-if="result.analysis.issues?.length" class="section">
          <div class="section-title">发现问题</div>
          <ul class="issues">
            <li v-for="(it, i) in result.analysis.issues" :key="i">
              <el-tag size="small" :type="severityTagType(it.severity)" class="mr8">{{ it.severity }}</el-tag>{{ it.message }}
            </li>
          </ul>
        </div>

        <div v-if="result.analysis.recommendations?.length" class="section">
          <div class="section-title">建议</div>
          <ul class="recs">
            <li v-for="(x, i) in result.analysis.recommendations" :key="i">{{ x }}</li>
          </ul>
        </div>

        <el-collapse class="section">
          <el-collapse-item title="查看原始输出（raw_output）" name="raw">
            <pre class="raw">{{ result.analysis.raw_output || "（无）" }}</pre>
          </el-collapse-item>
        </el-collapse>

        <div class="section">
          <div class="section-title">分析时采集的快照 · {{ result.timestamp }}</div>
          <StatusView :status="result.status" />
        </div>
      </template>

      <el-empty v-else description="尚未执行分析：点击右上角「开始分析」采集当前状态并交给大模型" />
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.result-summary {
  margin-top: 14px;
  .summary {
    font-size: 13.5px;
    line-height: 1.6;
    white-space: pre-wrap;
  }
  .fallback {
    margin-top: 6px;
    font-size: 12px;
    color: var(--el-color-warning);
  }
  .ml8 {
    margin-left: 8px;
  }
}
.section {
  margin-top: 14px;
  .section-title {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    margin-bottom: 6px;
  }
  ul {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
    li {
      margin-bottom: 5px;
      .mr8 {
        margin-right: 6px;
      }
    }
  }
  .raw {
    max-height: 320px;
    overflow: auto;
    font-size: 11.5px;
    background: var(--el-fill-color-light);
    padding: 10px;
    border-radius: 6px;
    white-space: pre-wrap;
  }
}
</style>
