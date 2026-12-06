// One frame of player intent. Replays are arrays of these, so everything the simulation
// needs from the outside world (including the camera yaw used for camera-relative movement) is here.
export function makeInput(over = {}) {
  return {
    moveX: 0, // -1..1 strafe (right = +)
    moveY: 0, // -1..1 forward (+) / back
    camYaw: 0, // radians; movement is relative to this
    held: { deflect: false, crouch: false, ...(over.held || {}) },
    pressed: { attack: false, deflect: false, dodge: false, jump: false, lockon: false, throw: false, heal: false, interact: false, ...(over.pressed || {}) },
    ...Object.fromEntries(Object.entries(over).filter(([k]) => k !== 'held' && k !== 'pressed')),
  };
}
