import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Download, Laptop, FolderOpen, Copy, ClipboardCopy, CheckSquare, FolderPlus, Home as HomeIcon, Info, Pencil, RefreshCw, Trash2, Upload, Loader2, RotateCw, Check, CloudUpload, SquareTerminal, X } from "lucide-react";
import { Presence, SkeletonRows } from "./Motion";
import type { Host, SftpEntry, Tab, Notice } from "../types";
import { LocalFiles, LOCAL_DRAG, REMOTE_DRAG, dragGhost } from "./LocalFiles";
import { ContextMenu, PathBar, leftZone, rate, useDragFlag, useMarquee, useSelection, type MenuItem } from "./FileList";
import { FileDetails, FileIcon, FileType, fileTip, type DetailsTarget } from "./FileDetails";
import { shortDate } from "../lib/fileTypes";

interface Props {
  tab: Tab;
  host: Host;
  active: boolean;
  onChange(key: string, patch: Partial<Tab>): void;
  onNotice(n: Notice): void;
  ask(text: string, action: string): Promise<boolean>;
  askText(title: string, value: string, action: string): Promise<string | null>;
  onRetry(): void;
  /** Side panel next to a terminal: rides on that terminal's connection, one column, no PC pane. */
  compact?: { shellId: string; onClose(): void };
}

interface Transfer {
  tid: string;
  name: string;
  kind: string;
  done: number;
  total: number;
  finished?: boolean;
  error?: string;
  /** For speed and time left: when the last sample was taken, bytes then, smoothed bytes/s. */
  at?: number;
  lastDone?: number;
  speed?: number;
}

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
const join = (dir: string, name: string) => (dir.endsWith("/") ? dir : dir + "/") + name;
const parent = (dir: string) => (dir === "/" ? "/" : dir.replace(/\/[^/]+\/?$/, "") || "/");

function size(n: number) {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do {
    n /= 1024;
    i++;
  } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
}

