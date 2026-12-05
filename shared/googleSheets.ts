export interface GoogleSheetState {
  connected: boolean;
  webhookUrl: string;
  spreadsheetUrl: string;
  clusterId: string;
  clusters: { id: string; name: string }[];
  autoSync: boolean;
  pending: boolean;
  syncing: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
}
