import type { IImageRepository } from '../ports/IImageRepository.js'
import type { IStoragePort } from '../ports/IStoragePort.js'

const DEFAULT_STALE_MINUTES = 30
const POLL_INTERVAL_MS = 5 * 60 * 1000

export async function runCleanupTick(
  imageRepo: IImageRepository,
  storage: IStoragePort,
  staleMinutes = DEFAULT_STALE_MINUTES,
): Promise<void> {
  const staleRows = await imageRepo.findStaleUploading(staleMinutes)

  if (staleRows.length === 0) return

  console.log(`[CleanupWorker] Found ${staleRows.length} stale UPLOADING image(s) older than ${staleMinutes}min`)

  for (const row of staleRows) {
    try {
      await storage.deleteObjectIfExists(row.object_key)
      await imageRepo.updateStatus(row.id, 'DENIED')
      console.log(`[CleanupWorker] Image ${row.id} cleaned up → DENIED (object_key=${row.object_key})`)
    } catch (err) {
      console.error(`[CleanupWorker] Failed to clean up image ${row.id}:`, err)
    }
  }
}

export function startCleanupWorker(
  imageRepo: IImageRepository,
  storage: IStoragePort,
): NodeJS.Timeout {
  console.log(`[CleanupWorker] Starting, poll interval ${POLL_INTERVAL_MS}ms, stale threshold ${DEFAULT_STALE_MINUTES}min`)
  const tick = () => runCleanupTick(imageRepo, storage).catch(console.error)
  void tick()
  return setInterval(tick, POLL_INTERVAL_MS)
}
