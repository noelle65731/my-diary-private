/**
 * A9: archive folders 의 이름·이모지 목록과 타입.
 * A135(U-04): 폴더→태그 통합(A104) 뒤 호출 0곳인 `useArchiveFolders` 훅과 `archive-folders:v1` 키를 걷어냈습니다.
 * 지금은 `PhotoField` 가 이모지 목록(`FOLDER_EMOJIS`)과 타입(`ArchiveFolder`)만 씁니다.
 */
export interface ArchiveFolder {
  id: string;
  name: string;
  emoji: string;
}

export const FOLDER_EMOJIS = ["📁", "📚", "🎬", "🎧", "✈️", "🍳", "🧠", "🪴", "💡", "🗂️", "🎨", "🧾", "❤️", "⭐️"];
