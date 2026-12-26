// Batting order is stable across a cup and in saved matches. Keep handedness
// attached to the player, not to a particular end of the pitch.
const leftHanders = [
  [1, 4, 7, 9],
  [1, 3, 5, 8],
  [0, 3, 7, 10],
  [2, 5, 6, 8],
  [1, 2, 4, 9],
  [0, 2, 6, 7],
]
export const bats = (team, slot) => (leftHanders[team].includes(slot) ? -1 : 1)
export const stance = (m) => m.practiceHand ?? bats(m.i.team, m.i.striker)
export const venues = { crescent: 'Crescent Oval', pavilion: 'Willow Park', harbour: 'Harbour End' }
