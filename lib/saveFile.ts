import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { notify } from '../utils/alerts';

const FILE_TYPES = {
  // UTI is Apple's name for a file type; it decides which apps iOS offers
  csv: { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' },
  ics: { mimeType: 'text/calendar', UTI: 'com.apple.ical.ics' },
};

// Hands a text file to the user: a download on web, the share sheet on phones
// (apps can't write to a phone's folders directly).
export async function saveTextFile(
  name: string, text: string, type: keyof typeof FILE_TYPES,
): Promise<void> {
  const { mimeType, UTI } = FILE_TYPES[type];

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Not right away: some browsers haven't started reading the file yet
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }

  if (!(await Sharing.isAvailableAsync())) {
    notify('Sharing is not available', 'This device has no way to share files.');
    return;
  }
  // The cache folder, because the share sheet only needs the file briefly and
  // the system clears it when space runs low.
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true }); // throws if an earlier export is there otherwise
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: 'Export assignments' });
}
