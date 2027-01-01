import { useState, useEffect, useMemo } from 'react';
import { BottomSheetModal } from './common/BottomSheetModal.jsx';
import { NumberStepperInput } from './common/NumberStepperInput.jsx';
import { FilterSelect } from '../../../components/common/FilterControl/FilterSelect.jsx';
import { gymflowApi } from '../services/gymflow.api.js';
import {
  TrashIcon,
  PlusIcon,
  CloseIcon,
  ChevronUpIcon,
  ChevronDownIcon
} from '../../../components/common/Icons.jsx';

function generateClientId(prefix = 'item') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialState(tpl) {
  if (!tpl) {
    return {
      name: '',
      parentOption: 'SEPARATE',
      selectedParentWorkout: '',
      description: '',
      bodyParts: []
    };
  }
  const isExistingParent = Boolean(
    tpl.parentWorkoutName &&
    tpl.name &&
    tpl.parentWorkoutName.trim().toLowerCase() !== tpl.name.trim().toLowerCase()
  );
  return {
    name: tpl.name || '',
    parentOption: isExistingParent ? 'EXISTING' : 'SEPARATE',
    selectedParentWorkout: isExistingParent ? tpl.parentWorkoutName.trim() : '',
    description: tpl.description || '',
    bodyParts: (tpl.bodyParts || []).map((bp, bpIdx) => ({
      _id: bp._id,
      _cid: bp._id ? String(bp._id) : generateClientId('bp'),
      name: bp.name || '',
      order: bp.order ?? bpIdx,
      exercises: (bp.exercises || []).map((ex, exIdx) => ({
        _id: ex._id,
        _cid: ex._id ? String(ex._id) : generateClientId('ex'),
        exerciseIdentityId: ex.exerciseIdentityId || undefined,
        status: ex.status || 'ACTIVE',
        pauseHistory: ex.pauseHistory || [],
        name: ex.name || '',
        targetBodyPart: ex.targetBodyPart || bp.name || '',
        measurementType: ex.measurementType || 'WEIGHT_REPS',
        plannedSets: Math.max(1, Math.min(20, Number(ex.plannedSets) || 3)),
        notes: ex.notes || '',
        order: ex.order ?? exIdx
      }))
    }))
  };
}

