import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import type {
  Customer,
  Contract,
  Settings,
  MessageLog,
  PropertyListing,
  PropertyRequest,
  ChartOfAccount,
  JournalEntry,
  ChequeRecord,
  ExpenseRecord,
  AuthUser,
  Invoice,
  Payment,
  AuditLog,
  DeletedItemRecord,
  GuaranteeDocument,
  CorrespondenceItem,
  SupportTicket,
} from '../types';
import { hasActiveSession, subscribeSessionChange } from '../services/auth';

export const DEFAULT_CLIENT_SETTINGS: Settings = {
  id: 1,
  agencyName: 'مشاورین املاک من',
  slogan: 'بهترین انتخاب برای شما',
  phone1: '',
  phone2: '',
  fax: '',
  email: '',
  address: '',
  currency: 'تومان',
  commissionRate: 1,
  taxRate: 10,
  posIp: '192.168.1.100',
  posPort: '8888',
  posTerminalId: '',
  psp: 'سامان کیش',
  bankDetails: '',
  accountHolderName: '',
  accountNumber: '',
  cardNumber: '',
  shebaNumber: '',
  theme: 'blue',
  themeEffect: 'none',
  buttonStyle: 'default',
  glassIntensity: 'medium',
  pageTransitionEffect: 'fade',
  menuPosition: 'right',
  seasonTheme: 'auto',
  font: 'vazirmatn',
  invoiceLayout: 'standard',
  paperSize: 'a4',
  darkMode: false,
  authEnabled: true,
  allowPasswordlessSelection: false,
  biometricLoginEnabled: false,
  patternLockEnabled: false,
  autoSendInvoices: false,
  autoSendChequeReminder: false,
  autoSendRentReminder: false,
  baleToken: '',
  rubikaToken: '',
  telegramToken: '',
  additionalPhones: [],
  socialLinks: [],
  defaultMessages: {
    welcome:
      'سلام 🌹\nبه سامانه هوشمند اطلاع‌رسانی {نام_املاک} خوش آمدید.\n\nجهت استفاده از خدمات ربات، دریافت صورتحساب‌ها، فاکتورها و دسترسی به اطلاعات قراردادها در خدمت شما هستیم.',
    birthday: 'زادروزتان خجسته باد! با بهترین آرزوها، مشاور املاک شما.',
    contractExpiry: 'مشتری گرامی، موعد قرارداد شما به زودی به پایان می‌رسد. جهت تمدید با ما در تماس باشید.',
    rentPayment: 'مشتری گرامی، یادآوری می‌گردد موعد پرداخت اجاره بها نزدیک است.',
    chequeDue: 'مشتری گرامی، یادآوری می‌گردد سررسید چک شما به زودی می‌باشد.',
    businessCard: 'املاک ما - بهترین مشاور شما در منطقه. تلفن: {phone1}',
  },
};

type ChangeListener = (tableName: string) => void;
const changeListeners = new Set<ChangeListener>();

const CACHE_TTL_MS = 1500;
const readCache = new Map<string, { data: any; timestamp: number }>();
const inFlightReads = new Map<string, Promise<any>>();

export function invalidateDbTables(...tableNames: string[]): void {
  if (tableNames.length === 0) {
    readCache.clear();
    inFlightReads.clear();
    changeListeners.forEach((cb) => cb('*'));
    return;
  }
  for (const name of tableNames) {
    readCache.delete(name);
    inFlightReads.delete(name);
    changeListeners.forEach((cb) => cb(name));
  }
}

subscribeSessionChange(() => {
  readCache.clear();
  inFlightReads.clear();
  changeListeners.forEach((cb) => cb('*'));
});

function compareValues(a: any, b: any): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'fa');
}

export class PgCollection<T extends { id?: number }> {
  private readonly loader: () => Promise<T[]>;
  private readonly onMutateDelete?: (ids: number[]) => Promise<void>;
  private orderByField: string | null = null;
  private isReversed = false;
  private predicates: Array<(item: T) => boolean> = [];

