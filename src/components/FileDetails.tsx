import { useEffect, useState } from "react";
import { describeMode, exactSize, fileInfo, fullDate } from "../lib/fileTypes";
import { Modal } from "./Modal";

/** The file's icon, tinted by type, with a small extension tag (ZIP, TXT…) in the corner. */
export function FileIcon({ name, dir, link, size = 16 }: { name: string; dir?: boolean; link?: boolean; size?: number }) {
  const f = fileInfo(name, dir, link);
  const Icon = f.icon;
  return (
    <span className={`file-icon fk-${f.kind}`} style={{ width: size + 2, height: size + 2 }}>
      <Icon size={size} strokeWidth={1.75} />
    </span>
  );
}

/** "ZIP" pill plus the readable type, for the Tipo column. */
export function FileType({ name, dir, link }: { name: string; dir?: boolean; link?: boolean }) {
  const f = fileInfo(name, dir, link);
  return (
    <span className="file-type" title={f.label}>
      {f.tag ? <b className={`file-tag fk-${f.kind}`}>{f.tag}</b> : <span className="file-type-text">{f.label}</span>}
    </span>
  );
}

/** One-line summary used in the row tooltip. */
export function fileTip(name: string, o: { dir?: boolean; link?: boolean; size: number; mtime?: number; birth?: number }, short: (n: number) => string) {
  const f = fileInfo(name, o.dir, o.link);
  return [name, o.dir ? f.label : `${f.label} · ${short(o.size)}`, o.birth ? `Creado: ${fullDate(o.birth)}` : "", o.mtime ? `Modificado: ${fullDate(o.mtime)}` : ""]
    .filter(Boolean)
    .join("\n");
}

export interface DetailsTarget {
  name: string;
  where: string;
  dir?: boolean;
  link?: boolean;
  size: number;
  /** All times in ms. */
  mtime?: number;
  atime?: number;
  birth?: number;
  mode?: string;
  owner?: string;
  group?: string;
  /** Remote files ask the server for creation time and content type. */
  remote?: { id: string; path: string };
}

export function FileDetails({ file, short, onClose }: { file: DetailsTarget; short: (n: number) => string; onClose(): void }) {
  const f = fileInfo(file.name, file.dir, file.link);
  const [more, setMore] = useState<{ birth: number; change: number; kind: string } | null>(null);
  const [loading, setLoading] = useState(!!file.remote);
  useEffect(() => {
    if (!file.remote) return;
    window.nexo
      .sftpDetails(file.remote)
      .then(setMore)
      .catch(() => setMore(null))
      .finally(() => setLoading(false));
  }, [file.remote?.id, file.remote?.path]);

  const birth = file.birth || more?.birth || 0;
  const rows: [string, string][] = [
    ["Tipo", f.tag ? `${f.label} (.${f.tag.toLowerCase()})` : f.label],
    ...(more?.kind && more.kind !== "data" && !file.dir ? ([["Contenido", more.kind]] as [string, string][]) : []),
    ["Ubicación", file.where],
    ["Tamaño", file.dir ? "—" : exactSize(file.size, short)],
    ["Creado", birth ? fullDate(birth) : loading ? "Consultando…" : file.remote ? "El servidor no lo guarda" : "—"],
    ["Modificado", fullDate(file.mtime)],
    ["Último acceso", fullDate(file.atime)],
    ...(file.mode ? ([["Permisos", `${file.mode}`]] as [string, string][]) : []),
    ...(file.owner ? ([["Dueño", file.group ? `${file.owner} · grupo ${file.group}` : file.owner]] as [string, string][]) : []),
  ];
  const Icon = f.icon;
  return (
    <Modal title="Propiedades" onClose={onClose} width={440}>
      <div className="details">
        <div className="details-head">
          <span className={`details-icon fk-${f.kind}`}>
            <Icon size={26} strokeWidth={1.6} />
            {f.tag && <b className={`file-tag fk-${f.kind}`}>{f.tag}</b>}
          </span>
          <div className="details-name">
            <strong>{file.name}</strong>
            <span className="muted">{file.dir ? "Carpeta" : `${f.label} · ${short(file.size)}`}</span>
          </div>
        </div>
        <dl className="details-list">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className={k === "Permisos" || k === "Ubicación" ? "mono" : ""}>
                {v}
                {k === "Permisos" && describeMode(file.mode || "") && <small>{describeMode(file.mode || "")}</small>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
