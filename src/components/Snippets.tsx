import { useState } from "react";
import { Code2, Pencil, Play, Plus, Trash2 } from "lucide-react";
import type { Snippet } from "../types";
import { Modal } from "./Modal";
import { Combo } from "./Select";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

interface Props {
  snippets: Snippet[];
  canRun: boolean;
  onRun(s: Snippet): void;
  onChange(list: Snippet[]): void;
  ask(text: string, action: string): Promise<boolean>;
}

export function Snippets({ snippets, canRun, onRun, onChange, ask }: Props) {
  const [edit, setEdit] = useState<Partial<Snippet> | null>(null);
  const groups = [...new Set(snippets.map((s) => s.group || "Sin grupo"))].sort((a, b) => (a === "Sin grupo" ? 1 : b === "Sin grupo" ? -1 : a.localeCompare(b)));

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <h1>Snippets</h1>
          <p className="muted">Comandos que usas a menudo. Se escriben en la terminal SSH activa con un clic, o desde el botón «Snippets» de la pestaña.</p>
        </div>
        <button className="primary" onClick={() => setEdit({ run: true })}>
          <Plus size={14} /> Nuevo snippet
        </button>
      </header>
      {snippets.length === 0 && (
        <div className="empty-state">
          <span className="empty-art">
            <Code2 size={30} />
          </span>
          <p className="muted">Por ejemplo «apt update && apt upgrade -y» o «docker ps -a». Pueden tener varias líneas.</p>
        </div>
      )}
      {groups.map((g) => (
        <section key={g} className="home-group">
          <h3>
            {g} <span className="count">{snippets.filter((s) => (s.group || "Sin grupo") === g).length}</span>
          </h3>
          <div className="list">
            {snippets
              .filter((s) => (s.group || "Sin grupo") === g)
              .map((s) => (
                <div key={s.id} className="list-row">
                  <span className="key-icon">
                    <Code2 size={17} />
                  </span>
                  <span className="host-text">
                    <b>{s.name}</b>
                    <small className="mono snippet-cmd">{s.command}</small>
                  </span>
                  <button className="ghost small" disabled={!canRun} title={canRun ? "Escribir en la terminal activa" : "Abre una terminal SSH primero"} onClick={() => onRun(s)}>
                    <Play size={13} /> {s.run ? "Ejecutar" : "Escribir"}
                  </button>
                  <button className="icon" title="Editar" onClick={() => setEdit(s)}>
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon"
                    title="Eliminar"
                    onClick={async () => {
                      if (await ask(`¿Eliminar el snippet «${s.name}»?`, "Eliminar")) onChange(await window.nexo.removeSnippet(s.id));
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
          </div>
        </section>
      ))}
      {edit && (
        <SnippetDialog
          value={edit}
          groups={groups.filter((g) => g !== "Sin grupo")}
          onClose={() => setEdit(null)}
          onSave={(s) => {
            onChange(snippets.some((x) => x.id === s.id) ? snippets.map((x) => (x.id === s.id ? s : x)) : [...snippets, s]);
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}

function SnippetDialog({ value, groups, onClose, onSave }: { value: Partial<Snippet>; groups: string[]; onClose(): void; onSave(s: Snippet): void }) {
  const [name, setName] = useState(value.name || "");
  const [command, setCommand] = useState(value.command || "");
  const [run, setRun] = useState(value.run !== false);
  const [group, setGroup] = useState(value.group || "");
  const [error, setError] = useState("");
  return (
    <Modal title={value.id ? "Editar snippet" : "Nuevo snippet"} onClose={onClose} width={500}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            onSave(await window.nexo.saveSnippet({ id: value.id, name, command, run, group }));
          } catch (x) {
            setError(clean(x));
          }
        }}
      >
        <label>
          Nombre
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Opcional · p. ej. Actualizar sistema" />
        </label>
        <label>
          Comando
          <textarea className="mono" rows={5} value={command} onChange={(e) => setCommand(e.target.value)} placeholder="apt update && apt upgrade -y" spellCheck={false} />
        </label>
        <span className="check">
          <input type="checkbox" checked={run} onChange={(e) => setRun(e.target.checked)} /> Pulsar Enter al final (ejecutarlo directamente)
        </span>
        <label>
          Grupo
          <Combo value={group} onChange={setGroup} suggestions={groups} placeholder="Opcional" aria-label="Grupo" />
        </label>
        {error && <p className="error">{error}</p>}
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={!command.trim()}>
            Guardar
          </button>
        </footer>
      </form>
    </Modal>
  );
}
