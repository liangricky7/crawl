import { Alert } from 'react-native';

// the edit menu on a list or outing: Rename, or Delete after a confirm (note says what deleting does)
export const renameOrDelete = (kind: string, name: string, rename: (name: string) => unknown, del: () => unknown, note?: string) =>
  Alert.alert(name, undefined, [
    { text: 'Rename', onPress: () => Alert.prompt(`Rename ${kind}`, undefined, n => n?.trim() && rename(n), 'plain-text', name) },
    { text: 'Delete', style: 'destructive', onPress: () => Alert.alert(`Delete "${name}"?`, note, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: del },
    ]) },
    { text: 'Cancel', style: 'cancel' },
  ]);