  constructor(
    loader: () => Promise<T[]>,
    onMutateDelete?: (ids: number[]) => Promise<void>,
    initialPredicates: Array<(item: T) => boolean> = [],
    orderByField: string | null = null,
    isReversed = false
  ) {
    this.loader = loader;
    this.onMutateDelete = onMutateDelete;
    this.predicates = [...initialPredicates];
    this.orderByField = orderByField;
    this.isReversed = isReversed;
  }

  private clone(
    extraPredicate?: (item: T) => boolean,
    orderByField: string | null = this.orderByField,
    isReversed = this.isReversed
  ): PgCollection<T> {
    const nextPredicates = extraPredicate ? [...this.predicates, extraPredicate] : [...this.predicates];
    return new PgCollection<T>(this.loader, this.onMutateDelete, nextPredicates, orderByField, isReversed);
  }

  filter(fn: (item: T) => boolean): PgCollection<T> {
    return this.clone(fn);
  }

  orderBy(field: keyof T | string): PgCollection<T> {
    return this.clone(undefined, String(field), this.isReversed);
  }

  reverse(): PgCollection<T> {
    return this.clone(undefined, this.orderByField, !this.isReversed);
  }

  async toArray(): Promise<T[]> {
    const all = await this.loader();
    let result = all.slice();
    for (const pred of this.predicates) {
      result = result.filter(pred);
    }
    if (this.orderByField) {
      const key = this.orderByField;
      result.sort((a: any, b: any) => compareValues(a?.[key], b?.[key]));
    }
    if (this.isReversed) {
      result.reverse();
    }
    return result;
  }

  async first(): Promise<T | undefined> {
    const list = await this.toArray();
    return list[0];
  }

  async last(): Promise<T | undefined> {
    const list = await this.toArray();
    return list.length > 0 ? list[list.length - 1] : undefined;
  }

  async count(): Promise<number> {
    const list = await this.toArray();
    return list.length;
  }

  async delete(): Promise<number> {
    if (!this.onMutateDelete) return 0;
    const list = await this.toArray();
    const ids = list.map((r) => r.id).filter((id): id is number => typeof id === 'number');
    if (ids.length > 0) {
      await this.onMutateDelete(ids);
    }
    return ids.length;
  }
}

export class PgApiTable<T extends { id?: number }> {
  public readonly name: string;

  constructor(name: string) {
    this.name = name;
  }

  protected async fetchAllRows(): Promise<T[]> {
    if (!hasActiveSession()) {
      return [];
    }

    const cached = readCache.get(this.name);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data as T[];
    }

    const existingFlight = inFlightReads.get(this.name);
    if (existingFlight) {
      return existingFlight as Promise<T[]>;
    }

