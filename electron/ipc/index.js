/**
 * Registrazione di tutti i canali IPC in un punto solo.
 */

import { registerAppHandlers } from './app.js'
import { registerAssistantHandlers } from './assistants.js'
import { registerFileHandlers } from './files.js'
import { registerPdfHandlers } from './pdf.js'
import { registerSettingsHandlers } from './settings-channel.js'
import { registerViewerHandlers } from './viewer.js'

export function registerIpc(context) {
  registerAppHandlers(context)
  registerAssistantHandlers(context)
  registerFileHandlers(context)
  registerPdfHandlers(context)
  registerSettingsHandlers(context)
  registerViewerHandlers(context)
}
