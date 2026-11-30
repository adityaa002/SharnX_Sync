import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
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
  protected readonly joining = signal(false);
  private readonly roomService = inject(RoomService);
  private readonly router = inject(Router);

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
      await this.openRoom(roomCode, request.displayName);
    } catch (error) {
      const details = error instanceof Error ? error.message : 'Unexpected error.';
      this.notice.set(`Could not create room: ${details}`);
    } finally {
      this.creating.set(false);
    }
  }

  protected async joinRoom(request: JoinRoomRequest): Promise<void> {
    if (this.joining()) return;

    this.joining.set(true);
    this.notice.set('');

    try {
      await this.openRoom(request.roomCode.trim().toUpperCase(), request.displayName);
    } catch (error) {
      const details = error instanceof Error ? error.message : 'Unexpected error.';
      this.notice.set(`Could not open room: ${details}`);
    } finally {
      this.joining.set(false);
    }
  }

  private async openRoom(roomCode: string, displayName: string): Promise<void> {
    const navigated = await this.router.navigate(['/rooms', roomCode], {
      state: { displayName },
    });

    if (!navigated) throw new Error('Could not navigate to the room.');
  }
}
