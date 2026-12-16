import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  SCHEMA_LIMITS,
  type ColumnDef,
  type RecordStatus,
  type TableIcon,
} from '../types/database';

function generateSafeId(prefix: string): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${raw}`;
}

export function sanitizeColumns(columns: ColumnDef[]): ColumnDef[] {
  const seenKeys = new Set<string>();
  const cleaned: ColumnDef[] = [];

  for (let i = 0; i < columns.length && cleaned.length < SCHEMA_LIMITS.MAX_COLUMNS; i++) {
    const col = columns[i];
    const label = col.label.trim().slice(0, SCHEMA_LIMITS.COLUMN_LABEL_MAX);
    if (!label) continue;

    let key = col.key
      .trim()
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .slice(0, SCHEMA_LIMITS.COLUMN_KEY_MAX);

    if (!key || !SCHEMA_LIMITS.COLUMN_KEY_PATTERN.test(key)) {
      key = `col_${i + 1}`;
    }
    while (seenKeys.has(key)) {
      key = `${key.slice(0, 32)}_${cleaned.length + 1}`;
    }
    seenKeys.add(key);

    cleaned.push({
      key,
      label,
      type: col.type,
      required: Boolean(col.required),
    });
  }

  if (cleaned.length === 0) {
    cleaned.push({
      key: 'notes',
      label: 'ملاحظات',
      type: 'text',
      required: false,
    });
  }

  return cleaned;
}

function sanitizeCells(
  cells: Record<string, string>,
  columns: ColumnDef[]
): Record<string, string> {
  const allowedKeys = new Set(columns.map((c) => c.key));
  const sanitized: Record<string, string> = {};
  let count = 0;

  for (const [k, v] of Object.entries(cells)) {
    if (count >= SCHEMA_LIMITS.MAX_COLUMNS) break;
    if (!allowedKeys.has(k)) continue;
    const val = String(v ?? '')
      .trim()
      .slice(0, SCHEMA_LIMITS.CELL_VALUE_MAX);
    if (val !== '') {
      sanitized[k] = val;
      count++;
    }
  }
  return sanitized;
}

export interface TableInput {
  name: string;
  description?: string;
  icon: TableIcon;
  columns: ColumnDef[];
}

export async function createTable(
  ownerId: string,
  input: TableInput
): Promise<string> {
  const tableId = generateSafeId('tbl');
  const path = `tables/${tableId}`;
  const name = input.name.trim().slice(0, SCHEMA_LIMITS.TABLE_NAME_MAX);
  const description = (input.description || '')
    .trim()
    .slice(0, SCHEMA_LIMITS.TABLE_DESC_MAX);
  const columns = sanitizeColumns(input.columns);

  const payload: Record<string, unknown> = {
    ownerId,
    name: name || 'جدول جديد',
    icon: input.icon,
    columns,
    recordCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (description) {
    payload.description = description;
  }

  try {
    await setDoc(doc(db, 'tables', tableId), payload);
    return tableId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTableSchema(
  tableId: string,
  input: TableInput
): Promise<void> {
  const path = `tables/${tableId}`;
  const name = input.name.trim().slice(0, SCHEMA_LIMITS.TABLE_NAME_MAX);
  const description = (input.description || '')
    .trim()
    .slice(0, SCHEMA_LIMITS.TABLE_DESC_MAX);
  const columns = sanitizeColumns(input.columns);

  const payload: Record<string, unknown> = {
    name: name || 'جدول بدون اسم',
    description,
    icon: input.icon,
    columns,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'tables', tableId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTableWithRecords(
  ownerId: string,
  tableId: string
): Promise<void> {
  const recordsPath = `tables/${tableId}/records`;
  const tablePath = `tables/${tableId}`;

  try {
    const q = query(
      collection(db, 'tables', tableId, 'records'),
      where('ownerId', '==', ownerId),
      limit(250)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.docs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    batch.delete(doc(db, 'tables', tableId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${tablePath} (${recordsPath})`);
  }
}

export interface RecordInput {
  title: string;
  status: RecordStatus;
  cells: Record<string, string>;
}

