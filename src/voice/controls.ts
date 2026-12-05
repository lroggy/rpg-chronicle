import type { Participant } from './participants.js';

export interface VoiceControls {
  ambiance: {
    status(): { ready: boolean; reason: string | null; channel: string; session: string };
    start(): string;
    stop(id?: string): void;
    append(id: string, chunk: Buffer): void;
  };
  snapshot(): {
    id: string;
    progress?: string;
    phase: string;
    canStart: boolean;
    seconds: number;
    levelThresholdDb: number;
    levelUnavailable: boolean;
    participation: { id: string; name: string; activityMs: number; gameMaster: boolean }[];
    participants: { id: string; included: boolean; name: string; bytes: number; activityMs: number;
      active: boolean; aboveThreshold: boolean; characterProfile?: Participant }[];
  };
  refreshParticipants(): void;
  action(command: string, participant?: string): Promise<void>;
}
