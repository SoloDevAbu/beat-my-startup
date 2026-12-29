import type { MyGame } from '@bms/shared';

const LABELS = { draft: 'Draft', published: 'Live', hidden: 'Taken down' } as const;

export function StatusTag({ status }: { status: MyGame['status'] }) {
  return <span className={`tag ${status}`}>{LABELS[status]}</span>;
}
