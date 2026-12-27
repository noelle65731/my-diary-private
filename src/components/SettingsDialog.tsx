"use client";

import { useState } from "react";
import { useData } from "@/state/store";
import { buildBackupPayload, downloadBackup } from "@/lib/backup";
import {
  useSettings,
  DEFAULT_SETTINGS,
  FONT_STEPS,
  fontSizeToPx,
  THEME_OPTIONS,
  FONT_OPTIONS,
  DENSITY_OPTIONS,
  type CalendarViewKey,
  type DensityKey,
  type AppearanceKey,
  type DoneDateBasis,
  type FontKey,
  type ThemeKey,
  type TimeFormatKey,
  type ArchiveViewKey,
} from "@/state/settings";
import { useUi } from "@/state/ui";
import { usePrivacy } from "@/state/privacy";
import { Modal, Segmented, Toggle } from "@/components/common/primitives";
import { cn } from "@/lib/utils";
import { ARCHIVE_KINDS } from "@/lib/types";
import { cleanArchiveKind, useArchiveKinds } from "@/state/archive-kinds";
import { CATEGORY_COLOR_CHOICES, useCategoryColors } from "@/state/category-colors";
import { useCategoryOptions } from "@/state/categories";
import { DB_ENV_KEYS, DB_LABELS, DB_ORDER, DB_PURPOSES, DB_SETUP_STEPS, KIT_VERSION } from "@/lib/db-meta";
import { TASK_DATE_ORDER_LABELS, type TaskDateOrder } from "@/lib/order";
import { WallpaperSettingsSection } from "@/components/WallpaperSettingsSection";
import { ReminderPresetsSettingsSection } from "@/components/ReminderPresetsSettingsSection";

const SECTIONS = [
  { key: "look", label: "모양" },
  { key: "calendar", label: "캘린더" },
  { key: "projects", label: "프로젝트" },
  { key: "categories", label: "분류 · 색" },
  { key: "privacy", label: "프라이버시" },
  { key: "binder", label: "바인더" },
  { key: "archive", label: "아카이브" },
  { key: "reminder", label: "알림" },
  { key: "widget", label: "위젯" },
  { key: "connect", label: "연결" },
] as const;

type SectionKey = (typeof SECTIONS)[number]["key"];

const ENV_LIST = [
  { key: "NOTION_TOKEN", label: "Notion 통합 토큰", required: true },
  { key: DB_ENV_KEYS.calendar, label: "캘린더 DB" },
  { key: DB_ENV_KEYS.projects, label: "프로젝트 DB" },
  { key: DB_ENV_KEYS.routines, label: "루틴 DB" },
  { key: DB_ENV_KEYS.binder, label: "일기·노트 DB" },
  { key: DB_ENV_KEYS.archive, label: "아카이브 DB" },
  { key: "DIARY_PASSWORD", label: "접속 비밀번호 (선택)" },
];

