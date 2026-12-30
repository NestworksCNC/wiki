export function normalizeSseNewlines(s: string): string {
  return s.replace(/\r\n/g, '\n');
}

export function parseSseEventBlock(
  block: string,
): { data: string; event?: string; id?: string } | null {
  const lines = normalizeSseNewlines(block)
    .split('\n')
    .map((l) => l.trimEnd());
  let event: string | undefined;
  let id: string | undefined;
  const dataParts: string[] = [];
  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('event:')) {
      event = line.slice('event:'.length).trim();
      continue;
    }
    if (line.startsWith('id:')) {
      id = line.slice('id:'.length).trim();
      continue;
    }
    if (line.startsWith('data:')) {
      dataParts.push(line.slice('data:'.length).trimStart());
    }
  }
  if (dataParts.length === 0) return null;
  return { data: dataParts.join('\n'), event, id };
}
