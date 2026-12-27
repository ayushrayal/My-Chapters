import mongoose from 'mongoose';
import { GymWorkoutSession } from '../models/gym-workout-session.model.js';
import { GymTemplate } from '../models/gym-template.model.js';
import { GYM_SET_STATUS } from '../constants/gymflow.js';

/** Case-insensitive exact match that is safe for names such as "Leg Day (heavy) + abs". */
function exactName(name) {
  return new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

function average(sum, count, decimals = 1) {
  return count > 0 ? Number((sum / count).toFixed(decimals)) : null;
}

export class GymAnalyticsService {
  /**
   * Generates comprehensive gym analytics with multi-dimensional filtering
   * (Date Range, Routine/Template, Body Part, Exercise) applied with AND logic.
   */
  static async getAnalytics(
    spaceId,
    {
      startDate,
      endDate,
      templateId,
      templateName,
      routine,
      bodyPart,
      exerciseName,
      parentWorkoutName,
      sessionCount,
      selectedSessionDates
    }
  ) {
    // 1. Fetch user's defined templates and all space workout sessions to populate routines & filter options
    const [userTemplates, allSpaceSessions] = await Promise.all([
      GymTemplate.find({ spaceId }).select('name parentWorkoutName bodyParts.name bodyParts.exercises.name bodyParts.exercises.exerciseIdentityId bodyParts.exercises.pauseHistory').lean(),
      GymWorkoutSession.find({ spaceId, isRestDay: false })
        .select('templateName parentWorkoutName templateId bodyParts.name bodyParts.exercises.name')
        .lean()
    ]);

    const query = { spaceId, isRestDay: false };

    // 2. Workout scope: Parent Workout AND Routine. The same conditions select the sessions
    //    to analyse and, below, which sessions count as the "last N completed" ones.
    const workoutScope = [];

    const rawParent = parentWorkoutName?.trim();
    const hasParent = Boolean(rawParent) && !['ALL', 'All Parents', 'All Routines'].includes(rawParent);
    if (hasParent) {
      // Match parent name or fallback to template name
      workoutScope.push({
        $or: [{ parentWorkoutName: exactName(rawParent) }, { templateName: exactName(rawParent) }]
      });
    }

    // Routine / Template variation filter (supports ID or name)
    const rawRoutine = (routine || templateName || templateId)?.trim();
    const hasRoutine = Boolean(rawRoutine) && !['ALL', 'All Templates', 'All Routines'].includes(rawRoutine);
    if (hasRoutine) {
      const routineMatches = [{ templateName: exactName(rawRoutine) }];
      if (mongoose.Types.ObjectId.isValid(rawRoutine)) {
        routineMatches.push({ templateId: new mongoose.Types.ObjectId(rawRoutine) });
      } else if (rawRoutine.toLowerCase() === 'custom routine') {
        routineMatches.push({ templateName: '' }, { templateName: null, templateId: null });
      }
      const matchedTpl = userTemplates.find((t) => t.name.toLowerCase() === rawRoutine.toLowerCase());
      if (matchedTpl) routineMatches.push({ templateId: matchedTpl._id });
      workoutScope.push({ $or: routineMatches });
    }

    if (workoutScope.length > 0) query.$and = workoutScope;

    // 3. Handle completed session filters (e.g. Last 2, 3, 5, 7, 14, 30 sessions or custom selected dates)
    if (Array.isArray(selectedSessionDates) && selectedSessionDates.length > 0) {
      query.date = { $in: selectedSessionDates };
    } else if (sessionCount && Number(sessionCount) > 0) {
      const recentSessionsQuery = {
        spaceId,
        isRestDay: false,
        isFinished: true,
        ...(workoutScope.length > 0 ? { $and: workoutScope } : {})
      };
      const recentSessions = await GymWorkoutSession.find(recentSessionsQuery)
        .select('date')
        .sort({ date: -1 })
        .limit(Number(sessionCount))
        .lean();

      const dates = recentSessions.map((s) => s.date);
      query.date = { $in: dates };
    } else {
      // Date range filter fallback
      if (startDate && endDate) {
        query.date = { $gte: startDate, $lte: endDate };
      } else if (startDate) {
        query.date = { $gte: startDate };
      } else if (endDate) {
        query.date = { $lte: endDate };
      }
    }

    // Fetch matching workout sessions with targeted projections (including parentWorkoutName & set details)
    const sessions = await GymWorkoutSession.find(query)
      .select('date parentWorkoutName templateName templateId isFinished scoreBreakdown.totalScore treadmill bodyParts.name bodyParts.exercises.name bodyParts.exercises.exerciseIdentityId bodyParts.exercises.measurementType bodyParts.exercises.sets.status bodyParts.exercises.sets.setNumber bodyParts.exercises.sets.weightKg bodyParts.exercises.sets.reps bodyParts.exercises.sets.extraWeightKg bodyParts.exercises.sets.durationMinutes')
      .sort({ date: 1 })
      .lean();

    // A session keeps its saved name; older records without one use their template's current name
    const routineNameOf = (session) =>
      session.templateName?.trim() ||
      (session.templateId &&
        userTemplates.find((t) => t._id.toString() === session.templateId.toString())?.name) ||
      'Custom Routine';

    // Fetch all sessions in the date window (including rest days) with minimal fields
    const allSessionsInWindow = await GymWorkoutSession.find({
      spaceId,
      ...(query.date ? { date: query.date } : {})
    })
      .select('isRestDay date templateName templateId bodyParts.name bodyParts.exercises.name')
      .sort({ date: 1 })
      .lean();

    // Normalize target filters
    const filterBp = bodyPart?.trim() && bodyPart !== 'All Body Parts' ? bodyPart.trim().toLowerCase() : null;
    const filterEx = exerciseName?.trim() && exerciseName !== 'All Exercises' ? exerciseName.trim().toLowerCase() : null;

    // Filtered KPI Aggregates
    let totalVolume = 0;
    let totalReps = 0;
    let totalCompletedSets = 0;
    let totalCompletedExercises = 0;
    let repSetsCount = 0; // completed sets of exercises measured in reps
    let weightSum = 0;
    let weightedSetsCount = 0; // completed Weight & Reps sets with a recorded weight
    let matchingFinishedWorkouts = 0;
    let matchingScoreSum = 0;

    // Treadmill Aggregates (filtered if routine filter matches, unaffected by exercise filters)
    let treadmillSessionsCount = 0;
    let treadmillTotalMinutes = 0;
    let treadmillCaloriesBurned = 0;
    let treadmillCompletedCount = 0;
    let treadmillPartialCount = 0;
    let treadmillSkippedCount = 0;
    let treadmillTimedCount = 0;
    let treadmillTimedMinutes = 0;
    let treadmillCaloriesCount = 0;
    let treadmillCountedCalories = 0;
    const treadmillTrend = [];

    // Trend & Breakdown Maps
    const dailyVolumeTrend = [];
    const detailedSessionTable = [];
    const templatePerformanceMap = new Map();
    const bodyPartPerformanceMap = new Map();
    const exercisePerformanceMap = new Map();

    for (const session of sessions) {
      const routineName = routineNameOf(session);
      let sessionFilteredVolume = 0;
      let sessionFilteredReps = 0;
      let sessionFilteredCompletedSets = 0;
      let sessionHadMatchingExercise = false;

      // Treadmill metrics (only if no specific body part or exercise filter is active)
      if (!filterBp && !filterEx && session.treadmill) {
        treadmillSessionsCount += 1;
        treadmillTotalMinutes += session.treadmill.actualMinutes || 0;
        treadmillCaloriesBurned += session.treadmill.caloriesBurned || 0;
        // Averages use only what was recorded: 0 is the form's default for "not entered",
        // and a skipped session was not done
        if (session.treadmill.status !== 'SKIPPED') {
          if (session.treadmill.actualMinutes > 0) {
            treadmillTimedCount += 1;
            treadmillTimedMinutes += session.treadmill.actualMinutes;
          }
          if (session.treadmill.caloriesBurned > 0) {
            treadmillCaloriesCount += 1;
            treadmillCountedCalories += session.treadmill.caloriesBurned;
          }
        }
        if (session.treadmill.status === 'COMPLETED') treadmillCompletedCount += 1;
        else if (session.treadmill.status === 'PARTIAL') treadmillPartialCount += 1;
        else if (session.treadmill.status === 'SKIPPED') treadmillSkippedCount += 1;

        treadmillTrend.push({
          date: session.date,
          templateName: routineName,
          targetMinutes: session.treadmill.targetMinutes || null,
          skippedReason: session.treadmill.skippedReason || '',
          minutes: session.treadmill.actualMinutes || 0,
          calories: session.treadmill.caloriesBurned || 0,
          status: session.treadmill.status
        });
      }

      // Iterate through body parts and exercises
      for (const bp of session.bodyParts || []) {
        const bpName = bp.name ? bp.name.trim() : '';
        const bpMatches = !filterBp || bpName.toLowerCase() === filterBp;
        if (!bpMatches) continue;

        for (const ex of bp.exercises || []) {
          const exName = ex.name ? ex.name.trim() : '';
          const exMatches = !filterEx || exName.toLowerCase() === filterEx;
          if (!exMatches) continue;

          const mType = ex.measurementType || 'WEIGHT_REPS';
          let exVol = 0;
          let exReps = 0;
          let exMaxSetReps = 0;
          let exMaxSetDuration = 0;
          let exMaxWeight = 0;
          let exDuration = 0;
          let exExtraWeight = 0;
          let exCompletedSets = 0;

          // Only eligible COMPLETED sets contribute based on measurement type
          for (const s of ex.sets || []) {
            if (s.status === GYM_SET_STATUS.COMPLETED) {
              if (mType === 'DURATION') {
                exMaxSetDuration = Math.max(exMaxSetDuration, Number(s.durationMinutes) || 0);
              } else {
                repSetsCount += 1;
                exMaxSetReps = Math.max(exMaxSetReps, Number(s.reps) || 0);
              }
              if (mType === 'WEIGHT_REPS' && Number(s.weightKg) > 0) {
                weightSum += Number(s.weightKg);
                weightedSetsCount += 1;
              }

              if (mType === 'WEIGHT_REPS') {
                const weight = Math.max(0, Number(s.weightKg) || 0);
                const reps = Math.max(0, Number(s.reps) || 0);
                const setVol = weight * reps;

                exVol += setVol;
                exReps += reps;
                if (weight > exMaxWeight) {
                  exMaxWeight = weight;
                }
              } else if (mType === 'BODYWEIGHT') {
                const reps = Math.max(0, Number(s.reps) || 0);
                exReps += reps;
              } else if (mType === 'BODYWEIGHT_LOAD' || mType === 'BODYWEIGHT_REPS') {
                const reps = Math.max(0, Number(s.reps) || 0);
                const extraWeight = Math.max(0, Number(s.extraWeightKg) || 0);
                exReps += reps;
                if (extraWeight > exExtraWeight) {
                  exExtraWeight = extraWeight;
                }
              } else if (mType === 'DURATION') {
                const duration = Math.max(0, Number(s.durationMinutes) || 0);
                exDuration += duration;
              }

              exCompletedSets += 1;

              // Populate Detailed Historical Session Table row
              detailedSessionTable.push({
                date: session.date,
                isFinished: Boolean(session.isFinished),
                parentWorkoutName: session.parentWorkoutName || session.templateName || 'Workout',
                templateName: routineName,
                templateId: session.templateId?.toString() || null,
                bodyPart: bpName,
                exerciseName: exName,
                exerciseIdentityId: ex.exerciseIdentityId?.toString() || null,
                measurementType: mType,
                setNumber: s.setNumber,
                weightKg: Number(s.weightKg) || 0,
                reps: Number(s.reps) || 0,
                extraWeightKg: Number(s.extraWeightKg) || 0,
                durationMinutes: Number(s.durationMinutes) || 0,
                status: s.status
              });
            }
          }

          if (exCompletedSets > 0) {
            sessionHadMatchingExercise = true;
            totalCompletedExercises += 1;
          }

          sessionFilteredVolume += exVol;
          sessionFilteredReps += exReps;
          sessionFilteredCompletedSets += exCompletedSets;

          // Aggregate into bodyPartPerformanceMap
          if (!bodyPartPerformanceMap.has(bpName)) {
            bodyPartPerformanceMap.set(bpName, {
              name: bpName,
              exercisesCount: 0,
              exerciseNames: new Set(),
              setsCount: 0,
              totalReps: 0,
              totalVolume: 0
            });
          }
          const bpData = bodyPartPerformanceMap.get(bpName);
          if (exCompletedSets > 0) {
            bpData.exercisesCount += 1;
            bpData.exerciseNames.add(exName);
          }
          bpData.setsCount += exCompletedSets;
          bpData.totalReps += exReps;
          bpData.totalVolume += exVol;

          // Aggregate into exercisePerformanceMap
          const eKey = exName;
          if (!exercisePerformanceMap.has(eKey)) {
            exercisePerformanceMap.set(eKey, {
              name: eKey,
              targetBodyPart: bpName,
              measurementType: mType,
              history: []
            });
          }
          exercisePerformanceMap.get(eKey).history.push({
            date: session.date,
            measurementType: mType,
            volume: exVol,
            maxWeight: exMaxWeight,
            reps: exReps,
            maxSetReps: exMaxSetReps,
            maxSetDuration: exMaxSetDuration,
            durationMinutes: exDuration,
            extraWeightKg: exExtraWeight,
            completedSets: exCompletedSets
          });
        }
      }

      // Aggregate into templatePerformanceMap (resolving template name if templateId exists)
      const tName = routineName;
      if (!templatePerformanceMap.has(tName)) {
        templatePerformanceMap.set(tName, {
          name: tName,
          sessionsCount: 0,
          totalVolume: 0,
          totalReps: 0,
          totalSets: 0,
          scoreSum: 0,
          finishedCount: 0
        });
      }
      const tData = templatePerformanceMap.get(tName);
      if (sessionHadMatchingExercise || (!filterBp && !filterEx)) {
        tData.sessionsCount += 1;
        tData.totalVolume += sessionFilteredVolume;
        tData.totalReps += sessionFilteredReps;
        tData.totalSets += sessionFilteredCompletedSets;
        if (session.isFinished) {
          tData.finishedCount += 1;
          tData.scoreSum += session.scoreBreakdown?.totalScore || 0;
        }
      }

      // Roll up to overall totals
      totalVolume += sessionFilteredVolume;
      totalReps += sessionFilteredReps;
      totalCompletedSets += sessionFilteredCompletedSets;

      // Score calculation: only finished workouts that contain matching exercise records contribute
      if (session.isFinished && (sessionHadMatchingExercise || (!filterBp && !filterEx))) {
        matchingFinishedWorkouts += 1;
        matchingScoreSum += session.scoreBreakdown?.totalScore || 0;
      }

      // Daily Volume Trend (strictly represents filtered volume and reps for each day)
      dailyVolumeTrend.push({
        date: session.date,
        volume: sessionFilteredVolume,
        reps: sessionFilteredReps,
        completedSets: sessionFilteredCompletedSets,
        setsCount: sessionFilteredCompletedSets,
        score: session.scoreBreakdown?.totalScore || 0
      });
    }

    // Rest Days count in selected window
    const restDaysCount = allSessionsInWindow.filter((s) => s.isRestDay).length;

    // Average Workout Score across matching finished workouts
    const averageScore = matchingFinishedWorkouts > 0 ? Math.round(matchingScoreSum / matchingFinishedWorkouts) : 0;
    const averageTreadmillDuration =
      treadmillSessionsCount > 0 ? Math.round(treadmillTotalMinutes / treadmillSessionsCount) : 0;

    // --- Build Cascading Filter Options Tree from templates, historical sessions & current window ---
    const routinesSet = new Set();
    const bodyPartsByRoutine = {};
    const exercisesByBodyPart = {};
    const allBodyPartsSet = new Set();
    const allExercisesSet = new Set();

    const addFilterMapping = (rName, bpName, exName) => {
      const routineClean = rName?.trim();
      const bpClean = bpName?.trim();
      const exClean = exName?.trim();

      if (routineClean) {
        routinesSet.add(routineClean);
        if (!bodyPartsByRoutine[routineClean]) {
          bodyPartsByRoutine[routineClean] = new Set();
        }
        if (bpClean) {
          bodyPartsByRoutine[routineClean].add(bpClean);
        }
      }

      if (bpClean) {
        allBodyPartsSet.add(bpClean);
        if (!exercisesByBodyPart[bpClean]) {
          exercisesByBodyPart[bpClean] = new Set();
        }
        if (exClean) {
          exercisesByBodyPart[bpClean].add(exClean);
        }
      }

      if (exClean) {
        allExercisesSet.add(exClean);
      }
    };

    // 1. Populate from User Templates (always present in dropdowns)
    for (const tpl of userTemplates) {
      const tName = tpl.name?.trim();
      if (!tName) continue;
      routinesSet.add(tName);

      for (const bp of tpl.bodyParts || []) {
        const bpName = bp.name?.trim();
        if (!bpName) continue;
        addFilterMapping(tName, bpName, null);

        for (const ex of bp.exercises || []) {
          const exName = ex.name?.trim();
          if (exName) addFilterMapping(tName, bpName, exName);
        }
      }
    }

    // 2. Populate from all Space Sessions (to capture custom routines or past exercises)
    for (const s of allSpaceSessions) {
      let rName = s.templateName ? s.templateName.trim() : '';
      if (!rName && s.templateId) {
        const matched = userTemplates.find(
          (t) => t._id.toString() === s.templateId.toString()
        );
        if (matched) rName = matched.name;
      }
      if (!rName) rName = 'Custom Routine';

      for (const bp of s.bodyParts || []) {
        const bpName = bp.name?.trim();
        if (!bpName) continue;
        addFilterMapping(rName, bpName, null);

        for (const ex of bp.exercises || []) {
          const exName = ex.name?.trim();
          if (exName) addFilterMapping(rName, bpName, exName);
        }
      }
    }

    // 3. Populate from all Sessions in the current window (including rest days if any body parts logged)
    for (const s of allSessionsInWindow) {
      if (s.isRestDay) continue;
      let rName = s.templateName ? s.templateName.trim() : '';
      if (!rName && s.templateId) {
        const matched = userTemplates.find(
          (t) => t._id.toString() === s.templateId.toString()
        );
        if (matched) rName = matched.name;
      }
      if (!rName) rName = 'Custom Routine';

      for (const bp of s.bodyParts || []) {
        const bpName = bp.name?.trim();
        if (!bpName) continue;
        addFilterMapping(rName, bpName, null);

        for (const ex of bp.exercises || []) {
          const exName = ex.name?.trim();
          if (exName) addFilterMapping(rName, bpName, exName);
        }
      }
    }

    // Build distinct parents map from user templates
    const parentsMap = new Map();
    for (const tpl of userTemplates) {
      const pName = (tpl.parentWorkoutName && tpl.parentWorkoutName.trim()) || tpl.name?.trim();
      if (!pName) continue;
      if (!parentsMap.has(pName)) {
        parentsMap.set(pName, { name: pName, variations: [] });
      }
      parentsMap.get(pName).variations.push({
        id: tpl._id.toString(),
        name: tpl.name?.trim()
      });
    }

    // Fetch all available completed sessions for session-based filtering
    const availableCompletedSessions = await GymWorkoutSession.find({
      spaceId,
      isRestDay: false,
      isFinished: true
    })
      .select('date templateName parentWorkoutName scoreBreakdown.totalScore')
      .sort({ date: -1 })
      .lean();

    // Convert Sets to sorted Arrays
    const filterOptions = {
      parents: Array.from(parentsMap.values()),
      routines: Array.from(routinesSet).sort(),
      bodyPartsByRoutine: Object.fromEntries(
        Object.entries(bodyPartsByRoutine).map(([r, set]) => [r, Array.from(set).sort()])
      ),
      exercisesByBodyPart: Object.fromEntries(
        Object.entries(exercisesByBodyPart).map(([bp, set]) => [bp, Array.from(set).sort()])
      ),
      allBodyParts: Array.from(allBodyPartsSet).sort(),
      allExercises: Array.from(allExercisesSet).sort()
    };

    const overall = {
      totalWorkouts: matchingFinishedWorkouts,
      totalCompletedExercises,
      totalCompletedSets,
      totalReps,
      totalVolume,
      averageScore,
      restDaysCount,
      distinctExercises: Array.from(exercisePerformanceMap.values()).filter((ex) =>
        ex.history.some((h) => h.completedSets > 0)
      ).length,
      repSetsCount,
      averageRepsPerSet: average(totalReps, repSetsCount),
      weightedSetsCount,
      averageWeightPerSet: average(weightSum, weightedSetsCount)
    };

    // What was actually applied, so the page can label its details with the server's own scope.
    // Choosing "last N completed sessions" takes the place of the date range.
    const bySessionCount = Boolean(sessionCount) && Number(sessionCount) > 0;
    const scope = {
      startDate: bySessionCount ? null : startDate || null,
      endDate: bySessionCount ? null : endDate || null,
      sessionCount: bySessionCount ? Number(sessionCount) : null,
      parentWorkoutName: hasParent ? rawParent : null,
      routine: hasRoutine ? rawRoutine : null,
      bodyPart: filterBp ? bodyPart.trim() : null,
      exerciseName: filterEx ? exerciseName.trim() : null
    };

    return {
      scope,
      overall,
      summary: overall,
      treadmill: {
        totalSessions: treadmillSessionsCount,
        totalMinutes: Number(treadmillTotalMinutes.toFixed(1)),
        averageDuration: Number(averageTreadmillDuration.toFixed(1)),
        caloriesBurned: Number(treadmillCaloriesBurned.toFixed(1)),
        averageMinutes: average(treadmillTimedMinutes, treadmillTimedCount),
        timedSessions: treadmillTimedCount,
        averageCalories: average(treadmillCountedCalories, treadmillCaloriesCount),
        calorieSessions: treadmillCaloriesCount,
        completedCount: treadmillCompletedCount,
        partialCount: treadmillPartialCount,
        skippedCount: treadmillSkippedCount,
        trend: treadmillTrend
      },
      dailyVolumeTrend,
      detailedSessionTable,
      availableSessions: availableCompletedSessions.map((s) => ({
        date: s.date,
        templateName: s.templateName || (s.isRestDay ? 'Rest Day' : 'Custom Workout'),
        parentWorkoutName: s.parentWorkoutName || s.templateName || 'Workout',
        score: s.scoreBreakdown?.totalScore || 0
      })),
      templatesBreakdown: Array.from(templatePerformanceMap.values())
        .filter((t) => t.sessionsCount > 0)
        .map((t) => ({
          ...t,
          averageScore: average(t.scoreSum, t.finishedCount, 0)
        })),
      bodyPartsBreakdown: Array.from(bodyPartPerformanceMap.values())
        .filter((bp) => bp.setsCount > 0 || bp.totalVolume > 0)
        .map(({ exerciseNames, ...bp }) => ({ ...bp, distinctExercises: exerciseNames.size })),
      exercisesBreakdown: Array.from(exercisePerformanceMap.values())
        .filter((ex) => ex.history.some((h) => h.completedSets > 0 || h.volume > 0 || h.durationMinutes > 0 || h.reps > 0))
        .map((ex) => {
          let totalVol = 0;
          let maxWt = 0;
          let maxRps = 0;
          let maxExWt = 0;
          let totalDur = 0;
          let maxDur = 0;
          let totalRps = 0;
          let totalSets = 0;

          ex.history.forEach((h) => {
            totalVol += h.volume || 0;
            if ((h.maxWeight || 0) > maxWt) maxWt = h.maxWeight;
            if ((h.maxSetReps || 0) > maxRps) maxRps = h.maxSetReps;
            if ((h.extraWeightKg || 0) > maxExWt) maxExWt = h.extraWeightKg;
            totalDur += h.durationMinutes || 0;
            if ((h.maxSetDuration || 0) > maxDur) maxDur = h.maxSetDuration;
            totalRps += h.reps || 0;
            totalSets += h.completedSets || 0;
          });

          const matchedTplEx = userTemplates
            .flatMap((t) => t.bodyParts || [])
            .flatMap((bp) => bp.exercises || [])
            .find(
              (te) =>
                (ex.exerciseIdentityId && te.exerciseIdentityId?.toString() === ex.exerciseIdentityId.toString()) ||
                te.name.toLowerCase() === ex.name.toLowerCase()
            );

          return {
            ...ex,
            pauseHistory: matchedTplEx?.pauseHistory || [],
            status: matchedTplEx?.status || 'ACTIVE',
            totalVolume: totalVol,
            maxWeight: maxWt,
            maxReps: maxRps,
            maxExtraWeight: maxExWt,
            totalDurationMinutes: Number(totalDur.toFixed(1)),
            maxDurationMinutes: Number(maxDur.toFixed(1)),
            totalReps: totalRps,
            totalSets: totalSets,
            sessionsCount: ex.history.filter((h) => h.completedSets > 0).length
          };
        }),
      filterOptions
    };
  }
}
