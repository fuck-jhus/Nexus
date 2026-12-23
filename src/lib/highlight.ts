/**
 * Termius-style colouring of plain server output: IPs, URLs, sizes and words like
 * "error" or "ok" get the scheme's ANSI colours, so each preset tints them its own way.
 * Text the server already coloured is left alone, and so are full-screen apps.
 */
const ESC = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[PX^_][^\x1b]*\x1b\\|[@-Z\\-_])/g;

const RULES = new RegExp(
  [
    String.raw`(?<url>\bhttps?:\/\/[^\s'"<>\x1b]*[^\s'"<>\x1b.,;:!?)\]])`,
    String.raw`(?<ip>\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/\d{1,2})?\b|\b(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?:\/\d{1,3})?(?![\w:])|\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b)`,
    String.raw`(?<bad>\b(?:error|errors|failed|failure|fatal|denied|refused|critical|panic|invalid|unreachable)\b)`,
    String.raw`(?<warn>\b(?:warning|warnings|warn|deprecated|expired)\b)`,
    String.raw`(?<good>\b(?:ok|success|successful|succeeded|done|active|running|enabled|passed|online)\b)`,
    String.raw`(?<size>\b\d+(?:[.,]\d+)?\s?(?:%|[KMGT]i?B\b|[KMGT]\b(?=\s)))`,
  ].join("|"),
  "gi",
);

const COLOR: Record<string, string> = { url: "34", ip: "35", bad: "31", warn: "33", good: "32", size: "36" };

export class Highlighter {
  /** True while the server has set its own text colour (or inverse video). */
  private colored = false;

  feed(data: string, enabled: boolean) {
    let out = "";
    let last = 0;
    ESC.lastIndex = 0;
    for (let m: RegExpExecArray | null; (m = ESC.exec(data)); ) {
      out += this.text(data.slice(last, m.index), enabled) + m[0];
      if (m[0].endsWith("m") && m[0][1] === "[") this.sgr(m[0].slice(2, -1));
      last = m.index + m[0].length;
    }
    return out + this.text(data.slice(last), enabled);
  }

  private text(s: string, enabled: boolean) {
    if (!enabled || this.colored || !s) return s;
    return s.replace(RULES, (match, ...rest) => {
      const groups = rest[rest.length - 1] as Record<string, string | undefined>;
      const kind = Object.keys(COLOR).find((k) => groups[k] !== undefined);
      return kind ? `\x1b[${COLOR[kind]}m${match}\x1b[39m` : match;
    });
  }

  private sgr(params: string) {
    const p = params === "" ? [0] : params.split(/[;:]/).map(Number);
    for (let i = 0; i < p.length; i++) {
      const n = p[i];
      if (n === 0 || n === 39 || n === 27) this.colored = n === 27 ? this.colored : false;
      else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97) || n === 7) this.colored = true;
      else if (n === 38) {
        this.colored = true;
        i += p[i + 1] === 5 ? 2 : 4;
      } else if (n === 48) i += p[i + 1] === 5 ? 2 : 4;
    }
  }
}
