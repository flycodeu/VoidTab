<script setup lang="ts">
import {onBeforeUnmount, ref} from 'vue';
import {
  PhArrowSquareOut,
  PhCheck,
  PhCode,
  PhCopy,
  PhGithubLogo,
  PhGlobe,
  PhUserCircle,
  PhWarning
} from '@phosphor-icons/vue';

const githubUrl = 'https://github.com/flycodeu/VoidTab';
const blogUrl = 'https://www.flycodeu.icu';
const wechatId = 'flycodehub';
const copyState = ref<'idle' | 'success' | 'error'>('idle');



let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

onBeforeUnmount(() => {
  if (feedbackTimer) clearTimeout(feedbackTimer);
});

const resetCopyState = () => {
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    copyState.value = 'idle';
  }, 2200);
};

const fallbackCopy = (value: string) => {
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();

  let success = false;
  try {
    success = document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
  return success;
};

const copyWechat = async () => {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(wechatId);
      copyState.value = 'success';
      resetCopyState();
      return;
    }
    copyState.value = fallbackCopy(wechatId) ? 'success' : 'error';
  } catch {
    copyState.value = 'error';
  }
  resetCopyState();
};
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <h3 class="pref-heading section-heading"><PhUserCircle weight="duotone"/>程序员飞云</h3>
      <p class="pref-note">VoidTab 作者</p>
      <p class="pref-heading"><PhCode/>Java / Spring Boot / Python</p>
    </section>
    <section class="pref-block">
      <a class="pref-line" :href="githubUrl" target="_blank" rel="noopener noreferrer">
        <span class="pref-heading"><PhGithubLogo weight="fill"/>GitHub 项目</span>
        <span class="destination">flycodeu / VoidTab<PhArrowSquareOut size="16"/></span>
      </a>
      <a class="pref-line" :href="blogUrl" target="_blank" rel="noopener noreferrer">
        <span class="pref-heading"><PhGlobe weight="duotone"/>个人博客</span>
        <span class="destination">{{ blogUrl }}<PhArrowSquareOut size="16"/></span>
      </a>
    </section>
    <section class="pref-block">
      <div class="pref-line">
        <span class="pref-heading"><PhUserCircle weight="duotone"/>微信 · {{ wechatId }}</span>
        <button type="button" class="pref-button" @click="copyWechat">
          <PhCheck v-if="copyState === 'success'"/><PhCopy v-else/>
          {{ copyState === 'success' ? '已复制' : '复制微信号' }}
        </button>
      </div>
      <p v-if="copyState === 'error'" class="pref-heading" role="alert"><PhWarning/>复制失败，请手动复制 {{ wechatId }}</p>
    </section>
  </div>
</template>

<style scoped>
.destination {display: inline-flex; align-items: center; gap: 8px; color: var(--settings-text-secondary); font-size: 13px}
a:hover .destination {color: var(--ink)}
@container preferences (max-width: 355px) {
  .pref-line {flex-wrap: wrap; gap: 6px}
}
</style>
