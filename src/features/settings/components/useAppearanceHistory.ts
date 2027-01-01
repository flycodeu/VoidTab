import {computed, onUnmounted, shallowReactive, watch, type Ref} from 'vue';
import {wallpaperStorage} from '../../../core/wallpaper/storage';
import {useConfigStore} from '../../../stores/useConfigStore';

type ThemeSnapshot = Record<string, unknown>;
const snapshot = (theme: object): ThemeSnapshot => Object.fromEntries(
  Object.entries(theme).map(([key, value]) => [key, value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value]),
);
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

// Capture local edits while an appearance page is active. A storage refresh
// replaces the theme object and must never become part of the undo history.
export function useAppearanceHistory(isAppearance: Ref<boolean>) {
  const store = useConfigStore();
  const changes = shallowReactive(new Map<string, unknown>());
  let undoing = false;
  let previous = snapshot(store.config.theme);

  watch(() => store.config.theme, (theme, original) => {
    const current = snapshot(theme);
    const local = theme === original && isAppearance.value && !undoing;
    for (const key of new Set([...Object.keys(previous), ...Object.keys(current)])) {
      if (same(previous[key], current[key])) continue;
      if (!local || (changes.has(key) && same(changes.get(key), current[key]))) changes.delete(key);
      else if (!changes.has(key)) changes.set(key, previous[key]);
    }
    previous = current;
  }, {deep: true, flush: 'sync'});

  function revert() {
    const theme = store.config.theme;
    undoing = true;
    try {
      for (const [key, value] of [...changes]) {
        if (value === undefined) Reflect.deleteProperty(theme, key);
        else Reflect.set(theme, key, value);
      }
      changes.clear();
    } finally {
      undoing = false;
    }
    void store.saveConfig();
  }

  // Delay an explicit local file removal until the user leaves the preview.
  const cleared = new Set<string>();
  function clearLocalWallpaper(key: string) {
    if (key) cleared.add(key);
  }
  onUnmounted(() => {
    for (const key of cleared) {
      if (store.config.theme.wallpaper !== 'idb:' + key) void wallpaperStorage.remove(key).catch(() => {});
    }
  });
  return {canRevert: computed(() => changes.size > 0), revert, clearLocalWallpaper};
}
