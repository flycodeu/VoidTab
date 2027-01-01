import {defineAsyncComponent, type Component} from 'vue';

// The icon picker contains the full catalog. A default desktop needs only brand SVGs.
const icons = new Map<string, Component>();
export function resolvePhosphorIcon(name?: string, fallback = 'Question'): Component {
    const key = JSON.stringify([name, fallback]);
    let component = icons.get(key);
    if (!component) {
        component = defineAsyncComponent(async () => {
            const catalog = await import('./phosphorIconMap');
            return catalog.resolvePhosphorIcon(name, fallback);
        });
        icons.set(key, component);
    }
    return component;
}
