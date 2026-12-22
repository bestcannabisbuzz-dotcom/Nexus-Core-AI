export interface MacroStep {
  id: string;
  type: 'CLICK' | 'TYPE' | 'OPEN_URL' | 'CLOSE_TAB' | 'WAIT' | 'ADB_SHELL' | 'SWIPE' | 'SCREEN_CAPTURE' | 'UI_ANALYSIS' | 'SWITCH_ACCOUNT';
  value: string;
  coordX?: number;
  coordY?: number;
  delayMs: number;
}

export interface Macro {
  id: string;
  name: string;
  description: string;
  trigger: 'command' | 'schedule' | 'event';
  steps: MacroStep[];
  lastRun?: string;
  status: 'active' | 'paused';
}
