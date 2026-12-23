import { useCallback, useEffect, useRef, useState } from "react";
import { FolderOpen, ClipboardCopy, CheckSquare, ArrowUp, FolderPlus, HardDrive, Home as HomeIcon, Info, Loader2, RefreshCw, Upload, ExternalLink, Download } from "lucide-react";
import { Presence, SkeletonRows } from "./Motion";
import { ContextMenu, PathBar, leftZone, useDragFlag, useMarquee, useSelection, type MenuItem } from "./FileList";
import type { LocalEntry, Notice } from "../types";
import { FileDetails, FileIcon, FileType, fileTip, type DetailsTarget } from "./FileDetails";
import { shortDate } from "../lib/fileTypes";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

export const LOCAL_DRAG = "application/x-nexo-local";
export const REMOTE_DRAG = "application/x-nexo-remote";

/** A small "N elementos" card under the pointer while dragging files between panes. */
export function dragGhost(ev: React.DragEvent, text: string, folder = false) {
  const g = document.createElement("div");
  g.className = "drag-ghost";
  g.innerHTML = `<span class="g-icon">${folder ? "▣" : "▤"}</span><span></span>`;
  (g.lastChild as HTMLElement).textContent = text;
  document.body.appendChild(g);
  ev.dataTransfer.setDragImage(g, 14, 14);
  setTimeout(() => g.remove(), 0);
}

interface Props {
  size(n: number): string;
  refreshKey: number;
  remoteDir: string;
  onUpload(paths: string[]): void;
  onDownloadHere(remotePaths: string[], localDir: string): void;
  onDir(dir: string): void;
  askText(title: string, value: string, action: string): Promise<string | null>;
  onNotice(n: Notice): void;
}

