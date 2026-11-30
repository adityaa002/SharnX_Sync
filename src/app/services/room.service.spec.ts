import { RoomService } from './room.service';

describe('RoomService', () => {
  it('requires Supabase configuration before creating a room', async () => {
    await expect(new RoomService().createRoom({ displayName: 'Asha' })).rejects.toThrow(
      'Add your Supabase URL and publishable key to supabase-config.ts.',
    );
  });
});
