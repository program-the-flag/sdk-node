/** Two-dimensional world coordinate or vector. The origin is at the top left of the field. */
export interface Vec2 {
  /** Horizontal world coordinate or vector component, increasing to the right. */
  x: number;
  /** Vertical world coordinate or vector component, increasing downwards. */
  y: number;
}

/** Simulation lifecycle controlling when setup, movement and host commands are accepted. */
export type MatchPhase = "lobby" | "running" | "paused";

/** One team's controller, home territory, jail and flag bases. */
export interface TeamConfig {
  /** Selects an external bot or the server CPU. The default is external. */
  controllerType?: "external" | "cpu" | "cpu_advanced" | "cpu_xtreme";
  /** Identifier of this entry, used in references to it. */
  id: string;
  /** Display name shown to players. */
  name: string;
  /** Team color used for rendering. */
  color: string;
  /** Team's home rectangle, where its free units can tag opponents and return flags. */
  territory: {
    /** Horizontal world coordinate or vector component, increasing to the right. */
    x: number;
    /** Vertical world coordinate or vector component, increasing downwards. */
    y: number;
    /** Horizontal extent in field units. */
    width: number;
    /** Vertical extent in field units. */
    height: number;
  };
  /** Rectangle holding opponents jailed by tags or hazards. */
  jail: {
    /** Horizontal world coordinate or vector component, increasing to the right. */
    x: number;
    /** Vertical world coordinate or vector component, increasing downwards. */
    y: number;
    /** Horizontal extent in field units. */
    width: number;
    /** Vertical extent in field units. */
    height: number;
  };
  /** Flags and their positions on the field. */
  flags: Array<{
    /** Identifier of this entry, used in references to it. */
    id: string;
    /** World-space center in field units. */
    position: Vec2;
    /** Radius of the area around the flag that its defenders cannot enter, in field units. */
    defenderExclusionRadius: number;
  }>;
}

/** Optional name, starting position and heading overrides for one unit in the actual roster. */
export interface UnitSetup {
  /** Identifier of the unit in the current roster. */
  unitId: string;
  /** Display name shown to players. */
  name?: string;
  /** Optional world-space spawn center inside the team's territory. Omit to retain the current placement. */
  startingPosition?: Vec2;
  /** Optional spawn heading in radians, clockwise from the positive X axis. */
  startingRotation?: number;
}

/** Partial setup for the connected team. Omitted properties keep their current values. */
export interface ConfigureTeamPayload {
  /** Display name shown to players. */
  name?: string;
  /** Optional unit overrides keyed by actual roster unit IDs. */
  units?: UnitSetup[];
}

/** Current team setup and lobby readiness reported by the server. */
export interface TeamSetup extends ConfigureTeamPayload {
  /** Whether this team has signaled lobby readiness. */
  ready?: boolean;
}

