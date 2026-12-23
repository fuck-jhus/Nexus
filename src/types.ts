export type Layout = "us" | "es" | "latam" | "de" | "fr";

export type Auth = "password" | "key" | "agent";

export interface Tunnel {
  enabled: boolean;
  host?: string;
  port?: number;
  username?: string;
  auth?: Auth;
  keyId?: string;
  target?: string;
}

export interface Host {
  id: string;
  protocol: "vnc" | "ssh";
  username: string;
  auth: Auth;
  keyId: string;
  jumpId: string;
  tunnel: Tunnel;
  hasSshPassword: boolean;
  name: string;
  host: string;
  port: number;
  group: string;
  note: string;
  layout: Layout;
  inputMode: string;
  favorite: boolean;
  color: string;
  /** System chosen by hand ("" = use the detected one). */
  os?: string;
  /** System seen on the server at the last SSH connection. */
  detectedOs?: string;
  hasPassword: boolean;
}

export interface UpdateState {
  status: "idle" | "checking" | "none" | "available" | "downloading" | "ready" | "error" | "dev" | "unconfigured";
  current: string;
  portable?: boolean;
  version?: string;
  notes?: string;
  date?: string;
  url?: string;
  percent?: number;
  speed?: number;
  done?: number;
  total?: number;
  error?: string;
  checkedAt?: number;
}

export interface Settings {
  theme: string;
  accent: string;
  scale: "fit" | "original";
  smoothing: boolean;
  background: string;
  padding: number;
  cursor: "remote" | "dot";
  quality: number;
  compression: number;
  pasteDelay: number;
  confirmMultiline: boolean;
  sidebar: boolean;
  termFont: string;
  termSize: number;
  termLineHeight: number;
  termScheme: string;
  termCursor: "block" | "bar" | "underline";
  termBlink: boolean;
  termScrollback: number;
  copyOnSelect: boolean;
  termHighlight: boolean;
  autoUpdate: boolean;
  ctrlVPaste: boolean;
  termMonitor: boolean;
  termPasteGuard: boolean;
  autoReconnect: boolean;
  agent: "openssh" | "pageant";
  motion: boolean;
}

export interface SshKey {
  id: string;
  name: string;
  type: string;
  fingerprint: string;
  publicKey: string;
  hasPassphrase: boolean;
  savedPassphrase: boolean;
  created: string;
}

export interface KnownHost {
  host: string;
  fingerprint: string;
  type: string;
  added?: string;
}

export interface PromptRequest {
  pid: string;
  kind: "password" | "passphrase" | "hostkey";
  host?: string;
  username?: string;
  message?: string;
  name?: string;
  fingerprint?: string;
  type?: string;
  previous?: string | null;
}

export interface SftpEntry {
  name: string;
  dir: boolean;
  link: boolean;
  size: number;
  mtime: number;
  atime?: number;
  mode: string;
  owner?: string;
  group?: string;
}

export interface ProbeResult {
  ok: boolean;
  stage: string;
  message: string;
  version?: string | null;
  needsPassword?: boolean;
  security?: { type: number; name: string; supported: boolean }[];
  ms: number;
}

export type Stage = "network" | "vnc" | "auth" | "ready";

export interface Tab {
  key: string;
  kind: "vnc" | "ssh" | "sftp";
  hostId: string;
  sessionId: string;
  url: string;
  password: string;
  status: "connecting" | "password" | "connected" | "failed" | "closed" | "reconnecting";
  reached: Stage[];
  /** Automatic reconnection in progress (VNC tabs). */
  reconnect?: { n: number; since: number; at: number };
  /** Last picture of the VNC screen, shown dimmed while reconnecting. */
  snapshot?: string;
  error?: string;
  probe?: ProbeResult;
  width?: number;
  height?: number;
  attempt: number;
  panes?: string[];
  split?: "row" | "col";
}

export interface Snippet {
  id: string;
  name: string;
  command: string;
  run: boolean;
  group: string;
}

