import { Workout } from '../types';
import { parseLocalDate } from './date';

export const MAX_WORKOUT_NAME_LENGTH = 80;

export function normalizeWorkoutName(name: string): string {
  const normalized = name.replace(/\s+/g, ' ').trim();
  if (normalized.length > MAX_WORKOUT_NAME_LENGTH) throw new Error(`Keep the workout name under ${MAX_WORKOUT_NAME_LENGTH + 1} characters.`);
  return normalized;
}

export function getWorkoutTitle(workout: Pick<Workout, 'name' | 'date'>): string {
  return workout.name?.trim() || `${parseLocalDate(workout.date).toLocaleDateString('en-US', { weekday: 'long' })} Lift`;
}
