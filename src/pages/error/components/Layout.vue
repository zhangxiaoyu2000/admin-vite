<template>
  <div class="error">
    <div class="error-svg">
      <slot />
    </div>
    <router-link to="/" class="error-action">
      <el-button type="primary">
        回到首页
      </el-button>
    </router-link>
  </div>
</template>

<style lang="scss" scoped>
.error {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  &-svg {
    width: 400px;
    margin-bottom: 50px;
  }
}

// 移动端：单列居中、插图自适应、按钮全宽且触摸高度 >= 44px
@media (max-width: 991px) {
  .error {
    box-sizing: border-box;
    height: auto;
    min-height: 100%;
    padding: 24px 20px calc(24px + env(safe-area-inset-bottom));
    &-svg {
      width: 100%;
      max-width: 280px;
      margin-bottom: 32px;
    }
    .error-action {
      display: block;
      width: 100%;
      :deep(.el-button) {
        width: 100%;
        min-height: 44px;
      }
    }
  }
}
</style>
