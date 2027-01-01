import {getSiteNameFromUrl} from '../../utils/url';

export type IconMode = 'auto' | 'text' | 'icon' | 'image';
export type Draft = {
    url: string; title: string; iconType:'auto'|'text'|'icon';
    iconValue: string; icon: string; bgColor:string; remark:string;
};
export type SiteSubmission = {sites:Draft[]; groupId:string; folderId?:string; keepOpen:boolean};

export function normalizeShortcutUrl(input:string) {
    const raw = input.trim();
    if (!raw || /[\u0000-\u001f]/.test(raw)) return '';
    if (/^(chrome|edge|about|moz-extension|chrome-extension):/i.test(raw)) return raw;
    if (/^[a-z][\w+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw) && !/^[^/:]+:\d+(?:[/?#]|$)/.test(raw)) return '';
    try {
        const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
        if (url.username || url.password) return '';
        return url.href;
    } catch { return ''; }
}

export function parseShortcutList(value:string) {
    const seen = new Set<string>();
    const sites:Draft[] = [];
    const errors:number[] = [];
    value.split(/\r?\n/).forEach((line,index)=>{
        if(!line.trim()) return;
        const [raw,...title] = line.trim().split(/\s+/);
        const url = normalizeShortcutUrl(raw);
        if(!url) {errors.push(index+1);return;}
        if(seen.has(url))return;
        seen.add(url);
        sites.push({url,title:title.join(' ') || getSiteNameFromUrl(url) || url,iconType:'auto',
            icon:'',iconValue:'',bgColor:'#5075ba',remark:''});
    });
    return {sites,errors};
}

// Store only the small decoded raster. No references to local files or temporary blob URLs.
export async function readShortcutImage(file: File) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 5*1024*1024) {
        throw new Error('请选择 5 MB 以内的 PNG、JPEG、WebP 或 GIF 图片');
    }
    const image = await createImageBitmap(file);
    try {
        const canvas = document.createElement('canvas');
        canvas.width=canvas.height=128;
        const ctx=canvas.getContext('2d');
        if(!ctx) throw new Error('图片处理失败，请重试');
        const side=Math.min(image.width,image.height);
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,128,128);
        return canvas.toDataURL('image/webp',.92);
    } finally {image.close();}
}
