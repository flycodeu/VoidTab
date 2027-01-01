<script setup lang="ts">
import {computed} from 'vue';
import {PhFlagPennant, PhMapPin, PhMoonStars, PhSunHorizon} from '@phosphor-icons/vue';
import {daysUntil, defaultCity, periodProgress, solarDay, type SolarCity} from './calendarMath';

const props = defineProps<{kind:string; now:Date; city?:SolarCity; date?:string; title?:string}>();
const place = computed(() => props.city || defaultCity);
const sun = computed(() => solarDay(place.value, props.now));
const progress = computed(() => periodProgress(props.now).map(p => ({
  label:p.label, percent:Math.floor(p.fraction*100), width:(p.fraction*100)+'%',
})));
const days = computed(() => daysUntil(props.date,props.now));
const duration = computed(() => Math.floor(sun.value.minutes/60)+'小时'+sun.value.minutes%60+'分');
const orb = computed(() => {
  const p = sun.value.progress;
  return {left:(10+80*p)+'%', top:(80-4*p*(1-p)*62)+'%'};
});
</script>

<template>
  <span v-if="kind==='daylight'" class="face sky" :class="{night:!sun.light, twilight:['黄昏','清晨'].includes(sun.phase)}"
        :title="place.name+' · '+sun.phase+' · 日出 '+sun.rise+' · 日落 '+sun.set+' · 日照 '+duration">
    <span class="sky-head"><span><PhMapPin weight="fill"/>{{place.name}}</span><small>{{sun.phase}}</small></span>
    <span class="orbit" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path d="M10 80 Q50 -44 90 80" fill="none" stroke="white" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>
      </svg>
      <i v-if="sun.light" :style="orb"/><PhMoonStars v-else weight="fill" class="moon"/>
    </span>
    <svg class="hills" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 21 18 14 39 27 53 25 96 52 135 21 159 25 185 6 200 10V100H0Z" fill="#273e62" opacity=".34"/>
      <path d="M0 17Q42 28 75 47T143 40L200 16V100H0Z" fill="#1b3855" opacity=".6"/>
      <path d="M0 36Q70 66 116 50T200 32V100H0Z" fill="#142a43" opacity=".87"/>
    </svg>
    <span class="hours"><span><PhSunHorizon/>{{sun.rise}}</span><span><PhSunHorizon weight="fill"/>{{sun.set}}</span></span>
    <span class="length">日照 {{duration}}</span>
  </span>
  <span v-else-if="kind==='time_progress'" class="face periods"
        :title="progress.map(p => p.label+' '+p.percent+'%').join(' · ')">
    <span v-for="p in progress" :key="p.label" class="period">
      {{p.label}}<span><i :style="{width:p.width}"/></span><b>{{p.percent}}%</b>
    </span>
  </span>
  <span v-else class="face event" :title="(title || '纪念日')+' · '+(date || '选择日期')">
    <span class="event-head"><PhFlagPennant weight="fill"/><b>{{ title || '纪念日' }}</b></span>
    <span class="count">
      <small>{{days===null?'选择日期':days<0?'已经过去':days>0?'还有':''}}</small>
      <strong v-if="days!==null" :class="{long: Math.abs(days)>999}">{{days===0?'今天':Math.abs(days)}}<em v-if="days">天</em></strong>
    </span>
    <span class="date">{{date?.replace(/-/g,' . ')}}</span>
  </span>
</template>

<style scoped>
.face{width:100%;height:100%;position:relative;display:flex;flex-direction:column;overflow:hidden;isolation:isolate;
  container-type:size;line-height:1.25;font-variant-numeric:tabular-nums;text-align:left}
