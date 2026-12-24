"use client";

import { SettingsProvider } from "@/state/settings";
import { SettingsSyncBridge } from "@/state/settings-sync";
import { UiProvider } from "@/state/ui";
import { DataProvider } from "@/state/store";
import { CategoryColorProvider } from "@/state/category-colors";
import { EventColorProvider } from "@/state/event-colors";
import { ProjectColorProvider } from "@/state/project-colors";
import { PrivacyProvider } from "@/state/privacy";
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
                  <SettingsSyncBridge />
                  <MiniContent standalone />
                </PrivacyProvider>
              </ProjectColorProvider>
            </EventColorProvider>
          </CategoryColorProvider>
        </DataProvider>
      </UiProvider>
    </SettingsProvider>
  );
}
