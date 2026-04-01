// STUB: filePersistence types (missing from source distribution)
export const DEFAULT_UPLOAD_CONCURRENCY = 5
export const FILE_COUNT_LIMIT = 100
export const OUTPUTS_SUBDIR = '.outputs'

export type TurnStartTime = { startTime: number; turnId: string }
export type PersistedFile = { path: string; fileId: string }
export type FilesPersistedEventData = {
  uploaded: number
  failed: number
  skipped: number
  turnId: string
}
