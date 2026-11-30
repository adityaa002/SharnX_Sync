import { Injectable } from '@angular/core';
import { CreateRoomRequest } from '../models/room-request';
import { supabaseConfig } from '../supabase/supabase-config';

@Injectable({ providedIn: 'root' })
export class RoomService {
  async createRoom(request: CreateRoomRequest): Promise<string> {
    if (!supabaseConfig.url.trim() || !supabaseConfig.publishableKey.trim()) {
      throw new Error('Add your Supabase URL and publishable key to supabase-config.ts.');
    }

    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(supabaseConfig.url, supabaseConfig.publishableKey);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const roomCode = this.generateRoomCode();
      const { error } = await supabase.from('rooms').insert({
        room_code: roomCode,
        host_display_name: request.displayName,
      });

      if (!error) return roomCode;
      if (error.code !== '23505') throw new Error(error.message);
    }

    throw new Error('Could not generate a unique room code. Please try again.');
  }

  private generateRoomCode(): string {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const values = new Uint8Array(16);
    let code = '';

    while (code.length < 10) {
      crypto.getRandomValues(values);
      for (const value of values) {
        if (value >= 224) continue;
        code += alphabet[value % alphabet.length];
        if (code.length === 10) break;
      }
    }

    return code;
  }
}
