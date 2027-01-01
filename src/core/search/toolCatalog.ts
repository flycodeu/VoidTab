export type ToolId = 'memo' | 'calendar' | 'base64' | 'jwt' | 'cron' | 'codes' | 'ip' | 'system'
    | 'history' | 'ai' | 'terminal';

export interface Tool {
    id: ToolId;
    title: string;
    description: string;
    aliases: string[];
    widget?: string;
}

// 搜索和工具箱共用这份轻量索引。弹窗、计时器和网络请求都在用户打开后加载。
export const tools: readonly Tool[] = [
    {id: 'memo', title: '备忘录', description: '记录和查找笔记', aliases: ['笔记', '便签', 'note'], widget: 'terminal_buffer'},
    {id: 'calendar', title: '日历', description: '农历与节假日', aliases: ['日期', '假期', '节假日'], widget: 'calendar'},
    {id: 'base64', title: 'Base64 编解码', description: '本地转换文本', aliases: ['b64', '编码', '解码'], widget: 'base64_codec'},
    {id: 'jwt', title: 'JWT 解析', description: '查看令牌内容与过期时间', aliases: ['token', '令牌'], widget: 'jwt_sentry'},
    {id: 'cron', title: 'Cron 助手', description: '生成表达式，查看执行时间', aliases: ['定时', '表达式'], widget: 'cron'},
    {id: 'codes', title: '编码速查', description: '国家、城市、电话和货币', aliases: ['区号', '国家', '城市', '货币', '电话'], widget: 'code_lookup'},
    {id: 'ip', title: 'IP 信息', description: '联网查询公网地址', aliases: ['公网', '地址'], widget: 'ip_info'},
    {id: 'system', title: '系统监控', description: '查看资源使用与网络延迟', aliases: ['cpu', '内存', '网络', 'monitor'], widget: 'system_monitor'},
    {id: 'history', title: '历史记录', description: '搜索和访问记录', aliases: ['记录', '历史']},
    {id: 'ai', title: 'AI 助手', description: '打开对话与模型配置', aliases: ['对话', 'chat']},
    {id: 'terminal', title: '终端', description: '用命令操作桌面', aliases: ['cmd', '命令行']},
];

export interface ToolPreferences {
    enableHistory: boolean;
    enableTerminal: boolean;
}

export function availableTools(preferences: ToolPreferences) {
    return tools.filter(tool => (tool.id !== 'history' || preferences.enableHistory)
        && (tool.id !== 'terminal' || preferences.enableTerminal !== false));
}

export function matchingTools(query: string, preferences: ToolPreferences) {
    const key = query.trim().toLowerCase();
    return availableTools(preferences).filter(tool =>
        [tool.id, tool.title, ...tool.aliases].some(keyword => keyword.toLowerCase().includes(key)));
}