export interface Rule {
  id: string;
  name: string;
  hostId: string;
  type: "local" | "remote" | "dynamic";
  bindHost: string;
  bindPort: number;
  destHost: string;
  destPort: number;
  auto: boolean;
}

export interface RuleStatus {
  id: string;
  state: "starting" | "running" | "error" | "stopped";
  error?: string;
  connections: number;
}

export interface LockInfo {
  enabled: boolean;
  minutes: number;
  locked: boolean;
}

export interface HistoryEvent {
  id: string;
  at: number;
  hostId?: string;
  name: string;
  kind: string;
  result: "ok" | "fail" | "hostkey-accepted" | "hostkey-rejected";
  detail: string;
  address?: string;
}

export interface AuditFix {
  label: string;
  command: string;
  script: string;
  confirm?: string;
  note?: string;
}

export interface AuditCheck {
  id: string;
  status: "ok" | "warn" | "bad" | "info";
  title: string;
  detail: string;
  fix?: AuditFix;
  action?: "keychain";
}

export interface AuditResult {
  os: string;
  root: boolean;
  checks: AuditCheck[];
  score: number;
  partial: boolean;
  fixAll?: AuditFix;
}

export interface LocalEntry {
  name: string;
  path: string;
  dir: boolean;
  size: number;
  mtime: number;
  atime?: number;
  birth?: number;
}

export interface SessionEvent {
  id: string;
  stage: string;
  code?: string;
  message?: string;
  bytes?: number;
}

