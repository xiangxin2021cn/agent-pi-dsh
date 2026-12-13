import { checkSessionLog, SESSION_FORMAT_VERSION, type SessionHeader, type SessionEvent, type SessionLogOffset } from '../../../vendor/deepseek-harness/packages/core/session/lib/index.js'
import { ArraySessionData } from '../../../vendor/deepseek-harness/packages/core/session-data/lib/index.js'
import { Session } from '../../../vendor/deepseek-harness/packages/core/session-store/lib/index.js'

export type { Session }

export function createSession(id: SessionHeader['id'], cwd: string, parentSession?: SessionHeader['id']) {
  const header = { version: SESSION_FORMAT_VERSION, id, createdAt: Date.now(), cwd, isSeeded: false, ...(parentSession ? { parentSession, origin: 'subagent' as const } : {}) }
  const log = checkSessionLog(id, header, undefined, undefined, 'snapshot')
  return Session.fromData(new ArraySessionData(log), { mode: 'create' })
}

export function restoreSession(raw: { session: SessionHeader; events: SessionEvent[]; inheritedEventCount: SessionLogOffset }) {
  const log = checkSessionLog(raw.session.id, raw.session, raw.events, raw.inheritedEventCount, 'detached')
  return Session.fromData(new ArraySessionData(log), { mode: 'restore' })
}
