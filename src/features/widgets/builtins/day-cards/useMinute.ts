import {ref, watchEffect} from 'vue';
import {createSharedComposable, useDocumentVisibility} from '@vueuse/core';

// One minute boundary timer across every visible day card, including after sleep.
export const useMinute = createSharedComposable(() => {
  const now = ref(new Date());
  const visibility = useDocumentVisibility();
  watchEffect(onCleanup => {
    if (visibility.value === 'hidden') return;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const date = new Date();
      now.value = date;
      timer = setTimeout(tick, 60000 - date.getTime()%60000);
    }
    tick();
    onCleanup(() => clearTimeout(timer));
  });
  return now;
});
