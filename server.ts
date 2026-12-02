import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { WebSocket, WebSocketServer } from 'ws';

const execFileAsync = promisify(execFile);

type UserRole = 'rep' | 'manager';

interface GeoPos {
  lat: number;
  lng: number;
  acc?: number;
  t?: number;
}

interface IncomingEntry {
  id: string | number;
  type: 'Visit' | 'Call';
  doctor: string;
  clinic?: string;
  notes?: string;
  prods?: string[];
  photo?: string | null;
  pos?: GeoPos | null;
  follow_up?: boolean;
  time: string;
}

interface StoredEntry {
  id: string;
  rep_id: string;
  rep_name: string;
  type: 'Visit' | 'Call';
  doctor: string;
  clinic: string;
  notes: string;
  prods: string[];
  photo: string | null;
  lat: number | null;
  lng: number | null;
  acc: number | null;
  follow_up: boolean;
  created_at: string;
}

interface RepTargets {
  rep_id: string;
  rep_name: string;
  visits_target: number;
  calls_target: number;
  updated_at: string;
}

interface RepAccount {
  id: string;
  name: string;
  email: string;
  territory: string;
  password_hash: string;
  created_at: string;
}

interface ManagerAccount {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
}

interface WhatsAppGroupStoreConfig {
  group_name: string;
  invite_url: string;
  default_target: 'group' | 'manager';
  webhook_url?: string;
  updated_at: string;
  updated_by?: string;
}

interface SyncStore {
  entries: StoredEntry[];
  targets: Record<string, RepTargets>;
  rep_accounts: RepAccount[];
  manager_accounts: ManagerAccount[];
  manager_account: ManagerAccount | null;
  whatsapp_group: WhatsAppGroupStoreConfig | null;
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  name: string;
  email: string;
  territory?: string;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: TokenPayload;
    }
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'onos-sync.json');

// Ephemeral in-memory fallback signing key if SESSION_SECRET is unset
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function timingSafeCompareText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!payload.sub || (payload.role !== 'rep' && payload.role !== 'manager')) return null;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase().slice(0, 160) : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeWhatsAppGroupUrl(raw: unknown): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  const withProtocol = /^(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com)\//i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'chat.whatsapp.com' && parsed.pathname.length > 1) {
      return parsed.toString();
    }
    if ((host === 'wa.me' || host === 'api.whatsapp.com') && parsed.pathname.length >= 1) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isSafeWebhookUrl(raw: unknown): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeWhatsAppGroup(cfg: WhatsAppGroupStoreConfig | null | undefined) {
  if (!cfg) return null;
  return {
    group_name: cfg.group_name,
    invite_url: cfg.invite_url,
    default_target: cfg.default_target === 'manager' ? ('manager' as const) : ('group' as const),
    has_webhook: Boolean(cfg.webhook_url),
    updated_at: cfg.updated_at,
    updated_by: cfg.updated_by,
  };
}

function readStore(): SyncStore {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return {
        entries: [],
        targets: {},
        rep_accounts: [],
        manager_accounts: [],
        manager_account: null,
        whatsapp_group: null,
      };
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SyncStore>;
    const legacyMgr = parsed.manager_account ?? null;
    const managerAccounts = Array.isArray(parsed.manager_accounts) ? [...parsed.manager_accounts] : [];
    if (legacyMgr && !managerAccounts.some((m) => m.email === legacyMgr.email)) {
      managerAccounts.push(legacyMgr);
    }
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      targets: parsed.targets && typeof parsed.targets === 'object' ? parsed.targets : {},
      rep_accounts: Array.isArray(parsed.rep_accounts) ? parsed.rep_accounts : [],
      manager_accounts: managerAccounts,
      manager_account: legacyMgr,
      whatsapp_group: parsed.whatsapp_group ?? null,
    };
  } catch {
    return {
      entries: [],
      targets: {},
      rep_accounts: [],
      manager_accounts: [],
      manager_account: null,
      whatsapp_group: null,
    };
  }
}

function writeStore(store: SyncStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  req.authUser = payload;
  next();
}

function requireManager(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'manager') {
    res.status(403).json({ error: 'Manager access required' });
    return;
  }
  next();
}

