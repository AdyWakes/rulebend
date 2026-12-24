import longJump from "./missions/long-jump.ts";
import onTheLine from "./missions/on-the-line.ts";
import overTheWall from "./missions/over-the-wall.ts";
import type { GameMission } from "./sim/mission.ts";

/** In the order in which they are played. Not in src/missions, where every file is a mission. */
export const MISSIONS: readonly GameMission[] = [longJump, onTheLine, overTheWall];
