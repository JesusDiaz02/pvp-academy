import type { ChangelogEntry } from './types';

const SEEN_KEY = 'pvp-academy.novedades-visto';
export const lastSeen = () => localStorage.getItem(SEEN_KEY) ?? '';
export const markSeen = (date: string) => localStorage.setItem(SEEN_KEY, date);

export const FIELD_ES: Record<string, string> = {
  power: 'poder',
  energy: 'energía',
  energyGain: 'energía generada',
  turns: 'turnos',
  cooldown: 'duración',
  buffs: 'efecto',
  buffApplyChance: 'prob. del efecto',
};
export const fmtVal = (v: unknown) => (v === null || v === undefined ? '—' : Array.isArray(v) ? v.join('/') : String(v));

/** Resumen de una actualización en frases cortas (para el aviso del inicio). */
export function summarize(e: ChangelogEntry): string[] {
  if (e.firstSync) return ['Primera carga de datos de PvPoke'];
  const out: string[] = [];
  if (e.added.length) out.push(`🆕 ${e.added.length === 1 ? 'Nueva copa' : 'Nuevas copas'}: ${e.added.map((l) => l.title).join(', ')}`);
  if (e.removed.length) out.push(`🏁 ${e.removed.length === 1 ? 'Terminó' : 'Terminaron'}: ${e.removed.map((l) => l.title).join(', ')}`);
  if (e.moveChanges.length) out.push(`⚖️ ${e.moveChanges.length} ${e.moveChanges.length === 1 ? 'ataque ajustado' : 'ataques ajustados'}`);
  if (e.newPokemon.length) out.push(`✨ ${e.newPokemon.length} Pokémon nuevos`);
  if (e.leaguesUpdated) out.push(`📊 Rankings actualizados en ${e.leaguesUpdated} ${e.leaguesUpdated === 1 ? 'liga' : 'ligas'}`);
  if (!out.length && e.gamemasterChanged) out.push('Game Master actualizado');
  return out;
}
