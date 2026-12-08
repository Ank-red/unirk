/**
 * UNIRK 入力・境界バリデーションおよびサニタイズ純粋関数群
 *
 * HEX カラー検証（CSS 注入および BeerCSS 外部通信防止）、外部 HTTP(S) URL 検証、
 * 金額・件数・ファイルサイズ上限、実在カレンダー日付検証、プロトタイプ汚染防御を集約する。
 */

/** 既定のアクセントカラー */
export const DEFAULT_ACCENT_COLOR = "#3b5ba9" as const;

/** 厳格 6 桁 HEX カラー（`#RRGGBB`）の正規表現 */
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** 金額の安全上限（1 兆円：乗算による Infinity 破綻を防止） */
export const MAX_SAFE_YEN_AMOUNT = 1_000_000_000_000;

/** 数量の安全上限 */
export const MAX_SAFE_QUANTITY = 1_000_000_000;

/** 見積時間（分）の安全上限 */
export const MAX_SAFE_ESTIMATE_MINUTES = 1_000_000;

/** バックアップ JSON の最大許容バイトサイズ（16 MB） */
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024;

/** バックアップ JSON の最大アイテム件数 */
export const MAX_BACKUP_ITEMS = 50_000;

/** バックアップ JSON の最大タグ件数 */
export const MAX_BACKUP_TAGS = 2_000;

/** バックアップ JSON の最大コンテキスト件数 */
export const MAX_BACKUP_CONTEXTS = 500;

const MS_PER_DAY = 86_400_000;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const FORBIDDEN_SCHEME_RE = /^(?:javascript|data|vbscript|file|blob):/i;
const DANGEROUS_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * 文字列が厳格な 6 桁 HEX カラー（`#RRGGBB`）かを判定する
 */
export function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_PATTERN.test(value);
}

/**
 * HEX カラー文字列をトリム検証し、不正値の場合はフォールバック色へ置換する
 */
export function sanitizeHexColor(
  value: unknown,
  fallback: string = DEFAULT_ACCENT_COLOR,
): string {
  const safeFallback = isValidHexColor(fallback)
    ? fallback
    : DEFAULT_ACCENT_COLOR;
  if (typeof value !== "string") {
    return safeFallback;
  }
  const trimmed = value.trim();
  return isValidHexColor(trimmed) ? trimmed : safeFallback;
}

/**
 * 文字列が危険な URI スキーム（`javascript:` / `data:` / `vbscript:` / `file:` / `blob:`）で始まるか判定する
 */
export function hasForbiddenUrlScheme(raw: string): boolean {
  const compact = raw.replace(/[\u0000-\u0020\u007f]+/g, "");
  return FORBIDDEN_SCHEME_RE.test(compact);
}

/**
 * 外部 URL を検証し、安全な `http:` / `https:` URL のみを正規化して返す
 *
 * `javascript:` / `data:` / `vbscript:` / `file:` / `blob:` / プロトコル相対 URL や
 * 制御文字を含む入力はすべて `null` として拒否する。
 */
export function sanitizeExternalHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith("//") || hasForbiddenUrlScheme(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * 金額（円）が `0 <= v <= MAX_SAFE_YEN_AMOUNT` の有限安全数値かを判定する
 */
export function isValidSafeAmountYen(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= MAX_SAFE_YEN_AMOUNT
  );
}

/**
 * `YYYY-MM-DD` 形式かつ実在するグレゴリオ暦日付（`2026-02-30` 等を拒否）かを判定し、
 * 有効なら UTC エポック日数を返す
 */
export function parseCalendarDateDaysUtc(dateStr: unknown): number | null {
  if (typeof dateStr !== "string") {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.floor(ms / MS_PER_DAY);
}

/**
 * 文字列が `YYYY-MM-DD` 形式の実在カレンダー日付かを判定する
 */
export function isValidCalendarDateIso(value: unknown): value is string {
  return parseCalendarDateDaysUtc(value) !== null;
}

/**
 * UTC エポック日数から `YYYY-MM-DD` 文字列を生成する
 */
export function formatCalendarDateFromUtcDays(utcDays: number): string {
  const date = new Date(utcDays * MS_PER_DAY);
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * プロトタイプ汚染キー（`__proto__` / `constructor` / `prototype`）を持たないプレーンレコードか判定する
 */
export function isSafePlainRecord(
  value: unknown,
): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      return false;
    }
  }
  return true;
}

/**
 * 入力オブジェクト配下にプロトタイプ汚染キーが含まれていないか再帰検査する
 */
export function containsPrototypePollutionKey(
  value: unknown,
  depth = 0,
): boolean {
  if (depth > 32 || value === null || typeof value !== "object") {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((entry) =>
      containsPrototypePollutionKey(entry, depth + 1),
    );
  }
  for (const key of Object.getOwnPropertyNames(value)) {
    if (DANGEROUS_KEYS.has(key)) {
      return true;
    }
    const child = (value as Record<string, unknown>)[key];
    if (containsPrototypePollutionKey(child, depth + 1)) {
      return true;
    }
  }
  return false;
}