    const flight = axios
      .get(`/api/${this.name}`)
      .then((res) => {
        const rows = Array.isArray(res.data) ? (res.data as T[]) : [];
        readCache.set(this.name, { data: rows, timestamp: Date.now() });
        return rows;
      })
      .catch((err: any) => {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          return [] as T[];
        }
        throw err;
      })
      .finally(() => {
        inFlightReads.delete(this.name);
      });

    inFlightReads.set(this.name, flight);
    return flight;
  }

  async toArray(): Promise<T[]> {
    return this.fetchAllRows();
  }

  toCollection(): PgCollection<T> {
    return new PgCollection<T>(
      () => this.fetchAllRows(),
      async (ids) => {
        for (const id of ids) {
          await axios.delete(`/api/${this.name}/${id}`);
        }
        invalidateDbTables(this.name);
      }
    );
  }

  where(field: keyof T | string) {
    const key = String(field);
    const makeCollection = (pred: (item: T) => boolean) =>
      new PgCollection<T>(
        () => this.fetchAllRows(),
        async (ids) => {
          for (const id of ids) {
            await axios.delete(`/api/${this.name}/${id}`);
          }
          invalidateDbTables(this.name);
        },
        [pred],
        key,
        false
      );

    return {
      equals: (value: any) => makeCollection((row: any) => row?.[key] === value),
      equalsIgnoreCase: (value: string) =>
        makeCollection((row: any) => String(row?.[key] || '').toLowerCase() === String(value || '').toLowerCase()),
      startsWith: (prefix: string) =>
        makeCollection((row: any) => String(row?.[key] || '').startsWith(prefix)),
      above: (value: any) => makeCollection((row: any) => compareValues(row?.[key], value) > 0),
      below: (value: any) => makeCollection((row: any) => compareValues(row?.[key], value) < 0),
    };
  }

  orderBy(field: keyof T | string): PgCollection<T> {
    return new PgCollection<T>(() => this.fetchAllRows(), undefined, [], String(field), false);
  }

  reverse(): PgCollection<T> {
    return new PgCollection<T>(() => this.fetchAllRows(), undefined, [], null, true);
  }

  filter(fn: (item: T) => boolean): PgCollection<T> {
    return new PgCollection<T>(() => this.fetchAllRows(), undefined, [fn], null, false);
  }

  async get(id: number): Promise<T | undefined> {
    if (!hasActiveSession()) return undefined;
    try {
      const cached = readCache.get(this.name);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS && Array.isArray(cached.data)) {
        const hit = (cached.data as T[]).find((row) => row.id === id);
        if (hit) return hit;
      }
      const res = await axios.get(`/api/${this.name}/${id}`);
      return res.data as T;
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401 || status === 403 || status === 404) {
        return undefined;
      }
      throw err;
    }
  }

  async count(): Promise<number> {
    const rows = await this.fetchAllRows();
    return rows.length;
  }

  async add(item: Partial<T>): Promise<number> {
    const res = await axios.post(`/api/${this.name}`, item);
    invalidateDbTables(this.name);
    return Number(res.data || 0);
  }

  async put(item: Partial<T>, key?: number): Promise<number> {
    const id = key ?? item.id;
    if (id !== undefined && id !== null && Number(id) > 0) {
      await axios.put(`/api/${this.name}/${id}`, item);
      invalidateDbTables(this.name);
      return Number(id);
    }
    return this.add(item);
  }

  async update(id: number, changes: Partial<T>): Promise<number> {
    await axios.put(`/api/${this.name}/${id}`, changes);
    invalidateDbTables(this.name);
    return 1;
  }

  async delete(id: number): Promise<void> {
    await axios.delete(`/api/${this.name}/${id}`);
    invalidateDbTables(this.name);
  }

  async clear(): Promise<void> {
    await axios.delete(`/api/${this.name}`);
    invalidateDbTables(this.name);
  }

  async bulkAdd(items: Array<Partial<T>>): Promise<number[]> {
    if (!items.length) return [];
    const res = await axios.post(`/api/${this.name}/bulk`, { items, mode: 'add' });
    invalidateDbTables(this.name);
    return Array.isArray(res.data?.ids) ? res.data.ids : [];
  }

  async bulkPut(items: Array<Partial<T>>): Promise<number[]> {
    if (!items.length) return [];
    const res = await axios.post(`/api/${this.name}/bulk`, { items, mode: 'put' });
    invalidateDbTables(this.name);
    return Array.isArray(res.data?.ids) ? res.data.ids : [];
  }
}

class PgSettingsTable extends PgApiTable<Settings> {
  constructor() {
    super('settings');
  }

  protected override async fetchAllRows(): Promise<Settings[]> {
    if (!hasActiveSession()) {
      return [];
    }

    const cached = readCache.get('settings');
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data as Settings[];
    }

    const existingFlight = inFlightReads.get('settings');
    if (existingFlight) {
      return existingFlight as Promise<Settings[]>;
    }