export async function createRecord(
  ownerId: string,
  tableId: string,
  columns: ColumnDef[],
  input: RecordInput
): Promise<string> {
  const recordId = generateSafeId('rec');
  const recordPath = `tables/${tableId}/records/${recordId}`;
  const title = input.title.trim().slice(0, SCHEMA_LIMITS.RECORD_TITLE_MAX);
  const cells = sanitizeCells(input.cells, columns);

  const batch = writeBatch(db);
  batch.set(doc(db, 'tables', tableId, 'records', recordId), {
    ownerId,
    tableId,
    title: title || 'سجل جديد',
    status: input.status,
    cells,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'tables', tableId), {
    recordCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return recordId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, recordPath);
  }
}

export async function updateRecord(
  tableId: string,
  recordId: string,
  columns: ColumnDef[],
  input: RecordInput
): Promise<void> {
  const recordPath = `tables/${tableId}/records/${recordId}`;
  const title = input.title.trim().slice(0, SCHEMA_LIMITS.RECORD_TITLE_MAX);
  const cells = sanitizeCells(input.cells, columns);

  try {
    await updateDoc(doc(db, 'tables', tableId, 'records', recordId), {
      title: title || 'سجل',
      status: input.status,
      cells,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, recordPath);
  }
}

export async function deleteRecord(
  tableId: string,
  recordId: string
): Promise<void> {
  const recordPath = `tables/${tableId}/records/${recordId}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'tables', tableId, 'records', recordId));
  batch.update(doc(db, 'tables', tableId), {
    recordCount: increment(-1),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, recordPath);
  }
}

/**
 * Explicit user-triggered starter dataset (5 records) so new users can
 * inspect a realistic structured table immediately. Never runs automatically.
 */
export async function createStarterClientsTable(
  ownerId: string
): Promise<string> {
  const columns: ColumnDef[] = [
    { key: 'company', label: 'الجهة / الشركة', type: 'text', required: true },
    { key: 'email', label: 'البريد الإلكتروني', type: 'email', required: false },
    { key: 'revenue', label: 'قيمة العقد (ر.س)', type: 'number', required: false },
    { key: 'renewal_date', label: 'تاريخ التجديد', type: 'date', required: false },
  ];

  const tableId = await createTable(ownerId, {
    name: 'سجل العملاء والعقود',
    description: 'قاعدة بيانات نموذجية لمتابعة العملاء، العقود، وتواريخ التجديد.',
    icon: 'users',
    columns,
  });

  const starterRows: RecordInput[] = [
    {
      title: 'شركة المدار للتقنية',
      status: 'active',
      cells: {
        company: 'المدار للأنظمة السحابية',
        email: 'ops@almadar.example',
        revenue: '48500',
        renewal_date: '2026-06-15',
      },
    },
    {
      title: 'مجموعة النخبة التجارية',
      status: 'active',
      cells: {
        company: 'النخبة للتجزئة',
        email: 'accounts@nukhba.example',
        revenue: '32000',
        renewal_date: '2026-04-01',
      },
    },
    {
      title: 'مؤسسة البناء الحديث',
      status: 'pending',
      cells: {
        company: 'البناء الحديث للمقاولات',
        email: 'procurement@binaa.example',
        revenue: '75000',
        renewal_date: '2026-05-20',
      },
    },
    {
      title: 'منصة أفق التعليمية',
      status: 'completed',
      cells: {
        company: 'أفق للتدريب الرقمي',
        email: 'hello@ofoq.example',
        revenue: '19200',
        renewal_date: '2026-03-10',
      },
    },
    {
      title: 'مكتب الواحة للاستشارات',
      status: 'archived',
      cells: {
        company: 'الواحة المالية',
        email: 'info@waha.example',
        revenue: '14000',
        renewal_date: '2025-12-30',
      },
    },
  ];

  const batch = writeBatch(db);
  for (const row of starterRows) {
    const recId = generateSafeId('rec');
    batch.set(doc(db, 'tables', tableId, 'records', recId), {
      ownerId,
      tableId,
      title: row.title,
      status: row.status,
      cells: row.cells,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(doc(db, 'tables', tableId), {
    recordCount: increment(starterRows.length),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return tableId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tables/${tableId}/records`);
  }
}
