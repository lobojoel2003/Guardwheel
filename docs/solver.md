# The Guardwheel rotation solver

Guardwheel turns a facility drawing, a roster and a set of rules into a
rotation for one day, and rebuilds it from the current rotation when staffing
changes. The code lives in [`src/lib/solver`](../src/lib/solver).

## Model

- The day is cut into **slots** of the rotation interval (15 minutes by
  default) from opening to close.
- Each slot, every **open stand** needs one guard. A stand is closed when it is
  outside its own hours or closed on the deck.
- A guard holds one **position** per slot: a stand, relief, a meal break, or
  off duty.

## Hard rules

| Rule                                                                                                                                                     | Where                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Guard holds every certification the stand requires, unexpired on the day                                                                                 | `context.ts` (`qual`)               |
| Guard is on shift (shifts, early departures and call-ins applied in time order)                                                                          | `context.ts` (`avail`)              |
| Minor tiers: earliest start, latest end, daily or school-day cap                                                                                         | `context.ts` (`guardWindows`)       |
| No more than `maxContinuousMin` of surveillance; an off-stand stretch shorter than `minReliefMin` does not reset the clock and is counted conservatively | `cost.ts` (`contIfWorking`, `step`) |
| Meal breaks: one per long shift, started before the guard has worked `afterMin`                                                                          | `breaks.ts`                         |

Every finished plan is re-checked by `auditSchedule` in `analysis.ts`, which
shares no code with the solver.

## Objective

Coverage dominates: each stand gets a weight of `10 000 × 2^rank` where `rank`
comes from the closure order. One slot of a stand that should stay open longer
outweighs every slot of all the stands that close before it, so gaps always
land on the zone the facility would close first.

Below coverage, small preference costs (see `W` in `cost.ts`):

- **Push forward**: moving to the next open stand in the wheel order costs 0;
  staying put or jumping elsewhere costs more, plus walking distance from the
  drawing.
- **Relief at the end of the wheel**: the guard leaving the last stand goes to
  relief for free; others pay a small cost.
- **Fatigue**: resting a guard is cheaper the closer they are to the limit.
- **Scarcity**: using a guard with a rare certification on an easy stand costs
  a little, keeping them fresh for the stands only they can work.
- **Fairness**: surveillance time is spread across guards.
- **Stability**: when rebuilding, keeping a guard where the previous plan had
  them is rewarded, strongly for the current slot.

## Algorithm

1. **Context** (`context.ts`): availability, qualifications, stand hours,
   closures, distances and the wheel successor of every stand per slot. When
   rebuilding, slots before the current one are frozen from the previous plan.
2. **Meal breaks** (`breaks.ts`): earliest deadline first, each break is put
   in the window where spare guards are most plentiful and breaks least
   stacked.
3. **Construction** (`greedy.ts`): each slot is an optimal assignment problem
   solved with the Hungarian algorithm (`hungarian.ts`) over guards × (stands +
   relief). A deadline check counts guards who will hit the limit in the next
   few slots; if more would hit it than can be relieved one at a time, some are
   relieved now (staggered relief).
4. **Repair** (`improve.ts`): simulated annealing with swaps in a slot, block
   swaps over several slots, filling gaps with rested guards, pulling a
   qualified guard off a less important stand (with backfill), and relief
   chains that rest a guard earlier so they are fresh when a scarce stand needs
   them. Moves that break a hard rule are never accepted. The best state is
   kept; a seeded RNG makes results reproducible.
5. **Result** (`solve.ts`): grid, per-guard status, closures with reasons
   (`understaffed`, `no-qualified`, `scheduled`), issues and metrics.

Typical facilities (5–12 stands, 10–20 guards, 10–12 hours) solve in tens of
milliseconds in the browser.

## Staffing estimate

With an interval `I`, limit `M` and relief `R`, a guard can work
`k = floor(M / I)` slots in a row and then needs `r = ceil(R / I)` off, so at
most `k / (k + r)` of their time is on a stand. Keeping `S` stands open all day
needs at least `ceil(S × (k + r) / k)` guards, before meal breaks
(`staffingNeed` in `analysis.ts`). With 15-minute rotations and the
60/10-minute rule that is 80%, so five stands need seven guards.
