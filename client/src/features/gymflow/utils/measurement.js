const BODYWEIGHT_TYPES = ['BODYWEIGHT', 'BODYWEIGHT_REPS', 'BODYWEIGHT_LOAD'];

/** Every bodyweight variant records reps, with optional added load in extraWeightKg. */
export function isBodyweightType(measurementType) {
  return BODYWEIGHT_TYPES.includes(measurementType);
}

export function getMeasurementLabel(measurementType, weightLabel = 'Weight + Reps') {
  if (measurementType === 'DURATION') return 'Duration';
  if (measurementType === 'BODYWEIGHT_LOAD') return 'Bodyweight + Load';
  return isBodyweightType(measurementType) ? 'Bodyweight' : weightLabel;
}
