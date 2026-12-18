/** Time of the motion study (s). The viewport advances it while playing; the panel reads it. */
export const motionClock = { t: 0, reset: false };

/** Time of the material flow animation (s) and whether it runs. The viewport advances it. */
export const flowClock = { t: 0, playing: false, speed: 10 };
