/**
 * Minimal Notion REST client.
 *
 * - Runs only on the server, so `NOTION_TOKEN` never reaches the browser.
 * - Uses `Notion-Version: 2022-06-28` (database endpoints). Databases that were
 *   migrated to the newer data-source model fall back automatically to
 *   `/data_sources/{id}` with `2025-09-03`.
 */

import {
  blockFromNotion,
  blockHasChildren,
  blockPayload,
  blockSignature,
  blocksFromDoc,
  MANAGED_BLOCK_TYPES,
  notionTypeOf,
  stampBlock,
  type Doc,
  type DocBlock,
} from "./doc";

const API = "https://api.notion.com/v1";
const V_LEGACY = "2022-06-28";
const V_DATA_SOURCE = "2025-09-03";
const MAX_ROWS = 4000;

export interface NotionRichText {
  type?: string;
  plain_text?: string;
  href?: string | null;
  annotations?: { bold?: boolean; italic?: boolean; strikethrough?: boolean; underline?: boolean; code?: boolean };
  text?: { content?: string; link?: { url?: string } | null };
}

export type NotionIcon =
  | { type: "emoji"; emoji: string }
  | { type: "external"; external: { url: string } }
  | { type: "file_upload"; file_upload: { id: string } }
  | null;

export interface NotionPage {
  id: string;
  url?: string;
  created_time?: string;
  last_edited_time?: string;
  archived?: boolean;
  icon?: NotionIcon | { type: string; [key: string]: unknown } | null;
  properties: Record<string, NotionProperty>;
}

export type NotionProperty = Record<string, unknown> & { type?: string };

export interface QueryOptions {
  filter?: unknown;
  sorts?: unknown;
  pageSize?: number;
}

export class NotionError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = "notion_error") {
    super(message);
    this.name = "NotionError";
    this.status = status;
    this.code = code;
  }
}

export function notionToken(): string | null {
  const token = process.env.NOTION_TOKEN;
  return token && token.trim().length > 0 ? token.trim() : null;
}

export function hasNotionToken(): boolean {
  return notionToken() !== null;
}

const dataSourceCache = new Map<string, string>();

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function request<T>(path: string, init: RequestInit = {}, version = V_LEGACY, attempt = 0): Promise<T> {
  const token = notionToken();
  if (!token) {
    throw new NotionError("NOTION_TOKEN 이 설정되지 않았습니다.", 503, "missing_token");
  }

  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": version,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (res.status === 429 && attempt < 3) {
    const retryAfter = Number(res.headers.get("retry-after") ?? "1");
    await sleep(Math.min(5, Math.max(0.4, retryAfter)) * 1000);
    return request<T>(path, init, version, attempt + 1);
  }

  if (!res.ok) {
    let message = `Notion API ${res.status}`;
    let code = "notion_error";
    try {
      const body = (await res.json()) as { message?: string; code?: string };
      message = body.message ?? message;
      code = body.code ?? code;
    } catch {
      /* keep default message */
    }
    if (res.status === 401) message = "Notion 토큰이 올바르지 않습니다. NOTION_TOKEN 을 확인해 주세요.";
    if (res.status === 404) message = "Notion DB를 찾을 수 없습니다. 통합(Integration)에 DB가 연결되어 있는지 확인해 주세요.";
    throw new NotionError(message, res.status, code);
  }

  return (await res.json()) as T;
}

async function resolveDataSourceId(databaseId: string): Promise<string> {
  const cached = dataSourceCache.get(databaseId);
  if (cached) return cached;

  const body = await request<{ data_sources?: { id: string }[] }>(`/databases/${databaseId}`, {}, V_DATA_SOURCE);
  const id = body.data_sources?.[0]?.id;
  if (!id) {
    throw new NotionError("이 데이터베이스에서 데이터 소스를 찾지 못했습니다.", 400, "no_data_source");
  }
  dataSourceCache.set(databaseId, id);
  return id;
}

interface QueryResponse {
  results: NotionPage[];
  has_more?: boolean;
  next_cursor?: string | null;
}