declare global {
  interface Window {
    nexo: {
      bootstrap(): Promise<{ hosts: Host[]; settings: Settings; loadError: string; vault: boolean; version: string; lock: LockInfo; locked?: boolean }>;
      saveHost(h: Partial<Host> & { password?: string | null; sshPassword?: string | null }): Promise<{ host: Host; hosts: Host[] }>;
      removeHost(id: string): Promise<Host[]>;
      saveSettings(s: Partial<Settings>): Promise<Settings>;
      openSession(v: { id: string; password?: string }): Promise<{ id: string; url: string; password: string }>;
      closeSession(id: string): Promise<void>;
      probe(v: { host: string; port: number }): Promise<ProbeResult>;
      readClipboard(): Promise<string>;
      writeClipboard(text: string): Promise<void>;
      fullscreen(): Promise<boolean>;
      windowChrome(c: { color: string; symbol: string }): Promise<void>;
      onSessionEvent(cb: (e: SessionEvent) => void): () => void;
      answerPrompt(v: { pid: string; value: unknown }): Promise<void>;
      onPrompt(cb: (p: PromptRequest) => void): () => void;
      onPromptCancel(cb: (p: { pid: string }) => void): () => void;
      keys(): Promise<{ keys: SshKey[]; known: KnownHost[] }>;
      importKey(v: { name?: string; privateKey: string; passphrase?: string; savePassphrase?: boolean }): Promise<SshKey[]>;
      importKeyFile(): Promise<{ name: string; privateKey: string } | null>;
      generateKey(v: { name: string; type: string; bits?: number; passphrase?: string; savePassphrase?: boolean }): Promise<SshKey[]>;
      renameKey(v: { id: string; name: string }): Promise<SshKey[]>;
      removeKey(id: string): Promise<SshKey[]>;
      forgetHost(host: string): Promise<KnownHost[]>;
      installKey(v: { keyId: string; hostId: string; useIt: boolean }): Promise<{ already: boolean; verified: boolean; verifyError: string; hosts: Host[] }>;
      sshOpen(v: { id: string; cols: number; rows: number; quick?: boolean }): Promise<{ id: string }>;
      sshWrite(v: { id: string; data: string }): Promise<void>;
      sshType(v: { id: string; data: string }): void;
      sshResize(v: { id: string; cols: number; rows: number }): Promise<void>;
      sshClose(id: string): Promise<void>;
      onSshData(cb: (v: { id: string; data: string }) => void): () => void;
      onSshStatus(cb: (v: { id: string; stage: string; message?: string; retry?: boolean; lost?: boolean }) => void): () => void;
      sftpOpen(hostId: string): Promise<{ id: string; home: string }>;
      sftpAttach(shellId: string): Promise<{ id: string; home: string }>;
      sftpList(v: { id: string; path: string }): Promise<SftpEntry[]>;
      sftpDetails(v: { id: string; path: string }): Promise<{ birth: number; change: number; kind: string }>;
      sftpMkdir(v: { id: string; path: string }): Promise<void>;
      sftpRename(v: { id: string; from: string; to: string }): Promise<void>;
      sftpRemove(v: { id: string; path: string; dir: boolean }): Promise<void>;
      sftpDownload(v: { id: string; path: string }): Promise<{ tid: string; name: string } | null>;
      sftpUpload(v: { id: string; dir: string; files?: string[] }): Promise<{ name: string }[]>;
      sftpClose(id: string): Promise<void>;
      sftpDownloadTo(v: { id: string; path: string; dir: string }): Promise<{ name: string }>;
      sshStats(id: string): Promise<unknown>;
      cleanupScan(id: string): Promise<unknown>;
      cleanup(a: { id: string; items: string[] }): Promise<unknown>;
      localHome(): Promise<{ home: string; sep: string; roots: string[] }>;
      localList(dir: string): Promise<LocalEntry[]>;
      localMkdir(path: string): Promise<void>;
      localReveal(path: string): Promise<void>;
      library(): Promise<{ snippets: Snippet[]; rules: Rule[]; status: RuleStatus[] }>;
      saveSnippet(s: Partial<Snippet>): Promise<Snippet>;
      removeSnippet(id: string): Promise<Snippet[]>;
      saveRule(r: Partial<Rule>): Promise<Rule>;
      removeRule(id: string): Promise<Rule[]>;
      startRule(id: string): Promise<void>;
      stopRule(id: string): Promise<void>;
      onHostOs(cb: (e: { id: string; os: string }) => void): () => void;
      onRuleStatus(cb: (s: RuleStatus) => void): () => void;
      lockInfo(): Promise<LockInfo>;
      unlock(pin: string): Promise<LockInfo>;
      lockNow(): Promise<LockInfo>;
      setPin(v: { pin: string; current?: string }): Promise<LockInfo>;
      disableLock(current: string): Promise<LockInfo>;
      setLockMinutes(m: number): Promise<LockInfo>;
      onLocked(cb: (l: LockInfo) => void): () => void;
      history(): Promise<HistoryEvent[]>;
      clearHistory(): Promise<void>;
      onHistory(cb: (e: HistoryEvent) => void): () => void;
      exportBackup(password: string): Promise<{ file: string; hosts: number; keys: number; snippets: number; rules: number } | null>;
      pickBackup(): Promise<{ token: string; name: string } | null>;
      restoreBackup(v: { token: string; password: string }): Promise<{ hosts: number; keys: number; snippets: number; rules: number }>;
      runAudit(hostId: string): Promise<AuditResult>;
      onSftpProgress(cb: (v: { id: string; tid: string; kind: string; name: string; done?: number; total?: number; finished?: boolean; error?: string }) => void): () => void;
      onSftpClosed(cb: (v: { id: string }) => void): () => void;
      updateState(): Promise<UpdateState>;
      updateCheck(): Promise<UpdateState>;
      updateDownload(): Promise<UpdateState>;
      updateInstall(): Promise<void>;
      updatePage(): Promise<void>;
      onUpdate(cb: (v: UpdateState) => void): () => void;
      pathForFile(file: File): string;
    };
  }
}

/** A toast. A plain string is shown as an info or error message. */
export type Notice = string | { kind: "ok" | "upload" | "download" | "delete" | "error" | "info"; title: string; detail?: string };
