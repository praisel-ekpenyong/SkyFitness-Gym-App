
/** @typedef {'kg' | 'lb'} Unit */

/** @typedef {'none' | 'rir' | 'rpe'} EffortScale */

/** @typedef {'reps' | 'time' | 'cardio'} LoggingMode */

/** @typedef {'low' | 'standard' | 'high'} TrainingStyle */

/** @typedef {'off' | 'linear' | 'greyskull' | 'double' | 'time'} ProgressionPolicy */

/** @typedef {'off' | 'first' | 'up' | 'hold' | 'down' | 'deload'} PrescriptionKind */

/** @typedef {'warmup' | 'work'} SetPhase */

/**
 * @typedef {Object} PrescriptionRecord
 * @property {PrescriptionKind} kind
 * @property {number} [weight]
 * @property {number} [reps]
 * @property {number} [sec]
 * @property {number} [sets]
 */

/**
 * @typedef {Object} Prescription
 * @property {PrescriptionKind} kind
 * @property {ProgressionPolicy} policy
 * @property {number} [weight]
 * @property {number} [reps]
 * @property {number} [sec]
 * @property {number} [sets]
 * @property {Array<string | number>} [why]
 * @property {number} [by]
 */

/**
 * @typedef {Object} ProspectiveReadingLike
 * @property {Prescription} prescription
 * @property {Unit} unit
 * @property {Target} cfg
 * @property {string | null} [date]
 * @property {string | null} [routineId]
 */

/**
 * @typedef {Object} WeighIn
 * @property {string} date
 * @property {number} weight
 * @property {number} [t]
 * @property {Unit} [unit]
 */

/**
 * @typedef {Object} Reminder
 * @property {boolean} on
 * @property {string} time
 * @property {string | null} tz
 */

/**
 * @typedef {Object} CustomExercise
 * @property {string} id
 * @property {string} name
 * @property {string} bodyPart
 * @property {string} [tg]
 * @property {string[] | string} [sm]
 * @property {string} [mg]
 * @property {string} [desc]
 * @property {string} [eq]
 * @property {boolean} [custom]
 * @property {string[]} [st]
 * @property {string} [img]
 * @property {string} [gif]
 * @property {boolean} [missing]
 * @property {string[] | string} [muscleGroups]
 * @property {string[] | string} [muscles]
 * @property {string[] | string} [targetMuscles]
 */

/**
 * @typedef {Object} Target
 * @property {string} [id]
 * @property {string} [rowId]
 * @property {number} sets
 * @property {LoggingMode} [mode]
 * @property {number} [reps]
 * @property {number} [repsMin]
 * @property {number} [repsMax]
 * @property {number} [weight]
 * @property {number} [sec]
 * @property {number} [min]
 * @property {number} [speed]
 * @property {ProgressionPolicy} [prog]
 * @property {number} [inc]
 * @property {boolean} [bodyweight]
 * @property {boolean} [side]
 * @property {number} [rest]
 * @property {string} [group]
 * @property {string} [notes]
 * @property {string} [name]
 */

/**
 * @typedef {Object} Routine
 * @property {string} id
 * @property {string} name
 * @property {string} icon
 * @property {ProgressionPolicy} [prog]
 * @property {Target[]} ex
 */

/**
 * @typedef {Object} SetRow
 * @property {string} [id]
 * @property {boolean} done
 * @property {SetPhase} [phase]
 * @property {number} [weight]
 * @property {number} [r]
 * @property {number} [sec]
 * @property {number} [min]
 * @property {number} [speed]
 * @property {Unit} [unit]
 * @property {number} [rir]
 * @property {number} [rpe]
 * @property {LoggingMode} [mode]
 */

/** @typedef {{ [K in keyof SetRow]-?: NonNullable<SetRow[K]> extends number ? K : never }[keyof SetRow]} SetField */

/**
 * @typedef {Object} MuscleSnapshot
 * @property {string} [name]
 * @property {string} [bodyPart]
 * @property {string} [tg]
 * @property {string[]} [sm]
 * @property {string} [mg]
 * @property {Record<string, number>} [muscleWeights]
 */

/**
 * @typedef {Object} Entry
 * @property {string} id
 * @property {SetRow[]} sets
 * @property {Target | Partial<Target> | null} target
 * @property {PrescriptionRecord | Prescription | null} [plan]
 * @property {string} [group]
 * @property {number} [hw]
 * @property {string} [notes]
 * @property {Unit} [unit]
 * @property {number} [topW]
 * @property {string} [name]
 * @property {MuscleSnapshot} [muscleSnapshot]
 * @property {CustomExercise} [exercise]
 */

/**
 * @typedef {Object} Workout
 * @property {string} id
 * @property {string} date
 * @property {number} start
 * @property {number} end
 * @property {string | null} routineId
 * @property {string} name
 * @property {number | null} bw
 * @property {Unit} [unit]
 * @property {number} [t]
 * @property {Unit} [bwUnit]
 * @property {string[]} [removedRoutineRowIds]
 * @property {Entry[]} entries
 */

/**
 * @typedef {Object} ActiveWorkout
 * @property {string} id
 * @property {string} date
 * @property {number} start
 * @property {string | null} routineId
 * @property {string} name
 * @property {number | null} bw
 * @property {Unit} [unit]
 * @property {number} cur
 * @property {number} [layout]
 * @property {Entry[]} entries
 */

/**
 * @typedef {Object} Profile
 * @property {number} schemaVersion
 * @property {Unit} unit
 * @property {number} restSec
 * @property {boolean} sound
 * @property {boolean} keepAwake
 * @property {'dark' | 'light'} theme
 * @property {string} accent
 * @property {'male' | 'female'} body
 * @property {number | null} targetW
 * @property {WeighIn[]} bodyweight
 * @property {Routine[]} routines
 * @property {Record<string, string>} week
 * @property {Record<string, string>} dayPlan
 * @property {Workout[]} workouts
 * @property {ActiveWorkout | null} active
 * @property {CustomExercise[]} customEx
 * @property {string} gifSize
 * @property {string[]} favorites
 * @property {Reminder} reminder
 * @property {EffortScale | null} effort
 * @property {number | string | null} lastExport
 * @property {string | null} displayName
 * @property {'male' | 'female' | null} sex
 * @property {number | null} birthYear
 * @property {TrainingStyle} trainingStyle
 * @property {Record<string, [number, number]>} volumeRanges
 * @property {number} [_ts]
 */

export {}