export async function queryDatabase(databaseId: string, options: QueryOptions = {}): Promise<NotionPage[]> {
  const rows: NotionPage[] = [];
  let cursor: string | null | undefined = undefined;
  let useDataSource = false;

  do {
    const payload: Record<string, unknown> = {
      page_size: options.pageSize ?? 100,
      ...(options.filter ? { filter: options.filter } : {}),
      ...(options.sorts ? { sorts: options.sorts } : {}),
      ...(cursor ? { start_cursor: cursor } : {}),
    };

    let body: QueryResponse;
    if (!useDataSource) {
      try {
        body = await request<QueryResponse>(`/databases/${databaseId}/query`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      } catch (error) {
        const isModelError =
          error instanceof NotionError &&
          (error.status === 400 || error.status === 404) &&
          !/token|권한|찾을 수 없습니다/.test(error.message);
        if (!isModelError) throw error;
        useDataSource = true;
        const dsId = await resolveDataSourceId(databaseId);
        body = await request<QueryResponse>(
          `/data_sources/${dsId}/query`,
          { method: "POST", body: JSON.stringify(payload) },
          V_DATA_SOURCE,
        );
      }
    } else {
      const dsId = await resolveDataSourceId(databaseId);
      body = await request<QueryResponse>(
        `/data_sources/${dsId}/query`,
        { method: "POST", body: JSON.stringify(payload) },
        V_DATA_SOURCE,
      );
    }

    rows.push(...(body.results ?? []));
    cursor = body.has_more ? body.next_cursor : null;
  } while (cursor && rows.length < MAX_ROWS);

  return rows;
}

export async function createPage(
  databaseId: string,
  properties: Record<string, unknown>,
): Promise<NotionPage> {
  const payload = { parent: { database_id: databaseId }, properties };
  try {
    return await request<NotionPage>("/pages", { method: "POST", body: JSON.stringify(payload) });
  } catch (error) {
    if (!(error instanceof NotionError) || error.status !== 400) throw error;
    const dsId = await resolveDataSourceId(databaseId);
    return request<NotionPage>(
      "/pages",
      { method: "POST", body: JSON.stringify({ parent: { data_source_id: dsId, database_id: databaseId }, properties }) },
      V_DATA_SOURCE,
    );
  }
}

export async function updatePage(
  pageId: string,
  properties: Record<string, unknown>,
  icon?: NotionIcon,
): Promise<NotionPage> {
  return request<NotionPage>(`/pages/${pageId}`, {
    method: "PATCH",
    body: JSON.stringify(icon === undefined ? { properties } : { properties, icon }),
  });
}

/** B3: reads one page (last_edited_time + property values) before a write. */
export async function retrievePage(pageId: string): Promise<NotionPage> {
  return request<NotionPage>(`/pages/${pageId}`);
}

/** B2: the live property schema of one database, for properties added after setup. */
export interface DatabaseSchemaProperty {
  name: string;
  type: string;
  options?: string[];
}

export async function retrieveDatabaseSchema(databaseId: string): Promise<DatabaseSchemaProperty[]> {
  const read = async (version: string, path: string) =>
    request<{ properties?: Record<string, { type?: string; select?: { options?: { name?: string }[] }; status?: { options?: { name?: string }[] }; multi_select?: { options?: { name?: string }[] } }> }>(
      path,
      {},
      version,
    );
  let body: Awaited<ReturnType<typeof read>>;
  try {
    body = await read(V_LEGACY, `/databases/${databaseId}`);
  } catch (error) {
    if (!(error instanceof NotionError)) throw error;
    const dsId = await resolveDataSourceId(databaseId);
    body = await read(V_DATA_SOURCE, `/data_sources/${dsId}`);
  }
  const properties = body.properties ?? {};
  return Object.entries(properties).map(([name, value]) => {
    const options =
      value.select?.options ?? value.status?.options ?? value.multi_select?.options ?? undefined;
    return {
      name,
      type: value.type ?? "other",
      ...(options ? { options: options.map((option) => option.name ?? "").filter(Boolean) } : {}),
    };
  });
}

/** A55: 스키마 PATCH 를 예전 방식 → 데이터 소스 방식 순서로 시도합니다. */
async function patchSchema(databaseId: string, body: unknown): Promise<void> {
  try {
    await request(`/databases/${databaseId}`, { method: "PATCH", body: JSON.stringify(body) }, V_LEGACY);
    return;
  } catch (error) {
    if (!(error instanceof NotionError)) throw error;
    /* 새 데이터 소스 모델: 환경변수에 데이터 소스 id 가 들어 있을 수 있어 두 길을 모두 시도합니다. */
    let dsId: string | null = null;
    try {
      dsId = await resolveDataSourceId(databaseId);
    } catch {
      dsId = null;
    }
    await request(`/data_sources/${dsId ?? databaseId}`, { method: "PATCH", body: JSON.stringify(body) }, V_DATA_SOURCE);
  }
}

/** A55: 이미 있는 select 선택지를 이름·노션 색 그대로 읽어 옵니다(색을 잃지 않고 더하려고). */
async function readSelectOptions(
  databaseId: string,
  name: string,
): Promise<{ name: string; color?: string }[] | null> {
  type Property = { type?: string; select?: { options?: { name?: string; color?: string }[] } };
  const read = async (version: string, path: string) =>
    request<{ properties?: Record<string, Property> }>(path, {}, version);
  let body: Awaited<ReturnType<typeof read>>;
  try {
    body = await read(V_LEGACY, `/databases/${databaseId}`);
  } catch (error) {
    if (!(error instanceof NotionError)) throw error;
    const dsId = await resolveDataSourceId(databaseId);
    body = await read(V_DATA_SOURCE, `/data_sources/${dsId}`);
  }
  const property = body.properties?.[name];
  if (!property) return null;
  return (property.select?.options ?? [])
    .map((option) => ({ name: option.name ?? "", color: option.color }))
    .filter((option) => Boolean(option.name));
}

/**
 * A40: 일정 색을 기기 사이에서 나누려면 Calendar DB 에 `색` select 속성이 있어야 합니다.
 *
 * A55: 속성이 이미 있어도 **빠진 선택지가 있으면 더합니다** — 색 이름을 `색 1`~`색 9`
 * 로 바꿔 쓰기 때문입니다. 기존 선택지(예전 `회색`·`파랑` 등)는 이름과 노션 색을 그대로
 * 두고 뒤에 새 이름만 붙이므로, 예전 일정의 색값이 사라지지 않습니다.
 */
export async function ensureSelectProperty(
  databaseId: string,
  name: string,
  options: string[],
): Promise<"exists" | "created" | "updated"> {
  const schema = await retrieveDatabaseSchema(databaseId);
  const property = schema.find((item) => item.name === name);

  if (property) {
    const current = await readSelectOptions(databaseId, name);
    const have = new Set((current ?? []).map((option) => option.name));
    const missing = options.filter((option) => !have.has(option));
    if (missing.length === 0 || current === null) return "exists";
    await patchSchema(databaseId, {
      properties: {
        [name]: { select: { options: [...current, ...missing.map((option) => ({ name: option }))] } },
      },
    });
    return "updated";
  }

  const body = {
    properties: {
      [name]: {
        select: { options: options.map((option) => ({ name: option })) },
      },
    },
  };
  await patchSchema(databaseId, body);
  return "created";
}

export async function archivePage(pageId: string): Promise<void> {
  try {
    await request(`/pages/${pageId}`, {
      method: "PATCH",
      body: JSON.stringify({ archived: true }),
    });
  } catch (error) {
    if (!(error instanceof NotionError) || error.status !== 400) throw error;
    await request(`/pages/${pageId}`, {
      method: "PATCH",
      body: JSON.stringify({ in_trash: true }),
    });
  }
}

export interface DatabaseProbe {
  ok: boolean;
  message: string;
}

/* ─────────────────────── A5: page body (blocks) ─────────────────────── */

export interface NotionBlock {
  id: string;
  type: string;
  has_children?: boolean;
  archived?: boolean;
  paragraph?: { rich_text?: NotionRichText[] };
  [key: string]: unknown;
}

function blockPlainText(block: NotionBlock): string {
  const items = block.paragraph?.rich_text ?? [];
  return items.map((item) => item.plain_text ?? item.text?.content ?? "").join("");
}

function paragraphBlock(text: string): Record<string, unknown> {
  const items: Record<string, unknown>[] = [];
  for (let i = 0; i < Math.max(text.length, 1); i += 1900) {
    items.push({ type: "text", text: { content: text.slice(i, i + 1900) } });
  }
  return { object: "block", type: "paragraph", paragraph: { rich_text: items } };
}

/** Every direct child block of a page, following `has_more`. */
export async function listBlockChildren(blockId: string): Promise<NotionBlock[]> {
  const blocks: NotionBlock[] = [];
  let cursor: string | null = null;
  do {
    const query: string = new URLSearchParams({ page_size: "100", ...(cursor ? { start_cursor: cursor } : {}) }).toString();
    const body: { results?: NotionBlock[]; has_more?: boolean; next_cursor?: string | null } = await request(
      `/blocks/${blockId}/children?${query}`,
    );
    blocks.push(...(body.results ?? []));
    cursor = body.has_more ? body.next_cursor ?? null : null;
  } while (cursor);
  return blocks;
}

async function deleteBlock(blockId: string): Promise<void> {
  await request(`/blocks/${blockId}`, { method: "DELETE" });
}

/** A135(C-03): 새로 붙인 블록 id 를 돌려줍니다 — 뒤이은 옛 블록 삭제에서 "새로 붙인 것"을 지우지 않기 위해. */
async function appendBlocks(pageId: string, children: Record<string, unknown>[]): Promise<string[]> {
  const createdIds: string[] = [];
  for (let i = 0; i < children.length; i += 50) {
    const result = await request<{ results?: { id?: string }[] }>(`/blocks/${pageId}/children`, {
      method: "PATCH",
      body: JSON.stringify({ children: children.slice(i, i + 50) }),
    });
    for (const block of result?.results ?? []) {
      if (block && typeof block.id === "string") createdIds.push(block.id);
    }
  }
  return createdIds;
}

export interface PageBody {
  /** Editable text: paragraph blocks joined with newlines. */
  text: string;
  /** Block types that stay untouched (toggles, lists, headings, …). */
  preserved: string[];
  paragraphCount: number;
}

/**
 * Reads a page body. Only top-level `paragraph` blocks are editable text; every
 * other block (toggle, list, heading, image …) is left untouched by a write.
 */
export async function readPageBody(pageId: string): Promise<PageBody> {
  const blocks = await listBlockChildren(pageId);
  const paragraphs = blocks.filter((block) => block.type === "paragraph" && !block.archived);
  const preserved = [...new Set(blocks.filter((block) => block.type !== "paragraph").map((block) => block.type))];
  const text = paragraphs.map(blockPlainText).join("\n").replace(/\n+$/, "");
  return { text, preserved, paragraphCount: paragraphs.length };
}

/**
 * Replaces the editable paragraphs of a page body.
 *
 * Safe by design: blocks of every other type are never touched, so a toggle or list inside the
 * page keeps its children and formatting.
 *
 * A135(C-03): **새 문단을 먼저 붙이고 옛 문단을 나중에 지웁니다** — 예전에는 "문단 전부 삭제 → 추가"라
 * 그 사이에 다른 쓰기가 끼거나 삭제가 중간에 끊기면 앞줄이 유실됐습니다. 이제 추가가 실패해도 옛 본문이
 * 그대로 남고, 삭제 대상은 읽어 둔 옛 문단 id 뿐이라 새로 붙인 문단(또는 다른 쓰기가 붙인 문단)은 지우지
 * 않습니다. 삭제는 8개씩 병렬로 합니다.
 */
export async function replacePageBody(pageId: string, text: string): Promise<PageBody> {
  const before = await readPageBody(pageId);
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === "") lines.pop();

  const existing = (await listBlockChildren(pageId)).filter((block) => block.type === "paragraph" && !block.archived);
  const oldIds = new Set(existing.map((block) => block.id));

  /* 1) 새 문단 먼저 추가 */
  const newIds = lines.length > 0 ? await appendBlocks(pageId, lines.map(paragraphBlock)) : [];
  const protect = new Set(newIds);

  /* 2) 옛 문단 id 중 새로 붙인 것을 뺀 나머지만 삭제(8개씩 병렬) */
  const toDelete = [...oldIds].filter((id) => !protect.has(id));
  for (let i = 0; i < toDelete.length; i += 8) {
    await Promise.all(toDelete.slice(i, i + 8).map((id) => deleteBlock(id)));
  }

  /* 3) 삭제가 일부 실패했거나 경합으로 남은 옛 문단만 다시 정리(새 id 는 건드리지 않음, 최대 2패스) */
  for (let pass = 0; pass < 2 && toDelete.length > 0; pass += 1) {
    const blocks = await listBlockChildren(pageId);
    const left = blocks.filter(
      (block) => block.type === "paragraph" && !block.archived && oldIds.has(block.id) && !protect.has(block.id),
    );
    if (left.length === 0) break;
    for (let i = 0; i < left.length; i += 8) {
      await Promise.all(left.slice(i, i + 8).map((block) => deleteBlock(block.id)));
    }
  }
  return { text: lines.join("\n"), preserved: before.preserved, paragraphCount: lines.length };
}

