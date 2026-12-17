# Workout imports preserve distinct same-day sessions

Status: Accepted, 2026-12-07.

## Context

CSV imports currently group rows by date and skip every imported Workout when that date already has data. A date can hold multiple Workouts, so this loses session boundaries and can discard a distinct Workout. Some exports provide a start time or workout name; date-only exports provide no reliable way to split sessions.

## Decision

Group imported rows by their source start/session marker when available, otherwise by date and workout name, and otherwise by date alone. Merge distinct Workouts even when their dates match; skip only an exact match of the normalized Workout fields, ignoring its newly generated id. (Amended 2026-12-17: a kg/lb switch does not make a Workout different. Loads are compared through their units, and match when converting either one gives the other at 0.1. A file that names no unit matches on the bare number.) Never overwrite a non-identical Workout. Do not persist import-source metadata. Weigh-ins remain date-based: an existing Weigh-in for a date wins.

The import preview reports duplicate Workouts skipped rather than occupied days. A date-only export remains one Workout per date because it contains no session separator.

## Consequences

- Re-importing an unchanged Workout is idempotent, while a changed Workout is added rather than overwriting history.
- Distinct same-day Workouts retain their names and session times when the source provides them.
- Two same-name sessions without timestamps, and multiple sessions in a date-only export, cannot be distinguished reliably.