.periods{background:linear-gradient(143deg,#184347,#0e292f 85%);color:#edfdfa;justify-content:center;gap:10%}
.period{--fill:#7de3be;display:grid;grid-template-columns:auto minmax(0,1fr) 2.6em;align-items:center;gap:7%;padding:0 9%;font-size:clamp(11px,7.5cqmin,19px)}
.period:nth-child(2){--fill:#8ebdff}.period:nth-child(3){--fill:#e0aeed}.period:nth-child(4){--fill:#ffca81}
.period span{height:.54em;overflow:hidden;background:#ffffff25;border-radius:20px}
.period i{display:block;height:100%;border-radius:20px;background:var(--fill)}
.period b{font-weight:550;text-align:right;color:var(--fill)}
@container (max-height:118px){.period{font-size:11px}.period:nth-child(2),.period:nth-child(3){display:none}}
@container (max-width:110px){.period span{display:none}.period{display:flex;justify-content:space-between;padding:0 8%;gap:0}}
@container (max-width:65px){.period:not(:first-child){display:none}.period:first-child{flex-direction:column}}
.sky{color:white;background:linear-gradient(164deg,#27679a,#77b2d1 41%,#ffe4af 69%,#ef996e);text-shadow:0 1px 4px #12244855}
.night{background:radial-gradient(ellipse at bottom right,#ed9e87,#55548a 46%,#182545 84%)}
.twilight{background:linear-gradient(158deg,#604681,#d47576 40%,#ffbb77 64%,#ffdb92)}
.sky-head,.hours,.event-head,.sky-head>span,.hours>span{display:flex;align-items:center;gap:5px;white-space:nowrap}
.sky-head,.hours{justify-content:space-between;position:absolute;inset:9% 8% auto;font-weight:600;font-size:clamp(11px,8cqw,18px)}
.sky-head>span,.event-head b{overflow:hidden;text-overflow:ellipsis}
.sky-head svg,.hours svg,.event-head svg{flex:none}
.sky-head small{font-size:.85em}
.hours{inset:auto 8% 10%;font-size:clamp(11px,8cqw,19px)}
.hills{position:absolute;bottom:0;width:100%;height:44%;z-index:-1}
.orbit{position:absolute;inset:24% 0 28%}
.orbit svg:first-child{width:100%;height:100%;opacity:.63}
.orbit i,.moon{position:absolute;transform:translate(-50%,-50%);width:16cqmin;height:16cqmin}
.orbit i{background:#fff4bf;box-shadow:0 0 6px #fff8b4,0 0 22px 8px #ffca59bd;border-radius:50%}
.moon{left:50%;top:18%;color:#fff4c7}
.length{display:none}
.event{background:linear-gradient(155deg,#fffdf7,#fdf0e3);color:#673829;justify-content:space-between}
.event-head,.date{padding:0 9%;font-size:clamp(11px,8cqmin,18px)}
.event-head{height:27%;background:#bd493e;color:white}
.event-head b{font-weight:550}
.count{display:flex;align-items:baseline;justify-content:center;gap:5px}
.count small,.date{color:#91543c;font-size:clamp(11px,7cqmin,16px)}
.count strong{font-size:clamp(17px,25cqmin,68px);letter-spacing:-.045em}
.count strong.long{font-size:min(15cqmin,43px)}
.count em{font:500 .45em sans-serif;margin-left:4px}
.date{align-self:center;margin-bottom:9%;letter-spacing:.08em}
@container (min-height:220px) and (min-width:180px){.length{position:absolute;display:block;bottom:4%;align-self:center;font-size:12px}.hours{bottom:14%}}
@container (max-height:95px){.date,.sky-head small{display:none}.count{flex:1;align-items:center}.event-head{height:38%}.hours{font-size:12px}.orbit{inset:37% 0 25%}.sky-head{font-size:12px}}
@container (max-width:130px){.hours svg,.sky-head small,.event-head svg,.date,.count small:not(:only-child){display:none}.hours{font-size:11px}.count{flex:1;align-items:center}.event-head{justify-content:center}}
@container (max-width:96px){.hours{flex-direction:column;align-items:center;inset:auto 0 5%;gap:1px}.sky-head{justify-content:center}.sky-head svg{display:none}.orbit{inset:30% 0 41%}.hours>span:first-child{display:none}.hours>span:last-child svg{display:block}.count strong.long{font-size:12px}.event-head{font-size:10px}}
</style>