/** Left pane of the SFTP view: this PC's files. */
export function LocalFiles({ size, refreshKey, remoteDir, onUpload, onDownloadHere, onDir, askText, onNotice }: Props) {
  const [info, setInfo] = useState<{ home: string; sep: string; roots: string[] } | null>(null);
  const [dir, setDirState] = useState("");
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [drag, armDrag, clearDrag] = useDragFlag();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [details, setDetails] = useState<DetailsTarget | null>(null);
  const showDetails = (e: LocalEntry) =>
    setDetails({ name: e.name, where: dir, dir: e.dir, size: e.size, mtime: e.mtime * 1000, atime: (e.atime || 0) * 1000, birth: (e.birth || 0) * 1000 });

  const setDir = (d: string) => {
    setDirState(d);
    onDir(d);
    try {
      localStorage.setItem("nexo.localDir", d);
    } catch {}
  };

  useEffect(() => {
    void window.nexo.localHome().then((i) => {
      setInfo(i);
      let saved = "";
      try {
        saved = localStorage.getItem("nexo.localDir") || "";
      } catch {}
      setDir(saved || i.home);
    });
  }, []);

  const listing = useRef(0);
  const load = useCallback(async (d: string) => {
    if (!d) return;
    const me = ++listing.current;
    setLoading(true);
    try {
      const list = await window.nexo.localList(d);
      if (me !== listing.current) return;
      setEntries(list);
      setError("");
    } catch (e) {
      if (me !== listing.current) return;
      // The folder saved last time is gone (USB drive removed, folder deleted): start at home instead of a dead end.
      if (/no existe/.test(clean(e)) && info?.home && d !== info.home) return setDir(info.home);
      setError(clean(e));
      setEntries([]);
    } finally {
      if (me === listing.current) setLoading(false);
    }
  }, [info?.home]);
  useEffect(() => void load(dir), [dir, refreshKey, load]);

  const keys = dir ? entries.map((e) => e.path) : [];
  const pick = useSelection(keys);
  const band = useMarquee((k, add) => pick.setSel((s) => new Set(add ? [...s, ...k] : k)));
  const chosen = entries.filter((e) => pick.sel.has(e.path));

  if (!info) return <div className="sftp-pane local" />;
  const sep = info.sep;
  const isRoot = info.roots.includes(dir) || dir === "/";
  const up = () => {
    if (isRoot) return info.roots.length > 1 ? setDir("") : undefined;
    const trimmed = dir.replace(/[\\/]+$/, "");
    const i = trimmed.lastIndexOf(sep);
    const p = trimmed.slice(0, i) || sep;
    setDir(/^[A-Za-z]:$/.test(p) ? p + "\\" : p);
  };
  const join = (name: string) => (dir.endsWith(sep) ? dir + name : dir + sep + name);
  const newFolder = async () => {
    const name = await askText("Nueva carpeta en este PC", "", "Crear");
    if (!name) return;
    try {
      await window.nexo.localMkdir(join(name));
      await load(dir);
    } catch (e) {
      onNotice(clean(e));
    }
  };
  const copy = (text: string, what: string) => {
    void window.nexo.writeClipboard(text);
    onNotice(`${what} copiada`);
  };
  const rowMenu = (e: LocalEntry, list: LocalEntry[]): MenuItem[] => [
    ...(list.length === 1 && e.dir ? [{ label: "Abrir", icon: <FolderOpen size={14} />, hint: "Enter", onClick: () => setDir(e.path) }] : []),
    { label: list.length > 1 ? `Subir ${list.length} elementos al servidor` : "Subir al servidor", icon: <Upload size={14} />, onClick: () => onUpload(list.map((x) => x.path)) },
    { label: "Mostrar en el Explorador", icon: <ExternalLink size={14} />, disabled: list.length > 1, onClick: () => void window.nexo.localReveal(e.path) },
    {},
    { label: "Copiar ruta", icon: <ClipboardCopy size={14} />, onClick: () => copy(list.map((x) => x.path).join("\n"), list.length > 1 ? "Rutas" : "Ruta") },
    { label: "Propiedades", icon: <Info size={14} />, hint: "Alt+Enter", disabled: list.length > 1, onClick: () => showDetails(e) },
  ];
  const folderMenu = (): MenuItem[] => [
    { label: "Nueva carpeta", icon: <FolderPlus size={14} />, disabled: !dir, onClick: () => void newFolder() },
    { label: "Actualizar", icon: <RefreshCw size={14} />, onClick: () => void load(dir) },
    {},
    { label: "Seleccionar todo", icon: <CheckSquare size={14} />, hint: "Ctrl+A", disabled: !entries.length, onClick: () => pick.all() },
    { label: "Copiar ruta de la carpeta", icon: <ClipboardCopy size={14} />, disabled: !dir, onClick: () => copy(dir, "Ruta") },
  ];

  return (
    <div
      className={`sftp-pane local ${drag ? "drag" : ""}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(REMOTE_DRAG) || !dir) return;
        e.preventDefault();
        armDrag();
      }}
      onDragLeave={(e) => leftZone(e) && clearDrag()}
      onDrop={(e) => {
        clearDrag();
        const raw = e.dataTransfer.getData(REMOTE_DRAG);
        if (!raw || !dir) return;
        e.preventDefault();
        onDownloadHere(JSON.parse(raw), dir);
      }}
    >
      <div className="sftp-bar">
        <span className="pane-title">Este PC</span>
        <button className="icon" title="Subir un nivel" onClick={up} disabled={!dir || (isRoot && info.roots.length < 2)}>
          <ArrowUp size={15} />
        </button>
        <button className="icon" title="Carpeta personal" onClick={() => setDir(info.home)}>
          <HomeIcon size={15} />
        </button>
        <PathBar
          value={dir}
          placeholder="Unidades"
          label="Ruta de este PC"
          onGo={(p) => setDir(/^[A-Za-z]:$/.test(p) ? p + "\\" : /^([A-Za-z]:[\\/]|\/|\\\\)/.test(p) ? p : join(p))}
        />
        <button className="icon" title="Actualizar" onClick={() => load(dir)}>
          {loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
        </button>
        <button
          className="icon"
          title="Nueva carpeta"
          disabled={!dir}
          onClick={async () => {
            const name = await askText("Nueva carpeta en este PC", "", "Crear");
            if (!name) return;
            try {
              await window.nexo.localMkdir(join(name));
              await load(dir);
            } catch (e) {
              onNotice(clean(e));
            }
          }}
        >
          <FolderPlus size={15} />
        </button>
      </div>
      {error && <p className="error sftp-error">{error}</p>}
      {loading && <div className="list-loading" />}
      <div
        className="sftp-list"
        role="grid"
        aria-label="Archivos de este PC"
        tabIndex={0}
        ref={band.list}
        onMouseDown={band.onMouseDown}
        onContextMenu={(ev) => {
          ev.preventDefault();
          const key = (ev.target as HTMLElement).closest<HTMLElement>("[data-key]")?.dataset.key;
          const e = entries.find((x) => x.path === key);
          if (!e) return setMenu({ x: ev.clientX, y: ev.clientY, items: folderMenu() });
          const list = pick.sel.has(e.path) ? chosen : [e];
          if (!pick.sel.has(e.path)) pick.setSel(new Set([e.path]));
          setMenu({ x: ev.clientX, y: ev.clientY, items: rowMenu(e, list) });
        }}
        onKeyDown={(e) => {
          if (e.key === "a" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            pick.all();
          } else if (e.key === "Escape") pick.clear();
          else if (e.key === "Enter" && e.altKey && chosen.length === 1) {
            e.preventDefault();
            showDetails(chosen[0]);
          } else if (e.key === "Enter" && chosen.length === 1) chosen[0].dir ? setDir(chosen[0].path) : onUpload([chosen[0].path]);
        }}
      >
        {band.marquee}
        <div className="sftp-row head local">
          <span>Nombre</span>
          <span>Tipo</span>
          <span>Tamaño</span>
          <span>Modificado</span>
          <span />
        </div>
        {!dir &&
          info.roots.map((r) => (
            <div key={r} className="sftp-row local" onDoubleClick={() => setDir(r)}>
              <span className="fname">
                <HardDrive size={15} className="muted" /> {r}
              </span>
              <span />
              <span />
              <span />
              <span />
            </div>
          ))}
        {dir &&
          entries.map((e) => (
              <div
                key={e.path}
                data-key={e.path}
                className={`sftp-row local ${pick.sel.has(e.path) ? "sel" : ""}`}
                onClick={(ev) => pick.click(ev, e.path)}
                onDoubleClick={() => (e.dir ? setDir(e.path) : onUpload([e.path]))}
                title={e.dir ? "" : `Doble clic o arrastra a la derecha para subir a ${remoteDir}`}
              >
                <span
                  className="fname fname-drag"
                  draggable
                  onDragStart={(ev) => {
                    const list = pick.dragged(e.path);
                    ev.dataTransfer.setData(LOCAL_DRAG, JSON.stringify(list));
                    ev.dataTransfer.effectAllowed = "copy";
                    dragGhost(ev, list.length === 1 ? e.name : `${list.length} elementos`, e.dir && list.length === 1);
                  }}
                >
                  <FileIcon name={e.name} dir={e.dir} />
                  <span className="fname-text" title={fileTip(e.name, { dir: e.dir, size: e.size, mtime: e.mtime * 1000, birth: (e.birth || 0) * 1000 }, size)}>{e.name}</span>
                </span>
                <FileType name={e.name} dir={e.dir} />
                <span className="muted num">{e.dir ? "—" : size(e.size)}</span>
                <span className="muted">{shortDate(e.mtime * 1000)}</span>
                <span className="row-actions">
                  {(
                    <button className="icon" title={`Subir a ${remoteDir}`} onClick={() => onUpload([e.path])}>
                      <Upload size={14} />
                    </button>
                  )}
                  <button className="icon" title="Mostrar en el Explorador" onClick={() => void window.nexo.localReveal(e.path)}>
                    <ExternalLink size={13} />
                  </button>
                </span>
              </div>
            ))}
        {loading && !entries.length && !error && <SkeletonRows rows={5} />}
        {dir && !loading && !entries.length && !error && <p className="empty center">Carpeta vacía. Arrastra aquí archivos del servidor para bajarlos.</p>}
      </div>
      {chosen.length > 1 && (
        <div className="sel-bar">
          <b>{chosen.length} seleccionados</b>
          <button className="ghost small" onClick={() => onUpload(chosen.map((e) => e.path))}>
            <Upload size={13} /> Subir
          </button>
        </div>
      )}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {details && <FileDetails file={details} short={size} onClose={() => setDetails(null)} />}
      <Presence show={drag} ms={220}>
        <div className="drop-zone">
          <span className="drop-icon">
            <Download size={30} />
          </span>
          <b>Suelta para bajar</b>
          <span className="mono">{dir}</span>
        </div>
      </Presence>
    </div>
  );
}
