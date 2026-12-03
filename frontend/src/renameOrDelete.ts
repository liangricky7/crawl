import { confirm, dialog, prompt } from './dialog';

// the edit menu on a list or outing: Rename, or Delete after a confirm (note says what deleting does)
export const renameOrDelete = (kind: string, name: string, rename: (name: string) => unknown, del: () => unknown, note?: string) =>
  dialog({ title: name, actions: [
    { text: 'Rename', onPress: () => setTimeout(() => prompt(`Rename ${kind}`, undefined, rename, name)) }, // after this card closes
    { text: 'Delete', onPress: () => setTimeout(() => confirm(`Delete "${name}"?`, note, 'Delete', del)) },
  ] });
