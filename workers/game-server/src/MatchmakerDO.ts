import type { QueueType, RuleEngine, TimeControlType } from '../../../packages/engine/src/index.ts'

export interface QueueEntry {
  playerId: string
  username: string
  elo: number
  ruleEngine: RuleEngine
  queueType: Exclude<QueueType, 'custom'>
  timeControlType: TimeControlType
  enqueuedAtMs: number
  partyPartnerId?: string
}

export interface MatchedRoomTicket {
  roomCode: string
  matchId: string
  ruleEngine: RuleEngine
  queueType: Exclude<QueueType, 'custom'>
  timeControlType: TimeControlType
  players: QueueEntry[]
}

/**
 * Pure in-memory matchmaker supporting solo 4P FFA and solo/duo 2v2 Alliance queues
 * across both classic_dice and sabha_diceless engines.
 */
export class MatchmakerCore {
  private queues = new Map<string, QueueEntry[]>()

  private bucketKey(ruleEngine: RuleEngine, queueType: Exclude<QueueType, 'custom'>): string {
    return `${ruleEngine}:${queueType}`
  }

  public enqueue(entry: QueueEntry): MatchedRoomTicket | null {
    const key = this.bucketKey(entry.ruleEngine, entry.queueType)
    const list = this.queues.get(key) ?? []
    if (!list.some((e) => e.playerId === entry.playerId)) {
      list.push(entry)
    }
    this.queues.set(key, list)

    if (list.length >= 4) {
      const matched = list.splice(0, 4)
      const matchId = crypto.randomUUID()
      const roomCode = matchId.slice(0, 6).toUpperCase()
      return {
        roomCode,
        matchId,
        ruleEngine: entry.ruleEngine,
        queueType: entry.queueType,
        timeControlType: entry.timeControlType,
        players: matched,
      }
    }
    return null
  }

  public dequeue(playerId: string): void {
    for (const [key, list] of this.queues.entries()) {
      this.queues.set(
        key,
        list.filter((e) => e.playerId !== playerId),
      )
    }
  }

  public getQueueCounts(): Record<string, number> {
    const counts: Record<string, number> = {}
    for (const [key, list] of this.queues.entries()) {
      counts[key] = list.length
    }
    return counts
  }
}

export class MatchmakerDO {
  private core = new MatchmakerCore()

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    if (request.method === 'GET' && url.pathname.endsWith('/status')) {
      return Response.json({ queues: this.core.getQueueCounts() })
    }
    if (request.method === 'POST' && url.pathname.endsWith('/enqueue')) {
      const entry = (await request.json()) as QueueEntry
      const ticket = this.core.enqueue(entry)
      return Response.json({ matched: ticket !== null, ticket })
    }
    if (request.method === 'POST' && url.pathname.endsWith('/dequeue')) {
      const { playerId } = (await request.json()) as { playerId: string }
      this.core.dequeue(playerId)
      return Response.json({ ok: true })
    }
    return new Response('Not found', { status: 404 })
  }
}
