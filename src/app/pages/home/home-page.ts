import { Component, inject, signal } from '@angular/core';
import { BrandLogo } from '../../components/brand-logo/brand-logo';
import { CreateRoomRequest, JoinRoomRequest } from '../../models/room-request';
import { RoomService } from '../../services/room.service';
import { CreateRoomForm } from './create-room-form/create-room-form';
import { JoinRoomForm } from './join-room-form/join-room-form';

type HomeMode = 'create' | 'join';

@Component({
  selector: 'app-home-page',
  imports: [BrandLogo, CreateRoomForm, JoinRoomForm],
  templateUrl: './home-page.html',
  styleUrl: './home-page.css',
})
export class HomePage {
  protected readonly mode = signal<HomeMode>('create');
  protected readonly notice = signal('');
  protected readonly creating = signal(false);
  private readonly roomService = inject(RoomService);

  protected selectMode(mode: HomeMode): void {
    this.mode.set(mode);
    this.notice.set('');
  }

  protected async createRoom(request: CreateRoomRequest): Promise<void> {
    if (this.creating()) return;

    this.creating.set(true);
    this.notice.set('');

    try {
      const roomCode = await this.roomService.createRoom(request);
      this.notice.set(`Room created. Share this room code: ${roomCode}`);
    } catch (error) {
      const details = error instanceof Error ? error.message : 'Unexpected error.';
      this.notice.set(`Could not create room: ${details}`);
    } finally {
      this.creating.set(false);
    }
  }

  protected joinRoom(_request: JoinRoomRequest): void {
    this.notice.set('Joining rooms is not available yet. You have not joined a room.');
  }
}
