<script lang="ts" setup>
/**
 * 应用版本发布（规划中）
 * 需要后端新增：
 *   1. multipart 上传接口（APK/IPA/ZIP）
 *   2. app_releases 表（version、channel、notes、file_path、size、download_count、published_at）
 *   3. 下载接口 + 下载计数
 *   4. RBAC 新增权限标识 app（当前复用 config 权限占位）
 */
</script>

<template>
  <div class="app-container">
    <el-card shadow="never">
      <template #header>
        <span>版本管理 <el-tag size="small" type="warning" class="ml8">规划中</el-tag></span>
      </template>

      <el-result icon="info" title="应用版本发布模块待开发" sub-title="前端页面骨架已就位，等待后端提供上传 / 列表 / 下载接口后接入。">
        <template #extra>
          <el-collapse>
            <el-collapse-item title="接口与数据设计（待后端实现）" name="design">
              <pre class="design">
POST   /app/releases            require_app   multipart: file, version, channel, notes
GET    /app/releases            require_app   列表（分页，含下载量）
GET    /app/releases/{id}/file  公开或鉴权    下载文件（Content-Disposition）
DELETE /app/releases/{id}       require_app   下架版本

CREATE TABLE app_releases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  version VARCHAR(32) NOT NULL,
  channel VARCHAR(32) DEFAULT 'release',      -- release / beta / gray
  platform VARCHAR(16) DEFAULT 'android',     -- android / ios
  file_path VARCHAR(512) NOT NULL,
  file_size BIGINT DEFAULT 0,
  notes TEXT,
  download_count INT DEFAULT 0,
  published_at TIMESTAMP,
  KEY idx_version (version, channel)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;</pre>
            </el-collapse-item>
            <el-collapse-item title="页面规划" name="pages">
              <ul class="plan">
                <li>版本列表：版本号 / 渠道 / 平台 / 大小 / 下载量 / 发布时间 / 状态</li>
                <li>发布表单：拖拽上传（带进度）、版本号校验、发布说明 Markdown 编辑</li>
                <li>下载统计：按日下载量趋势图（ECharts）</li>
                <li>灰度管理：渠道标签 + 按比例下发（后端能力）</li>
                <li>下载页（C 端）：独立于本后台的公开页面，展示最新版本与更新日志</li>
              </ul>
            </el-collapse-item>
          </el-collapse>
        </template>
      </el-result>
    </el-card>
  </div>
</template>

<style lang="scss" scoped>
.ml8 {
  margin-left: 8px;
}
.design {
  font-size: 12px;
  line-height: 1.5;
  background: var(--el-fill-color-light);
  padding: 12px;
  border-radius: 8px;
  overflow: auto;
}
.plan {
  font-size: 13px;
  padding-left: 18px;
  li {
    margin-bottom: 6px;
  }
}
</style>