/** Authoritative simulation settings. Fetch match defaults for a complete base configuration before hosting. */
export interface MatchConfig {
  /** Seed used for deterministic match simulation. */
  seed: number;
  /** Simulation steps per second. */
  tickRateHz: number;
  /** Target state broadcasts per second. */
  updateRateHz: number;
  /** Maximum input batches per second per controller, across all its units. */
  maxInputRateHz: number;
  /** Seconds of active play after a tag or hazard before a prisoner can move or be rescued. */
  jailLockSeconds?: number;
  /** Seconds of active play after a rescue before this jail catches remaining units and reopens. Defaults to 15, minimum 1. */
  jailbreakCooldownSeconds?: number;
  /** Resolved field dimensions in world units. A manually configured field can be up to 10,000 units on each axis. */
  field: {
    /** Horizontal extent in field units. */
    width: number;
    /** Vertical extent in field units. */
    height: number;
  };
  /** Number of flags defended by each team. */
  flagsPerTeam: number;
  /** Teams participating in this match or fixture. */
  teams: TeamConfig[];
  /** Lobby names, spawn overrides and readiness keyed by team ID. */
  teamSetup?: Partial<Record<string, TeamSetup>>;
  /** Unit archetypes and counts shared by every team. */
  roster: Array<{
    /** Identifier of this entry, used in references to it. */
    id: string;
    /** Number of units of this archetype on each team. */
    count: number;
    /** Collision radius in field units. */
    radius: number;
    /** Maximum movement speed in field units per second before terrain and carrying modifiers. */
    topSpeed: number;
    /** Forward acceleration along the unit's facing, in field units per second squared. */
    forwardAcceleration: number;
    /** Reverse acceleration in field units per second squared. */
    rearwardAcceleration: number;
    /** Sideways acceleration in field units per second squared. */
    lateralAcceleration: number;
    /** Turning acceleration in radians per second squared. */
    angularAcceleration: number;
    /** Factor applied to top speed while carrying a flag. */
    flagSpeedMultiplier: number;
  }>;
  /** Terrain patches with geometry and surface properties. */
  terrain: Array<{
    /** Identifier of this entry, used in references to it. */
    id: string;
    /** Axis-aligned rectangle occupied by the feature, in field units. */
    bounds: {
      /** Horizontal world coordinate or vector component, increasing to the right. */
      x: number;
      /** Vertical world coordinate or vector component, increasing downwards. */
      y: number;
      /** Horizontal extent in field units. */
      width: number;
      /** Vertical extent in field units. */
      height: number;
    };
    /** Surface category determining default movement or collision behavior. */
    kind: "wall" | "grass" | "ice" | "lava" | "water";
    /** Higher values take precedence among overlapping terrain effects. */
    priority: number;
    /** Required for every non-wall patch in a resolved match configuration. Omit for walls. When expanding an authored map, the server fills in the effect from the surface kind. */
    effect?: {
      /** Factor applied to the unit's acceleration on this surface. */
      accelerationMultiplier: number;
      /** Factor applied to the unit's top speed on this surface. */
      maxSpeedMultiplier: number;
      /** Velocity damping coefficient on this surface, per second. */
      linearDamping: number;
      /** Whether this surface returns carried flags and sends units to an opposing jail, chosen uniformly when there are multiple opponents. */
      hazard: boolean;
    } | null;
  }>;
  /** Optional map definition describing the home side and its axis of symmetry. */
  map?: {
    /** Map data format version. */
    version: 1;
    /** Authored map width and height, each from 1 to 9,000 world units. */
    field: {
      /** Horizontal extent in field units. */
      width: number;
      /** Vertical extent in field units. */
      height: number;
    };
    /** Axis used to mirror bases and mirrored terrain. */
    symmetryAxis: "vertical" | "horizontal";
    /** Defaults to true. Set false to place each patch once using whole-field coordinates. The SDK requests authored layouts on hosted connections. Use the resolved `terrain` on any connection, even when `map` is absent. */
    mirrorTerrain?: boolean;
    /** Rotate the opposing jail about the field center. Defaults to the map's mirror axis. */
    diagonalJails?: boolean;
    /** Defender exclusion radius around each flag, in field units. */
    flagZoneRadius: number;
    /** Jail and flag layout on the authored half of the map. */
    home: {
      /** Rectangle holding opponents jailed by tags or hazards. */
      jail: {
        /** Horizontal world coordinate or vector component, increasing to the right. */
        x: number;
        /** Vertical world coordinate or vector component, increasing downwards. */
        y: number;
        /** Horizontal extent in field units. */
        width: number;
        /** Vertical extent in field units. */
        height: number;
      };
      /** Flags and their positions on the field. */
      flags: Array<{
        /** Identifier of this entry, used in references to it. */
        id: string;
        /** World-space center in field units. */
        position: Vec2;
      }>;
    };
    /** Terrain patches with geometry and surface properties. */
    terrain: Array<{
      /** Identifier of this entry, used in references to it. */
      id: string;
      /** Axis-aligned rectangle occupied by the feature, in field units. */
      bounds: {
        /** Horizontal world coordinate or vector component, increasing to the right. */
        x: number;
        /** Vertical world coordinate or vector component, increasing downwards. */
        y: number;
        /** Horizontal extent in field units. */
        width: number;
        /** Vertical extent in field units. */
        height: number;
      };
      /** Surface category determining default movement or collision behavior. */
      kind: "wall" | "grass" | "ice" | "lava" | "water";
    }>;
  };
}

