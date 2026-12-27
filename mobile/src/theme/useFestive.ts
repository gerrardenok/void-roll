import { useProfile } from '../state/profile';
import { useSession } from '../state/session';

/** The New Year look is on: the days are right, and the player did not turn it off. */
export const isFestive = (): boolean =>
  useSession.getState().holiday && useProfile.getState().events;

export function useFestive(): boolean {
  const holiday = useSession((s) => s.holiday);
  const events = useProfile((s) => s.events);
  return holiday && events;
}