    const flight = axios
      .get('/api/settings')
      .then((res) => {
        const obj = res.data && typeof res.data === 'object' ? { id: 1, ...res.data } : { ...DEFAULT_CLIENT_SETTINGS };
        const rows = [obj as Settings];
        readCache.set('settings', { data: rows, timestamp: Date.now() });
        return rows;
      })
      .catch((err: any) => {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          return [];
        }
        return [{ ...DEFAULT_CLIENT_SETTINGS }];
      })
      .finally(() => {
        inFlightReads.delete('settings');
      });

    inFlightReads.set('settings', flight);
    return flight;
  }

  override async get(_id: number = 1): Promise<Settings | undefined> {
    if (!hasActiveSession()) return undefined;
    const rows = await this.fetchAllRows();
    return rows[0] || { ...DEFAULT_CLIENT_SETTINGS };
  }

  override async add(item: Partial<Settings>): Promise<number> {
    await axios.post('/api/settings', item);
    invalidateDbTables('settings');
    return 1;
  }

  override async put(item: Partial<Settings>, _key?: number): Promise<number> {
    await axios.put('/api/settings/1', item);
    invalidateDbTables('settings');
    return 1;
  }

  override async update(_id: number, changes: Partial<Settings>): Promise<number> {
    await axios.put('/api/settings/1', changes);
    invalidateDbTables('settings');
    return 1;
  }

  override async clear(): Promise<void> {
    // Settings row in PostgreSQL is a singleton configuration document; restore handles updates via bulkAdd/put.
  }

  override async bulkAdd(items: Array<Partial<Settings>>): Promise<number[]> {
    if (items[0]) {
      await this.put(items[0], 1);
      return [1];
    }
    return [];
  }
}

export class AppDatabase {
  customers = new PgApiTable<Customer>('customers');
  contracts = new PgApiTable<Contract>('contracts');
  settings = new PgSettingsTable();
  messageLogs = new PgApiTable<MessageLog>('messageLogs');
  properties = new PgApiTable<PropertyListing>('properties');
  propertyRequests = new PgApiTable<PropertyRequest>('propertyRequests');
  accounts = new PgApiTable<ChartOfAccount>('accounts');
  journalEntries = new PgApiTable<JournalEntry>('journalEntries');
  cheques = new PgApiTable<ChequeRecord>('cheques');
  expenses = new PgApiTable<ExpenseRecord>('expenses');
  users = new PgApiTable<AuthUser>('users');
  invoices = new PgApiTable<Invoice>('invoices');
  payments = new PgApiTable<Payment>('payments');
  auditLogs = new PgApiTable<AuditLog>('auditLogs');
  deletedItems = new PgApiTable<DeletedItemRecord>('deletedItems');
  guarantees = new PgApiTable<GuaranteeDocument>('guarantees');
  correspondences = new PgApiTable<CorrespondenceItem>('correspondences');
  tickets = new PgApiTable<SupportTicket>('tickets');

  // Ordered domain tables included in JSON snapshots (excludes users to protect credential integrity)
  get tables(): Array<PgApiTable<any>> {
    return [
      this.customers,
      this.contracts,
      this.settings,
      this.messageLogs,
      this.properties,
      this.propertyRequests,
      this.accounts,
      this.journalEntries,
      this.cheques,
      this.expenses,
      this.invoices,
      this.payments,
      this.auditLogs,
      this.deletedItems,
      this.guarantees,
      this.correspondences,
      this.tickets,
    ];
  }
}

export const db = new AppDatabase();

export function useLiveQuery<T>(
  querier: () => Promise<T> | T,
  deps: any[] = [],
  defaultValue?: T
): T | undefined {
  const [data, setData] = useState<T | undefined>(defaultValue);
  const querierRef = useRef(querier);
  querierRef.current = querier;

  useEffect(() => {
    let active = true;
    let runSeq = 0;

    const execute = async () => {
      const mySeq = ++runSeq;
      try {
        const value = await querierRef.current();
        if (active && mySeq === runSeq) {
          setData(value);
        }
      } catch (err) {
        if (active && mySeq === runSeq) {
          console.warn('Query execution warning:', err);
        }
      }
    };

    void execute();

    const listener: ChangeListener = () => {
      void execute();
    };
    changeListeners.add(listener);

    return () => {
      active = false;
      changeListeners.delete(listener);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return data;
}