export function Sftp({ tab, host, active, onChange: onTabChange, onNotice, ask, askText, onRetry, compact }: Props) {
  // The side panel keeps its own status so it never touches the terminal tab's.
  const [own, setOwn] = useState<Partial<Tab>>({});
  const onChange = (key: string, patch: Partial<Tab>) => (compact ? setOwn((o) => ({ ...o, ...patch })) : onTabChange(key, patch));
  const status = compact ? own : tab;
  const [attempt, setAttempt] = useState(0);
  const [sid, setSid] = useState("");
  const [home, setHome] = useState("/");
  const [dir, setDir] = useState("");
  const [entries, setEntries] = useState<SftpEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const batch = useRef({ active: new Set<string>(), up: [] as string[], down: [] as string[], timer: 0 });
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [details, setDetails] = useState<DetailsTarget | null>(null);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [drag, armDrag, clearDrag] = useDragFlag();
  const [showLocal, setShowLocal] = useState(() => {
    if (compact) return false;
    try {
      return localStorage.getItem("nexo.sftpLocal") !== "0";
    } catch {
      return true;
    }
  });
  const [localDir, setLocalDir] = useState("");
  const [localTick, setLocalTick] = useState(0);
  const dirRef = useRef(dir);
  dirRef.current = dir;

  useEffect(() => {
    let id = "";
    let gone = false;
    setError("");
    onChange(tab.key, { status: "connecting" });
    (compact ? window.nexo.sftpAttach(compact.shellId) : window.nexo.sftpOpen(host.id))
      .then((r) => {
        if (gone) return void window.nexo.sftpClose(r.id);
        id = r.id;
        setSid(r.id);
        setHome(r.home);
        setDir(r.home);
        onChange(tab.key, { status: "connected", sessionId: r.id });
      })
      .catch((e) => {
        setError(clean(e));
        onChange(tab.key, { status: "failed", error: clean(e) });
      });
    const offP = window.nexo.onSftpProgress((p) => {
      if (p.id !== id) return;
      setTransfers((list) => {
        const i = list.findIndex((t) => t.tid === p.tid);
        const prev = list[i];
        const now = performance.now();
        const next: Transfer = { ...(prev || { done: 0, total: 0, at: now, lastDone: 0, speed: 0 }), ...p } as Transfer;
        if (prev && !p.finished && typeof p.done === "number") {
          const dt = (now - (prev.at ?? now)) / 1000;
          if (dt >= 0.3) {
            const sample = (p.done - (prev.lastDone ?? 0)) / dt;
            next.speed = prev.speed ? prev.speed * 0.65 + sample * 0.35 : sample;
            next.at = now;
            next.lastDone = p.done;
          }
        }
        const out = i < 0 ? [...list, next] : list.map((t, j) => (j === i ? next : t));
        return out;
      });
      if (!p.finished) batch.current.active.add(p.tid);
      else {
        batch.current.active.delete(p.tid);
        if (!p.error) batch.current[p.kind === "upload" ? "up" : "down"].push(p.name);
        clearTimeout(batch.current.timer);
        batch.current.timer = window.setTimeout(() => {
          const b = batch.current;
          if (b.active.size) return;
          const say = (list: string[], kind: "upload" | "download", verb: string, where: string) => {
            if (!list.length) return;
            onNotice({ kind, title: list.length === 1 ? `${verb} «${list[0]}»` : `${verb}s ${list.length} archivos`, detail: where });
          };
          say(b.up, "upload", "Subido", `al servidor · ${dirRef.current}`);
          say(b.down, "download", "Bajado", "a este PC");
          b.up = [];
          b.down = [];
        }, 350);
        if (p.error) onNotice({ kind: "error", title: `No se pudo pasar «${p.name}»`, detail: p.error });
        else if (p.kind === "upload") {
          reloadSoon(id);
          // Newly arrived files glow for a moment once the list reloads.
          setFresh((f) => new Set(f).add(p.name));
          setTimeout(() => setFresh((f) => ((f = new Set(f)), f.delete(p.name), f)), 2600);
        }
        else setLocalTick((n) => n + 1);
        setTimeout(() => setTransfers((l) => l.filter((t) => t.tid !== p.tid)), 2500);
      }
    });
    const offC = window.nexo.onSftpClosed((v) => v.id === id && onChange(tab.key, { status: "closed", error: "Se cerró la conexión SFTP." }));
    return () => {
      gone = true;
      offP();
      offC();
      if (id) void window.nexo.sftpClose(id);
    };
  }, [tab.attempt, attempt, compact?.shellId]);

  // Only the newest listing counts: a slow answer for a folder already left must not replace the current one.
  const listing = useRef(0);
  const refresh = useCallback(async (id: string, path: string) => {
    if (!id || !path) return;
    const me = ++listing.current;
    setLoading(true);
    try {
      const list = await window.nexo.sftpList({ id, path });
      if (me !== listing.current) return;
      setEntries(list);
      setError("");
    } catch (e) {
      if (me === listing.current) setError(clean(e));
    } finally {
      if (me === listing.current) setLoading(false);
    }
  }, []);
  // Uploading a folder finishes many files in a row: reload the list once they settle, not once per file.
  const reloadTimer = useRef(0);
  const reloadSoon = useCallback((id: string) => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => void refresh(id, dirRef.current), 250);
  }, [refresh]);

  useEffect(() => {
    void refresh(sid, dir);
  }, [sid, dir, refresh]);

  const names = entries.map((e) => e.name);
  const pick = useSelection(names);
  const band = useMarquee((keys, add) => pick.setSel((s) => new Set(add ? [...s, ...keys] : keys)));
  const chosen = entries.filter((e) => pick.sel.has(e.name));

  async function removeChosen(list = chosen) {
    if (!list.length) return;
    const chosen = list;
    const what = chosen.length === 1 ? `«${chosen[0].name}»${chosen[0].dir ? " y todo su contenido" : ""}` : `${chosen.length} elementos`;
    if (!(await ask(`¿Eliminar ${what}? No se puede deshacer.`, "Eliminar"))) return;
    const ok = await act(async () => {
      for (const e of chosen) await window.nexo.sftpRemove({ id: sid, path: join(dir, e.name), dir: e.dir && !e.link });
    });
    if (ok) onNotice({ kind: "delete", title: chosen.length === 1 ? `Eliminado «${chosen[0].name}»` : `Eliminados ${chosen.length} elementos`, detail: `del servidor · ${dir}` });
  }

  function download(paths: string[]) {
    for (const p of paths) {
      const job = showLocal && localDir ? window.nexo.sftpDownloadTo({ id: sid, path: p, dir: localDir }) : window.nexo.sftpDownload({ id: sid, path: p });
      job.catch((x) => onNotice(clean(x)));
    }
  }

  async function upload(files?: string[]) {
    try {
      await window.nexo.sftpUpload({ id: sid, dir, files });
    } catch (e) {
      onNotice(clean(e));
    }
  }

  async function renameEntry(e: SftpEntry) {
    const name = await askText("Renombrar", e.name, "Renombrar");
    if (name && name !== e.name && (await act(() => window.nexo.sftpRename({ id: sid, from: join(dir, e.name), to: join(dir, name) }))))
      onNotice({ kind: "ok", title: `Renombrado a «${name}»` });
  }

  async function newFolder() {
    const name = await askText("Nueva carpeta", "", "Crear");
    if (name && (await act(() => window.nexo.sftpMkdir({ id: sid, path: join(dir, name) })))) onNotice({ kind: "ok", title: `Carpeta «${name}» creada` });
  }

  function copyText(text: string, what: string) {
    void window.nexo.writeClipboard(text);
    onNotice(`${what} copiada`);
  }

  function rowMenu(e: SftpEntry, list: SftpEntry[]): MenuItem[] {
    const p = join(dir, e.name);
    const many = list.length > 1;
    const here = showLocal && localDir;
    return [
      ...(many
        ? []
        : e.dir
          ? [{ label: "Abrir", icon: <FolderOpen size={14} />, hint: "Enter", onClick: () => setDir(p) }]
          : [{ label: "Descargar…", icon: <Download size={14} />, onClick: () => void window.nexo.sftpDownload({ id: sid, path: p }).catch((x) => onNotice(clean(x))) }]),
      {
        label: many ? `Bajar ${list.length} elementos a este PC` : "Bajar a este PC",
        icon: <Laptop size={14} />,
        disabled: !here,
        onClick: () => download(list.map((x) => join(dir, x.name))),
      },
      {},
      { label: "Renombrar", icon: <Pencil size={14} />, hint: "F2", disabled: many, onClick: () => void renameEntry(e) },
      { label: "Copiar ruta", icon: <ClipboardCopy size={14} />, onClick: () => copyText(list.map((x) => join(dir, x.name)).join("\n"), many ? "Rutas" : "Ruta") },
      { label: "Copiar nombre", icon: <Copy size={14} />, disabled: many, onClick: () => copyText(e.name, "Nombre") },
      ...(compact
        ? [
            ...(e.dir && !many ? [{ label: "Ir a esta carpeta en la terminal", icon: <SquareTerminal size={14} />, onClick: () => cdHere(p) }] : []),
            { label: "Escribir la ruta en la terminal", icon: <ClipboardCopy size={14} />, onClick: () => pastePath(list.map((x) => join(dir, x.name))) },
          ]
        : []),
      { label: "Propiedades", icon: <Info size={14} />, hint: "Alt+Enter", disabled: many, onClick: () => showDetails(e) },
      {},
      { label: many ? `Eliminar ${list.length} elementos` : "Eliminar", icon: <Trash2 size={14} />, hint: "Supr", danger: true, onClick: () => void removeChosen(list) },
    ];
  }

  function showDetails(e: SftpEntry) {
    const p = join(dir, e.name);
    setDetails({ name: e.name, where: dir, dir: e.dir, link: e.link, size: e.size, mtime: e.mtime, atime: e.atime, mode: e.mode, owner: e.owner, group: e.group, remote: { id: sid, path: p } });
  }

  function folderMenu(): MenuItem[] {
    return [
      { label: "Nueva carpeta", icon: <FolderPlus size={14} />, onClick: () => void newFolder() },
      { label: "Subir archivos aquí…", icon: <Upload size={14} />, onClick: () => void upload() },
      { label: "Actualizar", icon: <RefreshCw size={14} />, onClick: () => void refresh(sid, dir) },
      {},
      { label: "Seleccionar todo", icon: <CheckSquare size={14} />, hint: "Ctrl+A", disabled: !entries.length, onClick: () => pick.all() },
      { label: "Copiar ruta de la carpeta", icon: <ClipboardCopy size={14} />, onClick: () => copyText(dir, "Ruta") },
    ];
  }

  async function act(fn: () => Promise<unknown>) {
    try {
      await fn();
      await refresh(sid, dir);
      return true;
    } catch (e) {
      onNotice({ kind: "error", title: "No se pudo completar", detail: clean(e) });
      return false;
    }
  }


  const cdHere = (p: string) => compact && window.nexo.sshType({ id: compact.shellId, data: `cd '${p.replace(/'/g, "'\\''")}'\r` });
  const pastePath = (paths: string[]) => compact && window.nexo.sshType({ id: compact.shellId, data: paths.map((p) => `'${p.replace(/'/g, "'\\''")}' `).join("") });

  if (compact && (status.status === "failed" || status.status === "closed"))
    return (
      <div className="sftp compact" style={{ display: "flex" }}>
        <div className="side-files-fail">
          <p className="error">{status.error || error}</p>
          <button className="primary small" onClick={() => setAttempt((n) => n + 1)}>
            <RotateCw size={13} /> Reintentar
          </button>
        </div>
      </div>
    );

  if (status.status === "failed" || status.status === "closed")
    return (
      <div className="sftp" style={{ display: "flex" }}>
        <div className="overlay">
          <div className="connect-card">
            <h2 style={{ textAlign: "center" }}>SFTP · {host.name}</h2>
            <p className="error">{error || status.error}</p>
            <div className="actions">
              <button className="primary" onClick={onRetry}>
                <RotateCw size={14} /> Reintentar
              </button>
            </div>
          </div>
        </div>
      </div>
    );

  return (
    <div className={`sftp ${compact ? "compact" : ""}`} style={{ display: "flex" }}>
      <div className="sftp-panes">
      {showLocal && (
        <LocalFiles
          size={size}
          refreshKey={localTick}
          remoteDir={dir}
          onUpload={(paths) => void upload(paths)}
          onDownloadHere={(paths, to) => paths.forEach((p) => window.nexo.sftpDownloadTo({ id: sid, path: p, dir: to }).catch((x) => onNotice(clean(x))))}
          onDir={setLocalDir}
          askText={askText}
          onNotice={onNotice}
        />
      )}
    <div
      className={`sftp-pane remote ${drag ? "drag" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(REMOTE_DRAG)) return;
        e.preventDefault();
        armDrag();
      }}
      onDragLeave={(e) => leftZone(e) && clearDrag()}
      onDrop={(e) => {
        e.preventDefault();
        clearDrag();
        const own = e.dataTransfer.getData(LOCAL_DRAG);
        const files = own ? (JSON.parse(own) as string[]) : [...e.dataTransfer.files].map((f) => window.nexo.pathForFile(f)).filter(Boolean);
        if (files.length) void upload(files);
      }}
    >
      {compact ? (
        <div className="sftp-bar compact">
          <div className="side-files-tools">
            <span className="side-files-title">Archivos</span>
            <button className="icon" title="Subir un nivel" onClick={() => setDir(parent(dir))} disabled={dir === "/"}>
              <ArrowUp size={14} />
            </button>
            <button className="icon" title="Carpeta personal" onClick={() => setDir(home)}>
              <HomeIcon size={14} />
            </button>
            <button className="icon" title="Actualizar" onClick={() => refresh(sid, dir)}>
              {loading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
            </button>
            <button className="icon" title="Nueva carpeta" onClick={() => void newFolder()}>
              <FolderPlus size={14} />
            </button>
            <button className="icon" title="Subir archivos aquí" onClick={() => upload()}>
              <Upload size={14} />
            </button>
            <button className="icon" title="Ir a esta carpeta en la terminal" onClick={() => cdHere(dir)}>
              <SquareTerminal size={14} />
            </button>
            <span className="grow" />
            <button className="icon" title="Cerrar el panel de archivos" onClick={compact.onClose}>
              <X size={14} />
            </button>
          </div>
          <PathBar value={dir} onGo={(p) => setDir(p.startsWith("/") ? p.replace(/(.)\/+$/, "$1") : join(dir, p))} label="Ruta del servidor" />
        </div>
      ) : (
      <div className="sftp-bar">
        <button
          className={`icon ${showLocal ? "on" : ""}`}
          title={showLocal ? "Ocultar los archivos de este PC" : "Mostrar los archivos de este PC al lado"}
          onClick={() => {
            setShowLocal(!showLocal);
            try {
              localStorage.setItem("nexo.sftpLocal", showLocal ? "0" : "1");
            } catch {}
          }}
        >
          <Laptop size={15} />
        </button>
        <span className="pane-title">{host.name}</span>
        <button className="icon" title="Subir un nivel" onClick={() => setDir(parent(dir))} disabled={dir === "/"}>
          <ArrowUp size={15} />
        </button>
        <button className="icon" title="Carpeta personal" onClick={() => setDir(home)}>
          <HomeIcon size={15} />
        </button>
        <PathBar value={dir} onGo={(p) => setDir(p.startsWith("/") ? p.replace(/(.)\/+$/, "$1") : join(dir, p))} label="Ruta del servidor" />
        <button className="icon" title="Actualizar" onClick={() => refresh(sid, dir)}>
          {loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
        </button>
        <button
          className="ghost"
          onClick={() => void newFolder()}
        >
          <FolderPlus size={14} /> Carpeta
        </button>
        <button className="primary" onClick={() => upload()}>
          <Upload size={14} /> Subir
        </button>
      </div>
      )}
      {error && <p className="error sftp-error">{error}</p>}
      {loading && <div className="list-loading" />}
      <div
        className="sftp-list"
        role="grid"
        tabIndex={0}
        ref={band.list}
        onMouseDown={band.onMouseDown}
        onContextMenu={(ev) => {
          ev.preventDefault();
          const name = (ev.target as HTMLElement).closest<HTMLElement>("[data-key]")?.dataset.key;
          const e = entries.find((x) => x.name === name);
          if (!e) return setMenu({ x: ev.clientX, y: ev.clientY, items: folderMenu() });
          const list = pick.sel.has(e.name) ? chosen : [e];
          if (!pick.sel.has(e.name)) pick.setSel(new Set([e.name]));
          setMenu({ x: ev.clientX, y: ev.clientY, items: rowMenu(e, list) });
        }}
        onKeyDown={(e) => {
          if (e.key === "a" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            pick.all();
          } else if (e.key === "Enter" && e.altKey && chosen.length === 1) {
            e.preventDefault();
            showDetails(chosen[0]);
          } else if (e.key === "F2" && chosen.length === 1) void renameEntry(chosen[0]);
          else if (e.key === "Delete") void removeChosen();
          else if (e.key === "Escape") pick.clear();
          else if (e.key === "Enter" && chosen.length === 1) chosen[0].dir ? setDir(join(dir, chosen[0].name)) : download([join(dir, chosen[0].name)]);
        }}
      >
        {band.marquee}
        <div className="sftp-row head">
          <span>Nombre</span>
          <span>Tipo</span>
          <span>Tamaño</span>
          <span>Modificado</span>
          <span>Permisos</span>
          <span />
        </div>
        {entries.map((e) => {
          const p = join(dir, e.name);
          return (
            <div
              key={e.name}
              data-key={e.name}
              className={`sftp-row ${pick.sel.has(e.name) ? "sel" : ""} ${fresh.has(e.name) ? "fresh" : ""}`}
              onClick={(ev) => pick.click(ev, e.name)}
              onDoubleClick={() => (e.dir ? setDir(p) : download([p]))}
            >
              <span
                className="fname fname-drag"
                draggable
                onDragStart={(ev) => {
                  const list = pick.dragged(e.name).map((n) => join(dir, n));
                  ev.dataTransfer.setData(REMOTE_DRAG, JSON.stringify(list));
                  ev.dataTransfer.effectAllowed = "copy";
                  dragGhost(ev, list.length === 1 ? e.name : `${list.length} elementos`, e.dir && list.length === 1);
                }}
              >
                <FileIcon name={e.name} dir={e.dir} link={e.link} />
                <span className="fname-text" title={fileTip(e.name, e, size)}>{e.name}</span>
              </span>
              <FileType name={e.name} dir={e.dir} link={e.link} />
              <span className="muted num">{e.dir ? "—" : size(e.size)}</span>
              <span className="muted" title={`Modificado o subido: ${shortDate(e.mtime)}`}>{shortDate(e.mtime)}</span>
              <span className="muted mono">{e.mode}</span>
              <span className="row-actions">
                {(!e.dir || (showLocal && localDir)) && (
                  <button className="icon" title={showLocal && localDir ? `Bajar a ${localDir}` : "Descargar"} onClick={() => download([p])}>
                    <Download size={14} />
                  </button>
                )}
                <button
                  className="icon"
                  title="Renombrar"
                  onClick={() => void renameEntry(e)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="icon"
                  title="Eliminar"
                  onClick={() => void removeChosen([e])}
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
          );
        })}
        {loading && !entries.length && !error && <SkeletonRows />}
        {!loading && !entries.length && !error && <p className="empty center">Carpeta vacía. Arrastra archivos aquí para subirlos.</p>}
      </div>
      {chosen.length > 1 && (
        <div className="sel-bar">
          <b>{chosen.length} seleccionados</b>
          {showLocal && localDir && (
            <button className="ghost small" onClick={() => download(chosen.map((e) => join(dir, e.name)))}>
              <Download size={13} /> Bajar
            </button>
          )}
          <button className="ghost small danger" onClick={() => void removeChosen()}>
            <Trash2 size={13} /> Eliminar
          </button>
        </div>
      )}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {details && <FileDetails file={details} short={size} onClose={() => setDetails(null)} />}
      <Presence show={drag} ms={220}>
        <div className="drop-zone">
          <span className="drop-icon">
            <CloudUpload size={30} />
          </span>
          <b>Suelta para subir</b>
          <span className="mono">{dir}</span>
        </div>
      </Presence>
    </div>
      </div>
      {transfers.length > 0 && (
        <div className="transfers">
          {transfers.map((t) => (
            <div key={t.tid} className={`transfer ${t.kind} ${t.error ? "bad" : t.finished ? "done" : ""}`}>
              <span className="t-icon">{t.finished && !t.error ? <Check size={13} strokeWidth={3} /> : t.kind === "upload" ? <Upload size={13} /> : <Download size={13} />}</span>
              <span className="tname">{t.name}</span>
              <span className={`t-bar ${!t.total && !t.finished ? "indeterminate" : ""}`}>
                <i style={{ transform: `scaleX(${t.finished ? 1 : t.total ? t.done / t.total : 0})` }} />
              </span>
              <span className="muted t-rate">{t.error || t.finished ? "" : rate(t.speed || 0, t.total - t.done, size)}</span>
              <span className="muted t-pct">{t.error ? "Error" : t.finished ? "Listo" : t.total ? `${Math.round((t.done / t.total) * 100)} %` : "…"}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