/** Physical properties applied when a practice host resets a configurable arena. */
export interface PracticeUnitStats {
  /** Collision radius in field units. */
  radius: number;
  /** Maximum movement speed in field units per second before terrain and carrying modifiers. */
  topSpeed: number;
  /** Forward acceleration along the unit's facing, in field units per second squared. */
  forwardAcceleration: number;
  /** Reverse acceleration in field units per second squared. */
  rearwardAcceleration: number;
  /** Sideways acceleration in field units per second squared. */
  lateralAcceleration: number;
  /** Turning acceleration in radians per second squared. */
  angularAcceleration: number;
  /** Factor applied to top speed while carrying a flag. */
  flagSpeedMultiplier: number;
}

/** Position, movement and game status of a single unit at the snapshot tick. */
export interface UnitState {
  /** Identifier of this entry, used in references to it. */
  id: string;
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** Identifier of the matching entry in the configured roster. */
  archetypeId: string;
  /** World-space center in field units. */
  position: Vec2;
  /** World-space velocity in field units per second. */
  velocity: Vec2;
  /** Heading in radians. Zero faces right and positive angles turn clockwise on screen. */
  rotation: number;
  /** Rotation rate in radians per second, positive clockwise on screen. */
  angularVelocity: number;
  /** Whether the unit is currently imprisoned. */
  jailed: boolean;
  /** Whether the jail lock still prevents movement and rescue after a tag or hazard. */
  jailLocked: boolean;
  /** Carried flag's ID, or null when the unit carries none. */
  carryingFlagId?: string | null;
}

/** Current location, carrier and scoring state of one team's flag. */
export interface FlagState {
  /** Identifier of this entry, used in references to it. */
  id: string;
  /** Team identifier used in the arena or tournament. */
  teamId: string;
  /** World-space center in field units. */
  position: Vec2;
  /** ID of the unit holding this flag, or null if it has no carrier. */
  carrierUnitId?: string | null;
  /** Whether the flag is at its configured starting position. */
  atBase: boolean;
  /** Whether the flag has been scored in the current round. */
  captured: boolean;
}

/** Complete decoded game state at one server tick. Use team IDs to select your own units. */
export interface StateSnapshot {
  /** Remaining active ticks per cooling jail, keyed by its owning team ID. */
  jailbreakCooldownTicks: Record<string, number>;
  /** Current simulation phase (lobby, running or paused). */
  phase: MatchPhase;
  /** Period and remaining whole seconds, or null during untimed play. */
  clock: {
    /** True during sudden death. */
    overtime: boolean;
    /** Whole seconds remaining in the current period, rounded up. */
    secondsRemaining: number;
  } | null;
  /** Match points by team, including flag captures and points for jailing the entire opposing roster. */
  scores: Array<{
    /** Team identifier used in the arena or tournament. */
    teamId: string;
    /** Number of points scored by the team. */
    score: number;
    /** All successful steals this match, including repeat steals. */
    flagPickups: number;
  }>;
  /** Teams participating in this match or fixture. */
  teams: Array<{
    /** Team identifier used in the arena or tournament. */
    teamId: string;
    /** Whether a controller is connected to this team. */
    controllerConnected: boolean;
    /** Active connection's ID, or null when disconnected. */
    controllerConnectionId?: string | null;
    /** Latest processed controller sequence, or null before one is available. */
    lastProcessedSequence?: number | null;
  }>;
  /** Current state of every unit on the field, including jailed units. */
  units: UnitState[];
  /** Current flag positions, carriers and capture status. */
  flags: FlagState[];
}

