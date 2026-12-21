import type { AgentSessionSummary } from "../../../shared/agent";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { FileManagerFavorite } from "../../../shared/file-manager";

const isSessionFavorite = (favorite: FileManagerFavorite, sessionId: string): boolean =>
  favorite.kind === "agent-session" && favorite.sessionId === sessionId;

export const createSessionActions = (
  agent: NonNullable<LyraDesktopApi["agent"]>,
  files: LyraDesktopApi["files"] | undefined
) => {
  const updateFavorites = async (
    update: (favorites: readonly FileManagerFavorite[]) => readonly FileManagerFavorite[]
  ): Promise<void> => {
    if (!files) return;
    const { favorites } = await files.readFavorites();
    await files.writeFavorites({ favorites: update(favorites) });
  };
  const removeFavorite = (id: string) =>
    updateFavorites((favorites) => favorites.filter((favorite) => !isSessionFavorite(favorite, id)));

  return {
    async toggleSaved(session: AgentSessionSummary, title: string) {
      if (session.saved) {
        await agent.unsaveSession({ sessionId: session.id });
        await removeFavorite(session.id);
        return;
      }
      await agent.saveSession({ sessionId: session.id, label: null });
      const id = `agent-session:${session.id}`;
      const workingDir = session.workingDir?.trim();
      const entry: FileManagerFavorite = {
        id, title, path: id, kind: "agent-session", sessionId: session.id,
        ...(workingDir ? { workingDir } : {})
      };
      await updateFavorites((favorites) => [
        entry, ...favorites.filter((favorite) => favorite.id !== id && !isSessionFavorite(favorite, session.id))
      ]);
    },
    async rename(sessionId: string, title: string | null, fallbackTitle: string) {
      await agent.renameSession({ sessionId, title });
      await updateFavorites((favorites) => favorites.map((favorite) =>
        isSessionFavorite(favorite, sessionId) ? { ...favorite, title: title?.trim() || fallbackTitle } : favorite
      ));
    },
    async remove(sessionId: string) {
      await agent.deleteSession({ sessionId });
      await removeFavorite(sessionId);
    }
  };
};
