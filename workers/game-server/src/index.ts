import { GameRoomDO } from './GameRoomDO.ts'
import { MatchmakerDO } from './MatchmakerDO.ts'
import type { WorkerEnv } from './supabaseSync.ts'

export { GameRoomDO, MatchmakerDO }

interface WorkerBindings extends WorkerEnv {
  GAME_ROOM: {
    idFromName(name: string): unknown
    get(id: unknown): { fetch(req: Request): Promise<Response> }
  }
  MATCHMAKER: {
    idFromName(name: string): unknown
    get(id: unknown): { fetch(req: Request): Promise<Response> }
  }
}

export default {
  async fetch(request: Request, env: WorkerBindings): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname.startsWith('/matchmaker')) {
      const id = env.MATCHMAKER.idFromName('global')
      return env.MATCHMAKER.get(id).fetch(request)
    }

    if (url.pathname.startsWith('/room/')) {
      const roomCode = url.pathname.split('/')[2] || 'DEFAULT'
      const id = env.GAME_ROOM.idFromName(roomCode)
      return env.GAME_ROOM.get(id).fetch(request)
    }

    return Response.json({ service: 'pasa-game-server', status: 'ok' })
  },
}
