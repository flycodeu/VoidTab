<script setup lang="ts">
import type {Component} from 'vue';
import DayFace from '../../builtins/day-cards/DayFace.vue';
import {localDate, type SolarCity} from '../../builtins/day-cards/calendarMath';
import {PhGlobeHemisphereEast, PhCheckCircle, PhCircle, PhCloud, PhGameController, PhNotePencil, PhPuzzlePiece, PhShield, PhSun} from '@phosphor-icons/vue';
import {resolvePhosphorIcon} from '../../../../shared/icons/phosphorIconMap';
import type {WidgetMeta} from '../../../../core/registry/widgets';
import photo from '../../../../assets/lake.webp';

defineProps<{card: WidgetMeta; city?:SolarCity; date?:string; titleText?:string}>();
const today = new Date();
const symbols: Record<string, Component> = {snake: PhGameController, tetris: PhPuzzlePiece, survivor: PhShield};
const toolSamples:Record<string,string>={jwt_sentry:'JWT · HS256',base64_codec:'SGVsbG8=',code_lookup:'200 OK',cron:'0 9 * * 1-5'};
const tones: Record<string, string> = {
  github_trending: '#627087', salary: '#dd7a42', novel_reader: '#298d72', music_embed: '#cd4872',
  holiday: '#cf6456', site_list: '#326cd5', wooden_fish: '#af703a', snake: '#22886c',
  tetris: '#2f83ce', survivor: '#9461ce', stock_ticker: '#278264', clock: '#4365ab',
};
</script>