/**
 * A45: 본문 문서(서식 있는 일기·메모)를 페이지 블록으로 저장합니다.
 *
 * 같은 모양(블록 수·종류가 같은 순서)이면 바뀐 블록만 PATCH 하고, 모양이 달라졌을 때만
 * 앞서 쓰던 블록을 지우고 새로 붙입니다. 이미지·토글처럼 우리가 다루지 않는 블록은
 * 건드리지 않습니다.
 */
/**
 * A126: 자식을 거느리는 블록(표의 table_row · 토글의 children)만 자식을 읽어 붙입니다.
 * API 호출 수가 폭증하지 않게 `has_children && (table | toggle)` 인 블록만 순서대로 조회합니다.
 */
const DOC_CHILD_BLOCK_TYPES = new Set(["table", "toggle"]);

async function attachDocChildren(blocks: NotionBlock[]): Promise<NotionBlock[]> {
  const out: NotionBlock[] = [];
  for (const block of blocks) {
    if (block.has_children && DOC_CHILD_BLOCK_TYPES.has(String(block.type))) {
      try {
        const children = await listBlockChildren(block.id);
        out.push({ ...block, __docChildren: children } as NotionBlock);
        continue;
      } catch {
        /* 자식을 못 읽으면 블록 본체만이라도 그대로 둡니다. */
      }
    }
    out.push(block);
  }
  return out;
}

