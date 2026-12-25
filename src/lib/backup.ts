/**
 * A122: 데이터 백업 (JSON 저장) — 지금 앱이 들고 있는 5개 DB 데이터와 설정·회고를
 * 한 파일(`my-diary-backup-YYYY-MM-DD.json`)로 내려받습니다. 노션에는 아무것도 쓰지 않습니다.
 */
import type { AllData } from "./types";

export interface BackupPayload {
  app: "my-diary";
  version: 1;
  exportedAt: string;
  data: AllData;
  settings?: unknown;
  reviews?: unknown;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** `my-diary-backup-YYYY-MM-DD.json` — 이 기기의 지역 날짜 기준. */
export function backupFileName(date: Date = new Date()): string {
  return `my-diary-backup-${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}.json`;
}

export function buildBackupPayload(input: {
  data: AllData;
  settings?: unknown;
  reviews?: unknown;
  exportedAt?: Date;
}): BackupPayload {
  const at = input.exportedAt ?? new Date();
  const data: AllData = {
    calendar: input.data.calendar ?? [],
    projects: input.data.projects ?? [],
    routines: input.data.routines ?? [],
    binder: input.data.binder ?? [],
    archive: input.data.archive ?? [],
  };
  return {
    app: "my-diary",
    version: 1,
    exportedAt: at.toISOString(),
    data,
    ...(input.settings !== undefined ? { settings: input.settings } : {}),
    ...(input.reviews !== undefined ? { reviews: input.reviews } : {}),
  };
}

export function serializeBackup(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

/** 브라우저 Blob 다운로드 — 노션 호출 없음. */
export function downloadBackup(payload: BackupPayload, date: Date = new Date()): void {
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof Blob === "undefined") return;
  const blob = new Blob([serializeBackup(payload)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = backupFileName(date);
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