/** Movement request for one unit during running play. Zero releases an axis. */
export interface UnitInput {
  /** Identifier of the unit in the current roster. */
  unitId: string;
  /** Longitudinal thrust in [-1, 1]. Positive accelerates along the facing direction and negative reverses. */
  forward: number;
  /** Sideways thrust in [-1, 1]. Positive accelerates toward the unit's local right. */
  lateral: number;
  /** Turning input in [-1, 1]. Positive rotates clockwise on screen. */
  turn: number;
}

/** A discrete occurrence such as a tag, jailbreak or score. Participant fields depend on the event kind. */
export interface GameEvent {
  /** Free units caught at the end of a jailbreak cooldown. */
  rejailedCount?: number;
  /** Server-assigned identifier for this game event. */
  eventId: number;
  /** Event discriminator, such as tagged, jailbreak or scored. */
  kind: string;
  /** Team identifier used in the arena or tournament. */
  teamId?: string | null;
  /** Identifier of the unit in the current roster. */
  unitId?: string | null;
  /** Other unit involved in the event, when applicable. */
  otherUnitId?: string | null;
  /** Flag involved in the event, when applicable. */
  flagId?: string | null;
  /** World-space event location when supplied. */
  position?: Vec2;
  /** Human-readable description for display or diagnostics. */
  message: string;
}

/** Server acceptance of a command, correlated with its connection-local sequence. */
export interface AckPayload {
  /** Client command sequence accepted by the server. */
  acknowledgedSequence: number;
  /** Earliest simulation tick eligible to use the accepted inputs. A newer batch from the same team can supersede them before that tick. Absent or null for other commands. */
  appliedTick?: number | null;
}

/** Reply to a ping carrying the caller's nonce. */
export interface PongPayload {
  /** Correlation value sent by ping and echoed unchanged by pong. */
  nonce: string;
}

/** Final score and outcome of a completed hosted match or fixture. */
export interface MatchResultPayload {
  /** How the server resolved the match. */
  decision?: "score" | "sudden_death" | "pickups" | "random" | "draw";
  /** Winning team ID, or null for a draw. */
  winner: string | null;
  /** Final scores and successful steals, in field order. */
  teams: Array<{
    /** Team identifier. */
    id: string;
    /** Final display name. */
    name: string;
    /** Team color in hexadecimal. */
    color: string;
    /** Final points. */
    score: number;
    /** Total successful flag pickups. */
    flagPickups: number;
  }>;
  /** Bracket destination for a tournament fixture. */
  tournament: {
    /** Tournament title. */
    title: string;
    /** Stage in the tournament bracket. */
    stageName?: string;
    /** Relative link to the fixture. */
    bracketPath: string;
  } | null;
}

/** Start, update or end of a score countdown. Request score breaks at connection time. */
export interface ScoreBreakPayload {
  /** Current score break, or null when play can resume. */
  countdown: {
    /** IDs of teams that scored during this break. */
    teamIds: string[];
    /** Whole seconds remaining in the score break. */
    secondsRemaining: number;
    /** Whether the break ends with units and flags reset for a new round. */
    resetsField: boolean;
  } | null;
}

/** Structured server rejection, including whether the connection can continue. */
export interface ServerError {
  /** Machine-readable server error code. */
  code: string;
  /** Human-readable description for display or diagnostics. */
  message: string;
  /** Optional path to the invalid request field. */
  fieldPath?: string | null;
  /** Rejected command's sequence when the server can identify it. */
  relatedSequence?: number | null;
  /** Whether the connection can continue after this error. */
  recoverable: boolean;
}

/** Message wrapper carrying a sequence, tick and type-specific body. */
export interface Envelope<T = unknown> {
  /** Protocol message discriminator selecting the payload shape. */
  type: string;
  /** Sender's per-connection sequence number. */
  sequence: number;
  /** Authoritative simulation tick on server messages or latest observed tick on client commands. */
  tick: number;
  /** Data specific to the message type. */
  payload: T;
}
