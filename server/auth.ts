import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { store } from './store.ts';
import type { AdminRole } from '../shared/control.ts';
import { AdminAuthLease, type AdminVerification, type VerifiedAdmin } from './admin-auth-lease';
export type { VerifiedAdmin } from './admin-auth-lease';

let localSecret:string|undefined;

function getSigningSecret(): string {
  const configured=process.env.VISITOR_SESSION_SECRET?.trim();if(configured)return configured;
  if(localSecret)return localSecret;
  const dir=path.resolve(process.env.DATA_DIR||path.join(process.cwd(),'data'));fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const file=path.join(dir,'visitor-session.key');
  try{fs.writeFileSync(file,crypto.randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  const key=fs.readFileSync(file,'utf8').trim();if(!/^[a-f0-9]{64}$/.test(key))throw new Error('Invalid local visitor signing key');
  return localSecret=key;
}

const COOKIE_NAME = 'vm_visitor';

export function signVisitorToken(visitorId: string): string {
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(visitorId)
    .digest('base64url');
  return `${visitorId}.${sig}`;
}

export function verifyVisitorToken(rawToken: string | undefined | null): string | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [visitorId, providedSig] = parts;
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(visitorId) || !providedSig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(visitorId)
    .digest('base64url');
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return visitorId;
}

export function setVisitorCookie(res: Response, visitorId: string): void {
  const token = signVisitorToken(visitorId);
  const maxAge = 60 * 60 * 24 * 365; // 1 year persistent identity without login
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${process.env.NODE_ENV==='production'||res.req.secure?'; Secure':''}`
  );
}

export function extractVisitorIdFromRequest(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';');
    for (const c of cookies) {
      const idx = c.indexOf('=');
      if (idx === -1) continue;
      const key = c.slice(0, idx).trim();
      if (key === COOKIE_NAME) {
        try{const id=verifyVisitorToken(decodeURIComponent(c.slice(idx+1).trim()));if(id)return id;}catch{/* malformed cookie */}
      }
    }
  }
  return null;
}

// Short-lived WebSocket ticket store (prevents passing long-lived tokens in URLs)
const wsTickets = new Map<string, { visitorId: string; expiresAt: number }>();

export function issueWsTicket(visitorId: string): string {
  const ticket = crypto.randomBytes(24).toString('base64url');
  wsTickets.set(ticket, { visitorId, expiresAt: Date.now() + 60 * 1000 });
  // Prune expired tickets
  if (wsTickets.size > 500) {
    const now = Date.now();
    for (const [k, v] of wsTickets.entries()) {
      if (v.expiresAt < now) wsTickets.delete(k);
    }
  }
  return ticket;
}

export function consumeWsTicket(ticket: string | null | undefined): string | null {
  if (!ticket) return null;
  const entry = wsTickets.get(ticket);
  if (!entry) return null;
  wsTickets.delete(ticket);
  if (entry.expiresAt < Date.now()) return null;
  return entry.visitorId;
}

// CSRF guard for cookie-authenticated mutations
export function verifySameOriginOrHeader(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'VibeMatch') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Cross-site request blocked.' });
}

// Firebase Auth ID token verification (works on Starter Tier without IAM Admin SDK)
let cachedFirebaseApiKey: string | null = null;

function getFirebaseApiKey(): string | null {
  if (cachedFirebaseApiKey) return cachedFirebaseApiKey;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
      if (parsed.apiKey) {
        cachedFirebaseApiKey = parsed.apiKey;
        return cachedFirebaseApiKey;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

// The first legacy configured email is the protected owner. Other configured
// addresses remain admins for compatibility and can only be edited in .env.
export function configuredAdminEmails():string[]{
  const envVal=process.env.ADMIN_ALLOWED_EMAILS || 'almamunsarderjamil@gmail.com';
  return [...new Set(envVal.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean))];
}
export function getAdminRole(email:string):AdminRole|null{
  const normalized=email.trim().toLowerCase(),configured=configuredAdminEmails();
  if(configured[0]===normalized)return 'owner';
  if(configured.includes(normalized)||store.hasManagedAdmin(normalized))return 'admin';
  return null;
}

const adminLease=new AdminAuthLease();
const lastAuthWarning=new Map<string,number>();
function warnAuthFailure(code:string){
  const now=Date.now();
  if(now-(lastAuthWarning.get(code)??0)>30_000){lastAuthWarning.set(code,now);console.warn('[admin-auth]',code);}
}

export async function verifyAdminRequest(req: Request): Promise<AdminVerification> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return {status:'denied'};
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length < 40 || idToken.length > 16000) return {status:'denied'};
  // Private contents and all mutations receive a shorter verification lease.
  const sensitive=!['GET','HEAD'].includes(req.method)||/\/(?:photo|profile|support|review|live-review-audit)(?:\/|$)/.test(req.path);
  return adminLease.verify(idToken,sensitive,lookupAdminToken,email=>getAdminRole(email)!==null);
}

async function lookupAdminToken(idToken:string):Promise<AdminVerification>{
  const apiKey=getFirebaseApiKey();
  if(!apiKey)return {status:'unavailable',retryAfter:30,diagnosticCode:'FIREBASE_CONFIG_MISSING'};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!resp.ok) {
      // Provider/network/configuration failures are not proof of an invalid account.
      if(resp.status===401)return {status:'denied'};
      const detail=await resp.json().catch(()=>({})) as {error?:{message?:string}};
      const message=detail.error?.message??'';
      if(resp.status===400&&/^(INVALID_ID_TOKEN|TOKEN_EXPIRED|USER_DISABLED|USER_NOT_FOUND)(?:$|\s|:)/.test(message))return {status:'denied'};
      const header=resp.headers.get('Retry-After');
      const requested=header===null?NaN:Number(header);
      const date=header?Date.parse(header):NaN;
      const delay=Number.isFinite(requested)?requested:Number.isFinite(date)?Math.ceil((date-Date.now())/1000):30;
      const diagnosticCode=resp.status===429||/TOO_MANY_ATTEMPTS|QUOTA|RESOURCE_EXHAUSTED/i.test(message)?'FIREBASE_LOOKUP_RATE_LIMIT':resp.status>=500?'FIREBASE_LOOKUP_UPSTREAM':resp.status===403?'FIREBASE_LOOKUP_FORBIDDEN':'FIREBASE_LOOKUP_HTTP_'+resp.status;
      return {status:'unavailable',retryAfter:Math.max(15,Math.ceil(delay)),diagnosticCode};
    }
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean; disabled?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user.email || !user.emailVerified || user.disabled) return {status:'denied'};
    if (!getAdminRole(user.email)) return {status:'denied'};
    return {status:'verified',admin:{uid:user.localId,email:user.email}};
  } catch (error) {
    return {status:'unavailable',retryAfter:30,diagnosticCode:controller.signal.aborted?'FIREBASE_LOOKUP_TIMEOUT':error instanceof SyntaxError?'FIREBASE_LOOKUP_INVALID_RESPONSE':'FIREBASE_LOOKUP_NETWORK'};
  } finally { clearTimeout(timer); }
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const result = await verifyAdminRequest(req);
  res.setHeader('Cache-Control','private, no-store');
  if (result.status==='unavailable') {
    warnAuthFailure(result.diagnosticCode);
    res.setHeader('Retry-After',String(result.retryAfter));
    res.status(503).json({error:'Administrator verification is temporarily unavailable. Please retry shortly.',code:'ADMIN_AUTH_UNAVAILABLE',diagnosticCode:result.diagnosticCode,retryAfter:result.retryAfter});
    return;
  }
  if (result.status==='denied') {
    res.status(401).json({error:'Verified administrator sign-in required.',code:'ADMIN_AUTH_DENIED'});
    return;
  }
  (req as Request & { adminUser?: VerifiedAdmin }).adminUser = result.admin;
  next();
}


// Re-evaluate the role server-side after verified identity resolution. Cached
// identity leases never confer a role after the allow-list has changed.
export function requireOwner(req:Request,res:Response,next:NextFunction):void{
  const admin=(req as Request&{adminUser?:VerifiedAdmin}).adminUser;
  if(!admin||getAdminRole(admin.email)!=='owner'){
    res.status(403).json({error:'Only the protected owner can manage administrator access.',code:'OWNER_REQUIRED'});return;
  }
  next();
}