export async function writeDocBlocks(pageId: string, doc: Doc): Promise<void> {
  const blocks = await listBlockChildren(pageId);
  const managed = blocks.filter((block) => !block.archived && MANAGED_BLOCK_TYPES.has(String(block.type)));
  const enriched = await attachDocChildren(managed);
  const parsed = enriched
    .map((raw) => ({ raw, block: blockFromNotion(raw) }))
    .filter((item): item is { raw: NotionBlock; block: DocBlock } => item.block !== null);

  const stamp = stampBlock(doc);
  const target: DocBlock[] = [...(stamp ? [stamp] : []), ...doc.blocks];
  const sameShape =
    parsed.length === target.length &&
    parsed.every((item, index) => {
      const next = target[index]!;
      return String(item.raw.type) === notionTypeOf(next) && !!item.block;
    });

  if (sameShape) {
    let rebuild = false;
    for (let index = 0; index < target.length; index += 1) {
      const current = parsed[index]!.block;
      const next = target[index]!;
      if (blockSignature(current) === blockSignature(next)) continue;
      /* A126: 표·토글 children 은 노션 PATCH 로 바꿀 수 없어 바뀜을 감지하면 통째로 다시 만듭니다. */
      if (blockHasChildren(current) || blockHasChildren(next)) {
        rebuild = true;
        break;
      }
      const payload = blockPayload(next) as Record<string, unknown>;
      const type = String(payload.type);
      const body = { ...(payload[type] as Record<string, unknown>) };
      await request(`/blocks/${parsed[index]!.raw.id}`, { method: "PATCH", body: JSON.stringify({ [type]: body }) });
    }
    if (!rebuild) return;
  }

  /* A135(C-03): 통째로 다시 만들 때도 "새 블록 먼저 추가 → 옛 블록 삭제(새 id 제외)" —
     추가가 중간에 끊겨도 옛 본문이 남고, 옛 id 만 지워 다른 쓰기가 붙인 블록은 건드리지 않습니다. */
  const oldIds = parsed.map((item) => item.raw.id);
  const newIds = new Set(await appendBlocks(pageId, blocksFromDoc(doc)));
  const toDelete = oldIds.filter((id) => !newIds.has(id));
  for (let index = 0; index < toDelete.length; index += 8) {
    await Promise.all(toDelete.slice(index, index + 8).map((id) => deleteBlock(id)));
  }
}

