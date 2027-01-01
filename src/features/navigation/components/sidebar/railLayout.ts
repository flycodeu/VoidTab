import type {ThemeConfig} from '../../../../core/config/types';

export function usesSideRail(theme: ThemeConfig) {
  return theme.showSidebar && !(theme.homeStyle === 'modern' && theme.centerNav) &&
      (theme.sidebarPos === 'left' || theme.sidebarPos === 'right');
}

// Four full-width characters, with room for the selection background and its inset.
export function minimumRailWidth(iconsOnly = false) {
  return iconsOnly ? 44 : 64;
}

export function railWidth(theme: Pick<ThemeConfig, 'sidebarWidth' | 'sidebarIconsOnly'>) {
  return Math.max(minimumRailWidth(theme.sidebarIconsOnly), theme.sidebarWidth ?? 54);
}

// Reserve the actual control heights before fitting an integral number of snap rows.
export function railLayout(height: number, count: number, modern: boolean, brand: boolean, editing: boolean, iconsOnly = false) {
  const short = height < 320;
  const top = modern ? (short ? 62 : 78) : brand && !short ? 78 : Math.min(42, Math.round(height * .03));
  const action = short ? 32 : 40;
  const gap = short ? 2 : 8;
  const inset = modern ? (short ? 54 : 62) : (short ? 4 : 16);
  const bottom = inset + (modern ? 0 : action + gap);
  const add = !modern || (editing && !short);
  const picker = iconsOnly || short ? 40 : 58;
  const room = height - top - bottom - (add ? action + gap : 0);
  const minimum = iconsOnly ? 42 : height < 540 ? 50 : 54;
  const preferred = iconsOnly ? 50 : Math.min(72, Math.round(46 + height * .021));
  const overflow = count * minimum > room;
  const available = room - (overflow ? picker : 0);
  // Once scrolling is necessary, preserve a comfortable gap even with dozens of groups.
  const pitch = Math.min(preferred, iconsOnly ? 46 : 58);
  const slots = overflow ? Math.max(1, Math.floor(available / pitch)) : Math.max(1, count);
  const row = Math.max(minimum, Math.min(preferred, Math.floor(available / slots)));
  return {top, row, slots, overflow, action, gap, picker, add, inset};
}