export function SettingsDialog() {
  const { settingsOpen, setSettingsOpen } = useUi();
  const { settings, set, reset, removeCategory, addCategory } = useSettings();
  const { status, demo, refresh, logout, data } = useData();
  /** A119: 자물쇠(프라이버시) — 프라이버시 모드와 보여 줄 분류는 이 기기에만 저장됩니다. */
  const privacy = usePrivacy();
  /** A19: 분류별 기본 색을 직접 고르는 팔레트. */
  const categoryOptions = useCategoryOptions();
  const { colorOf, setColor, resetAll } = useCategoryColors();
  /** A104: 아카이브 분류 — 기본 5종 + 사용자가 더한 것 + 기록이 쓰는 것. */
  const { kinds: archiveKinds, addKind, removeKind } = useArchiveKinds();
  const [kindDraft, setKindDraft] = useState("");
  /** A122: 분류 · 색 탭에서 새 분류를 더하는 입력. */
  const [categoryDraft, setCategoryDraft] = useState("");
  /** A122: 전체 설정 초기화 2단계 확인. */
  const [confirmReset, setConfirmReset] = useState(false);
  const [section, setSection] = useState<SectionKey>("look");

  /** A122: 지금 앱이 들고 있는 5개 DB 데이터 + 설정·회고를 JSON으로 내려받습니다(노션 쓰기 0건). */
  const saveBackup = () => {
    let storedSettings: unknown = undefined;
    let storedReviews: unknown = undefined;
    try {
      const rawSettings = window.localStorage.getItem("my-diary:settings:v1");
      if (rawSettings) storedSettings = JSON.parse(rawSettings);
      const rawReviews = window.localStorage.getItem("my-diary:reviews:v1");
      if (rawReviews) storedReviews = JSON.parse(rawReviews);
    } catch {
      /* 읽을 수 있는 것만 담습니다 */
    }
    const payload = buildBackupPayload({ data, settings: storedSettings ?? settings, reviews: storedReviews, exportedAt: new Date() });
    downloadBackup(payload);
  };

  return (
    <Modal
      open={settingsOpen}
      onClose={() => setSettingsOpen(false)}
      title="설정"
      subtitle="노션으로 자동 동기화됩니다 — 글자 크기 · 화면 밀도 · 화면 밝기 · 프라이버시 분류는 이 기기에만 저장"
      size="lg"
      bodyClassName="!px-0 !py-0"
    >
      <div className="flex min-h-[340px] flex-col sm:flex-row">
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-paper-300/70 px-3 py-2 sm:w-[9.5rem] sm:flex-col sm:border-b-0 sm:border-r sm:py-3">
          {SECTIONS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              className={cn(
                "flex-none rounded-lg px-2.5 py-1.5 text-left text-[calc(15px*var(--fs))] transition",
                section === item.key ? "bg-ink-900 text-paper-50" : "text-ink-600 hover:bg-paper-100",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {section === "look" ? (
            <>
              <div>
                <div className="mb-2 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] font-medium text-ink-800">글자 크기</p>
                  <span className="text-[calc(14px*var(--fs))] text-ink-400">
                    {settings.fontSize} / {FONT_STEPS} · {fontSizeToPx(settings.fontSize).toFixed(1)}px
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={FONT_STEPS}
                  step={1}
                  value={settings.fontSize}
                  onChange={(event) => set("fontSize", Number(event.target.value))}
                  className="w-full accent-ink-900"
                />
                <div className="mt-1 flex justify-between text-[calc(12px*var(--fs))] text-ink-300">
                  <span>더 작게</span>
                  <span>{DEFAULT_SETTINGS.fontSize}단계가 기본</span>
                  <span>더 크게</span>
                </div>
                <div className="mt-3 rounded-xl border border-paper-300 bg-paper-50 px-3 py-2.5">
                  <p className="serif text-[calc(16px*var(--fs))] text-ink-900">오늘의 기록</p>
                  <p className="mt-0.5 text-[calc(15px*var(--fs))] leading-relaxed text-ink-600">
                    이 크기로 일기와 목록이 보입니다. 눈이 편한 단계를 골라 주세요.
                  </p>
                </div>
              </div>
              {/* A104(RowDay P1-5): 화면 밝기 — 밝게 / 어둡게 / 기기 설정 따르기. 기기별로 저장됩니다. */}
              <div data-appearance-options="true">
                <p className="label">화면 밝기</p>
                <Segmented<AppearanceKey>
                  value={settings.appearance}
                  onChange={(value) => set("appearance", value)}
                  size="sm"
                  options={[
                    { value: "light", label: "밝게" },
                    { value: "dark", label: "어둡게" },
                    { value: "auto", label: "기기 설정 따르기" },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  어둡게를 고르면 바탕·카드·글자가 어두운 톤으로 바뀝니다. 이 설정은 기기별로 저장됩니다.
                </p>
              </div>
              {/* A48: 색감 테마 다섯 가지 — 도트로 미리 봅니다. */}
              <div data-theme-options="true">
                <div className="mb-2 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] font-medium text-ink-800">색감 테마</p>
                  <span className="text-[calc(14px*var(--fs))] text-ink-400" data-theme-label="true">
                    {/* A135(W-04): 예전 톤 값(tone·sage·mono)으로 저장된 설정도 빈칸 대신 비비드로 보여 줍니다. */}
                    {THEME_OPTIONS.find((option) => option.value === settings.theme)?.label ?? THEME_OPTIONS[0]?.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {THEME_OPTIONS.map((option) => {
                    const active = settings.theme === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        data-theme-option={option.value}
                        aria-pressed={active}
                        onClick={() => set("theme", option.value as ThemeKey)}
                        className={cn(
                          "flex flex-col items-start gap-1.5 rounded-xl border px-2.5 py-2 text-left transition",
                          active ? "border-ink-900 bg-white ring-1 ring-ink-900" : "border-paper-300 bg-white/70 hover:border-paper-400",
                        )}
                      >
                        <span className="flex items-center gap-1" aria-hidden>
                          {option.dots.map((dot) => (
                            <span key={dot} className="h-[13px] w-[13px] rounded-full ring-1 ring-black/10" style={{ backgroundColor: dot }} />
                          ))}
                          <span className="ml-0.5 h-[13px] w-[13px] rounded-full ring-1 ring-black/10" style={{ backgroundColor: option.canvas }} />
                        </span>
                        <span className="text-[calc(14.5px*var(--fs))] font-medium leading-tight text-ink-900">{option.label}</span>
                        <span className="text-[calc(12.5px*var(--fs))] leading-none text-ink-400">{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  어느 테마를 골라도 일정 막대·할 일·프로젝트 색은 바탕과 또렷하게 구분되도록 맞췄습니다.
                </p>
              </div>

              {/* A48: 글꼴 세 가지 — 미리보기 글자가 그 글꼴로 보입니다. */}
              <div data-font-options="true">
                <p className="label">글꼴</p>
                <div className="grid grid-cols-3 gap-2">
                  {FONT_OPTIONS.map((option) => {
                    const active = settings.font === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        data-font-option={option.value}
                        aria-pressed={active}
                        onClick={() => set("font", option.value as FontKey)}
                        className={cn(
                          "flex flex-col items-start gap-1 rounded-xl border px-2.5 py-2 text-left transition",
                          active ? "border-ink-900 bg-white ring-1 ring-ink-900" : "border-paper-300 bg-white/70 hover:border-paper-400",
                        )}
                      >
                        <span className="truncate text-[calc(16px*var(--fs))] text-ink-900" style={{ fontFamily: option.family }}>
                          {option.sample}
                        </span>
                        <span className="text-[calc(13px*var(--fs))] leading-tight text-ink-600">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* A48: 화면 밀도 — 노트북에서는 촘촘히, 폰에서는 여유롭게. */}
              <div data-density-options="true">
                <p className="label">화면 밀도</p>
                <Segmented<DensityKey>
                  value={settings.density}
                  onChange={(value) => set("density", value)}
                  size="sm"
                  options={DENSITY_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  촘촘히를 고르면 카드·날짜 칸의 세로 여백과 글줄 간격이 줄어 한 화면에 더 많이 담깁니다.
                </p>
              </div>

              <div className="rounded-xl border border-paper-300 bg-paper-50/60 px-3 py-2.5 text-[calc(14.5px*var(--fs))] leading-relaxed text-ink-500">
                이 기기에만 저장되어 PC·폰·태블릿마다 따로 유지되는 항목: <b className="text-ink-700">글자 크기 · 화면 밀도 · 화면 밝기 · 프라이버시 분류(프라이버시 모드와 보여 줄 분류)</b>.
                색감·글꼴·시간 표기·알림 등 나머지 설정은 노션으로 자동 동기화됩니다.
              </div>
              {confirmReset ? (
                <div
                  role="alertdialog"
                  aria-label="전체 설정 초기화 확인"
                  data-reset-confirm="true"
                  className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5"
                >
                  <p className="text-[calc(14.5px*var(--fs))] font-semibold text-rose-700">모든 설정을 기본값으로 되돌릴까요?</p>
                  <p className="mt-0.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-500">
                    글자 크기·색감·테마를 포함한 모든 설정이 처음 값으로 돌아갑니다. 노션의 기록 데이터는 바뀌지 않습니다.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      data-reset-confirm-ok="true"
                      onClick={() => {
                        reset();
                        setConfirmReset(false);
                      }}
                      className="btn-primary btn-xs"
                    >
                      정말 초기화
                    </button>
                    <button type="button" onClick={() => setConfirmReset(false)} className="btn-outline btn-xs">
                      취소
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  data-reset-settings="true"
                  onClick={() => setConfirmReset(true)}
                  className="btn-outline btn-xs"
                  title={`기본값 ${DEFAULT_SETTINGS.fontSize}단계`}
                >
                  전체 설정 초기화
                </button>
              )}
            </>
          ) : null}

          {section === "calendar" ? (
            <>
              <div>
                <p className="label">기본 보기</p>
                <Segmented<CalendarViewKey>
                  value={settings.calendarDefaultView}
                  onChange={(value) => set("calendarDefaultView", value)}
                  size="sm"
                  options={[
                    { value: "year", label: "연" },
                    { value: "month", label: "월" },
                    { value: "week", label: "주" },
                    { value: "three", label: "3일" },
                    { value: "day", label: "일" },
                    { value: "habit", label: "루틴" },
                  ]}
                />
              </div>
              {/* A48: 시간 표기 — 캘린더·프로젝트·바인더의 시간이 모두 이 설정을 따릅니다. */}
              <div data-time-format="true">
                <div className="mb-1 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] text-ink-800">시간 표기</p>
                  <span className="text-[calc(14px*var(--fs))] tabular-nums text-ink-400">
                    {settings.timeFormat === "ampm" ? "오후 2:30" : "14:30"}
                  </span>
                </div>
                <Segmented<TimeFormatKey>
                  value={settings.timeFormat}
                  onChange={(value) => set("timeFormat", value)}
                  size="sm"
                  options={[
                    { value: "24", label: "24시간제" },
                    { value: "ampm", label: "오전·오후" },
                  ]}
                />
              </div>
              <div>
                <p className="label">한 주의 시작</p>
                <Segmented<"1" | "0">
                  value={String(settings.weekStartsOn) as "1" | "0"}
                  onChange={(value) => set("weekStartsOn", value === "0" ? 0 : 1)}
                  size="sm"
                  options={[
                    { value: "1", label: "월요일" },
                    { value: "0", label: "일요일" },
                  ]}
                />
              </div>
              <Toggle checked={settings.showWeekends} onChange={(value) => set("showWeekends", value)} label="주말 표시" description="주간·3일 보기에서 토·일을 접습니다" />
              {/* A42: 주간·3일 `일정` 목록에 하루 몇 개까지 보여 줄지 — 넘치는 일정은 +N개 더 보기로 접힙니다. */}
              <div data-week-day-items="true">
                <div className="mb-1 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] text-ink-800">주간 하루 일정 표시 개수</p>
                  <span className="text-[calc(14px*var(--fs))] text-ink-400">{settings.weekDayItems}개</span>
                </div>
                <Segmented<"3" | "4" | "5" | "6" | "7">
                  value={String(settings.weekDayItems) as "3" | "4" | "5" | "6" | "7"}
                  onChange={(value) => set("weekDayItems", Number(value) as 3 | 4 | 5 | 6 | 7)}
                  size="sm"
                  options={[
                    { value: "3", label: "3" },
                    { value: "4", label: "4" },
                    { value: "5", label: "5" },
                    { value: "6", label: "6" },
                    { value: "7", label: "7" },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  주간·3일 보기의 하루 `일정` 목록에 이 개수까지만 보여 줍니다. 넘치는 일정은 ‘+N개 더 보기’로 접히고, 두 날 이상 이어지는 일정은 위 연결 막대에 늘 보입니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="label">시작 시각</span>
                  <select
                    className="input"
                    value={settings.weekStartHour}
                    onChange={(event) => set("weekStartHour", Number(event.target.value))}
                  >
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={i}>
                        {String(i).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="label">끝 시각</span>
                  <select
                    className="input"
                    value={settings.weekEndHour}
                    onChange={(event) => set("weekEndHour", Number(event.target.value))}
                  >
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={i}>
                        {String(i).padStart(2, "0")}:00
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div>
                <p className="label">월간 하루 표시</p>
                <Segmented<"3" | "4" | "5">
                  value={String(settings.monthDayItems) as "3" | "4" | "5"}
                  onChange={(value) => set("monthDayItems", Number(value) as 3 | 4 | 5)}
                  size="sm"
                  options={[
                    { value: "3", label: "3개" },
                    { value: "4", label: "4개" },
                    { value: "5", label: "5개" },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  월간 달력의 하루 칸에 제목을 보여 줄 항목 수입니다. 넘치는 항목은 ‘할 일 N’·‘+N 더’로 접히고, 누르면 그 날짜 전체
                  목록이 열립니다.
                </p>
              </div>
              {/* A119: `처음부터 숨긴 항목 표시`(calendarShowHidden)는 자물쇠의 `숨긴 항목 가리기` 하나로 통합했습니다 —
                  자물쇠를 끄면 숨긴 항목도 보이고, 켜면 모든 보기에서 가려집니다. */}
              {/* A104(RowDay P1-4) → A119: 월간 보기 날짜 옆까지 음력 1일·15일 — 음 11.15 */}
              <Toggle
                checked={settings.showLunar}
                onChange={(value) => set("showLunar", value)}
                label="음력 날짜 (1일·15일)"
                description="주간·3일·일간 머리글과 월간 보기 날짜 옆에 음력 1일과 15일만 작게 보여 줍니다"
              />
              {/* A122: 미룬 횟수 보기 — 프로젝트 설정에서 캘린더 설정으로 옮겼습니다. */}
              <Toggle
                checked={settings.showDeferCount}
                onChange={(value) => set("showDeferCount", value)}
                label="미룬 횟수 보기"
                description="주간 패널 ‘밀린 할 일’에 ‘N번 미뤘어요’ 배지를 보여 줍니다"
              />
            </>
          ) : null}

          {section === "categories" ? (
            <div className="space-y-4" data-categories-section="true">
              <div data-category-colors="true">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <p className="text-[calc(15px*var(--fs))] font-medium text-ink-800">분류 색깔</p>
                  <button type="button" onClick={resetAll} className="btn-ghost btn-xs">
                    모두 기본색
                  </button>
                </div>
                <p className="mb-2 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  일정·할 일·루틴에 함께 쓰이는 분류 색입니다. 지금 고른 색감 테마의 9색 중에서 고르고, 테마를 바꾸면 그 테마의 같은 번호 색으로 함께 바뀝니다. 일정 하나에 따로 고른 색이 있으면 그 색이 먼저 나옵니다.
                </p>
                <ul className="space-y-2">
                  {categoryOptions.map((category) => {
                    const current = colorOf(category);
                    const custom = settings.customCategories.includes(category);
                    return (
                      <li key={category} className="rounded-xl border border-paper-300 bg-white px-2.5 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[calc(15px*var(--fs))] font-medium text-ink-900">{category}</span>
                            {custom ? (
                              <span className="flex-none rounded-full bg-paper-200 px-1.5 py-[1px] text-[calc(11.5px*var(--fs))] text-ink-500">내 분류</span>
                            ) : null}
                          </span>
                          <span className="flex flex-none items-center gap-1">
                            {current === "default" ? (
                              <span className="text-[calc(13px*var(--fs))] text-ink-400">기본색</span>
                            ) : (
                              <button type="button" onClick={() => setColor(category, "default")} className="btn-ghost btn-xs">
                                기본색으로
                              </button>
                            )}
                            {custom ? (
                              <button
                                type="button"
                                onClick={() => removeCategory(category)}
                                className="px-1 text-[calc(14px*var(--fs))] text-ink-300 hover:text-rose-500"
                                aria-label={`${category} 분류 지우기`}
                              >
                                ×
                              </button>
                            ) : null}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {CATEGORY_COLOR_CHOICES.map((choice) => (
                            <button
                              key={choice.key}
                              type="button"
                              data-category-color={`${category}:${choice.key}`}
                              aria-label={`${category} ${choice.label}`}
                              aria-pressed={current === choice.key}
                              title={choice.label}
                              onClick={() => setColor(category, choice.key)}
                              className={cn(
                                "h-[1.15rem] w-[1.15rem] rounded-full transition",
                                choice.swatch,
                                current === choice.key ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                              )}
                            />
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* A122: 프로젝트 설정의 `내 분류` — 분류 · 색 탭으로 옮기고 새 분류도 여기서 더합니다. */}
              <div data-category-manage="true">
                <p className="label">내 분류 더하기</p>
                <div className="flex items-center gap-1.5">
                  <input
                    value={categoryDraft}
                    onChange={(event) => setCategoryDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      const clean = categoryDraft.trim();
                      if (clean) {
                        addCategory(clean);
                        setCategoryDraft("");
                      }
                    }}
                    placeholder="새 분류 이름"
                    maxLength={12}
                    className="input h-8 max-w-[10rem] text-[calc(14px*var(--fs))]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = categoryDraft.trim();
                      if (!clean) return;
                      addCategory(clean);
                      setCategoryDraft("");
                    }}
                    disabled={!categoryDraft.trim()}
                    className="btn-outline btn-xs"
                  >
                    분류 추가
                  </button>
                </div>
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  추가한 분류는 프로젝트·주간 필터와 여기 색 목록에 나타나고, 노션의 분류(select)에 그대로 저장됩니다.
                </p>
              </div>

              {/* A122: 아카이브의 `내 아카이브 분류` — 분류 · 색 탭으로 모았습니다. */}
              <div data-archive-custom-kinds="true">
                <p className="label">내 아카이브 분류</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {settings.customArchiveKinds.length === 0 ? (
                    <span className="text-[calc(14px*var(--fs))] text-ink-400">아래에 이름을 적어 새 분류를 더할 수 있습니다.</span>
                  ) : (
                    settings.customArchiveKinds.map((kind) => (
                      <span key={kind} className="chip border border-paper-400 bg-white/60 text-ink-600">
                        {kind}
                        <button
                          type="button"
                          onClick={() => removeKind(kind)}
                          className="ml-1 text-ink-300 hover:text-rose-500"
                          aria-label={`${kind} 분류 목록에서 빼기`}
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <input
                    value={kindDraft}
                    onChange={(event) => setKindDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      const clean = cleanArchiveKind(kindDraft);
                      if (clean) {
                        addKind(clean);
                        setKindDraft("");
                      }
                    }}
                    placeholder="새 분류 이름"
                    maxLength={14}
                    className="input h-8 max-w-[10rem] text-[calc(14px*var(--fs))]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = cleanArchiveKind(kindDraft);
                      if (!clean) return;
                      addKind(clean);
                      setKindDraft("");
                    }}
                    disabled={!cleanArchiveKind(kindDraft)}
                    className="btn-outline btn-xs"
                  >
                    분류 추가
                  </button>
                </div>
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  기본 분류: {ARCHIVE_KINDS.join(" · ")}. 기본이 아닌 새 분류는 노션 아카이브의 `유형` 선택지로 저장되고, 기록에 쓰이는 분류는 목록에서 빼도 그대로 보입니다.
                </p>
              </div>
            </div>
          ) : null}

          {section === "privacy" ? (
            <>
              <div className="rounded-xl border border-paper-300 bg-paper-50 px-3 py-2.5 text-[calc(14px*var(--fs))] leading-relaxed text-ink-500">
                자물쇠 버튼 하나가 아래 두 가지를 함께 켜고 끕니다. 탭하면 바로 켜짐/꺼짐, 길게 누르거나 우클릭하면 이 설정 창이 열립니다.
                프라이버시 모드와 보여 줄 분류는 이 기기에만 저장되고, 숨긴 항목 가리기는 노션 설정으로 동기화됩니다.
              </div>
              <Toggle
                checked={privacy.enabled}
                onChange={(value) => privacy.setEnabled(value)}
                label="프라이버시 모드 — 고른 분류만 보기"
                description="켜면 아래에서 고른 분류의 일정·할 일·프로젝트·루틴만 캘린더·프로젝트·바인더에 보입니다"
              />
              <div>
                <p className="label">보여 줄 분류</p>
                <div className="flex flex-wrap gap-1.5">
                  {categoryOptions.map((name) => {
                    const checked = privacy.shown.includes(name);
                    return (
                      <button
                        key={name}
                        type="button"
                        data-settings-privacy-category={name}
                        aria-pressed={checked}
                        onClick={() =>
                          privacy.setShown(checked ? privacy.shown.filter((item) => item !== name) : [...privacy.shown, name])
                        }
                        className={cn(
                          "chip border transition",
                          checked ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-400 bg-white/60 text-ink-500 hover:border-ink-400",
                        )}
                      >
                        {checked ? "✓ " : ""}
                        {name}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 break-keep text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-400">
                  고른 분류가 없으면 모든 분류를 보여 줍니다.
                </p>
              </div>
              <Toggle
                checked={settings.nowOnly}
                onChange={(value) => set("nowOnly", value)}
                label="숨긴 항목 가리기"
                description="켜면 숨김 표시한 항목을 캘린더·프로젝트·바인더·미니창 등 모든 화면에서 가립니다"
              />
            </>
          ) : null}

          {section === "projects" ? (
            <>
              <div data-task-two-click="true">
                <p className="label">할 일 완료 클릭 방식</p>
                <Segmented<"2" | "1">
                  value={settings.taskTwoClickDone ? "2" : "1"}
                  onChange={(value) => set("taskTwoClickDone", value === "2")}
                  size="sm"
                  options={[
                    { value: "2", label: "2번 클릭 (진행 중 → 완료)" },
                    { value: "1", label: "1번 클릭 (바로 완료)" },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  2번 클릭은 첫 클릭에 ‘진행 중(▶)’ 표시, 두 번째 클릭에 ‘완료(✓)’로 바뀝니다. 빠르고 단순하게 쓰고 싶을 땐 1번 클릭으로 바꿀 수 있어요.
                </p>
              </div>
              {/* A28 → A126: 미진행·완료 모두 같은 날짜 정렬 방향을 따릅니다. */}
              <div data-project-task-order="true">
                <p className="label">할 일 날짜 정렬</p>
                <Segmented<TaskDateOrder>
                  value={settings.projectTaskOrder}
                  onChange={(value) => set("projectTaskOrder", value)}
                  size="sm"
                  options={[
                    { value: "near", label: TASK_DATE_ORDER_LABELS.near },
                    { value: "far", label: TASK_DATE_ORDER_LABELS.far },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  미진행과 완료 항목 모두 이 순서(예정·방문일 → 마감일 → 완료일 기준)로 놓입니다.
                </p>
              </div>
              {/* A19: 카드 한 장에 보여 줄 남은 할 일 수 (3~8). */}
              <div data-project-preview="true">
                <div className="mb-1 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] text-ink-800">남은 할 일 표시 개수</p>
                  <span className="text-[calc(14px*var(--fs))] text-ink-400">{settings.projectTaskPreview}개</span>
                </div>
                <Segmented<"3" | "4" | "5" | "6" | "7" | "8">
                  value={String(settings.projectTaskPreview) as "3" | "4" | "5" | "6" | "7" | "8"}
                  onChange={(value) => set("projectTaskPreview", Number(value))}
                  size="sm"
                  options={[
                    { value: "3", label: "3" },
                    { value: "4", label: "4" },
                    { value: "5", label: "5" },
                    { value: "6", label: "6" },
                    { value: "7", label: "7" },
                    { value: "8", label: "8" },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  프로젝트 카드마다 ‘남은 할 일’과 ‘완료한 할 일’을 이 개수까지만 보여 줍니다. 아래 ‘최근 기록’은 최근 완료한 두 개를 늘 보여 줍니다.
                </p>
              </div>
              {/* A41: 프로젝트 탭 맨 앞 `일정` 카드를 보일지 — 일정 서랍 맨 위의 스위치와 같은 값입니다. */}
              {/* A104(RowDay P2-5): 완료일 기준 — 체크한 날 / 할 일 날짜 */}
              <div data-done-date-basis="true">
                <p className="label">완료일 기준</p>
                <Segmented<DoneDateBasis>
                  value={settings.doneDateBasis}
                  onChange={(value) => set("doneDateBasis", value)}
                  size="sm"
                  options={[
                    { value: "checked", label: "체크한 날" },
                    { value: "scheduled", label: "할 일 날짜" },
                  ]}
                />
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  할 일을 완료로 바꿀 때 노션 `완료일`에 적는 날입니다. ‘할 일 날짜’를 고르면 날짜 없는 할 일은 체크한 날로 적습니다.
                </p>
              </div>
              {/* A122: 화면에서 바로 누르는 토글은 설정에서 뺐습니다 — 같은 값·같은 저장 키를 그대로 씁니다. */}
              <div className="rounded-xl border border-paper-300 bg-paper-50/60 px-3 py-2.5 text-[calc(14px*var(--fs))] leading-relaxed text-ink-500" data-projects-screen-toggles="true">
                화면에서 바로 바꾸는 항목: <b className="text-ink-700">완료한 일만 보기</b>(프로젝트 탭 상단 · 모바일 ⋯ 도구), <b className="text-ink-700">일정 카드 표시</b>(일정 서랍 맨 위).
                분류 추가·색·삭제는 <b className="text-ink-700">분류 · 색</b> 탭에서 한곳에 모았습니다.
              </div>
            </>
          ) : null}


          {section === "binder" ? (
            <>
              <div>
                <div className="mb-1 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] text-ink-800">주간 미리보기 줄 수</p>
                  <span className="text-[calc(14px*var(--fs))] text-ink-400">{settings.binderPreviewLines}줄</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  value={settings.binderPreviewLines}
                  onChange={(event) => set("binderPreviewLines", Number(event.target.value))}
                  className="w-full accent-ink-900"
                />
              </div>
              <Toggle
                checked={settings.binderShowSchedule}
                onChange={(value) => set("binderShowSchedule", value)}
                label="오늘의 일정 함께 보기"
                description="일일 편집 화면 아래에 오늘 일정과 완료한 일을 접어서 보여 줍니다"
              />
              {/* A122: `주간 일정 창 펼쳐 두기`는 바인더 화면 위 `주간 한눈에` 버튼과 같은 값입니다 — 설정에서는 뺐습니다. */}
              <div className="rounded-xl border border-paper-300 bg-paper-50/60 px-3 py-2.5 text-[calc(14px*var(--fs))] leading-relaxed text-ink-500" data-binder-screen-toggles="true">
                화면에서 바로 바꾸는 항목: <b className="text-ink-700">주간 일정 창 펼쳐 두기</b>(바인더 화면 위 `주간 한눈에` 버튼).
              </div>
            </>
          ) : null}

          {section === "archive" ? (
            <div className="space-y-4">
              <div>
                <p className="label">기본 분류</p>
                <div className="flex flex-wrap gap-1.5">
                  {(["전체", ...archiveKinds] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => set("archiveDefaultCategory", kind)}
                      className={cn(
                        "chip border",
                        settings.archiveDefaultCategory === kind
                          ? "border-ink-900 bg-ink-900 text-paper-50"
                          : "border-paper-400 bg-white/60 text-ink-600 hover:border-ink-400",
                      )}
                    >
                      {kind}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                  아카이브 탭에 들어오면 기본은 늘 ‘전체’이고, 여기서 고른 분류는 이 자리에서 바꾸면 바로 따라갑니다.
                </p>
              </div>
              {/* A122: 카드/목록 보기 전환과 별점 표시는 아카이브 화면 위에서 바로 누릅니다 —
                  같은 값·같은 저장 키(`archiveView`·`archiveShowRating`)를 쓰고, 내 아카이브 분류는 `분류 · 색` 탭으로 모았습니다. */}
              <div className="rounded-xl border border-paper-300 bg-paper-50/60 px-3 py-2.5 text-[calc(14px*var(--fs))] leading-relaxed text-ink-500" data-archive-screen-toggles="true">
                화면에서 바로 바꾸는 항목: <b className="text-ink-700">카드형 · 한 줄 목록형</b> 보기 전환과 <b className="text-ink-700">카드에 별점 보기</b>(아카이브 화면 위).
                <b className="text-ink-700"> 내 아카이브 분류</b> 추가·삭제는 <b className="text-ink-700">분류 · 색</b> 탭에서 할 수 있습니다.
              </div>
            </div>
          ) : null}

          {section === "reminder" ? <ReminderPresetsSettingsSection /> : null}

          {section === "widget" ? <WallpaperSettingsSection /> : null}

          {section === "connect" ? (
            <>
              <div className="flex flex-wrap gap-2">
                <span
                  className={cn(
                    "chip border",
                    status?.needsToken ? "border-amber-200 bg-amber-50 text-amber-700" : "border-sage-200 bg-sage-50 text-sage-500",
                  )}
                >
                  {status?.needsToken ? "Notion 미연결 (데모)" : "Notion 연결됨"}
                </span>
                <span className="chip border border-paper-300 bg-paper-50 text-ink-600">
                  {status?.authRequired ? "비밀번호 보호 켜짐" : "비밀번호 없음"}
                </span>
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <p className="text-[calc(15px*var(--fs))] font-medium text-ink-800">데이터베이스 5개</p>
                  <span className="text-[calc(14px*var(--fs))] text-ink-400">각각 따로 연결·차단됩니다</span>
                </div>
                <ul className="space-y-1.5">
                  {DB_ORDER.map((resource) => {
                    const db = status?.dbs?.[resource];
                    const configured = db?.configured ?? false;
                    const ok = db?.ok ?? false;
                    const state = !configured ? "미연결" : ok ? "연결됨" : "오류";
                    return (
                      <li
                        key={resource}
                        className={cn(
                          "rounded-xl border px-3 py-2",
                          !configured
                            ? "border-amber-200 bg-amber-50/60"
                            : ok
                              ? "border-sage-200 bg-sage-50/50"
                              : "border-rose-200 bg-rose-50/60",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[calc(15px*var(--fs))] font-medium text-ink-900">{db?.label ?? DB_LABELS[resource]}</span>
                          <span
                            className={cn(
                              "chip border text-[calc(14px*var(--fs))]",
                              !configured
                                ? "border-amber-300 bg-white text-amber-700"
                                : ok
                                  ? "border-sage-200 bg-white text-sage-500"
                                  : "border-rose-200 bg-white text-rose-600",
                            )}
                          >
                            {state}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[calc(14px*var(--fs))] text-ink-400">{DB_PURPOSES[resource]}</p>
                        <p className="mt-1 break-all font-mono text-[calc(14px*var(--fs))] text-ink-600">{db?.envKey ?? DB_ENV_KEYS[resource]}</p>
                        {!ok && db?.message ? (
                          <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-600">{db.message}</p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* A122: 데이터 백업 — 지금 앱이 들고 있는 5개 DB 데이터 + 설정·회고를 JSON 파일로 내려받습니다(노션 쓰기 0건). */}
              <div className="rounded-xl border border-paper-300 bg-white p-3" data-backup-section="true">
                <p className="text-[calc(15px*var(--fs))] font-medium text-ink-900">데이터 백업</p>
                <p className="mt-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-500">
                  지금 화면이 들고 있는 다섯 DB 기록(일정 · 프로젝트/할 일 · 루틴 · 바인더 · 아카이브)과 설정·회고를
                  <span className="font-mono"> my-diary-backup-YYYY-MM-DD.json</span> 파일 하나로 내려받습니다. 노션에는 아무것도 쓰지 않습니다.
                </p>
                <button type="button" data-backup-download="true" onClick={saveBackup} className="btn-outline btn-xs mt-2">
                  데이터 백업 (JSON 저장)
                </button>
              </div>

              {demo ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[calc(14.5px*var(--fs))] leading-relaxed text-amber-800">
                  지금은 예시 데이터로 동작합니다. 토큰을 설정하면 이 화면이 실제 기록으로 바뀌고, 데모에서 만든 내용은 저장되지
                  않습니다.
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void refresh()} className="btn-outline btn-xs">
                  연결 상태 새로고침
                </button>
                {status?.authRequired ? (
                  <button type="button" onClick={() => void logout()} className="btn-ghost btn-xs">
                    잠그기
                  </button>
                ) : null}
                <a
                  href="https://www.notion.so/my-integrations"
                  target="_blank"
                  rel="noreferrer"
                  className="btn-outline btn-xs"
                >
                  Notion 통합 열기
                </a>
                <a href="https://vercel.com/dashboard" target="_blank" rel="noreferrer" className="btn-outline btn-xs">
                  Vercel 대시보드
                </a>
              </div>

              {/* A122: 개발자용 안내(설치 단계·환경변수·공개 키트)는 접어 둡니다 — 평소엔 연결 상태만. */}
              <details className="rounded-xl border border-paper-300 bg-paper-50/60 px-3 py-2" data-settings-accordion="setup">
                <summary className="cursor-pointer list-none text-[calc(15px*var(--fs))] font-medium text-ink-800">
                  설정 방법 · 환경변수 <span className="text-[calc(13px*var(--fs))] font-normal text-ink-400">(개발자용 · 펼쳐 보기)</span>
                </summary>
                <div className="mt-2 space-y-4">
                  <div>
                    <p className="mb-1.5 text-[calc(15px*var(--fs))] font-medium text-ink-800">설정 방법</p>
                    <ol className="space-y-1.5 text-[calc(15px*var(--fs))] leading-relaxed text-ink-600">
                      {DB_SETUP_STEPS.map((step, index) => (
                        <li key={step} className="flex gap-1.5">
                          <span className="font-medium text-ink-900">{index + 1}.</span>
                          <span className="min-w-0">{step}</span>
                        </li>
                      ))}
                      <li className="flex gap-1.5">
                        <span className="font-medium text-ink-900">6.</span>
                        <span className="min-w-0">폰에서는 Safari로 열고 <b>공유 → 홈 화면에 추가</b>를 누르면 앱처럼 쓸 수 있습니다.</span>
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-xl border border-paper-300 bg-paper-50/70 p-3">
                    <p className="mb-2 text-[calc(14px*var(--fs))] font-semibold uppercase tracking-[0.1em] text-ink-500">환경변수</p>
                    <ul className="space-y-1.5">
                      {ENV_LIST.map((env) => (
                        <li key={env.key} className="flex items-start justify-between gap-3 text-[calc(15px*var(--fs))]">
                          <span className="font-mono text-ink-800">
                            {env.key}
                            {env.required ? <span className="ml-1 text-accent-500">*</span> : null}
                          </span>
                          <span className="text-right text-ink-500">{env.label}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
                      DB ID를 비워 두면 그 DB는 <b>미연결</b>로 표시되고, 해당 화면은 조회가 비어 있고 저장이 중단됩니다. 다른 사람의
                      DB를 가리키는 기본값은 없습니다.
                    </p>
                  </div>
                </div>
              </details>

              <details className="rounded-xl border border-paper-300 bg-white px-3 py-2" data-settings-accordion="kit">
                <summary className="cursor-pointer list-none text-[calc(15px*var(--fs))] font-medium text-ink-800">
                  내 다이어리 만들기 (공개 키트) {KIT_VERSION} <span className="text-[calc(13px*var(--fs))] font-normal text-ink-400">(펼쳐 보기)</span>
                </summary>
                <div className="mt-2">
                  <p className="text-[calc(14px*var(--fs))] leading-relaxed text-ink-500">
                    빈 노션 템플릿 구성표, 환경변수, 다른 AI에 붙여넣을 설치 지시문을 공개 페이지에서 내려받을 수 있습니다. 제작자
                    계정·비밀번호·DB ID·키는 들어 있지 않습니다.
                  </p>
                  <a href="/kit" className="btn-outline btn-xs mt-2">
                    공개 키트 열기
                  </a>
                </div>
              </details>
            </>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
