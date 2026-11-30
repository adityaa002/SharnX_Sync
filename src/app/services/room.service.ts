import { Injectable } from '@angular/core';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { CreateRoomRequest } from '../models/room-request';
import { supabaseConfig } from '../supabase/supabase-config';

export const MAX_ROOM_FILE_SIZE = 10 * 1024 * 1024;
export const MAX_CHAT_MESSAGE_LENGTH = 2000;

export interface RoomSnapshot {
  room_code: string;
  host_display_name: string;
  code_content: string;
}

export interface RoomMember {
  userId: string;
  displayName: string;
}

export interface RoomVersion {
  id: string;
  title: string;
  code_content: string;
  created_at: string;
}

export interface RoomMessage {
  id: string;
  user_id: string;
  display_name: string;
  body: string;
  created_at: string;
}

export interface RoomFile {
  id: string;
  file_name: string;
  storage_path: string;
  file_size: number;
  created_at: string;
  created_by: string;
}

export interface RoomCallbacks {
  onContentChange: (content: string) => void;
  onMessage: (message: RoomMessage) => void;
  onParticipantsChange: (members: RoomMember[]) => void;
  onFilesChange: () => void;
  onSnapshotsChange: () => void;
}

@Injectable({ providedIn: 'root' })
export class RoomService {
  private clientPromise?: Promise<SupabaseClient>;
  private guestSessionPromise?: Promise<string>;