function buildManagerSnapshot(store: SyncStore) {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentWindow = store.entries.filter((entry) => new Date(entry.created_at).getTime() >= cutoff);

  const accountMap = new Map(store.rep_accounts.map((acc) => [acc.id, acc]));
  const repAgg = new Map<
    string,
    {
      rep_id: string;
      rep_name: string;
      email?: string;
      territory?: string;
      total: number;
      all_time: number;
      visits: number;
      calls: number;
      follow_ups: number;
      last_sync_at: string | null;
    }
  >();

  for (const acc of store.rep_accounts) {
    repAgg.set(acc.id, {
      rep_id: acc.id,
      rep_name: acc.name,
      email: acc.email,
      territory: acc.territory,
      total: 0,
      all_time: 0,
      visits: 0,
      calls: 0,
      follow_ups: 0,
      last_sync_at: null,
    });
  }

  for (const entry of store.entries) {
    const acc = accountMap.get(entry.rep_id);
    const current = repAgg.get(entry.rep_id) ?? {
      rep_id: entry.rep_id,
      rep_name: entry.rep_name || acc?.name || entry.rep_id,
      email: acc?.email,
      territory: acc?.territory,
      total: 0,
      all_time: 0,
      visits: 0,
      calls: 0,
      follow_ups: 0,
      last_sync_at: null,
    };
    current.all_time += 1;
    if (!current.last_sync_at || entry.created_at > current.last_sync_at) {
      current.last_sync_at = entry.created_at;
    }
    if (entry.rep_name) current.rep_name = entry.rep_name;
    repAgg.set(entry.rep_id, current);
  }

  for (const entry of recentWindow) {
    const current = repAgg.get(entry.rep_id);
    if (!current) continue;
    current.total += 1;
    if (entry.type === 'Visit') current.visits += 1;
    else current.calls += 1;
    if (entry.follow_up) current.follow_ups += 1;
  }

  const reps = Array.from(repAgg.values()).sort((a, b) => b.total - a.total || b.all_time - a.all_time);
  const targets = Object.values(store.targets).sort((a, b) => a.rep_name.localeCompare(b.rep_name));
  const recent = store.entries.slice(0, 1000).map((entry) => ({
    id: entry.id,
    rep_id: entry.rep_id,
    rep_name: entry.rep_name,
    doctor: entry.doctor,
    clinic: entry.clinic,
    type: entry.type,
    follow_up: entry.follow_up,
    prods: entry.prods,
    notes: entry.notes,
    photo: entry.photo ?? null,
    lat: entry.lat,
    lng: entry.lng,
    acc: entry.acc ?? null,
    created_at: entry.created_at,
  }));

  const directory = store.rep_accounts.map((acc) => ({
    id: acc.id,
    name: acc.name,
    email: acc.email,
    territory: acc.territory,
    created_at: acc.created_at,
  }));

  let fileSizeBytes = 0;
  let lastUpdatedAt = new Date().toISOString();
  try {
    if (fs.existsSync(DATA_FILE)) {
      const stat = fs.statSync(DATA_FILE);
      fileSizeBytes = stat.size;
      lastUpdatedAt = stat.mtime.toISOString();
    }
  } catch {
    // Ignore stat read errors
  }

  const managers = store.manager_accounts.map((mgr) => ({
    id: mgr.id,
    name: mgr.name,
    email: mgr.email,
    created_at: mgr.created_at,
  }));

  return {
    reps,
    targets,
    recent,
    directory,
    managers,
    whatsapp_group: sanitizeWhatsAppGroup(store.whatsapp_group),
    dbMeta: {
      totalEntries: store.entries.length,
      totalReps: store.rep_accounts.length,
      totalTargets: Object.keys(store.targets).length,
      lastUpdatedAt,
      fileSizeBytes,
    },
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const managerClients = new Set<WebSocket>();

  const broadcastManagerDbUpdate = (event: string, summary: string, store?: SyncStore) => {
    if (managerClients.size === 0) return;
    const snapshot = buildManagerSnapshot(store ?? readStore());
    const message = JSON.stringify({
      type: 'db:update',
      event,
      summary,
      timestamp: new Date().toISOString(),
      data: snapshot,
    });
    for (const client of managerClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/auth/status', (_req, res) => {
    const envCode = process.env.MANAGER_ACCESS_CODE?.trim() ?? '';
    const store = readStore();
    res.json({
      managerConfigured: Boolean(envCode || store.manager_accounts.length > 0),
      managerCount: store.manager_accounts.length,
      managerEnvOverride: Boolean(envCode),
      repCount: store.rep_accounts.length,
    });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const user = req.authUser!;
    res.json({
      user: {
        id: user.sub,
        role: user.role,
        name: user.name,
        email: user.email,
        territory: user.territory,
      },
    });
  });

  const handleManagerSignup = (req: express.Request, res: express.Response) => {
    const store = readStore();
    const envCode = process.env.MANAGER_ACCESS_CODE?.trim() ?? '';
    const body = req.body as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
      accessCode?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const accessCode = typeof body.accessCode === 'string' ? body.accessCode : '';

    // Allow open creation of the first manager email/password login;
    // subsequent manager registrations require MANAGER_ACCESS_CODE (when configured) or in-portal creation.
    if (store.manager_accounts.length > 0) {
      if (!envCode) {
        res.status(409).json({
          error: 'A manager account already exists. Ask an active manager to add you from Manager Command Center.',
        });
        return;
      }
      if (!accessCode || !timingSafeCompareText(accessCode, envCode)) {
        res.status(403).json({
          error: 'Valid Manager Access Code is required to register additional manager accounts.',
        });
        return;
      }
    }

    if (!name || !isValidEmail(email) || password.length < 6) {
      res.status(400).json({ error: 'Enter a valid name, email address, and password (at least 6 characters).' });
      return;
    }

    if (store.manager_accounts.some((m) => m.email === email)) {
      res.status(409).json({ error: 'A manager account with this email already exists. Please sign in.' });
      return;
    }

    const managerAccount: ManagerAccount = {
      id: store.manager_accounts.length === 0 ? 'manager-primary' : `manager-${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      password_hash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    store.manager_accounts.push(managerAccount);
    if (!store.manager_account) {
      store.manager_account = managerAccount;
    }
    writeStore(store);
    broadcastManagerDbUpdate('manager:created', `Registered manager account: ${managerAccount.name}`, store);

    const token = signToken({
      sub: managerAccount.id,
      role: 'manager',
      name: managerAccount.name,
      email: managerAccount.email,
    });

    res.status(201).json({
      token,
      user: {
        id: managerAccount.id,
        role: 'manager',
        name: managerAccount.name,
        email: managerAccount.email,
      },
    });
  };

  app.post('/api/auth/manager/claim', handleManagerSignup);
  app.post('/api/auth/manager/register', handleManagerSignup);

  app.post('/api/auth/manager/login', (req, res) => {
    const body = req.body as { email?: unknown; password?: unknown; useAccessCode?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    const email = normalizeEmail(body.email);
    const useAccessCode = Boolean(body.useAccessCode);

    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    const envCode = process.env.MANAGER_ACCESS_CODE?.trim() ?? '';
    if (useAccessCode && envCode) {
      if (!timingSafeCompareText(password, envCode)) {
        res.status(401).json({ error: 'Invalid manager access code.' });
        return;
      }
      const token = signToken({
        sub: 'manager-env',
        role: 'manager',
        name: 'Field Manager',
        email: email || 'manager@mirik.local',
      });
      res.json({
        token,
        user: {
          id: 'manager-env',
          role: 'manager',
          name: 'Field Manager',
          email: email || 'manager@mirik.local',
        },
      });
      return;
    }

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Enter your registered manager email address.' });
      return;
    }

    const store = readStore();
    const mgr = store.manager_accounts.find((acc) => acc.email === email);
    if (!mgr || !verifyPassword(password, mgr.password_hash)) {
      res.status(401).json({ error: 'Invalid manager email or password.' });
      return;
    }

    const token = signToken({
      sub: mgr.id,
      role: 'manager',
      name: mgr.name,
      email: mgr.email,
    });

    res.json({
      token,
      user: {
        id: mgr.id,
        role: 'manager',
        name: mgr.name,
        email: mgr.email,
      },
    });
  });

  app.post('/api/auth/rep/register', (req, res) => {
    const body = req.body as {
      name?: unknown;
      email?: unknown;
      territory?: unknown;
      password?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = normalizeEmail(body.email);
    const territory = typeof body.territory === 'string' ? body.territory.trim().slice(0, 100) : 'Gujranwala';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || !isValidEmail(email) || password.length < 6) {
      res.status(400).json({ error: 'Provide your full name, a valid email, and a password (min 6 characters).' });
      return;
    }

    const store = readStore();
    if (store.rep_accounts.some((acc) => acc.email === email)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const repId = `rep-${crypto.randomBytes(6).toString('hex')}`;
    const account: RepAccount = {
      id: repId,
      name,
      email,
      territory: territory || 'Gujranwala',
      password_hash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    store.rep_accounts.push(account);
    store.targets[repId] = {
      rep_id: repId,
      rep_name: name,
      visits_target: 9,
      calls_target: 2,
      updated_at: new Date().toISOString(),
    };
    writeStore(store);
    broadcastManagerDbUpdate('rep:registered', `Rep registered: ${name} (${account.territory})`, store);

    const token = signToken({
      sub: account.id,
      role: 'rep',
      name: account.name,
      email: account.email,
      territory: account.territory,
    });

    res.status(201).json({
      token,
      user: {
        id: account.id,
        role: 'rep',
        name: account.name,
        email: account.email,
        territory: account.territory,
      },
    });
  });

  app.post('/api/auth/rep/login', (req, res) => {
    const body = req.body as { email?: unknown; password?: unknown };
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({ error: 'Enter your registered email and password.' });
      return;
    }

    const store = readStore();
    const account = store.rep_accounts.find((acc) => acc.email === email);
    if (!account || !verifyPassword(password, account.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signToken({
      sub: account.id,
      role: 'rep',
      name: account.name,
      email: account.email,
      territory: account.territory,
    });

    res.json({
      token,
      user: {
        id: account.id,
        role: 'rep',
        name: account.name,
        email: account.email,
        territory: account.territory,
      },
    });
  });

  // Protected Rep Sync Endpoints (ownership enforced from verified Bearer token)
  app.post('/api/sync', requireAuth, (req, res) => {
    try {
      const authUser = req.authUser!;
      const body = req.body as {
        rep_name?: unknown;
        entries?: unknown;
        targets?: { visits?: unknown; calls?: unknown };
      };

      const repId = authUser.sub;
      const repName =
        typeof body.rep_name === 'string' && body.rep_name.trim()
          ? body.rep_name.trim().slice(0, 120)
          : authUser.name;

      const store = readStore();

      if (body.targets && typeof body.targets === 'object') {
        const visitsTarget = Math.max(0, Number(body.targets.visits) || 0);
        const callsTarget = Math.max(0, Number(body.targets.calls) || 0);
        store.targets[repId] = {
          rep_id: repId,
          rep_name: repName,
          visits_target: visitsTarget,
          calls_target: callsTarget,
          updated_at: new Date().toISOString(),
        };
      }

      if (Array.isArray(body.entries)) {
        const byKey = new Map<string, StoredEntry>();
        for (const existing of store.entries) {
          byKey.set(`${existing.rep_id}:${existing.id}`, existing);
        }

        for (const rawItem of body.entries) {
          if (!rawItem || typeof rawItem !== 'object') continue;
          const item = rawItem as IncomingEntry;
          const id = String(item.id ?? '').trim();
          const doctor = typeof item.doctor === 'string' ? item.doctor.trim() : '';
          if (!id || !doctor) continue;

          const entryType = item.type === 'Call' ? 'Call' : 'Visit';
          const createdAt =
            typeof item.time === 'string' && !Number.isNaN(Date.parse(item.time))
              ? new Date(item.time).toISOString()
              : new Date().toISOString();

          const stored: StoredEntry = {
            id,
            rep_id: repId,
            rep_name: repName,
            type: entryType,
            doctor: doctor.slice(0, 180),
            clinic: typeof item.clinic === 'string' ? item.clinic.trim().slice(0, 200) : '',
            notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 1200) : '',
            prods: Array.isArray(item.prods)
              ? item.prods.filter((p): p is string => typeof p === 'string').slice(0, 20)
              : [],
            photo: typeof item.photo === 'string' && item.photo.startsWith('data:image/') ? item.photo : null,
            lat: item.pos && typeof item.pos.lat === 'number' ? item.pos.lat : null,
            lng: item.pos && typeof item.pos.lng === 'number' ? item.pos.lng : null,
            acc: item.pos && typeof item.pos.acc === 'number' ? item.pos.acc : null,
            follow_up: Boolean(item.follow_up),
            created_at: createdAt,
          };

          byKey.set(`${repId}:${id}`, stored);
        }

        store.entries = Array.from(byKey.values()).sort(
          (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      }

      writeStore(store);
      const syncedCount = Array.isArray(body.entries) ? body.entries.length : 0;
      broadcastManagerDbUpdate(
        'entries:synced',
        `${repName} synced ${syncedCount} record${syncedCount === 1 ? '' : 's'}`,
        store
      );
      res.json({ ok: true, synced_at: new Date().toISOString() });
    } catch (error) {
      console.error('Sync POST error:', error);
      res.status(500).json({ error: 'Failed to persist sync data' });
    }
  });

  app.get('/api/sync', requireAuth, (req, res) => {
    const authUser = req.authUser!;
    const store = readStore();
    const entries = store.entries.filter((entry) => entry.rep_id === authUser.sub);
    const targets = store.targets[authUser.sub] ?? null;
    res.json({
      entries,
      targets,
      whatsapp_group: sanitizeWhatsAppGroup(store.whatsapp_group),
    });
  });

  app.post('/api/whatsapp/dispatch', requireAuth, async (req, res) => {
    const authUser = req.authUser!;
    const body = req.body as { text?: unknown };
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 4000) : '';
    if (!text) {
      res.status(400).json({ error: 'Report text is required.' });
      return;
    }

    const store = readStore();
    const group = store.whatsapp_group;
    if (!group?.webhook_url) {
      res.json({ dispatched: false, reason: 'no_webhook' });
      return;
    }

    const safeWebhook = isSafeWebhookUrl(group.webhook_url);
    if (!safeWebhook) {
      res.json({ dispatched: false, reason: 'invalid_webhook' });
      return;
    }

    try {
      const hookRes = await fetch(safeWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({
          source: 'ONOS BY MIRIK LIFE SCIENCES',
          group_name: group.group_name,
          invite_url: group.invite_url,
          sender: {
            id: authUser.sub,
            name: authUser.name,
            email: authUser.email,
            role: authUser.role,
          },
          text,
          timestamp: new Date().toISOString(),
        }),
      });
      res.json({ dispatched: hookRes.ok, group_name: group.group_name });
    } catch {
      res.json({ dispatched: false, reason: 'webhook_unreachable' });
    }
  });

  // Protected Manager Endpoints
  app.get('/api/manager', requireAuth, requireManager, (_req, res) => {
    const store = readStore();
    res.json(buildManagerSnapshot(store));
  });

  app.post('/api/manager/whatsapp-group', requireAuth, requireManager, (req, res) => {
    const authUser = req.authUser!;
    const body = req.body as {
      group_name?: unknown;
      invite_url?: unknown;
      default_target?: unknown;
      webhook_url?: unknown;
      clear_webhook?: unknown;
    };

    const groupName = typeof body.group_name === 'string' ? body.group_name.trim().slice(0, 120) : '';
    const inviteUrl = normalizeWhatsAppGroupUrl(body.invite_url);
    const defaultTarget = body.default_target === 'manager' ? 'manager' : 'group';

    if (!groupName || !inviteUrl) {
      res.status(400).json({
        error: 'Enter a group name and a valid WhatsApp group invite link (https://chat.whatsapp.com/...).',
      });
      return;
    }

    const store = readStore();
    let webhookUrl = store.whatsapp_group?.webhook_url;
    if (body.clear_webhook === true) {
      webhookUrl = undefined;
    } else if (typeof body.webhook_url === 'string' && body.webhook_url.trim()) {
      const checked = isSafeWebhookUrl(body.webhook_url);
      if (!checked) {
        res.status(400).json({
          error: 'Optional webhook URL must be a valid public HTTPS endpoint.',
        });
        return;
      }
      webhookUrl = checked;
    }

    store.whatsapp_group = {
      group_name: groupName,
      invite_url: inviteUrl,
      default_target: defaultTarget,
      webhook_url: webhookUrl,
      updated_at: new Date().toISOString(),
      updated_by: authUser.name,
    };
    writeStore(store);
    broadcastManagerDbUpdate('whatsapp:updated', `Connected WhatsApp group: ${groupName}`, store);
    res.json({ ok: true, whatsapp_group: sanitizeWhatsAppGroup(store.whatsapp_group) });
  });

  app.delete('/api/manager/whatsapp-group', requireAuth, requireManager, (_req, res) => {
    const store = readStore();
    const prevName = store.whatsapp_group?.group_name;
    store.whatsapp_group = null;
    writeStore(store);
    broadcastManagerDbUpdate(
      'whatsapp:disconnected',
      prevName ? `Disconnected WhatsApp group: ${prevName}` : 'Disconnected WhatsApp group',
      store
    );
    res.json({ ok: true });
  });

  app.get('/api/manager/db/export', requireAuth, requireManager, (_req, res) => {
    const store = readStore();
    const sanitized = {
      exported_at: new Date().toISOString(),
      entries: store.entries,
      targets: Object.values(store.targets),
      rep_accounts: store.rep_accounts.map((acc) => ({
        id: acc.id,
        name: acc.name,
        email: acc.email,
        territory: acc.territory,
        created_at: acc.created_at,
      })),
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="onos-database-export.json"');
    res.send(JSON.stringify(sanitized, null, 2));
  });

  app.post('/api/manager/targets', requireAuth, requireManager, (req, res) => {
    const body = req.body as {
      rep_id?: unknown;
      rep_name?: unknown;
      visits_target?: unknown;
      calls_target?: unknown;
    };
    const repId = typeof body.rep_id === 'string' ? body.rep_id.trim() : '';
    if (!repId) {
      res.status(400).json({ error: 'rep_id is required' });
      return;
    }

    const store = readStore();
    const existing = store.targets[repId];
    const acc = store.rep_accounts.find((r) => r.id === repId);
    const repName =
      typeof body.rep_name === 'string' && body.rep_name.trim()
        ? body.rep_name.trim().slice(0, 120)
        : existing?.rep_name || acc?.name || repId;

    store.targets[repId] = {
      rep_id: repId,
      rep_name: repName,
      visits_target: Math.max(0, Number(body.visits_target) || 0),
      calls_target: Math.max(0, Number(body.calls_target) || 0),
      updated_at: new Date().toISOString(),
    };
    writeStore(store);
    broadcastManagerDbUpdate(
      'target:updated',
      `Updated daily targets for ${repName} (${store.targets[repId].visits_target}/${store.targets[repId].calls_target})`,
      store
    );
    res.json({ ok: true, target: store.targets[repId] });
  });

  app.post('/api/manager/reps', requireAuth, requireManager, (req, res) => {
    const body = req.body as {
      name?: unknown;
      email?: unknown;
      territory?: unknown;
      password?: unknown;
      visits_target?: unknown;
      calls_target?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = normalizeEmail(body.email);
    const territory = typeof body.territory === 'string' ? body.territory.trim().slice(0, 100) : 'Gujranwala';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || !isValidEmail(email) || password.length < 6) {
      res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) are required.' });
      return;
    }

    const store = readStore();
    if (store.rep_accounts.some((acc) => acc.email === email)) {
      res.status(409).json({ error: 'A medical rep with this email already exists.' });
      return;
    }

    const repId = `rep-${crypto.randomBytes(6).toString('hex')}`;
    const account: RepAccount = {
      id: repId,
      name,
      email,
      territory: territory || 'Gujranwala',
      password_hash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    store.rep_accounts.push(account);
    store.targets[repId] = {
      rep_id: repId,
      rep_name: name,
      visits_target: Math.max(0, Number(body.visits_target) || 9),
      calls_target: Math.max(0, Number(body.calls_target) || 2),
      updated_at: new Date().toISOString(),
    };
    writeStore(store);
    broadcastManagerDbUpdate('rep:created', `Added medical rep ${name} (${account.territory})`, store);

    res.status(201).json({
      rep: {
        id: account.id,
        name: account.name,
        email: account.email,
        territory: account.territory,
        created_at: account.created_at,
      },
    });
  });

  app.post('/api/manager/managers', requireAuth, requireManager, (req, res) => {
    const body = req.body as { name?: unknown; email?: unknown; password?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || !isValidEmail(email) || password.length < 6) {
      res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) are required.' });
      return;
    }

    const store = readStore();
    if (store.manager_accounts.some((acc) => acc.email === email)) {
      res.status(409).json({ error: 'A manager with this email already exists.' });
      return;
    }

    const managerAccount: ManagerAccount = {
      id: `manager-${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      password_hash: hashPassword(password),
      created_at: new Date().toISOString(),
    };
    store.manager_accounts.push(managerAccount);
    if (!store.manager_account) {
      store.manager_account = managerAccount;
    }
    writeStore(store);
    broadcastManagerDbUpdate('manager:created', `Added manager ${name}`, store);

    res.status(201).json({
      manager: {
        id: managerAccount.id,
        name: managerAccount.name,
        email: managerAccount.email,
        created_at: managerAccount.created_at,
      },
    });
  });

  app.patch('/api/manager/reps/:repId', requireAuth, requireManager, (req, res) => {
    const repId = req.params.repId?.trim();
    if (!repId) {
      res.status(400).json({ error: 'Rep ID required' });
      return;
    }
    const body = req.body as { name?: unknown; territory?: unknown };
    const store = readStore();
    const account = store.rep_accounts.find((acc) => acc.id === repId);
    if (!account) {
      res.status(404).json({ error: 'Rep account not found' });
      return;
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      account.name = body.name.trim().slice(0, 100);
      if (store.targets[repId]) store.targets[repId].rep_name = account.name;
    }
    if (typeof body.territory === 'string' && body.territory.trim()) {
      account.territory = body.territory.trim().slice(0, 100);
    }
    writeStore(store);
    broadcastManagerDbUpdate('rep:updated', `Updated rep profile: ${account.name} (${account.territory})`, store);
    res.json({
      ok: true,
      rep: {
        id: account.id,
        name: account.name,
        email: account.email,
        territory: account.territory,
        created_at: account.created_at,
      },
    });
  });

  app.delete('/api/manager/reps/:repId', requireAuth, requireManager, (req, res) => {
    const repId = req.params.repId?.trim();
    if (!repId) {
      res.status(400).json({ error: 'Rep ID required' });
      return;
    }
    const store = readStore();
    const targetAcc = store.rep_accounts.find((acc) => acc.id === repId);
    if (!targetAcc) {
      res.status(404).json({ error: 'Rep account not found' });
      return;
    }
    store.rep_accounts = store.rep_accounts.filter((acc) => acc.id !== repId);
    delete store.targets[repId];
    store.entries = store.entries.filter((entry) => entry.rep_id !== repId);
    writeStore(store);
    broadcastManagerDbUpdate('rep:deleted', `Removed rep ${targetAcc.name} and associated records`, store);
    res.json({ ok: true });
  });

  app.patch('/api/manager/entries/:repId/:entryId', requireAuth, requireManager, (req, res) => {
    const repId = req.params.repId?.trim();
    const entryId = req.params.entryId?.trim();
    const store = readStore();
    const entry = store.entries.find((e) => e.rep_id === repId && e.id === entryId);
    if (!entry) {
      res.status(404).json({ error: 'Visit record not found' });
      return;
    }
    const body = req.body as {
      doctor?: unknown;
      clinic?: unknown;
      notes?: unknown;
      type?: unknown;
      follow_up?: unknown;
    };
    if (typeof body.doctor === 'string' && body.doctor.trim()) {
      entry.doctor = body.doctor.trim().slice(0, 180);
    }
    if (typeof body.clinic === 'string') {
      entry.clinic = body.clinic.trim().slice(0, 200);
    }
    if (typeof body.notes === 'string') {
      entry.notes = body.notes.trim().slice(0, 1200);
    }
    if (body.type === 'Visit' || body.type === 'Call') {
      entry.type = body.type;
    }
    if (typeof body.follow_up === 'boolean') {
      entry.follow_up = body.follow_up;
    }
    writeStore(store);
    broadcastManagerDbUpdate('entry:updated', `Updated visit record for ${entry.doctor}`, store);
    res.json({ ok: true, entry });
  });

  app.delete('/api/manager/entries/:repId/:entryId', requireAuth, requireManager, (req, res) => {
    const repId = req.params.repId?.trim();
    const entryId = req.params.entryId?.trim();
    const store = readStore();
    const target = store.entries.find((e) => e.rep_id === repId && e.id === entryId);
    if (!target) {
      res.status(404).json({ error: 'Visit record not found' });
      return;
    }
    store.entries = store.entries.filter((e) => !(e.rep_id === repId && e.id === entryId));
    writeStore(store);
    broadcastManagerDbUpdate('entry:deleted', `Deleted ${target.type.toLowerCase()} record for ${target.doctor}`, store);
    res.json({ ok: true });
  });

  app.get('/api/android-project.zip', async (req, res) => {
    const androidDir = path.resolve(__dirname, 'android-apk');
    if (!fs.existsSync(androidDir)) {
      res.status(404).json({ error: 'Android project source not found' });
      return;
    }

    const fallbackUrl = 'https://ais-pre-44i5le42uwfngnpgjxp3fd-351663459056.asia-east1.run.app';
    let targetUrl = fallbackUrl;
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(envUrl)) {
      targetUrl = envUrl.replace(/\/+$/, '');
    } else {
      const host = req.get('host')?.trim() ?? '';
      const proto = req.get('x-forwarded-proto')?.split(',')[0]?.trim() || req.protocol;
      if ((proto === 'https' || proto === 'http') && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
        targetUrl = `${proto}://${host}`;
      }
    }

    const tmpZip = path.join(os.tmpdir(), `onos-android-${crypto.randomBytes(6).toString('hex')}.zip`);
    const pyScript = [
      'import os, re, sys, zipfile',
      'from xml.sax.saxutils import escape',
      'src_dir, out_zip, app_url = sys.argv[1], sys.argv[2], sys.argv[3]',
      'with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as zf:',
      '  for root, dirs, files in os.walk(src_dir):',
      '    dirs[:] = [d for d in dirs if d not in (".gradle", "build", ".idea")]',
      '    for fn in files:',
      '      full = os.path.join(root, fn)',
      '      rel = os.path.relpath(full, src_dir).replace(os.sep, "/")',
      '      arc = "onos-android-apk/" + rel',
      '      if rel == "app/src/main/res/values/strings.xml":',
      '        with open(full, "r", encoding="utf-8") as f:',
      '          txt = f.read()',
      '        txt = re.sub(r"<string name=\\"app_url\\">.*?</string>", f"<string name=\\"app_url\\">{escape(app_url)}</string>", txt)',
      '        zf.writestr(arc, txt.encode("utf-8"))',
      '      else:',
      '        zf.write(full, arc)',
    ].join('\n');

    try {
      await execFileAsync('python3', ['-c', pyScript, androidDir, tmpZip, targetUrl]);
      res.download(tmpZip, 'onos-android-apk-project.zip', () => {
        fs.unlink(tmpZip, () => {});
      });
    } catch (error) {
      console.error('Android project zip error:', error);
      fs.unlink(tmpZip, () => {});
      res.status(500).json({ error: 'Unable to package Android APK project' });
    }
  });

  const httpServer = http.createServer(app);
  const managerWss = new WebSocketServer({ noServer: true });

  managerWss.on('connection', (socket) => {
    let authenticated = false;

    const authTimeout = setTimeout(() => {
      if (!authenticated && socket.readyState === WebSocket.OPEN) {
        socket.close(4001, 'Authentication timeout');
      }
    }, 8000);

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: unknown; token?: unknown };
        if (msg.type === 'ping') {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
          }
          return;
        }
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const payload = verifyToken(msg.token.trim());
          if (!payload || payload.role !== 'manager') {
            socket.send(JSON.stringify({ type: 'auth:error', error: 'Manager authorization required' }));
            socket.close(4001, 'Unauthorized');
            return;
          }
          authenticated = true;
          clearTimeout(authTimeout);
          managerClients.add(socket);
          const snapshot = buildManagerSnapshot(readStore());
          socket.send(
            JSON.stringify({
              type: 'db:snapshot',
              event: 'connected',
              summary: 'Connected to live manager database',
              timestamp: new Date().toISOString(),
              data: snapshot,
            })
          );
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    socket.on('close', () => {
      clearTimeout(authTimeout);
      managerClients.delete(socket);
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url ?? '/', 'http://localhost');
      if (reqUrl.pathname === '/ws/manager') {
        managerWss.handleUpgrade(req, socket, head, (ws) => {
          managerWss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ONOS BY MIRIK LIFE SCIENCES listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
