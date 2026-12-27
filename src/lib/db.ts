import Dexie, { type EntityTable } from 'dexie'
import type { Problem } from './types'

export const db = new Dexie('boulder-log') as Dexie & { problems: EntityTable<Problem, 'id'> }
db.version(1).stores({ problems: 'id, date, status, updatedAt' })

export async function saveProblem(p: Problem) {
  await db.problems.put({ ...p, updatedAt: Date.now() })
}
export async function patchProblem(id: string, patch: Partial<Problem>) {
  await db.problems.update(id, { ...patch, updatedAt: Date.now() })
}
