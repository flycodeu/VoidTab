import {readWeatherCity, type WeatherCity} from '../weather/weatherCity';

export type SolarCity = WeatherCity & {timezone: string};
export const defaultCity: SolarCity = {name:'北京', latitude:39.9042, longitude:116.4074, timezone:'Asia/Shanghai'};

export function readSolarCity(input: unknown): SolarCity | null {
  const city = readWeatherCity(input);
  const timezone = (input as Partial<SolarCity> | null)?.timezone;
  if (!city || typeof timezone !== 'string' || !timezone) return null;
  try {
    new Intl.DateTimeFormat('en', {timeZone: timezone});
    return {...city, timezone};
  } catch { return null; }
}

const dayMs = 86400000;
const pad = (n: number) => String(n).padStart(2,'0');
export function localDate(now: Date) {
  return [now.getFullYear(), pad(now.getMonth()+1), pad(now.getDate())].join('-');
}

// Count calendar boundaries. Local days with a DST change need not last 24 hours.
export function daysUntil(date: unknown, today: Date): number | null {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const target = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0,10) !== date) return null;
  return (target - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / dayMs;
}

// Use the local wall clock for day/week progress, including weeks with a DST change.
export function periodProgress(now: Date) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const fraction = (now.getHours()*60 + now.getMinutes())/1440;
  const dayOfYear = (Date.UTC(y,m,d) - Date.UTC(y,0,1))/dayMs;
  const yearLength = (Date.UTC(y+1,0,1) - Date.UTC(y,0,1))/dayMs;
  return [
    {label:'今日', fraction},
    {label:'本周', fraction:((now.getDay()+6)%7+fraction)/7},
    {label:'本月', fraction:(d-1+fraction)/new Date(y,m+1,0).getDate()},
    {label:'今年', fraction:(dayOfYear+fraction)/yearLength},
  ];
}

// NOAA General Solar Position Calculations, approximate local horizon at -0.833°.
// https://www.gml.noaa.gov/grad/solcalc/solareqns.PDF
export function solarDay(city: SolarCity, now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone:city.timezone, year:'numeric', month:'2-digit', day:'2-digit',
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const year = value('year');
  const midnight = Date.UTC(year, value('month')-1, value('day'));
  const start = Date.UTC(year,0,1);
  const g = 2*Math.PI*(midnight-start)/(Date.UTC(year+1,0,1)-start);
  const {sin,cos,tan} = Math;
  const rad = Math.PI/180;
  const lat = city.latitude*rad;
  const eq = 229.18*(.000075+.001868*cos(g)-.032077*sin(g)-.014615*cos(2*g)-.040849*sin(2*g));
  const dec = .006918-.399912*cos(g)+.070257*sin(g)-.006758*cos(2*g)+.000907*sin(2*g)
      -.002697*cos(3*g)+.00148*sin(3*g);
  const hour = cos(90.833*rad)/(cos(lat)*cos(dec))-tan(lat)*tan(dec);
  const polar = hour >= 1 ? '极夜' : hour <= -1 ? '极昼' : '';
  const halfDay = 4*Math.acos(Math.min(1, Math.max(-1,hour)))/rad;
  const noon = 720-4*city.longitude-eq;
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone:city.timezone, hourCycle:'h23', hour:'2-digit', minute:'2-digit',
  });
  const at = (minutes: number) => midnight + Math.round(minutes)*60000;
  const rise = at(noon-halfDay), set = at(noon+halfDay);
  const elapsed = now.getTime()-rise;
  const light = polar ? polar === '极昼' : elapsed >= 0 && now.getTime() < set;
  const progress = polar ? 0.5 : Math.max(0,Math.min(1, elapsed / Math.max(1,set-rise)));
  return {
    rise: polar ? '—' : fmt.format(rise), set: polar ? '—' : fmt.format(set),
    phase: polar || (!light ? '夜晚' : progress < .12 ? '清晨' : progress > .88 ? '黄昏' : '白昼'),
    light, progress, minutes: Math.round((set-rise)/60000),
  };
}
