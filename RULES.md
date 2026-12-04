# RULES.md — Pasa (v2.2 Authoritative *Tithitattva* Specification)

**Pasa** (पासा) is the Sanskrit word for the oblong 4-sided stick die at the heart of this game.
This file is the single source of truth for both client rendering and authoritative server validation.

Primary sources: Raghunandana, *Tithitattva* (c. 1500); Murray, H.J.R. *A History of Chess* (1913).

---

## 1. Dual Rule Engines

Pasa runs two deterministic rule engines sharing the same 8×8 board, piece set, and scoring:

1. **`classic_dice` (Classic Pasa — Default Casual & Ranked Dice Ladder):**
   - Uses an **oblong 4-sided *pashaka* stick die** (`2, 3, 4, 5`) with universal Raja override.
   - The authoritative server generates rolls via `crypto.getRandomValues` (`0..3`) so clients cannot spoof outcomes.
2. **`sabha_diceless` (Sabha Arena — Competitive E-Sport Ladder & Sponsored USDC Cups):**
   - No die is rolled. On their turn, the active player may move **any** single piece under their control.
   - Used for all sponsor-funded prize tournaments to ensure 100% deterministic skill outcomes.

---

## 2. Players, Board Setup & *Tithitattva* Piece Values

Four players occupy fixed corners in clockwise turn order: **Red → Blue → Yellow → Green**.

| Seat | Colour | Corner | Pawn Vector (`Padati`) | Promotion Edge | Throne Square (*Sinhasana*) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Red | Bottom-left | Up (`↑`) | Row `8` | `d1` |
| 2 | Blue | Bottom-right | Left (`←`) | Col `a` | `h4` |
| 3 | Yellow | Top-right | Down (`↓`) | Row `1` | `e8` |
| 4 | Green | Top-left | Right (`→`) | Col `h` | `a5` |

### Starting Positions (2×4 Corner Blocks)
- **Red:** `a1=Nauka, b1=Ashva, c1=Gaja, d1=Raja` | Pawns: `a2, b2, c2, d2`
- **Blue:** `h1=Nauka, h2=Ashva, h3=Gaja, h4=Raja` | Pawns: `g1, g2, g3, g4`
- **Yellow:** `h8=Nauka, g8=Ashva, f8=Gaja, e8=Raja` | Pawns: `h7, g7, f7, e7`
- **Green:** `a8=Nauka, a7=Ashva, a6=Gaja, a5=Raja` | Pawns: `b8, b7, b6, b5`

### Pieces, Movement & Capture Points
| Piece | Sanskrit | Count | Capture Points | Die Face | Movement |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **King** | **Raja** | 1 | **+5** *(eliminates seat)* | **Override** | 1 square any direction; cannot enter a square attacked by a hostile piece. No castling; no check/checkmate. |
| **Elephant** | **Gaja** | 1 | **+4** | **`4`** | Any number of squares orthogonally (Rook); cannot jump. |
| **Horse** | **Ashva** | 1 | **+3** | **`3`** | Standard Knight L-shape (2+1); **can jump**. |
| **Boat** | **Nauka** | 1 | **+2** | **`2`** | Exactly 2 squares diagonally; **can jump** intermediate square (permanently bound to 32 squares of its starting colour). |
| **Foot Soldier** | **Padati** | 4 | **+1** | **`5`** | 1 square forward along origin vector; captures 1 square diagonally forward. No en passant. |

---

## 3. The Oblong *Pashaka* Die (`classic_dice` Mode Only)

- **Visual Design:** Elongated 4-sided *pashaka* stick displaying engraved pips (`2, 3, 4, 5`) alongside the corresponding piece silhouette.
- **Die-to-Piece & Point Parity:** `2 = Nauka (2 pts)` | `3 = Ashva (3 pts)` | `4 = Gaja (4 pts)` | `5 = Padati (1 pt)`.
- **Raja Override:** On any turn, the active player may freely move their **Raja** instead of the rolled piece type.
- **Forced Pass Rule (Anti-Stall):** Voluntary passing is **illegal**. `Pass Turn` is enabled **only** when the active player has **zero legal moves** (no legal moves for the rolled piece type AND no unattacked adjacent squares for their Raja). If all active players pass consecutively for one full cycle, the match ends immediately and ranks survivors by Capture Points.

---

## 4. Authentic File-Based Piece-Pool Promotion (`Padati`)

When a `Padati` reaches the **Promotion Edge** directly opposite its origin army's starting side, promotion follows the classical *Tithitattva* file-mapping and piece-pool cap:

### 4.1 Symmetric Edge Mapping
The target officer type is determined by the coordinate of the promotion square along the edge (counted from the corners inward):

