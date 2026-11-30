import { useSessionDraft } from "./use-session-draft";

/** Remembers the selected tab for `pageKey` in sessionStorage so it survives navigation. */
export function useSessionTab(pageKey: string, defaultTab: string) {
  const [tab, setTab] = useSessionDraft<string>(`tab:${pageKey}`, defaultTab);
  return [tab, setTab] as const;
}
