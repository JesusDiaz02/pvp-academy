import { useAuth } from './auth';
import { publishStandings, useAdjustments, useCheckpoints, useRoster, useSeason, useSessions, useStandingsDoc, type AdjustmentDoc, type CheckpointDoc, type RosterPlayer, type SessionDoc } from './seasonData';

export type Bundle = { roster: RosterPlayer[]; sessions: SessionDoc[]; checkpoints: CheckpointDoc[]; adjustments: AdjustmentDoc[] };

/** Todos los datos de la temporada para el personal (administrador y docente), en vivo. */
export function useSeasonBundle() {
  const { user } = useAuth();
  const season = useSeason();
  const roster = useRoster();
  const sessions = useSessions();
  const checkpoints = useCheckpoints();
  const adjustments = useAdjustments();
  const standings = useStandingsDoc();
  const error = season.error ?? roster.error ?? sessions.error ?? checkpoints.error ?? adjustments.error ?? standings.error;
  const loaded = season.data !== null && !!roster.data && !!sessions.data && !!checkpoints.data && !!adjustments.data && standings.data !== null;
  const bundle: Bundle | null = loaded ? { roster: roster.data!, sessions: sessions.data!, checkpoints: checkpoints.data!, adjustments: adjustments.data! } : null;

  /** Recalcula y publica la clasificación. `patch` trae lo que acaba de cambiar y todavía no llegó por la lectura en vivo. */
  const republish = async (patch: Partial<Bundle> = {}) => {
    if (!bundle || !user) throw new Error('Los datos de la temporada todavía no cargan.');
    return publishStandings({ ...bundle, ...patch }, { uid: user.uid });
  };
  return { season: season.data, standings: standings.data ?? undefined, bundle, loaded, error, republish };
}

export const fmtDay = (iso?: string | null) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : 'por confirmar');
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
