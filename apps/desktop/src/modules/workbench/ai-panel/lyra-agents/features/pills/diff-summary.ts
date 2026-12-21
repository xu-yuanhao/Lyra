export interface DiffFileEntry {
  file: string;
  additions: number;
  deletions: number;
}

export const summarizeDiffFiles = (files: readonly DiffFileEntry[]) => {
  if (files.length === 0) return null;
  let additions = 0;
  let deletions = 0;
  for (const file of files) {
    additions += file.additions;
    deletions += file.deletions;
  }
  return { files, additions, deletions, fileCount: files.length };
};