<template>
  <span class="preview" :class="card.type" aria-hidden="true" :style="{'--tone': tones[card.type]}">
    <DayFace v-if="card.type==='daylight' || card.type==='milestone' || card.type==='time_progress'" :kind="card.type"
             :now="today" :city="city" :date="date ?? localDate(new Date(today.getFullYear()+1,0,1))"
             :title="titleText ?? '新年'"/>
    <span v-else-if="card.type==='ip_info'" class="ip-sample">
      <PhGlobeHemisphereEast size="34" weight="duotone"/>
      <b>203.0.113.8</b><small>公网 IP · 示例</small>
    </span>
    <span v-else-if="card.type === 'calendar'" class="date-sheet">
      <span>{{ today.getMonth() + 1 }} 月</span>
      <b>{{ today.getDate() }}</b>
      <small>{{ today.toLocaleDateString('zh-CN', {weekday: 'long'}) }}</small>
    </span>
    <span v-else-if="card.type === 'terminal_buffer'" class="memo">
      <strong><PhNotePencil :size="15" weight="duotone"/>周末计划</strong>
      <span><PhCheckCircle weight="fill"/><i/></span>
      <span><PhCircle/><i/></span>
      <span><PhCircle/><i/></span>
    </span>
    <template v-else-if="card.type === 'weather'">
      <span class="forecast"><PhSun :size="42" weight="fill"/><PhCloud weight="fill" :size="48"/></span>
      <b>23°</b>
      <small>多云 · 示例</small>
    </template>
    <img v-else-if="card.type === 'photo_wall'" :src="photo" alt=""/>
    <span v-else-if="card.type === 'stock_ticker'" class="trend">
      <svg viewBox="0 0 120 65" fill="none">
        <path d="M4 14H116M4 33H116M4 52H116" stroke="currentColor" opacity=".18" stroke-dasharray="4 4"/>
        <path d="M4 51 20 43 28 49 44 32 52 41 63 22 76 30 90 16 99 21 116 8"
              stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </span>
    <span v-else-if="card.type === 'clock'" class="time">
      {{ today.toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit', hour12: false}) }}
    </span>
    <span v-else-if="card.type === 'music_embed'" class="equalizer">
      <i v-for="(h, i) in [18, 32, 24, 46, 60, 38, 52, 30, 20, 34, 14]" :key="i" :style="{height: h + 'px'}"/>
    </span>
    <span v-else-if="card.type==='github_trending' || card.type==='site_list'" class="short-list">
      <strong>{{card.type==='github_trending'?'GitHub Trending':'阅读清单'}}</strong>
      <span v-for="(row,i) in (card.type==='github_trending'?['vue / core','vitejs / vite','rust / rust']:['GitHub','Notion','Figma'])" :key="row">
        <i>{{i+1}}</i>{{row}}
      </span>
    </span>
    <span v-else-if="card.type==='system_monitor'" class="meters">
      <span v-for="m in [{key:'CPU',v:32},{key:'RAM',v:68}]" :key="m.key">
        {{m.key}} <b>{{m.v}}%</b><i :style="{width:m.v+'%'}"/>
      </span>
    </span>
    <span v-else-if="card.type==='novel_reader'" class="book">
      <b>序章</b><span v-for="n in 5" :key="n"></span>
    </span>
    <span v-else-if="card.collection==='tools'" class="code">
      <component :is="resolvePhosphorIcon(card.icon,'Code')" :size="31" weight="duotone"/>
      {{toolSamples[card.type]}}
    </span>
    <span v-else-if="card.type==='salary' || card.type==='holiday'" class="number">
      <small>{{card.type==='salary'?'今日收入':'下次假期'}}</small>
      <b>{{card.type==='salary'?'¥ 128.40':'12 天'}}</b><i/>
    </span>
    <component v-else :is="symbols[card.type] || resolvePhosphorIcon(card.icon, 'SquaresFour')"
               :size="49" weight="duotone"/>
  </span>
</template>

<style scoped>
.preview {
  --tone: var(--accent-color);
  position: relative; width: 100%; height: clamp(114px, 18vh, 142px);
  display: grid; place-items: center; flex: none; overflow: hidden; border-radius: 17px;
  background: color-mix(in srgb, var(--tone) 10%, var(--settings-panel));
  color: color-mix(in srgb, var(--tone) 82%, var(--settings-text));
}
.short-list,.meters,.number,.code,.book{display:grid;gap:6px;width:80%;max-width:156px;font-size:12px}
.short-list strong{margin-bottom:2px;font-weight:650;white-space:nowrap;font-size:11px}
.short-list i{margin-right:8px;font:600 10px monospace;color:var(--tone)}
.meters{gap:15px}.meters b{float:right}
.meters i,.number i,.book span{display:block;background:currentColor;height:5px;border-radius:4px;opacity:.65;margin-top:4px}
.code,.number{justify-items:center;gap:9px}
.code{font:600 12px monospace}
.number b{font-size:20px}.number i{width:68%;opacity:.4}
.book{padding:10px 14px;gap:2px;background:#fffdf8;box-shadow:0 5px 15px #59401315;max-width:95px;border-radius:3px 10px 10px 3px;color:#856144}
.book span{height:3px;opacity:.35}.book span:last-child{width:66%}
.preview::after {content: ""; position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 1px #5366730d}
small {font-size: 11px; line-height: 1.4}
.ip_info{background:radial-gradient(ellipse at 100% 0,#206575,#15304b 60%,#132034);color:#fff}
.ip-sample{display:grid;gap:6px;justify-items:center;font-size:16px}
.ip-sample svg{color:#74e2dd}.ip-sample small{opacity:.76}
.calendar {--tone: #da756c}
.date-sheet,.memo {display: flex; flex-direction: column; border-radius: 13px; box-shadow: 0 6px 16px #51443317, 0 1px 3px #382d2912}
.date-sheet {align-items: center; width: 86px; padding-bottom: 8px; overflow: hidden; color: #303543; background: white}
.date-sheet > span {width: 100%; background: #db544b; color: white; font-size: 12px; line-height: 24px; text-align: center}
.date-sheet b {font-size: 35px; font-weight: 550; line-height: 43px}
.terminal_buffer {--tone: #eaa632}
.memo {background: #fffdf6; color: #584521; padding: 10px 12px; gap: 6px; width: min(122px, 84%)}
.memo strong, .memo span {display: flex; align-items: center; gap: 6px; font-size: 11px; line-height: 1.4}
.memo svg {color: #cd8f21; flex: none}
.memo i {width: 72%; height: 4px; border-radius: 2px; background: #f1dfb5}
.memo span:nth-child(2) i {width: 48%}
.memo span:last-child i {width: 57%}
.weather {background: linear-gradient(155deg, #4694ec, #396abe 76%); color: white; align-content: center}
.forecast {position: relative; width: 65px; height: 47px}
.forecast svg {position: absolute; bottom: -5px; right: 0; filter: drop-shadow(0 3px 3px #14428132)}
.forecast svg:first-child {color: #ffda76; top: -2px; left: 1px}
.weather b {font-size: 28px; line-height: 34px; font-weight: 500; font-variant-numeric: tabular-nums}
.weather small {color: #f0f7ff}
.photo_wall img {width: 100%; height: 100%; min-height: 0; object-fit: cover}
.trend {width: 76%; max-width: 124px}
.time {letter-spacing: -.05em; font-size: 34px; font-weight: 420; font-variant-numeric: tabular-nums}
.equalizer {display: flex; gap: 4px; align-items: center}
.equalizer i {display: block; width: 5px; border-radius: 3px; background: currentColor}
@media (max-width: 700px) {.preview {height: clamp(112px, 15dvh, 134px)}}
</style>
