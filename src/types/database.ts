import type { Timestamp } from 'firebase/firestore';

export type ColumnType = 'text' | 'number' | 'date' | 'status' | 'email';

export type TableIcon =
  | 'table'
  | 'users'
  | 'briefcase'
  | 'package'
  | 'layers'
  | 'file-text';

export type RecordStatus = 'active' | 'pending' | 'completed' | 'archived';

export interface ColumnDef {
  key: string;
  label: string;
  type: ColumnType;
  required?: boolean;
}

export interface DataTable {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  icon: TableIcon;
  columns: ColumnDef[];
  recordCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DataRecord {
  id: string;
  ownerId: string;
  tableId: string;
  title: string;
  status: RecordStatus;
  cells: Record<string, string>;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

/**
 * Constants synchronized verbatim with firebase-blueprint.json & firestore.rules.
 */
export const SCHEMA_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  COLUMN_KEY_PATTERN: /^[a-zA-Z0-9_]+$/,
  ID_MAX: 128,
  USER_NAME_MAX: 100,
  USER_EMAIL_MAX: 254,
  USER_PHOTO_MAX: 500,
  TABLE_NAME_MAX: 80,
  TABLE_DESC_MAX: 240,
  MAX_COLUMNS: 12,
  COLUMN_KEY_MAX: 40,
  COLUMN_LABEL_MAX: 60,
  RECORD_TITLE_MAX: 160,
  CELL_VALUE_MAX: 300,
} as const;

export const STATUS_LABELS: Record<RecordStatus, string> = {
  active: 'نشط',
  pending: 'قيد المراجعة',
  completed: 'مكتمل',
  archived: 'مؤرشف',
};

export const COLUMN_TYPE_LABELS: Record<ColumnType, string> = {
  text: 'نص',
  number: 'رقم',
  date: 'تاريخ',
  email: 'بريد إلكتروني',
  status: 'حالة',
};