/** 연결된 페이지 본문을 문서로 읽습니다(우리가 다루는 블록만). */
export async function readDocBlocks(pageId: string): Promise<{ blocks: NotionBlock[]; preserved: string[] }> {
  const blocks = await listBlockChildren(pageId);
  const preserved = [...new Set(blocks.filter((block) => !block.archived && !MANAGED_BLOCK_TYPES.has(String(block.type))).map((block) => String(block.type)))];
  const enriched = await attachDocChildren(blocks.filter((block) => !block.archived));
  return { blocks: enriched, preserved };
}

/**
 * A45: 노션에서 지운 속성은 보내지 않습니다.
 *
 * 사용자가 노션에서 더 이상 쓰지 않는 열을 지우면, 예전에는 그 속성을 담은 PATCH 가
 * 400 으로 거절되어 저장 자체가 실패했습니다. 지금은 DB 스키마를 잠시(10분) 기억해 두고,
 * 스키마에 없는 속성만 조용히 빼고 보냅니다. 스키마를 읽지 못하면 하나도 빼지 않습니다(안전한 쪽).
 */
const schemaCache = new Map<string, { at: number; props: Map<string, DatabaseSchemaProperty> }>();
const SCHEMA_TTL = 10 * 60 * 1000;

async function cachedSchemaMap(databaseId: string): Promise<Map<string, DatabaseSchemaProperty> | null> {
  const cached = schemaCache.get(databaseId);
  if (cached && Date.now() - cached.at < SCHEMA_TTL) return cached.props;
  try {
    const schema = await retrieveDatabaseSchema(databaseId);
    const props = new Map<string, DatabaseSchemaProperty>();
    for (const property of schema) props.set(property.name, property);
    if (props.size === 0) return null;
    schemaCache.set(databaseId, { at: Date.now(), props });
    return props;
  } catch {
    return cached?.props ?? null;
  }
}

