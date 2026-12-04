# RULES.md — Pasa (v2.0 Authoritative Multiplayer Specification)

**Pasa** (पासा) is the Sanskrit word for the oblong 4-sided stick die at the heart of this game.
This file is the single source of truth for both client rendering and authoritative server validation.

Primary source: Murray, H.J.R. *A History of Chess* (1913).
Secondary source: Bidev, Pavle. *Indian Chess*.

---

## 1. Game Modes (Dual-Engine Architecture)

Pasa supports two deterministic rule engines sharing the same 8×8 board and piece set:

1. **`classic_dice` (Classic Pasa — Casual & Ranked Dice Ladder):**
   - Uses the traditional oblong 4-sided *pashaka* stick (`2, 3, 4, 5`) with Raja override.
   - Server generates rolls via `crypto.randomInt(0, 4)`.
2. **`sabha_diceless` (Sabha Arena — Competitive E-Sport & Sponsored Tournaments):**
   - No die is rolled. On their turn, the active player may move **any** single piece under their control.
   - Used for all sponsor-funded prize tournaments to ensure 100% deterministic skill outcomes.

---

## 2. Players, Board Setup & Piece Values

4 players sit in fixed corners in clockwise turn order: **Red → Blue → Yellow → Green**.

| Player | Colour | Corner | Pawn Vector (`Padati`) | Promotion Rank/File | Throne Square (*Sinhasana*) |
|--------|--------|--------|------------------------|---------------------|-----------------------------|
| 1 | Red | Bottom-left | Up (`↑`) | Row `8` | `d1` |
| 2 | Blue | Bottom-right | Left (`←`) | Col `a` | `h4` |
| 3 | Yellow | Top-right | Down (`↓`) | Row `1` | `e8` |
| 4 | Green | Top-left | Right (`→`) | Col `h` | `a5` |

### Starting Positions (2×4 Corner Blocks)
- **Red:** `a1=Ratha, b1=Ashva, c1=Gaja, d1=Raja` | Pawns: `a2, b2, c2, d2`
- **Blue:** `h1=Ratha, h2=Ashva, h3=Gaja, h4=Raja` | Pawns: `g1, g2, g3, g4`
- **Yellow:** `h8=Ratha, g8=Ashva, f8=Gaja, e8=Raja` | Pawns: `h7, g7, f7, e7`
- **Green:** `a8=Ratha, a7=Ashva, a6=Gaja, a5=Raja` | Pawns: `b8, b7, b6, b5`

### Pieces & Capture Points
| Piece | Sanskrit | Count | Capture Points | Movement |
|-------|----------|-------|----------------|----------|
| King | Raja | 1 | **+5** (triggers elimination) | 1 square any direction; cannot enter a square attacked by a hostile piece. No castling. |
| Chariot | Ratha | 1 | **+4** | Any number of squares orthogonally; cannot jump. |
| Elephant | Gaja | 1 | **+3** | Exactly 2 squares diagonally; **can jump** intermediate square (color-bound). |
| Horse | Ashva | 1 | **+3** | Standard Knight L-shape (2+1); **can jump**. |
| Foot soldier | Padati | 4 | **+1** | 1 square forward along origin vector; captures 1 square diagonally forward. Promotes to **Ratha** on opposite edge. |

*[DESIGN DECISION] Historical Chaturaji variants sometimes assign 2-square diagonal jumps to Nauka (Boat) and Rook movement to Gaja; Pasa preserves its established Sanskrit piece names and point values (`4, 3, 3, 1`) across all versions.*

---

## 3. The Oblong Die (`classic_dice` Mode Only)

- **Visual Design:** Elongated 4-sided *pashaka* stick displaying both engraved pips (`2, 3, 4, 5`) and the corresponding piece glyph.
- **Mapping:** `2 = Ashva` | `3 = Gaja` | `4 = Ratha` | `5 = Padati`.
- **Raja Override:** On any turn, the active player may freely move their **Raja** instead of the rolled piece type.
- **Forced Pass Rule (Anti-Stall):** Voluntary passing is **illegal**. `Pass Turn` is enabled **only** if the player has **zero legal moves** (no legal moves for the rolled piece type AND no unattacked adjacent squares for their Raja). If all active players pass consecutively for one full cycle, the game ends immediately and ranks survivors by Capture Points.

---

## 4. Elimination & Army Transfer

When a player's **Raja** is captured:
1. The capturing player immediately scores **+5 Capture Points** and the captured player is eliminated.
2. **Free-for-All Army Transfer:** All remaining pieces belonging to the eliminated player transfer to the **capturing player** and change to the captor's colour while retaining an **origin-colour badge**.
3. **2v2 Alliance Army Transfer:** All remaining pieces belonging to the eliminated player transfer to their **surviving teammate** (preventing 3-army snowballing).
4. **Conquered Pawn Vector Rule:** Transferred `Padati` pieces **retain their original movement and promotion direction** (indicated by their origin-colour badge).

---

## 5. Competitive Modes & Victory Conditions

### Mode A: Ranked 2v2 Alliance (Primary Team Mode)
- Fixed opposite teams: **Red + Yellow** vs. **Blue + Green**.
- Teammates cannot capture each other's pieces.
- **Win Condition:** As soon as **both enemy Rajas** are eliminated, the match ends immediately as a **Team Victory** (both teammates finish 1st; no Alliance Break betrayal).

### Mode B: 1v1v1v1 Rapid Skirmish (Free-for-All)
- Every player for themselves. During ranked matches, player names/avatars are masked as `Seat 1–4` until completion.
- **Win Condition:** Last Raja standing finishes **1st**. Eliminated players (and survivors if a deadlock/move-limit occurs) rank **2nd–4th** strictly by **total Capture Points** (tiebreaker: longest survival).

### Mode C: Casual / Party "Alliance Break" (Optional Custom Lobby Toggle)
- Available only in unranked custom lobbies: when both enemy Rajas fall, surviving teammates vote to either fight a 1v1 showdown or resolve 1st/2nd place by Capture Points.

---

## 6. Endgame Anti-Stall Rules (`sabha_diceless` & Timed Play)

1. ***Sinhasana* (Throne) Bonus:** Moving your Raja onto an eliminated opponent's starting Throne square (`d1`, `h4`, `e8`, or `a5`) awards **+3 Capture Points** (once per throne per match).
2. **40-Ply Stagnation Limit:** If 40 consecutive turns occur with no captures and no `Padati` moves, the match ends immediately and ranks surviving Rajas by **Capture Points**.
3. **Clocks & Anti-AFK:**
   - **Competitive Default:** **5+3 Fischer** (5 minutes base + 3 seconds increment per move). Flagging eliminates that player.
   - **Per-Move Blitz Lobby (30s):** Exceeding 30s executes a **random legal move** (never a free pass). Two consecutive timeouts forfeit the seat.

---

## 7. Explicitly Excluded Rules
- **No Check / Checkmate:** The Raja is captured directly like any piece (though it still cannot step into an attacked square).
- **No En Passant / No Castling.**