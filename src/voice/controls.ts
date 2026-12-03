export interface VoiceControls {
  snapshot(): {
    id: string;
    progress?: string;
    phase: string;
    canStart: boolean;
    seconds: number;
    participants: { id: string; included: boolean; name: string; bytes: number; active: boolean }[];
  };
  action(command: string, participant?: string): Promise<void>;
}