  async createRoom(request: CreateRoomRequest): Promise<string> {
    const supabase = await this.getClient();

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

  async openRoom(
    roomCode: string,
    displayName: string,
    callbacks: RoomCallbacks,
  ): Promise<{ room: RoomSnapshot; channel: RealtimeChannel; userId: string }> {
    if (!/^[A-HJ-NP-Z2-9]{10}$/.test(roomCode)) {
      throw new Error('Room codes must be 10 characters and use the displayed code format.');
    }

    const supabase = await this.getClient();
    const { error: joinError } = await supabase.rpc('join_room', {
      p_room_code: roomCode,
      p_display_name: displayName,
    });
    if (joinError) throw new Error(joinError.message);

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw new Error(userError.message);
    if (!userData.user) throw new Error('Could not identify your guest session.');

    const channel = supabase
      .channel(`room:${roomCode}`, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: userData.user.id },
        },
      })
      .on('broadcast', { event: 'code-change' }, ({ payload }) => {
        if (typeof payload['content'] === 'string') {
          callbacks.onContentChange(payload['content']);
        }
      })
      .on('broadcast', { event: 'chat-message' }, ({ payload }) => {
        if (this.isRoomMessage(payload['message'])) callbacks.onMessage(payload['message']);
      })
      .on('broadcast', { event: 'file-change' }, () => callbacks.onFilesChange())
      .on('broadcast', { event: 'snapshot-change' }, () => callbacks.onSnapshotsChange())
      .on('presence', { event: 'sync' }, () => {
        callbacks.onParticipantsChange(this.readParticipants(channel));
      });

    try {
      await new Promise<void>((resolve, reject) => {
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') resolve();
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            reject(new Error(`Could not connect to room updates (${status}).`));
          }
        });
      });

      const presenceStatus = await channel.track({
        userId: userData.user.id,
        displayName,
        onlineAt: new Date().toISOString(),
      });
      if (presenceStatus !== 'ok') throw new Error('Could not join the room presence channel.');

      const room = await this.getRoom(roomCode);
      return { room, channel, userId: userData.user.id };
    } catch (error) {
      await supabase.removeChannel(channel);
      throw error;
    }
  }

  async getRoom(roomCode: string): Promise<RoomSnapshot> {
    const supabase = await this.getClient();
    const { data, error } = await supabase
      .from('rooms')
      .select('room_code, host_display_name, code_content')
      .eq('room_code', roomCode)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Room not found. Check the room code and try again.');

    return data;
  }

  async saveRoomContent(
    roomCode: string,
    content: string,
    channel: RealtimeChannel,
  ): Promise<void> {
    const supabase = await this.getClient();
    const { data, error } = await supabase
      .from('rooms')
      .update({ code_content: content })
      .eq('room_code', roomCode)
      .select('room_code')
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error('Room no longer exists.');

    const status = await channel.send({
      type: 'broadcast',
      event: 'code-change',
      payload: { content },
    });

    if (status !== 'ok') {
      throw new Error('Code was saved, but live updates could not reach other participants.');
    }
  }

  async loadSnapshots(roomCode: string): Promise<RoomVersion[]> {
    const supabase = await this.getClient();
    const { data, error } = await supabase
      .from('room_snapshots')
      .select('id, title, code_content, created_at')
      .eq('room_code', roomCode)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return data;
  }

  async createSnapshot(
    roomCode: string,
    title: string,
    content: string,
    channel: RealtimeChannel,
  ): Promise<{ version: RoomVersion; deliveredLive: boolean }> {
    const supabase = await this.getClient();
    const { data, error } = await supabase
      .from('room_snapshots')
      .insert({ room_code: roomCode, title: title.trim(), code_content: content })
      .select('id, title, code_content, created_at')
      .single();

    if (error) throw new Error(error.message);
    const status = await channel.send({
      type: 'broadcast',
      event: 'snapshot-change',
      payload: {},
    });
    return { version: data, deliveredLive: status === 'ok' };
  }

  async loadMessages(roomCode: string): Promise<RoomMessage[]> {
    const supabase = await this.getClient();
    const { error: cleanupError } = await supabase.rpc('cleanup_expired_room_messages');
    if (cleanupError) throw new Error(cleanupError.message);

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('room_messages')
      .select('id, user_id, display_name, body, created_at')
      .eq('room_code', roomCode)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw new Error(error.message);
    return [...data].reverse();
  }

  async sendMessage(
    roomCode: string,
    displayName: string,
    body: string,
    channel: RealtimeChannel,
  ): Promise<{ message: RoomMessage; deliveredLive: boolean }> {
    const supabase = await this.getClient();
    const { data, error } = await supabase
      .from('room_messages')
      .insert({ room_code: roomCode, display_name: displayName, body: body.trim() })
      .select('id, user_id, display_name, body, created_at')
      .single();

    if (error) throw new Error(error.message);

    const status = await channel.send({
      type: 'broadcast',
      event: 'chat-message',
      payload: { message: data },
    });

    return { message: data, deliveredLive: status === 'ok' };
  }

  async loadFiles(roomCode: string): Promise<RoomFile[]> {
    const supabase = await this.getClient();
    const { data, error } = await supabase
      .from('room_files')
      .select('id, file_name, storage_path, file_size, created_at, created_by')
      .eq('room_code', roomCode)
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return data;
  }

  async uploadFile(
    roomCode: string,
    file: File,
    channel: RealtimeChannel,
  ): Promise<{ file: RoomFile; deliveredLive: boolean }> {
    if (file.size > MAX_ROOM_FILE_SIZE) {
      throw new Error('Choose a file smaller than 10 MB.');
    }

    const supabase = await this.getClient();
    const id = crypto.randomUUID();
    const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 180) || 'shared-file';
    const storagePath = `${roomCode}/${id}/${safeName}`;
    const { error: uploadError } = await supabase.storage
      .from('room-files')
      .upload(storagePath, file, { upsert: false });

    if (uploadError) throw new Error(uploadError.message);

    const { data, error } = await supabase
      .from('room_files')
      .insert({
        room_code: roomCode,
        file_name: file.name.slice(0, 180),
        storage_path: storagePath,
        file_size: file.size,
      })
      .select('id, file_name, storage_path, file_size, created_at, created_by')
      .single();

    if (error) {
      const { error: cleanupError } = await supabase.storage
        .from('room-files')
        .remove([storagePath]);
      if (cleanupError) {
        throw new Error(`${error.message}; uploaded file cleanup failed: ${cleanupError.message}`);
      }
      throw new Error(error.message);
    }

    const status = await channel.send({
      type: 'broadcast',
      event: 'file-change',
      payload: {},
    });
    return { file: data, deliveredLive: status === 'ok' };
  }

  async downloadFile(storagePath: string): Promise<Blob> {
    const supabase = await this.getClient();
    const { data, error } = await supabase.storage.from('room-files').download(storagePath);
    if (error) throw new Error(error.message);
    return data;
  }

  async deleteFile(file: RoomFile, channel: RealtimeChannel): Promise<boolean> {
    const supabase = await this.getClient();
    const { error: storageError } = await supabase.storage
      .from('room-files')
      .remove([file.storage_path]);
    if (storageError) throw new Error(storageError.message);

    const { error } = await supabase.from('room_files').delete().eq('id', file.id);
    if (error)
      throw new Error(
        `File was removed from storage, but its record could not be deleted: ${error.message}`,
      );

    const status = await channel.send({
      type: 'broadcast',
      event: 'file-change',
      payload: {},
    });
    return status === 'ok';
  }

  async closeRoom(channel: RealtimeChannel): Promise<void> {
    const supabase = await this.getClient();
    await supabase.removeChannel(channel);
  }

  private getClient(): Promise<SupabaseClient> {
    if (!supabaseConfig.url.trim() || !supabaseConfig.publishableKey.trim()) {
      throw new Error('Add your Supabase URL and publishable key to supabase-config.ts.');
    }

    this.clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(supabaseConfig.url, supabaseConfig.publishableKey),
    );

    return this.clientPromise.then(async (supabase) => {
      await this.ensureGuestSession(supabase);
      return supabase;
    });
  }

  private ensureGuestSession(supabase: SupabaseClient): Promise<string> {
    this.guestSessionPromise ??= this.createGuestSession(supabase).catch((error: unknown) => {
      this.guestSessionPromise = undefined;
      throw error;
    });
    return this.guestSessionPromise;
  }

  private async createGuestSession(supabase: SupabaseClient): Promise<string> {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error(error.message);

    let session = data.session;
    if (!session) {
      const { data: guestData, error: guestError } = await supabase.auth.signInAnonymously();
      if (guestError) throw new Error(guestError.message);
      session = guestData.session;
    }
    if (!session)
      throw new Error('Could not start a guest session. Enable anonymous sign-ins in Supabase.');

    await supabase.realtime.setAuth(session.access_token);
    return session.user.id;
  }

  private readParticipants(channel: RealtimeChannel): RoomMember[] {
    const members = new Map<string, RoomMember>();
    for (const presences of Object.values(channel.presenceState())) {
      for (const presence of presences) {
        const state = presence as Record<string, unknown>;
        if (typeof state['userId'] === 'string' && typeof state['displayName'] === 'string') {
          members.set(state['userId'], {
            userId: state['userId'],
            displayName: state['displayName'],
          });
        }
      }
    }
    return [...members.values()];
  }

  private isRoomMessage(value: unknown): value is RoomMessage {
    if (!value || typeof value !== 'object') return false;
    const message = value as Record<string, unknown>;
    return (
      typeof message['id'] === 'string' &&
      typeof message['user_id'] === 'string' &&
      typeof message['display_name'] === 'string' &&
      typeof message['body'] === 'string' &&
      typeof message['created_at'] === 'string'
    );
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
