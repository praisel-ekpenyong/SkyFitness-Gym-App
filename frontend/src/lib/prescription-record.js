/** @typedef {import('./types.js').Prescription} Prescription */
/** @typedef {import('./types.js').PrescriptionRecord} PrescriptionRecord */
/** @typedef {import('./types.js').Entry} Entry */

/**
 * Freeze a Prescription (or an already-frozen Prescription record) into the
 * canonical Prescription-record shape: `kind` plus only the resolution fields
 * that are present. No clock, no store: a pure value-to-value projection shared
 * by the Session boundary and the Prospective Prescription reading (ADR 0037).
 *
 * @param {Prescription | PrescriptionRecord | null | undefined} prescription
 * @returns {PrescriptionRecord | null}
 */
export function freezePrescriptionRecord(prescription) {
  if (!prescription || typeof prescription !== 'object') return null
  /** @type {PrescriptionRecord} */
  const out = { kind: prescription.kind }
  for (const key of /** @type {const} */ (['weight', 'reps', 'sec', 'sets'])) {
    if (prescription[key] != null) out[key] = prescription[key]
  }
  return out
}

/**
 * The storage boundary for the Prescription record. An Entry stores it under the key `plan`, so
 * older Profiles load unchanged (GLOSSARY: Prescription record). These two functions are the only
 * code that names that key; everything else calls it `prescriptionRecord`.
 */

/**
 * Read the Prescription record an Entry stores. An Active workout Entry holds the live Prescription
 * there until the Session boundary freezes it.
 * @param {Partial<Entry> | null | undefined} entry
 * @returns {Entry['plan'] | null}
 */
export function prescriptionRecordOf(entry) {
  return entry?.plan ?? null
}

/**
 * Write the Prescription record onto `entry` in place and return it. `null` is stored as `null`;
 * `undefined` removes the key.
 * @template {Partial<Entry>} E
 * @param {E} entry
 * @param {Entry['plan'] | undefined} prescriptionRecord
 * @returns {E}
 */
export function writePrescriptionRecord(entry, prescriptionRecord) {
  if (prescriptionRecord === undefined) delete entry.plan
  else entry.plan = prescriptionRecord
  return entry
}
