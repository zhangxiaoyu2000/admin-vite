<script lang="ts" setup>
import { configApi } from "@@/apis/system"

const loading = ref(false)

const cfg = ref<Record<string, any> | null>(null)

/** 前端二次遮蔽敏感项（后端已遮蔽 DB 密码，但 api_key / auth.secret 目前仍会返回） */
const SENSITIVE_KEY = /(api_key|secret|password|token)/i

function mask(value: any): any {
  if (Array.isArray(value)) return value.map(mask)
  if (value && typeof value === "object") {
    const out: Record<string, any> = {}
    Object.keys(value).forEach((k) => {
      out[k] = SENSITIVE_KEY.test(k) && value[k] ? "***" : mask(value[k])
    })
    return out
  }
  return value
}

async function load() {
  loading.value = true
  try {
    cfg.value = mask(await configApi())
  }
  catch (error: any) {
    ElMessage.error(error?.message || "加载配置失败")
  }
  finally {
    loading.value = false
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(cfg.value, null, 2))
    ElMessage.success("已复制到剪贴板")
  }
  catch {
    ElMessage.error("复制失败，请手动选择文本")
  }
}

onMounted(() => load())
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <template #header>
        <div class="card-header">
          <span>运行配置 <el-tag size="small" type="warning" class="ml8">敏感项已遮蔽</el-tag></span>
          <div>
            <el-button size="small" :loading="loading" @click="load">刷新</el-button>
            <el-button size="small" @click="copy">复制 JSON</el-button>
          </div>
        </div>
      </template>
      <el-alert type="info" :closable="false" show-icon title="配置修改需直接编辑服务器上的 config.json（权限 600）；阈值/快照/监控间隔类改动热加载无需重启，auth.secret / database / llm.providers 需重启生效。" />
      <pre v-if="cfg" class="json">{{ JSON.stringify(cfg, null, 2) }}</pre>
      <el-empty v-if="!cfg" description="加载中…" />
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.ml8 {
  margin-left: 8px;
}
.json {
  margin-top: 12px;
  max-height: 70vh;
  overflow: auto;
  font-size: 12px;
  line-height: 1.5;
  background: var(--el-fill-color-light);
  padding: 12px;
  border-radius: 8px;
}
</style>
