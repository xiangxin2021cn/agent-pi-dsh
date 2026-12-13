// The existing viewer sends { id, input } and expects a model and conversion statistics.
// Keep the generated JS glue and WASM from the same patched source build.
import { Dwg_File_Type, LibreDwg } from './libredwg-web.mjs'

self.onmessage = async ({ data: { id, input } }) => {
  try {
    const reader = await LibreDwg.create()
    const drawing = reader.dwg_read_data(input, Dwg_File_Type.DWG)
    if (!drawing) throw new Error('Failed to read DWG')
    try {
      const { database, stats } = reader.convertEx(drawing)
      self.postMessage({ id, success: true, data: { model: database, data: stats } })
    } finally {
      reader.dwg_free(drawing)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const errorCode = /out of memory|cannot be cloned/i.test(message) ? 'worker_oom' : 'worker_error'
    self.postMessage({ id, success: false, error: message, errorCode })
  }
}