export function GymTemplateModal({ isOpen, template, onClose, onSave, parentWorkouts = [] }) {
  const [name, setName] = useState('');
  const [parentOption, setParentOption] = useState('SEPARATE'); // 'SEPARATE' | 'EXISTING'
  const [selectedParentWorkout, setSelectedParentWorkout] = useState('');
  const [description, setDescription] = useState('');
  const [bodyParts, setBodyParts] = useState([]);
  const [newBodyPartName, setNewBodyPartName] = useState('');
  const [newExerciseNames, setNewExerciseNames] = useState({});
  const [expandedNotes, setExpandedNotes] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [internalParents, setInternalParents] = useState([]);

  // Fetch parent workouts if not passed as prop
  useEffect(() => {
    if (isOpen && (!parentWorkouts || parentWorkouts.length === 0)) {
      gymflowApi.getParentWorkouts()
        .then((res) => {
          if (Array.isArray(res)) setInternalParents(res);
        })
        .catch(() => {});
    }
  }, [isOpen, parentWorkouts]);

  // Combine parent options from props or internal fetch
  const rawParents = (parentWorkouts && parentWorkouts.length > 0) ? parentWorkouts : internalParents;

  const availableParents = useMemo(() => {
    const list = [];
    const seen = new Set();
    rawParents.forEach((p) => {
      const pName = typeof p === 'string' ? p.trim() : (p.parentWorkoutName || p.name || '').trim();
      if (pName && !seen.has(pName.toLowerCase())) {
        // Exclude the template itself when editing
        if (template && template.name && template.name.trim().toLowerCase() === pName.toLowerCase()) {
          return;
        }
        seen.add(pName.toLowerCase());
        list.push({
          id: pName,
          value: pName,
          label: pName
        });
      }
    });
    return list;
  }, [rawParents, template]);

  // Sync state cleanly whenever opening or template changes
  useEffect(() => {
    if (isOpen) {
      const initial = createInitialState(template);
      setName(initial.name);
      setParentOption(initial.parentOption);
      setSelectedParentWorkout(initial.selectedParentWorkout);
      setDescription(initial.description);
      setBodyParts(initial.bodyParts);
      setNewBodyPartName('');
      setNewExerciseNames({});
      setExpandedNotes({});
      setError('');
    } else {
      // Clear all state when closed
      setName('');
      setParentOption('SEPARATE');
      setSelectedParentWorkout('');
      setDescription('');
      setBodyParts([]);
      setNewBodyPartName('');
      setNewExerciseNames({});
      setExpandedNotes({});
      setError('');
    }
  }, [isOpen, template]);

  if (!isOpen) return null;

  // Add a new body part
  const handleAddBodyPart = (e) => {
    e?.preventDefault();
    const trimmed = newBodyPartName.trim();
    if (!trimmed) return;

    if (bodyParts.some((bp) => bp.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`A body part named "${trimmed}" already exists in this template.`);
      return;
    }

    const newBp = {
      _cid: generateClientId('bp'),
      name: trimmed,
      order: bodyParts.length,
      exercises: []
    };

    setBodyParts([...bodyParts, newBp]);
    setNewBodyPartName('');
    setError('');
  };

  // Rename a body part
  const handleRenameBodyPart = (bpIdx, newName) => {
    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      return {
        ...bp,
        name: newName,
        // Also update targetBodyPart on all child exercises
        exercises: bp.exercises.map((ex) => ({
          ...ex,
          targetBodyPart: newName
        }))
      };
    });
    setBodyParts(updated);
  };

  // Reorder body parts (move up / down)
  const handleMoveBodyPart = (bpIdx, direction) => {
    const targetIdx = bpIdx + direction;
    if (targetIdx < 0 || targetIdx >= bodyParts.length) return;

    const updated = [...bodyParts];
    const [moved] = updated.splice(bpIdx, 1);
    updated.splice(targetIdx, 0, moved);

    // Re-index order
    const reordered = updated.map((bp, i) => ({ ...bp, order: i }));
    setBodyParts(reordered);
  };

  // Delete a body part
  const handleRemoveBodyPart = (bpIdx) => {
    const updated = bodyParts
      .filter((_, i) => i !== bpIdx)
      .map((bp, i) => ({ ...bp, order: i }));
    setBodyParts(updated);
  };

  // Add exercise to a specific body part (keyed by bp._cid)
  const handleAddExercise = (bpIdx) => {
    const targetBP = bodyParts[bpIdx];
    if (!targetBP) return;
    const cid = targetBP._cid;
    const exName = newExerciseNames[cid] || '';
    const trimmed = exName.trim();
    if (!trimmed) return;

    const newEx = {
      _cid: generateClientId('ex'),
      name: trimmed,
      targetBodyPart: targetBP.name,
      measurementType: 'WEIGHT_REPS',
      plannedSets: 3,
      notes: '',
      order: targetBP.exercises.length
    };

    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      return {
        ...bp,
        exercises: [...bp.exercises, newEx]
      };
    });

    setBodyParts(updated);
    setNewExerciseNames((prev) => ({ ...prev, [cid]: '' }));
  };

  // Rename an exercise
  const handleRenameExercise = (bpIdx, exIdx, newName) => {
    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      const updatedExercises = bp.exercises.map((ex, j) => {
        if (j !== exIdx) return ex;
        return { ...ex, name: newName };
      });
      return { ...bp, exercises: updatedExercises };
    });
    setBodyParts(updated);
  };

  // Change exercise measurement type
  const handleChangeMeasurementType = (bpIdx, exIdx, measurementType) => {
    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      const updatedExercises = bp.exercises.map((ex, j) => {
        if (j !== exIdx) return ex;
        return { ...ex, measurementType };
      });
      return { ...bp, exercises: updatedExercises };
    });
    setBodyParts(updated);
  };

  // Edit exercise notes
  const handleEditExerciseNotes = (bpIdx, exIdx, notes) => {
    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      const updatedExercises = bp.exercises.map((ex, j) => {
        if (j !== exIdx) return ex;
        return { ...ex, notes };
      });
      return { ...bp, exercises: updatedExercises };
    });
    setBodyParts(updated);
  };

  // Change target body part (move exercise to another body part)
  const handleChangeTargetBodyPart = (sourceBpIdx, exIdx, newTargetName) => {
    const targetBpIdx = bodyParts.findIndex((bp) => bp.name === newTargetName);
    if (targetBpIdx === -1 || targetBpIdx === sourceBpIdx) return;

    const sourceBP = bodyParts[sourceBpIdx];
    const exerciseToMove = sourceBP.exercises[exIdx];
    if (!exerciseToMove) return;

    const updatedExercise = {
      ...exerciseToMove,
      targetBodyPart: newTargetName
    };

    const updated = bodyParts.map((bp, i) => {
      if (i === sourceBpIdx) {
        return {
          ...bp,
          exercises: bp.exercises
            .filter((_, j) => j !== exIdx)
            .map((ex, j) => ({ ...ex, order: j }))
        };
      }
      if (i === targetBpIdx) {
        return {
          ...bp,
          exercises: [
            ...bp.exercises,
            { ...updatedExercise, order: bp.exercises.length }
          ]
        };
      }
      return bp;
    });

    setBodyParts(updated);
  };

  // Reorder exercises within body part
  const handleMoveExercise = (bpIdx, exIdx, direction) => {
    const targetBP = bodyParts[bpIdx];
    if (!targetBP) return;
    const targetIdx = exIdx + direction;
    if (targetIdx < 0 || targetIdx >= targetBP.exercises.length) return;

    const updatedExercises = [...targetBP.exercises];
    const [moved] = updatedExercises.splice(exIdx, 1);
    updatedExercises.splice(targetIdx, 0, moved);

    const reordered = updatedExercises.map((ex, i) => ({ ...ex, order: i }));

    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      return { ...bp, exercises: reordered };
    });

    setBodyParts(updated);
  };

  // Remove exercise
  const handleRemoveExercise = (bpIdx, exIdx) => {
    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      return {
        ...bp,
        exercises: bp.exercises
          .filter((_, j) => j !== exIdx)
          .map((ex, j) => ({ ...ex, order: j }))
      };
    });
    setBodyParts(updated);
  };

  // Set planned sets
  const handleSetPlannedSets = (bpIdx, exIdx, count) => {
    const sets = Math.max(1, Math.min(20, Number(count) || 1));
    const updated = bodyParts.map((bp, i) => {
      if (i !== bpIdx) return bp;
      const updatedExercises = bp.exercises.map((ex, j) => {
        if (j !== exIdx) return ex;
        return { ...ex, plannedSets: sets };
      });
      return { ...bp, exercises: updatedExercises };
    });
    setBodyParts(updated);
  };

  // Submit template
  const handleSubmit = async (e) => {
    e?.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Template name is required');
      return;
    }

    // Validate body parts and exercise names
    for (const bp of bodyParts) {
      if (!bp.name.trim()) {
        setError('All body parts must have a valid name.');
        return;
      }
      for (const ex of bp.exercises || []) {
        if (!ex.name.trim()) {
          setError(`An exercise in "${bp.name}" is missing a name.`);
          return;
        }
      }
    }

    if (parentOption === 'EXISTING') {
      if (availableParents.length === 0) {
        setError('Cannot add to an existing parent because no parent workouts exist yet. Please select "Create a Separate Workout".');
        return;
      }
      if (!selectedParentWorkout || !selectedParentWorkout.trim()) {
        setError('Please select an existing parent workout.');
        return;
      }
    }

    setIsSubmitting(true);
    setError('');

    const finalParentName = parentOption === 'EXISTING'
      ? selectedParentWorkout.trim()
      : trimmedName;

    // Clean payload: strip internal client IDs (_cid)
    const payload = {
      name: trimmedName,
      parentWorkoutName: finalParentName,
      description: description.trim(),
      bodyParts: bodyParts.map((bp, bpIdx) => ({
        ...(bp._id ? { _id: bp._id } : {}),
        name: bp.name.trim(),
        order: bpIdx,
        exercises: (bp.exercises || []).map((ex, exIdx) => ({
          ...(ex._id ? { _id: ex._id } : {}),
          ...(ex.exerciseIdentityId ? { exerciseIdentityId: ex.exerciseIdentityId } : {}),
          ...(ex.status ? { status: ex.status } : {}),
          ...(Array.isArray(ex.pauseHistory) ? { pauseHistory: ex.pauseHistory } : {}),
          name: ex.name.trim(),
          targetBodyPart: bp.name.trim(),
          measurementType: ex.measurementType || 'WEIGHT_REPS',
          plannedSets: Math.max(1, Math.min(20, Number(ex.plannedSets) || 3)),
          notes: ex.notes ? ex.notes.trim() : '',
          order: exIdx
        }))
      }))
    };

    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to save template';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={isSubmitting ? () => {} : onClose}
      title={template ? 'Edit Workout Template' : 'Create Workout Template'}
      subtitle={
        template
          ? `Editing "${template.name}" — adjust muscle groups, exercises & set counts`
          : 'Define reusable routines with target muscle groups and exercises'
      }
      footer={
        <>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Saving...' : template ? 'Save Changes' : 'Create Template'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {error && (
          <div className="dayflow-banner dayflow-banner--error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {/* Template Name */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label htmlFor="gym-tpl-name" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-ink)' }}>
            Template Name *
          </label>
          <input
            id="gym-tpl-name"
            type="text"
            className="dayflow-input"
            style={{ height: '48px', fontSize: '16px' }}
            placeholder="e.g. Push Day, Pull Day, Legs & Abs"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
            required
            autoComplete="off"
          />
        </div>

        {/* Parent Workout Architecture: Two Mutually Exclusive Options */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-ink)' }}>
            Workout Structure
          </label>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '10px'
            }}
          >
            {/* Option A Card */}
            <button
              type="button"
              className={`neo-radio-card ${parentOption === 'SEPARATE' ? 'neo-radio-card--selected on-accent' : ''}`}
              onClick={() => {
                setParentOption('SEPARATE');
                setSelectedParentWorkout('');
              }}
              style={{
                border: '2px solid var(--color-outline)',
                borderRadius: '6px',
                padding: '12px 14px',
                backgroundColor: parentOption === 'SEPARATE' ? 'var(--color-lime)' : 'var(--color-surface)',
                boxShadow: parentOption === 'SEPARATE' ? '2px 2px 0px var(--color-shadow)' : 'none',
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}
              aria-pressed={parentOption === 'SEPARATE'}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--color-ink)' }}>
                  Create a Separate Workout
                </span>
                <span
                  style={{
                    width: '16px',
                    height: '16px',
                    borderRadius: '50%',
                    border: '2px solid var(--color-outline)',
                    backgroundColor: parentOption === 'SEPARATE' ? 'var(--color-inverse)' : 'var(--color-surface)',
                    display: 'inline-block'
                  }}
                />
              </div>
              <span style={{ fontSize: '11px', color: 'var(--color-ink)', opacity: 0.85, fontWeight: 500 }}>
                Independent parent routine with its own variations
              </span>
            </button>

            {/* Option B Card */}
            <button
              type="button"
              className={`neo-radio-card ${parentOption === 'EXISTING' ? 'neo-radio-card--selected on-accent' : ''}`}
              onClick={() => {
                setParentOption('EXISTING');
                if (!selectedParentWorkout && availableParents.length > 0) {
                  setSelectedParentWorkout(availableParents[0].value);
                }
              }}
              style={{
                border: '2px solid var(--color-outline)',
                borderRadius: '6px',
                padding: '12px 14px',
                backgroundColor: parentOption === 'EXISTING' ? 'var(--color-lime)' : 'var(--color-surface)',
                boxShadow: parentOption === 'EXISTING' ? '2px 2px 0px var(--color-shadow)' : 'none',
                cursor: 'pointer',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}
              aria-pressed={parentOption === 'EXISTING'}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ fontSize: '14px', fontWeight: 800, color: 'var(--color-ink)' }}>
                  Add to Existing Parent Workout
                </span>
                <span
                  style={{
                    width: '16px',
                    height: '16px',
                    borderRadius: '50%',
                    border: '2px solid var(--color-outline)',
                    backgroundColor: parentOption === 'EXISTING' ? 'var(--color-inverse)' : 'var(--color-surface)',
                    display: 'inline-block'
                  }}
                />
              </div>
              <span style={{ fontSize: '11px', color: 'var(--color-ink)', opacity: 0.85, fontWeight: 500 }}>
                Variation that shares progression history with parent
              </span>
            </button>
          </div>

          {/* Option B Dropdown (Only visible when Option B is selected) */}
          {parentOption === 'EXISTING' && (
            <div style={{ marginTop: '8px' }}>
              {availableParents.length > 0 ? (
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '12px',
                      fontWeight: 800,
                      color: 'var(--color-ink)',
                      marginBottom: '6px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em'
                    }}
                  >
                    Select Existing Parent Workout *
                  </label>
                  <FilterSelect
                    value={selectedParentWorkout}
                    onChange={(val) => setSelectedParentWorkout(val)}
                    placeholder="Choose parent workout..."
                    options={availableParents}
                    ariaLabel="Select Existing Parent Workout"
                  />
                </div>
              ) : (
                <div
                  style={{
                    border: '2px dashed var(--color-outline)',
                    borderRadius: '6px',
                    padding: '12px',
                    backgroundColor: 'var(--color-surface)',
                    color: 'var(--color-ink)',
                    fontSize: '13px',
                    fontWeight: 600
                  }}
                >
                  No existing parent workouts found. Create this template as a separate workout first to establish a parent.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Template Description */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label htmlFor="gym-tpl-desc" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--color-ink)' }}>
            Description (Optional)
          </label>
          <input
            id="gym-tpl-desc"
            type="text"
            className="dayflow-input"
            style={{ height: '48px', fontSize: '16px' }}
            placeholder="Focus areas, rotation cues, or routine notes..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isSubmitting}
            autoComplete="off"
          />
        </div>

        {/* Body Parts & Exercises Section */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '6px' }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 800, margin: '0 0 4px', color: 'var(--color-ink)' }}>
              Body Parts & Exercises
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--color-ink-subtle)', margin: 0 }}>
              Add body parts, rename, reorder, and configure planned sets (1–20) for each exercise.
            </p>
          </div>

          {/* Add Body Part Input Row */}
          <div className="gymflow-add-bp-row" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="dayflow-input"
              style={{ flex: 1, minWidth: '200px', height: '48px', fontSize: '16px' }}
              placeholder="New Body Part (e.g. Chest, Back, Shoulders)..."
              value={newBodyPartName}
              onChange={(e) => setNewBodyPartName(e.target.value)}
              disabled={isSubmitting}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddBodyPart(e);
                }
              }}
              autoComplete="off"
            />
            <button
              type="button"
              className="btn btn--secondary"
              style={{ height: '48px', padding: '0 18px', fontSize: '14px', fontWeight: 700 }}
              onClick={handleAddBodyPart}
              disabled={isSubmitting || !newBodyPartName.trim()}
            >
              <PlusIcon size={15} />
              <span>Add Body Part</span>
            </button>
          </div>

          {/* Body Parts List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {bodyParts.map((bp, bpIdx) => {
              const cid = bp._cid;
              const isFirstBp = bpIdx === 0;
              const isLastBp = bpIdx === bodyParts.length - 1;

              return (
                <div
                  key={cid}
                  style={{
                    backgroundColor: 'var(--color-canvas)',
                    border: '2px solid var(--color-outline)',
                    borderRadius: '10px',
                    padding: '14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  {/* Body Part Header with Rename Input & Controls */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '180px' }}>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 800,
                          backgroundColor: 'var(--color-fill)',
                          color: 'var(--color-ink)',
                          padding: '2px 8px',
                          borderRadius: '6px'
                        }}
                      >
                        BP {bpIdx + 1}
                      </span>
                      <input
                        type="text"
                        className="dayflow-input"
                        style={{
                          height: '36px',
                          fontSize: '15px',
                          fontWeight: 800,
                          color: 'var(--color-ink)',
                          backgroundColor: 'var(--color-surface)',
                          flex: 1
                        }}
                        value={bp.name}
                        onChange={(e) => handleRenameBodyPart(bpIdx, e.target.value)}
                        placeholder="Body Part Name"
                        disabled={isSubmitting}
                        aria-label={`Body Part ${bpIdx + 1} name`}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {/* Move Up */}
                      <button
                        type="button"
                        className="btn-icon btn-icon--sm"
                        onClick={() => handleMoveBodyPart(bpIdx, -1)}
                        disabled={isFirstBp || isSubmitting}
                        title="Move body part up"
                        aria-label={`Move ${bp.name} up`}
                      >
                        <ChevronUpIcon size={15} />
                      </button>

                      {/* Move Down */}
                      <button
                        type="button"
                        className="btn-icon btn-icon--sm"
                        onClick={() => handleMoveBodyPart(bpIdx, 1)}
                        disabled={isLastBp || isSubmitting}
                        title="Move body part down"
                        aria-label={`Move ${bp.name} down`}
                      >
                        <ChevronDownIcon size={15} />
                      </button>

                      {/* Delete Body Part */}
                      <button
                        type="button"
                        className="btn-icon btn-icon--sm btn-icon--danger"
                        onClick={() => handleRemoveBodyPart(bpIdx)}
                        disabled={isSubmitting}
                        title="Delete body part"
                        aria-label={`Remove ${bp.name}`}
                      >
                        <TrashIcon size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Exercises List */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(bp.exercises || []).length === 0 ? (
                      <div
                        style={{
                          padding: '12px',
                          textAlign: 'center',
                          fontSize: '13px',
                          color: 'var(--color-ink-subtle)',
                          backgroundColor: 'var(--color-surface)',
                          borderRadius: '6px',
                          border: '2px dashed var(--color-line)'
                        }}
                      >
                        No exercises yet in {bp.name}. Add one below.
                      </div>
                    ) : (
                      bp.exercises.map((ex, exIdx) => {
                        const exCid = ex._cid;
                        const isFirstEx = exIdx === 0;
                        const isLastEx = exIdx === bp.exercises.length - 1;
                        const isNotesOpen = expandedNotes[exCid] || Boolean(ex.notes);

                        return (
                          <div
                            key={exCid}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px',
                              backgroundColor: 'var(--color-surface)',
                              border: '2px solid var(--color-outline)',
                              borderRadius: '6px',
                              padding: '8px 10px'
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap'
                              }}
                            >
                              {/* Reorder Buttons */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
                                <button
                                  type="button"
                                  className="btn-icon btn-icon--sm"
                                  style={{ width: '26px', height: '26px' }}
                                  onClick={() => handleMoveExercise(bpIdx, exIdx, -1)}
                                  disabled={isFirstEx || isSubmitting}
                                  title="Move exercise up"
                                  aria-label={`Move ${ex.name} up`}
                                >
                                  <ChevronUpIcon size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="btn-icon btn-icon--sm"
                                  style={{ width: '26px', height: '26px' }}
                                  onClick={() => handleMoveExercise(bpIdx, exIdx, 1)}
                                  disabled={isLastEx || isSubmitting}
                                  title="Move exercise down"
                                  aria-label={`Move ${ex.name} down`}
                                >
                                  <ChevronDownIcon size={13} />
                                </button>
                              </div>

                              {/* Exercise Name Input */}
                              <input
                                type="text"
                                className="dayflow-input"
                                style={{
                                  flex: 1,
                                  minWidth: '130px',
                                  height: '36px',
                                  fontSize: '14px',
                                  fontWeight: 700,
                                  color: 'var(--color-ink)'
                                }}
                                value={ex.name}
                                onChange={(e) => handleRenameExercise(bpIdx, exIdx, e.target.value)}
                                placeholder="Exercise Name"
                                disabled={isSubmitting}
                                aria-label={`Exercise ${exIdx + 1} name in ${bp.name}`}
                              />

                              {/* Target Body Part Reassignment Dropdown (if multiple body parts exist) */}
                              {bodyParts.length > 1 && (
                                <div style={{ maxWidth: '140px', minWidth: '110px' }}>
                                  <FilterSelect
                                    value={bp.name}
                                    onChange={(val) =>
                                      handleChangeTargetBodyPart(bpIdx, exIdx, val)
                                    }
                                    options={bodyParts.map((b) => ({
                                      value: b.name,
                                      label: b.name
                                    }))}
                                    disabled={isSubmitting}
                                    allowClear={false}
                                    ariaLabel={`Target body part for ${ex.name}`}
                                  />
                                </div>
                              )}

                              {/* Measurement Type Dropdown */}
                              <div style={{ maxWidth: '145px', minWidth: '125px' }}>
                                <FilterSelect
                                  value={ex.measurementType || 'WEIGHT_REPS'}
                                  onChange={(val) =>
                                    handleChangeMeasurementType(bpIdx, exIdx, val)
                                  }
                                  options={[
                                    { value: 'WEIGHT_REPS', label: 'Weight + Reps' },
                                    { value: 'BODYWEIGHT_REPS', label: 'Bodyweight' },
                                    { value: 'BODYWEIGHT_LOAD', label: 'Bodyweight + Load' },
                                    { value: 'DURATION', label: 'Duration' }
                                  ]}
                                  disabled={isSubmitting}
                                  allowClear={false}
                                  ariaLabel={`Measurement type for ${ex.name}`}
                                />
                              </div>

                              {/* Sets Stepper with separate label */}
                              <NumberStepperInput
                                label="Sets"
                                value={ex.plannedSets || 3}
                                onChange={(val) => handleSetPlannedSets(bpIdx, exIdx, val)}
                                min={1}
                                max={20}
                                ariaLabel={`${ex.name} planned sets`}
                              />

                              {/* Ghost Chip Note toggle button with icon */}
                              <button
                                type="button"
                                className={`btn-ghost-chip ${ex.notes ? 'btn-ghost-chip--active' : ''}`}
                                onClick={() =>
                                  setExpandedNotes((prev) => ({
                                    ...prev,
                                    [exCid]: !isNotesOpen
                                  }))
                                }
                                title="Toggle exercise notes"
                                aria-label="Toggle exercise notes"
                              >
                                <PlusIcon size={12} />
                                <span>{ex.notes ? 'Notes' : 'Note'}</span>
                              </button>

                              {/* Remove Exercise */}
                              <button
                                type="button"
                                className="btn-icon btn-icon--sm btn-icon--danger"
                                onClick={() => handleRemoveExercise(bpIdx, exIdx)}
                                disabled={isSubmitting}
                                aria-label={`Remove ${ex.name}`}
                                title={`Remove ${ex.name}`}
                              >
                                <CloseIcon size={14} />
                              </button>
                            </div>

                            {/* Optional Notes Row */}
                            {isNotesOpen && (
                              <div style={{ paddingLeft: '32px', marginTop: '2px' }}>
                                <input
                                  type="text"
                                  className="dayflow-input"
                                  style={{
                                    height: '32px',
                                    fontSize: '12.5px',
                                    backgroundColor: 'var(--color-canvas)'
                                  }}
                                  placeholder="Form cues, warmup instructions, grip or equipment notes..."
                                  value={ex.notes || ''}
                                  onChange={(e) =>
                                    handleEditExerciseNotes(bpIdx, exIdx, e.target.value)
                                  }
                                  disabled={isSubmitting}
                                  aria-label={`Notes for ${ex.name}`}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Add Exercise inline input (keyed by bp._cid) */}
                  <div className="gymflow-inline-add-row" style={{ marginTop: '4px' }}>
                    <input
                      type="text"
                      placeholder={`+ Add exercise to ${bp.name}...`}
                      value={newExerciseNames[cid] || ''}
                      onChange={(e) =>
                        setNewExerciseNames({ ...newExerciseNames, [cid]: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddExercise(bpIdx);
                        }
                      }}
                      disabled={isSubmitting}
                      aria-label={`Add exercise to ${bp.name}`}
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      className="btn btn--secondary"
                      onClick={() => handleAddExercise(bpIdx)}
                      disabled={isSubmitting || !(newExerciseNames[cid] || '').trim()}
                    >
                      Add
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </form>
    </BottomSheetModal>
  );
}
