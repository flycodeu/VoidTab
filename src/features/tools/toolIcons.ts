import type {Component} from 'vue';
import {
  PhCalendarBlank, PhClock, PhClockCounterClockwise, PhCode, PhCpu, PhGlobe,
  PhIdentificationCard, PhKey, PhNotePencil, PhSparkle, PhSquaresFour, PhTerminalWindow,
} from '@phosphor-icons/vue';
import type {ToolId} from '../../core/search/toolCatalog';

export const toolIcons: Record<ToolId | 'tools', Component> = {
  memo: PhNotePencil,
  calendar: PhCalendarBlank,
  base64: PhCode,
  jwt: PhKey,
  cron: PhClock,
  codes: PhIdentificationCard,
  ip: PhGlobe,
  system: PhCpu,
  ai: PhSparkle,
  terminal: PhTerminalWindow,
  history: PhClockCounterClockwise,
  tools: PhSquaresFour,
};
