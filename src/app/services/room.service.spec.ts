import { RoomService } from './room.service';
import { supabaseConfig } from '../supabase/supabase-config';

describe('RoomService', () => {
  it('rejects malformed room codes before contacting Supabase', async () => {
    await expect(
      new RoomService().openRoom('bad-code', 'Asha', {
        onContentChange: () => undefined,
        onMessage: () => undefined,
        onParticipantsChange: () => undefined,
        onFilesChange: () => undefined,
        onSnapshotsChange: () => undefined,
      }),
    ).rejects.toThrow('Room codes must be 10 characters and use the displayed code format.');
  });

  it('requires Supabase configuration before creating a room', async () => {
    const originalUrl = supabaseConfig.url;
    const originalKey = supabaseConfig.publishableKey;
    supabaseConfig.url = '';
    supabaseConfig.publishableKey = '';

    try {
      await expect(new RoomService().createRoom({ displayName: 'Asha' })).rejects.toThrow(
        'Add your Supabase URL and publishable key to supabase-config.ts.',
      );
    } finally {
      supabaseConfig.url = originalUrl;
      supabaseConfig.publishableKey = originalKey;
    }
  });
});
