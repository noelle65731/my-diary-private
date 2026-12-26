"use client";

import { SettingsProvider } from "@/state/settings";
import { SettingsSyncBridge } from "@/state/settings-sync";
import { UiProvider } from "@/state/ui";
import { DataProvider } from "@/state/store";
import { CategoryColorProvider } from "@/state/category-colors";
import { EventColorProvider } from "@/state/event-colors";
import { ProjectColorProvider } from "@/state/project-colors";
import { PrivacyProvider } from "@/state/privacy";
import { ReminderProvider } from "@/state/reminders";
import { MiniContent } from "@/components/MiniWindow";

export default function MiniPage() {
  return (
    <SettingsProvider>
      <UiProvider>
        <DataProvider>
          <CategoryColorProvider>
            <EventColorProvider>
              <ProjectColorProvider>
                <PrivacyProvider>
                  <ReminderProvider>
                    <SettingsSyncBridge />
                    <MiniContent standalone />
                  </ReminderProvider>
                </PrivacyProvider>
              </ProjectColorProvider>
            </EventColorProvider>
          </CategoryColorProvider>
        </DataProvider>
      </UiProvider>
    </SettingsProvider>
  );
}
