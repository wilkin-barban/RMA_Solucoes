// Coordinates in the 3 × 3 illustrated atlas, read left to right.
const poses = Object.freeze({
  greeting: [0, 0], ready: [1, 0], thinking: [2, 0],
  pointing: [0, 1], notice: [1, 1], cheering: [2, 1],
  explaining: [0, 2], concerned: [1, 2], pleased: [2, 2]
});
const byMode = Object.freeze({
  idle:'ready', listening:'greeting', thinking:'thinking', notice:'notice',
  answer:'explaining', error:'concerned', success:'cheering', pleased:'pleased'
});

export function mascotPose(mode, direction) {
  const guided = mode === 'pointing' && ['left','right','up','down'].includes(direction);
  // Keep the face upright for vertical targets; the separate chevron points exactly at the target.
  const pose = guided ? (direction === 'up' || direction === 'down' ? 'explaining' : 'pointing')
    : (Object.hasOwn(byMode,mode) ? byMode[mode] : 'ready');
  const [column,row] = poses[pose];
  return {pose, position: (50*column)+'% '+(50*row)+'%', mirror: guided && direction==='left',
    direction: guided ? direction : undefined};
}