/** 스키마를 다시 읽게 합니다 — 노션에서 열을 지운 직후처럼 기억이 낡았을 때. */
export function clearSchemaCache(databaseId: string): void {
  schemaCache.delete(databaseId);
}

/** 보낼 속성에서 지금 스키마에 없는 것만 빼내고, status 속성에 없는 선택지면 안전하게 대체합니다. */
export async function prunedProperties(databaseId: string, properties: Record<string, unknown>): Promise<Record<string, unknown>> {
  const props = await cachedSchemaMap(databaseId);
  if (!props) return properties;
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(properties)) {
    const def = props.get(name);
    if (!def) continue;
    // Notion status properties reject unknown option names with 400 (cannot auto-create via API).
    if (
      def.type === "status" &&
      def.options &&
      def.options.length > 0 &&
      value &&
      typeof value === "object" &&
      "status" in (value as Record<string, unknown>)
    ) {
      const statusObj = (value as { status?: { name?: string } }).status;
      const wanted = statusObj?.name;
      if (wanted && !def.options.includes(wanted)) {
        if (wanted === "진행 중") {
          const fallback = def.options.includes("미완료")
            ? "미완료"
            : def.options.includes("시작 전")
              ? "시작 전"
              : null;
          if (fallback) {
            out[name] = { status: { name: fallback } };
          }
          continue;
        }
        if (wanted === "미완료" && def.options.includes("시작 전")) {
          out[name] = { status: { name: "시작 전" } };
          continue;
        }
      }
    }
    out[name] = value;
  }
  return out;
}

