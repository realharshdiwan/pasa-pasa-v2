import { useEffect, useRef } from 'react'
import Lobby from './components/Lobby'
import OnboardingAcademy from './components/OnboardingAcademy'
import OnlineGame from './components/OnlineGame'
import Tournaments from './components/Tournaments'
import { getOrCreateLocalIdentity } from './lib/supabase'
import { useMatchStore } from './store/matchStore'

export default function App() {
  const screen = useMatchStore((s) => s.screen)
  const myPlayerId = useMatchStore((s) => s.myPlayerId)
  const setIdentity = useMatchStore((s) => s.setIdentity)
  const connectToRoom = useMatchStore((s) => s.connectToRoom)
  const autostartedRef = useRef(false)

  useEffect(() => {
    const id = getOrCreateLocalIdentity()
    if (!myPlayerId) {
      setIdentity(id.playerId, id.username)
    }

    const params = new URLSearchParams(window.location.search)
    if (params.get('autostart') === '1' && !autostartedRef.current) {
      autostartedRef.current = true
      document.body.dataset.state = 'playing'
      const ruleEngine =
        params.get('engine') === 'sabha_diceless' ? 'sabha_diceless' : 'classic_dice'
      const queueType =
        params.get('queue') === '2v2_alliance' ? '2v2_alliance' : '4p_rapid'

      fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ruleEngine,
          queueType,
          timeControlType: 'fischer_5_3',
          isRanked: true,
        }),
      })
        .then((r) => r.json())
        .then((created: { roomCode: string; matchId: string }) => {
          connectToRoom({
            roomCode: created.roomCode,
            matchId: created.matchId,
            ruleEngine,
            queueType,
            timeControlType: 'fischer_5_3',
            isRanked: true,
            autoFillBots: true,
          })
        })
        .catch(() => {})
    }
  }, [connectToRoom, myPlayerId, setIdentity])

  if (screen === 'academy') return <OnboardingAcademy />
  if (screen === 'tournaments') return <Tournaments />
  if (screen === 'match') return <OnlineGame />
  return <Lobby />
}