| Edge Coordinate Position | Red (`Row 8`) | Blue (`Col a`) | Yellow (`Row 1`) | Green (`Col h`) | Target Officer |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1st & 8th (Corners)** | `a8, h8` | `a1, a8` | `a1, h1` | `h1, h8` | **Nauka** (+2) |
| **2nd & 7th (Knight files)** | `b8, g8` | `a2, a7` | `b1, g1` | `h2, h7` | **Ashva** (+3) |
| **3rd & 6th (Elephant files)** | `c8, f8` | `a3, a6` | `c1, f1` | `h3, h6` | **Gaja** (+4) |
| **4th & 5th (Raja center)** | `d8, e8` | `a4, a5` | `d1, e1` | `h4, h5` | **Gaja** (+4) *(Raja substitute)* |

### 4.2 Origin Piece-Pool Cap & Dormant Auto-Promotion
1. **Pool Availability Check:** Each army's active officer pool is capped at its starting complement (`1 Nauka, 1 Ashva, 1 Gaja` per origin army). Promotion executes immediately **only if** the target officer type for that pawn's **origin army** is currently off the board (captured).
2. **Dormant *Padati* State:** If the origin army already has that officer type alive on the board, the pawn remains on the promotion square as an immobile **Dormant Padati** (still capturable by hostile pieces; cannot move; excluded from legal moves when rolling `5`).
3. **Instant Auto-Promotion:** The moment that corresponding officer from the origin army is captured, the Dormant Padati automatically transforms into that officer on its current square without consuming a turn. *(If two Dormant Padati qualify for the same freed slot, the one that reached the promotion edge earliest promotes first.)*
4. **Conquered Pawns:** Transferred `Padati` pieces **retain their origin army's movement vector**, promote on their **origin army's opposite edge**, and check availability against their **origin army's piece pool**, promoting into a piece controlled by the current seat owner.

---

## 5. Special *Tithitattva* Mechanics

### 5.1 *Vrihannauka* ("Boat Triumph")
- **Trigger:** Whenever a player moves a **Nauka** onto a square that completes a contiguous **2×2 block of four Boats** anywhere on the board, *Vrihannauka* triggers immediately.
- **Effect:** Every **hostile Nauka** inside that 2×2 formation is immediately captured and removed from the board, awarding **+2 Capture Points per captured Boat** (up to +6 points in one move) to the moving player.
- **Allied & Conquered Boats:** Boats belonging to a 2v2 teammate or conquered from an eliminated army by the moving player may form part of the 2×2 square and are **not** captured.

### 5.2 *Sinhasana* ("Throne Coronation")
- **Trigger:** Moving your **Raja** onto an eliminated opponent's empty starting Throne square (`d1`, `h4`, `e8`, or `a5`).
- **Effect:** Awards **+3 Capture Points** immediately. Each opponent's Throne square can be claimed **only once per match** (tracked via `sinhasana_claims`).

### 5.3 *Chaturaji* ("Four-Kings Sweep")
- **Trigger:** In **1v1v1v1 Rapid Skirmish**, a single player personally captures **all three enemy Rajas**.
- **Effect:** That player achieves *Chaturaji*—winning **1st Place immediately** and receiving a **+10 Capture Point bonus**.

---

## 6. Elimination & Army Transfer

When a player's **Raja** is captured:
1. The capturing player immediately scores **+5 Capture Points** and the captured player is eliminated.
2. **1v1v1v1 Free-for-All Transfer:** All remaining pieces of the eliminated player transfer to the **capturing player**, recolouring to the captor's colour while keeping an **origin-colour ring**.
3. **2v2 Alliance Transfer:** All remaining pieces of the eliminated player transfer to their **surviving teammate** (preventing 3-army snowballing).

---

## 7. Competitive Queues, Clocks & Anti-Stall Rules

- **Ranked 2v2 Alliance (`Red + Yellow` vs. `Blue + Green`):** Teammates cannot capture each other's pieces. Eliminating both enemy Rajas immediately ends the match as a **Team Victory** (both teammates finish 1st). *(Optional `Alliance Break` voting is restricted strictly to unranked custom lobbies.)*
- **1v1v1v1 Rapid Skirmish:** Last Raja standing finishes **1st** (or immediate *Chaturaji* Sweep winner); eliminated players (and survivors on stagnation/deadlock) rank **2nd–4th** strictly by **total Capture Points** (tiebreaker: longest survival). Ranked 4P FFA rooms mask names/avatars as `Seat 1–4` and disable public text chat until completion.
- **40-Ply Stagnation Limit:** If 40 consecutive plies occur with zero captures and zero `Padati` moves, the match ends immediately and ranks surviving Rajas by **Capture Points**.
- **Clocks & Anti-AFK:**
  - **Competitive Default:** **5+3 Fischer** (5 minutes base + 3 seconds increment per move). Flagging eliminates that seat.
  - **Per-Move Blitz Lobby (30s):** Exceeding 30s executes a **random legal move** (never a free pass); 2 consecutive timeouts forfeit the seat.
