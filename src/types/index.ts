export type UUID = string;

export interface Timestamped {
  created_at: string; // ISO8601 UTC
  updated_at: string; // ISO8601 UTC
  deleted_at: string | null;
}