/**
 * Lightweight connection check for one database (metadata only, no rows).
 * Used by `/api/status` so the UI can tell which of the five DBs are wired.
 */
export async function probeDatabase(databaseId: string): Promise<DatabaseProbe> {
  if (!databaseId.trim()) return { ok: false, message: "DB ID가 비어 있어 연결되지 않았습니다." };
  try {
    await request(`/databases/${databaseId}`, {}, V_LEGACY);
    return { ok: true, message: "연결됨" };
  } catch (error) {
    // Databases migrated to the data-source model answer 400 on the legacy endpoint.
    if (error instanceof NotionError && error.status === 400) {
      try {
        await request(`/databases/${databaseId}`, {}, V_DATA_SOURCE);
        return { ok: true, message: "연결됨" };
      } catch (fallback) {
        return { ok: false, message: messageOf(fallback) };
      }
    }
    return { ok: false, message: messageOf(error) };
  }
}

function messageOf(error: unknown): string {
  if (error instanceof NotionError) return error.message;
  return "Notion 연결을 확인하지 못했습니다.";
}

export function isNotionPageId(value: string): boolean {
  return /^[0-9a-f]{32}$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/* ───────────────── A10: real photo storage (Notion File Upload) ───────────────── */

/**
 * Uploads one image to Notion and returns the `file_upload` id.
 *
 * The id — not a URL — is what a page keeps: when the record is read again Notion hands
 * out a fresh signed URL, so the photo still shows after a reload. Notion's own limits
 * apply (5 MB per file on a free workspace), and the integration needs the
 * "Insert content" capability.
 */
export async function uploadFileToNotion(
  filename: string,
  contentType: string,
  data: ArrayBuffer,
): Promise<{ id: string; url: string | null }> {
  const token = notionToken();
  if (!token) throw new NotionError("NOTION_TOKEN 이 설정되지 않았습니다.", 503, "missing_token");

  const created = await request<{ id?: string; upload_url?: string }>("/file_uploads", {
    method: "POST",
    body: JSON.stringify({ filename, content_type: contentType }),
  });
  const id = created.id;
  if (!id) throw new NotionError("Notion 파일 업로드를 시작하지 못했습니다.", 502, "upload_not_started");

  const form = new FormData();
  form.append("file", new Blob([data], { type: contentType }), filename);
  const sent = await fetch(`${API}/file_uploads/${id}/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Notion-Version": V_LEGACY },
    body: form,
    cache: "no-store",
  });
  if (!sent.ok) {
    let message = `Notion 파일 전송에 실패했습니다 (${sent.status})`;
    try {
      const body = (await sent.json()) as { message?: string };
      message = body.message ?? message;
    } catch {
      /* keep default */
    }
    if (sent.status === 401 || sent.status === 403) {
      message = "Notion 통합에 파일 업로드 권한(콘텐츠 삽입)이 없습니다. 통합 설정을 확인해 주세요.";
    }
    throw new NotionError(message, sent.status, "upload_failed");
  }
  return { id, url: created.upload_url ?? null };
}
