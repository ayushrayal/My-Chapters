/**
 * GymFlow Constants
 * Status enums and points system configuration for the Gym Tracker feature.
 */

export const GYM_SET_STATUS = Object.freeze({
  COMPLETED: 'COMPLETED',
  INCOMPLETE: 'INCOMPLETE',
  SKIPPED: 'SKIPPED'
});

export const GYM_SET_STATUS_VALUES = Object.values(GYM_SET_STATUS);

export const GYM_TREADMILL_STATUS = Object.freeze({
  COMPLETED: 'COMPLETED',
  PARTIAL: 'PARTIAL',
  SKIPPED: 'SKIPPED'
});

export const GYM_TREADMILL_STATUS_VALUES = Object.values(GYM_TREADMILL_STATUS);

export const WEEKDAY_VALUES = Object.freeze([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday'
]);

export const GYM_DEFAULT_TREADMILL_MINUTES = 10;
export const GYM_MINIMUM_TREADMILL_MINUTES = 10;
export const GYM_DEFAULT_SETS_PER_EXERCISE = 3;

export const GYM_MEASUREMENT_TYPE = Object.freeze({
  WEIGHT_REPS: 'WEIGHT_REPS',
  BODYWEIGHT: 'BODYWEIGHT',
  BODYWEIGHT_LOAD: 'BODYWEIGHT_LOAD',
  BODYWEIGHT_REPS: 'BODYWEIGHT_REPS', // Backwards compatibility
  DURATION: 'DURATION'
});

export const GYM_MEASUREMENT_TYPE_VALUES = Object.values(GYM_MEASUREMENT_TYPE);

/** Every bodyweight variant records reps, with optional added load in extraWeightKg. */
export function isBodyweightType(measurementType) {
  return (
    measurementType === GYM_MEASUREMENT_TYPE.BODYWEIGHT ||
    measurementType === GYM_MEASUREMENT_TYPE.BODYWEIGHT_LOAD ||
    measurementType === GYM_MEASUREMENT_TYPE.BODYWEIGHT_REPS
  );
}

export const GYM_EXERCISE_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED'
});

export const GYM_EXERCISE_STATUS_VALUES = Object.values(GYM_EXERCISE_STATUS);
