/** Parse "host", "host:port", "[ipv6]:port" or "vnc://host:port". */
export function parseAddress(value: string): { host: string; port: number } {
  const input = value.trim().replace(/^vnc:\/\//i, "").replace(/\/$/, "");
  if (!input || /\s|[\/@?#\\]/.test(input)) throw new Error("Escribe una IP o nombre, con el puerto opcional (host:puerto).");
  let host = input;
  let port = 5900;
  const v6 = /^\[([0-9a-f:.]+)\](?::(\d+))?$/i.exec(input);
  if (v6) {
    host = v6[1];
    if (v6[2]) port = Number(v6[2]);
  } else if ((input.match(/:/g) || []).length === 1) {
    const [h, p] = input.split(":");
    if (!/^\d+$/.test(p)) throw new Error("El puerto debe ser un número.");
    host = h;
    port = Number(p);
  }
  if (!host || port < 1 || port > 65535) throw new Error("El puerto debe estar entre 1 y 65535.");
  return { host, port };
}

export const formatAddress = (host: string, port: number) => `${host.includes(":") ? `[${host}]` : host}:${port}`;
